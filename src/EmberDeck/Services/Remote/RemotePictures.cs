using System.Collections.Frozen;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

/// <summary>A picture for a phone or tablet: bytes from memory, or a file that the server streams.</summary>
public sealed record RemotePicture(string ContentType, byte[]? Bytes, string? FilePath);

/// <summary>
/// The pictures behind a session's capability path /m/&lt;cap&gt;/&lt;art&gt;/&lt;key&gt; (E12): the projection rewrites
/// https://&lt;art&gt;.emberdeck.local/&lt;key&gt; to that path, and this class answers it from the same stores the panel
/// uses (album covers, game art, program icons, picture frames, background pictures and the slideshow), never from the
/// disk directly. The key arrives still percent-encoded, exactly as the projection wrote it, is checked strictly first
/// (only the characters such an address can hold, no encoded dot, slash, backslash, colon, percent or control character,
/// no "." or ".." segment) and is never decoded or used as a path: covers, icons and game art are looked up by the key
/// their store handed out; picture-frame photos, background pictures and slides by comparing the key with the address
/// the photo or background service hands out for each file (a frame's list as PhotoService.List gives it, without
/// anything below a link; kept per source for a short time). So a device reaches only pictures the PC lists, never a
/// deeper file, a link's target or a short (8.3) or stream name. Videos and web wallpapers stay on the PC. Whether the
/// session may see the art (data areas) is the server's check.
/// </summary>
public sealed partial class RemotePictures
{
    /// <summary>A background picture or slide larger than this is not sent (the background service's own limit).</summary>
    public const long FileLimit = 40_000_000;
    /// <summary>Slides of a folder at most (as BackgroundService.Slides hands them out).</summary>
    internal const int SlideLimit = 500;
    private const int KeyLimit = 1024;

    /// <summary>Picture types that may go out (never SVG or anything a browser could run).</summary>
    private static readonly FrozenSet<string> PictureTypes = new[] { "image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/avif" }
        .ToFrozenSet(StringComparer.Ordinal);

