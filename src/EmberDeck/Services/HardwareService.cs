using System.Runtime.InteropServices;
using System.Net.NetworkInformation;
using System.Text.Json.Serialization;
using LibreHardwareMonitor.Hardware;

namespace EmberDeck.Services;

/// <param name="Min">Temperatures only: the lowest value since EmberDeck started or the range was reset (<see cref="SensorRange"/>).</param>
/// <param name="Max">Temperatures only: the highest value in the same time.</param>
public record SensorReading(string Id, string Name, string Group, string Kind, string Unit, double? Value,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Min = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Max = null);

/// <summary>
/// Lowest and highest value of every temperature sensor since EmberDeck started, or since the range was reset
/// ("Min/Max zurücksetzen" in the hardware widget's settings). Fed with each new reading: every 2 s while something shows
/// sensors, otherwise every 15 s, so a short peak in between can be missed. Kept in memory only.
/// </summary>
public sealed class SensorRange
{
    private readonly Lock _gate = new();
    private readonly Dictionary<string, (double Min, double Max)> _range = new(StringComparer.Ordinal);

    /// <summary>The readings with Min and Max for every temperature that ever had a value in the time.</summary>
    public SensorReading[] Apply(SensorReading[] readings)
    {
        lock (_gate)
        {
            var result = new SensorReading[readings.Length];
            for (var i = 0; i < readings.Length; i++)
            {
                var reading = readings[i];
                if (reading.Kind != "Temperature") { result[i] = reading; continue; }
                if (reading.Value is { } value && double.IsFinite(value))
                    _range[reading.Id] = _range.TryGetValue(reading.Id, out var known) ? (Math.Min(known.Min, value), Math.Max(known.Max, value)) : (value, value);
                result[i] = _range.TryGetValue(reading.Id, out var range) ? reading with { Min = range.Min, Max = range.Max } : reading with { Min = null, Max = null };
            }
            return result;
        }
    }

