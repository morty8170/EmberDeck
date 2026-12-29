using System.Buffers.Binary;
using System.Text;
using System.Text.RegularExpressions;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Temperature and wear of the drives from Windows (DriveHealth): the answers' layout, when which drive is asked,
/// how long a value counts, and which source wins. All drives are invented; one test asks the real Windows.</summary>
public sealed class DriveHealthTests
{
    /* ---------- the answers ---------- */

    /// <summary>STORAGE_TEMPERATURE_DATA_DESCRIPTOR with one entry of 16 bytes per sensor.</summary>
    private static byte[] Temperatures(params (int Index, int Celsius)[] sensors)
    {
        var answer = new byte[24 + sensors.Length * 16];
        BinaryPrimitives.WriteInt32LittleEndian(answer, answer.Length);
        BinaryPrimitives.WriteInt32LittleEndian(answer.AsSpan(4), answer.Length);
        BinaryPrimitives.WriteInt16LittleEndian(answer.AsSpan(8), 85);
        BinaryPrimitives.WriteInt16LittleEndian(answer.AsSpan(10), 80);
        BinaryPrimitives.WriteUInt16LittleEndian(answer.AsSpan(12), (ushort)sensors.Length);
        for (var i = 0; i < sensors.Length; i++)
        {
            BinaryPrimitives.WriteUInt16LittleEndian(answer.AsSpan(24 + i * 16), (ushort)sensors[i].Index);
            BinaryPrimitives.WriteInt16LittleEndian(answer.AsSpan(26 + i * 16), (short)sensors[i].Celsius);
        }
        return answer;
    }

    [Fact]
    public void An_nvme_answer_gives_the_drive_and_its_single_sensors()
    {
        Assert.Equal([(0, 45), (1, 45), (2, 56)], DriveQueries.ParseTemperatures(Temperatures((0, 45), (1, 45), (2, 56))));
        // In the drive's order, each number once.
        Assert.Equal([(0, 41), (2, 52)], DriveQueries.ParseTemperatures(Temperatures((2, 52), (0, 41), (0, 99))));
    }

    [Fact]
    public void A_short_or_senseless_temperature_answer_gives_nothing()
    {
        var full = Temperatures((0, 45), (1, 50));
        for (var length = 0; length < 40; length++) Assert.Empty(DriveQueries.ParseTemperatures(full.AsSpan(0, length)));
        Assert.Equal([(0, 45)], DriveQueries.ParseTemperatures(full.AsSpan(0, 55))); // the second entry is cut off
        // More sensors announced than there are bytes for.
        BinaryPrimitives.WriteUInt16LittleEndian(full.AsSpan(12), ushort.MaxValue);
        Assert.Equal([(0, 45), (1, 50)], DriveQueries.ParseTemperatures(full));
        // "Not reported", nothing measured, below zero, too hot, and a number no drive uses.
        Assert.Empty(DriveQueries.ParseTemperatures(Temperatures((0, short.MinValue), (1, 0), (2, -5), (3, 120), (9, 40))));
        Assert.Equal([(0, 1), (1, 119)], DriveQueries.ParseTemperatures(Temperatures((0, 1), (1, 119))));
        Assert.Empty(DriveQueries.ParseTemperatures(Enumerable.Repeat((byte)0xFF, 1024).ToArray()));
    }

    /// <summary>STORAGE_HW_ENDURANCE_DATA_DESCRIPTOR: valid fields at 8, used percent at 20.</summary>
    private static byte[] Endurance(uint used, uint validFields = 0x1D)
    {
        var answer = new byte[56];
        BinaryPrimitives.WriteUInt32LittleEndian(answer.AsSpan(8), validFields);
        BinaryPrimitives.WriteUInt32LittleEndian(answer.AsSpan(20), used);
        return answer;
    }

    [Fact]
    public void The_remaining_life_is_what_the_drive_has_not_used_yet()
    {
        Assert.Equal(96, DriveQueries.ParseLife(Endurance(4)));
        Assert.Equal(0, DriveQueries.ParseLife(Endurance(130))); // used beyond the promised amount
        Assert.Null(DriveQueries.ParseLife(Endurance(4, validFields: 0x19))); // the drive does not know it
        Assert.Null(DriveQueries.ParseLife(Endurance(uint.MaxValue)));
        Assert.Null(DriveQueries.ParseLife(Endurance(4).AsSpan(0, 23)));
        Assert.Null(DriveQueries.ParseLife([]));
    }

