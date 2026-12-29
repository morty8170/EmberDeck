using System.ComponentModel;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>What the interface is told about a shortcut that did not start: the person said no, the file is gone or of a
/// kind that cannot start, Windows blocked it. Nothing here starts a program: every target is missing or refused.</summary>
[Collection("AppPaths")]
public sealed class LauncherStartTests
{
    private const string Dashboard = "https://emberdeck.local/index.html";
    private static readonly string Missing = Path.Combine(Path.GetTempPath(), "emberdeck-missing-" + Guid.NewGuid().ToString("N"));

    private static JsonObject Action(string type, string target) => new() { ["type"] = type, ["target"] = target };
    private static JsonObject Asking(string type, string target) => new() { ["type"] = type, ["target"] = target, ["confirm"] = true };
    /// <summary>The text the interface shows for a start on the PC whose question is answered with <paramref name="answer"/>.</summary>
    private static async Task<string> Shown(JsonObject action, bool answer = true) =>
        CommandErrors.Describe((await Record.ExceptionAsync(() => TestSteps.RunAsync(action, (_, _) => answer)))!, "shortcut.run");
    /// <summary>Failed commands in the log (only those: something still running from an earlier test may write as well).</summary>
    private static int LogLines() => TestDataFolder.LogLines().Count(line => line.Contains("\"area\":\"command\"", StringComparison.Ordinal));

    [Fact]
    public async Task Saying_no_to_the_question_is_said_plainly()
    {
        Assert.Equal("Aktion abgebrochen.", await Shown(Asking("hotkey", "F24"), answer: false));
        Assert.Equal("Aktion abgebrochen.", await Shown(new JsonObject { ["steps"] = new JsonArray(Asking("hotkey", "F24")) }, answer: false));
    }

    [Fact]
    public async Task Saying_no_is_no_error_in_the_log()
    {
        var answers = new List<string?>();
        var bridge = new BridgeDispatcher(new BridgeCommands
        {
            { "shortcut.run", async args => { await TestSteps.RunAsync(args, (_, _) => false); return true; } },
        }, (_, _, error) => answers.Add(error));
        var before = LogLines();
        await bridge.ReceiveAsync(Dashboard, """{"id":"a","method":"shortcut.run","args":{"type":"hotkey","target":"F24","confirm":true}}""");
        Assert.Equal(["Aktion abgebrochen."], answers);
        Assert.Equal(before, LogLines());
        // A real failure is still logged.
        await bridge.ReceiveAsync(Dashboard, """{"id":"b","method":"shortcut.run","args":{"type":"system","target":"x"}}""");
        Assert.Equal("Ein Schritt ist unvollständig. Bitte im Shortcut neu wählen.", answers[^1]);
        Assert.Equal(before + 1, LogLines());
    }

    [Fact]
    public void A_cancelled_operation_of_windows_or_net_is_not_taken_for_an_answer()
    {
        Assert.StartsWith("Das hat nicht geklappt", CommandErrors.Describe(new OperationCanceledException("The operation was canceled."), "games.cover"));
        Assert.StartsWith("Zeitüberschreitung", CommandErrors.Describe(new TaskCanceledException(), "games.cover"));
    }

    [Fact]
    public async Task A_path_that_is_not_complete_or_not_there_is_named()
    {
        // Not complete: refused before any file access, with its own text.
        Assert.Equal("Programm: nur vollständige Pfade auf einem Laufwerk sind erlaubt (keine Netzwerkadressen).", await Shown(Action("app", "tool.exe")));
        // Complete, but the file is gone (moved, uninstalled): what to do instead of "Datei oder Ordner wurde nicht gefunden."
        const string gone = "Programm oder Skript nicht gefunden. Bitte im Shortcut den vollständigen Pfad neu wählen.";
        Assert.Equal(gone, await Shown(Action("app", Missing + ".exe")));
        Assert.Equal(gone, await Shown(Action("script", Missing + ".ps1")));
        Assert.Equal("Ordner nicht gefunden.", await Shown(Action("folder", Missing)));
    }

