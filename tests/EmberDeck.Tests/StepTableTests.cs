using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>The one table of what a shortcut can do, how an entry is read, and when it asks. The interface reads the same
/// cases (tests/step-cases.json, actions/stepCheck.test.ts). Nothing here starts or switches anything.</summary>
public sealed class StepTableTests
{
    private static readonly JsonObject Cases = JsonNode.Parse(Repository.Read("tests/step-cases.json"))!.AsObject();
    public static TheoryData<string> Valid => [.. Cases["valid"]!.AsArray().Select(c => c!.ToJsonString())];
    public static TheoryData<string> Invalid => [.. Cases["invalid"]!.AsArray().Select(c => c!.ToJsonString())];
    private static JsonObject J(string json) => JsonNode.Parse(json)!.AsObject();
    private static JsonObject Chain(params string[] steps) => new() { ["id"] = "s", ["label"] = "Demo", ["type"] = "app", ["target"] = "", ["steps"] = new JsonArray([.. steps.Select(s => JsonNode.Parse(s))]) };
    private static StepAsk Asks(string json) => StepEntry.Parse(J(json)).Asks;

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
    public void Ending_the_windows_session_is_the_only_thing_that_always_asks_by_itself()
    {
        Assert.Equal(["hibernate", "logoff", "restart", "shutdown", "sleep"], StepTable.Rows.Where(r => r.Asks == StepAsk.Always).Select(r => r.Target!).Order());
        Assert.Equal(["claude", "codex", "file", "hotkey", "script", "text"], StepTable.Rows.Where(r => r.Asks == StepAsk.Once).Select(r => r.Kind).Distinct().Order());
    }

    [Theory]
    [InlineData("""{"type":"app","target":"C:\\Tools\\tool.exe"}""", StepAsk.Never)]
    [InlineData("""{"type":"app","target":"C:\\Tools\\tool.exe","workingDirectory":"C:\\Tools\\"}""", StepAsk.Never)]
    [InlineData("""{"type":"app","target":"C:\\Tools\\tool.exe","arguments":" "}""", StepAsk.Never)]
    [InlineData("""{"type":"app","target":"C:\\Tools\\tool.exe","arguments":"-c x"}""", StepAsk.Once)]
    [InlineData("""{"type":"app","target":"C:\\Tools\\tool.exe","workingDirectory":"C:\\Other"}""", StepAsk.Once)]
    [InlineData("""{"type":"app","target":"C:\\Tools\\tool.exe","confirm":true}""", StepAsk.Always)]
    [InlineData("""{"type":"folder","target":"C:\\Texts"}""", StepAsk.Never)]
    [InlineData("""{"type":"folder","target":"\\\\server.example\\share"}""", StepAsk.Once)]
    [InlineData("""{"type":"folder","target":"/\\server.example\\share"}""", StepAsk.Once)]
    [InlineData("""{"type":"script","target":"C:\\Tools\\a.ps1"}""", StepAsk.Once)]
    [InlineData("""{"type":"hotkey","target":"CTRL+T"}""", StepAsk.Once)]
    [InlineData("""{"type":"ha","target":"light.desk","value":"on"}""", StepAsk.Never)]
    [InlineData("""{"type":"ha","target":"script.evening","value":"on"}""", StepAsk.Once)]
    [InlineData("""{"type":"power","target":"lock"}""", StepAsk.Never)]
    [InlineData("""{"type":"power","target":"shutdown"}""", StepAsk.Always)]
    [InlineData("""{"type":"system","target":"audio"}""", StepAsk.Never)]
    public void A_step_asks_by_what_it_can_do(string json, StepAsk expected) => Assert.Equal(expected, Asks(json));

    [Fact]
    public void Several_steps_ask_as_the_riskiest_of_them()
    {
        const string quiet = """{"type":"media","target":"next"}""", keys = """{"type":"hotkey","target":"CTRL+T"}""", off = """{"type":"power","target":"shutdown"}""";
        Assert.Equal(StepAsk.Never, StepEntry.Parse(Chain(quiet, quiet)).Asks);
        Assert.Equal(StepAsk.Once, StepEntry.Parse(Chain(quiet, keys)).Asks);
        Assert.Equal(StepAsk.Always, StepEntry.Parse(Chain(keys, off)).Asks);
        // Marked as a whole or in one step: an imported entry asks every time, whatever it does.
        var marked = Chain(quiet); marked["confirm"] = true;
        Assert.Equal(StepAsk.Always, StepEntry.Parse(marked).Asks);
        Assert.Equal(StepAsk.Always, StepEntry.Parse(Chain("""{"type":"media","target":"next","confirm":true}""")).Asks);
        // A Windows tile with steps only comes from a file (threat model T2).
        var odd = Chain(quiet); odd["type"] = "system"; odd["target"] = "audio";
        Assert.Equal(StepAsk.Always, StepEntry.Parse(odd).Asks);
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
        foreach (var text in new[] { StepTable.Incomplete, StepTable.WaitTooLong, StepTable.PowerLast, StepTable.NotThereYet, StepRunner.Busy, StepRunner.Changed })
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
