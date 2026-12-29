namespace EmberDeck.Services.Steps;

/// <summary>Where a start came from: the PC's own panel, or a phone or tablet (its person stands there, so nothing asks on
/// the PC; RemoteCommands.Launch.cs asked where it has to be asked).</summary>
public enum StepOrigin { Panel, Device }

/// <summary>What the runner needs done (<see cref="StepActions"/>; a fake in the tests).</summary>
public interface IStepActions
{
    /// <summary>Throws the host's own text when the step cannot run for a reason known beforehand (a file that is gone, a
    /// deleted audio profile). Changes nothing, and never touches a network path: nobody has seen its address yet.</summary>
    Task CheckAsync(Step step, StepOrigin origin);
    /// <summary>Runs the step; the answer names audio devices that were skipped (normally none).</summary>
    /// <param name="still">For a step that waits before it does something (HDR, one screen after the other): asked again right
    /// before, on any thread; throws when a device's run may not go on.</param>
    Task<IReadOnlyList<string>> RunAsync(Step step, StepOrigin origin, CancellationToken cancel, Action? still = null);
    /// <summary>The name of what a step only names by its id (a screen, an audio profile, a channel), for the question; null
    /// when none is known.</summary>
    string? NameOf(string kind, string target);
}

public enum StepState { Running, Done, Partial, Failed, Skipped }
/// <summary>How one step ended; <paramref name="Error"/>: the text the interface shows.</summary>
public sealed record StepResult(int Index, string Kind, StepState State, string? Error = null);
/// <summary>A step began or ended, for the card that shows it.</summary>
public sealed record StepProgress(string? Id, int Index, int Count, StepState State);

