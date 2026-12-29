using Windows.Devices.Enumeration;

namespace EmberDeck.Services;

/// <summary>One wireless device with its battery as the "Akkus" widget shows it. Level is null when the device is
/// known but reports no value; nothing is ever estimated without a source.</summary>
public sealed record BatteryDevice(string Id, string Name, string Type, string Connection, int? Level, bool? Charging, bool Connected, string Source, bool Approximate = false)
{
    /// <summary>Windows lists this controller as a wired Xbox 360 pad although it reports a battery, which that pad does not
    /// have: another maker's receiver in disguise (only for <see cref="PeripheralBatteryService.Merge"/>).</summary>
    [System.Text.Json.Serialization.JsonIgnore] internal bool Disguised { get; init; }
    /// <summary>From Windows' battery node of a Bluetooth device: EmberDeck has always listed it under this id.</summary>
    [System.Text.Json.Serialization.JsonIgnore] internal bool KeepsId { get; init; }
    /// <summary>The id of Windows' own entry this one stands for (<see cref="BatteryQuery.Adopt"/>).</summary>
    [System.Text.Json.Serialization.JsonIgnore] internal string? Replaces { get; init; }
}
/// <summary>A wireless device that was seen but whose battery EmberDeck cannot read (vendor protocol).</summary>
public sealed record UnsupportedDevice(string Name, string Reason);

/// <summary>A source of battery values; each one is optional and fails on its own.</summary>
public interface IBatteryProvider
{
    string Name { get; }
    Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token);
}

