using System.Management;

namespace EmberDeck.Services;

/// <summary>
/// Drives for the "Laufwerke" widget: capacity from Windows (DriveInfo), type, bus, model and health from the Windows
/// storage management (MSFT_PhysicalDisk, no administrator rights), read/write speed from the Windows performance
/// counters per drive letter, temperature and wear from Windows as well (DriveHealth), otherwise from the shared sensor
/// reader. Network drives are left out (asking a disconnected share can block for a long time).
/// </summary>
/// <param name="health">Temperature and wear per drive (null: the program's shared reader).</param>
public sealed class StorageService(DriveHealth? health = null)
{
    private readonly DriveHealth _health = health ?? DriveHealth.Shared;
    private sealed record Disk(uint Number, string Model, string Media, string Bus, string Health);
    private sealed record Counter(ulong Read, ulong Write, ulong Time, ulong Frequency);
    private Dictionary<char, Disk> _disks = [];
    private DateTimeOffset _disksAt;
    private Dictionary<string, Counter> _counters = [];
    private readonly Dictionary<string, DateTimeOffset> _warned = [];

    public object Read(IReadOnlyList<SensorReading> sensors, Action<object>? onCapacity = null)
    {
        // DriveInfo is local. Show sizes before the storage provider and performance counters wake up.
        onCapacity?.Invoke(ReadDrives(sensors, _health.Known(), [], null, true));
        string? error = null;
        try { if (DateTimeOffset.UtcNow - _disksAt > TimeSpan.FromMinutes(5)) { _disks = ReadDisks(); _disksAt = DateTimeOffset.UtcNow; } }
        catch (Exception ex) when (ex is ManagementException or UnauthorizedAccessException or System.Runtime.InteropServices.COMException)
        { Log.Error("storage-disks", ex); error = "Windows liefert keine Laufwerksdetails; Belegung bleibt verfügbar."; _disksAt = DateTimeOffset.UtcNow; }
        Dictionary<string, (double Read, double Write)> rates = [];
        try { rates = ReadRates(); }
        catch (Exception ex) when (ex is ManagementException or UnauthorizedAccessException or System.Runtime.InteropServices.COMException) { Log.Error("storage-rates", ex); }
        return ReadDrives(sensors, _health.Read(), rates, error, false);
    }

    private object ReadDrives(IReadOnlyList<SensorReading> sensors, IReadOnlyList<DriveValues> health, Dictionary<string, (double Read, double Write)> rates, string? error, bool loading)
    {
        var drives = new List<object>();
        foreach (var drive in DriveInfo.GetDrives())
        {
            if (drive.DriveType is not (DriveType.Fixed or DriveType.Removable)) continue;
            var letter = drive.Name[..2].ToUpperInvariant();
            if (!drive.IsReady) { drives.Add(new { letter, label = "", format = "", total = 0L, free = 0L, media = "unknown", ready = false }); continue; }
            try
            {
                _disks.TryGetValue(letter[0], out var disk);
                var media = disk == null ? (drive.DriveType == DriveType.Removable ? "usb" : "unknown")
                    : disk.Bus == "usb" ? "usb" : disk.Bus == "nvme" ? "nvme" : disk.Media;
                var (temperature, life, temperatureIssue) = disk == null ? default : Health(health, sensors, (int)disk.Number, disk.Model);
                var hasRate = rates.TryGetValue(letter, out var rate);
                drives.Add(new
                {
                    letter, label = drive.VolumeLabel, format = drive.DriveFormat, total = drive.TotalSize, free = drive.TotalFreeSpace, media,
                    model = disk?.Model, bus = disk?.Bus, health = disk?.Health, temperature, life, temperatureIssue,
                    read = hasRate ? rate.Read : (double?)null, write = hasRate ? rate.Write : (double?)null, ready = true,
                });
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { drives.Add(new { letter, label = "", format = "", total = 0L, free = 0L, media = "unknown", ready = false }); }
        }
        return new { drives, at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), error, loading };
    }

