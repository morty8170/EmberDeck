using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>Somebody said yes to the last seconds once and nothing of theirs saves clips any more. Then a file of somebody else brings
/// a key for them: nothing is kept by that, and the next tap asks the question again. Every file with actions goes past
/// <see cref="ForeignSteps.Arrived"/> (ForeignStepsTests counts the file dialogs) and every change past the saving of the profile, so the
/// two together see each kind of import. Here with the order the interface keeps: read, taken over and saved, done.</summary>
public sealed class CaptureImportTests : IAsyncLifetime
{
    private static readonly MonitorInfo Screen = new(@"\\?\DISPLAY#AAA1111#1#{x}", @"\\.\DISPLAY1", true, 0, 0, 2560, 1440);
    private readonly CaptureFolders _folders = new();
    private readonly FakeEngine _engine = new();
    private readonly CaptureConfig _config;
    private readonly CaptureService _service;
    private readonly ForeignSteps _foreign;

    public CaptureImportTests()
    {
        _config = new CaptureConfig(Path.Combine(_folders.Data, "capture.json"));
        var (shell, world) = (new FakeShell(), new CaptureWorld(() => SessionPresence.Unlocked, false, () => null, () => false, 32L << 30));
        world.Screens([Screen]);
        _service = new(_engine, _config, new CaptureFiles(_ => 1L << 40, _ => _folders.Pictures, () => []), new CaptureLibrary(shell, _folders.Data, _ => true), shell, world, new FakeClock());
        _foreign = new ForeignSteps(Path.Combine(_folders.Data, "foreign-steps.json"));
    }
    public Task InitializeAsync() => Task.CompletedTask;
    public async Task DisposeAsync() { await _service.DisposeAsync(); _folders.Dispose(); }

    private const string Card = """{ "id": "c", "kind": "capture", "config": {} }""";
    private const string Button = """{ "id": "b", "type": "button", "action": { "kind": "deck", "action": "captureClip" } }""";
    private const string Shortcut = """{ "id": "s", "label": "Moment", "type": "app", "target": "", "steps": [ { "type": "wait", "target": "time", "value": 1 }, { "type": "capture", "target": "replay" } ] }""";
    private static string Widget(string block) => $$"""{ "id": "w", "kind": "custom", "config": { "custom": { "layout": "row", "columns": 1, "blocks": [ {{block}} ] } } }""";
    private static string Profile(string widgets = "", string shortcuts = "", string more = "") =>
        $$"""{ "version": 1, "layouts": { "standard": [ { "id": "p", "widgets": [ {{widgets}} ] } ] }, "shortcuts": [ {{shortcuts}} ], "settings": {} {{(more.Length > 0 ? "," + more : "")}} }""";

    /// <summary>As the window saves a profile (MainWindow.Commands.cs SaveProfile; the wiring test below).</summary>
    private void Save(string profile)
    {
        var node = JsonNode.Parse(profile)!;
        _foreign.Kept(node);
        Assert.True(_service.ProfileChanged(node, _foreign.BringsClips));
    }
    private void Import(string file, string taken)
    {
        var number = _foreign.Arrived(JsonNode.Parse(file)!, []);
        Save(taken);
        _foreign.Dismiss(number);
    }
    private (CaptureMode Mode, bool Asked, int Started) Now => (_config.Current.Mode, _config.Current.Asked, _engine.Replays.Count);
    private static async Task Until(Func<bool> done) { for (var i = 0; i < 500 && !done(); i++) await Task.Delay(10); Assert.True(done()); }
    /// <summary>A yes from before, and nothing on the deck that saves clips any more.</summary>
    private void LeftOn() { Save(Profile()); _service.SetMode(CaptureMode.Always); Assert.Equal((CaptureMode.Always, true, 0), Now); }

