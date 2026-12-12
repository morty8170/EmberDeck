using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Decision rules of host services that otherwise only wrap Windows APIs.</summary>
public sealed class ServiceDecisionTests
{
    // ---------- Activity ----------

    [Theory]
    [InlineData("Code", "Spotify", "Code")]
    [InlineData("EmberDeck", "Code", "Code")]   // touching the panel keeps the app before it
    [InlineData("emberdeck", "Code", "Code")]
    [InlineData("", "Code", "Code")]            // no foreground window
    [InlineData("", "", "")]
    public void ForegroundIgnoresEmberDeckItself(string current, string last, string expected) =>
        Assert.Equal(expected, ActivityService.Foreground(current, last));

    [Fact]
    public void ProcessNamesAreListedOnceRegardlessOfCase()
    {
        var names = ActivityService.Names([new(10, "chrome"), new(11, "Chrome"), new(12, "Spotify"), new(13, "chrome")]);
        Assert.Equal(2, names.Length);
        Assert.Contains("Spotify", names);
    }

    // ---------- Shared process list ----------

    [Fact]
    public void OneProcessListServesEveryReadWithinAnUpdate()
    {
        ProcessList.Reset();
        var enumerations = 0;
        ProcessList.Entry[] Enumerate() { enumerations++; return [new(100, "game")]; }
        var start = new DateTimeOffset(2026, 12, 12, 12, 0, 0, TimeSpan.Zero);
        ProcessList.Current(Enumerate, start);
        ProcessList.Current(Enumerate, start.AddSeconds(0.2)); // game detection in the same update
        Assert.Equal(1, enumerations);
        ProcessList.Current(Enumerate, start.AddSeconds(2));   // next update
        Assert.Equal(2, enumerations);
        ProcessList.Current(Enumerate, start.AddSeconds(1));   // clock set back: read again
        Assert.Equal(3, enumerations);
        // The activity reader takes the list game detection read in the last 10 s instead of an own one.
        ProcessList.Current(Enumerate, start.AddSeconds(6), ActivityService.ProcessAge);
        Assert.Equal(3, enumerations);
        ProcessList.Current(Enumerate, start.AddSeconds(12), ActivityService.ProcessAge);
        Assert.Equal(4, enumerations);
        ProcessList.Reset();
    }

    [Fact]
    public void KnownProcessesAreNotOpenedAgain()
    {
        var opened = new List<int>();
        var cache = new ImageCache(pid => { opened.Add(pid); return (pid == 7 ? null : $@"C:\Games\{pid}.exe", pid * 10L); });
        Assert.Equal((@"C:\Games\5.exe", 50L), cache.Get(5, "game"));
        cache.Get(5, "game");
        cache.Get(7, "protected");
        cache.Get(7, "protected");            // could not be opened: not tried again every scan
        Assert.Equal([5, 7], opened);
        cache.Get(5, "other");                // same id, other program: a new process
        Assert.Equal([5, 7, 5], opened);
        cache.Keep([5]);                      // 7 ended; its id may come back as a new process
        Assert.Equal(1, cache.Count);
        cache.Get(7, "protected");
        Assert.Equal([5, 7, 5, 7], opened);
    }

    // ---------- Sensors and network ----------

    [Fact]
    public void DriveSensorsAreReadOnceAMinuteUnlessShown()
    {
        var last = new DateTimeOffset(2026, 12, 12, 12, 0, 0, TimeSpan.Zero);
        Assert.True(HardwareService.StorageDue(default, last, false));               // first reading
        Assert.False(HardwareService.StorageDue(last, last.AddSeconds(2), false));   // next 2-second update
        Assert.True(HardwareService.StorageDue(last, last.AddSeconds(2), true));     // drive widget on screen
        Assert.True(HardwareService.StorageDue(last, last.AddSeconds(60), false));   // temperature warnings
        Assert.True(HardwareService.StorageDue(last, last.AddSeconds(-30), false));  // clock set back
    }

    [Fact]
    public void OneAdapterReadingServesSensorsAndTheNetworkWidget()
    {
        NetworkSnapshot.Reset();
        var reads = 0;
        NetworkSnapshot.Adapter[] Read(DateTimeOffset at) { reads++; return []; }
        var start = new DateTimeOffset(2026, 12, 12, 12, 0, 0, TimeSpan.Zero);
        NetworkSnapshot.Current(Read, start);
        NetworkSnapshot.Current(Read, start.AddMilliseconds(30));
        Assert.Equal(1, reads);
        NetworkSnapshot.Current(Read, start.AddSeconds(2));
        Assert.Equal(2, reads);
        NetworkSnapshot.Reset();
    }

