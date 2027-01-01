using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>One value of the hardware history: its key (<see cref="HistoryMetrics"/>), unit and reading (null: none).</summary>
public readonly record struct HistorySample(string Key, string Unit, double? Value);

/// <summary>A series of the hardware history as "hardware.history" answers it: the values at the answer's times (null:
/// no reading, or a gap), and lowest, average and highest value of every reading in the hour (not of the thinned points).</summary>
public sealed record HistorySeries(string Unit, double?[] Values, double? Min, double? Avg, double? Max);

/// <summary>"hardware.history": the series of one group at shared times (Unix ms), oldest first.</summary>
public sealed record HistoryAnswer(long Now, long From, long[] Times, Dictionary<string, HistorySeries> Series);

/// <summary>
/// About the last hour of a fixed set of hardware values (<see cref="HistoryMetrics"/>), in memory only and never written
/// to disk. Fed with every sensor reading of the regular update (every 2 s while something shows sensors, otherwise every
/// 15 s), so it costs one row per reading. Strictly bounded: <see cref="Capacity"/> rows (one hour at 2 s) of at most
/// <see cref="MaxSeries"/> values (about 300 KB at most); older rows are overwritten and rows older than an hour are not
/// answered. Where nothing was read for longer than <see cref="GapAfter"/> (PC asleep, EmberDeck closed or hanging), a
/// gap row keeps the charts from drawing a line over that time. Thread-safe.
/// The frame rate (group "fps") comes with every update instead (<see cref="Frame"/>): each row takes the average and the
/// lowest reading since the row before, as the two series <see cref="HistoryMetrics.FpsAverage"/> and
/// <see cref="HistoryMetrics.FpsLow"/>. An answer averages the first per time slice and takes the lowest of the second, so
/// a drop of a second is still there after an hour has become 360 points.
/// </summary>
public sealed class SensorHistory
{
    public const int Capacity = 1800;
    public const int MaxSeries = 40;
    /// <summary>Most points one answer gives per series (the readings are thinned to it, averaged per time slice).</summary>
    public const int MaxPoints = 360;
    public static readonly TimeSpan Window = TimeSpan.FromHours(1);
    /// <summary>More than this between two readings is a gap (the slow pace without a shown sensor is 15 s, the hidden
    /// update 10 s, so two missed readings in a row still are no gap).</summary>
    public static readonly TimeSpan GapAfter = TimeSpan.FromSeconds(40);
    /// <summary>The groups "hardware.history" answers.</summary>
    public static readonly string[] Groups = ["cpu", "gpu", "ram", "net", "fps"];

    /// <summary>The frame rate since the last row: how many readings, their sum and the lowest.</summary>
    private (int Count, double Sum, double Low) _frames;
    private const long GapRow = long.MinValue;
    private readonly Lock _gate = new();
    private readonly long[] _times = new long[Capacity];
    private readonly Dictionary<string, Series> _series = new(StringComparer.Ordinal);
    private int _next, _count;
    private long _last;

    private sealed class Series
    {
        public Series(string unit) { Unit = unit; Array.Fill(Values, float.NaN); }
        public string Unit;
        public readonly float[] Values = new float[Capacity];
    }

    /// <summary>Rows held now (tests).</summary>
    internal int Count { get { lock (_gate) return _count; } }
    /// <summary>Series held now (tests).</summary>
    internal int SeriesCount { get { lock (_gate) return _series.Count; } }

    /// <summary>One reading at <paramref name="atMs"/> (Unix ms). A reading at the same time as the last one is ignored; a
    /// clock that went back starts the history over (the old rows would sort wrongly).</summary>
    public void Append(long atMs, IReadOnlyList<HistorySample> sample)
    {
        lock (_gate)
        {
            if (_count > 0 && atMs < _last) Clear();
            if (_count > 0 && atMs == _last) return;
            // What was read before a gap, or all through it, belongs to no row after it.
            if (_count > 0 && atMs - _last > (long)GapAfter.TotalMilliseconds) { Write(GapRow, null); _frames = default; }
            Write(atMs, _frames is { Count: > 0 } f
                ? [.. sample, new(HistoryMetrics.FpsAverage, "FPS", f.Sum / f.Count), new(HistoryMetrics.FpsLow, "FPS", f.Low)] : sample);
            _frames = default;
            _last = atMs;
        }
    }

