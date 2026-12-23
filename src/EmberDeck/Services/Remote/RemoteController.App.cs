namespace EmberDeck.Services.Remote;

// The EmberDeck app on Android phones over the USB cable (Android app plan, lane L2): "remote.app.install", "open",
// "remove" and "autoUpdate" (commands.ts), the app's state per cable device (UsbDevice.App, AndroidAppState, read and
// updated by the adb side: AdbBridge, AndroidApp) and pairing through the app (via "app", RemotePairVia.App).
public sealed partial class RemoteController
{
    /// <summary>"remote.app.install": installs or updates the app on the device with this serial (a device on the cable,
    /// ready and listed right now). <c>{ ok }</c>, with <c>code</c> (E-APP-…) when it did not work: E-APP-MISSING when this
    /// EmberDeck has no APK (nothing runs), else the installation's code (AndroidApp.ErrorCode). The state of the device
    /// follows in the status ("installing", then "current" or "failed").</summary>
    /// <exception cref="InvalidOperationException">The USB mode is not ready or the device is not (German message).</exception>
    public async Task<JsonObject> InstallApp(string serial)
    {
        var app = ReadyApp(serial, forwarded: false);
        if (app.Apk is null) return AppResult(false, AndroidAppCodes.Missing);
        var code = await app.InstallAsync(serial).ConfigureAwait(false);
        Raise();
        return AppResult(code == AndroidApp.Ok, AndroidApp.ErrorCode(code));
    }

    /// <summary>"remote.app.open": "Öffnen und koppeln" – opens the app on the device with this serial for its pairing
    /// (<see cref="OpenOverCable"/>): a pairing window with the one-time cable secret (named "app"), the app
    /// started by its explicit component with http://127.0.0.1:&lt;port&gt;/#pair=… and the server's Wi-Fi address when
    /// it listens on a private one; the status follows the opening ("opening", "loaded", "confirmed", "noResponse").
    /// <c>{ ok }</c>: Android took the intent (false: not, for example the app is not installed).</summary>
    /// <exception cref="InvalidOperationException">The USB mode is not ready or the device is not (German message).</exception>
    public async Task<JsonObject> OpenApp(string serial)
    {
        ReadyApp(serial, forwarded: true);
        var status = await OpenOverCable(serial).ConfigureAwait(false);
        return AppResult(status.Usb?.Opened is { Ok: true } opened && opened.Serial == serial, null);
    }

    /// <summary>"remote.app.remove": removes the app from the device with this serial (asked first in the interface: the
    /// pairing on the phone goes with it) – the way out of E-APP-INSTALL-SIGNATURE. <c>{ ok }</c>.</summary>
    /// <exception cref="InvalidOperationException">The USB mode is not ready or the device is not (German message).</exception>
    public async Task<JsonObject> RemoveApp(string serial)
    {
        var app = ReadyApp(serial, forwarded: false);
        var removed = await app.RemoveAsync(serial).ConfigureAwait(false);
        Raise();
        return AppResult(removed, null);
    }

    /// <summary>"remote.app.autoUpdate": "App automatisch aktualisieren" on or off (remote.json appAutoUpdate); the adb side
    /// follows at once.</summary>
    public Task SetAppAutoUpdate(bool on) => Turn(() =>
    {
        Save(Config with { AppAutoUpdate = on });
        IUsbBridge? bridge;
        lock (_gate) bridge = _usb;
        if (bridge?.App is { } app) app.AutoUpdate = on;
        Raise();
        return Task.CompletedTask;
    });

    /// <summary>The app this EmberDeck ships (AndroidApp.Shipped), or null.</summary>
    public AndroidAppPackage? ShippedApp { get; init; }

    /// <summary>What the ready frame tells every device about the app (RemoteServer.AppShipped): the version code of the APK
    /// this EmberDeck ships and whether it is updated by itself on the cable (the automatic update and the USB connection
    /// are both on), so the phone's notice can say what plugging in does. Null without an APK.</summary>
    public RemoteShippedApp? AppForDevices() => ShippedApp is { } app ? new RemoteShippedApp(app.VersionCode, Config is { AppAutoUpdate: true, UsbEnabled: true }) : null;

