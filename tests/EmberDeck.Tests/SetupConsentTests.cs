using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Setup;

namespace EmberDeck.Tests;

/// <summary>The setup's question about the anonymous usage numbers ("Unterstütze EmberDeck"): when it is asked, where the
/// answer goes (never the real data folder for a test build), the community numbers (strict parsing, what is shown, what
/// the request carries) and the binding wording in both languages.</summary>
public sealed class SetupConsentTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "EmberDeckConsentTest-" + Guid.NewGuid().ToString("N"));
    private static readonly DateTime Now = new(2026, 12, 18, 10, 0, 0, DateTimeKind.Utc);

    public void Dispose() { if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true); }

    private string Folder(string name)
    {
        var path = Path.Combine(_root, name);
        Directory.CreateDirectory(path);
        return path;
    }

    private static string Json(string at = "2026-12-18T09:55:00.000Z", string live = "12", string day = "87", string week = "412", string month = "1284") =>
        $"{{\"at\":\"{at}\",\"live\":{live},\"day\":{day},\"week\":{week},\"month\":{month}}}";

    // ---- community numbers: parsing ----

    [Theory]
    [InlineData(0, 0, 0, 1)]
    [InlineData(12, 87, 412, 1284)]
    [InlineData(3120, 18402, 96311, 1284512)]
    [InlineData(1000000000, 1000000000, 1000000000, 1000000000)]
    public void Valid_answers_are_read(long live, long day, long week, long month)
    {
        var snapshot = CommunityStats.Parse(Json(live: live.ToString(CultureInfo.InvariantCulture), day: day.ToString(CultureInfo.InvariantCulture), week: week.ToString(CultureInfo.InvariantCulture), month: month.ToString(CultureInfo.InvariantCulture)), Now);
        Assert.NotNull(snapshot);
        Assert.Equal((live, day, week, month), (snapshot!.Live, snapshot.Day, snapshot.Week, snapshot.Month));
        Assert.Equal(new DateTime(2026, 12, 18, 9, 55, 0, DateTimeKind.Utc), snapshot.At);
    }

    [Theory]
    [InlineData("2026-12-18T09:55:00Z")]
    [InlineData("2026-12-18T09:55:00.123Z")]
    [InlineData("2026-12-18T10:55:00+01:00")]
    public void The_snapshot_time_may_be_written_with_or_without_fraction_and_offset(string at)
    {
        var snapshot = CommunityStats.Parse(Json(at: at), Now);
        Assert.NotNull(snapshot);
        Assert.Equal(new DateTime(2026, 12, 18, 9, 55, 0, DateTimeKind.Utc), snapshot!.At.AddTicks(-(snapshot.At.Ticks % TimeSpan.TicksPerSecond)));
    }

    [Fact]
    public void White_space_and_plain_extra_values_are_fine()
    {
        Assert.NotNull(CommunityStats.Parse(" {\n \"month\" : 5 , \"week\":4,\"day\":3,\"live\":2,\"at\":\"2026-12-18T09:00:00Z\", \"v\":\"2\", \"ok\":true, \"n\":null, \"x\":7 }\n", Now));
    }

    [Theory]
    // shape
    [InlineData("")]
    [InlineData("null")]
    [InlineData("[]")]
    [InlineData("{}")]
    [InlineData("not json at all")]
    [InlineData("<html><body>Error 1027</body></html>")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1,\"day\":2,\"week\":3}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1,\"day\":2,\"week\":3,\"month\":4,\"month\":5}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1,\"day\":2,\"week\":3,\"month\":4} trailing")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1,\"day\":2,\"week\":3,\"month\":4,}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1,\"day\":2,\"week\":3,\"month\":4,\"extra\":{\"a\":1}}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1,\"day\":2,\"week\":3,\"month\":4,\"extra\":[1]}")]
    [InlineData("{'at':'2026-12-18T09:55:00Z','live':1,'day':2,'week':3,'month':4}")]
    // numbers
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":-1,\"day\":2,\"week\":3,\"month\":4}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1.5,\"day\":2,\"week\":3,\"month\":4}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1e2,\"day\":200,\"week\":300,\"month\":400}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":\"1\",\"day\":2,\"week\":3,\"month\":4}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":01,\"day\":2,\"week\":3,\"month\":4}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":null,\"day\":2,\"week\":3,\"month\":4}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1,\"day\":2,\"week\":3,\"month\":1000000001}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1,\"day\":2,\"week\":3,\"month\":99999999999999999999}")]
    // order live <= day <= week <= month
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":5,\"day\":2,\"week\":3,\"month\":4}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1,\"day\":4,\"week\":3,\"month\":4}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":1,\"day\":2,\"week\":9,\"month\":4}")]
    // time
    [InlineData("{\"at\":\"yesterday\",\"live\":1,\"day\":2,\"week\":3,\"month\":4}")]
    [InlineData("{\"at\":\"12/18/2026 09:55\",\"live\":1,\"day\":2,\"week\":3,\"month\":4}")]
    [InlineData("{\"at\":1765960000,\"live\":1,\"day\":2,\"week\":3,\"month\":4}")]
    [InlineData("{\"at\":\"2026-12-18T09:55:00\\u005A\",\"live\":1,\"day\":2,\"week\":3,\"month\":4}")]
    public void Anything_else_is_refused(string json) => Assert.Null(CommunityStats.Parse(json, Now));

    [Fact]
    public void Stale_or_implausibly_future_snapshots_are_refused()
    {
        Assert.NotNull(CommunityStats.Parse(Json(at: "2026-12-18T07:00:00Z"), Now));            // exactly 3 h
        Assert.Null(CommunityStats.Parse(Json(at: "2026-12-18T06:59:59Z"), Now));               // older than 3 h
        Assert.Null(CommunityStats.Parse(Json(at: "2025-12-18T10:00:00Z"), Now));
        Assert.NotNull(CommunityStats.Parse(Json(at: "2026-12-18T12:00:00Z"), Now));            // this PC's clock a bit behind
        Assert.Null(CommunityStats.Parse(Json(at: "2026-12-20T10:00:00Z"), Now));               // two days ahead
        Assert.Null(CommunityStats.Parse(null, Now));
        Assert.Null(CommunityStats.Parse(new string(' ', CommunityStats.MaxBytes) + Json(), Now));
    }

    // ---- community numbers: what is shown ----

    [Fact]
    public void Numbers_with_people_online_show_the_live_tile()
    {
        var display = CommunityStats.Decide(new CommunitySnapshot(Now, 12, 87, 412, 1284), english: false);
        Assert.Equal(CommunityView.Numbers, display.View);
        Assert.Equal(1284, display.Month);
        Assert.Equal("aktive Installationen", display.MonthLabel);
        Assert.Equal("in den letzten 30 Tagen", display.MonthSub);
        Assert.Equal(CommunitySecond.Live, display.Second);
        Assert.Equal(12, display.SecondValue);
        Assert.Equal("gerade online", display.SecondLabel);
        Assert.Equal("Gezählt werden nur Installationen, die Nutzungszahlen senden.", display.Caption);
        Assert.Equal("1.284 aktive Installationen in den letzten 30 Tagen, 12 gerade online. Gezählt werden nur Installationen, die Nutzungszahlen senden.", display.Summary);
        var english = CommunityStats.Decide(new CommunitySnapshot(Now, 12, 87, 412, 1284), english: true);
        Assert.Equal("1,284 active installations in the last 30 days, 12 online right now. Only installations that send usage numbers are counted.", english.Summary);
    }

    [Fact]
    public void Nobody_online_shows_the_week_and_nobody_this_week_no_second_tile()
    {
        var week = CommunityStats.Decide(new CommunitySnapshot(Now, 0, 3, 41, 1284), english: true);
        Assert.Equal(CommunitySecond.Week, week.Second);
        Assert.Equal(41, week.SecondValue);
        Assert.Equal("in the last 7 days", week.SecondLabel);
        var none = CommunityStats.Decide(new CommunitySnapshot(Now, 0, 0, 0, 7), english: false);
        Assert.Equal(CommunityView.Numbers, none.View);
        Assert.Equal(CommunitySecond.None, none.Second);
        Assert.Equal("", none.SecondLabel);
    }

    [Fact]
    public void One_installation_is_singular()
    {
        Assert.Equal("aktive Installation", CommunityStats.Decide(new CommunitySnapshot(Now, 0, 0, 0, 1), false).MonthLabel);
        Assert.Equal("active installation", CommunityStats.Decide(new CommunitySnapshot(Now, 0, 0, 0, 1), true).MonthLabel);
        Assert.Equal("active installations", CommunityStats.Decide(new CommunitySnapshot(Now, 0, 0, 0, 2), true).MonthLabel);
    }

    [Fact]
    public void Nobody_counted_yet_is_one_calm_line_and_no_answer_is_the_fallback()
    {
        var zero = CommunityStats.Decide(new CommunitySnapshot(Now, 0, 0, 0, 0), english: false);
        Assert.Equal(CommunityView.Zero, zero.View);
        Assert.Equal("Noch zählt niemand mit – du kannst eine der Ersten sein.", zero.Message);
        Assert.Equal(CommunitySecond.None, zero.Second);
        var offline = CommunityStats.Decide(null, english: true);
        Assert.Equal(CommunityView.Unavailable, offline.View);
        Assert.Equal("The community numbers can't be reached right now.", offline.Message);
        Assert.Equal("", offline.Caption);
    }

    [Theory]
    [InlineData(0, "0", "0")]
    [InlineData(999, "999", "999")]
    [InlineData(1284, "1.284", "1,284")]
    [InlineData(1284512, "1.284.512", "1,284,512")]
    [InlineData(1000000000, "1.000.000.000", "1,000,000,000")]
    public void Thousands_are_separated_as_the_language_writes_them(long value, string german, string english)
    {
        Assert.Equal(german, CommunityStats.FormatNumber(value, english: false));
        Assert.Equal(english, CommunityStats.FormatNumber(value, english: true));
    }

    // ---- community numbers: the request ----

    private sealed class Answer(HttpStatusCode status, string body, Action<HttpRequestMessage>? seen = null) : HttpMessageHandler
    {
        public int Calls { get; private set; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            seen?.Invoke(request);
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body) });
        }
    }

    [Fact]
    public async Task The_request_carries_nothing_but_the_plain_product_name()
    {
        HttpRequestMessage? sent = null;
        var answer = new Answer(HttpStatusCode.OK, Json(), r => sent = r);
        var snapshot = await CommunityStats.FetchAsync(new Uri(CommunityStats.Url), () => Now, CancellationToken.None, answer);
        Assert.NotNull(snapshot);
        Assert.Equal(1284, snapshot!.Month);
        Assert.NotNull(sent);
        Assert.Equal(HttpMethod.Get, sent!.Method);
        Assert.Equal(CommunityStats.Url, sent.RequestUri!.ToString());
        Assert.Null(sent.Content);
        // Only the User-Agent, exactly "EmberDeck-Setup": no version, no ID, no cookie, nothing read from this PC.
        Assert.Equal(new[] { "User-Agent" }, sent.Headers.Select(h => h.Key));
        Assert.Equal("EmberDeck-Setup", string.Join(" ", sent.Headers.GetValues("User-Agent")));
        Assert.Equal("https://emberdeck-stats.emsoc-afcd4d.workers.dev/v1/community", CommunityStats.Url);
    }

    [Theory]
    [InlineData(HttpStatusCode.NotFound, "{\"error\":\"not found\"}")]
    [InlineData(HttpStatusCode.InternalServerError, "")]
    [InlineData(HttpStatusCode.Found, "")]
    [InlineData(HttpStatusCode.OK, "garbage")]
    [InlineData(HttpStatusCode.OK, "{\"at\":\"2026-12-18T09:55:00Z\",\"live\":9,\"day\":2,\"week\":3,\"month\":4}")]
    public async Task Every_failed_answer_shows_the_fallback(HttpStatusCode status, string body)
    {
        Assert.Null(await CommunityStats.FetchAsync(new Uri(CommunityStats.Url), () => Now, CancellationToken.None, new Answer(status, body)));
    }

    /// <summary>A body handed out by a stream: of unknown length (as when the server sends it in chunks), or one that stalls
    /// after its first bytes until the request is cancelled.</summary>
    private sealed class BodyStream(byte[] bytes, bool stall) : Stream
    {
        private int _position;
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => _position; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        public override int Read(byte[] buffer, int offset, int count) => ReadAsync(buffer, offset, count, CancellationToken.None).GetAwaiter().GetResult();
        public override async Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken)
        {
            if (_position >= bytes.Length)
            {
                if (stall) await Task.Delay(Timeout.Infinite, cancellationToken);
                return 0;
            }
            var n = Math.Min(Math.Min(count, 512), bytes.Length - _position);
            Array.Copy(bytes, _position, buffer, offset, n);
            _position += n;
            return n;
        }
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            var array = new byte[buffer.Length];
            var n = await ReadAsync(array, 0, array.Length, cancellationToken);
            array.AsSpan(0, n).CopyTo(buffer.Span);
            return n;
        }
    }

    private sealed class StreamAnswer(Stream body) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(body) });
    }

    [Fact]
    public async Task An_oversized_answer_is_not_read()
    {
        using var log = new SetupLog(Folder("logs"));
        // With its length announced …
        Assert.Null(await CommunityStats.FetchAsync(new Uri(CommunityStats.Url), () => Now, CancellationToken.None, new Answer(HttpStatusCode.OK, Json() + new string(' ', CommunityStats.MaxBytes)), log, CommunityStats.RequestTimeout));
        // … and without (chunked): refused while reading, soon after MaxBytes.
        var chunked = new BodyStream(System.Text.Encoding.UTF8.GetBytes(Json() + new string(' ', 4 * CommunityStats.MaxBytes)), stall: false);
        Assert.Null(await CommunityStats.FetchAsync(new Uri(CommunityStats.Url), () => Now, CancellationToken.None, new StreamAnswer(chunked), log, CommunityStats.RequestTimeout));
        Assert.True(chunked.Position < 2 * CommunityStats.MaxBytes, $"read {chunked.Position} bytes");
        // A chunked answer of the right size is fine.
        Assert.NotNull(await CommunityStats.FetchAsync(new Uri(CommunityStats.Url), () => Now, CancellationToken.None, new StreamAnswer(new BodyStream(System.Text.Encoding.UTF8.GetBytes(Json()), stall: false)), log, CommunityStats.RequestTimeout));
    }

    [Fact]
    public async Task A_server_stalling_mid_body_ends_with_the_timeout()
    {
        using var log = new SetupLog(Folder("logs"));
        var stalled = new BodyStream(System.Text.Encoding.UTF8.GetBytes("{\"at\":\"2026-12-18T09:55:00Z\",\"live\":"), stall: true);
        var clock = System.Diagnostics.Stopwatch.StartNew();
        Assert.Null(await CommunityStats.FetchAsync(new Uri(CommunityStats.Url), () => Now, CancellationToken.None, new StreamAnswer(stalled), log, TimeSpan.FromMilliseconds(300)));
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(5), $"took {clock.Elapsed}");
    }

    [Fact]
    public void The_real_request_keeps_cookies_and_redirects_off_and_waits_at_most_six_seconds_for_everything()
    {
        var source = Repository.Read("src/EmberDeck.Setup/CommunityStats.cs");
        Assert.Contains("new HttpClientHandler { UseCookies = false, AllowAutoRedirect = false }", source, StringComparison.Ordinal);
        // The body is read inside SendAsync, under the timeout, and never beyond MaxBytes.
        Assert.Contains("HttpCompletionOption.ResponseContentRead", source, StringComparison.Ordinal);
        Assert.DoesNotContain("ResponseHeadersRead", source, StringComparison.Ordinal);
        Assert.Contains("MaxResponseContentBufferSize = MaxBytes", source, StringComparison.Ordinal);
        Assert.Contains("FetchAsync(url, utcNow, token, handler, SetupLog.Current, RequestTimeout)", source, StringComparison.Ordinal);
        // TLS: the system default stays (Windows offers TLS 1.3 where it can); only an explicit older list gets 1.2 added.
        Assert.Contains("if (ServicePointManager.SecurityProtocol != SecurityProtocolType.SystemDefault) ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;", source, StringComparison.Ordinal);
        Assert.Equal(TimeSpan.FromSeconds(6), CommunityStats.RequestTimeout);
        Assert.DoesNotContain("Proxy", source, StringComparison.Ordinal);
    }

    // ---- when the setup asks, and where the answer goes ----

    [Fact]
    public void Only_a_new_installation_without_a_decision_asks()
    {
        var empty = Folder("empty");
        Assert.True(ConsentStep.ShouldAsk(newInstall: true, empty));
        Assert.True(ConsentStep.ShouldAsk(newInstall: true, Path.Combine(_root, "missing")));
        Assert.False(ConsentStep.ShouldAsk(newInstall: false, empty));          // update or repair: the plain done page

        var denied = Folder("denied");
        UsageConsentFile.Write(Path.Combine(denied, UsageConsentFile.FileName), UsageConsentFile.Decision(false, "prompt", Now));
        Assert.False(ConsentStep.ShouldAsk(true, denied));
        var granted = Folder("granted");
        UsageConsentFile.Write(Path.Combine(granted, UsageConsentFile.FileName), UsageConsentFile.Decision(true, "settings", Now));
        Assert.False(ConsentStep.ShouldAsk(true, granted));
        var legacyOff = Folder("legacy-off");
        File.WriteAllText(Path.Combine(legacyOff, UsageConsentFile.LegacyOffFileName), "");
        Assert.False(ConsentStep.ShouldAsk(true, legacyOff));

        // Not decided, damaged: no decision, so the setup asks.
        var unknown = Folder("unknown");
        UsageConsentFile.Write(Path.Combine(unknown, UsageConsentFile.FileName), new UsageConsentRecord { Choice = UsageConsentRecord.Unknown, Source = "migrated", PreviouslyOn = true });
        Assert.True(ConsentStep.ShouldAsk(true, unknown));
        var damaged = Folder("damaged");
        File.WriteAllText(Path.Combine(damaged, UsageConsentFile.FileName), "choice=maybe");
        Assert.True(ConsentStep.ShouldAsk(true, damaged));
        foreach (var folder in new[] { denied, granted, legacyOff, unknown, damaged }) Assert.False(ConsentStep.ShouldAsk(false, folder));
    }

    [Fact]
    public void A_test_build_asks_and_answers_for_its_own_data_folder_only()
    {
        var temp = Folder("temp");
        var local = Folder("local");
        Assert.Equal(Path.Combine(temp, "EmberDeckTestData"), ConsentStep.DataDirectory(testBuild: true, temp, local));
        Assert.Equal(Path.Combine(local, "EmberDeck"), ConsentStep.DataDirectory(testBuild: false, temp, local));

        // A decision in the real folder does not count for the test build (and the other way round).
        var real = ConsentStep.DataDirectory(false, temp, local);
        UsageConsentFile.Write(ConsentStep.DecisionPath(real), UsageConsentFile.Decision(true, "settings", Now));
        var realBefore = File.ReadAllText(ConsentStep.DecisionPath(real));
        Assert.False(ConsentStep.ShouldAsk(true, ConsentStep.DataDirectory(false, temp, local)));
        Assert.True(ConsentStep.ShouldAsk(true, ConsentStep.DataDirectory(true, temp, local)));

        // The answer of the test build goes into its own folder; the real one stays as it was.
        var test = ConsentStep.DataDirectory(true, temp, local);
        Assert.True(ConsentStep.Write(test, granted: false, Now, "0.33.0"));
        Assert.Equal(UsageConsentFile.ReadResult.Ok, UsageConsentFile.TryRead(ConsentStep.DecisionPath(test), out var record));
        Assert.Equal(UsageConsentRecord.Denied, record.Choice);
        Assert.Equal("setup", record.Source);
        Assert.Equal(UsageConsentFile.TextVersion, record.Text);
        Assert.Equal("0.33.0", record.App);
        Assert.Equal(Now, record.At);
        Assert.Equal(realBefore, File.ReadAllText(ConsentStep.DecisionPath(real)));
        Assert.False(ConsentStep.ShouldAsk(true, test));
        // "Ja, gerne unterstützen" replaces it with a grant on the current text.
        Assert.True(ConsentStep.Write(test, granted: true, Now, "0.33.0"));
        UsageConsentFile.TryRead(ConsentStep.DecisionPath(test), out record);
        Assert.True(UsageConsentFile.IsValidGrant(record));
    }

    [Fact]
    public void The_test_data_folder_is_the_one_the_test_app_is_started_with()
    {
        var install = Folder("install");
        File.WriteAllText(Path.Combine(install, "EmberDeck.exe"), "");
        var start = Engine.AppStart(install, testBuild: true, "de", elevated: false)!;
        Assert.Contains($"\"--data-dir={ConsentStep.DataDirectory(true)}\"", start.Arguments, StringComparison.Ordinal);
        Assert.Equal(Path.Combine(Path.GetTempPath(), "EmberDeckTestData"), ConsentStep.DataDirectory(true));
        Assert.Equal(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EmberDeck"), ConsentStep.DataDirectory(false));
        Assert.Equal(AppPaths.DefaultRoot, ConsentStep.DataDirectory(false));
    }

    [Fact]
    public void A_decision_that_cannot_be_written_never_reaches_the_person_as_an_error()
    {
        var blocker = Path.Combine(Folder("blocked"), "file");
        File.WriteAllText(blocker, "");
        var logs = Folder("logs");
        using (var log = new SetupLog(logs))
        {
            Assert.False(ConsentStep.Write(Path.Combine(blocker, "EmberDeck"), granted: true, Now, "0.33.0", log));
            Assert.NotNull(log.FilePath);
        }
        // Only the step and the error type are logged, never the path.
        var line = File.ReadAllText(Directory.GetFiles(logs).Single());
        Assert.Contains(" usage-consent IOException 0x", line, StringComparison.Ordinal);
        Assert.DoesNotContain(_root, line, StringComparison.OrdinalIgnoreCase);
    }

    // ---- links ----

    [Fact]
    public void The_privacy_policy_link_follows_the_repository_and_the_language()
    {
        Assert.Equal("https://github.com/octo/demo/blob/main/docs/PRIVACY.de.md#anonyme-nutzungszahlen", ConsentStep.PrivacyUrl("https://github.com/octo/demo", english: false));
        Assert.Equal("https://github.com/octo/demo/blob/main/docs/PRIVACY.md#anonymous-usage-numbers", ConsentStep.PrivacyUrl("https://github.com/octo/demo", english: true));
        Assert.Null(ConsentStep.PrivacyUrl(null, true));
        Assert.Null(ConsentStep.PrivacyUrl("", true));
        Assert.Null(ConsentStep.PrivacyUrl("https://example.com/octo/demo", true));
        Assert.Null(ConsentStep.PrivacyUrl("https://github.com/octo/demo/", true));
        // The setup takes the repository from the app's project file at build time (one source, not named in code).
        var project = Repository.Read("src/EmberDeck.Setup/EmberDeck.Setup.csproj");
        Assert.Contains("XmlInputPath=\"$(MSBuildThisFileDirectory)..\\EmberDeck\\EmberDeck.csproj\" Query=\"/Project/PropertyGroup/RepositoryUrl/text()\"", project, StringComparison.Ordinal);
        Assert.Contains("<_Parameter1>RepositoryUrl</_Parameter1>", project, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("http://127.0.0.1:8799/v1/community", true)]
    [InlineData("http://localhost:5000/stats?case=zero", true)]
    [InlineData("http://127.0.0.1/v1/community", false)]
    [InlineData("https://127.0.0.1:8799/v1/community", false)]
    [InlineData("http://nas.local:8799/v1/community", false)]
    [InlineData("http://203.0.113.7:8799/v1/community", false)]
    [InlineData("http://localhost.example.com:8799/", false)]
    [InlineData("http://127.0.0.1:8799@example.com/", false)]
    [InlineData("http://user@127.0.0.1:8799/", false)]
    [InlineData("https://emberdeck-stats.emsoc-afcd4d.workers.dev/v1/community", false)]
    [InlineData("file:///C:/stats.json", false)]
    [InlineData("", false)]
    public void Preview_numbers_come_only_from_this_pc(string url, bool accepted) => Assert.Equal(accepted, ConsentStep.PreviewStatsUrl(url) != null);

    // ---- the window ----

    private static string Window() => Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
    private static string Xaml() => Repository.Read("src/EmberDeck.Setup/MainWindow.xaml").Replace("\r\n", "\n");

    [Fact]
    public void The_done_page_asks_instead_of_starting_and_only_then()
    {
        var window = Window();
        Assert.Contains("_askConsent = ConsentStep.ShouldAsk(_existing == null, _consentDataDirectory);", window, StringComparison.Ordinal);
        Assert.Contains("_consentDataDirectory = ConsentStep.DataDirectory(_payload.TestBuild);", window, StringComparison.Ordinal);
        // The numbers load in the background from the start of the installation, only when the question will come.
        Assert.Contains("if (_askConsent) _community = CommunityStats.FetchAsync(", window, StringComparison.Ordinal);
        Assert.True(window.IndexOf("if (_askConsent) _community = CommunityStats.FetchAsync(", StringComparison.Ordinal) < window.IndexOf("result = await Engine.InstallAsync(", StringComparison.Ordinal));
        Assert.Contains("if (_askConsent) ShowConsent();\n            else Show(DonePage);", window, StringComparison.Ordinal);
        // The automatic start only for the plain done page (update, repair, an earlier decision).
        Assert.Contains("if (options.StartAfter && !_askConsent) { await Task.Delay(_reducedMotion ? 400 : 1300); Launch(); }", window, StringComparison.Ordinal);
        // The question appears after a successful new installation, or as a preview page (nothing written there).
        Assert.Equal(2, Regex.Matches(window, @"\bShowConsent\(\);").Count);
        Assert.Contains("case \"consent-details\":", window, StringComparison.Ordinal);
    }

    [Fact]
    public void Both_answers_write_and_closing_writes_nothing()
    {
        var window = Window();
        var answer = Body(window, "private void AnswerConsent(bool granted)");
        // Written first (never in a preview), then "Ja" thanks and "Nein" goes on at once.
        Assert.Contains("if (!_preview) ConsentStep.Write(_consentDataDirectory, granted, DateTime.UtcNow, _payload.Version);", answer, StringComparison.Ordinal);
        Assert.Contains("if (granted) ShowThanks();\n        else FinishConsent();", answer, StringComparison.Ordinal);
        Assert.True(answer.IndexOf("ConsentStep.Write(", StringComparison.Ordinal) < answer.IndexOf("ShowThanks();", StringComparison.Ordinal));
        Assert.Contains("if (_startAfter && !_preview) Launch();\n        else Close();", Body(window, "private void FinishConsent()"), StringComparison.Ordinal);
        Assert.Contains("private void OnConsentGrant(object sender, RoutedEventArgs e) => AnswerConsent(granted: true);", window, StringComparison.Ordinal);
        Assert.Contains("private void OnConsentDeny(object sender, RoutedEventArgs e) => AnswerConsent(granted: false);", window, StringComparison.Ordinal);
        // X, Alt+F4, Esc: no answer (the app asks at its first start), EmberDeck still starts when it should.
        var closing = Body(window, "private void CloseConsentWithoutAnswer()");
        Assert.DoesNotContain("Write", closing, StringComparison.Ordinal);
        Assert.Contains("if (!_preview && _startAfter) StartInstalledApp();", closing, StringComparison.Ordinal);
        Assert.Contains("else if (_consentOpen) CloseConsentWithoutAnswer();", window, StringComparison.Ordinal);
        // The decision is written in exactly one place.
        Assert.Single(Regex.Matches(window, @"ConsentStep\.Write\("));
        Assert.DoesNotContain("UsageConsentFile.Write(", window, StringComparison.Ordinal);
    }

    [Fact]
    public void The_two_answers_are_equal_and_neither_is_preselected()
    {
        var xaml = Xaml();
        var page = xaml[xaml.IndexOf("x:Name=\"ConsentPage\"", StringComparison.Ordinal)..];
        page = page[..page.IndexOf("<!-- Error -->", StringComparison.Ordinal)];
        var deny = Regex.Match(page, "<Button x:Name=\"ConsentDenyButton\"[^>]*>").Value;
        var grant = Regex.Match(page, "<Button x:Name=\"ConsentGrantButton\"[^>]*>").Value;
        Assert.Contains("Style=\"{StaticResource Secondary}\"", deny, StringComparison.Ordinal);
        Assert.Contains("Style=\"{StaticResource Primary}\"", grant, StringComparison.Ordinal);
        // Decline first (also in the Tab order), equal widths (one uniform row), no Enter default.
        Assert.True(page.IndexOf("ConsentDenyButton", StringComparison.Ordinal) < page.IndexOf("ConsentGrantButton", StringComparison.Ordinal));
        Assert.True(page.IndexOf("ConsentPrivacyLink", StringComparison.Ordinal) < page.IndexOf("ConsentDenyButton", StringComparison.Ordinal));
        Assert.Contains("<UniformGrid Grid.Row=\"2\" Rows=\"1\" Columns=\"2\"", page, StringComparison.Ordinal);
        Assert.DoesNotContain("IsDefault", page, StringComparison.Ordinal);
        Assert.DoesNotContain("IsCancel", page, StringComparison.Ordinal);
        // Focus starts on the title, never on an answer.
        var show = Body(Window(), "private void ShowConsent()");
        Assert.Contains("ConsentTitle.Focus()", show, StringComparison.Ordinal);
        Assert.DoesNotContain("Button.Focus()", show, StringComparison.Ordinal);
        Assert.Contains("LaunchButton.IsDefault = InstallButton.IsDefault = false;", show, StringComparison.Ordinal);
    }

    [Fact]
    public void The_decline_button_is_a_real_button_with_a_visible_border()
    {
        var app = Repository.Read("src/EmberDeck.Setup/App.xaml").Replace("\r\n", "\n");
        string Color(string key) => Regex.Match(app, $"<SolidColorBrush x:Key=\"{key}\" Color=\"(#[0-9A-Fa-f]{{6}})\"/>").Groups[1].Value;
        var style = app[app.IndexOf("<Style x:Key=\"Secondary\"", StringComparison.Ordinal)..];
        style = style[..style.IndexOf("</Style>", StringComparison.Ordinal)];
        var primary = app[app.IndexOf("<Style x:Key=\"Primary\"", StringComparison.Ordinal)..];
        primary = primary[..primary.IndexOf("</Style>", StringComparison.Ordinal)];
        foreach (var setter in new[] { "<Setter Property=\"FontSize\" Value=\"16\"/>", "<Setter Property=\"FontWeight\" Value=\"Bold\"/>", "<Setter Property=\"MinHeight\" Value=\"54\"/>", "<Setter Property=\"MinWidth\" Value=\"200\"/>" })
        {
            Assert.Contains(setter, style, StringComparison.Ordinal);
            Assert.Contains(setter, primary, StringComparison.Ordinal);
        }
        Assert.Contains("<Setter Property=\"Background\" Value=\"{StaticResource Surface}\"/>", style, StringComparison.Ordinal);
        Assert.Contains("<Setter Property=\"Foreground\" Value=\"{StaticResource Ink}\"/>", style, StringComparison.Ordinal);
        Assert.Contains("<Setter Property=\"BorderBrush\" Value=\"{StaticResource SecondaryEdge}\"/>", style, StringComparison.Ordinal);
        Assert.DoesNotContain("Accent", style, StringComparison.Ordinal);
        // WCAG 1.4.11: the border at least 3:1 against the window, the text at least 4.5:1 on the fill.
        Assert.True(Contrast(Color("SecondaryEdge"), Color("Back")) >= 3.0, $"border {Contrast(Color("SecondaryEdge"), Color("Back")):0.00}:1");
        Assert.True(Contrast(Color("SecondaryEdgeHover"), Color("Back")) >= 3.0);
        Assert.True(Contrast(Color("Ink"), Color("Surface")) >= 4.5);
        Assert.True(Contrast(Color("Ink"), Color("SurfaceHover")) >= 4.5);
    }

    // ---- after "Ja, gerne unterstützen": thanks and the invitation to the community ----

    [Fact]
    public void The_invitation_is_the_apps_permanent_community_invite()
    {
        Assert.Equal("https://discord.gg/pysEp7V2RD", ConsentStep.DiscordInvite);
        Assert.Equal(ConsentStep.DiscordInvite, LauncherService.WebTarget("community"));
        // The privacy policy link is the app's too ("privacy-usage"), at the section about the usage numbers.
        Assert.Equal(LauncherService.WebTarget("privacy-usage"), ConsentStep.PrivacyUrl("https://github.com/" + UpdateService.Repository, english: true));
        Assert.Equal(LauncherService.WebTarget("privacy-usage-de"), ConsentStep.PrivacyUrl("https://github.com/" + UpdateService.Repository, english: false));
    }

    [Theory]
    [InlineData(true, false, "Jetzt einrichten")]
    [InlineData(false, false, "Fertig")]
    [InlineData(true, true, "Set up now")]
    [InlineData(false, true, "Done")]
    public void The_main_button_of_the_thanks_says_what_comes_next(bool startAfter, bool english, string text) =>
        Assert.Equal(text, ConsentStep.ThanksButton(startAfter, english));

    [Fact]
    public void Opening_the_invitation_tells_the_app_not_to_invite_again()
    {
        var key = @"Software\EmberDeckSetupTest-" + Guid.NewGuid().ToString("N");
        try
        {
            Engine.SetCommunityJoined(Microsoft.Win32.Registry.CurrentUser, key);
            using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key))
            {
                Assert.Equal("joined", k!.GetValue("Community"));
                Assert.Equal(Microsoft.Win32.RegistryValueKind.String, k.GetValueKind("Community"));
            }
            // Again: the same value, no error.
            Engine.SetCommunityJoined(Microsoft.Win32.Registry.CurrentUser, key);
            using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key)) Assert.Equal("joined", k!.GetValue("Community"));
        }
        finally { Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(key, throwOnMissingSubKey: false); }
        Assert.Contains("public static void SetCommunityJoined() => SetCommunityJoined(Registry.CurrentUser, @\"Software\\EmberDeck\");", Repository.Read("src/EmberDeck.Setup/Engine.cs"), StringComparison.Ordinal);
    }

    [Fact]
    public void The_thanks_open_the_invitation_and_go_on_like_the_answers()
    {
        var window = Window();
        var discord = Body(window, "private void OnDiscord(object sender, RoutedEventArgs e)");
        // Opened with the default handler; only a real (not test, not preview) run tells the app.
        Assert.Contains("Process.Start(new ProcessStartInfo(ConsentStep.DiscordInvite) { UseShellExecute = true })", discord, StringComparison.Ordinal);
        Assert.Contains("if (!_payload.TestBuild) Engine.SetCommunityJoined();", discord, StringComparison.Ordinal);
        Assert.True(discord.IndexOf("if (!_preview)", StringComparison.Ordinal) < discord.IndexOf("Process.Start(", StringComparison.Ordinal));
        Assert.Contains("ThanksDiscordText.Text = L.T(\"Discord geöffnet\", \"Discord opened\");", discord, StringComparison.Ordinal);
        // The main button goes on exactly like the answers did; X/Alt+F4 starts EmberDeck as chosen and writes nothing more.
        Assert.Contains("FinishConsent();", Body(window, "private void OnThanksDone(object sender, RoutedEventArgs e)"), StringComparison.Ordinal);
        var closing = Body(window, "private void CloseThanks()");
        Assert.Contains("if (!_preview && _startAfter) StartInstalledApp();", closing, StringComparison.Ordinal);
        Assert.DoesNotContain("Write", closing, StringComparison.Ordinal);
        Assert.Contains("else if (_thanksOpen) CloseThanks();", window, StringComparison.Ordinal);
        // Focus on the new title; the main button's text follows "Danach starten und einrichten".
        var show = Body(window, "private void ShowThanks()");
        Assert.Contains("ThanksTitle.Focus()", show, StringComparison.Ordinal);
        Assert.Contains("ThanksDoneButton.Content = ConsentStep.ThanksButton(_startAfter, L.English);", show, StringComparison.Ordinal);
        Assert.Contains("ThanksActions.IsHitTestVisible = false;", show, StringComparison.Ordinal);
        var xaml = Xaml();
        var done = Regex.Match(xaml, "<Button x:Name=\"ThanksDoneButton\"[^>]*>").Value;
        Assert.Contains("Style=\"{StaticResource Primary}\"", done, StringComparison.Ordinal);
        Assert.DoesNotContain("IsDefault", done, StringComparison.Ordinal);
        Assert.Contains("Style=\"{StaticResource Secondary}\"", Regex.Match(xaml, "<Button x:Name=\"ThanksDiscordButton\"[^>]*>").Value, StringComparison.Ordinal);
        // The invitation stands centred between title and buttons, the Discord tile (blurple, white logo) beside the text.
        Assert.Contains("<Grid Grid.Row=\"1\" VerticalAlignment=\"Center\"", xaml, StringComparison.Ordinal);
        Assert.Contains("<Border Width=\"66\" Height=\"66\" CornerRadius=\"18\" Background=\"#5865F2\"", xaml, StringComparison.Ordinal);
        Assert.Contains("case \"consent-thanks\":", window, StringComparison.Ordinal);
    }

    private static double Contrast(string a, string b)
    {
        static double Luminance(string hex)
        {
            double Channel(int i)
            {
                var c = Convert.ToInt32(hex.Substring(i, 2), 16) / 255.0;
                return c <= 0.04045 ? c / 12.92 : Math.Pow((c + 0.055) / 1.055, 2.4);
            }
            return 0.2126 * Channel(1) + 0.7152 * Channel(3) + 0.0722 * Channel(5);
        }
        double x = Luminance(a), y = Luminance(b);
        return (Math.Max(x, y) + 0.05) / (Math.Min(x, y) + 0.05);
    }

    private static string Body(string source, string signature)
    {
        var start = source.IndexOf(signature, StringComparison.Ordinal);
        Assert.True(start >= 0, signature);
        var body = source[start..];
        return body[..body.IndexOf("\n    }", StringComparison.Ordinal)];
    }

    // ---- the binding wording (spec section 3), German with its English counterpart ----

    public static TheoryData<string, string> Texts() => new()
    {
        { "Unterstütze EmberDeck", "Support EmberDeck" },
        { "EmberDeck ist ein kostenloses Open-Source-Projekt, das ich in meiner Freizeit entwickle. Mit deiner Zustimmung hilfst du mir zu verstehen, wie viele Menschen EmberDeck nutzen und welche Versionen ich weiter unterstützen sollte.",
            "EmberDeck is a free open-source project that I build in my spare time. With your consent you help me understand how many people use EmberDeck and which versions I should keep supporting." },
        { "aktive Installationen", "active installations" },
        { "aktive Installation", "active installation" },
        { "in den letzten 30 Tagen", "in the last 30 days" },
        { "gerade online", "online right now" },
        { "in den letzten 7 Tagen", "in the last 7 days" },
        { "Noch zählt niemand mit – du kannst eine der Ersten sein.", "Nobody is counted yet – you could be one of the first." },
        { "Gezählt werden nur Installationen, die Nutzungszahlen senden.", "Only installations that send usage numbers are counted." },
        { "Die Community-Zahlen sind gerade nicht erreichbar.", "The community numbers can't be reached right now." },
        { "Kein Name, keine E-Mail, kein Konto", "No name, no e-mail, no account" },
        { "EmberDeck speichert keine IP-Adressen", "EmberDeck does not store IP addresses" },
        { "Keine Hardwaredaten", "No hardware data" },
        { "Keine Spiel- oder Widget-Daten", "No game or widget data" },
        { "Jederzeit abschaltbar", "Switch off any time" },
        { "Übermittelt werden nur eine zufällige Installations-ID und deine EmberDeck-Version.", "Only a random installation ID and your EmberDeck version are sent." },
        { "Mehr zum Datenschutz", "More about privacy" },
        { "Nein, danke", "No, thanks" },
        { "Ja, gerne unterstützen", "Yes, happy to support" },
        { "EmberDeck ist installiert", "EmberDeck is installed" },
        { "Datenschutz bei den Nutzungszahlen", "Privacy of the usage numbers" },
        { "Was gesendet wird", "What is sent" },
        { "Eine zufällige Installations-ID und die EmberDeck-Version. Die ID entsteht erst nach deiner Zustimmung, liegt in der Datei usage-id im EmberDeck-Datenordner und ist aus nichts abgeleitet – nicht aus Hardware, Windows-Konto oder Netzwerk.",
            "A random installation ID and the EmberDeck version. The ID is only created after you agree, lives in the file usage-id in EmberDeck's data folder and is derived from nothing – not from hardware, your Windows account or the network." },
        { "Wiedererkennung", "Recognition" },
        { "Über die ID erkennt der Zähldienst dieselbe Installation wieder, damit sie nur einmal zählt. Gespeichert wird nicht die ID selbst, sondern nur ein Prüfwert (Hash) davon.",
            "The ID lets the counting service recognise the same installation so it is counted once. It does not store the ID itself, only a hash of it." },
        { "Wann", "When" },
        { "Etwa eine Minute nach dem Start, danach alle 30 Minuten, solange EmberDeck läuft.", "About a minute after start, then every 30 minutes while EmberDeck runs." },
        { "Wie lange", "How long" },
        { "Gespeichert werden der Hash, die Version und der Zeitpunkt der letzten Meldung. 31 Tage nach der letzten Meldung wird der Eintrag automatisch gelöscht.",
            "The hash, the version and the time of the last message are stored. The entry is deleted automatically 31 days after the last message." },
        { "Der Zähldienst läuft bei Cloudflare. Wie bei jeder Internetverbindung wird dabei deine IP-Adresse übertragen; Cloudflare verarbeitet sie zur Zustellung und zum Schutz vor Missbrauch (siehe Datenschutzerklärung von Cloudflare). EmberDeck speichert sie nicht, und alle Protokolle im Cloudflare-Konto des Projekts sind abgeschaltet.",
            "The counting service runs on Cloudflare. As with any connection, your IP address is transmitted; Cloudflare processes it to deliver the message and to protect against abuse (see Cloudflare's privacy policy). EmberDeck does not store it, and all logging in the project's Cloudflare account is switched off." },
        { "Widerruf", "Withdrawing" },
        { "Jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen. EmberDeck sendet dann sofort nichts mehr, löscht die ID auf deinem PC und bittet den Zähldienst, deinen Eintrag zu löschen. Schaltest du es später wieder ein, entsteht eine neue ID.",
            "Any time under Settings → Help & info → Usage numbers. EmberDeck then stops sending at once, deletes the ID on your PC and asks the counting service to delete your entry. If you switch it on again later, a new ID is created." },
        { "Community-Zahlen", "Community numbers" },
        { "Die Community-Zahlen ruft EmberDeck ohne ID ab. Das Anzeigen zählt nichts mit.", "EmberDeck fetches the community numbers without any ID. Showing them counts nothing." },
        { "Vollständige Datenschutzerklärung", "Full privacy policy" },
        // The thanks after "Ja, gerne unterstützen".
        { "Danke für deine Unterstützung!", "Thank you for your support!" },
        { "Schön, dass du dabei bist! Komm doch auch in die EmberDeck-Community auf Discord: Dort stellst du Fragen, teilst Ideen und erfährst als Erste von neuen Versionen.",
            "Glad you're on board! Why not join the EmberDeck community on Discord too: ask questions, share ideas and be the first to hear about new versions." },
        { "Ändern kannst du das jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen.", "You can change this any time under Settings → Help & info → Usage numbers." },
        { "Zum Discord-Server", "Go to the Discord server" },
        { "Discord geöffnet", "Discord opened" },
        { "Jetzt einrichten", "Set up now" },
        { "Fertig", "Done" },
    };

    [Theory]
    [MemberData(nameof(Texts))]
    public void Every_text_of_the_question_is_there_in_both_languages(string german, string english)
    {
        var sources = Window() + "\n" + Repository.Read("src/EmberDeck.Setup/CommunityStats.cs") + "\n" + Repository.Read("src/EmberDeck.Setup/ConsentStep.cs");
        var pair = new Regex("\"" + Regex.Escape(german) + "\",\\s*\"" + Regex.Escape(english) + "\"");
        Assert.True(pair.IsMatch(sources), $"missing: L.T(\"{german}\", \"{english}\")");
    }

    [Fact]
    public void The_cloudflare_row_and_the_old_ip_wording()
    {
        var window = Window();
        Assert.Contains("(\"Cloudflare\",\n                L.T(\"Der Zähldienst läuft bei Cloudflare.", window, StringComparison.Ordinal);
        // The absolute claim of the first draft is gone (the legal check: Cloudflare processes the IP).
        Assert.DoesNotContain("Keine Speicherung deiner IP-Adresse", window, StringComparison.Ordinal);
        Assert.DoesNotContain("Your IP address is not stored", window, StringComparison.Ordinal);
    }
}
