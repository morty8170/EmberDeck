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
                var status = Pdh.Collect(_query);
                // No instance at all (no process uses a graphics engine right now) is no failure.
                if (status != 0 && status != Pdh.NoData) throw new InvalidOperationException($"PdhCollectQueryData: 0x{status:X8}");
                var memory = Dedicated(Pdh.Items(_memory, Pdh.FmtLarge));
                if (!_collected) { _collected = true; return (null, memory, null); }
                return (Utilization(Pdh.Items(_engine, Pdh.FmtDouble | Pdh.FmtNoCap100)), memory, null);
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
        _query = Pdh.Open();
        _opened = true;
        _engine = Pdh.Add(_query, EnginePath);
        _memory = Pdh.Add(_query, MemoryPath);
    }

    private void CloseQuery()
    {
        Pdh.Close(_query);
        _query = _engine = _memory = IntPtr.Zero;
        _opened = _collected = false;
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
}
