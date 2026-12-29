namespace EmberDeck.Services.Remote;

/// <summary>
/// One check of the diagnosis ("remote.diagnose"). New checks are classes of their own, listed in
/// <see cref="RemoteChecks.Standard"/> under their fixed id (<see cref="RemoteCheckIds"/>); the runner and the controller
/// stay as they are. A check reads what it needs from the context (the status, the refusals, the phones' reports, the
/// network and the firewall) or does its own probe; it returns only fixed words (<see cref="RemoteDiagnosticCheck.Of"/>).
/// It may throw or take long: the runner turns that into "unknown"/"check-failed" after <see cref="RemoteDiagnosisRunner.CheckTimeout"/>.
/// </summary>
public interface IRemoteCheck
{
    /// <summary>Its id of <see cref="RemoteCheckIds.All"/> (once per run).</summary>
    string Id { get; }
    Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext context, CancellationToken cancel);
}

/// <summary>What a check may read: the status as it was when the run started (without its diagnosis), the server's
/// refusals (null: the server was never built), the phones' reports of paired devices (newest first by time), the network and the firewall as the
/// controller has them, this EmberDeck.exe and whether it is a copy with its own data folder (its rule's name), and the
/// time.</summary>
public sealed record RemoteCheckContext(
    RemoteStatus Status, RemoteRefusalSnapshot? Refusals, IReadOnlyList<RemotePhoneReport> Phone,
    INetworkWatch Network, IFirewallRule Firewall, string Exe, bool Isolated, DateTimeOffset Now);

/// <summary>
/// Runs the checks one after the other on the thread pool, one run at a time. While it runs, the checks still to come
/// show "running"; each finished check is shown at once (<see cref="Changed"/>). A check that throws or exceeds
/// <see cref="CheckTimeout"/> is "unknown" with "check-failed" (only the exception's type is logged); a result with
/// another id than its check is refused the same way. Every check runs on a thread of its own from the pool, so one that
/// works synchronously (COM, WMI, the adapters) and hangs is left behind after the time limit: the run goes on and ends,
/// and a new run is possible. Until such a check has come back, later runs say "check-failed" for it at once instead of
/// tying up another thread. Thread-safe.
/// </summary>
public sealed class RemoteDiagnosisRunner : IDisposable
{
    public static readonly TimeSpan CheckTimeout = TimeSpan.FromSeconds(10);

    private readonly IReadOnlyList<IRemoteCheck> _checks;
    private readonly Func<DateTimeOffset> _now;
    private readonly TimeSpan _checkTimeout;
    private readonly TimeProvider _time;
    private readonly object _gate = new();
    private readonly CancellationTokenSource _stop = new();
    private RemoteDiagnosticCheck[] _results = [];
    private DateTimeOffset? _lastRun;
    private Task? _running;
    // Checks left behind after their time limit that have not come back yet (their ids).
    private readonly HashSet<string> _stuck = new(StringComparer.Ordinal);

    /// <param name="checkTimeout">The time limit of one check (default <see cref="CheckTimeout"/>; tests: shorter).</param>
    /// <param name="time">The timer of that limit (tests bring their own).</param>
    /// <exception cref="ArgumentException">A check with an id outside the contract, or two with the same id.</exception>
    public RemoteDiagnosisRunner(IEnumerable<IRemoteCheck> checks, Func<DateTimeOffset>? now = null, TimeSpan? checkTimeout = null, TimeProvider? time = null)
    {
        ArgumentNullException.ThrowIfNull(checks);
        var list = checks.ToList();
        if (list.Any(c => !RemoteCheckIds.All.Contains(c.Id))) throw new ArgumentException("A check has an id outside RemoteCheckIds.", nameof(checks));
        if (list.Select(c => c.Id).Distinct(StringComparer.Ordinal).Count() != list.Count) throw new ArgumentException("Two checks share an id.", nameof(checks));
        // The help's order, whatever the order of the list.
        _checks = [.. list.OrderBy(c => RemoteCheckIds.All.ToList().IndexOf(c.Id))];
        _now = now ?? (() => DateTimeOffset.UtcNow);
        _checkTimeout = checkTimeout ?? CheckTimeout;
        _time = time ?? TimeProvider.System;
        if (_checkTimeout <= TimeSpan.Zero) throw new ArgumentOutOfRangeException(nameof(checkTimeout));
    }

    /// <summary>A check finished, or a run started or ended (any thread).</summary>
    public event Action? Changed;

