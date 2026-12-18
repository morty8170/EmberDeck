using System.Net;
using System.Net.Http;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>
/// "Anonyme Nutzungszahlen": what goes out (only a random ID and the version), where to (only the fixed counting
/// service, never an address in the home network), when (only after the person was told, never from test copies) and
/// how often.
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
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Sent.Add((request, request.Content == null ? "" : await request.Content.ReadAsStringAsync(cancellationToken)));
            return new HttpResponseMessage(Answer);
        }
    }

    private (UsageStats stats, Recorder http) Setup(bool allowed = true)
    {
        var http = new Recorder();
        var stats = new UsageStats(new HttpClient(http), "0.32.0") { Now = () => _now, IdPath = () => Path.Combine(_root, "usage-id"), Allowed = () => allowed };
        return (stats, http);
    }

    private static JsonNode Profile(object? usageStats) => JsonNode.Parse($$"""{ "settings": { "usageStats": {{(usageStats == null ? "null" : usageStats.ToString()!.ToLowerInvariant())}} } }""")!;

    [Fact]
    public async Task Only_a_random_id_and_the_version_go_to_the_fixed_counting_service()
    {
        var (stats, http) = Setup();
        Assert.True(await stats.SendAsync());
        var (request, body) = Assert.Single(http.Sent);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal(UsageStats.Endpoint, request.RequestUri!.ToString());
        var json = JsonNode.Parse(body)!.AsObject();
        Assert.Equal(["id", "v"], json.Select(p => p.Key).Order().ToArray());
        Assert.Matches("^[0-9a-f]{32}$", (string?)json["id"]);
        Assert.Equal("0.32.0", (string?)json["v"]);
        // No cookies, no extra headers beyond what every EmberDeck request carries.
        Assert.False(request.Headers.Contains("Cookie"));
        Assert.False(request.Headers.Contains("Authorization"));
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
        var (stats, _) = Setup();
        var first = stats.Id();
        Assert.Equal(first, stats.Id());
        Assert.Equal(first, File.ReadAllText(Path.Combine(_root, "usage-id")));
        using var other = new UsageStats(new HttpClient(new Recorder()), "0.32.0") { IdPath = () => Path.Combine(_root, "other-id") };
        Assert.NotEqual(first, other.Id());
        File.WriteAllText(Path.Combine(_root, "usage-id"), "not an id");
        Assert.Matches("^[0-9a-f]{32}$", stats.Id());
        Assert.NotEqual(first, stats.Id());
    }

    [Theory]
    [InlineData(null, false)]   // not told yet: nothing goes out
    [InlineData(false, false)]  // switched off
    [InlineData(true, true)]
    public void It_sends_only_after_the_person_was_told_and_while_switched_on(object? setting, bool sends)
    {
        Assert.Equal(sends, UsageStats.Enabled(Profile(setting)));
        Assert.False(UsageStats.Enabled(null));
        Assert.False(UsageStats.Enabled(JsonNode.Parse("""{ "settings": {} }""")));
    }

    [Fact]
    public async Task Test_copies_and_debug_builds_send_nothing()
    {
        var (stats, http) = Setup(allowed: false);
        _now += TimeSpan.FromHours(1);
        stats.Tick(Profile(true));
        await Task.Delay(50);
        Assert.Empty(http.Sent);
#if DEBUG
        Assert.False(UsageStats.BuildAllows);
#endif
    }

    [Fact]
    public async Task It_waits_a_minute_after_start_then_every_ten_minutes_and_retries_sooner_after_a_failure()
    {
        var start = _now;
        var (stats, http) = Setup();
        var profile = Profile(true);
        stats.Tick(profile);
        await Task.Delay(50);
        Assert.Empty(http.Sent);
        _now = start + UsageStats.FirstDelay;
        stats.Tick(profile);
        for (var i = 0; i < 50 && http.Sent.Count == 0; i++) await Task.Delay(10);
        Assert.Single(http.Sent);
        _now += TimeSpan.FromMinutes(9);
        stats.Tick(profile);
        await Task.Delay(50);
        Assert.Single(http.Sent);
        _now += TimeSpan.FromMinutes(1);
        http.Answer = HttpStatusCode.ServiceUnavailable;
        Assert.False(await stats.SendAsync());
        _now += UsageStats.Retry;
        stats.Tick(profile);
        for (var i = 0; i < 50 && http.Sent.Count < 3; i++) await Task.Delay(10);
        Assert.Equal(3, http.Sent.Count);
    }
}