    [Theory]
    [InlineData(".lnk", "Verknüpfungen (.lnk, .url) kann EmberDeck nicht starten. Bitte im Shortcut die EXE-Datei des Programms wählen.")]
    [InlineData(".URL", "Verknüpfungen (.lnk, .url) kann EmberDeck nicht starten. Bitte im Shortcut die EXE-Datei des Programms wählen.")]
    [InlineData(".bat", "Stapeldateien (.bat, .cmd) startet EmberDeck nur als Skript. Bitte im Shortcut „Skript“ wählen.")]
    [InlineData(".Cmd", "Stapeldateien (.bat, .cmd) startet EmberDeck nur als Skript. Bitte im Shortcut „Skript“ wählen.")]
    [InlineData(".txt", "Programme müssen EXE-Dateien sein. Skripte als Skript konfigurieren.")]
    public async Task A_program_tile_with_another_kind_of_file_says_what_to_choose(string extension, string text)
    {
        // Saved by the file dialog before 0.35.3; also when the file is gone meanwhile.
        Assert.Equal(text, await Shown(Action("app", Missing + extension)));
        // The dialog itself refuses the same files, however they were chosen (typed, a link in the list).
        Assert.Equal(text, CommandErrors.Describe(Record.Exception(() => LauncherService.RequireStartable("app", Missing + extension))!, "file.pick"));
        // As a script, any file goes, as before.
        LauncherService.RequireStartable("script", Missing + extension);
    }

    [Fact]
    public void The_file_dialog_offers_only_what_can_start()
    {
        LauncherService.RequireStartable("app", "C:\\Tools\\Tool.EXE");
        Assert.Equal(["*.exe"], Patterns("app"));
        Assert.Equal(["*.exe"], Patterns(null));
        Assert.Equal(["*.ps1;*.bat;*.cmd;*.vbs;*.ahk", "*.*"], Patterns("script"));
        // "Datei öffnen": exactly the types that step opens, and nothing that would run.
        Assert.Equal(EmberDeck.Services.Steps.Step.FileTypes.Order(), Assert.Single(Patterns("file")).Split(';').Select(p => p[1..]).Order());
        LauncherService.RequireStartable("file", "C:\\Demo\\Plan.PDF");
        foreach (var other in new[] { ".exe", ".ps1", ".lnk", ".docm", ".html", "" })
            Assert.Throws<InvalidDataException>(() => LauncherService.RequireStartable("file", "C:\\Demo\\Plan" + other));
        var pick = Repository.ReadMainWindow();
        pick = pick[pick.IndexOf("private object? PickFile(", StringComparison.Ordinal)..];
        pick = pick[..pick.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("LauncherService.PickFilter(kind)", pick);
        Assert.Contains("LauncherService.RequireStartable(kind, dialog.FileName)", pick);
    }
    private static string[] Patterns(string? kind) => LauncherService.PickFilter(kind).Split('|').Where((_, i) => i % 2 == 1).ToArray();

    [Theory]
    [InlineData("shortcut.run", "programs")]
    [InlineData("shortcut.start", "programs")]
    [InlineData("shortcut.try", "programs")]
    [InlineData("custom.run", "programs")]
    [InlineData("games.launch", "programs")]
    [InlineData("media.launch", "programs")]
    [InlineData("media.resume", "programs")]
    [InlineData("steam.open", "programs")]
    [InlineData("sensors.read", "modules")]
    [InlineData(null, "modules")]
    public void A_start_windows_blocked_is_filed_under_programs(string? method, string feature)
    {
        var file = "probe-" + Guid.NewGuid().ToString("N") + ".exe";
        var answers = new List<string?>();
        try
        {
            new BridgeDispatcher(new BridgeCommands(), (_, _, error) => answers.Add(error)).Fail("a", method, Blocked(file));
            Assert.Equal([AppControl.Message], answers);
            Assert.Equal(feature, Assert.Single(AppControl.Recent(), block => block.File == file).Feature);
        }
        finally { AppControl.Forget(feature); }
    }
    [Fact]
    public async Task A_file_that_is_gone_is_said_before_anything_asks()
    {
        await Assert.ThrowsAsync<InvalidOperationException>(() => TestSteps.RunAsync(Action("script", Missing + ".ps1"), (_, _) => throw new InvalidDataException("asked")));
    }

    internal static Win32Exception Blocked(string file) =>
        new(AppControl.PolicyViolation, $"An error occurred trying to start process 'C:\\Tools\\{file}' with working directory 'C:\\Tools'.");
}
