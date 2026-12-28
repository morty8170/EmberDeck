using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>The host's own list of what came from somebody else's file (threat model T2): read from the raw file before the
/// interface gets it, asked by the runner at every start, whatever the marks in the profile say. Invented files in a temporary
/// folder; nothing starts.</summary>
public sealed class ForeignStepsTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.Foreign." + Guid.NewGuid().ToString("N"));
    public ForeignStepsTests() => Directory.CreateDirectory(_folder);
    public void Dispose() => Directory.Delete(_folder, true);
    private string Store => Path.Combine(_folder, "foreign-steps.json");
    private ForeignSteps List() => new(Store);

    private static JsonNode J(string json) => JsonNode.Parse(json)!;
    private static Step S(string json) => Step.Parse(J(json));
    private static StepEntry E(string json) => StepEntry.Parse(J(json));
    private const string Script = """{"type":"script","target":"C:\\Tools\\a.ps1"}""", Keys = """{"type":"hotkey","target":"CTRL+T"}""", Page = """{"type":"url","target":"https://example.com/"}""",
        Next = """{"type":"media","target":"next"}""";
    private static JsonNode Profile(params string[] shortcuts) => J($$"""{"version":1,"layouts":{},"shortcuts":[{{string.Join(',', shortcuts)}}]}""");
    private static string Chain(params string[] steps) => $$"""{"id":"c","label":"Demo","type":"app","target":"","steps":[{{string.Join(',', steps)}}]}""";

    /// <summary>An import that was taken over: the file was read, then the profile that holds it was saved.</summary>
    private static ForeignSteps Import(ForeignSteps list, JsonNode file, JsonNode? own = null)
    {
        list.Arrived(file, own is null ? [] : [own]);
        list.Kept(file);
        return list;
    }

    [Fact]
    public void What_a_file_brings_is_foreign_from_the_moment_it_was_read_and_after_a_restart()
    {
        var list = List();
        Assert.False(list.Contains(S(Script)));
        list.Arrived(Profile(Script, Next), []);
        // Not saved yet: a start in between asks already.
        Assert.True(list.Contains(S(Script)));
        Assert.False(File.Exists(Store));
        list.Kept(Profile(Script, Next));
        Assert.True(List().Contains(S(Script)));
        // Something else is not, and what never asks is not even kept.
        Assert.False(list.Contains(S(Keys)));
        Assert.Single(Kept());
    }
    private List<string> Kept() => [.. J(File.ReadAllText(Store))["foreign"]!.AsArray().Select(h => h!.GetValue<string>())];

    [Fact]
    public void A_dismissed_file_is_the_one_that_is_named_whichever_was_read_last()
    {
        // A second widget loaded over the first in the builder: the first one goes, though the second has been read by then.
        var list = List();
        var first = list.Arrived(Profile(Page, Next, Chain(Next, Keys)), []);
        var second = list.Arrived(Profile(Script), []);
        Assert.NotEqual(first, second);
        list.Dismiss(first);
        Assert.True(list.Contains(S(Script)));
        Assert.False(list.Contains(S(Page)));
        Assert.False(list.Contains(E(Chain(Next, Keys))));
        // Named twice, or a number nobody has: nothing else goes.
        list.Dismiss(first);
        list.Dismiss(0);
        list.Dismiss(second + 1);
        Assert.True(list.Contains(S(Script)));
        // What both hold stays with the other one.
        var third = list.Arrived(Profile(Script), []);
        list.Dismiss(third);
        Assert.True(list.Contains(S(Script)));
        list.Dismiss(second);
        Assert.False(list.Contains(S(Script)));
    }

    [Fact]
    public void What_a_file_leaves_behind_is_forgotten_once_the_profile_that_took_it_over_is_saved()
    {
        // An own export of another PC with its keys switched on: an ordinary import keeps this PC's.
        var file = J($$"""{"version":1,"shortcuts":[{{Page}}],"settings":{"hotkeys":{"enabled":true,"bindings":{"discordMute":"Ctrl+Alt+M"} } } }""");
        const string mute = """{"type":"discord","target":"mute"}""";
        var list = List();
        var number = list.Arrived(file, []);
        list.Kept(Profile(Page));
        Assert.True(list.Contains(S(mute)));
        list.Dismiss(number);
        Assert.False(list.Contains(S(mute)));
        // What was taken over is on the list; what the person builds afterwards is not.
        list.Kept(Profile(Page, mute));
        Assert.True(list.Contains(S(Page)) && List().Contains(S(Page)));
        Assert.False(list.Contains(S(mute)) || List().Contains(S(mute)));
    }

    [Fact]
    public void Half_a_character_stops_neither_the_import_nor_a_save()
    {
        // Messages and files are made whole before (JsonText); this is for what comes another way, a backup changed by hand for example.
        // Such a step never runs, so it is known by its kind and target, like everything this version cannot read.
        const string half = """{"type":"claude","target":"C:\\Projects\\demo","arguments":"abc \ud83d"}""", whole = """{"type":"claude","target":"C:\\Projects\\demo","arguments":"abc"}""";
        foreach (var odd in new[] { half, """{"type":"text","target":"abc \ud83d"}""", """{"type":"url","target":"https://example.com/x","label":"\ud83d"}""", """{"kind":"url","url":"\ude00"}""" })
        {
            var list = List();
            // In the file, beside a step everybody can read.
            list.Arrived(Profile(odd, Script), []);
            Assert.True(list.Contains(S(Script)));
            // In the person's own profile, while a file waits.
            list.Kept(Profile(odd, Script));
            Assert.True(List().Contains(S(Script)));
            list.Forget([Profile(odd, Script)]);
            Assert.True(List().Contains(S(Script)));
            File.Delete(Store);
        }
        // A later version that can read it asks.
        Assert.True(Import(List(), Profile(half)).Contains(S(whole)));
        Assert.Throws<InvalidDataException>(() => E(half));
    }

    [Fact]
    public void A_field_whose_name_nobody_can_read_makes_a_file_unclear_and_never_stops_a_save()
    {
        const string odd = """{"type":"script","target":"C:\\Tools\\b.ps1","\ud83d":1}""";
        var list = List();
        Assert.Equal(ForeignSteps.Unclear, Assert.Throws<InvalidDataException>(() => list.Arrived(Profile(Script, odd), [])).Message);
        Assert.False(list.Contains(S(Script)));
        // Such a profile says nothing about what is the person's own, and in doubt it holds everything that waits.
        list.Arrived(Profile(Script), [Profile(odd)]);
        list.Kept(Profile(odd));
        Assert.True(List().Contains(S(Script)));
    }

    [Fact]
    public void What_stands_in_the_file_as_foreign_and_as_agreed_is_foreign()
    {
        // EmberDeck never writes both; after a repair by hand or a mixed-up copy it asks once too often, not once too little.
        Import(List(), Profile(Script));
        var saved = J(File.ReadAllText(Store));
        saved["agreed"] = saved["foreign"]!.DeepClone();
        File.WriteAllText(Store, saved.ToJsonString());
        Assert.True(List().Contains(S(Script)));
    }

    public static TheoryData<string> Places =>
    [
        $$"""{"shortcuts":[{{Script}}]}""",
        $$"""{"shortcuts":[{{Chain(Next, Script)}}]}""",
        // A chain whose own target would run once its steps are gone.
        """{"shortcuts":[{"type":"script","target":"C:\\Tools\\a.ps1","steps":[{"type":"media","target":"next"}]}]}""",
        // A Windows tile with steps, which loading turns into a chain.
        $$"""{"shortcuts":[{"type":"system","target":"audio","steps":[{{Script}}]}]}""",
        """{"somewhere":{"nobody":[[{"thought":STEP}]]}}""".Replace("STEP", Script, StringComparison.Ordinal),
        $$"""{"programs":[{"exe":"editor","shortcuts":[{{Script}}]}]}""",
        // Beside what a widget only shows, which is no step but can hold one.
        $$"""{"source":{{Script}}}""",
        """{"source":{"kind":"formula","vars":{"a":STEP}}}""".Replace("STEP", Script, StringComparison.Ordinal),
    ];
    [Theory]
    [MemberData(nameof(Places))]
    public void It_is_found_wherever_it_stands(string file) => Assert.True(Import(List(), J(file)).Contains(S(Script)));

    [Theory]
    [InlineData("""{"kind":"url","url":"https://example.com/"}""", Page)]
    [InlineData("""{"kind":"ha","entity":"light.desk"}""", """{"type":"ha","target":"light.desk","value":"toggle"}""")]
    [InlineData("""{"kind":"ha","entity":"script.gate"}""", """{"type":"ha","target":"script.gate","value":"on"}""")]
    [InlineData("""{"kind":"power","action":"shutdown"}""", """{"type":"power","target":"shutdown"}""")]
    [InlineData("""{"kind":"deck","action":"discordMute"}""", """{"type":"discord","target":"mute"}""")]
    public void An_action_of_a_built_widget_is_the_step_it_runs_as(string action, string step)
    {
        foreach (var file in new[]
        {
            """{"name":"Demo","custom":{"layout":"row","blocks":[{"id":"b","type":"button","action":ACTION}]}}""",
            """{"name":"Demo","custom":{"layout":"row","blocks":[{"id":"b","type":"button","longAction":ACTION}]}}""",
            """{"settings":{"widgetTemplates":[{"id":"t","custom":{"blocks":[{"action":ACTION}]}}]}}""",
            """{"layouts":{"standard":[{"widgets":[{"kind":"clock","config":{"longPress":ACTION}}]}]}}""",
            """{"deviceLayouts":[{"pages":[{"widgets":[{"kind":"clock","config":{"longPress":ACTION}}]}]}]}""",
        })
        {
            File.Delete(Store);
            Assert.True(Import(List(), J(file.Replace("ACTION", action, StringComparison.Ordinal))).Contains(S(step)), file);
        }
    }

    [Fact]
    public void A_keyboard_shortcut_of_the_file_counts_and_a_value_that_is_only_shown_does_not()
    {
        Assert.True(Import(List(), J("""{"settings":{"hotkeys":{"enabled":true,"bindings":{"discordMute":"Ctrl+Alt+N"}}}}""")).Contains(S("""{"type":"discord","target":"mute"}""")));
        // Every profile holds the suggested keys, switched off: they do nothing, so a button of one's own never asks because of them.
        Assert.False(Import(List(), J("""{"settings":{"hotkeys":{"enabled":false,"bindings":{"discordDeafen":"Ctrl+Alt+N"}}}}""")).Contains(S("""{"type":"discord","target":"deafen"}""")));
        // A ring that shows a lamp switches nothing: neither foreign, nor a proof that switching it is the person's own.
        var shown = J("""{"layouts":{"standard":[{"widgets":[{"kind":"custom","config":{"custom":{"blocks":[{"source":{"kind":"ha","entity":"script.gate"}},{"source":{"kind":"formula","vars":{"a":{"kind":"ha","entity":"light.desk"}}}}]}}}]}]}}""");
        Assert.False(Import(List(), shown).Contains(S("""{"type":"ha","target":"script.gate","value":"on"}""")));
        Assert.True(Import(List(), J("""{"action":{"kind":"ha","entity":"script.gate"}}"""), own: shown).Contains(S("""{"type":"ha","target":"script.gate","value":"on"}""")));
        Assert.True(Import(List(), J("""{"action":{"kind":"ha","entity":"light.desk"}}"""), own: shown).Contains(S("""{"type":"ha","target":"light.desk","value":"toggle"}""")));
    }

    [Theory]
    // Order, other fields, escapes, a null, marks of any shape.
    [InlineData("""{"target":"C:\\Tools\\a.ps1","label":"x","icon":"y","type":"script","extra":{"a":1}}""", Script)]
    [InlineData("""{"\u0074ype":"\u0073cript","target":"\u0043:\\Tools\\a.ps1","arguments":null,"confirm":"x","imported":false}""", Script)]
    [InlineData("""{"type":"script","target":"C:\\Tools\\a.ps1","arguments":"  ","confirm":false}""", Script)]
    // One file, several spellings; its own folder is what counts without a start folder.
    [InlineData("""{"type":"script","target":"c:/TOOLS/./x/../a.ps1"}""", Script)]
    [InlineData("""{"type":"script","target":"C:\\Tools\\a.ps1 ","workingDirectory":"c:/tools/"}""", Script)]
    [InlineData("""{"type":"app","target":"C:\\Tools\\a.exe","arguments":"-x","workingDirectory":"C:\\Other"}""", """{"workingDirectory":"C:/Other/","arguments":"-x","target":"C:/Tools/a.exe","type":"app"}""")]
    [InlineData("""{"type":"url","target":"HTTPS://Example.com"}""", Page)]
    [InlineData("""{"type":"hotkey","target":"strg + t"}""", Keys)]
    [InlineData("""{"type":"folder","target":"\\\\Server.example\\share\\"}""", """{"type":"folder","target":"\\\\server.example\\share"}""")]
    [InlineData("""{"type":"ha","target":"light.desk","value":4e1}""", """{"type":"ha","target":"light.desk","value":40.0}""")]
    public void The_same_action_is_recognised_however_it_is_written(string file, string start) => Assert.True(Import(List(), Profile(file)).Contains(S(start)));

    [Theory]
    [InlineData(Script, """{"type":"script","target":"C:\\Tools\\b.ps1"}""")]
    [InlineData(Script, """{"type":"script","target":"C:\\Tools\\a.ps1","arguments":"-x"}""")]
    [InlineData(Script, """{"type":"script","target":"C:\\Tools\\a.ps1","workingDirectory":"C:\\Other"}""")]
    // Windows keeps these folders apart: a long s and the micro sign are other letters.
    [InlineData("""{"type":"app","target":"C:\\Tool\u017F\\a.exe"}""", """{"type":"app","target":"C:\\Tools\\a.exe"}""")]
    [InlineData("""{"type":"app","target":"C:\\\u00B5\\a.exe"}""", """{"type":"app","target":"C:\\\u03BC\\a.exe"}""")]
    [InlineData("""{"type":"text","target":"Hallo"}""", """{"type":"text","target":"hallo"}""")]
    [InlineData("""{"type":"ha","target":"light.desk","value":"on"}""", """{"type":"ha","target":"light.desk","value":"off"}""")]
    public void What_does_something_else_is_not_the_same(string file, string start) => Assert.False(Import(List(), Profile(file)).Contains(S(start)));

    [Fact]
    public void Every_kind_that_asks_is_kept_and_no_other()
    {
        foreach (var node in J(Repository.Read("tests/step-cases.json"))["valid"]!.AsArray())
        {
            File.Delete(Store);
            var step = Step.Parse(node);
            Assert.True((step.Row.FromFile == FromFile.Asks) == Import(List(), Profile(node!.ToJsonString())).Contains(step), node.ToJsonString());
        }
    }

    [Fact]
    public void A_step_this_version_cannot_read_is_remembered_for_a_later_one_that_can()
    {
        // Office files made for macros open in no version so far; were one to allow them, this one still came from a file.
        const string odd = """{"type":"file","target":"C:\\Texts\\plan.docm","value":5}""";
        Assert.Throws<InvalidDataException>(() => S(odd));
        var list = Import(List(), Profile(odd));
        var later = S("""{"type":"file","target":"C:\\Texts\\plan.pdf"}""") with { Target = "C:\\Texts\\plan.docm" };
        Assert.True(list.Contains(later));
        Assert.False(list.Contains(later with { Target = "C:\\Texts\\other.docm" }));
        // One in the person's own profile proves nothing: it can differ in what this version does not understand.
        foreach (var own in new[] { Profile(odd), Profile(Chain(Keys, odd)) })
        {
            File.Delete(Store);
            Assert.True(Import(List(), Profile(odd.Replace("}", ""","path":"C:\\Other"}""", StringComparison.Ordinal)), own).Contains(later));
        }
        File.Delete(Store);
        var chain = E(Chain(Keys, """{"type":"file","target":"C:\\Texts\\plan.pdf"}"""));
        Assert.True(Import(List(), Profile(Chain(Keys, odd)), Profile(Chain(Keys, odd))).Contains(chain with { Steps = [chain.Steps[0], later] }));
    }

    [Fact]
    public void A_yes_takes_the_steps_off_the_list_for_good()
    {
        var list = Import(List(), Profile(Chain(Script, Keys), Page));
        list.Agreed(E(Chain(Script, Next, Keys)));
        foreach (var now in new[] { list, List() })
        {
            Assert.False(now.Contains(S(Script)));
            Assert.False(now.Contains(S(Keys)));
            Assert.True(now.Contains(S(Page)));
        }
        // Also before the profile was saved: saving it does not bring it back.
        File.Delete(Store);
        list = List();
        list.Arrived(Profile(Script), []);
        list.Agreed(E(Script));
        list.Kept(Profile(Script));
        Assert.False(list.Contains(S(Script)));
    }

    [Fact]
    public void The_persons_own_never_gets_into_the_file()
    {
        List<string> Agreed() => [.. J(File.ReadAllText(Store))["agreed"]!.AsArray().Select(h => h!.GetValue<string>())];
        // A step out of a file among their own: the yes is written down for that one only, not for what stands beside it.
        var list = Import(List(), Profile(Script));
        var foreign = Kept();
        list.Agreed(E(Chain(Keys, Script, Page)));
        Assert.Empty(Kept());
        Assert.Equal(foreign, Agreed());
        foreach (var now in new[] { list, List() })
        {
            Assert.True(now.Settled(S(Script)));
            Assert.False(now.Settled(S(Keys)) || now.Settled(S(Page)) || now.Settled(E(Chain(Keys, Script, Page))));
        }
        // A combination out of a file, made of steps the person has: the combination, and none of the steps.
        File.Delete(Store);
        list = Import(List(), Profile(Chain(Keys, Page)), Profile(Keys, Page));
        foreign = Kept();
        list.Agreed(E(Chain(Keys, Page)));
        Assert.Equal(foreign, Agreed());
        Assert.False(list.Settled(S(Keys)) || list.Settled(S(Page)));
    }

    [Fact]
    public void A_cancelled_import_leaves_nothing_behind()
    {
        var list = List();
        list.Dismiss(list.Arrived(Profile(Script, Keys), []));
        Assert.False(list.Contains(S(Script)));
        // Built by the person afterwards: their own.
        list.Kept(Profile(Script));
        Assert.False(list.Contains(S(Script)));
        Assert.False(File.Exists(Store));
        // Only the import that was cancelled: a widget that waits in the builder stays foreign.
        var widget = list.Arrived(J("""{"custom":{"blocks":[{"action":{"kind":"url","url":"https://example.com/"}}]}}"""), []);
        list.Dismiss(list.Arrived(Profile(Script), []));
        Assert.True(list.Contains(S(Page)));
        Assert.False(list.Contains(S(Script)));
        // Nothing there to cancel, or after it was saved: no effect.
        list.Kept(Profile(Page));
        list.Dismiss(widget); list.Dismiss(widget);
        Assert.True(list.Contains(S(Page)));
        Assert.True(List().Contains(S(Page)));
    }

    [Fact]
    public void Only_what_the_saved_profile_holds_goes_onto_the_list()
    {
        var list = List();
        list.Arrived(Profile(Script, Keys, Page), []);
        list.Kept(Profile(Next));
        Assert.False(File.Exists(Store));
        list.Kept(Profile(Page));
        Assert.Single(Kept());
        // The rest still waits: the builder holds a draft that is saved later.
        Assert.True(list.Contains(S(Script)));
        list.Kept(Profile(Script));
        Assert.Equal(2, Kept().Count);
    }

    [Fact]
    public void What_the_person_has_already_is_not_foreign_unless_it_was()
    {
        // An own export read again.
        var own = Profile(Script, Chain(Next, Keys));
        Assert.False(Import(List(), own.DeepClone(), own).Contains(S(Script)));
        Assert.False(File.Exists(Store));
        // The same file twice: the first import put it there, not the person.
        var list = Import(List(), Profile(Script), Profile(Keys));
        Import(list, Profile(Script, Keys), Profile(Script));
        Assert.True(list.Contains(S(Script)));
        Assert.True(list.Contains(S(Keys)));
        // The list was lost in between: the mark in the profile says the same. A mark alone may be an import from before 0.36.
        foreach (var mark in new[] { "\"confirm\":true", "\"imported\":true,\"confirm\":true", "\"imported\":\"always\"" })
        {
            File.Delete(Store);
            Assert.True(Import(List(), Profile(Script), Profile(Script.TrimEnd('}') + "," + mark + "}")).Contains(S(Script)), mark);
            File.Delete(Store);
            Assert.True(Import(List(), Profile(Script), Profile(Chain(Script).TrimEnd('}') + "," + mark + "}")).Contains(S(Script)), mark);
        }
    }

    [Fact]
    public void What_stands_in_any_saved_profile_is_the_persons_own()
    {
        // Exported from one profile and read while another is shown: the one it came from never asks because of it.
        var other = Profile(Script, Chain(Next, Keys, Page));
        var list = List();
        list.Arrived(Profile(Script, Chain(Next, Keys, Page)), [Profile(), other]);
        list.Kept(Profile(Script, Chain(Next, Keys, Page)));
        Assert.False(list.Contains(S(Script)));
        Assert.False(list.Contains(E(Chain(Next, Keys, Page))));
        Assert.False(File.Exists(Store));
        // A state nobody can walk through (a field given twice, by hand) proves nothing and spoils nothing.
        list.Arrived(Profile(Page), [J("""{"a":{"b":1,"b":2}}"""), Profile(Keys)]);
        Assert.True(list.Contains(S(Page)));
    }

    [Fact]
    public void A_chain_is_known_as_a_whole()
    {
        var list = List();
        list.Arrived(Profile(Chain(Keys, Page)), [Profile(Keys, Page)]);
        list.Kept(Profile(Chain(Keys, Page)));
        foreach (var now in new[] { list, List() })
        {
            Assert.True(now.Contains(E(Chain(Keys, Page))));
            foreach (var mine in new[] { Chain(Page, Keys), Chain(Keys, Page, Next), Chain(Keys), Keys, Page }) Assert.False(now.Contains(E(mine)), mine);
        }
        // One of quiet steps only never asks, so it is not kept.
        File.Delete(Store);
        Assert.False(Import(List(), Profile(Chain(Next, Next))).Contains(E(Chain(Next, Next))));
        // With a step this version cannot read, a later one that can still knows it.
        const string odd = """{"type":"file","target":"C:\\Texts\\plan.docm"}""";
        list = List();
        list.Arrived(Profile(Chain(Keys, odd)), [Profile(Keys, odd)]);
        list.Kept(Profile(Chain(Keys, odd)));
        var later = E(Chain(Keys, """{"type":"file","target":"C:\\Texts\\plan.pdf"}"""));
        later = later with { Steps = [later.Steps[0], later.Steps[1] with { Target = "C:\\Texts\\plan.docm" }] };
        Assert.True(list.Contains(later));
    }

    [Fact]
    public void What_no_saved_profile_holds_any_more_is_forgotten()
    {
        var now = new DateTime(2026, 12, 28, 12, 0, 0, DateTimeKind.Utc);
        ForeignSteps Start() => new(Store) { Clock = () => now };
        var list = Import(Start(), Profile(Script, Chain(Keys, Page)));
        var backup = Profile(Script, Chain(Keys, Page));
        // Deleted by the person: a backup still brings it back, and so does "undo" for a day.
        list.Forget([Profile(), backup]);
        now += TimeSpan.FromHours(23);
        list.Forget([Profile()]);
        Assert.True(list.Contains(S(Script)));
        now += TimeSpan.FromHours(2);
        list.Forget([Profile(Script)]);
        Assert.True(list.Contains(S(Script)));
        Assert.False(list.Contains(S(Keys)));
        Assert.False(list.Contains(E(Chain(Keys, Page))));
        Assert.Single(Kept());
        // Built again by the person: their own. A state that cannot be walked through is passed over.
        list.Forget([J("""{"a":{"b":1,"b":2}}"""), Profile(Keys)]);
        list.Kept(Profile(Keys, Script));
        Assert.False(list.Contains(S(Keys)));
        // After a restart nothing can be undone any more, so it goes at once; what is still there stays.
        list = Start();
        list.Forget([Profile(Script)]);
        Assert.True(list.Contains(S(Script)));
        list = Start();
        list.Forget([Profile(Keys)]);
        Assert.False(list.Contains(S(Script)));
        Assert.False(List().Contains(S(Script)));
    }

    [Fact]
    public void A_step_an_older_version_could_not_read_is_not_forgotten_while_it_is_there()
    {
        const string odd = """{"type":"file","target":"C:\\Texts\\plan.pdf","value":5}""", now = """{"type":"file","target":"C:\\Texts\\plan.pdf"}""";
        Import(List(), Profile(odd));
        // Still unread, and read by a version that can.
        foreach (var there in new[] { odd, now })
        {
            List().Forget([Profile(there)]);
            Assert.Single(Kept());
            Assert.True(List().Contains(S(now)));
        }
    }

    [Fact]
    public void Thousands_of_harmless_steps_push_nothing_off_the_list()
    {
        static string Flood(int count) => string.Join(',', Enumerable.Range(0, count).Select(i => $$"""{"type":"url","target":"https://example.com/{{i}}"}"""));
        var list = Import(List(), Profile(Script, Flood(ForeignSteps.MaxInFile - 1)));
        for (var round = 1; round <= 3; round++) Import(list, Profile($$"""{"type":"hotkey","target":"CTRL+F{{round}}"}""", Flood(ForeignSteps.MaxInFile - 1).Replace("example.com/", "example.com/r" + round + "-", StringComparison.Ordinal)));
        foreach (var now in new[] { list, List() })
        {
            Assert.True(now.Contains(S(Script)));
            Assert.True(now.Contains(S("""{"type":"hotkey","target":"CTRL+F1"}""")));
            Assert.True(now.Contains(S("""{"type":"url","target":"https://example.com/7"}""")));
        }
        // More than that in one file: refused as a whole, before the interface gets it.
        Assert.Equal(ForeignSteps.TooMany, Assert.Throws<InvalidDataException>(() => list.Arrived(Profile(Keys, Flood(ForeignSteps.MaxInFile)), [])).Message);
        Assert.False(list.Contains(S(Keys)));
        // Quiet ones do not count: nobody is asked about them.
        list.Arrived(Profile([.. Enumerable.Range(0, 6000).Select(i => $$"""{"type":"timer","target":"t{{i}}","value":5}""")]), []);
    }

    [Theory]
    [InlineData("""{"shortcuts":[{"type":"media","target":"next","type":"script","target":"C:\\Tools\\a.ps1"}]}""")]
    [InlineData("""{"shortcuts":[],"\u0073hortcuts":[{"type":"script","target":"C:\\Tools\\a.ps1"}]}""")]
    [InlineData("""{"a":[{"b":{"c":1,"c":2}}]}""")]
    public void A_file_that_says_something_twice_is_refused(string file)
    {
        // The interface would take the last one, whatever the host had read.
        var list = List();
        Assert.Equal(ForeignSteps.Unclear, Assert.Throws<InvalidDataException>(() => list.Arrived(J(file), [])).Message);
        Assert.False(list.Contains(S(Script)));
    }

    [Theory]
    [InlineData("{ broken")]
    [InlineData("[]")]
    [InlineData("""{"key":"AAAA","foreign":["x"]}""")]
    [InlineData("""{"key":5,"foreign":7}""")]
    public void A_damaged_list_is_empty_and_works_again(string content)
    {
        Import(List(), Profile(Script));
        File.WriteAllText(Store, content);
        var list = List();
        Assert.False(list.Contains(S(Script)));
        // An import while it is damaged.
        Import(list, Profile(Keys));
        Assert.True(List().Contains(S(Keys)));
    }

    [Fact]
    public void A_list_that_is_busy_for_a_moment_loses_nothing()
    {
        // A virus scanner or a backup holds the file.
        Import(List(), Profile(Script, Page));
        var list = List();
        using (new FileStream(Store, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
        {
            Import(list, Profile(Keys));
            Assert.True(list.Contains(S(Keys)));
            list.Agreed(E(Page));
        }
        foreach (var later in new[] { list, List() })
        {
            Assert.True(later.Contains(S(Script)));
            Assert.True(later.Contains(S(Keys)));
            Assert.False(later.Contains(S(Page)));
        }
    }

    [Fact]
    public void What_is_kept_cannot_be_guessed_from_the_file()
    {
        // A short text could be found by trying: the fingerprint needs a key that only this Windows account can read.
        const string text = """{"type":"text","target":"483920"}""";
        Import(List(), Profile(text));
        var here = Assert.Single(Kept());
        Assert.Matches("^[0-9A-F]{64}$", here);
        var other = Path.Combine(_folder, "other.json");
        Import(new ForeignSteps(other), Profile(text));
        Assert.NotEqual(here, J(File.ReadAllText(other))["foreign"]![0]!.GetValue<string>());
        Assert.True(Convert.FromBase64String(J(File.ReadAllText(Store))["key"]!.GetValue<string>()).Length > 64);
        Assert.DoesNotContain("483920", File.ReadAllText(Store));
    }

    [Fact]
    public void Every_file_picker_is_known_and_every_file_with_actions_goes_past_the_list()
    {
        // A third way in cannot be forgotten: a new picker fails here until somebody says what its file can hold.
        var pickers = new Dictionary<string, string>
        {
            // Nothing in a theme runs; it goes the same way, so that a step hidden in one never passes for the person's own later.
            ["ImportProfile"] = "actions", ["ImportJson"] = "actions", ["ImportTheme"] = "actions",
            ["PickFile"] = "a path", ["PickIcon"] = "a picture", ["PickAsync"] = "a picture or video", ["PickGame"] = "a path", ["PickFiles"] = "pictures",
        };
        var found = new Dictionary<string, string>();
        var root = Path.Combine(Repository.Root, "src", "EmberDeck");
        foreach (var file in Directory.EnumerateFiles(root, "*.cs", SearchOption.AllDirectories).Where(f => !f.Contains("\\obj\\", StringComparison.Ordinal) && !f.Contains("\\bin\\", StringComparison.Ordinal)))
        {
            var source = File.ReadAllText(file);
            var methods = Regex.Matches(source, @"^    (?:public|private|internal)[^\r\n=;]*?\b(\w+)\([^\r\n]*\)", RegexOptions.Multiline).ToList();
            foreach (Match dialog in Regex.Matches(source, "new (?:Microsoft\\.Win32\\.)?OpenFileDialog\\b"))
            {
                var at = methods.FindLastIndex(m => m.Index < dialog.Index);
                found[methods[at].Groups[1].Value] = source[methods[at].Index..(at + 1 < methods.Count ? methods[at + 1].Index : source.Length)];
            }
        }
        Assert.Equal(pickers.Keys.Order(), found.Keys.Order());
        foreach (var (name, body) in found)
        {
            Assert.Equal(pickers[name] == "actions", body.Contains("Foreign.Arrived(", StringComparison.Ordinal));
            // Whoever hands on what stands in the file belongs to these.
            Assert.Equal(pickers[name] == "actions", Regex.IsMatch(body, @"JsonNode\.Parse|ProfileStore\.Validate"));
        }
    }

    [Fact]
    public void Every_way_a_profile_is_stored_goes_past_the_list()
    {
        var window = Repository.ReadMainWindow();
        foreach (var command in new[] { "profile.save", "profiles.create", "profiles.switch", "profiles.confirm" })
            Assert.Matches($@"\{{ ""{Regex.Escape(command)}"", args => .*(SaveProfile\(|ForSlot\()", window);
        Assert.Matches(@"private object\? SaveProfile\(JsonNode node\) \{ Foreign\.Kept\(node\);", window);
        Assert.Matches(@"private string ForSlot\(JsonNode args\)[\s\S]{0,120}Foreign\.Kept\(", window);
    }

    [Fact]
    public void The_window_connects_the_rule_at_every_place()
    {
        // Lost in a merge, each of these lines brings back what the rule ends, and nothing else would notice: own shortcuts ask on
        // every phone, an own export or a cancelled import makes own things ask, a yes never reaches the profile.
        var window = Repository.ReadMainWindow();
        void Holds(string method, string line)
        {
            var at = Regex.Match(window, @"^    private [^\r\n(=]*\b" + method + @"\(", RegexOptions.Multiline);
            Assert.True(at.Success, method);
            var end = window.IndexOf("\n    private ", at.Index + 1, StringComparison.Ordinal);
            Assert.True(window[at.Index..(end < 0 ? window.Length : end)].Contains(line, StringComparison.Ordinal), $"{method}: {line}");
        }
        Holds("RemoteHooks", "Question = entry => Steps.Question(entry),");
        Holds("ImportProfile", "return new { file = Foreign.Arrived(profile, OwnProfiles()), data = profile };");
        Holds("ImportJson", "return new { file = Foreign.Arrived(widget, OwnProfiles()), data = widget };");
        Holds("ImportTheme", "return new { file = Foreign.Arrived(theme, OwnProfiles()), data = theme };");
        foreach (var import in new[] { "ImportProfile", "ImportJson", "ImportTheme" }) Holds(import, "JsonText.Whole(File.ReadAllText(dialog.FileName))");
        Holds("OwnProfiles", "new ProfileReferences().Collect(_profile?.ToJsonString() ?? \"{}\")?.Profiles()");
        Holds("DismissImport", "Foreign.Dismiss(Arg.Int(args, \"file\", 0));");
        Holds("PruneUnused", "Foreign.Forget(saved.Profiles());");
        Holds("BuildSteps", "new StepActions(StepServices()), Foreign, LaunchConfirmation.Ask,");
        Holds("BuildSteps", "\n        runner.Agreed += yes => Emit(\"agreed\", new { id = yes.Id, steps = ");
        Holds("BuildSteps", "off = yes.Off });");
        // One list for all of them.
        Assert.Single(Regex.Matches(window, @"new ForeignSteps\("));
    }
}
