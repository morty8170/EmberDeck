using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;

namespace EmberDeck.Services;

/// <summary>
/// Updates from the GitHub releases of EmberDeck (docs/user-guide.md, "Updates"; privacy: docs/PRIVACY.md).
/// The check asks api.github.com for the latest stable release. Installing downloads that release's silent installer,
/// SHA256SUMS.txt and SHA256SUMS.txt.sig, verifies the list against the release signing key built in here (ECDSA P-256
/// over SHA-256, scripts/release/UpdateSigningKey.ps1) and the installer against the list, and only then runs it. The
/// installer closes EmberDeck, updates it in place (settings stay) and starts it again. Without a valid signature
/// nothing runs. Portable copies and copies with their own data folder only show the notice (they update by hand).
/// Status texts are German like every host text; the interface translates them.
/// </summary>
public sealed class UpdateService : IDisposable
{
    public const string Repository = "morty8170/EmberDeck";
    /// <summary>Public half of the release signing key: X and Y of a P-256 point, base64.</summary>
    internal const string PublicKey = "0vBtEl4fPUS/1FUQnZoahPNNKTomNUkHFFW163IPNdTm3iXZand/b/6qZicZ8rIlJTdA8Aa1Ex3rG7nl5N/UQA==";
    private const long MaxInstaller = 300L << 20, MaxSums = 64 << 10, MaxSignature = 1 << 10;

    private readonly HttpClient _http;
    private readonly byte[] _publicKey;
    private readonly string _current;
    private readonly SemaphoreSlim _busy = new(1, 1);
    private string _status = "idle";
    private string? _latest, _notes, _page, _error;
    private DateTimeOffset? _checkedAt;
    private int? _progress;
    private Dictionary<string, (string url, long size)> _assets = new(StringComparer.Ordinal);

    public event Action? Changed;

