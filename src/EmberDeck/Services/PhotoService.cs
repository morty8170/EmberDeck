using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using EmberDeck.Services.Remote;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>
/// Picture frame widgets: the person picks a folder or some pictures; EmberDeck remembers only their paths under a
/// random id (photos.json in the data folder) and serves the pictures read-only from https://photos.emberdeck.local/
/// &lt;id&gt;/&lt;path&gt;. Nothing outside a chosen folder or the chosen files is reachable, and only the dashboard
/// itself (referrer https://emberdeck.local/) gets pictures; large pictures are scaled down before they are sent. The folder
/// may be the one phones send into, so Windows reads a picture only as <see cref="RemoteUploadPreview.ForWindows"/> lets it.
/// </summary>
public sealed class PhotoService
{
    public const string Host = "photos.emberdeck.local";
    internal static readonly string[] ImageTypes = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif"];
    private const long MaxFile = 60_000_000, SendAsIs = 6_000_000;
    private const int MaxPictures = 5000, MaxEdge = 2560;
    /// <summary>Plain text beside a PNG that may hold its date; what picture programs write there has a few kilobytes.</summary>
    private const int MaxTexts = 1 << 18;
    /// <summary>Pictures Windows does not get to read (<see cref="Encode"/>), with their file's size and time then.</summary>
    private static readonly ConcurrentDictionary<string, (long Length, DateTime Written)> Refused = new(StringComparer.OrdinalIgnoreCase);
    private readonly string _path;
    private readonly object _gate = new();
    private Dictionary<string, Source> _sources;
    private CoreWebView2? _core;

    /// <summary>A folder (top level and up to two levels of sub-folders) or a list of single files.</summary>
    public sealed record Source(string? Folder, string[]? Files, string Name, DateTimeOffset Added);

    private readonly Func<string?, Capture.ShotPlaces> _places;
    /// <summary>The person's own folder for screenshots, if there is one: a frame that shows a folder above it leaves them out on
    /// the PC as well. Devices get no screenshot without this, too (<see cref="Capture.CaptureFiles.StaysOnThePc"/>).</summary>
    internal Func<string?> ShotFolder { get; set; } = () => null;

    /// <summary>Where screenshots lie right now; the slideshow of a device asks as well.</summary>
    internal Capture.ShotPlaces Shots() => _places(ShotFolder());

    public PhotoService(string? path = null) : this(path, chosen => Capture.CaptureFiles.Places(chosen)) { }
    /// <param name="places">From the folder the person has chosen to all places of screenshots.</param>
    internal PhotoService(string? path, Func<string?, Capture.ShotPlaces> places)
    {
        _places = places;
        _path = path ?? AppPaths.FilePath("photos.json");
        _sources = Load(_path, out _unreadable);
    }

    /// <summary>The list could not be read (locked, no access): it is not overwritten with an empty one, so the picture
    /// frames find their sources again at the next start.</summary>
    private readonly bool _unreadable;

