using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>How a shortcut runs: checked as a whole, asked by risk, one step after the other, stopping at the one that
/// fails and naming it. Fake steps, a fake question and a fake clock: nothing starts, nothing waits.</summary>
public sealed class StepRunnerTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.Steps." + Guid.NewGuid().ToString("N"));
    public StepRunnerTests() => Directory.CreateDirectory(_folder);
    public void Dispose() => Directory.Delete(_folder, true);
    private string Store => Path.Combine(_folder, "step-approvals.json");

    private sealed class Fake : IStepActions
    {
        public readonly List<string> Ran = [];
        public readonly List<string> Checked = [];
        public string? FailsAt, MissingAt;
        public Exception Failure = new InvalidOperationException("Kein Ausgabegerät gefunden.");
        public Func<Task>? During;
        /// <summary>The step goes on until somebody cancels it (a screen that switches, a file that is written).</summary>
        public bool UntilCancelled;
        public StepOrigin? Origin;
        /// <summary>How many steps ran at the same time at most.</summary>
        public int Most;
        private int _now;
        public Task CheckAsync(Step step, StepOrigin origin)
        {
            Checked.Add(step.Target);
            return step.Target == MissingAt ? Task.FromException(Failure) : Task.CompletedTask;
        }
        public async Task<IReadOnlyList<string>> RunAsync(Step step, StepOrigin origin, CancellationToken cancel)
        {
            Origin = origin;
            lock (Ran) Most = Math.Max(Most, ++_now);
            try
            {
                if (During != null) await During();
                if (UntilCancelled) await Task.Delay(Timeout.Infinite, cancel);
                if (step.Target == FailsAt) throw Failure;
                lock (Ran) Ran.Add(step.Target);
            }
            finally { lock (Ran) _now--; }
            return step.Kind == "audio" ? ["USB DAC (unplugged)"] : [];
        }
        public string? NameOf(string kind, string target) => kind == "audio" ? "Headset" : null;
    }

    private readonly Fake _fake = new();
    private readonly List<(string Title, IReadOnlyList<LaunchConfirmation.Row> Rows, bool Remembered)> _asked = [];
    private readonly List<double> _waits = [];
    private bool _answer = true, _locked, _allowed = true;
    /// <summary>What happens on the PC while the question is open.</summary>
    private Action? _whileAsking;
    /// <summary>What happens during a pause.</summary>
    private Action? _whileWaiting;

    private StepRunner Runner() => new(_fake, new StepApprovals(Store), (title, rows, remembered) => { _asked.Add((title, rows, remembered)); _whileAsking?.Invoke(); return _answer; },
        () => _locked, (time, cancel) => { _waits.Add(time.TotalSeconds); _whileWaiting?.Invoke(); return cancel.IsCancellationRequested ? Task.FromCanceled(cancel) : Task.CompletedTask; });
    private bool Allowed() => _allowed;
    private static JsonObject J(string json) => JsonNode.Parse(json)!.AsObject();
    private static JsonObject Chain(params string[] steps) => new() { ["id"] = "s1", ["label"] = "Demo", ["type"] = "app", ["target"] = "", ["steps"] = new JsonArray([.. steps.Select(s => JsonNode.Parse(s))]) };
    private const string Next = """{"type":"media","target":"next"}""", Previous = """{"type":"media","target":"previous"}""", Toggle = """{"type":"media","target":"toggle"}""",
        Keys = """{"type":"hotkey","target":"CTRL+T"}""", Wait = """{"type":"wait","target":"time","value":1.5}""", Off = """{"type":"power","target":"shutdown"}""";

    [Fact]
    public async Task Steps_run_in_order_with_their_waits_and_without_a_question_when_they_are_quiet()
    {
        var seen = new List<string>();
        var runner = Runner();
        runner.Progress += p => seen.Add($"{p.Id}:{p.Index}/{p.Count}:{p.State}");
        var run = await runner.RunAsync(Chain(Next, Wait, Previous), StepOrigin.Panel);
        Assert.Equal(["next", "previous"], _fake.Ran);
        Assert.Equal([1.5], _waits);
        Assert.Empty(_asked);
        Assert.Equal([StepState.Done, StepState.Done, StepState.Done], run.Steps.Select(s => s.State));
        Assert.Equal(["s1:0/3:Running", "s1:0/3:Done", "s1:1/3:Running", "s1:1/3:Done", "s1:2/3:Running", "s1:2/3:Done"], seen);
        run.ThrowIfFailed();
    }

    [Fact]
    public async Task The_step_that_fails_is_named_and_nothing_after_it_runs()
    {
        _fake.FailsAt = "previous";
        var run = await Runner().RunAsync(Chain(Next, Previous, Toggle), StepOrigin.Panel);
        Assert.Equal(["next"], _fake.Ran);
        Assert.Equal([StepState.Done, StepState.Failed, StepState.Skipped], run.Steps.Select(s => s.State));
        var error = Assert.Throws<StepFailedException>(run.ThrowIfFailed);
        var name = Loc.T("Vorheriger Titel", "Previous track");
        Assert.Equal($"Schritt 2 („{name}“): {CommandErrors.Describe(_fake.Failure, "shortcut.run")}", error.Message);
        Assert.Equal(error.Message, CommandErrors.Describe(error, "shortcut.run"));
    }

    [Fact]
    public async Task A_start_windows_blocked_keeps_the_steps_name_and_is_still_recognised()
    {
        _fake.FailsAt = "next";
        _fake.Failure = LauncherStartTests.Blocked("probe.exe");
        var run = await Runner().RunAsync(Chain(Next), StepOrigin.Panel);
        var error = Assert.Throws<StepFailedException>(run.ThrowIfFailed);
        Assert.StartsWith("Schritt 1 („", CommandErrors.Describe(error, "shortcut.run"));
        Assert.EndsWith(AppControl.Message, CommandErrors.Describe(error, "shortcut.run"));
        Assert.True(AppControl.Blocked(error));
        Assert.Equal("probe.exe", AppControl.FileName(error));
    }

    [Fact]
    public async Task A_single_action_fails_with_its_own_text()
    {
        _fake.FailsAt = "next";
        var run = await Runner().RunAsync(J(Next), StepOrigin.Panel);
        Assert.Same(_fake.Failure, Record.Exception(run.ThrowIfFailed));
    }

    [Fact]
    public async Task A_known_obstacle_stops_everything_before_the_question()
    {
        _fake.MissingAt = "next";
        var error = await Assert.ThrowsAsync<StepFailedException>(() => Runner().RunAsync(Chain(Keys, Next), StepOrigin.Panel));
        Assert.StartsWith("Schritt 2 („", error.Message);
        Assert.Empty(_asked);
        Assert.Empty(_fake.Ran);
        // An unknown or broken step likewise: never half a run.
        await Assert.ThrowsAsync<InvalidDataException>(() => Runner().RunAsync(Chain(Next, """{"type":"teleport","target":"x"}"""), StepOrigin.Panel));
        Assert.Empty(_fake.Ran);
    }

    [Fact]
    public async Task The_same_content_asks_once_also_after_a_restart_and_a_change_asks_again()
    {
        await Runner().RunAsync(Chain(Next, Keys), StepOrigin.Panel);
        Assert.True(Assert.Single(_asked).Remembered);
        await Runner().RunAsync(Chain(Next, Keys), StepOrigin.Panel);
        Assert.Single(_asked);
        // Name and tile do not count, every step does: also a quiet one, its order, arguments and start folder.
        var renamed = Chain(Next, Keys); renamed["id"] = "s2"; renamed["label"] = "Anders";
        await Runner().RunAsync(renamed, StepOrigin.Panel);
        Assert.Single(_asked);
        await Runner().RunAsync(Chain(Previous, Keys), StepOrigin.Panel);
        await Runner().RunAsync(Chain(Keys, Next), StepOrigin.Panel);
        await Runner().RunAsync(Chain(Next, """{"type":"hotkey","target":"CTRL+W"}"""), StepOrigin.Panel);
        Assert.Equal(4, _asked.Count);
        await Runner().RunAsync(J("""{"type":"app","target":"C:\\Tools\\a.exe","arguments":"-a"}"""), StepOrigin.Panel);
        await Runner().RunAsync(J("""{"type":"app","target":"C:\\Tools\\a.exe","arguments":"-b"}"""), StepOrigin.Panel);
        await Runner().RunAsync(J("""{"type":"app","target":"C:\\Tools\\a.exe","arguments":"-a","workingDirectory":"C:\\Other"}"""), StepOrigin.Panel);
        Assert.Equal(7, _asked.Count);
        // The file holds hashes only.
        Assert.All(Kept(Store), h => Assert.Matches("^[0-9A-F]{64}$", h));
    }

    [Fact]
    public async Task A_no_is_not_remembered_and_starts_nothing()
    {
        _answer = false;
        await Assert.ThrowsAsync<StartCancelledException>(() => Runner().RunAsync(J(Keys), StepOrigin.Panel));
        await Assert.ThrowsAsync<StartCancelledException>(() => Runner().RunAsync(J(Keys), StepOrigin.Panel));
        Assert.Equal(2, _asked.Count);
        Assert.Empty(_fake.Ran);
        Assert.False(File.Exists(Store));
    }

    [Fact]
    public async Task What_is_marked_or_ends_the_session_asks_every_time_even_after_the_same_content_was_approved()
    {
        await Runner().RunAsync(J(Keys), StepOrigin.Panel);
        // A file someone sent brings exactly the content that was approved before: its mark still asks (replay).
        var imported = J(Keys); imported["confirm"] = true;
        for (var i = 0; i < 2; i++) await Runner().RunAsync(imported, StepOrigin.Panel);
        Assert.Equal(3, _asked.Count);
        Assert.False(_asked[^1].Remembered);
        for (var i = 0; i < 2; i++) await Runner().RunAsync(J(Off), StepOrigin.Panel);
        Assert.Equal(5, _asked.Count);
        // A yes to a marked entry approves nothing: with the mark lifted, other content asks for itself.
        var other = J("""{"type":"hotkey","target":"CTRL+F4","confirm":true}""");
        await Runner().RunAsync(other, StepOrigin.Panel);
        other.Remove("confirm");
        await Runner().RunAsync(other, StepOrigin.Panel);
        Assert.Equal(7, _asked.Count);
    }

    [Fact]
    public async Task The_mark_of_a_whole_chain_counts_like_that_of_a_step()
    {
        // The mark on a chain is no part of its steps: neither may a kept yes stand in for it, nor a yes to it be kept.
        var own = Chain(Next, Keys);
        await Runner().RunAsync(own, StepOrigin.Panel);
        var imported = Chain(Next, Keys); imported["confirm"] = true;
        await Runner().RunAsync(imported, StepOrigin.Panel);
        Assert.Equal(2, _asked.Count);
        var other = Chain(Previous, Keys); other["confirm"] = true;
        await Runner().RunAsync(other, StepOrigin.Panel);
        other.Remove("confirm");
        await Runner().RunAsync(other, StepOrigin.Panel);
        Assert.Equal(4, _asked.Count);
    }

    [Fact]
    public async Task A_script_whose_file_changed_asks_again()
    {
        var script = Path.Combine(_folder, "a.ps1");
        File.WriteAllText(script, "one");
        var tile = new JsonObject { ["type"] = "script", ["target"] = script };
        await Runner().RunAsync(tile, StepOrigin.Panel);
        await Runner().RunAsync(tile, StepOrigin.Panel);
        Assert.Single(_asked);
        File.WriteAllText(script, "two");
        await Runner().RunAsync(tile, StepOrigin.Panel);
        Assert.Equal(2, _asked.Count);
        // Changed while the question was open, or by a step before it: it does not run.
        _fake.Ran.Clear();
        _fake.During = () => { File.WriteAllText(script, "three"); return Task.CompletedTask; };
        var chain = Chain(Next); chain["steps"]!.AsArray().Add(tile.DeepClone());
        var run = await Runner().RunAsync(chain, StepOrigin.Panel);
        Assert.EndsWith(StepRunner.Changed, Assert.Throws<StepFailedException>(run.ThrowIfFailed).Message);
        Assert.Equal(["next"], _fake.Ran);
    }

    [Fact]
    public async Task A_damaged_store_only_asks_again()
    {
        await Runner().RunAsync(J(Keys), StepOrigin.Panel);
        File.WriteAllText(Store, "{ broken");
        await Runner().RunAsync(J(Keys), StepOrigin.Panel);
        Assert.Equal(2, _asked.Count);
        File.WriteAllText(Store, """[1,null,"*",""]""");
        await Runner().RunAsync(J(Keys), StepOrigin.Panel);
        Assert.Equal(3, _asked.Count);
    }

    [Fact]
    public async Task A_store_that_is_busy_for_a_moment_loses_no_answer()
    {
        // A virus scanner or a backup holds the file: the answers in it still count afterwards.
        static JsonObject Key(int n) => J($$"""{"type":"hotkey","target":"CTRL+F{{n}}"}""");
        for (var i = 1; i <= 3; i++) await Runner().RunAsync(Key(i), StepOrigin.Panel);
        Assert.Equal(3, _asked.Count);
        var runner = Runner();
        using (new FileStream(Store, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
        {
            await runner.RunAsync(Key(1), StepOrigin.Panel);
            await runner.RunAsync(Key(4), StepOrigin.Panel);
        }
        // Asked, because nobody could look; and not promised that it was the last time.
        Assert.Equal([false, false], _asked.Skip(3).Select(a => a.Remembered));
        foreach (var later in new[] { runner, Runner() })
            for (var i = 1; i <= 3; i++) await later.RunAsync(Key(i), StepOrigin.Panel);
        Assert.Equal(5, _asked.Count);
        Assert.Equal(3, Kept(Store).Count);
    }

    [Fact]
    public async Task An_answer_is_kept_when_the_store_is_free_again_by_then()
    {
        await Runner().RunAsync(J(Keys), StepOrigin.Panel);
        var other = J("""{"type":"hotkey","target":"CTRL+W"}""");
        var busy = new FileStream(Store, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
        _whileAsking = busy.Dispose;
        await Runner().RunAsync(other, StepOrigin.Panel);
        _whileAsking = null;
        await Runner().RunAsync(other, StepOrigin.Panel);
        await Runner().RunAsync(J(Keys), StepOrigin.Panel);
        Assert.Equal(2, _asked.Count);
        Assert.Equal(2, Kept(Store).Count);
    }

    [Fact]
    public void The_store_keeps_the_newest_five_hundred()
    {
        var store = new StepApprovals(Store);
        for (var i = 0; i < 510; i++) store.Remember(i.ToString("X64"));
        var again = new StepApprovals(Store);
        Assert.False(again.Contains(9.ToString("X64")));
        Assert.True(again.Contains(10.ToString("X64")));
        Assert.True(again.Contains(509.ToString("X64")));
    }

    [Fact]
    public async Task A_device_start_never_asks_on_the_pc_and_never_counts_as_a_yes_there()
    {
        await Runner().RunAsync(J(Keys), StepOrigin.Device, Allowed);
        Assert.Empty(_asked);
        Assert.Equal(StepOrigin.Device, _fake.Origin);
        Assert.False(File.Exists(Store));
        await Runner().RunAsync(J(Keys), StepOrigin.Panel);
        Assert.Single(_asked);
    }

    [Fact]
    public async Task A_device_run_stops_when_windows_is_locked_in_between()
    {
        _fake.During = () => { _locked = true; return Task.CompletedTask; };
        var run = await Runner().RunAsync(Chain(Next, Previous), StepOrigin.Device, Allowed);
        Assert.Equal(["next"], _fake.Ran);
        Assert.EndsWith("Der PC ist gesperrt.", Assert.Throws<StepFailedException>(run.ThrowIfFailed).Message);
        // On the PC itself the lock ends nothing (a chain may lock and be done).
        _fake.Ran.Clear();
        await Runner().RunAsync(Chain(Next, Previous), StepOrigin.Panel);
        Assert.Equal(["next", "previous"], _fake.Ran);
    }

    [Fact]
    public async Task A_second_tap_while_it_runs_starts_nothing_and_it_can_be_cancelled()
    {
        var gate = new TaskCompletionSource();
        _fake.During = () => gate.Task;
        var runner = Runner();
        var first = runner.RunAsync(Chain(Next, Wait, Previous), StepOrigin.Panel);
        Assert.Equal(StepRunner.Busy, (await Assert.ThrowsAsync<StartCancelledException>(() => runner.RunAsync(Chain(Next, Wait, Previous), StepOrigin.Panel).WaitAsync(TimeSpan.FromSeconds(10)))).Message);
        Assert.False(runner.Cancel("other"));
        Assert.True(runner.Cancel("s1"));
        gate.SetResult();
        var run = await first;
        Assert.Equal(["next"], _fake.Ran);
        Assert.Equal([StepState.Done, StepState.Skipped, StepState.Skipped], run.Steps.Select(s => s.State));
        Assert.Throws<StartCancelledException>(run.ThrowIfFailed);
        // Over: the next tap runs again.
        Assert.False(runner.Cancel("s1"));
        _fake.During = null;
        await runner.RunAsync(Chain(Next), StepOrigin.Panel);
        Assert.Equal(["next", "next"], _fake.Ran);
    }

    [Fact]
    public async Task A_quiet_single_action_can_be_tapped_quickly()
    {
        // "Louder" five times in a row is five steps louder, also while the first still runs.
        var gate = new TaskCompletionSource();
        _fake.During = () => gate.Task;
        var runner = Runner();
        var taps = Enumerable.Range(0, 5).Select(_ => runner.RunAsync(J("""{"id":"v","type":"volume","target":"up","value":2}"""), StepOrigin.Panel)).ToList();
        gate.SetResult();
        await Task.WhenAll(taps).WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal(5, _fake.Ran.Count);
        // One after the other: two at once would both start from the same volume, and one step would be lost.
        Assert.Equal(1, _fake.Most);
    }

    [Theory]
    [InlineData("""{"id":"h","type":"hdr","target":"all","value":"toggle"}""")]
    [InlineData("""{"id":"c","type":"capture","target":"replay"}""")]
    [InlineData("""{"id":"g","type":"game","target":"steam:4711"}""")]
    [InlineData("""{"id":"o","type":"oled","target":"auto","value":"toggle"}""")]
    public async Task A_second_tap_on_any_other_single_action_starts_nothing_while_it_runs(string json)
    {
        var gate = new TaskCompletionSource();
        _fake.During = () => gate.Task;
        var runner = Runner();
        var first = runner.RunAsync(J(json), StepOrigin.Panel);
        var second = runner.RunAsync(J(json), StepOrigin.Panel);
        gate.SetResult();
        Assert.Equal(StepRunner.Busy, (await Assert.ThrowsAsync<StartCancelledException>(() => second.WaitAsync(TimeSpan.FromSeconds(10)))).Message);
        (await first).ThrowIfFailed();
        Assert.Single(_fake.Ran);
    }

    [Theory]
    [InlineData("""{"id":"x","type":"hdr","target":"all","value":"on"}""", 1)]
    [InlineData("""{"id":"x","type":"capture","target":"replay"}""", 1)]
    [InlineData("""{"id":"x","type":"volume","target":"up","value":2}""", 3)]
    public async Task A_single_action_can_be_cancelled_and_so_can_the_taps_that_wait_behind_it(string json, int taps)
    {
        _fake.UntilCancelled = true;
        var runner = Runner();
        var all = Enumerable.Range(0, taps).Select(_ => runner.RunAsync(J(json), StepOrigin.Panel)).ToList();
        Assert.True(runner.Cancel("x"));
        foreach (var run in all)
            Assert.IsType<StartCancelledException>(await Record.ExceptionAsync(async () => (await run.WaitAsync(TimeSpan.FromSeconds(10))).ThrowIfFailed()));
        Assert.Empty(_fake.Ran);
        Assert.False(runner.Cancel("x"));
        // Over: the next tap runs again.
        _fake.UntilCancelled = false;
        (await runner.RunAsync(J(json), StepOrigin.Panel)).ThrowIfFailed();
        Assert.Single(_fake.Ran);
    }

    [Fact]
    public async Task A_tap_that_waits_its_turn_ends_at_once_even_when_the_one_that_runs_cannot()
    {
        var gate = new TaskCompletionSource();
        _fake.During = () => gate.Task;
        var runner = Runner();
        var louder = J("""{"id":"v","type":"volume","target":"up","value":2}""");
        var first = runner.RunAsync(louder, StepOrigin.Panel);
        var second = runner.RunAsync(louder, StepOrigin.Panel);
        Assert.True(runner.Cancel("v"));
        await Assert.ThrowsAsync<StartCancelledException>(() => second.WaitAsync(TimeSpan.FromSeconds(10)));
        Assert.False(first.IsCompleted);
        gate.SetResult();
        (await first).ThrowIfFailed();
        Assert.Single(_fake.Ran);
    }

    [Fact]
    public async Task Cancelling_ends_a_pause_at_once()
    {
        var runner = new StepRunner(_fake, new StepApprovals(Store), (_, _, _) => true, () => false);
        var run = runner.RunAsync(Chain("""{"type":"wait","target":"time","value":30}""", Next), StepOrigin.Panel);
        Assert.True(runner.Cancel("s1"));
        Assert.Throws<StartCancelledException>((await run.WaitAsync(TimeSpan.FromSeconds(10))).ThrowIfFailed);
        Assert.Empty(_fake.Ran);
    }

    [Fact]
    public async Task A_script_too_large_to_read_asks_every_time_and_never_starts_when_it_was_replaced()
    {
        var script = Path.Combine(_folder, "large.ps1");
        void Write(long length) { using var file = File.Create(script); file.SetLength(length); }
        Write(16_000_001);
        var tile = new JsonObject { ["type"] = "script", ["target"] = script };
        for (var i = 0; i < 2; i++) (await Runner().RunAsync(tile, StepOrigin.Panel)).ThrowIfFailed();
        Assert.Equal([false, false], _asked.Select(a => a.Remembered));
        Assert.Equal(2, _fake.Ran.Count);
        _whileAsking = () => Write(16_000_002);
        var run = await Runner().RunAsync(tile, StepOrigin.Panel);
        Assert.Equal(StepRunner.Changed, Assert.Throws<InvalidOperationException>(run.ThrowIfFailed).Message);
        Assert.Equal(2, _fake.Ran.Count);
    }

    [Fact]
    public async Task A_device_that_was_removed_or_lost_a_right_ends_its_run_also_during_a_pause()
    {
        _whileWaiting = () => _allowed = false;
        var run = await Runner().RunAsync(Chain(Next, """{"type":"wait","target":"time","value":30}""", Previous), StepOrigin.Device, Allowed);
        Assert.EndsWith("Für dieses Gerät nicht freigegeben.", Assert.Throws<StepFailedException>(run.ThrowIfFailed).Message);
        Assert.Equal(["next"], _fake.Ran);
        Assert.True(_waits.Sum() <= 1, "the pause went on for " + _waits.Sum() + " s");
        // The whole pause when nothing changes; on the PC it is one wait.
        _whileWaiting = null; _allowed = true; _waits.Clear();
        (await Runner().RunAsync(Chain(Wait, Next), StepOrigin.Device, Allowed)).ThrowIfFailed();
        Assert.Equal(1.5, _waits.Sum());
        // Nobody can forget the check.
        await Assert.ThrowsAsync<ArgumentNullException>(() => Runner().RunAsync(J(Next), StepOrigin.Device));
    }

    [Fact]
    public async Task A_no_to_a_question_of_the_step_itself_is_an_answer_and_no_failure()
    {
        // A game from an imported profile asks for itself, in the middle of a chain.
        _fake.FailsAt = "steam:1";
        _fake.Failure = new StartCancelledException("Aktion abgebrochen.");
        var run = await Runner().RunAsync(Chain(Next, """{"type":"game","target":"steam:1"}""", Previous), StepOrigin.Panel);
        Assert.Same(_fake.Failure, Record.Exception(run.ThrowIfFailed));
        Assert.Equal([StepState.Done, StepState.Skipped, StepState.Skipped], run.Steps.Select(s => s.State));
        Assert.Equal(["next"], _fake.Ran);
    }

    private static List<string> Kept(string file) => [.. JsonNode.Parse(File.ReadAllText(file))!["yes"]!.AsArray().Select(h => h!.GetValue<string>())];

    [Fact]
    public async Task What_is_kept_cannot_be_guessed_from_the_file()
    {
        // A short text could be found by trying: the fingerprint needs a key that only this Windows account can read.
        var text = J("""{"type":"text","target":"483920"}""");
        await Runner().RunAsync(text, StepOrigin.Panel);
        var here = Assert.Single(Kept(Store));
        var other = Path.Combine(_folder, "other.json");
        await new StepRunner(_fake, new StepApprovals(other), (_, _, _) => true, () => false).RunAsync(text, StepOrigin.Panel);
        Assert.NotEqual(here, Assert.Single(Kept(other)));
        // The key does not lie there openly, and without it every answer is gone: it asks again.
        var saved = JsonNode.Parse(File.ReadAllText(Store))!;
        Assert.True(Convert.FromBase64String(saved["key"]!.GetValue<string>()).Length > 64);
        saved["key"] = Convert.ToBase64String(new byte[32]);
        File.WriteAllText(Store, saved.ToJsonString());
        await Runner().RunAsync(text, StepOrigin.Panel);
        Assert.Equal(2, _asked.Count);
        await Runner().RunAsync(text, StepOrigin.Panel);
        Assert.Equal(2, _asked.Count);
    }

    [Fact]
    public async Task Devices_an_audio_profile_did_not_find_are_named_once_everything_ran()
    {
        var run = await Runner().RunAsync(Chain("""{"type":"audio","target":"p1"}""", Next), StepOrigin.Panel);
        Assert.Equal(["p1", "next"], _fake.Ran);
        Assert.Equal([StepState.Partial, StepState.Done], run.Steps.Select(s => s.State));
        const string said = "Audioprofil nur teilweise angewendet, übersprungen: USB DAC (unplugged).";
        Assert.Equal(said, Assert.Throws<InvalidOperationException>(run.ThrowIfFailed).Message);
        // What the person reads, at the PC and on a phone, for several steps and for one alone.
        Assert.Equal(said, CommandErrors.Describe(Record.Exception(run.ThrowIfFailed)!, "shortcut.run"));
        var one = await Runner().RunAsync(J("""{"type":"audio","target":"p1"}"""), StepOrigin.Panel);
        Assert.Equal(said, CommandErrors.Describe(Record.Exception(one.ThrowIfFailed)!, "shortcut.run"));
    }

    [Fact]
    public async Task The_question_names_every_step_and_says_when_the_answer_is_kept()
    {
        await Runner().RunAsync(Chain("""{"type":"audio","target":"p1"}""", """{"type":"volume","target":"output","value":40}""", """{"type":"text","target":"Hallo\nWelt"}""", """{"type":"text","target":"a\tb"}"""), StepOrigin.Panel);
        var rows = _asked[0].Rows.Select(r => r.Label + ": " + r.Value).ToList();
        string S(int n, string de, string en, string value) => Loc.T($"Schritt {n} · {de}", $"Step {n} · {en}") + ": " + value;
        Assert.Contains(S(1, "Audioprofil (vom Profil)", "Audio profile (from the profile)", "Headset"), rows);
        Assert.Contains(S(2, "Art", "Kind", Loc.T("Lautstärke einstellen", "Set the volume")), rows);
        Assert.Contains(S(2, "Wert", "Value", "40 %"), rows);
        Assert.Contains(S(3, "Text", "Text", "Hallo[Enter]Welt"), rows);
        Assert.Contains(S(4, "Text", "Text", "a[Tab]b"), rows);
        Assert.True(_asked[0].Remembered);
    }
}
