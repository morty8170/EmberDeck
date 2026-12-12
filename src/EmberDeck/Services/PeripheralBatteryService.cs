using Windows.Devices.Enumeration;

namespace EmberDeck.Services;

/// <summary>One wireless device with its battery as the "Akkus" widget shows it. Level is null when the device is
/// known but reports no value; nothing is ever estimated without a source.</summary>
public sealed record BatteryDevice(string Id, string Name, string Type, string Connection, int? Level, bool? Charging, bool Connected, string Source, bool Approximate = false);
/// <summary>A wireless device that was seen but whose battery EmberDeck cannot read (vendor protocol).</summary>
public sealed record UnsupportedDevice(string Name, string Reason);

/// <summary>A source of battery values; each one is optional and fails on its own.</summary>
public interface IBatteryProvider
{
    string Name { get; }
    Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token);
}

/// <summary>
/// Battery levels of wireless mice, keyboards, headsets and controllers, collected from modular providers:
/// Bluetooth (the value Windows shows in its Bluetooth settings), game controllers (Windows.Gaming.Input), Logitech
/// receivers and devices (HID++ battery features) and the PC's own battery. More vendors plug in as further
/// <see cref="IBatteryProvider"/>s. Read only while a widget shows batteries (and every 5 minutes for warnings).
/// </summary>
public sealed class PeripheralBatteryService : IDisposable
{
    private readonly IReadOnlyList<IBatteryProvider> _providers;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private object _last = new { devices = Array.Empty<BatteryDevice>(), unsupported = Array.Empty<UnsupportedDevice>(), at = 0L, error = (string?)null };
    private DateTimeOffset _readAt;
    private readonly Dictionary<string, DateTimeOffset> _warned = [];
    private IReadOnlyList<BatteryDevice> _devices = [];

    // A provider that hangs in a driver call (synchronous Win32/WinRT) must not hold the whole battery read: each one
    // runs on its own task within one shared time limit; one that is still busy from an earlier read is skipped.
    private readonly TimeSpan _providerTimeout;
    private readonly Dictionary<IBatteryProvider, Task> _running = [];

    public PeripheralBatteryService(IReadOnlyList<IBatteryProvider>? providers = null, TimeSpan? providerTimeout = null)
    {
        _providers = providers ?? [new BluetoothBatteryProvider(), new GameControllerBatteryProvider(), new LogitechHidppProvider(), new RazerBatteryProvider(), new SystemBatteryProvider()];
        _providerTimeout = providerTimeout ?? TimeSpan.FromSeconds(12);
    }

    public object Last => _last;
    public IReadOnlyList<BatteryDevice> Devices => _devices;
    public bool Due(TimeSpan age) => DateTimeOffset.UtcNow - _readAt > age;

