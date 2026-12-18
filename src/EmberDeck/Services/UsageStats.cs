using System.Net.Http;
using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services;

/// <summary>
/// Anonymous usage numbers ("Anonyme Nutzungszahlen", docs/PRIVACY.md): while EmberDeck runs, a small message with a
/// random ID and the version goes to EmberDeck's counting service every 10 minutes, so the number of people using it
/// (now, in the last 24 hours, 7 and 30 days) can be counted without counting anyone twice.
/// <para>The ID is 16 random bytes made once per data folder (file "usage-id"); it is not derived from the PC, the
/// Windows account or anything else, and deleting the file makes a new one. Nothing else is sent: no paths, widgets,
/// games, names or settings. The service stores only a hash of the ID, the version and when it was last seen, and
/// deletes entries after 31 days; it does not store IP addresses.</para>
/// <para>Only while settings.usageStats is true. The interface sets it once the person was told about it (the
/// what's-new card of this version or the setup's summary) and it stays true until they switch it off; missing means
/// "not told yet" and nothing is sent. Never from a copy with its own data folder (tests, showcase, portable) and never
/// from a Debug build. Phones and tablets send nothing: they only work while this PC runs EmberDeck.</para>
/// </summary>
public sealed class UsageStats : IDisposable
{
    /// <summary>The counting service (a Cloudflare worker that only counts). Fixed here; nothing from outside can
    /// change where the message goes.</summary>
    internal const string Endpoint = "https://emberdeck-stats.emsoc-afcd4d.workers.dev/v1/ping";
    internal static readonly TimeSpan Interval = TimeSpan.FromMinutes(10), FirstDelay = TimeSpan.FromSeconds(60), Retry = TimeSpan.FromMinutes(2);
    private const string IdFile = "usage-id";

    private readonly HttpClient _http;
    private readonly string _version;
    /// <summary>When the next message is due; set at the first tick (a minute after start).</summary>
    private DateTimeOffset? _nextAt;
    private int _sending;

    // Seams for tests; the app uses the defaults.
    internal Func<DateTimeOffset> Now { get; init; } = () => DateTimeOffset.UtcNow;
    internal Func<string> IdPath { get; init; } = () => AppPaths.FilePath(IdFile);
    internal Func<string> OffPath { get; init; } = () => AppPaths.FilePath(OffFile);
    /// <summary>"Aus" is kept per PC in its own file next to the ID, not only in the profile: switching profiles, restoring
    /// a backup or importing a profile from another PC can therefore never switch it on again.</summary>
    private const string OffFile = "usage-off";
    internal Func<bool> Allowed { get; init; } = () => BuildAllows && !AppPaths.Isolated;

#if DEBUG
    internal const bool BuildAllows = false;
#else
    internal const bool BuildAllows = true;
#endif

    public UsageStats() : this(SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(15), redirects: false), AppInfo.Version) { }
    internal UsageStats(HttpClient http, string version)
    {
        _http = http;
        _version = version;
    }

    /// <summary>The person was told and did not switch it off (settings.usageStats === true).</summary>
    public static bool Enabled(JsonNode? profile)
    {
        try { return profile?["settings"]?["usageStats"] is JsonValue value && value.TryGetValue<bool>(out var on) && on; }
        catch (InvalidOperationException) { return false; }
    }

    /// <summary>Switched off on this PC ("usage.set" with on = false).</summary>
    public bool SwitchedOff => File.Exists(OffPath());

    /// <summary>"usage.set": on = false writes the marker file (nothing is sent from then on, whatever a profile says);
    /// on = true removes it. Returns the state on this PC.</summary>
    public JsonObject Set(bool on)
    {
        var path = OffPath();
        if (on) File.Delete(path);
        else File.WriteAllText(path, "off");
        return State();
    }

    public JsonObject State() => new() { ["on"] = !SwitchedOff };

    /// <summary>Called by the regular update: sends when it is time, at most one message at a time.</summary>
    public void Tick(JsonNode? profile)
    {
        if (!Allowed() || !Enabled(profile) || SwitchedOff) return;
        _nextAt ??= Now() + FirstDelay;
        if (Now() < _nextAt || Interlocked.Exchange(ref _sending, 1) == 1) return;
        SendAsync().Forget("usage-stats");
    }

    internal async Task<bool> SendAsync()
    {
        try
        {
            var body = new JsonObject { ["id"] = Id(), ["v"] = _version }.ToJsonString();
            using var content = new StringContent(body, Encoding.UTF8, "application/json");
            using var response = await _http.PostAsync(Endpoint, content);
            var ok = response.IsSuccessStatusCode;
            // Sooner again only after a server error; a refusal (rate limit, retired address) never makes it more often.
            _nextAt = Now() + ((int)response.StatusCode >= 500 ? Retry : Interval);
            return ok;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or UnauthorizedAccessException or ObjectDisposedException)
        {
            // Offline or blocked by a firewall: no error for the person, simply again later (logged at debug level only).
            Log.Debug("usage-stats", ex.GetType().Name);
            _nextAt = Now() + Retry;
            return false;
        }
        finally { Interlocked.Exchange(ref _sending, 0); }
    }

    /// <summary>The random ID of this data folder (32 hex characters), made on first use. A damaged file is replaced; a
    /// file that cannot be read right now (an antivirus scan holding it) throws, so this message is skipped instead of
    /// counting the installation twice under a new ID.</summary>
    internal string Id()
    {
        var path = IdPath();
        if (File.Exists(path) && File.ReadAllText(path).Trim() is { Length: 32 } saved && saved.All(Uri.IsHexDigit)) return saved.ToLowerInvariant();
        var id = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        File.WriteAllText(path, id);
        return id;
    }

    public void Dispose() => _http.Dispose();
}
