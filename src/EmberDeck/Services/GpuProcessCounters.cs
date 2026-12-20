using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>
/// Graphics load and dedicated video memory per process, from Windows' own performance counters "GPU Engine" (utilization
/// per engine of every process) and "GPU Process Memory" (video memory per process), as the Task Manager shows them. Read
/// through PDH with the counters' English names (any Windows language), without administrator rights. The query is opened
/// with the first reading and closed with <see cref="Close"/> (the hardware detail views closed), so nothing is counted
/// while no detail view is open. The load is a rate: the first reading after opening has none yet. A PC whose graphics
/// driver offers no such counters (old drivers, virtual machines) gets <see cref="Unavailable"/> until the next opening.
/// </summary>
internal sealed partial class GpuProcessCounters : IDisposable
{
    internal const string EnginePath = @"\GPU Engine(*)\Utilization Percentage";
    internal const string MemoryPath = @"\GPU Process Memory(*)\Dedicated Usage";
    /// <summary>Host text (German, English in en-host.ts).</summary>
    internal const string Unavailable = "Windows liefert auf diesem PC keine Grafikwerte je Programm.";

    private readonly Lock _gate = new();
    private IntPtr _query, _engine, _memory;
    private bool _opened, _collected;
    private string? _error;

    /// <summary>One reading: graphics load in % per process id (null on the first reading after opening) and dedicated
    /// video memory in bytes per process id, or why there are none.</summary>
    public (Dictionary<int, double>? Gpu, Dictionary<int, long>? Vram, string? Error) Read()
    {
        lock (_gate)
        {
            if (_error != null) return (null, null, _error);
            try
            {
                if (!_opened) Open();
                var status = PdhCollectQueryData(_query);
                // No instance at all (no process uses a graphics engine right now) is no failure.
                if (status != 0 && status != PdhNoData) throw new InvalidOperationException($"PdhCollectQueryData: 0x{status:X8}");
                var memory = Dedicated(Items(_memory, PdhFmtLarge));
                if (!_collected) { _collected = true; return (null, memory, null); }
                return (Utilization(Items(_engine, PdhFmtDouble | PdhFmtNoCap100)), memory, null);
            }
            catch (Exception ex) when (ex is InvalidOperationException or DllNotFoundException or EntryPointNotFoundException)
            {
                Log.Warn("gpu-processes", ex);
                CloseQuery();
                _error = Unavailable;
                return (null, null, _error);
            }
        }
    }

    /// <summary>Closes the query and forgets a failure (the next opening tries again).</summary>
    public void Close()
    {
        lock (_gate) { CloseQuery(); _error = null; }
    }

    public void Dispose() => Close();

    private void Open()
    {
        Check(PdhOpenQueryW(null, IntPtr.Zero, out _query), "PdhOpenQuery");
        _opened = true;
        Check(PdhAddEnglishCounterW(_query, EnginePath, IntPtr.Zero, out _engine), "GPU Engine");
        Check(PdhAddEnglishCounterW(_query, MemoryPath, IntPtr.Zero, out _memory), "GPU Process Memory");
    }

    private void CloseQuery()
    {
        if (_query != IntPtr.Zero) _ = PdhCloseQuery(_query);
        _query = _engine = _memory = IntPtr.Zero;
        _opened = _collected = false;
    }

    private static void Check(uint status, string what)
    {
        if (status != 0) throw new InvalidOperationException($"{what}: 0x{status:X8}");
    }

    /// <summary>Every instance of a counter with its value (instances Windows marks as not valid yet are left out).</summary>
    private static List<(string Instance, double Value)> Items(IntPtr counter, uint format)
    {
        var list = new List<(string, double)>();
        uint size = 0;
        var status = PdhGetFormattedCounterArrayW(counter, format, ref size, out _, IntPtr.Zero);
        if (status == PdhNoData || size == 0) return list;
        if (status != PdhMoreData) throw new InvalidOperationException($"PdhGetFormattedCounterArray: 0x{status:X8}");
        var buffer = Marshal.AllocHGlobal((int)size);
        try
        {
            status = PdhGetFormattedCounterArrayW(counter, format, ref size, out var count, buffer);
            if (status == PdhNoData) return list;
            if (status != 0) throw new InvalidOperationException($"PdhGetFormattedCounterArray: 0x{status:X8}");
            for (var i = 0; i < count; i++)
            {
                var item = buffer + i * ItemSize;
                var name = Marshal.PtrToStringUni(Marshal.ReadIntPtr(item));
                var cstatus = (uint)Marshal.ReadInt32(item, 8);
                if (name == null || (cstatus != PdhCStatusValidData && cstatus != PdhCStatusNewData)) continue;
                var value = (format & PdhFmtLarge) != 0 ? Marshal.ReadInt64(item, 16) : BitConverter.Int64BitsToDouble(Marshal.ReadInt64(item, 16));
                list.Add((name, value));
            }
        }
        finally { Marshal.FreeHGlobal(buffer); }
        return list;
    }

