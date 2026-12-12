using EmberDeck.Services;
using static EmberDeck.Services.GameService;

namespace EmberDeck.Tests;

// Shares the detection index cache of GameService.Pick with the other detection tests.
[Collection("game-detection")]
public sealed class GameDetectionTests
{
    private static readonly GameEntry Repo = new("steam:3241660", "R.E.P.O.", "Steam", @"D:\SteamLibrary\steamapps\common\REPO", "[]", "");
    private static readonly GameEntry AWayOut = new("steam:1222700", "A Way Out", "Steam", @"D:\SteamLibrary\steamapps\common\A Way Out", "[]", "");
    private static readonly GameEntry Cod = new("win:1", "Call of Duty", "Windows", @"E:\Games\Call of Duty", "[\"E:\\\\Games\\\\Call of Duty\\\\cod.exe\"]", "");
    private static readonly GameEntry[] Known = [Repo, AWayOut, Cod];
    private static ProcessView P(int pid, string name, string? path, bool window = true, int fps = 0, bool foreground = false, bool fullscreen = false, long created = 1)
        => new(pid, name, path, created, window, foreground, fullscreen, fps);
    private static string Title(ProcessView p) => "Titel " + p.Name;

    [Fact]
    public void GameStartedThroughALauncherStaysDetectedAfterTheLauncherExits()
    {
        // Steam starts a short-lived starter; the real game then runs with other rights (path only via limited query).
        var starter = P(10, "AWayOutLauncher", @"D:\SteamLibrary\steamapps\common\A Way Out\Launcher\AWayOutLauncher.exe");
        var game = P(11, "AWayOut", @"D:\SteamLibrary\steamapps\common\A Way Out\Binaries\Win64\AWayOut.exe", fps: 60, foreground: true, fullscreen: true);
        var first = Pick([starter, game], Known, null, AWayOut.Id, null, Title);
        Assert.Equal(AWayOut.Id, first!.Game.Id);
        Assert.Equal(11, first.Pid);
        var later = Pick([game], Known, first, null, null, Title);
        Assert.Same(first, later);
    }

    [Fact]
    public void AntiCheatWrapperFirstThenTheProtectedClientKeepsTheGameDetected()
    {
        // Seen live with Fortnite: the EAC wrapper appears first, then the protected client renders with a window.
        var fortnite = new GameEntry("epic:Fortnite", "Fortnite", "Epic Games", @"C:\Program Files\Epic Games\Fortnite", "[\"FortniteGame/Binaries/Win64/FortniteLauncher.exe\"]", "");
        var wrapper = P(110, "FortniteClient-Win64-Shipping_EAC_EOS", @"C:\Program Files\Epic Games\Fortnite\FortniteGame\Binaries\Win64\FortniteClient-Win64-Shipping_EAC_EOS.exe", window: true);
        var client = P(111, "FortniteClient-Win64-Shipping", @"C:\Program Files\Epic Games\Fortnite\FortniteGame\Binaries\Win64\FortniteClient-Win64-Shipping.exe", fps: 120, foreground: true, fullscreen: true);
        var first = Pick([wrapper], [fortnite], null, fortnite.Id, null, Title)!;
        Assert.Equal(110, first.Pid);
        var followed = Pick([wrapper with { Window = false }, client], [fortnite], first, null, null, Title)!;
        Assert.Equal(fortnite.Id, followed.Game.Id);
        Assert.Equal(111, followed.Pid);
        // The wrapper exits: the client still is the game.
        Assert.Equal(111, Pick([client], [fortnite], followed, null, null, Title)!.Pid);
    }

    [Fact]
    public void DetectedGameStaysWhileItsProcessRunsAlsoWithoutWindowAndGoesWhenItExits()
    {
        var game = P(20, "REPO", @"D:\SteamLibrary\steamapps\common\REPO\REPO.exe", fps: 144, foreground: true);
        var detected = Pick([game], Known, null, null, null, Title)!;
        Assert.Equal(Repo.Id, detected.Game.Id);
        // Minimised or loading: no window, no frames, still the same process.
        Assert.Same(detected, Pick([game with { Window = false, Fps = 0, Foreground = false }], Known, detected, null, null, Title));
        // Exited: nothing is running.
        Assert.Null(Pick([P(99, "explorer", @"C:\Windows\explorer.exe")], Known, detected, null, null, Title));
        // A new process with the same pid is not the same game process.
        Assert.Null(Pick([P(20, "notepad", @"C:\Windows\System32\notepad.exe", created: 2)], Known, detected, null, null, Title));
    }

