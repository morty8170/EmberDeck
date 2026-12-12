using System.Text.RegularExpressions;
using System.Windows;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>
/// Own backgrounds for the dashboard. Pictures and videos are copied into EmberDeck's data folder and served from
/// https://media.emberdeck.local/; a slideshow folder is served read-only from https://slides.emberdeck.local/;
/// Wallpaper Engine's Steam Workshop folder read-only from https://wallpaper.emberdeck.local/. Nothing else on the
/// disk is reachable from the interface.
/// </summary>
public sealed partial class BackgroundService
{
    public const string MediaHost = "media.emberdeck.local", SlidesHost = "slides.emberdeck.local", WallpaperHost = "wallpaper.emberdeck.local";
    private static readonly string[] ImageTypes = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".bmp"];
    private static readonly string[] VideoTypes = [".mp4", ".webm", ".m4v", ".mov"];
    private const long MaxImage = 40_000_000, MaxVideo = 600_000_000;
    private readonly string _mediaFolder = AppPaths.FilePath("backgrounds");
    private readonly string _configPath = AppPaths.FilePath("backgrounds.json");
    private CoreWebView2? _core;
    private string? _slides, _workshop;

    public BackgroundService()
    {
        try { if (File.Exists(_configPath)) _slides = JsonNode.Parse(File.ReadAllText(_configPath))?["slides"]?.GetValue<string>(); }
        catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException) { _slides = null; }
        _workshop = FindWorkshop();
    }

    /// <summary>Registers the three read-only hosts on the WebView. DenyCors: the dashboard shows their files via img/video
    /// src, but no other origin can read them with fetch/XHR (a web wallpaper cannot read slideshow pictures or media).</summary>
    public void Attach(CoreWebView2 core)
    {
        _core = core;
        Directory.CreateDirectory(_mediaFolder);
        core.SetVirtualHostNameToFolderMapping(MediaHost, _mediaFolder, CoreWebView2HostResourceAccessKind.DenyCors);
        if (_slides != null && Directory.Exists(_slides)) core.SetVirtualHostNameToFolderMapping(SlidesHost, _slides, CoreWebView2HostResourceAccessKind.DenyCors);
        if (_workshop != null) core.SetVirtualHostNameToFolderMapping(WallpaperHost, _workshop, CoreWebView2HostResourceAccessKind.DenyCors);
    }

    /// <summary>Lets the user choose a picture or video; it is copied into the data folder and its URL returned.</summary>
    public object? Pick(Window owner, string kind)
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
        source.CopyTo(target, true);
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
        File.WriteAllText(_configPath, new JsonObject { ["slides"] = folder }.ToJsonString());
        _core?.ClearVirtualHostNameToFolderMapping(SlidesHost);
        _core?.SetVirtualHostNameToFolderMapping(SlidesHost, folder, CoreWebView2HostResourceAccessKind.DenyCors);
        return new { type = "folder", seconds = 60, name = Path.GetFileName(folder) };
    }

    /// <summary>URLs of the slideshow pictures (top level of the folder, up to 500).</summary>
    public string[] Slides() => _slides == null || !Directory.Exists(_slides) ? []
        : Images(_slides).Take(500).Select(f => $"https://{SlidesHost}/{Uri.EscapeDataString(Path.GetFileName(f))}").ToArray();

    private static IEnumerable<string> Images(string folder) =>
        Directory.EnumerateFiles(folder).Where(f => ImageTypes.Contains(Path.GetExtension(f).ToLowerInvariant())).Order(StringComparer.OrdinalIgnoreCase);

    /// <summary>Removes copied pictures/videos that no profile setting or theme uses any more.</summary>
    public void Prune(string profileJson)
    {
        try
        {
            foreach (var file in Directory.EnumerateFiles(_mediaFolder))
                if (Unused(profileJson, Path.GetFileName(file), File.GetCreationTimeUtc(file), DateTime.UtcNow)) File.Delete(file);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("backgrounds-prune", ex); }
    }

    /// <summary>A copied file no profile setting or theme names any more. Files younger than 10 minutes stay: the
    /// interface may have picked one that is not saved in the profile yet.</summary>
    internal static bool Unused(string profileJson, string fileName, DateTime createdUtc, DateTime nowUtc) =>
        !profileJson.Contains(Uri.EscapeDataString(fileName), StringComparison.Ordinal) && createdUtc < nowUtc.AddMinutes(-10);

    // ---------- Wallpaper Engine ----------

    /// <summary>Steam Workshop folder of Wallpaper Engine (app 431960) in any Steam library, or null.</summary>
    private static string? FindWorkshop()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam");
            var steam = (key?.GetValue("SteamPath") as string)?.Replace('/', '\\');
            if (steam == null || !Directory.Exists(steam)) return null;
            var libraries = new List<string> { steam };
            var folders = Path.Combine(steam, "steamapps", "libraryfolders.vdf");
            if (File.Exists(folders)) libraries.AddRange(VdfPath().Matches(File.ReadAllText(folders)).Select(m => m.Groups[1].Value.Replace(@"\\", @"\")));
            return libraries.Select(l => Path.Combine(l, "steamapps", "workshop", "content", "431960")).FirstOrDefault(Directory.Exists);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or System.Security.SecurityException) { return null; }
    }

    /// <summary>Subscribed Wallpaper Engine items: title, kind, preview and the file EmberDeck can show.</summary>
    public object Wallpapers()
    {
        if (_workshop == null) return new { available = false, items = Array.Empty<object>() };
        var items = new List<object>();
        foreach (var folder in Directory.EnumerateDirectories(_workshop))
        {
            var id = Path.GetFileName(folder);
            var project = Path.Combine(folder, "project.json");
            if (!IdPattern().IsMatch(id) || !File.Exists(project)) continue;
            try
            {
                if (Item(id, JsonNode.Parse(File.ReadAllText(project)), relative => Inside(folder, relative)) is { } item) items.Add(item);
            }
            catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException or UnauthorizedAccessException) { }
        }
        return new { available = true, items };
    }

    /// <summary>One wallpaper from its project.json, or null when EmberDeck cannot show it. <paramref name="inside"/>
    /// tells whether a file the project names exists inside the wallpaper's own folder.</summary>
    internal static object? Item(string id, JsonNode? json, Func<string?, bool> inside)
    {
        var kind = json?["type"]?.GetValue<string>()?.ToLowerInvariant();
        if (kind is not ("video" or "web" or "scene")) return null;
        var file = json?["file"]?.GetValue<string>();
        var preview = json?["preview"]?.GetValue<string>();
        var previewUrl = inside(preview) ? Url(id, preview!) : null;
        // A scene can only be drawn by Wallpaper Engine itself; EmberDeck shows its (often animated) preview.
        var showUrl = kind == "scene" ? previewUrl : inside(file) ? Url(id, file!) : null;
        if (showUrl == null) return null;
        return new { id, kind, title = json?["title"]?.GetValue<string>() ?? id, preview = previewUrl, url = showUrl };
    }

    /// <summary>The file exists inside <paramref name="folder"/> (a name with ".." cannot leave it).</summary>
    internal static bool Inside(string folder, string? relative)
    {
        if (string.IsNullOrWhiteSpace(relative)) return false;
        var full = Path.GetFullPath(Path.Combine(folder, relative));
        return full.StartsWith(Path.GetFullPath(folder) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) && File.Exists(full);
    }
    private static string Url(string id, string relative) =>
        $"https://{WallpaperHost}/{id}/" + string.Join('/', relative.Replace('\\', '/').Split('/').Select(Uri.EscapeDataString));

    [GeneratedRegex(@"""path""\s+""([^""]+)""")] private static partial Regex VdfPath();
    [GeneratedRegex(@"^\d{1,20}$")] private static partial Regex IdPattern();
    [GeneratedRegex(@"[^\w\-]+")] private static partial Regex SafeName();
}