    /// <summary>The running game's frame rate as an update just read it; null (no game, or no frames of it) is no reading, so
    /// that time stays a gap and never becomes a 0. It joins the next row.</summary>
    public void Frame(double? fps)
    {
        if (fps is not { } value || !double.IsFinite(value) || value <= 0) return;
        lock (_gate) _frames = (_frames.Count + 1, _frames.Sum + value, _frames.Count == 0 ? value : Math.Min(_frames.Low, value));
    }

    /// <summary>Forgets everything (tests, a clock that went back).</summary>
    public void Clear()
    {
        lock (_gate)
        {
            _series.Clear();
            _next = 0; _count = 0; _last = 0; _frames = default;
        }
    }

    private void Write(long time, IReadOnlyList<HistorySample>? sample)
    {
        var slot = _next;
        _times[slot] = time;
        foreach (var series in _series.Values) series.Values[slot] = float.NaN;
        if (sample != null)
            foreach (var (key, unit, value) in sample)
            {
                if (value is not { } v || !double.IsFinite(v)) continue;
                if (!_series.TryGetValue(key, out var series))
                {
                    if (_series.Count >= MaxSeries) continue;
                    _series[key] = series = new Series(unit);
                }
                series.Unit = unit;
                series.Values[slot] = (float)v;
            }
        _next = (slot + 1) % Capacity;
        _count = Math.Min(_count + 1, Capacity);
    }

    /// <summary>The group's series of the last hour before <paramref name="nowMs"/>, thinned to at most
    /// <paramref name="points"/> points: the readings of each time slice averaged into one point (a series of lowest values:
    /// their lowest), a gap as a point without values (the chart breaks its line there), a slice without readings left out.</summary>
    public HistoryAnswer Query(string group, long nowMs, int points = MaxPoints)
    {
        points = Math.Clamp(points, 10, MaxPoints);
        var from = nowMs - (long)Window.TotalMilliseconds;
        var step = Window.TotalMilliseconds / points;
        lock (_gate)
        {
            var keys = _series.Keys.Where(key => HistoryMetrics.GroupOf(key) == group).Order(StringComparer.Ordinal).ToArray();
            var columns = keys.Select(key => _series[key]).ToArray();
            var lowest = keys.Select(key => key == HistoryMetrics.FpsLow).ToArray();
            var times = new List<long>();
            var values = keys.Select(_ => new List<double?>()).ToArray();
            var stats = keys.Select(_ => (Min: double.PositiveInfinity, Max: double.NegativeInfinity, Sum: 0d, N: 0)).ToArray();
            var sums = new double[keys.Length];
            var counts = new int[keys.Length];
            long timeSum = 0; var timeCount = 0; var bucket = -1;
            var lastWasGap = true;

            void Flush()
            {
                if (timeCount == 0) return;
                times.Add(timeSum / timeCount);
                for (var k = 0; k < keys.Length; k++) values[k].Add(counts[k] == 0 ? null : Round(lowest[k] ? sums[k] : sums[k] / counts[k]));
                Array.Clear(sums); Array.Clear(counts);
                timeSum = 0; timeCount = 0;
                lastWasGap = false;
            }

            for (var i = 0; i < _count; i++)
            {
                var slot = (_next - _count + i + Capacity) % Capacity;
                var time = _times[slot];
                if (time == GapRow)
                {
                    Flush();
                    // A gap between two shown points only: none before the first point or twice in a row.
                    if (!lastWasGap) { times.Add(times[^1] + 1); foreach (var list in values) list.Add(null); lastWasGap = true; }
                    continue;
                }
                if (time < from || time > nowMs) continue;
                var index = (int)Math.Min(points - 1, (time - from) / step);
                if (index != bucket) { Flush(); bucket = index; }
                timeSum += time; timeCount++;
                for (var k = 0; k < keys.Length; k++)
                {
                    var v = columns[k].Values[slot];
                    if (float.IsNaN(v)) continue;
                    sums[k] = lowest[k] && counts[k] > 0 ? Math.Min(sums[k], v) : sums[k] + v; counts[k]++;
                    var s = stats[k];
                    stats[k] = (Math.Min(s.Min, v), Math.Max(s.Max, v), s.Sum + v, s.N + 1);
                }
            }
            Flush();
            // A gap at the very end is no gap between two points.
            if (lastWasGap && times.Count > 0)
            {
                times.RemoveAt(times.Count - 1);
                foreach (var list in values) list.RemoveAt(list.Count - 1);
            }
            var series = new Dictionary<string, HistorySeries>(StringComparer.Ordinal);
            for (var k = 0; k < keys.Length; k++)
            {
                var s = stats[k];
                series[keys[k]] = new HistorySeries(columns[k].Unit, [.. values[k]],
                    s.N == 0 ? null : Round(s.Min), s.N == 0 ? null : Round(s.Sum / s.N), s.N == 0 ? null : Round(s.Max));
            }
            return new HistoryAnswer(nowMs, from, [.. times], series);
        }
    }

