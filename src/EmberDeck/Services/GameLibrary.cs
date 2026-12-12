using System.Net.Http;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Windows.Media.Imaging;

namespace EmberDeck.Services;

// Installed-game library for the Gaming widget: list, square cover art and launching.
// Cover order: SteamGridDB square grid (own key) -> official Steam cover -> the game's own EXE icon.
public sealed partial class GameService
{
    // Steam tools that are installed like games but are not games.
    private static readonly HashSet<string> NotGames = ["steam:228980", "steam:431960", "steam:1070560", "steam:1391110", "steam:1628350", "steam:1493710", "steam:250820"];
    private readonly SemaphoreSlim _coverGate = new(3, 3);

    private GameEntry[] Installed()
    {
        if (DateTimeOffset.UtcNow - _refreshed > TimeSpan.FromMinutes(1) || _games.Length == 0)
        {
            _refreshed = DateTimeOffset.UtcNow;
            _games = ReadAll();
        }
        return _games;
    }

    /// <summary>Reads all libraries again now (the "Neu einlesen" button), not only after a minute. Artwork that was not
    /// found is looked for again as well.</summary>
    public object Refresh() { _refreshed = default; ForgetMissingArtwork(); return Library(); }

    // ---------- Negative cache for artwork: a game without cover or hero is not asked for again on every start ----------
    /// <summary>How long "no artwork found" is remembered. Only a definite miss (every source answered without a picture)
    /// is remembered; a network error is not, so a short outage never hides covers.</summary>
    internal static readonly TimeSpan ArtworkMissingFor = TimeSpan.FromHours(24);
    internal static bool StillMissing(DateTime markedUtc, DateTime nowUtc) => nowUtc >= markedUtc && nowUtc - markedUtc < ArtworkMissingFor;
    private static string ArtworkFolder => Path.Combine(AppPaths.Root, "artwork");
    private bool RecentlyMissing(string key)
    {
        var marker = CacheBase(key) + ".none";
        return File.Exists(marker) && StillMissing(File.GetLastWriteTimeUtc(marker), DateTime.UtcNow);
    }
    private void MarkMissing(string key)
    {
        try { Directory.CreateDirectory(_cache); File.WriteAllText(CacheBase(key) + ".none", ""); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("game-artwork-marker", ex); }
    }
    /// <summary>Forgets every "no artwork" marker ("Neu einlesen", a new SteamGridDB key).</summary>
    internal static void ForgetMissingArtwork()
    {
        try { if (Directory.Exists(ArtworkFolder)) foreach (var marker in Directory.EnumerateFiles(ArtworkFolder, "*.none")) File.Delete(marker); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("game-artwork-marker", ex); }
    }

    public object Library() => Installed()
        .Where(g => !NotGames.Contains(g.Id) && Directory.Exists(g.InstallPath))
        .GroupBy(g => g.Id, StringComparer.OrdinalIgnoreCase).Select(g => g.First())
        .GroupBy(g => g.Title.Trim(), StringComparer.OrdinalIgnoreCase).Select(g => g.First())
        .OrderByDescending(g => g.LastPlayed).ThenBy(g => g.Title, StringComparer.CurrentCultureIgnoreCase)
        .Select(g => new { id = g.Id, title = g.Title, source = SourceName(g.Source), lastPlayed = g.LastPlayed > 0 ? g.LastPlayed : (long?)null, manual = g.Source == "Manuell" })
        .ToArray();

    private static string SourceName(string source) => source.ToLowerInvariant() switch
    {
        "steam" => "Steam", "epic" or "epic games" => "Epic Games", "ea" or "origin" => "EA app", "gog" => "GOG",
        "ubisoft" or "uplay" => "Ubisoft Connect", "battlenet" or "battle.net" => "Battle.net", "xbox" or "microsoft" => "Xbox",
        _ => source,
    };