    /// <summary>Starts over: the next reading is the first value of every sensor.</summary>
    public void Reset() { lock (_gate) _range.Clear(); }
}
/// <param name="drives">Windows' own answers about the drives (null: the program's shared reader).</param>
public sealed class HardwareService(DriveHealth? drives = null) : IDisposable
{
    private readonly DriveHealth _drives = drives ?? DriveHealth.Shared;
    private readonly Computer _computer = new() { IsCpuEnabled = true, IsGpuEnabled = true, IsMemoryEnabled = true, IsStorageEnabled = true, IsMotherboardEnabled = false, IsNetworkEnabled = false };
    private ulong _idle, _kernel, _user;
    private long _networkBytes;
    private DateTimeOffset _lastNetwork = DateTimeOffset.UtcNow;
    private bool _opened;
    private bool? _amd;
    public string? Error { get; private set; }
    public string? CpuTemperatureIssue { get; private set; }
    public SensorReading[] Read()
    {
        var readings = new List<SensorReading>();
        if (GetSystemTimes(out var idle, out var kernel, out var user))
        {
            var total = kernel - _kernel + user - _user;
            if (_kernel != 0 && total > 0) readings.Add(new("windows/cpu/load", "CPU gesamt", "Windows", "Load", "%", Math.Clamp(100d * (total - Math.Min(total, idle - _idle)) / total, 0, 100)));
            _idle = idle; _kernel = kernel; _user = user;
        }
        var memory = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
        if (GlobalMemoryStatusEx(ref memory))
        {
            readings.Add(new("windows/ram/load", "RAM belegt", "Windows", "Load", "%", memory.MemoryLoad));
            readings.Add(new("windows/ram/used", "RAM belegt", "Windows", "Data", "GB", (memory.TotalPhys - memory.AvailPhys) / 1073741824d));
            readings.Add(new("windows/ram/total", "RAM gesamt", "Windows", "Data", "GB", memory.TotalPhys / 1073741824d));
        }
        var storageNow = StorageDue(_storageAt, DateTimeOffset.UtcNow, StorageShown());
        if (storageNow) _storageAt = DateTimeOffset.UtcNow;
        try
        {
            if (!_opened) { _computer.Open(); _opened = true; }
            foreach (var hardware in _computer.Hardware) ReadHardware(hardware, readings, hardware.HardwareType != HardwareType.Storage || storageNow);
        }
        catch (Exception ex) { Error = "Einige Hardware-Sensoren sind nicht zugänglich. Windows-Messwerte bleiben verfügbar."; Log.Error("sensors", ex); AppControl.Record("modules", ex); }
        AddGraphicsMemory(readings);
        AddWindowsDrives(readings, storageNow ? _drives.Read() : _drives.Known());
        AddWindowsClocks(readings, _windowsClock.Read);
        var service = CpuSensorAccess.Read();
        CpuTemperatureIssue = ApplyCpuTemperatures(readings, service.Temperature, service.Issue, _amd ??= CpuSensorAccess.Vendor == "AuthenticAMD");
        foreach (var drive in DriveInfo.GetDrives().Where(x => FixedAndReady(x.DriveType, () => x.IsReady)))
            readings.Add(new("drive/" + drive.Name, drive.Name + " belegt", "Laufwerke", "Load", "%", 100d * (drive.TotalSize - drive.TotalFreeSpace) / drive.TotalSize));
        // Shared with the network widget's reader in the same update (one adapter enumeration per update); only real
        // adapters with a gateway count (see CountsForThroughput).
        var adapters = NetworkSnapshot.Current();
        var now = adapters.Length > 0 ? adapters[0].At : DateTimeOffset.UtcNow;
        var counted = adapters.Where(a => CountsForThroughput(a.Interface.NetworkInterfaceType, a.Interface.Description, a.Interface.GetIPProperties().GatewayAddresses.Count > 0)).ToArray();
        long received = counted.Sum(a => a.Received), sent = counted.Sum(a => a.Sent), bytes = received + sent;
        if (_networkBytes > 0 && now > _lastNetwork && bytes >= _networkBytes)
        {
            var seconds = (now - _lastNetwork).TotalSeconds;
            readings.Add(new("windows/network/rate", "Netzwerk gesamt", "Windows", "Throughput", "MB/s", (bytes - _networkBytes) / seconds / 1_000_000));
            NetworkRates = (received >= _networkReceived ? (received - _networkReceived) / seconds : null, sent >= _networkSent ? (sent - _networkSent) / seconds : null);
        }
        else NetworkRates = (null, null);
        _networkBytes = bytes; _networkReceived = received; _networkSent = sent; _lastNetwork = now;
        return readings.ToArray();
    }

    /// <summary>Download and upload of the same adapters as "windows/network/rate", in bytes per second, from the last
    /// read (null before the second read or after a counter reset). Only for the hardware history (SensorHistory): not a
    /// sensor of its own, so the card's sensor list stays as it was.</summary>
    public (double? Down, double? Up) NetworkRates { get; private set; }
    private long _networkReceived, _networkSent;
    /// <summary>Hint when the CPU sensor service delivers a value no running processor can have (and no other CPU
    /// temperature has one).</summary>
    internal const string ImplausibleServiceTemperature = "Der CPU-Sensordienst meldet einen unmöglichen Wert (zum Beispiel 0 °C). Die CPU-Temperatur bleibt deshalb leer.";

    /// <summary>The CPU temperatures of one update: impossible values, in process or from the service, count as missing;
    /// the service's value fills the right sensor. Returns the hint for a missing CPU temperature, or null while one has
    /// a value.</summary>
    internal static string? ApplyCpuTemperatures(List<SensorReading> readings, int? serviceTemperature, string? serviceIssue, bool amd)
    {
        DropImplausibleCpuTemperatures(readings);
        var plausible = serviceTemperature is { } value && PlausibleCpuTemperature(value);
        if (plausible) MergeServiceTemperature(readings, serviceTemperature!.Value, amd);
        if (readings.Any(s => CpuTemperature(s) && s.Value != null)) return null;
        return serviceTemperature != null && !plausible ? ImplausibleServiceTemperature : serviceIssue;
    }

