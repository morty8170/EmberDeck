using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>
/// The processor's clock without a kernel driver, for PCs where the sensor library reads none. As the Task Manager does it:
/// each processor's nominal clock times Windows' counter "% Processor Performance" (above 100 % with turbo). Where that
/// counter is missing (some virtual machines) or fails for a while, only the clock of the current power state is left,
/// which often stays at the base clock: <see cref="Clocks.Estimated"/>. The counter is tried again after a minute.
/// </summary>
/// <param name="performance">Tests: the counter's values, null for the first reading after opening (null: Windows').</param>
/// <param name="processors">Tests: nominal and current clock of each processor (null: Windows').</param>
internal sealed class WindowsCpuClock(Func<IReadOnlyList<(string Instance, double Value)>?>? performance = null,
    Func<IReadOnlyList<(uint Nominal, uint Current)>>? processors = null, Func<DateTimeOffset>? now = null) : IDisposable
{
    internal const string PerformancePath = @"\Processor Information(*)\% Processor Performance";
    /// <param name="Mhz">One clock per logical processor; empty when there is no reading (yet).</param>
    internal readonly record struct Clocks(IReadOnlyList<double> Mhz, bool Estimated);

    private IntPtr _query, _performance;
    private bool _collected, _failed;
    private DateTimeOffset _retryAt;
    internal static readonly TimeSpan RetryAfter = TimeSpan.FromMinutes(1);
    private readonly Func<DateTimeOffset> _now = now ?? (() => DateTimeOffset.UtcNow);

    public Clocks Read()
    {
        var clocks = (processors ?? Processors)();
        if (!_failed || _now() >= _retryAt)
            try
            {
                if ((performance ?? Collect)() is { } values)
                {
                    var mhz = FromPerformance(values, [.. clocks.Select(p => p.Nominal)]);
                    if (mhz.Count > 0) { _failed = false; return new(mhz, false); }
                }
                // The counter is a rate: no value with the first reading after opening. After a failure the estimate stays
                // until there is one, so the display does not go empty every minute.
                else if (!_failed) return new([], false);
            }
            catch (Exception ex) when (ex is InvalidOperationException or DllNotFoundException or EntryPointNotFoundException)
            {
                Log.Warn("cpu-clock", ex);
                Close();
                _failed = true;
                _retryAt = _now() + RetryAfter;
            }
        return new([.. clocks.Select(p => (double)p.Current)], true);
    }

    private IReadOnlyList<(string Instance, double Value)>? Collect()
    {
        if (_query == IntPtr.Zero) { _query = Pdh.Open(); _performance = Pdh.Add(_query, PerformancePath); }
        var status = Pdh.Collect(_query);
        if (status != 0) throw new InvalidOperationException($"PdhCollectQueryData: 0x{status:X8}");
        if (!_collected) { _collected = true; return null; }
        return Pdh.Items(_performance, Pdh.FmtDouble | Pdh.FmtNoCap100);
    }

    /// <summary>The counter's instances ("0,5": group and number; "_Total" and "0,_Total" are sums) in the order Windows
    /// counts the processors, times their nominal clocks. A parked processor reports 0 and is left out.</summary>
    internal static List<double> FromPerformance(IEnumerable<(string Instance, double Value)> items, IReadOnlyList<uint> nominal)
    {
        var processors = new List<(int Group, int Number, double Value)>();
        foreach (var (instance, value) in items)
            if (instance.Split(',') is [var group, var number] && int.TryParse(group, out var g) && int.TryParse(number, out var n)) processors.Add((g, n, value));
        // Another number of processors than nominal clocks (a change while running): no guess which clock belongs to which.
        if (processors.Count != nominal.Count) return [];
        return [.. processors.OrderBy(p => p.Group).ThenBy(p => p.Number).Select((p, i) => p.Value / 100 * nominal[i]).Where(mhz => double.IsFinite(mhz) && mhz > 0)];
    }

    private static IReadOnlyList<(uint Nominal, uint Current)> Processors()
    {
        const int processorInformation = 11;
        var processors = new ProcessorPower[GetActiveProcessorCount(ushort.MaxValue)];
        return processors.Length == 0 || CallNtPowerInformation(processorInformation, IntPtr.Zero, 0, processors,
            (uint)(processors.Length * Marshal.SizeOf<ProcessorPower>())) != 0 ? [] : [.. processors.Select(p => (p.MaxMhz, p.CurrentMhz))];
    }

    private void Close() { Pdh.Close(_query); _query = _performance = IntPtr.Zero; _collected = false; }
    public void Dispose() => Close();

    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessorPower { public uint Number, MaxMhz, CurrentMhz, MhzLimit, MaxIdleState, CurrentIdleState; }
    [DllImport("kernel32.dll")] private static extern uint GetActiveProcessorCount(ushort group);
    [DllImport("powrprof.dll")] private static extern int CallNtPowerInformation(int level, IntPtr input, uint inputSize,
        [Out] ProcessorPower[] output, uint outputSize);
}