    public void Launch(string id)
    {
        var game = Installed().FirstOrDefault(g => g.Id == id) ?? throw new InvalidOperationException("Spiel nicht gefunden.");
        // For a few minutes the detection prefers this game (its process may appear only after a launcher).
        _launched = (id, DateTimeOffset.UtcNow); _scannedGames = default;
        string target;
        if (id.StartsWith("steam:", StringComparison.Ordinal)) target = "steam://rungameid/" + id[6..];
        else if (id.StartsWith("epic:", StringComparison.Ordinal)) target = game.LaunchUri ?? EpicLibrary.LaunchUri(null, null, id[5..]);
        else if (id.StartsWith("ubisoft:", StringComparison.Ordinal) && id[8..].All(char.IsAsciiDigit)) target = $"uplay://launch/{id[8..]}/0";
        else
        {
            target = MainExecutable(game) ?? throw new InvalidOperationException("Keine startbare Datei gefunden.");
            // No launcher protocol and no known program (EA app, Battle.net, games found by Windows): the file is a guess
            // (the largest EXE near the install folder) and could be a benchmark or a launcher. Asked once per game and file.
            if (IsGuessed(game) && !_launchConfirmations.Confirmed(id, target))
            {
                if (System.Windows.MessageBox.Show(Loc.T($"EmberDeck kennt für „{game.Title}“ keinen offiziellen Start und hat diese Datei gefunden:\n\n{target}\n\nDamit starten? Die Antwort wird gemerkt.",
                        $"EmberDeck knows no official way to start \"{game.Title}\" and found this file:\n\n{target}\n\nStart with it? The answer is remembered."),
                        Loc.T("Spiel starten", "Start game"), System.Windows.MessageBoxButton.OKCancel, System.Windows.MessageBoxImage.Question, System.Windows.MessageBoxResult.Cancel) != System.Windows.MessageBoxResult.OK)
                    throw new OperationCanceledException("Start abgebrochen.");
                _launchConfirmations.Remember(id, target);
            }
        }
        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(target) { UseShellExecute = true, WorkingDirectory = Directory.Exists(game.InstallPath) ? game.InstallPath : "" });
    }

    /// <summary>Square cover as data URI (cached on disk, max 360 px), or null if nothing is available.</summary>
    public async Task<string?> CoverAsync(string id)
    {
        var game = Installed().FirstOrDefault(g => g.Id == id);
        if (game == null) return null;
        var file = CacheBase("cover:" + id) + ".jpg";
        if (File.Exists(file)) return "data:image/jpeg;base64," + Convert.ToBase64String(await File.ReadAllBytesAsync(file));
        var icon = CacheBase("icon:" + id) + ".png";
        if (File.Exists(icon) && DateTimeOffset.UtcNow - File.GetLastWriteTimeUtc(icon) < TimeSpan.FromDays(1) && !CredentialStore.HasOwn("steamgriddb-key"))
            return "data:image/png;base64," + Convert.ToBase64String(await File.ReadAllBytesAsync(icon));
        if (RecentlyMissing("cover:" + id)) return null;
        await _coverGate.WaitAsync();
        try
        {
            var bytes = await DownloadCoverAsync(game);
            if (bytes != null && Thumbnail(bytes, 360) is { } jpeg)
            {
                Directory.CreateDirectory(_cache);
                await File.WriteAllBytesAsync(file, jpeg);
                return "data:image/jpeg;base64," + Convert.ToBase64String(jpeg);
            }
            if (MainExecutable(game) is { } exe && ExeIcon(exe) is { } png)
            {
                Directory.CreateDirectory(_cache);
                await File.WriteAllBytesAsync(icon, png);
                return "data:image/png;base64," + Convert.ToBase64String(png);
            }
            MarkMissing("cover:" + id);
            return null;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or UnauthorizedAccessException or InvalidOperationException or NotSupportedException)
        { Log.Error("game-cover", ex); return null; }
        finally { _coverGate.Release(); }
    }

    /// <summary>Wide artwork for the Gaming page (cached on disk, 720 px high), or null.
    /// Order: SteamGridDB hero (own key) -> Steam library hero -> Steam header.</summary>
    public async Task<string?> HeroAsync(string id)
    {
        var game = Installed().FirstOrDefault(g => g.Id == id);
        if (game == null) return null;
        var file = CacheBase("hero:" + id) + ".jpg";
        if (File.Exists(file)) return "data:image/jpeg;base64," + Convert.ToBase64String(await File.ReadAllBytesAsync(file));
        if (RecentlyMissing("hero:" + id)) return null;
        await _coverGate.WaitAsync();
        try
        {
            var steamId = id.StartsWith("steam:", StringComparison.Ordinal) ? id[6..] : null;
            var urls = new List<string>();
            if (CredentialStore.Read("steamgriddb-key") is { } key)
            {
                var path = steamId != null ? $"heroes/steam/{steamId}" : null;
                if (path == null && (await GridAsync(key, "search/autocomplete/" + Uri.EscapeDataString(game.Title)))?["data"]?.AsArray().FirstOrDefault()?["id"]?.ToString() is { } gridId)
                    path = "heroes/game/" + gridId;
                if (path != null)
                    foreach (var image in (await GridAsync(key, path))?["data"]?.AsArray().Take(2) ?? [])
                        if (image?["url"]?.GetValue<string>() is { } url) urls.Add(url);
            }
            if (steamId != null)
            {
                urls.Add($"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/library_hero.jpg");
                urls.Add($"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/header.jpg");
            }
            foreach (var url in urls)
            {
                if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps) continue;
                using var response = await _http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead);
                if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > 12_000_000) continue;
                if (response.Content.Headers.ContentType?.MediaType is not ("image/jpeg" or "image/png" or "image/webp")) continue;
                var bytes = await response.Content.ReadAsByteArrayAsync();
                if (bytes.Length is 0 or > 12_000_000 || Thumbnail(bytes, 720) is not { } jpeg) continue;
                Directory.CreateDirectory(_cache);
                await File.WriteAllBytesAsync(file, jpeg);
                return "data:image/jpeg;base64," + Convert.ToBase64String(jpeg);
            }
            MarkMissing("hero:" + id);
            return null;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or UnauthorizedAccessException or InvalidOperationException or NotSupportedException)
        { Log.Error("game-hero", ex); return null; }
        finally { _coverGate.Release(); }
    }

    private async Task<byte[]?> DownloadCoverAsync(GameEntry game)
    {
        var steamId = game.Id.StartsWith("steam:", StringComparison.Ordinal) ? game.Id[6..] : null;
        var urls = new List<string>();
        if (CredentialStore.Read("steamgriddb-key") is { } key)
        {
            var path = steamId != null ? $"grids/steam/{steamId}" : null;
            if (path == null)
            {
                var search = await GridAsync(key, "search/autocomplete/" + Uri.EscapeDataString(game.Title));
                if (search?["data"]?.AsArray().FirstOrDefault()?["id"]?.ToString() is { } gridId) path = "grids/game/" + gridId;
            }
            if (path != null)
                foreach (var dimensions in new[] { "512x512,1024x1024", "600x900,342x482,660x930" })
                {
                    var data = (await GridAsync(key, path + "?dimensions=" + dimensions))?["data"]?.AsArray();
                    foreach (var image in data?.Take(2) ?? [])
                        if (image?["url"]?.GetValue<string>() is { } url) urls.Add(url);
                    if (urls.Count > 0) break;
                }
        }
        if (steamId != null)
        {
            urls.Add($"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/library_600x900_2x.jpg");
            urls.Add($"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/library_600x900.jpg");
            urls.Add($"https://cdn.cloudflare.steamstatic.com/steam/apps/{steamId}/header.jpg");
        }
        foreach (var url in urls)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps) continue;
            using var response = await _http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead);
            if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength > 8_000_000) continue;
            if (response.Content.Headers.ContentType?.MediaType is not ("image/jpeg" or "image/png" or "image/webp")) continue;
            var bytes = await response.Content.ReadAsByteArrayAsync();
            if (bytes.Length is > 0 and < 8_000_000) return bytes;
        }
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
        catch (Exception ex) when (ex is JsonException or ArgumentException) { }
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

    /// <summary>Largest available icon (up to 256 px) of an executable as PNG.</summary>
    internal static byte[]? ExeIcon(string path, int size = 256)
    {
        if (SHDefExtractIcon(path, 0, 0, out var large, out var small, ((uint)size << 16) | 16) != 0 || large == IntPtr.Zero) return null;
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
