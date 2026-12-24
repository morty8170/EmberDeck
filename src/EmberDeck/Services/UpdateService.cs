using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;

namespace EmberDeck.Services;

/// <summary>Starts the verified installer. Behind an interface so tests can see what would run without running it.</summary>
internal interface IInstallerLauncher
{
    /// <summary>Starts the installer (throws like <see cref="Process.Start(ProcessStartInfo)"/>, e.g. Win32Exception 1223
    /// when Windows refuses) and returns a task that ends with its exit code.</summary>
    Task<int> Start(ProcessStartInfo start);
}

internal sealed class ProcessLauncher : IInstallerLauncher
{
    public Task<int> Start(ProcessStartInfo start)
    {
        var process = Process.Start(start) ?? throw new InvalidOperationException("Der Installer konnte nicht gestartet werden.");
        return Task.Run(() => { using (process) { process.WaitForExit(); return process.ExitCode; } });
    }
}

/// <summary>
/// Updates from the GitHub releases of EmberDeck (docs/user-guide.md, "Updates"; privacy: docs/PRIVACY.md).
/// The check asks api.github.com for the latest stable release. Installing downloads that release's silent installer,
/// SHA256SUMS.txt and SHA256SUMS.txt.sig, verifies the list against a release signing key built in here (ECDSA P-256
/// over SHA-256, scripts/release/UpdateSigningKey.ps1; the active key or the offline reserve key) and the installer
/// against the list (once EmberDeck is code-signed, also the installer's Windows signature: same publisher as the running
/// copy), and only then runs it. Since 0.32 the download and check happen in the background as soon as a newer version
/// is known (PrepareAsync); the interface offers or starts the installation only then, and it is checked once more right
/// before it runs. The installer closes EmberDeck, updates it in place (settings stay) and
/// starts it again. Without a valid signature nothing runs. Portable copies and copies with their own data folder only
/// show the notice (they update by hand). Status texts are German like every host text; the interface translates them.
/// </summary>
public sealed class UpdateService : IDisposable
{
    /// <summary>The repository releases come from (one source: AppInfo.Repository, from EmberDeck.csproj).</summary>
    public static string Repository => AppInfo.Repository;
    /// <summary>Public half of the release signing key: X and Y of a P-256 point, base64.</summary>
    internal const string PublicKey = "0vBtEl4fPUS/1FUQnZoahPNNKTomNUkHFFW163IPNdTm3iXZand/b/6qZicZ8rIlJTdA8Aa1Ex3rG7nl5N/UQA==";
    /// <summary>Public half of the offline reserve key (UpdateSigningKey.ps1 -NewReserve; empty until it exists). A release
    /// signed with it is accepted as well, so a lost or compromised active key can be replaced without a manual reinstall.</summary>
    internal const string ReservePublicKey = "";
    private const long MaxInstaller = 300L << 20, MaxSums = 64 << 10, MaxSignature = 1 << 10;
    /// <summary>Automatic installation only for releases at least this old: time to pull a broken release first.</summary>
    internal static readonly TimeSpan MinimumAge = TimeSpan.FromMinutes(30);
    /// <summary>The checks that come by themselves (GitHub allows 60 questions an hour without an account, per connection).</summary>
    internal static readonly TimeSpan Interval = TimeSpan.FromMinutes(30);
    /// <summary>After a failed check or download again after the first, doubling up to the last (<see cref="Backoff"/>).</summary>
    private static readonly TimeSpan FirstRetry = TimeSpan.FromMinutes(30), LastRetry = TimeSpan.FromHours(4);
    /// <summary>GitHub limits the requests (403, 429): not again before its next hour.</summary>
    private static readonly TimeSpan LimitPause = TimeSpan.FromHours(1);
    /// <summary>Asked again this soon: after sleep, and when an answer came during a download or an installation.</summary>
    private static readonly TimeSpan Soon = TimeSpan.FromMinutes(1);
    /// <summary>The message of a failed installation stays this long whatever the checks find: it holds back the countdown of
    /// mode "auto", so a declined Windows confirmation is not asked for again every half hour.</summary>
    private static readonly TimeSpan FailedInstallPause = TimeSpan.FromHours(12);
    private const string SumsName = "SHA256SUMS.txt", SignatureName = "SHA256SUMS.txt.sig", AttemptName = "attempt.json";

