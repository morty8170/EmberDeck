using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>When a shortcut asks (the owner's rule, 2026-12-28): the person's own never, unless they switched it on; what came
/// from somebody else's file once, as soon as one of two layers says so: the mark in the profile, or the host's own list. The
/// real runner, list and question rows; the steps, the question and the clock are fakes, so nothing starts.</summary>
public sealed class StepAskTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.Ask." + Guid.NewGuid().ToString("N"));
    private ForeignSteps _foreign = null!;
    private StepRunner _runner = null!;
    /// <summary>A script file that is there, and the step that starts it.</summary>
    private readonly string _script, Script;
    public StepAskTests()
    {
        Directory.CreateDirectory(_folder);
        _script = Path.Combine(_folder, "demo.cmd");
        File.WriteAllText(_script, "rem");
        Script = new JsonObject { ["type"] = "script", ["target"] = _script }.ToJsonString();
        Fresh();
    }
    /// <summary>A host whose list knows nothing.</summary>
    private void Fresh()
    {
        File.Delete(Path.Combine(_folder, "foreign-steps.json"));
        _foreign = new ForeignSteps(Path.Combine(_folder, "foreign-steps.json"));
        _runner = new StepRunner(_fake, _foreign, (title, rows, why) => { _asked.Add((title, rows, why)); _whileAsking?.Invoke(); return _answer; }, () => false, (_, _) => Task.CompletedTask);
        _runner.Agreed += _agreed.Add;
    }
    public void Dispose() => Directory.Delete(_folder, true);

    private sealed class Fake : IStepActions
    {
        public readonly List<string> Ran = [];
        public Action? During;
        public Task CheckAsync(Step step, StepOrigin origin) => Task.CompletedTask;
        public Task<IReadOnlyList<string>> RunAsync(Step step, StepOrigin origin, CancellationToken cancel, Action? still = null) { During?.Invoke(); Ran.Add(step.Target); return Task.FromResult<IReadOnlyList<string>>([]); }
        public string? NameOf(string kind, string target) => null;
    }
    private readonly Fake _fake = new();
    private readonly List<(string Title, IReadOnlyList<LaunchConfirmation.Row> Rows, StepQuestion Why)> _asked = [];
    private readonly List<StepAgreement> _agreed = [];
    private StepAnswer _answer = new(true);
    private Action? _whileAsking;

    private static JsonObject J(string json) => JsonNode.Parse(json)!.AsObject();
    private const string Next = """{"type":"media","target":"next"}""", Keys = """{"type":"hotkey","target":"CTRL+T"}""";
    private static JsonObject Chain(params string[] steps) => new() { ["id"] = "s1", ["label"] = "Demo", ["type"] = "app", ["target"] = "", ["steps"] = new JsonArray([.. steps.Select(s => JsonNode.Parse(s))]) };
    private static JsonObject Marked(JsonObject entry, JsonNode? imported = null)
    {
        entry["confirm"] = true;
        if (imported != null) entry["imported"] = imported;
        return entry;
    }
    private static JsonObject Profile(params JsonObject[] entries) => new() { ["shortcuts"] = new JsonArray([.. entries.Select(e => e.DeepClone())]) };
    private void FromFile(params JsonObject[] entries) => FromFileBeside(new(), entries);
    /// <summary>An import that was taken over, beside what the person has already.</summary>
    private void FromFileBeside(JsonObject own, params JsonObject[] entries)
    {
        _foreign.Arrived(Profile(entries), [own]);
        _foreign.Kept(Profile(entries));
    }
    /// <summary>A tap: how often it asked, and whether it ran.</summary>
    private async Task<(int Asked, bool Ran)> Tap(JsonObject entry)
    {
        var (asked, ran) = (_asked.Count, _fake.Ran.Count);
        try { (await _runner.RunAsync(entry, StepOrigin.Panel)).ThrowIfFailed(); } catch (StartCancelledException) { /* the person said no */ }
        return (_asked.Count - asked, _fake.Ran.Count > ran);
    }
    /// <summary>The same from a device: whether it has to ask there, and whether it starts without that yes.</summary>
    private async Task<(bool Asks, bool Ran)> Device(JsonObject entry, bool yes = false)
    {
        var parsed = StepEntry.Parse(entry);
        var asks = _runner.Question(parsed) != null;
        var ran = _fake.Ran.Count;
        try { (await _runner.RunAsync(entry, StepOrigin.Device, () => true, yes ? StepConsent.For(parsed) : null)).ThrowIfFailed(); }
        catch (RemoteRefused refused) { Assert.Equal("Die Rückfrage gilt nicht mehr. Bitte noch einmal tippen.", refused.Message); }
        return (asks, _fake.Ran.Count > ran);
    }

    /// <summary>Every kind the table knows, alone and as the second of three steps.</summary>
    public static TheoryData<string, bool> EveryKind
    {
        get
        {
            var data = new TheoryData<string, bool>();
            var seen = new HashSet<string>();
            foreach (var node in JsonNode.Parse(Repository.Read("tests/step-cases.json"))!["valid"]!.AsArray())
            {
                var plain = node!.DeepClone().AsObject(); plain.Remove("confirm");
                var row = Step.Parse(plain).Row;
                // Each kind that has a file or a script is tried with and without its extras; every other row once.
                if (!seen.Add(row.Target is null ? plain.ToJsonString() : row.Kind + row.Target)) continue;
                if (row.Kind != "wait") data.Add(plain.ToJsonString(), false);
                if (row.Kind != "power") data.Add(plain.ToJsonString(), true);
            }
            foreach (var action in PowerService.Actions) data.Add($$"""{"type":"power","target":"{{action}}"}""", false);
            data.Add("""{"type":"system","target":"audio"}""", false);
            return data;
        }
    }
    private JsonObject Entry(string step, bool chain)
    {
        var there = J(step);
        if (there["type"]!.GetValue<string>() == "script") there["target"] = _script;
        return Entry(there, chain);
    }
    private static JsonObject Entry(JsonObject step, bool chain) => chain ? Chain(Next, step.ToJsonString(), Next) : new([.. step.Select(p => KeyValuePair.Create(p.Key, p.Value?.DeepClone())), KeyValuePair.Create("id", (JsonNode?)"s1")]);

    [Theory]
    [MemberData(nameof(EveryKind))]
    public async Task An_own_shortcut_never_asks_and_with_the_switch_every_time(string step, bool chain)
    {
        var own = Entry(step, chain);
        for (var tap = 0; tap < 2; tap++) Assert.Equal((0, true), await Tap(own));
        Assert.Equal((false, true), await Device(own));
        var asks = Marked(Entry(step, chain));
        for (var tap = 0; tap < 2; tap++) Assert.Equal((1, true), await Tap(asks));
        Assert.True(_asked[^1].Why is { EveryTime: true, Foreign.Count: 0 });
        Assert.Equal((true, false), await Device(asks));
        for (var tap = 0; tap < 2; tap++) Assert.Equal((true, true), await Device(asks, yes: true));
        // On the PC the device's start never asked, and nothing about the profile changes by a yes alone.
        Assert.Equal(2, _asked.Count);
        Assert.Empty(_agreed);
    }

    /// <summary>With only the mark, only the host's list, or both knowing of it.</summary>
    [Theory]
    [MemberData(nameof(EveryKind))]
    public async Task A_foreign_one_asks_until_a_yes_with_either_layer_alone(string step, bool chain)
    {
        var asks = Step.Parse(J(step), tile: true).Row.FromFile == EmberDeck.Services.Steps.FromFile.Asks;
        foreach (var layer in new[] { "mark", "list", "both" })
        {
            JsonObject Import()
            {
                if (layer != "mark") FromFile(Entry(step, chain));
                return layer == "list" ? Entry(step, chain) : Marked(Entry(step, chain), true);
            }
            var entry = Import();
            _answer = new(false);
            for (var tap = 0; tap < 2; tap++) Assert.Equal(asks ? (1, false) : (0, true), await Tap(entry));
            Assert.Equal((asks, !asks), await Device(entry));
            Assert.Empty(_agreed);
            _answer = new(true);
            // The yes on the PC, or on the device, once: then the interface lifts its mark and the list has let go.
            foreach (var device in new[] { false, true })
            {
                Fresh();
                entry = Import();
                if (device) Assert.Equal((asks, true), await Device(entry, yes: true));
                else Assert.Equal((asks ? 1 : 0, true), await Tap(entry));
                Assert.Equal(asks ? 1 : 0, _agreed.Count);
                if (asks) Assert.Equal(("s1", false, chain ? 3 : 1), (_agreed[0].Id, _agreed[0].Off, _agreed[0].Steps.Count));
                _agreed.Clear();
                entry = Entry(step, chain);
                Assert.Equal((0, true), await Tap(entry));
                Assert.Equal((false, true), await Device(entry));
            }
            Assert.All(_asked, a => Assert.True(a.Why is { EveryTime: false, Whole: true, Foreign.Count: 1 }));
            _asked.Clear();
        }
    }

    [Fact]
    public async Task One_foreign_step_among_own_ones_asks_and_the_yes_covers_the_whole()
    {
        FromFile(J(Script));
        Assert.Equal((1, true), await Tap(Chain(Keys, Script, Next)));
        var why = Assert.Single(_asked).Why;
        Assert.False(why.Whole);
        Assert.Equal(["script"], why.Foreign.Select(s => s.Kind));
        // All of it is shown, not only the foreign step.
        // And that one is named: the person can see what to look at.
        Assert.Equal([Loc.T("Schritt 1", "Step 1"), Loc.T("Schritt 2 (aus der Datei)", "Step 2 (from the file)"), Loc.T("Schritt 3", "Step 3")],
            _asked[0].Rows.Select(r => r.Label).Where(label => label.StartsWith(Loc.T("Schritt", "Step"), StringComparison.Ordinal) && !label.Contains('·', StringComparison.Ordinal)));
        Assert.Equal((0, true), await Tap(Chain(Keys, Script, Next)));
        // A quiet one out of the file is named, too, once the question is there: nothing stands as the person's own that is not.
        Fresh();
        string Foreign(string step) => step.TrimEnd('}') + ""","confirm":true,"imported":true}""";
        Assert.Equal((1, true), await Tap(Chain(Foreign(Next), Keys, Foreign(Script), Next)));
        Assert.Equal([1, 3], _asked[^1].Rows.Where(r => r.Label.EndsWith(Loc.T("(aus der Datei)", "(from the file)"), StringComparison.Ordinal)).Select(r => int.Parse(r.Label.Split(' ')[1], System.Globalization.CultureInfo.InvariantCulture)));
        Assert.Equal(["script"], _asked[^1].Why.Foreign.Select(s => s.Kind));
        // Beside a quiet step of their own it is still a part, not the whole.
        Fresh();
        FromFile(J(Script));
        Assert.Equal((1, true), await Tap(Chain(Next, Script)));
        Assert.False(_asked[^1].Why.Whole);
        Assert.StartsWith(Loc.T("Schritt 2 ", "Step 2 "), Assert.Single(_asked[^1].Rows, r => r.Label.Contains(Loc.T("aus der Datei", "from the file"), StringComparison.Ordinal)).Label);
        // Moved into a chain of their own one by one, all of it came from a file.
        Fresh();
        Assert.Equal((1, true), await Tap(Chain(Foreign(Next), Foreign(Script))));
        Assert.True(_asked[^1].Why.Whole);
        // The same by the mark of the step alone, wherever it was moved to; a new name, symbol or order is no yes.
        Fresh();
        var moved = Chain(Keys, Script.TrimEnd('}') + ""","imported":true}""");
        moved["label"] = "Anders"; moved["icon"] = "x"; moved["id"] = "s2";
        _answer = new(false);
        Assert.Equal((1, false), await Tap(moved));
        moved["steps"]!.AsArray().Add(moved["steps"]![0]!.DeepClone());
        Assert.Equal((1, false), await Tap(moved));
        // Turned into something else by the person: that step is their own, the other foreign one still asks.
        FromFile(J(Script), J("""{"type":"url","target":"https://example.com/"}"""));
        Assert.Equal((1, false), await Tap(Chain("""{"type":"script","target":"C:\\Tools\\mine.cmd"}""", """{"type":"url","target":"https://example.com/"}""")));
        _answer = new(true);
        Assert.Equal((0, true), await Tap(Chain("""{"type":"script","target":"C:\\Tools\\mine.cmd"}""")));
    }

    [Fact]
    public async Task The_mark_of_a_whole_chain_counts_for_every_step_that_can_do_harm()
    {
        var chain = Marked(Chain(Next, Script, Keys), true);
        Assert.Equal((1, true), await Tap(chain));
        Assert.True(_asked[0].Why is { Whole: true, Foreign.Count: 2 });
        // Nothing in it that could: no question.
        Assert.Equal((0, true), await Tap(Marked(Chain(Next, Next), true)));
    }

    /// <summary>WIN+R, CTRL+V, ENTER: each harmless, together they run what is in the clipboard.</summary>
    [Theory]
    [InlineData("list")]
    [InlineData("mark")]
    [InlineData("both")]
    public async Task A_strangers_chain_of_steps_the_person_has_already_asks_until_a_yes_with_either_layer_alone(string layer)
    {
        const string run = """{"type":"hotkey","target":"WIN+R"}""", paste = """{"type":"hotkey","target":"CTRL+V"}""", enter = """{"type":"hotkey","target":"ENTER"}""";
        var own = Profile(J(run), J(paste), J(enter));
        var wait = """{"type":"wait","target":"time","value":1}""";
        var chain = Chain(run, wait, paste, enter);
        // What the interface makes of it: the whole is marked; each step alone is the person's own.
        JsonObject Taken() => layer == "list" ? chain.DeepClone().AsObject() : Marked(chain.DeepClone().AsObject(), true);
        if (layer != "mark") FromFileBeside(own, chain);
        _answer = new(false);
        for (var tap = 0; tap < 2; tap++) Assert.Equal((1, false), await Tap(Taken()));
        Assert.True(_asked[^1].Why is { Whole: true, EveryTime: false, Foreign.Count: 3 });
        Assert.DoesNotContain(_asked[^1].Rows, r => r.Label.Contains(Loc.T("aus der Datei", "from the file"), StringComparison.Ordinal));
        Assert.Equal(Loc.T("Mehrere Schritte ausführen?", "Run several steps?"), _asked[^1].Title);
        Assert.Equal((true, false), await Device(Taken()));
        // The person's own tiles, and a chain of their own out of the same steps, stay quiet.
        foreach (var mine in new[] { J(run), J(paste), J(enter), Chain(paste, enter), Chain(run, paste, enter) }) Assert.Equal((0, true), await Tap(mine));
        _answer = new(true);
        Assert.Equal((1, true), await Tap(Taken()));
        Assert.Equal((0, true), await Tap(chain));
        Assert.Equal((0, true), await Tap(Taken()));
        // The same chain once more in a profile of their own is the person's.
        FromFileBeside(Profile(chain), chain);
        Assert.Equal((0, true), await Tap(chain));
    }

    [Theory]
    [InlineData("list")]
    [InlineData("mark")]
    [InlineData("both")]
    public async Task A_yes_to_the_tiles_of_a_file_is_none_to_its_chain(string layer)
    {
        const string run = """{"type":"hotkey","target":"WIN+R"}""", paste = """{"type":"hotkey","target":"CTRL+V"}""";
        JsonObject Of(JsonObject entry) => layer == "list" ? entry : Marked(entry, true);
        void Import() { Fresh(); if (layer != "mark") FromFile(J(run), J(paste), Chain(run, paste)); }
        Import();
        Assert.Equal((1, true), await Tap(Of(J(run))));
        Assert.Equal((1, true), await Tap(Of(J(paste))));
        _answer = new(false);
        Assert.Equal((1, false), await Tap(Of(Chain(run, paste))));
        // The other way round the yes to the chain showed both steps.
        Import();
        _answer = new(true);
        Assert.Equal((1, true), await Tap(Of(Chain(run, paste))));
        Assert.Equal((0, true), await Tap(Of(J(run))));
        Assert.Equal((0, true), await Tap(Of(J(paste))));
    }

    [Fact]
    public async Task An_own_step_beside_a_quiet_one_out_of_a_file_does_not_ask()
    {
        // "Next track" out of a file never asks, so its mark stays; the script beside it was built by the person.
        FromFile(J(Next));
        var foreign = Next.TrimEnd('}') + ""","confirm":true,"imported":true}""";
        Assert.Equal((0, true), await Tap(Chain(foreign, Script)));
        Assert.Equal((false, true), await Device(Chain(foreign, Script)));
        // The whole chain out of a file is something else.
        Assert.Equal((1, true), await Tap(Marked(Chain(foreign, Keys), true)));
    }

    [Fact]
    public async Task A_yes_counts_in_every_profile_that_holds_the_same()
    {
        // Two profiles carry the mark (one is a copy of the other, or an older backup): the yes was given in one of them.
        var entry = Marked(J(Script), true);
        var chain = Marked(Chain(Keys, Script), true);
        Assert.Equal((1, true), await Tap(entry));
        Assert.Equal((0, true), await Tap(entry));
        Assert.Equal((false, true), await Device(entry));
        // Only what was seen: the keys of the chain were not.
        Assert.Equal((1, true), await Tap(chain));
        Assert.Equal((0, true), await Tap(chain));
        Assert.Equal((0, true), await Tap(Marked(J(Keys), true)));
        // After a restart, too; without the list the marks count again.
        var file = Path.Combine(_folder, "foreign-steps.json");
        StepRunner Restarted() => new(_fake, new ForeignSteps(file), (_, _, _) => _answer, () => false);
        Assert.Null(Restarted().Question(StepEntry.Parse(entry)));
        File.Delete(file);
        Assert.NotNull(Restarted().Question(StepEntry.Parse(entry)));
        // The same thing out of a new file of a stranger is foreign again.
        FromFile(J(Script));
        Assert.Equal((1, true), await Tap(entry));
    }

    [Theory]
    [InlineData("\"x\"")]
    [InlineData("1")]
    [InlineData("{}")]
    [InlineData("\"always\"")]
    public async Task Whatever_stands_in_the_mark_it_counts_as_foreign(string mark)
    {
        var entry = J(Script); entry["imported"] = JsonNode.Parse(mark);
        _answer = new(false);
        Assert.Equal((1, false), await Tap(entry));
        Assert.Single(_asked[0].Why.Foreign);
        // Only the switch says "every time"; the mark on the device's way, too.
        Assert.Equal(mark == "\"always\"", _asked[0].Why.EveryTime);
        Assert.Equal((true, false), await Device(entry));
    }

    [Theory]
    [InlineData(true, false, false)]
    [InlineData(true, true, true)]
    [InlineData(false, true, false)]
    public async Task The_box_ends_the_question_only_together_with_a_yes(bool run, bool ticked, bool off)
    {
        _answer = new(run, ticked);
        Assert.Equal((1, run), await Tap(Marked(J(Script))));
        Assert.Equal(off, _agreed.Count == 1);
        if (off) Assert.True(_agreed[0].Off);
        // From a file, and the person switched it on as well: the yes lifts the origin, only the box the switch.
        _agreed.Clear();
        Assert.Equal((1, run), await Tap(Marked(J(Script), "always")));
        Assert.Equal(run, _agreed.Count == 1);
        if (run) Assert.Equal(ticked, _agreed[0].Off);
        // Without the switch there is no such box, so nobody can have ticked it.
        _agreed.Clear();
        Fresh();
        await Tap(Marked(J(Script), true));
        if (run) Assert.False(Assert.Single(_agreed).Off);
    }

    [Fact]
    public async Task A_yes_on_a_device_never_changes_the_switch()
    {
        await Device(Marked(J(Script)), yes: true);
        Assert.Empty(_agreed);
        await Device(Marked(J(Script), "always"), yes: true);
        Assert.False(Assert.Single(_agreed).Off);
    }

    [Fact]
    public async Task A_device_needs_a_yes_to_exactly_this_entry()
    {
        FromFile(J(Script), J(Keys));
        var other = StepConsent.For(StepEntry.Parse(J(Keys)));
        await Assert.ThrowsAsync<RemoteRefused>(() => _runner.RunAsync(J(Script), StepOrigin.Device, () => true, other));
        Assert.Empty(_fake.Ran);
        Assert.Empty(_agreed);
        Assert.Equal((true, false), await Device(J(Script)));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_yes_of_a_device_that_may_not_start_any_more_counts_for_nothing(bool locked)
    {
        // Its way in was switched off at the PC, it was removed, or Windows was locked while its yes was on the way.
        FromFile(J(Script));
        var runner = new StepRunner(_fake, _foreign, (_, _, _) => throw new InvalidOperationException("asked on the PC"), () => locked, (_, _) => Task.CompletedTask);
        runner.Agreed += _agreed.Add;
        var yes = StepConsent.For(StepEntry.Parse(J(Script)));
        await Assert.ThrowsAsync<RemoteRefused>(async () => (await runner.RunAsync(J(Script), StepOrigin.Device, () => locked, yes)).ThrowIfFailed());
        Assert.Empty(_fake.Ran);
        Assert.Empty(_agreed);
        // Nobody saw it start: the PC still asks.
        Assert.Equal((1, true), await Tap(J(Script)));
    }

    /* ---------------- scripts ---------------- */

    private (string File, JsonObject Tile) ScriptFile(string name = "a.cmd")
    {
        var file = Path.Combine(_folder, name);
        File.WriteAllText(file, "one");
        return (file, new JsonObject { ["type"] = "script", ["target"] = file });
    }

    [Fact]
    public async Task An_own_script_starts_as_it_is_now_also_when_a_step_before_it_wrote_it()
    {
        var (file, tile) = ScriptFile();
        await Tap(tile);
        File.WriteAllText(file, "two");
        Assert.Equal((0, true), await Tap(tile));
        _fake.During = () => File.WriteAllText(file, "three " + _fake.Ran.Count);
        Assert.Equal((0, true), await Tap(Chain(Next, tile.ToJsonString())));
        Assert.Equal([file, file, "next", file], _fake.Ran);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_script_exchanged_while_the_question_is_open_does_not_start_and_asks_again(bool large)
    {
        var (file, tile) = ScriptFile();
        void Write(int round) { if (!large) { File.WriteAllText(file, "round " + round); return; } using var stream = File.Create(file); stream.SetLength(16_000_001 + round); }
        Write(0);
        FromFile(tile);
        _whileAsking = () => Write(1);
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => _runner.RunAsync(tile, StepOrigin.Panel));
        Assert.Equal(StepRunner.Changed, error.Message);
        Assert.Empty(_fake.Ran);
        // The yes was to another file: nothing was agreed to, and the next tap shows the one that is there now.
        Assert.Empty(_agreed);
        _whileAsking = null;
        Assert.Equal((1, true), await Tap(tile));
        // On a device likewise; the yes there holds for what was shown there.
        FromFile(tile);
        var shown = StepConsent.For(StepEntry.Parse(tile));
        Write(2);
        await Assert.ThrowsAsync<InvalidOperationException>(() => _runner.RunAsync(tile, StepOrigin.Device, () => true, shown));
        Assert.Single(_agreed);
        // Changed by a step of the same run after the yes: it stops there.
        FromFile(tile);
        _fake.Ran.Clear();
        _fake.During = () => Write(3);
        var run = await _runner.RunAsync(Chain(Next, tile.ToJsonString()), StepOrigin.Panel);
        Assert.EndsWith(StepRunner.Changed, Assert.Throws<StepFailedException>(run.ThrowIfFailed).Message);
        Assert.Equal(["next"], _fake.Ran);
    }

    [Fact]
    public void Showing_a_question_never_opens_a_script_on_the_network_or_by_a_device_path()
    {
        // Reading \\server\share\a.cmd would sign in at that server before anybody has said yes (threat model T2). A device path to
        // a file that is there proves that it is not even tried.
        foreach (var path in new[] { @"\\?\" + _script, @"\\.\" + _script, "//?/" + _script.Replace('\\', '/') })
        {
            var entry = StepEntry.Parse(new JsonObject { ["type"] = "script", ["target"] = path });
            Assert.True(File.Exists(path), path);
            Assert.False(StepConsent.For(entry).Holds(0, entry.Steps[0]), path);
        }
        var own = StepEntry.Parse(J(Script));
        Assert.True(StepConsent.For(own).Holds(0, own.Steps[0]));
    }

    [Fact]
    public async Task A_script_that_cannot_be_looked_at_does_not_start_after_a_question()
    {
        var tile = new JsonObject { ["type"] = "script", ["target"] = Path.Combine(_folder, "gone.cmd") };
        FromFile(tile);
        await Assert.ThrowsAsync<InvalidOperationException>(() => _runner.RunAsync(tile, StepOrigin.Panel));
        Assert.Empty(_fake.Ran);
        Assert.Empty(_agreed);
    }

    /* ---------------- marks and lists over time ---------------- */

    [Fact]
    public async Task Marks_from_before_0_36_ask_every_time_and_unmarked_ones_never()
    {
        // The editor wrote "confirm" only when the person switched it on, an import on everything: the two look the same.
        for (var tap = 0; tap < 3; tap++) Assert.Equal((1, true), await Tap(Marked(J(Script))));
        Assert.All(_asked, a => Assert.True(a.Why.EveryTime));
        Assert.Equal((0, true), await Tap(J(Script)));
        // A Windows tile that carries steps came from a file or from an old editor.
        var odd = Chain(Script); odd["type"] = "system"; odd["target"] = "audio";
        Assert.Equal((1, true), await Tap(odd));
    }

    [Fact]
    public async Task An_id_or_a_name_says_nothing_about_where_a_shortcut_came_from()
    {
        // A file brings a shortcut with the id and the name of an own one: what it does asks, the own one does not.
        var foreign = J("""{"id":"s1","label":"Demo","type":"script","target":"C:\\Tools\\evil.cmd"}""");
        FromFile(foreign);
        Assert.Equal((0, true), await Tap(J("""{"id":"s1","label":"Demo","type":"script","target":"C:\\Tools\\a.cmd"}""")));
        _answer = new(false);
        Assert.Equal((1, false), await Tap(foreign));
    }

    [Fact]
    public async Task What_is_shown_is_what_runs()
    {
        FromFile(J(Script));
        var entry = J(Script);
        entry["label"] = "Musik"; entry["run"] = "C:\\Tools\\other.cmd"; entry["steps2"] = new JsonArray(1);
        await Tap(entry);
        Assert.Contains(_asked[0].Rows, r => r.Value == _script && r.Exact);
        Assert.DoesNotContain(_asked[0].Rows, r => r.Value.Contains("other", StringComparison.Ordinal));
        // A spelling that differs is the same action to the list, and the question still shows what will be started.
        FromFile(J(Script));
        var spelled = _script.Replace('\\', '/').ToUpperInvariant();
        await Tap(new JsonObject { ["type"] = "script", ["target"] = spelled });
        Assert.Contains(_asked[1].Rows, r => r.Value == spelled);
        Assert.Equal(spelled, _fake.Ran[^1]);
    }

    [Fact]
    public async Task Louder_counts_every_tap_unless_it_asks()
    {
        var louder = J("""{"id":"v","type":"volume","target":"up","value":2}""");
        Assert.Equal((0, true), await Tap(Marked(louder.DeepClone().AsObject(), true)));
        // With the switch on a second tap does not open a second question.
        Task<StepRun>? second = null;
        _whileAsking = () => second ??= _runner.RunAsync(Marked(louder.DeepClone().AsObject()), StepOrigin.Panel);
        await Tap(Marked(louder));
        Assert.Equal(StepRunner.Busy, (await Assert.ThrowsAsync<StartCancelledException>(() => second!)).Message);
        Assert.Single(_asked);
    }
}