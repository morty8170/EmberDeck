using System.Net.Http;
using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services;

/// <summary>
/// Anonymous usage numbers ("Anonyme Nutzungszahlen", docs/PRIVACY.md): nothing is sent, and no installation ID exists,
/// without a decision for it. A new installation makes it on the setup's last page, where the box is ticked in advance
/// and "Fertig" writes it; an existing one without a decision is asked by the interface, where nothing is preselected.
/// The decision lives in the file "usage-consent" of the data folder
/// (<see cref="UsageConsentFile"/>: on, off or not decided), never in the profile, so switching profiles,
/// importing one or restoring a backup can never switch it on. This host is the only place that acts on it; the
/// interface only shows the question and the switch and asks the host to record an answer ("usage.consent.set").
/// <para>With a valid "granted" a small message with a random ID and the version goes to EmberDeck's counting service
/// about a minute after start (or after switching on) and then every 30 minutes, so the number of people using it (now, in
/// the last 24 hours, 7 and 30 days) can be counted without counting anyone twice. The ID is 16 random bytes in the file
/// "usage-id", made at the first message; it is not derived from the PC, the Windows account or anything
/// else. Withdrawing stops at once (a message on its way is cancelled), deletes the ID file and asks the service once to
/// delete this installation's entry; switching on again makes a new ID. The service stores only a salted hash of the ID, the
/// version and when it was last seen, deletes entries 31 days after the last message, and stores no IP addresses.</para>
/// <para>The community numbers ("usage.community") come from the service's public read-only address: aggregates only,
/// fetched without any ID, cookie or other detail, through a client of their own, and counting nothing.</para>
/// <para>Never sent from a copy with its own data folder (tests, showcase, portable) or a Debug build; such copies do not
/// ask either. Phones and tablets send nothing: they only work while this PC runs EmberDeck.</para>
/// </summary>
public sealed class UsageStats : IDisposable
{
    /// <summary>The counting service (a Cloudflare worker that only counts). Fixed here; nothing from outside can change
    /// where a message goes (a Debug build may point at a local test server, see <see cref="ForArgs"/>).</summary>
    internal const string Base = "https://emberdeck-stats.emsoc-afcd4d.workers.dev";
    internal const string PingPath = "/v1/ping", ForgetPath = "/v1/forget", CommunityPath = "/v1/community";
    internal const string Endpoint = Base + PingPath;
    internal static readonly TimeSpan Retry = TimeSpan.FromMinutes(2);
    /// <summary>How long community numbers are kept before they are fetched again (5 minutes, as often as the service
    /// refreshes them), and after a failure (1 minute). Older than <see cref="CommunityMaxAge"/>, numbers are not shown.</summary>
    internal static readonly TimeSpan CommunityFresh = TimeSpan.FromMinutes(5), CommunityRetry = TimeSpan.FromMinutes(1), CommunityMaxAge = TimeSpan.FromHours(3);
    private const int MaxCommunityBytes = 4096;

    private readonly HttpClient _http;
    private readonly HttpClient _community;
    private readonly string _version;
    private readonly object _gate = new();
    private UsageConsentRecord _consent = new();
    /// <summary>The decision file could not be read: nothing is sent and nothing is asked until a new decision.</summary>
    private bool _damaged;
    /// <summary>When the next message is due; set at the first tick after start or after agreeing.</summary>
    private DateTimeOffset? _nextAt;
    private int _sending;
    /// <summary>Cancelled when the person withdraws: a message on its way is dropped.</summary>
    private CancellationTokenSource _stop = new();
    /// <summary>The last message sent by the regular update (the request to forget waits for it).</summary>
    private Task? _sendTask;
    private (DateTimeOffset at, JsonObject value)? _communityCache;
    private Task<JsonObject>? _communityLoad;

