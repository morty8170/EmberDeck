using System.Globalization;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Report;

/// <summary>
/// Privacy of a report in layers. The renderer (ReportText) only writes fields of a fixed allowlist and no foreign
/// text; on top of that every line passes through here:
/// <list type="number">
/// <item>Known values of this PC, collected only while a report is built (user, PC and domain name, profile, short
/// profile and OneDrive paths, the account's SID, the Home Assistant host; names of devices, titles, games, accounts
/// and pages from the snapshot and the profile), in their raw, JSON-escaped, URL-encoded, "/" and diacritic-free
/// forms and in any case, become placeholders (&lt;user&gt;, &lt;pc&gt;, &lt;gerät-1&gt; …). One placeholder per value
/// within a report; no hashes (they could be compared across reports).</item>
/// <item>A pattern net: drive, network and file paths, URLs (except EmberDeck's own repository), IPv4/IPv6, MAC and
/// e-mail addresses, JWTs, bearer tokens, long hex and Base64 runs, SIDs and GUIDs become category placeholders.</item>
/// <item>A final check of the finished lines against all of that: a line that still holds anything is removed and
/// counted (<see cref="Verify"/>).</item>
/// </list>
/// Values shorter than 3 characters are only replaced inside paths; names from the dashboard need 4 characters and are
/// skipped when they are a word of EmberDeck's own vocabulary, so a song called "Discord" cannot blank every line.
/// </summary>
internal sealed partial class ReportRedactor
{
    /// <summary>What a known value is. The first eight are identities of this PC (one fixed placeholder each); the
    /// rest are names from the dashboard (numbered placeholders).</summary>
    internal enum Kind { User, Pc, Domain, Profile, OneDrive, Sid, Host, Folder, Device, Title, Game, Account, Name }
    internal readonly record struct KnownValue(string Value, Kind Kind);

    /// <summary>What the cleaning of one text replaced: kinds of known values and whether the pattern net hit.</summary>
    internal sealed class Hits
    {
        public HashSet<Kind> Kinds { get; } = [];
        public bool Patterns { get; set; }
    }

    private sealed record Entry(string Placeholder, Kind Kind, Regex Pattern, int Length);
    /// <summary>One pattern of the net. <paramref name="Whole"/>: runs over placeholders too, so a URL or path around a
    /// replaced value ("D:\Daten\&lt;user&gt;\x") becomes one placeholder instead of pieces.</summary>
    private sealed record Rule(Regex Pattern, Func<Match, string?> Replace, bool Whole = false);

    /// <summary>Names from the snapshot and the profile taken at most (the first ones win).</summary>
    internal const int MaxNames = 400;
    private readonly bool _enabled;
    private readonly Entry[] _entries;
    private readonly Regex? _allowedUrl;

