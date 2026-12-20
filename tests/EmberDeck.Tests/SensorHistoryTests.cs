using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The hour of hardware history (0.34): a strictly bounded ring in memory, gaps where nothing was read, the
/// answer thinned to at most 360 points with the hour's lowest, average and highest reading, and the fixed set of values.</summary>
public sealed class SensorHistoryTests
{
    private static readonly long T0 = DateTimeOffset.Parse("2026-12-20T08:00:00Z").ToUnixTimeMilliseconds();
    private static HistorySample[] Cpu(double? load) => [new("cpu.load", "%", load)];

    [Fact]
    public void The_ring_never_holds_more_than_its_capacity_and_answers_only_the_last_hour()
    {
        var history = new SensorHistory();
        for (var i = 0; i < SensorHistory.Capacity + 500; i++) history.Append(T0 + i * 2000L, Cpu(i % 100));
        Assert.Equal(SensorHistory.Capacity, history.Count);
        var now = T0 + (SensorHistory.Capacity + 499) * 2000L;
        var answer = history.Query("cpu", now);
        Assert.True(answer.Times.Length <= SensorHistory.MaxPoints, answer.Times.Length.ToString());
        Assert.True(answer.Times.Length >= SensorHistory.MaxPoints - 2);
        Assert.All(answer.Times, t => Assert.InRange(t, now - (long)SensorHistory.Window.TotalMilliseconds, now));
        Assert.Equal(answer.Times.Order(), answer.Times);
    }

    [Fact]
    public void Series_are_capped_so_memory_stays_bounded()
    {
        var history = new SensorHistory();
        var many = Enumerable.Range(0, 100).Select(i => new HistorySample($"cpu.x{i}", "%", i)).ToArray();
        history.Append(T0, many);
        Assert.Equal(SensorHistory.MaxSeries, history.SeriesCount);
    }

    [Fact]
    public void A_pause_longer_than_the_gap_limit_stays_a_gap()
    {
        var history = new SensorHistory();
        history.Append(T0, Cpu(10));
        history.Append(T0 + 2_000, Cpu(20));
        // The PC slept for two minutes: nothing was read.
        history.Append(T0 + 122_000, Cpu(30));
        history.Append(T0 + 124_000, Cpu(40));
        var answer = history.Query("cpu", T0 + 125_000, points: 360);
        var values = answer.Series["cpu.load"].Values;
        Assert.Contains(null, values);
        var gap = Array.IndexOf(values, null);
        Assert.True(gap > 0 && gap < values.Length - 1, "the gap lies between two points");
        Assert.Equal(answer.Times.Length, values.Length);
        // Fifteen seconds between readings (nothing shows sensors) is no gap.
        var slow = new SensorHistory();
        for (var i = 0; i < 10; i++) slow.Append(T0 + i * 15_000L, Cpu(i));
        Assert.DoesNotContain(null, slow.Query("cpu", T0 + 150_000).Series["cpu.load"].Values);
    }

    [Fact]
    public void A_missing_value_is_null_and_the_statistics_use_every_reading()
    {
        var history = new SensorHistory();
        // Twelve seconds apart: each reading in a slice of its own (10 s at 360 points), no gap (less than 40 s).
        history.Append(T0, [new("cpu.load", "%", 10), new("cpu.temp", "°C", 40)]);
        history.Append(T0 + 12_000, [new("cpu.load", "%", 30), new("cpu.temp", "°C", null)]);
        history.Append(T0 + 24_000, [new("cpu.load", "%", 50), new("cpu.temp", "°C", double.NaN)]);
        var answer = history.Query("cpu", T0 + 25_000, points: 360);
        Assert.Equal(new double?[] { 10, 30, 50 }, answer.Series["cpu.load"].Values);
        var load = answer.Series["cpu.load"];
        Assert.Equal((10d, 30d, 50d), (load.Min!.Value, load.Avg!.Value, load.Max!.Value));
        Assert.Equal("%", load.Unit);
        var temp = answer.Series["cpu.temp"];
        Assert.Equal(40, temp.Min);
        Assert.Contains(null, temp.Values);
    }

    [Fact]
    public void An_hour_at_two_seconds_is_averaged_into_slices()
    {
        var history = new SensorHistory();
        for (var i = 0; i < 1800; i++) history.Append(T0 + i * 2000L, Cpu(i % 2 == 0 ? 0 : 100));
        var answer = history.Query("cpu", T0 + 1799 * 2000L + 1, points: 360);
        // Five readings per 10-second slice, alternating 0 and 100: every point is 40 or 60, never a single reading.
        Assert.All(answer.Series["cpu.load"].Values, v => Assert.InRange(v!.Value, 39.9, 60.1));
        Assert.Equal(50, answer.Series["cpu.load"].Avg!.Value, 0);
    }