    /// <summary>SENDCMDOUTPARAMS and the drive's 512 bytes: attributes of 12 bytes from the third on, the raw value from
    /// the sixth byte of each.</summary>
    private static byte[] Smart(params (byte Id, byte Raw)[] attributes)
    {
        var answer = new byte[16 + 512];
        for (var i = 0; i < attributes.Length; i++) { answer[18 + i * 12] = attributes[i].Id; answer[18 + i * 12 + 3] = 71; answer[18 + i * 12 + 5] = attributes[i].Raw; }
        return answer;
    }

    [Fact]
    public void A_sata_answer_gives_attribute_194_and_else_190()
    {
        Assert.Equal(29, DriveQueries.ParseSmart(Smart((9, 77), (190, 31), (194, 29))));
        Assert.Equal(31, DriveQueries.ParseSmart(Smart((9, 77), (190, 31))));
        Assert.Equal(31, DriveQueries.ParseSmart(Smart((194, 0), (190, 31))));
        Assert.Equal(33, DriveQueries.ParseSmart(Smart([.. Enumerable.Repeat(((byte)1, (byte)50), 29), (194, 33)]))); // the last entry
    }

    [Fact]
    public void A_short_refused_or_senseless_sata_answer_gives_nothing()
    {
        Assert.Null(DriveQueries.ParseSmart([]));
        Assert.Null(DriveQueries.ParseSmart(Smart((194, 29)).AsSpan(0, 527)));
        Assert.Null(DriveQueries.ParseSmart(Smart()));
        Assert.Null(DriveQueries.ParseSmart(Smart((194, 200), (190, 0))));
        Assert.Null(DriveQueries.ParseSmart(Enumerable.Repeat((byte)0xFF, 528).ToArray()));
        var refused = Smart((194, 29));
        refused[4] = 4; // the drive's error
        Assert.Null(DriveQueries.ParseSmart(refused));
    }

    [Fact]
    public void A_device_answer_gives_bus_and_model_but_never_the_serial_number()
    {
        var answer = new byte[96];
        answer[10] = 1;
        BinaryPrimitives.WriteInt32LittleEndian(answer.AsSpan(16), 40);
        BinaryPrimitives.WriteInt32LittleEndian(answer.AsSpan(24), 70);
        BinaryPrimitives.WriteInt32LittleEndian(answer.AsSpan(28), 17);
        Encoding.ASCII.GetBytes("Demo NVMe 1TB   \0", answer.AsSpan(40));
        Encoding.ASCII.GetBytes("SERIAL-0001\0", answer.AsSpan(70));
        Assert.Equal((17, true, "Demo NVMe 1TB"), DriveQueries.ParseDevice(answer));
        Assert.Null(DriveQueries.ParseDevice(answer.AsSpan(0, 31)));
        BinaryPrimitives.WriteInt32LittleEndian(answer.AsSpan(16), 4000); // points outside the answer
        Assert.Equal("", DriveQueries.ParseDevice(answer)!.Value.Model);
        BinaryPrimitives.WriteInt32LittleEndian(answer.AsSpan(16), 0); // no name at all
        Assert.Equal("", DriveQueries.ParseDevice(answer)!.Value.Model);
    }

    /* ---------- when a drive is asked ---------- */

    private static readonly DriveHealth.Drive Nvme = new(1, "nvme", "Demo NVMe 1TB", false), Ssd = new(0, "ssd", "Demo SSD 2TB", true), Hdd = new(2, "hdd", "Demo HDD 4TB", true);

    /// <summary>A PC with invented drives and its own clock; counts the questions to each drive.</summary>
    private sealed class Pc(params DriveHealth.Drive[] drives)
    {
        public long Now;
        public DriveHealth.Drive[] Drives = drives;
        public readonly Dictionary<int, int> Asked = [];
        public readonly Dictionary<int, double?> Celsius = [];
        public readonly Dictionary<int, (bool On, ulong Use)> Rest = [];
        public Action<DriveHealth.Drive> BeforeAnswer = _ => { };
        public DriveHealth Reader(bool sataAnswers = true, int patience = 60_000) => new(new(_ => Drives, drive => Rest.GetValueOrDefault(drive.Number, (true, 1ul)), drive =>
        {
            lock (Asked) Asked[drive.Number] = Asked.GetValueOrDefault(drive.Number) + 1;
            BeforeAnswer(drive);
            return new(Celsius.GetValueOrDefault(drive.Number, 40) is { } celsius ? [(0, celsius)] : [], null);
        }), () => Volatile.Read(ref Now), TimeSpan.FromMilliseconds(patience), sataAnswers);
    }