    private readonly HttpClient _http;
    private readonly byte[][] _publicKeys;
    private readonly string _current;
    private readonly SemaphoreSlim _busy = new(1, 1);
    private string _status = "idle";
    private string? _latest, _notes, _page, _error, _failedVersion, _deferred;
    /// <summary>The download in the background (<see cref="PrepareAsync"/>): null (not yet), "loading", "ready" (verified
    /// installer on disk) or "failed" (tried again later; "Jetzt aktualisieren" then loads in the foreground as before).</summary>
    private string? _prepared;
    private DateTimeOffset? _checkedAt, _publishedAt, _nextCheckAt, _prepareAt;
    /// <summary>When the installation failed that <see cref="_error"/> is about; null while the message is about a check.</summary>
    private DateTimeOffset? _installFailedAt;
    /// <summary>GitHub limits the requests: no check by itself before this, not even after sleep.</summary>
    private DateTimeOffset? _limitedUntil;
    private int _failedChecks, _failedPrepares, _withoutKnown;
    /// <summary>A check that came by itself waits for GitHub (<see cref="CheckQuietlyAsync"/>).</summary>
    private bool _asking;
    /// <summary>GitHub's mark (ETag) of the answer everything known comes from; the next check asks only for something newer.
    /// Kept in memory only.</summary>
    private EntityTagHeaderValue? _mark;
    private Task _installer = Task.CompletedTask;
    private int? _progress;
    private Dictionary<string, (string url, long size)> _assets = new(StringComparer.Ordinal);

    public event Action? Changed;

    // Seams for tests; the app uses the defaults.
    internal Func<DateTimeOffset> Now { get; init; } = () => DateTimeOffset.UtcNow;
    internal IInstallerLauncher Launcher { get; init; } = new ProcessLauncher();
    internal Func<string> UpdatesRoot { get; init; } = () => AppPaths.FilePath("updates");
    internal Func<bool> Installable { get; init; } = () => CanInstall;
    internal Func<bool> Isolated { get; init; } = () => AppPaths.Isolated;
    internal Func<bool> PerUser { get; init; } = () => AppInfo.PerUser;
    internal TimeSpan IdleLimit { get; init; } = DownloadIdleLimit;
    /// <summary>The Windows signer of this running EmberDeck (organisation and common name), read when an update is
    /// installed. Null while EmberDeck is not code-signed: then the signed checksum list alone decides.</summary>
    internal Func<(string? Organization, string CommonName)?> RunningPublisher { get; init; } = () => Authenticode.ValidSigner(Environment.ProcessPath);

