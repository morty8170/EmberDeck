using System.Collections.Frozen;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

/// <summary>A picture for a phone or tablet: bytes from memory, or a file that the server streams.</summary>
public sealed record RemotePicture(string ContentType, byte[]? Bytes, string? FilePath);

/// <summary>
/// The pictures behind a session's capability path /m/&lt;cap&gt;/&lt;art&gt;/&lt;key&gt; (E12): the projection rewrites
/// https://&lt;art&gt;.emberdeck.local/&lt;key&gt; to that path, and this class answers it from the same stores the panel
/// uses (album covers, game art, program icons, picture frames, background pictures and the slideshow), never from the
/// disk directly. The key arrives still percent-encoded, exactly as the projection wrote it. It is checked strictly
/// first (only the characters an address of these stores can hold, no encoded dot, slash, backslash, colon, percent or
/// control character, no "." or ".." segment), so a store decodes it at most once and no decoding can turn it into a
/// path. Background pictures and slides are found by comparing the key with the address the background service hands out
/// for each file of its folder (the key itself never becomes a path); videos and web wallpapers stay on the PC.
/// Whether the session may see the art (data areas) is the server's check.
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
        /// <summary>The picture file of a frame for "&lt;source id&gt;/&lt;encoded path&gt;".</summary>
        public Func<string, string?> PhotoFile { get; init; } = _ => null;
        public Func<string?> MediaFolder { get; init; } = () => null;
        public Func<string?> SlidesFolder { get; init; } = () => null;
    }

    private readonly Sources _sources;

    public RemotePictures(CoverStore covers, GameArtStore games, IconStore icons, PhotoService photos, BackgroundService backgrounds) : this(new Sources
    {
        Cover = covers.ByKey,
        Icon = icons.ByKey,
        GameFile = key => games.Resolve($"https://{GameArtStore.Host}/{key}"),
        PhotoFile = key => photos.Resolve($"https://{PhotoService.Host}/{key}"),
        MediaFolder = () => backgrounds.MediaFolder,
        SlidesFolder = () => backgrounds.SlidesFolder,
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
                "photos" => PhotoKey().IsMatch(key) && _sources.PhotoFile(key) is { } photo && PhotoService.Encode(photo) is { Bytes: { } bytes, Type: { } type } && PictureTypes.Contains(type)
                    ? new RemotePicture(type, bytes, null) : null,
                "media" => !key.Contains('/') ? InFolder(_sources.MediaFolder(), key, int.MaxValue) : null,
                "slides" => !key.Contains('/') ? InFolder(_sources.SlidesFolder(), key, SlideLimit) : null,
                _ => null,
            };
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException or System.Security.SecurityException)
        {
            Log.Swallow("remote-pictures", ex);
            return null;
        }
    }

    /// <summary>
    /// A key as the projection writes it: percent-encoded segments of unreserved characters, no empty, "." or ".."
    /// segment, and no encoded separator (dot, slash, backslash, colon), percent sign or control character – so decoding
    /// it once cannot produce a way up, a drive or another escape.
    /// </summary>
    internal static bool ValidKey(string key) =>
        key.Length is > 0 and <= KeyLimit && KeyShape().IsMatch(key) && !EncodedSeparator().IsMatch(key)
        && key.Split('/').All(segment => segment is not ("." or ".."));

    /// <summary>A picture of <paramref name="folder"/> (top level, in the order the background service lists them) whose
    /// address part is exactly <paramref name="key"/>; never a path built from the key.</summary>
    private static RemotePicture? InFolder(string? folder, string key, int limit)
    {
        if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) return null;
        var match = Directory.EnumerateFiles(folder)
            .Where(file => FileTypes.ContainsKey(Path.GetExtension(file)))
            .Order(StringComparer.OrdinalIgnoreCase)
            .Take(limit)
            .FirstOrDefault(file => string.Equals(Uri.EscapeDataString(Path.GetFileName(file)), key, StringComparison.Ordinal));
        if (match == null) return null;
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