    private static Dictionary<string, Source> Load(string path, out bool unreadable)
    {
        unreadable = false;
        try { return File.Exists(path) ? JsonSerializer.Deserialize<Dictionary<string, Source>>(File.ReadAllText(path), JsonOptions.Default) ?? [] : []; }
        catch (JsonException ex)
        {
            // Damaged: kept as photos.json.broken; the frames ask for their pictures again.
            Log.Error("photos-load", ex);
            try { File.Move(path, path + ".broken", true); }
            catch (Exception move) when (move is IOException or UnauthorizedAccessException) { Log.Error("photos-load", move); unreadable = true; }
            return [];
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("photos-load", ex); unreadable = true; return []; }
    }
    private void Save()
    {
        if (_unreadable) { Log.Error("photos-save", new InvalidOperationException(), "kept unreadable list"); return; }
        try { Directory.CreateDirectory(Path.GetDirectoryName(_path)!); AtomicFile.WriteAllText(_path, JsonSerializer.Serialize(_sources, JsonOptions.Default)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("photos-save", ex); }
    }

    public void Attach(CoreWebView2 core)
    {
        _core = core;
        PictureHost.Attach(core, Host, OnRequest);
    }

    public object? PickFolder(Window owner)
    {
        var dialog = new Microsoft.Win32.OpenFolderDialog { Title = Loc.T("Ordner mit Bildern für den Bilderrahmen", "Folder with pictures for the picture frame") };
        if (dialog.ShowDialog(owner) != true) return null;
        var folder = dialog.FolderName;
        LauncherService.RequireDrivePath(folder, "Ordner");
        var count = Usable(folder);
        return Register(new Source(folder, null, Path.GetFileName(Path.TrimEndingDirectorySeparator(folder)), DateTimeOffset.UtcNow), "folder", count);
    }

    /// <summary>How many pictures of a folder a frame can show.</summary>
    /// <exception cref="InvalidDataException">None; the message is one for the interface.</exception>
    internal int Usable(string folder)
    {
        var kept = false;
        var count = Pictures(folder, out _, except: Private(folder, () => kept = true)).Count;
        if (count == 0 && kept) throw new InvalidDataException("In diesem Ordner liegen nur Screenshots. Wähle dafür genau ihren Ordner.");
        if (count == 0) throw new InvalidDataException("In diesem Ordner liegen keine Bilder.");
        return count;
    }

    public object? PickFiles(Window owner)
    {
        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Title = Loc.T("Bilder für den Bilderrahmen", "Pictures for the picture frame"), Multiselect = true,
            Filter = Loc.T("Bilder", "Pictures") + "|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp;*.avif",
        };
        if (dialog.ShowDialog(owner) != true) return null;
        var files = dialog.FileNames.Where(f => ImageTypes.Contains(Path.GetExtension(f).ToLowerInvariant())).Take(500).ToArray();
        foreach (var file in files) LauncherService.RequireDrivePath(file, "Bild");
        if (files.Length == 0) throw new InvalidDataException("Dieses Dateiformat wird nicht unterstützt.");
        var name = files.Length == 1 ? Path.GetFileNameWithoutExtension(files[0]) : Loc.T($"{files.Length} Bilder", $"{files.Length} pictures");
        return Register(new Source(null, files, name, DateTimeOffset.UtcNow), "files", files.Length);
    }

    private object Register(Source source, string kind, int count)
    {
        var id = Convert.ToHexString(RandomNumberGenerator.GetBytes(8)).ToLowerInvariant();
        lock (_gate) { _sources[id] = source; Save(); }
        return new { id, name = source.Name, kind, count };
    }

    /// <summary>The pictures of a source in name order. found = false: the folder or every file is gone (moved,
    /// renamed, other PC after an import); the widget then asks for a new choice instead of showing an empty frame.</summary>
    public object List(string id)
    {
        Source? source;
        lock (_gate) _sources.TryGetValue(id, out source);
        if (source == null) return new { found = false, exists = false, unsupported = 0, missing = 0, items = Array.Empty<object>(), truncated = false, kept = false };
        // exists: the folder (or at least one chosen file) is still there; unsupported: pictures in a format the frame
        // cannot show (HEIC, TIFF, RAW …), so an empty frame can say why instead of "moved or renamed".
        var exists = source.Folder != null ? Directory.Exists(source.Folder) : source.Files!.Any(File.Exists);
        // kept: screenshots were left out, so an empty frame does not say that there are no pictures.
        var (truncated, kept) = (false, false);
        var files = source.Folder != null
            ? (exists ? Pictures(source.Folder, out truncated, except: Private(source.Folder, () => kept = true)).ToArray() : [])
            : source.Files!.Where(File.Exists).ToArray();
        var unsupported = source.Folder != null && exists && files.Length == 0 ? CountUnsupported(source.Folder) : 0;
        var missing = source.Files == null ? 0 : source.Files.Length - files.Length;
        // A frame stops after a few pictures in a row that do not load, because a drive may be gone. What was refused must not
        // stop it: it is offered once. Unless nothing else is there, for then "not readable" is true and "no pictures" is not.
        if (Array.FindAll(files, file => !IsRefused(new FileInfo(file))) is { Length: > 0 } readable) files = readable;
        var root = source.Folder ?? "";
        var shots = Shots();
        var items = files.Select(file =>
        {
            DateTimeOffset date;
            try { date = File.GetLastWriteTimeUtc(file); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { date = DateTimeOffset.MinValue; }
            var relative = source.Folder != null ? Path.GetRelativePath(root, file) : Array.IndexOf(source.Files!, file).ToString();
            return new { url = Url(id, relative), name = Path.GetFileNameWithoutExtension(file), date = date.ToUnixTimeMilliseconds(),
                onPc = source.Folder != null && Capture.CaptureFiles.StaysOnThePc(file, shots) };
        }).ToArray();
        return new { found = items.Length > 0, exists, unsupported, missing, items, truncated, kept };
    }

