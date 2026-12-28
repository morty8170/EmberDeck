using System.Collections.Frozen;
using System.Diagnostics.CodeAnalysis;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The files the local server hands to phones and tablets: remote.html (served at "/"), the build files it needs, the web
/// app manifest and the icons. Read once from wwwroot when the server is set up and kept in memory, so no request ever
/// reaches the disk: a request path is only looked up in this fixed list (never joined to a folder), and anything else of
/// wwwroot (index.html, the PC dashboard's own chunks, any other file) is not served. Which build files belong to the
/// phone page is found by following references from remote.html through its scripts and stylesheets (entry, shared and
/// lazy chunks, fonts, pictures). Hashed build files may be cached for good, the start page by the browser of a phone at home
/// (<see cref="StartCache"/>); everything else is "no-store". Text files
/// are compressed once here (Brotli and gzip); pictures, the WebSocket and the picture capability path are never
/// compressed (no secret ever shares a compressed body with page content).
/// </summary>
public sealed partial class RemoteStatic
{
    public const string PageFile = "remote.html";
    /// <summary>A single file larger than this is left out (the phone build is about 2 MB).</summary>
    public const long FileLimit = 16_000_000;
    /// <summary>All files together at most.</summary>
    public const long TotalLimit = 64_000_000;
    /// <summary>The cache rule of hashed build files (their name changes with their content).</summary>
    internal const string ImmutableCache = "private, max-age=31536000, immutable";
    /// <summary>For the start page, its start script and the manifest on the LAN listener: a home-screen icon opens the address
    /// of home, which does not answer while the PC sleeps or is off and which the phone does not reach on the road, so the
    /// browser may start the page from its own store (it then says calmly what is the matter, or takes the way on the road).
    /// The page asks for them anew on every visit at home, before a pairing, and as soon as the PC runs another version
    /// (remote/road.ts).</summary>
    internal const string StartCache = "private, max-age=31536000";
    /// <summary>The files a start needs that do not carry their content in their name.</summary>
    internal static bool IsStartFile(string path) => path is "/" or "/assets/boot.js" or "/manifest.webmanifest";

    /// <summary>One file as it goes out.</summary>
    internal sealed record Entry(string ContentType, bool Immutable, byte[] Plain, byte[]? Brotli, byte[]? Gzip)
    {
        public bool Compressible => Brotli != null || Gzip != null;

        /// <summary>The body for the client's Accept-Encoding: Brotli, gzip or as it is.</summary>
        public (byte[] Body, string? Encoding) For(string? acceptEncoding) =>
            Brotli != null && Accepts(acceptEncoding, "br") ? (Brotli, "br")
            : Gzip != null && Accepts(acceptEncoding, "gzip") ? (Gzip, "gzip")
            : (Plain, null);
    }

