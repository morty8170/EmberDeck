using System.Buffers.Binary;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace EmberDeck.Services;

/// <param name="Number">Windows' number of the drive (\\.\PhysicalDrive1, MSFT_Partition.DiskNumber).</param>
/// <param name="Kind">nvme, ssd or hdd, as the sensor library calls drives in its ids.</param>
/// <param name="Temperatures">°C by the drive's own numbering: 0 is the drive as a whole, 1 to 8 are single sensors in
/// it. A null value has no current reading; empty for a drive that reports no temperature.</param>
/// <param name="Life">Remaining life in percent, from drives that report their wear.</param>
/// <param name="Issue">Why there is no temperature: "asleep", "windows10" or "silent". Null with a value, and until the
/// drive was asked for the first time.</param>
public sealed record DriveValues(int Number, string Kind, string Model, IReadOnlyList<(int Index, double? Value)> Temperatures, double? Life, string? Issue)
{
    public double? Temperature => Temperatures.Count > 0 ? Temperatures[0].Value : null;
}

/// <summary>
/// Temperature and wear of the drives inside the PC, from Windows itself and without administrator rights (the sensor
/// library needs them for every drive). A sleeping drive is not asked, and a hard disk only again after something else
/// used it: EmberDeck neither wakes a disk nor keeps it awake. Each drive is asked in the background and never twice at
/// once, so one that hangs holds up neither the other drives nor the caller.
/// </summary>
public sealed class DriveHealth
{
    /// <param name="Sata">Tells its temperature only through SMART.</param>
    internal sealed record Drive(int Number, string Kind, string Model, bool Sata);
    internal sealed record Answer(IReadOnlyList<(int Index, double Value)> Temperatures, double? Life);
    /// <summary>What Windows is asked (DriveQueries); tests answer themselves.</summary>
    /// <param name="Find">The drives there are now, given those known so far.</param>
    /// <param name="Rest">Whether the drive has power, and a number that changes with everything read or written on it.</param>
    internal sealed record Source(Func<IReadOnlyList<Drive>, IReadOnlyList<Drive>> Find, Func<Drive, (bool On, ulong Use)> Rest, Func<Drive, Answer> Ask);

    /// <summary>One reader for the whole program: the sensors and the drives widget share the answers.</summary>
    public static DriveHealth Shared { get; } = new(new(DriveQueries.Find, DriveQueries.Rest, DriveQueries.Ask), () => Environment.TickCount64,
        TimeSpan.FromMilliseconds(250), sataAnswers: Environment.OSVersion.Version.Build >= 22000 || Environment.IsPrivilegedProcess);

    private const long FindEvery = 60_000;
    /// <summary>SATA about once a minute: a little less, so that the once-a-minute reading in the background
    /// (HardwareService.StorageInterval) always finds it due.</summary>
    private static long AskEvery(Drive drive) => drive.Kind == "nvme" ? 4_000 : 55_000;
    /// <summary>How long a value counts without a newer one. A hard disk nobody uses is not asked again.</summary>
    private static long ValidFor(Drive drive) => drive.Kind == "hdd" ? 600_000 : 150_000;

    private sealed class Watched(Drive drive)
    {
        public Drive Drive { get; } = drive;
        public (Task Task, long Since) Question = (Task.CompletedTask, 0);
        public long NextAt, ReadAt;
        public IReadOnlyList<(int Index, double Value)> Temperatures = [];
        public double? Life;
        public ulong? Use;
        public string? Issue;
    }

    private readonly Source _source;
    private readonly Func<long> _now;
    private readonly TimeSpan _patience;
    private readonly bool _sataAnswers;
    private readonly Lock _gate = new();
    private Watched[] _drives = [];
    private (Task Task, long Since) _search = (Task.CompletedTask, 0);
    private long _searchAt;

    /// <param name="now">Milliseconds of a clock that is never set back.</param>
    /// <param name="patience">How long a caller waits for an answer.</param>
    /// <param name="sataAnswers">Whether SATA drives answer this program: since Windows 11 every one, before only with
    /// administrator rights.</param>
    internal DriveHealth(Source source, Func<long> now, TimeSpan patience, bool sataAnswers) =>
        (_source, _now, _patience, _sataAnswers) = (source, now, patience, sataAnswers);

    /// <summary>Asks the drives whose turn it is and gives them a moment to answer. A slower answer comes with a later
    /// call.</summary>
    public IReadOnlyList<DriveValues> Read()
    {
        Wait(() =>
        {
            if (_search.Task.IsCompleted && _now() >= _searchAt) { _searchAt = _now() + FindEvery; _search = Start(Find); }
            return [_search];
        });
        Wait(() =>
        {
            foreach (var drive in _drives)
                if (drive.Question.Task.IsCompleted && _now() >= drive.NextAt) { drive.NextAt = _now() + AskEvery(drive.Drive); drive.Question = Start(() => Ask(drive)); }
            return [.. _drives.Select(d => d.Question)];
        });
        return Known();
    }

