using System.Net;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>A failed Spotify connection names its cause. The answers are the forms Spotify sends (token endpoint, Web API)
/// and the pre-flight shapes measured live on 2026-12-15 against accounts.spotify.com/authorize (client IDs masked).</summary>
public sealed class SpotifyProblemTests
{
    private const string GoodId = "0123456789abcdef0123456789abcdef";

    [Theory]
    [InlineData(GoodId, true)]
    [InlineData("0123456789ABCDEF0123456789abcdef", true)]
    [InlineData("0123456789abcdef0123456789abcde", false)]   // 31
    [InlineData("0123456789abcdef0123456789abcdefa", false)] // 33
    [InlineData("0123456789abcdef0123456789abcdeg", false)]  // not hex
    [InlineData("", false)]
    [InlineData(null, false)]
    public void ClientIdMustBe32HexCharacters(string? id, bool valid) => Assert.Equal(valid, SpotifyProblem.ValidClientId(id));

    [Fact]
    public void TokenInvalidClientIsClientUnknown() =>
        Assert.Equal(SpotifyProblemKind.ClientUnknown, SpotifyProblem.Classify(400, """{"error":"invalid_client","error_description":"Invalid client"}""", "token"));

    [Fact]
    public void TokenInvalidClientWithRedirectTextIsRedirectUri() =>
        Assert.Equal(SpotifyProblemKind.RedirectUri, SpotifyProblem.Classify(400, """{"error":"invalid_client","error_description":"Invalid redirect URI"}""", "token"));

    [Fact]
    public void TokenInvalidGrantMentioningRedirectIsRedirectUri() =>
        Assert.Equal(SpotifyProblemKind.RedirectUri, SpotifyProblem.Classify(400, """{"error":"invalid_grant","error_description":"Invalid redirect URI"}""", "token"));

    [Fact]
    public void TokenInvalidGrantWithoutRedirectStaysUnknown() =>
        Assert.Equal(SpotifyProblemKind.Unknown, SpotifyProblem.Classify(400, """{"error":"invalid_grant","error_description":"Invalid authorization code"}""", "token"));

    [Fact]
    public void InvalidRequestAboutRedirectUriIsRedirectUri() =>
        Assert.Equal(SpotifyProblemKind.RedirectUri, SpotifyProblem.Classify(400, """{"error":"invalid_request","error_description":"redirect_uri: Not matching configuration"}""", "authorize"));

    [Fact]
    public void AccessDeniedIsDenied() =>
        Assert.Equal(SpotifyProblemKind.Denied, SpotifyProblem.Classify(0, """{"error":"access_denied"}""", "authorize"));

    [Fact]
    public void ProfileForbiddenForUnregisteredUserIsNotAllowedUser() =>
        Assert.Equal(SpotifyProblemKind.NotAllowedUser, SpotifyProblem.Classify(403, """{"error":{"status":403,"message":"User not registered in the Developer Dashboard"}}""", "profile"));

    [Fact]
    public void PlayerForbiddenForOwnerWithoutPremiumIsOwnerNoPremium() =>
        Assert.Equal(SpotifyProblemKind.OwnerNoPremium, SpotifyProblem.Classify(403, """{"error":{"status":403,"message":"Active premium subscription required for the owner of the app."}}""", "player"));

    [Fact]
    public void OtherForbiddenAnswersStayUnknown() =>
        Assert.Equal(SpotifyProblemKind.Unknown, SpotifyProblem.Classify(403, """{"error":{"status":403,"message":"Forbidden"}}""", "player"));

