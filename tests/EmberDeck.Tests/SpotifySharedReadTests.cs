using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Player and queue are shared between the places that ask for them, and error answers that are not JSON
/// lead to a readable message and the last good list instead of a parser error. No request reaches Spotify.</summary>
public sealed class SpotifySharedReadTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 12, 20, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task ARunningPlayerRequestIsSharedAndReusedForTenSeconds()
    {
        var now = Now; var loads = 0;
        var shared = new SharedReads(() => now);
        var answer = new TaskCompletionSource<object>();
        Task<object> Slow() { loads++; return answer.Task; }
        var heart = shared.GetAsync("player", Slow);
        var widget = shared.GetAsync("player", Slow);            // asked while the first request still runs
        Assert.Equal(1, loads);
        answer.SetResult("track 1");
        Assert.Equal("track 1", await heart);
        Assert.Equal("track 1", await widget);
        now += TimeSpan.FromSeconds(9);
        Assert.Equal("track 1", await shared.GetAsync("player", () => { loads++; return Task.FromResult<object>("track 2"); }));
        Assert.Equal(1, loads);
        now += TimeSpan.FromSeconds(2);                           // older than 10 s: ask again
        Assert.Equal("track 3", await shared.GetAsync("player", () => { loads++; return Task.FromResult<object>("track 3"); }));
        Assert.Equal(2, loads);
        // Other parts are separate.
        Assert.Equal("queue", await shared.GetAsync("queue", () => Task.FromResult<object>("queue")));
    }

    [Fact]
    public async Task FailuresAreNotKeptAndActionsClearTheCache()
    {
        var now = Now;
        var shared = new SharedReads(() => now);
        await Assert.ThrowsAsync<InvalidDataException>(() => shared.GetAsync("player", () => Task.FromException<object>(new InvalidDataException("offline"))));
        Assert.Equal("back", await shared.GetAsync("player", () => Task.FromResult<object>("back")));
        shared.Clear();                                           // after "like", "play" …: the next read is fresh
        Assert.Equal("fresh", await shared.GetAsync("player", () => Task.FromResult<object>("fresh")));
    }

    [Fact]
    public void ErrorBodiesThatAreNotJsonAreReadByStatus()
    {
        Assert.Null(SpotifyService.TryParse(Encoding.UTF8.GetBytes("<html><body>502 Bad Gateway</body></html>")));
        Assert.Null(SpotifyService.TryParse([]));
        Assert.Equal("PREMIUM_REQUIRED", SpotifyService.TryParse(Encoding.UTF8.GetBytes("{\"error\":{\"reason\":\"PREMIUM_REQUIRED\"}}"))?["error"]?["reason"]?.GetValue<string>());
        Assert.Equal("Spotify ist gerade nicht erreichbar.", SpotifyService.ErrorMessage(HttpStatusCode.ServiceUnavailable));
        Assert.Equal("Spotify ist gerade nicht erreichbar.", SpotifyService.ErrorMessage(HttpStatusCode.BadGateway));
        Assert.Equal("Spotify antwortet mit Fehler 418.", SpotifyService.ErrorMessage((HttpStatusCode)418));
    }

    [Fact]
    public async Task AnUnreadableAnswerKeepsTheLastList()
    {
        var now = Now;
        var lists = new SpotifyLists(() => now);
        await lists.GetAsync("liked", () => Task.FromResult(new List<object?> { "known song" }));
        now += TimeSpan.FromMinutes(5);
        // A 200 answer whose body is an HTML page: the parser throws, the known list stays.
        var kept = JsonSerializer.Serialize(await lists.GetAsync("liked", () => Task.FromResult(new List<object?> { JsonNode.Parse("<html>") })));
        Assert.Contains("known song", kept);
        Assert.Contains("\"stale\"", kept);
    }
}