    /// <summary>Drive warnings from every "Laufwerke" widget with a threshold: one notice per drive and day while it
    /// is above it. Uses DriveInfo only (cheap), so it also runs while no widget is shown.</summary>
    public void CheckWarnings(JsonNode? profile, NotificationCenter notifications)
    {
        var thresholds = new Dictionary<string, double>();
        foreach (var widget in Widgets(profile, "storage"))
        {
            if (widget["config"]?["storageWarn"]?.GetValue<double>() is not { } warn) continue;
            var only = widget["config"]?["storageDrives"]?.AsArray().Select(d => d?.GetValue<string>()).OfType<string>().ToHashSet();
            foreach (var drive in DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed))
            {
                var letter = drive.Name[..2].ToUpperInvariant();
                if (only is { Count: > 0 } && !only.Contains(letter)) continue;
                thresholds[letter] = Math.Min(thresholds.GetValueOrDefault(letter, 100), warn);
            }
        }
        foreach (var (letter, warn) in thresholds)
        {
            try
            {
                var drive = new DriveInfo(letter);
                if (!drive.IsReady || drive.TotalSize <= 0) continue;
                var used = 100d * (drive.TotalSize - drive.TotalFreeSpace) / drive.TotalSize;
                if (used < warn) { _warned.Remove(letter); continue; }
                if (_warned.TryGetValue(letter, out var at) && DateTimeOffset.UtcNow - at < TimeSpan.FromHours(12)) continue;
                _warned[letter] = DateTimeOffset.UtcNow;
                notifications.Add($"storage:{letter}:{DateTimeOffset.Now:yyyyMMdd}", "Hardware", $"Laufwerk {letter} fast voll",
                    $"{Math.Round(used)} % belegt, noch {Math.Round(drive.TotalFreeSpace / 1e9, 1)} GB frei.", "normal");
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { /* a drive removed or not ready between the checks: asked again next time */ }
        }
    }

    /// <summary>The cards of a kind on the PC's pages and on the own pages of phones and tablets: the PC warns for both. A layout that shows
    /// the PC's pages may have some left over; those are not in use (as in CaptureNeeds).</summary>
    internal static IEnumerable<JsonNode> Widgets(JsonNode? profile, string kind)
    {
        if (profile is not JsonObject saved) yield break;
        var own = (saved["deviceLayouts"] as JsonArray ?? []).OfType<JsonObject>().Where(layout => layout["mode"] is JsonValue mode && mode.TryGetValue<string>(out var word) && word == "custom").Select(layout => layout["pages"]);
        foreach (var pages in (saved["layouts"] as JsonObject ?? []).Select(mode => mode.Value).Concat(own))
            foreach (var page in (pages as JsonArray ?? []).OfType<JsonObject>())
                foreach (var widget in page["widgets"] as JsonArray ?? [])
                    if (widget?["kind"]?.GetValue<string>() == kind) yield return widget;
    }

    /// <summary>Every WMI query gives up after 5 s (a hanging storage provider must not hold the drive reading).</summary>
    internal static System.Management.EnumerationOptions WmiOptions() => new() { Timeout = TimeSpan.FromSeconds(5) };
    private static Dictionary<char, Disk> ReadDisks()
    {
        var scope = new ManagementScope(@"\\.\root\Microsoft\Windows\Storage");
        var physical = new Dictionary<uint, Disk>();
        using (var searcher = new ManagementObjectSearcher(scope, new ObjectQuery("SELECT DeviceId, FriendlyName, MediaType, BusType, HealthStatus FROM MSFT_PhysicalDisk"), WmiOptions()))
            foreach (ManagementObject disk in searcher.Get())
                using (disk)
                {
                    if (!uint.TryParse(disk["DeviceId"]?.ToString(), out var number)) continue;
                    var media = Convert.ToUInt16(disk["MediaType"] ?? 0) switch { 3 => "hdd", 4 => "ssd", 5 => "ssd", _ => "unknown" };
                    var bus = Convert.ToUInt16(disk["BusType"] ?? 0) switch { 7 => "usb", 11 => "sata", 17 => "nvme", 8 => "raid", 10 => "sas", 3 => "ata", 12 => "sd", 13 => "mmc", 14 => "virtual", 15 => "virtual", _ => "other" };
                    var health = Convert.ToUInt16(disk["HealthStatus"] ?? 5) switch { 0 => "healthy", 1 => "warning", 2 => "unhealthy", _ => "unknown" };
                    physical[number] = new(number, (disk["FriendlyName"]?.ToString() ?? "").Trim(), media, bus, health);
                }
        var letters = new Dictionary<char, Disk>();
        using (var searcher = new ManagementObjectSearcher(scope, new ObjectQuery("SELECT DriveLetter, DiskNumber FROM MSFT_Partition"), WmiOptions()))
            foreach (ManagementObject partition in searcher.Get())
                using (partition)
                {
                    var letter = Convert.ToChar(Convert.ToUInt16(partition["DriveLetter"] ?? 0));
                    if (!char.IsAsciiLetter(letter) || !uint.TryParse(partition["DiskNumber"]?.ToString(), out var number) || !physical.TryGetValue(number, out var disk)) continue;
                    letters[char.ToUpperInvariant(letter)] = disk;
                }
        return letters;
    }