/// <summary>
/// Battery levels of wireless mice, keyboards, headsets and controllers, collected from modular providers. First those
/// that only read what Windows knows: Bluetooth and Windows device containers, game controllers (Windows.Gaming.Input)
/// and the PC's own battery. Then, unless switched off (<see cref="AskReceivers"/>), those that have to send a query to a
/// device Windows has no value for (ICommandBatteryProvider: Logitech HID++, a few keyboard receivers, Flydigi, Razer).
/// More vendors plug in as further <see cref="IBatteryProvider"/>s. Read only while a widget shows batteries (and every 5 minutes for warnings).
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
    private readonly TimeProvider _time;
    private readonly Dictionary<IBatteryProvider, Task> _running = [];

    /// <param name="time">The timer of that limit (tests bring their own).</param>
    public PeripheralBatteryService(IReadOnlyList<IBatteryProvider>? providers = null, TimeSpan? providerTimeout = null, TimeProvider? time = null)
    {
        _providers = providers ?? [new BluetoothBatteryProvider(), new GameControllerBatteryProvider(), new SystemBatteryProvider(), new OtherWirelessProvider(),
            new LogitechHidppProvider(), new ReceiverBatteryProvider(gamepad: false), new ReceiverBatteryProvider(gamepad: true), new RazerBatteryProvider()];
        _providerTimeout = providerTimeout ?? TimeSpan.FromSeconds(12);
        _time = time ?? TimeProvider.System;
    }

    public object Last => _last;
    public IReadOnlyList<BatteryDevice> Devices => _devices;
    public bool Due(TimeSpan age) => DateTimeOffset.UtcNow - _readAt > age;

    /// <summary>"Akkustand von Funkempfängern abfragen" (on by default). Off: no command is sent to any device, only
    /// Windows' own values count; a round that is asking right now ends. A change is due at once.</summary>
    public bool AskReceivers
    {
        get => _askReceivers;
        set
        {
            lock (_askGate)
            {
                if (_askReceivers == value) return;
                _askReceivers = value; _readAt = default;
                if (!value) _asking?.Cancel();
            }
        }
    }
    private volatile bool _askReceivers = true;
    private readonly Lock _askGate = new();
    private CancellationTokenSource? _asking;

    /// <summary>The profile's settings (start and every save).</summary>
    public void ApplyProfile(JsonNode? profile) =>
        AskReceivers = !(profile?["settings"]?["batteryReceivers"] is JsonValue value && value.TryGetValue<bool>(out var ask) && !ask);

    /// <summary>The PC woke up, a battery card opened or somebody is back: a receiver that was silent gets another chance
    /// with the next round instead of waiting out its pause.</summary>
    public void Wake() => _woken = true;
    private volatile bool _woken;

    /// <summary>Seconds since the last input on this PC, with every regular update: the first input after two minutes
    /// without any counts as <see cref="Wake"/> (wireless keyboards and mice doze off about then).</summary>
    public void Input(long idleSeconds)
    {
        if (_idleSeconds >= 120 && idleSeconds < _idleSeconds) Wake();
        _idleSeconds = idleSeconds;
    }
    private long _idleSeconds;

    /// <param name="shown">A battery card is on screen (false: only for warnings; receivers are asked less often then).</param>
    public async Task<object> RefreshAsync(bool shown = true)
    {
        if (!await _gate.WaitAsync(0)) return _last;
        try
        {
            _readAt = DateTimeOffset.UtcNow;
            var devices = new List<BatteryDevice>();
            var unsupported = new List<UnsupportedDevice>();
            var failed = new List<string>();
            // What Windows knows comes first: a device it has a value for gets no query.
            var silent = _providers.Where(p => p is not ICommandBatteryProvider).ToList();
            await ReadAllAsync(silent, (p, own, token) => p.ReadAsync(own, token));
            var known = devices.ToArray();
            var (others, broken) = (unsupported.ToArray(), failed.ToArray());
            var commands = _providers.OfType<ICommandBatteryProvider>().ToList();
            var woken = _woken;
            _woken = false;
            // A second time only when the switch was turned off in between: then without asking.
            for (var ask = true; ; ask = false)
            {
                using var stop = new CancellationTokenSource();
                lock (_askGate) { ask = ask && _askReceivers; _asking = ask ? stop : null; }
                var query = new BatteryQuery(shown, known, Ask: ask, Woken: woken);
                await ReadAllAsync(commands, (p, own, token) => p.ReadAsync(query, own, token), stop.Token);
                lock (_askGate) _asking = null;
                if (!ask || _askReceivers) break;
                devices = [.. known]; unsupported = [.. others]; failed = [.. broken];
            }
            // Windows' entry gives way to the same value under the device's usual id.
            var replaced = devices.Select(d => d.Replaces).OfType<string>().ToHashSet();
            devices.RemoveAll(d => replaced.Contains(d.Id));
            var asked = silent.Count + commands.Count;
            var merged = Merge(devices);
            _devices = merged;
            _last = new
            {
                devices = merged,
                unsupported = unsupported.DistinctBy(u => u.Name, StringComparer.OrdinalIgnoreCase).Where(u => !merged.Any(d => SameName(d.Name, u.Name))).Take(20).ToArray(),
                at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                error = failed.Count == asked ? "Akkustände sind gerade nicht lesbar." : null,
                // Providers that failed while others worked: their devices are missing, the widget says which.
                failedProviders = failed.Count < asked ? failed.Distinct().ToArray() : [],
            };
            return _last;

            async Task ReadAllAsync<T>(IReadOnlyList<T> providers, Func<T, List<UnsupportedDevice>, CancellationToken, Task<IReadOnlyList<BatteryDevice>>> start, CancellationToken stop = default) where T : IBatteryProvider
            {
                if (providers.Count == 0) return;
                using var limit = new CancellationTokenSource(_providerTimeout, _time);
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stop, limit.Token);
                var token = timeout.Token;
                var deadline = Task.Delay(_providerTimeout, _time);
                var started = new List<(IBatteryProvider Provider, Task<IReadOnlyList<BatteryDevice>> Read, List<UnsupportedDevice> Own)>();
                foreach (var provider in providers)
                {
                    if (_running.TryGetValue(provider, out var busy) && !busy.IsCompleted) { failed.Add(provider.Name); continue; }
                    var own = new List<UnsupportedDevice>();
                    var task = Task.Run(() => start(provider, own, token));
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
                    catch (OperationCanceledException) when (stop.IsCancellationRequested) { /* switched off: the round starts over without asking */ }
                    catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("battery-" + provider.Name, ex); failed.Add(provider.Name); }
                }
            }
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
        // Preserve configured vendor and controller IDs when a Windows container starts reporting too.
        foreach (var device in devices.OrderBy(d => d.Source == "Bluetooth" ? 2 : d.Source == "Windows" ? 1 : 0))
        {
            var twin = Enumerable.Range(0, result.Count).FirstOrDefault(i => result[i].Type == device.Type && !sources[i].Contains(device.Source)
                && (SameName(result[i].Name, device.Name) || (device.Source == "Flydigi" && device.Connected && result[i].Disguised)), -1);
            if (twin < 0) { result.Add(device); sources.Add([device.Source]); continue; }
            var kept = result[twin];
            // Never promote a disconnected device's cached level or charging state to a fresh reading.
            // When both are live, prefer a reported percentage over a voltage or level-step estimate.
            var preferNew = kept.Connected != device.Connected ? device.Connected
                : device.Level != null && (kept.Level == null || (kept.Approximate && !device.Approximate));
            // Windows presents this receiver as an Xbox 360 pad and may report a generic full battery.
            // Keep the existing pad ID but prefer its actual receiver reading, including charging state.
            var nativeController = device.Source == "Flydigi" && kept.Source == "Windows.Gaming.Input" && device.Connected;
            var best = preferNew || nativeController ? device : kept;
            result[twin] = best with
            {
                Id = device.Id.StartsWith("bt:", StringComparison.Ordinal) ? device.Id : kept.Id,
                Charging = !nativeController && kept.Connected == device.Connected ? kept.Charging ?? device.Charging : best.Charging,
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
            notifications.Add($"battery:{device.Id}:{DateTimeOffset.UtcNow:yyyyMMddHH}", "Hardware", $"Akku fast leer: {device.Name}", device.Approximate ? $"Noch ca. {level} %. Bald aufladen." : $"Noch {level} %. Bald aufladen.", "normal");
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
    private const string LevelKey = "System.Devices.BatteryLife", ChargeKey = "System.Devices.ChargingState";
    private const string ConnectedKey = "System.Devices.Connected", CategoryKey = "System.Devices.CategoryIds";
    private const string LocalKey = "System.Devices.LocalMachine", MethodKey = "System.Devices.DiscoveryMethod";
    private static readonly string[] ContainerProperties = [LevelKey, ChargeKey, ConnectedKey, CategoryKey, LocalKey, MethodKey];
    internal readonly record struct Node(int Level, string Name, bool Bluetooth, bool? Charging);

    // Drivers may expose the standard percentage on a device node only. Keep the transport
    // separate from the level: an ordinary Windows battery property does not imply Bluetooth.
    internal static Node? ReadNode(IReadOnlyDictionary<string, object> properties, string name)
    {
        if (properties.GetValueOrDefault(LocalKey) is true) return null;
        var legacy = properties.GetValueOrDefault(BatteryKey);
        bool bluetooth = legacy is byte and <= 100;
        var level = properties.GetValueOrDefault(LevelKey) is byte and <= 100 ? properties[LevelKey] : legacy;
        if (level is not byte percent || percent > 100) return null;
        return new(percent, name, bluetooth, Charging(properties.GetValueOrDefault(ChargeKey)));
    }

    private static bool? Charging(object? value) => value switch { (byte)0 or false => false, (byte)1 or true => true, _ => null };
    public string Name => "Bluetooth";

    public async Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token)
    {
        var byContainer = new Dictionary<string, Node>(StringComparer.OrdinalIgnoreCase);
        var nodesRead = false;
        try
        {
            var all = await DeviceInformation.FindAllAsync("System.Devices.Present:=System.StructuredQueryType.Boolean#True",
                [BatteryKey, ContainerKey, LevelKey, ChargeKey, LocalKey], DeviceInformationKind.Device).AsTask(token);
            foreach (var device in all)
            {
                if (ReadNode(device.Properties, device.Name) is not { } node) continue;
                var container = device.Properties.TryGetValue(ContainerKey, out var c) && c is Guid g && g != Guid.Empty ? g.ToString("B") : device.Id;
                if (!byContainer.TryGetValue(container, out var known)) byContainer[container] = node;
                else
                {
                    var best = node.Level > known.Level ? node : known;
                    byContainer[container] = best with { Bluetooth = node.Bluetooth || known.Bluetooth, Charging = best.Charging ?? known.Charging ?? node.Charging };
                }
            }
            nodesRead = true;
        }
        catch (Exception ex) when (Unavailable(ex)) { /* Windows container properties can still work independently. */ }
        var result = new List<BatteryDevice>();
        // Some drivers expose the standard Windows battery properties only on the container, without a
        // Bluetooth battery node. This optional query reads local Windows metadata, never opens a device.
        try
        {
            var connected = await DeviceInformation.FindAllAsync("System.Devices.Connected:=System.StructuredQueryType.Boolean#True",
                ContainerProperties, DeviceInformationKind.DeviceContainer).AsTask(token);
            foreach (var info in connected)
            {
                var id = Guid.TryParse(info.Id, out var guid) ? guid.ToString("B") : info.Id;
                var found = byContainer.Remove(id, out var node);
                if (ContainerBattery(id, info.Name, info.Properties, found ? node : null) is { } battery)
                    result.Add(battery);
            }
        }
        catch (Exception ex) when (nodesRead && Unavailable(ex)) { /* The individual Bluetooth nodes below remain readable. */ }

        foreach (var (container, node) in byContainer)
        {
            DeviceInformation? info = null;
            try
            {
                info = await DeviceInformation.CreateFromIdAsync(container, ContainerProperties, DeviceInformationKind.DeviceContainer).AsTask(token);
            }
            catch (Exception ex) when (Unavailable(ex)) { /* Keep the last level without assuming a connection. */ }
            if (ContainerBattery(container, info?.Name, info?.Properties, node) is { } battery)
                result.Add(battery);
        }
        return result;
    }

    private static bool Unavailable(Exception ex) =>
        ex is ArgumentException or System.Runtime.InteropServices.COMException or UnauthorizedAccessException or FileNotFoundException;

    // Windows SDK propkey.h specifies a byte percentage (0..100) and a separate byte boolean.
    internal static BatteryDevice? ContainerBattery(string id, string? name, IReadOnlyDictionary<string, object>? properties,
        Node? node)
    {
        object? Property(string key) => properties?.TryGetValue(key, out var value) == true ? value : null;
        if (Property(LocalKey) is true) return null; // The PC itself is already covered by SystemBatteryProvider.
        var connected = Property(ConnectedKey) is true;
        var level = Property(LevelKey) is byte percent && percent <= 100 ? (int?)percent : null;
        // The connected container takes precedence over a driver's saved value.
        level = connected ? level ?? node?.Level : node?.Level;
        if (level is null) return null;
        var methods = Property(MethodKey) as string[] ?? [];
        var bluetooth = node?.Bluetooth == true || methods.Any(m => m.StartsWith("Bluetooth", StringComparison.OrdinalIgnoreCase));
        var connection = bluetooth ? "bluetooth" : methods.Contains("USB", StringComparer.OrdinalIgnoreCase) ? "usb" : "Windows";
        var title = !string.IsNullOrWhiteSpace(name) ? name.Trim() : !string.IsNullOrWhiteSpace(node?.Name) ? node.Value.Name.Trim() : bluetooth ? "Bluetooth" : "Windows";
        var type = Type(Property(CategoryKey) as string[] ?? [], title);
        bool? charging = connected ? Charging(Property(ChargeKey)) ?? node?.Charging : null;
        return new((bluetooth ? "bt:" : "container:") + id.Trim('{', '}'), title, type, connection, level, charging, connected,
            bluetooth ? "Bluetooth" : "Windows") { KeepsId = node?.Bluetooth == true };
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
            var model = ReceiverBatteryProvider.ControllerName(controller.HardwareVendorId, controller.HardwareProductId);
            var name = model ?? (string.IsNullOrWhiteSpace(controller.DisplayName) ? "Controller" : controller.DisplayName.Trim());
            var level = (int)Math.Round(Math.Clamp(100d * remaining / full, 0, 100));
            result.Add(new("pad:" + PeripheralBatteryService.StableId(controller.NonRoamableId), name, "controller", controller.IsWireless ? "wireless" : "usb",
                level, report.Status == Windows.System.Power.BatteryStatus.Charging, true, Name, Approximate: model != null)
                { Disguised = (controller.HardwareVendorId, controller.HardwareProductId) is (0x045E, 0x028E) });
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