    [Fact]
    public void A_clock_that_goes_back_starts_over_and_a_repeated_time_is_ignored()
    {
        var history = new SensorHistory();
        history.Append(T0, Cpu(1));
        history.Append(T0, Cpu(2));
        Assert.Equal(1, history.Count);
        history.Append(T0 - 60_000, Cpu(3));
        Assert.Equal(1, history.Count);
        Assert.Equal(new[] { 3d }, history.Query("cpu", T0).Series["cpu.load"].Values.Select(v => v!.Value));
    }

    [Fact]
    public void Each_group_answers_only_its_own_series()
    {
        var history = new SensorHistory();
        history.Append(T0, [new("cpu.load", "%", 1), new("ram.used", "GB", 8), new("net.down", "B/s", 1000), new("/gpu-nvidia/0|load", "%", 5)]);
        Assert.Equal(new[] { "cpu.load" }, history.Query("cpu", T0 + 1).Series.Keys);
        Assert.Equal(new[] { "ram.used" }, history.Query("ram", T0 + 1).Series.Keys);
        Assert.Equal(new[] { "net.down" }, history.Query("net", T0 + 1).Series.Keys);
        Assert.Equal(new[] { "/gpu-nvidia/0|load" }, history.Query("gpu", T0 + 1).Series.Keys);
        Assert.Equal("gpu", HistoryMetrics.GroupOf("/gpu-intel-integrated/pci_8086/0|temp"));
        Assert.Equal("", HistoryMetrics.GroupOf("nothing"));
    }

    [Fact]
    public void The_metrics_pick_the_values_the_card_shows()
    {
        SensorReading R(string id, string name, string kind, string unit, double? value, string group = "Demo") => new(id, name, group, kind, unit, value);
        var readings = new[]
        {
            R("windows/cpu/load", "CPU gesamt", "Load", "%", 42),
            R("windows/ram/load", "RAM belegt", "Load", "%", 61),
            R("windows/ram/used", "RAM belegt", "Data", "GB", 9.5),
            R("/amdcpu/0/temperature/0", "Core (Tctl)", "Temperature", "°C", 80),
            R("/amdcpu/0/temperature/1", "Core (Tctl/Tdie)", "Temperature", "°C", 62),
            R("/amdcpu/0/clock/1", "Core #1", "Clock", "MHz", 4000),
            R("/amdcpu/0/clock/2", "Core #2", "Clock", "MHz", 5000),
            R("/amdcpu/0/clock/0", "Bus Speed", "Clock", "MHz", 100),
            R("/amdcpu/0/power/0", "Package", "Power", "W", 65),
            R("/gpu-nvidia/0/load/0", "GPU Core", "Load", "%", 33),
            R("/gpu-nvidia/0/temperature/0", "GPU Core", "Temperature", "°C", 58),
            R("/gpu-nvidia/0/smalldata/1", "GPU Memory Used", "SmallData", "MB", 4096),
            R("/gpu-nvidia/0/fan/0", "GPU Fan", "Fan", "RPM", 1200),
            R("/gpu-intel-integrated/pci_8086/load/0", "D3D 3D", "Load", "%", 7),
        };
        var sample = HistoryMetrics.From(readings, (1_000_000, 50_000), 18).ToDictionary(s => s.Key, s => s.Value);
        Assert.Equal(42, sample["cpu.load"]);
        Assert.Equal(62, sample["cpu.temp"]);          // the die temperature, never Tctl
        Assert.Equal(4500, sample["cpu.clock"]);       // the cores' average, without the bus
        Assert.Equal(65, sample["cpu.power"]);
        Assert.Equal(9.5, sample["ram.used"]);
        Assert.Equal((1_000_000d, 50_000d, 18d), (sample["net.down"]!.Value, sample["net.up"]!.Value, sample["net.ping"]!.Value));
        Assert.Equal(33, sample["/gpu-nvidia/0|load"]);
        Assert.Equal(58, sample["/gpu-nvidia/0|temp"]);
        Assert.Equal(4096, sample["/gpu-nvidia/0|vram"]);
        Assert.Equal(1200, sample["/gpu-nvidia/0|fan"]);
        Assert.Null(sample["/gpu-nvidia/0|power"]);     // not reported: no value, nothing estimated
        Assert.Equal(7, sample["/gpu-intel-integrated/pci_8086|load"]);
        Assert.Equal("/gpu-amd/1", HistoryMetrics.AdapterOf("/gpu-amd/1/load/0"));
        Assert.Null(HistoryMetrics.AdapterOf("windows/cpu/load"));
    }
}
