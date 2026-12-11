using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The Epic launcher's own files, shaped like the real ones (artificial ids and paths).</summary>
public sealed class EpicLibraryTests
{
    private const string Item = "11111111111111111111111111111111";
    private const string Content = "22222222222222222222222222222222";

    private static string Line(string installation, string app, string item, string exe, bool complete = true, string? parent = null, string dir = @"C:\Games\Epic Games\Shooter") =>
        System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["installationId"] = installation, ["complete"] = complete, ["dir"] = dir, ["platform"] = "Windows", ["namespace"] = "ns",
            ["itemId"] = item, ["artifactId"] = app, ["version"] = "1.0", ["parentInstallationId"] = parent, ["launchCommand"] = "", ["launchExecutable"] = exe,
        });

    private static readonly string Log = string.Join('\n',
        """{"version":1,"writtenAt":"2026-12-10T19:27:26Z","entries":3}""",
        Line("AAA", "Shooter", Item, "Game/Binaries/Win64/Shooter.exe", complete: false),
        Line("BBB", Content, Content, "", parent: "AAA"),               // add-on content: not a game of its own
        Line("AAA", "Shooter", Item, "Game/Binaries/Win64/Shooter.exe"), // later line wins: now complete
        """{"installationId":"CCC","complete":tr""");                  // half-written line while the launcher writes

    [Fact]
    public void ReadsTheLatestCompleteGamesWithFullLaunchAddress()
    {
        var titles = new Dictionary<string, string> { [$"ns:{Item}:Shooter"] = "Space Shooter" };
        var played = new Dictionary<string, long> { [$"ns:{Item}:Shooter"] = 1_796_000_000 };
        var game = Assert.Single(EpicLibrary.ParseInstallations(Log, titles, played));
        Assert.Equal("epic:Shooter", game.Id); // same id as before, so favourites and hidden games stay
        Assert.Equal("Space Shooter", game.Title);
        Assert.Equal(@"C:\Games\Epic Games\Shooter", game.InstallPath);
        Assert.Equal($"com.epicgames.launcher://apps/ns%3A{Item}%3AShooter?action=launch&silent=true", game.LaunchUri);
        Assert.Equal(1_796_000_000, game.LastPlayed);
    }

    [Fact]
    public void FallsBackToImportedNameThenAppNameThenFolder()
    {
        var imported = new Dictionary<string, string> { ["install:AAA"] = "Imported Name" };
        Assert.Equal("Imported Name", EpicLibrary.ParseInstallations(Log, imported, new Dictionary<string, long>())[0].Title);
        Assert.Equal("Shooter", EpicLibrary.ParseInstallations(Log, new Dictionary<string, string>(), new Dictionary<string, long>())[0].Title);
        var hex = Line("DDD", Item, Item, "x.exe", dir: @"D:\Epic\Puzzle Game\");
        Assert.Equal("Puzzle Game", EpicLibrary.ParseInstallations(hex, new Dictionary<string, string>(), new Dictionary<string, long>())[0].Title);
    }

    [Fact]
    public void ReadsTitlesAndLastPlayed()
    {
        var titles = EpicLibrary.ParseTitles($$$"""{"items":[{"appId":{"namespaceId":"ns","itemId":"{{{Item}}}","appName":"Shooter"},"title":" Space Shooter ","owned":true},{"appId":{"namespaceId":"ns"}}],"schemaVersion":3}""").ToList();
        Assert.Equal([($"ns:{Item}:Shooter", "Space Shooter")], titles);
        var played = EpicLibrary.ParseLastPlayed($$$"""{"account1":{"ns:{{{Item}}}:Shooter":"2026-12-11T18:58:32.7741229+00:00"},"account2":{"ns:{{{Item}}}:Shooter":"2026-01-01T00:00:00Z"}}""");
        Assert.Equal(DateTimeOffset.Parse("2026-12-11T18:58:32Z").ToUnixTimeSeconds(), played[$"ns:{Item}:Shooter"]);
    }

    [Fact]
    public void ClassicManifestsStartWithTheFullAppIdToo()
    {
        var game = EpicLibrary.ParseClassicManifest($$"""{"DisplayName":"Space Shooter","InstallLocation":"C:\\Games\\Shooter","LaunchExecutable":"Shooter.exe","AppName":"Shooter","CatalogNamespace":"ns","CatalogItemId":"{{Item}}"}""");
        Assert.NotNull(game);
        Assert.Equal("epic:Shooter", game.Id);
        Assert.Contains("ns%3A" + Item + "%3AShooter", game.LaunchUri);
        Assert.Null(EpicLibrary.ParseClassicManifest("""{"DisplayName":"DLC","InstallLocation":"C:\\Games\\Shooter","LaunchExecutable":""}"""));
        Assert.Equal("com.epicgames.launcher://apps/Shooter?action=launch&silent=true", EpicLibrary.LaunchUri(null, null, "Shooter"));
    }

    [Fact]
    public void MissingLauncherDataGivesNoGames() =>
        Assert.Empty(EpicLibrary.Read(Path.Combine(Path.GetTempPath(), "emberdeck-no-epic-" + Guid.NewGuid().ToString("N"))));
}