    /// <summary>The values as they are, without asking a drive.</summary>
    public IReadOnlyList<DriveValues> Known()
    {
        lock (_gate)
            return [.. _drives.Select(d =>
            {
                var current = d.Temperatures.Count > 0 && _now() - d.ReadAt <= ValidFor(d.Drive);
                // A drive at rest keeps its place among the sensors, whether it was asked before or not.
                IReadOnlyList<(int, double?)> temperatures = d.Temperatures.Count == 0 && d.Issue == "asleep" ? [(0, null)]
                    : [.. d.Temperatures.Select(t => (t.Index, current ? t.Value : (double?)null))];
                return new DriveValues(d.Drive.Number, d.Drive.Kind, d.Drive.Model, temperatures, d.Life, current ? null : d.Issue);
            })];
    }

    private void Find()
    {
        Drive[] known;
        lock (_gate) known = [.. _drives.Select(d => d.Drive)];
        var found = _source.Find(known);
        lock (_gate) _drives = [.. found.Select(drive => _drives.FirstOrDefault(d => d.Drive == drive) ?? new Watched(drive))];
    }

    private void Ask(Watched drive)
    {
        var (on, use) = _source.Rest(drive.Drive);
        if (!on || drive.Drive.Kind == "hdd" && use == drive.Use)
        {
            // One that was asked and never had a value keeps that reason: no sensor comes and goes with its rest.
            lock (_gate) if (drive.Issue == null || drive.Temperatures.Count > 0) drive.Issue = "asleep";
            return;
        }
        var answer = _source.Ask(drive.Drive);
        lock (_gate)
        {
            drive.Use = use;
            drive.Issue = drive.Drive.Sata && !_sataAnswers ? "windows10" : "silent";
            if (answer.Temperatures.Count > 0) { drive.Temperatures = answer.Temperatures; drive.ReadAt = _now(); }
            drive.Life = answer.Life ?? drive.Life;
        }
    }

    private (Task Task, long Since) Start(Action work) => (Task.Run(() =>
    {
        try { work(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Warn("drive-health", ex); }
    }), _now());

    /// <summary>Waits for questions that have only just begun. An older one hangs, and nobody waits for it again.</summary>
    private void Wait(Func<(Task Task, long Since)[]> begin)
    {
        Task[] fresh;
        lock (_gate) fresh = [.. begin().Where(q => !q.Task.IsCompleted && _now() - q.Since < _patience.TotalMilliseconds).Select(q => q.Task)];
        if (fresh.Length > 0) Task.WaitAll(fresh, _patience);
    }
}

/// <summary>
/// The questions behind DriveHealth (winioctl.h). A drive is opened with no access right at all: that allows asking about
/// it, but neither reading nor writing its contents. NVMe drives answer Windows' storage properties, SATA drives the SMART
/// query that Windows 11 lets every program ask. The serial number in the answers is never looked at.
/// </summary>
internal static class DriveQueries
{
    private const uint QueryProperty = 0x2D1400, DiskPerformance = 0x70020, SmartReadData = 0x7008C; // SMART_RCV_DRIVE_DATA_EX
    private const int DeviceProperty = 0, SeekPenalty = 7, AdapterTemperature = 51, DeviceTemperature = 52, Endurance = 62;
    private const int Scsi = 1, Ata = 3, Raid = 8, Sas = 10, Sata = 11, Nvme = 17, Ufs = 19;
    /// <summary>What a drive can have. Anything else is a missing sensor or a broken answer.</summary>
    private static bool Plausible(int celsius) => celsius is >= 1 and < 120;

    internal static IReadOnlyList<DriveHealth.Drive> Find(IReadOnlyList<DriveHealth.Drive> known)
    {
        var drives = new List<DriveHealth.Drive>();
        for (var number = 0; number < 32; number++)
        {
            using var handle = Open(number);
            // Only drives inside the PC: no USB, memory cards, network or virtual drives.
            if (handle.IsInvalid || ParseDevice(Property(handle, DeviceProperty)) is not { Removable: false, Bus: Scsi or Ata or Raid or Sas or Sata or Nvme or Ufs } device) continue;
            var model = device.Model.Length > 0 ? device.Model : $"PhysicalDrive{number}";
            // Whether it spins is asked once per drive, so a sleeping disk is left alone later.
            var kind = device.Bus == Nvme ? "nvme" : known.FirstOrDefault(d => d.Number == number && d.Model == model)?.Kind
                ?? (Property(handle, SeekPenalty) is { Length: > 8 } seek && seek[8] == 0 ? "ssd" : "hdd");
            drives.Add(new(number, kind, model, device.Bus is Ata or Sata));
        }
        return drives;
    }

    internal static (bool On, ulong Use) Rest(DriveHealth.Drive drive)
    {
        using var handle = Open(drive.Number);
        if (handle.IsInvalid) return (true, 0);
        var counters = Query(handle, DiskPerformance, [], 128);
        // ReadCount and WriteCount, side by side.
        return (!GetDevicePowerState(handle, out var on) || on, counters.Length >= 48 ? BinaryPrimitives.ReadUInt64LittleEndian(counters.AsSpan(40)) : 0);
    }