    public static TheoryData<string, string, string> Imports => new()
    {
        { "a profile with a capture card", Profile(Card), Profile(Card) },
        { "a profile whose button saves the last seconds", Profile(Widget(Button)), Profile(Widget(Button)) },
        { "a profile with a shortcut that does", Profile(shortcuts: Shortcut), Profile(shortcuts: Shortcut) },
        { "a profile with a card on the page of a phone", Profile(more: $$""" "deviceLayouts": [ { "id": "d", "mode": "custom", "pages": [ { "id": "q", "widgets": [ {{Card}} ] } ] } ]"""), Profile(more: $$""" "deviceLayouts": [ { "id": "d", "mode": "custom", "pages": [ { "id": "q", "widgets": [ {{Card}} ] } ] } ]""") },
        // Not in use yet: one tap later it would be, and the file is long forgotten by then.
        { "a profile with it on a page nobody shows yet", Profile(more: $$""" "deviceLayouts": [ { "id": "d", "mode": "auto", "pages": [ { "id": "q", "widgets": [ {{Card}} ] } ] } ]"""), Profile(more: $$""" "deviceLayouts": [ { "id": "d", "mode": "auto", "pages": [ { "id": "q", "widgets": [ {{Card}} ] } ] } ]""") },
        { "a widget file placed on a page", $$"""{ "name": "Moment", "custom": { "blocks": [ {{Button}} ] } }""", Profile(Widget(Button)) },
        { "a widget file with a shortcut of its own", $$"""{ "name": "Moment", "custom": { "blocks": [ { "id": "b", "type": "button", "action": { "kind": "shortcut", "id": "s" } } ] }, "shortcuts": [ {{Shortcut}} ] }""", Profile(Widget("""{ "id": "b", "type": "button", "action": { "kind": "shortcut", "id": "s2" } }"""), Shortcut.Replace("\"s\"", "\"s2\"")) },
        { "a widget file kept as a template", $$"""{ "name": "Moment", "custom": { "blocks": [ {{Button}} ] } }""", Profile().Replace("\"settings\": {}", $$""" "settings": { "widgetTemplates": [ { "id": "t", "custom": { "blocks": [ {{Button}} ] } } ] }""") },
    };

    [Theory]
    [MemberData(nameof(Imports))]
    public async Task Nothing_out_of_a_file_starts_clips_that_were_left_on(string kind, string file, string taken)
    {
        LeftOn();
        Import(file, taken);
        Assert.Equal((kind, (CaptureMode.Off, false, 0)), (kind, Now));
        // The next key asks once more, with how it was chosen last.
        Assert.Equal((false, "off"), ((bool)_service.State()["replay"]!["asked"]!, (string?)_service.State()["replay"]!["state"]));
        Assert.Equal(CaptureMode.Always, _config.Current.LastMode);
        // A template or a page put to use later still starts nothing.
        Save(Profile(Card));
        Assert.Empty(_engine.Replays);
        // It stands in the file, so it holds after a restart.
        Assert.Equal((CaptureMode.Off, false), (new CaptureConfig(Path.Combine(_folders.Data, "capture.json")).Current.Mode, new CaptureConfig(Path.Combine(_folders.Data, "capture.json")).Current.Asked));
        // The person's yes.
        _service.SetMode(CaptureMode.Games);
        _service.SetMode(CaptureMode.Always);
        await Until(() => _engine.Replays.Count == 1);
    }

    [Fact]
    public async Task Clips_in_use_before_an_import_stay_on()
    {
        Save(Profile(Card));
        _service.SetMode(CaptureMode.Always);
        await Until(() => _engine.Replays.Count == 1);
        foreach (var (file, taken) in Imports.Select(row => ((string)row[1], (string)row[2])))
        {
            Import(file, taken);
            Assert.Equal((CaptureMode.Always, true), (_config.Current.Mode, _config.Current.Asked));
            Save(Profile(Card));
        }
        // The keyboard shortcut of this PC is a key of the person's own as well.
        Save(Profile());
        _config.Update(c => c with { Hotkeys = new CaptureHotkeys(null, "CTRL+ALT+F10") });
        _service.ProfileChanged(JsonNode.Parse(Profile()));
        Import(Profile(Card), Profile(Card));
        Assert.Equal((CaptureMode.Always, true), (_config.Current.Mode, _config.Current.Asked));
    }

