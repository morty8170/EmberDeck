using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The large cover of the media page (spotify.read "art"): Spotify's own picture once per title, from its own picture hosts
/// only, without a question of its own to the Web API. Simulated answers, no network.</summary>
[Collection("SpotifyPort")]
public sealed class SpotifyLargeCoverTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "EmberDeck-spotify-" + Guid.NewGuid().ToString("N")[..8]);
    public SpotifyLargeCoverTests()
    {
        Directory.CreateDirectory(_dir);
        File.WriteAllText(Path.Combine(_dir, "spotify.json"), """{"clientId":"0123456789abcdef0123456789abcdef"}""");
    }
    public void Dispose() { try { Directory.Delete(_dir, true); } catch (IOException) { } }

    private static JsonArray Images(params (string Url, int? Width)[] images) => new([.. images.Select(i => (JsonNode?)new JsonObject { ["url"] = i.Url, ["width"] = i.Width })]);

    [Fact]
    public void Takes_the_largest_picture_up_to_640_px_from_Spotifys_own_hosts()
    {
        const string host = "https://i.scdn.co/image/";
        Assert.Equal(host + "640", SpotifyService.LargeUrl(Images((host + "64", 64), (host + "640", 640), (host + "300", 300))));
        Assert.Equal(host + "640", SpotifyService.LargeUrl(Images((host + "1000", 1000), (host + "640", 640))));
        Assert.Equal(host + "1000", SpotifyService.LargeUrl(Images((host + "2000", 2000), (host + "1000", 1000))));
        // No larger than what Windows gives anyway, no size, or nothing at all.
        Assert.Null(SpotifyService.LargeUrl(Images((host + "300", 300), (host + "?", null))));
        Assert.Null(SpotifyService.LargeUrl(new JsonArray()));
        Assert.Null(SpotifyService.LargeUrl(null));
        foreach (var other in new[] { "https://example.com/640", "http://i.scdn.co/640", "https://scdn.co.example.com/640", "https://evilscdn.co/640", "https://i.scdn.co@example.com/640", "file:///C:/640", "not an address" })
            Assert.Null(SpotifyService.LargeUrl(Images((other, 640))));
        Assert.True(SpotifyService.IsPicture("https://mosaic.scdn.co/640"));
        Assert.True(SpotifyService.IsPicture("https://image-cdn-ak.spotifycdn.com/image/a"));
    }

    [Fact]
    public async Task Reads_the_title_with_the_heart_and_the_picture_once()
    {
        var pictures = 0;
        var http = new FakeHttp(r => Task.FromResult(r.RequestUri!.Host switch
        {
            "accounts.spotify.com" => FakeHttp.Json("""{"access_token":"a","expires_in":3600}"""),
            "api.spotify.com" when r.RequestUri.AbsolutePath == "/v1/me/player" => FakeHttp.Json("""{"is_playing":true,"item":{"name":"Slow Ember","album":{"images":[{"url":"https://i.scdn.co/image/large","width":640},{"url":"https://i.scdn.co/image/small","width":64}]}}}"""),
            "api.spotify.com" => FakeHttp.Json("""{"display_name":"Demo","items":[]}"""),
            "i.scdn.co" => Picture(() => { if (r.RequestUri.AbsolutePath.EndsWith("large", StringComparison.Ordinal)) pictures++; }),
            _ => throw new InvalidOperationException(r.RequestUri.Host),
        }));
        using var scope = new FakeScope(http);
        scope.Secrets["spotify-refresh"] = "saved";
        using var spotify = new SpotifyService(Path.Combine(_dir, "spotify.json"), _ => { });
        await spotify.ReadAsync("player", null);
        for (var i = 0; i < 2; i++)
        {
            var art = JsonSerializer.SerializeToNode(await spotify.ReadAsync("art", null))!;
            Assert.Equal("Slow Ember", (string?)art["name"]);
            Assert.StartsWith("data:image/jpeg;base64,", (string?)art["cover"]);
        }
        Assert.Equal(1, pictures);
        Assert.Single(http.Requests, r => r.Contains("/v1/me/player?", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Says_that_no_account_is_connected()
    {
        using var scope = new FakeScope(new FakeHttp(_ => throw new InvalidOperationException("no request")));
        using var spotify = new SpotifyService(Path.Combine(_dir, "spotify.json"), _ => { });
        var art = JsonSerializer.SerializeToNode(await spotify.ReadAsync("art", null))!;
        Assert.False((bool)art["connected"]!);
        Assert.Null(art["cover"]);
    }

    private static HttpResponseMessage Picture(Action asked)
    {
        asked();
        using var image = new System.Drawing.Bitmap(640, 640);
        using var bytes = new MemoryStream();
        image.Save(bytes, System.Drawing.Imaging.ImageFormat.Png);
        var content = new ByteArrayContent(bytes.ToArray());
        content.Headers.ContentType = new("image/png");
        return new(HttpStatusCode.OK) { Content = content };
    }
}
