using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace EmberDeck.Services.Remote;

/// <summary>How far the download is: bytes of the archive so far and in all (0 while not known).</summary>
public sealed record AdbDownloadProgress(long Done, long Total);

/// <summary>A download that was refused or failed. <see cref="Code"/> (for the interface): "offline" (no connection),
/// "manifest" (Google's list unreadable or without a Windows platform-tools), "redirect" (sent to another place),
/// "size", "checksum", "archive" (broken, unexpected or escaping paths), "signature" (adb.exe not signed by Google LLC),
/// "disk" (could not write) or "cancelled". Never carries addresses or paths.</summary>
public sealed class AdbDownloadException(string code, Exception? inner = null) : Exception("adb download: " + code, inner)
{
    public string Code { get; } = code;
}

/// <summary>
/// Google's Android SDK Platform-Tools for Windows, loaded only after the person's click ("USB-Verbindung erlauben" with
/// adb missing, or "Android-Werkzeug laden" / "Werkzeug aktualisieren"; ruling R37, never by itself and never shipped):
/// version, size and checksum from Google's repository manifest (<see cref="ManifestUri"/>, the platform-tools package of
/// the stable channel for Windows), the archive only from https://dl.google.com/android/repository/ (a redirect anywhere
/// else is refused), its size and checksum compared while it streams in, only adb.exe, its two DLLs and the NOTICE file
/// extracted (names compared whole, any entry that could leave the folder refuses the archive, sizes limited), adb.exe's
/// Authenticode signature by Google LLC checked before anything runs, then moved into place in one step
/// (tools\platform-tools) and pinned by SHA-256 (<see cref="AdbChoice"/>). Whatever fails, nothing is left behind.
/// </summary>
public sealed partial class AdbDownloader
{
    public const string RepositoryBase = "https://dl.google.com/android/repository/";
    public static readonly Uri ManifestUri = new(RepositoryBase + "repository2-3.xml");
    /// <summary>The files taken from the archive's platform-tools folder (NOTICE: Google's licence notices).</summary>
    public static readonly IReadOnlyList<string> Taken = [.. AdbLocator.Files, "NOTICE.txt"];
    internal const long MaxManifestBytes = 16 * 1024 * 1024;
    internal const long MaxArchiveBytes = 64 * 1024 * 1024;
    internal const long MaxFileBytes = 32 * 1024 * 1024;
    private const int MaxRedirects = 3;
    private static readonly TimeSpan ArchiveTime = TimeSpan.FromMinutes(5);

    private readonly HttpClient _http;
    private readonly Func<string, bool> _signedByGoogle;
    private readonly string _tools;

    /// <param name="http">Without automatic redirects (SafeHttp.Create(publicOnly: true, …, redirects: false)); tests: a
    /// fake handler.</param>
    /// <param name="signedByGoogle">adb.exe carries a valid Authenticode signature by Google LLC.</param>
    /// <param name="tools">The tools folder in EmberDeck's data folder; the result is &lt;tools&gt;\platform-tools.</param>
    public AdbDownloader(HttpClient http, Func<string, bool> signedByGoogle, string tools)
    {
        _http = http ?? throw new ArgumentNullException(nameof(http));
        _signedByGoogle = signedByGoogle ?? throw new ArgumentNullException(nameof(signedByGoogle));
        _tools = tools ?? throw new ArgumentNullException(nameof(tools));
    }

    /// <summary>The folder a finished download lands in.</summary>
    public string Folder => Path.Combine(_tools, "platform-tools");

    /// <summary>The real check: Authenticode with the whole chain (revocation included, except the root) and the signer's
    /// organisation and common name exactly "Google LLC".</summary>
    public static bool GoogleSigned(string path) => Authenticode.SignedBy(path, Authenticode.Signer("Google LLC", "Google LLC"));