    // Redirects are followed by hand (GetAsync below), only over HTTPS and only to GitHub's own hosts. The client comes
    // from the shared factory (connection time limit, renewed connections after a network change).
    public UpdateService() : this(SafeHttp.Create(publicOnly: false, TimeSpan.FromMinutes(10), redirects: false), [PublicKey, ReservePublicKey], AppInfo.Version)
    {
        ReviewAttempt();
    }
    private static readonly HashSet<string> Hosts = new(StringComparer.OrdinalIgnoreCase) { "api.github.com", "github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com" };
    internal static bool AllowedUrl(Uri url) => url.Scheme == Uri.UriSchemeHttps && url.IsDefaultPort && Hosts.Contains(url.Host);
    /// <param name="mark">Asks only for something newer than the answer with this ETag (If-None-Match; 304: nothing newer).</param>
    private async Task<HttpResponseMessage> GetAsync(string url, HttpCompletionOption option = HttpCompletionOption.ResponseContentRead, EntityTagHeaderValue? mark = null)
    {
        var target = new Uri(url);
        for (var hop = 0; hop < 6; hop++)
        {
            if (!AllowedUrl(target)) throw new UpdateException("Das Update sollte von einer unbekannten Adresse kommen. Es wurde nichts installiert.");
            using var request = new HttpRequestMessage(HttpMethod.Get, target) { Version = _http.DefaultRequestVersion, VersionPolicy = _http.DefaultVersionPolicy };
            if (mark != null) request.Headers.IfNoneMatch.Add(mark);
            var response = await _http.SendAsync(request, option);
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
    internal UpdateService(HttpClient http, string publicKey, string current) : this(http, [publicKey], current) { }
    internal UpdateService(HttpClient http, string[] publicKeys, string current)
    {
        _http = http;
        _publicKeys = publicKeys.Where(k => !string.IsNullOrEmpty(k)).Select(Convert.FromBase64String).ToArray();
        _current = current;
        // GitHub asks every client for a User-Agent; this one names only the program, its version and its repository
        // (the factory's), or the program and version for a client from a test.
        if (_http.DefaultRequestHeaders.UserAgent.Count == 0) _http.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("EmberDeck", current));
        _http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
    }

    /// <summary>Installed copies update themselves; portable and test copies only get the notice.</summary>
    public static bool CanInstall => !AppPaths.Isolated && !AppPaths.Portable;
    /// <summary>Automatic checks (<see cref="CheckQuietlyAsync"/>): once a while after start, then every 30 minutes. After a
    /// failed check (offline at start, GitHub not reachable) again after 30 minutes, then 1, 2 and at most 4 hours; when GitHub
    /// limits the requests, an hour at least. Never while an update loads or installs, and never in copies with their own data
    /// folder.</summary>
    public bool Due => !Isolated() && !_asking && _status is not ("checking" or "downloading" or "verifying" or "installing") && _prepared != "loading"
        && (_nextCheckAt is { } next ? Now() >= next : Now() - Started > TimeSpan.FromSeconds(45));
    private static readonly DateTimeOffset Started = DateTimeOffset.UtcNow;

    /// <summary>Back from sleep: the network is usually up again a moment later, so check once soon.</summary>
    public void Resumed()
    {
        if (_nextCheckAt == null) return;
        var soon = Now() + Soon;
        _nextCheckAt = _limitedUntil is { } limit && limit > soon ? limit : soon;
    }

    /// <summary>A newer version than this one is known.</summary>
    private bool Known => _latest != null && IsNewer(_latest, _current);

    private static TimeSpan Backoff(int failures)
    {
        var wait = TimeSpan.FromTicks(FirstRetry.Ticks << Math.Min(failures - 1, 5));
        return wait < LastRetry ? wait : LastRetry;
    }

    public JsonObject Snapshot() => new()
    {
        ["status"] = _status, ["current"] = _current, ["latest"] = _latest, ["notes"] = _notes, ["page"] = _page,
        ["error"] = _error, ["checkedAt"] = _checkedAt, ["progress"] = _progress, ["canInstall"] = Installable(),
        ["publishedAt"] = _publishedAt, ["failedVersion"] = _failedVersion, ["deferred"] = _deferred, ["perUser"] = PerUser(),
        ["prepared"] = _prepared, ["prepareFailures"] = _failedPrepares, ["installFailed"] = _installFailedAt != null,
    };
    /// <summary>Background attempts that failed in a row before mode "auto" downloads in the foreground (with the
    /// "installing" screen); until then it waits for the quiet retries. The notice of mode "manual" does not wait.</summary>
    internal const int AutoForegroundAfter = 3;

    // Checking is always on (since 0.32 there is no mode "Aus" any more; settings.updateMode is "auto" or "manual" and
    // decides only what happens with a verified download). Installing in mode "auto" is started by the interface after
    // its countdown, through the same "update.install" (with "automatic") as by hand.

    /// <summary>A newer version is known and installable but not yet downloaded and verified: the regular update starts
    /// <see cref="PrepareAsync"/>. After a failed attempt again after 30 minutes, then 1, 2 and at most 4 hours.</summary>
    public bool PrepareDue => Installable() && !Isolated() && _status == "available" && _latest != null
        && _prepared is not ("loading" or "ready") && (_prepareAt == null || Now() >= _prepareAt);

    /// <summary>
    /// Downloads and verifies the available version in the background, without the "installing" screen and without an
    /// error for the person: only then does mode "manual" show its notice and mode "auto" its countdown, and installing
    /// starts at once. A kept download of this version is checked again instead of loading it twice. A copy that does not
    /// match is thrown away. Nothing runs here.
    /// </summary>
    public async Task PrepareAsync()
    {
        if (!PrepareDue || !await _busy.WaitAsync(0)) return;
        try
        {
            if (_status != "available" || _latest is not { } version) return;
            _prepared = "loading"; _progress = 0; Changed?.Invoke();
            var (folder, installer) = await DownloadOrKeptAsync(version, foreground: false);
            await using (await VerifiedAsync(folder, installer, version)) { }
            // A message of an earlier foreground attempt no longer applies: the verified installer is ready (until then
            // it held back the automatic countdown until the next check).
            _prepared = "ready"; _failedPrepares = 0; _prepareAt = null; _error = null; _installFailedAt = null;
        }
        catch (ObjectDisposedException) { _prepared = null; return; } // EmberDeck is closing
        catch (Exception ex)
        {
            // Every other error counts as a failed attempt (none may leave "loading" behind, which would block the
            // notice, the countdown and "Jetzt aktualisieren" until the next start).
            if (ex is HttpRequestException or TaskCanceledException or UpdateException or IOException) Log.Warn("update-prepare", ex);
            else Log.Error("update-prepare", ex);
            _prepared = "failed";
            _prepareAt = Now() + Backoff(++_failedPrepares);
        }
        finally
        {
            _progress = null;
            try { _busy.Release(); Changed?.Invoke(); } catch (ObjectDisposedException) { /* EmberDeck closed during the download: nobody waits for it any more */ }
        }
    }

    /// <summary>What GitHub answered: a release, none at all (404), or nothing newer than the answer with the mark (304).</summary>
    private sealed record Answer(JsonNode? Release, EntityTagHeaderValue? Mark, bool Same = false);

    private async Task<Answer> AskAsync()
    {
        using var response = await GetAsync($"https://api.github.com/repos/{Repository}/releases/latest", HttpCompletionOption.ResponseHeadersRead, _mark);
        if (response.StatusCode == HttpStatusCode.NotModified && _mark != null) return new(null, _mark, Same: true);
        if (response.StatusCode == HttpStatusCode.NotFound) return new(null, null);
        if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests) throw new RateLimitException();
        response.EnsureSuccessStatusCode();
        var release = JsonNode.Parse(await ReadLimitedAsync(response, 1 << 20)) ?? throw new UpdateException("Antwort von GitHub ist nicht lesbar.");
        return new(release, response.Headers.ETag);
    }

