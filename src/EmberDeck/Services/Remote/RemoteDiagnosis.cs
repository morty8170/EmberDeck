using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

// The contract of the automatic diagnosis of "Handy & Tablet" (commands.ts: RemoteDiagnosticsView, remote/diagnostics.ts):
// fixed check ids, states, codes, parameter names and phone stages on both sides. remoteDiagnostics.test.ts compares
// every list below with its TypeScript twin; a new id or code is added on both sides at once. Never rename one: the help
// on the PC (3.2) and "Problem melden" look them up. Nothing here carries an address, a host, an adapter or device name,
// a serial number, a path or a secret: codes and parameter values are short fixed words (see RemoteDiagnosticCheck.Of).

/// <summary>The checks of the diagnosis, in the order the help shows them.</summary>
public static class RemoteCheckIds
{
    /// <summary>The Windows network profile of the listening adapter ("Privat" needed).</summary>
    public const string NetworkProfile = "network-profile";
    /// <summary>EmberDeck's own inbound firewall rule for the port (and whether adding it was declined).</summary>
    public const string FirewallRule = "firewall-rule";
    /// <summary>A rule or another firewall that blocks the port in spite of EmberDeck's rule (2.1).</summary>
    public const string FirewallBlocking = "firewall-blocking";
    /// <summary>The adapter the server listens on: a private address there, the chosen one present, unchanged.</summary>
    public const string AdapterChoice = "adapter-choice";
    /// <summary>The chosen or automatic adapter is virtual (Hyper-V, VPN, WSL …) and phones cannot reach it (2.1).</summary>
    public const string AdapterVirtual = "adapter-virtual";
    /// <summary>The LAN listener runs.</summary>
    public const string ListenerLan = "listener-lan";
    /// <summary>The port is free for the LAN and the USB listener (not taken, not reserved by Windows).</summary>
    public const string PortFree = "port-free";
    /// <summary>The server answers on its LAN address (2.1: a HEAD request of the PC itself). Traffic of the PC to itself
    /// does not pass the firewall: "ok" means "the server answers", not "a phone reaches the PC".</summary>
    public const string SelfReachLan = "self-reach-lan";
    /// <summary>adb is found, checked and runs (USB mode).</summary>
    public const string UsbAdb = "usb-adb";
    /// <summary>An Android device is on the cable and allowed (USB mode).</summary>
    public const string UsbDevice = "usb-device";
    /// <summary>adb reverse stands for a device (USB mode).</summary>
    public const string UsbReverse = "usb-reverse";
    /// <summary>A phone's browser reached the server (the page went out, or why it was refused).</summary>
    public const string PhoneReached = "phone-reached";
    /// <summary>The phone page started (the newest report of a phone, RemotePhoneReport).</summary>
    public const string PhoneBoot = "phone-boot";

    public static readonly IReadOnlyList<string> All =
    [
        NetworkProfile, FirewallRule, FirewallBlocking, AdapterChoice, AdapterVirtual, ListenerLan, PortFree, SelfReachLan,
        UsbAdb, UsbDevice, UsbReverse, PhoneReached, PhoneBoot,
    ];
}

/// <summary>The state of one check: passed, a hint, failed, not known (not run, not applicable, could not be read), or
/// still running.</summary>
public static class RemoteCheckStates
{
    public const string Ok = "ok";
    public const string Warn = "warn";
    public const string Fail = "fail";
    public const string Unknown = "unknown";
    public const string Running = "running";

    public static readonly IReadOnlyList<string> All = [Ok, Warn, Fail, Unknown, Running];
}

