using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>
/// The update flow around the signature check: downloads, sizes, redirects, error messages, the start of the installer
/// (fake launcher, nothing runs), the retry timing after a failed check and the record of an attempt.
/// </summary>
public sealed class UpdateFlowTests : IDisposable
{
    private const string Version = "0.18.0";
    private static readonly string Prefix = $"https://github.com/{UpdateService.Repository}/releases/download/v{Version}/";
    private static readonly string InstallerName = $"EmberDeck-Setup-{Version}-silent.exe";
    private readonly string _root = Path.Combine(TestDataFolder.Root, "update-flow-" + Guid.NewGuid().ToString("N"));
    private readonly ECDsa _key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly byte[] _installer = Encoding.UTF8.GetBytes("installer bytes of a test release");
    private DateTimeOffset _now = DateTimeOffset.UtcNow;
    private readonly List<FakeLauncher> _launchers = [];

    public void Dispose()
    {
        // The service keeps a started installer locked until it has ended (also across the elevated restart): every fake
        // installer ends first, otherwise the locked file kept the test folder (emberdeck-tests-*) in the temp folder.
        // Exit code 0 writes nothing; the lock is released by a continuation, so deleting is tried again briefly.
        foreach (var launcher in _launchers) launcher.Exit.TrySetResult(0);
        _key.Dispose();
        for (var i = 0; i < 100 && Directory.Exists(_root); i++)
        {
            try { Directory.Delete(_root, true); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Thread.Sleep(20); }
        }
    }

    private string PublicKey(ECDsa key) { var p = key.ExportParameters(false); return Convert.ToBase64String([.. p.Q.X!, .. p.Q.Y!]); }
    private byte[] Sums() => Encoding.UTF8.GetBytes($"{Convert.ToHexString(SHA256.HashData(_installer)).ToLowerInvariant()}  {InstallerName}\n");
    private byte[] Signature(byte[] sums) => Encoding.ASCII.GetBytes(Convert.ToBase64String(_key.SignData(sums, HashAlgorithmName.SHA256)) + "\n");