    internal static DriveHealth.Answer Ask(DriveHealth.Drive drive)
    {
        using var handle = Open(drive.Number);
        if (handle.IsInvalid) return new([], null);
        var temperatures = ParseTemperatures(Property(handle, DeviceTemperature));
        // An NVMe drive is its own adapter; on every other bus the adapter is the PC's controller.
        if (temperatures.Count == 0 && drive.Kind == "nvme") temperatures = ParseTemperatures(Property(handle, AdapterTemperature));
        else if (temperatures.Count == 0 && ParseSmart(Query(handle, SmartReadData, SmartRequest, 528)) is { } celsius) temperatures = [(0, celsius)];
        return new(temperatures, ParseLife(Property(handle, Endurance)));
    }

    /// <summary>STORAGE_DEVICE_DESCRIPTOR: bus, removable medium and the product name.</summary>
    internal static (int Bus, bool Removable, string Model)? ParseDevice(ReadOnlySpan<byte> answer)
    {
        if (answer.Length < 32) return null;
        var at = BinaryPrimitives.ReadInt32LittleEndian(answer[16..]);
        var name = at > 0 && at < answer.Length ? answer[at..] : [];
        if (name.IndexOf((byte)0) is >= 0 and var end) name = name[..end];
        return (BinaryPrimitives.ReadInt32LittleEndian(answer[28..]), answer[10] != 0, Encoding.ASCII.GetString(name).Trim());
    }

    /// <summary>STORAGE_TEMPERATURE_DATA_DESCRIPTOR: a count, then 16 bytes per sensor. A sensor without a value (0x8000)
    /// is left out.</summary>
    internal static IReadOnlyList<(int Index, double Value)> ParseTemperatures(ReadOnlySpan<byte> answer)
    {
        const int header = 24, entry = 16, sensors = 9;
        var found = new SortedDictionary<int, double>();
        var count = answer.Length < header ? 0 : Math.Min(BinaryPrimitives.ReadUInt16LittleEndian(answer[12..]), (answer.Length - header) / entry);
        for (var i = 0; i < count; i++)
        {
            var sensor = answer.Slice(header + i * entry, entry);
            int index = BinaryPrimitives.ReadUInt16LittleEndian(sensor), celsius = BinaryPrimitives.ReadInt16LittleEndian(sensor[2..]);
            if (index < sensors && Plausible(celsius)) found.TryAdd(index, celsius);
        }
        return [.. found.Select(t => (t.Key, t.Value))];
    }

    /// <summary>STORAGE_HW_ENDURANCE_DATA_DESCRIPTOR: the used life in percent, when the drive says that this field is
    /// valid. It goes on counting past 100 once the promised amount is written.</summary>
    internal static double? ParseLife(ReadOnlySpan<byte> answer) =>
        answer.Length >= 24 && (answer[8] & 4) != 0 && BinaryPrimitives.ReadUInt32LittleEndian(answer[20..]) is <= 255 and var used ? Math.Max(0, 100 - (int)used) : null;

    /// <summary>SMART READ DATA: attribute 194 (temperature), else 190 (airflow temperature).</summary>
    internal static double? ParseSmart(ReadOnlySpan<byte> answer)
    {
        const int header = 16, first = header + 2, entry = 12, entries = 30;
        if (answer.Length < header + 512 || answer[4] != 0) return null; // the drive reports an error
        foreach (var wanted in (ReadOnlySpan<byte>)[194, 190])
            for (var at = first; at < first + entries * entry; at += entry)
                if (answer[at] == wanted && Plausible(answer[at + 5])) return answer[at + 5];
        return null;
    }

    /// <summary>SENDCMDINPARAMS: read (0xB0) the drive's attributes (0xD0). 0x4F and 0xC2 are SMART's fixed key.</summary>
    private static readonly byte[] SmartRequest = [0, 2, 0, 0, 0xD0, 1, 1, 0x4F, 0xC2, 0xA0, 0xB0, .. new byte[22]];

    private static byte[] Property(SafeFileHandle drive, int id) => Query(drive, QueryProperty, [(byte)id, .. new byte[11]], 1024);

    /// <summary>The answer, or nothing when the drive has none.</summary>
    private static byte[] Query(SafeFileHandle drive, uint question, byte[] input, int room)
    {
        var answer = new byte[room];
        return DeviceIoControl(drive, question, input, input.Length, answer, room, out var length, IntPtr.Zero) ? answer[..Math.Clamp(length, 0, room)] : [];
    }

    /// <summary>No access right, shared with everybody, and only a drive that exists.</summary>
    private static SafeFileHandle Open(int number) => CreateFile($@"\\.\PhysicalDrive{number}", 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool DeviceIoControl(SafeFileHandle device, uint code, byte[] input, int inputLength, [Out] byte[] output, int outputLength, out int returned, IntPtr overlapped);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GetDevicePowerState(SafeFileHandle device, out bool on);
}
