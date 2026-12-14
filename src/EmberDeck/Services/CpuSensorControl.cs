using System.Diagnostics;
using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>State of the CPU sensor service as the service manager reports it (read rights only).</summary>
internal enum CpuSensorState { Unknown, Absent, Stopped, Starting, Running }

/// <summary>
/// "Dienst starten" for a CPU sensor service that is installed but stopped (an update or Windows left it so): Windows
/// asks (UAC) whether %SystemRoot%\System32\sc.exe may start exactly the EmberDeck service. Path and arguments are fixed
/// here, nothing comes from the interface, and the service's permissions stay as the setup made them. The answer is
/// the service state read back afterwards, not just "the prompt was confirmed".
/// </summary>
internal static class CpuSensorControl
{
    /// <summary>Answers to the interface ("sensor.startService"): the service runs, the Windows confirmation was
    /// declined, or it has not reached "running" within the time limit. A start Windows refused throws with a message.</summary>
    internal const string Running = "running", Declined = "declined", Pending = "pending";
    internal static readonly TimeSpan Wait = TimeSpan.FromSeconds(60);
    internal static readonly TimeSpan Settle = TimeSpan.FromSeconds(15);

    /// <summary>sc.exe by its full path (never found through PATH).</summary>
    internal static string ScExe { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32", "sc.exe");
    internal const string Arguments = "start " + CpuSample.ServiceName;

    internal static ProcessStartInfo StartInfo() =>
        new(ScExe, Arguments) { UseShellExecute = true, Verb = "runas", WindowStyle = ProcessWindowStyle.Hidden };

    internal static Task<string> RequestAsync() => RequestAsync(Start, Query, Task.Delay, Wait, Settle);

    /// <param name="start">Starts the process and returns its exit code (throws like Process.Start: Win32Exception 1223 when the prompt is declined).</param>
    /// <param name="state">Reads the service state.</param>
    /// <param name="delay">Waits between two reads of the state.</param>
    internal static async Task<string> RequestAsync(Func<ProcessStartInfo, Task<int>> start, Func<CpuSensorState> state, Func<TimeSpan, Task> delay, TimeSpan wait, TimeSpan settle)
    {
        switch (state())
        {
            case CpuSensorState.Absent: throw new InvalidOperationException(CpuSensorAccess.ServiceMissing);
            case CpuSensorState.Running: return Running;
        }
        Task<int> exit;
        try { exit = start(StartInfo()); }
        catch (System.ComponentModel.Win32Exception ex) when (ex.NativeErrorCode == 1223) { return Declined; }
        catch (System.ComponentModel.Win32Exception ex) { Log.Error("cpu-sensor-start", ex); throw new InvalidOperationException("Windows konnte den Start des CPU-Sensordienstes nicht anfragen."); }
        int code;
        try { code = await exit.WaitAsync(wait); }
        catch (TimeoutException) { return Pending; }
        // 1056: it was already running (started by Windows or another program in the meantime).
        if (code is not (0 or 1056))
            throw new InvalidOperationException($"Windows konnte den CPU-Sensordienst nicht starten (Fehler {code}).");
        return await SettleAsync(state, delay, settle);
    }

    /// <summary>After sc.exe: wait until the service runs. Ending at once is said as such (the reason is in the diagnostic
    /// report); still starting after <paramref name="settle"/> is "pending".</summary>
    private static async Task<string> SettleAsync(Func<CpuSensorState> state, Func<TimeSpan, Task> delay, TimeSpan settle)
    {
        var step = TimeSpan.FromMilliseconds(250);
        for (var waited = TimeSpan.Zero; ; waited += step)
        {
            switch (state())
            {
                case CpuSensorState.Running:
                    // The service measures only while the app asks: ask right away, not only at the next renewal.
                    CpuSensorAccess.AskAgain();
                    return Running;
                case CpuSensorState.Stopped:
                    throw new InvalidOperationException("Der CPU-Sensordienst hat sich gleich wieder beendet (Einzelheiten unter „Problem melden“).");
            }
            if (waited >= settle) return Pending;
            await delay(step);
        }
    }

    /// <summary>Not async: an error of Process.Start (prompt declined) has to reach the caller right away.</summary>
    private static Task<int> Start(ProcessStartInfo info)
    {
        var process = Process.Start(info) ?? throw new InvalidOperationException("Windows konnte den Start des CPU-Sensordienstes nicht anfragen.");
        return Finished(process);
        static async Task<int> Finished(Process process)
        {
            using (process) { await process.WaitForExitAsync(); return process.ExitCode; }
        }
    }

    /// <summary>The service state from the service manager (connect and query rights only).</summary>
    internal static CpuSensorState Query()
    {
        var manager = OpenSCManager(null, null, 0x0001); // SC_MANAGER_CONNECT
        if (manager == IntPtr.Zero) return CpuSensorState.Unknown;
        try
        {
            var service = OpenService(manager, CpuSample.ServiceName, 0x0004); // SERVICE_QUERY_STATUS
            if (service == IntPtr.Zero) return Marshal.GetLastWin32Error() == 1060 ? CpuSensorState.Absent : CpuSensorState.Unknown; // ERROR_SERVICE_DOES_NOT_EXIST
            try { return QueryServiceStatus(service, out var status) ? FromWindows(status.CurrentState) : CpuSensorState.Unknown; }
            finally { CloseServiceHandle(service); }
        }
        finally { CloseServiceHandle(manager); }
    }

    /// <summary>SERVICE_STOPPED 1, SERVICE_START_PENDING 2, SERVICE_RUNNING 4; stopping, pausing or paused are not
    /// states "Dienst starten" could help with.</summary>
    internal static CpuSensorState FromWindows(int state) => state switch
    {
        1 => CpuSensorState.Stopped,
        2 => CpuSensorState.Starting,
        4 => CpuSensorState.Running,
        _ => CpuSensorState.Unknown,
    };

    [StructLayout(LayoutKind.Sequential)] private struct ServiceStatus { public int ServiceType, CurrentState, ControlsAccepted, Win32ExitCode, ServiceSpecificExitCode, CheckPoint, WaitHint; }
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "OpenSCManagerW")] private static extern IntPtr OpenSCManager(string? machine, string? database, uint access);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "OpenServiceW")] private static extern IntPtr OpenService(IntPtr manager, string name, uint access);
    [DllImport("advapi32.dll", SetLastError = true)] private static extern bool QueryServiceStatus(IntPtr service, out ServiceStatus status);
    [DllImport("advapi32.dll")] private static extern bool CloseServiceHandle(IntPtr handle);
}
