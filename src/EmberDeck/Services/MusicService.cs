using System.Diagnostics;

namespace EmberDeck.Services;

/// <summary>
/// Music apps on this PC (desktop and Store), the last track that played, and "resume": when nothing is
/// running, the app of the last track is started minimised and told to play once its media session appears.
/// </summary>
public sealed class MusicService(CoverStore? covers = null, string? lastPath = null)
{
    private readonly CoverStore _covers = covers ?? new CoverStore();
    private sealed record MusicApp(string Id, string Name, string[] Exes, string? StoreApp, string SessionMatch, string Arguments = "");
    private static string Local(string path) => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), path);
    private static string Roaming(string path) => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), path);
    private static string Programs(string path) => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), path);
    private static string Programs86(string path) => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), path);
    private static readonly MusicApp[] Catalog =
    [
        new("spotify", "Spotify", [Roaming(@"Spotify\Spotify.exe")], "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "Spotify", "--minimized"),
        new("applemusic", "Apple Music", [], "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", "AppleMusic"),
        new("itunes", "iTunes", [Programs(@"iTunes\iTunes.exe")], null, "iTunes"),
        new("amazonmusic", "Amazon Music", [Local(@"Amazon Music\Amazon Music.exe")], null, "Amazon Music"),
        new("tidal", "TIDAL", [Local(@"TIDAL\TIDAL.exe")], null, "TIDAL"),
        new("deezer", "Deezer", [Local(@"Programs\deezer-desktop\Deezer.exe")], "Deezer.62021768415AF_q7m17pa7q8kj0!Deezer.Music", "Deezer"),
        new("foobar2000", "foobar2000", [Programs(@"foobar2000\foobar2000.exe"), Programs86(@"foobar2000\foobar2000.exe")], null, "foobar2000"),
        new("musicbee", "MusicBee", [Programs86(@"MusicBee\MusicBee.exe"), Programs(@"MusicBee\MusicBee.exe")], null, "MusicBee"),
        new("aimp", "AIMP", [Programs(@"AIMP\AIMP.exe"), Programs86(@"AIMP\AIMP.exe")], null, "AIMP"),
        new("vlc", "VLC", [Programs(@"VideoLAN\VLC\vlc.exe"), Programs86(@"VideoLAN\VLC\vlc.exe")], null, "vlc"),
        new("mediaplayer", "Medienwiedergabe", [], "Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", "ZuneMusic"),
    ];
    private readonly string _lastPath = lastPath ?? AppPaths.FilePath("media-last.json");
    /// <summary>The catalogue name of the app behind a media session ("Apple Music", "Amazon Music" …), or null.</summary>
    public static string? AppName(string? source) => string.IsNullOrEmpty(source) ? null : Catalog.FirstOrDefault(a => source.Contains(a.SessionMatch, StringComparison.OrdinalIgnoreCase))?.Name;
    /// <summary>More programs for music, which EmberDeck neither starts nor lists; by what their media sessions are called.</summary>
    private static readonly string[] MoreMusic = ["Qobuz", "Plexamp", "Winamp", "YouTube Music", "youtube-music", "music.youtube.com"];
    /// <summary>Whether a player is a program for music: while it plays it is shown before a video or a stream in the browser
    /// (<see cref="PlayerChoice"/>). Those that play films as well count only as long as it is none (<paramref name="video"/>).</summary>
    public static bool PlaysMusic(string source, bool video) => AppFor(source) is { } app ? !video || app.Id is not ("vlc" or "mediaplayer")
        : MoreMusic.Any(name => source.Contains(name, StringComparison.OrdinalIgnoreCase));
    /// <summary>What the processes of the music app behind a media session may be called; none for any other source.</summary>
    internal static IEnumerable<string> ProcessesOf(string source) => AppFor(source) is not { } app ? [] : app.Exes.Select(exe => Path.GetFileNameWithoutExtension(exe)!).Append(app.SessionMatch).Distinct(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, string?> _icons = [];
    private JsonNode? _last;
    private string? _lastKey;
    private bool _loaded;

    /// <summary>The file keeps the cover as data URI; in memory and towards the dashboard it is a cover-store address.</summary>
    private void Load()
    {
        if (_loaded) return;
        _loaded = true;
        try { if (File.Exists(_lastPath)) _last = JsonNode.Parse(File.ReadAllText(_lastPath)); }
        catch (Exception ex) when (ex is IOException or JsonException) { _last = null; }
        if (_last is JsonObject last && last["cover"]?.GetValue<string>() is { } saved) last["cover"] = _covers.AddDataUri(saved);
        _lastKey = Key(_last);
    }

    /// <summary>The last track that played (title, artist, album, cover address, source app, app id), or null.</summary>
    public JsonNode? Last { get { Load(); return _last?.DeepClone(); } }

    private static string? Key(JsonNode? media) => media == null ? null : $"{media["source"]}|{media["title"]}|{media["artist"]}";

    /// <summary>How often "media-last.json" was written (for tests).</summary>
    internal int Writes { get; private set; }
    /// <summary>Remembers a playing track; written to disk only when the track changes.</summary>
    public void Remember(JsonNode media)
    {
        Load();
        if (!Worth(media, _lastKey, _last?["cover"] != null)) return;
        var title = media["title"]!.GetValue<string>();
        var key = Key(media);
        var source = media["source"]?.GetValue<string>() ?? "";
        var app = AppFor(source);
        _last = JsonOptions.Node(new { title, artist = media["artist"]?.GetValue<string>(), album = media["album"]?.GetValue<string>(), cover = media["cover"]?.GetValue<string>(), source, app = app?.Id, appName = app?.Name, at = DateTimeOffset.UtcNow });
        _lastKey = key;
        var saved = _last.DeepClone();
        saved["cover"] = _covers.DataUri(_last["cover"]?.GetValue<string>());
        try { AtomicFile.WriteAllText(_lastPath, saved.ToJsonString()); Writes++; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("media-last", ex); }
    }

    /// <summary>A track worth remembering: something plays with a title, and it is a different track than the last one
    /// (or the same one whose cover arrived since: none before, one now). A track without any cover was rewritten on
    /// every update before (every 2 s).</summary>
    internal static bool Worth(JsonNode media, string? lastKey, bool lastHasCover)
    {
        if (media["available"]?.GetValue<bool>() != true || media["playing"]?.GetValue<bool>() != true) return false;
        if (string.IsNullOrWhiteSpace(media["title"]?.GetValue<string>())) return false;
        return Key(media) != lastKey || (!lastHasCover && media["cover"] != null);
    }

    /// <summary>The music app behind a Windows media session (its app id or process name), or null for other sources
    /// such as a browser.</summary>
    private static MusicApp? AppFor(string source) => Catalog.FirstOrDefault(a => source.Contains(a.SessionMatch, StringComparison.OrdinalIgnoreCase));
    internal static string? AppIdFor(string source) => AppFor(source)?.Id;

    private static bool Installed(MusicApp app, out string? exe)
    {
        exe = app.Exes.FirstOrDefault(File.Exists);
        return exe != null || (app.StoreApp != null && Directory.Exists(Local(@"Packages\" + app.StoreApp.Split('!')[0])));
    }

    /// <summary>Installed music apps with icon (data URI) and whether they run.</summary>
    public object Apps() => Catalog.Select(app => Installed(app, out var exe) ? new
    {
        id = app.Id, name = app.Name,
        icon = exe == null ? StoreIcon(app.StoreApp) : Icon(exe),
        running = exe != null ? Process.GetProcessesByName(Path.GetFileNameWithoutExtension(exe)).Any(p => { using (p) return true; }) : false,
    } : null).Where(a => a != null).ToArray();

    private string? Icon(string exe)
    {
        if (_icons.TryGetValue(exe, out var cached)) return cached;
        var png = GameService.SizedIcon(exe, 96);
        return _icons[exe] = png == null ? null : "data:image/png;base64," + Convert.ToBase64String(png);
    }

    /// <summary>The picture of a Store app from the start menu; without one the card shows its first letter.</summary>
    private string? StoreIcon(string? app)
    {
        if (app == null) return null;
        if (_icons.TryGetValue(app, out var cached)) return cached;
        byte[]? png;
        try { png = Task.Run(() => Steps.InstalledPrograms.IconAsync(app)).GetAwaiter().GetResult(); }
        catch (Exception ex) when (Steps.ProgramList.Expected(ex)) { Log.Swallow("music-icon", ex); png = null; }
        return _icons[app] = png is { Length: > 0 and < 200_000 } ? "data:image/png;base64," + Convert.ToBase64String(png) : null;
    }

    /// <summary>Starts a music app (desktop apps minimised where they support it).</summary>
    public bool Launch(string id)
    {
        var app = Catalog.FirstOrDefault(a => a.Id == id) ?? throw new InvalidOperationException("Unbekannte Musik-App.");
        if (!Installed(app, out var exe)) throw new InvalidOperationException($"{app.Name} ist nicht installiert.");
        if (exe != null) Process.Start(new ProcessStartInfo(exe, app.Arguments) { UseShellExecute = true, WindowStyle = ProcessWindowStyle.Minimized });
        else Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), @"shell:AppsFolder\" + app.StoreApp) { UseShellExecute = true });
        return true;
    }

    /// <summary>Play: a running session plays on; otherwise the last track's app is started and told to play.</summary>
    public async Task<bool> ResumeAsync(MediaService media)
    {
        Load();
        if (await media.PlayAsync(null)) return true;
        var appId = _last?["app"]?.GetValue<string>() ?? Catalog.FirstOrDefault(a => Installed(a, out _))?.Id;
        var app = Catalog.FirstOrDefault(a => a.Id == appId) ?? throw new InvalidOperationException("Keine Musik-App gefunden.");
        if (!await media.HasSessionAsync(app.SessionMatch)) Launch(app.Id);
        // The app needs a moment until Windows lists its media session; then it can be told to play.
        for (var i = 0; i < 40; i++)
        {
            await Task.Delay(500);
            if (await media.PlayAsync(app.SessionMatch)) return true;
        }
        throw new InvalidOperationException($"{app.Name} wurde gestartet, hat die Wiedergabe aber nicht übernommen.");
    }
}