    /// <summary>Fewer digits for the answer: whole numbers from 100 on (rates in bytes per second, clocks, fans), two
    /// decimals below.</summary>
    internal static double Round(double value) => Math.Round(value, Math.Abs(value) >= 100 ? 0 : 2);
}

/// <summary>
/// Which values the hardware history keeps (a fixed set, the detail views' charts): processor load, temperature, average
/// core clock and package power; memory use; download, upload and ping; per graphics adapter (at most four) its main load,
/// temperature, core clock, power, fan and video memory in use. Keys: "cpu.load", "ram.used", "net.down" …; a graphics
/// adapter's start the same way as its sensor ids ("/gpu-nvidia/0|load"), so the interface finds the adapter of a
/// sensor row (a device gets the adapter part as its sensor ids, RemoteProjection.HardwareHistory). The frame rate of the
/// running game comes on its own way (<see cref="SensorHistory.Frame"/>).
/// </summary>
public static partial class HistoryMetrics
{
    public const int MaxAdapters = 4;
    /// <summary>The frame rate of the running game: its average and its lowest reading in the time a point stands for.</summary>
    public const string FpsAverage = "fps.avg", FpsLow = "fps.low";

    /// <summary>The group of a key ("cpu", "gpu", "ram", "net", "fps"), or "" for none.</summary>
    public static string GroupOf(string key) =>
        key.StartsWith("/gpu-", StringComparison.Ordinal) ? "gpu" : key.IndexOf('.') is var dot and > 0 ? key[..dot] : "";

    /// <summary>The adapter of a graphics sensor id: "/gpu-nvidia/0/load/0" → "/gpu-nvidia/0"; null for any other id.</summary>
    public static string? AdapterOf(string id) => AdapterPattern().Match(id) is { Success: true } m ? m.Groups[1].Value : null;

