using System.Net.Http;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Windows.Media.Imaging;

namespace EmberDeck.Services;

// Installed-game library for the Gaming widget: list, cover art and launching.
// Cover order: Steam's local cache -> official Steam cover; for Epic games the cover their launcher names, for GOG games the one
// GOG Galaxy keeps on this PC -> SteamGridDB grid (own key) -> the launcher's wide picture -> the program's own symbol.
// SteamGridDB is asked for Steam games only when Steam has no picture, and for games of other launchers.
public sealed partial class GameService
{
    // Steam tools that are installed like games but are not games.
    private static readonly HashSet<string> NotGames = ["steam:228980", "steam:431960", "steam:1070560", "steam:1391110", "steam:1628350", "steam:1493710", "steam:250820"];
    private readonly SemaphoreSlim _coverGate = new(3, 3);

    /// <summary>How long the library files are trusted. Game detection asks every few seconds and new installations are
    /// rare; "Neu einlesen", a start from the widget, a game that ends and a changed manual list read them earlier.</summary>
    internal static readonly TimeSpan LibraryLifetime = TimeSpan.FromMinutes(20);
    internal static bool LibraryDue(DateTimeOffset refreshed, DateTimeOffset now) => refreshed == default || now < refreshed || now - refreshed > LibraryLifetime;

    internal GameEntry[] Installed()
    {
        if (LibraryDue(_refreshed, DateTimeOffset.UtcNow))
        {
            _refreshed = DateTimeOffset.UtcNow;
            _games = ReadAll();
            if (DateTimeOffset.UtcNow - _pruned > TimeSpan.FromDays(1))
            {
                _pruned = DateTimeOffset.UtcNow;
                var keep = _games.SelectMany(g => new[] { g.Id, "cover:" + g.Id, "symbol:" + g.Id, "hero:" + g.Id }).Select(id => Path.GetFileName(CacheBase(id))).ToHashSet(StringComparer.OrdinalIgnoreCase);
                _ = Task.Run(() => PruneArtwork(_cache, keep, DateTime.UtcNow));
            }
        }
        return _games;
    }
    private DateTimeOffset _pruned;

    /// <summary>Deletes cached artwork of games that are no longer in the library and was not written for 30 days (files
    /// are named after a hash of the game id), and the "no artwork" markers of versions before 0.37 at once.</summary>
    internal static int PruneArtwork(string folder, IReadOnlySet<string> keep, DateTime now)
    {
        var removed = 0;
        try
        {
            foreach (var file in Directory.EnumerateFiles(folder))
            {
                if (!file.EndsWith(".none", StringComparison.OrdinalIgnoreCase) && (keep.Contains(Path.GetFileNameWithoutExtension(file)) || now - File.GetLastWriteTimeUtc(file) <= TimeSpan.FromDays(30))) continue;
                try { File.Delete(file); removed++; } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* in use: the next clean-up tries again */ }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* no artwork folder yet, or not readable: nothing to clean up */ }
        return removed;
    }

    /// <summary>The best match of <see cref="LocalSteamArtFiles"/>, or null.</summary>
    internal static string? LocalSteamArt(string steamRoot, string appId, params string[] names) => LocalSteamArtFiles(steamRoot, appId, names).FirstOrDefault();

    /// <summary>The file name is this artwork: exactly its name (0) or the name with a language ("library_hero_german", 1);
    /// null for anything else, e.g. the blurred "library_hero_blur" or another size ("_2x").</summary>
    private static int? ArtMatch(string stem, string name)
    {
        if (!stem.StartsWith(name, StringComparison.OrdinalIgnoreCase)) return null;
        var rest = stem.AsSpan(name.Length);
        if (rest.IsEmpty) return 0;
        if (rest.Length < 2 || rest[0] != '_' || rest[1..].Equals("blur", StringComparison.OrdinalIgnoreCase)) return null;
        foreach (var c in rest[1..]) if (!char.IsAsciiLetter(c)) return null;
        return 1;
    }