    /// <summary>Loads, checks and installs platform-tools; the pin of the installed files.</summary>
    /// <exception cref="AdbDownloadException">Refused or failed (nothing left behind).</exception>
    public async Task<AdbChoice> DownloadAsync(IProgress<AdbDownloadProgress>? progress, CancellationToken cancel)
    {
        var id = Guid.NewGuid().ToString("N")[..12];
        var archive = Path.Combine(_tools, "platform-tools.download-" + id + ".zip");
        var staging = Path.Combine(_tools, "platform-tools.new-" + id);
        try
        {
            var package = Package(await GetLimitedAsync(ManifestUri, MaxManifestBytes, cancel).ConfigureAwait(false));
            progress?.Report(new AdbDownloadProgress(0, package.Size));
            try { Directory.CreateDirectory(_tools); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { throw new AdbDownloadException("disk", ex); }
            await LoadArchiveAsync(package, archive, progress, cancel).ConfigureAwait(false);
            Extract(archive, staging);
            if (!_signedByGoogle(Path.Combine(staging, AdbLocator.ExeName))) throw new AdbDownloadException("signature");
            cancel.ThrowIfCancellationRequested();
            var hashes = AdbLocator.Files.Where(f => File.Exists(Path.Combine(staging, f)))
                .ToDictionary(f => f, f => Hash(Path.Combine(staging, f)), StringComparer.OrdinalIgnoreCase);
            if (hashes.Count != AdbLocator.Files.Count) throw new AdbDownloadException("archive");
            Install(staging);
            return new AdbChoice(Folder, hashes);
        }
        catch (OperationCanceledException ex) when (cancel.IsCancellationRequested) { throw new AdbDownloadException("cancelled", ex); }
        // A request or the archive that took too long.
        catch (OperationCanceledException ex) { throw new AdbDownloadException("offline", ex); }
        catch (HttpRequestException ex) { throw new AdbDownloadException("offline", ex); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { throw new AdbDownloadException("disk", ex); }
        finally
        {
            TryDelete(archive);
            TryDeleteFolder(staging);
        }
    }

    /* ---------------- manifest ---------------- */

    internal sealed record PackageInfo(Uri Url, long Size, string Algorithm, string Checksum);

    /// <summary>The Windows archive of the stable platform-tools package in Google's repository manifest (no DTD, no
    /// external entities): its file name (only a plain *.zip name below the repository), size and checksum (SHA-1 or
    /// SHA-256 in hex, as Google lists it).</summary>
    internal static PackageInfo Package(byte[] manifest)
    {
        XDocument doc;
        try
        {
            using var reader = XmlReader.Create(new MemoryStream(manifest), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = MaxManifestBytes });
            doc = XDocument.Load(reader);
        }
        catch (XmlException ex) { throw new AdbDownloadException("manifest", ex); }
        static string Local(XElement e) => e.Name.LocalName;
        var package = doc.Descendants().Where(e => Local(e) == "remotePackage" && (string?)e.Attribute("path") == "platform-tools")
            .FirstOrDefault(e => e.Elements().Any(c => Local(c) == "channelRef" && (string?)c.Attribute("ref") == "channel-0"))
            ?? throw new AdbDownloadException("manifest");
        var archive = package.Descendants().Where(e => Local(e) == "archive")
            .FirstOrDefault(a => a.Elements().Any(c => Local(c) == "host-os" && c.Value.Trim() == "windows"))
            ?? throw new AdbDownloadException("manifest");
        var complete = archive.Elements().FirstOrDefault(e => Local(e) == "complete") ?? throw new AdbDownloadException("manifest");
        var name = complete.Elements().FirstOrDefault(e => Local(e) == "url")?.Value.Trim() ?? "";
        var sizeText = complete.Elements().FirstOrDefault(e => Local(e) == "size")?.Value.Trim() ?? "";
        var checksum = complete.Elements().FirstOrDefault(e => Local(e) == "checksum");
        var algorithm = ((string?)checksum?.Attribute("type") ?? "sha1").Trim().ToLowerInvariant();
        var hex = checksum?.Value.Trim().ToLowerInvariant() ?? "";
        if (!ArchiveName().IsMatch(name) || !long.TryParse(sizeText, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var size)
            || size <= 0 || size > MaxArchiveBytes || !(algorithm == "sha1" && Sha1Hex().IsMatch(hex) || algorithm == "sha256" && Sha256Hex().IsMatch(hex)))
            throw new AdbDownloadException("manifest");
        return new PackageInfo(new Uri(RepositoryBase + name), size, algorithm, hex);
    }

    [GeneratedRegex(@"^platform-tools[A-Za-z0-9._-]{0,80}\.zip$")]
    private static partial Regex ArchiveName();
    [GeneratedRegex("^[0-9a-f]{40}$")]
    private static partial Regex Sha1Hex();
    [GeneratedRegex("^[0-9a-f]{64}$")]
    private static partial Regex Sha256Hex();

    /* ---------------- transfer ---------------- */

    /// <summary>A place a request may go: https on dl.google.com below /android/repository/ (also after a redirect).</summary>
    internal static bool Allowed(Uri uri) =>
        uri.IsAbsoluteUri && uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && string.Equals(uri.Host, "dl.google.com", StringComparison.OrdinalIgnoreCase)
        && uri.AbsolutePath.StartsWith("/android/repository/", StringComparison.Ordinal) && string.IsNullOrEmpty(uri.UserInfo);

    /// <summary>GET with redirects followed by hand, only to <see cref="Allowed"/> places, at most three.</summary>
    private async Task<HttpResponseMessage> GetAsync(Uri uri, CancellationToken cancel)
    {
        for (var hop = 0; ; hop++)
        {
            if (!Allowed(uri)) throw new AdbDownloadException("redirect");
            var response = await _http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, cancel).ConfigureAwait(false);
            var code = (int)response.StatusCode;
            if (code is >= 300 and < 400)
            {
                var next = response.Headers.Location;
                response.Dispose();
                if (next == null || hop >= MaxRedirects) throw new AdbDownloadException("redirect");
                uri = next.IsAbsoluteUri ? next : new Uri(uri, next);
                continue;
            }
            if (!response.IsSuccessStatusCode)
            {
                response.Dispose();
                throw new AdbDownloadException(response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone ? "manifest" : "offline");
            }
            return response;
        }
    }

