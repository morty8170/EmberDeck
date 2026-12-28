using System.Security.Cryptography;
using System.Text;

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
    Task<IReadOnlyList<string>> RunAsync(Step step, StepOrigin origin, CancellationToken cancel);
    /// <summary>The name the profile gives what a step only names by its id (an audio profile), for the question.</summary>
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
    : InvalidOperationException($"Schritt {number} („{name}“): {CommandErrors.Describe(reason, "shortcut.run")}", reason);

/// <summary>
/// Runs a shortcut, one action or a chain: read as a whole, every step checked before anything is asked or runs, one
/// question by risk (<see cref="StepEntry.Asks"/>), then the steps in order. The first one that fails ends the run, because
/// the next might reach the wrong window. What runs is exactly the parsed entry the question showed.
/// </summary>
/// <param name="ask">Title, rows, and whether a yes is kept for this content (LaunchConfirmation.Ask).</param>
/// <param name="locked">Whether Windows is locked; asked before each step of a device's run, because a pause can outlast the
/// unlocked session.</param>
/// <param name="delay">Waits (a fake in the tests).</param>
public sealed class StepRunner(IStepActions actions, StepApprovals approvals, Func<string, IReadOnlyList<LaunchConfirmation.Row>, bool, bool> ask,
    Func<bool> locked, Func<TimeSpan, CancellationToken, Task>? delay = null)
{
    internal const string Busy = "Dieser Shortcut läuft gerade noch.";
    internal const string Changed = "Das Skript hat sich geändert. Bitte noch einmal tippen.";
    /// <summary>A script larger than this is not read for its fingerprint: it asks every time.</summary>
    private const long MaxScript = 16_000_000;

    private readonly Func<TimeSpan, CancellationToken, Task> _delay = delay ?? Task.Delay;
    private readonly Dictionary<string, CancellationTokenSource> _running = new(StringComparer.Ordinal);
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, SemaphoreSlim> _turns = new(StringComparer.Ordinal);

    public event Action<StepProgress>? Progress;

    /// <summary>Ends a running chain before its next step (a pause ends at once). False when nothing with this id runs.</summary>
    public bool Cancel(string id)
    {
        lock (_running)
        {
            if (!_running.TryGetValue(id, out var run)) return false;
            run.Cancel();
            return true;
        }
    }

    public async Task<StepRun> RunAsync(JsonNode node, StepOrigin origin)
    {
        var entry = StepEntry.Parse(node);
        // A quiet single action may be tapped quickly: each tap counts, one after the other ("Lauter" starts from the volume the
        // tap before it set). Anything else runs, and asks, once at a time.
        if (!entry.Chain && entry.Asks == StepAsk.Never)
        {
            var turn = _turns.GetOrAdd(entry.Steps[0].Kind, _ => new SemaphoreSlim(1, 1));
            await turn.WaitAsync();
            try { return await RunAsync(entry, origin, CancellationToken.None); }
            finally { turn.Release(); }
        }
        var key = entry.Id ?? entry.Content;
        using var cancel = new CancellationTokenSource();
        lock (_running) if (!_running.TryAdd(key, cancel)) throw new StartCancelledException(Busy);
        try { return await RunAsync(entry, origin, cancel.Token); }
        finally { lock (_running) _running.Remove(key); }
    }

    private async Task<StepRun> RunAsync(StepEntry entry, StepOrigin origin, CancellationToken cancel)
    {
        for (var i = 0; i < entry.Steps.Count; i++)
            try { if (entry.Steps[i].Kind != "wait") await actions.CheckAsync(entry.Steps[i], origin); }
            catch (Exception ex) when (entry.Chain) { throw Failed(entry, i, ex); }
        var scripts = entry.Steps.Select(s => s.Kind == "script" ? Fingerprint(s.Target) : null).ToArray();
        if (origin == StepOrigin.Panel) Approve(entry, scripts);
        var results = new List<StepResult>();
        var skipped = new List<string>();
        Exception? error = null;
        for (var i = 0; i < entry.Steps.Count; i++)
        {
            var step = entry.Steps[i];
            if (cancel.IsCancellationRequested) error ??= new StartCancelledException("Aktion abgebrochen.");
            if (error != null) { results.Add(new StepResult(i, step.Kind, StepState.Skipped)); continue; }
            Report(entry, i, StepState.Running);
            try
            {
                if (origin == StepOrigin.Device && locked()) throw Remote.RemoteRefused.Locked();
                if (step.Kind == "wait") await _delay(TimeSpan.FromSeconds(step.Number!.Value), cancel);
                else
                {
                    if (step.Kind == "script" && Fingerprint(step.Target) != scripts[i]) throw new InvalidOperationException(Changed);
                    var missing = await actions.RunAsync(step, origin, cancel);
                    skipped.AddRange(missing);
                    if (missing.Count > 0) { results.Add(new StepResult(i, step.Kind, StepState.Partial)); Report(entry, i, StepState.Partial); continue; }
                }
                results.Add(new StepResult(i, step.Kind, StepState.Done));
                Report(entry, i, StepState.Done);
            }
            catch (OperationCanceledException) when (cancel.IsCancellationRequested)
            {
                error = new StartCancelledException("Aktion abgebrochen.");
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
            error = new InvalidOperationException($"Audioprofil nur teilweise angewendet, übersprungen: {string.Join(", ", skipped.Distinct(StringComparer.OrdinalIgnoreCase))}.");
        return new StepRun(results, error);
    }

    private static StepFailedException Failed(StepEntry entry, int index, Exception reason) => new(index + 1, entry.Steps[index].Row.Name, reason);
    private void Report(StepEntry entry, int index, StepState state) => Progress?.Invoke(new StepProgress(entry.Id, index, entry.Steps.Count, state));

    /// <summary>Asks on the PC where the entry's risk wants it. A yes is kept only for "once", and only for exactly this
    /// content, with the content of the scripts it starts.</summary>
    private void Approve(StepEntry entry, string?[] scripts)
    {
        var asks = entry.Asks;
        // A script that cannot be read or is too large has no content an answer could hold for.
        if (asks == StepAsk.Once && entry.Steps.Where((s, i) => s.Kind == "script" && scripts[i] == null).Any()) asks = StepAsk.Always;
        if (asks == StepAsk.Never) return;
        var content = StepApprovals.Hash(entry.Content, scripts);
        if (asks == StepAsk.Once && approvals.Contains(content)) return;
        var title = entry.Chain ? Loc.T("Aktionskette ausführen?", "Run action chain?") : Loc.T("Aktion ausführen?", "Run action?");
        if (!ask(title, LaunchConfirmation.Rows(entry, actions.NameOf), asks == StepAsk.Once)) throw new StartCancelledException("Aktion abgebrochen.");
        if (asks == StepAsk.Once) approvals.Remember(content);
    }

    private static string? Fingerprint(string path)
    {
        try
        {
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return file.Length > MaxScript ? null : Convert.ToHexString(SHA256.HashData(file));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { return null; }
    }
}

/// <summary>What the person agreed to on this PC, as SHA-256 of the exact content: a file of the host (step-approvals.json),
/// never part of the profile, because a profile can come from someone else. Unreadable or damaged: everything asks again.</summary>
public sealed class StepApprovals(string path)
{
    private const int Keep = 500;
    private List<string>? _known;

    /// <summary>The hash an answer is kept under. The leading line keeps it apart from any other hash and from a later form.</summary>
    internal static string Hash(string content, IReadOnlyList<string?> scripts) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("emberdeck-steps-1\n" + new JsonArray([.. scripts.Select(s => (JsonNode?)s)]).ToJsonString() + "\n" + content)));

    private List<string> Known()
    {
        if (_known != null) return _known;
        try
        {
            _known = File.Exists(path) && new FileInfo(path).Length < 200_000 && JsonNode.Parse(File.ReadAllText(path)) is JsonArray saved
                ? [.. saved.Select(Step.Text).OfType<string>().Where(h => h.Length == 64 && h.All(char.IsAsciiHexDigitUpper)).TakeLast(Keep)] : [];
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException) { _known = []; }
        return _known;
    }

    public bool Contains(string hash) { lock (this) return Known().Contains(hash); }

    public void Remember(string hash)
    {
        lock (this)
        {
            var known = Known();
            if (known.Contains(hash)) return;
            known.Add(hash);
            if (known.Count > Keep) known.RemoveRange(0, known.Count - Keep);
            try { AtomicFile.WriteAllText(path, new JsonArray([.. known.Select(h => (JsonNode)h)]).ToJsonString()); }
            // Kept for this run then; after a restart it asks again.
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("step-approvals", ex); }
        }
    }
}
