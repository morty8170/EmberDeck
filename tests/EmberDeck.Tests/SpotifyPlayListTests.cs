using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class SpotifyPlayListTests
{
    private static bool Track(string? uri) => uri != null && uri.StartsWith("spotify:track:", StringComparison.Ordinal);

    [Fact]
    public void TappedLikedSongPlaysWithTheWholeListFromItsPosition()
    {
        var liked = new[] { "spotify:track:a", "spotify:track:b", "spotify:track:c" };
        var (uris, offset) = SpotifyService.PlayList("spotify:track:b", liked, Track);
        Assert.Equal(liked, uris);
        Assert.Equal(1, offset);
    }

    [Fact]
    public void WithoutAListOnlyTheSongPlays()
    {
        Assert.Equal(["spotify:track:x"], SpotifyService.PlayList("spotify:track:x", null, Track).Uris);
        var (uris, offset) = SpotifyService.PlayList("spotify:track:x", ["spotify:track:a"], Track);
        Assert.Equal(["spotify:track:x"], uris);
        Assert.Equal(0, offset);
    }

    [Fact]
    public void InvalidEntriesAreSkippedAndLongListsStartAtTheTappedSong()
    {
        var list = Enumerable.Range(0, 150).Select(i => (string?)$"spotify:track:t{i}").Prepend("javascript:alert(1)").Prepend(null).ToList();
        var (uris, offset) = SpotifyService.PlayList("spotify:track:t120", list, Track);
        Assert.Equal("spotify:track:t120", uris[0]);
        Assert.Equal(30, uris.Length); // t120 … t149
        Assert.Equal(0, offset);
        Assert.All(uris, u => Assert.StartsWith("spotify:track:", u));
    }
}