/// <summary>How a whole run ended.</summary>
public sealed record StepRun(IReadOnlyList<StepResult> Steps, Exception? Error)
{
    public void ThrowIfFailed() { if (Error != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Throw(Error); }
}

/// <summary>A step of a chain that did not work: the message names it ("Schritt 2 („Lauter“): …", English in en-host.ts).</summary>
public sealed class StepFailedException(int number, string name, Exception reason)
    : InvalidOperationException($"Schritt {number} („{name}“): {Said(reason)}", reason)
{
    /// <summary>Its place in the chain, and what went wrong without the place.</summary>
    internal int Index => number - 1;
    internal Exception Reason => InnerException!;
    private static string Said(Exception reason) => CommandErrors.Describe(reason, "shortcut.run");
}

/// <summary>Why a start asks first: <paramref name="EveryTime"/>, the person's switch "Jedes Mal fragen"; <paramref name="Foreign"/>,
/// the steps that can do harm, came from somebody else's file and were not agreed to yet; <paramref name="Whole"/>, whether all of the
/// entry came from there, or some of the person's own stands in it.</summary>
public sealed record StepQuestion(bool EveryTime, IReadOnlyList<Step> Foreign, bool Whole)
{
    /// <summary>Which steps the question names as coming from a file, a quiet one as well; null where that is all of them, or
    /// none.</summary>
    internal Func<int, bool>? Marks(StepEntry entry) => Whole || Foreign.Count == 0 ? null
        : i => entry.Steps[i] is var step && (Foreign.Contains(step) || (step.Row.FromFile == FromFile.Quiet && step.Mark.Imported));
}
/// <summary>The answer on the PC; <paramref name="StopAsking"/>: "Nicht mehr fragen" was ticked.</summary>
public sealed record StepAnswer(bool Run, bool StopAsking = false);
/// <summary>A yes the interface has to hear of (event "agreed"): these steps are the person's own now, and with
/// <paramref name="Off"/> the entry stops asking every time.</summary>
public sealed record StepAgreement(string? Id, IReadOnlyList<Step> Steps, bool Off);

/// <summary>
/// Runs a shortcut, one action or a chain: read as a whole, every step checked before anything is asked or runs, at most one
/// question (<see cref="Question"/>), then the steps in order. The first one that fails ends the run, because the next might
/// reach the wrong window. What runs is exactly the parsed entry the question showed.
/// </summary>
/// <param name="foreign">What came from somebody else's file.</param>
/// <param name="ask">Title, rows and why (LaunchConfirmation.Ask).</param>
/// <param name="locked">Whether Windows is locked; asked before each step of a device's run, because a pause can outlast the
/// unlocked session.</param>
/// <param name="delay">Waits (a fake in the tests).</param>
public sealed class StepRunner(IStepActions actions, ForeignSteps foreign, Func<string, IReadOnlyList<LaunchConfirmation.Row>, StepQuestion, StepAnswer> ask,
    Func<bool> locked, Func<TimeSpan, CancellationToken, Task>? delay = null)
{
    internal const string Busy = "Dieser Shortcut läuft gerade noch.";
    internal const string Changed = "Das Skript hat sich geändert. Bitte noch einmal tippen.";
    private const string Cancelled = "Aktion abgebrochen.";
    /// <summary>How long a pause of a device's run goes on before the device is looked at again.</summary>
    private static readonly TimeSpan Glance = TimeSpan.FromSeconds(1);

    private readonly Func<TimeSpan, CancellationToken, Task> _delay = delay ?? Task.Delay;
    /// <summary>What runs or waits its turn, by the shortcut's id. More than one only for steps that count each tap.</summary>
    private readonly Dictionary<string, List<CancellationTokenSource>> _running = new(StringComparer.Ordinal);
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, SemaphoreSlim> _turns = new(StringComparer.Ordinal);

    public event Action<StepProgress>? Progress;
    public event Action<StepAgreement>? Agreed;

    /// <summary>Whether, and why, this entry asks before it starts, on the PC and on a device; null: it starts at once. The
    /// person's own never asks, unless they want it to. What came from a file asks as soon as one of two layers that do not know
    /// each other says so: the mark in the profile, or the host's own list.</summary>
    public StepQuestion? Question(StepEntry entry)
    {
        var risky = entry.Steps.Where(s => s.Row.FromFile == FromFile.Asks).ToList();
        // As a whole, or a step the person put among their own.
        var whole = foreign.Contains(entry) || (entry.Mark.Imported && !foreign.Settled(entry));
        var came = whole ? risky : risky.Where(s => foreign.Contains(s) || (s.Mark.Imported && !foreign.Settled(s))).ToList();
        return entry.EveryTime || came.Count > 0 ? new StepQuestion(entry.EveryTime, came, whole || entry.Steps.All(s => s.Mark.Imported || came.Contains(s))) : null;
    }

    /// <summary>Ends what runs under this id: a chain before its next step (a pause at once), a single action as far as it can
    /// be ended, and taps that still wait their turn. False when nothing with this id runs.</summary>
    public bool Cancel(string id)
    {
        lock (_running)
        {
            if (!_running.TryGetValue(id, out var runs)) return false;
            // The last tap first: ending the one that runs would let the next begin.
            for (var i = runs.Count - 1; i >= 0; i--) if (i < runs.Count) runs[i].Cancel();
            return true;
        }
    }

    /// <param name="allowed">For a device's run, and required there: whether the device is still paired with the same rights
    /// and its way in still switched on. Asked before each step and during a pause.</param>
    /// <param name="consent">For a device's run: the yes given there, to exactly what was shown there. An entry that asks does not
    /// start from a device without it.</param>
    public async Task<StepRun> RunAsync(JsonNode node, StepOrigin origin, Func<bool>? allowed = null, StepConsent? consent = null)
    {
        if (origin == StepOrigin.Device) ArgumentNullException.ThrowIfNull(allowed);
        // Before anything asks or runs: of a chain not even the steps known here (NewerValues).
        if (NewerValues.InShortcut(node)) throw new InvalidOperationException("Braucht ein neueres EmberDeck.");
        var entry = StepEntry.Parse(node);
        // "Lauter" three times is three steps louder, one after the other (each starts from the volume the tap before it set).
        // Anything else runs, and asks, once at a time.
        var counts = !entry.Chain && entry.Steps[0].CountsEachTap && Question(entry) is null;
        var key = entry.Id ?? entry.Content;
        using var cancel = new CancellationTokenSource();
        lock (_running)
        {
            if (!_running.TryGetValue(key, out var runs)) _running[key] = runs = [];
            else if (!counts) throw new StartCancelledException(Busy);
            runs.Add(cancel);
        }
        SemaphoreSlim? turn = null;
        try
        {
            if (counts)
            {
                var queue = _turns.GetOrAdd(entry.Steps[0].Kind, _ => new SemaphoreSlim(1, 1));
                try { await queue.WaitAsync(cancel.Token); }
                catch (OperationCanceledException) { throw new StartCancelledException(Cancelled); }
                turn = queue;
            }
            return await RunAsync(entry, origin, allowed, consent, cancel.Token);
        }
        finally
        {
            turn?.Release();
            lock (_running) if (_running.TryGetValue(key, out var runs) && runs.Remove(cancel) && runs.Count == 0) _running.Remove(key);
        }
    }

    /// <summary>Runs an entry the editor shows ("Ausprobieren"), like a tap on it: the same checks, the same question. How each step
    /// ended is the answer, so the editor can say it at the step; nothing is thrown for a step that is wrong.</summary>
    public async Task<IReadOnlyList<StepResult>> TryAsync(JsonNode node)
    {
        var kinds = (node["steps"] as JsonArray)?.Select(step => Step.Text(step?["type"]) ?? "").ToList() ?? [Step.Text(node["type"]) ?? ""];
        IReadOnlyList<StepResult> Nothing(int failed, Exception? why) =>
            [.. kinds.Select((kind, i) => i == failed ? new StepResult(i, kind, StepState.Failed, CommandErrors.Describe(why!, "shortcut.run")) : new StepResult(i, kind, StepState.Skipped))];
        try { return (await RunAsync(node, StepOrigin.Panel)).Steps; }
        // The person said no, or it runs already: an answer.
        catch (StartCancelledException) { return Nothing(-1, null); }
        catch (StepFailedException ex) { return Nothing(ex.Index, ex.Reason); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { return Nothing(0, ex); }
    }

    /// <summary>Nothing of a device's run goes on while Windows is locked, or once the device was removed, its rights changed or
    /// the way it came in by was switched off.</summary>
    private void StillAllowed(StepOrigin origin, Func<bool>? allowed)
    {
        if (origin != StepOrigin.Device) return;
        if (locked()) throw Remote.RemoteRefused.Locked();
        if (!allowed!()) throw Remote.RemoteRefused.NotGranted();
    }

    private async Task PauseAsync(TimeSpan time, StepOrigin origin, Func<bool>? allowed, CancellationToken cancel)
    {
        if (origin == StepOrigin.Panel) { await _delay(time, cancel); return; }
        for (var left = time; left > TimeSpan.Zero; left -= Glance)
        {
            await _delay(left < Glance ? left : Glance, cancel);
            StillAllowed(origin, allowed);
        }
    }

    private async Task<StepRun> RunAsync(StepEntry entry, StepOrigin origin, Func<bool>? allowed, StepConsent? consent, CancellationToken cancel)
    {
        for (var i = 0; i < entry.Steps.Count; i++)
            try { if (entry.Steps[i].Kind != "wait") await actions.CheckAsync(entry.Steps[i], origin); }
            catch (Exception ex) when (entry.Chain) { throw Failed(entry, i, ex); }
        // Null: nobody was asked, so nothing was shown that could have changed since.
        var shown = Approve(entry, origin, allowed, consent);
        var results = new List<StepResult>();
        var skipped = new List<string>();
        Exception? error = null;
        for (var i = 0; i < entry.Steps.Count; i++)
        {
            var step = entry.Steps[i];
            if (cancel.IsCancellationRequested) error ??= new StartCancelledException(Cancelled);
            if (error != null) { results.Add(new StepResult(i, step.Kind, StepState.Skipped)); continue; }
            Report(entry, i, StepState.Running);
            try
            {
                StillAllowed(origin, allowed);
                if (step.Kind == "wait") await PauseAsync(TimeSpan.FromSeconds(step.Number!.Value), origin, allowed, cancel);
                else
                {
                    if (shown != null && !shown.Holds(i, step)) throw new InvalidOperationException(Changed);
                    var missing = await actions.RunAsync(step, origin, cancel, () => StillAllowed(origin, allowed));
                    skipped.AddRange(missing);
                    if (missing.Count > 0) { results.Add(new StepResult(i, step.Kind, StepState.Partial)); Report(entry, i, StepState.Partial); continue; }
                }
                results.Add(new StepResult(i, step.Kind, StepState.Done));
                Report(entry, i, StepState.Done);
            }
            // Cancelled, or the person said no to a question of the step itself (a game from an imported profile): an answer, no
            // failure, and the interface knows it by its plain text.
            catch (OperationCanceledException ex) when (cancel.IsCancellationRequested || ex is StartCancelledException)
            {
                error = ex as StartCancelledException ?? new StartCancelledException(Cancelled);
                results.Add(new StepResult(i, step.Kind, StepState.Skipped));
                Report(entry, i, StepState.Skipped);
            }
            catch (Exception ex)
            {
                error = entry.Chain ? Failed(entry, i, ex) : ex;
                results.Add(new StepResult(i, step.Kind, StepState.Failed, CommandErrors.Describe(ex, "shortcut.run")));
                Report(entry, i, StepState.Failed);
            }
        }
        // Devices of an audio profile that were not there are no failure: said once everything ran.
        if (error == null && skipped.Count > 0)
            error = CommandErrors.Thrown(new InvalidOperationException($"Audioprofil nur teilweise angewendet, übersprungen: {string.Join(", ", skipped.Distinct(StringComparer.OrdinalIgnoreCase))}."));
        return new StepRun(results, error);
    }

    private static StepFailedException Failed(StepEntry entry, int index, Exception reason) => new(index + 1, entry.Steps[index].Row.Name, reason);
    private void Report(StepEntry entry, int index, StepState state) => Progress?.Invoke(new StepProgress(entry.Id, index, entry.Steps.Count, state));

    /// <summary>Asks where it has to be asked: here on the PC, or it was asked on the device (<paramref name="consent"/>). A yes makes
    /// what came from a file the person's own, on the list here and, through <see cref="Agreed"/>, in the profile. Gives what was
    /// shown, or null when nothing was asked.</summary>
    private StepConsent? Approve(StepEntry entry, StepOrigin origin, Func<bool>? allowed, StepConsent? consent)
    {
        if (Question(entry) is not { } question) return null;
        var off = false;
        if (origin == StepOrigin.Device)
        {
            if (consent?.Entry != entry.Content) throw Remote.RemoteRefused.AskAgain();
            // A yes that starts nothing any more must not make a stranger's steps the person's own.
            StillAllowed(origin, allowed);
        }
        else
        {
            consent = StepConsent.For(entry);
            var title = entry.Steps.Count > 1 ? Loc.T("Mehrere Schritte ausführen?", "Run several steps?") : Loc.T("Aktion ausführen?", "Run action?");
            var answer = ask(title, LaunchConfirmation.Rows(entry, actions.NameOf, question), question);
            if (!answer.Run) throw new StartCancelledException(Cancelled);
            off = answer.StopAsking && question.EveryTime;
        }
        // Changed while the question was open: the yes was to something else, and the next tap asks about what stands there now.
        if (!entry.Steps.Select((step, i) => consent!.Holds(i, step)).All(same => same)) throw new InvalidOperationException(Changed);
        if (question.Foreign.Count > 0) foreign.Agreed(entry);
        if (question.Foreign.Count > 0 || off) Agreed?.Invoke(new StepAgreement(entry.Id, entry.Steps, off));
        return consent;
    }
}