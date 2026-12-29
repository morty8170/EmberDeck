using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class HardwareTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.HardwareTests." + Guid.NewGuid().ToString("N"));
    [Fact]
    public void Windows_clocks_fill_missing_sensors_and_history_without_using_bus_or_empty_values()
    {
        List<SensorReading> readings = [
            new("/intelcpu/0/clock/0", "Bus Speed", "Intel", "Clock", "MHz", 100),
            new("/intelcpu/0/clock/1", "P-Core #1", "Intel", "Clock", "MHz", null)
        ];
        HardwareService.AddWindowsClocks(readings, () => new([0, 3600, 4800, uint.MaxValue], Estimated: false));
        Assert.Equal(4200, readings.Single(s => s.Id == "windows/cpu/clock/0").Value);
        Assert.Equal(4800, readings.Single(s => s.Id == "windows/cpu/clock/1").Value);
        Assert.Equal(4200, HistoryMetrics.From(readings, (null, null), null).Single(s => s.Key == "cpu.clock").Value);
        readings.Clear();
        HardwareService.AddWindowsClocks(readings, () => new([0], Estimated: false));
        Assert.Empty(readings);
    }

    [Fact]
    public void An_estimated_clock_is_named_so_and_draws_no_history()
    {
        List<SensorReading> readings = [];
        HardwareService.AddWindowsClocks(readings, () => new([3600, 3600], Estimated: true));
        var clock = Assert.Single(readings);
        Assert.Equal(("windows/cpu/clock/2", "Takt (Schätzung)", 3600d), (clock.Id, clock.Name, clock.Value));
        Assert.Null(HistoryMetrics.From(readings, (null, null), null).Single(s => s.Key == "cpu.clock").Value);
    }

    [Fact]
    public void Windows_performance_counter_gives_the_real_clock_of_each_core()
    {
        // Two cores at 3000 MHz nominal, one of them with turbo, and a slower efficiency core; the sums are left out.
        var clocks = WindowsCpuClock.FromPerformance([("0,2", 50), ("_Total", 90), ("0,0", 150), ("0,_Total", 90), ("0,1", 100)], [3000, 3000, 2000]);
        Assert.Equal([4500, 3000, 1000], clocks);
        // A parked core does not pull the average down, and a wrong number of processors gives no guess.
        Assert.Equal([3000], WindowsCpuClock.FromPerformance([("0,0", 0), ("0,1", 100)], [3000, 3000]));
        Assert.Empty(WindowsCpuClock.FromPerformance([("0,0", 100)], [3000, 3000]));
    }

    [Fact]
    public async Task Windows_clock_reads_nothing_first_and_then_plausible_values()
    {
        using var clock = new WindowsCpuClock();
        var first = clock.Read();
        Assert.True(first.Estimated || first.Mhz.Count == 0);
        await Task.Delay(300);
        // Turbo counters may be missing on a virtual machine: then the value says that it is an estimate.
        var second = clock.Read();
        Assert.NotEmpty(second.Mhz);
        Assert.All(second.Mhz, mhz => Assert.InRange(mhz, 1, 20000));
    }

    [Fact]
    public void A_counter_that_failed_for_a_moment_is_tried_again()
    {
        var now = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var asked = 0;
        Func<IReadOnlyList<(string, double)>?> counter = () => [("0,0", 150)];
        using var clock = new WindowsCpuClock(() => { asked++; return counter(); }, () => [(3000u, 3000u)], () => now);
        (double Mhz, bool Estimated) Read() { var c = clock.Read(); return (Assert.Single(c.Mhz), c.Estimated); }
        Assert.Equal((4500, false), Read());
        counter = () => throw new InvalidOperationException("PDH");
        Assert.Equal((3000, true), Read());
        asked = 0;
        Assert.Equal((3000, true), Read()); // not with every update
        Assert.Equal(0, asked);
        now += WindowsCpuClock.RetryAfter;
        counter = () => null; // opened again: the first reading has no value yet, the estimate stays
        Assert.Equal((3000, true), Read());
        counter = () => [("0,0", 150)];
        Assert.Equal((4500, false), Read());
        counter = () => null; // without a failure before it, nothing is shown instead of a wrong value
        Assert.Empty(clock.Read().Mhz);
    }

    [Fact]
    public void Ryzen_raw_core_clocks_win_over_aggregate_and_effective_sensors()
    {
        List<SensorReading> readings = [
            new("/amdcpu/0/clock/1", "Core #1", "Ryzen", "Clock", "MHz", 4600),
            new("/amdcpu/0/clock/2", "Core #1 (Effective)", "Ryzen", "Clock", "MHz", 1300),
            new("/amdcpu/0/clock/3", "Cores (Average)", "Ryzen", "Clock", "MHz", 5600)
        ];
        HardwareService.AddWindowsClocks(readings, () => throw new InvalidOperationException("Fallback not needed"));
        Assert.Equal(4600, HistoryMetrics.From(readings, (null, null), null).Single(s => s.Key == "cpu.clock").Value);
        readings.RemoveAt(0);
        Assert.Equal(1300, Assert.Single(HardwareService.CoreClocks(readings)));
    }

    [Fact]
    public void IntelThermalDecodeRequiresAValidReadingAndARealTarget()
    {
        Assert.Equal(55, CpuSample.Decode(100UL << 16, (1UL << 31) | (45UL << 16)));
        Assert.Null(CpuSample.Decode(0, 0));
        Assert.Null(CpuSample.Decode(100UL << 16, 45UL << 16));
        Assert.Null(CpuSample.Decode(50UL << 16, (1UL << 31) | (127UL << 16)));
    }
    [Fact]
    public void ZenTemperatureDecodeFollowsK10temp()
    {
        Assert.Equal(54, CpuSample.DecodeZen(432u << 21, "AMD Ryzen 7 7800X3D 8-Core Processor"));
        // Range select (bit 19) and both TJ select bits: the register counts from -49 °C.
        Assert.Equal(54, CpuSample.DecodeZen((824u << 21) | (1u << 19), "AMD Ryzen 9 5950X 16-Core Processor"));
        Assert.Equal(54, CpuSample.DecodeZen((824u << 21) | (3u << 16), null));
        // Early X models report Tctl 20 °C (2700X: 10 °C) above the die temperature.
        Assert.Equal(50, CpuSample.DecodeZen(560u << 21, "AMD Ryzen 7 1800X Eight-Core Processor"));
        Assert.Equal(60, CpuSample.DecodeZen(560u << 21, "AMD Ryzen 7 2700X Eight-Core Processor"));
        Assert.Null(CpuSample.DecodeZen(0, null));
        Assert.Null(CpuSample.DecodeZen(uint.MaxValue, null));
        Assert.Null(CpuSample.DecodeZen(2047u << 21, null));
    }
    [Theory]
    [InlineData("GenuineIntel", "Intel64 Family 6 Model 183 Stepping 1", true)]
    [InlineData("AuthenticAMD", "AMD64 Family 25 Model 97 Stepping 2", true)]
    [InlineData("AuthenticAMD", "AMD64 Family 23 Model 113 Stepping 0", true)]
    [InlineData("AuthenticAMD", "AMD64 Family 26 Model 68 Stepping 0", true)]
    [InlineData("AuthenticAMD", "AMD64 Family 21 Model 2 Stepping 0", false)]
    [InlineData("AuthenticAMD", null, false)]
    [InlineData("CentaurHauls", "x86 Family 6 Model 15 Stepping 13", false)]
    public void ServiceReadsIntelAndAmdFromZen(string vendor, string? identifier, bool supported) =>
        Assert.Equal(supported, CpuSample.Supported(vendor, identifier));
    [Fact]
    public void ServiceTemperatureFillsTheEmptyInProcessSensorOrIsAdded()
    {
        var amd = new List<SensorReading> { new("/amdcpu/0/temperature/2", "Core (Tctl/Tdie)", "AMD Ryzen", "Temperature", "°C", null) };
        HardwareService.MergeServiceTemperature(amd, 61, amd: true);
        Assert.Equal(61, Assert.Single(amd).Value);
        var empty = new List<SensorReading>();
        HardwareService.MergeServiceTemperature(empty, 47, amd: true);
        Assert.Equal(("/amdcpu/0/temperature/package", "CPU (Tctl/Tdie)", 47d), (empty[0].Id, empty[0].Name, empty[0].Value));
        var intel = new List<SensorReading> { new("/intelcpu/0/temperature/16", "CPU Package", "Intel CPU", "Temperature", "°C", 70) };
        HardwareService.MergeServiceTemperature(intel, 55, amd: false);
        Assert.Equal(55, Assert.Single(intel).Value); // the service value wins when it has one
    }
    [Fact]
    public void AmdZeroDegreesCountsAsNoValueSoTheServiceFillsIt()
    {
        var amd = new List<SensorReading>
        {
            new("/amdcpu/0/temperature/2", "Core (Tctl/Tdie)", "AMD Ryzen", "Temperature", "°C", 0),
            new("/amdcpu/0/temperature/3", "CCD1 (Tdie)", "AMD Ryzen", "Temperature", "°C", -1),
            new("/amdcpu/0/load/0", "CPU Total", "AMD Ryzen", "Load", "%", 0),
        };
        HardwareService.DropImplausibleCpuTemperatures(amd);
        Assert.Equal(new double?[] { null, null, 0 }, amd.Select(s => s.Value));
        HardwareService.MergeServiceTemperature(amd, 58, amd: true);
        Assert.Equal(58, amd[0].Value);
    }

    /// <summary>Discord report: "AMD CPU temperature shows 0 °C" (Ryzen 7 5700X). The sensor list as LibreHardwareMonitor
    /// gives it without the driver (only "Core (Tctl/Tdie)", at 0 °C), with the service's answers that can follow.</summary>
    [Fact]
    public void AnImpossibleCpuTemperatureIsShownAsMissingWithItsReason()
    {
        const string noService = "Der CPU-Sensordienst liefert noch keinen Messwert. Das Windows-Setup richtet ihn automatisch ein.";
        List<SensorReading> Ryzen5700X() =>
        [
            new("/amdcpu/0/temperature/2", "Core (Tctl/Tdie)", "AMD Ryzen 7 5700X", "Temperature", "°C", 0),
            new("/amdcpu/0/load/0", "CPU Total", "AMD Ryzen 7 5700X", "Load", "%", 12),
        ];
        // No service (installation just for me): the in-process 0 °C is no value, the service's hint explains why.
        var readings = Ryzen5700X();
        Assert.Equal(noService, HardwareService.ApplyCpuTemperatures(readings, null, noService, amd: true));
        Assert.Null(readings[0].Value);
        // The service reports 0 °C (or −5 °C, or 200 °C) itself: still no value, and a hint that says so.
        foreach (var impossible in new[] { 0, -5, 200 })
        {
            readings = Ryzen5700X();
            Assert.Equal(HardwareService.ImplausibleServiceTemperature, HardwareService.ApplyCpuTemperatures(readings, impossible, null, amd: true));
            Assert.Null(readings[0].Value);
        }
        // A real value from the service fills the sensor; no hint.
        readings = Ryzen5700X();
        Assert.Null(HardwareService.ApplyCpuTemperatures(readings, 52, null, amd: true));
        Assert.Equal(52, readings[0].Value);
        // An impossible service value next to a real in-process one (EmberDeck run as administrator): the real one stays.
        readings = [Ryzen5700X()[0] with { Value = 47.5 }];
        Assert.Null(HardwareService.ApplyCpuTemperatures(readings, 0, null, amd: true));
        Assert.Equal(47.5, readings[0].Value);
    }

    [Theory]
    [InlineData(0.4, false)]      // would read "0 °C"
    [InlineData(-20, false)]      // Tdie of a first X model without the driver (0 − 20)
    [InlineData(-305, false)]     // a CCD register read without the driver
    [InlineData(255.875, false)]  // Tctl register full of ones
    [InlineData(1, true)]
    [InlineData(38, true)]
    [InlineData(95, true)]        // Ryzen's Tctl limit
    [InlineData(125, true)]
    public void OnlyTemperaturesARunningProcessorCanHaveCount(double value, bool real) =>
        Assert.Equal(real, HardwareService.PlausibleCpuTemperature(value));

    [Fact]
    public void IntelValuesFollowTheSameRuleButDistanceToTjMaxMayBeZero()
    {
        var intel = new List<SensorReading>
        {
            new("/intelcpu/0/temperature/0", "CPU Package", "Intel CPU", "Temperature", "°C", 0),
            new("/intelcpu/0/temperature/1", "CPU Core #1 Distance to TjMax", "Intel CPU", "Temperature", "°C", 0),
            new("/intelcpu/0/temperature/2", "Core Max", "Intel CPU", "Temperature", "°C", 61),
        };
        Assert.Null(HardwareService.ApplyCpuTemperatures(intel, null, "hint", amd: false));
        Assert.Equal(new double?[] { null, 0, 61 }, intel.Select(s => s.Value));
    }

    /// <summary>Ryzen 1000/2000 X and Threadripper 1000/2000: LibreHardwareMonitor lists "Core (Tctl)" (10-27 °C above the
    /// die) and "Core (Tdie)"; without the driver they read 0 and −20 °C. The service delivers Tdie, so it fills Tdie, and
    /// Tctl stays empty instead of carrying a value that is not its own.</summary>
    [Fact]
    public void TheServiceFillsTdieNotTctlOnTheFirstXModels()
    {
        var readings = new List<SensorReading>
        {
            new("/amdcpu/0/temperature/0", "Core (Tctl)", "AMD Ryzen 7 1800X", "Temperature", "°C", 0),
            new("/amdcpu/0/temperature/1", "Core (Tdie)", "AMD Ryzen 7 1800X", "Temperature", "°C", -20),
        };
        Assert.Null(HardwareService.ApplyCpuTemperatures(readings, 50, null, amd: true));
        Assert.Equal(new double?[] { null, 50 }, readings.Select(s => s.Value));
        // Zen 2 and later: one "Core (Tctl/Tdie)" next to the CCDs; the service goes there, not into a CCD.
        var zen4 = new List<SensorReading>
        {
            new("/amdcpu/0/temperature/3", "CCD1 (Tdie)", "AMD Ryzen 9 7950X", "Temperature", "°C", 0),
            new("/amdcpu/0/temperature/2", "Core (Tctl/Tdie)", "AMD Ryzen 9 7950X", "Temperature", "°C", 0),
        };
        HardwareService.ApplyCpuTemperatures(zen4, 63, null, amd: true);
        Assert.Equal(new double?[] { null, 63 }, zen4.Select(s => s.Value));
    }
    [Fact]
    public void DriveReadinessIsOnlyAskedForFixedDrives()
    {
        var asked = 0;
        Assert.False(HardwareService.FixedAndReady(DriveType.Network, () => { asked++; return true; }));
        Assert.False(HardwareService.FixedAndReady(DriveType.Removable, () => { asked++; return true; }));
        Assert.Equal(0, asked);
        Assert.True(HardwareService.FixedAndReady(DriveType.Fixed, () => { asked++; return true; }));
        Assert.Equal(1, asked);
    }
    [Fact]
    public void NetworkPingRunsOnlyWhileTheInterfaceShowsIt()
    {
        var network = new NetworkService();
        var now = DateTimeOffset.UtcNow;
        Assert.False(network.PingDue(now)); // no network widget, no ping
        network.Ping(Holders.Panel, true, now);
        Assert.True(network.PingDue(now));
        Assert.False(network.PingDue(now + NetworkService.Lease)); // not renewed: stops by itself
        network.Ping(Holders.Panel, true, now + TimeSpan.FromSeconds(10));
        Assert.True(network.PingDue(now + TimeSpan.FromSeconds(20)));
        network.Ping(Holders.Panel, false, now + TimeSpan.FromSeconds(21));
        Assert.False(network.PingDue(now + TimeSpan.FromSeconds(21)));
    }
    [Fact]
    public void NetworkPingKeepsRunningWhileAnotherHolderShowsIt()
    {
        var network = new NetworkService();
        var now = DateTimeOffset.UtcNow;
        network.Ping(Holders.Panel, true, now);
        network.Ping("remote:a", true, now);
        network.Ping("remote:a", false, now + TimeSpan.FromSeconds(1));
        Assert.True(network.PingDue(now + TimeSpan.FromSeconds(2)));
        network.Release(Holders.Panel);
        Assert.False(network.PingDue(now + TimeSpan.FromSeconds(2)));
    }
    [Theory]
    [InlineData(-20)]
    [InlineData(0)]
    [InlineData(55)]
    [InlineData(125)]
    public void ServiceReadingExpiresAndHandlesRealZero(int temperature)
    {
        long sample = CpuSample.Pack(1000, temperature);
        Assert.Equal(temperature, CpuSample.Read(sample, 1009));
        Assert.Null(CpuSample.Read(sample, 1010));
        Assert.Null(CpuSample.Read(sample, 999));
        Assert.Null(CpuSample.Read(CpuSample.Pack(1000, null), 1000));
    }
    /// <summary>Without PawnIO the service writes its failed read only every minute, on a processor it does not read once
    /// an hour: the hint names the cause (fake service state) instead of "veraltet" until the long limit.</summary>
    [Fact]
    public void AFailedServiceReadNamesItsCauseBeforeItsAge()
    {
        const long now = 1_800_000_000;
        const string cause = "Für die CPU-Temperatur fehlt der Treiber PawnIO.";
        const string stale = "Der letzte Wert des CPU-Sensordienstes ist veraltet.";
        string Issue(long sample) => CpuSensorAccess.Interpret(sample, now, () => cause).Issue!;
        Assert.Equal((55, (string?)null), CpuSensorAccess.Interpret(CpuSample.Pack(now - 2, 55), now, () => cause));
        Assert.Equal(cause, Issue(CpuSample.Pack(now - 2, null)));        // fresh failure
        Assert.Equal(cause, Issue(CpuSample.Pack(now - 45, null)));       // driver missing: written every minute
        Assert.Equal(cause, Issue(CpuSample.Pack(now - 3500, null)));     // processor not read: written hourly
        Assert.Equal(stale, Issue(CpuSample.Pack(now - (long)CpuSensorAccess.FailureValidFor.TotalSeconds, null)));
        Assert.Equal(stale, Issue(CpuSample.Pack(now - 30, 55)));         // a valid value that stopped coming
        Assert.Equal(stale, Issue(CpuSample.Pack(now + 60, null)));       // a time in the future
    }
    [Fact]
    public void HiddenPageThresholdsAreEvaluatedAndOnlyWarnAgainAfterRecovery()
    {
        var notifications = new NotificationCenter(_directory);
        // A second Start page that is not shown right now still warns.
        var profile = JsonNode.Parse("""{"layouts":{"standard":[{"widgets":[]},{"widgets":[{"kind":"sensors","config":{"sensorIds":["cpu"],"warning":70}}]}]}}""");
        SensorReading[] readings = [new("cpu", "CPU", "CPU", "Temperature", "°C", 80)];
        var start = DateTimeOffset.UtcNow;
        notifications.CheckSensors(readings, profile, start); notifications.CheckSensors(readings, profile, start.AddSeconds(2));
        Assert.Single(notifications.Read());
        notifications.CheckSensors([readings[0] with { Value = 50 }], profile, start.AddMinutes(11));
        notifications.CheckSensors(readings, profile, start.AddMinutes(11).AddSeconds(2));
        Assert.Equal(2, notifications.Read().Length);
    }
    [Fact]
    public void ASensorSwingingAroundItsThresholdWarnsOnceInTenMinutes()
    {
        var notifications = new NotificationCenter(_directory);
        // A Home page (the old layouts of fixed views such as Gaming no longer warn).
        var profile = JsonNode.Parse("""{"layouts":{"standard":[{"widgets":[{"kind":"sensors","config":{"sensorIds":["cpu"],"warning":80}}]}]}}""");
        SensorReading At(double value) => new("cpu", "CPU", "CPU", "Temperature", "°C", value);
        var start = DateTimeOffset.UtcNow;
        // 79 is within the 5 % hysteresis: the alarm goes on, no new message.
        double[] swing = [81, 79, 81, 79, 82];
        for (var i = 0; i < swing.Length; i++) notifications.CheckSensors([At(swing[i])], profile, start.AddSeconds(2 * i));
        Assert.Single(notifications.Read());
        // Well below (75 < 76) ends the alarm, but a new one within 10 minutes stays quiet.
        notifications.CheckSensors([At(75)], profile, start.AddMinutes(1));
        notifications.CheckSensors([At(85)], profile, start.AddMinutes(2));
        Assert.Single(notifications.Read());
        // After the cooldown a new alarm reports again.
        notifications.CheckSensors([At(70)], profile, start.AddMinutes(12));
        notifications.CheckSensors([At(85)], profile, start.AddMinutes(13));
        Assert.Equal(2, notifications.Read().Length);
    }
    private static SensorReading Graphics(string id, string name, string kind, string unit, double? value, string group = "Demo Graphics") => new(id, name, group, kind, unit, value);
    private static string[] Vram(List<SensorReading> readings)
    {
        HardwareService.AddGraphicsMemory(readings);
        return [.. readings.Where(s => s.Name.StartsWith("VRAM", StringComparison.Ordinal)).Select(s => FormattableString.Invariant($"{s.Id} {s.Name} {s.Group} {s.Kind} {s.Value:0.##} {s.Unit}"))];
    }
    /// <summary>The library's own share says something else on every maker: on AMD "GPU Memory" is how busy the memory is (3 % while 14 %
    /// are full), on NVIDIA "GPU Memory Controller" stands before it. So it is calculated from what is used and what there is.</summary>
    [Fact]
    public void TheUseOfTheGraphicsMemoryIsCalculatedAndStandsWithItsGraphicsCard()
    {
        List<SensorReading> readings =
        [
            Graphics("/gpu-amd/0/smalldata/2", "GPU Memory Total", "SmallData", "MB", 16384), Graphics("/gpu-amd/0/smalldata/5", "D3D Dedicated Memory Total", "SmallData", "MB", 16337),
            Graphics("/gpu-amd/0/smalldata/3", "D3D Dedicated Memory Used", "SmallData", "MB", 2300), Graphics("/gpu-amd/0/smalldata/0", "GPU Memory Used", "SmallData", "MB", 2048),
            Graphics("/gpu-amd/0/load/1", "GPU Memory", "Load", "%", 3), new("/nvme/0/temperature/0", "Temperature", "Demo SSD", "Temperature", "°C", 40),
        ];
        Assert.Equal(["/gpu-amd/0/load/vram VRAM belegt Demo Graphics Load 12.5 %", "/gpu-amd/0/vram/used VRAM belegt Demo Graphics Data 2 GB", "/gpu-amd/0/vram/total VRAM gesamt Demo Graphics Data 16 GB"], Vram(readings));
        Assert.Equal("/nvme/0/temperature/0", readings[^1].Id);
        Assert.Equal("/gpu-amd/0", HistoryMetrics.AdapterOf("/gpu-amd/0/load/vram"));
    }
    [Fact]
    public void EveryGraphicsCardHasItsOwnMemoryAndAChipWithoutAnyHasNone()
    {
        const string integrated = @"/gpu-intel-integrated/%5C%5C%3F%5CPCI%23VEN_0000";
        Assert.Equal(["/gpu-nvidia/0/load/vram VRAM belegt Card A Load 50 %", "/gpu-nvidia/0/vram/used VRAM belegt Card A Data 6 GB", "/gpu-nvidia/0/vram/total VRAM gesamt Card A Data 12 GB",
            // Only Windows' own numbers: a driver without a library of its maker.
            "/gpu-amd/1/load/vram VRAM belegt Card B Load 25 %", "/gpu-amd/1/vram/used VRAM belegt Card B Data 1 GB", "/gpu-amd/1/vram/total VRAM gesamt Card B Data 4 GB"], Vram(
        [
            Graphics("/gpu-nvidia/0/smalldata/1", "GPU Memory Used", "SmallData", "MB", 6144, "Card A"), Graphics("/gpu-nvidia/0/smalldata/2", "GPU Memory Total", "SmallData", "MB", 12288, "Card A"),
            // It uses the PC's memory: shared, and none of its own.
            Graphics(integrated + "/smalldata/0", "D3D Shared Memory Used", "SmallData", "MB", 300, "Chip"), Graphics(integrated + "/smalldata/2", "D3D Shared Memory Total", "SmallData", "MB", 16222, "Chip"),
            Graphics("/gpu-amd/1/smalldata/3", "D3D Dedicated Memory Used", "SmallData", "MB", 1024, "Card B"), Graphics("/gpu-amd/1/smalldata/5", "D3D Dedicated Memory Total", "SmallData", "MB", 4096, "Card B"),
        ]));
        Assert.Empty(Vram([Graphics("/gpu-amd/0/smalldata/3", "D3D Dedicated Memory Used", "SmallData", "MB", 0), Graphics("/gpu-amd/0/smalldata/5", "D3D Dedicated Memory Total", "SmallData", "MB", 0)]));
    }
    /// <summary>One reading without a value: the row stays and says so, instead of leaving and moving the others.</summary>
    [Fact]
    public void GraphicsMemoryWithoutAValueIsNotAvailable()
    {
        Assert.Equal(["/gpu-amd/0/load/vram VRAM belegt Demo Graphics Load  %", "/gpu-amd/0/vram/used VRAM belegt Demo Graphics Data  GB", "/gpu-amd/0/vram/total VRAM gesamt Demo Graphics Data 8 GB"],
            Vram([Graphics("/gpu-amd/0/smalldata/0", "GPU Memory Used", "SmallData", "MB", null), Graphics("/gpu-amd/0/smalldata/2", "GPU Memory Total", "SmallData", "MB", 8192)]));
    }
    /// <summary>Built-in graphics with a small piece of their own: in GB it would read "0,4 / 1 GB" beside 86 %, or "0 GB".</summary>
    [Fact]
    public void AGraphicsMemoryBelowOneGigabyteIsSaidInMegabytes()
    {
        Assert.Equal(["/gpu-amd/0/load/vram VRAM belegt Demo Graphics Load 85.94 %", "/gpu-amd/0/vram/used VRAM belegt Demo Graphics Data 440 MB", "/gpu-amd/0/vram/total VRAM gesamt Demo Graphics Data 512 MB"],
            Vram([Graphics("/gpu-amd/0/smalldata/0", "GPU Memory Used", "SmallData", "MB", 440), Graphics("/gpu-amd/0/smalldata/2", "GPU Memory Total", "SmallData", "MB", 512)]));
        Assert.Equal("/gpu-amd/0/vram/total VRAM gesamt Demo Graphics Data 1 GB",
            Vram([Graphics("/gpu-amd/0/smalldata/0", "GPU Memory Used", "SmallData", "MB", 440), Graphics("/gpu-amd/0/smalldata/2", "GPU Memory Total", "SmallData", "MB", 1024)])[^1]);
    }
    /// <summary>The graphics card's part of the hardware card also says how full its memory is, which is often nearly full on purpose:
    /// the card's threshold does not count it, whatever a test version left in the profile. Chosen by hand it warns like every other
    /// sensor.</summary>
    [Theory]
    [InlineData("", 1)]
    [InlineData("\"showVram\":true,", 1)]
    [InlineData("\"sensorIds\":[\"/gpu-amd/0/load/vram\",\"windows/ram/load\"],", 2)]
    public void TheGraphicsMemoryWarnsOnlyWhereItIsChosen(string shows, int messages)
    {
        var notifications = new NotificationCenter(_directory);
        var profile = JsonNode.Parse("""{"layouts":{"standard":[{"widgets":[{"kind":"sensors","config":{*"warning":80}}]}]}}""".Replace("*", shows, StringComparison.Ordinal));
        notifications.CheckSensors([new("windows/ram/load", "RAM belegt", "Windows", "Load", "%", 91), Graphics("/gpu-intel/0/load/vram", "VRAM belegt", "Load", "%", 99),
            Graphics("/gpu-amd/0/load/0", "GPU Core", "Load", "%", 40), Graphics("/gpu-amd/0/load/vram", "VRAM belegt", "Load", "%", 92)], profile);
        Assert.Equal(messages, notifications.Read().Length);
    }
    [Fact]
    public void TheThresholdOnlyAppliesToPercentAndDegrees()
    {
        // A card with load, temperature, clock and fan at threshold 80: only the load (85 %) and the temperature (82 °C)
        // may warn; 4500 MHz and 1200 RPM are not "above 80" in any meaningful way.
        var notifications = new NotificationCenter(_directory);
        var profile = JsonNode.Parse("""{"layouts":{"standard":[{"widgets":[{"kind":"sensors","config":{"sensorIds":["load","temp","clock","fan"],"warning":80}}]}]}}""");
        SensorReading[] readings =
        [
            new("load", "GPU Core", "GPU", "Load", "%", 85),
            new("temp", "GPU Core", "GPU", "Temperature", "°C", 82),
            new("clock", "CPU Core #1", "CPU", "Clock", "MHz", 4500),
            new("fan", "GPU Fan", "GPU", "Fan", "RPM", 1200),
        ];
        notifications.CheckSensors(readings, profile);
        Assert.Equal(2, notifications.Read().Length);
        Assert.True(NotificationCenter.ThresholdUnit("%") && NotificationCenter.ThresholdUnit("°C"));
        Assert.False(NotificationCenter.ThresholdUnit("MHz") || NotificationCenter.ThresholdUnit("RPM") || NotificationCenter.ThresholdUnit("W") || NotificationCenter.ThresholdUnit(null));
    }
    [Fact]
    public void OldLayoutsOfFixedViewsDoNotWarn()
    {
        // Gaming, Media, … are fixed pages since 0.17; a threshold left in their old layout has no visible setting.
        var notifications = new NotificationCenter(_directory);
        var profile = JsonNode.Parse("""{"layouts":{"standard":[{"widgets":[]}],"gaming":[{"widgets":[{"kind":"sensors","config":{"sensorIds":["cpu"],"warning":70}}]}]}}""");
        notifications.CheckSensors([new("cpu", "CPU", "CPU", "Temperature", "°C", 80)], profile);
        Assert.Empty(notifications.Read());
    }
    [Fact]
    public void MissingValuesAndMalformedThresholdsDoNotGenerateWarnings()
    {
        var notifications = new NotificationCenter(_directory);
        var profile = JsonNode.Parse("""{"layouts":{"standard":[{"widgets":[{"kind":"sensors","config":{"warning":"invalid"}},{"kind":"sensors","config":{"warning":50,"sensorIds":["cpu"]}}]}]}}""");
        notifications.CheckSensors([new("cpu", "CPU", "CPU", "Temperature", "°C", null)], profile);
        Assert.Empty(notifications.Read());
    }
    [Fact]
    public void NotificationDeletionPersistsWithoutRemovingNewEvents()
    {
        var notifications = new NotificationCenter(_directory);
        notifications.Add("one", "Test", "Eins", "Text");
        notifications.Add("two", "Test", "Zwei", "Text");
        notifications.Delete("one");
        Assert.Equal("two", Assert.Single(new NotificationCenter(_directory).Read()).Id);
        notifications.Delete(null);
        Assert.Empty(new NotificationCenter(_directory).Read());
        notifications.Add("three", "Test", "Drei", "Text");
        Assert.Equal("three", Assert.Single(notifications.Read()).Id);
    }
    [Fact]
    public void DeletedNotificationsDoNotComeBackWhenTheSameEventIsReportedAgain()
    {
        var notifications = new NotificationCenter(_directory);
        notifications.Add("codex:session:turn", "Codex", "Aufgabe beendet", "Text");
        notifications.Delete("codex:session:turn");
        notifications.Add("codex:session:turn", "Codex", "Aufgabe beendet", "Text");
        Assert.Empty(notifications.Read());
        // Also after a restart (the deleted ids are stored), and after "Alle löschen".
        var restarted = new NotificationCenter(_directory);
        restarted.Add("codex:session:turn", "Codex", "Aufgabe beendet", "Text");
        restarted.Add("other", "Test", "Neu", "Text");
        restarted.Delete(null);
        restarted.Add("other", "Test", "Neu", "Text");
        Assert.Empty(new NotificationCenter(_directory).Read());
    }
    [Theory]
    [InlineData(@"C:\Games\Example\game.exe", @"C:\Games\Example", true)]
    [InlineData(@"C:\Games\Example-other\game.exe", @"C:\Games\Example", false)]
    [InlineData(@"\\?\C:\Games\Example\hero.webp", @"C:\Games\Example", true)]
    [InlineData(@"C:\Games\Example\..\other\game.exe", @"C:\Games\Example", false)]
    public void GamePathMatchingRespectsDirectoryBoundaries(string path, string folder, bool matches) =>
        Assert.Equal(matches, GameService.IsInside(path, folder));
    [Theory]
    [InlineData("")]
    [InlineData("123 OR 1=1")]
    [InlineData("../123")]
    public void DiscordRejectsNonNumericChannelIds(string id) =>
        Assert.Throws<InvalidDataException>(() => DiscordConnection.Snowflake(JsonValue.Create(id)));
    [Theory]
    [InlineData("""{"guilds":[{"id":"100","name":"A"},{"id":"1580582861747261584","name":"EmberDeck"}]}""", true)]
    [InlineData("""{"guilds":[{"id":"100","name":"A"}]}""", false)]
    [InlineData("""{"guilds":[{"id":1580582861747261584}]}""", false)]
    [InlineData("""{"guilds":[]}""", false)]
    [InlineData("""{}""", false)]
    public void CommunityMembershipComesFromDiscordsServerList(string json, bool member) =>
        Assert.Equal(member, DiscordConnection.IsCommunityMember(JsonNode.Parse(json)));
    [Fact]
    public void CommunityMembershipIsUnknownWithoutAnswer() => Assert.False(DiscordConnection.IsCommunityMember(null));
    public void Dispose() { if (Directory.Exists(_directory)) Directory.Delete(_directory, true); }
}