    [Theory]
    [InlineData("token")]
    [InlineData("profile")]
    [InlineData("player")]
    public void Status429IsRateLimitedAtEveryStage(string stage) =>
        Assert.Equal(SpotifyProblemKind.RateLimited, SpotifyProblem.Classify(429, null, stage));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("<html>Bad gateway</html>")]
    public void UnreadableAnswersAreUnknown(string? body) =>
        Assert.Equal(SpotifyProblemKind.Unknown, SpotifyProblem.Classify(502, body, "token"));

    [Fact]
    public void NamesAreCamelCase()
    {
        Assert.Equal("redirectUri", SpotifyProblem.Name(SpotifyProblemKind.RedirectUri));
        Assert.Equal("clientIdFormat", SpotifyProblem.Name(SpotifyProblemKind.ClientIdFormat));
    }

    [Fact]
    public void RedirectMessageNamesTheExactAddress() => Assert.Contains("http://127.0.0.1:43819/callback", SpotifyProblem.Message(SpotifyProblemKind.RedirectUri));

    // ---------- Pre-flight ----------

    [Fact]
    public void PreflightDetectsNotMatchingConfiguration() =>
        Assert.Equal(SpotifyProblemKind.RedirectUri, SpotifyProblem.ClassifyPreflight(400, null, "<html><body>redirect_uri: Not matching configuration</body></html>"));

    [Fact]
    public void PreflightDetectsInvalidRedirectUri() =>
        Assert.Equal(SpotifyProblemKind.RedirectUri, SpotifyProblem.ClassifyPreflight(400, null, "INVALID_CLIENT: Invalid redirect URI"));

    [Fact]
    public void PreflightDetectsInvalidClient() =>
        Assert.Equal(SpotifyProblemKind.ClientUnknown, SpotifyProblem.ClassifyPreflight(400, null, "INVALID_CLIENT: Invalid client"));

    [Fact]
    public void PreflightLoginRedirectIsFine() =>
        // Measured live (2026-12-15): a known app, a wrong redirect address and an unknown Client ID all answer 303 -> /de/login.
        Assert.Null(SpotifyProblem.ClassifyPreflight(303, "/de/login?continue=https%3A%2F%2Faccounts.spotify.com%2Fauthorize%3F...&client_id=0123...", ""));

    [Fact]
    public void PreflightLoginPageBodyIsFine() => Assert.Null(SpotifyProblem.ClassifyPreflight(200, null, "<html>Log in to Spotify; redirect_uri in the page script, error handlers</html>"));

    [Fact]
    public async Task PreflightOfflineNeverBlocks()
    {
        using var scope = new FakeScope(new FakeHttp(_ => throw new HttpRequestException("offline")));
        using var spotify = new SpotifyService();
        Assert.Null(await spotify.PreflightAsync(GoodId));
    }

    [Fact]
    public async Task PreflightTimeoutNeverBlocks()
    {
        using var scope = new FakeScope(new FakeHttp(_ => throw new TaskCanceledException("timeout")));
        using var spotify = new SpotifyService();
        Assert.Null(await spotify.PreflightAsync(GoodId));
    }

    [Fact]
    public async Task PreflightAsksWithTheSignInParametersAndNothingElse()
    {
        var http = new FakeHttp(request =>
        {
            Assert.Equal(HttpMethod.Get, request.Method);
            Assert.Null(request.Headers.Authorization);
            Assert.False(request.Headers.Contains("Cookie"));
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.SeeOther) { Headers = { Location = new Uri("/de/login?continue=x", UriKind.Relative) } });
        });
        using var scope = new FakeScope(http);
        using var spotify = new SpotifyService();
        Assert.Null(await spotify.PreflightAsync(GoodId));
        var asked = Assert.Single(http.Requests);
        Assert.StartsWith("GET https://accounts.spotify.com/authorize?", asked);
        Assert.Contains("client_id=" + GoodId, asked);
        Assert.Contains("redirect_uri=" + Uri.EscapeDataString(SpotifyService.RedirectUri), asked);
        Assert.Contains("code_challenge_method=S256", asked);
    }

    [Fact]
    public async Task PreflightNamesTheCauseFromAnErrorPage()
    {
        using var scope = new FakeScope(new FakeHttp(_ => Task.FromResult(FakeHttp.Text("redirect_uri: Not matching configuration", "text/html", HttpStatusCode.BadRequest))));
        using var spotify = new SpotifyService();
        Assert.Equal(SpotifyProblemKind.RedirectUri, await spotify.PreflightAsync(GoodId));
    }
}
