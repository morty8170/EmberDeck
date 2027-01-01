using System.Text.Json.Nodes;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>How many seconds have to be kept: the longest one anything saved can ask for, 0 when nothing does.</summary>
public sealed class CaptureNeedsTests
{
    private static string Card(string config) => $$"""{ "id": "w", "kind": "capture", "config": {{config}} }""";
    private static JsonNode Profile(string widgets = "", string more = "", string mode = "standard") =>
        JsonNode.Parse($$"""{ "version": 1, "layouts": { "{{mode}}": [ { "id": "p", "widgets": [ {{widgets}} ] } ] } {{(more.Length > 0 ? "," + more : "")}} }""")!;
    private static int Seconds(JsonNode? profile, string? hotkey = null) => CaptureNeeds.Seconds(profile, hotkey);

    [Fact]
    public void Nothing_that_saves_clips_needs_nothing()
    {
        Assert.Equal(0, Seconds(null));
        Assert.Equal(0, Seconds(Profile()));
        Assert.Equal(0, Seconds(Profile(Card("""{ "captureKeys": ["screen:main", "area"] }"""))));
        Assert.Equal(0, Seconds(Profile("""{ "id": "w", "kind": "clock", "config": { "captureKeys": ["clip:300"] } }""")));
    }

    [Theory]
    [InlineData("{}")] [InlineData("""{ "captureKeys": ["clip:600"] }""")] [InlineData("""{ "captureKeys": [] }""")] [InlineData("""{ "captureKeys": "clip:300" }""")]
    [InlineData("""{ "captureKeys": ["clip:300", "clip:300"] }""")] [InlineData("""{ "captureKeys": ["clip:300", 7] }""")]
    [InlineData("""{ "captureKeys": ["area", "clip:15", "clip:30", "clip:60", "clip:120", "clip:300", "screen:main"] }""")]
    public void A_card_as_it_comes_counts_30(string config)
    {
        Assert.Equal(["screen:main", "clip:30"], CaptureNeeds.Keys(JsonNode.Parse(config)));
        Assert.Equal(30, Seconds(Profile(Card(config))));
    }

    [Fact]
    public void A_card_without_settings_counts_too() => Assert.Equal(30, Seconds(Profile("""{ "id": "w", "kind": "capture" }""")));

    [Fact]
    public void Unknown_keys_cost_only_themselves() =>
        Assert.Equal(["clip:15", "screen:0123456789abcdef"], CaptureNeeds.Keys(JsonNode.Parse("""{ "captureKeys": ["clip:15", "window:front", "screen:0123456789abcdef", "clip:3000", "clip:15 "] }""")));

    [Fact]
    public void Every_case_both_sides_share_is_read_as_the_interface_reads_it()
    {
        // captureContract.test.ts reads the same file.
        var cases = JsonNode.Parse(Repository.Read("tests/EmberDeck.Tests/Fixtures/capture-keys.json"))!["cases"]!.AsArray();
        Assert.True(cases.Count > 15);
        Assert.All(cases, one => Assert.Equal(one!["read"]!.AsArray().Select(key => (string)key!), CaptureNeeds.Keys(one["config"])));
    }

    [Fact]
    public void The_longest_of_all_cards_wins_in_every_mode()
    {
        Assert.Equal(120, Seconds(Profile(Card("""{ "captureKeys": ["clip:15", "clip:120"] }""") + "," + Card("""{ "captureKeys": ["clip:60"] }"""))));
        Assert.Equal(300, Seconds(Profile(Card("""{ "captureKeys": ["clip:300"] }"""), mode: "gaming")));
    }

    [Theory]
    [InlineData("true", 30)] [InlineData("false", 0)] [InlineData("\"true\"", 0)] [InlineData("1", 0)] [InlineData("null", 0)]
    public void The_key_of_the_gaming_page_counts_once_it_was_used(string flag, int seconds)
    {
        var profile = Profile(more: $$""" "settings": { "pages": { "gamingQuick": true, "gamingClip": {{flag}} } } """);
        Assert.Equal(seconds, Seconds(profile));
        // Also out of a file somebody else made: with it a yes from before ends (CaptureService.ProfileChanged).
        Assert.Equal(seconds > 0, CaptureNeeds.Anywhere(profile));
    }

    [Fact]
    public void The_key_of_the_gaming_page_never_shortens_anything() =>
        Assert.Equal(120, Seconds(Profile(Card("""{ "captureKeys": ["clip:120"] }"""), """ "settings": { "pages": { "gamingClip": true } } """)));

    [Fact]
    public void A_card_placed_upright_counts_like_any_other() =>
        Assert.Equal(60, Seconds(Profile("""{ "id": "w", "kind": "capture", "portrait": { "x": 0, "y": 0, "w": 6, "h": 3 }, "config": { "captureKeys": ["clip:60"] } }""")));

    [Fact]
    public void Own_pages_of_phones_and_tablets_count_and_leftovers_do_not()
    {
        string Layouts(string mode) => $$""" "deviceLayouts": [ { "id": "d", "mode": "{{mode}}", "pages": [ { "id": "q", "widgets": [ {{Card("""{ "captureKeys": ["clip:120"] }""")}} ] } ] } ] """;
        Assert.Equal(120, Seconds(Profile(more: Layouts("custom"))));
        Assert.Equal(0, Seconds(Profile(more: Layouts("auto")))); // it shows the PC's pages, these are not in use
    }

