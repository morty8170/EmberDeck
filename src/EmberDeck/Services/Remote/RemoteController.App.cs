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

    /// <summary>"remote.app.open": "Öffnen und koppeln" – opens the app on the device with this serial like
    /// <see cref="OpenOnPhone"/> opens the browser: a pairing window with the one-time cable secret (named "app"), the app
    /// started by its explicit component with http://127.0.0.1:&lt;port&gt;/#pair=… and the server's Wi-Fi address when
    /// it listens on a private one; the status follows the opening ("opening", "loaded", "confirmed", "noResponse").
    /// <c>{ ok }</c>: Android took the intent (false: not, for example the app is not installed).</summary>
    /// <exception cref="InvalidOperationException">The USB mode is not ready or the device is not (German message).</exception>
    public async Task<JsonObject> OpenApp(string serial)
    {
        ReadyApp(serial, forwarded: true);
        var status = await OpenOverCable(serial, app: true).ConfigureAwait(false);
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

    /// <summary>What the ready frame tells every device about the app (RemoteServer.AppShipped, "appShipped"): the version
    /// code of the APK this EmberDeck ships, but only while "App automatisch aktualisieren" is on – the phone's notice
    /// promises that plugging in the cable brings the update. Null without an APK or with the automatic update off.</summary>
    public int? AppShippedForDevices(AndroidAppPackage? shipped) => shipped != null && Config.AppAutoUpdate ? shipped.VersionCode : null;

    /// <summary>What each device's last hello said about the app (shared with the server, RemoteServer.Clients; in memory
    /// only). Null: only what the device's record holds.</summary>
    public RemoteClients? Clients { get; init; }

    /// <summary>The app line the status shows for a device (its last hello since EmberDeck started, else its record).</summary>
    private string? ClientOf(RemoteDevice device) => Clients is { } clients ? clients.Of(device.Id, device.LastClient) : device.LastClient;

    /// <summary>A new adb side starts with the saved choice (from <see cref="Bridge"/>).</summary>
    private static void ConfigureApp(IUsbBridge bridge, RemoteConfig config)
    {
        if (bridge.App is { } app) app.AutoUpdate = config.AppAutoUpdate;
    }

    /// <summary>Opens the app through the adb side (from <see cref="OpenOverCable"/>), with the Wi-Fi address of the LAN
    /// listener when it runs on a private IPv4 address (AndroidApp.LanFor) and the remote access's tailnet address while
    /// its VPN listener runs (AndroidApp.VpnFor, app 1.1 "Adresse für unterwegs"): the app tries the cable first, then the
    /// Wi-Fi address, then the VPN address.</summary>
    private Task<bool> OpenInApp(IUsbBridge bridge, string serial, string url)
    {
        var lan = _server is { Listening: true } server ? AndroidApp.LanFor(server.Binding) : null;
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