    /// <summary>The answer of <see cref="List"/> as a device gets it: without the pictures marked "onPc", so that it learns not
    /// even their names (a game's title). The same ones <see cref="Handed"/> leaves out.</summary>
    internal static JsonNode? ForDevice(JsonNode? listing)
    {
        if (listing is not JsonObject answer || answer["items"] is not JsonArray items) return listing;
        var theirs = items.Where(item => item is JsonObject picture && picture["onPc"] is JsonValue mark && mark.TryGetValue<bool>(out var stays) && stays).ToArray();
        foreach (var item in theirs) items.Remove(item);
        foreach (var item in items) (item as JsonObject)?.Remove("onPc");
        if (theirs.Length > 0) answer["kept"] = true;
        if (theirs.Length > 0 && items.Count == 0) answer["found"] = false;
        return answer;
    }

    /// <summary>Screenshots of EmberDeck below a folder that a frame shows: somebody who wants their holidays on the deck does not
    /// want yesterday's chat there. Whoever chooses exactly the folder of the screenshots gets them.</summary>
    /// <param name="found">Called for every one that is left out.</param>
    private Func<string, bool> Private(string frame, Action? found = null)
    {
        var shots = Shots();
        var (usual, own) = (shots.Usual, shots.Chosen);
        if (usual != null && (Same(frame, usual) || GameService.IsInside(frame, usual))) usual = null;
        if (own != null && Same(frame, own)) own = null;
        return file =>
        {
            var below = (usual != null && GameService.IsInside(file, usual)) || (own != null && Same(Path.GetDirectoryName(file)!, own));
            if (!below || !Capture.CaptureFiles.StaysOnThePc(file, shots)) return false;
            found?.Invoke();
            return true;
        };
    }
    private static bool Same(string a, string b) => string.Equals(Path.TrimEndingDirectorySeparator(a), Path.TrimEndingDirectorySeparator(b), StringComparison.OrdinalIgnoreCase);

    /// <summary>Picture formats Windows cameras and phones produce that the frame does not show.</summary>
    internal static readonly string[] OtherImageTypes = [".heic", ".heif", ".tif", ".tiff", ".jxl", ".dng", ".raw", ".cr2", ".cr3", ".nef", ".arw", ".orf", ".rw2", ".psd"];
    private static int CountUnsupported(string folder)
    {
        var options = new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = 2, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.Hidden | FileAttributes.System };
        try { return Directory.EnumerateFiles(folder, "*", options).Count(f => OtherImageTypes.Contains(Path.GetExtension(f).ToLowerInvariant())); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return 0; }
    }

    /// <summary>Date taken (EXIF), size in pixels and file name of one picture, for the optional caption. Only the name of one
    /// that Windows does not get to read (GIF among them).</summary>
    public object? Info(string url)
    {
        var file = Resolve(url);
        if (file == null) return null;
        try
        {
            using var input = File.OpenRead(file);
            using var picture = RemoteUploadPreview.ForWindows(input, out _, frame: true, MaxTexts) ?? throw new NotSupportedException();
            var frame = BitmapDecoder.Create(picture, BitmapCreateOptions.DelayCreation | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None).Frames[0];
            DateTimeOffset? taken = null;
            if (frame.Metadata is BitmapMetadata meta && DateTime.TryParse(meta.DateTaken, System.Globalization.CultureInfo.CurrentCulture, System.Globalization.DateTimeStyles.AssumeLocal, out var when)) taken = when;
            return new { name = Path.GetFileNameWithoutExtension(file), taken = taken?.ToUnixTimeMilliseconds(), width = frame.PixelWidth, height = frame.PixelHeight };
        }
        catch (Exception ex) when (Unreadable(ex))
        { return new { name = Path.GetFileNameWithoutExtension(file), taken = (long?)null, width = 0, height = 0 }; }
    }