    public async Task<object> RefreshAsync()
    {
        if (!await _gate.WaitAsync(0)) return _last;
        try
        {
            _readAt = DateTimeOffset.UtcNow;
            var devices = new List<BatteryDevice>();
            var unsupported = new List<UnsupportedDevice>();
            var failed = new List<string>();
            using var timeout = new CancellationTokenSource(_providerTimeout);
            var deadline = Task.Delay(_providerTimeout);
            var started = new List<(IBatteryProvider Provider, Task<IReadOnlyList<BatteryDevice>> Read, List<UnsupportedDevice> Own)>();
            foreach (var provider in _providers)
            {
                if (_running.TryGetValue(provider, out var busy) && !busy.IsCompleted) { failed.Add(provider.Name); continue; }
                var own = new List<UnsupportedDevice>();
                var task = Task.Run(() => provider.ReadAsync(own, timeout.Token));
                _running[provider] = task;
                started.Add((provider, task, own));
            }
            foreach (var (provider, read, own) in started)
            {
                try
                {
                    if (await Task.WhenAny(read, deadline) != read)
                    {
                        _ = read.ContinueWith(t => Log.Error("battery-" + provider.Name, t.Exception!), TaskContinuationOptions.OnlyOnFaulted);
                        Log.Error("battery-" + provider.Name, new TimeoutException("Provider did not answer within the time limit."));
                        failed.Add(provider.Name);
                        continue;
                    }
                    devices.AddRange(await read);
                    unsupported.AddRange(own);
                }
                catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("battery-" + provider.Name, ex); failed.Add(provider.Name); }
            }
            var merged = Merge(devices);
            _devices = merged;
            _last = new
            {
                devices = merged,
                unsupported = unsupported.DistinctBy(u => u.Name, StringComparer.OrdinalIgnoreCase).Where(u => !merged.Any(d => SameName(d.Name, u.Name))).Take(20).ToArray(),
                at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                error = failed.Count == _providers.Count ? "Akkustände sind gerade nicht lesbar." : null,
                // Providers that failed while others worked: their devices are missing, the widget says which.
                failedProviders = failed.Count < _providers.Count ? failed.Distinct().ToArray() : [],
            };
            return _last;
        }
        finally { _gate.Release(); }
    }

    /// <summary>One entry per device: a controller that Bluetooth and Windows.Gaming.Input both report keeps the more
    /// detailed value (charging state), with the more precise level, and the stable Bluetooth id. Only devices from
    /// different sources are twins, and each entry takes at most one twin per source: two equal controllers (or a "MX
    /// Master" next to a "MX Master 3") from the same source stay two devices; equal names get "(2)", "(3)".</summary>
    internal static List<BatteryDevice> Merge(IEnumerable<BatteryDevice> devices)
    {
        var result = new List<BatteryDevice>();
        var sources = new List<HashSet<string>>();
        foreach (var device in devices.OrderBy(d => d.Source == "Bluetooth" ? 1 : 0))
        {
            var twin = Enumerable.Range(0, result.Count).FirstOrDefault(i => result[i].Type == device.Type && SameName(result[i].Name, device.Name) && !sources[i].Contains(device.Source), -1);
            if (twin < 0) { result.Add(device); sources.Add([device.Source]); continue; }
            var kept = result[twin];
            result[twin] = kept with
            {
                Id = device.Id.StartsWith("bt:", StringComparison.Ordinal) ? device.Id : kept.Id,
                Level = kept.Level ?? device.Level, Charging = kept.Charging ?? device.Charging, Connected = kept.Connected || device.Connected,
            };
            sources[twin].Add(device.Source);
        }
        foreach (var group in result.Select((d, i) => (d, i)).GroupBy(x => x.d.Name, StringComparer.OrdinalIgnoreCase).Where(g => g.Count() > 1))
            foreach (var (entry, n) in group.Skip(1).Select((x, n) => (x, n)))
                result[entry.i] = entry.d with { Name = $"{entry.d.Name} ({n + 2})" };
        return result.OrderByDescending(d => d.Connected).ThenBy(d => d.Level ?? 101).ThenBy(d => d.Name, StringComparer.CurrentCultureIgnoreCase).ToList();
    }

    /// <summary>A short id that stays the same across starts (string.GetHashCode is different in every process).</summary>
    internal static string StableId(string value) =>
        Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(value)))[..8].ToLowerInvariant();
    internal static bool SameName(string a, string b)
    {
        static string Fold(string s) => new(s.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant).ToArray());
        var x = Fold(a); var y = Fold(b);
        return x.Length > 2 && y.Length > 2 && (x == y || x.Contains(y) || y.Contains(x));
    }

    /// <summary>Low battery notices from every "Akkus" widget that asks for them; one per device until it was charged
    /// above the threshold again.</summary>
    public void CheckWarnings(JsonNode? profile, NotificationCenter notifications)
    {
        var widgets = StorageService.Widgets(profile, "batteries").Where(w => w["config"]?["batteryNotify"]?.GetValue<bool>() == true).ToList();
        if (widgets.Count == 0) return;
        var warn = widgets.Max(w => w["config"]?["batteryWarn"]?.GetValue<double>() ?? 20);
        foreach (var device in _devices)
        {
            // A disconnected device keeps its last level: no warning from an old value.
            if (device.Level is not { } level || device.Type == "pc" || !device.Connected) continue;
            lock (_warned)
            {
                if (level > warn || device.Charging == true) { _warned.Remove(device.Id); continue; }
                if (!_warned.TryAdd(device.Id, DateTimeOffset.UtcNow)) continue;
            }
            notifications.Add($"battery:{device.Id}:{DateTimeOffset.UtcNow:yyyyMMddHH}", "Hardware", $"Akku fast leer: {device.Name}", $"Noch {level} %. Bald aufladen.", "normal");
        }
    }

    public bool NotifyWanted(JsonNode? profile) => StorageService.Widgets(profile, "batteries").Any(w => w["config"]?["batteryNotify"]?.GetValue<bool>() == true);

    public void Dispose() { foreach (var provider in _providers) (provider as IDisposable)?.Dispose(); _gate.Dispose(); }

    internal static string TypeFromText(string text) => text.ToLowerInvariant() switch
    {
        var s when s.Contains("mouse") || s.Contains("maus") => "mouse",
        var s when s.Contains("keyboard") || s.Contains("tastatur") || s.Contains("keys") => "keyboard",
        var s when s.Contains("controller") || s.Contains("gamepad") || s.Contains("joy-con") || s.Contains("dualsense") || s.Contains("dualshock") => "controller",
        var s when s.Contains("headset") || s.Contains("headphone") || s.Contains("kopfhörer") || s.Contains("buds") || s.Contains("earbud") || s.Contains("airpods") => "headset",
        var s when s.Contains("speaker") || s.Contains("lautsprecher") || s.Contains("soundbar") => "speaker",
        var s when s.Contains("phone") || s.Contains("handy") => "phone",
        _ => "other",
    };
}

/* ======================= Bluetooth (classic and Low Energy) ======================= */
/// <summary>The battery level Windows itself reads from Bluetooth devices (hands-free headsets, LE battery service) and
/// shows in its Bluetooth settings: the device property {104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2. Windows keeps the
/// last value of a disconnected device; such devices are marked as not connected.</summary>
public sealed class BluetoothBatteryProvider : IBatteryProvider
{
    internal const string BatteryKey = "{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2";
    private const string ContainerKey = "System.Devices.ContainerId";
    public string Name => "Bluetooth";