    /// <summary>Without its repository this build would ask GitHub for nothing and report "current": say so instead.</summary>
    private static void NeedRepository()
    {
        if (Repository.Length == 0) throw new UpdateException("Diese Version kann Updates nicht prüfen. Bitte die neue Version von GitHub laden.");
    }

    private static bool CheckFailed(Exception ex) => ex is HttpRequestException or TaskCanceledException or IOException or UpdateException or JsonException or FormatException or InvalidOperationException;
    private static string CheckMessage(Exception ex) => ex is UpdateException ? ex.Message : "Update-Prüfung fehlgeschlagen. Verbindung prüfen und erneut versuchen.";

    /// <summary>"Jetzt suchen": says that it searches, and takes over whatever GitHub answers.</summary>
    public async Task<JsonObject> CheckAsync()
    {
        if (_status == "installing" || !await _busy.WaitAsync(0)) return Snapshot();
        try
        {
            NeedRepository();
            Set("checking");
            TakeOver(await AskAsync());
            Checked();
            Set(Known ? "available" : "current");
        }
        catch (Exception ex) when (CheckFailed(ex))
        {
            Log.Error("update-check", ex);
            Checked(ex);
            Fail(CheckMessage(ex));
        }
        finally { _busy.Release(); }
        return Snapshot();
    }

    /// <summary>
    /// The check that comes by itself (<see cref="Due"/>). Nobody asked for it, so it never stands in the way: a known version
    /// with its download, its notice and a running countdown stays exactly as it is while GitHub is asked and when it does not
    /// answer, and an installation started meanwhile goes on. Only a newer version takes its place – or none, once GitHub
    /// twice in a row no longer names it (a release taken back; a single such answer may come from a copy that is behind).
    /// </summary>
    public async Task CheckQuietlyAsync()
    {
        if (_asking) return;
        _asking = true;
        try
        {
            NeedRepository();
            var answer = await AskAsync();
            // A download, an installation or a check by hand has begun meanwhile: it goes on undisturbed, GitHub is asked again.
            // (While the installer runs nothing holds _busy any more.)
            if (_status == "installing" || !_busy.Wait(0)) { _nextCheckAt = Now() + Soon; return; }
            try { Learn(answer); }
            finally { _busy.Release(); }
        }
        catch (ObjectDisposedException) { /* EmberDeck is closing */ }
        catch (Exception ex) when (CheckFailed(ex))
        {
            Log.Error("update-check", ex);
            // Something else runs, or a version is known: only the time of the next check changes.
            var quiet = Known || _status is not ("idle" or "current" or "error");
            Checked(ex, shown: !quiet);
            if (!quiet && _error != CheckMessage(ex)) Fail(CheckMessage(ex));
        }
        finally { _asking = false; }
    }

    /// <summary>Takes over what a quiet check found, and tells it only when something is different now.</summary>
    private void Learn(Answer answer)
    {
        var before = _latest;
        var gone = !answer.Same && Known && (StableVersion(answer.Release) is not { } version || SemVer.Compare(version, _latest!) < 0);
        _withoutKnown = gone ? _withoutKnown + 1 : 0;
        if (!gone || _withoutKnown > 1) TakeOver(answer);
        Checked();
        // The message of a failed check is settled now; the one of a failed installation stays for a while.
        var settled = _error != null && (_installFailedAt is not { } failed || Now() - failed >= FailedInstallPause);
        var status = Known ? "available" : "current";
        if (settled || status != _status || _latest != before) Set(status);
    }

    /// <summary>Everything known comes from this answer from now on.</summary>
    private void TakeOver(Answer answer)
    {
        _withoutKnown = 0;
        if (answer.Same) return;
        if (answer.Release is { } release) Apply(release); else Forget();
        _mark = answer.Mark;
    }

    /// <param name="shown">Whether the person sees this as the last check (not a quiet one that failed).</param>
    private void Checked(Exception? failure = null, bool shown = true)
    {
        var now = Now();
        if (shown) _checkedAt = now;
        if (failure == null) { _failedChecks = 0; _limitedUntil = null; _nextCheckAt = now + Interval; return; }
        _nextCheckAt = now + Backoff(++_failedChecks);
        if (failure is not RateLimitException) return;
        _limitedUntil = now + LimitPause;
        if (_nextCheckAt < _limitedUntil) _nextCheckAt = _limitedUntil;
    }

    /// <summary>The version of a stable release "vX.Y.Z"; null for a draft, a pre-release, any other name and none at all.</summary>
    private static string? StableVersion(JsonNode? release) =>
        release != null && release["draft"]?.GetValue<bool>() != true && release["prerelease"]?.GetValue<bool>() != true
        && TryVersion(release["tag_name"]?.GetValue<string>() ?? "", out var version) ? version : null;

