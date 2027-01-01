using System.Net;
using System.Net.Http;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>
/// "Anonyme Nutzungszahlen", opt-in: nothing goes out and no ID exists before the person agreed; the decision lives in
/// "usage-consent" (never the profile); 0.32.0's automatic counting is never taken as consent; withdrawing stops at once,
/// deletes the ID and asks the service to delete the entry; agreeing again makes a new ID. What goes out (only a random
/// ID and the version), where to (only the fixed counting service) and how often. The public community numbers are
/// fetched without any ID, cookie or count, and only plausible, recent numbers are shown.
/// </summary>
public sealed class UsageStatsTests : IDisposable
{
    private readonly string _root = Path.Combine(TestDataFolder.Root, "usage-" + Guid.NewGuid().ToString("N"));
    private DateTimeOffset _now = DateTimeOffset.UtcNow;

    public UsageStatsTests() => Directory.CreateDirectory(_root);
    public void Dispose() { try { Directory.Delete(_root, true); } catch (IOException) { } }

    private sealed class Recorder : HttpMessageHandler
    {
        public readonly List<(HttpRequestMessage Request, string Body)> Sent = [];
        public HttpStatusCode Answer = HttpStatusCode.NoContent;
        public string? Content;
        /// <summary>Holds every answer until released (a message "on its way").</summary>
        public TaskCompletionSource? Hold;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var body = request.Content == null ? "" : await request.Content.ReadAsStringAsync(cancellationToken);
            lock (Sent) Sent.Add((request, body));
            if (Hold != null) await Hold.Task.WaitAsync(cancellationToken);
            var response = new HttpResponseMessage(Answer);
            if (Content != null) response.Content = new StringContent(Content, System.Text.Encoding.UTF8, "application/json");
            return response;
        }
        public int Count(string path) { lock (Sent) return Sent.Count(s => s.Request.RequestUri!.AbsolutePath == path); }
    }

    private string Consent => Path.Combine(_root, UsageConsentFile.FileName);
    private string IdFile => Path.Combine(_root, UsageConsentFile.IdFileName);
    private string OffFile => Path.Combine(_root, UsageConsentFile.LegacyOffFileName);

    private (UsageStats stats, Recorder http, Recorder community) Setup(bool allowed = true, JsonNode? profile = null, bool load = true, string version = "0.33.0")
    {
        var http = new Recorder();
        var community = new Recorder();
        var stats = new UsageStats(new HttpClient(http), new HttpClient(community), version) { Now = () => _now, Folder = () => _root, Allowed = () => allowed };
        if (load) stats.Load(profile);
        return (stats, http, community);
    }

    /// <summary>Waits for something done in the background.</summary>
    private static Task Until(Func<bool> done) => Hang.Until(done);

    private static JsonNode Profile(bool? usageStats) => JsonNode.Parse($$"""{ "settings": { "usageStats": {{(usageStats == null ? "null" : usageStats.Value ? "true" : "false")}} } }""")!;
    private static string State(UsageStats stats) => (string)stats.State()["state"]!;

    /// <summary>Lets time pass and ticks like the regular update does: first tick sets the wait, the next one sends.</summary>
    private async Task TickUntilSent(UsageStats stats, Recorder http, int expected)
    {
        stats.Tick();
        _now += stats.FirstDelay;
        stats.Tick();
        await Until(() => http.Count(UsageStats.PingPath) >= expected);
    }

    [Fact]
    public async Task A_fresh_installation_is_not_decided_asks_and_sends_nothing_and_has_no_id()
    {
        var (stats, http, _) = Setup();
        var state = stats.State();
        Assert.Equal("unknown", (string)state["state"]!);
        Assert.True((bool)state["prompt"]!);
        Assert.True((bool)state["sends"]!);
        Assert.Null(state["previous"]);
        _now += TimeSpan.FromHours(2);
        for (var i = 0; i < 5; i++) { stats.Tick(); _now += TimeSpan.FromMinutes(11); }
        await Task.Delay(50);
        Assert.Empty(http.Sent);
        Assert.False(File.Exists(IdFile));
        Assert.False(await stats.SendAsync());
        Assert.Empty(http.Sent);
        Assert.False(File.Exists(IdFile));
        // The decision file says so, and nothing else was written.
        Assert.True(UsageConsentFile.TryRead(Consent, out var record) == UsageConsentFile.ReadResult.Ok && record.Choice == UsageConsentRecord.Unknown);
    }

    [Fact]
    public async Task Counting_that_was_on_by_itself_in_0_32_is_never_consent_and_its_id_goes_unread()
    {
        // 0.32.0: the person was told (usageStats true) and an ID was sent every 10 minutes.
        File.WriteAllText(IdFile, new string('a', 32));
        var (stats, http, _) = Setup(profile: Profile(true));
        var state = stats.State();
        Assert.Equal("unknown", (string)state["state"]!);
        Assert.Equal("on", (string?)state["previous"]);
        Assert.True((bool)state["prompt"]!);
        Assert.False(File.Exists(IdFile));
        _now += TimeSpan.FromHours(1);
        stats.Tick(); _now += TimeSpan.FromMinutes(5); stats.Tick();
        await Task.Delay(50);
        Assert.Empty(http.Sent);
    }

    [Theory]
    [InlineData(true, null)]   // "usage-off": switched off on this PC
    [InlineData(false, false)] // the profile said false
    public void Switched_off_before_stays_declined_and_is_not_asked_again(bool offFile, bool? setting)
    {
        if (offFile) File.WriteAllText(OffFile, "off");
        File.WriteAllText(IdFile, new string('b', 32));
        var (stats, _, _) = Setup(profile: setting == null ? null : Profile(setting));
        var state = stats.State();
        Assert.Equal("denied", (string)state["state"]!);
        Assert.False((bool)state["prompt"]!);
        Assert.Equal("legacy-off", (string?)state["source"]);
        Assert.False(File.Exists(OffFile));
        Assert.False(File.Exists(IdFile));
    }

    [Fact]
    public async Task After_the_migration_a_profile_import_or_backup_can_never_switch_it_on()
    {
        var (first, _, _) = Setup();
        Assert.Equal("unknown", State(first));
        // Next start with an imported profile from a PC where it was on: still not decided, nothing sent.
        var (stats, http, _) = Setup(profile: Profile(true));
        Assert.Equal("unknown", State(stats));
        Assert.Null(stats.State()["previous"]);
        await TickUntilSent(stats, http, 0);
        await Task.Delay(50);
        Assert.Empty(http.Sent);
        // Declined, then a profile with usageStats true and an old usage-off gone: still declined.
        first.Set("denied", "prompt");
        var (again, http2, _) = Setup(profile: Profile(true));
        Assert.Equal("denied", State(again));
        await TickUntilSent(again, http2, 0);
        await Task.Delay(50);
        Assert.Empty(http2.Sent);
    }

    [Fact]
    public async Task Agreeing_sends_only_a_random_id_and_the_version_to_the_fixed_service_after_a_minute()
    {
        var (stats, http, _) = Setup();
        var state = stats.Set("granted", "prompt");
        Assert.Equal("granted", (string)state["state"]!);
        Assert.False((bool)state["prompt"]!);
        Assert.Equal("prompt", (string?)state["source"]);
        Assert.Matches("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$", (string?)state["at"]);
        Assert.False(File.Exists(IdFile));
        stats.Tick();
        await Task.Delay(50);
        Assert.Empty(http.Sent);
        _now += stats.FirstDelay;
        stats.Tick();
        await Until(() => http.Sent.Count >= 1);
        var (request, body) = Assert.Single(http.Sent);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal(UsageStats.Endpoint, request.RequestUri!.ToString());
        var json = JsonNode.Parse(body)!.AsObject();
        Assert.Equal(["id", "v"], json.Select(p => p.Key).Order().ToArray());
        Assert.Matches("^[0-9a-f]{32}$", (string?)json["id"]);
        Assert.Equal("0.33.0", (string?)json["v"]);
        Assert.Equal((string?)json["id"], File.ReadAllText(IdFile));
        Assert.False(request.Headers.Contains("Cookie"));
        Assert.False(request.Headers.Contains("Authorization"));
        // The decision is on record with its text version and time.
        Assert.Equal(UsageConsentFile.ReadResult.Ok, UsageConsentFile.TryRead(Consent, out var record));
        Assert.True(UsageConsentFile.IsValidGrant(record));
        Assert.Equal(UsageConsentFile.TextVersion, record.Text);
        Assert.Equal("prompt", record.Source);
    }

    [Fact]
    public async Task Withdrawing_stops_at_once_deletes_the_id_and_asks_the_service_to_forget_it()
    {
        var (stats, http, _) = Setup();
        stats.Set("granted", "prompt");
        await TickUntilSent(stats, http, 1);
        var id = File.ReadAllText(IdFile);
        var state = stats.Set("denied", "settings");
        Assert.Equal("denied", (string)state["state"]!);
        Assert.False(File.Exists(IdFile));
        await Until(() => http.Count(UsageStats.ForgetPath) >= 1);
        var forget = http.Sent.Single(s => s.Request.RequestUri!.AbsolutePath == UsageStats.ForgetPath);
        Assert.Equal(UsageStats.Base + UsageStats.ForgetPath, forget.Request.RequestUri!.ToString());
        var json = JsonNode.Parse(forget.Body)!.AsObject();
        Assert.Equal(["id"], json.Select(p => p.Key).ToArray());
        Assert.Equal(id, (string?)json["id"]);
        // Nothing more goes out.
        var before = http.Count(UsageStats.PingPath);
        for (var i = 0; i < 4; i++) { _now += TimeSpan.FromMinutes(11); stats.Tick(); }
        Assert.False(await stats.SendAsync());
        await Task.Delay(50);
        Assert.Equal(before, http.Count(UsageStats.PingPath));
        Assert.Equal("denied", State(Setup().stats));
    }

    [Fact]
    public async Task A_message_on_its_way_is_cancelled_by_withdrawing()
    {
        var (stats, http, _) = Setup();
        stats.Set("granted", "prompt");
        http.Hold = new TaskCompletionSource();
        var sending = stats.SendAsync();
        await Until(() => http.Sent.Count >= 1);
        stats.Set("denied", "settings");
        Assert.False(await sending.WaitAsync(Hang.Limit));
        Assert.False(File.Exists(IdFile));
    }

    [Fact]
    public async Task Agreeing_again_makes_a_new_id()
    {
        var (stats, http, _) = Setup();
        stats.Set("granted", "settings");
        await TickUntilSent(stats, http, 1);
        var first = File.ReadAllText(IdFile);
        stats.Set("denied", "settings");
        stats.Set("granted", "settings");
        Assert.False(File.Exists(IdFile));
        await TickUntilSent(stats, http, 2);
        var second = File.ReadAllText(IdFile);
        Assert.Matches("^[0-9a-f]{32}$", second);
        Assert.NotEqual(first, second);
    }

    [Fact]
    public async Task A_damaged_decision_file_sends_nothing_and_does_not_ask()
    {
        File.WriteAllText(Consent, "schema=1\nchoice=maybe\n");
        File.WriteAllText(IdFile, new string('c', 32));
        var (stats, http, _) = Setup();
        var state = stats.State();
        Assert.Equal("denied", (string)state["state"]!);
        Assert.False((bool)state["prompt"]!);
        Assert.False(File.Exists(IdFile));
        _now += TimeSpan.FromHours(1);
        stats.Tick(); _now += TimeSpan.FromMinutes(2); stats.Tick();
        await Task.Delay(50);
        Assert.Empty(http.Sent);
        // The damaged file stays until the next decision replaces it.
        Assert.Equal("schema=1\nchoice=maybe\n", File.ReadAllText(Consent));
        Assert.Equal("granted", (string)stats.Set("granted", "settings")["state"]!);
    }

    [Theory]
    [InlineData("prompt")]
    [InlineData("setup")]
    public async Task From_0_33_1_a_no_in_the_question_or_the_installer_of_0_33_0_is_asked_once_more(string source)
    {
        UsageConsentFile.Write(Consent, UsageConsentFile.Decision(false, source, DateTime.UtcNow.AddHours(-1), "0.33.0"));
        // 0.33.0 itself never asks again.
        Assert.False((bool)Setup().stats.State()["prompt"]!);
        var (stats, http, _) = Setup(version: "0.33.1");
        var state = stats.State();
        Assert.Equal("denied", (string)state["state"]!);
        Assert.True((bool)state["prompt"]!);
        Assert.Null(state["previous"]);
        // Asked, nothing is sent meanwhile, and the new answer ends it for good: also "Nein" again.
        stats.Tick(); _now += TimeSpan.FromHours(1); stats.Tick();
        await Task.Delay(50);
        Assert.Empty(http.Sent);
        Assert.False((bool)stats.Set("denied", "prompt")["prompt"]!);
        Assert.Contains("app=0.33.1", File.ReadAllText(Consent));
        Assert.False((bool)Setup(version: "0.33.1").stats.State()["prompt"]!);
        Assert.False((bool)Setup(version: "0.34.0").stats.State()["prompt"]!);
    }

    [Fact]
    public void From_0_33_1_a_yes_after_asking_again_counts_and_is_never_asked_again()
    {
        UsageConsentFile.Write(Consent, UsageConsentFile.Decision(false, "prompt", DateTime.UtcNow.AddHours(-1), "0.33.0"));
        var (stats, _, _) = Setup(version: "0.33.1");
        Assert.True((bool)stats.State()["prompt"]!);
        var state = stats.Set("granted", "prompt");
        Assert.Equal("granted", (string)state["state"]!);
        Assert.False((bool)state["prompt"]!);
        Assert.False((bool)Setup(version: "0.33.1").stats.State()["prompt"]!);
    }

    [Theory]
    [InlineData(false, "settings", "0.33.0")]   // switched off in the settings: a choice of its own
    [InlineData(false, "legacy-off", "0.33.0")] // switched off in 0.32.0
    [InlineData(false, "prompt", "0.33.1")]     // already answered in 0.33.1
    [InlineData(true, "prompt", "0.33.0")]      // agreed: stays yes, never asked
    [InlineData(true, "setup", "0.33.0")]
    public void From_0_33_1_no_one_else_is_asked_again(bool granted, string source, string app)
    {
        UsageConsentFile.Write(Consent, UsageConsentFile.Decision(granted, source, DateTime.UtcNow.AddHours(-1), app));
        var state = Setup(version: "0.33.1").stats.State();
        Assert.Equal(granted ? "granted" : "denied", (string)state["state"]!);
        Assert.False((bool)state["prompt"]!);
    }

    [Fact]
    public void Asking_again_needs_a_copy_that_can_send_and_a_readable_file()
    {
        UsageConsentFile.Write(Consent, UsageConsentFile.Decision(false, "prompt", DateTime.UtcNow.AddHours(-1), "0.33.0"));
        Assert.False((bool)Setup(allowed: false, version: "0.33.1").stats.State()["prompt"]!);
        File.WriteAllText(Consent, "schema=1\nchoice=maybe\n");
        Assert.False((bool)Setup(version: "0.33.1").stats.State()["prompt"]!);
    }

    [Fact]
    public void A_grant_on_an_older_text_version_counts_as_not_decided()
    {
        File.WriteAllText(Consent, "schema=1\nchoice=granted\ntext=0\nat=2026-12-01T10:00:00Z\nsource=setup\n");
        Assert.Equal(UsageConsentFile.ReadResult.Damaged, UsageConsentFile.TryRead(Consent, out _));
        // A valid but older grant: simulated through the rule itself.
        var record = UsageConsentFile.Decision(true, "setup", DateTime.UtcNow);
        record.Text = UsageConsentFile.RequiredTextVersion - 1;
        Assert.False(UsageConsentFile.IsValidGrant(record));
    }

    [Theory]
    [InlineData("setup", 1)]             // "Ja, gerne unterstützen" up to 0.36.1: text version 1 still counts
    [InlineData("setup-preselected", 2)] // the box on the last page was ticked in advance and stayed so
    public async Task The_setups_decision_is_taken_as_it_is(string source, int text)
    {
        var record = UsageConsentFile.Decision(true, source, DateTime.UtcNow, "0.37.0");
        record.Text = text;
        UsageConsentFile.Write(Consent, record);
        var (stats, http, _) = Setup(profile: Profile(false));
        var state = stats.State();
        Assert.Equal("granted", (string)state["state"]!);
        // The name stays as the setup wrote it: how the decision came about can be told later.
        Assert.Equal(source, (string?)state["source"]);
        Assert.Contains($"source={source}\n", File.ReadAllText(Consent), StringComparison.Ordinal);
        Assert.False((bool)state["prompt"]!);
        await TickUntilSent(stats, http, 1);
        Assert.Equal(1, http.Count(UsageStats.PingPath));
    }

    [Fact]
    public async Task The_box_ticked_in_advance_is_switched_off_like_any_other_yes()
    {
        UsageConsentFile.Write(Consent, UsageConsentFile.Decision(true, UsageConsentRecord.FromPreselectedBox, DateTime.UtcNow, "0.37.0"));
        var (stats, http, _) = Setup(version: "0.37.0");
        await TickUntilSent(stats, http, 1);
        Assert.True(File.Exists(IdFile));
        Assert.Equal("denied", (string)stats.Set("denied", "settings")["state"]!);
        Assert.False(File.Exists(IdFile));
        await Until(() => http.Count(UsageStats.ForgetPath) == 1);
        Assert.False((bool)Setup(version: "0.37.0").stats.State()["prompt"]!);
    }

    [Fact]
    public void Who_took_the_tick_out_is_not_asked_again()
    {
        UsageConsentFile.Write(Consent, UsageConsentFile.Decision(false, UsageConsentRecord.FromSetup, DateTime.UtcNow, "0.37.0"));
        foreach (var version in new[] { "0.37.0", "0.38.0" })
        {
            var state = Setup(version: version).stats.State();
            Assert.Equal("denied", (string)state["state"]!);
            Assert.False((bool)state["prompt"]!);
        }
    }

    [Fact]
    public async Task An_old_id_from_before_the_setups_answer_is_never_used()
    {
        // A kept data folder of 0.32.0 (an ID made without consent), then a new installation whose setup page said yes.
        File.WriteAllText(IdFile, new string('d', 32));
        File.SetLastWriteTimeUtc(IdFile, DateTime.UtcNow.AddDays(-3));
        UsageConsentFile.Write(Consent, UsageConsentFile.Decision(true, "setup", DateTime.UtcNow, "0.33.0"));
        var (stats, http, _) = Setup();
        Assert.Equal("granted", State(stats));
        Assert.False(File.Exists(IdFile));
        await TickUntilSent(stats, http, 1);
        var id = (string?)JsonNode.Parse(http.Sent.Single().Body)!["id"];
        Assert.NotEqual(new string('d', 32), id);
        // An ID made after agreeing stays over a restart.
        var (again, http2, _) = Setup();
        await TickUntilSent(again, http2, 1);
        Assert.Equal(id, (string?)JsonNode.Parse(http2.Sent.Single().Body)!["id"]);
    }

    [Fact]
    public async Task Agreeing_again_while_agreed_changes_nothing()
    {
        var (stats, http, _) = Setup();
        stats.Set("granted", "prompt");
        await TickUntilSent(stats, http, 1);
        var id = File.ReadAllText(IdFile);
        var before = File.ReadAllText(Consent);
        _now += TimeSpan.FromHours(1);
        Assert.Equal("granted", (string)stats.Set("granted", "settings")["state"]!);
        Assert.Equal(before, File.ReadAllText(Consent));
        Assert.Equal(id, File.ReadAllText(IdFile));
        // And over a restart the same ID stays (it is not older than the decision).
        var (again, http2, _) = Setup();
        await TickUntilSent(again, http2, 1);
        Assert.Equal(id, (string?)JsonNode.Parse(http2.Sent.Single().Body)!["id"]);
    }

    [Fact]
    public void A_decision_time_in_the_future_never_makes_a_new_id_at_every_start()
    {
        var future = DateTime.UtcNow.AddDays(2);
        UsageConsentFile.Write(Consent, UsageConsentFile.Decision(true, "prompt", future, "0.33.0"));
        File.WriteAllText(IdFile, new string('e', 32));
        Setup();
        Assert.True(File.Exists(IdFile));
    }

    [Fact]
    public void An_answer_with_a_key_given_twice_is_invalid_not_an_error()
    {
        var result = UsageStats.Community("""{"at":"2026-12-18T10:00:00Z","live":1,"live":2,"day":3,"week":4,"month":5}""", DateTimeOffset.Parse("2026-12-18T10:01:00Z", System.Globalization.CultureInfo.InvariantCulture));
        Assert.False((bool)result["ok"]!);
        Assert.Equal("invalid", (string?)result["reason"]);
    }

    [Fact]
    public async Task Test_copies_and_debug_builds_send_nothing_and_do_not_ask()
    {
        var (stats, http, _) = Setup(allowed: false);
        Assert.False((bool)stats.State()["prompt"]!);
        Assert.False((bool)stats.State()["sends"]!);
        stats.Set("granted", "settings");
        _now += TimeSpan.FromHours(1);
        stats.Tick(); _now += TimeSpan.FromMinutes(2); stats.Tick();
        Assert.False(await stats.SendAsync());
        await Task.Delay(50);
        Assert.Empty(http.Sent);
        Assert.False(File.Exists(IdFile));
#if DEBUG
        Assert.False(UsageStats.BuildAllows);
#endif
    }

    [Theory]
    [InlineData("granted", "setup")]
    [InlineData("granted", "setup-preselected")]
    [InlineData("maybe", "prompt")]
    [InlineData("granted", "")]
    public void Only_the_interfaces_own_answers_are_taken(string choice, string source)
    {
        var (stats, _, _) = Setup();
        Assert.Throws<ArgumentException>(() => stats.Set(choice, source));
        Assert.Equal("unknown", State(stats));
    }

    [Fact]
    public void The_counting_service_is_a_public_https_address_and_names_no_home_network()
    {
        var uri = new Uri(UsageStats.Endpoint);
        Assert.Equal(Uri.UriSchemeHttps, uri.Scheme);
        Assert.True(uri.IsDefaultPort);
        Assert.Equal(UriHostNameType.Dns, uri.HostNameType);
        Assert.False(SafeHttp.LooksLocal(uri));
        Assert.EndsWith(".workers.dev", uri.Host);
    }

    [Fact]
    public void The_id_is_random_kept_per_data_folder_and_replaced_when_damaged()
    {
        var (stats, _, _) = Setup();
        stats.Set("granted", "settings");
        var first = stats.Id();
        Assert.Equal(first, stats.Id());
        Assert.Equal(first, File.ReadAllText(IdFile));
        var otherRoot = Path.Combine(_root, "other");
        using var other = new UsageStats(new HttpClient(new Recorder()), new HttpClient(new Recorder()), "0.33.0") { Folder = () => otherRoot };
        Assert.NotEqual(first, other.Id());
        File.WriteAllText(IdFile, "not an id");
        Assert.Matches("^[0-9a-f]{32}$", stats.Id());
        Assert.NotEqual(first, stats.Id());
    }

    [Fact]
    public void An_id_file_that_cannot_be_read_right_now_is_not_replaced()
    {
        var (stats, _, _) = Setup();
        stats.Set("granted", "settings");
        var first = stats.Id();
        using (new FileStream(IdFile, FileMode.Open, FileAccess.Read, FileShare.None))
            Assert.Throws<IOException>(() => stats.Id());
        Assert.Equal(first, stats.Id());
    }

    [Fact]
    public async Task A_refusal_by_the_server_never_makes_it_send_more_often()
    {
        var start = _now;
        var (stats, http, _) = Setup();
        stats.Set("granted", "prompt");
        http.Answer = (HttpStatusCode)429;
        Assert.False(await stats.SendAsync());
        _now = start + UsageStats.Retry;
        stats.Tick();
        await Task.Delay(50);
        Assert.Single(http.Sent);
        _now = start + stats.Interval;
        stats.Tick();
        await Until(() => http.Sent.Count >= 2);
        Assert.Equal(2, http.Sent.Count);
    }

    [Fact]
    public async Task It_waits_a_minute_after_agreeing_then_every_thirty_minutes_and_retries_sooner_after_a_failure()
    {
        var (stats, http, _) = Setup();
        Assert.Equal(TimeSpan.FromMinutes(30), stats.Interval);
        stats.Set("granted", "prompt");
        stats.Tick();
        await Task.Delay(50);
        Assert.Empty(http.Sent);
        _now += stats.FirstDelay;
        stats.Tick();
        await Until(() => http.Sent.Count >= 1);
        Assert.Single(http.Sent);
        _now += TimeSpan.FromMinutes(29);
        stats.Tick();
        await Task.Delay(50);
        Assert.Single(http.Sent);
        _now += TimeSpan.FromMinutes(1);
        http.Answer = HttpStatusCode.ServiceUnavailable;
        Assert.False(await stats.SendAsync());
        _now += UsageStats.Retry;
        stats.Tick();
        await Until(() => http.Sent.Count >= 3);
        Assert.Equal(3, http.Sent.Count);
    }

    private string CommunityJson(long live, long day, long week, long month, DateTimeOffset? at = null) =>
        $$"""{"at":"{{(at ?? _now).UtcDateTime:yyyy-MM-ddTHH:mm:ss.fffZ}}","live":{{live}},"day":{{day}},"week":{{week}},"month":{{month}}}""";

    [Fact]
    public async Task Community_numbers_are_fetched_without_any_id_and_count_nothing()
    {
        var (stats, http, community) = Setup();
        community.Answer = HttpStatusCode.OK;
        community.Content = CommunityJson(147, 230, 640, 1284);
        var numbers = await stats.CommunityAsync();
        Assert.True((bool)numbers["ok"]!);
        Assert.Equal(1284, (long)numbers["month"]!);
        Assert.Equal(147, (long)numbers["live"]!);
        var (request, body) = Assert.Single(community.Sent);
        Assert.Equal(HttpMethod.Get, request.Method);
        Assert.Equal(UsageStats.Base + UsageStats.CommunityPath, request.RequestUri!.ToString());
        Assert.Equal("", body);
        Assert.False(request.Headers.Contains("Cookie"));
        Assert.Empty(request.RequestUri!.Query);
        // No message, no ID, no decision change.
        Assert.Empty(http.Sent);
        Assert.False(File.Exists(IdFile));
        Assert.Equal("unknown", State(stats));
        // Kept for 5 minutes: a second caller does not fetch again.
        await stats.CommunityAsync();
        Assert.Single(community.Sent);
        _now += UsageStats.CommunityFresh;
        await stats.CommunityAsync();
        Assert.Equal(2, community.Sent.Count);
    }

    [Fact]
    public async Task Without_the_service_the_community_numbers_say_why_and_are_tried_again_after_a_minute()
    {
        var (stats, _, community) = Setup();
        community.Answer = HttpStatusCode.NotFound;   // a service without the public address yet
        var numbers = await stats.CommunityAsync();
        Assert.False((bool)numbers["ok"]!);
        Assert.Equal("unavailable", (string?)numbers["reason"]);
        await stats.CommunityAsync();
        Assert.Single(community.Sent);
        _now += UsageStats.CommunityRetry;
        community.Answer = HttpStatusCode.OK;
        community.Content = CommunityJson(1, 2, 4, 7);
        Assert.True((bool)(await stats.CommunityAsync())["ok"]!);
    }

    [Theory]
    [InlineData("""{"at":"2026-12-18T10:00:00Z","live":"x","day":1,"week":1,"month":1}""", "invalid")]
    [InlineData("""{"live":1,"day":1,"week":1,"month":1}""", "invalid")]
    [InlineData("""{"at":"2026-12-18T10:00:00Z","live":5,"day":2,"week":9,"month":9}""", "invalid")]
    [InlineData("""{"at":"2026-12-18T10:00:00Z","live":-1,"day":2,"week":9,"month":9}""", "invalid")]
    [InlineData("""{"at":"2026-12-18T10:00:00Z","live":1,"day":2,"week":9,"month":2000000000}""", "invalid")]
    [InlineData("""not json""", "invalid")]
    [InlineData("""[1,2,3]""", "invalid")]
    [InlineData("""{"at":"2026-12-18T05:00:00Z","live":1,"day":2,"week":3,"month":4}""", "stale")]
    public void Only_plausible_recent_numbers_are_shown(string body, string reason)
    {
        var now = DateTimeOffset.Parse("2026-12-18T10:05:00Z", System.Globalization.CultureInfo.InvariantCulture);
        var result = UsageStats.Community(body, now);
        Assert.False((bool)result["ok"]!);
        Assert.Equal(reason, (string?)result["reason"]);
    }

    [Theory]
    [InlineData(0, 0, 0, 0)]
    [InlineData(1, 2, 4, 7)]
    [InlineData(1284, 3301, 9120, 18432)]
    [InlineData(0, 0, 3, 3)]
    public void Small_large_and_zero_numbers_pass_unchanged(long live, long day, long week, long month)
    {
        var result = UsageStats.Community(CommunityJson(live, day, week, month), _now);
        Assert.True((bool)result["ok"]!);
        Assert.Equal([live, day, week, month], new[] { "live", "day", "week", "month" }.Select(k => (long)result[k]!).ToArray());
        Assert.Equal(["ok", "at", "live", "day", "week", "month"], result.Select(p => p.Key).ToArray());
    }
}
