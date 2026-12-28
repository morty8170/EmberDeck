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
    private const string Cancelled = "Aktion abgebrochen.";
    /// <summary>How long a pause of a device's run goes on before the device is looked at again.</summary>
    private static readonly TimeSpan Glance = TimeSpan.FromSeconds(1);
    /// <summary>A script larger than this is not read for its fingerprint: it asks every time.</summary>
    private const long MaxScript = 16_000_000;

    private readonly Func<TimeSpan, CancellationToken, Task> _delay = delay ?? Task.Delay;
    /// <summary>What runs or waits its turn, by the shortcut's id. More than one only for steps that count each tap.</summary>
    private readonly Dictionary<string, List<CancellationTokenSource>> _running = new(StringComparer.Ordinal);
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, SemaphoreSlim> _turns = new(StringComparer.Ordinal);

    public event Action<StepProgress>? Progress;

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

    /// <param name="allowed">For a device's run, and required there: whether the device is still paired with the same rights.
    /// Asked before each step and during a pause.</param>
    public async Task<StepRun> RunAsync(JsonNode node, StepOrigin origin, Func<bool>? allowed = null)
    {
        if (origin == StepOrigin.Device) ArgumentNullException.ThrowIfNull(allowed);
        var entry = StepEntry.Parse(node);
        // "Lauter" three times is three steps louder, one after the other (each starts from the volume the tap before it set).
        // Anything else runs, and asks, once at a time.
        var counts = !entry.Chain && entry.Asks == StepAsk.Never && entry.Steps[0].CountsEachTap;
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
            return await RunAsync(entry, origin, allowed, cancel.Token);
        }
        finally
        {
            turn?.Release();
            lock (_running) if (_running.TryGetValue(key, out var runs) && runs.Remove(cancel) && runs.Count == 0) _running.Remove(key);
        }
    }

    /// <summary>Nothing of a device's run goes on while Windows is locked, or once the device was removed or its rights
    /// changed.</summary>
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

    private async Task<StepRun> RunAsync(StepEntry entry, StepOrigin origin, Func<bool>? allowed, CancellationToken cancel)
    {
        for (var i = 0; i < entry.Steps.Count; i++)
            try { if (entry.Steps[i].Kind != "wait") await actions.CheckAsync(entry.Steps[i], origin); }
            catch (Exception ex) when (entry.Chain) { throw Failed(entry, i, ex); }
        var scripts = entry.Steps.Select(s => s.Kind == "script" ? ScriptState.Read(s.Target) : null).ToArray();
        if (origin == StepOrigin.Panel) Approve(entry, scripts);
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
                    if (step.Kind == "script" && (scripts[i] is not { } asked || ScriptState.Read(step.Target) != asked)) throw new InvalidOperationException(Changed);
                    var missing = await actions.RunAsync(step, origin, cancel);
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

    /// <summary>Asks on the PC where the entry's risk wants it. A yes is kept only for "once", and only for exactly this
    /// content, with the content of the scripts it starts.</summary>
    private void Approve(StepEntry entry, ScriptState?[] scripts)
    {
        var asks = entry.Asks;
        // A script that cannot be read or is too large has no content an answer could hold for.
        if (asks == StepAsk.Once && entry.Steps.Where((s, i) => s.Kind == "script" && scripts[i]?.Hash is null).Any()) asks = StepAsk.Always;
        if (asks == StepAsk.Never) return;
        var hashes = scripts.Select(s => s?.Hash).ToArray();
        var content = asks == StepAsk.Once ? approvals.Fingerprint(entry.Content, hashes) : null;
        if (content != null && approvals.Contains(content)) return;
        var title = entry.Chain ? Loc.T("Aktionskette ausführen?", "Run action chain?") : Loc.T("Aktion ausführen?", "Run action?");
        if (!ask(title, LaunchConfirmation.Rows(entry, actions.NameOf), content != null)) throw new StartCancelledException(Cancelled);
        // The file was busy before the question: perhaps not any more.
        if (asks == StepAsk.Once && (content ?? approvals.Fingerprint(entry.Content, hashes)) is { } agreed) approvals.Remember(agreed);
    }

    /// <summary>What a script file is right now, to notice that it changed between the question and the start: its content's
    /// hash, or, when it cannot be read or is too large, its length and time.</summary>
    private sealed record ScriptState(string? Hash, long Length, DateTime Written)
    {
        /// <summary>Null when not even that can be read: then it does not start.</summary>
        public static ScriptState? Read(string path)
        {
            try
            {
                using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                return file.Length > MaxScript ? new(null, file.Length, File.GetLastWriteTimeUtc(file.SafeFileHandle)) : new(Convert.ToHexString(SHA256.HashData(file)), 0, default);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { /* not readable: its length and time below */ }
            try { return new FileInfo(path) is { Exists: true } info ? new(null, info.Length, info.LastWriteTimeUtc) : null; }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { return null; }
        }
    }
}

/// <summary>What the person agreed to on this PC, as a keyed fingerprint (HMAC-SHA-256) of the exact content: a file of the
/// host (step-approvals.json), never part of the profile, because a profile can come from someone else. The key is random and
/// protected for this Windows account (DPAPI): without it a short text could be found by trying. Damaged or from another PC: a
/// new key, and everything asks again. Only busy (a virus scanner, a backup): nothing is known this time, and the file stays as
/// it is, so no answer in it is lost.</summary>
public sealed class StepApprovals(string path)
{
    private const int Keep = 500, KeyLength = 32;
    private static readonly byte[] Entropy = "emberdeck-step-approvals"u8.ToArray();
    private readonly Lock _gate = new();
    private List<string>? _known;
    private byte[] _key = [];

    /// <summary>What an answer is kept under; null while the file cannot be opened. The leading line keeps it apart from any
    /// other use and from a later form.</summary>
    internal string? Fingerprint(string content, IReadOnlyList<string?> scripts)
    {
        lock (_gate)
        {
            if (Known() is null) return null;
            return Convert.ToHexString(HMACSHA256.HashData(_key, Encoding.UTF8.GetBytes("emberdeck-steps-1\n" + new JsonArray([.. scripts.Select(s => (JsonNode?)s)]).ToJsonString() + "\n" + content)));
        }
    }

    /// <summary>The answers in the file, read once; null while it cannot be opened.</summary>
    private List<string>? Known()
    {
        if (_known != null) return _known;
        try
        {
            if (File.Exists(path) && new FileInfo(path).Length < 200_000 && JsonNode.Parse(File.ReadAllText(path)) is JsonObject saved
                && Step.Text(saved["key"]) is { } secret && saved["yes"] is JsonArray yes
                && ProtectedData.Unprotect(Convert.FromBase64String(secret), Entropy, DataProtectionScope.CurrentUser) is { Length: KeyLength } key)
            {
                _key = key;
                return _known = [.. yes.Select(Step.Text).OfType<string>().Where(h => h.Length == 64 && h.All(char.IsAsciiHexDigitUpper)).TakeLast(Keep)];
            }
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException) { /* deleted just now: a new key below */ }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("step-approvals", ex); return null; }
        catch (Exception ex) when (ex is JsonException or CryptographicException or FormatException or ArgumentException) { /* a new key below */ }
        _key = RandomNumberGenerator.GetBytes(KeyLength);
        return _known = [];
    }

    public bool Contains(string fingerprint) { lock (_gate) return Known()?.Contains(fingerprint) == true; }

    public void Remember(string fingerprint)
    {
        lock (_gate)
        {
            if (Known() is not { } known || known.Contains(fingerprint)) return;
            known.Add(fingerprint);
            if (known.Count > Keep) known.RemoveRange(0, known.Count - Keep);
            try
            {
                var secret = Convert.ToBase64String(ProtectedData.Protect(_key, Entropy, DataProtectionScope.CurrentUser));
                AtomicFile.WriteAllText(path, new JsonObject { ["key"] = secret, ["yes"] = new JsonArray([.. known.Select(h => (JsonNode)h)]) }.ToJsonString());
            }
            // Kept for this run then; after a restart it asks again.
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or CryptographicException) { Log.Error("step-approvals", ex); }
        }
    }
}
