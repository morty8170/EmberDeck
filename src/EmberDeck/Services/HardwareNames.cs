using System.Management;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>Model names for the system widgets, read once in the background and then kept (hardware does not change
/// while EmberDeck runs): the processor from the registry, memory type and speed from WMI (Win32_PhysicalMemory). Only
/// local reads; nothing leaves the PC.</summary>
public static class HardwareNames
{
    private static object? _names;
    private static int _started;

    /// <summary>The names once read; null until the first background read finished.</summary>
    public static object? Current
    {
        get
        {
            if (Interlocked.Exchange(ref _started, 1) == 0) _ = Task.Run(() => _names = new { cpu = Processor(), memory = Memory() });
            return _names;
        }
    }

    private static string? Processor()
    {
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            return (key?.GetValue("ProcessorNameString") as string)?.Trim() is { Length: > 0 } name ? name : null;
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException) { Log.Error("hardware-names", ex); return null; }
    }

    private static string? Memory()
    {
        try
        {
            var modules = new List<(uint Type, uint Speed)>();
            using var searcher = new ManagementObjectSearcher("SELECT SMBIOSMemoryType, ConfiguredClockSpeed, Speed FROM Win32_PhysicalMemory");
            foreach (ManagementObject module in searcher.Get())
                using (module)
                {
                    var type = Convert.ToUInt32(module["SMBIOSMemoryType"] ?? 0u);
                    var speed = Convert.ToUInt32(module["ConfiguredClockSpeed"] ?? 0u);
                    if (speed == 0) speed = Convert.ToUInt32(module["Speed"] ?? 0u);
                    modules.Add((type, speed));
                }
            return MemoryLabel(modules);
        }
        catch (Exception ex) when (ex is ManagementException or UnauthorizedAccessException or System.Runtime.InteropServices.COMException or InvalidCastException or FormatException or OverflowException)
        { Log.Error("hardware-names", ex); return null; }
    }

    /// <summary>"DDR5-6000" from the memory modules: the type all modules share (SMBIOS memory type) and the slowest
    /// speed (mixed modules run at the slowest). Unknown type: only the speed ("6000 MT/s"); nothing known: null.</summary>
    internal static string? MemoryLabel(IReadOnlyCollection<(uint Type, uint Speed)> modules)
    {
        if (modules.Count == 0) return null;
        var types = modules.Select(m => MemoryType(m.Type)).Distinct().ToArray();
        var type = types.Length == 1 ? types[0] : null;
        var speeds = modules.Select(m => m.Speed).Where(s => s is > 0 and < 20000).ToArray();
        var speed = speeds.Length > 0 ? speeds.Min() : 0u;
        if (type != null) return speed > 0 ? $"{type}-{speed}" : type;
        return speed > 0 ? $"{speed} MT/s" : null;
    }

    internal static string? MemoryType(uint smbios) => smbios switch
    {
        20 => "DDR", 21 => "DDR2", 24 => "DDR3", 26 => "DDR4", 34 => "DDR5",
        27 => "LPDDR", 28 => "LPDDR2", 29 => "LPDDR3", 30 => "LPDDR4", 35 => "LPDDR5",
        _ => null,
    };
}
