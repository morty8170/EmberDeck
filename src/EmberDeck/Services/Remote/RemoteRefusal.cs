using System.Text;

namespace EmberDeck.Services.Remote;

/// <summary>The fixed reason codes of a refusal by the remote server (<see cref="RemoteServer.Refused"/>,
/// <see cref="RemoteServer.Refusals"/>, the log and "Problem melden"). Stable words; never a value from the request.</summary>
public static class RemoteRefusalCodes
{
    /// <summary>400: no Host header (or an empty one).</summary>
    public const string HostMissing = "host-missing";
    /// <summary>421: a Host other than the listener's own (DNS rebinding, a wrong address).</summary>
    public const string HostMismatch = "host-mismatch";
    /// <summary>403: Sec-Fetch-Site not allowed for this request (RemoteSecurity.IsAllowedFetch), or sent twice.</summary>
    public const string FetchSite = "fetch-site";
    /// <summary>403: an Origin that is not this page's (or more than one).</summary>
    public const string Origin = "origin";
    /// <summary>403: the WebSocket without exactly this page's Origin, or with Sec-Fetch-Site other than same-origin.</summary>
    public const string WsOrigin = "ws-origin";
    /// <summary>403: /api/* without exactly this page's Origin, or with Sec-Fetch-Site other than same-origin.</summary>
    public const string ApiOrigin = "api-origin";
    /// <summary>The device was removed on the PC (HTTP 403, WebSocket close 4403).</summary>
    public const string Revoked = "revoked";
    /// <summary>A command with a wrong MAC (HTTP 403, WebSocket close 1008).</summary>
    public const string Mac = "mac";
    /// <summary>A wrong sign-in proof (HTTP 401 with 4401, WebSocket close 4401).</summary>
    public const string Auth = "auth";
    /// <summary>Over a rate or session limit (HTTP 429, WebSocket close 4429).</summary>
    public const string Rate = "rate";
    /// <summary>No place left or the listener stops (HTTP 503).</summary>
    public const string Busy = "busy";

    /// <summary>Every code, in a fixed order.</summary>
    public static readonly IReadOnlyList<string> All = [HostMissing, HostMismatch, FetchSite, Origin, WsOrigin, ApiOrigin, Revoked, Mac, Auth, Rate, Busy];
}

/// <summary>The rough kind of request a refusal hit: the page itself (<see cref="Doc"/>, path "/"), a build file, icon,
/// manifest, picture or unknown path (<see cref="Asset"/>), the WebSocket (<see cref="Ws"/>) or the HTTP fallback
/// (<see cref="Api"/>). Never the path itself.</summary>
public static class RemoteRouteClasses
{
    public const string Doc = "doc";
    public const string Asset = "asset";
    public const string Ws = "ws";
    public const string Api = "api";

    public static readonly IReadOnlyList<string> All = [Doc, Asset, Ws, Api];

    /// <summary>The class of a raw request path (without the query).</summary>
    public static string Of(string path) =>
        path == "/" ? Doc : path == "/ws" ? Ws : path.StartsWith("/api/", StringComparison.Ordinal) ? Api : Asset;
}

/// <summary>One refusal: its code (<see cref="RemoteRefusalCodes"/>), the route class (<see cref="RemoteRouteClasses"/>),
/// whether the USB mode's loopback listener (true) or another listener (false) refused, and when (UTC).
/// <see cref="Listener"/> names the listener (<see cref="RemoteListeners"/>: "loopback", "lan" or the remote access's
/// "vpn").</summary>
public sealed record RemoteRefusal(string Code, string RouteClass, bool Loopback, DateTimeOffset At)
{
    public string Listener { get; init; } = Loopback ? RemoteListeners.Loopback : RemoteListeners.Lan;
}

/// <summary>The page ("/") went out with 200 to a GET on one listener: the browser reached the server.</summary>
public sealed record RemoteDocumentServed(bool Loopback, DateTimeOffset At)
{
    public string Listener { get; init; } = Loopback ? RemoteListeners.Loopback : RemoteListeners.Lan;
    /// <summary>Which of its screens a page that is not paired yet says it shows (<see cref="RemotePairSteps"/>); null for
    /// every other request.</summary>
    public string? Step { get; init; }
}

