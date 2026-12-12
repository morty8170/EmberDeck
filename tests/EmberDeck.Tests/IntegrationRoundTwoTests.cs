using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Discord mentions and pop-out windows, game artwork misses, Wallpaper Engine projects. Only files in the
/// test data folder and in temporary folders are used; no Discord window, network or Steam installation is touched.</summary>
[Collection("game-artwork")] // forgets the artwork markers that ServiceHttpTests relies on
public sealed class IntegrationRoundTwoTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "emberdeck-j2-" + Guid.NewGuid().ToString("N"));
    public IntegrationRoundTwoTests() => Directory.CreateDirectory(_root);
    public void Dispose() { try { Directory.Delete(_root, true); } catch (IOException) { } }

    /// <summary>Mentions from one channel in a row become one notice with a count; another channel or a quiet half hour
    /// starts its own.</summary>
    [Fact]
    public void MentionsOfOneChannelAreCountedInOneNotice()
    {
        var groups = new MentionGroups();
        var start = DateTimeOffset.UnixEpoch;
        var first = groups.Next("111", "hi", start);
        Assert.Equal("hi", first.Message);
        var second = groups.Next("111", "again", start.AddMinutes(5));
        Assert.Equal(first.Key, second.Key);
        Assert.Equal("2 Erwähnungen – zuletzt: again", second.Message);
        Assert.NotEqual(first.Key, groups.Next("222", "other", start.AddMinutes(6)).Key);
        Assert.Equal("later", groups.Next("111", "later", start.AddMinutes(5) + MentionGroups.Window).Message);
        Assert.Matches("^[0-9A-F]{12}$", first.Key); // no channel id or title in the notification id
    }

    /// <summary>A Discord window left "always on top" by a crash is released on the next start, but only while it still
    /// belongs to the same process; the memory file is then gone.</summary>
    [Fact]
    public void WindowsLeftOnTopAreReleasedOnTheNextStart()
    {
        var file = AppPaths.FilePath("discord-moved.json");
        if (File.Exists(file)) File.Delete(file);
        var crashed = new DiscordService();
        var next = new DiscordService(); // stands for the next start (its own start-up check found nothing yet)
        crashed.Remember(new DiscordService.MovedWindow(100, 7, 42));
        crashed.Remember(new DiscordService.MovedWindow(200, 8, 43));
        crashed.Remember(new DiscordService.MovedWindow(100, 7, 42)); // once only
        Assert.True(File.Exists(file));
        var released = new List<IntPtr>();
        next.Heal(w => w.Window == 100, released.Add);
        Assert.Equal([new IntPtr(100)], released);
        Assert.False(File.Exists(file));
        // Putting the windows back by hand forgets them as well.
        crashed.Remember(new DiscordService.MovedWindow(300, 9, 44));
        crashed.Restore();
        Assert.False(File.Exists(file));
    }

    [Fact]
    public void MissingArtworkIsRememberedForADayOnly()
    {
        var marked = new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc);
        Assert.True(GameService.StillMissing(marked, marked.AddHours(23)));
        Assert.False(GameService.StillMissing(marked, marked.AddHours(24)));
        Assert.False(GameService.StillMissing(marked, marked.AddMinutes(-5))); // clock went back: ask again
        var folder = Path.Combine(AppPaths.Root, "artwork");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "abc.none"), "");
        File.WriteAllText(Path.Combine(folder, "abc.jpg"), "x");
        GameService.ForgetMissingArtwork();
        Assert.False(File.Exists(Path.Combine(folder, "abc.none")));
        Assert.True(File.Exists(Path.Combine(folder, "abc.jpg")));
    }

    /// <summary>A picked player is shown and controlled while it is open; otherwise Windows' choice counts.</summary>
    [Fact]
    public void PickedPlayerWinsWhileItIsOpen()
    {
        string[] sessions = ["Spotify.exe", "Chrome"];
        Assert.Equal("Chrome", MediaService.Choose("Chrome", sessions, "Spotify.exe"));
        Assert.Equal("Spotify.exe", MediaService.Choose(null, sessions, "Spotify.exe"));
        Assert.Equal("Spotify.exe", MediaService.Choose("VLC", sessions, "Spotify.exe")); // picked player closed
        Assert.Null(MediaService.Choose("VLC", [], null));
    }

    /// <summary>Only listed game processes that run leave the host, normalised like the interface does.</summary>
    [Fact]
    public void OnlyListedGameProcessesAreReported()
    {
        var running = new HashSet<string>(["explorer", "Valorant", "chrome", "notepad"], StringComparer.OrdinalIgnoreCase);
        Assert.Equal(["valorant"], ActivityService.Matches(["valorant", "eldenring"], running));
        Assert.Equal("valorant", ActivityService.Normalize("  Valorant.EXE "));
        Assert.Empty(ActivityService.Matches([], running));
    }

    /// <summary>A guessed start file (no known program, no launcher protocol) is confirmed once per game and file.</summary>
    [Fact]
    public void GuessedGameStartIsConfirmedOncePerFile()
    {
        var path = Path.Combine(_root, "confirmed.json");
        var store = new LaunchConfirmations(path);
        Assert.False(store.Confirmed("ea:1", @"C:\Games\A\a.exe"));
        store.Remember("ea:1", @"C:\Games\A\a.exe");
        var reloaded = new LaunchConfirmations(path);
        Assert.True(reloaded.Confirmed("ea:1", @"c:\games\a\A.EXE"));
        Assert.False(reloaded.Confirmed("ea:1", @"C:\Games\A\benchmark.exe")); // another file asks again
        Assert.False(reloaded.Confirmed("bnet:2", @"C:\Games\A\a.exe"));

        var folder = Path.Combine(_root, "Game");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "game.exe"), "x");
        Assert.False(GameService.IsGuessed(new GameEntry("gog:1", "G", "GOG", folder, "[\"game.exe\"]", "")));
        Assert.True(GameService.IsGuessed(new GameEntry("ea:1", "G", "EA app", folder, "[]", "")));
        Assert.True(GameService.IsGuessed(new GameEntry("gog:2", "G", "GOG", folder, "[\"missing.exe\"]", "")));
    }

    /// <summary>Own Wallpaper Engine projects come from their own read-only host with escaped folder names and a hashed
    /// id; Workshop items keep their numeric id; files outside a project folder are never offered.</summary>
    [Fact]
    public void OwnWallpaperProjectsAreListedFromTheirOwnHost()
    {
        var projects = Path.Combine(_root, "myprojects");
        var mine = Path.Combine(projects, "My Wallpaper");
        Directory.CreateDirectory(mine);
        File.WriteAllText(Path.Combine(mine, "project.json"), """{"type":"web","file":"index.html","title":"Mine","preview":"../../secret.jpg"}""");
        File.WriteAllText(Path.Combine(mine, "index.html"), "<p>x</p>");
        File.WriteAllText(Path.Combine(_root, "secret.jpg"), "x");
        var own = Assert.Single(BackgroundService.Scan(projects, BackgroundService.ProjectsHost, own: true));
        var item = JsonOptions.Node(own)!;
        Assert.Equal("https://myprojects.emberdeck.local/My%20Wallpaper/index.html", item["url"]!.GetValue<string>());
        Assert.Matches("^p-[0-9a-f]{16}$", item["id"]!.GetValue<string>());
        Assert.Null(item["preview"]);
        Assert.True(item["own"]!.GetValue<bool>());

        var workshop = Path.Combine(_root, "431960");
        foreach (var name in new[] { "123", "abc" })
        {
            Directory.CreateDirectory(Path.Combine(workshop, name));
            File.WriteAllText(Path.Combine(workshop, name, "project.json"), """{"type":"video","file":"v.mp4"}""");
            File.WriteAllText(Path.Combine(workshop, name, "v.mp4"), "x");
        }
        var subscribed = JsonOptions.Node(Assert.Single(BackgroundService.Scan(workshop, BackgroundService.WallpaperHost, own: false)))!;
        Assert.Equal("123", subscribed["id"]!.GetValue<string>());
        Assert.Equal("https://wallpaper.emberdeck.local/123/v.mp4", subscribed["url"]!.GetValue<string>());

        Assert.True(BackgroundService.IsWallpaperFrame("https://myprojects.emberdeck.local/x/index.html"));
        Assert.True(BackgroundService.IsWallpaperFrame("https://wallpaper.emberdeck.local/1/index.html"));
        Assert.False(BackgroundService.IsWallpaperFrame("https://myprojects.emberdeck.local.example.com/"));
        Assert.False(BackgroundService.IsWallpaperFrame("https://media.emberdeck.local/a.html"));
    }
}