    private async Task<byte[]> GetLimitedAsync(Uri uri, long max, CancellationToken cancel)
    {
        using var response = await GetAsync(uri, cancel).ConfigureAwait(false);
        try { return await SafeHttp.ReadLimitedAsync(response.Content, max, cancel).ConfigureAwait(false); }
        catch (InvalidDataException ex) { throw new AdbDownloadException("manifest", ex); }
    }

    /// <summary>Streams the archive to a new file, counting and hashing on the way: more bytes than the manifest says,
    /// fewer at the end, or another checksum refuses it.</summary>
    private async Task LoadArchiveAsync(PackageInfo package, string target, IProgress<AdbDownloadProgress>? progress, CancellationToken cancel)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(ArchiveTime);
        using var response = await GetAsync(package.Url, limit.Token).ConfigureAwait(false);
        if (response.Content.Headers.ContentLength is { } announced && announced != package.Size) throw new AdbDownloadException("size");
        using var hash = IncrementalHash.CreateHash(package.Algorithm == "sha256" ? HashAlgorithmName.SHA256 : HashAlgorithmName.SHA1);
        long done = 0, reported = 0;
        await using (var source = await response.Content.ReadAsStreamAsync(limit.Token).ConfigureAwait(false))
        await using (var file = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            var buffer = new byte[81920];
            int read;
            while ((read = await source.ReadAsync(buffer, limit.Token).ConfigureAwait(false)) > 0)
            {
                done += read;
                if (done > package.Size) throw new AdbDownloadException("size");
                hash.AppendData(buffer, 0, read);
                await file.WriteAsync(buffer.AsMemory(0, read), limit.Token).ConfigureAwait(false);
                if (done - reported >= package.Size / 50 || done == package.Size) { reported = done; progress?.Report(new AdbDownloadProgress(done, package.Size)); }
            }
        }
        if (done != package.Size) throw new AdbDownloadException("size");
        if (!string.Equals(Convert.ToHexStringLower(hash.GetHashAndReset()), package.Checksum, StringComparison.Ordinal)) throw new AdbDownloadException("checksum");
    }

    /* ---------------- archive ---------------- */

    /// <summary>Takes exactly platform-tools/&lt;name&gt; of <see cref="Taken"/> into <paramref name="staging"/>; an entry
    /// whose path is absolute, holds a drive, ".." or a backslash refuses the whole archive. Sizes are counted while
    /// copying (a stated size is not trusted).</summary>
    internal static void Extract(string archive, string staging)
    {
        Directory.CreateDirectory(staging);
        try
        {
            using var zip = ZipFile.OpenRead(archive);
            long total = 0;
            foreach (var entry in zip.Entries)
            {
                var name = entry.FullName;
                if (name.Length == 0 || name.StartsWith('/') || name.Contains('\\') || name.Contains(':') || name.Split('/').Any(part => part == ".."))
                    throw new AdbDownloadException("archive");
                var file = Taken.FirstOrDefault(t => name == "platform-tools/" + t);
                if (file == null) continue;
                var path = Path.Combine(staging, file);
                using var input = entry.Open();
                using var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                var buffer = new byte[81920];
                long written = 0;
                int read;
                while ((read = input.Read(buffer, 0, buffer.Length)) > 0)
                {
                    written += read;
                    total += read;
                    if (written > MaxFileBytes || total > MaxArchiveBytes * 2) throw new AdbDownloadException("archive");
                    output.Write(buffer, 0, read);
                }
            }
        }
        catch (InvalidDataException ex) { throw new AdbDownloadException("archive", ex); }
        if (!File.Exists(Path.Combine(staging, AdbLocator.ExeName))) throw new AdbDownloadException("archive");
    }

    /// <summary>Puts the checked folder in place in one rename; an earlier download moves aside first and comes back if
    /// the rename fails.</summary>
    private void Install(string staging)
    {
        var target = Folder;
        string? old = null;
        if (Directory.Exists(target))
        {
            old = target + ".old-" + Guid.NewGuid().ToString("N")[..12];
            Directory.Move(target, old);
        }
        try { Directory.Move(staging, target); }
        catch
        {
            if (old != null && !Directory.Exists(target)) Directory.Move(old, target);
            throw;
        }
        if (old != null) TryDeleteFolder(old);
    }

    private static string Hash(string path)
    {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        return Convert.ToHexStringLower(SHA256.HashData(stream));
    }

    private static void TryDelete(string path)
    {
        try { if (File.Exists(path)) File.Delete(path); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Info("remote-usb", "download cleanup: " + ex.GetType().Name); }
    }

    private static void TryDeleteFolder(string path)
    {
        try { if (Directory.Exists(path)) Directory.Delete(path, true); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Info("remote-usb", "download cleanup: " + ex.GetType().Name); }
    }
}