    [Fact]
    public void NetworkRatesSurviveASecondReadOfTheSameCounters()
    {
        var network = new NetworkService();
        var at = new DateTimeOffset(2026, 12, 12, 12, 0, 0, TimeSpan.Zero);
        Assert.Equal((null, null), network.Rates("eth", 1_000, 500, at));
        Assert.Equal((500d, 250d), network.Rates("eth", 2_000, 1_000, at.AddSeconds(2)));
        // An extra update right after a request reads the same shared counters: keep the rates, do not blank them.
        Assert.Equal((500d, 250d), network.Rates("eth", 2_000, 1_000, at.AddSeconds(2)));
        Assert.Equal((null, null), network.Rates("wifi", 9_000, 9_000, at.AddSeconds(4))); // other adapter: start over
    }

    // ---------- Music ----------

    private static JsonNode Media(bool playing = true, string? title = "Song", string source = "Spotify.exe", string artist = "Artist", string? cover = null) =>
        JsonOptions.Node(new { available = true, playing, title, artist, source, cover });

    [Fact]
    public void OnlyANewPlayingTrackIsRemembered()
    {
        Assert.True(MusicService.Worth(Media(), null, false));
        Assert.False(MusicService.Worth(Media(playing: false), null, false));
        Assert.False(MusicService.Worth(Media(title: " "), null, false));
        const string key = "Spotify.exe|Song|Artist";
        Assert.False(MusicService.Worth(Media(), key, true));
        Assert.True(MusicService.Worth(Media(cover: "https://cover.emberdeck.local/abc"), key, false)); // same track, its cover arrived
        Assert.False(MusicService.Worth(Media(), key, false));         // same track, still no cover: nothing new to write
        Assert.True(MusicService.Worth(Media(title: "Next"), key, true));
    }

    [Theory]
    [InlineData("Spotify.exe", "spotify")]
    [InlineData("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", "applemusic")]
    [InlineData("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", "mediaplayer")]
    [InlineData("chrome", null)]
    public void MediaSessionsMapToMusicApps(string source, string? expected) => Assert.Equal(expected, MusicService.AppIdFor(source));

    // ---------- Backgrounds ----------

    [Fact]
    public void OnlyOldUnreferencedBackgroundsArePruned()
    {
        var now = new DateTime(2026, 12, 12, 12, 0, 0, DateTimeKind.Utc);
        // The current profile and another saved state (another profile or a backup) both count.
        var saved = new ProfileReferences.Saved(["""{"background":"https://media.emberdeck.local/20261212-sunset%20one.jpg"}""", """{"theme":{"image":"https://media.emberdeck.local/other.png"}}"""]);
        Assert.False(BackgroundService.Unused(saved, "20261212-sunset one.jpg", now.AddDays(-3), now));
        Assert.False(BackgroundService.Unused(saved, "other.png", now.AddDays(-3), now));
        Assert.True(BackgroundService.Unused(saved, "old.jpg", now.AddDays(-3), now));
        Assert.False(BackgroundService.Unused(saved, "just-picked.jpg", now.AddHours(-2), now)); // not saved yet
    }

    [Fact]
    public void WallpapersShowWhatEmberDeckCanDraw()
    {
        static bool Exists(string? file) => file is "preview.gif" or "video.mp4" or "index.html";
        static JsonNode? Item(string json) => BackgroundService.Item("123", JsonNode.Parse(json), Exists) is { } item ? JsonOptions.Node(item) : null;
        Assert.Equal("https://wallpaper.emberdeck.local/123/video.mp4", Item("""{"type":"Video","file":"video.mp4","title":"Rain"}""")!["url"]!.GetValue<string>());
        // A scene is drawn by Wallpaper Engine itself: EmberDeck shows its preview.
        Assert.Equal("https://wallpaper.emberdeck.local/123/preview.gif", Item("""{"type":"scene","file":"scene.pkg","preview":"preview.gif"}""")!["url"]!.GetValue<string>());
        Assert.Null(Item("""{"type":"scene","file":"scene.pkg"}"""));
        Assert.Null(Item("""{"type":"application","file":"video.mp4"}"""));
        Assert.Null(Item("""{"type":"video","file":"missing.mp4"}"""));
        Assert.Equal("123", Item("""{"type":"web","file":"index.html"}""")!["title"]!.GetValue<string>());
    }

    [Fact]
    public void WallpaperFilesCannotLeaveTheirFolder()
    {
        var root = Path.Combine(Path.GetTempPath(), "emberdeck-wallpaper-" + Guid.NewGuid().ToString("N"));
        var folder = Path.Combine(root, "123");
        Directory.CreateDirectory(folder);
        try
        {
            File.WriteAllText(Path.Combine(folder, "video.mp4"), "x");
            File.WriteAllText(Path.Combine(root, "outside.txt"), "x");
            Assert.True(BackgroundService.Inside(folder, "video.mp4"));
            Assert.False(BackgroundService.Inside(folder, @"..\outside.txt"));
            Assert.False(BackgroundService.Inside(folder, "missing.mp4"));
            Assert.False(BackgroundService.Inside(folder, null));
        }
        finally { Directory.Delete(root, true); }
    }
}