    /// <summary>What each device's last hello said about the app (shared with the server, RemoteServer.Clients; in memory
    /// only). Null: only what the device's record holds.</summary>
    public RemoteClients? Clients { get; init; }

    /// <summary>The app line the status shows for a device (its last hello since EmberDeck started, else its record).</summary>
    private string? ClientOf(RemoteDevice device) => Clients is { } clients ? clients.Of(device.Id, device.LastClient) : device.LastClient;

    /// <summary>A new adb side starts with the saved choice (from <see cref="Bridge"/>).</summary>
    private void ConfigureApp(IUsbBridge bridge, RemoteConfig config)
    {
        if (bridge.App is not { } app) return;
        app.AutoUpdate = config.AppAutoUpdate;
        app.OnScreen = serial => AppOnCable() is { } shown && shown.Serial == serial;
    }

    /* ---------------- the app's Wi-Fi address ---------------- */

    // The last opening of the app with a pairing code: the phone, when, and the Wi-Fi address it got ("" for none).
    private (string Serial, DateTimeOffset At, string Lan)? _appOpened;
    // The address last given to each device whose record does not say so yet (being given right now, or it could not be
    // stored): one try, so a phone is not started over and over. The PC may well come back to an earlier address (between
    // two networks), so only the last one counts.
    private readonly Dictionary<string, string> _addressGiven = new(StringComparer.Ordinal);

    /// <summary>Whether a device's line (<see cref="RemoteDevice.LastClient"/>) says the EmberDeck app.</summary>
    private static bool IsApp(string? client) => client?.StartsWith("app ", StringComparison.Ordinal) == true;

    /// <summary>The app on the phone on the cable while it shows EmberDeck: the device id of its session and the phone's
    /// serial. Null when it does not, and with more than one phone on the cable or more than one such device – a session does
    /// not say on which phone it runs.</summary>
    private (string DeviceId, string Serial, AndroidApp App)? AppOnCable()
    {
        IUsbBridge? bridge;
        lock (_gate) bridge = _usb;
        if (bridge is not { Running: true } || bridge.App is not { } app) return null;
        if (bridge.Status.Devices.Where(d => d.State == "device" && AdbBridge.OnCable(d.Serial)).ToList() is not [{ Reversed: true } phone]) return null;
        var shown = _hub.Sessions.Where(s => s.Secure && s.Visible && IsApp(s.Device.LastClient)).Select(s => s.Device.Id).Distinct(StringComparer.Ordinal).ToList();
        return shown is [var id] ? (id, phone.Serial, app) : null;
    }

    /// <summary>Whether the app on this device lacks the PC's present Wi-Fi address (<paramref name="lan"/>; null: no LAN
    /// listener on a private IPv4 address, nothing to give). An app whose address is not known counts as in order.</summary>
    private static bool AddressOld(RemoteDevice device, string? client, string? lan) => lan != null && IsApp(client) && device.AppLan is { } known && known != lan;

    /// <summary>The address the app gets for the Wi-Fi way right now (null: none).</summary>
    private string? LanForApp() => _server is { Listening: true } server ? AndroidApp.LanFor(server.Binding) : null;

    /// <summary>
    /// Keeps the app's Wi-Fi address right while the phone is on the cable: an app that was paired before the home network
    /// was ready (no firewall rule yet), or that knows an earlier address of the PC, gets the present one without a new
    /// pairing (AndroidApp.GiveAddressAsync) – once per change, and only while it shows EmberDeck, so nothing jumps to the
    /// front on the phone. Called when a session comes, goes or is shown and when the LAN listener starts (any thread, the
    /// server may hold its session lock): the work itself runs on the thread pool.
    /// </summary>
    private void CheckAppAddress()
    {
        if (AppOnCable() is { } shown) Task.Run(() => CheckAppAddress(shown.DeviceId, shown.Serial, shown.App)).Forget("remote-app-address");
    }

