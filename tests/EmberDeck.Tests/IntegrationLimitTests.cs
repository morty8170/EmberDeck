using System.Net;
using System.Net.Http;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Every online answer has a size limit, also when the server does not say how large it is (no
/// Content-Length): the weather and place search read at most 2 MB, and no client keeps more than
/// <see cref="SafeHttp.MaxBuffered"/> of a completely read answer in memory. Simulated answers only.</summary>
public sealed class IntegrationLimitTests
{
    private static HttpResponseMessage Endless(long length) => new(HttpStatusCode.OK) { Content = new StreamContent(new ServiceHttpTests.Filler(length)) };

    [Fact]
    public async Task WeatherAnswersOverTwoMegabytesAreRefused()
    {
        using var scope = new FakeScope(new FakeHttp(_ => Task.FromResult(Endless(WeatherService.MaxAnswer + 10_000))));
        var weather = new WeatherService();
        Assert.Equal("Antwort ist zu groß.", (await Assert.ThrowsAsync<InvalidDataException>(() => weather.SearchAsync("Berlin"))).Message);
        Assert.Equal("Antwort ist zu groß.", (await Assert.ThrowsAsync<InvalidDataException>(() => weather.ReadAsync(new System.Text.Json.Nodes.JsonObject { ["latitude"] = 52.52, ["longitude"] = 13.4 }))).Message);
    }

    [Fact]
    public async Task AClientKeepsNoAnswerLargerThanTheBufferLimit()
    {
        Assert.Equal(SafeHttp.MaxBuffered, SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(5)).MaxResponseContentBufferSize);
        Assert.Equal(SafeHttp.MaxBuffered, SafeHttp.Create(publicOnly: false, TimeSpan.FromSeconds(5), redirects: false).MaxResponseContentBufferSize);
        using var scope = new FakeScope(new FakeHttp(_ => Task.FromResult(Endless(SafeHttp.MaxBuffered + 1_000))));
        using var client = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(30));
        await Assert.ThrowsAsync<HttpRequestException>(() => client.GetAsync("https://example.com/large"));
    }
}
