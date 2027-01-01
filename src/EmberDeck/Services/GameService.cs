using System.Collections.Concurrent;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace EmberDeck.Services;

public sealed record GameEntry(string Id, string Title, string Source, string InstallPath, string Executables, string Artwork)
{
    /// <summary>Unix seconds of the last session (Steam "LastPlayed"), 0 when unknown.</summary>
    public long LastPlayed { get; init; }
    /// <summary>Launcher address that starts the game (Epic: namespace, catalog item and app name), null = default.</summary>
    public string? LaunchUri { get; init; }
    /// <summary>The pictures the game's own launcher names for it (Epic), null when it names none.</summary>
    public OfficialArt? Official { get; init; }
    /// <summary>An Unreal Engine: listed by Epic like a game, but none. It is never shown; its folder stays known, so Windows' own list of
    /// games does not bring it back. Whoever wants it among the games adds its program by hand.</summary>
    public bool Engine { get; init; }
}

// Standalone game detection. Steam and Epic libraries are read directly from their local manifests.
// A Console library is only an optional extra source. Artwork order: local Console cache, local Steam
// library cache, public Steam picture, for Epic and GOG games their launcher's own (OfficialArt, GogPictureAsync),
// SteamGridDB (own API key in Windows credentials; for Steam games only when Steam has no picture).
public sealed partial class GameService : IDisposable
{
    private const long MaxArtwork = 2_500_000;
    private readonly string _consoleRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "io.local.consolelauncher");
    private readonly string _cache = Path.Combine(AppPaths.Root, "artwork");
    // Public addresses only: artwork addresses come from SteamGridDB answers and must never reach the home network.
    private readonly HttpClient _http = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(12));
    // Epic's picture servers only (OfficialArt.Address): no redirect may lead to another one, and nothing links two requests.
    private readonly HttpClient _official = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(12), redirects: false, cookies: false);
    private readonly ConcurrentDictionary<string, byte> _fetching = new();
    private readonly ConcurrentDictionary<string, DateTimeOffset> _failed = new();
    private GameEntry[] _games = [];
    private DateTimeOffset _refreshed;
    private string? _imageKey, _image;

    /// <summary>SteamGridDB refused the stored key (HTTP 401): no further requests with it until a new key is saved; the
    /// settings show a warning instead of "set up" while every cover silently failed.</summary>
    internal static bool InvalidKey { get; private set; }

    public static object Status() => new { steamGridDb = CredentialStore.HasOwn("steamgriddb-key"), invalidKey = InvalidKey };

    /// <summary>Saves (after a light check request, like the Steam and GitHub keys) or removes the SteamGridDB key.</summary>
    public async Task<object> ConfigureAsync(JsonNode args)
    {
        var key = args["apiKey"]?.GetValue<string>()?.Trim() ?? "";
        if (args["remove"]?.GetValue<bool>() == true || key.Length == 0)
        {
            CredentialStore.Delete("steamgriddb-key"); InvalidKey = false;
            ForgetMissingArtwork(); // another source now: look for missing artwork again
            return Status();
        }
        if (key.Length is < 16 or > 128 || key.Any(char.IsWhiteSpace)) throw new InvalidDataException("SteamGridDB-API-Schlüssel ist ungültig.");
        try { await GridAsync(key, "search/autocomplete/test", checking: true); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { throw new InvalidDataException("SteamGridDB ist gerade nicht erreichbar. Der Schlüssel wurde nicht gespeichert."); }
        CredentialStore.Write("steamgriddb-key", key);
        InvalidKey = false;
        _failed.Clear();
        ForgetMissingArtwork(); // another source now: look for missing artwork again
        return Status();
    }
    /// <summary>A title as it is compared: marks, case and punctuation aside, "&amp;" and "and" the same word.</summary>
    private static string TitleKey(string? text) => new((text ?? "").ToLowerInvariant().Replace("&", " and ").Replace("™", "").Replace("®", "").Replace("©", "").Where(char.IsLetterOrDigit).ToArray());
    /// <summary>The SteamGridDB game of a title search only when its name is the same title (<see cref="TitleKey"/>); the
    /// first hit of an ambiguous or folder-made title would show a wrong cover.</summary>
    internal static string? MatchingGridId(JsonNode? search, string title)
    {
        var wanted = TitleKey(title);
        return wanted.Length == 0 ? null : (search?["data"] as JsonArray ?? []).FirstOrDefault(hit => TitleKey(hit?["name"]?.ToString()) == wanted)?["id"]?.ToString();
    }
    /// <summary>A title without its subtitle ("Hollow: Of Moths" is "Hollow"), or null: it has none, or too little would be left.</summary>
    internal static string? MainTitle(string title)
    {
        var at = new[] { ": ", " - ", " – ", " — " }.Select(mark => title.IndexOf(mark, StringComparison.Ordinal)).Where(found => found > 0).DefaultIfEmpty(-1).Min();
        var main = at > 0 ? title[..at].Trim() : "";
        return TitleKey(main).Length >= 3 ? main : null;
    }
    /// <summary>The game of that short title only when exactly one has it, and no other hit shares it as a series does ("Hollow 2",
    /// "Hollow: The Return"): which of them the game is, nobody could say.</summary>
    internal static string? SingleGridId(JsonNode? search, string main)
    {
        var wanted = TitleKey(main); JsonNode? single = null;
        foreach (var hit in (search as JsonObject)?["data"] as JsonArray ?? [])
        {
            if (hit?["name"]?.ToString() is not { } name) continue;
            if (TitleKey(name) == wanted) { if (single != null) return null; single = hit; continue; }
            var shared = TitleKey(MainTitle(name) ?? name);
            if (shared.StartsWith(wanted, StringComparison.Ordinal) && SeriesNumber().IsMatch(shared[wanted.Length..])) return null;
        }
        return single?["id"]?.ToString();
    }
    [GeneratedRegex("^(?:[0-9]+|[ivx]{1,4})?$")] private static partial Regex SeriesNumber();
    /// <summary>The SteamGridDB game of a title: the whole title first, then carefully the one without its subtitle.</summary>
    private async Task<string?> GridIdAsync(string key, string title)
    {
        async Task<JsonNode?> Search(string text) => await GridAsync(key, "search/autocomplete/" + Uri.EscapeDataString(text));
        return MatchingGridId(await Search(title), title) ?? (MainTitle(title) is { } main ? SingleGridId(await Search(main), main) : null);
    }
    /// <summary>The stored key, unless SteamGridDB refused it.</summary>
    private static string? GridKey() => InvalidKey ? null : CredentialStore.Read("steamgriddb-key");

    internal static bool IsInside(string path, string folder)
    {
        try { return IsInsidePath(path, folder); }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException) { return false; }
    }

    private static bool IsInsidePath(string path, string folder)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Path.IsPathFullyQualified(folder)) return false;
        path = path.StartsWith(@"\\?\", StringComparison.Ordinal) ? path[4..] : path;
        folder = folder.StartsWith(@"\\?\", StringComparison.Ordinal) ? folder[4..] : folder;
        var root = Path.GetFullPath(folder).TrimEnd('\\', '/') + Path.DirectorySeparatorChar;
        return Path.GetFullPath(path).StartsWith(root, StringComparison.OrdinalIgnoreCase);
    }

    // ---------- Artwork ----------

    private string? Artwork(GameEntry game)
    {
        if (game.Id == _imageKey) return _image;
        string? file = null;
        if (game.Artwork.Length > 0 && IsInside(game.Artwork, Path.Combine(_consoleRoot, "cache", "artwork"))) file = game.Artwork;
        file ??= SteamLibraryCache(game);
        file ??= CachedFile(game.Id);
        if (file == null) { StartFetch(game); return null; }
        _imageKey = game.Id; _image = DataUri(file);
        return _image;
    }

    private static string? DataUri(string path)
    {
        try
        {
            var file = new FileInfo(path);
            if (!file.Exists || file.Length is <= 0 or > MaxArtwork) return null;
            string? type = file.Extension.ToLowerInvariant() switch { ".webp" => "image/webp", ".png" => "image/png", ".jpg" or ".jpeg" => "image/jpeg", _ => null };
            return type == null ? null : "data:" + type + ";base64," + Convert.ToBase64String(File.ReadAllBytes(path));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { return null; }
    }

    private static string? SteamLibraryCache(GameEntry game)
    {
        if (!game.Id.StartsWith("steam:", StringComparison.Ordinal) || SteamRoot() is not { } steam) return null;
        var app = game.Id[6..];
        var cache = Path.Combine(steam, "appcache", "librarycache");
        foreach (var candidate in new[] { Path.Combine(cache, app, "library_hero.jpg"), Path.Combine(cache, app + "_library_hero.jpg"), Path.Combine(cache, app, "header.jpg"), Path.Combine(cache, app + "_header.jpg") })
            if (File.Exists(candidate)) return candidate;
        return null;
    }

    private string CacheBase(string id) => Path.Combine(_cache, Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(id)))[..32]);
    private string? CachedFile(string id) => new[] { ".jpg", ".png", ".webp" }.Select(ext => CacheBase(id) + ext).FirstOrDefault(File.Exists);

    private void StartFetch(GameEntry game)
    {
        if (_failed.TryGetValue(game.Id, out var failed) && DateTimeOffset.UtcNow - failed < TimeSpan.FromMinutes(30)) return;
        if (!_fetching.TryAdd(game.Id, 0)) return;
        _ = Task.Run(async () =>
        {
            try { if (!await FetchAsync(game)) _failed[game.Id] = DateTimeOffset.UtcNow; }
            catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or IOException or JsonException or UnauthorizedAccessException or InvalidOperationException or InvalidDataException)
            { _failed[game.Id] = DateTimeOffset.UtcNow; Log.Error("game-artwork", ex); }
            finally { _fetching.TryRemove(game.Id, out _); }
        });
    }

    private async Task<bool> FetchAsync(GameEntry game)
    {
        var steamId = game.Id.StartsWith("steam:", StringComparison.Ordinal) ? game.Id[6..] : null;
        // Steam games: Steam's own public picture first; SteamGridDB only when Steam has none, and for other games.
        if (steamId != null && await SavedAsync([$"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/library_hero.jpg"])) return true;
        // The launcher's own wide picture, for Epic and GOG games.
        if (await OwnPictureAsync(game, wide: true, 720) is { } own)
        {
            Directory.CreateDirectory(_cache);
            await File.WriteAllBytesAsync(CacheBase(game.Id) + ".jpg", own);
            return true;
        }
        var urls = new List<string>();
        if (GridKey() is { } key)
        {
            string? gridId = null;
            if (steamId == null) gridId = await GridIdAsync(key, game.Title);
            foreach (var kind in new[] { "heroes", "grids" })
            {
                var path = steamId != null ? $"{kind}/steam/{steamId}" : gridId != null ? $"{kind}/game/{gridId}" : null;
                if (path == null) break;
                var data = (await GridAsync(key, path + (kind == "grids" ? "?dimensions=920x430,460x215" : "")))?["data"]?.AsArray();
                foreach (var image in data?.Take(2) ?? [])
                    foreach (var field in new[] { "url", "thumb" })
                        if (image?[field]?.GetValue<string>() is { } url) urls.Add(url);
                if (urls.Count > 0) break;
            }
        }
        return await SavedAsync(urls);

        async Task<bool> SavedAsync(List<string> candidates)
        {
            foreach (var url in candidates)
            {
                if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps) continue;
                // The time limit also covers reading the picture (the client's own ends with the headers).
                using var limit = new CancellationTokenSource(SafeHttp.Deadline(_http));
                using var response = await _http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, limit.Token);
                if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > MaxArtwork) continue;
                var ext = response.Content.Headers.ContentType?.MediaType switch { "image/jpeg" => ".jpg", "image/png" => ".png", "image/webp" => ".webp", _ => null };
                if (ext == null) continue;
                byte[] bytes; try { bytes = await SafeHttp.ReadLimitedAsync(response.Content, MaxArtwork, limit.Token); } catch (InvalidDataException) { continue; }
                if (bytes.Length is 0 or > (int)MaxArtwork) continue;
                Directory.CreateDirectory(_cache);
                await File.WriteAllBytesAsync(CacheBase(game.Id) + ext, bytes);
                return true;
            }
            return false;
        }
    }

    /// <summary>Largest SteamGridDB answer that is read (a list of pictures has a few kilobytes).</summary>
    internal const int MaxGridAnswer = 2_000_000;

    private async Task<JsonNode?> GridAsync(string key, string path, bool checking = false)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://www.steamgriddb.com/api/v2/" + path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        // Read as it arrives, at most MaxGridAnswer; the time limit also covers reading.
        using var limit = new CancellationTokenSource(SafeHttp.Deadline(_http));
        using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, limit.Token);
        if (response.StatusCode is System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden)
        {
            // A refused stored key stops all further requests with it (a key being checked is simply not saved).
            if (!checking) InvalidKey = true;
            throw checking ? new InvalidDataException("SteamGridDB lehnt den API-Schlüssel ab.") : new InvalidOperationException("SteamGridDB lehnt den API-Schlüssel ab.");
        }
        if (checking && !response.IsSuccessStatusCode) throw new InvalidDataException($"SteamGridDB antwortet mit Fehler {(int)response.StatusCode}. Der Schlüssel wurde nicht gespeichert.");
        return response.IsSuccessStatusCode ? JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, MaxGridAnswer, limit.Token)) : null;
    }

    // ---------- Libraries ----------

    private static string? SteamRoot()
    {
        using var key = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam");
        var path = (key?.GetValue("SteamPath") as string)?.Replace('/', '\\');
        return path != null && Directory.Exists(path) ? path : null;
    }

    private static string? RunningSteamApp()
    {
        using var key = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam");
        return key?.GetValue("RunningAppID") is int id && id > 0 ? id.ToString() : null;
    }

    private static GameEntry[] ReadSteam()
    {
        var games = new List<GameEntry>();
        try
        {
            if (SteamRoot() is not { } steam) return [];
            var libraries = new List<string> { steam };
            var folders = Path.Combine(steam, "steamapps", "libraryfolders.vdf");
            if (File.Exists(folders))
                libraries.AddRange(VdfPath().Matches(File.ReadAllText(folders)).Select(m => m.Groups[1].Value.Replace(@"\\", @"\")));
            foreach (var library in libraries.Select(Path.GetFullPath).Select(Path.TrimEndingDirectorySeparator).Distinct(StringComparer.OrdinalIgnoreCase))
            {
                var apps = Path.Combine(library, "steamapps");
                if (!Directory.Exists(apps)) continue;
                foreach (var manifest in Directory.EnumerateFiles(apps, "appmanifest_*.acf"))
                    if (ParseSteamManifest(File.ReadAllText(manifest), apps) is { } game) games.Add(game);
            }
        }
        // The Steam games read so far stay (a manifest Steam is writing, a library drive that is gone).
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or System.Security.SecurityException) { Log.Swallow("games-steam", ex); }
        return games.ToArray();
    }

    internal static GameEntry? ParseSteamManifest(string text, string steamApps)
    {
        string Field(string name) => Regex.Match(text, "\"" + name + "\"\\s+\"([^\"]*)\"", RegexOptions.IgnoreCase) is { Success: true } m ? m.Groups[1].Value.Replace(@"\\", @"\") : "";
        var id = Field("appid"); var name = Field("name"); var dir = Field("installdir");
        if (id.Length == 0 || id.Any(c => !char.IsAsciiDigit(c)) || name.Length == 0 || dir.Length == 0 || name.Contains("Redistributable", StringComparison.OrdinalIgnoreCase)) return null;
        return new("steam:" + id, name, "Steam", Path.Combine(steamApps, "common", dir), "[]", "") { LastPlayed = long.TryParse(Field("LastPlayed"), out var last) ? last : 0 };
    }

    /// <summary>Epic Games: the new launcher (since December 2026, per user under %LOCALAPPDATA%\com.epicgames.eglv2) and
    /// the classic one (manifests under ProgramData). The new launcher moved the classic manifests away when it took over,
    /// so both are read; the same game from both counts once.</summary>
    private static GameEntry[] ReadEpic()
    {
        var root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "com.epicgames.eglv2");
        var catalog = EpicCatalog.Read(root); var games = EpicLibrary.Read(root, catalog).ToList();
        try
        {
            var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Epic", "EpicGamesLauncher", "Data", "Manifests");
            if (!Directory.Exists(folder)) return games.ToArray();
            foreach (var file in Directory.EnumerateFiles(folder, "*.item"))
            {
                try
                {
                    if (EpicLibrary.ParseClassicManifest(File.ReadAllText(file), catalog) is { } game && !games.Any(g => g.Id == game.Id)) games.Add(game);
                }
                // A damaged or locked manifest leaves out only that game.
                catch (Exception ex) when (ex is JsonException or InvalidOperationException or IOException) { Log.Swallow("games-epic-manifest", ex); }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("games-epic", ex); }
        return games.ToArray();
    }

    [GeneratedRegex("\"path\"\\s+\"([^\"]+)\"", RegexOptions.IgnoreCase)] private static partial Regex VdfPath();

    internal static GameEntry[] ReadLibrary(string path)
    {
        if (!File.Exists(path)) return [];
        var games = new List<GameEntry>();
        IntPtr db = IntPtr.Zero;
        try
        {
            if (sqlite3_open_v2(path, out db, 1, IntPtr.Zero) != 0) return [];
            sqlite3_busy_timeout(db, 100);
            const string query = """
                SELECT g.id,g.title,g.source,i.path,i.exe_paths,COALESCE(
                  (SELECT a.local_path FROM artwork a WHERE a.game_id=g.id AND a.kind='hero'),
                  (SELECT a.local_path FROM artwork a WHERE a.game_id=g.id AND a.kind='grid'),'')
                FROM games g JOIN installations i ON i.game_id=g.id
                WHERE i.installed=1 AND g.hidden=0 LIMIT 2000
                """;
            RowCallback callback = (_, count, values, names) =>
            {
                if (count == 6)
                {
                    string Read(int n) => Marshal.PtrToStringUTF8(Marshal.ReadIntPtr(values, n * IntPtr.Size)) ?? "";
                    games.Add(new(Read(0), Read(1), Read(2), Read(3), Read(4), Read(5)));
                }
                return 0;
            };
            if (sqlite3_exec(db, query, callback, IntPtr.Zero, out var error) != 0) games.Clear();
            if (error != IntPtr.Zero) sqlite3_free(error);
            GC.KeepAlive(callback);
        }
        // Locked by its program or no SQLite in Windows: this library's games are missing, the others stay.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or DllNotFoundException) { Log.Swallow("games-library-db", ex); }
        finally { if (db != IntPtr.Zero) sqlite3_close(db); }
        return games.ToArray();
    }

    /// <summary>Ends every lease and all reports at once; a scan that still waits for Windows is not waited for.</summary>
    public void Dispose()
    {
        lock (_leaseGate) { _disposed = true; StopWatching(); }
        _http.Dispose(); _official.Dispose();
    }

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] private delegate int RowCallback(IntPtr state, int count, IntPtr values, IntPtr names);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)] private static extern int sqlite3_open_v2([MarshalAs(UnmanagedType.LPUTF8Str)] string path, out IntPtr db, int flags, IntPtr vfs);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)] private static extern int sqlite3_exec(IntPtr db, [MarshalAs(UnmanagedType.LPUTF8Str)] string sql, RowCallback callback, IntPtr state, out IntPtr error);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)] private static extern int sqlite3_busy_timeout(IntPtr db, int ms);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)] private static extern int sqlite3_close(IntPtr db);
    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)] private static extern void sqlite3_free(IntPtr ptr);
}