    /// <summary>A counter instance: "pid_1234_luid_0x00000000_0x0000D1A5_phys_0_eng_3_engtype_VideoDecode" (an engine of a
    /// process) or "pid_1234_luid_0x00000000_0x0000D1A5_phys_0" (a process's memory on an adapter).</summary>
    internal readonly record struct Instance(int Pid, string Adapter, int Physical, int? Engine, string? EngineType);

    internal static bool TryParse(string name, out Instance instance)
    {
        var m = InstancePattern().Match(name);
        if (!m.Success || !int.TryParse(m.Groups[1].Value, out var pid) || !int.TryParse(m.Groups[3].Value, out var physical))
        {
            instance = default;
            return false;
        }
        int? engine = m.Groups[4].Success && int.TryParse(m.Groups[4].Value, out var e) ? e : null;
        instance = new Instance(pid, m.Groups[2].Value.ToLowerInvariant(), physical, engine, m.Groups[5].Success ? m.Groups[5].Value : null);
        return true;
    }

    /// <summary>Graphics load per process as the Task Manager counts it: the busiest engine of the process (its share of
    /// that engine's time), across all adapters, at most 100 %.</summary>
    internal static Dictionary<int, double> Utilization(IEnumerable<(string Instance, double Value)> items)
    {
        var perEngine = new Dictionary<(int Pid, string Adapter, int Physical, int Engine), double>();
        foreach (var (name, value) in items)
            if (TryParse(name, out var i) && i.Engine is { } engine && double.IsFinite(value) && value > 0)
                perEngine[(i.Pid, i.Adapter, i.Physical, engine)] = perEngine.GetValueOrDefault((i.Pid, i.Adapter, i.Physical, engine)) + value;
        return perEngine.GroupBy(p => p.Key.Pid).ToDictionary(g => g.Key, g => Math.Min(100, g.Max(p => p.Value)));
    }

    /// <summary>Dedicated video memory in bytes per process, added up over the adapters.</summary>
    internal static Dictionary<int, long> Dedicated(IEnumerable<(string Instance, double Value)> items)
    {
        var memory = new Dictionary<int, long>();
        foreach (var (name, value) in items)
            if (TryParse(name, out var i) && i.Engine == null && double.IsFinite(value) && value > 0)
                memory[i.Pid] = memory.GetValueOrDefault(i.Pid) + (long)value;
        return memory;
    }

    [GeneratedRegex(@"^pid_(\d+)_luid_(0x[0-9a-fA-F]+_0x[0-9a-fA-F]+)_phys_(\d+)(?:_eng_(\d+)_engtype_(.*))?$")]
    private static partial Regex InstancePattern();

    private const uint PdhFmtDouble = 0x00000200, PdhFmtLarge = 0x00000400, PdhFmtNoCap100 = 0x00008000;
    private const uint PdhMoreData = 0x800007D2, PdhNoData = 0x800007D5, PdhCStatusValidData = 0, PdhCStatusNewData = 1;
    /// <summary>PDH_FMT_COUNTERVALUE_ITEM_W on x64: the name's pointer, then status (4 bytes, 4 padding) and the value.</summary>
    private const int ItemSize = 24;

    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] private static extern uint PdhOpenQueryW(string? dataSource, IntPtr userData, out IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] private static extern uint PdhAddEnglishCounterW(IntPtr query, string path, IntPtr userData, out IntPtr counter);
    [DllImport("pdh.dll")] private static extern uint PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] private static extern uint PdhGetFormattedCounterArrayW(IntPtr counter, uint format, ref uint bufferSize, out uint itemCount, IntPtr buffer);
    [DllImport("pdh.dll")] private static extern uint PdhCloseQuery(IntPtr query);
}