    /// <summary>No release is known, and nothing about a download of one.</summary>
    private void Forget()
    {
        _latest = null; _publishedAt = null;
        _deferred = null; _prepared = null; _prepareAt = null; _failedPrepares = 0;
    }

    /// <summary>Reads a release: stable "vX.Y.Z" only, download links and the page only from this repository. One that cannot
    /// be read (throws) changes nothing.</summary>
    internal void Apply(JsonNode release)
    {
        var version = StableVersion(release);
        if (version == null) { Forget(); return; }
        // Without a publication time the interface never installs automatically (only by hand).
        DateTimeOffset? publishedAt = release["published_at"] is JsonValue published && published.TryGetValue<string>(out var text)
            && DateTimeOffset.TryParse(text, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal, out var at) ? at : null;
        var notes = release["body"]?.GetValue<string>() ?? "";
        var page = release["html_url"]?.GetValue<string>();
        var assets = new Dictionary<string, (string url, long size)>(StringComparer.Ordinal);
        var prefix = $"https://github.com/{Repository}/releases/download/v{version}/";
        foreach (var asset in release["assets"]?.AsArray() ?? [])
        {
            var name = asset?["name"]?.GetValue<string>();
            var url = asset?["browser_download_url"]?.GetValue<string>();
            var size = asset?["size"]?.GetValue<long>() ?? 0;
            if (name != null && url == prefix + Uri.EscapeDataString(name)) assets[name] = (url, size);
        }
        if (version != _latest) Forget();
        _latest = version;
        _publishedAt = publishedAt;
        _notes = notes.Length > 4000 ? notes[..4000] + " …" : notes;
        _page = page != null && page.StartsWith($"https://github.com/{Repository}/releases/", StringComparison.Ordinal) ? page : null;
        _assets = assets;
    }

    /// <summary>
    /// Downloads, verifies and runs the update. Returns the state; on success the installer takes over. A verified
    /// installer of the same version that is still on disk (after a failed attempt or a postponed automatic update) is
    /// checked again and used without a new download. <paramref name="automatic"/> (the countdown of mode "auto", a phone
    /// or tablet): when <paramref name="gameRunning"/> reports a game right before the start, nothing runs and the update
    /// waits. <paramref name="only"/>: exactly this version or none (a phone or tablet confirms the one it was shown).
    /// </summary>
    public async Task<JsonObject> InstallAsync(bool automatic = false, Func<bool>? gameRunning = null, string? only = null)
    {
        if (!Installable()) throw new InvalidOperationException("Diese Kopie aktualisiert sich nicht selbst (portable Kopie oder eigener Datenordner). Bitte die neue Version von GitHub laden.");
        // A second tap (or the countdown) while this update is already loading, being checked or installing changes
        // nothing and is no error (until 0.25 it reported "Kein Update verfügbar.").
        if (_status is "downloading" or "verifying" or "installing" || !await _busy.WaitAsync(0)) return Snapshot();
        if (_status != "available" || _latest == null || (only != null && only != _latest)) { _busy.Release(); throw new InvalidOperationException("Kein Update verfügbar."); }
        FileStream? locked = null;
        try
        {
            var version = _latest;
            var root = UpdatesRoot();
            _deferred = null;
            var (folder, installer) = await DownloadOrKeptAsync(version, foreground: true);
            Set("verifying");
            // The installer stays locked against changes from the check until it has ended (also across the elevated
            // restart Windows does after the UAC prompt): FileShare.Read lets Windows run it, nobody can replace it.
            try { locked = await VerifiedAsync(folder, installer, version); }
            catch (UpdateException) { _prepared = null; throw; }
            // Mode "auto" never starts while a game runs, also not when the game started during the download.
            if (automatic && gameRunning?.Invoke() == true)
            {
                _deferred = "game";
                Set("available");
                return Snapshot();
            }
            Set("installing");
            WriteAttempt(root, version);
            Launch(installer, folder, locked, version);
            locked = null; // handed over: released when the installer has ended
            return Snapshot();
        }
        catch (System.ComponentModel.Win32Exception ex) when (ex.NativeErrorCode == 1223)
        {
            ForgetAttempt();
            FailInstall("Update abgebrochen: Die Windows-Bestätigung wurde abgelehnt.");
            return Snapshot();
        }
        // The installer is not code-signed yet: with Smart App Control on, Windows refuses to start it.
        catch (System.ComponentModel.Win32Exception ex) when (AppControl.Blocked(ex))
        {
            ForgetAttempt();
            Log.Error("update-install", ex);
            AppControl.Record("update", ex);
            FailInstall(AppControl.UpdateMessage);
            return Snapshot();
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or UpdateException or IOException or UnauthorizedAccessException or CryptographicException or FormatException or System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            ForgetAttempt();
            Log.Error("update-install", ex);
            FailInstall(ex is UpdateException ? ex.Message : "Update fehlgeschlagen. Nichts wurde verändert; später erneut versuchen oder die neue Version von GitHub laden.");
            return Snapshot();
        }
        finally { locked?.Dispose(); _busy.Release(); }
    }

