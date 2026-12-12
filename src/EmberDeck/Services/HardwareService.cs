using System.Runtime.InteropServices;
using System.Net.NetworkInformation;
using LibreHardwareMonitor.Hardware;

namespace EmberDeck.Services;

public record SensorReading(string Id, string Name, string Group, string Kind, string Unit, double? Value);
public sealed class HardwareService : IDisposable
{
    private readonly Computer _computer = new() { IsCpuEnabled = true, IsGpuEnabled = true, IsMemoryEnabled = true, IsStorageEnabled = true, IsMotherboardEnabled = false, IsNetworkEnabled = false };
    private ulong _idle, _kernel, _user;
    private long _networkBytes;
    private DateTimeOffset _lastNetwork = DateTimeOffset.UtcNow;
    private bool _opened;
    private bool? _amd;
    public string? Error { get; private set; }
    public string? CpuTemperatureIssue { get; private set; }
    public SensorReading[] Read()
    {
        var readings = new List<SensorReading>();
        if (GetSystemTimes(out var idle, out var kernel, out var user))
        {
            var total = kernel - _kernel + user - _user;
            if (_kernel != 0 && total > 0) readings.Add(new("windows/cpu/load", "CPU gesamt", "Windows", "Load", "%", Math.Clamp(100d * (total - Math.Min(total, idle - _idle)) / total, 0, 100)));
            _idle = idle; _kernel = kernel; _user = user;
        }
        var memory = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
        if (GlobalMemoryStatusEx(ref memory))
        {
            readings.Add(new("windows/ram/load", "RAM belegt", "Windows", "Load", "%", memory.MemoryLoad));
            readings.Add(new("windows/ram/used", "RAM belegt", "Windows", "Data", "GB", (memory.TotalPhys - memory.AvailPhys) / 1073741824d));
            readings.Add(new("windows/ram/total", "RAM gesamt", "Windows", "Data", "GB", memory.TotalPhys / 1073741824d));
        }
        try
        {
            if (!_opened) { _computer.Open(); _opened = true; }
            var storageNow = StorageDue(_storageAt, DateTimeOffset.UtcNow, StorageShown());
            if (storageNow) _storageAt = DateTimeOffset.UtcNow;
            foreach (var hardware in _computer.Hardware) ReadHardware(hardware, readings, hardware.HardwareType != HardwareType.Storage || storageNow);
        }
        catch (Exception ex) { Error = "Einige Hardware-Sensoren sind nicht zugänglich. Windows-Messwerte bleiben verfügbar."; Log.Error("sensors", ex); AppControl.Record("modules", ex); }
        var service = CpuSensorAccess.Read();
        var amd = _amd ??= CpuSensorAccess.Vendor == "AuthenticAMD";
        if (amd) DropImplausibleAmdTemperatures(readings);
        if (service.Temperature is int temperature) MergeServiceTemperature(readings, temperature, amd);
        var temperatures = readings.Where(s => (s.Id.StartsWith("/intelcpu/", StringComparison.Ordinal) || s.Id.StartsWith("/amdcpu/", StringComparison.Ordinal)) && s.Kind == "Temperature" && !s.Name.Contains("Distance", StringComparison.OrdinalIgnoreCase));
        CpuTemperatureIssue = temperatures.Any(s => s.Value != null) ? null : service.Issue;
        foreach (var drive in DriveInfo.GetDrives().Where(x => FixedAndReady(x.DriveType, () => x.IsReady)))
            readings.Add(new("drive/" + drive.Name, drive.Name + " belegt", "Laufwerke", "Load", "%", 100d * (drive.TotalSize - drive.TotalFreeSpace) / drive.TotalSize));
        // Shared with the network widget's reader in the same update (one adapter enumeration per update); only real
        // adapters with a gateway count (see CountsForThroughput).
        var adapters = NetworkSnapshot.Current();
        var now = adapters.Length > 0 ? adapters[0].At : DateTimeOffset.UtcNow;
        var bytes = adapters.Where(a => CountsForThroughput(a.Interface.NetworkInterfaceType, a.Interface.Description, a.Interface.GetIPProperties().GatewayAddresses.Count > 0)).Sum(a => a.Received + a.Sent);
        if (_networkBytes > 0 && now > _lastNetwork && bytes >= _networkBytes)
            readings.Add(new("windows/network/rate", "Netzwerk gesamt", "Windows", "Throughput", "MB/s", (bytes - _networkBytes) / (now - _lastNetwork).TotalSeconds / 1_000_000));
        _networkBytes = bytes; _lastNetwork = now;
        return readings.ToArray();
    }
    /// <summary>The service's package temperature fills the in-process sensor LibreHardwareMonitor lists without a
    /// value (the app runs without administrator rights), or is added as its own sensor: "CPU Package" on Intel,
    /// "CPU (Tctl/Tdie)" on AMD Ryzen. When the service has a value it wins, also over an in-process value.</summary>
    internal static void MergeServiceTemperature(List<SensorReading> readings, int temperature, bool amd)
    {
        var prefix = amd ? "/amdcpu/" : "/intelcpu/";
        var index = readings.FindIndex(s => s.Id.StartsWith(prefix, StringComparison.Ordinal) && s.Kind == "Temperature"
            && (amd ? (s.Name.Contains("Tctl", StringComparison.OrdinalIgnoreCase) || s.Name.Contains("Tdie", StringComparison.OrdinalIgnoreCase)) && !s.Name.StartsWith("CCD", StringComparison.OrdinalIgnoreCase)
                    : s.Name == "CPU Package"));
        if (index < 0)
            readings.Add(amd ? new("/amdcpu/0/temperature/package", "CPU (Tctl/Tdie)", "AMD CPU", "Temperature", "°C", temperature)
                             : new("/intelcpu/0/temperature/package", "CPU Package", "Intel CPU", "Temperature", "°C", temperature));
        else
            readings[index] = readings[index] with { Value = temperature };
    }