/// <summary>Why a check has its state. One flat list for all checks, so the help looks a code up without its check.</summary>
public static class RemoteCheckCodes
{
    // Every check.
    public const string Ok = "ok";
    /// <summary>Not checked yet (or the check is still to be built).</summary>
    public const string NotRun = "not-run";
    /// <summary>The part is switched off (the server, the USB mode): nothing to check.</summary>
    public const string Off = "off";
    /// <summary>The check itself failed or timed out (only its type is logged).</summary>
    public const string CheckFailed = "check-failed";
    // network-profile
    public const string ProfilePublic = "profile-public";
    public const string ProfileDomain = "profile-domain";
    public const string ProfileUnknown = "profile-unknown";
    // firewall-rule
    public const string RuleMissing = "rule-missing";
    public const string RuleUnreadable = "rule-unreadable";
    public const string UacDeclined = "uac-declined";
    // firewall-blocking
    public const string BlockRule = "block-rule";
    public const string ThirdPartyFirewall = "third-party-firewall";
    // adapter-choice, adapter-virtual
    public const string NoAddress = "no-address";
    public const string AddressChanged = "address-changed";
    public const string AdapterMissing = "adapter-missing";
    public const string AdapterVirtual = "adapter-virtual";
    /// <summary>Chosen automatically among adapters in different networks (Ethernet and WLAN apart): the phone may be in
    /// the other one.</summary>
    public const string AdapterMultiple = "adapter-multiple";
    // listener-lan, port-free
    public const string NotListening = "not-listening";
    public const string NotAvailable = "not-available";
    public const string PortInUse = "port-in-use";
    public const string PortReserved = "port-reserved";
    // self-reach-lan
    public const string SelfUnreachable = "self-unreachable";
    // usb-adb
    public const string AdbMissing = "adb-missing";
    public const string AdbHashChanged = "adb-hash-changed";
    public const string AdbVersionMismatch = "adb-version-mismatch";
    public const string AdbFailed = "adb-failed";
    // usb-device, usb-reverse
    public const string NoDevice = "no-device";
    public const string DeviceUnauthorized = "device-unauthorized";
    public const string DeviceOffline = "device-offline";
    public const string DeviceWireless = "device-wireless";
    public const string ReverseMissing = "reverse-missing";
    // phone-reached, phone-boot
    public const string PageRefused = "page-refused";
    public const string NoRequest = "no-request";
    public const string NotReached = "not-reached";
    public const string PhoneError = "phone-error";
    public const string NoReport = "no-report";

    public static readonly IReadOnlyList<string> All =
    [
        Ok, NotRun, Off, CheckFailed,
        ProfilePublic, ProfileDomain, ProfileUnknown,
        RuleMissing, RuleUnreadable, UacDeclined,
        BlockRule, ThirdPartyFirewall,
        NoAddress, AddressChanged, AdapterMissing, AdapterVirtual, AdapterMultiple,
        NotListening, NotAvailable, PortInUse, PortReserved,
        SelfUnreachable,
        AdbMissing, AdbHashChanged, AdbVersionMismatch, AdbFailed,
        NoDevice, DeviceUnauthorized, DeviceOffline, DeviceWireless, ReverseMissing,
        PageRefused, NoRequest, NotReached, PhoneError, NoReport,
    ];
}

/// <summary>The names a check may give details under (values: <see cref="RemoteDiagnosticCheck.ValuePattern"/>).</summary>
public static class RemoteCheckParams
{
    /// <summary>"private", "public", "domain", "unknown".</summary>
    public const string Category = "category";
    /// <summary>A fixed kind word of an adapter ("ethernet", "wifi", "virtual", "vpn", "other"), never its name (2.1).</summary>
    public const string AdapterKind = "adapterKind";
    /// <summary>A RemoteReasons word (why a listener does not run).</summary>
    public const string Reason = "reason";
    /// <summary>A RemoteRefusalCodes code.</summary>
    public const string Refusal = "refusal";
    /// <summary>A RemoteRouteClasses class.</summary>
    public const string Route = "route";
    /// <summary>"loopback" (USB) or "lan".</summary>
    public const string Listener = "listener";
    /// <summary>A phone code (RemotePhoneCodes).</summary>
    public const string BootCode = "bootCode";
    /// <summary>A phone stage (RemotePhoneStages).</summary>
    public const string Stage = "stage";
    /// <summary>A count, as digits.</summary>
    public const string Count = "count";

    public static readonly IReadOnlyList<string> All = [Category, AdapterKind, Reason, Refusal, Route, Listener, BootCode, Stage, Count];
}

/// <summary>The codes of the phone page's start (src/ui/src/remote/bootCodes.ts: BOOT_CODES); a phone reports only these.</summary>
public static class RemotePhoneCodes
{
    public static readonly IReadOnlyList<string> All = ["E-BOOT-ERROR", "E-BOOT-TIMEOUT", "E-BROWSER-OLD", "E-LOAD-TIMEOUT", "E-LOAD-FAILED", "E-INIT-TIMEOUT"];
}