    [Fact]
    public void Nvme_is_asked_every_few_seconds_and_sata_about_once_a_minute()
    {
        var pc = new Pc(Nvme, Ssd);
        var reader = pc.Reader();
        for (pc.Now = 0; pc.Now < 120_000; pc.Now += 2_000) Assert.All(reader.Read(), d => Assert.Equal((40, null), (d.Temperature, d.Issue)));
        Assert.Equal(30, pc.Asked[Nvme.Number]);
        Assert.Equal(3, pc.Asked[Ssd.Number]);
        reader.Known(); // never asks
        Assert.Equal(30, pc.Asked[Nvme.Number]);
    }

    [Fact]
    public void A_value_outlives_a_missed_answer_but_not_for_long()
    {
        var pc = new Pc(Nvme);
        var reader = pc.Reader();
        Assert.Equal(40, reader.Read()[0].Temperature);
        pc.Celsius[Nvme.Number] = null;
        pc.Now = 60_000;
        Assert.Equal((40, null), (reader.Read()[0].Temperature, reader.Read()[0].Issue));
        pc.Now = 151_000;
        var old = reader.Read()[0];
        Assert.Equal((null, "silent"), (old.Temperature, old.Issue));
        Assert.Equal([(0, (double?)null)], old.Temperatures); // still the same sensor, without a value
    }

    [Fact]
    public void A_sleeping_drive_is_not_asked()
    {
        var pc = new Pc(Hdd, Ssd) { Rest = { [Hdd.Number] = (false, 1), [Ssd.Number] = (false, 1) } };
        var reader = pc.Reader();
        for (pc.Now = 0; pc.Now < 200_000; pc.Now += 10_000)
            Assert.All(reader.Read(), d => { Assert.Equal((null, "asleep"), (d.Temperature, d.Issue)); Assert.Equal([(0, (double?)null)], d.Temperatures); });
        Assert.Empty(pc.Asked);
        pc.Rest[Hdd.Number] = (true, 2); // something else woke it
        pc.Now += 60_000;
        Assert.Equal(40, reader.Read().Single(d => d.Number == Hdd.Number).Temperature);
    }

    [Fact]
    public void A_hard_disk_is_only_asked_again_after_something_else_used_it()
    {
        var pc = new Pc(Hdd, Ssd);
        var reader = pc.Reader();
        for (pc.Now = 0; pc.Now <= 600_000; pc.Now += 60_000) Assert.Equal(40, reader.Read()[0].Temperature);
        Assert.Equal(1, pc.Asked[Hdd.Number]);
        Assert.Equal(11, pc.Asked[Ssd.Number]); // nothing to wake there
        Assert.Equal((null, "asleep"), (reader.Read()[0].Temperature, reader.Read()[0].Issue)); // ten minutes at rest
        pc.Rest[Hdd.Number] = (true, 2);
        pc.Celsius[Hdd.Number] = 35;
        pc.Now += 60_000;
        Assert.Equal((35, null), (reader.Read()[0].Temperature, reader.Read()[0].Issue));
        Assert.Equal(2, pc.Asked[Hdd.Number]);
    }

    [Fact]
    public async Task A_drive_that_hangs_holds_up_neither_the_caller_nor_the_others_and_is_not_asked_twice()
    {
        using var release = new ManualResetEventSlim();
        var pc = new Pc(Ssd, Nvme);
        pc.BeforeAnswer = drive => { if (drive == Ssd) release.Wait(); };
        var reader = pc.Reader(patience: 500);
        // The other drive answers beside it. On a busy PC that can take longer than the half second the first read waits; then
        // it comes with a later one.
        await Hang.Until(() => { var drives = reader.Read(); pc.Now += 1_000; return drives is [_, { Temperature: 40 }]; }, "the other drive's answer");
        // The 150 updates span less than the 150 seconds a value counts: however late the other drive's next answers come, its last
        // one still stands. They span more than two of the hanging drive's turns.
        var clock = System.Diagnostics.Stopwatch.StartNew();
        for (var (update, start) = (0, pc.Now); update < 150; pc.Now = start + ++update * 900)
        {
            var drives = reader.Read();
            Assert.Equal((null, null), (drives[0].Temperature, drives[0].Issue)); // not known yet, so no reason either
            Assert.Equal(40, drives[1].Temperature);
        }
        // Nobody waits for the hanging drive again. Real time is the subject: half a second with each of the 150 updates would
        // be 75 seconds, without them it is next to nothing; the 40 are for a busy PC.
        Assert.InRange(clock.ElapsedMilliseconds, 0, 40_000);
        Assert.Equal(1, pc.Asked[Ssd.Number]);
        release.Set();
        Assert.True(SpinWait.SpinUntil(() => reader.Known()[0].Temperature == 40, Hang.Limit));
    }

