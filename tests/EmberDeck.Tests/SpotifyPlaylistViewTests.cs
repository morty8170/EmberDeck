using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Opening a playlist and playing from a song inside it, with answers shaped like Spotify's (2026: songs under
/// "item", "track" as the older name). No Spotify account is used.</summary>
public sealed class SpotifyPlaylistViewTests
{
    private static JsonNode Page(int offset, int count, int total, bool more) => JsonNode.Parse(JsonSerializer.Serialize(new
    {
        total, offset, limit = SpotifyService.PlaylistPage, next = more ? "https://api.spotify.com/v1/playlists/abc/items?offset=" + (offset + count) : null,
        items = Enumerable.Range(offset, count).Select(i => new { is_local = false, item = new { uri = $"spotify:track:t{i}", name = $"Song {i}", duration_ms = 1000, artists = new[] { new { name = "Artist" } } } }),
    }))!;

    [Fact]
    public void PlaylistIdAcceptsOnlyPlaylistUris()
    {
        Assert.Equal("37i9dQZF1DXcBWIGoYBM5M", SpotifyService.PlaylistId("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M"));
        Assert.Null(SpotifyService.PlaylistId("spotify:album:37i9dQZF1DXcBWIGoYBM5M"));
        Assert.Null(SpotifyService.PlaylistId("spotify:playlist:"));
        Assert.Null(SpotifyService.PlaylistId("spotify:playlist:abc/../me"));
        Assert.Null(SpotifyService.PlaylistId("spotify:playlist:abc?x=1"));
        Assert.Null(SpotifyService.PlaylistId(null));
    }

    [Fact]
    public void TappedSongPlaysInsideThePlaylist()
    {
        var body = JsonSerializer.SerializeToNode(SpotifyService.ContextPlay("spotify:playlist:abc", "spotify:track:t5"))!;
        Assert.Equal("spotify:playlist:abc", body["context_uri"]!.GetValue<string>());
        Assert.Equal("spotify:track:t5", body["offset"]!["uri"]!.GetValue<string>());
        Assert.Null(body["uris"]);
        Assert.Throws<InvalidDataException>(() => SpotifyService.ContextPlay("spotify:album:abc", "spotify:track:t5"));
        Assert.Throws<InvalidDataException>(() => SpotifyService.ContextPlay("spotify:playlist:abc", "spotify:local:x"));
        Assert.Throws<InvalidDataException>(() => SpotifyService.ContextPlay("spotify:playlist:abc", null));
    }

    [Fact]
    public async Task ReadsPagesOfOneHundredUpToTwoHundredSongs()
    {
        var asked = new List<string>();
        var (items, total) = await SpotifyService.LoadPlaylistAsync("abc", path =>
        {
            asked.Add(path);
            var offset = int.Parse(path.Split("offset=")[1].Split('&')[0]);
            return Task.FromResult<JsonNode?>(Page(offset, 100, 350, true));
        });
        Assert.Equal(2, asked.Count);
        Assert.All(asked, p => Assert.StartsWith("playlists/abc/items?limit=100&offset=", p));
        Assert.Equal(SpotifyService.MaxPlaylistItems, items.Count);
        Assert.Equal(350, total);
        Assert.Equal("spotify:track:t199", items[^1]["uri"]!.GetValue<string>());
    }

    [Fact]
    public async Task ShortPlaylistNeedsOneRequestAndSkipsLocalFilesAndEmptyEntries()
    {
        var calls = 0;
        var page = JsonNode.Parse("""
            { "total": 4, "next": null, "items": [
              { "is_local": false, "item": { "uri": "spotify:track:a", "name": "A" } },
              { "is_local": true, "item": { "uri": "spotify:local:x:y:z:1", "name": "Local" } },
              { "is_local": false, "item": null },
              { "is_local": false, "track": { "uri": "spotify:episode:e", "name": "Older field" } } ] }
            """);
        var (items, total) = await SpotifyService.LoadPlaylistAsync("abc", _ => { calls++; return Task.FromResult(page); });
        Assert.Equal(1, calls);
        Assert.Equal(["spotify:track:a", "spotify:episode:e"], items.Select(i => i["uri"]!.GetValue<string>()));
        Assert.Equal(4, total);
    }

    [Fact]
    public async Task AnswerWithoutSongsCountsAsRefusedNotAsAnEmptyPlaylist()
    {
        // Development mode: other people's playlists come back with their details only.
        var error = await Assert.ThrowsAsync<InvalidDataException>(() => SpotifyService.LoadPlaylistAsync("abc",
            _ => Task.FromResult(JsonNode.Parse("""{ "name": "Someone else's", "owner": { "id": "x" } }"""))));
        Assert.Equal(HttpStatusCode.Forbidden, SpotifyRefused.StatusOf(error));
        Assert.Equal(SpotifyService.PlaylistDenied, error.Message);
    }

    [Fact]
    public void RefusalKeepsItsStatusOnlyWhenSpotifyGaveOne()
    {
        Assert.Equal(HttpStatusCode.NotFound, SpotifyRefused.StatusOf(SpotifyRefused.Create(HttpStatusCode.NotFound, "x")));
        Assert.Null(SpotifyRefused.StatusOf(new InvalidDataException("Spotify bittet um eine kurze Pause.")));
    }
}
