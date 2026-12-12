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
    public async Task AReportedEntityNotifiesAtMostOncePerWindowAndSumsUpTheRest()
    {
        var notes = new NotificationCenter(_directory);
        using var ha = new HomeAssistantService(notes) { ReportWindow = TimeSpan.FromMilliseconds(300) };
        var watched = new Dictionary<string, (string State, string Name)>(StringComparer.Ordinal);
        HashSet<string> entities = ["sensor.power"];
        JsonNode Change(string state) => new JsonObject { ["c"] = new JsonObject { ["sensor.power"] = new JsonObject { ["+"] = new JsonObject { ["s"] = state } } } };
        ha.ApplyEntities(new JsonObject { ["a"] = new JsonObject { ["sensor.power"] = new JsonObject { ["s"] = "0", ["a"] = new JsonObject { ["friendly_name"] = "Leistung" } } } }, entities, watched);
        foreach (var value in new[] { "10", "11", "12", "13" }) ha.ApplyEntities(Change(value), entities, watched);
        Assert.Single(notes.Read());
        Assert.Equal("10", notes.Read()[0].Message);
        await FakeScope.Until(() => notes.Read().Length == 2);
        Assert.Equal("13 (3 weitere Änderungen)", notes.Read()[0].Message);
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