    // Seams for tests and the Debug preview; the app uses the defaults.
    internal Func<DateTimeOffset> Now { get; init; } = () => DateTimeOffset.UtcNow;
    /// <summary>The data folder (where "usage-consent" and "usage-id" live).</summary>
    internal Func<string> Folder { get; init; } = () => AppPaths.Root;
    internal Func<bool> Allowed { get; init; } = () => BuildAllows && !AppPaths.Isolated;
    internal string BaseAddress { get; init; } = Base;
    internal TimeSpan Interval { get; init; } = TimeSpan.FromMinutes(30);
    internal TimeSpan FirstDelay { get; init; } = TimeSpan.FromSeconds(60);
    /// <summary>Debug preview (--usage-preview): the question also shows in a copy that never sends to the real service.</summary>
    internal bool Preview { get; init; }
    /// <summary>How long fetched community numbers are kept (a local test server: 2 seconds, so fixtures can change).</summary>
    internal TimeSpan CommunityFreshFor { get; init; } = CommunityFresh;
    internal TimeSpan CommunityRetryFor { get; init; } = CommunityRetry;

#if DEBUG
    internal const bool BuildAllows = false;
#else
    internal const bool BuildAllows = true;
#endif

    public UsageStats() : this(Client(publicOnly: true), CommunityClient(publicOnly: true), AppInfo.Version) { }
    internal UsageStats(HttpClient http, HttpClient community, string version)
    {
        _http = http;
        _community = community;
        _version = version;
    }

    /// <summary>Clients without cookies and without redirects: nothing the service answers can be sent back later, and
    /// the community numbers never share a connection or a cookie with the messages.</summary>
    private static HttpClient Client(bool publicOnly) => SafeHttp.Create(publicOnly, TimeSpan.FromSeconds(15), redirects: false, cookies: false);

    /// <summary>The community numbers are also fetched while nothing is decided: the request carries nothing from this PC, not even
    /// the version in the usual User-Agent (only the plain name "EmberDeck").</summary>
    private static HttpClient CommunityClient(bool publicOnly)
    {
        var client = Client(publicOnly);
        client.DefaultRequestHeaders.UserAgent.Clear();
        client.DefaultRequestHeaders.UserAgent.ParseAdd("EmberDeck");
        return client;
    }

    /// <summary>
    /// The service for this start. A Release build always uses the fixed address. A Debug build (developer tool only,
    /// like --inspect-ui) takes "--usage-preview" (the question shows although a Debug copy never sends to the real
    /// service) and "--stats-url=http://127.0.0.1:&lt;port&gt;" (a local test server; only loopback addresses), which
    /// together let a test watch every request with short intervals.
    /// </summary>
    public static UsageStats ForArgs(string[] args)
    {
#if DEBUG
        var preview = args.Contains("--usage-preview");
        var url = args.FirstOrDefault(a => a.StartsWith("--stats-url=", StringComparison.Ordinal))?["--stats-url=".Length..].Trim('"');
        // Only for a copy with its own data folder: an answer given while trying a Debug build never lands in the
        // installed app's data folder (and a test ID never in its usage-id).
        if ((preview || url != null) && !AppPaths.Isolated) Log.Info("usage-stats", "--usage-preview/--stats-url ignored: only with --data-dir");
        else if (preview || url != null)
        {
            var local = Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback && uri.AbsolutePath == "/";
            if (url != null && !local) Log.Info("usage-stats", "--stats-url ignored: only http://127.0.0.1:<port>/ is allowed");
            return new UsageStats(Client(publicOnly: !local), CommunityClient(publicOnly: !local), AppInfo.Version)
            {
                Preview = preview,
                BaseAddress = local ? uri!.GetLeftPart(UriPartial.Authority) : Base,
                // Only a local test server ever gets messages from a Debug build.
                Allowed = () => local,
                FirstDelay = local ? TimeSpan.FromSeconds(3) : TimeSpan.FromSeconds(60),
                Interval = local ? TimeSpan.FromSeconds(20) : TimeSpan.FromMinutes(30),
                CommunityFreshFor = local ? TimeSpan.FromSeconds(2) : CommunityFresh,
                CommunityRetryFor = local ? TimeSpan.FromSeconds(2) : CommunityRetry,
            };
        }
#endif
        _ = args;
        return new UsageStats();
    }