/// <summary>How far an iPhone or iPad is that pairs: its page, which holds no key yet, asks for itself once with the screen it
/// shows ("/?step=…", remote/pairStep.ts). Anyone in the network can ask the same, so it is a hint and nothing else: it turns
/// the pages of the pairing dialog on the PC (RemoteStatus.PairingStep), gives no right and answers nothing but the page.</summary>
public static class RemotePairSteps
{
    /// <summary>The page is open in the browser and explains the way to the Home Screen.</summary>
    public const string Home = "home";
    /// <summary>The Home Screen app is open and waits for the code.</summary>
    public const string Code = "code";

    /// <summary>The hint of a request target, exactly as the page writes it; null for anything else.</summary>
    internal static string? Of(string rawTarget) => rawTarget switch { "/?step=home" => Home, "/?step=code" => Code, _ => null };

    /// <summary>Whether <paramref name="step"/> lies behind <paramref name="known"/> (null: none known yet).</summary>
    internal static bool Further(string step, string? known) => known == null || (known == Home && step == Code);
}

/// <summary>What the server refused since it was created (across restarts of its listeners): a count per code (every code
/// of <see cref="RemoteRefusalCodes.All"/>, zero included), the last refusal (an asset refusal replaces only another asset
/// refusal: the favicon request after a refused page never hides why the page was refused), and when each listener last
/// served the page.
/// Holds no address, host, origin, header or path.</summary>
public sealed record RemoteRefusalSnapshot(IReadOnlyDictionary<string, long> Counts, RemoteRefusal? Last, DateTimeOffset? DocumentLoopback, DateTimeOffset? DocumentLan)
{
    public long Total => Counts.Values.Sum();
    /// <summary>When the remote access's VPN listener last served the page.</summary>
    public DateTimeOffset? DocumentVpn { get; init; }
}

/// <summary>Counts the server's refusals and writes them to the log, throttled: per code at most one line per
/// <see cref="LogInterval"/> (with the number left out since the last line), so a stranger in the network cannot flood
/// the log. A line holds only the code, the route class and "loopback"/"lan"/"vpn". Thread-safe.</summary>
internal sealed class RemoteRefusalLog
{
    public static readonly TimeSpan LogInterval = TimeSpan.FromMinutes(1);

    private readonly object _gate = new();
    private readonly Dictionary<string, long> _counts = RemoteRefusalCodes.All.ToDictionary(c => c, _ => 0L, StringComparer.Ordinal);
    private readonly Dictionary<string, DateTimeOffset> _logged = new(StringComparer.Ordinal);
    private readonly Dictionary<string, int> _quiet = new(StringComparer.Ordinal);
    private RemoteRefusal? _last;
    private DateTimeOffset? _documentLoopback, _documentLan, _documentVpn;

    /// <summary>The time (tests set their own).</summary>
    public Func<DateTimeOffset> Clock { get; set; } = () => DateTimeOffset.UtcNow;

    /// <summary>Where a log line goes (tests catch them).</summary>
    public Action<string> Write { get; set; } = line => Log.Info("remote-server", line);

    /// <summary>Counts one refusal and logs it unless its code was logged within <see cref="LogInterval"/>.</summary>
    /// <exception cref="ArgumentException">A code or route class outside the fixed lists.</exception>
    public RemoteRefusal Record(string code, string routeClass, bool loopback) =>
        Record(code, routeClass, loopback ? RemoteListeners.Loopback : RemoteListeners.Lan);

    /// <summary>Like <see cref="Record(string, string, bool)"/>, with the listener's word (<see cref="RemoteListeners"/>).</summary>
    /// <exception cref="ArgumentException">A code, route class or listener outside the fixed lists.</exception>
    public RemoteRefusal Record(string code, string routeClass, string listener)
    {
        if (!RemoteRefusalCodes.All.Contains(code)) throw new ArgumentException("Unknown refusal code.", nameof(code));
        if (!RemoteRouteClasses.All.Contains(routeClass)) throw new ArgumentException("Unknown route class.", nameof(routeClass));
        if (!RemoteListeners.All.Contains(listener)) throw new ArgumentException("Unknown listener.", nameof(listener));
        var loopback = listener == RemoteListeners.Loopback;
        string? line = null;
        RemoteRefusal refusal;
        lock (_gate)
        {
            var now = Clock();
            refusal = new RemoteRefusal(code, routeClass, loopback, now) { Listener = listener };
            _counts[code]++;
            // A side request (the browser's /favicon.ico after a refused page, a stale build file) is counted, but never
            // hides the refusal of the page, socket or API before it: only an asset refusal follows an asset refusal.
            if (_last == null || routeClass != RemoteRouteClasses.Asset || _last.RouteClass == RemoteRouteClasses.Asset) _last = refusal;
            if (!_logged.TryGetValue(code, out var logged) || now - logged >= LogInterval || now < logged)
            {
                _logged[code] = now;
                var quiet = _quiet.GetValueOrDefault(code);
                _quiet[code] = 0;
                var text = new StringBuilder("refused ").Append(code).Append(' ').Append(routeClass).Append(' ').Append(listener);
                if (quiet > 0) text.Append(" (+").Append(quiet.ToString(System.Globalization.CultureInfo.InvariantCulture)).Append(" not logged)");
                line = text.ToString();
            }
            else _quiet[code] = _quiet.GetValueOrDefault(code) + 1;
        }
        if (line != null) Write(line);
        return refusal;
    }