    [Fact]
    public async Task A_file_without_clips_or_one_that_was_cancelled_changes_nothing()
    {
        LeftOn();
        Import("""{ "name": "Dunkel", "values": { "accent": "#123456" } }""", Profile());
        Import(Profile(Widget("""{ "id": "b", "type": "button", "action": { "kind": "deck", "action": "captureShot" } }""")), Profile());
        var cancelled = _foreign.Arrived(JsonNode.Parse(Profile(Card))!, []);
        Assert.True(_foreign.BringsClips);
        Save(Profile());
        _foreign.Dismiss(cancelled);
        Assert.False(_foreign.BringsClips);
        Assert.Equal((CaptureMode.Always, true, 0), Now);
        // The person's own new card starts them as they said.
        Save(Profile(Card));
        await Until(() => _engine.Replays.Count == 1);
    }

    /// <summary>Two files at the same time: a second widget is loaded over the first in the builder.</summary>
    [Fact]
    public void Each_file_counts_until_the_interface_is_done_with_it()
    {
        LeftOn();
        var first = _foreign.Arrived(JsonNode.Parse(Profile(Card))!, []);
        var second = _foreign.Arrived(JsonNode.Parse("""{ "name": "Uhr", "custom": { "blocks": [] } }""")!, []);
        _foreign.Dismiss(second);
        Assert.True(_foreign.BringsClips);
        _foreign.Dismiss(first);
        Assert.False(_foreign.BringsClips);
    }

    /// <summary>"This person has used the key of the Gaming page" is true of the one who made the file, not of the one who takes it: the
    /// PC takes it out before the interface gets the file, and the interface leaves it out as well (profileShare.ts).</summary>
    [Theory]
    [InlineData(""" "gamingClip": true """, "{}")]
    [InlineData(""" "gamingQuick": false, "gamingClip": true """, """{"gamingQuick":false}""")]
    [InlineData(""" "gamingClip": "yes" """, "{}")]
    public async Task A_file_never_says_that_the_key_of_the_gaming_page_was_used(string pages, string left)
    {
        var file = JsonNode.Parse(Profile().Replace("\"settings\": {}", $$""" "settings": { "pages": { {{pages}} } } """))!;
        CaptureNeeds.WithoutPageKey(file);
        Assert.Equal(left, file["settings"]!["pages"]!.ToJsonString());
        Assert.False(CaptureNeeds.Anywhere(file));
        // Clips are on here and in use by nothing: they stay as the person left them, and nothing starts.
        LeftOn();
        Import(file.ToJsonString(), file.ToJsonString());
        Assert.Equal((CaptureMode.Always, true, 0), Now);
        // The person's own first tap on that key starts them.
        Save(Profile().Replace("\"settings\": {}", """ "settings": { "pages": { "gamingClip": true } } """));
        await Until(() => _engine.Replays.Count == 1);
    }

    [Theory]
    [InlineData("""{ "version": 1 }""")]
    [InlineData("""{ "version": 1, "settings": 5 }""")]
    [InlineData("""{ "version": 1, "settings": { "pages": [ true ] } }""")]
    [InlineData("""{ "version": 1, "settings": { "pages": {}, "pages": { "gamingClip": true } } }""")]
    public void A_file_in_an_odd_shape_is_left_to_the_checks_after_it(string file)
    {
        var node = JsonNode.Parse(file)!;
        CaptureNeeds.WithoutPageKey(node);
        Assert.Equal(JsonNode.Parse(file)!.ToJsonString(), node.ToJsonString());
    }

    /// <summary>Lost in a merge, nothing else would notice.</summary>
    [Fact]
    public void The_window_takes_it_out_of_every_profile_file()
    {
        var window = Repository.ReadMainWindow();
        var at = window.IndexOf("private object? ImportProfile()", StringComparison.Ordinal);
        var import = window[at..window.IndexOf("data = profile }", at, StringComparison.Ordinal)];
        Assert.Contains("CaptureNeeds.WithoutPageKey(profile);", import, StringComparison.Ordinal);
    }

    /// <summary>Lost in a merge, nothing else would notice.</summary>
    [Fact]
    public void The_window_tells_captures_of_a_file_with_every_profile_it_saves()
    {
        var window = Repository.ReadMainWindow();
        var at = window.IndexOf("private object? SaveProfile(JsonNode node)", StringComparison.Ordinal);
        var save = window[at..window.IndexOf("return true; }", at, StringComparison.Ordinal)];
        Assert.Contains("_capture.ProfileChanged(_profile, Foreign.BringsClips)", save, StringComparison.Ordinal);
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(save, @"_capture\.ProfileChanged\("));
    }
}