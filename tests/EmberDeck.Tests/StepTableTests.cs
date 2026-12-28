using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>The one table of what a shortcut can do, and how an entry is read. The interface reads the same
/// cases (tests/step-cases.json, actions/stepCheck.test.ts). Nothing here starts or switches anything.</summary>
public sealed class StepTableTests
{
    private static readonly JsonObject Cases = JsonNode.Parse(Repository.Read("tests/step-cases.json"))!.AsObject();
    public static TheoryData<string> Valid => [.. Cases["valid"]!.AsArray().Select(c => c!.ToJsonString())];
    public static TheoryData<string> Invalid => [.. Cases["invalid"]!.AsArray().Select(c => c!.ToJsonString())];
    private static JsonObject J(string json) => JsonNode.Parse(json)!.AsObject();
    private static JsonObject Chain(params string[] steps) => new() { ["id"] = "s", ["label"] = "Demo", ["type"] = "app", ["target"] = "", ["steps"] = new JsonArray([.. steps.Select(s => JsonNode.Parse(s))]) };

    [Theory]
    [MemberData(nameof(Valid))]
    public void A_complete_step_is_read_and_written_back_unchanged(string json)
    {
        var step = Step.Parse(J(json));
        Assert.True(JsonNode.DeepEquals(J(json), step.Json()), step.Json().ToJsonString());
        Assert.NotNull(step.Row);
    }

    [Fact]
    public void A_field_that_is_null_counts_as_missing()
    {
        foreach (var node in Cases["missingAsNull"]!.AsArray())
        {
            var without = J(node!.ToJsonString());
            foreach (var field in without.Where(f => f.Value is null).Select(f => f.Key).ToList()) without.Remove(field);
            Assert.True(JsonNode.DeepEquals(without, Step.Parse(node).Json()), node.ToJsonString());
        }
    }

    [Theory]
    [MemberData(nameof(Invalid))]
    public void Anything_else_is_refused_before_it_can_run(string json) => Assert.Throws<InvalidDataException>(() => Step.Parse(J(json)));

    [Fact]
    public void Every_kind_has_a_case_and_no_row_stands_twice()
    {
        var kinds = Cases["valid"]!.AsArray().Select(c => c!["type"]!.GetValue<string>()).ToHashSet();
        Assert.Equal(StepTable.Rows.Select(r => r.Kind).Where(k => k != "system").Distinct().Order(), kinds.Order());
        Assert.Equal(StepTable.Rows.Count, StepTable.Rows.Select(r => (r.Kind, r.Target)).Distinct().Count());
        Assert.All(StepTable.Rows, r => Assert.False(string.IsNullOrWhiteSpace(r.German) || string.IsNullOrWhiteSpace(r.English)));
        // The PC actions, the views and the music keys are the ones the commands behind them know.
        Assert.Equal(PowerService.Actions.Order(), StepTable.Rows.Where(r => r.Kind == "power").Select(r => r.Target!).Order());
    }

    [Fact]
    public void What_a_stranger_could_do_harm_with_asks_when_it_came_from_a_file_and_nothing_else()
    {
        // Decided row by row: what starts or opens something, presses keys, records, reaches the home, another service or an AI
        // plan, uses up data, or ends the session.
        static string[] Rows(FromFile what) => [.. StepTable.Rows.Where(r => r.FromFile == what).Select(r => r.Target is null || StepTable.Rows.All(o => o.Kind != r.Kind || o.FromFile == what) ? r.Kind : r.Kind + ":" + r.Target).Distinct().Order(StringComparer.Ordinal)];
        Assert.Equal(["app", "capture", "claude", "codex", "discord", "file", "folder", "game", "ha", "hotkey", "package", "power:hibernate", "power:logoff", "power:restart", "power:shutdown", "power:sleep", "script", "speedtest", "spotify", "text", "url"], Rows(FromFile.Asks));
        Assert.Equal(["audio", "audiodevice", "brightness", "dnd", "emberdeck", "focus", "hdr", "media", "mic", "oled", "power:displayoff", "power:lock", "powerplan", "settings", "sleeptimer", "system", "theme", "timer", "tool", "view", "volume", "wait"], Rows(FromFile.Quiet));
    }

    [Theory]
    [InlineData("{}", false, false)]
    [InlineData("""{"confirm":null,"imported":null}""", false, false)]
    [InlineData("""{"confirm":false,"imported":false}""", false, false)]
    [InlineData("""{"confirm":true}""", true, false)]
    [InlineData("""{"confirm":true,"imported":true}""", false, true)]
    [InlineData("""{"imported":true}""", false, true)]
    [InlineData("""{"confirm":true,"imported":"always"}""", true, true)]
    [InlineData("""{"confirm":true,"imported":"other"}""", false, true)]
    public void The_marks_say_every_time_or_came_from_a_file(string json, bool everyTime, bool imported)
    {
        var mark = StepMark.Read(J(json));
        Assert.Equal((everyTime, imported), (mark.EveryTime, mark.Imported));
        var again = new JsonObject();
        mark.Write(again);
        Assert.Equal(mark, StepMark.Read(again));
        // An older version knows "confirm" only: whatever may ask here asks there.
        Assert.Equal(everyTime || imported, again["confirm"] is not null);
    }