    private string ConsentPath => Path.Combine(Folder(), UsageConsentFile.FileName);
    private string IdPath => Path.Combine(Folder(), UsageConsentFile.IdFileName);
    private string OffPath => Path.Combine(Folder(), UsageConsentFile.LegacyOffFileName);

    /// <summary>
    /// Called once at start, before the interface loads. Reads the decision; without one (a fresh data folder, or the
    /// first start after 0.32.0, which counted unless switched off) it is derived once and written: switched off before
    /// (the file "usage-off" or settings.usageStats === false) stays declined; anything else is "not decided" and the
    /// interface asks. Counting that was on by itself in 0.32.0 is never taken as consent. Afterwards the profile field
    /// settings.usageStats is never read again. Last, an ID file without a valid "granted" is deleted unread.
    /// </summary>
    public void Load(JsonNode? profile)
    {
        lock (_gate)
        {
            switch (UsageConsentFile.TryRead(ConsentPath, out var record))
            {
                case UsageConsentFile.ReadResult.Ok:
                    _consent = record; _damaged = false;
                    break;
                case UsageConsentFile.ReadResult.Damaged:
                    _consent = new UsageConsentRecord { Choice = UsageConsentRecord.Denied, Source = "damaged" }; _damaged = true;
                    Log.Info("usage-stats", "decision file unreadable: nothing is sent until a new decision");
                    break;
                default:
                    var off = File.Exists(OffPath) || ProfileSetting(profile) == false;
                    _consent = off ? UsageConsentFile.Decision(false, "legacy-off", Now().UtcDateTime, _version)
                        : new UsageConsentRecord { Choice = UsageConsentRecord.Unknown, PreviouslyOn = File.Exists(IdPath) || ProfileSetting(profile) == true };
                    _damaged = false;
                    TrySave(_consent);
                    break;
            }
            // The 0.32.0 marker is only needed until a decision file exists.
            if (File.Exists(ConsentPath)) TryDelete(OffPath);
            // An ID exists only after agreeing: without a valid "granted" it goes, and so does one older than the decision
            // (made by 0.32.0 before anyone agreed, e.g. when the setup asked over a kept data folder). Deleted unread.
            // (A decision time in the future – the clock was ahead when it was written – is not compared: that would make
            // a new ID at every start.)
            if (!Granted || (File.Exists(IdPath) && _consent.At is { } decided && decided <= Now().UtcDateTime && File.GetLastWriteTimeUtc(IdPath) < decided.AddSeconds(-5))) TryDelete(IdPath);
        }
    }

    /// <summary>settings.usageStats of a 0.32.0 profile: true (counted after the notice), false (switched off), null (missing).</summary>
    internal static bool? ProfileSetting(JsonNode? profile)
    {
        try { return profile?["settings"]?["usageStats"] is JsonValue value && value.TryGetValue<bool>(out var on) ? on : null; }
        catch (InvalidOperationException) { return null; }
    }

    /// <summary>A valid "granted" (on the current text version) from a readable file.</summary>
    private bool Granted => !_damaged && UsageConsentFile.IsValidGrant(_consent);

    private string StateName => Granted ? "granted" : _consent.Choice == UsageConsentRecord.Denied || _damaged ? "denied" : "unknown";

    /// <summary>The version that asks once more (the maintainer's decision, 2026-12-18): whoever answered "Nein, danke" in
    /// the question or on the installer's page of an older version (0.33.0) is asked once again from this version on. A
    /// decline in the settings or from 0.32.0 ("legacy-off") stays respected, and so does every agreement. The new answer
    /// is written with this app's version, so it is never due again.</summary>
    internal static readonly Version AskAgainFrom = new(0, 33, 1);

    private static bool Before(string version, Version limit) => !Version.TryParse(version, out var v) || v < limit;