    [Fact]
    public void HelpersAndBackgroundProcessesOfAGameAreNotTheGame()
    {
        var crash = P(30, "UnityCrashHandler64", @"D:\SteamLibrary\steamapps\common\REPO\UnityCrashHandler64.exe");
        var service = P(31, "EasyAntiCheat", @"D:\SteamLibrary\steamapps\common\REPO\EasyAntiCheat\EasyAntiCheat.exe");
        var background = P(32, "REPO", @"D:\SteamLibrary\steamapps\common\REPO\REPO.exe", window: false, fps: 0);
        Assert.Null(Pick([crash, service, background], Known, null, null, null, Title));
    }

    [Fact]
    public void EaActivationDialogInTheGameFolderIsNotTheGame()
    {
        // Seen live: EA's activation dialog runs from the game's "__Installer" folder before the game starts.
        var activation = P(35, "ActivationUI", @"D:\SteamLibrary\steamapps\common\A Way Out\__Installer\Touchup\ActivationUI.exe", foreground: true);
        Assert.Null(Pick([activation], Known, null, AWayOut.Id, null, Title));
        var touchup = P(36, "Touchup", @"D:\SteamLibrary\steamapps\common\A Way Out\__Installer\Touchup\Touchup.exe");
        Assert.Null(Pick([touchup], Known, null, AWayOut.Id, null, Title));
    }

    [Fact]
    public void WindowsListOfGamesFindsGamesOfOtherLaunchers()
    {
        var cod = P(40, "cod", @"E:\Games\Call of Duty\cod.exe", fps: 90, foreground: true, fullscreen: true);
        var detected = Pick([cod], Known, null, null, null, Title)!;
        Assert.Equal("Call of Duty", detected.Game.Title);
        Assert.Equal(1, detected.Tier);
    }

    [Theory]
    [InlineData(@"C:\XboxGames\Forza Horizon 5\Content\ForzaHorizon5.exe", "Forza Horizon 5")]
    [InlineData(@"C:\Program Files\EA Games\Need for Speed Unbound\speed.exe", "Need for Speed Unbound")]
    [InlineData(@"F:\Epic Games\Fortnite\FortniteGame\Binaries\Win64\FortniteClient-Win64-Shipping.exe", "Fortnite")]
    [InlineData(@"D:\Other\steamapps\common\Indie Game\game.exe", "Indie Game")]
    public void TypicalGameFoldersNameTheGame(string path, string title)
    {
        var detected = Pick([P(50, Path.GetFileNameWithoutExtension(path), path, fps: 60)], [], null, null, null, Title)!;
        Assert.Equal(title, detected.Game.Title);
        Assert.Equal(2, detected.Tier);
    }

    [Theory]
    [InlineData(@"C:\Program Files\Rockstar Games\Launcher\Launcher.exe")]
    [InlineData(@"C:\Program Files (x86)\Steam\steamapps\common\Steamworks Shared\setup.exe")]
    public void LauncherFoldersAreNotGames(string path) => Assert.Null(FolderGame(path));

    [Fact]
    public void UnknownFullscreenGameThatRendersIsDetectedButBrowsersAndWindowedAppsAreNot()
    {
        var unknown = P(60, "indie", @"G:\Spiele\Indie\indie.exe", fps: 75, foreground: true, fullscreen: true);
        var detected = Pick([unknown], [], null, null, null, Title)!;
        Assert.StartsWith("app:", detected.Game.Id);
        Assert.Equal("Titel indie", detected.Game.Title);
        Assert.Equal(3, detected.Tier);
        Assert.Null(Pick([P(61, "chrome", @"C:\Program Files\Google\Chrome\Application\chrome.exe", fps: 60, foreground: true, fullscreen: true)], [], null, null, null, Title));
        Assert.Null(Pick([P(62, "vlc", @"C:\Program Files\VideoLAN\VLC\vlc.exe", fps: 30, foreground: true, fullscreen: true)], [], null, null, null, Title));
        Assert.Null(Pick([unknown with { Fullscreen = false }], [], null, null, null, Title));
        Assert.Null(Pick([unknown with { Fps = 5 }], [], null, null, null, Title));
        Assert.Null(Pick([unknown with { Foreground = false }], [], null, null, null, Title));
        Assert.Null(Pick([P(63, "wallpaper64", @"C:\Steam\steamapps\common\wallpaper_engine\wallpaper64.exe", fps: 60, foreground: true, fullscreen: true)], [], null, null, null, Title));
    }