    [Fact]
    public void A_mark_that_is_no_mark_is_refused_and_every_step_can_carry_one()
    {
        Assert.Throws<InvalidDataException>(() => StepMark.Read(J("""{"confirm":"yes"}""")));
        const string next = """{"type":"media","target":"next"}""";
        Assert.True(StepEntry.Parse(Chain(next, """{"type":"media","target":"next","confirm":true}""")).EveryTime);
        Assert.False(StepEntry.Parse(Chain(next, """{"type":"media","target":"next","imported":true}""")).EveryTime);
        // A Windows tile with steps only comes from a file or an old editor (threat model T2).
        var odd = Chain(next); odd["type"] = "system"; odd["target"] = "audio";
        Assert.True(StepEntry.Parse(odd).EveryTime);
    }

    [Fact]
    public void An_action_of_a_built_widget_is_the_same_step_on_both_sides()
    {
        foreach (var pair in Cases["actions"]!.AsArray())
        {
            var step = WidgetAction.AsStep(pair!["action"]!.AsObject());
            Assert.True(JsonNode.DeepEquals(pair["step"], step), pair.ToJsonString() + " gave " + step?.ToJsonString());
            if (step != null) Step.Parse(step);
        }
        Assert.Equal(WidgetAction.Deck.Keys.Order(StringComparer.Ordinal), Cases["actions"]!.AsArray().Where(p => p!["action"]!["kind"]!.GetValue<string>() == "deck").Select(p => p!["action"]!["action"]!.GetValue<string>()).Order(StringComparer.Ordinal));
        Assert.Null(WidgetAction.AsStep(J("""{"kind":"deck","action":"toString"}""")));
        Assert.Null(WidgetAction.AsStep(J("""{"kind":"url"}""")));
    }
    [Fact]
    public void An_entry_is_read_as_a_whole_or_not_at_all()
    {
        static string Refused(JsonObject entry) => Assert.Throws<InvalidDataException>(() => StepEntry.Parse(entry)).Message;
        const string wait = """{"type":"wait","target":"time","value":30}""", quiet = """{"type":"media","target":"next"}""";
        Assert.Equal("Aktionsketten benötigen 1 bis 12 Schritte.", Refused(Chain()));
        Assert.Equal("Aktionsketten benötigen 1 bis 12 Schritte.", Refused(Chain([.. Enumerable.Repeat(quiet, 13)])));
        Assert.Equal("Verschachtelte Aktionsketten sind nicht erlaubt.", Refused(Chain(quiet, """{"type":"media","target":"next","steps":[]}""")));
        Assert.Equal("Unbekannter Aktionstyp.", Refused(Chain(quiet, """{"type":"teleport","target":"x"}""")));
        // Waiting: at most a minute in all, below the 90 seconds the interface waits for an answer.
        Assert.Equal(2, StepEntry.Parse(Chain(wait, wait)).Steps.Count);
        Assert.Equal("Alle Pausen zusammen dürfen höchstens 60 Sekunden dauern.", Refused(Chain(wait, wait, """{"type":"wait","target":"time","value":0.5}""")));
        // PC actions end the run: only as the last step.
        Assert.Equal(2, StepEntry.Parse(Chain(quiet, """{"type":"power","target":"lock"}""")).Steps.Count);
        Assert.Equal("Eine PC-Aktion geht nur als letzter Schritt.", Refused(Chain("""{"type":"power","target":"lock"}""", quiet)));
        // "wait" alone does nothing.
        Assert.Throws<InvalidDataException>(() => StepEntry.Parse(J(wait)));
        // A chain's own kind and target count for nothing.
        Assert.True(StepEntry.Parse(Chain(quiet)).Chain);
        Assert.Single(StepEntry.Parse(J("""{"steps":[{"type":"url","target":"https://example.com/"}]}""")).Steps);
        Assert.False(StepEntry.Parse(J(quiet)).Chain);
    }

    [Fact]
    public void Every_text_of_the_table_that_the_interface_shows_has_its_english()
    {
        var english = Repository.Read("src/ui/src/locales/en-host.ts");
        foreach (var text in new[] { StepTable.Incomplete, StepTable.WaitTooLong, StepTable.PowerLast, StepTable.NotThereYet, StepRunner.Busy, StepRunner.Changed, ForeignSteps.TooMany, ForeignSteps.Unclear })
            Assert.Contains("\"" + text + "\":", english);
        Assert.Contains("\"Schritt {n} („{name}“): {reason}\":", english);
    }

    [Fact]
    public void The_ready_made_key_combinations_of_the_interface_are_real_ones()
    {
        var keys = System.Text.RegularExpressions.Regex.Matches(Repository.Read("src/ui/src/actions/catalogue.ts"), "keys: \"([^\"]+)\"").Select(m => m.Groups[1].Value).ToList();
        Assert.True(keys.Count >= 15);
        Assert.All(keys, k => Assert.NotEmpty(LauncherService.KeySequence(k)));
    }
}