    [Fact]
    public void A_missing_temperature_says_why()
    {
        var pc = new Pc(Ssd, Nvme, Hdd) { Celsius = { [Ssd.Number] = null, [Nvme.Number] = null, [Hdd.Number] = null } };
        Assert.Equal(["windows10", "silent", "windows10"], pc.Reader(sataAnswers: false).Read().Select(d => d.Issue));
        Assert.Equal(["silent", "silent", "silent"], pc.Reader().Read().Select(d => d.Issue));
        Assert.All(pc.Reader().Read(), d => Assert.Empty(d.Temperatures)); // no sensor that never has a value
    }

    [Theory]
    [InlineData(false, "windows10")]
    [InlineData(true, "silent")]
    public void A_hard_disk_without_a_temperature_does_not_become_a_sensor_when_it_rests(bool sataAnswers, string issue)
    {
        var pc = new Pc(Hdd) { Celsius = { [Hdd.Number] = null } };
        var reader = pc.Reader(sataAnswers);
        for (var minute = 0; minute < 6; minute++)
        {
            pc.Now = minute * 60_000;
            if (minute == 3) pc.Rest[Hdd.Number] = (true, 2);
            var drive = Assert.Single(reader.Read());
            Assert.Equal(issue, drive.Issue);
            Assert.Empty(drive.Temperatures);
        }
        Assert.Equal(2, pc.Asked[Hdd.Number]);
    }

    [Fact]
    public void A_drive_that_is_gone_leaves_and_a_new_one_in_its_place_starts_afresh()
    {
        var pc = new Pc(Nvme, Ssd);
        var reader = pc.Reader();
        Assert.Equal(2, reader.Read().Count);
        pc.Drives = [Nvme, Ssd with { Model = "Demo SSD 4TB" }];
        pc.Celsius[Ssd.Number] = null;
        pc.Now = 60_000;
        var drives = reader.Read();
        Assert.Equal(["Demo NVMe 1TB", "Demo SSD 4TB"], drives.Select(d => d.Model));
        Assert.Equal((null, "silent"), (drives[1].Temperature, drives[1].Issue)); // not the old drive's value
        pc.Drives = [Nvme];
        pc.Now = 120_000;
        Assert.Equal(["Demo NVMe 1TB"], reader.Read().Select(d => d.Model));
    }

    /* ---------- the drives widget and the sensor list ---------- */

    private static DriveValues Values(int number, string kind, double? celsius, double? life = null, string? issue = null, string model = "Demo Drive 1TB") =>
        new(number, kind, model, celsius is { } value ? [(0, value)] : [], life, issue);
    private static SensorReading Reading(string id, string name, double? value, string model = "Demo Drive 1TB") =>
        new(id, name, model, id.Contains("/level/") ? "Level" : "Temperature", id.Contains("/level/") ? "%" : "°C", value);

    [Fact]
    public void Windows_wins_and_the_sensor_library_fills_the_gaps()
    {
        SensorReading[] library = [Reading("/nvme/1/temperature/0", "Composite Temperature", 47), Reading("/nvme/1/level/20", "Life", 91)];
        Assert.Equal((41d, 97d, null), StorageService.Health([Values(1, "nvme", 41, 97)], library, 1, "Demo Drive 1TB"));
        Assert.Equal((47d, 91d, null), StorageService.Health([Values(1, "nvme", null, null, "silent")], library, 1, "Demo Drive 1TB"));
        Assert.Equal((47d, 91d, null), StorageService.Health([], library, 1, "Demo Drive 1TB"));
        // Neither has one: only then the reason counts.
        Assert.Equal(((double?)null, (double?)null, "asleep"), StorageService.Health([Values(1, "hdd", null, null, "asleep")], [], 1, "Demo Drive 1TB"));
        Assert.Equal(((double?)null, (double?)null, (string?)null), StorageService.Health([Values(2, "hdd", 33)], [], 1, "Demo Drive 1TB"));
    }

    [Fact]
    public void The_library_values_belong_to_the_drive_of_that_model_and_number()
    {
        SensorReading[] sensors =
        [
            Reading("/nvme/0/temperature/10", "Warning Temperature", 80), Reading("/nvme/0/temperature/11", "Critical Temperature", 85),
            Reading("/nvme/0/temperature/0", "Composite Temperature", 41), Reading("/nvme/0/level/1", "Percentage Used", 3),
            Reading("/nvme/3/temperature/0", "Composite Temperature", 52), Reading("/nvme/3/level/20", "Life", 80),
            Reading("/hdd/1/temperature/0", "Temperature", 30, "Other Disk"),
        ];
        Assert.Equal((41d, 97d), StorageService.Health(sensors, 0, "Demo Drive 1TB"));
        Assert.Equal((52d, 80d), StorageService.Health(sensors, 3, "Demo Drive 1TB"));
        Assert.Equal(((double?)null, (double?)null), StorageService.Health(sensors, 0, "X"));
        Assert.Null(StorageService.Health([sensors[0], sensors[1]], 0, "Demo Drive 1TB").Temperature); // limits are no temperature
    }

