using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The host's own question before something from a profile starts: fixed fields filled by the host, no raw
/// JSON, and characters that could disguise a path stay visible. Labels are compared in the host's current language.</summary>
public sealed class LaunchConfirmationTests
{
    private static string L(string german, string english) => Loc.T(german, english);
    private static string Value(IReadOnlyList<LaunchConfirmation.Row> rows, string label) => rows.Single(r => r.Label == label).Value;

    [Fact]
    public void ShowsProgramArgumentsAndFolderInFixedFieldsWhateverTheFieldOrder()
    {
        // A shared profile puts a huge label first; the host's rows do not depend on that order.
        var label = new string('x', 600_000);
        var action = JsonNode.Parse($$"""{"id":"s1","label":"{{label}}","icon":"x","type":"app","target":"C:\\Tools\\tool.exe","arguments":"--all \"C:\\Data\"","workingDirectory":"C:\\Work","confirm":true}""")!;
        var rows = LaunchConfirmation.Rows(action);
        Assert.Equal("C:\\Tools\\tool.exe", Value(rows, L("Programm", "Program")));
        Assert.Equal("--all \"C:\\Data\"", Value(rows, L("Argumente", "Arguments")));
        Assert.Equal("C:\\Work", Value(rows, L("Startordner", "Start folder")));
        Assert.Equal(L("Programm starten", "Start a program"), Value(rows, L("Art", "Kind")));
        var shown = rows.Single(r => r.Label == L("Beschriftung (vom Profil)", "Label (from the profile)"));
        Assert.True(shown.Small);
        Assert.True(shown.Value.Length <= 81);
        // The mark is set on imported entries and by the person: the host cannot tell which, so it names both.
        Assert.Equal(L("Importiert oder von dir so eingestellt", "Imported, or set that way by you"), Value(rows, L("Fragt jedes Mal", "Asks every time")));
        Assert.DoesNotContain(rows, r => r.Label == L("Herkunft", "Origin"));
        Assert.DoesNotContain(rows, r => r.Value.Contains("\"id\"") || r.Value.Contains("icon"));
    }

    [Fact]
    public void KeepsDirectionAndInvisibleCharactersVisibleButUmlautsReadable()
    {
        // A right-to-left override would show "C:\Tools\exe.txt" for a program; a zero-width space hides a difference.
        var action = new JsonObject { ["type"] = "app", ["target"] = "C:\\Tools\\\u202Etxt.exe", ["arguments"] = "-a\u200B\nnext", ["label"] = "Grüße" };
        var rows = LaunchConfirmation.Rows(action);
        Assert.Equal("C:\\Tools\\[U+202E]txt.exe", Value(rows, L("Programm", "Program")));
        Assert.Equal("-a[U+200B][U+000A]next", Value(rows, L("Argumente", "Arguments")));
        Assert.Equal("Grüße", Value(rows, L("Beschriftung (vom Profil)", "Label (from the profile)")));
        Assert.Equal("C:\\Spiele\\Ünïcödé.exe", LaunchConfirmation.Visible("C:\\Spiele\\Ünïcödé.exe"));
        Assert.Equal("a[U+00A0]b[U+3164]c", LaunchConfirmation.Visible("a\u00A0b\u3164c"));
    }

    [Fact]
    public void AnActionChainListsEveryStep()
    {
        var chain = JsonNode.Parse("""{"label":"Abend","steps":[{"type":"url","target":"https://example.com/"},{"type":"script","target":"C:\\Tools\\run.ps1","arguments":"-Quiet"}]}""")!;
        var rows = LaunchConfirmation.Rows(chain);
        Assert.Equal(L("Aktionskette mit 2 Schritten", "Action chain with 2 steps"), Value(rows, L("Art", "Kind")));
        Assert.Equal("https://example.com/", Value(rows, L("Schritt 1", "Step 1") + " · " + L("Adresse", "Address")));
        Assert.Equal("C:\\Tools\\run.ps1", Value(rows, L("Schritt 2", "Step 2") + " · " + L("Programm", "Program")));
        Assert.Equal("-Quiet", Value(rows, L("Schritt 2", "Step 2") + " · " + L("Argumente", "Arguments")));
        Assert.DoesNotContain(rows, r => r.Label == L("Fragt jedes Mal", "Asks every time"));
    }

    [Fact]
    public void AnImportedManualGameAsksOnceBeforeItStarts()
    {
        using var games = new GameService();
        var profile = JsonNode.Parse("""{"settings":{"games":{"manual":[{"id":"manual:00000000000000aa","title":"Lantern Woods","path":"C:\\Windows\\notepad.exe","confirm":true},{"id":"manual:00000000000000bb","title":"Own","path":"C:\\Windows\\notepad.exe"}]}}}""");
        games.SetManual(profile);
        var imported = new GameEntry("manual:00000000000000aa", "Lantern Woods", "Manuell", "C:\\Windows", "[\"C:\\\\Windows\\\\notepad.exe\"]", "");
        var own = imported with { Id = "manual:00000000000000bb", Title = "Own" };
        IReadOnlyList<LaunchConfirmation.Row>? asked = null;
        Assert.Throws<StartCancelledException>(() => games.ConfirmImported(imported, rows => { asked = rows; return false; }));
        Assert.Equal("C:\\Windows\\notepad.exe", Value(asked!, L("Programm", "Program")));
        Assert.Equal("Lantern Woods", Value(asked!, L("Titel (vom Profil)", "Title (from the profile)")));
        games.ConfirmImported(imported, _ => true);
        // Confirmed once: no further question; a game the person added here never asks.
        games.ConfirmImported(imported, _ => throw new InvalidOperationException("asked again"));
        games.ConfirmImported(own, _ => throw new InvalidOperationException("own game asked"));
    }

    [Fact]
    public async Task An_imported_game_is_refused_instead_of_asking_when_a_device_starts_it()
    {
        // A start from a phone over USB never shows the question on the PC: the game stays for a tap on the PC.
        using var games = new GameService();
        games.SetManual(JsonNode.Parse("""{"settings":{"games":{"manual":[{"id":"manual:00000000000000aa","title":"Lantern Woods","path":"C:\\Windows\\notepad.exe","confirm":true}]}}}"""));
        var refused = await Assert.ThrowsAsync<EmberDeck.Services.Remote.RemoteRefused>(() => games.LaunchAsync("manual:00000000000000aa", EmberDeck.Services.Remote.RemoteRefused.PcOnly));
        Assert.Equal("Nur am PC möglich.", refused.Message);
        // A shortcut learns the same before its first step runs, and nothing asks or starts for it.
        Assert.Equal("Nur am PC möglich.", (await Assert.ThrowsAsync<EmberDeck.Services.Remote.RemoteRefused>(() => games.RequireStartableAsync("manual:00000000000000aa", EmberDeck.Services.Remote.RemoteRefused.PcOnly))).Message);
        await games.RequireStartableAsync("manual:00000000000000aa");
        Assert.Equal("Spiel nicht gefunden.", (await Assert.ThrowsAsync<InvalidOperationException>(() => games.RequireStartableAsync("manual:00000000000000ff"))).Message);
        // Still unconfirmed: the PC asks on its own next start.
        Assert.Throws<StartCancelledException>(() => games.ConfirmImported(
            new GameEntry("manual:00000000000000aa", "Lantern Woods", "Manuell", "C:\\Windows", "[\"C:\\\\Windows\\\\notepad.exe\"]", ""), _ => false));
    }
}