    /// <summary>Forgets chosen folders and files that no saved profile state (any profile, backup, kept unreadable
    /// profile) uses any more, after the grace period, so a fresh choice and the undo history survive.</summary>
    public void Prune(ProfileReferences.Saved saved)
    {
        lock (_gate)
        {
            var unused = _sources.Where(kv => !saved.Uses(kv.Key) && DateTimeOffset.UtcNow - kv.Value.Added > ProfileReferences.Grace).Select(kv => kv.Key).ToList();
            if (unused.Count == 0) return;
            foreach (var id in unused) _sources.Remove(id);
            Save();
        }
    }

    /// <summary>
    /// For the phone display (RemotePictures): the pictures of a source exactly as <see cref="List"/> hands them out, as
    /// the address part after the host ("&lt;id&gt;/&lt;encoded path&gt;") with its file. A picture of a folder that is or
    /// lies below a link (junction, symbolic link) is left out, and so is a screenshot of EmberDeck. Null for an unknown source. Reads the folder: call off the
    /// UI thread.
    /// </summary>
    internal IReadOnlyDictionary<string, string>? Handed(string id)
    {
        Source? source;
        lock (_gate) _sources.TryGetValue(id, out source);
        if (source == null) return null;
        var prefix = $"https://{Host}/";
        var handed = new Dictionary<string, string>(StringComparer.Ordinal);
        if (source.Folder != null)
        {
            if (!Directory.Exists(source.Folder)) return handed;
            var linked = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
            var shots = Shots();
            foreach (var file in Pictures(source.Folder, out _, except: Private(source.Folder)))
            {
                if (Capture.CaptureFiles.StaysOnThePc(file, shots)) continue;
                var relative = Path.GetRelativePath(source.Folder, file);
                if (!BelowLink(source.Folder, relative, linked)) handed[Url(id, relative)[prefix.Length..]] = file;
            }
        }
        else
        {
            for (var i = 0; i < source.Files!.Length; i++)
                if (File.Exists(source.Files[i])) handed[Url(id, i.ToString(System.Globalization.CultureInfo.InvariantCulture))[prefix.Length..]] = source.Files[i];
        }
        return handed;
    }

