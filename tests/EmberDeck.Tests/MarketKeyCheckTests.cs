using System.Net;
using System.Net.Http;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>"Speichern und prüfen" for the CoinGecko and Twelve Data keys: one free test request with exactly the new
/// key, stored only when the provider accepts it, and no message ever contains the key. Simulated answers only.</summary>
public sealed class MarketKeyCheckTests
{
    private static readonly string Key = "CG-" + new string('k', 21); // invented, obviously not a real key

    [Fact]
    public async Task ACoinGeckoKeyIsStoredOnlyAfterCoinGeckoAcceptsIt()
    {
        string? sent = null; var accept = false;
        var http = new FakeHttp(request =>
        {
            sent = request.Headers.TryGetValues("x-cg-demo-api-key", out var values) ? values.Single() : null;
            return Task.FromResult(accept ? FakeHttp.Json(new { gecko_says = "(V3) To the Moon!" }) : FakeHttp.Json(new { status = new { error_code = 10002 } }, HttpStatusCode.Unauthorized));
        });
        using var scope = new FakeScope(http);
        using var markets = new MarketService();
        var refused = await Assert.ThrowsAsync<InvalidDataException>(() => markets.SaveKeyAsync("coingecko", Key));
        Assert.Equal("CoinGecko lehnt diesen Schlüssel ab. Er wurde nicht gespeichert.", refused.Message);
        Assert.False(scope.Secrets.ContainsKey("coingecko-key"));
        Assert.Equal(Key, sent); // the key under test, sent only in the header
        Assert.Contains("GET https://api.coingecko.com/api/v3/ping", http.Requests);

        accept = true;
        Assert.Equal("coingecko", JsonOptions.Node(await markets.SaveKeyAsync("coingecko", " " + Key + " "))["service"]!.GetValue<string>());
        Assert.Equal(Key, scope.Secrets["coingecko-key"]);
    }

    [Fact]
    public async Task TwelveDataReportsTodaysUsageAndARefusalInItsBody()
    {
        var refuse = true;
        var http = new FakeHttp(_ => Task.FromResult(refuse
            ? FakeHttp.Json(new { code = 401, message = "**apikey** parameter is incorrect or not specified.", status = "error" })
            : FakeHttp.Json(new { timestamp = "2026-12-12 16:00:00", current_usage = 1, plan_limit = 8, daily_usage = 3, plan_daily_limit = 800 })));
        using var scope = new FakeScope(http);
        using var markets = new MarketService();
        Assert.Equal("Twelve Data lehnt diesen Schlüssel ab. Er wurde nicht gespeichert.", (await Assert.ThrowsAsync<InvalidDataException>(() => markets.SaveKeyAsync("twelvedata", Key))).Message);
        Assert.False(scope.Secrets.ContainsKey("twelvedata-key"));

        refuse = false;
        var check = JsonOptions.Node(await markets.SaveKeyAsync("twelvedata", Key));
        Assert.Equal((3, 800), (check["used"]!.GetValue<int>(), check["limit"]!.GetValue<int>()));
        Assert.Equal(Key, scope.Secrets["twelvedata-key"]);
        Assert.All(http.Requests, r => Assert.Equal("GET https://api.twelvedata.com/api_usage", r));
    }

    [Theory]
    [InlineData(false, "Schlüssel nicht gespeichert: CoinGecko hat gerade ein Problem (Fehler 503).")]
    [InlineData(true, "Schlüssel nicht gespeichert: CoinGecko: Adresse nicht gefunden. Internetverbindung und Adresse prüfen.")]
    public async Task AKeyThatCouldNotBeCheckedIsNotStoredAndTheMessageNeverNamesIt(bool offline, string message)
    {
        // Offline like a real failed name lookup; the raw framework text (here even with the key) never reaches the person.
        var http = new FakeHttp(_ => offline
            ? throw new HttpRequestException(HttpRequestError.NameResolutionError, "No such host is known (" + Key + ")", new System.Net.Sockets.SocketException((int)System.Net.Sockets.SocketError.HostNotFound))
            : Task.FromResult(FakeHttp.Text("<html>busy</html>", "text/html", HttpStatusCode.ServiceUnavailable)));
        using var scope = new FakeScope(http);
        using var markets = new MarketService();
        var error = await Assert.ThrowsAsync<InvalidDataException>(() => markets.SaveKeyAsync("coingecko", Key));
        Assert.Equal(message, error.Message);
        Assert.DoesNotContain(Key, error.Message);
        Assert.False(scope.Secrets.ContainsKey("coingecko-key"));
    }

    [Theory]
    [InlineData("short")]
    [InlineData("with space inside the key 123")]
    [InlineData("ümlaut-key-0123456789")]
    public async Task AKeyWithAnUnexpectedFormatIsNotSent(string key)
    {
        var http = new FakeHttp(_ => Task.FromResult(FakeHttp.Json(new { })));
        using var scope = new FakeScope(http);
        using var markets = new MarketService();
        Assert.Equal("Der Schlüssel hat ein unerwartetes Format.", (await Assert.ThrowsAsync<InvalidDataException>(() => markets.SaveKeyAsync("twelvedata", key))).Message);
        Assert.Empty(http.Requests);
    }
}