    /// <summary>The page went out on a listener.</summary>
    public RemoteDocumentServed Served(bool loopback) => Served(loopback ? RemoteListeners.Loopback : RemoteListeners.Lan);

    /// <summary>The page went out on the listener with this word (<see cref="RemoteListeners"/>).</summary>
    public RemoteDocumentServed Served(string listener)
    {
        lock (_gate)
        {
            var now = Clock();
            switch (listener)
            {
                case RemoteListeners.Loopback: _documentLoopback = now; break;
                case RemoteListeners.Vpn: _documentVpn = now; break;
                default: _documentLan = now; listener = RemoteListeners.Lan; break;
            }
            return new RemoteDocumentServed(listener == RemoteListeners.Loopback, now) { Listener = listener };
        }
    }

    public RemoteRefusalSnapshot Snapshot()
    {
        lock (_gate)
            return new RemoteRefusalSnapshot(new Dictionary<string, long>(_counts, StringComparer.Ordinal), _last, _documentLoopback, _documentLan) { DocumentVpn = _documentVpn };
    }
}

/// <summary>The fixed help page of a 403, or of the 421 for a wrong address (<see cref="RemoteRefusalCodes.HostMismatch"/>),
/// to a document navigation (German and English, no script, no external resource): only the status and the reason code
/// from <see cref="RemoteRefusalCodes.All"/>, never anything of the request (host, path, headers). Built once at start.
/// Inline styles are covered by the header CSP's <c>style-src 'unsafe-inline'</c>.</summary>
internal static class RemoteForbiddenPage
{
    private static readonly Dictionary<string, byte[]> Pages = RemoteRefusalCodes.All.ToDictionary(c => c, c => Build(c, 403), StringComparer.Ordinal);
    private static readonly byte[] Misdirected = Build(RemoteRefusalCodes.HostMismatch, 421);

    /// <summary>The page's bytes for <paramref name="code"/> (one of the fixed codes) with <paramref name="status"/> 403, or
    /// 421 for <see cref="RemoteRefusalCodes.HostMismatch"/> only.</summary>
    /// <exception cref="ArgumentException">Another status, or 421 with another code.</exception>
    public static byte[] For(string code, int status = 403) => status switch
    {
        403 => Pages[code],
        421 when code == RemoteRefusalCodes.HostMismatch => Misdirected,
        _ => throw new ArgumentException("No help page for this status.", nameof(status)),
    };

    private static byte[] Build(string code, int status) => Encoding.UTF8.GetBytes(
        "<!doctype html><html lang=\"de\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
        + "<meta name=\"color-scheme\" content=\"dark\"><title>EmberDeck</title></head>"
        + "<body style=\"margin:0;padding:24px 16px;background:#111318;color:#f1f2f4;font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif\">"
        + "<main style=\"max-width:34rem;margin:0 auto\">"
        + "<h1 style=\"font-size:1.25rem;margin:0 0 .5rem\">EmberDeck hat diese Seite abgewiesen</h1>"
        + "<p style=\"margin:0 0 1.5rem\">Öffne die Adresse in EmberDeck neu oder tippe sie von Hand in die Adresszeile des Browsers ein.</p>"
        + "<h2 lang=\"en\" style=\"font-size:1.25rem;margin:0 0 .5rem\">EmberDeck refused this page</h2>"
        + "<p lang=\"en\" style=\"margin:0 0 1.5rem\">Open the address again from EmberDeck or type it into the browser's address bar by hand.</p>"
        + "<p style=\"margin:0;color:#a7abb4;font-size:.875rem\">Grund / Reason: <code>" + code + "</code> (" + status.ToString(System.Globalization.CultureInfo.InvariantCulture) + ")</p>"
        + "</main></body></html>");
}