/// <summary>How far the phone page got: boot.js, the interface's file, the link to the PC, its first data, ready.</summary>
public static class RemotePhoneStages
{
    public const string Boot = "boot";
    public const string Load = "load";
    public const string Link = "link";
    public const string Init = "init";
    public const string Ready = "ready";

    public static readonly IReadOnlyList<string> All = [Boot, Load, Link, Init, Ready];
}

/// <summary>One check's result (commands.ts: RemoteDiagnosticCheck). Built only through <see cref="Of"/>, which refuses
/// anything outside the fixed lists, so no text from elsewhere (an adapter name, an address) can reach the interface.</summary>
public sealed record RemoteDiagnosticCheck
{
    /// <summary>A parameter value: a short word, digits or a code – no dot, colon, space or slash (no address, no path).</summary>
    public static readonly Regex ValuePattern = new("^[A-Za-z0-9-]{1,32}$", RegexOptions.CultureInvariant);

    public string Id { get; }
    public string State { get; }
    public string Code { get; }
    public IReadOnlyDictionary<string, string>? Params { get; }

    private RemoteDiagnosticCheck(string id, string state, string code, IReadOnlyDictionary<string, string>? parameters) =>
        (Id, State, Code, Params) = (id, state, code, parameters);

    /// <exception cref="ArgumentException">An id, state, code, parameter name or value outside the contract.</exception>
    public static RemoteDiagnosticCheck Of(string id, string state, string code, IReadOnlyDictionary<string, string>? parameters = null)
    {
        if (!RemoteCheckIds.All.Contains(id)) throw new ArgumentException("Unknown check id.", nameof(id));
        if (!RemoteCheckStates.All.Contains(state)) throw new ArgumentException("Unknown check state.", nameof(state));
        if (!RemoteCheckCodes.All.Contains(code)) throw new ArgumentException("Unknown check code.", nameof(code));
        if (parameters is { Count: > 0 })
        {
            foreach (var (name, value) in parameters)
            {
                if (!RemoteCheckParams.All.Contains(name)) throw new ArgumentException("Unknown check parameter.", nameof(parameters));
                if (value is null || !ValuePattern.IsMatch(value)) throw new ArgumentException("Check parameter value is not a short word.", nameof(parameters));
            }
            return new RemoteDiagnosticCheck(id, state, code, new Dictionary<string, string>(parameters, StringComparer.Ordinal));
        }
        return new RemoteDiagnosticCheck(id, state, code, null);
    }

    public static RemoteDiagnosticCheck Of(string id, string state, string code, params (string Name, string Value)[] parameters) =>
        Of(id, state, code, parameters.Length == 0 ? null : parameters.ToDictionary(p => p.Name, p => p.Value, StringComparer.Ordinal));
}

/// <summary>The last refusal as the interface sees it: code, route class, "loopback" or "lan", when (UTC).</summary>
public sealed record RemoteRefusalLastView(string Code, string RouteClass, string Listener, DateTimeOffset At);

/// <summary>When each listener last served the page (null: not since EmberDeck started).</summary>
public sealed record RemoteDocumentServedView(DateTimeOffset? Loopback, DateTimeOffset? Lan);

/// <summary>The server's refusals (RemoteRefusalSnapshot) for the interface: a count for every code (zero included).</summary>
public sealed record RemoteRefusalsView(IReadOnlyDictionary<string, long> Counts, long Total, RemoteRefusalLastView? Last, RemoteDocumentServedView DocumentServed)
{
    public static RemoteRefusalsView From(RemoteRefusalSnapshot? snapshot)
    {
        var counts = RemoteRefusalCodes.All.ToDictionary(c => c, c => snapshot != null && snapshot.Counts.TryGetValue(c, out var n) ? n : 0L, StringComparer.Ordinal);
        var last = snapshot?.Last is { } refusal ? new RemoteRefusalLastView(refusal.Code, refusal.RouteClass, refusal.Loopback ? "loopback" : "lan", refusal.At) : null;
        return new RemoteRefusalsView(counts, counts.Values.Sum(), last, new RemoteDocumentServedView(snapshot?.DocumentLoopback, snapshot?.DocumentLan));
    }
}