    /// <summary>A folder of an earlier download of this version that still holds installer, list and signature.</summary>
    private static string? KeptFolder(string root, string version, string installerName) =>
        Directory.EnumerateDirectories(root, version + "-*").FirstOrDefault(folder =>
            File.Exists(Path.Combine(folder, installerName)) && File.Exists(Path.Combine(folder, SumsName)) && File.Exists(Path.Combine(folder, SignatureName)));

    private static string InstallerName(string version) => $"EmberDeck-Setup-{version}-silent.exe";

    /// <summary>The folder holding installer, list and signature of this version: a complete earlier download, else a new
    /// download into a fresh folder with an unpredictable name. Older downloads are removed first. In the foreground
    /// (installing now) the status is "downloading"; in the background only the progress changes.</summary>
    private async Task<(string folder, string installer)> DownloadOrKeptAsync(string version, bool foreground)
    {
        var installerName = InstallerName(version);
        var root = UpdatesRoot();
        Directory.CreateDirectory(root);
        var kept = KeptFolder(root, version, installerName);
        foreach (var old in Directory.EnumerateDirectories(root))
            if (!string.Equals(old, kept, StringComparison.OrdinalIgnoreCase)) try { Directory.Delete(old, true); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("update-cleanup", ex); }
        if (kept != null) return (kept, Path.Combine(kept, installerName));
        var folder = Path.Combine(root, version + "-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(8)).ToLowerInvariant());
        Directory.CreateDirectory(folder);
        try
        {
            if (foreground) Set("downloading", 0);
            var sums = await DownloadAsync(SumsName, MaxSums);
            var signature = await DownloadAsync(SignatureName, MaxSignature);
            var installer = Path.Combine(folder, installerName);
            await using (var file = new FileStream(installer, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                await DownloadToAsync(installerName, MaxInstaller, file);
            // List and signature last: a folder counts as a complete download only with all three files.
            await File.WriteAllBytesAsync(Path.Combine(folder, SumsName), sums);
            await File.WriteAllBytesAsync(Path.Combine(folder, SignatureName), signature);
            return (folder, installer);
        }
        catch
        {
            // A broken-off download leaves nothing behind that a later attempt could mistake for a complete one.
            try { Directory.Delete(folder, true); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("update-cleanup", ex); }
            throw;
        }
    }

    /// <summary>Opens the installer locked against changes (FileShare.Read: Windows can still run it) and checks it against
    /// the signed list and, once EmberDeck is code-signed, its Windows signature. A copy that does not match is thrown away,
    /// so the next attempt downloads again (until 0.25 a damaged fresh download stayed and failed a second time).</summary>
    private async Task<FileStream> VerifiedAsync(string folder, string installer, string version)
    {
        var locked = new FileStream(installer, FileMode.Open, FileAccess.Read, FileShare.Read);
        try
        {
            var sums = await File.ReadAllBytesAsync(Path.Combine(folder, SumsName));
            var signature = await File.ReadAllBytesAsync(Path.Combine(folder, SignatureName));
            Verify(sums, signature, InstallerName(version), await SHA256.HashDataAsync(locked));
            // A second, independent check once EmberDeck is code-signed: the installer carries a valid Windows
            // signature (revocation checked) of exactly the publisher of this running copy.
            if (RunningPublisher() is { } publisher && !Authenticode.SignedBy(installer, Authenticode.Signer(publisher.Organization, publisher.CommonName)))
                throw new UpdateException("Der Installer ist nicht gültig vom Herausgeber dieser EmberDeck-Version signiert. Es wurde nichts installiert.");
            return locked;
        }
        catch (UpdateException)
        {
            locked.Dispose();
            // If it stays, the next attempt checks the same damaged copy again: worth a warning.
            try { Directory.Delete(folder, true); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Warn("update-discard", ex); }
            throw;
        }
        catch { locked.Dispose(); throw; }
    }

    /// <summary>Signature of SHA256SUMS.txt (active or reserve key), then the installer's hash from that list. Throws
    /// when anything does not match.</summary>
    internal void Verify(byte[] sums, byte[] signature, string installerName, byte[] installerHash)
    {
        var keys = _publicKeys.Where(k => k.Length == 64).ToArray();
        if (keys.Length == 0) throw new UpdateException("Diese Version kann Updates nicht prüfen. Bitte die neue Version von GitHub laden.");
        var raw = Convert.FromBase64String(System.Text.Encoding.ASCII.GetString(signature).Trim());
        if (raw.Length != 64 || !keys.Any(key => SignedWith(key, sums, raw)))
            throw new UpdateException("Die Signatur des Updates ist ungültig. Es wurde nichts installiert.");
        var expected = System.Text.Encoding.UTF8.GetString(sums).Split('\n')
            .Select(line => line.Trim().Split((char[])[' ', '\t'], 2, StringSplitOptions.RemoveEmptyEntries))
            .FirstOrDefault(parts => parts.Length == 2 && parts[1].Trim() == installerName)?[0];
        if (expected == null) throw new UpdateException("Das Update enthält keine Prüfsumme für den Installer. Es wurde nichts installiert.");
        if (!string.Equals(expected, Convert.ToHexString(installerHash), StringComparison.OrdinalIgnoreCase))
            throw new UpdateException("Die Prüfsumme des Installers stimmt nicht. Es wurde nichts installiert.");
    }
    private static bool SignedWith(byte[] key, byte[] data, byte[] signature)
    {
        using var ecdsa = ECDsa.Create(new ECParameters { Curve = ECCurve.NamedCurves.nistP256, Q = new ECPoint { X = key[..32], Y = key[32..] } });
        return ecdsa.VerifyData(data, signature, HashAlgorithmName.SHA256);
    }

    /// <summary>The release page, only when it lies in this repository.</summary>
    public object OpenPage()
    {
        if (_page == null) throw new InvalidOperationException("Keine Release-Seite bekannt.");
        Process.Start(new ProcessStartInfo(_page) { UseShellExecute = true });
        return true;
    }

    private void Launch(string installer, string folder, FileStream locked, string version)
    {
        // Same scope as the installed copy; the engine closes EmberDeck, updates it and starts it again. /VERYSILENT: no
        // setup window on the main screen, the interface shows its own "installing" screen instead.
        // Never started with "runas": the engine elevates itself (UAC) and then still knows the signed-in user, so it
        // starts EmberDeck again WITHOUT admin rights. Started elevated, Inno had no original user and EmberDeck came back
        // with admin rights, where the owner check of the Discord pipe (and other per-user checks) refuse the connection.
        // No /LOG path: the elevated engine must not write to a file in this user-writable folder; Inno keeps its own log
        // ("Setup Log …") in the Windows temp folder.
        var args = $"/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOCANCEL /LANG={(Loc.English ? "english" : "german")} {(PerUser() ? "/CURRENTUSER" : "/ALLUSERS")}";
        Task<int> exit;
        try { exit = Launcher.Start(new ProcessStartInfo(installer, args) { UseShellExecute = true, WorkingDirectory = folder }); }
        catch { locked.Dispose(); throw; }
        // When the engine ends while this EmberDeck still runs, nothing was installed (UAC declined, engine error). The
        // verified installer stays for a repair attempt by hand; this version is not installed automatically again.
        _installer = exit.ContinueWith(task =>
        {
            locked.Dispose();
            var code = task.IsCompletedSuccessfully ? task.Result : -1;
            if (_status != "installing") return;
            if (code is 0) { Set("available"); return; }
            MarkFailed(version);
            FailInstall("Update nicht installiert: Die Windows-Bestätigung wurde abgelehnt oder der Installer ist ausgestiegen (Protokoll „Setup Log …“ im Temp-Ordner von Windows).");
        }, TaskScheduler.Default);
    }

    /// <summary>Ends as soon as it is clear that the started update did not happen: the installer has ended and this EmberDeck
    /// still runs, or it still runs after <paramref name="limit"/>.</summary>
    public Task NotInstalledAsync(TimeSpan limit) => Task.WhenAny(_installer, Task.Delay(limit));

    // ---------- attempt record: did the last update arrive? ----------

    private string AttemptPath => Path.Combine(UpdatesRoot(), AttemptName);

    private void WriteAttempt(string root, string version)
    {
        try
        {
            var count = ReadAttempt() is { } previous && previous.version == version ? previous.count + 1 : 1;
            File.WriteAllText(Path.Combine(root, AttemptName), new JsonObject { ["version"] = version, ["at"] = Now(), ["count"] = count, ["failed"] = false }.ToJsonString());
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("update-attempt", ex); }
    }

    private (string version, int count, bool failed)? ReadAttempt()
    {
        try
        {
            if (!File.Exists(AttemptPath)) return null;
            var node = JsonNode.Parse(File.ReadAllText(AttemptPath));
            var version = node?["version"]?.GetValue<string>();
            if (version == null || !TryVersion(version, out _)) return null;
            return (version, node?["count"]?.GetValue<int>() ?? 1, node?["failed"]?.GetValue<bool>() == true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or FormatException) { return null; }
    }

    /// <summary>The installer did not start after all: no attempt to review at the next start (a version that had
    /// already failed stays marked).</summary>
    private void ForgetAttempt()
    {
        if (ReadAttempt() is not { failed: false } attempt) return;
        if (attempt.version == _failedVersion) { MarkFailed(attempt.version); return; }
        try { File.Delete(AttemptPath); }
        // A record that stays makes the next start count this version as failed: worth a warning.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Warn("update-attempt", ex); }
    }

    private void MarkFailed(string version)
    {
        _failedVersion = version;
        try
        {
            var count = ReadAttempt() is { } previous && previous.version == version ? previous.count : 1;
            File.WriteAllText(AttemptPath, new JsonObject { ["version"] = version, ["at"] = Now(), ["count"] = count, ["failed"] = true }.ToJsonString());
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("update-attempt", ex); }
    }

    /// <summary>
    /// At start: compares the version an update was meant to install with this one. Arrived: the record and the kept
    /// download go. Not arrived (the installer failed after it had closed EmberDeck): this version is remembered as
    /// failed, so mode "auto" does not try it again; "Jetzt aktualisieren" stays possible and reuses the kept installer.
    /// </summary>
    internal void ReviewAttempt()
    {
        if (ReadAttempt() is not { } attempt) { RemoveOldDownloads(); return; }
        if (!IsNewer(attempt.version, _current))
        {
            try
            {
                File.Delete(AttemptPath);
                foreach (var folder in Directory.EnumerateDirectories(UpdatesRoot())) try { Directory.Delete(folder, true); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("update-cleanup", ex); }
            }
            // What stays is cleaned up at the next start.
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("update-cleanup", ex); }
            return;
        }
        Log.Error("update-attempt", new InvalidOperationException($"Update auf {attempt.version} nicht angekommen (installiert: {_current}, Versuch {attempt.count})."));
        MarkFailed(attempt.version);
        RemoveOldDownloads();
    }

    /// <summary>Downloads of this version or older are no longer needed once it runs (also after an update by hand,
    /// without an attempt record); a newer one that failed stays for a repair.</summary>
    private void RemoveOldDownloads()
    {
        try
        {
            if (!Directory.Exists(UpdatesRoot())) return;
            foreach (var folder in Directory.EnumerateDirectories(UpdatesRoot()))
            {
                var version = Path.GetFileName(folder).Split('-')[0];
                if (!TryVersion(version, out _) || IsNewer(version, _current)) continue;
                try { Directory.Delete(folder, true); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("update-cleanup", ex); }
            }
        }
        // What stays is cleaned up at the next start.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("update-cleanup", ex); }
    }

    private async Task<byte[]> DownloadAsync(string name, long limit)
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
        while ((read = await ReadWithIdleLimitAsync(source, buffer, IdleLimit)) > 0)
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

    /// <summary>Reads the answer as a stream and stops as soon as it exceeds <paramref name="limit"/>, so an oversized
    /// answer is never loaded completely (the request only waits for the headers).</summary>
    internal static async Task<string> ReadLimitedAsync(HttpResponseMessage response, int limit)
    {
        if (response.Content.Headers.ContentLength is long length && length > limit) throw new UpdateException("Antwort von GitHub ist zu groß.");
        await using var source = await response.Content.ReadAsStreamAsync();
        using var memory = new MemoryStream();
        var buffer = new byte[16384];
        int read;
        while ((read = await source.ReadAsync(buffer)) > 0)
        {
            if (memory.Length + read > limit) throw new UpdateException("Antwort von GitHub ist zu groß.");
            memory.Write(buffer, 0, read);
        }
        return System.Text.Encoding.UTF8.GetString(memory.GetBuffer(), 0, (int)memory.Length);
    }

    internal static bool TryVersion(string tag, out string version)
    {
        version = tag.StartsWith('v') ? tag[1..] : tag;
        return System.Text.RegularExpressions.Regex.IsMatch(version, @"^\d{1,4}\.\d{1,4}\.\d{1,4}$");
    }
    /// <summary>SemVer order of a stable release against the running version: a higher X.Y.Z is newer, and with the same
    /// core a release is newer than a pre-release ("0.26.0" after "0.26.0-beta.1"); build metadata (+…) does not count.
    /// Only stable candidates count (the callers check TryVersion as well); the order is the shared one of the setup.</summary>
    internal static bool IsNewer(string candidate, string current) => SemVer.IsStable(candidate) && SemVer.Compare(candidate, current) > 0;

    private void Set(string status, int? progress = null) { _status = status; _progress = progress; if (status != "error") { _error = null; _installFailedAt = null; } Report.Breadcrumbs.Add("update", status); Changed?.Invoke(); }
    private void Fail(string message, DateTimeOffset? installFailedAt = null) { _status = Known ? "available" : "error"; _error = message; _installFailedAt = installFailedAt; _progress = null; Report.Breadcrumbs.Add("update", "failed"); Changed?.Invoke(); }
    private void FailInstall(string message) => Fail(message, Now());

    public void Dispose() { _http.Dispose(); _busy.Dispose(); }

    /// <summary>A failure with a message for the person (German like every host text).</summary>
    private class UpdateException(string message) : Exception(message);
    private sealed class RateLimitException() : UpdateException("GitHub begrenzt gerade die Anfragen. Später erneut versuchen.");
}