    [Fact]
    public void A_second_drive_of_the_same_model_does_not_borrow_the_values_of_the_first()
    {
        // Two equal drives inside and a third in a USB case, which Windows' values leave out.
        DriveValues[] windows = [Values(0, "ssd", 35, 90), Values(1, "ssd", null, issue: "silent")];
        List<SensorReading> sensors = [];
        HardwareService.AddWindowsDrives(sensors, windows);
        Assert.Equal((35d, 90d, null), StorageService.Health(windows, sensors, 0, "Demo Drive 1TB"));
        Assert.Equal(((double?)null, (double?)null, "silent"), StorageService.Health(windows, sensors, 1, "Demo Drive 1TB"));
        Assert.Equal(((double?)null, (double?)null, (string?)null), StorageService.Health(windows, sensors, 4, "Demo Drive 1TB"));
        // An id without a drive number is still matched by the model alone.
        Assert.Equal(38d, StorageService.Health([Reading("/raid/temperature/0", "Temperature", 38)], 4, "Demo Drive 1TB").Temperature);
    }

    [Fact]
    public void Drives_the_library_does_not_list_join_the_sensors_under_its_ids_and_names()
    {
        List<SensorReading> readings = [Reading("/ssd/0/temperature/0", "Temperature", 31, "Demo SSD 2TB"), new("/nvme/x", "Odd", "Odd", "Load", "%", 1)];
        HardwareService.AddWindowsDrives(readings,
        [
            Values(0, "ssd", 30, model: "Demo SSD 2TB"),
            new(1, "nvme", "Demo NVMe 1TB", [(0, 45), (1, 45), (2, 56)], 96, null),
            new(2, "hdd", "Demo HDD 4TB", [(0, null)], null, "asleep"),
            Values(3, "ssd", null, issue: "silent"),
        ]);
        Assert.Equal(
        [
            new("/ssd/0/temperature/0", "Temperature", "Demo SSD 2TB", "Temperature", "°C", 31), // the library's stays
            new("/nvme/x", "Odd", "Odd", "Load", "%", 1),
            new("/nvme/1/temperature/0", "Composite Temperature", "Demo NVMe 1TB", "Temperature", "°C", 45),
            new("/nvme/1/temperature/1", "Temperature #1", "Demo NVMe 1TB", "Temperature", "°C", 45),
            new("/nvme/1/temperature/2", "Temperature #2", "Demo NVMe 1TB", "Temperature", "°C", 56),
            new("/hdd/2/temperature/0", "Temperature", "Demo HDD 4TB", "Temperature", "°C", null), // asleep: keeps its place
        ], readings);
    }

    /// <summary>Skipped on a PC without an NVMe drive. A virtual machine's drive has no thermometer.</summary>
    private sealed class NvmeFactAttribute : FactAttribute
    {
        public NvmeFactAttribute()
        {
            if (!DriveQueries.Find([]).Any(d => d.Kind == "nvme" && !Regex.IsMatch(d.Model, "virtual|microsoft|msft|qemu|amazon|nvme_card", RegexOptions.IgnoreCase)))
                Skip = "This PC has no NVMe drive of its own.";
        }
    }

    [NvmeFact]
    public void The_real_windows_tells_an_nvme_temperature_without_administrator_rights()
    {
        var reader = new DriveHealth(new(DriveQueries.Find, DriveQueries.Rest, DriveQueries.Ask), () => Environment.TickCount64, TimeSpan.FromSeconds(10), sataAnswers: true);
        var nvme = reader.Read().First(d => d.Kind == "nvme" && d.Temperature != null);
        Assert.InRange(nvme.Temperature!.Value, 1, 119);
        Assert.Null(nvme.Issue);
        if (nvme.Life is { } life) Assert.InRange(life, 0, 100);
        // The same drive under the number Windows gives its letters, so the drives widget finds it.
        List<SensorReading> readings = [];
        HardwareService.AddWindowsDrives(readings, [nvme]);
        Assert.Equal(nvme.Number, HardwareService.DriveNumber(readings[0].Id));
        Assert.Equal((nvme.Temperature, nvme.Life, null), StorageService.Health([nvme], [], nvme.Number, nvme.Model));
    }
}