    /// <summary>Bytes per second read and written per drive letter, from two readings of the raw counters.</summary>
    private Dictionary<string, (double, double)> ReadRates()
    {
        var now = new Dictionary<string, Counter>();
        using (var searcher = new ManagementObjectSearcher(new ManagementScope(@"\\.\root\cimv2"), new ObjectQuery("SELECT Name, DiskReadBytesPersec, DiskWriteBytesPersec, Timestamp_PerfTime, Frequency_PerfTime FROM Win32_PerfRawData_PerfDisk_LogicalDisk"), WmiOptions()))
            foreach (ManagementObject item in searcher.Get())
                using (item)
                {
                    var name = item["Name"]?.ToString() ?? "";
                    if (name.Length != 2 || name[1] != ':') continue;
                    now[name.ToUpperInvariant()] = new(Convert.ToUInt64(item["DiskReadBytesPersec"] ?? 0UL), Convert.ToUInt64(item["DiskWriteBytesPersec"] ?? 0UL),
                        Convert.ToUInt64(item["Timestamp_PerfTime"] ?? 0UL), Convert.ToUInt64(item["Frequency_PerfTime"] ?? 0UL));
                }
        var rates = new Dictionary<string, (double, double)>();
        foreach (var (name, counter) in now)
            if (_counters.TryGetValue(name, out var old) && counter.Time > old.Time && counter.Frequency > 0 && counter.Read >= old.Read && counter.Write >= old.Write)
            {
                var seconds = (counter.Time - old.Time) / (double)counter.Frequency;
                rates[name] = ((counter.Read - old.Read) / seconds, (counter.Write - old.Write) / seconds);
            }
        _counters = now;
        return rates;
    }

    /// <summary>Temperature (°C) and remaining life (%) of a drive: Windows' values first, else those of the sensor
    /// reader. Without a temperature the reason, when it is known (see DriveValues.Issue).</summary>
    internal static (double? Temperature, double? Life, string? TemperatureIssue) Health(IReadOnlyList<DriveValues> windows, IReadOnlyList<SensorReading> sensors, int number, string model)
    {
        var own = windows.FirstOrDefault(d => d.Number == number);
        var library = Health(sensors, number, model);
        var temperature = own?.Temperature ?? library.Temperature;
        return (temperature, own?.Life ?? library.Life, temperature == null ? own?.Issue : null);
    }

    /// <summary>The sensor reader's values, matched by model name and never those of a drive with another number.</summary>
    internal static (double? Temperature, double? Life) Health(IReadOnlyList<SensorReading> sensors, int number, string model)
    {
        static string Fold(string text) => new(text.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant).ToArray());
        var key = Fold(model);
        if (key.Length < 4) return (null, null);
        var own = sensors.Where(s => Fold(s.Group) is { Length: >= 4 } g && (g == key || g.Contains(key) || key.Contains(g))).ToList();
        own.RemoveAll(s => HardwareService.DriveNumber(s.Id) is { } other && other != number);
        // "Warning Temperature" and "Critical Temperature" are the drive's limits, not its temperature.
        var temperature = own.FirstOrDefault(s => s.Kind == "Temperature" && s.Value is > 0 and < 120 && !s.Name.Contains("Warning", StringComparison.OrdinalIgnoreCase) && !s.Name.Contains("Critical", StringComparison.OrdinalIgnoreCase))?.Value;
        double? life = own.FirstOrDefault(s => s.Kind == "Level" && (s.Name == "Life" || s.Name.Contains("Remaining Life", StringComparison.OrdinalIgnoreCase)))?.Value;
        if (life == null && own.FirstOrDefault(s => s.Kind == "Level" && s.Name.Contains("Percentage Used", StringComparison.OrdinalIgnoreCase))?.Value is { } used) life = Math.Max(0, 100 - used);
        return (temperature, life);
    }
}