    private bool AskAgain => !_damaged && _consent.Choice == UsageConsentRecord.Denied && (_consent.Source is "prompt" or "setup")
        && Before(_consent.App, AskAgainFrom) && !Before(_version, AskAgainFrom);

    /// <summary>"usage.consent": the decision for the interface. prompt: ask now (not decided, or the one question again of
    /// <see cref="AskAgainFrom"/> after an older "Nein, danke"; and a copy that can send);
    /// sends: this copy sends at all (not a test, showcase, portable or Debug copy); previous: counting was on by itself
    /// before (0.32.0), which the question mentions.</summary>
    public JsonObject State()
    {
        lock (_gate)
        {
            var state = StateName;
            var allowed = Allowed();
            return new JsonObject
            {
                ["state"] = state,
                ["at"] = state != "unknown" && _consent.At is { } at ? at.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", System.Globalization.CultureInfo.InvariantCulture) : null,
                ["source"] = state != "unknown" && _consent.Source.Length > 0 ? _consent.Source : null,
                ["previous"] = state == "unknown" && _consent.PreviouslyOn ? "on" : null,
                ["prompt"] = (state == "unknown" || AskAgain) && (allowed || Preview),
                ["sends"] = allowed,
            };
        }
    }

    /// <summary>
    /// "usage.consent.set": records an answer of the person ("granted" or "denied") from the question ("prompt") or the
    /// settings ("settings"). Agreeing starts the messages after <see cref="FirstDelay"/> with a new ID. Declining or
    /// withdrawing stops at once: a message on its way is cancelled, the ID file is deleted, and the service is asked
    /// once to delete this installation's entry. If the decline cannot be saved, the decision file is removed rather than
    /// left on "granted" (not decided: nothing is sent, and the question comes again).
    /// </summary>
    public JsonObject Set(string choice, string source)
    {
        if (choice is not ("granted" or "denied")) throw new ArgumentException("choice must be granted or denied", nameof(choice));
        if (source is not ("prompt" or "settings")) throw new ArgumentException("source must be prompt or settings", nameof(source));
        var granted = choice == "granted";
        string? forget = null;
        Task? inFlight = null;
        var unsaved = false;
        lock (_gate)
        {
            var wasGranted = Granted;
            // Agreeing again while agreed changes nothing (same time, same ID): no new count, no new ID.
            if (granted && wasGranted) return State();
            var record = UsageConsentFile.Decision(granted, source, Now().UtcDateTime, _version);
            if (granted)
            {
                // Never an old ID: agreeing again starts with a new one.
                TryDelete(IdPath);
                _nextAt = null;
                UsageConsentFile.Write(ConsentPath, record);
                _consent = record; _damaged = false;
            }
            else
            {
                if (wasGranted) forget = ReadId();
                _stop.Cancel();
                _stop.Dispose();
                _stop = new CancellationTokenSource();
                inFlight = _sendTask;
                _consent = record; _damaged = false; _nextAt = null;
                // Not saved and not removable: nothing more is sent now, but the file still says "granted".
                unsaved = !TrySave(record) && !TryDelete(ConsentPath);
                TryDelete(IdPath);
            }
        }
        if (forget != null) ForgetAfterAsync(forget, inFlight).Forget("usage-stats-forget");
        if (unsaved) throw new IOException("Die Entscheidung konnte nicht gespeichert werden (Datei usage-consent im Datenordner gesperrt oder schreibgeschützt). Bis zum Neustart wird nichts gesendet; bitte noch einmal ausschalten.");
        return State();
    }

    /// <summary>The request to forget goes after a message that was already on its way (its bytes may have left before
    /// the cancel), so the service never re-creates the entry after deleting it. Waits at most 20 seconds.</summary>
    private async Task ForgetAfterAsync(string id, Task? inFlight)
    {
        if (inFlight != null) await Task.WhenAny(inFlight, Task.Delay(TimeSpan.FromSeconds(20)));
        await ForgetAsync(id);
    }

