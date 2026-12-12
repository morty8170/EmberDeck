using System.Runtime.Intrinsics.X86;
using System.ServiceProcess;
using EmberDeck.Services;
using LibreHardwareMonitor.PawnIo;
using Microsoft.Win32;

ServiceBase.Run(new CpuSensorService());

internal sealed class CpuSensorService : ServiceBase
{
    private CancellationTokenSource? _stop;
    private Task? _poll, _frames;
    private FrameService? _frameService;

    public CpuSensorService() { ServiceName = CpuSample.ServiceName; AutoLog = false; }

    protected override void OnStart(string[] args)
    {
        // A volatile HKLM key stays in memory. Desktop users only need read access.
        using var machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
        var readings = machine.CreateSubKey(CpuSample.RegistryPath, true, RegistryOptions.Volatile);
        _stop = new CancellationTokenSource();
        var demand = new TemperatureDemand();
        _poll = Task.Run(() => SampleAsync(readings, demand, _stop.Token));
        _frameService = new FrameService(demand);
        _frames = Task.Run(() => _frameService.ServeAsync(_stop.Token));
    }

    private enum Vendor { Other, Intel, AmdZen }

    /// <summary>Intel, or AMD from Zen (family 17h) on; both through the PawnIO driver's signed modules, as
    /// LibreHardwareMonitor uses them.</summary>
    private static Vendor Detect()
    {
        if (!X86Base.IsSupported) return Vendor.Other;
        var vendor = X86Base.CpuId(0, 0);
        if (vendor.Ebx == 0x756e6547 && vendor.Edx == 0x49656e69 && vendor.Ecx == 0x6c65746e) return Vendor.Intel; // GenuineIntel
        if (vendor.Ebx == 0x68747541 && vendor.Edx == 0x69746e65 && vendor.Ecx == 0x444d4163) // AuthenticAMD
        {
            int eax = X86Base.CpuId(1, 0).Eax;
            int family = (eax >> 8) & 0xF;
            if (family == 0xF) family += (eax >> 20) & 0xFF;
            return family >= 0x17 ? Vendor.AmdZen : Vendor.Other;
        }
        return Vendor.Other;
    }

    private static string? ProcessorName()
    {
        try
        {
            using var machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
            using var key = machine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            return (key?.GetValue("ProcessorNameString") as string)?.Trim();
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException or System.Security.SecurityException) { return null; }
    }

    private static async Task SampleAsync(RegistryKey readings, TemperatureDemand demand, CancellationToken stop)
    {
        using (readings)
        {
            IntelMsr? intelReader = null;
            AmdFamily17? amdReader = null;
            try
            {
                var vendor = Detect();
                var model = vendor == Vendor.AmdZen ? ProcessorName() : null;
                var misses = 0;
                while (!stop.IsCancellationRequested)
                {
                    // Nothing is measured or written while no app asks (no registry writes around the clock).
                    if (!demand.Wanted) { await demand.WaitAsync(stop); continue; }
                    int? temperature = null;
                    // The service has no log: the last failure goes next to the reading, so EmberDeck and its diagnostic
                    // report can name it instead of only "no value".
                    string? failure = null;
                    if (vendor == Vendor.Intel)
                    {
                        try
                        {
                            intelReader ??= new IntelMsr();
                            if (intelReader.ReadMsr(0x1A2, out ulong target) && intelReader.ReadMsr(0x1B1, out ulong thermal))
                                temperature = CpuSample.Decode(target, thermal);
                            else failure = CpuSample.DescribeError("IntelMsrRead", 0, DateTimeOffset.UtcNow.ToUnixTimeSeconds());
                        }
                        catch (Exception ex) when (ex is not OperationCanceledException) { failure = CpuSample.DescribeError(ex.GetType().Name, ex.HResult, DateTimeOffset.UtcNow.ToUnixTimeSeconds()); }
                        if (!temperature.HasValue) { intelReader?.Close(); intelReader = null; }
                    }
                    else if (vendor == Vendor.AmdZen)
                    {
                        try
                        {
                            amdReader ??= new AmdFamily17();
                            temperature = CpuSample.DecodeZen(amdReader.ReadSmn(CpuSample.ZenTemperatureRegister), model);
                        }
                        // Without PawnIO (or with a driver that refuses the module) there is simply no value; the
                        // next round tries again with a fresh module, as for Intel.
                        catch (Exception ex) when (ex is not OperationCanceledException) { temperature = null; failure = CpuSample.DescribeError(ex.GetType().Name, ex.HResult, DateTimeOffset.UtcNow.ToUnixTimeSeconds()); }
                        if (!temperature.HasValue) { amdReader?.Close(); amdReader = null; }
                    }
                    readings.SetValue(CpuSample.ValueName, CpuSample.Pack(DateTimeOffset.UtcNow.ToUnixTimeSeconds(), temperature), RegistryValueKind.QWord);
                    if (failure != null) readings.SetValue(CpuSample.ErrorName, failure, RegistryValueKind.String);
                    demand.Published();
                    misses = temperature.HasValue ? 0 : misses + 1;
                    await Task.Delay(CpuSample.RetryDelay(vendor != Vendor.Other, misses), stop);
                }
            }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { /* the service stops */ }
            finally
            {
                intelReader?.Close();
                amdReader?.Close();
                readings.DeleteValue(CpuSample.ValueName, false);
                readings.DeleteValue(CpuSample.ErrorName, false);
            }
        }
    }

    protected override void OnStop()
    {
        _stop?.Cancel();
        try { Task.WaitAll([.. new[] { _poll, _frames }.Where(t => t != null).Cast<Task>()], TimeSpan.FromSeconds(10)); }
        catch (AggregateException) { /* the loops end by the cancellation above (or ended earlier); the service stops either way */ }
        _frameService?.Dispose();
        _stop?.Dispose();
    }
}
