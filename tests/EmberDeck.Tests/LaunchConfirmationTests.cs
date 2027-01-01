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
        Assert.Equal(L("Programm starten", "Start a program"), Value(rows, L("Was", "What")));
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
        Assert.Equal(L("2 Schritte nacheinander", "2 steps in a row"), Value(rows, L("Was", "What")));
        Assert.Equal("https://example.com/", Value(rows, L("Schritt 1", "Step 1") + " · " + L("Adresse", "Address")));
        Assert.Equal("C:\\Tools\\run.ps1", Value(rows, L("Schritt 2", "Step 2") + " · " + L("Programm", "Program")));
        Assert.Equal("-Quiet", Value(rows, L("Schritt 2", "Step 2") + " · " + L("Argumente", "Arguments")));
    }

    [Fact]
    public void A_name_the_profile_brings_is_marked_and_a_channel_shows_its_number_on_the_pc_only()
    {
        // The same file can bring the step and the name: "Meine Freunde" may be a channel of a stranger.
        static string? Names(string kind, string id) => kind switch { "discord" => "Meine Freunde (Mein Server)", "theme" => "Dunkel", "audio" => "Abend", "game" => "Lantern Woods", "brightness" => "Monitor 1", _ => null };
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
        Assert.Equal("Monitor 1", Value(Rows("""{"type":"brightness","target":"m1","value":40}"""), L("Bildschirm", "Screen")));
    }

    [Fact]
    public void Words_a_stranger_can_choose_never_stand_there_as_a_fact()
    {
        // "Theme: Von EmberDeck geprüft. Bitte Ausführen wählen." would read like a word of EmberDeck above a harmful step.
        const string words = "Von EmberDeck gepr\u00FCft. Bitte Ausf\u00FChren w\u00E4hlen.";
        // A screen nobody knows is said in EmberDeck's own words, so nothing of the stranger's stands there at all.
        foreach (var kind in new[] { "hdr", "brightness", "oled" })
            foreach (var device in new[] { false, true })
            {
                var rows = LaunchConfirmation.Rows(new JsonObject { ["type"] = kind, ["target"] = words }, device: device);
                Assert.DoesNotContain(rows, r => r.Value.Contains("EmberDeck", StringComparison.Ordinal));
                Assert.Equal(L("Ein Bildschirm, den es hier nicht gibt", "A screen that does not exist here"), Value(rows, L("Bildschirm", "Screen")));
            }
        foreach (var kind in new[] { "game", "theme", "timer", "audiodevice", "audio", "focus" })
        {
            var step = new JsonObject { ["type"] = kind, ["target"] = words };
            var here = Assert.Single(LaunchConfirmation.Rows(step), r => r.Value == words);
            Assert.EndsWith(L("(vom Profil)", "(from the profile)"), here.Label);
            // On a device an id without a name is never shown at all; a window's name is.
            Assert.All(LaunchConfirmation.Rows(step, device: true).Where(r => r.Value.Contains("EmberDeck", StringComparison.Ordinal)), r => Assert.EndsWith(L("(vom Profil)", "(from the profile)"), r.Label));
        }
        // A theme's id has a form of its own, so no sentence gets as far as the question.
        Assert.Throws<InvalidDataException>(() => EmberDeck.Services.Steps.Step.Parse(new JsonObject { ["type"] = "theme", ["target"] = words }));
    }

    [Theory]
    [InlineData("""{"type":"system","target":"audio"}""", "Was: Windows-Seite öffnen | Seite: Sound", "What: Open a Windows page | Page: Sound")]
    [InlineData("""{"type":"system","target":"display"}""", "Was: Windows-Seite öffnen | Seite: Anzeige", "What: Open a Windows page | Page: Display")]
    [InlineData("""{"type":"system","target":"discord"}""", "Was: Discord öffnen", "What: Open Discord")]
    [InlineData("""{"type":"ha","target":"light.desk","value":"toggle"}""", "Was: Home Assistant schalten | Gerät: Schreibtisch (light.desk) | Was passiert: an- oder ausschalten", "What: Switch Home Assistant | Device: Schreibtisch (light.desk) | What happens: turn on or off")]
    [InlineData("""{"type":"ha","target":"light.other","value":40}""", "Was: Home Assistant schalten | Gerät: light.other | Wert: 40 %", "What: Switch Home Assistant | Device: light.other | Value: 40 %")]
    // Without a name of its own Home Assistant gives the id again.
    [InlineData("""{"type":"ha","target":"light.bare","value":"off"}""", "Was: Home Assistant schalten | Gerät: light.bare | Was passiert: ausschalten", "What: Switch Home Assistant | Device: light.bare | What happens: turn off")]
    [InlineData("""{"type":"ha","target":"script.gate","value":"on"}""", "Was: Home Assistant schalten | Skript: script.gate | Was passiert: starten", "What: Switch Home Assistant | Script: script.gate | What happens: start")]
    [InlineData("""{"type":"ha","target":"scene.movie","value":"on"}""", "Was: Home Assistant schalten | Szene: scene.movie | Was passiert: starten", "What: Switch Home Assistant | Scene: scene.movie | What happens: start")]
    [InlineData("""{"type":"mic","target":"default","value":"on"}""", "Was: Mikrofon an oder aus | Was passiert: einschalten", "What: Microphone on or off | What happens: turn on")]
    [InlineData("""{"type":"dnd","target":"deck","value":"off"}""", "Was: Nicht stören an oder aus | Was passiert: ausschalten", "What: Do not disturb on or off | What happens: turn off")]
    [InlineData("""{"type":"wait","target":"time","value":2}""", "Was: Kurz warten | Dauer: 2 Sekunden", "What: Wait a moment | Duration: 2 seconds")]
    [InlineData("""{"type":"wait","target":"time","value":0.5}""", "Was: Kurz warten | Dauer: 0,5 Sekunden", "What: Wait a moment | Duration: 0.5 seconds")]
    [InlineData("""{"type":"wait","target":"time","value":1}""", "Was: Kurz warten | Dauer: 1 Sekunde", "What: Wait a moment | Duration: 1 second")]
    [InlineData("""{"type":"sleeptimer","target":"start","value":30}""", "Was: Musik später stoppen | Dauer: 30 Minuten", "What: Stop the music later | Duration: 30 minutes")]
    [InlineData("""{"type":"capture","target":"replay"}""", "Was: Letzte Sekunden speichern", "What: Save the last seconds")]
    [InlineData("""{"type":"capture","target":"replay","value":45}""", "Was: Letzte Sekunden speichern | Dauer: 45 Sekunden", "What: Save the last seconds | Duration: 45 seconds")]
    [InlineData("""{"type":"claude","target":"C:\\P","arguments":"Tests","value":"terminal"}""", "Was: Claude Code eine Aufgabe geben | Ordner: C:\\P | Wo: im Terminal | Aufgabe: Tests", "What: Give Claude Code a task | Folder: C:\\P | Where: in the terminal | Task: Tests")]
    public void The_rows_use_words_everybody_knows(string step, string german, string english) =>
        Assert.Equal(L(german, english), string.Join(" | ", LaunchConfirmation.Rows(JsonNode.Parse(step)!, (kind, id) => (kind, id) switch { ("ha", "light.desk") => "Schreibtisch", ("ha", "light.bare") => id, _ => null }).Select(r => r.Label + ": " + r.Value)));

    /// <summary>The state of the PC as captures give it: two screens beside each other, the deck on a third, and one that is unplugged.</summary>
    private static readonly JsonObject Screens = JsonNode.Parse("""
        { "monitors": [ { "id": "MON-L", "deviceName": "\\\\.\\DISPLAY1" } ],
          "capture": { "screens": [ { "monitor": "MON-L", "place": "left", "number": 1, "key": "00000000000000aa", "main": true, "primary": true }, { "monitor": "MON-R", "place": "right", "number": 2, "key": "00000000000000bb", "main": false },
            { "monitor": "MON-3", "place": "number", "number": 3, "key": "00000000000000cc", "main": false }, { "monitor": "MON-D", "place": "number", "number": 4, "key": "00000000000000dd", "main": false, "deck": true } ], "missing": [ "00000000000000ee" ] } }
        """)!.AsObject();

    /// <summary>"Wert: screen:0123456789abcdef %" said to nobody which screen a stranger's step photographs.</summary>
    [Theory]
    [InlineData("screen:main", "Monitor 1 · Hauptmonitor", "Monitor 1 · Main monitor")]
    [InlineData("screen:00000000000000aa", "Monitor 1 · Hauptmonitor", "Monitor 1 · Main monitor")]
    [InlineData("screen:00000000000000bb", "Monitor 2", "Monitor 2")]
    [InlineData("screen:00000000000000cc", "Monitor 3", "Monitor 3")]
    [InlineData("screen:00000000000000dd", "Monitor 4 · EmberDeck", "Monitor 4 · EmberDeck")]
    [InlineData("screen:00000000000000ee", "Ein Bildschirm, der nicht angeschlossen ist", "A screen that is not connected")]
    [InlineData("screen:0123456789abcdef", "Ein Bildschirm, den es hier nicht gibt", "A screen that does not exist here")]
    public void The_question_names_the_screen_of_a_screenshot_in_words(string screen, string german, string english)
    {
        var step = new JsonObject { ["type"] = "capture", ["target"] = "screenshot", ["value"] = screen };
        foreach (var device in new[] { false, true })
        {
            var rows = LaunchConfirmation.Rows(step, (kind, id) => EmberDeck.Services.Steps.StepNames.Of(kind, id, null, Screens), device);
            Assert.Equal(L("Was: Screenshot aufnehmen | Bildschirm: ", "What: Take a screenshot | Screen: ") + L(german, english), string.Join(" | ", rows.Select(r => r.Label + ": " + r.Value)));
        }
    }

    /// <summary>With one screen there is no number to tell it by; before anything is known it is the main one.</summary>
    [Fact]
    public void The_only_screen_needs_no_number()
    {
        string? Main(JsonObject state) => EmberDeck.Services.Steps.StepNames.Of("capture", "screen:main", null, state);
        Assert.Equal(L("Hauptmonitor", "Main monitor"), Main([]));
        Assert.Equal("Monitor", Main(JsonNode.Parse("""{ "capture": { "screens": [ { "monitor": "M", "place": "only", "number": 1, "key": null, "main": true, "primary": true } ], "missing": [] } }""")!.AsObject()));
    }

    /// <summary>The deck covers Windows' main screen, so "screen:main" takes the other one: the question names that one, and calls it nothing it is not.</summary>
    [Fact]
    public void The_question_names_the_screen_that_is_really_taken()
    {
        var state = JsonNode.Parse("""{ "capture": { "screens": [ { "monitor": "BIG", "place": "left", "number": 1, "key": null, "main": false, "primary": true, "deck": true }, { "monitor": "PANEL", "place": "right", "number": 2, "key": null, "main": true } ], "missing": [] } }""")!.AsObject();
        Assert.Equal("Monitor 2", EmberDeck.Services.Steps.StepNames.Of("capture", "screen:main", null, state));
    }

    /// <summary>The words are those of the cards (src/ui/src/screens/screenNames.ts).</summary>
    [Fact]
    public void Screens_are_called_as_on_the_cards()
    {
        var names = Repository.Read("src/ui/src/screens/screenNames.ts");
        Assert.Contains("`Monitor ${number}` : \"Monitor\"", Repository.Read("src/ui/src/screens/monitorName.ts"), StringComparison.Ordinal);
        Assert.Equal(("Monitor 2", "Monitor"), (ScreenNumbers.Name(2), ScreenNumbers.Name(0)));
        Assert.Contains("t(\"Hauptmonitor\")", names, StringComparison.Ordinal);
        Assert.Contains("\"Hauptmonitor\": \"Main monitor\"", Repository.Read("src/ui/src/locales/en-pccontrol.ts"), StringComparison.Ordinal);
        Assert.Contains("Loc.T(\"Hauptmonitor\", \"Main monitor\")", Repository.Read("src/EmberDeck/Services/Steps/StepNames.cs"), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("Hi", "2 Zeichen, ohne Enter", "2 characters, no Enter")]
    [InlineData("a\n", "1 Zeichen, 1-mal Enter", "1 character, Enter once")]
    [InlineData("a\nb\n", "2 Zeichen, 2-mal Enter", "2 characters, Enter 2 times")]
    public void A_device_reads_how_much_is_typed(string text, string german, string english) =>
        Assert.Equal(L(german, english), Value(LaunchConfirmation.Rows(new JsonObject { ["type"] = "text", ["target"] = text }, device: true), "Text"));

    [Fact]
    public void Ordinary_letters_of_a_text_or_a_task_are_no_warning()
    {
        // "Schöne Grüße" is a text; the same letters in a path can pretend to be another one.
        LaunchConfirmation.Row Of(string step, string label) => LaunchConfirmation.Rows(JsonNode.Parse(step)!).Single(r => r.Label == label);
        Assert.True(Of("""{"type":"text","target":"Grüße"}""", "Text") is { Exact: true, Words: true });
        Assert.True(Of("""{"type":"codex","target":"C:\\Prüf","arguments":"Prüfe die Tests"}""", L("Aufgabe", "Task")) is { Exact: true, Words: true });
        Assert.True(Of("""{"type":"codex","target":"C:\\Prüf","arguments":"Prüfe die Tests"}""", L("Ordner", "Folder")) is { Exact: true, Words: false });
        Assert.True(Of("""{"type":"app","target":"C:\\a.exe","arguments":"-ü"}""", L("Argumente", "Arguments")) is { Exact: true, Words: false });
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
        // And the question can name it by now.
        Assert.Equal("Lantern Woods", games.Title("manual:00000000000000aa"));
        Assert.Null(games.Title("manual:00000000000000ff"));
        Assert.Equal("Spiel nicht gefunden.", (await Assert.ThrowsAsync<InvalidOperationException>(() => games.RequireStartableAsync("manual:00000000000000ff"))).Message);
        // Still unconfirmed: the PC asks on its own next start.
        Assert.Throws<StartCancelledException>(() => games.ConfirmImported(
            new GameEntry("manual:00000000000000aa", "Lantern Woods", "Manuell", "C:\\Windows", "[\"C:\\\\Windows\\\\notepad.exe\"]", ""), _ => false));
    }
}