    // Redirects are followed by hand (GetAsync below), only over HTTPS and only to GitHub's own hosts.
    public UpdateService() : this(new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromMinutes(10) }, PublicKey, AppInfo.Version) { }
    private static readonly HashSet<string> Hosts = new(StringComparer.OrdinalIgnoreCase) { "api.github.com", "github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com" };
    internal static bool AllowedUrl(Uri url) => url.Scheme == Uri.UriSchemeHttps && url.IsDefaultPort && Hosts.Contains(url.Host);
    private async Task<HttpResponseMessage> GetAsync(string url, HttpCompletionOption option = HttpCompletionOption.ResponseContentRead)
    {
        var target = new Uri(url);
        for (var hop = 0; hop < 6; hop++)
        {
            if (!AllowedUrl(target)) throw new UpdateException("Das Update sollte von einer unbekannten Adresse kommen. Es wurde nichts installiert.");
            var response = await _http.GetAsync(target, option);
            if ((int)response.StatusCode is 301 or 302 or 303 or 307 or 308 && response.Headers.Location is { } next)
            {
                response.Dispose();
                target = next.IsAbsoluteUri ? next : new Uri(target, next);
                continue;
            }
            return response;
        }
        throw new UpdateException("Zu viele Weiterleitungen beim Laden des Updates.");
    }
    internal UpdateService(HttpClient http, string publicKey, string current)
    {
        _http = http;
        _publicKey = string.IsNullOrEmpty(publicKey) ? [] : Convert.FromBase64String(publicKey);
        _current = current;
        // GitHub asks every client for a User-Agent; this one names only the program and its version.
        _http.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("EmberDeck", current));
        _http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
    }

    /// <summary>Installed copies update themselves; portable and test copies only get the notice.</summary>
    public static bool CanInstall => !AppPaths.Isolated && !AppPaths.Portable;
    /// <summary>Automatic checks: once a while after start, then every 12 hours; never in copies with their own data folder.</summary>
    public bool Due => !AppPaths.Isolated && _status is not ("checking" or "downloading" or "verifying" or "installing")
        && (_checkedAt == null ? DateTimeOffset.UtcNow - Started > TimeSpan.FromSeconds(45) : DateTimeOffset.UtcNow - _checkedAt > TimeSpan.FromHours(12));
    private static readonly DateTimeOffset Started = DateTimeOffset.UtcNow;

    public JsonObject Snapshot() => new()
    {
        ["status"] = _status, ["current"] = _current, ["latest"] = _latest, ["notes"] = _notes, ["page"] = _page,
        ["error"] = _error, ["checkedAt"] = _checkedAt, ["progress"] = _progress, ["canInstall"] = CanInstall,
    };

    /// <summary>
    /// Automatic checks unless the update mode is "off" (settings.updateMode "auto" | "manual" | "off", missing =
    /// "auto"; profiles before 0.17: updateCheck false = off). Installing in mode "auto" is started by the interface
    /// after its countdown, through the same "update.install" as by hand.
    /// </summary>
    public static bool Enabled(JsonNode? profile)
    {
        try
        {
            var settings = profile?["settings"];
            if (settings?["updateMode"] is JsonValue mode && mode.TryGetValue<string>(out var name)) return name != "off";
            return settings?["updateCheck"] is not JsonValue value || !value.TryGetValue<bool>(out var on) || on;
        }
        catch (InvalidOperationException) { return true; }
    }

    public async Task<JsonObject> CheckAsync()
    {
        if (!await _busy.WaitAsync(0)) return Snapshot();
        try
        {
            Set("checking");
            using var response = await GetAsync($"https://api.github.com/repos/{Repository}/releases/latest");
            if (response.StatusCode == HttpStatusCode.NotFound) { _latest = null; _checkedAt = DateTimeOffset.UtcNow; Set("current"); return Snapshot(); }
            if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests) throw new UpdateException("GitHub begrenzt gerade die Anfragen. Später erneut versuchen.");
            response.EnsureSuccessStatusCode();
            var release = JsonNode.Parse(await ReadLimitedAsync(response, 1 << 20)) ?? throw new UpdateException("Antwort von GitHub ist nicht lesbar.");
            Apply(release);
            _checkedAt = DateTimeOffset.UtcNow;
            Set(_latest != null && IsNewer(_latest, _current) ? "available" : "current");
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or UpdateException or JsonException or InvalidOperationException)
        {
            Log.Error("update-check", ex);
            _checkedAt = DateTimeOffset.UtcNow;
            Fail(ex is UpdateException ? ex.Message : "Update-Prüfung fehlgeschlagen. Verbindung prüfen und erneut versuchen.");
        }
        finally { _busy.Release(); }
        return Snapshot();
    }

    /// <summary>Reads a release: stable "vX.Y.Z" only, download links and the page only from this repository.</summary>
    internal void Apply(JsonNode release)
    {
        var tag = release["tag_name"]?.GetValue<string>() ?? "";
        if (release["draft"]?.GetValue<bool>() == true || release["prerelease"]?.GetValue<bool>() == true || !TryVersion(tag, out var version)) { _latest = null; return; }
        _latest = version;
        var notes = release["body"]?.GetValue<string>() ?? "";
        _notes = notes.Length > 4000 ? notes[..4000] + " …" : notes;
        var page = release["html_url"]?.GetValue<string>();
        _page = page != null && page.StartsWith($"https://github.com/{Repository}/releases/", StringComparison.Ordinal) ? page : null;
        _assets = new(StringComparer.Ordinal);
        var prefix = $"https://github.com/{Repository}/releases/download/v{version}/";
        foreach (var asset in release["assets"]?.AsArray() ?? [])
        {
            var name = asset?["name"]?.GetValue<string>();
            var url = asset?["browser_download_url"]?.GetValue<string>();
            var size = asset?["size"]?.GetValue<long>() ?? 0;
            if (name != null && url == prefix + Uri.EscapeDataString(name)) _assets[name] = (url, size);
        }
    }

    /// <summary>Downloads, verifies and runs the update. Returns the state; on success the installer takes over.</summary>
    public async Task<JsonObject> InstallAsync()
    {
        if (!CanInstall) throw new InvalidOperationException("Diese Kopie aktualisiert sich nicht selbst (portable Kopie oder eigener Datenordner). Bitte die neue Version von GitHub laden.");
        if (_status != "available" || _latest == null) throw new InvalidOperationException("Kein Update verfügbar.");
        if (!await _busy.WaitAsync(0)) return Snapshot();
        FileStream? locked = null;
        try
        {
            var version = _latest;
            var installerName = $"EmberDeck-Setup-{version}-silent.exe";
            // A fresh folder with an unpredictable name; older update downloads are removed first.
            var root = AppPaths.FilePath("updates");
            Directory.CreateDirectory(root);
            foreach (var old in Directory.EnumerateDirectories(root)) try { Directory.Delete(old, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            var folder = Path.Combine(root, version + "-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(8)).ToLowerInvariant());
            Directory.CreateDirectory(folder);
            Set("downloading", 0);
            var sums = await DownloadAsync("SHA256SUMS.txt", MaxSums, null);
            var signature = await DownloadAsync("SHA256SUMS.txt.sig", MaxSignature, null);
            var installer = Path.Combine(folder, installerName);
            await using (var file = new FileStream(installer, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                await DownloadToAsync(installerName, MaxInstaller, file);
            Set("verifying");
            // The installer stays locked against changes from the check until Windows has started it.
            locked = new FileStream(installer, FileMode.Open, FileAccess.Read, FileShare.Read);
            Verify(sums, signature, installerName, await SHA256.HashDataAsync(locked));
            Set("installing");
            Launch(installer, folder);
            return Snapshot();
        }
        catch (System.ComponentModel.Win32Exception ex) when (ex.NativeErrorCode == 1223)
        {
            Set("available"); _error = "Update abgebrochen: Die Windows-Bestätigung wurde abgelehnt."; Changed?.Invoke();
            return Snapshot();
        }
        // The installer is not code-signed yet: with Smart App Control on, Windows refuses to start it.
        catch (System.ComponentModel.Win32Exception ex) when (AppControl.Blocked(ex))
        {
            Log.Error("update-install", ex);
            AppControl.Record("update", ex);
            Fail(AppControl.UpdateMessage);
            return Snapshot();
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or UpdateException or IOException or UnauthorizedAccessException or CryptographicException or FormatException or System.ComponentModel.Win32Exception)
        {
            Log.Error("update-install", ex);
            Fail(ex is UpdateException ? ex.Message : "Update fehlgeschlagen. Nichts wurde verändert; später erneut versuchen oder die neue Version von GitHub laden.");
            return Snapshot();
        }
        finally { locked?.Dispose(); _busy.Release(); }
    }

    /// <summary>Signature of SHA256SUMS.txt, then the installer's hash from that list. Throws when anything does not match.</summary>
    internal void Verify(byte[] sums, byte[] signature, string installerName, byte[] installerHash)
    {
        if (_publicKey.Length != 64) throw new UpdateException("Diese Version kann Updates nicht prüfen. Bitte die neue Version von GitHub laden.");
        var raw = Convert.FromBase64String(System.Text.Encoding.ASCII.GetString(signature).Trim());
        using var ecdsa = ECDsa.Create(new ECParameters { Curve = ECCurve.NamedCurves.nistP256, Q = new ECPoint { X = _publicKey[..32], Y = _publicKey[32..] } });
        if (raw.Length != 64 || !ecdsa.VerifyData(sums, raw, HashAlgorithmName.SHA256))
            throw new UpdateException("Die Signatur des Updates ist ungültig. Es wurde nichts installiert.");
        var expected = System.Text.Encoding.UTF8.GetString(sums).Split('\n')
            .Select(line => line.Trim().Split((char[])[' ', '\t'], 2, StringSplitOptions.RemoveEmptyEntries))
            .FirstOrDefault(parts => parts.Length == 2 && parts[1].Trim() == installerName)?[0];
        if (expected == null) throw new UpdateException("Das Update enthält keine Prüfsumme für den Installer. Es wurde nichts installiert.");
        if (!string.Equals(expected, Convert.ToHexString(installerHash), StringComparison.OrdinalIgnoreCase))
            throw new UpdateException("Die Prüfsumme des Installers stimmt nicht. Es wurde nichts installiert.");
    }

    /// <summary>The release page, only when it lies in this repository.</summary>
    public object OpenPage()
    {
        if (_page == null) throw new InvalidOperationException("Keine Release-Seite bekannt.");
        Process.Start(new ProcessStartInfo(_page) { UseShellExecute = true });
        return true;
    }

    private void Launch(string installer, string folder)
    {
        // Same scope as the installed copy; the engine closes EmberDeck, updates it and starts it again. /VERYSILENT: no
        // setup window on the main screen, the interface shows its own "installing" screen instead.
        // Never started with "runas": the engine elevates itself (UAC) and then still knows the signed-in user, so it
        // starts EmberDeck again WITHOUT admin rights. Started elevated, Inno had no original user and EmberDeck came back
        // with admin rights, where the owner check of the Discord pipe (and other per-user checks) refuse the connection.
        var log = Path.Combine(folder, "setup.log");
        var args = $"/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOCANCEL /LANG={(Loc.English ? "english" : "german")} {(AppInfo.PerUser ? "/CURRENTUSER" : "/ALLUSERS")} /LOG=\"{log}\"";
        var start = new ProcessStartInfo(installer, args) { UseShellExecute = true, WorkingDirectory = folder };
        var process = Process.Start(start) ?? throw new UpdateException("Der Installer konnte nicht gestartet werden.");
        // When the engine ends while this EmberDeck still runs, nothing was installed (UAC declined, engine error).
        _ = Task.Run(() =>
        {
            int code;
            using (process) { process.WaitForExit(); code = process.ExitCode; }
            if (_status != "installing") return;
            Set("available");
            _error = code is 0 ? null : "Update nicht installiert: Die Windows-Bestätigung wurde abgelehnt oder der Installer ist ausgestiegen (Protokoll im Ordner „updates“).";
            Changed?.Invoke();
        });
    }

    private async Task<byte[]> DownloadAsync(string name, long limit, Stream? target)
    {
        using var memory = new MemoryStream();
        await DownloadToAsync(name, limit, memory);
        return memory.ToArray();
    }
    private async Task DownloadToAsync(string name, long limit, Stream target)
    {
        if (!_assets.TryGetValue(name, out var asset)) throw new UpdateException($"Im Release fehlt die Datei {name}. Es wurde nichts installiert.");
        if (asset.size > limit) throw new UpdateException($"Die Datei {name} ist unerwartet groß. Es wurde nichts installiert.");
        using var response = await GetAsync(asset.url, HttpCompletionOption.ResponseHeadersRead);
        response.EnsureSuccessStatusCode();
        await using var source = await response.Content.ReadAsStreamAsync();
        var buffer = new byte[81920];
        long total = 0; int read;
        while ((read = await ReadWithIdleLimitAsync(source, buffer, DownloadIdleLimit)) > 0)
        {
            total += read;
            if (total > limit) throw new UpdateException($"Die Datei {name} ist unerwartet groß. Es wurde nichts installiert.");
            await target.WriteAsync(buffer.AsMemory(0, read));
            if (asset.size > 0 && limit == MaxInstaller)
            {
                var percent = (int)(total * 100 / asset.size);
                if (percent != _progress) { _progress = percent; Changed?.Invoke(); }
            }
        }
        if (asset.size > 0 && total != asset.size) throw new UpdateException($"Die Datei {name} wurde nicht vollständig geladen. Es wurde nichts installiert.");
    }

    /// <summary>A download may be slow but must not stand still: no data for this long ends it (no total limit, a
    /// large installer on a slow line keeps going).</summary>
    internal static readonly TimeSpan DownloadIdleLimit = TimeSpan.FromSeconds(30);
    internal static async Task<int> ReadWithIdleLimitAsync(Stream source, Memory<byte> buffer, TimeSpan idle)
    {
        using var quiet = new CancellationTokenSource(idle);
        try { return await source.ReadAsync(buffer, quiet.Token); }
        catch (OperationCanceledException) when (quiet.IsCancellationRequested) { throw new UpdateException("Der Download ist stehen geblieben. Es wurde nichts installiert; später erneut versuchen."); }
    }

    private static async Task<string> ReadLimitedAsync(HttpResponseMessage response, int limit)
    {
        var bytes = await response.Content.ReadAsByteArrayAsync();
        if (bytes.Length > limit) throw new UpdateException("Antwort von GitHub ist zu groß.");
        return System.Text.Encoding.UTF8.GetString(bytes);
    }

    internal static bool TryVersion(string tag, out string version)
    {
        version = tag.StartsWith('v') ? tag[1..] : tag;
        return System.Text.RegularExpressions.Regex.IsMatch(version, @"^\d{1,4}\.\d{1,4}\.\d{1,4}$");
    }
    internal static bool IsNewer(string candidate, string current) =>
        Version.TryParse(candidate, out var a) && Version.TryParse(current.Split('-', '+')[0], out var b) && a > b;

    private void Set(string status, int? progress = null) { _status = status; _progress = progress; if (status != "error") _error = null; Changed?.Invoke(); }
    private void Fail(string message) { _status = _latest != null && IsNewer(_latest, _current) ? "available" : "error"; _error = message; _progress = null; Changed?.Invoke(); }

    public void Dispose() { _http.Dispose(); _busy.Dispose(); }

    /// <summary>A failure with a message for the person (German like every host text).</summary>
    private sealed class UpdateException(string message) : Exception(message);
}