    private static readonly FrozenDictionary<string, string> FileTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        [".png"] = "image/png", [".jpg"] = "image/jpeg", [".jpeg"] = "image/jpeg", [".webp"] = "image/webp",
        [".gif"] = "image/gif", [".avif"] = "image/avif", [".bmp"] = "image/bmp",
    }.ToFrozenDictionary(StringComparer.OrdinalIgnoreCase);

    /// <summary>Where each art comes from (the stores of the host; tests give their own).</summary>
    internal sealed class Sources
    {
        /// <summary>Album cover by its 32 hex digits.</summary>
        public Func<string, (byte[] Bytes, string Type)?> Cover { get; init; } = _ => null;
        /// <summary>Program icon (PNG) by its 32 hex digits.</summary>
        public Func<string, byte[]?> Icon { get; init; } = _ => null;
        /// <summary>The artwork file handed out for "&lt;32 hex&gt;.jpg|png".</summary>
        public Func<string, string?> GameFile { get; init; } = _ => null;
        /// <summary>The pictures a frame source hands out ("&lt;source id&gt;/&lt;encoded path&gt;" → file,
        /// PhotoService.Handed); null for an unknown source.</summary>
        public Func<string, IReadOnlyDictionary<string, string>?> PhotoList { get; init; } = _ => null;
        public Func<string?> MediaFolder { get; init; } = () => null;
        public Func<string?> SlidesFolder { get; init; } = () => null;
        /// <summary>Where screenshots lie, which never go out.</summary>
        public Func<Capture.ShotPlaces> Shots { get; init; } = () => Capture.CaptureFiles.Places(null);
    }

    /// <summary>A frame's list is used this long; a key that is not in it reads the folder again once it is older than
    /// <see cref="PhotoListRetry"/> (a picture added a moment ago).</summary>
    internal static readonly TimeSpan PhotoListLifetime = TimeSpan.FromSeconds(30), PhotoListRetry = TimeSpan.FromSeconds(5);
    /// <summary>Frame sources kept at most.</summary>
    private const int PhotoListsKept = 32;

    private readonly Sources _sources;
    private readonly object _photoGate = new();
    private readonly SemaphoreSlim _photoRead = new(1, 1);
    private readonly Dictionary<string, (long At, IReadOnlyDictionary<string, string> Files)> _photoLists = new(StringComparer.Ordinal);

    public RemotePictures(CoverStore covers, GameArtStore games, IconStore icons, PhotoService photos, BackgroundService backgrounds) : this(new Sources
    {
        Cover = covers.ByKey,
        Icon = icons.ByKey,
        GameFile = key => games.Resolve($"https://{GameArtStore.Host}/{key}"),
        PhotoList = photos.Handed,
        MediaFolder = () => backgrounds.MediaFolder,
        SlidesFolder = () => backgrounds.SlidesFolder,
        Shots = photos.Shots,
    })
    {
        ArgumentNullException.ThrowIfNull(covers);
        ArgumentNullException.ThrowIfNull(games);
        ArgumentNullException.ThrowIfNull(icons);
        ArgumentNullException.ThrowIfNull(photos);
        ArgumentNullException.ThrowIfNull(backgrounds);
    }

    internal RemotePictures(Sources sources) => _sources = sources ?? throw new ArgumentNullException(nameof(sources));

    /// <summary>The picture of <paramref name="art"/> ("cover", "games", "icons", "photos", "media", "slides") for the
    /// still encoded <paramref name="key"/>, or null (unknown art, a key no store handed out, a broken key, a file that is
    /// gone or too large). Reads files and may scale a large photo: call off the UI thread.</summary>
    public RemotePicture? TryRead(string? art, string? key)
    {
        if (art is null || key is null || !ValidKey(key)) return null;
        try
        {
            return art switch
            {
                "cover" => Hex32().IsMatch(key) && _sources.Cover(key) is { } cover && PictureTypes.Contains(cover.Type) ? new RemotePicture(cover.Type, cover.Bytes, null) : null,
                "icons" => Hex32().IsMatch(key) && _sources.Icon(key) is { Length: > 0 } png ? new RemotePicture("image/png", png, null) : null,
                "games" => GameKey().IsMatch(key) && _sources.GameFile(key) is { } game && GameArtStore.Read(game) is { } artwork && PictureTypes.Contains(artwork.Type)
                    ? new RemotePicture(artwork.Type, artwork.Bytes, null) : null,
                "photos" => PhotoKey().IsMatch(key) && PhotoFile(key) is { } photo && PhotoService.Encode(photo) is { Bytes: { } bytes, Type: { } type } && PictureTypes.Contains(type)
                    ? new RemotePicture(type, bytes, null) : null,
                "media" => !key.Contains('/') ? InFolder(_sources.MediaFolder(), key, int.MaxValue, _ => true) : null,
                "slides" => !key.Contains('/') ? Slide(key) : null,
                _ => null,
            };
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException or System.Security.SecurityException)
        {
            Log.Swallow("remote-pictures", ex);
            return null;
        }
    }

    /// <summary>The file of a frame picture whose address part is exactly <paramref name="key"/> in its source's list
    /// (PhotoService.Handed): the list is read again when it is older than <see cref="PhotoListLifetime"/>, or older than
    /// <see cref="PhotoListRetry"/> and without the key. Only one list is read at a time.</summary>
    private string? PhotoFile(string key)
    {
        var id = key[..key.IndexOf('/')];
        if (Cached(id, key, out var file)) return file;
        _photoRead.Wait();
        try
        {
            // Another request may have read the list meanwhile.
            if (Cached(id, key, out file)) return file;
            var files = _sources.PhotoList(id);
            lock (_photoGate)
            {
                if (files == null) _photoLists.Remove(id);
                else
                {
                    if (_photoLists.Count >= PhotoListsKept && !_photoLists.ContainsKey(id)) _photoLists.Clear();
                    _photoLists[id] = (Environment.TickCount64, files);
                }
            }
            file = files != null && files.TryGetValue(key, out var found) ? found : null;
        }
        finally { _photoRead.Release(); }
        if (file == null) return null;
        var info = new FileInfo(file);
        return info.Exists && !info.Attributes.HasFlag(FileAttributes.ReparsePoint) ? file : null;
    }

    /// <summary>The answer from the kept list, when that list is fresh enough for this key.</summary>
    private bool Cached(string id, string key, out string? file)
    {
        file = null;
        lock (_photoGate)
        {
            if (!_photoLists.TryGetValue(id, out var list)) return false;
            var found = list.Files.TryGetValue(key, out file);
            var age = TimeSpan.FromMilliseconds(Environment.TickCount64 - list.At);
            if (age < (found ? PhotoListLifetime : PhotoListRetry)) return true;
            file = null;
            return false;
        }
    }

    /// <summary>
    /// A key as the projection writes it: percent-encoded segments of unreserved characters, no empty, "." or ".."
    /// segment, and no encoded separator (dot, slash, backslash, colon), percent sign or control character – so it can
    /// only equal an address a store handed out, and no decoding could turn it into a way up, a drive or another escape.
    /// </summary>
    internal static bool ValidKey(string key) =>
        key.Length is > 0 and <= KeyLimit && KeyShape().IsMatch(key) && !EncodedSeparator().IsMatch(key)
        && key.Split('/').All(segment => segment is not ("." or ".."));

    /// <summary>A slide, but never a screenshot of EmberDeck: a device that may take one knows the second and so its name.</summary>
    private RemotePicture? Slide(string key)
    {
        var shots = _sources.Shots();
        return InFolder(_sources.SlidesFolder(), key, SlideLimit, file => !Capture.CaptureFiles.StaysOnThePc(file, shots));
    }

    /// <summary>A picture of <paramref name="folder"/> (top level, in the order the background service lists them) whose
    /// address part is exactly <paramref name="key"/>; never a path built from the key.</summary>
    /// <param name="allowed">Whether this file may go out.</param>
    private static RemotePicture? InFolder(string? folder, string key, int limit, Func<string, bool> allowed)
    {
        if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) return null;
        var match = Directory.EnumerateFiles(folder)
            .Where(file => FileTypes.ContainsKey(Path.GetExtension(file)))
            .Order(StringComparer.OrdinalIgnoreCase)
            .Take(limit)
            .FirstOrDefault(file => string.Equals(Uri.EscapeDataString(Path.GetFileName(file)), key, StringComparison.Ordinal));
        if (match == null || !allowed(match)) return null;
        var info = new FileInfo(match);
        if (!info.Exists || info.Attributes.HasFlag(FileAttributes.ReparsePoint) || info.Length is <= 0 or > FileLimit) return null;
        return new RemotePicture(FileTypes[info.Extension], null, info.FullName);
    }

    [GeneratedRegex(@"^(?:[A-Za-z0-9._~-]|%[0-9A-Fa-f]{2})+(?:/(?:[A-Za-z0-9._~-]|%[0-9A-Fa-f]{2})+)*$")]
    private static partial Regex KeyShape();

    // Encoded control characters, dot (2E), slash (2F), percent (25), colon (3A), backslash (5C) and DEL (7F).
    [GeneratedRegex(@"%(?:[01][0-9A-Fa-f]|2[5EeFf]|3[Aa]|5[Cc]|7[Ff])")]
    private static partial Regex EncodedSeparator();

    [GeneratedRegex(@"^[0-9a-f]{32}$")]
    private static partial Regex Hex32();

    [GeneratedRegex(@"^[0-9a-f]{32}\.(?:jpg|png)$")]
    private static partial Regex GameKey();

    /// <summary>A picture frame source id (16 hex digits, PhotoService) and the picture's path in it.</summary>
    [GeneratedRegex(@"^[0-9a-f]{16}/.+$")]
    private static partial Regex PhotoKey();
}