    public bool Running { get { lock (_gate) return _running != null; } }
    public DateTimeOffset? LastRun { get { lock (_gate) return _lastRun; } }
    public IReadOnlyList<RemoteDiagnosticCheck> Results { get { lock (_gate) return [.. _results]; } }

    /// <summary>The run under way (null: none); tests wait for it.</summary>
    public Task? Current { get { lock (_gate) return _running; } }

    /// <summary>Starts a run unless one is under way (then false). <paramref name="context"/> is read once, on the thread
    /// pool, when the run starts.</summary>
    public bool TryStart(Func<RemoteCheckContext> context)
    {
        ArgumentNullException.ThrowIfNull(context);
        lock (_gate)
        {
            if (_running != null || _stop.IsCancellationRequested) return false;
            _results = [.. _checks.Select(c => RemoteDiagnosticCheck.Of(c.Id, RemoteCheckStates.Running, RemoteCheckCodes.NotRun))];
            _running = Task.Run(() => RunAsync(context));
        }
        Raise();
        return true;
    }

    private async Task RunAsync(Func<RemoteCheckContext> context)
    {
        try
        {
            var ctx = context();
            for (var i = 0; i < _checks.Count; i++)
            {
                if (_stop.IsCancellationRequested) return;
                var result = await RunOne(_checks[i], ctx).ConfigureAwait(false);
                lock (_gate) _results[i] = result;
                Raise();
            }
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            // The context could not be read: every check still waiting says so.
            Log.Info("remote-diagnose", "context: " + ex.GetType().Name);
            lock (_gate)
                _results = [.. _results.Select(r => r.State == RemoteCheckStates.Running ? RemoteDiagnosticCheck.Of(r.Id, RemoteCheckStates.Unknown, RemoteCheckCodes.CheckFailed) : r)];
        }
        finally
        {
            lock (_gate)
            {
                _running = null;
                _lastRun = _now();
            }
            Raise();
        }
    }

    private async Task<RemoteDiagnosticCheck> RunOne(IRemoteCheck check, RemoteCheckContext context)
    {
        lock (_gate)
        {
            if (_stuck.Contains(check.Id))
            {
                Log.Info("remote-diagnose", check.Id + ": still stuck");
                return RemoteDiagnosticCheck.Of(check.Id, RemoteCheckStates.Unknown, RemoteCheckCodes.CheckFailed);
            }
        }
        using var limit = new CancellationTokenSource(_checkTimeout, _time);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token, limit.Token);
        try
        {
            // On the thread pool: a check that blocks before its first await (a COM or WMI call that hangs) would
            // otherwise hold this run before the time limit is even awaited (finding M3).
            var work = Task.Run(() => check.RunAsync(context, timeout.Token));
            var done = await Task.WhenAny(work, Task.Delay(Timeout.InfiniteTimeSpan, timeout.Token)).ConfigureAwait(false);
            if (done != work)
            {
                LeaveBehind(check.Id, work);
                Log.Info("remote-diagnose", check.Id + ": timeout");
                return RemoteDiagnosticCheck.Of(check.Id, RemoteCheckStates.Unknown, RemoteCheckCodes.CheckFailed);
            }
            var result = await work.ConfigureAwait(false);
            if (result is null || result.Id != check.Id || result.State == RemoteCheckStates.Running)
            {
                Log.Info("remote-diagnose", check.Id + ": wrong result");
                return RemoteDiagnosticCheck.Of(check.Id, RemoteCheckStates.Unknown, RemoteCheckCodes.CheckFailed);
            }
            return result;
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Info("remote-diagnose", check.Id + ": " + ex.GetType().Name);
            return RemoteDiagnosticCheck.Of(check.Id, RemoteCheckStates.Unknown, RemoteCheckCodes.CheckFailed);
        }
        finally
        {
            // Ends the waiting delay (and tells a check still running that it is no longer wanted).
            timeout.Cancel();
        }
    }

    /// <summary>A check past its time limit: its result no longer counts, and until it comes back later runs do not start
    /// it again. A late failure is logged by its type only.</summary>
    private void LeaveBehind(string id, Task<RemoteDiagnosticCheck> work)
    {
        lock (_gate) _stuck.Add(id);
        work.ContinueWith(t =>
        {
            lock (_gate) _stuck.Remove(id);
            if (t.IsFaulted) Log.Info("remote-diagnose", id + " (late): " + t.Exception!.GetBaseException().GetType().Name);
        }, CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
    }

    private void Raise()
    {
        try { Changed?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-diagnose", ex); }
    }

    /// <summary>EmberDeck closes: a run under way stops before its next check.</summary>
    public void Dispose()
    {
        lock (_gate) _stop.Cancel();
    }
}