    /// <summary>How full the memory of each graphics card is: in percent, and in GB with its total, like the PC's memory (one below
    /// 1 GB, a processor's graphics with a small piece of their own, in MB, or the sizes would not fit the percentage). Calculated
    /// from the sizes the library reads (its maker's, else Windows' own numbers; both without administrator rights), because the
    /// library's own "GPU Memory" load is something else on AMD: how busy the memory is. A chip that uses the PC's memory has none.</summary>
    internal static void AddGraphicsMemory(List<SensorReading> readings)
    {
        foreach (var adapter in readings.Select(s => HistoryMetrics.AdapterOf(s.Id)).OfType<string>().Distinct(StringComparer.Ordinal).ToArray())
        {
            SensorReading? Find(string name) => readings.Find(s => s.Kind == "SmallData" && s.Name.Equals(name, StringComparison.OrdinalIgnoreCase) && s.Id.StartsWith(adapter + "/", StringComparison.Ordinal));
            var sizes = new[] { "GPU Memory", "D3D Dedicated Memory" }.Select(source => (Used: Find(source + " Used"), Total: Find(source + " Total")))
                .Where(size => size.Used != null && size.Total?.Value is > 0).OrderBy(size => size.Used!.Value == null).FirstOrDefault();
            if (sizes.Total is not { Value: { } total, Group: var card }) continue;
            var used = sizes.Used!.Value is { } value ? Math.Clamp(value, 0, total) : (double?)null;
            var (unit, size) = total < 1024 ? ("MB", 1) : ("GB", 1024);
            readings.InsertRange(readings.FindLastIndex(s => s.Id.StartsWith(adapter + "/", StringComparison.Ordinal)) + 1,
            [
                new(adapter + "/load/vram", "VRAM belegt", card, "Load", "%", 100 * used / total),
                new(adapter + "/vram/used", "VRAM belegt", card, "Data", unit, used / size),
                new(adapter + "/vram/total", "VRAM gesamt", card, "Data", unit, total / size),
            ]);
        }
    }

    // LibreHardwareMonitor reports both per-core and aggregate/effective clocks on Ryzen.
    // Avoid mixing those with each other, the bus, or the Windows fallback.
    internal static double[] CoreClocks(IEnumerable<SensorReading> readings)
    {
        var clocks = readings.Where(s => (s.Id.StartsWith("/intelcpu/", StringComparison.Ordinal) || s.Id.StartsWith("/amdcpu/", StringComparison.Ordinal))
            && s.Kind == "Clock" && s.Value is > 0 and < 20000 && s.Name.Contains("Core", StringComparison.OrdinalIgnoreCase)
            && !s.Name.Contains("Average", StringComparison.OrdinalIgnoreCase) && !s.Name.Contains("Bus", StringComparison.OrdinalIgnoreCase)).ToArray();
        var primary = clocks.Where(s => !s.Name.Contains("Effective", StringComparison.OrdinalIgnoreCase)).ToArray();
        return (primary.Length > 0 ? primary : clocks).Select(s => s.Value!.Value).ToArray();
    }

    /// <summary>The temperatures Windows gives for the drives the sensor library does not list: without administrator
    /// rights it lists none. Same ids and names as the library's, so a sensor chosen on a card stays the same one with and
    /// without those rights.</summary>
    internal static void AddWindowsDrives(List<SensorReading> readings, IReadOnlyList<DriveValues> drives)
    {
        foreach (var drive in drives)
        {
            if (readings.Any(s => DriveNumber(s.Id) == drive.Number)) continue;
            foreach (var (index, value) in drive.Temperatures)
                readings.Add(new($"/{drive.Kind}/{drive.Number}/temperature/{index}",
                    index > 0 ? $"Temperature #{index}" : drive.Kind == "nvme" ? "Composite Temperature" : "Temperature", drive.Model, "Temperature", "°C", value));
        }
    }
    /// <summary>Windows' number of the drive a library sensor belongs to ("/nvme/1/temperature/0": 1), else null.</summary>
    internal static int? DriveNumber(string id) =>
        id.Split('/') is ["", "nvme" or "ssd" or "hdd", var number, _, ..] && int.TryParse(number, out var parsed) ? parsed : null;