    /// <summary>Only real adapters with a gateway count: virtual ones (Hyper-V/WSL switches, VPN and tunnel adapters)
    /// carry the same traffic again and would double the value.</summary>
    internal static bool CountsForThroughput(NetworkInterfaceType type, string description, bool gateway) =>
        gateway && type is NetworkInterfaceType.Ethernet or NetworkInterfaceType.Wireless80211 or NetworkInterfaceType.GigabitEthernet or NetworkInterfaceType.FastEthernetT or NetworkInterfaceType.FastEthernetFx
        && !System.Text.RegularExpressions.Regex.IsMatch(description, "Hyper-V|vEthernet|Virtual|VPN|TAP-|WireGuard|Tunnel", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// <summary>The type first: asking a disconnected network drive whether it is ready can block for a long time.</summary>
    internal static bool FixedAndReady(DriveType type, Func<bool> ready) => type == DriveType.Fixed && ready();

    /// <summary>An AMD Ryzen temperature of 0 °C or below is a register read without a driver, never a real value:
    /// it counts as "no value", so the service value can fill it and the hint about the missing sensor stays.</summary>
    internal static void DropImplausibleAmdTemperatures(List<SensorReading> readings)
    {
        for (var i = 0; i < readings.Count; i++)
            if (readings[i].Id.StartsWith("/amdcpu/", StringComparison.Ordinal) && readings[i].Kind == "Temperature" && readings[i].Value <= 0)
                readings[i] = readings[i] with { Value = null };
    }

    /// <summary>True while something on screen shows drive values (demand "storage"); then drive sensors follow the
    /// 2-second update. Otherwise they are read once a minute, which is enough for temperature warnings.</summary>
    public Func<bool> StorageShown { get; set; } = () => false;
    internal static readonly TimeSpan StorageInterval = TimeSpan.FromSeconds(60);
    private DateTimeOffset _storageAt;
    /// <summary>LibreHardwareMonitor's drive update asks every NVMe/SMART device; only when shown or once a minute.</summary>
    internal static bool StorageDue(DateTimeOffset last, DateTimeOffset now, bool shown) =>
        shown || last == default || now < last || now - last >= StorageInterval;

    /// <param name="update">False: keep the last values (LibreHardwareMonitor keeps them on the sensors).</param>
    private static void ReadHardware(IHardware hardware, List<SensorReading> readings, bool update = true)
    {
        if (update) hardware.Update();
        foreach (var sensor in hardware.Sensors)
        {
            var unit = sensor.SensorType switch { SensorType.Temperature => "°C", SensorType.Load or SensorType.Control or SensorType.Level => "%", SensorType.Power => "W", SensorType.Clock => "MHz", SensorType.Fan => "RPM", SensorType.Data => "GB", SensorType.SmallData => "MB", SensorType.Throughput => "B/s", SensorType.Voltage => "V", _ => sensor.SensorType.ToString() };
            readings.Add(new(sensor.Identifier.ToString(), sensor.Name, hardware.Name, sensor.SensorType.ToString(), unit, sensor.Value is float f && float.IsFinite(f) ? f : null));
        }
        foreach (var child in hardware.SubHardware) ReadHardware(child, readings, update);
    }
    public void Dispose() { _computer.Close(); }
    [DllImport("kernel32.dll")] private static extern bool GetSystemTimes(out ulong idle, out ulong kernel, out ulong user);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);
    [StructLayout(LayoutKind.Sequential)] private struct MemoryStatus { public uint Length, MemoryLoad; public ulong TotalPhys, AvailPhys, TotalPageFile, AvailPageFile, TotalVirtual, AvailVirtual, AvailExtendedVirtual; }
}
