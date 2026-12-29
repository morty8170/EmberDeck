namespace EmberDeck.Services.Remote;

using EmberDeck.Services.Remote.Checks;
using static RemoteCheckStates;
using C = RemoteCheckCodes;
using P = RemoteCheckParams;

/// <summary>
/// The checks of "remote.diagnose" (RemoteDiagnosisRunner). The base (2.3) reads what the status, the server's refusals
/// and the phones' reports know already; the PC network checks of 2.1 (Checks/NetworkChecks.cs) read the profile and the
/// firewall rule again and probe the firewall's block rules, another firewall product, the adapters, the port's
/// listeners and the server over its own LAN address (Checks/NetworkProbes.cs, read only).
/// </summary>
public static class RemoteChecks
{
    /// <summary>Every check, once per id of <see cref="RemoteCheckIds.All"/>, with the real probes.</summary>
    public static IReadOnlyList<IRemoteCheck> Standard { get; } = With(new FirewallProbe(), new AdapterProbe(), new PortProbe(), new SelfProbe());

    /// <summary>The standard list with the given probes (tests pass fakes).</summary>
    public static IReadOnlyList<IRemoteCheck> With(IFirewallProbe firewall, IAdapterProbe adapters, IPortProbe ports, ISelfProbe self) =>
    [
        new NetworkProfileCheck(),
        new FirewallRuleCheck(),
        new FirewallBlockingCheck(firewall),
        new StatusCheck(RemoteCheckIds.AdapterChoice, AdapterChoice),
        new AdapterVirtualCheck(adapters),
        new StatusCheck(RemoteCheckIds.ListenerLan, ListenerLan),
        new PortFreeCheck(ports),
        new SelfReachCheck(self),
        new StatusCheck(RemoteCheckIds.UsbAdb, UsbAdb),
        new StatusCheck(RemoteCheckIds.UsbDevice, UsbDevices),
        new StatusCheck(RemoteCheckIds.UsbReverse, UsbReverse),
        new StatusCheck(RemoteCheckIds.PhoneReached, PhoneReached),
        new StatusCheck(RemoteCheckIds.PhoneBoot, PhoneBoot),
        new StatusCheck(RemoteCheckIds.AppInstalled, AppInstalled),
        new StatusCheck(RemoteCheckIds.AppInstall, AppInstall),
        new StatusCheck(RemoteCheckIds.AppStart, AppStart),
        // The optional remote access over a private VPN (Checks/VpnChecks.cs).
        new VpnAdapterCheck(),
        new VpnProfileCheck(),
        new VpnFirewallCheck(),
        new VpnListenerCheck(),
        new VpnSelfReachCheck(self),
    ];