    private async Task CheckAppAddress(string deviceId, string serial, AndroidApp app)
    {
        RemoteDevice? device;
        try { device = _devices.Find(deviceId); }
        catch (InvalidOperationException) { return; }
        if (device == null) return;
        var known = device.AppLan;
        (string Serial, DateTimeOffset At, string Lan)? opened;
        lock (_gate) opened = _appOpened;
        // Paired by the last opening: it has the address that opening carried.
        if (known == null && opened is { } pairing && pairing.Serial == serial && device.PairedAt >= pairing.At)
        {
            known = pairing.Lan;
            Keep(device.Id, known);
        }
        if (_server?.Binding is not { } binding || LanForApp() is not { } lan || known == lan) return;
        lock (_gate)
        {
            if (_addressGiven.TryGetValue(deviceId, out var last) && last == lan) return;
            _addressGiven[deviceId] = lan;
        }
        if (!await app.GiveAddressAsync(serial, binding.Port, lan, VpnForApp()).ConfigureAwait(false))
        {
            // Android did not take it (the phone just left, adb hiccupped): the next change tries again.
            Forget();
            return;
        }
        if (!Keep(deviceId, lan)) return;
        Forget();
        // Every paired device knows the new address now: nothing asks for a new pairing any more.
        if (_devices.All.All(d => d.AppLan == lan)) lock (_gate) _addressChangedAt = null;
        Raise();
        void Forget() { lock (_gate) if (_addressGiven.TryGetValue(deviceId, out var last) && last == lan) _addressGiven.Remove(deviceId); }
    }

    /// <summary>Stores the address the device's app has; false when it is not paired any more or could not be stored.</summary>
    private bool Keep(string id, string lan)
    {
        try { return _devices.SetAppLan(id, lan); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException) { Log.Error("remote-app-address", ex); return false; }
    }

    /// <summary>Opens the app through the adb side (from <see cref="OpenOverCable"/>), with the Wi-Fi address of the LAN
    /// listener when it runs on a private IPv4 address (AndroidApp.LanFor) and the remote access's tailnet address while
    /// its VPN listener runs (AndroidApp.VpnFor, app 1.1 "Adresse für unterwegs"): the app tries the cable first, then the
    /// Wi-Fi address, then the VPN address.</summary>
    private Task<bool> OpenInApp(IUsbBridge bridge, string serial, string url)
    {
        var lan = LanForApp();
        lock (_gate)
            if (_appOpened is not { } last || last.Serial != serial || last.Lan != (lan ?? "")) _appOpened = (serial, _now(), lan ?? "");
        return bridge.App is { } app ? app.OpenAsync(serial, url, lan, VpnForApp()) : Task.FromResult(false);
    }

    /// <summary>The app of the running USB mode for a device that adb lists right now on the cable in state "device"
    /// (<paramref name="forwarded"/>: and EmberDeck's rule stands for it).</summary>
    private AndroidApp ReadyApp(string serial, bool forwarded)
    {
        ArgumentNullException.ThrowIfNull(serial);
        IUsbBridge? bridge;
        lock (_gate) bridge = _usb;
        if (_server?.LoopbackBinding is null || bridge is not { Running: true } || bridge.App is not { } app)
            throw new InvalidOperationException("Per USB ist gerade nichts bereit. Den Grund zeigt der Abschnitt „Per USB (Android)“.");
        if (!bridge.Status.Devices.Any(d => d.Serial == serial && d.State == "device" && AdbBridge.OnCable(d.Serial) && (!forwarded || d.Reversed)))
            throw new InvalidOperationException("Dieses Gerät ist gerade nicht per USB bereit.");
        return app;
    }

    /// <summary>The answer of the app commands: <c>{ ok }</c>, and <c>code</c> only when there is one.</summary>
    private static JsonObject AppResult(bool ok, string? code)
    {
        var result = new JsonObject { ["ok"] = ok };
        if (code != null) result["code"] = code;
        return result;
    }
}