    [Fact]
    public void FullscreenGameWithoutWindowAnyMoreIsDroppedButLibraryGamesStay()
    {
        var unknown = P(70, "indie", @"G:\Spiele\Indie\indie.exe", fps: 75, foreground: true, fullscreen: true);
        var detected = Pick([unknown], [], null, null, null, Title)!;
        Assert.Null(Pick([unknown with { Window = false, Fps = 0 }], [], detected, null, null, Title));
    }

    [Fact]
    public void LaunchedGameWinsOverAnotherOpenGame()
    {
        var repo = P(80, "REPO", @"D:\SteamLibrary\steamapps\common\REPO\REPO.exe");
        var cod = P(81, "cod", @"E:\Games\Call of Duty\cod.exe");
        Assert.Equal(Cod.Id, Pick([repo, cod], Known, null, Cod.Id, null, Title)!.Game.Id);
        Assert.Equal(Repo.Id, Pick([repo, cod], Known, null, Repo.Id, null, Title)!.Game.Id);
    }

    [Fact]
    public void UnreadablePathFallsBackToSteamsRunningAppOnlyForAWindowThatRenders()
    {
        var hidden = P(90, "ProtectedGame", null, fps: 0);
        Assert.Null(Pick([hidden], Known, null, null, "3241660", Title));
        Assert.Equal(Repo.Id, Pick([hidden with { Fps = 60 }], Known, null, null, "3241660", Title)!.Game.Id);
    }

    [Fact]
    public void FpsCountsEveryProcessOfTheGame()
    {
        var window = P(100, "AWayOut", @"D:\SteamLibrary\steamapps\common\A Way Out\AWayOut.exe");
        var renderer = P(101, "AWayOutRender", @"D:\SteamLibrary\steamapps\common\A Way Out\bin\render.exe", window: false, fps: 60);
        var other = P(102, "REPO", @"D:\SteamLibrary\steamapps\common\REPO\REPO.exe");
        var detected = Pick([window, renderer, other], [AWayOut], null, null, null, Title)!;
        Assert.Equal([100, 101], Family([window, renderer, other], detected).Order().ToArray());
    }

    [Fact]
    public void ExecutableTitleSkipsEngineNamesAndBinaryFolders()
    {
        Assert.Equal("Mein Spiel", ExecutableTitle(@"Z:\does-not-exist\Mein Spiel\Binaries\Win64\MeinSpiel-Win64-Shipping.exe"));
        Assert.Equal("Spielordner", ExecutableTitle(@"Z:\does-not-exist\Spielordner\game.exe"));
    }

    [Fact]
    public void LibraryFilesAreReadAgainOnlyAfterTheirLifetime()
    {
        var read = new DateTimeOffset(2026, 12, 12, 12, 0, 0, TimeSpan.Zero);
        Assert.True(LibraryDue(default, read));                       // never read, or "Neu einlesen" / game start
        Assert.False(LibraryDue(read, read.AddMinutes(1)));            // detection asks every 3 s
        Assert.False(LibraryDue(read, read.AddMinutes(19)));
        Assert.True(LibraryDue(read, read.AddMinutes(21)));
        Assert.True(LibraryDue(read, read.AddMinutes(-5)));           // clock set back
    }

    [Fact]
    public void DetectionIndexIsBuiltOncePerLibrary()
    {
        GameEntry[] library = [Repo, AWayOut, Cod];
        var process = P(11, "AWayOut", @"D:\SteamLibrary\steamapps\common\A Way Out\Binaries\Win64\AWayOut.exe", fps: 60);
        Assert.Equal(AWayOut.Id, Pick([process], library, null, null, null, Title)!.Game.Id);
        Assert.True(IndexReused(library));
        GameEntry[] changed = [Repo, Cod];
        Assert.Null(Pick([process with { Window = false, Fps = 0 }], changed, null, null, null, Title));
        Assert.False(IndexReused(library));
        Assert.True(IndexReused(changed));
    }
}