    private ReportRedactor(bool enabled, Entry[] entries, string repository)
    {
        _enabled = enabled; _entries = entries;
        // Links into EmberDeck's own repository (help pages) stay readable; with a query or anything else after them
        // they count as a foreign URL.
        if (repository.Length > 0)
            _allowedUrl = new Regex(@"(?:https?://)?(?:www\.)?github\.com/" + Regex.Escape(repository) + @"(?:[/#][A-Za-z0-9/_.#\-]{0,160})?(?![A-Za-z0-9/_.#\-?=&%@:])",
                RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }

    /// <summary>Switched off: returns every text as it is. Only for tests that prove the checks would notice a leak.</summary>
    public static ReportRedactor None { get; } = new(false, [], "");

    /// <summary>A redactor for the given known values (test seam; <see cref="ForThisPc"/> collects the real ones).</summary>
    public static ReportRedactor Create(IEnumerable<KnownValue> known, bool english, string? repository = null)
    {
        var entries = new List<Entry>();
        var numbers = new Dictionary<Kind, int>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var names = 0;
        foreach (var (raw, kind) in known)
        {
            var strong = kind <= Kind.Folder;
            var value = (raw ?? "").Trim();
            if (strong && value.Length > 3) value = value.TrimEnd('\\', '/');
            if (value.Length == 0 || value.Length > 260 || !seen.Add(value)) continue;
            if (!strong && (names >= MaxNames || !UsefulName(value))) continue;
            string placeholder;
            if (strong) placeholder = Fixed(kind);
            else
            {
                names++;
                numbers[kind] = numbers.GetValueOrDefault(kind) + 1;
                placeholder = Numbered(kind, numbers[kind], english);
            }
            var alternation = string.Join("|", Variants(value).OrderByDescending(v => v.Length).Select(Regex.Escape));
            var pattern = !strong || value.Length is >= 3 and < 5
                ? @"(?<![\p{L}\p{N}])(?:" + alternation + @")(?![\p{L}\p{N}])"
                : value.Length >= 5 ? "(?:" + alternation + ")"
                // Very short values ("jo") only as a whole path part: anywhere else they would hit ordinary words.
                : @"(?<=[\\/])(?:" + alternation + @")(?=[\\/""'\s]|$)";
            entries.Add(new Entry(placeholder, kind, new Regex(pattern, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant), value.Length));
        }
        // Longer values first: the profile path before the user name inside it.
        return new ReportRedactor(true, [.. entries.OrderByDescending(e => e.Length)], repository ?? AppInfo.Repository);
    }

    /// <summary>The known values of this PC and this person, read only now (a report is being built).</summary>
    /// <param name="extra">Further values the host knows (the GitHub login, for example).</param>
    public static ReportRedactor ForThisPc(JsonNode? snapshot, JsonNode? profile, bool english, IEnumerable<KnownValue>? extra = null)
    {
        var known = new List<KnownValue>();
        void Add(string? value, Kind kind) { if (!string.IsNullOrWhiteSpace(value)) known.Add(new KnownValue(value, kind)); }
        Add(Environment.UserName, Kind.User);
        Add(Environment.GetEnvironmentVariable("USERNAME"), Kind.User);
        Add(Environment.MachineName, Kind.Pc);
        Add(Environment.GetEnvironmentVariable("COMPUTERNAME"), Kind.Pc);
        Add(Environment.UserDomainName, Kind.Domain);
        Add(Environment.GetEnvironmentVariable("USERDNSDOMAIN"), Kind.Domain);
        Add(Environment.GetEnvironmentVariable("LOGONSERVER")?.TrimStart('\\'), Kind.Domain);
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        if (home.Length > 0)
        {
            Add(home, Kind.Profile);
            // The profile folder's name can differ from the account name (renamed account, Microsoft account).
            Add(Path.GetFileName(home.TrimEnd('\\')), Kind.User);
            if (ShortPath(home) is { } shortHome && !string.Equals(shortHome, home, StringComparison.OrdinalIgnoreCase))
            {
                Add(shortHome, Kind.Profile);
                Add(Path.GetFileName(shortHome.TrimEnd('\\')), Kind.User);
            }
        }
        Add(Environment.GetEnvironmentVariable("HOMEPATH"), Kind.Profile);
        foreach (var name in new[] { "OneDrive", "OneDriveConsumer", "OneDriveCommercial" }) Add(Environment.GetEnvironmentVariable(name), Kind.OneDrive);
        try { Add(WindowsIdentity.GetCurrent().User?.Value, Kind.Sid); }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { /* no SID: the pattern net still replaces every S-1-… */ }
        if (AppPaths.Isolated) Add(AppPaths.Root, Kind.Folder);
        Add(AppContext.BaseDirectory, Kind.Folder);
        foreach (var host in HomeAssistantHosts()) Add(host, Kind.Host);
        // After the identities (the first kind of a value wins its placeholder), before the dashboard names (capped).
        known.AddRange(extra ?? []);
        CollectNames(snapshot, known, fromProfile: false);
        CollectNames(profile, known, fromProfile: true);
        return Create(known, english);
    }

    /// <summary>Layers 1 and 2 on one text (a line of the report or the person's own words).</summary>
    public string Clean(string text, Hits? hits = null)
    {
        if (!_enabled || string.IsNullOrEmpty(text)) return text;
        text = text.Replace('\u0001', ' ');
        var urls = new List<string>();
        if (_allowedUrl != null)
            text = _allowedUrl.Replace(text, m => { urls.Add(m.Value); return "\u0001" + (urls.Count - 1).ToString(CultureInfo.InvariantCulture) + "\u0001"; });
        foreach (var entry in _entries)
            text = OutsidePlaceholders(text, part => entry.Pattern.Replace(part, _ => { hits?.Kinds.Add(entry.Kind); return entry.Placeholder; }));
        foreach (var rule in Net)
        {
            string Apply(string part) => rule.Pattern.Replace(part, m =>
            {
                if (rule.Replace(m) is not { } replacement) return m.Value;
                if (hits != null) hits.Patterns = true;
                return replacement;
            });
            text = rule.Whole ? Apply(text) : OutsidePlaceholders(text, Apply);
        }
        if (urls.Count > 0) text = Marker().Replace(text, m => int.TryParse(m.Groups[1].Value, CultureInfo.InvariantCulture, out var i) && i < urls.Count ? urls[i] : "");
        return text;
    }

    /// <summary>Layer 3: the lines without any that still hold a known value (also written without diacritics), a
    /// pattern of the net or a remnant of a path, URL or token; <paramref name="removed"/> counts the dropped ones.</summary>
    public List<string> Verify(IEnumerable<string> lines, out int removed)
    {
        removed = 0;
        var kept = new List<string>();
        foreach (var line in lines)
        {
            if (_enabled && Leaks(line)) { removed++; continue; }
            kept.Add(line);
        }
        return kept;
    }

    /// <summary>Whether a finished line still holds anything personal (placeholders and allowed links are ignored).</summary>
    internal bool Leaks(string line)
    {
        if (!_enabled) return false;
        var masked = Placeholder().Replace(line, m => new string(' ', m.Length));
        if (_allowedUrl != null) masked = _allowedUrl.Replace(masked, m => new string(' ', m.Length));
        var folded = Fold(masked);
        foreach (var entry in _entries)
            if (entry.Pattern.IsMatch(masked) || (entry.Kind <= Kind.Folder && entry.Pattern.IsMatch(folded))) return true;
        foreach (var rule in Net)
            foreach (Match m in rule.Pattern.Matches(masked))
                if (rule.Replace(m) != null) return true;
        return Remnant().IsMatch(masked);
    }

    /// <summary>Applies <paramref name="map"/> to the text between EmberDeck's own placeholders, so a placeholder is
    /// never replaced again (a user called "user" must not turn &lt;user&gt; into &lt;&lt;user&gt;&gt;).</summary>
    private static string OutsidePlaceholders(string text, Func<string, string> map)
    {
        var matches = Placeholder().Matches(text);
        if (matches.Count == 0) return map(text);
        var builder = new StringBuilder(text.Length + 16);
        var last = 0;
        foreach (Match m in matches)
        {
            builder.Append(map(text[last..m.Index])).Append(m.Value);
            last = m.Index + m.Length;
        }
        return builder.Append(map(text[last..])).ToString();
    }

    private static string Fixed(Kind kind) => kind switch
    {
        Kind.User => "<user>", Kind.Pc => "<pc>", Kind.Domain => "<domain>", Kind.Profile => "<profile>", Kind.OneDrive => "<onedrive>",
        Kind.Sid => "<sid>", Kind.Host => "<ha-host>", _ => "<folder>",
    };

    private static string Numbered(Kind kind, int number, bool english) => "<" + (kind switch
    {
        Kind.Device => english ? "device" : "gerät", Kind.Title => english ? "title" : "titel", Kind.Game => english ? "game" : "spiel",
        Kind.Account => english ? "account" : "konto", _ => "name",
    }) + "-" + number.ToString(CultureInfo.InvariantCulture) + ">";

    /// <summary>The forms a value can take in a text: as typed, without diacritics (Zoë → Zoe) and transliterated
    /// (Müller → Mueller); each with "\" or "/" as separator, with doubled backslashes, JSON-escaped (\u00EB) and
    /// URL-encoded (%C3%AB, "+" or %20 for spaces, per path part as in file URLs). Case is left to the matching.</summary>
    internal static HashSet<string> Variants(string value)
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        void Add(string text) { if (text.Length > 0) set.Add(text); }
        foreach (var basis in new[] { value, Fold(value), Transliterate(value) })
            foreach (var form in new[] { basis, basis.Replace('\\', '/'), basis.Replace('/', '\\') })
            {
                Add(form);
                Add(form.Replace("\\", "\\\\", StringComparison.Ordinal));
                try
                {
                    Add(JsonEncodedText.Encode(form).ToString());
                    Add(JsonEncodedText.Encode(form, JavaScriptEncoder.UnsafeRelaxedJsonEscaping).ToString());
                    var url = Uri.EscapeDataString(form);
                    Add(url); Add(url.Replace("%20", "+", StringComparison.Ordinal));
                    if (form.IndexOfAny(['\\', '/']) >= 0)
                    {
                        var parts = form.Split('\\', '/').Select((part, i) => i == 0 && part.EndsWith(':') ? part : Uri.EscapeDataString(part));
                        var joined = string.Join('/', parts);
                        Add(joined); Add(joined.Replace("%20", "+", StringComparison.Ordinal));
                    }
                }
                catch (Exception ex) when (ex is ArgumentException or UriFormatException) { /* a broken character (lone surrogate): the raw forms above remain */ }
            }
        return set;
    }