    private sealed class FakeHandler : HttpMessageHandler
    {
        public readonly Dictionary<string, Func<HttpResponseMessage>> Routes = new(StringComparer.Ordinal);
        public readonly List<string> Requests = [];
        /// <summary>What each question about the latest release named as known (If-None-Match), null for none.</summary>
        public readonly List<string?> Marks = [];
        /// <summary>Holds the next answer about the latest release back until the test completes it.</summary>
        public TaskCompletionSource? Hold;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var url = request.RequestUri!.ToString();
            Requests.Add(url);
            if (url == Latest)
            {
                Marks.Add(request.Headers.IfNoneMatch.Count == 0 ? null : request.Headers.IfNoneMatch.ToString());
                if (Hold is { } hold) await hold.Task;
            }
            return Routes.TryGetValue(url, out var route) ? route() : new HttpResponseMessage(HttpStatusCode.NotFound);
        }
    }
    private static readonly string Latest = $"https://api.github.com/repos/{UpdateService.Repository}/releases/latest";

    private sealed class FakeLauncher : IInstallerLauncher
    {
        public readonly List<ProcessStartInfo> Started = [];
        public TaskCompletionSource<int> Exit = new();
        public Exception? Throw;
        public Task<int> Start(ProcessStartInfo start) { if (Throw != null) throw Throw; Started.Add(start); return Exit.Task; }
    }

    private static HttpResponseMessage Bytes(byte[] body) => new(HttpStatusCode.OK) { Content = new ByteArrayContent(body) };
    private static HttpResponseMessage Redirect(string to) { var r = new HttpResponseMessage(HttpStatusCode.Found); r.Headers.Location = new Uri(to); return r; }

    private string Release(long? installerSize = null, bool withInstaller = true, string? published = "2026-12-01T10:00:00Z") => new JsonObject
    {
        ["tag_name"] = "v" + Version, ["draft"] = false, ["prerelease"] = false, ["body"] = "Notes",
        ["html_url"] = $"https://github.com/{UpdateService.Repository}/releases/tag/v{Version}",
        ["published_at"] = published,
        ["assets"] = new JsonArray(new[] {
            Asset("SHA256SUMS.txt", Sums().Length), Asset("SHA256SUMS.txt.sig", Signature(Sums()).Length),
            withInstaller ? Asset(InstallerName, installerSize ?? _installer.Length) : null }.Where(a => a != null).ToArray<JsonNode?>()),
    }.ToJsonString();
    private static JsonObject Asset(string name, long size) => new() { ["name"] = name, ["browser_download_url"] = Prefix + name, ["size"] = size };

    private (UpdateService service, FakeHandler http, FakeLauncher launcher) Setup(string? release = null, string current = "0.17.0", DateTimeOffset? now = null, string[]? keys = null, TimeSpan? idle = null,
        (string? Organization, string CommonName)? publisher = null)
    {
        var http = new FakeHandler();
        var sums = Sums();
        http.Routes[$"https://api.github.com/repos/{UpdateService.Repository}/releases/latest"] = () => Bytes(Encoding.UTF8.GetBytes(release ?? Release()));
        http.Routes[Prefix + "SHA256SUMS.txt"] = () => Bytes(sums);
        http.Routes[Prefix + "SHA256SUMS.txt.sig"] = () => Bytes(Signature(sums));
        http.Routes[Prefix + InstallerName] = () => Bytes(_installer);
        var launcher = new FakeLauncher();
        _launchers.Add(launcher);
        _now = now ?? DateTimeOffset.UtcNow;
        var service = new UpdateService(new HttpClient(http), keys ?? [PublicKey(_key)], current)
        {
            Launcher = launcher, UpdatesRoot = () => _root, Installable = () => true, Isolated = () => false, PerUser = () => true, Now = () => _now,
            IdleLimit = idle ?? UpdateService.DownloadIdleLimit,
            // The test host is signed by Microsoft; the copy under test is an unsigned EmberDeck unless a test says otherwise.
            RunningPublisher = () => publisher,
        };
        return (service, http, launcher);
    }

    private static string? Text(JsonObject state, string name) => (string?)state[name];

    [Fact]
    public async Task A_verified_installer_starts_silently_for_the_installed_scope()
    {
        var (service, _, launcher) = Setup();
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Equal("installing", Text(state, "status"));
        var start = Assert.Single(launcher.Started);
        Assert.EndsWith(InstallerName, start.FileName);
        Assert.Contains("/VERYSILENT", start.Arguments);
        Assert.Contains("/CURRENTUSER", start.Arguments);
        Assert.Empty(start.Verb);
        // The elevated engine writes no log into this user-writable folder.
        Assert.DoesNotContain("/LOG", start.Arguments);
    }

    /// <summary>A test whose installer was started but never ended still leaves no folder behind.</summary>
    [Fact]
    public async Task A_started_installer_does_not_keep_the_test_folder()
    {
        var run = new UpdateFlowTests();
        var (service, _, launcher) = run.Setup();
        await service.CheckAsync();
        await service.InstallAsync();
        Assert.Single(launcher.Started);
        Assert.True(Directory.Exists(run._root));
        run.Dispose();
        Assert.False(Directory.Exists(run._root));
    }

    [Fact]
    public async Task The_installer_stays_locked_until_it_has_ended()
    {
        var (service, _, launcher) = Setup();
        await service.CheckAsync();
        await service.InstallAsync();
        var installer = launcher.Started.Single().FileName;
        // Running (also across the elevated restart after the UAC prompt): nobody can replace or change the file.
        Assert.Throws<IOException>(() => new FileStream(installer, FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite).Dispose());
        using (new FileStream(installer, FileMode.Open, FileAccess.Read, FileShare.Read)) { } // reading and running stay possible
        launcher.Exit.SetResult(0);
        for (var i = 0; i < 100; i++)
        {
            try { new FileStream(installer, FileMode.Open, FileAccess.ReadWrite, FileShare.None).Dispose(); return; }
            catch (IOException) { await Task.Delay(20); }
        }
        Assert.Fail("The installer was still locked after it had ended.");
    }

    [Fact]
    public async Task A_download_with_the_wrong_size_is_refused()
    {
        var (service, http, launcher) = Setup(Release(installerSize: 9999));
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Contains("nicht vollständig geladen", Text(state, "error"));
        Assert.Empty(launcher.Started);
    }

    [Fact]
    public async Task A_broken_off_download_is_refused()
    {
        var (service, http, launcher) = Setup();
        http.Routes[Prefix + InstallerName] = () => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new BrokenStream()) };
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Equal("Update fehlgeschlagen. Nichts wurde verändert; später erneut versuchen oder die neue Version von GitHub laden.", Text(state, "error"));
        Assert.Empty(launcher.Started);
    }

    [Fact]
    public async Task More_than_five_redirects_are_refused()
    {
        var (service, http, launcher) = Setup();
        for (var i = 0; i < 6; i++) { var next = $"https://objects.githubusercontent.com/hop{i + 1}"; http.Routes[i == 0 ? Prefix + InstallerName : $"https://objects.githubusercontent.com/hop{i}"] = () => Redirect(next); }
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Equal("Zu viele Weiterleitungen beim Laden des Updates.", Text(state, "error"));
        Assert.Empty(launcher.Started);
    }

    [Fact]
    public async Task A_redirect_to_a_foreign_host_is_refused()
    {
        var (service, http, launcher) = Setup();
        http.Routes[Prefix + InstallerName] = () => Redirect("https://example.com/evil.exe");
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Equal("Das Update sollte von einer unbekannten Adresse kommen. Es wurde nichts installiert.", Text(state, "error"));
        Assert.DoesNotContain(http.Requests, url => url.Contains("example.com"));
        Assert.Empty(launcher.Started);
    }

    [Fact]
    public async Task A_release_without_the_installer_is_refused()
    {
        var (service, _, launcher) = Setup(Release(withInstaller: false));
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Equal($"Im Release fehlt die Datei {InstallerName}. Es wurde nichts installiert.", Text(state, "error"));
        Assert.Empty(launcher.Started);
    }

    [Theory]
    [InlineData(HttpStatusCode.Forbidden)]
    [InlineData((HttpStatusCode)429)]
    public async Task A_rate_limit_says_so_and_waits_an_hour_at_least(HttpStatusCode code)
    {
        var now = DateTimeOffset.UtcNow;
        var (service, http, _) = Setup(now: now);
        http.Routes[Latest] = () => new HttpResponseMessage(code);
        var state = await service.CheckAsync();
        Assert.Equal("GitHub begrenzt gerade die Anfragen. Später erneut versuchen.", Text(state, "error"));
        // GitHub counts per hour: never sooner, not even back from sleep, and longer when it goes on.
        service.Resumed();
        foreach (var hours in new[] { 1, 1, 2, 4, 4 })
        {
            Assert.Equal(TimeSpan.FromHours(hours), NextCheck(service, now) - now);
            await service.CheckQuietlyAsync();
        }
    }

    /// <summary>The first time Due turns true, probing in one-minute steps from <paramref name="from"/>.</summary>
    private DateTimeOffset NextCheck(UpdateService service, DateTimeOffset from)
    {
        var saved = _now;
        try
        {
            for (var minutes = 0; minutes <= 13 * 60; minutes++)
            {
                _now = from.AddMinutes(minutes);
                if (service.Due) return _now;
            }
            return DateTimeOffset.MaxValue;
        }
        finally { _now = saved; }
    }

    [Fact]
    public async Task After_a_failed_check_it_tries_again_soon_and_then_less_often()
    {
        var now = DateTimeOffset.UtcNow;
        var (service, http, _) = Setup(now: now);
        http.Routes[Latest] = () => throw new HttpRequestException("offline");
        // Half an hour, then longer, at most a few hours; a check by hand counts like one that came by itself.
        foreach (var minutes in new[] { 30, 60, 120, 240, 240 })
        {
            if (minutes == 60) await service.CheckAsync(); else await service.CheckQuietlyAsync();
            Assert.Equal(TimeSpan.FromMinutes(minutes), NextCheck(service, now) - now);
        }
        // Online again: back to every 30 minutes.
        http.Routes[Latest] = () => Bytes(Encoding.UTF8.GetBytes(Release()));
        await service.CheckQuietlyAsync();
        Assert.Equal(UpdateService.Interval, NextCheck(service, now) - now);
        Assert.Equal(TimeSpan.FromMinutes(30), UpdateService.Interval);
        // Back from sleep: once more a minute later.
        service.Resumed();
        Assert.Equal(TimeSpan.FromMinutes(1), NextCheck(service, now) - now);
    }

    // ---------- the check every half hour disturbs nothing ----------

    private string ReleaseOf(string version) => Release().Replace(Version, version, StringComparison.Ordinal);
    private static HttpResponseMessage Marked(string body, string mark)
    {
        var answer = Bytes(Encoding.UTF8.GetBytes(body));
        answer.Headers.TryAddWithoutValidation("ETag", mark);
        return answer;
    }
    /// <summary>The state without the time of the last check.</summary>
    private static string Shown(UpdateService service)
    {
        var state = service.Snapshot();
        state.Remove("checkedAt");
        return state.ToJsonString();
    }

    [Theory]
    [InlineData("offline")]
    [InlineData("unchanged")]
    [InlineData("same")]
    [InlineData("error")]
    [InlineData("limited")]
    [InlineData("unreadable")]
    [InlineData("odd assets")]
    [InlineData("older")]
    [InlineData("none")]
    public async Task A_check_that_comes_by_itself_leaves_a_downloaded_update_as_it_is(string answer)
    {
        var (service, http, _) = Setup();
        http.Routes[Latest] = () => Marked(Release(), "W/\"first\"");
        await service.CheckQuietlyAsync();
        await service.PrepareAsync();
        Assert.Equal("ready", Text(service.Snapshot(), "prepared"));
        var before = Shown(service);
        var heard = new List<string>();
        service.Changed += () => heard.Add(Shown(service));
        http.Routes[Latest] = () => answer switch
        {
            "offline" => throw new HttpRequestException("offline"),
            "unchanged" => new HttpResponseMessage(HttpStatusCode.NotModified),
            "same" => Marked(Release(), "W/\"second\""),
            "error" => new HttpResponseMessage(HttpStatusCode.InternalServerError),
            "limited" => new HttpResponseMessage(HttpStatusCode.TooManyRequests),
            "unreadable" => Bytes("<html>"u8.ToArray()),
            // A newer version that cannot be read to the end takes nothing with it.
            "odd assets" => Bytes(Encoding.UTF8.GetBytes(ReleaseOf("0.19.0").Replace("\"size\":", "\"size\":\"x\",\"was\":", StringComparison.Ordinal))),
            "older" => Marked(ReleaseOf("0.17.5"), "W/\"older\""),
            _ => new HttpResponseMessage(HttpStatusCode.NotFound),
        };
        _now += TimeSpan.FromMinutes(31);
        Assert.True(service.Due);
        http.Hold = new TaskCompletionSource();
        var check = service.CheckQuietlyAsync();
        // While GitHub is asked: no "wird gesucht", the notice and a countdown stay, and no second question goes out.
        Assert.Equal(before, Shown(service));
        Assert.False(service.Due);
        await service.CheckQuietlyAsync();
        http.Hold.SetResult();
        await check;
        Assert.Equal(before, Shown(service));
        Assert.All(heard, state => Assert.Equal(before, state));
        Assert.Equal(2, http.Marks.Count);
        Assert.False(service.PrepareDue);
        // The installation still starts from the verified download.
        Assert.Equal("installing", Text(await service.InstallAsync(automatic: true, gameRunning: () => false), "status"));
    }

    [Fact]
    public async Task Only_a_newer_version_takes_the_place_of_a_known_one()
    {
        var (service, http, _) = Setup();
        await service.CheckQuietlyAsync();
        await service.PrepareAsync();
        http.Routes[Latest] = () => Bytes(Encoding.UTF8.GetBytes(ReleaseOf("0.19.0")));
        await service.CheckQuietlyAsync();
        var state = service.Snapshot();
        Assert.Equal(("available", "0.19.0", null, null), (Text(state, "status"), Text(state, "latest"), Text(state, "prepared"), Text(state, "error")));
        Assert.True(service.PrepareDue);
    }

    [Fact]
    public async Task A_release_that_was_taken_back_goes_with_the_second_answer_without_it()
    {
        var (service, http, _) = Setup();
        await service.CheckQuietlyAsync();
        await service.PrepareAsync();
        http.Routes[Latest] = () => Bytes(Encoding.UTF8.GetBytes(ReleaseOf("0.17.0")));
        await service.CheckQuietlyAsync();
        Assert.Equal(("available", "ready"), (Text(service.Snapshot(), "status"), Text(service.Snapshot(), "prepared")));
        // Named again in between: that answer was behind, the count starts anew.
        http.Routes[Latest] = () => Bytes(Encoding.UTF8.GetBytes(Release()));
        await service.CheckQuietlyAsync();
        http.Routes[Latest] = () => new HttpResponseMessage(HttpStatusCode.NotFound);
        await service.CheckQuietlyAsync();
        Assert.Equal(("available", "ready"), (Text(service.Snapshot(), "status"), Text(service.Snapshot(), "prepared")));
        await service.CheckQuietlyAsync();
        Assert.Equal(("current", null, null), (Text(service.Snapshot(), "status"), Text(service.Snapshot(), "latest"), Text(service.Snapshot(), "prepared")));
        // By hand GitHub's word counts at once.
        http.Routes[Latest] = () => Bytes(Encoding.UTF8.GetBytes(Release()));
        await service.CheckAsync();
        Assert.Equal("available", Text(service.Snapshot(), "status"));
        http.Routes[Latest] = () => Bytes(Encoding.UTF8.GetBytes(ReleaseOf("0.17.0")));
        Assert.Equal("current", Text(await service.CheckAsync(), "status"));
    }

    [Fact]
    public async Task An_installation_started_during_a_check_goes_on_and_GitHub_is_asked_again_later()
    {
        var now = DateTimeOffset.UtcNow;
        var (service, http, launcher) = Setup(now: now);
        await service.CheckQuietlyAsync();
        await service.PrepareAsync();
        http.Hold = new TaskCompletionSource();
        http.Routes[Latest] = () => Bytes(Encoding.UTF8.GetBytes(ReleaseOf("0.19.0")));
        var check = service.CheckQuietlyAsync();
        // Never swallowed, as while "Jetzt suchen" runs: the check does not hold it up.
        Assert.Equal("installing", Text(await service.InstallAsync(automatic: true, gameRunning: () => false), "status"));
        Assert.Single(launcher.Started);
        http.Hold.SetResult();
        await check;
        // Nothing changes under the running installer: the answer waits for the installation's end.
        Assert.Equal(("installing", Version), (Text(service.Snapshot(), "status"), Text(service.Snapshot(), "latest")));
        launcher.Exit.SetResult(5);
        await service.NotInstalledAsync(TimeSpan.FromMinutes(1));
        Assert.Equal(Version, Text(service.Snapshot(), "failedVersion"));
        http.Hold = null;
        await service.CheckQuietlyAsync();
        Assert.Equal("0.19.0", Text(service.Snapshot(), "latest"));
    }

    [Fact]
    public async Task A_running_download_is_never_disturbed_by_a_check()
    {
        var now = DateTimeOffset.UtcNow;
        var (service, http, _) = Setup(now: now);
        await service.CheckQuietlyAsync();
        var gate = new TaskCompletionSource();
        http.Routes[Prefix + InstallerName] = () => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new GatedStream(_installer, gate.Task)) };
        http.Hold = new TaskCompletionSource();
        http.Routes[Latest] = () => Bytes(Encoding.UTF8.GetBytes(ReleaseOf("0.19.0")));
        // A slow check that started right before the download, and the time of the next one comes meanwhile.
        var check = service.CheckQuietlyAsync();
        var download = service.PrepareAsync();
        for (var i = 0; i < 100 && Text(service.Snapshot(), "prepared") != "loading"; i++) await Task.Delay(20);
        http.Hold.SetResult();
        await check;
        Assert.Equal(("available", Version, "loading"), (Text(service.Snapshot(), "status"), Text(service.Snapshot(), "latest"), Text(service.Snapshot(), "prepared")));
        Assert.Equal(DateTimeOffset.MaxValue, NextCheck(service, now));
        gate.SetResult();
        await download;
        Assert.Equal("ready", Text(service.Snapshot(), "prepared"));
        // Asked again a minute later instead of losing the newer version for half an hour.
        Assert.Equal(TimeSpan.FromMinutes(1), NextCheck(service, now) - now);
        http.Hold = null;
        await service.CheckQuietlyAsync();
        Assert.Equal("0.19.0", Text(service.Snapshot(), "latest"));
    }

    [Fact]
    public async Task Every_question_names_the_answer_known_so_GitHub_only_sends_something_newer()
    {
        var (service, http, _) = Setup();
        http.Routes[Latest] = () => Marked(ReleaseOf("0.17.0"), "W/\"a1\"");
        await service.CheckQuietlyAsync();
        Assert.Equal("current", Text(service.Snapshot(), "status"));
        http.Routes[Latest] = () => new HttpResponseMessage(HttpStatusCode.NotModified);
        await service.CheckQuietlyAsync();
        Assert.Equal("current", Text(await service.CheckAsync(), "status"));
        Assert.Null(Text(service.Snapshot(), "error"));
        // A failure and an answer that was not taken over change nothing about it.
        http.Routes[Latest] = () => throw new HttpRequestException("offline");
        await service.CheckQuietlyAsync();
        Assert.Equal("error", Text(service.Snapshot(), "status"));
        http.Routes[Latest] = () => Marked(Release(), "\"b2\"");
        await service.CheckQuietlyAsync();
        Assert.Equal("available", Text(service.Snapshot(), "status"));
        http.Routes[Latest] = () => Marked(ReleaseOf("0.17.0"), "\"behind\"");
        await service.CheckQuietlyAsync();
        http.Routes[Latest] = () => new HttpResponseMessage(HttpStatusCode.NotModified);
        await service.CheckQuietlyAsync();
        Assert.Equal((string?[])[null, "W/\"a1\"", "W/\"a1\"", "W/\"a1\"", "W/\"a1\"", "\"b2\"", "\"b2\""], http.Marks);
        Assert.Equal(("available", Version), (Text(service.Snapshot(), "status"), Text(service.Snapshot(), "latest")));
        // Only the question about releases carries it, never a download.
        Assert.Equal(TimeSpan.FromMinutes(30), UpdateService.MinimumAge);
    }

    [Fact]
    public async Task By_hand_it_says_that_it_searches_and_shows_a_failure_until_the_next_answer()
    {
        var (service, http, _) = Setup();
        await service.CheckQuietlyAsync();
        await service.PrepareAsync();
        var checkedAt = service.Snapshot()["checkedAt"]!.ToJsonString();
        var heard = new List<string?>();
        service.Changed += () => heard.Add(Text(service.Snapshot(), "status"));
        http.Routes[Latest] = () => throw new HttpRequestException("offline");
        // The one that comes by itself says nothing, and "Zuletzt geprüft" keeps the last check that worked.
        _now += TimeSpan.FromMinutes(31);
        await service.CheckQuietlyAsync();
        Assert.Empty(heard);
        Assert.Equal(checkedAt, service.Snapshot()["checkedAt"]!.ToJsonString());
        await service.CheckAsync();
        Assert.Equal((string?[])["checking", "available"], heard);
        Assert.Equal("Update-Prüfung fehlgeschlagen. Verbindung prüfen und erneut versuchen.", Text(service.Snapshot(), "error"));
        Assert.False(service.Snapshot()["installFailed"]!.GetValue<bool>());
        // The next answer settles it: the message would hold back the countdown of mode "auto".
        http.Routes[Latest] = () => Bytes(Encoding.UTF8.GetBytes(Release()));
        await service.CheckQuietlyAsync();
        Assert.Null(Text(service.Snapshot(), "error"));
        Assert.Equal("ready", Text(service.Snapshot(), "prepared"));
    }

    [Fact]
    public async Task A_failed_installation_is_not_offered_anew_by_the_next_check()
    {
        var (service, _, launcher) = Setup();
        await service.CheckQuietlyAsync();
        await service.PrepareAsync();
        launcher.Throw = new System.ComponentModel.Win32Exception(1223);
        await service.InstallAsync(automatic: true, gameRunning: () => false);
        // The message holds back the countdown of mode "auto": it stays for half a day, whatever the checks every 30 minutes find.
        for (var i = 0; i < 23; i++)
        {
            _now += TimeSpan.FromMinutes(31);
            await service.CheckQuietlyAsync();
            Assert.Equal("Update abgebrochen: Die Windows-Bestätigung wurde abgelehnt.", Text(service.Snapshot(), "error"));
            // A phone or tablet may offer it once more meanwhile.
            Assert.True(service.Snapshot()["installFailed"]!.GetValue<bool>());
        }
        _now += TimeSpan.FromMinutes(31);
        await service.CheckQuietlyAsync();
        Assert.Null(Text(service.Snapshot(), "error"));
        Assert.False(service.Snapshot()["installFailed"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Exactly_the_named_version_is_installed_or_none()
    {
        var (service, _, launcher) = Setup();
        await service.CheckQuietlyAsync();
        await service.PrepareAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(() => service.InstallAsync(automatic: true, gameRunning: () => false, only: "0.19.0"));
        Assert.Empty(launcher.Started);
        Assert.Equal("installing", Text(await service.InstallAsync(automatic: true, gameRunning: () => false, only: Version), "status"));
        Assert.Single(launcher.Started);
    }

    [Fact]
    public void The_publication_time_is_passed_on_and_missing_means_unknown()
    {
        var (service, _, _) = Setup();
        service.Apply(JsonNode.Parse(Release())!);
        Assert.Equal(DateTimeOffset.Parse("2026-12-01T10:00:00Z", System.Globalization.CultureInfo.InvariantCulture), service.Snapshot()["publishedAt"]!.GetValue<DateTimeOffset>());
        service.Apply(JsonNode.Parse(Release(published: null))!);
        Assert.Null(service.Snapshot()["publishedAt"]);
    }

    [Fact]
    public async Task A_list_signed_with_the_reserve_key_is_accepted()
    {
        using var active = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var (service, _, launcher) = Setup(keys: [PublicKey(active), PublicKey(_key)]);
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Equal("installing", Text(state, "status"));
        Assert.Single(launcher.Started);
    }

    [Fact]
    public async Task An_automatic_update_waits_when_a_game_started_during_the_download()
    {
        var (service, http, launcher) = Setup();
        await service.CheckAsync();
        var state = await service.InstallAsync(automatic: true, gameRunning: () => true);
        Assert.Equal("available", Text(state, "status"));
        Assert.Equal("game", Text(state, "deferred"));
        Assert.Empty(launcher.Started);
        // By hand it is not held back, and the verified download is used again instead of loading it twice.
        var downloads = http.Requests.Count(url => url.EndsWith(InstallerName));
        state = await service.InstallAsync(automatic: false, gameRunning: () => true);
        Assert.Equal("installing", Text(state, "status"));
        Assert.Single(launcher.Started);
        Assert.Equal(downloads, http.Requests.Count(url => url.EndsWith(InstallerName)));
    }

    [Fact]
    public async Task A_failed_installer_marks_the_version_and_keeps_the_download_for_a_repair()
    {
        var (service, http, launcher) = Setup();
        await service.CheckAsync();
        await service.InstallAsync();
        launcher.Exit.SetResult(3);
        for (var i = 0; i < 100 && Text(service.Snapshot(), "status") == "installing"; i++) await Task.Delay(20);
        var state = service.Snapshot();
        Assert.Equal("available", Text(state, "status"));
        Assert.Equal(Version, Text(state, "failedVersion"));
        Assert.NotNull(Text(state, "error"));
        // A new check does not lift the mark (mode "auto" must not try this version again) …
        await service.CheckAsync();
        Assert.Equal(Version, Text(service.Snapshot(), "failedVersion"));
        // … but "Jetzt aktualisieren" repairs with the kept, verified installer without downloading it again.
        launcher.Exit = new TaskCompletionSource<int>();
        var downloads = http.Requests.Count(url => url.EndsWith(InstallerName));
        Assert.Equal("installing", Text(await service.InstallAsync(), "status"));
        Assert.Equal(downloads, http.Requests.Count(url => url.EndsWith(InstallerName)));
    }

    [Fact]
    public async Task A_kept_installer_that_was_changed_is_not_run()
    {
        var (service, _, launcher) = Setup();
        await service.CheckAsync();
        await service.InstallAsync(automatic: true, gameRunning: () => true);
        var installer = Directory.EnumerateFiles(_root, InstallerName, SearchOption.AllDirectories).Single();
        File.WriteAllText(installer, "something else");
        var state = await service.InstallAsync();
        Assert.Equal("Die Prüfsumme des Installers stimmt nicht. Es wurde nichts installiert.", Text(state, "error"));
        Assert.Empty(launcher.Started);
        Assert.False(File.Exists(installer));
    }

    [Fact]
    public async Task The_next_start_tells_an_update_that_arrived_from_one_that_did_not()
    {
        var (service, _, launcher) = Setup();
        await service.CheckAsync();
        await service.InstallAsync();
        Assert.True(File.Exists(Path.Combine(_root, "attempt.json")));
        // This EmberDeck is closed by the installer; here the fake installer ends so its file is released.
        launcher.Exit.SetResult(0);
        for (var i = 0; i < 100 && Text(service.Snapshot(), "status") == "installing"; i++) await Task.Delay(20);

        // The installer closed EmberDeck and failed afterwards: the old version starts again.
        var (old, _, _) = Setup(current: "0.17.0");
        old.ReviewAttempt();
        Assert.Equal(Version, Text(old.Snapshot(), "failedVersion"));
        Assert.True(File.Exists(Path.Combine(_root, "attempt.json")));

        // The new version starts: the record and the download go.
        var (updated, _, _) = Setup(current: Version);
        updated.ReviewAttempt();
        Assert.Null(Text(updated.Snapshot(), "failedVersion"));
        Assert.False(File.Exists(Path.Combine(_root, "attempt.json")));
        Assert.Empty(Directory.EnumerateDirectories(_root));
    }

    [Fact]
    public async Task An_oversized_answer_is_not_read_to_the_end()
    {
        var big = new byte[2 << 20];
        // Without a length header: the stream is cut off after the limit.
        using var streamed = new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new MemoryStream(big)) };
        streamed.Content.Headers.ContentLength = null;
        await Assert.ThrowsAnyAsync<Exception>(() => UpdateService.ReadLimitedAsync(streamed, 1 << 20));
        // With a length header: refused before reading.
        using var announced = new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(big) };
        await Assert.ThrowsAnyAsync<Exception>(() => UpdateService.ReadLimitedAsync(announced, 1 << 20));
        using var small = new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"tag_name\":\"v1.0.0\"}") };
        Assert.Equal("{\"tag_name\":\"v1.0.0\"}", await UpdateService.ReadLimitedAsync(small, 1 << 20));
    }

    [Fact]
    public void Downloads_of_the_running_version_or_older_are_removed_at_start()
    {
        foreach (var name in new[] { "0.17.0-aaaa", "0.18.0-bbbb", "0.19.0-cccc" }) Directory.CreateDirectory(Path.Combine(_root, name));
        // No attempt record (e.g. updated with the setup by hand): what is installed or older goes, a newer one stays.
        var (service, _, _) = Setup(current: "0.18.0");
        service.ReviewAttempt();
        Assert.Equal(["0.19.0-cccc"], Directory.EnumerateDirectories(_root).Select(d => Path.GetFileName(d)).ToArray());
    }

    [Fact]
    public async Task A_declined_windows_confirmation_leaves_no_attempt_behind()
    {
        var (service, _, launcher) = Setup();
        launcher.Throw = new System.ComponentModel.Win32Exception(1223);
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Equal("Update abgebrochen: Die Windows-Bestätigung wurde abgelehnt.", Text(state, "error"));
        Assert.False(File.Exists(Path.Combine(_root, "attempt.json")));
    }

    [Theory]
    // The uninstall entry of this folder decides; "Nur für mich" in a folder of one's own is per user.
    [InlineData(@"D:\Apps\EmberDeck\", null, @"D:\Apps\EmberDeck", true)]
    [InlineData(@"C:\Program Files\EmberDeck\", @"C:\Program Files\EmberDeck", null, false)]
    [InlineData(@"C:\Users\x\AppData\Local\Programs\EmberDeck\", null, @"C:\Users\x\AppData\Local\Programs\EmberDeck", true)]
    // Both entries exist: the one for this folder wins.
    [InlineData(@"D:\Apps\EmberDeck\", @"C:\Program Files\EmberDeck", @"D:\Apps\EmberDeck", true)]
    [InlineData(@"C:\Program Files\EmberDeck\", @"C:\Program Files\EmberDeck", @"D:\Apps\EmberDeck", false)]
    // No entry at all (copied by hand): the folder decides as before.
    [InlineData(@"C:\Users\x\AppData\Local\Programs\EmberDeck\", null, null, true)]
    [InlineData(@"D:\Apps\EmberDeck\", null, null, false)]
    public void The_install_scope_comes_from_the_uninstall_entry(string baseDirectory, string? machine, string? user, bool perUser) =>
        Assert.Equal(perUser, AppInfo.InstallScope(baseDirectory, machine, user, @"C:\Users\x\AppData\Local"));

    // ---------- failure paths of the download (fake network, temporary folder, nothing runs) ----------

    [Fact]
    public async Task A_damaged_download_is_thrown_away_and_the_next_attempt_loads_it_again()
    {
        var (service, http, launcher) = Setup();
        var damaged = (byte[])_installer.Clone();
        damaged[0] ^= 0xFF; // same size, other content: only the checksum notices
        http.Routes[Prefix + InstallerName] = () => Bytes(damaged);
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Equal("Die Prüfsumme des Installers stimmt nicht. Es wurde nichts installiert.", Text(state, "error"));
        Assert.Empty(launcher.Started);
        Assert.Empty(Directory.EnumerateFiles(_root, InstallerName, SearchOption.AllDirectories));
        // The line is fine again: the next attempt downloads anew instead of failing a second time on the damaged copy.
        http.Routes[Prefix + InstallerName] = () => Bytes(_installer);
        Assert.Equal("installing", Text(await service.InstallAsync(), "status"));
        Assert.Single(launcher.Started);
        Assert.Equal(2, http.Requests.Count(url => url == Prefix + InstallerName));
    }

    [Fact]
    public async Task A_download_that_stalls_midway_stops_and_the_next_attempt_works()
    {
        var (service, http, launcher) = Setup(idle: TimeSpan.FromMilliseconds(200));
        http.Routes[Prefix + InstallerName] = () => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new StallingStream()) };
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Equal("Der Download ist stehen geblieben. Es wurde nichts installiert; später erneut versuchen.", Text(state, "error"));
        Assert.Equal("available", Text(state, "status"));
        Assert.Null(state["progress"]);
        Assert.Empty(launcher.Started);
        Assert.False(File.Exists(Path.Combine(_root, "attempt.json")));
        http.Routes[Prefix + InstallerName] = () => Bytes(_installer);
        Assert.Equal("installing", Text(await service.InstallAsync(), "status"));
        Assert.Single(launcher.Started);
    }

    [Fact]
    public async Task A_second_tap_while_the_update_loads_or_installs_changes_nothing_and_is_no_error()
    {
        var (service, http, launcher) = Setup();
        var gate = new TaskCompletionSource();
        http.Routes[Prefix + InstallerName] = () => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new GatedStream(_installer, gate.Task)) };
        await service.CheckAsync();
        var first = service.InstallAsync();
        for (var i = 0; i < 100 && Text(service.Snapshot(), "status") != "downloading"; i++) await Task.Delay(20);
        Assert.Equal("downloading", Text(service.Snapshot(), "status"));
        // By hand and from the countdown: the running download goes on, nothing starts twice.
        Assert.Equal("downloading", Text(await service.InstallAsync(), "status"));
        Assert.Equal("downloading", Text(await service.InstallAsync(automatic: true, gameRunning: () => false), "status"));
        gate.SetResult();
        Assert.Equal("installing", Text(await first, "status"));
        Assert.Equal("installing", Text(await service.InstallAsync(), "status"));
        Assert.Single(launcher.Started);
        Assert.Equal(1, http.Requests.Count(url => url == Prefix + InstallerName));
    }

    [Fact]
    public async Task Without_write_access_to_the_update_folder_nothing_runs()
    {
        var (service, _, launcher) = Setup();
        var folder = Directory.CreateDirectory(_root);
        var deny = new System.Security.AccessControl.FileSystemAccessRule(System.Security.Principal.WindowsIdentity.GetCurrent().User!,
            System.Security.AccessControl.FileSystemRights.CreateFiles | System.Security.AccessControl.FileSystemRights.CreateDirectories, System.Security.AccessControl.AccessControlType.Deny);
        var security = folder.GetAccessControl();
        security.AddAccessRule(deny);
        folder.SetAccessControl(security);
        try
        {
            await service.CheckAsync();
            var state = await service.InstallAsync();
            Assert.Equal("Update fehlgeschlagen. Nichts wurde verändert; später erneut versuchen oder die neue Version von GitHub laden.", Text(state, "error"));
            Assert.Equal("available", Text(state, "status"));
            Assert.Empty(launcher.Started);
            Assert.False(File.Exists(Path.Combine(_root, "attempt.json")));
        }
        finally
        {
            security = folder.GetAccessControl();
            security.RemoveAccessRule(deny);
            folder.SetAccessControl(security);
        }
    }

    [Fact]
    public async Task Once_EmberDeck_is_code_signed_an_installer_without_the_same_publisher_is_not_run()
    {
        // The running copy is signed by this (invented) publisher; the test installer carries no Windows signature.
        var (service, _, launcher) = Setup(publisher: ("Example Org", "Example Publisher"));
        await service.CheckAsync();
        var state = await service.InstallAsync();
        Assert.Equal("Der Installer ist nicht gültig vom Herausgeber dieser EmberDeck-Version signiert. Es wurde nichts installiert.", Text(state, "error"));
        Assert.Empty(launcher.Started);
        Assert.False(File.Exists(Path.Combine(_root, "attempt.json")));
        Assert.Empty(Directory.EnumerateFiles(_root, InstallerName, SearchOption.AllDirectories));
    }

    // ---------- download in the background (0.32) ----------

    [Fact]
    public async Task A_newer_version_is_downloaded_and_verified_in_the_background_without_the_install_screen()
    {
        var (service, http, launcher) = Setup();
        Assert.False(service.PrepareDue);
        await service.CheckAsync();
        Assert.True(service.PrepareDue);
        var statuses = new List<string?>();
        service.Changed += () => statuses.Add(Text(service.Snapshot(), "status"));
        await service.PrepareAsync();
        var state = service.Snapshot();
        Assert.Equal("ready", Text(state, "prepared"));
        Assert.Equal("available", Text(state, "status"));
        Assert.Null(Text(state, "error"));
        // Never "downloading"/"verifying": those bring up the full-screen "installing" screen.
        Assert.All(statuses, s => Assert.Equal("available", s));
        Assert.False(service.PrepareDue);
        Assert.Empty(launcher.Started);
        // Installing afterwards uses the verified download without loading it again.
        Assert.Equal("installing", Text(await service.InstallAsync(), "status"));
        Assert.Equal(1, http.Requests.Count(url => url == Prefix + InstallerName));
    }

    [Fact]
    public async Task A_failed_background_download_stays_quiet_and_is_tried_again_later()
    {
        var now = DateTimeOffset.UtcNow;
        var (service, http, launcher) = Setup(now: now);
        http.Routes[Prefix + InstallerName] = () => throw new HttpRequestException("offline");
        await service.CheckAsync();
        await service.PrepareAsync();
        var state = service.Snapshot();
        Assert.Equal("failed", Text(state, "prepared"));
        Assert.Null(Text(state, "error"));
        Assert.Equal("available", Text(state, "status"));
        Assert.Empty(Directory.EnumerateDirectories(_root));
        Assert.False(service.PrepareDue);
        _now = now.AddMinutes(31);
        Assert.True(service.PrepareDue);
        http.Routes[Prefix + InstallerName] = () => Bytes(_installer);
        await service.PrepareAsync();
        Assert.Equal("ready", Text(service.Snapshot(), "prepared"));
        Assert.Empty(launcher.Started);
    }

    [Fact]
    public async Task An_unexpected_error_in_the_background_never_leaves_it_loading_and_a_later_success_clears_an_old_message()
    {
        var (service, http, _) = Setup();
        http.Routes[Prefix + InstallerName] = () => throw new NotSupportedException("something unexpected");
        await service.CheckAsync();
        await service.PrepareAsync();
        Assert.Equal("failed", Text(service.Snapshot(), "prepared"));
        Assert.Equal(1, (int)service.Snapshot()["prepareFailures"]!);
        // A failed foreground attempt left a message; the background success later removes it.
        http.Routes[Prefix + InstallerName] = () => throw new HttpRequestException("offline");
        await service.InstallAsync();
        Assert.NotNull(Text(service.Snapshot(), "error"));
        http.Routes[Prefix + InstallerName] = () => Bytes(_installer);
        _now += TimeSpan.FromHours(1);
        await service.PrepareAsync();
        Assert.Equal("ready", Text(service.Snapshot(), "prepared"));
        Assert.Null(Text(service.Snapshot(), "error"));
        Assert.Equal(0, (int)service.Snapshot()["prepareFailures"]!);
    }

    [Fact]
    public async Task A_damaged_background_download_is_thrown_away()
    {
        var (service, http, _) = Setup();
        var damaged = (byte[])_installer.Clone();
        damaged[0] ^= 0xFF;
        http.Routes[Prefix + InstallerName] = () => Bytes(damaged);
        await service.CheckAsync();
        await service.PrepareAsync();
        Assert.Equal("failed", Text(service.Snapshot(), "prepared"));
        Assert.Empty(Directory.EnumerateFiles(_root, InstallerName, SearchOption.AllDirectories));
    }

    [Fact]
    public async Task A_copy_that_cannot_update_itself_downloads_nothing()
    {
        var http = new FakeHandler();
        http.Routes[$"https://api.github.com/repos/{UpdateService.Repository}/releases/latest"] = () => Bytes(Encoding.UTF8.GetBytes(Release()));
        var service = new UpdateService(new HttpClient(http), [PublicKey(_key)], "0.17.0") { UpdatesRoot = () => _root, Installable = () => false, Isolated = () => false };
        await service.CheckAsync();
        Assert.False(service.PrepareDue);
        await service.PrepareAsync();
        Assert.Null(Text(service.Snapshot(), "prepared"));
        Assert.DoesNotContain(http.Requests, url => url.EndsWith(InstallerName));
    }

    /// <summary>Sends one byte, then nothing more (until the reader gives up).</summary>
    private sealed class StallingStream : Stream
    {
        private bool _sent;
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            if (!_sent) { _sent = true; buffer.Span[0] = 1; return 1; }
            await Task.Delay(Timeout.Infinite, cancellationToken);
            return 0;
        }
        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) => ReadAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();
        public override int Read(byte[] buffer, int offset, int count) => ReadAsync(buffer, offset, count, CancellationToken.None).GetAwaiter().GetResult();
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException(); public override long Position { get => 0; set => throw new NotSupportedException(); }
        public override void Flush() { } public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException(); public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    /// <summary>Holds the body back until the test opens the gate, then sends it whole.</summary>
    private sealed class GatedStream(byte[] body, Task gate) : Stream
    {
        private readonly MemoryStream _body = new(body);
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            await gate.WaitAsync(cancellationToken);
            return _body.Read(buffer.Span);
        }
        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) => ReadAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();
        public override int Read(byte[] buffer, int offset, int count) => ReadAsync(buffer, offset, count, CancellationToken.None).GetAwaiter().GetResult();
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException(); public override long Position { get => 0; set => throw new NotSupportedException(); }
        public override void Flush() { } public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException(); public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    private sealed class BrokenStream : Stream
    {
        private int _reads;
        public override int Read(byte[] buffer, int offset, int count)
        {
            if (_reads++ > 0) throw new IOException("connection lost");
            buffer[offset] = 1; return 1;
        }
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException(); public override long Position { get => 0; set => throw new NotSupportedException(); }
        public override void Flush() { } public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException(); public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