    /// <summary>Whether the file or one of the folders between <paramref name="root"/> and it is a link (reparse point);
    /// unreadable counts as a link. <paramref name="known"/> remembers folders already checked.</summary>
    private static bool BelowLink(string root, string relative, Dictionary<string, bool> known)
    {
        var parts = relative.Split(Path.DirectorySeparatorChar);
        var path = root;
        for (var i = 0; i < parts.Length; i++)
        {
            path = Path.Combine(path, parts[i]);
            var folder = i < parts.Length - 1;
            if (folder && known.TryGetValue(path, out var cached)) { if (cached) return true; continue; }
            bool link;
            try { link = File.GetAttributes(path).HasFlag(FileAttributes.ReparsePoint); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { link = true; }
            if (folder) known[path] = link;
            if (link) return true;
        }
        return false;
    }

    internal static string Url(string id, string relative) =>
        $"https://{Host}/{id}/" + string.Join('/', relative.Replace('\\', '/').Split('/').Select(Uri.EscapeDataString));

    /// <summary>Maps a photos URL back to a file of a registered source, or null (unknown id, path outside the folder,
    /// not a picture, missing).</summary>
    internal string? Resolve(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps || !string.Equals(uri.Host, Host, StringComparison.OrdinalIgnoreCase)) return null;
        var parts = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 2) return null;
        Source? source;
        lock (_gate) _sources.TryGetValue(parts[0], out source);
        if (source == null) return null;
        var relative = string.Join(Path.DirectorySeparatorChar, parts.Skip(1).Select(Uri.UnescapeDataString));
        string file;
        if (source.Folder != null)
        {
            // Only a whole segment of dots is a way up ("..", also ".. " after Windows trims trailing dots and spaces);
            // "Urlaub...2024.png" is a normal name. The canonical check below stays the real guard.
            if (relative.Split(['\\', '/']).Any(segment => segment.TrimEnd('.', ' ').Length == 0) || Path.IsPathRooted(relative)) return null;
            file = Path.GetFullPath(Path.Combine(source.Folder, relative));
            if (!GameService.IsInside(file, source.Folder) || Private(source.Folder)(file)) return null;
        }
        else
        {
            if (!int.TryParse(relative, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var index) || index < 0 || index >= source.Files!.Length) return null;
            file = source.Files![index];
        }
        return ImageTypes.Contains(Path.GetExtension(file).ToLowerInvariant()) && File.Exists(file) ? file : null;
    }

    /// <summary>Pictures of a folder in name order, at most <see cref="MaxPictures"/>: the search stops after that many
    /// (instead of listing a huge folder completely first), and <paramref name="truncated"/> says that there are more.</summary>
    /// <param name="except">Pictures that are not even counted.</param>
    internal static List<string> Pictures(string folder, out bool truncated, int max = MaxPictures, Func<string, bool>? except = null)
    {
        truncated = false;
        var options = new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = 2, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.Hidden | FileAttributes.System };
        try
        {
            var found = Directory.EnumerateFiles(folder, "*", options).Where(f => ImageTypes.Contains(Path.GetExtension(f).ToLowerInvariant()) && except?.Invoke(f) != true).Take(max + 1).ToList();
            truncated = found.Count > max;
            return found.Take(max).Order(StringComparer.CurrentCultureIgnoreCase).ToList();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return []; }
    }

    private void OnRequest(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        if (_core == null || PictureHost.Serves(e.Request.Uri, Host, e.ResourceContext) is not { } picture) return;
        if (!picture) { PictureHost.Refuse(_core, e, "photos-serve"); return; }
        // Only the dashboard shows pictures (a web wallpaper in its frame gets nothing).
        var referrer = e.Request.Headers.Contains("Referer") ? e.Request.Headers.GetHeader("Referer") : "";
        var file = UiSecurity.IsDashboardReferrer(referrer) ? Resolve(e.Request.Uri) : null;
        if (file == null) { e.Response = _core.Environment.CreateWebResourceResponse(null, 404, "Not Found", ""); return; }
        var deferral = e.GetDeferral();
        var core = _core;
        _ = Task.Run(() => Encode(file)).ContinueWith(task => Application.Current?.Dispatcher.BeginInvoke(() =>
        {
            try
            {
                var (bytes, type) = task.IsCompletedSuccessfully ? task.Result : (null, null);
                e.Response = bytes == null
                    ? core.Environment.CreateWebResourceResponse(null, 415, "Unsupported", "")
                    : core.Environment.CreateWebResourceResponse(new MemoryStream(bytes), 200, "OK", $"Content-Type: {type}\nCache-Control: max-age=600");
            }
            catch (Exception ex) { Log.Error("photos-serve", ex); }
            finally { deferral.Complete(); }
        }), TaskScheduler.Default);
    }

    private static bool IsRefused(FileInfo file) => Refused.TryGetValue(file.FullName, out var then) && file.Exists && then == (file.Length, file.LastWriteTimeUtc);

    private static (byte[]?, string?) Refuse(FileInfo file)
    {
        if (Refused.Count >= MaxPictures) Refused.Clear();
        Refused[file.FullName] = (file.Length, file.LastWriteTimeUtc);
        return (null, null);
    }

    /// <summary>The picture as it goes to the dashboard: small files and moving pictures as they are; large ones scaled to at most
    /// 2560 px (PNG when the source can be transparent, otherwise JPEG) and turned as they were taken. Null: not readable, or
    /// refused, and then the frame does not offer it again (<see cref="List"/>).</summary>
    internal static (byte[]? Bytes, string? Type) Encode(string file)
    {
        try
        {
            var info = new FileInfo(file);
            if (!info.Exists || info.Length is <= 0 or > MaxFile) return (null, null);
            var extension = info.Extension.ToLowerInvariant();
            var type = extension switch { ".png" => "image/png", ".jpg" or ".jpeg" => "image/jpeg", ".webp" => "image/webp", ".gif" => "image/gif", ".bmp" => "image/bmp", ".avif" => "image/avif", _ => null };
            if (type == null || IsRefused(info)) return (null, null);
            // Nobody writes to it while Windows reads what was looked at here.
            using var input = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 16);
            var start = new byte[24];
            input.ReadAtLeast(start, start.Length, throwOnEndOfStream: false);
            bool small = info.Length <= SendAsIs, moves = RemoteUploadPreview.Moves(start);
            // The browser turns a JPEG and a PNG as they were taken, but takes no notice of the direction beside a WebP.
            if (!moves && (small ? RemoteUploadPreview.IsWebp(start) && RemoteUploadPreview.Direction(input) != 1 : extension is not (".gif" or ".avif")))
                try
                {
                    if (Smaller(input, extension) is { } made) return made;
                    if (!small) return Refuse(info);
                }
                // Windows may have no reader for WebP: better on its side than not at all.
                catch (Exception ex) when (small && Unreadable(ex)) { Log.Swallow("photos-encode", ex); }
            var bytes = new byte[info.Length];
            input.Position = 0;
            input.ReadExactly(bytes);
            return (bytes, !moves || small ? type : start[0] == 'G' ? "image/gif" : "image/webp");
        }
        catch (Exception ex) when (Unreadable(ex)) { Log.Error("photos-encode", ex); return (null, null); }
    }

    private static bool Unreadable(Exception ex) => ex is IOException or NotSupportedException or FileFormatException or InvalidOperationException or ArgumentException or UnauthorizedAccessException
        or OutOfMemoryException or System.Runtime.InteropServices.COMException;

    /// <summary>At most 2560 px and upright; null: Windows does not get to read it.</summary>
    private static (byte[] Bytes, string Type)? Smaller(FileStream input, string extension)
    {
        var turn = RemoteUploadPreview.Turn(RemoteUploadPreview.Direction(input));
        // Not closed here: it may be the file itself, which goes out as it is when Windows has no reader for it.
        if (RemoteUploadPreview.ForWindows(input, out var most, frame: true) is not { } picture) return null;
        // Size first from the header only; a large picture is then decoded straight at the target size (JPEG scales
        // inside the decoder), instead of holding the full-size image in memory (a 54-megapixel photo: +190 MB).
        var frame = BitmapDecoder.Create(picture, BitmapCreateOptions.DelayCreation | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None).Frames[0];
        // What a device sent carries its mark. The person's own panorama may be as large as any photo, whatever its kind.
        if ((long)frame.PixelWidth * frame.PixelHeight > (RemoteUploadDisk.Marked(input.Name) ? most : RemoteUploadPreview.MaxPixels)) return null;
        var scale = Math.Min(1.0, (double)MaxEdge / Math.Max(frame.PixelWidth, frame.PixelHeight));
        BitmapSource bitmap;
        picture.Position = 0;
        if (scale < 1)
        {
            var image = new BitmapImage();
            image.BeginInit();
            image.CacheOption = BitmapCacheOption.OnLoad;
            image.CreateOptions = BitmapCreateOptions.IgnoreColorProfile;
            image.StreamSource = picture;
            if (frame.PixelWidth >= frame.PixelHeight) image.DecodePixelWidth = (int)Math.Round(frame.PixelWidth * scale);
            else image.DecodePixelHeight = (int)Math.Round(frame.PixelHeight * scale);
            image.EndInit();
            image.Freeze();
            bitmap = image;
        }
        else bitmap = BitmapDecoder.Create(picture, BitmapCreateOptions.PreservePixelFormat | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.OnLoad).Frames[0];
        var alpha = extension is ".png" or ".webp" && frame.Format.Masks.Count == 4;
        // The small one, not the large one.
        if (turn != null) bitmap = new TransformedBitmap(new FormatConvertedBitmap(bitmap, alpha ? PixelFormats.Bgra32 : PixelFormats.Bgr24, null, 0), turn);
        BitmapEncoder encoder = alpha ? new PngBitmapEncoder() : new JpegBitmapEncoder { QualityLevel = 90 };
        // Without what the camera wrote beside it: the browser would turn it once more.
        encoder.Frames.Add(BitmapFrame.Create(bitmap, null, null, null));
        using var output = new MemoryStream();
        encoder.Save(output);
        return (output.ToArray(), alpha ? "image/png" : "image/jpeg");
    }
}