    /// <summary>The text without diacritics ("Zoë Müller" → "Zoe Muller", ß → ss).</summary>
    internal static string Fold(string text)
    {
        try
        {
            var decomposed = text.Normalize(NormalizationForm.FormD);
            var builder = new StringBuilder(decomposed.Length);
            foreach (var c in decomposed)
                if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) builder.Append(c);
            return builder.ToString().Normalize(NormalizationForm.FormC).Replace("ß", "ss", StringComparison.Ordinal);
        }
        catch (ArgumentException) { return text; /* not normalisable (lone surrogate): compared as it is */ }
    }

    /// <summary>German transliteration (ä → ae, ö → oe, ü → ue, ß → ss), the rest without diacritics.</summary>
    internal static string Transliterate(string text) => Fold(text
        .Replace("ä", "ae", StringComparison.Ordinal).Replace("ö", "oe", StringComparison.Ordinal).Replace("ü", "ue", StringComparison.Ordinal)
        .Replace("Ä", "Ae", StringComparison.Ordinal).Replace("Ö", "Oe", StringComparison.Ordinal).Replace("Ü", "Ue", StringComparison.Ordinal));

    /// <summary>A dashboard name worth replacing: 4 to 120 characters with a letter, and not a word EmberDeck itself
    /// uses in reports (a page called "Medien", a device called "Licht", a song called "Discord").</summary>
    internal static bool UsefulName(string value) =>
        value.Length is >= 4 and <= 120 && value.Any(char.IsLetter) && !Vocabulary.Contains(value) && !Placeholder().IsMatch(value);

    private static readonly HashSet<string> Vocabulary = new(StringComparer.OrdinalIgnoreCase)
    {
        "emberdeck", "windows", "webview", "webview2", "home assistant", "homeassistant", "smart home", "smarthome", "discord", "spotify", "steam",
        "epic", "epic games", "xbox", "codex", "claude", "claude code", "chrome", "edge", "firefox", "youtube", "twitch", "netflix", "github",
        "nvidia", "intel", "microsoft", "qualcomm", "media", "medien", "audio", "musik", "music", "gaming", "game", "games", "spiel", "spiele",
        "standard", "default", "home", "start", "startseite", "uhr", "clock", "wetter", "weather", "sensor", "sensors", "sensoren", "update",
        "updates", "display", "anzeige", "bildschirm", "monitor", "widget", "widgets", "settings", "einstellungen", "lautsprecher", "speakers",
        "speaker", "kopfhörer", "headphones", "headset", "mikrofon", "microphone", "unknown", "unbekannt", "true", "false", "null", "none",
        "other", "sonstiges", "system", "desktop", "laptop", "light", "licht", "lampe", "switch", "schalter", "steckdose", "agents", "agenten",
        "performance", "leistung", "verbunden", "connected", "nicht eingerichtet", "idle", "running", "online", "offline", "netzwerk",
        "network", "ethernet", "wlan", "wi-fi", "wifi", "bluetooth", "seite", "page", "dashboard", "deck", "notizen", "notes", "kalender",
        "calendar", "timer", "fotos", "photos", "bilder", "pictures", "downloads", "dokumente", "documents", "musik", "videos", "browser",
        "fehler", "error", "bericht", "report", "version", "setup", "portable", "sicherheit", "security", "profil", "profile", "monitore",
        "aktiv", "active", "inaktiv", "inactive", "bereit", "ready", "an", "aus", "ein", "on", "off", "test", "demo", "lokal", "local",
    };

    /// <summary>The Home Assistant address and host from home-assistant.json (read tolerantly, nothing is changed).</summary>
    private static IEnumerable<string> HomeAssistantHosts()
    {
        string? url = null;
        try
        {
            var path = Path.Combine(AppPaths.Root, "home-assistant.json");
            if (File.Exists(path) && new FileInfo(path).Length < 100_000 && JsonNode.Parse(File.ReadAllText(path)) is JsonObject config
                && config["url"] is JsonValue value && value.TryGetValue<string>(out var text)) url = text;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException) { /* no address to look for: the pattern net still replaces URLs and addresses */ }
        if (string.IsNullOrWhiteSpace(url)) yield break;
        yield return url;
        if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Host.Length > 0)
        {
            yield return uri.Host;
            if (!uri.IsDefaultPort) yield return uri.Host + ":" + uri.Port.ToString(CultureInfo.InvariantCulture);
        }
    }

    /// <summary>Snapshot parts that hold no names of people, devices or titles (hardware names, measurements).</summary>
    private static readonly HashSet<string> NoNames = new(StringComparer.Ordinal)
    {
        "sensors", "monitors", "hardwareNames", "fps", "resources", "security", "update", "time", "sensorsAt", "oledActive", "powerPlan", "sleepTimer",
    };
    private static readonly HashSet<string> NameKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "name", "title", "artist", "album", "albumArtist", "label", "username", "userName", "globalName", "nick", "nickname", "displayName",
        "personaName", "friendlyName", "friendly_name", "account", "owner", "location", "city", "channel", "channelName", "guild", "guildName",
        "server", "serverName", "host", "hostname", "subtitle", "author", "ssid", "user",
    };
    private static readonly HashSet<string> EntityKeys = new(StringComparer.OrdinalIgnoreCase) { "entity", "entityId", "entity_id", "entities" };

    /// <summary>Names from the snapshot (devices, titles, games, accounts) or the profile (pages, shortcuts, places).</summary>
    private static void CollectNames(JsonNode? root, List<KnownValue> known, bool fromProfile)
    {
        if (root is not JsonObject top) return;
        var visited = 0;
        void Entity(string text)
        {
            if (EntityId().Match(text) is not { Success: true } match) return;
            known.Add(new KnownValue(match.Groups[1].Value, Kind.Device));
            known.Add(new KnownValue(match.Groups[1].Value.Replace('_', ' '), Kind.Device));
        }
        void Walk(JsonNode? node, Kind kind, int depth)
        {
            if (depth > 8 || ++visited > 20_000) return;
            if (node is JsonArray items) { foreach (var item in items) Walk(item, kind, depth + 1); return; }
            if (node is not JsonObject fields) return;
            foreach (var (key, value) in fields)
            {
                if (value is JsonValue leaf && leaf.TryGetValue<string>(out var text))
                {
                    if (NameKeys.Contains(key)) known.Add(new KnownValue(text, kind));
                    else if (EntityKeys.Contains(key) || (kind == Kind.Device && key == "id")) Entity(text);
                }
                else if (EntityKeys.Contains(key) && value is JsonArray ids)
                {
                    foreach (var id in ids) if (id is JsonValue item && item.TryGetValue<string>(out var entity)) Entity(entity);
                }
                else Walk(value, kind, depth + 1);
            }
        }
        foreach (var (key, value) in top)
        {
            if (!fromProfile && NoNames.Contains(key)) continue;
            Walk(value, fromProfile ? Kind.Name : PartKind(key), 1);
        }
    }

    private static Kind PartKind(string part) => part switch
    {
        _ when part.StartsWith("ha", StringComparison.Ordinal) => Kind.Device,
        "media" or "mediaLast" or "music" or "spotify" => Kind.Title,
        "game" or "games" or "library" => Kind.Game,
        "discord" or "discordSpeaking" or "steam" => Kind.Account,
        _ => Kind.Name,
    };

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "GetShortPathNameW")]
    private static extern uint GetShortPathName(string longPath, StringBuilder? shortPath, uint length);

    /// <summary>The 8.3 form of a path ("C:\Users\ZOEMLL~1"), or null when Windows has none.</summary>
    internal static string? ShortPath(string path)
    {
        try
        {
            var length = GetShortPathName(path, null, 0);
            if (length == 0 || length > 4096) return null;
            var buffer = new StringBuilder((int)length);
            var written = GetShortPathName(path, buffer, length);
            return written > 0 && written < length ? buffer.ToString() : null;
        }
        catch (Exception ex) when (ex is EntryPointNotFoundException or DllNotFoundException) { return null; /* no short names to look for */ }
    }

    // ---------------- the pattern net (layer 2) ----------------

    private static readonly Rule[] Net =
    [
        new(UrlPattern(), m => m.Value.StartsWith("file:", StringComparison.OrdinalIgnoreCase) ? "<path>" : "<url>", Whole: true),
        new(EmailPattern(), _ => "<email>"),
        new(JwtPattern(), _ => "<token>"),
        new(BearerPattern(), m => m.Value[..6] + " <token>"),
        new(SidPattern(), _ => "<sid>"),
        new(GuidPattern(), _ => "<guid>"),
        new(MacPattern(), _ => "<mac>"),
        new(Ipv6Pattern(), _ => "<ip>"),
        new(Ipv4Pattern(), _ => "<ip>"),
        new(PrivateHostPattern(), _ => "<host>"),
        new(EncodedPathPattern(), _ => "<path>", Whole: true),
        new(DrivePathPattern(), _ => "<path>", Whole: true),
        new(BackslashPattern(), _ => "<path>", Whole: true),
        new(HexPattern(), _ => "<token>"),
        new(Base64Pattern(), m => TokenLike(m.Value) ? "<token>" : null),
    ];

    /// <summary>A long run of Base64 characters counts as a token when it holds digits and letters, and either both cases
    /// or no separators: "Zm9vYmFy…" and "ZM9VYMFY…" do, a kebab-case help anchor like "windows-11-smart-app-control-…"
    /// does not.</summary>
    private static bool TokenLike(string run)
    {
        bool digit = false, upper = false, lower = false, separator = false;
        foreach (var c in run)
        {
            if (char.IsAsciiDigit(c)) digit = true;
            else if (char.IsAsciiLetterUpper(c)) upper = true;
            else if (char.IsAsciiLetterLower(c)) lower = true;
            else if (c is '-' or '/') separator = true;
        }
        return digit && (upper || lower) && ((upper && lower) || !separator);
    }

    [GeneratedRegex(@"<(?:user|pc|domain|profile|onedrive|sid|ha-host|folder|path|url|ip|mac|email|token|guid|host|(?:gerät|device|titel|title|spiel|game|konto|account|name)-[0-9]{1,4})>", RegexOptions.CultureInvariant)]
    private static partial Regex Placeholder();
    [GeneratedRegex("\u0001([0-9]{1,4})\u0001", RegexOptions.CultureInvariant)]
    private static partial Regex Marker();
    [GeneratedRegex(@"^[a-z_]{2,40}\.([a-z0-9_]{3,80})$", RegexOptions.CultureInvariant)]
    private static partial Regex EntityId();
    [GeneratedRegex(@"\b[A-Za-z][A-Za-z0-9+.\-]{1,15}://[^\s""']*", RegexOptions.CultureInvariant)]
    private static partial Regex UrlPattern();
    [GeneratedRegex(@"[A-Za-z0-9._%+\-]+(?:@|%40)(?:[A-Za-z0-9\-]+\.)+[A-Za-z]{2,}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex EmailPattern();
    [GeneratedRegex(@"\beyJ[A-Za-z0-9_\-]{5,}\.[A-Za-z0-9_\-]{5,}(?:\.[A-Za-z0-9_\-]+)?", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex JwtPattern();
    [GeneratedRegex(@"\bBearer\s+[A-Za-z0-9._~+/=\-]{6,}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex BearerPattern();
    [GeneratedRegex(@"\bS-1-[0-9]{1,3}(?:-[0-9]{1,10}){1,14}\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex SidPattern();
    [GeneratedRegex(@"\{?\b[0-9A-Fa-f]{8}-(?:[0-9A-Fa-f]{4}-){3}[0-9A-Fa-f]{12}\b\}?", RegexOptions.CultureInvariant)]
    private static partial Regex GuidPattern();
    [GeneratedRegex(@"(?<![0-9A-Fa-f:\-])(?:[0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}(?![0-9A-Fa-f:\-])|\b[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}\b", RegexOptions.CultureInvariant)]
    private static partial Regex MacPattern();
    [GeneratedRegex(@"(?<![0-9A-Fa-f:])(?:(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){1,7}:(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4}){0,6})?)(?![0-9A-Fa-f:])", RegexOptions.CultureInvariant)]
    private static partial Regex Ipv6Pattern();
    // Four parts of at most 255, not part of a longer dotted number: 10.0.26100.2605 and 131.0.2903.112 stay versions.
    [GeneratedRegex(@"(?<![0-9])(?<![0-9]\.)(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])(?![0-9])(?!\.[0-9])", RegexOptions.CultureInvariant)]
    private static partial Regex Ipv4Pattern();
    [GeneratedRegex(@"\b(?:[A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?\.)+(?:local|lan|home|internal|localdomain|intranet|box|home\.arpa|ts\.net|duckdns\.org|nabu\.casa)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex PrivateHostPattern();
    [GeneratedRegex(@"\b[A-Za-z]%3A(?:%5C|%2F)[^\s""']*", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex EncodedPathPattern();
    // Path parts may hold spaces when a separator follows ("D:\Mein Ordner\x"), and placeholders ("D:\x\<user>\y").
    [GeneratedRegex(@"\b[A-Za-z]:[\\/](?:[^\\/:*?""|\r\n]*[\\/])*[^\\/:*?""|\s]*", RegexOptions.CultureInvariant)]
    private static partial Regex DrivePathPattern();
    // What is left of a network path, an escaped path or a path with spaces: any word with a backslash in it.
    [GeneratedRegex(@"[^\s]*\\[^\s]*", RegexOptions.CultureInvariant)]
    private static partial Regex BackslashPattern();
    [GeneratedRegex(@"(?<![0-9A-Za-z])[0-9A-Fa-f]{32,}(?![0-9A-Za-z])", RegexOptions.CultureInvariant)]
    private static partial Regex HexPattern();
    [GeneratedRegex(@"(?<![A-Za-z0-9+/_\-])[A-Za-z0-9+/_\-]{40,}={0,2}", RegexOptions.CultureInvariant)]
    private static partial Regex Base64Pattern();
    [GeneratedRegex(@"://|\beyJ[A-Za-z0-9_\-]{8,}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Remnant();
}