    /// <summary>Called by the regular update: sends when it is time, at most one message at a time, only with a valid
    /// "granted" in a copy that may send.</summary>
    public void Tick()
    {
        lock (_gate)
        {
            if (!Allowed() || !Granted) return;
            _nextAt ??= Now() + FirstDelay;
            if (Now() < _nextAt) return;
        }
        if (Interlocked.Exchange(ref _sending, 1) == 1) return;
        var send = SendAsync();
        lock (_gate) _sendTask = send;
        send.Forget("usage-stats");
    }

    internal async Task<bool> SendAsync()
    {
        try
        {
            string body;
            CancellationToken token;
            lock (_gate)
            {
                // Checked again right before sending: a withdrawal between the tick and now sends nothing.
                if (!Allowed() || !Granted) return false;
                token = _stop.Token;
                body = new JsonObject { ["id"] = Id(), ["v"] = _version }.ToJsonString();
            }
            using var content = new StringContent(body, Encoding.UTF8, "application/json");
            using var response = await _http.PostAsync(BaseAddress + PingPath, content, token);
            var ok = response.IsSuccessStatusCode;
            // Sooner again only after a server error; a refusal (rate limit, retired address) never makes it more often.
            lock (_gate) _nextAt = Now() + ((int)response.StatusCode >= 500 ? Retry : Interval);
            return ok;
        }
        catch (OperationCanceledException) when (IsStopped())
        {
            // Withdrawn while the message was on its way: nothing more, the next "granted" starts afresh.
            return false;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or UnauthorizedAccessException or ObjectDisposedException)
        {
            // Offline or blocked by a firewall: no error for the person, simply again later (logged at debug level only).
            Log.Debug("usage-stats", ex.GetType().Name);
            lock (_gate) _nextAt = Now() + Retry;
            return false;
        }
        finally { Interlocked.Exchange(ref _sending, 0); }
    }

    private bool IsStopped() { lock (_gate) return !Granted; }

    /// <summary>Asks the service once to delete the entry of this ID (after a withdrawal). Best effort: offline, an
    /// older service without this address or any error changes nothing here; the entry then expires 31 days after its
    /// last message.</summary>
    internal async Task<bool> ForgetAsync(string id)
    {
        try
        {
            using var content = new StringContent(new JsonObject { ["id"] = id }.ToJsonString(), Encoding.UTF8, "application/json");
            using var response = await _http.PostAsync(BaseAddress + ForgetPath, content);
            return response.IsSuccessStatusCode;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or ObjectDisposedException)
        {
            Log.Debug("usage-stats", "forget: " + ex.GetType().Name);
            return false;
        }
    }

    /// <summary>
    /// "usage.community": the public community numbers ({ ok, at, live, day, week, month } or { ok: false, reason }).
    /// Fetched without any ID, cookie or other detail through a client of its own, at most every 5 minutes (after a
    /// failure every minute); several callers share one request. Only plausible, recent numbers are shown: four whole
    /// numbers that grow with the period and are at most 3 hours old. Never throws.
    /// </summary>
    public Task<JsonObject> CommunityAsync()
    {
        lock (_gate)
        {
            if (_communityCache is { } cached && Now() - cached.at < (cached.value["ok"]?.GetValue<bool>() == true ? CommunityFreshFor : CommunityRetryFor))
                return Task.FromResult((JsonObject)cached.value.DeepClone());
            if (_communityLoad is not { IsCompleted: false }) _communityLoad = LoadCommunityAsync();
            return Clone(_communityLoad);
        }
        static async Task<JsonObject> Clone(Task<JsonObject> load) => (JsonObject)(await load).DeepClone();
    }

