using EmberDeck.Services;
using static EmberDeck.Services.PlayerChoice;

namespace EmberDeck.Tests;

/// <summary>Which player is shown when several are open: music that plays before a stream in the browser, without a tap.</summary>
public sealed class PlayerChoiceTests
{
    private static readonly DateTimeOffset Start = new(2027, 1, 1, 20, 0, 0, TimeSpan.Zero);
    private DateTimeOffset _now = Start;
    private readonly PlayerChoice _choice = new();
    private static Player Spotify(bool playing = true) => new("Spotify.exe", playing, true);
    private static Player Apple(bool playing = true) => new("AppleMusic", playing, true);
    private static Player Browser(bool playing = true) => new("Chrome", playing, false);
    private static Player Firefox(bool playing = true) => new("308046B0AF4A39CB", playing, false);
    /// <summary>The state read every two seconds.</summary>
    private string? Read(string? current, params Player[] players) { _now += TimeSpan.FromSeconds(2); return _choice.Next(players, current, _now); }

    [Fact]
    public void A_stream_that_starts_beside_the_music_does_not_take_its_place()
    {
        Assert.Equal("Spotify.exe", Read("Spotify.exe", Spotify()));
        // Windows puts the stream first: it was started last.
        for (var i = 0; i < 5; i++) Assert.Equal("Spotify.exe", Read("Chrome", Spotify(), Browser()));
        Assert.False(_choice.Picked);
    }

    [Fact]
    public void A_video_shows_while_the_music_is_paused_and_gives_way_when_it_goes_on()
    {
        Assert.Equal("Spotify.exe", Read("Spotify.exe", Spotify(false)));
        Assert.Equal("Chrome", Read("Chrome", Spotify(false), Browser()));
        Assert.Equal("Chrome", Read("Spotify.exe", Spotify(false), Browser()));
        Assert.Equal("Spotify.exe", Read("Chrome", Spotify(), Browser()));
    }

    [Fact]
    public void Music_that_stops_beside_a_stream_keeps_its_place_for_a_moment_only()
    {
        Read("Spotify.exe", Spotify(), Browser());
        _now += TimeSpan.FromSeconds(-1);
        // Silent between two tracks: nothing changes there and back.
        Assert.Equal("Spotify.exe", Read("Chrome", Spotify(false), Browser()));
        Assert.Equal("Spotify.exe", Read("Chrome", Spotify(), Browser()));
        // Paused for good.
        Read("Chrome", Spotify(false), Browser());
        Assert.Equal("Chrome", Read("Chrome", Spotify(false), Browser()));
    }

    [Fact]
    public void Between_players_alike_the_one_windows_puts_first_shows_and_without_its_word_the_one_before()
    {
        Assert.Equal("Spotify.exe", Read("Spotify.exe", Spotify(), Apple(false)));
        Assert.Equal("AppleMusic", Read("AppleMusic", Spotify(), Apple()));
        Assert.Equal("AppleMusic", Read("Chrome", Spotify(), Apple(), Browser()));
        Assert.Equal("308046B0AF4A39CB", Read("308046B0AF4A39CB", Browser(), Firefox()));
    }

    [Fact]
    public void While_nothing_plays_the_last_one_stays_and_at_the_start_windows_decides()
    {
        Assert.Equal("Chrome", Read("Chrome", Spotify(false), Browser(false)));
        Assert.Equal("Spotify.exe", Read("Chrome", Spotify(), Browser(false)));
        for (var i = 0; i < 4; i++) Assert.Equal("Spotify.exe", Read("Chrome", Spotify(false), Browser(false)));
        // It was closed.
        Assert.Equal("Chrome", Read("Chrome", Browser(false)));
        Assert.Null(Read(null));
        Assert.Null(_choice.Shown);
        // Windows names none, or one that is no longer there.
        Assert.Equal("Spotify.exe", Read("Gone", Spotify(false)));
    }

    [Fact]
    public void The_persons_pick_goes_first_until_it_stops_beside_another_player_or_closes()
    {
        Read("Spotify.exe", Spotify(), Browser());
        _choice.Pick("Chrome");
        Assert.True(_choice.Picked);
        for (var i = 0; i < 5; i++) Assert.Equal("Chrome", Read("Spotify.exe", Spotify(), Browser()));
        // The stream is over and the music goes on.
        Read("Spotify.exe", Spotify(), Browser(false));
        Assert.Equal("Spotify.exe", Read("Spotify.exe", Spotify(), Browser(false)));
        Assert.False(_choice.Picked);
        _choice.Pick("Chrome");
        Assert.Equal("Spotify.exe", Read("Spotify.exe", Spotify()));
        Assert.False(_choice.Picked);
    }

    [Fact]
    public void A_player_picked_while_it_is_silent_waits_to_be_started()
    {
        Read("Chrome", Spotify(false), Browser());
        _choice.Pick("Spotify.exe");
        for (var i = 0; i < 10; i++) Assert.Equal("Spotify.exe", Read("Chrome", Spotify(false), Browser()));
        // Alone it may pause as long as it likes.
        Read("Spotify.exe", Spotify(), Browser(false));
        for (var i = 0; i < 10; i++) Assert.Equal("Spotify.exe", Read("Spotify.exe", Spotify(false), Browser(false)));
        Assert.True(_choice.Picked);
    }

    [Fact]
    public void Automatic_again_goes_back_to_the_music()
    {
        _choice.Pick("Chrome");
        Assert.Equal("Chrome", Read("Chrome", Spotify(), Browser()));
        _choice.Pick(null);
        Assert.Equal("Spotify.exe", Read("Chrome", Spotify(), Browser()));
    }

    [Theory]
    [InlineData("Spotify.exe", false, true)]
    [InlineData("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", true, true)]
    [InlineData("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", false, true)]
    [InlineData("iTunes.exe", false, true)]
    [InlineData("Amazon Music.exe", false, true)]
    [InlineData("TIDAL.exe", false, true)]
    [InlineData("Plexamp.exe", false, true)]
    [InlineData("YouTube Music.exe", false, true)]
    [InlineData("vlc.exe", false, true)]
    [InlineData("vlc.exe", true, false)]
    [InlineData("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", true, false)]
    [InlineData("Chrome", false, false)]
    [InlineData("MSEdge", false, false)]
    [InlineData("308046B0AF4A39CB", false, false)]
    [InlineData("com.squirrel.Discord.Discord", false, false)]
    public void A_program_for_music_is_known_by_its_session(string source, bool video, bool music) => Assert.Equal(music, MusicService.PlaysMusic(source, video));
}