    /// <summary>The history's values of one sensor reading. <paramref name="network"/>: download and upload in bytes per
    /// second (HardwareService.NetworkRates); <paramref name="ping"/>: the internet ping in ms while one is measured.</summary>
    public static List<HistorySample> From(IReadOnlyList<SensorReading> readings, (double? Down, double? Up) network, double? ping)
    {
        var sample = new List<HistorySample>(24);
        double? Value(string id) => readings.FirstOrDefault(s => s.Id == id)?.Value;
        sample.Add(new("cpu.load", "%", Value("windows/cpu/load")));
        sample.Add(new("cpu.temp", "°C", ProcessorTemperature(readings)?.Value));
        var cpu = readings.Where(s => s.Id.StartsWith("/intelcpu/", StringComparison.Ordinal) || s.Id.StartsWith("/amdcpu/", StringComparison.Ordinal)).ToList();
        var clocks = HardwareService.CoreClocks(cpu);
        sample.Add(new("cpu.clock", "MHz", clocks.Length > 0 ? clocks.Average() : Value("windows/cpu/clock/0")));
        var power = cpu.Where(s => s.Kind == "Power" && s.Value != null).ToList();
        sample.Add(new("cpu.power", "W", (power.FirstOrDefault(s => s.Name.Contains("Package", StringComparison.OrdinalIgnoreCase)) ?? power.FirstOrDefault())?.Value));
        sample.Add(new("ram.load", "%", Value("windows/ram/load")));
        sample.Add(new("ram.used", "GB", Value("windows/ram/used")));
        sample.Add(new("net.down", "B/s", network.Down));
        sample.Add(new("net.up", "B/s", network.Up));
        sample.Add(new("net.ping", "ms", ping));
        foreach (var adapter in readings.Select(s => AdapterOf(s.Id)).OfType<string>().Distinct(StringComparer.Ordinal).Take(MaxAdapters))
        {
            var own = readings.Where(s => s.Id.StartsWith(adapter + "/", StringComparison.Ordinal) && s.Value != null).ToList();
            SensorReading? Find(string kind, string pattern) => own.FirstOrDefault(s => s.Kind == kind && Regex.IsMatch(s.Name, pattern, RegexOptions.IgnoreCase));
            sample.Add(new(adapter + "|load", "%", Find("Load", "gpu core|gpu total|d3d 3d")?.Value));
            sample.Add(new(adapter + "|temp", "°C", (Find("Temperature", "^gpu core$|gpu temperature") ?? Find("Temperature", "hot.?spot"))?.Value));
            sample.Add(new(adapter + "|clock", "MHz", Find("Clock", "^gpu core$")?.Value));
            sample.Add(new(adapter + "|power", "W", (Find("Power", "package|gpu power|board") ?? own.FirstOrDefault(s => s.Kind == "Power"))?.Value));
            sample.Add(new(adapter + "|fan", "RPM", own.FirstOrDefault(s => s.Kind == "Fan")?.Value));
            sample.Add(new(adapter + "|vram", "MB", Find("SmallData", "^(gpu memory used|d3d dedicated memory used)$")?.Value));
        }
        return sample;
    }

    /// <summary>The processor's temperature, best source first, as the hardware card picks it (hardware.ts
    /// processorTemperature): Intel's package, AMD's "Core (Tctl/Tdie)", then "Core (Tdie)", the hottest CCD or core,
    /// "Tctl", a single CCD or the core average. Sensors without a value never count.</summary>
    public static SensorReading? ProcessorTemperature(IReadOnlyList<SensorReading> readings)
    {
        var candidates = readings.Where(s => s.Kind == "Temperature" && s.Value != null && CpuPattern().IsMatch(s.Id) && !DistancePattern().IsMatch(s.Name)).ToList();
        foreach (var preferred in Preference)
            if (candidates.FirstOrDefault(s => preferred.IsMatch(s.Name)) is { } found) return found;
        return candidates.FirstOrDefault();
    }

    private static readonly Regex[] Preference =
    [
        new("package|tctl/tdie", RegexOptions.IgnoreCase), new("^core \\(tdie\\)", RegexOptions.IgnoreCase), new("ccds max|core max", RegexOptions.IgnoreCase),
        new("tctl", RegexOptions.IgnoreCase), new("^ccd\\d|core average", RegexOptions.IgnoreCase),
    ];

    [GeneratedRegex(@"^(/gpu-[a-z-]+/[^/]+)/")]
    private static partial Regex AdapterPattern();
    [GeneratedRegex(@"^/(intelcpu|amdcpu)/")]
    private static partial Regex CpuPattern();
    [GeneratedRegex("distance|tjmax", RegexOptions.IgnoreCase)]
    private static partial Regex DistancePattern();
}
