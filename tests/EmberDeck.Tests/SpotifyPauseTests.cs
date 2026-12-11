using System.Net.Http.Headers;
using System.Text.Json;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Spotify answers HTTP 429 with Retry-After; EmberDeck waits that long for the endpoint and keeps showing the
/// last library list meanwhile.</summary>
public sealed class SpotifyPauseTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 11, 20, 0, 0, TimeSpan.Zero);

    [Fact]
    public void PauseFollowsRetryAfterWithinLimits()
    {
        Assert.Equal(TimeSpan.FromSeconds(3600), SpotifyService.PauseFor(new RetryConditionHeaderValue(TimeSpan.FromSeconds(3600)), Now));
        Assert.Equal(TimeSpan.FromMinutes(10), SpotifyService.PauseFor(new RetryConditionHeaderValue(Now.AddMinutes(10)), Now));
        Assert.Equal(TimeSpan.FromSeconds(30), SpotifyService.PauseFor(null, Now));                                         // no header
        Assert.Equal(TimeSpan.FromSeconds(5), SpotifyService.PauseFor(new RetryConditionHeaderValue(TimeSpan.Zero), Now));    // at least 5 s
        Assert.Equal(TimeSpan.FromDays(1), SpotifyService.PauseFor(new RetryConditionHeaderValue(TimeSpan.FromDays(9)), Now)); // at most a day
    }

    [Fact]
    public void PauseAppliesPerEndpointAndNamesItsEnd()
    {
        Assert.Equal("me/tracks", SpotifyService.Endpoint("me/tracks?limit=50"));
        Assert.Equal("me/player/recently-played", SpotifyService.Endpoint("me/player/recently-played?limit=30"));
        Assert.Equal("Spotify bittet um eine kurze Pause.", SpotifyService.PauseMessage(Now.AddSeconds(90), Now));
        var later = SpotifyService.PauseMessage(Now.AddHours(1), Now);
        Assert.StartsWith("Spotify bittet um eine Pause: wieder möglich um ", later);
        Assert.Matches(@"um \d{2}:\d{2} Uhr\.$", later);
    }

    private static string Json(object value) => JsonSerializer.Serialize(value);

    [Fact]
    public void HeartStateIsAskedOncePerTrackForTenMinutes()
    {
        var now = Now;
        var liked = new LikedCache(() => now);
        Assert.Null(liked.Get("spotify:track:a"));            // unknown: ask Spotify once
        liked.Set("spotify:track:a", true);
        now += TimeSpan.FromMinutes(9);
        Assert.True(liked.Get("spotify:track:a"));             // every player refresh meanwhile: no request
        liked.Set("spotify:track:a", false);                   // removed with the heart here
        Assert.False(liked.Get("spotify:track:a"));
        now += TimeSpan.FromMinutes(11);
        Assert.Null(liked.Get("spotify:track:a"));             // checked again after ten minutes
    }

    [Fact]
    public async Task ListsComeFromMemoryForAMinuteThenReload()
    {
        var now = Now; var loads = 0;
        var lists = new SpotifyLists(() => now);
        Task<List<object?>> Load() { loads++; return Task.FromResult(new List<object?> { $"song {loads}" }); }
        Assert.Contains("song 1", Json(await lists.GetAsync("liked", Load)));
        now += TimeSpan.FromSeconds(30);
        Assert.Contains("song 1", Json(await lists.GetAsync("liked", Load)));   // tab switched back: no new request
        Assert.Equal(1, loads);
        now += TimeSpan.FromSeconds(31);
        Assert.Contains("song 2", Json(await lists.GetAsync("liked", Load)));
        lists.Outdated("liked");                                                // liked a song here: load again
        Assert.Contains("song 3", Json(await lists.GetAsync("liked", Load)));
    }

    [Fact]
    public async Task WhileSpotifyPausesTheLastListStaysWithTheReason()
    {
        var now = Now;
        var lists = new SpotifyLists(() => now);
        await lists.GetAsync("recent", () => Task.FromResult(new List<object?> { "known song" }));
        now += TimeSpan.FromMinutes(5);
        var kept = Json(await lists.GetAsync("recent", () => throw new InvalidDataException("Spotify bittet um eine Pause: wieder möglich um 22:00 Uhr.")));
        Assert.Contains("known song", kept);
        Assert.Contains("um 22:00 Uhr", kept); // (the serializer escapes the umlaut)
        Assert.Contains("\"at\"", kept);
        // Nothing known yet: the reason reaches the library as an error.
        var error = await Assert.ThrowsAsync<InvalidDataException>(() => new SpotifyLists(() => now).GetAsync("liked", () => throw new InvalidDataException("Pause")));
        Assert.Equal("Pause", error.Message);
    }
}
