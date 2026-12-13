using System.Text.RegularExpressions;
using System.Windows;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>
/// Own backgrounds for the dashboard. Pictures and videos are copied into EmberDeck's data folder and served from
/// https://media.emberdeck.local/; a slideshow folder is served read-only from https://slides.emberdeck.local/;
/// Wallpaper Engine's Steam Workshop folder read-only from https://wallpaper.emberdeck.local/ and its own projects
/// (projects\myprojects) read-only from https://myprojects.emberdeck.local/. Nothing else on the disk is reachable
/// from the interface.
/// </summary>
public sealed partial class BackgroundService
{
    public const string MediaHost = "media.emberdeck.local", SlidesHost = "slides.emberdeck.local", WallpaperHost = "wallpaper.emberdeck.local", ProjectsHost = "myprojects.emberdeck.local";
    /// <summary>Hosts a web wallpaper may be loaded from as a frame (both read-only folders of Wallpaper Engine).</summary>
    public static bool IsWallpaperFrame(string uri) =>
        uri.StartsWith("https://" + WallpaperHost + "/", StringComparison.Ordinal) || uri.StartsWith("https://" + ProjectsHost + "/", StringComparison.Ordinal);
    private static readonly string[] ImageTypes = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".bmp"];
    private static readonly string[] VideoTypes = [".mp4", ".webm", ".m4v", ".mov"];
    private const long MaxImage = 40_000_000, MaxVideo = 600_000_000;
    private readonly string _mediaFolder = AppPaths.FilePath("backgrounds");
    private readonly string _configPath = AppPaths.FilePath("backgrounds.json");
    private CoreWebView2? _core;
    private string? _slides, _workshop, _projects;

    public BackgroundService()
    {
        try { if (File.Exists(_configPath)) _slides = JsonNode.Parse(File.ReadAllText(_configPath))?["slides"]?.GetValue<string>(); }
        catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException) { _slides = null; }
        (_workshop, _projects) = FindWallpaperEngine();
    }

    /// <summary>The folder of the copied pictures and videos (media host), for the phone display's picture path.</summary>
    internal string MediaFolder => _mediaFolder;
    /// <summary>The chosen slideshow folder (slides host), null when none; for the phone display's picture path.</summary>
    internal string? SlidesFolder => _slides;

    /// <summary>Registers the read-only hosts on the WebView. DenyCors: the dashboard shows their files via img/video
    /// src, but no other origin can read them with fetch/XHR (a web wallpaper cannot read slideshow pictures or media).</summary>
    public void Attach(CoreWebView2 core)
    {
        _core = core;
        Directory.CreateDirectory(_mediaFolder);
        core.SetVirtualHostNameToFolderMapping(MediaHost, _mediaFolder, CoreWebView2HostResourceAccessKind.DenyCors);
        if (_slides != null && Directory.Exists(_slides)) core.SetVirtualHostNameToFolderMapping(SlidesHost, _slides, CoreWebView2HostResourceAccessKind.DenyCors);
        MapWallpaperEngine();
        // Media and slides only for the dashboard itself; a web wallpaper's page gets them refused (it could otherwise
        // probe file names and picture sizes with <img>). Wallpaper pages of both Wallpaper Engine folders come with a
        // CSP (below).
        core.AddWebResourceRequestedFilter($"https://{MediaHost}/*", CoreWebView2WebResourceContext.All);
        core.AddWebResourceRequestedFilter($"https://{SlidesHost}/*", CoreWebView2WebResourceContext.All);
        core.AddWebResourceRequestedFilter($"https://{WallpaperHost}/*", CoreWebView2WebResourceContext.Document);
        core.AddWebResourceRequestedFilter($"https://{ProjectsHost}/*", CoreWebView2WebResourceContext.Document);
        core.WebResourceRequested += OnRequest;
    }

    private void MapWallpaperEngine()
    {
        if (_core == null) return;
        if (_workshop != null) _core.SetVirtualHostNameToFolderMapping(WallpaperHost, _workshop, CoreWebView2HostResourceAccessKind.DenyCors);
        if (_projects != null) _core.SetVirtualHostNameToFolderMapping(ProjectsHost, _projects, CoreWebView2HostResourceAccessKind.DenyCors);
    }

    /// <summary>The wallpaper list for the background choice. Wallpaper Engine installed (or its library moved) after
    /// EmberDeck started is found here as well: the folders are looked for again while one is missing. Call on the UI
    /// thread (the WebView mapping); the disk work runs in the background.</summary>
    public async Task<object> WallpapersAsync()
    {
        if (_workshop == null || _projects == null)
        {
            var (workshop, projects) = await Task.Run(FindWallpaperEngine);
            if (workshop != _workshop || projects != _projects) { _workshop ??= workshop; _projects ??= projects; MapWallpaperEngine(); }
        }
        return await Task.Run(Wallpapers);
    }

    /// <summary>Web wallpapers may only talk to their own folder (no tracking, nothing from the internet or the LAN by
    /// fetch/XHR/WebSocket, pictures only their own); "Online-Zugriff erlauben" lifts it for one wallpaper.</summary>
    internal const string WallpaperCsp = "connect-src 'self'; img-src 'self' data: blob:";

    /// <summary>Whether a request for the media or slides host comes from the dashboard (its Referer); a wallpaper frame,
    /// or a request without Referer, gets nothing.</summary>
    internal static bool FromDashboard(string? referrer) => UiSecurity.IsDashboardReferrer(referrer);

    private void OnRequest(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        if (_core == null) return;
        try
        {
            var uri = new Uri(e.Request.Uri);
            if (uri.Host.Equals(MediaHost, StringComparison.OrdinalIgnoreCase) || uri.Host.Equals(SlidesHost, StringComparison.OrdinalIgnoreCase))
            {
                var referrer = e.Request.Headers.Contains("Referer") ? e.Request.Headers.GetHeader("Referer") : null;
                // From the dashboard the request goes on to the folder mapping unchanged (with range requests for videos).
                if (!FromDashboard(referrer)) e.Response = _core.Environment.CreateWebResourceResponse(null, 403, "Forbidden", "");
                return;
            }
            if (e.ResourceContext != CoreWebView2WebResourceContext.Document) return;
            // Workshop items (numeric folder = id) and own projects (free folder names, hashed id) get the same rule.
            var own = uri.Host.Equals(ProjectsHost, StringComparison.OrdinalIgnoreCase);
            var root = own ? _projects : uri.Host.Equals(WallpaperHost, StringComparison.OrdinalIgnoreCase) ? _workshop : null;
            if (root == null) return;
            var folder = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/').Split('/')[0]);
            if (OnlineAllowed(own ? ProjectId(folder) : folder)) return;
            var file = WallpaperFile(root, uri);
            e.Response = file == null
                ? _core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "")
                : _core.Environment.CreateWebResourceResponse(new MemoryStream(File.ReadAllBytes(file), writable: false), 200, "OK",
                    $"Content-Type: text/html; charset=utf-8\nContent-Security-Policy: {WallpaperCsp}\nX-Content-Type-Options: nosniff");
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or UriFormatException or IOException or UnauthorizedAccessException or System.Runtime.InteropServices.COMException) { Log.Error("background-serve", ex); }
    }

    /// <summary>The file a wallpaper page address points to, only inside the given Wallpaper Engine folder (null
    /// otherwise).</summary>
    internal static string? WallpaperFile(string root, Uri uri)
    {
        var relative = Uri.UnescapeDataString(uri.AbsolutePath).TrimStart('/');
        return Inside(root, relative) ? Path.GetFullPath(Path.Combine(root, relative)) : null;
    }

    // ---------- per-wallpaper opt-out of the network rule ----------
    private readonly string _onlinePath = AppPaths.FilePath("wallpaper-online.json");
    private HashSet<string>? _online;
    private HashSet<string> Online
    {
        get
        {
            if (_online != null) return _online;
            try { _online = File.Exists(_onlinePath) ? new HashSet<string>(JsonSerializer.Deserialize<string[]>(File.ReadAllText(_onlinePath)) ?? [], StringComparer.Ordinal) : []; }
            catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException) { _online = []; }
            _online.RemoveWhere(id => !WallpaperId(id));
            return _online;
        }
    }
    internal bool OnlineAllowed(string id) => Online.Contains(id);
    /// <summary>A Workshop id (digits) or the id of an own project ("p-" and 16 hex digits, see <see cref="ProjectId"/>).</summary>
    internal static bool WallpaperId(string id) => IdPattern().IsMatch(id) || ProjectIdPattern().IsMatch(id);

    /// <summary>"Online-Zugriff erlauben" for one web wallpaper (weather, news …): its page then loads without the CSP.</summary>
    public object SetOnline(JsonNode args)
    {
        var id = args["id"]?.GetValue<string>() ?? "";
        if (!WallpaperId(id)) throw new InvalidDataException("Ungültiges Wallpaper.");
        if (args["allowed"]?.GetValue<bool>() == true) Online.Add(id); else Online.Remove(id);
        AtomicFile.WriteAllText(_onlinePath, JsonSerializer.Serialize(Online.Order(StringComparer.Ordinal).ToArray()));
        return new { id, online = Online.Contains(id) };
    }

    /// <summary>Lets the user choose a picture or video; it is copied into the data folder and its URL returned.</summary>
    public async Task<object?> PickAsync(Window owner, string kind)
    {
        var video = kind == "video";
        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Title = video ? Loc.T("Video als Hintergrund wählen", "Choose video as background") : Loc.T("Bild als Hintergrund wählen", "Choose picture as background"),
            Filter = video ? "Videos|*.mp4;*.webm;*.m4v;*.mov" : Loc.T("Bilder", "Pictures") + "|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.avif;*.bmp",
        };
        if (dialog.ShowDialog(owner) != true) return null;
        var source = new FileInfo(dialog.FileName);
        var extension = source.Extension.ToLowerInvariant();
        if (!(video ? VideoTypes : ImageTypes).Contains(extension)) throw new InvalidDataException("Dieses Dateiformat wird nicht unterstützt.");
        if (source.Length > (video ? MaxVideo : MaxImage)) throw new InvalidDataException(video ? "Videos dürfen höchstens 600 MB groß sein." : "Bilder dürfen höchstens 40 MB groß sein.");
        Directory.CreateDirectory(_mediaFolder);
        var name = $"{DateTime.Now:yyyyMMdd-HHmmss}-{SafeName().Replace(Path.GetFileNameWithoutExtension(source.Name), "_")}";
        if (name.Length > 80) name = name[..80];
        var target = Path.Combine(_mediaFolder, name + extension);
        // Off the UI thread: a video may be up to 600 MB, the window stays responsive meanwhile.
        await Task.Run(() => source.CopyTo(target, true));
        return new { type = video ? "video" : "image", url = $"https://{MediaHost}/{Uri.EscapeDataString(name + extension)}", name = Path.GetFileNameWithoutExtension(source.Name) };
    }

    /// <summary>Lets the user choose a folder of pictures for the slideshow.</summary>
    public object? PickFolder(Window owner)
    {
        var dialog = new Microsoft.Win32.OpenFolderDialog { Title = Loc.T("Ordner mit Bildern für die Diashow", "Folder with pictures for the slideshow") };
        if (dialog.ShowDialog(owner) != true) return null;
        var folder = dialog.FolderName;
        if (!Images(folder).Any()) throw new InvalidDataException("In diesem Ordner liegen keine Bilder.");
        _slides = folder;
        AtomicFile.WriteAllText(_configPath, new JsonObject { ["slides"] = folder }.ToJsonString());
        _core?.ClearVirtualHostNameToFolderMapping(SlidesHost);
        _core?.SetVirtualHostNameToFolderMapping(SlidesHost, folder, CoreWebView2HostResourceAccessKind.DenyCors);
        return new { type = "folder", seconds = 60, name = Path.GetFileName(folder) };
    }

    /// <summary>URLs of the slideshow pictures (top level of the folder, up to 500).</summary>
    public string[] Slides() => _slides == null || !Directory.Exists(_slides) ? []
        : Images(_slides).Take(500).Select(f => $"https://{SlidesHost}/{Uri.EscapeDataString(Path.GetFileName(f))}").ToArray();

    private static IEnumerable<string> Images(string folder) =>
        Directory.EnumerateFiles(folder).Where(f => ImageTypes.Contains(Path.GetExtension(f).ToLowerInvariant())).Order(StringComparer.OrdinalIgnoreCase);

    /// <summary>Removes copied pictures/videos that no saved profile state (any profile, backup, kept unreadable
    /// profile) uses any more and that are older than the grace period.</summary>
    public void Prune(ProfileReferences.Saved saved) => PruneFolder(_mediaFolder, saved, DateTime.UtcNow);

    internal static void PruneFolder(string folder, ProfileReferences.Saved saved, DateTime utcNow)
    {
        try
        {
            if (!Directory.Exists(folder)) return;
            foreach (var file in Directory.EnumerateFiles(folder).ToList())
                if (Unused(saved, Path.GetFileName(file), File.GetCreationTimeUtc(file), utcNow)) File.Delete(file);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("backgrounds-prune", ex); }
    }

    /// <summary>A copied file no saved profile state names any more. Files younger than the grace period stay: the
    /// interface may have picked one that is not saved in a profile yet.</summary>
    internal static bool Unused(ProfileReferences.Saved saved, string fileName, DateTime createdUtc, DateTime nowUtc) =>
        !saved.Uses(Uri.EscapeDataString(fileName)) && createdUtc < nowUtc - ProfileReferences.Grace;

    // ---------- Wallpaper Engine ----------

    /// <summary>Wallpaper Engine (app 431960) in any Steam library: its Steam Workshop folder (subscribed items) and its
    /// own projects folder (wallpapers made or imported in Wallpaper Engine), each null when missing.</summary>
    private static (string? Workshop, string? Projects) FindWallpaperEngine()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam");
            var steam = (key?.GetValue("SteamPath") as string)?.Replace('/', '\\');
            if (steam == null || !Directory.Exists(steam)) return (null, null);
            var libraries = new List<string> { steam };
            var folders = Path.Combine(steam, "steamapps", "libraryfolders.vdf");
            if (File.Exists(folders)) libraries.AddRange(VdfPath().Matches(File.ReadAllText(folders)).Select(m => m.Groups[1].Value.Replace(@"\\", @"\")));
            return (libraries.Select(l => Path.Combine(l, "steamapps", "workshop", "content", "431960")).FirstOrDefault(Directory.Exists),
                libraries.Select(l => Path.Combine(l, "steamapps", "common", "wallpaper_engine", "projects", "myprojects")).FirstOrDefault(Directory.Exists));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or System.Security.SecurityException) { return (null, null); }
    }

    /// <summary>Wallpaper Engine items EmberDeck can show: subscribed Workshop items and own projects (title, kind,
    /// preview, file).</summary>
    public object Wallpapers()
    {
        if (_workshop == null && _projects == null) return new { available = false, items = Array.Empty<object>() };
        var items = new List<object>();
        if (_workshop != null) items.AddRange(Scan(_workshop, WallpaperHost, own: false, OnlineAllowed));
        if (_projects != null) items.AddRange(Scan(_projects, ProjectsHost, own: true, OnlineAllowed));
        return new { available = true, items };
    }

    /// <summary>One Wallpaper Engine folder. Workshop items are named by their numeric id; own projects have free folder
    /// names, so their id is "p-" plus a hash of the name, and the name only appears escaped in the address.</summary>
    internal static List<object> Scan(string root, string host, bool own, Func<string, bool>? online = null)
    {
        var items = new List<object>();
        try
        {
            foreach (var folder in Directory.EnumerateDirectories(root).Take(2000))
            {
                var name = Path.GetFileName(folder);
                var project = Path.Combine(folder, "project.json");
                if ((own ? name.Length is 0 or > 120 : !IdPattern().IsMatch(name)) || !File.Exists(project)) continue;
                var id = own ? ProjectId(name) : name;
                try
                {
                    if (Item(id, JsonNode.Parse(File.ReadAllText(project)), relative => Inside(folder, relative), online?.Invoke(id) ?? false, host, name, own) is { } item) items.Add(item);
                }
                // A damaged or locked project is left out of the list; the others still appear.
                catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException or UnauthorizedAccessException) { Log.Swallow("wallpaper-project", ex); }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("wallpapers", ex); }
        return items;
    }

    /// <summary>One wallpaper from its project.json, or null when EmberDeck cannot show it. <paramref name="inside"/>
    /// tells whether a file the project names exists inside the wallpaper's own folder; <paramref name="online"/> whether
    /// this web wallpaper may reach the internet; <paramref name="folder"/> is the folder name in the address (the id for
    /// Workshop items).</summary>
    internal static object? Item(string id, JsonNode? json, Func<string?, bool> inside, bool online = false, string host = WallpaperHost, string? folder = null, bool own = false)
    {
        folder ??= id;
        var kind = json?["type"]?.GetValue<string>()?.ToLowerInvariant();
        if (kind is not ("video" or "web" or "scene")) return null;
        var file = json?["file"]?.GetValue<string>();
        var preview = json?["preview"]?.GetValue<string>();
        var previewUrl = inside(preview) ? Url(host, folder, preview!) : null;
        // A scene can only be drawn by Wallpaper Engine itself; EmberDeck shows its (often animated) preview.
        var showUrl = kind == "scene" ? previewUrl : inside(file) ? Url(host, folder, file!) : null;
        if (showUrl == null) return null;
        return new { id, kind, title = json?["title"]?.GetValue<string>() ?? folder, preview = previewUrl, url = showUrl, online, own };
    }

    internal static string ProjectId(string folderName) =>
        "p-" + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(folderName.ToLowerInvariant())))[..16].ToLowerInvariant();

    /// <summary>The file exists inside <paramref name="folder"/> (a name with ".." cannot leave it).</summary>
    internal static bool Inside(string folder, string? relative)
    {
        if (string.IsNullOrWhiteSpace(relative)) return false;
        var full = Path.GetFullPath(Path.Combine(folder, relative));
        return full.StartsWith(Path.GetFullPath(folder) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) && File.Exists(full);
    }
    private static string Url(string host, string folder, string relative) =>
        $"https://{host}/{Uri.EscapeDataString(folder)}/" + string.Join('/', relative.Replace('\\', '/').Split('/').Select(Uri.EscapeDataString));

    [GeneratedRegex(@"""path""\s+""([^""]+)""")] private static partial Regex VdfPath();
    [GeneratedRegex(@"^\d{1,20}$")] private static partial Regex IdPattern();
    [GeneratedRegex(@"^p-[0-9a-f]{16}$")] private static partial Regex ProjectIdPattern();
    [GeneratedRegex(@"[^\w\-]+")] private static partial Regex SafeName();
}