    private async Task<JsonObject> LoadCommunityAsync()
    {
        JsonObject result;
        try
        {
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(6));
            using var response = await _community.GetAsync(BaseAddress + CommunityPath, HttpCompletionOption.ResponseHeadersRead, limit.Token);
            result = response.IsSuccessStatusCode
                ? Community(Encoding.UTF8.GetString(await SafeHttp.ReadLimitedAsync(response.Content, MaxCommunityBytes, limit.Token)), Now())
                : Failed("unavailable");
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or IOException or InvalidDataException or ObjectDisposedException)
        {
            result = Failed(ex is InvalidDataException ? "invalid" : "offline");
        }
        catch (Exception ex)
        {
            // Never throws (the numbers are a nicety): anything unexpected counts as unavailable and is tried again later.
            Log.Debug("usage-stats", "community: " + ex.GetType().Name);
            result = Failed("unavailable");
        }
        lock (_gate) _communityCache = (Now(), result);
        return result;
    }

    private static JsonObject Failed(string reason) => new() { ["ok"] = false, ["reason"] = reason };

    /// <summary>The service's answer as community numbers, or why not: "invalid" (not four plausible whole numbers that
    /// grow with the period), "stale" (older than <see cref="CommunityMaxAge"/> or from the future).</summary>
    internal static JsonObject Community(string text, DateTimeOffset now)
    {
        JsonObject? body;
        try
        {
            body = JsonNode.Parse(text) as JsonObject;
            // Reading a property builds the object's lookup, which throws for a key given twice: check it here.
            _ = body?.ContainsKey("month");
        }
        catch (Exception ex) when (ex is System.Text.Json.JsonException or ArgumentException or InvalidOperationException) { return Failed("invalid"); }
        if (body == null) return Failed("invalid");
        long? Count(string name) => body[name] is JsonValue value && value.TryGetValue<long>(out var n) && n is >= 0 and <= 1_000_000_000 ? n : null;
        if (Count("live") is not { } live || Count("day") is not { } day || Count("week") is not { } week || Count("month") is not { } month) return Failed("invalid");
        if (live > day || day > week || week > month) return Failed("invalid");
        if (body["at"] is not JsonValue atValue || !atValue.TryGetValue<string>(out var atText)
            || !DateTimeOffset.TryParse(atText, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal, out var at)) return Failed("invalid");
        if (now - at > CommunityMaxAge || at - now > TimeSpan.FromMinutes(10)) return Failed("stale");
        return new JsonObject
        {
            ["ok"] = true, ["at"] = at.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", System.Globalization.CultureInfo.InvariantCulture),
            ["live"] = live, ["day"] = day, ["week"] = week, ["month"] = month,
        };
    }

    /// <summary>The random ID of this data folder (32 hex characters), made on first use after agreeing. A damaged file
    /// is replaced; a file that cannot be read right now (an antivirus scan holding it) throws, so this message is
    /// skipped instead of counting the installation twice under a new ID. Called only with a valid "granted".</summary>
    internal string Id()
    {
        var path = IdPath;
        if (File.Exists(path) && File.ReadAllText(path).Trim() is { Length: 32 } saved && saved.All(Uri.IsHexDigit)) return saved.ToLowerInvariant();
        var id = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        Directory.CreateDirectory(Folder());
        File.WriteAllText(path, id);
        return id;
    }

    /// <summary>The ID to ask the service to delete, read once while withdrawing a "granted"; null when there is none.</summary>
    private string? ReadId()
    {
        try { return File.Exists(IdPath) && File.ReadAllText(IdPath).Trim() is { Length: 32 } saved && saved.All(Uri.IsHexDigit) ? saved.ToLowerInvariant() : null; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return null; }
    }

    private bool TrySave(UsageConsentRecord record)
    {
        try { UsageConsentFile.Write(ConsentPath, record); return true; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Log.Warn("usage-stats", ex, "decision not saved");
            return false;
        }
    }

    /// <summary>Deletes a file; true when it is gone (or was never there).</summary>
    private static bool TryDelete(string path)
    {
        try { File.Delete(path); return true; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Warn("usage-stats", ex, "file not deleted"); return false; }
    }

    public void Dispose()
    {
        _stop.Dispose();
        _http.Dispose();
        _community.Dispose();
    }
}
