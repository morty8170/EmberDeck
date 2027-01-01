using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>
/// Installed games of the Epic Games launcher, read locally from its own files. Since December 2026 the launcher runs per
/// user and keeps its data in %LOCALAPPDATA%\com.epicgames.eglv2:
/// <list type="bullet">
/// <item><c>installations.jsonl</c>: an append log (a header line, then one line per change); the last line of an
/// installation id wins. Add-on content has a <c>parentInstallationId</c> and no launch executable.</item>
/// <item><c>cache\prod\account\&lt;id&gt;\library-cache.json</c>: the owned titles with their names.</item>
/// <item><c>last-played.json</c>: last start per app id ("namespace:catalogItem:appName").</item>
/// <item><c>import-scan\v1-items\*.item</c>: the classic manifests the launcher took over (names as a fallback).</item>
/// <item>official pictures and the list of engines: <see cref="EpicCatalog"/>.</item>
/// </list>
/// Games start through the launcher with the full app id; the new launcher identifies games only by it.
/// </summary>
public static partial class EpicLibrary
{
    public static GameEntry[] Read(string root) => Read(root, EpicCatalog.Read(root));
    internal static GameEntry[] Read(string root, EpicCatalog catalog)
    {
        try
        {
            var installations = Path.Combine(root, "installations.jsonl");
            if (!File.Exists(installations)) return [];
            // Names and play times only add detail: a damaged one of these files never hides the games.
            var titles = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var cache in SafeFiles(Path.Combine(root, "cache"), "library-cache.json"))
                try { foreach (var (key, title) in ParseTitles(SafeRead(cache))) titles.TryAdd(key, title); }
                // Such a game then shows its folder or id instead of its name.
                catch (Exception ex) when (ex is JsonException or InvalidOperationException) { Log.Swallow("epic-titles", ex); }
            foreach (var item in SafeFiles(Path.Combine(root, "import-scan"), "*.item"))
                try
                {
                    if (JsonNode.Parse(SafeRead(item)) is JsonObject manifest && manifest["DisplayName"] is JsonValue value && value.TryGetValue<string>(out var name) && name.Length > 0)
                        titles.TryAdd("install:" + Path.GetFileNameWithoutExtension(item), name);
                }
                catch (Exception ex) when (ex is JsonException or InvalidOperationException) { Log.Swallow("epic-titles", ex); }
            Dictionary<string, long> played = [];
            try { played = ParseLastPlayed(SafeRead(Path.Combine(root, "last-played.json"))); }
            // The games then sort without their last play time.
            catch (Exception ex) when (ex is JsonException or InvalidOperationException) { Log.Swallow("epic-played", ex); }
            return ParseInstallations(SafeRead(installations), titles, played, catalog);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException)
        {
            Log.Error("epic-library", ex);
            return [];
        }
    }

    /// <summary>The games in <c>installations.jsonl</c>: last state per installation, complete, for Windows, not add-on
    /// content, with something to launch. An installed Unreal Engine is marked as one (<see cref="GameEntry.Engine"/>).</summary>
    internal static GameEntry[] ParseInstallations(string jsonl, IReadOnlyDictionary<string, string> titles, IReadOnlyDictionary<string, long> lastPlayed, EpicCatalog? catalog = null)
    {
        var latest = new Dictionary<string, JsonObject>(StringComparer.OrdinalIgnoreCase);
        foreach (var line in jsonl.Split('\n'))
        {
            if (line.Trim().Length == 0) continue;
            JsonObject? entry;
            try { entry = JsonNode.Parse(line) as JsonObject; }
            catch (JsonException) { continue; } // a half-written last line while the launcher writes
            if (entry?["installationId"]?.GetValue<string>() is { Length: > 0 } id) latest[id] = entry;
        }
        var games = new List<GameEntry>();
        foreach (var (installation, entry) in latest)
        {
            string? Text(string name) => entry[name] is JsonValue value && value.TryGetValue<string>(out var s) && s.Length > 0 ? s : null;
            if (entry["complete"] is not JsonValue complete || !complete.TryGetValue<bool>(out var done) || !done || Text("parentInstallationId") != null) continue;
            if (Text("platform") is { } platform && !platform.Equals("Windows", StringComparison.OrdinalIgnoreCase)) continue;
            var dir = Text("dir"); var app = Text("artifactId"); var exe = Text("launchExecutable");
            if (dir == null || app == null || exe == null) continue;
            var ns = Text("namespace"); var item = Text("itemId");
            var appId = $"{ns}:{item}:{app}";
            var title = (ns != null && item != null && titles.TryGetValue(appId, out var known) ? known : null)
                ?? (titles.TryGetValue("install:" + installation, out var imported) ? imported : null)
                ?? (HexId().IsMatch(app) ? Path.GetFileName(dir.TrimEnd('\\', '/')) : app);
            games.Add(new("epic:" + app, title, "Epic Games", dir, JsonSerializer.Serialize(new[] { exe }), "")
            {
                LaunchUri = LaunchUri(ns, item, app),
                LastPlayed = lastPlayed.TryGetValue(appId, out var at) ? at : 0,
                Official = catalog?.Art(ns, item), Engine = (catalog ?? new()).Engine(ns, item, app),
            });
        }
        return games.ToArray();
    }

    /// <summary>Titles from <c>library-cache.json</c>, keyed by app id "namespace:catalogItem:appName".</summary>
    internal static IEnumerable<(string Key, string Title)> ParseTitles(string json)
    {
        if (json.Length == 0 || JsonNode.Parse(json)?["items"] is not JsonArray items) yield break;
        foreach (var item in items)
        {
            var app = item?["appId"];
            string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var s) && s.Length > 0 ? s : null;
            if (Text(app?["namespaceId"]) is { } ns && Text(app?["itemId"]) is { } id && Text(app?["appName"]) is { } name && Text(item?["title"]) is { } title)
                yield return ($"{ns}:{id}:{name}", title.Trim());
        }
    }

    /// <summary>Last start per app id from <c>last-played.json</c> (one object per account), as Unix seconds.</summary>
    internal static Dictionary<string, long> ParseLastPlayed(string json)
    {
        var result = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
        if (json.Length == 0 || JsonNode.Parse(json) is not JsonObject accounts) return result;
        foreach (var (_, apps) in accounts)
        {
            if (apps is not JsonObject list) continue;
            foreach (var (app, value) in list)
                if (value is JsonValue v && v.TryGetValue<string>(out var text) && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at))
                    result[app] = Math.Max(result.GetValueOrDefault(app), at.ToUnixTimeSeconds());
        }
        return result;
    }

    /// <summary>A manifest of the classic launcher (ProgramData\Epic\EpicGamesLauncher\Data\Manifests\*.item).</summary>
    internal static GameEntry? ParseClassicManifest(string json, EpicCatalog? catalog = null)
    {
        var item = JsonNode.Parse(json);
        string? Text(string name) => item?[name] is JsonValue value && value.TryGetValue<string>(out var s) && !string.IsNullOrWhiteSpace(s) ? s : null;
        var name = Text("DisplayName"); var location = Text("InstallLocation"); var exe = Text("LaunchExecutable");
        if (name == null || location == null || exe == null) return null; // DLC/content entries have no launch executable
        var app = Text("AppName") ?? name;
        return new("epic:" + app, name, "Epic Games", location, JsonSerializer.Serialize(new[] { exe }), "")
        {
            LaunchUri = LaunchUri(Text("CatalogNamespace"), Text("CatalogItemId"), app), Official = catalog?.Art(Text("CatalogNamespace"), Text("CatalogItemId")),
            Engine = (catalog ?? new()).Engine(Text("CatalogNamespace"), Text("CatalogItemId"), app)
                || (item?["AppCategories"] as JsonArray ?? []).Any(category => category is JsonValue value && value.TryGetValue<string>(out var path) && EpicCatalog.EngineCategory(path)),
        };
    }

    /// <summary>The launcher address that starts a game: with namespace and catalog item the full app id (the only form
    /// the new launcher accepts; the classic one accepts it too), otherwise the bare app name as before.</summary>
    public static string LaunchUri(string? ns, string? item, string app)
    {
        var id = !string.IsNullOrEmpty(ns) && !string.IsNullOrEmpty(item) ? $"{ns}:{item}:{app}" : app;
        return "com.epicgames.launcher://apps/" + Uri.EscapeDataString(id) + "?action=launch&silent=true";
    }

    internal static IEnumerable<string> SafeFiles(string folder, string pattern)
    {
        if (!Directory.Exists(folder)) return [];
        return Directory.EnumerateFiles(folder, pattern, new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = 4, IgnoreInaccessible = true });
    }

    /// <summary>Reads a launcher file that the launcher may be writing at the same time; size-limited.</summary>
    internal static string SafeRead(string path)
    {
        if (!File.Exists(path)) return "";
        try
        {
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            if (stream.Length > 8_000_000) return "";
            using var reader = new StreamReader(stream);
            return reader.ReadToEnd();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return ""; }
    }

    [GeneratedRegex("^[0-9a-fA-F]{32}$")] private static partial Regex HexId();
}