    /// <summary>Windows' own clocks where the sensor library has none. An estimate gets an id of its own: it is no
    /// average of what the cores do right now, and it stays out of the history.</summary>
    internal static void AddWindowsClocks(List<SensorReading> readings, Func<WindowsCpuClock.Clocks> read)
    {
        if (CoreClocks(readings).Length != 0) return;
        var clocks = read();
        var mhz = clocks.Mhz.Where(value => value is > 0 and < 20000).ToArray();
        if (mhz.Length == 0) return;
        if (clocks.Estimated) { readings.Add(new(EstimatedClock, "Takt (Schätzung)", "Windows", "Clock", "MHz", mhz.Average())); return; }
        readings.Add(new("windows/cpu/clock/0", "Takt (Durchschnitt)", "Windows", "Clock", "MHz", mhz.Average()));
        readings.Add(new("windows/cpu/clock/1", "Schnellster Kern", "Windows", "Clock", "MHz", mhz.Max()));
    }
    internal const string EstimatedClock = "windows/cpu/clock/2";
    private readonly WindowsCpuClock _windowsClock = new();

    /// <summary>A CPU temperature sensor (in process or from the service). Intel's "Distance to TjMax" is a difference,
    /// legitimately 0 at the limit, and no temperature.</summary>
    internal static bool CpuTemperature(SensorReading s) =>
        (s.Id.StartsWith("/intelcpu/", StringComparison.Ordinal) || s.Id.StartsWith("/amdcpu/", StringComparison.Ordinal))
        && s.Kind == "Temperature" && !s.Name.Contains("Distance", StringComparison.OrdinalIgnoreCase);

    /// <summary>What a running processor can report: at least 1 °C (anything lower would also read "0 °C") and at most
    /// 125 °C (the end of the service's range; no processor keeps running hotter). Outside that range the value comes
    /// from a register read without a driver (LibreHardwareMonitor then gives 0 °C on AMD Ryzen and −20 °C for Tdie on
    /// the first X models, CCD sensors go negative) or from a register full of ones (255.9 °C).</summary>
    internal static bool PlausibleCpuTemperature(double value) => value is >= 1 and <= 125;

    /// <summary>The service's package temperature fills the in-process sensor LibreHardwareMonitor lists without a
    /// value (the app runs without administrator rights), or is added as its own sensor: "CPU Package" on Intel,
    /// "CPU (Tctl/Tdie)" on AMD Ryzen. When the service has a value it wins, also over an in-process value. On AMD the
    /// service delivers the die temperature (the offset of the first X models removed), so it goes into "Core (Tctl/Tdie)"
    /// (every model without an offset, where both are the same, so all from Zen 2 on) or "Core (Tdie)" (Ryzen 1000/2000 X,
    /// Threadripper 1000/2000), never into their "Core (Tctl)", which runs 10-27 °C higher, or a single CCD.</summary>
    internal static void MergeServiceTemperature(List<SensorReading> readings, int temperature, bool amd)
    {
        var prefix = amd ? "/amdcpu/" : "/intelcpu/";
        int Find(Func<string, bool> name) => readings.FindIndex(s => s.Id.StartsWith(prefix, StringComparison.Ordinal) && s.Kind == "Temperature" && name(s.Name));
        var index = amd ? Find(name => name.Contains("Tctl/Tdie", StringComparison.OrdinalIgnoreCase)) : Find(name => name == "CPU Package");
        if (amd && index < 0) index = Find(name => name.Contains("Tdie", StringComparison.OrdinalIgnoreCase) && !name.StartsWith("CCD", StringComparison.OrdinalIgnoreCase));
        if (index < 0)
            readings.Add(amd ? new("/amdcpu/0/temperature/package", "CPU (Tctl/Tdie)", "AMD CPU", "Temperature", "°C", temperature)
                             : new("/intelcpu/0/temperature/package", "CPU Package", "Intel CPU", "Temperature", "°C", temperature));
        else
            readings[index] = readings[index] with { Value = temperature };
    }

