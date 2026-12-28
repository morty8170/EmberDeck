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
        // Why it asks stands above the rows (LaunchConfirmation.Why), not among what will run.
        Assert.Equal(5, rows.Count);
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
    }

    [Fact]
    public void A_name_the_profile_brings_is_marked_and_a_channel_shows_its_number_on_the_pc_only()
    {
        // The same file can bring the step and the name: "Meine Freunde" may be a channel of a stranger.
        static string? Names(string kind, string id) => kind switch { "discord" => "Meine Freunde (Mein Server)", "theme" => "Dunkel", "audio" => "Abend", "game" => "Lantern Woods", "brightness" => "Display 1", _ => null };
        const string join = """{"type":"discord","target":"join","value":"123456789012345678"}""";
        IReadOnlyList<LaunchConfirmation.Row> Rows(string step, bool device = false, bool named = true) => LaunchConfirmation.Rows(JsonNode.Parse(step)!, named ? Names : null, device);
        string From(string german, string english) => L(german + " (vom Profil)", english + " (from the profile)");
        Assert.Equal("Meine Freunde (Mein Server)", Value(Rows(join), From("Kanal", "Channel")));
        Assert.True(Rows(join).Single(r => r.Value == "123456789012345678") is { Exact: true } number && number.Label == L("Kanalnummer", "Channel number"));
        Assert.Equal("Meine Freunde (Mein Server)", Value(Rows(join, device: true), From("Kanal", "Channel")));
        Assert.DoesNotContain(Rows(join, device: true), r => r.Value.Contains("1234", StringComparison.Ordinal));
        Assert.Equal(L("Name nicht bekannt", "Name not known"), Value(Rows(join, device: true, named: false), L("Kanal", "Channel")));
        Assert.Equal(2, Rows(join, named: false).Count);
        Assert.Equal("Dunkel", Value(Rows("""{"type":"theme","target":"t1"}"""), From("Theme", "Theme")));
        Assert.Equal("Abend", Value(Rows("""{"type":"audio","target":"a1"}"""), From("Audioprofil", "Audio profile")));
        Assert.Equal("Kopfhörer", Value(Rows("""{"type":"audiodevice","target":"x","value":"Kopfhörer"}"""), From("Gerätename", "Device name")));
        // A game added by hand has its title from the profile, one of a launcher has not; a screen's name comes from Windows.
        Assert.Equal("Lantern Woods", Value(Rows("""{"type":"game","target":"manual:1"}"""), From("Spiel", "Game")));
        Assert.Equal("Lantern Woods", Value(Rows("""{"type":"game","target":"steam:1"}"""), L("Spiel", "Game")));
        Assert.Equal("Display 1", Value(Rows("""{"type":"brightness","target":"m1","value":40}"""), L("Ziel", "Target")));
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
