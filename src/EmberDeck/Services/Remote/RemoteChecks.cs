namespace EmberDeck.Services.Remote;

using static RemoteCheckStates;
using C = RemoteCheckCodes;
using P = RemoteCheckParams;

/// <summary>
/// The checks of "remote.diagnose" (RemoteDiagnosisRunner). The base (2.3) reads only what the status, the server's
/// refusals and the phones' reports know already. The probes of their own (firewall-blocking, adapter-virtual,
/// self-reach-lan, a declined UAC prompt for firewall-rule) are placeholders that answer "unknown"/"not-run": 2.1
/// replaces such an entry in <see cref="Standard"/> with its own <see cref="IRemoteCheck"/> class, under the same id.
/// </summary>
public static class RemoteChecks
{
    /// <summary>Every check, once per id of <see cref="RemoteCheckIds.All"/>.</summary>
    public static IReadOnlyList<IRemoteCheck> Standard { get; } =
    [
        new StatusCheck(RemoteCheckIds.NetworkProfile, NetworkProfile),
        new StatusCheck(RemoteCheckIds.FirewallRule, FirewallRuleState),
        NotBuilt(RemoteCheckIds.FirewallBlocking),
        new StatusCheck(RemoteCheckIds.AdapterChoice, AdapterChoice),
        NotBuilt(RemoteCheckIds.AdapterVirtual),
        new StatusCheck(RemoteCheckIds.ListenerLan, ListenerLan),
        new StatusCheck(RemoteCheckIds.PortFree, PortFree),
        NotBuilt(RemoteCheckIds.SelfReachLan),
        new StatusCheck(RemoteCheckIds.UsbAdb, UsbAdb),
        new StatusCheck(RemoteCheckIds.UsbDevice, UsbDevices),
        new StatusCheck(RemoteCheckIds.UsbReverse, UsbReverse),
        new StatusCheck(RemoteCheckIds.PhoneReached, PhoneReached),
        new StatusCheck(RemoteCheckIds.PhoneBoot, PhoneBoot),
    ];

    /// <summary>A check computed from the context alone, at once.</summary>
    public sealed class StatusCheck(string id, Func<RemoteCheckContext, RemoteDiagnosticCheck> read) : IRemoteCheck
    {
        public string Id { get; } = id;
        public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext context, CancellationToken cancel) => Task.FromResult(read(context));
    }

    private static StatusCheck NotBuilt(string id) => new(id, _ => R(id, Unknown, C.NotRun));

    private static RemoteDiagnosticCheck R(string id, string state, string code, params (string, string)[] parameters) =>
        RemoteDiagnosticCheck.Of(id, state, code, parameters);

    internal static RemoteDiagnosticCheck NetworkProfile(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.NetworkProfile;
        var category = c.Status.Category;
        return category switch
        {
            "private" => R(id, Ok, C.Ok, (P.Category, category)),
            "public" => R(id, Fail, C.ProfilePublic, (P.Category, category)),
            "domain" => R(id, Fail, C.ProfileDomain, (P.Category, category)),
            _ => R(id, Unknown, C.ProfileUnknown, (P.Category, "unknown")),
        };
    }

    internal static RemoteDiagnosticCheck FirewallRuleState(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.FirewallRule;
        return c.Status.Firewall switch
        {
            "ok" => R(id, Ok, C.Ok),
            "missing" => R(id, Fail, C.RuleMissing),
            _ => R(id, Unknown, C.RuleUnreadable),
        };
    }

    internal static RemoteDiagnosticCheck AdapterChoice(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.AdapterChoice;
        var s = c.Status;
        if (s.InterfaceId != null && s.Interfaces.All(i => i.Id != s.InterfaceId)) return R(id, Fail, C.AdapterMissing);
        if (s.Reason == RemoteReasons.NoAddress) return R(id, Fail, C.NoAddress);
        if (s.Reason == RemoteReasons.AddressChanged || s.AddressChangedAt != null) return R(id, Warn, C.AddressChanged);
        if (s.Listening || s.Interfaces.Length > 0) return R(id, Ok, C.Ok, (P.Count, s.Interfaces.Length.ToString(System.Globalization.CultureInfo.InvariantCulture)));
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
        foreach (var (reason, listener) in new[] { (s.Reason, "lan"), (s.Usb?.Reason, "loopback") })
        {
            if (reason == RemoteReasons.PortInUse) return R(id, Fail, C.PortInUse, (P.Listener, listener));
            if (reason == RemoteReasons.PortReserved) return R(id, Fail, C.PortReserved, (P.Listener, listener));
        }
        return s.Listening || s.Usb?.Listening == true ? R(id, Ok, C.Ok) : R(id, Unknown, C.NotRun);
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
        if (usb.Reverse) return R(id, Ok, C.Ok);
        return usb.Listening && usb.Devices.Any(d => d.State == "device") ? R(id, Fail, C.ReverseMissing) : R(id, Unknown, C.NotRun);
    }

    /// <summary>The newer of the last served page and the last refusal of the page itself decides; without either, a cable
    /// opening that got no request says "no-request".</summary>
    internal static RemoteDiagnosticCheck PhoneReached(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.PhoneReached;
        var refusals = c.Refusals;
        var served = Max(refusals?.DocumentLoopback, refusals?.DocumentLan);
        var refused = refusals?.Last is { RouteClass: RemoteRouteClasses.Doc } last ? last : null;
        if (refused != null && (served == null || refused.At > served))
            return R(id, Fail, C.PageRefused, (P.Refusal, refused.Code), (P.Route, refused.RouteClass), (P.Listener, refused.Loopback ? "loopback" : "lan"));
        if (served != null)
            return R(id, Ok, C.Ok, (P.Listener, served == refusals!.DocumentLoopback ? "loopback" : "lan"));
        return c.Status.Usb?.Opened?.State == RemoteUsbOpenStates.NoResponse
            ? R(id, Fail, C.NoRequest, (P.Listener, "loopback"))
            : R(id, Unknown, C.NotReached);
    }

    internal static RemoteDiagnosticCheck PhoneBoot(RemoteCheckContext c)
    {
        const string id = RemoteCheckIds.PhoneBoot;
        if (c.Phone.Count == 0) return R(id, Unknown, C.NoReport);
        var newest = c.Phone.MaxBy(p => p.At)!;
        return newest.Code is { } code
            ? R(id, Fail, C.PhoneError, (P.BootCode, code), (P.Stage, newest.Stage), (P.Listener, newest.Listener))
            : newest.Stage == RemotePhoneStages.Ready
                ? R(id, Ok, C.Ok, (P.Listener, newest.Listener))
                : R(id, Unknown, C.NoReport, (P.Stage, newest.Stage), (P.Listener, newest.Listener));
    }

    private static DateTimeOffset? Max(DateTimeOffset? a, DateTimeOffset? b) => a == null ? b : b == null ? a : a > b ? a : b;
}