    /// <summary>Only real adapters with a gateway count: virtual ones (Hyper-V/WSL switches, VPN and tunnel adapters)
    /// carry the same traffic again and would double the value.</summary>
    internal static bool CountsForThroughput(NetworkInterfaceType type, string description, bool gateway) =>
        gateway && type is NetworkInterfaceType.Ethernet or NetworkInterfaceType.Wireless80211 or NetworkInterfaceType.GigabitEthernet or NetworkInterfaceType.FastEthernetT or NetworkInterfaceType.FastEthernetFx
        && !System.Text.RegularExpressions.Regex.IsMatch(description, "Hyper-V|vEthernet|Virtual|VPN|TAP-|WireGuard|Tunnel", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// <summary>The type first: asking a disconnected network drive whether it is ready can block for a long time.</summary>
    internal static bool FixedAndReady(DriveType type, Func<bool> ready) => type == DriveType.Fixed && ready();

    /// <summary>A CPU temperature no running processor can have (see <see cref="PlausibleCpuTemperature"/>) is never a
    /// real value: it counts as "no value", so the service value can fill it and the hint about the missing sensor stays.
    /// Seen as 0 °C on AMD Ryzen without the driver.</summary>
    internal static void DropImplausibleCpuTemperatures(List<SensorReading> readings)
    {
        for (var i = 0; i < readings.Count; i++)
            if (CpuTemperature(readings[i]) && readings[i].Value is { } value && !PlausibleCpuTemperature(value))
                readings[i] = readings[i] with { Value = null };
    }

    /// <summary>True while something on screen shows drive values (demand "storage"); then drive sensors follow the
    /// 2-second update. Otherwise they are read once a minute, which is enough for temperature warnings.</summary>
    public Func<bool> StorageShown { get; set; } = () => false;
    internal static readonly TimeSpan StorageInterval = TimeSpan.FromSeconds(60);
    private DateTimeOffset _storageAt;
    /// <summary>LibreHardwareMonitor's drive update asks every NVMe/SMART device; only when shown or once a minute.</summary>
    internal static bool StorageDue(DateTimeOffset last, DateTimeOffset now, bool shown) =>
        shown || last == default || now < last || now - last >= StorageInterval;

    /// <param name="update">False: keep the last values (LibreHardwareMonitor keeps them on the sensors).</param>
    private static void ReadHardware(IHardware hardware, List<SensorReading> readings, bool update = true)
    {
        if (update) hardware.Update();
        foreach (var sensor in hardware.Sensors)
        {
            var unit = sensor.SensorType switch { SensorType.Temperature => "°C", SensorType.Load or SensorType.Control or SensorType.Level => "%", SensorType.Power => "W", SensorType.Clock => "MHz", SensorType.Fan => "RPM", SensorType.Data => "GB", SensorType.SmallData => "MB", SensorType.Throughput => "B/s", SensorType.Voltage => "V", _ => sensor.SensorType.ToString() };
            readings.Add(new(sensor.Identifier.ToString(), sensor.Name, hardware.Name, sensor.SensorType.ToString(), unit, sensor.Value is float f && float.IsFinite(f) ? f : null));
        }
        foreach (var child in hardware.SubHardware) ReadHardware(child, readings, update);
    }
    public void Dispose() { _computer.Close(); _windowsClock.Dispose(); }
    [DllImport("kernel32.dll")] private static extern bool GetSystemTimes(out ulong idle, out ulong kernel, out ulong user);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);
    [StructLayout(LayoutKind.Sequential)] private struct MemoryStatus { public uint Length, MemoryLoad; public ulong TotalPhys, AvailPhys, TotalPageFile, AvailPageFile, TotalVirtual, AvailVirtual, AvailExtendedVirtual; }
}
