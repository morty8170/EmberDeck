using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The host wiring of the Spotify diagnosis (sign-in, token errors, API refusals, waiting, the settings check)
/// with simulated Spotify answers: no browser, no network, a settings file in a temporary folder.</summary>
[Collection("SpotifyPort")]
public sealed class SpotifyServiceWiringTests : IDisposable
{
    private const string GoodId = "0123456789abcdef0123456789abcdef";
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "EmberDeck-spotify-" + Guid.NewGuid().ToString("N")[..8]);
    private string Config => Path.Combine(_dir, "spotify.json");
    public SpotifyServiceWiringTests() => Directory.CreateDirectory(_dir);
    public void Dispose() { try { Directory.Delete(_dir, true); } catch (IOException) { } }
    private void SaveClientId(string id) => File.WriteAllText(Config, new JsonObject { ["clientId"] = id }.ToJsonString());
    private static JsonNode StatusOf(SpotifyService s) => JsonSerializer.SerializeToNode(s.Status())!;

    /// <summary>The "browser": instead of opening a page it answers the sign-in like Spotify's redirect would.</summary>
    private static Action<string> Browser(List<string> opened, string? query = "code=abc")
    {
        return url =>
        {
            opened.Add(url);
            if (query == null) return;
            var state = System.Web.HttpUtility.ParseQueryString(new Uri(url).Query)["state"];
            _ = Task.Run(async () =>
            {
                using var client = new HttpClient();
                using var _ = await client.GetAsync($"http://127.0.0.1:{SpotifyService.CallbackPort}/callback?{query}&state={state}");
            });
        };
    }
    private static HttpResponseMessage LoginRedirect() => new(HttpStatusCode.SeeOther) { Headers = { Location = new Uri("/de/login?continue=x", UriKind.Relative) } };

    [Theory]
    [InlineData(null)]
    [InlineData("invalid")]
    public async Task StoredSignInWithoutUsableLocalClientIsDisconnectedEverywhere(string? clientId)
    {
        if (clientId != null) SaveClientId(clientId);
        var http = new FakeHttp(_ => Task.FromResult(LoginRedirect()));
        using var scope = new FakeScope(http);
        scope.Secrets["spotify-refresh"] = "from-another-profile";
        using var spotify = new SpotifyService(Config, Browser([]));
        Assert.False(StatusOf(spotify)["connected"]!.GetValue<bool>());
        foreach (var part in new[] { "player", "queue", "playlists" })
            Assert.False(JsonSerializer.SerializeToNode(await spotify.ReadAsync(part, null))!["connected"]!.GetValue<bool>());
        Assert.Empty(http.Requests);
        Assert.Equal("from-another-profile", scope.Secrets["spotify-refresh"]);
    }

    [Fact]
    public async Task ClientIdFormatThrowsBeforeAnyBrowserOpens()
    {
        SaveClientId("not-a-client-id");
        var http = new FakeHttp(_ => Task.FromResult(LoginRedirect()));
        var opened = new List<string>();
        using var scope = new FakeScope(http);
        using var spotify = new SpotifyService(Config, Browser(opened));
        var error = await Assert.ThrowsAsync<InvalidDataException>(() => spotify.SignInAsync());
        Assert.Equal(SpotifyProblem.Message(SpotifyProblemKind.ClientIdFormat), error.Message);
        Assert.Empty(opened);
        Assert.Empty(http.Requests);
        Assert.Equal("clientIdFormat", (string?)StatusOf(spotify)["problem"]);
    }

    [Fact]
    public async Task TokenInvalidClientSurfacesAsClientUnknown()
    {
        SaveClientId(GoodId);
        var http = new FakeHttp(r => Task.FromResult(r.Method == HttpMethod.Post
            ? FakeHttp.Json("""{"error":"invalid_client","error_description":"Invalid client"}""", HttpStatusCode.BadRequest) : LoginRedirect()));
        var opened = new List<string>();
        using var scope = new FakeScope(http);
        using var spotify = new SpotifyService(Config, Browser(opened));
        var error = await Assert.ThrowsAsync<InvalidDataException>(() => spotify.SignInAsync());
        Assert.Equal(SpotifyProblem.Message(SpotifyProblemKind.ClientUnknown), error.Message);
        Assert.Single(opened);
        Assert.Equal("clientUnknown", (string?)StatusOf(spotify)["problem"]);
    }

    /// <summary>A connected account whose player answers; <paramref name="signIn"/> answers the code of a new sign-in.</summary>
    private static FakeHttp Connected(Func<HttpResponseMessage> signIn) => new(r => Task.FromResult(
        r.RequestUri!.Host == "api.spotify.com" ? r.RequestUri.AbsolutePath == "/v1/me/player" ? new HttpResponseMessage(HttpStatusCode.NoContent) : FakeHttp.Json("""{"display_name":"Demo","items":[]}""")
        : r.Method == HttpMethod.Post ? r.Content!.ReadAsStringAsync().Result.Contains("grant_type=refresh_token") ? FakeHttp.Json("""{"access_token":"a","expires_in":3600}""") : signIn()
        : LoginRedirect()));

    [Theory]
    [InlineData("error=access_denied", "denied")] // declined in the browser
    [InlineData("code=used", null)] // a code Spotify does not accept any more
    [InlineData(null, "portBusy")] // the port is taken: no browser opens
    public async Task AFailedReconnectKeepsTheExistingConnectionAndItsProblemEndsWithTheNextRead(string? answer, string? problem)
    {
        SaveClientId(GoodId);
        using var scope = new FakeScope(Connected(() => FakeHttp.Json("""{"error":"invalid_grant","error_description":"Invalid authorization code"}""", HttpStatusCode.BadRequest)));
        scope.Secrets["spotify-refresh"] = "saved";
        using var spotify = new SpotifyService(Config, Browser([], answer));
        var blocker = new System.Net.Sockets.TcpListener(IPAddress.Loopback, SpotifyService.CallbackPort);
        if (answer == null) blocker.Start(1);
        try { await Assert.ThrowsAnyAsync<Exception>(() => spotify.SignInAsync()); }
        finally { blocker.Stop(); }
        Assert.Equal("saved", scope.Secrets["spotify-refresh"]);
        var status = StatusOf(spotify);
        Assert.True((bool)status["connected"]!);
        Assert.Equal(problem, (string?)status["problem"]);
        Assert.False((bool)JsonSerializer.SerializeToNode(await spotify.ReadAsync("player", null))!["active"]!);
        status = StatusOf(spotify);
        Assert.True((bool)status["connected"]!);
        Assert.Null((string?)status["problem"]);
    }

    [Fact]
    public async Task ARefusalOfTheAccountStaysWhileOnlyOtherEndpointsAnswer()
    {
        SaveClientId(GoodId);
        var allowed = false;
        using var scope = new FakeScope(new FakeHttp(r => Task.FromResult(
            r.Method == HttpMethod.Post ? FakeHttp.Json("""{"access_token":"a","expires_in":3600}""")
            : r.RequestUri!.AbsolutePath == "/v1/me/player" && !allowed ? FakeHttp.Json("""{"error":{"status":403,"message":"User not registered in the Developer Dashboard"}}""", HttpStatusCode.Forbidden)
            : r.RequestUri.AbsolutePath == "/v1/me/player" ? new HttpResponseMessage(HttpStatusCode.NoContent) : FakeHttp.Json("""{"items":[]}"""))));
        scope.Secrets["spotify-refresh"] = "saved";
        using var spotify = new SpotifyService(Config, Browser([]));
        await Assert.ThrowsAnyAsync<Exception>(() => spotify.ReadAsync("player", null));
        await spotify.ReadAsync("devices", null);
        Assert.Equal("notAllowedUser", (string?)StatusOf(spotify)["problem"]);
        allowed = true;
        await spotify.ReadAsync("player", null);
        Assert.Null((string?)StatusOf(spotify)["problem"]);
    }

    [Fact]
    public async Task TokenRedirectErrorSurfacesAsRedirectUri()
    {
        SaveClientId(GoodId);
        var http = new FakeHttp(r => Task.FromResult(r.Method == HttpMethod.Post
            ? FakeHttp.Json("""{"error":"invalid_grant","error_description":"Invalid redirect URI"}""", HttpStatusCode.BadRequest) : LoginRedirect()));
        using var scope = new FakeScope(http);
        using var spotify = new SpotifyService(Config, Browser([]));
        var error = await Assert.ThrowsAsync<InvalidDataException>(() => spotify.SignInAsync());
        Assert.Contains(SpotifyService.RedirectUri, error.Message);
        Assert.Equal("redirectUri", (string?)StatusOf(spotify)["problem"]);
    }

    [Fact]
    public async Task PreflightErrorStopsBeforeTheBrowserOpens()
    {
        SaveClientId(GoodId);
        var http = new FakeHttp(_ => Task.FromResult(FakeHttp.Text("redirect_uri: Not matching configuration", "text/html", HttpStatusCode.BadRequest)));
        var opened = new List<string>();
        using var scope = new FakeScope(http);
        using var spotify = new SpotifyService(Config, Browser(opened));
        await Assert.ThrowsAsync<InvalidDataException>(() => spotify.SignInAsync());
        Assert.Empty(opened);
        Assert.Equal("redirectUri", (string?)StatusOf(spotify)["problem"]);
    }

    [Theory]
    [InlineData("""{"error":{"status":403,"message":"Check settings on developer.spotify.com/dashboard, the user may not be registered."}}""", "notAllowedUser")]
    [InlineData("""{"error":{"status":403,"message":"Active premium subscription required for the owner of the app."}}""", "ownerNoPremium")]
    public async Task ApiForbiddenSetsTheProblem(string body, string expected)
    {
        SaveClientId(GoodId);
        var http = new FakeHttp(r => Task.FromResult(r.RequestUri!.Host == "accounts.spotify.com"
            ? FakeHttp.Json("""{"access_token":"t","expires_in":3600,"refresh_token":"r"}""")
            : FakeHttp.Json(body, HttpStatusCode.Forbidden)));
        using var scope = new FakeScope(http);
        scope.Secrets["spotify-refresh"] = "r";
        CredentialStore.Write("spotify-refresh", "r");
        using var spotify = new SpotifyService(Config, Browser([], null));
        await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ReadAsync("devices", null));
        Assert.Equal(expected, (string?)StatusOf(spotify)["problem"]);
    }

    [Fact]
    public async Task StatusSaysWaitingAfterTheMarkWithoutAnAnswer()
    {
        SaveClientId(GoodId);
        var http = new FakeHttp(_ => Task.FromResult(LoginRedirect()));
        using var scope = new FakeScope(http);
        var time = new SteppedTime();
        using var spotify = new SpotifyService(Config, Browser([], null), time);
        var signIn = spotify.SignInAsync();
        await FakeScope.Until(() => time.Running == 1); // the browser is open
        time.Advance(SpotifyService.WaitingAfter - TimeSpan.FromMilliseconds(1));
        Assert.Equal(1, time.Running);
        Assert.False((bool)StatusOf(spotify)["waiting"]!);
        time.Advance(TimeSpan.FromMilliseconds(1));
        await FakeScope.Until(() => (bool)StatusOf(spotify)["waiting"]!);
        spotify.Dispose(); // ends the wait like the 5 minutes would
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => signIn);
        Assert.Equal(SpotifyProblem.Message(SpotifyProblemKind.Timeout), error.Message);
        Assert.Equal("timeout", (string?)StatusOf(spotify)["problem"]);
        Assert.False((bool)StatusOf(spotify)["waiting"]!);
    }

    [Fact]
    public async Task CheckCommandNamesTheCauseInTheBackground()
    {
        SaveClientId(GoodId);
        var http = new FakeHttp(_ => Task.FromResult(FakeHttp.Text("INVALID_CLIENT: Invalid redirect URI", "text/html", HttpStatusCode.BadRequest)));
        using var scope = new FakeScope(http);
        using var spotify = new SpotifyService(Config, Browser([], null));
        var first = JsonSerializer.SerializeToNode(spotify.Configure(new JsonObject { ["check"] = true }))!;
        Assert.True((bool)first["checking"]! || (bool)first["checked"]!);
        await FakeScope.Until(() => (bool)StatusOf(spotify)["checked"]!);
        var done = StatusOf(spotify);
        Assert.Equal("redirectUri", (string?)done["problem"]);
        Assert.False((bool)done["checking"]!);
    }

    [Fact]
    public async Task CheckCommandWithOnlyALoginRedirectNamesNothing()
    {
        SaveClientId(GoodId);
        using var scope = new FakeScope(new FakeHttp(_ => Task.FromResult(LoginRedirect())));
        using var spotify = new SpotifyService(Config, Browser([], null));
        spotify.Configure(new JsonObject { ["check"] = true });
        await FakeScope.Until(() => (bool)StatusOf(spotify)["checked"]!);
        Assert.Null((string?)StatusOf(spotify)["problem"]);
    }

    [Fact]
    public void RealForbiddenWordingForAnUnlistedUserIsRecognised() =>
        Assert.Equal(SpotifyProblemKind.NotAllowedUser, SpotifyProblem.Classify(403,
            """{"error":{"status":403,"message":"Check settings on developer.spotify.com/dashboard, the user may not be registered."}}""", "player"));
}

/// <summary>Tests that listen on Spotify's fixed answer port run one after another.</summary>
[CollectionDefinition("SpotifyPort", DisableParallelization = true)]
public sealed class SpotifyPortCollection;