    /// <summary>A check computed from the context alone, at once.</summary>
    public sealed class StatusCheck(string id, Func<RemoteCheckContext, RemoteDiagnosticCheck> read) : IRemoteCheck
    {
        public string Id { get; } = id;
        public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext context, CancellationToken cancel) => Task.FromResult(read(context));
    }

    private static RemoteDiagnosticCheck R(string id, string state, string code, params (string, string)[] parameters) =>
        RemoteDiagnosticCheck.Of(id, state, code, parameters);

    internal static RemoteDiagnosticCheck AdapterChoice(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.AdapterChoice;
        var s = c.Status;
        if (s.InterfaceId != null && s.Interfaces.All(i => i.Id != s.InterfaceId)) return R(id, Fail, C.AdapterMissing);
        if (s.Reason == RemoteReasons.NoAddress) return R(id, Fail, C.NoAddress);
        if (s.Reason == RemoteReasons.AddressChanged || s.AddressChangedAt != null) return R(id, Warn, C.AddressChanged);
        var count = (P.Count, s.Interfaces.Select(i => i.Id).Distinct(StringComparer.Ordinal).Count().ToString(System.Globalization.CultureInfo.InvariantCulture));
        // Chosen automatically between adapters in different networks: the phone may be in the other one.
        if (s.InterfaceId == null && NetworkChecks.ApartNetworks(s.Interfaces)) return R(id, Warn, C.AdapterMultiple, count);
        if (s.Listening || s.Interfaces.Length > 0) return R(id, Ok, C.Ok, count);
        return R(id, Unknown, C.NotRun);
    }

    internal static RemoteDiagnosticCheck ListenerLan(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.ListenerLan;
        var s = c.Status;
        if (s.Listening) return R(id, Ok, C.Ok);
        return s.Reason switch
        {
            RemoteReasons.Off => R(id, Fail, C.Off),
            RemoteReasons.NotAvailable => R(id, Fail, C.NotAvailable),
            { } reason when RemoteDiagnostics.Reasons.Contains(reason) => R(id, Fail, C.NotListening, (P.Reason, reason)),
            _ => R(id, Fail, C.NotListening),
        };
    }

    internal static RemoteDiagnosticCheck PortFree(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.PortFree;
        var s = c.Status;
        foreach (var (reason, listener) in new[] { (s.Reason, "lan"), (s.Usb?.Reason, "loopback"), (s.Vpn is { Enabled: true } vpn ? vpn.Reason : null, "vpn") })
        {
            // The cable or the remote access alone: a hint, the home network works.
            var state = s.Listening ? Warn : Fail;
            if (reason == RemoteReasons.PortInUse) return R(id, state, C.PortInUse, (P.Listener, listener));
            if (reason == RemoteReasons.PortReserved) return R(id, state, C.PortReserved, (P.Listener, listener));
        }
        return s.Listening || s.Usb?.Listening == true || s.Vpn?.Listening == true ? R(id, Ok, C.Ok) : R(id, Unknown, C.NotRun);
    }

    internal static RemoteDiagnosticCheck UsbAdb(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.UsbAdb;
        var usb = c.Status.Usb;
        if (usb is not { Enabled: true }) return R(id, Unknown, C.Off);
        return usb.Adb switch
        {
            "ok" => R(id, Ok, C.Ok),
            "missing" => R(id, Fail, C.AdbMissing),
            "hashChanged" => R(id, Fail, C.AdbHashChanged),
            "versionMismatch" => R(id, Warn, C.AdbVersionMismatch),
            "failed" => R(id, Fail, C.AdbFailed),
            _ => R(id, Unknown, C.NotRun),
        };
    }

    internal static RemoteDiagnosticCheck UsbDevices(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.UsbDevice;
        var usb = c.Status.Usb;
        if (usb is not { Enabled: true }) return R(id, Unknown, C.Off);
        if (usb.Adb != "ok") return R(id, Unknown, C.NotRun);
        var devices = usb.Devices;
        var count = (P.Count, devices.Count.ToString(System.Globalization.CultureInfo.InvariantCulture));
        if (devices.Any(d => d.State == "device")) return R(id, Ok, C.Ok, count);
        if (devices.Any(d => d.State == "unauthorized")) return R(id, Fail, C.DeviceUnauthorized, count);
        if (devices.Any(d => d.State == "offline")) return R(id, Fail, C.DeviceOffline, count);
        if (devices.Any(d => d.State == "wireless")) return R(id, Warn, C.DeviceWireless, count);
        return R(id, Fail, C.NoDevice, count);
    }

    internal static RemoteDiagnosticCheck UsbReverse(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.UsbReverse;
        var usb = c.Status.Usb;
        if (usb is not { Enabled: true }) return R(id, Unknown, C.Off);
        // A rule on every address of the phone (its adb could not limit it to the phone's 127.0.0.1, H-I1) works, but is said.
        if (usb.Devices.Any(d => d.Reversed && d.Wide)) return R(id, Warn, C.ReverseWide);
        if (usb.Reverse) return R(id, Ok, C.Ok);
        return usb.Listening && usb.Devices.Any(d => d.State == "device") ? R(id, Fail, C.ReverseMissing) : R(id, Unknown, C.NotRun);
    }

    /// <summary>A pairing window this old without any request for the page is a hint that phones do not get through.</summary>
    internal static readonly TimeSpan PairingQuiet = TimeSpan.FromSeconds(30);

    /// <summary>The newer of the last served page and the last refusal of the page itself decides; while a pairing window
    /// is open only signals since it opened count. Without either, a cable opening that got no request says "no-request",
    /// and a pairing window open for <see cref="PairingQuiet"/> on the LAN without a request says "not-reached" (warn).</summary>
    internal static RemoteDiagnosticCheck PhoneReached(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.PhoneReached;
        var refusals = c.Refusals;
        var pairing = c.Status.Pairing is { } offer ? offer.ManualExpires - RemotePairing.ManualLifetime : (DateTimeOffset?)null;
        DateTimeOffset? Since(DateTimeOffset? at) => at != null && (pairing == null || at >= pairing) ? at : null;
        var loopback = Since(refusals?.DocumentLoopback);
        var lan = Since(refusals?.DocumentLan);
        var vpn = Since(refusals?.DocumentVpn);
        var served = Max(Max(loopback, lan), vpn);
        var refused = refusals?.Last is { RouteClass: RemoteRouteClasses.Doc } last && Since(last.At) != null ? last : null;
        if (refused != null && (served == null || refused.At > served))
            return R(id, Fail, C.PageRefused, (P.Refusal, refused.Code), (P.Route, refused.RouteClass), (P.Listener, refused.Listener));
        if (served != null)
            return R(id, Ok, C.Ok, (P.Listener, served == loopback ? "loopback" : served == lan ? "lan" : "vpn"));
        if (c.Status.Usb?.Opened?.State == RemoteUsbOpenStates.NoResponse) return R(id, Fail, C.NoRequest, (P.Listener, "loopback"));
        if (pairing is { } start && c.Status.Listening && c.Now - start >= PairingQuiet) return R(id, Warn, C.NotReached, (P.Listener, "lan"));
        return R(id, Unknown, C.NotReached);
    }

    /// <summary>A start error this recent stays visible as a warning after the same device started fine again (the same
    /// 24 hours the troubleshooting dialog reads the reports: troubleshootRules.ts REPORT_RECENT_MS).</summary>
    internal static readonly TimeSpan PhoneErrorRecent = TimeSpan.FromHours(24);

    /// <summary>Each device's newest report decides for that device: a device whose newest report carries an error code
    /// fails (the newest such device names the code). Without one, a device that reported an error within
    /// <see cref="PhoneErrorRecent"/> and started fine afterwards warns with that code (it went wrong just now, so the
    /// dialog's steps and this check name the same code). Otherwise the newest report: "ready" is in order, an earlier
    /// stage without a code says nothing yet.</summary>
    internal static RemoteDiagnosticCheck PhoneBoot(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.PhoneBoot;
        // The EmberDeck app's own codes belong to "app-start".
        var phone = c.Phone.Where(p => !AppCode(p.Code)).ToList();
        if (phone.Count == 0) return R(id, Unknown, C.NoReport);
        var perDevice = phone.GroupBy(p => p.DeviceId, StringComparer.Ordinal).Select(g => g.MaxBy(p => p.At)!).ToList();
        if (perDevice.Where(p => p.Code != null).MaxBy(p => p.At) is { } failing)
            return R(id, Fail, C.PhoneError, (P.BootCode, failing.Code!), (P.Stage, failing.Stage), (P.Listener, failing.Listener));
        if (phone.Where(p => p.Code != null && c.Now - p.At <= PhoneErrorRecent && p.At - c.Now <= PhoneErrorRecent).MaxBy(p => p.At) is { } recovered)
            return R(id, Warn, C.PhoneError, (P.BootCode, recovered.Code!), (P.Stage, recovered.Stage), (P.Listener, recovered.Listener));
        var newest = phone.MaxBy(p => p.At)!;
        return newest.Stage == RemotePhoneStages.Ready
            ? R(id, Ok, C.Ok, (P.Listener, newest.Listener))
            : R(id, Unknown, C.NoReport, (P.Stage, newest.Stage), (P.Listener, newest.Listener));
    }

    /* ---------------- the EmberDeck app (Android app plan, lane L2) ---------------- */

    /// <summary>A code the EmberDeck app reports itself (through the phone page's start report).</summary>
    private static bool AppCode(string? code) => code != null && AndroidAppCodes.Reported.Contains(code);

    /// <summary>The app state of each device on the cable in state "device" that was looked at; null while the USB mode is
    /// off.</summary>
    private static List<AndroidAppState>? CableApps(RemoteCheckContext c) =>
        c.Status.Usb is not { Enabled: true } usb ? null
        : [.. usb.Devices.Where(d => d.State == "device" && AdbBridge.OnCable(d.Serial)).Select(d => d.App).OfType<AndroidAppState>()];

    /// <summary>The state an app is in by its version, whatever happened to its last installation.</summary>
    private static string ByVersion(AndroidAppState app) => app.Installed switch
    {
        null => AndroidAppStates.Missing,
        { } v when v < app.Shipped => AndroidAppStates.Outdated,
        { } v when v > app.Shipped => AndroidAppStates.Newer,
        _ => AndroidAppStates.Current,
    };

    /// <summary>"EmberDeck-App auf dem Handy": the app of the devices on the cable – missing, outdated or newer warn (the
    /// first of them in that order), all current is in order, an installation under way says nothing yet; without an APK
    /// in this EmberDeck the phone's app is not looked at (E-APP-MISSING).</summary>
    internal static RemoteDiagnosticCheck AppInstalled(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.AppInstalled;
        if (CableApps(c) is not { } apps) return R(id, Unknown, C.Off);
        if (apps.Count == 0) return R(id, Unknown, C.NotRun);
        var count = (P.Count, apps.Count.ToString(System.Globalization.CultureInfo.InvariantCulture));
        if (apps.Any(a => a.State == AndroidAppStates.Unavailable)) return R(id, Unknown, C.AppUnavailable, (P.AppCode, AndroidAppCodes.Missing));
        if (apps.Any(a => a.State == AndroidAppStates.Installing)) return R(id, Unknown, C.AppInstalling, count);
        var states = apps.Select(ByVersion).ToList();
        if (states.Contains(AndroidAppStates.Missing)) return R(id, Warn, C.AppMissing, count);
        if (states.Contains(AndroidAppStates.Outdated)) return R(id, Warn, C.AppOutdated, count);
        if (states.Contains(AndroidAppStates.Newer)) return R(id, Warn, C.AppNewer, count);
        return R(id, Ok, C.Ok, count);
    }

    /// <summary>"Letzte App-Installation": the code of a failed installation on a device on the cable (E-APP-MISSING when
    /// this EmberDeck has no APK to install); an installation under way says nothing yet; a device with the app and no
    /// failure is in order; only devices without the app and no failure: nothing to say.</summary>
    internal static RemoteDiagnosticCheck AppInstall(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.AppInstall;
        if (CableApps(c) is not { } apps) return R(id, Unknown, C.Off);
        if (apps.Count == 0) return R(id, Unknown, C.NotRun);
        if (apps.Any(a => a.State == AndroidAppStates.Unavailable)) return R(id, Fail, C.AppInstallFailed, (P.AppCode, AndroidAppCodes.Missing));
        if (apps.FirstOrDefault(a => a.State == AndroidAppStates.Failed && a.Code != null && AndroidAppCodes.All.Contains(a.Code)) is { } failed)
            return R(id, Fail, C.AppInstallFailed, (P.AppCode, failed.Code!));
        if (apps.Any(a => a.State == AndroidAppStates.Installing)) return R(id, Unknown, C.AppInstalling);
        return apps.Any(a => a.Installed != null) ? R(id, Ok, C.Ok) : R(id, Unknown, C.NotRun);
    }

    /// <summary>"Start der App": the codes the app reported itself. A device whose newest report carries one fails (the
    /// newest such device names it); one that reported one within <see cref="PhoneErrorRecent"/> and started fine since
    /// warns; without any, a device that signed in as the app (its hello, RemoteDevice.LastClient) is in order.</summary>
    internal static RemoteDiagnosticCheck AppStart(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.AppStart;
        var perDevice = c.Phone.GroupBy(p => p.DeviceId, StringComparer.Ordinal).Select(g => g.MaxBy(p => p.At)!).ToList();
        if (perDevice.Where(p => AppCode(p.Code)).MaxBy(p => p.At) is { } failing)
            return R(id, Fail, C.AppError, (P.AppCode, failing.Code!), (P.Listener, failing.Listener));
        if (c.Phone.Where(p => AppCode(p.Code) && c.Now - p.At <= PhoneErrorRecent && p.At - c.Now <= PhoneErrorRecent).MaxBy(p => p.At) is { } recovered)
            return R(id, Warn, C.AppError, (P.AppCode, recovered.Code!), (P.Listener, recovered.Listener));
        return c.Status.Devices.Any(d => d.LastClient?.StartsWith("app ", StringComparison.Ordinal) == true) ? R(id, Ok, C.Ok) : R(id, Unknown, C.NoReport);
    }

    private static DateTimeOffset? Max(DateTimeOffset? a, DateTimeOffset? b) => a == null ? b : b == null ? a : a > b ? a : b;
}
