using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Smaller behaviours of the integration services: icon cache clean-up, reported entities, media timing and
/// the remembered last track.</summary>
public sealed class PolishTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.PolishTests." + Guid.NewGuid().ToString("N"));
    public PolishTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }

    [Fact]
    public void SteamUsesTheLocalizedHighResolutionCapsuleBeforeOlderFlatPosters()
    {
        var cache = Path.Combine(_directory, "appcache", "librarycache");
        var folder = Directory.CreateDirectory(Path.Combine(cache, "570", "abc123")).FullName;
        var capsule = Path.Combine(folder, "library_capsule_2x_german.PNG");
        File.WriteAllBytes(Path.Combine(cache, "570_library_600x900.jpg"), [1]);
        File.WriteAllBytes(Path.Combine(folder, "icon.png"), [2]);
        File.WriteAllBytes(capsule, [3]);
        Assert.Equal(capsule, GameService.LocalSteamArt(_directory, "570", "library_capsule_2x", "library_600x900"));
        Assert.Null(GameService.LocalSteamArt(_directory, "570", "library_hero"));
    }

    [Fact]
    public async Task TheBlurredSteamHeroIsNeverChosenAndADamagedPictureGivesWayToTheNext()
    {
        var folder = Directory.CreateDirectory(Path.Combine(_directory, "appcache", "librarycache", "570")).FullName;
        string Put(string name, byte[] bytes, int ageDays)
        {
            var file = Path.Combine(folder, name);
            File.WriteAllBytes(file, bytes);
            File.SetLastWriteTimeUtc(file, DateTime.UtcNow.AddDays(-ageDays));
            return file;
        }
        var blur = Put("library_hero_blur.jpg", [1], 0);
        Put("library_hero_2x.jpg", [1], 0);
        Assert.Null(GameService.LocalSteamArt(_directory, "570", "library_hero"));
        var german = Put("library_hero_german.jpg", [2], 1);
        var exact = Put("library_hero.jpg", [3], 30);
        Assert.Equal([exact, german], GameService.LocalSteamArtFiles(_directory, "570", "library_hero"));
        Assert.True(File.Exists(blur));

        // The exact file is damaged: the localized one is read instead of downloading.
        Assert.Null(await GameService.LocalSteamPictureAsync(_directory, "570", 720, "library_hero"));
        var source = System.Windows.Media.Imaging.BitmapSource.Create(64, 32, 96, 96, System.Windows.Media.PixelFormats.Rgb24, null, new byte[64 * 32 * 3], 64 * 3);
        var encoder = new System.Windows.Media.Imaging.PngBitmapEncoder();
        encoder.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(source));
        using (var file = File.Create(german)) encoder.Save(file);
        Assert.NotNull(await GameService.LocalSteamPictureAsync(_directory, "570", 720, "library_hero"));
    }

    [Fact]
    public void OldDiscordPicturesAreDeletedButTheIndexStays()
    {
        var now = DateTime.UtcNow;
        string File(string name, int days)
        {
            var path = Path.Combine(_directory, name);
            System.IO.File.WriteAllBytes(path, [1]);
            System.IO.File.SetLastWriteTimeUtc(path, now.AddDays(-days));
            System.IO.File.SetLastAccessTimeUtc(path, now.AddDays(-days));
            return path;
        }
        var old = File("old.png", 120); var fresh = File("fresh.png", 10); var index = File("index.json", 400);
        Assert.Equal(1, DiscordConnection.PruneIcons(_directory, now));
        Assert.False(System.IO.File.Exists(old));
        Assert.True(System.IO.File.Exists(fresh) && System.IO.File.Exists(index));
    }

    [Fact]
    public void AReportedEntityNotifiesAtMostOncePerWindowAndSumsUpTheRest()
    {
        var notes = new NotificationCenter(_directory);
        var time = new SteppedTime();
        using var ha = new HomeAssistantService(notes) { Time = time };
        var watched = new Dictionary<string, (string State, string Name)>(StringComparer.Ordinal);
        HashSet<string> entities = ["sensor.power"];
        JsonNode Change(string state) => new JsonObject { ["c"] = new JsonObject { ["sensor.power"] = new JsonObject { ["+"] = new JsonObject { ["s"] = state } } } };
        ha.ApplyEntities(new JsonObject { ["a"] = new JsonObject { ["sensor.power"] = new JsonObject { ["s"] = "0", ["a"] = new JsonObject { ["friendly_name"] = "Leistung" } } } }, entities, watched);
        foreach (var value in new[] { "10", "11", "12", "13" }) ha.ApplyEntities(Change(value), entities, watched);
        Assert.Single(notes.Read());
        Assert.Equal("10", notes.Read()[0].Message);
        time.Advance(ha.ReportWindow - TimeSpan.FromMilliseconds(1));
        Assert.Single(notes.Read());
        time.Advance(TimeSpan.FromMilliseconds(1));
        Assert.Equal(2, notes.Read().Length);
        Assert.Equal("13 (3 weitere Änderungen)", notes.Read()[0].Message);

        // The PC's clock is set back an hour: the next summary still comes after a minute, not after an hour and a minute.
        time.SetClock(TimeSpan.FromHours(-1));
        ha.ApplyEntities(Change("14"), entities, watched);
        time.Advance(ha.ReportWindow);
        Assert.Contains(notes.Read(), n => n.Message == "14 (1 weitere Änderungen)");
    }

    [Fact]
    public void MediaPositionTimeNeverReachesBackBeforeAPlayPauseChange()
    {
        var now = DateTimeOffset.UtcNow;
        var resumed = now.AddSeconds(-2);
        Assert.Equal(resumed.ToUnixTimeMilliseconds(), MediaService.PositionAt(now.AddMinutes(-3), resumed, now)); // old pre-pause time
        Assert.Equal(now.ToUnixTimeMilliseconds(), MediaService.PositionAt(now.AddMinutes(5), resumed, now)); // in the future
        Assert.Equal(now.ToUnixTimeMilliseconds(), MediaService.PositionAt(default, now.AddMinutes(-1), now)); // missing
        Assert.Equal("Apple Music", MusicService.AppName("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App"));
        Assert.Equal("Amazon Music", MusicService.AppName("Amazon Music.exe"));
        Assert.Null(MusicService.AppName("Unknown.App"));
    }

    [Fact]
    public void AnotherPlayersOwnTimeCountsOnlyItsPlayAndPauseLimitIt()
    {
        var now = DateTimeOffset.UtcNow;
        // It plays since long and reported 0:30 a minute ago: at 1:30 now, not at 0:30, the moment it is changed over to.
        var other = MediaService.Look.At(null, shown: false, "Film", playing: true, now);
        Assert.Equal(now.AddMinutes(-1).ToUnixTimeMilliseconds(), MediaService.PositionAt(now.AddMinutes(-1), other.Since, now));
        // While it is shown a play, a pause or another title counts from the moment it is seen (some keep the time before the pause).
        var (paused, resumed) = (now.AddSeconds(10), now.AddSeconds(40));
        var look = MediaService.Look.At(MediaService.Look.At(other, shown: true, "Film", playing: false, paused), shown: true, "Film", playing: true, resumed);
        Assert.Equal(resumed.ToUnixTimeMilliseconds(), MediaService.PositionAt(paused, look.Since, resumed));
        Assert.Equal(resumed, MediaService.Look.At(other, shown: true, "Next film", playing: true, resumed).Since);
        // Seen again after another player, just as before: the limit it had stays.
        var back = resumed.AddSeconds(30);
        Assert.Equal(resumed, MediaService.Look.At(look, shown: false, "Film", playing: true, back).Since);
        // It changed while another one was shown: at the earliest after it was seen last, so its report since then counts.
        var changed = MediaService.Look.At(look, shown: false, "Film", playing: false, back);
        Assert.Equal(resumed.AddSeconds(20).ToUnixTimeMilliseconds(), MediaService.PositionAt(resumed.AddSeconds(20), changed.Since, back));
        Assert.Equal(resumed.ToUnixTimeMilliseconds(), MediaService.PositionAt(paused, changed.Since, back));
    }

    [Fact]
    public void HardwareAndNetworkEdgeCases()
    {
        Assert.True(HardwareService.CountsForThroughput(System.Net.NetworkInformation.NetworkInterfaceType.Ethernet, "Intel(R) Ethernet Connection", gateway: true));
        Assert.False(HardwareService.CountsForThroughput(System.Net.NetworkInformation.NetworkInterfaceType.Ethernet, "Hyper-V Virtual Ethernet Adapter", gateway: true));
        Assert.False(HardwareService.CountsForThroughput(System.Net.NetworkInformation.NetworkInterfaceType.Ethernet, "Realtek PCIe", gateway: false));
        Assert.False(HardwareService.CountsForThroughput(System.Net.NetworkInformation.NetworkInterfaceType.Tunnel, "WireGuard Tunnel", gateway: true));
        Assert.Equal(TimeSpan.FromSeconds(2), CpuSample.RetryDelay(supported: true, misses: 0));
        Assert.Equal(TimeSpan.FromSeconds(5), CpuSample.RetryDelay(supported: true, misses: 3));
        Assert.Equal(TimeSpan.FromSeconds(60), CpuSample.RetryDelay(supported: true, misses: 6));
        Assert.Equal(TimeSpan.FromHours(1), CpuSample.RetryDelay(supported: false, misses: 0));
        // A drive root or a collection folder directly below it is too wide to recognise a game by its folder.
        Assert.Null(GameService.Root(@"D:\"));
        Assert.Null(GameService.Root(@"D:\Games"));
        Assert.Equal(@"D:\Games\Lantern Woods\", GameService.Root(@"D:\Games\Lantern Woods"), StringComparer.OrdinalIgnoreCase);
    }

    [Fact]
    public void SleepTimerVolumesSurviveACrashOnDisk()
    {
        var path = Path.Combine(_directory, "sleep-volumes.json");
        Assert.Null(SleepTimerService.LoadVolumes(path));
        SleepTimerService.SaveVolumes(path, [new SleepVolume("speakers", "music", 0.8f)]);
        Assert.Equal([new SleepVolume("speakers", "music", 0.8f)], SleepTimerService.LoadVolumes(path)!);
        SleepTimerService.SaveVolumes(path, null);
        Assert.False(File.Exists(path));
    }

    [Fact]
    public void LargePicturesAreDecodedAtTheirTargetSizeAndHugeFoldersStopEarly()
    {
        // A noisy 3000 × 900 PNG (larger than what is sent as it is).
        var pixels = new byte[3000 * 900 * 3];
        new Random(7).NextBytes(pixels);
        var source = System.Windows.Media.Imaging.BitmapSource.Create(3000, 900, 96, 96, System.Windows.Media.PixelFormats.Rgb24, null, pixels, 3000 * 3);
        var encoder = new System.Windows.Media.Imaging.PngBitmapEncoder();
        encoder.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(source));
        var big = Path.Combine(_directory, "big.png");
        using (var file = File.Create(big)) encoder.Save(file);
        var (bytes, type) = PhotoService.Encode(big);
        Assert.Equal("image/jpeg", type);
        var result = System.Windows.Media.Imaging.BitmapDecoder.Create(new MemoryStream(bytes!), System.Windows.Media.Imaging.BitmapCreateOptions.None, System.Windows.Media.Imaging.BitmapCacheOption.OnLoad).Frames[0];
        Assert.Equal(2560, result.PixelWidth);

        var folder = Path.Combine(_directory, "many");
        Directory.CreateDirectory(folder);
        for (var i = 0; i < 7; i++) File.WriteAllBytes(Path.Combine(folder, $"b{i}.jpg"), [1]);
        var some = PhotoService.Pictures(folder, out var truncated, max: 5);
        Assert.Equal(5, some.Count);
        Assert.True(truncated);
        PhotoService.Pictures(folder, out var all, max: 10);
        Assert.False(all);
    }

    [Fact]
    public void LauncherEntriesArtworkAndSearchHitsFollowClearRules()
    {
        GameEntry? Entry(string? who, string name, string folder) => GameService.FromUninstallEntry(who, name, folder, "Electronic Arts", "ea", "EA app", GameService.EaGame, _ => true);
        Assert.NotNull(Entry("Electronic Arts", "Orchard Valley", @"D:\EA\Orchard Valley"));
        Assert.Null(Entry("Electronic Arts", "EA app", @"C:\Program Files\Electronic Arts\EA Desktop"));
        Assert.Null(Entry("Someone Else", "Orchard Valley", @"D:\EA\Orchard Valley"));
        Assert.Null(Entry("Electronic Arts", "Orchard Valley", @"relative\folder"));
        Assert.False(GameService.BattleNetGame("Battle.net"));

        var game = Path.Combine(_directory, "game");
        Directory.CreateDirectory(Path.Combine(game, "bin"));
        File.WriteAllBytes(Path.Combine(game, "unins000.exe"), new byte[50]);
        File.WriteAllBytes(Path.Combine(game, "bin", "Lantern.exe"), new byte[10]);
        File.WriteAllBytes(Path.Combine(game, "Launcher.exe"), new byte[5]);
        Assert.Equal("Launcher.exe", Path.GetFileName(GameService.MainExecutable(new GameEntry("x", "Lantern", "Manuell", game, "[]", ""))));
        Assert.Equal("Lantern.exe", Path.GetFileName(GameService.MainExecutable(new GameEntry("x", "Lantern", "Manuell", game, """["bin\\Lantern.exe"]""", ""))));

        // The icon a shortcut keeps in the profile: sharp on the card, and small enough for a full profile.
        using (var kept = new System.Drawing.Bitmap(new MemoryStream(Convert.FromBase64String(LauncherService.IconFromFile(Path.Combine(Environment.SystemDirectory, "notepad.exe"))!.Split(',')[1]))))
            Assert.Equal((64, 64), (kept.Width, kept.Height));

        var steam = Path.Combine(_directory, "steam");
        Directory.CreateDirectory(Path.Combine(steam, "appcache", "librarycache", "570", "a1b2"));
        File.WriteAllBytes(Path.Combine(steam, "appcache", "librarycache", "570", "a1b2", "library_600x900_2x.jpg"), [1]);
        Assert.EndsWith("library_600x900_2x.jpg", GameService.LocalSteamArt(steam, "570", "library_600x900_2x", "library_600x900"));
        Assert.Null(GameService.LocalSteamArt(steam, "570", "library_hero"));

        var search = JsonNode.Parse("""{"data":[{"id":1,"name":"Age of Empires II: Definitive Edition"},{"id":2,"name":"Age of Empires II"}]}""");
        Assert.Equal("2", GameService.MatchingGridId(search, "Age of Empires II"));
        Assert.Null(GameService.MatchingGridId(search, "Age of Mythology"));

        var cache = Path.Combine(_directory, "artwork");
        Directory.CreateDirectory(cache);
        foreach (var name in new[] { "keep.jpg", "old.jpg", "new.jpg" }) File.WriteAllBytes(Path.Combine(cache, name), [1]);
        File.SetLastWriteTimeUtc(Path.Combine(cache, "keep.jpg"), DateTime.UtcNow.AddDays(-90));
        File.SetLastWriteTimeUtc(Path.Combine(cache, "old.jpg"), DateTime.UtcNow.AddDays(-40));
        Assert.Equal(1, GameService.PruneArtwork(cache, new HashSet<string>(["keep"], StringComparer.OrdinalIgnoreCase), DateTime.UtcNow));
        Assert.Equal(["keep.jpg", "new.jpg"], Directory.GetFiles(cache).Select(Path.GetFileName).Order());
    }

    [Fact]
    public void TheLastTrackIsRememberedOnlyWhilePlayingAndSurvivesARestart()
    {
        var path = Path.Combine(_directory, "media-last.json");
        JsonNode Media(string title, bool playing, string? cover = null) => new JsonObject { ["available"] = true, ["playing"] = playing, ["title"] = title, ["artist"] = "Band", ["source"] = "Spotify.exe", ["cover"] = cover };
        var music = new MusicService(new CoverStore(), path);
        music.Remember(Media("Pausiert", playing: false));
        Assert.Null(music.Last);
        music.Remember(Media("Erster", playing: true)); // without a cover yet
        Assert.Equal(("Erster", "spotify", "Spotify"), (music.Last!["title"]!.GetValue<string>(), music.Last!["app"]!.GetValue<string>(), music.Last!["appName"]!.GetValue<string>()));
        music.Remember(Media("Zweiter", playing: true));
        Assert.Equal("Zweiter", new MusicService(new CoverStore(), path).Last!["title"]!.GetValue<string>());
    }
}