    /// <summary>A small JPEG of the first local artwork that can be read; a damaged or locked file gives way to the next.</summary>
    internal static async Task<byte[]?> LocalSteamPictureAsync(string steamRoot, string appId, int size, params string[] names)
    {
        foreach (var file in LocalSteamArtFiles(steamRoot, appId, names))
        {
            try { if (new FileInfo(file).Length <= 12_000_000 && Thumbnail(await File.ReadAllBytesAsync(file), size) is { } jpeg) return jpeg; }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* Steam may replace a file while we read it: the next one */ }
        }
        return null;
    }

    /// <summary>Artwork Steam already keeps on this PC (appcache\\librarycache\\&lt;app&gt;, also one folder deeper as newer
    /// Steam versions store it), before anything is downloaded: in the order of <paramref name="names"/>, the exact file
    /// name before one with a language, the newer file first.</summary>
    internal static IReadOnlyList<string> LocalSteamArtFiles(string steamRoot, string appId, params string[] names)
    {
        var cache = Path.Combine(steamRoot, "appcache", "librarycache");
        var app = Path.Combine(cache, appId);
        try
        {
            if (!Directory.Exists(cache)) return [];
            // Steam keeps both app-id-prefixed files and localized artwork in a hash folder.
            // Match only the requested artwork family. An app icon or logo is never a poster.
            var files = Directory.EnumerateFiles(cache, appId + "_*");
            if (Directory.Exists(app))
                files = files.Concat(Directory.EnumerateFiles(app)).Concat(Directory.EnumerateDirectories(app).SelectMany(d => Directory.EnumerateFiles(d)));
            return files.Where(file => Path.GetExtension(file).ToLowerInvariant() is ".jpg" or ".jpeg" or ".png" or ".webp")
                .Select(file => {
                    var stem = Path.GetFileNameWithoutExtension(file);
                    if (stem.StartsWith(appId + "_", StringComparison.Ordinal)) stem = stem[(appId.Length + 1)..];
                    var rank = Array.FindIndex(names, name => ArtMatch(stem, name) != null);
                    return (File: file, Rank: rank < 0 ? -1 : 2 * rank + ArtMatch(stem, names[rank])!.Value);
                })
                .Where(item => item.Rank >= 0)
                .OrderBy(item => item.Rank).ThenByDescending(item => File.GetLastWriteTimeUtc(item.File))
                .ThenBy(item => item.File, StringComparer.OrdinalIgnoreCase).Select(item => item.File).ToList();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* Steam's cache is not readable: the picture is downloaded instead */ }
        return [];
    }

    /// <summary>Reads all libraries again now (the "Neu einlesen" button), not only after <see cref="LibraryLifetime"/>.
    /// Artwork that was not found is looked for again as well.</summary>
    public object Refresh() { _refreshed = default; _detectRefreshed = default; ForgetMissingArtwork(); return Library(); }

    // ---------- Negative cache for artwork: a game without cover or hero is not asked for again on every start ----------
    /// <summary>How long "no artwork found" is remembered. Only a definite miss (every source answered without a picture)
    /// is remembered; a network error is not, so a short outage never hides covers.</summary>
    internal static readonly TimeSpan ArtworkMissingFor = TimeSpan.FromHours(24);
    internal static bool StillMissing(DateTime markedUtc, DateTime nowUtc) => nowUtc >= markedUtc && nowUtc - markedUtc < ArtworkMissingFor;
    /// <summary>Until 0.36 the markers ended in ".none" and the symbols (16 px by mistake) had names of their own: since then more sources
    /// are asked and the symbols are sharp, so both have new names and every game without a cover is looked up once more.</summary>
    private const string MissingMark = ".missing";
    private static string ArtworkFolder => Path.Combine(AppPaths.Root, "artwork");
    private bool RecentlyMissing(string key)
    {
        var marker = CacheBase(key) + MissingMark;
        return File.Exists(marker) && StillMissing(File.GetLastWriteTimeUtc(marker), DateTime.UtcNow);
    }
    private void MarkMissing(string key)
    {
        try { Directory.CreateDirectory(_cache); File.WriteAllText(CacheBase(key) + MissingMark, ""); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("game-artwork-marker", ex); }
    }
    /// <summary>Forgets every "no artwork" marker ("Neu einlesen", a new SteamGridDB key).</summary>
    internal static void ForgetMissingArtwork()
    {
        try { if (Directory.Exists(ArtworkFolder)) foreach (var marker in Directory.EnumerateFiles(ArtworkFolder, "*" + MissingMark).Concat(Directory.EnumerateFiles(ArtworkFolder, "*.none"))) File.Delete(marker); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("game-artwork-marker", ex); }
    }

    public object Library() => MergeTwins(Installed()
        .Where(g => !NotGames.Contains(g.Id) && Directory.Exists(g.InstallPath))
        .GroupBy(g => g.Id, StringComparer.OrdinalIgnoreCase).Select(g => g.First()))
        .OrderByDescending(g => g.LastPlayed).ThenBy(g => g.Title, StringComparer.CurrentCultureIgnoreCase)
        .Select(g => new { id = g.Id, title = g.Title, source = SourceName(g.Source), lastPlayed = g.LastPlayed > 0 ? g.LastPlayed : (long?)null, manual = g.Source == "Manuell" })
        .ToArray();

    /// <summary>The same title from two different sources (a launcher and Windows' list of installed programs) is one game;
    /// the first entry stays. Two games of the same source stay two entries, even with the same title, unless they lie in the same
    /// folder: an extra library names a launcher's game once more under the same source.</summary>
    internal static IEnumerable<GameEntry> MergeTwins(IEnumerable<GameEntry> games)
    {
        var sourcesByTitle = new Dictionary<string, List<HashSet<string>>>(StringComparer.OrdinalIgnoreCase);
        var places = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var game in games)
        {
            var title = game.Title.Trim();
            var folder = game.InstallPath.TrimEnd('\\', '/');
            if (folder.Length > 0 && !places.Add(title + "|" + folder)) continue;
            if (!sourcesByTitle.TryGetValue(title, out var kept)) sourcesByTitle[title] = kept = [];
            if (kept.FirstOrDefault(sources => !sources.Contains(game.Source)) is { } twin) { twin.Add(game.Source); continue; }
            kept.Add(new HashSet<string>(StringComparer.OrdinalIgnoreCase) { game.Source });
            yield return game;
        }
    }

    private static string SourceName(string source) => source.ToLowerInvariant() switch
    {
        "steam" => "Steam", "epic" or "epic games" => "Epic Games", "ea" or "origin" => "EA app", "gog" => "GOG",
        "ubisoft" or "uplay" => "Ubisoft Connect", "battlenet" or "battle.net" => "Battle.net", "xbox" or "microsoft" => "Xbox",
        _ => source,
    };

    /// <summary>Finds what to start (reads the libraries and may search the game folder) off the UI thread. The questions
    /// (a hand-added game from an imported profile, a guessed start file) and the start itself stay on the calling UI
    /// thread: they are WPF windows, and ShellExecute for steam:// and similar links wants the UI thread.</summary>
    /// <param name="withoutQuestions">A start from a phone or tablet: a game that would ask first (from an imported
    /// profile, a guessed start file) throws this instead of asking on the PC.</param>
    /// <returns>The game's title (for the notice when a device started it).</returns>
    public async Task<string> LaunchAsync(string id, Func<Exception>? withoutQuestions = null)
    {
        var (game, target, guessed) = await Task.Run(() => LaunchTarget(id));
        if (withoutQuestions != null && (guessed || _confirmManual.Contains(game.Id))) throw withoutQuestions();
        ConfirmImported(game);
        if (guessed) ConfirmGuessed(game, target);
        // For a few minutes the detection prefers this game (its process may appear only after a launcher).
        _launched = (id, DateTimeOffset.UtcNow); _scannedGames = default;
        // Read the libraries again on the next request: the launcher may update or install the game first.
        _refreshed = default;
        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(target) { UseShellExecute = true, WorkingDirectory = Directory.Exists(game.InstallPath) ? game.InstallPath : "" })?.Dispose();
        return game.Title;
    }
    private (GameEntry Game, string Target, bool Guessed) LaunchTarget(string id)
    {
        var game = Installed().FirstOrDefault(g => g.Id == id) ?? throw new InvalidOperationException("Spiel nicht gefunden.");
        if (id.StartsWith("steam:", StringComparison.Ordinal)) return (game, "steam://rungameid/" + id[6..], false);
        if (id.StartsWith("epic:", StringComparison.Ordinal)) return (game, game.LaunchUri ?? EpicLibrary.LaunchUri(null, null, id[5..]), false);
        if (id.StartsWith("ubisoft:", StringComparison.Ordinal) && id[8..].All(char.IsAsciiDigit)) return (game, $"uplay://launch/{id[8..]}/0", false);
        var target = MainExecutable(game) ?? throw new InvalidOperationException("Keine startbare Datei gefunden.");
        // No launcher protocol and no known program (EA app, Battle.net, games found by Windows): the file is a guess
        // (the largest EXE near the install folder) and could be a benchmark or a launcher. Asked once per game and file.
        return (game, target, IsGuessed(game) && !_launchConfirmations.Confirmed(id, target));
    }
    /// <summary>The question for a guessed start file (UI thread); the answer is remembered per game and file.</summary>
    private void ConfirmGuessed(GameEntry game, string target)
    {
        if (System.Windows.MessageBox.Show(Loc.T($"EmberDeck kennt für „{game.Title}“ keinen offiziellen Start und hat diese Datei gefunden:\n\n{target}\n\nDamit starten? Die Antwort wird gemerkt.",
                $"EmberDeck knows no official way to start “{game.Title}” and found this file:\n\n{target}\n\nStart with it? The answer is remembered."),
                Loc.T("Spiel starten", "Start game"), System.Windows.MessageBoxButton.OKCancel, System.Windows.MessageBoxImage.Question, System.Windows.MessageBoxResult.Cancel) != System.Windows.MessageBoxResult.OK)
            throw new StartCancelledException("Start abgebrochen.");
        _launchConfirmations.Remember(game.Id, target);
    }

    /// <summary>Where the dashboard loads a cached cover: an address of <see cref="GameArtStore"/> (set by the window), or,
    /// without it (tests, no WebView), the picture as data URI.</summary>
    public Func<string, string>? ArtAddress { get; set; }
    private async Task<string> Art(string file, string type) => ArtAddress?.Invoke(file) ?? $"data:{type};base64," + Convert.ToBase64String(await File.ReadAllBytesAsync(file));

    /// <summary>Cover (cached on disk, shorter edge at most 360 px) as address or data URI (<see cref="ArtAddress"/>), or null if
    /// nothing is available.</summary>
    public async Task<string?> CoverAsync(string id)
    {
        var game = Installed().FirstOrDefault(g => g.Id == id);
        return game == null ? null : await CoverForAsync(game);
    }

    /// <summary>The address of a program's symbol that stands in for a cover, with the colour of a quiet ground for it ("c", six hex digits).</summary>
    private async Task<string> SymbolArt(string file, byte[]? png = null)
    {
        if (ArtAddress == null) return await Art(file, "image/png");
        var written = File.GetLastWriteTimeUtc(file);
        if (!_grounds.TryGetValue(file, out var known) || known.At != written) _grounds[file] = known = (written, Ground(png ?? await File.ReadAllBytesAsync(file)));
        return ArtAddress(file) + (known.Colour is { } colour ? "&c=" + colour : "");
    }
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, (DateTime At, string? Colour)> _grounds = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>The cover flow of <see cref="CoverAsync"/> for one game. A definite miss (every source answered without a
    /// picture) is remembered before the program's own symbol stands in; while that marker lasts the stored symbol is shown, with or
    /// without a SteamGridDB key, and nothing is asked online again ("Neu einlesen" or a new key ask again earlier).</summary>
    internal async Task<string?> CoverForAsync(GameEntry game)
    {
        var id = game.Id;
        var file = CacheBase("cover:" + id) + ".jpg";
        if (File.Exists(file)) return await Art(file, "image/jpeg");
        var icon = CacheBase("symbol:" + id) + ".png";
        var missing = RecentlyMissing("cover:" + id);
        if (File.Exists(icon) && (missing || (DateTimeOffset.UtcNow - File.GetLastWriteTimeUtc(icon) < TimeSpan.FromDays(1) && GridKey() == null)))
            return await SymbolArt(icon);
        if (missing) return null;
        await _coverGate.WaitAsync();
        try
        {
            if (await DownloadCoverAsync(game) is { } jpeg)
            {
                Directory.CreateDirectory(_cache);
                await File.WriteAllBytesAsync(file, jpeg);
                return ArtAddress?.Invoke(file) ?? "data:image/jpeg;base64," + Convert.ToBase64String(jpeg);
            }
            MarkMissing("cover:" + id);
            if (MainExecutable(game) is { } exe && Symbol(exe) is { } png)
            {
                Directory.CreateDirectory(_cache);
                await File.WriteAllBytesAsync(icon, png);
                return await SymbolArt(icon, png);
            }
            return null;
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or IOException or UnauthorizedAccessException or InvalidOperationException or NotSupportedException or InvalidDataException)
        { Log.Error("game-cover", ex); return null; }
        finally { _coverGate.Release(); }
    }

    /// <summary>Wide artwork for the Gaming page (cached on disk, 720 px high), or null.
    /// Order: Steam's local cache -> Steam library hero -> Steam header; for Epic and GOG games their launcher's own wide
    /// picture -> SteamGridDB hero (own key).</summary>
    public async Task<string?> HeroAsync(string id) => Installed().FirstOrDefault(g => g.Id == id) is { } game ? await HeroForAsync(game) : null;
    internal async Task<string?> HeroForAsync(GameEntry game)
    {
        var id = game.Id;
        var file = CacheBase("hero:" + id) + ".jpg";
        if (File.Exists(file)) return "data:image/jpeg;base64," + Convert.ToBase64String(await File.ReadAllBytesAsync(file));
        if (RecentlyMissing("hero:" + id)) return null;
        await _coverGate.WaitAsync();
        try
        {
            var steamId = id.StartsWith("steam:", StringComparison.Ordinal) ? id[6..] : null;
            if (steamId != null && SteamRoot() is { } steamRoot && await LocalSteamPictureAsync(steamRoot, steamId, 720, "library_hero") is { } localJpeg)
            {
                Directory.CreateDirectory(_cache);
                await File.WriteAllBytesAsync(file, localJpeg);
                return "data:image/jpeg;base64," + Convert.ToBase64String(localJpeg);
            }
            // Steam games: Steam's own public pictures next; SteamGridDB only when Steam has none, and for other games.
            if (steamId != null && await SavedAsync([
                    $"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/library_hero.jpg",
                    $"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/header.jpg"]) is { } steam)
                return steam;
            if (await OwnPictureAsync(game, wide: true, 720) is { } own)
            {
                Directory.CreateDirectory(_cache);
                await File.WriteAllBytesAsync(file, own);
                return "data:image/jpeg;base64," + Convert.ToBase64String(own);
            }
            var urls = new List<string>();
            if (GridKey() is { } key)
            {
                var path = steamId != null ? $"heroes/steam/{steamId}" : null;
                if (path == null && await GridIdAsync(key, game.Title) is { } gridId)
                    path = "heroes/game/" + gridId;
                if (path != null)
                    foreach (var image in (await GridAsync(key, path))?["data"]?.AsArray().Take(2) ?? [])
                        if (image?["url"]?.GetValue<string>() is { } url) urls.Add(url);
            }
            if (await SavedAsync(urls) is { } grid) return grid;
            MarkMissing("hero:" + id);
            return null;

            async Task<string?> SavedAsync(List<string> candidates)
            {
                foreach (var url in candidates)
                {
                    if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps) continue;
                    // The time limit also covers reading the picture (the client's own ends with the headers).
                    using var limit = new CancellationTokenSource(SafeHttp.Deadline(_http));
                    using var response = await _http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, limit.Token);
                    if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > 12_000_000) continue;
                    if (response.Content.Headers.ContentType?.MediaType is not ("image/jpeg" or "image/png" or "image/webp")) continue;
                    byte[] bytes; try { bytes = await SafeHttp.ReadLimitedAsync(response.Content, 12_000_000, limit.Token); } catch (InvalidDataException) { continue; }
                    if (bytes.Length is 0 or > 12_000_000 || Thumbnail(bytes, 720) is not { } jpeg) continue;
                    Directory.CreateDirectory(_cache);
                    await File.WriteAllBytesAsync(file, jpeg);
                    return "data:image/jpeg;base64," + Convert.ToBase64String(jpeg);
                }
                return null;
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or IOException or UnauthorizedAccessException or InvalidOperationException or NotSupportedException or InvalidDataException)
        { Log.Error("game-hero", ex); return null; }
        finally { _coverGate.Release(); }
    }

    /// <param name="from">Hears where the picture came from (the hand check GameCoverCheck).</param>
    internal async Task<byte[]?> DownloadCoverAsync(GameEntry game, Action<string>? from = null)
    {
        byte[] Found(byte[] picture, string source) { from?.Invoke(source); return picture; }
        var steamId = game.Id.StartsWith("steam:", StringComparison.Ordinal) ? game.Id[6..] : null;
        if (steamId != null && SteamRoot() is { } steamRoot && await LocalSteamPictureAsync(steamRoot, steamId, 360,
            "library_600x900_2x", "library_capsule_2x", "library_600x900", "library_capsule") is { } local)
            return Found(local, "Steam on this PC");
        // Steam games: Steam's own public pictures next. SteamGridDB only when Steam has none, and for other games, so
        // it does not learn the whole Steam library.
        if (steamId != null && await FirstAsync([
                $"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/library_600x900_2x.jpg",
                $"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/library_600x900.jpg",
                $"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/header.jpg"]) is { } steam)
            return Found(steam, "Steam's picture server");
        // The cover the game's own launcher names or keeps. When its server cannot be reached the others may still have one, but
        // without any the game does not count as one without a cover.
        Exception? unreachable = null;
        try { if (await OwnPictureAsync(game, wide: false, 360) is { } own) return Found(own, "its own launcher"); }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException) { unreachable = ex; }
        var urls = new List<string>();
        if (GridKey() is { } key)
        {
            var path = steamId != null ? $"grids/steam/{steamId}" : null;
            if (path == null && await GridIdAsync(key, game.Title) is { } gridId) path = "grids/game/" + gridId;
            if (path != null)
                foreach (var dimensions in new[] { "600x900,342x482,660x930", "512x512,1024x1024" })
                {
                    var data = (await GridAsync(key, path + "?dimensions=" + dimensions))?["data"]?.AsArray();
                    foreach (var image in data?.Take(2) ?? [])
                        if (image?["url"]?.GetValue<string>() is { } url) urls.Add(url);
                    if (urls.Count > 0) break;
                }
        }
        if (await FirstAsync(urls) is { } grid) return Found(grid, "SteamGridDB");
        if (unreachable != null) throw new HttpRequestException("Official cover not reachable", unreachable);
        // No upright picture anywhere: the launcher's wide one still says more than a symbol.
        return await OwnPictureAsync(game, wide: true, 360) is { } wide ? Found(wide, "its own launcher, wide") : null;

        async Task<byte[]?> FirstAsync(List<string> candidates)
        {
            foreach (var url in candidates)
            {
                if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps) continue;
                using var limit = new CancellationTokenSource(SafeHttp.Deadline(_http));
                using var response = await _http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, limit.Token);
                if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > 8_000_000) continue;
                if (response.Content.Headers.ContentType?.MediaType is not ("image/jpeg" or "image/png" or "image/webp")) continue;
                byte[] bytes; try { bytes = await SafeHttp.ReadLimitedAsync(response.Content, 8_000_000, limit.Token); } catch (InvalidDataException) { continue; }
                // A corrupt poster or an unsupported codec should not mask the next working source for a day.
                if (bytes.Length is > 0 and < 8_000_000 && Thumbnail(bytes, 360) is { } jpeg) return jpeg;
            }
            return null;
        }
    }

    /* ---------------- pictures of the game's own launcher ---------------- */

    /// <summary>The picture the game's own launcher has for it, newly encoded, or null: GOG Galaxy's on this PC, Epic's from the addresses in
    /// its files (<see cref="OfficialArt"/>, with the limits for size, pixels and time of every cover). Throws only when a server could not be
    /// reached and no other address had a picture.</summary>
    private async Task<byte[]?> OwnPictureAsync(GameEntry game, bool wide, int size)
    {
        if (game.Id.StartsWith("gog:", StringComparison.Ordinal))
            return await GogPictureAsync(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "GOG.com", "Galaxy", "webcache"), game.Id, wide, size);
        if (game.Official is not { } official) return null;
        Exception? unreachable = null; var silent = new HashSet<string>();
        foreach (var uri in OfficialArt.Candidates(wide ? official.Wide : official.Covers, wide ? 1280 : 720))
        {
            if (silent.Contains(uri.Host)) continue;
            try
            {
                using var limit = new CancellationTokenSource(SafeHttp.Deadline(_official));
                using var response = await _official.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, limit.Token);
                if (!response.IsSuccessStatusCode || response.Content.Headers.ContentType?.MediaType is not ("image/jpeg" or "image/png" or "image/webp")) continue;
                if (Thumbnail(await SafeHttp.ReadLimitedAsync(response.Content, 8_000_000, limit.Token), size) is { } jpeg) return jpeg;
            }
            catch (InvalidDataException) { /* larger than a picture may be: the next one */ }
            // (A server that says nothing, behind a firewall for example, is not waited for again.)
            catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or IOException) { unreachable = ex; if (ex is OperationCanceledException) silent.Add(uri.Host); }
        }
        return unreachable == null ? null : throw new HttpRequestException("Official picture not reachable", unreachable);
    }

    /// <summary>What GOG Galaxy itself keeps of a game: webcache\&lt;user&gt;\gog\&lt;product&gt;\&lt;hash&gt;_glx_vertical_cover.webp, and the
    /// wide ground behind it. Nothing is loaded for it.</summary>
    internal static async Task<byte[]?> GogPictureAsync(string cache, string id, bool wide, int size)
    {
        if (!id.StartsWith("gog:", StringComparison.Ordinal) || id.Length is < 5 or > 24 || !id[4..].All(char.IsAsciiDigit)) return null;
        try
        {
            if (!Directory.Exists(cache)) return null;
            var files = Directory.EnumerateDirectories(cache).Select(user => Path.Combine(user, "gog", id[4..])).Where(Directory.Exists)
                .SelectMany(folder => Directory.EnumerateFiles(folder, wide ? "*_glx_bg_top_padding_*" : "*_glx_vertical_cover.*")).OrderByDescending(File.GetLastWriteTimeUtc);
            foreach (var file in files.Take(4))
                if (new FileInfo(file).Length <= 8_000_000 && Thumbnail(await File.ReadAllBytesAsync(file), size) is { } jpeg) return jpeg;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("gog-cover", ex); }
        return null;
    }

    /// <summary>Largest picture (in pixels) that is decoded for a thumbnail. A small, highly compressed file (a news
    /// feed's picture, for example) can describe 40,000 × 40,000 pixels and would take gigabytes when decoded.</summary>
    internal const long MaxThumbnailPixels = 16_000_000;

    /// <summary>Downscales to a JPEG whose shorter side is at most <paramref name="size"/> px. The size is read from the
    /// file's header first; the picture is then decoded straight at the target size, never at full resolution.</summary>
    internal static byte[]? Thumbnail(byte[] source, int size)
    {
        try
        {
            using var input = new MemoryStream(source);
            var header = BitmapDecoder.Create(input, BitmapCreateOptions.DelayCreation | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None).Frames[0];
            int width = header.PixelWidth, height = header.PixelHeight;
            if (width <= 0 || height <= 0 || (long)width * height > MaxThumbnailPixels) return null;
            input.Position = 0;
            var image = new BitmapImage();
            image.BeginInit();
            image.CacheOption = BitmapCacheOption.OnLoad;
            image.CreateOptions = BitmapCreateOptions.IgnoreColorProfile;
            image.StreamSource = input;
            if (width <= height) image.DecodePixelWidth = Math.Min(width, size); else image.DecodePixelHeight = Math.Min(height, size);
            image.EndInit();
            var encoder = new JpegBitmapEncoder { QualityLevel = 86 };
            encoder.Frames.Add(BitmapFrame.Create(new FormatConvertedBitmap(image, System.Windows.Media.PixelFormats.Bgr24, null, 0)));
            using var output = new MemoryStream();
            encoder.Save(output);
            return output.ToArray();
        }
        catch (Exception ex) when (ex is NotSupportedException or FileFormatException or ArgumentException or InvalidOperationException or IOException or OutOfMemoryException) { return null; }
    }

    private readonly LaunchConfirmations _launchConfirmations = new(AppPaths.FilePath("game-launch-confirmed.json"));

    /// <summary>True when no listed program of the game exists, so <see cref="MainExecutable"/> has to guess.</summary>
    internal static bool IsGuessed(GameEntry game)
    {
        try
        {
            return !(JsonSerializer.Deserialize<string[]>(game.Executables) ?? []).Any(file => !string.IsNullOrWhiteSpace(file)
                && File.Exists(Path.IsPathFullyQualified(file) ? file : Path.Combine(game.InstallPath, file)));
        }
        catch (Exception ex) when (ex is JsonException or ArgumentException) { return true; }
    }

    /// <summary>The icon of an installed game for a shortcut, as a PNG data URI, or null: from its own executable, nothing is loaded.</summary>
    public string? ProgramIcon(string id) => Installed().FirstOrDefault(g => g.Id == id) is { } game && MainExecutable(game) is { } exe ? LauncherService.KeptIcon(exe) : null;

    /// <summary>The game's own executable: launch executable if known, otherwise the largest EXE near the install root.</summary>
    internal static string? MainExecutable(GameEntry game)
    {
        try
        {
            foreach (var file in JsonSerializer.Deserialize<string[]>(game.Executables) ?? [])
            {
                if (string.IsNullOrWhiteSpace(file)) continue;
                var full = Path.IsPathFullyQualified(file) ? file : Path.Combine(game.InstallPath, file);
                if (File.Exists(full)) return full;
            }
        }
        catch (Exception ex) when (ex is JsonException or ArgumentException) { /* unusable list of known executables: the search below */ }
        if (!Directory.Exists(game.InstallPath)) return null;
        static bool Helper(string name) => name.Contains("unins", StringComparison.OrdinalIgnoreCase) || name.Contains("crash", StringComparison.OrdinalIgnoreCase)
            || name.Contains("redist", StringComparison.OrdinalIgnoreCase) || name.Contains("setup", StringComparison.OrdinalIgnoreCase) || name.StartsWith("vc_", StringComparison.OrdinalIgnoreCase)
            || name.Contains("dxsetup", StringComparison.OrdinalIgnoreCase) || name.Contains("easyanticheat", StringComparison.OrdinalIgnoreCase) || name.Contains("helper", StringComparison.OrdinalIgnoreCase);
        try
        {
            var options = new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = 3, IgnoreInaccessible = true };
            return Directory.EnumerateFiles(game.InstallPath, "*.exe", options)
                .Where(f => !Helper(Path.GetFileName(f)))
                .OrderBy(f => f.Count(c => c == Path.DirectorySeparatorChar))
                .ThenByDescending(f => new FileInfo(f).Length)
                .FirstOrDefault();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>The icon of an executable as PNG in this size. (Windows takes the wanted size in the low half of the number; it pulls a
    /// smaller icon larger: <see cref="Symbol"/>.)</summary>
    internal static byte[]? SizedIcon(string path, int size) => Icon(path, (16u << 16) | (uint)size);

    /// <summary>A program's own symbol as large as the program really has it, at most 256 px, or null: it has none.</summary>
    internal static byte[]? Symbol(string path) => ExeIconSize.Edge(path) is > 0 and var edge ? SizedIcon(path, Math.Clamp(edge, 16, 256)) : null;

    /// <summary>The colour of a quiet ground behind a symbol: the mean of what is painted in it, colourful parts count more than white, grey or
    /// black ones. Six hex digits, or null.</summary>
    internal static string? Ground(byte[] png)
    {
        try
        {
            using var input = new MemoryStream(png);
            using var bitmap = new System.Drawing.Bitmap(input);
            double red = 0, green = 0, blue = 0, all = 0;
            int stepX = Math.Max(1, bitmap.Width / 48), stepY = Math.Max(1, bitmap.Height / 48);
            for (var y = stepY / 2; y < bitmap.Height; y += stepY)
                for (var x = stepX / 2; x < bitmap.Width; x += stepX)
                {
                    var pixel = bitmap.GetPixel(x, y);
                    var weight = pixel.A / 255.0 * (.04 + (Math.Max(pixel.R, Math.Max(pixel.G, pixel.B)) - Math.Min(pixel.R, Math.Min(pixel.G, pixel.B))) / 255.0);
                    red += pixel.R * weight; green += pixel.G * weight; blue += pixel.B * weight; all += weight;
                }
            return all < .5 ? null : $"{(int)(red / all):x2}{(int)(green / all):x2}{(int)(blue / all):x2}";
        }
        catch (Exception ex) when (ex is ArgumentException or System.Runtime.InteropServices.ExternalException) { return null; }
    }
    private static byte[]? Icon(string path, uint sizes)
    {
        if (SHDefExtractIcon(path, 0, 0, out var large, out var small, sizes) != 0 || large == IntPtr.Zero) return null;
        try
        {
            using var icon = System.Drawing.Icon.FromHandle(large);
            using var bitmap = icon.ToBitmap();
            using var output = new MemoryStream();
            bitmap.Save(output, System.Drawing.Imaging.ImageFormat.Png);
            return output.ToArray();
        }
        catch (Exception ex) when (ex is ArgumentException or System.Runtime.InteropServices.ExternalException) { return null; }
        finally { DestroyIcon(large); if (small != IntPtr.Zero) DestroyIcon(small); }
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] private static extern int SHDefExtractIcon(string iconFile, int index, uint flags, out IntPtr large, out IntPtr small, uint sizes);
    [DllImport("user32.dll")] private static extern bool DestroyIcon(IntPtr icon);
}