    private static readonly FrozenDictionary<string, string> Types = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        [".html"] = "text/html; charset=utf-8",
        [".js"] = "text/javascript; charset=utf-8",
        [".mjs"] = "text/javascript; charset=utf-8",
        [".css"] = "text/css; charset=utf-8",
        [".json"] = "application/json",
        [".webmanifest"] = "application/manifest+json",
        [".svg"] = "image/svg+xml",
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".webp"] = "image/webp",
        [".gif"] = "image/gif",
        [".avif"] = "image/avif",
        [".ico"] = "image/x-icon",
        [".woff2"] = "font/woff2",
        [".woff"] = "font/woff",
        [".ttf"] = "font/ttf",
        [".otf"] = "font/otf",
        [".wasm"] = "application/wasm",
    }.ToFrozenDictionary(StringComparer.OrdinalIgnoreCase);

    /// <summary>Files whose references are followed and which are compressed.</summary>
    private static readonly FrozenSet<string> TextTypes = new[] { ".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".svg" }
        .ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    private readonly FrozenDictionary<string, Entry> _files;

    private RemoteStatic(Dictionary<string, Entry> files) => _files = files.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>No files (no phone page built): every request is 404.</summary>
    public static RemoteStatic Empty { get; } = new([]);

    /// <summary>The request paths served ("/", "/assets/…", "/manifest.webmanifest", "/icons/…").</summary>
    public IReadOnlyCollection<string> Paths => _files.Keys;

    /// <summary>remote.html was found.</summary>
    public bool HasPage => _files.ContainsKey("/");

    /// <summary>What the page's own policy says about pictures (remote.html), and what it says on a phone. The file is the
    /// PC's preview of a device, too, so it names the panel's own picture hosts and nothing else. On a phone the header's
    /// policy applies as well (<see cref="RemoteSecurity.Headers"/>) and names the exact addresses, among them the VPN
    /// listener's while it runs; the page's own one only has to let them through.</summary>
    internal const string PagePictures = "img-src 'self' data: blob:", PhonePictures = PagePictures + " http:";

    private static string ForPhones(string page) => page.Replace(PagePictures, PhonePictures, StringComparison.Ordinal);

    /// <summary>The phone page of this copy: wwwroot next to EmberDeck.exe.</summary>
    public static RemoteStatic Load() => Load(Path.Combine(AppContext.BaseDirectory, "wwwroot"));

    /// <summary>Reads remote.html, the build files it references (followed through scripts and stylesheets), the manifest
    /// and the icons from <paramref name="wwwroot"/>. Missing parts are left out (without remote.html nothing is served).
    /// Only the area and a count are logged.</summary>
    public static RemoteStatic Load(string wwwroot)
    {
        ArgumentException.ThrowIfNullOrEmpty(wwwroot);
        var root = Path.GetFullPath(wwwroot);
        var files = new Dictionary<string, Entry>(StringComparer.Ordinal);
        long total = 0;

        bool Add(string urlPath, string file, bool immutable, out string? text, Func<string, string>? shape = null)
        {
            text = null;
            var extension = Path.GetExtension(file);
            if (!Types.TryGetValue(extension, out var type) || Read(file) is not { } bytes || total + bytes.Length > TotalLimit) return false;
            total += bytes.Length;
            byte[]? brotli = null, gzip = null;
            if (TextTypes.Contains(extension))
            {
                try { text = new UTF8Encoding(false, true).GetString(bytes); }
                catch (DecoderFallbackException) { return false; }
                if (shape != null) bytes = Encoding.UTF8.GetBytes(text = shape(text));
                brotli = Smaller(Compress(bytes, s => new BrotliStream(s, CompressionLevel.Optimal, true)), bytes);
                gzip = Smaller(Compress(bytes, s => new GZipStream(s, CompressionLevel.Optimal, true)), bytes);
            }
            files[urlPath] = new Entry(type, immutable, bytes, brotli, gzip);
            return true;
        }

        if (!Add("/", Path.Combine(root, PageFile), false, out var page, ForPhones) || page == null)
        {
            Log.Info("remote-static", "no phone page");
            return Empty;
        }

        // The build files: only names that really are in wwwroot/assets and are referenced, directly or through another
        // referenced script or stylesheet.
        var assetsFolder = Path.Combine(root, "assets");
        var assets = Directory.Exists(assetsFolder)
            ? Directory.EnumerateFiles(assetsFolder).Select(Path.GetFileName).OfType<string>()
                .Where(name => AssetName().IsMatch(name) && Types.ContainsKey(Path.GetExtension(name)))
                .ToFrozenSet(StringComparer.Ordinal)
            : FrozenSet<string>.Empty;
        var queue = new Queue<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        void Follow(string text)
        {
            foreach (Match match in Reference().Matches(text))
                if (assets.Contains(match.Value) && seen.Add(match.Value)) queue.Enqueue(match.Value);
        }
        Follow(page);
        while (queue.TryDequeue(out var name))
            if (Add("/assets/" + name, Path.Combine(assetsFolder, name), Hashed().IsMatch(name), out var text) && text != null) Follow(text);

        Add("/manifest.webmanifest", Path.Combine(root, "manifest.webmanifest"), false, out _);
        var iconsFolder = Path.Combine(root, "icons");
        if (Directory.Exists(iconsFolder))
            foreach (var name in Directory.EnumerateFiles(iconsFolder).Select(Path.GetFileName).OfType<string>().Where(n => IconName().IsMatch(n)).Order(StringComparer.Ordinal))
                Add("/icons/" + name, Path.Combine(iconsFolder, name), false, out _);

        Log.Info("remote-static", "files: " + files.Count.ToString(System.Globalization.CultureInfo.InvariantCulture));
        return new RemoteStatic(files);
    }

    /// <summary>The file for a request path exactly as listed (case-sensitive, no decoding).</summary>
    internal bool TryGet(string urlPath, [NotNullWhen(true)] out Entry? entry) => _files.TryGetValue(urlPath, out entry);

    /// <summary>The file's bytes; null when it is missing, a link (reparse point), too large or cannot be read.</summary>
    private static byte[]? Read(string file)
    {
        try
        {
            var info = new FileInfo(file);
            if (!info.Exists || info.Attributes.HasFlag(FileAttributes.ReparsePoint) || info.Length > FileLimit) return null;
            return File.ReadAllBytes(file);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Log.Swallow("remote-static", ex);
            return null;
        }
    }

    private static byte[] Compress(byte[] bytes, Func<Stream, Stream> wrap)
    {
        using var output = new MemoryStream();
        using (var compressor = wrap(output)) compressor.Write(bytes);
        return output.ToArray();
    }

    private static byte[]? Smaller(byte[] compressed, byte[] plain) => compressed.Length < plain.Length ? compressed : null;

    /// <summary>Whether Accept-Encoding allows <paramref name="coding"/> (named, without q=0).</summary>
    internal static bool Accepts(string? header, string coding)
    {
        if (string.IsNullOrEmpty(header)) return false;
        foreach (var part in header.Split(','))
        {
            var item = part.Trim();
            var semicolon = item.IndexOf(';');
            var name = (semicolon < 0 ? item : item[..semicolon]).Trim();
            if (!string.Equals(name, coding, StringComparison.OrdinalIgnoreCase)) continue;
            if (semicolon < 0) return true;
            var parameter = item[(semicolon + 1)..].Trim();
            return !(parameter.StartsWith("q=", StringComparison.OrdinalIgnoreCase)
                && double.TryParse(parameter[2..], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var q) && q <= 0);
        }
        return false;
    }

    /// <summary>A file name of the build ("remote-AbC123_x.js"): no separators, no leading dot.</summary>
    [GeneratedRegex(@"^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$")]
    private static partial Regex AssetName();

    /// <summary>A file name as it appears in a script, stylesheet or page ("./remote-x.js", "assets/x.css", url(./x.woff2)).
    /// Bounded like <see cref="AssetName"/>, so a long run of letters (an inlined data URI) costs linear time.</summary>
    [GeneratedRegex(@"[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}\.(?:js|mjs|css|json|webmanifest|svg|png|jpe?g|webp|gif|avif|ico|woff2?|ttf|otf|wasm)(?![A-Za-z0-9])")]
    private static partial Regex Reference();

    /// <summary>Vite's content hash in the name ("name-[8 characters].ext").</summary>
    [GeneratedRegex(@"-[A-Za-z0-9_-]{8}\.[A-Za-z0-9]+$")]
    private static partial Regex Hashed();

    [GeneratedRegex(@"^[a-z0-9-]{1,64}\.png$")]
    private static partial Regex IconName();
}