/// <summary>
/// A phone's report of its start (commands.ts: RemotePhoneReport): the paired device (its id; the name is in the status's
/// device list), a code of <see cref="RemotePhoneCodes"/> or none, how far the page got (<see cref="RemotePhoneStages"/>),
/// over which listener and when (the PC's time minus the age the phone gave). Only from a signed-in session (decision in
/// docs/superpowers/plans/android-2.3-vertrag.md): frame <c>{"t":"diag","stage":…,"code":…|null,"ago":seconds}</c>.
/// </summary>
public sealed record RemotePhoneReport(string DeviceId, string? Code, string Stage, string Listener, DateTimeOffset At)
{
    /// <summary>The frame type of a report.</summary>
    public const string FrameType = "diag";
    /// <summary>Oldest report a phone may send later (it keeps a failed start and sends it after the next sign-in).</summary>
    public static readonly TimeSpan MaxAge = TimeSpan.FromDays(7);

    /// <summary>The report in a control frame of a signed-in session, or null for anything that is not exactly one: another
    /// type, an unknown code or stage, a code with "ready", an age that is not a whole number of seconds within
    /// <see cref="MaxAge"/>. Other fields are ignored and never kept.</summary>
    public static RemotePhoneReport? TryRead(JsonObject frame, string deviceId, bool loopback, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(frame);
        ArgumentNullException.ThrowIfNull(deviceId);
        if (Text(frame["t"]) != FrameType) return null;
        var stage = Text(frame["stage"]);
        if (stage == null || !RemotePhoneStages.All.Contains(stage)) return null;
        string? code = null;
        if (frame["code"] is { } codeNode)
        {
            code = Text(codeNode);
            if (code == null || !RemotePhoneCodes.All.Contains(code)) return null;
        }
        if (stage == RemotePhoneStages.Ready && code != null) return null;
        var ago = 0L;
        if (frame["ago"] is { } agoNode)
        {
            if (agoNode is not JsonValue value || !value.TryGetValue<long>(out ago) || ago < 0 || ago > (long)MaxAge.TotalSeconds) return null;
        }
        return new RemotePhoneReport(deviceId, code, stage, loopback ? "loopback" : "lan", now - TimeSpan.FromSeconds(ago));
    }

    private static string? Text(JsonNode? node) => node is JsonValue v && v.TryGetValue<string>(out var text) ? text : null;
}

/// <summary>The newest phone reports, at most <see cref="Capacity"/>, newest first by their time (<see cref="RemotePhoneReport.At"/>),
/// not by arrival: a phone sends a failed start later, after its next sign-in, with its age. Of reports with the same time
/// the one that arrived last comes first. The oldest by time goes when the log is full. Thread-safe.</summary>
public sealed class RemotePhoneLog
{
    public const int Capacity = 20;
    private readonly object _gate = new();
    private readonly LinkedList<RemotePhoneReport> _reports = new();

    public void Add(RemotePhoneReport report)
    {
        ArgumentNullException.ThrowIfNull(report);
        lock (_gate)
        {
            var node = _reports.First;
            while (node != null && node.Value.At > report.At) node = node.Next;
            if (node != null) _reports.AddBefore(node, report);
            else _reports.AddLast(report);
            while (_reports.Count > Capacity) _reports.RemoveLast();
        }
    }

    /// <summary>A device was removed: its reports go with it.</summary>
    public void Forget(string deviceId)
    {
        lock (_gate)
        {
            for (var node = _reports.First; node != null;)
            {
                var next = node.Next;
                if (node.Value.DeviceId == deviceId) _reports.Remove(node);
                node = next;
            }
        }
    }

    /// <summary>Every device was removed.</summary>
    public void Clear()
    {
        lock (_gate) _reports.Clear();
    }

    public IReadOnlyList<RemotePhoneReport> Snapshot()
    {
        lock (_gate) return [.. _reports];
    }
}

/// <summary>The diagnosis in the status (commands.ts: RemoteDiagnosticsView): the last run's checks (empty before the
/// first run; "running" for the ones still to come), whether a run is under way, when the last one ended, the server's
/// refusals and the phones' reports.</summary>
public sealed record RemoteDiagnosticsView(RemoteDiagnosticCheck[] Checks, bool Running, DateTimeOffset? LastRun, RemoteRefusalsView Refusals, RemotePhoneReport[] Phone);