    public async Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token)
    {
        var all = await DeviceInformation.FindAllAsync("System.Devices.Present:=System.StructuredQueryType.Boolean#True", [BatteryKey, ContainerKey], DeviceInformationKind.Device).AsTask(token);
        var byContainer = new Dictionary<string, int>();
        foreach (var device in all)
        {
            if (!device.Properties.TryGetValue(BatteryKey, out var value) || value is not byte level || level > 100) continue;
            var container = device.Properties.TryGetValue(ContainerKey, out var c) && c is Guid g ? g.ToString("B") : device.Id;
            byContainer[container] = Math.Max(level, byContainer.GetValueOrDefault(container, 0));
        }
        var result = new List<BatteryDevice>();
        foreach (var (container, level) in byContainer)
        {
            string name = "Bluetooth"; var connected = true; string[] categories = [];
            try
            {
                var info = await DeviceInformation.CreateFromIdAsync(container, ["System.Devices.Connected", "System.Devices.CategoryIds"], DeviceInformationKind.DeviceContainer).AsTask(token);
                name = string.IsNullOrWhiteSpace(info.Name) ? name : info.Name.Trim();
                if (info.Properties.TryGetValue("System.Devices.Connected", out var on) && on is bool b) connected = b;
                if (info.Properties.TryGetValue("System.Devices.CategoryIds", out var ids) && ids is string[] list) categories = list;
            }
            catch (Exception ex) when (ex is ArgumentException or System.Runtime.InteropServices.COMException or UnauthorizedAccessException) { /* no container details: listed as "Bluetooth" with its level */ }
            result.Add(new("bt:" + container.Trim('{', '}'), name, Type(categories, name), "bluetooth", level, null, connected, Name));
        }
        return result;
    }

    internal static string Type(string[] categories, string name)
    {
        foreach (var category in categories)
        {
            var c = category.ToLowerInvariant();
            if (c.Contains("mouse")) return "mouse";
            if (c.Contains("keyboard")) return "keyboard";
            if (c.Contains("gaming") || c.Contains("gamepad") || c.Contains("joystick")) return "controller";
            if (c.Contains("headphone") || c.Contains("headset") || c.Contains("handsfree")) return "headset";
            if (c.Contains("speaker")) return "speaker";
            if (c.Contains("phone")) return "phone";
        }
        return PeripheralBatteryService.TypeFromText(name);
    }
}

/* ======================= Game controllers ======================= */
/// <summary>Controllers Windows.Gaming.Input knows (Xbox controllers and others that report a battery). Wired and
/// virtual controllers report no battery and are left out.</summary>
public sealed class GameControllerBatteryProvider : IBatteryProvider
{
    public string Name => "Windows.Gaming.Input";
    private bool _started;

    public Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token)
    {
        // The list fills in the background after the first access; the next read has the controllers.
        if (!_started) { _started = true; _ = Windows.Gaming.Input.RawGameController.RawGameControllers; }
        var result = new List<BatteryDevice>();
        foreach (var controller in Windows.Gaming.Input.RawGameController.RawGameControllers)
        {
            var report = controller.TryGetBatteryReport();
            if (report == null || report.Status == Windows.System.Power.BatteryStatus.NotPresent) continue;
            if (report.FullChargeCapacityInMilliwattHours is not int full || full <= 0 || report.RemainingCapacityInMilliwattHours is not int remaining) continue;
            var name = string.IsNullOrWhiteSpace(controller.DisplayName) ? "Controller" : controller.DisplayName.Trim();
            var level = (int)Math.Round(Math.Clamp(100d * remaining / full, 0, 100));
            result.Add(new("pad:" + PeripheralBatteryService.StableId(controller.NonRoamableId), name, "controller", controller.IsWireless ? "wireless" : "usb",
                level, report.Status == Windows.System.Power.BatteryStatus.Charging, true, Name));
        }
        return Task.FromResult<IReadOnlyList<BatteryDevice>>(result);
    }
}

/* ======================= This PC (laptop / tablet) ======================= */
public sealed class SystemBatteryProvider : IBatteryProvider
{
    public string Name => "Windows";
    public Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token)
    {
        var report = Windows.Devices.Power.Battery.AggregateBattery.GetReport();
        if (report.Status == Windows.System.Power.BatteryStatus.NotPresent || report.FullChargeCapacityInMilliwattHours is not int full || full <= 0 || report.RemainingCapacityInMilliwattHours is not int remaining)
            return Task.FromResult<IReadOnlyList<BatteryDevice>>([]);
        var level = (int)Math.Round(Math.Clamp(100d * remaining / full, 0, 100));
        return Task.FromResult<IReadOnlyList<BatteryDevice>>([new("system", "Dieser PC", "pc", "system", level, report.Status == Windows.System.Power.BatteryStatus.Charging, true, Name)]);
    }
}