    [Theory]
    [InlineData("""{ "longPress": { "kind": "deck", "action": "captureClip" } }""", 30)]
    [InlineData("""{ "custom": { "layout": "row", "blocks": [ { "id": "b", "type": "button", "action": { "kind": "deck", "action": "captureClip" } } ] } }""", 30)]
    [InlineData("""{ "custom": { "layout": "row", "blocks": [ { "id": "b", "type": "button", "longAction": { "kind": "deck", "action": "captureClip" } } ] } }""", 30)]
    [InlineData("""{ "longPress": { "kind": "deck", "action": "captureShot" } }""", 0)]
    [InlineData("""{ "title": "captureClip" }""", 0)]
    public void Buttons_of_other_cards_count_30(string config, int seconds) => Assert.Equal(seconds, Seconds(Profile($$"""{ "id": "w", "kind": "custom", "config": {{config}} }""")));

    [Theory]
    [InlineData("""{ "id": "s", "type": "app", "target": "", "steps": [ { "type": "wait" }, { "type": "capture", "target": "replay" } ] }""", 30)]
    [InlineData("""{ "id": "s", "type": "capture", "target": "replay" }""", 30)]
    [InlineData("""{ "id": "s", "type": "capture", "target": "screenshot" }""", 0)]
    [InlineData("""{ "id": "s", "type": "folder", "target": "replay" }""", 0)]
    // One with a length of its own needs exactly that; one that is none asks for nothing more than the usual.
    [InlineData("""{ "id": "s", "type": "capture", "target": "replay", "value": 45 }""", 45)]
    [InlineData("""{ "id": "s", "type": "capture", "target": "replay", "value": 5 }""", 5)]
    [InlineData("""{ "id": "s", "type": "capture", "target": "replay", "value": 3000 }""", 30)]
    [InlineData("""{ "id": "s", "type": "app", "target": "", "steps": [ { "type": "capture", "target": "replay", "value": 90 }, { "type": "capture", "target": "replay", "value": 200 } ] }""", 200)]
    public void A_step_that_saves_the_last_seconds_counts_30_or_its_length(string shortcut, int seconds) => Assert.Equal(seconds, Seconds(Profile(more: $"\"shortcuts\": [ {shortcut} ]")));

    /// <summary>The longest length in use decides how much is kept, also when it is one of the person's own.</summary>
    [Fact]
    public void A_length_of_ones_own_counts_like_the_fixed_ones()
    {
        Assert.Equal(45, Seconds(Profile(Card("""{ "captureKeys": ["clip:45", "clip:15"] }"""))));
        Assert.Equal(299, Seconds(Profile(Card("""{ "captureKeys": ["clip:120", "clip:299"] }"""))));
        Assert.Equal(5, Seconds(Profile(Card("""{ "captureKeys": ["clip:5"] }"""))));
    }

    [Fact]
    public void The_keyboard_shortcut_counts_with_its_own_length()
    {
        Assert.Equal(45, CaptureNeeds.Seconds(Profile(), "Ctrl+Alt+F10", 45));
        Assert.Equal(60, CaptureNeeds.Seconds(Profile(Card("""{ "captureKeys": ["clip:60"] }""")), "Ctrl+Alt+F10", 45));
        Assert.Equal(0, CaptureNeeds.Seconds(Profile(), null, 45)); // a length without a key needs nothing
    }

    [Fact]
    public void The_keyboard_shortcut_counts_30_and_a_longer_key_more()
    {
        Assert.Equal(30, Seconds(Profile(), "Ctrl+Alt+F10"));
        Assert.Equal(30, Seconds(null, "Ctrl+Alt+F10"));
        Assert.Equal(0, Seconds(Profile(), ""));
        Assert.Equal(60, Seconds(Profile(Card("""{ "captureKeys": ["clip:60"] }""")), "Ctrl+Alt+F10"));
        // A shorter key alone does not lower what the shortcut saves.
        Assert.Equal(30, Seconds(Profile(Card("""{ "captureKeys": ["clip:15"] }""")), "Ctrl+Alt+F10"));
        Assert.Equal(15, Seconds(Profile(Card("""{ "captureKeys": ["clip:15"] }"""))));
    }

    [Theory]
    [InlineData("[]")] [InlineData("7")] [InlineData("""{ "layouts": [] }""")] [InlineData("""{ "layouts": { "standard": { "widgets": 1 } } }""")]
    [InlineData("""{ "layouts": { "standard": [ null, 3, { "widgets": [ null, "x", { "kind": 5 }, { "kind": "clock", "config": [1] } ] } ] }, "deviceLayouts": 3, "shortcuts": { "a": 1 } }""")]
    public void A_profile_in_an_odd_shape_needs_nothing_and_breaks_nothing(string json) => Assert.Equal(0, Seconds(JsonNode.Parse(json)));

    [Theory]
    [InlineData("screen:main", true)] [InlineData("screen:0123456789abcdef", true)] [InlineData("area", true)] [InlineData("clip:15", true)] [InlineData("clip:300", true)] [InlineData("clip:5", true)] [InlineData("clip:45", true)] [InlineData("clip:299", true)]
    [InlineData("screen:0123456789ABCDEF", false)] [InlineData("screen:0123456789abcde", false)] [InlineData("clip:4", false)] [InlineData("clip:301", false)] [InlineData("clip:045", false)] [InlineData("clip:1000", false)] [InlineData("clip:45.5", false)] [InlineData("area\n", false)] [InlineData(" area", false)] [InlineData("", false)] [InlineData(null, false)]
    public void The_same_keys_are_known_as_in_the_interface(string? key, bool known) => Assert.Equal(known, CaptureNeeds.IsKey(key));
}
