using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>How a shortcut runs: checked as a whole, asked where the person wants it or a file brought it (StepAskTests), one step
/// after the other, stopping at the one that fails and naming it. Fake steps, a fake question and a fake clock: nothing starts, nothing waits.</summary>
public sealed class StepRunnerTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.Steps." + Guid.NewGuid().ToString("N"));
    public StepRunnerTests() => Directory.CreateDirectory(_folder);
    public void Dispose() => Directory.Delete(_folder, true);
    private string Store => Path.Combine(_folder, "foreign-steps.json");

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
        public Action? Still;
        public async Task<IReadOnlyList<string>> RunAsync(Step step, StepOrigin origin, CancellationToken cancel, Action? still = null)
        {
            Origin = origin; Still = still;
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
    private readonly List<(string Title, IReadOnlyList<LaunchConfirmation.Row> Rows, StepQuestion Why)> _asked = [];
    private readonly List<double> _waits = [];
    private bool _locked, _allowed = true;
    /// <summary>What happens during a pause.</summary>
    private Action? _whileWaiting;

    private StepRunner Runner() => new(_fake, new ForeignSteps(Store), (title, rows, why) => { _asked.Add((title, rows, why)); return new(true); },
        () => _locked, (time, cancel) => { _waits.Add(time.TotalSeconds); _whileWaiting?.Invoke(); return cancel.IsCancellationRequested ? Task.FromCanceled(cancel) : Task.CompletedTask; });
    private bool Allowed() => _allowed;
    private static JsonObject J(string json) => JsonNode.Parse(json)!.AsObject();
    private static JsonObject Chain(params string[] steps) => new() { ["id"] = "s1", ["label"] = "Demo", ["type"] = "app", ["target"] = "", ["steps"] = new JsonArray([.. steps.Select(s => JsonNode.Parse(s))]) };
    private const string Next = """{"type":"media","target":"next"}""", Previous = """{"type":"media","target":"previous"}""", Toggle = """{"type":"media","target":"toggle"}""",
        Keys = """{"type":"hotkey","target":"CTRL+T"}""", Wait = """{"type":"wait","target":"time","value":1.5}""";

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

    /// <summary>"Ausprobieren" in the editor: how each step ended, in place of one message for the whole.</summary>
    [Fact]
    public async Task Trying_an_entry_out_says_how_each_step_ended()
    {
        static string Said(IReadOnlyList<StepResult> steps) => string.Join(" ", steps.Select(s => $"{s.Index}:{s.State}{(s.Error is null ? "" : "!")}"));
        Assert.Equal("0:Done 1:Done", Said(await Runner().TryAsync(Chain(Next, Previous))));
        _fake.FailsAt = "previous";
        var failed = await Runner().TryAsync(Chain(Next, Previous, Toggle));
        Assert.Equal("0:Done 1:Failed! 2:Skipped", Said(failed));
        Assert.Equal(CommandErrors.Describe(_fake.Failure, "shortcut.run"), failed[1].Error);
        // Known before anything runs: the step that is wrong is named the same way, and nothing ran.
        _fake.Ran.Clear();
        _fake.MissingAt = "toggle";
        Assert.Equal("0:Skipped 1:Skipped 2:Failed!", Said(await Runner().TryAsync(Chain(Next, Previous, Toggle))));
        Assert.Empty(_fake.Ran);
        Assert.Equal("0:Failed!", Said(await Runner().TryAsync(J(Toggle))));
        // An entry that is not complete yet, and one of a later version.
        Assert.Equal("0:Failed!", Said(await Runner().TryAsync(J("""{"type":"url","target":""}"""))));
        Assert.Equal("0:Failed!", Said(await Runner().TryAsync(J("""{"type":"hologram","target":"x"}"""))));
    }

    [Fact]
    public async Task Trying_out_asks_like_a_start_and_a_no_runs_nothing()
    {
        var runner = new StepRunner(_fake, new ForeignSteps(Store), (_, _, _) => new(false), () => false);
        var tried = await runner.TryAsync(J("""{"id":"s1","label":"Demo","type":"app","target":"","confirm":true,"steps":[{"type":"media","target":"next"},{"type":"media","target":"toggle"}]}"""));
        Assert.Equal([StepState.Skipped, StepState.Skipped], tried.Select(s => s.State));
        Assert.All(tried, step => Assert.Null(step.Error));
        Assert.Empty(_fake.Ran);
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
        // An unknown or broken step likewise: never half a run, and no question about the other half.
        Assert.Equal("Braucht ein neueres EmberDeck.", (await Assert.ThrowsAsync<InvalidOperationException>(() => Runner().RunAsync(Chain(Next, """{"type":"teleport","target":"x"}"""), StepOrigin.Panel))).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => Runner().RunAsync(Chain(Next, """{"type":"volume","target":"output","value":500}"""), StepOrigin.Panel));
        Assert.Empty(_asked);
        Assert.Empty(_fake.Ran);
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
        var runner = new StepRunner(_fake, new ForeignSteps(Store), (_, _, _) => new(true), () => false);
        var run = runner.RunAsync(Chain("""{"type":"wait","target":"time","value":30}""", Next), StepOrigin.Panel);
        Assert.True(runner.Cancel("s1"));
        Assert.Throws<StartCancelledException>((await run.WaitAsync(TimeSpan.FromSeconds(10))).ThrowIfFailed);
        Assert.Empty(_fake.Ran);
    }

    [Fact]
    public async Task A_step_that_waits_can_ask_again_whether_a_device_may_go_on()
    {
        await Runner().RunAsync(J(Next), StepOrigin.Device, Allowed);
        var still = _fake.Still!;
        still();
        _allowed = false;
        Assert.Equal("Für dieses Gerät nicht freigegeben.", Assert.Throws<RemoteRefused>(still).Message);
        _locked = true;
        Assert.Equal("Der PC ist gesperrt.", Assert.Throws<RemoteRefused>(still).Message);
        // Not on the PC itself: Windows says there what a locked session may do.
        await Runner().RunAsync(J(Next), StepOrigin.Panel);
        _fake.Still!();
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
    public async Task The_question_names_every_step()
    {
        await Runner().RunAsync(Chain("""{"type":"audio","target":"p1"}""", """{"type":"volume","target":"output","value":40}""", """{"type":"text","target":"Hallo\nWelt","confirm":true}""", """{"type":"text","target":"a\tb"}"""), StepOrigin.Panel);
        var rows = _asked[0].Rows.Select(r => r.Label + ": " + r.Value).ToList();
        string S(int n, string de, string en, string value) => Loc.T($"Schritt {n} · {de}", $"Step {n} · {en}") + ": " + value;
        Assert.Contains(S(1, "Audioprofil (vom Profil)", "Audio profile (from the profile)", "Headset"), rows);
        Assert.Contains(Loc.T("Schritt 2: Lautstärke einstellen", "Step 2: Set the volume"), rows);
        Assert.Contains(S(2, "Wert", "Value", "40 %"), rows);
        Assert.Contains(S(3, "Text", "Text", "Hallo[Enter]Welt"), rows);
        Assert.Contains(S(4, "Text", "Text", "a[Tab]b"), rows);
    }
}
