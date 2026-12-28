namespace EmberDeck.Services;

// Who wants to know when a game starts, ends or moves to another monitor, and the lease that keeps the scan going while
// the regular update rests. The scan itself is in GameDetection.cs.
public sealed partial class GameService
{
    /// <summary>What a scan asks Windows and the libraries for; tests hand in their own.</summary>
    /// <param name="Processes">Every process with its windows, or null when Windows did not name them all.</param>
    /// <param name="MonitorId">The <see cref="MonitorInfo.Id"/> of a monitor handle, or null when it is gone.</param>
    internal sealed record Sight(Func<List<ProcessView>?> Processes, Func<IReadOnlyList<GameEntry>> Known, Func<string?> SteamApp,
        Func<GameEntry, string?> Artwork, Func<IntPtr, string?> MonitorId);

    /// <summary>How often a held lease (<see cref="Watch"/>) scans.</summary>
    internal static readonly TimeSpan WatchPace = TimeSpan.FromSeconds(2);

    private readonly Sight _sight;
    private readonly TimeProvider _clock;
    // Held during a whole scan: the regular update and a lease never scan at once, the second takes the first one's result.
    private readonly Lock _scanGate = new();
    // Only for the leases, never held during a scan, so taking or giving back a lease and closing never wait for Windows.
    private readonly Lock _leaseGate = new();
    private int _leases;
    private CancellationTokenSource? _watching;
    private volatile bool _disposed;

    public GameService() : this(null, TimeProvider.System) { }
    internal GameService(Sight? sight, TimeProvider clock)
    {
        _sight = sight ?? new Sight(Snapshot, Known, RunningSteamApp, Artwork, MonitorIdOf);
        _clock = clock;
    }

    /// <summary>A game started, ended (null), gave way to another one or moved to another monitor. Raised only after a scan
    /// that was completed: a time limit of the regular update or an error is never the end of a game. Other processes of
    /// the same game are no event (<see cref="Current"/> has them). Comes on a thread-pool thread while the scan is held,
    /// so events arrive in order; a listener must return quickly and never wait for another thread.</summary>
    public event Action<RunningGame?>? Changed;

    /// <summary>The result of the last completed scan, for a listener that comes while a game already runs: subscribe to
    /// <see cref="Changed"/> first, then read this.</summary>
    public RunningGame? Current => _runningGame;

    /// <summary>Told after every scan which frames the next one needs (FpsService.Want); see <see cref="Frames"/>.</summary>
    public Action<FrameLevel>? FramesWanted { get; set; }

    /// <summary>Keeps the scan at 2 s until the lease is disposed, also while the deck is hidden or the PC runs on
    /// battery. The regular update then takes these results instead of scanning itself. Without a lease only the regular
    /// update scans, at its own pace.</summary>
    public IDisposable Watch()
    {
        lock (_leaseGate)
        {
            if (_leases++ == 0 && !_disposed)
            {
                var stop = (_watching = new CancellationTokenSource()).Token;
                Task.Run(() => KeepScanningAsync(stop), CancellationToken.None).Forget("game-watch");
            }
        }
        return new Lease(this);
    }

    private sealed class Lease(GameService games) : IDisposable
    {
        private int _ended;
        public void Dispose() { if (Interlocked.Exchange(ref _ended, 1) == 0) games.EndLease(); }
    }

    private void EndLease() { lock (_leaseGate) if (--_leases == 0) StopWatching(); }
    private void StopWatching() { _watching?.Cancel(); _watching = null; }

    private async Task KeepScanningAsync(CancellationToken stop)
    {
        // One tick at a time: a scan that takes longer than the pace is followed by the next, never joined by it.
        using var timer = new PeriodicTimer(WatchPace, _clock);
        try
        {
            do
            {
                try { lock (_scanGate) if (!stop.IsCancellationRequested) ScanNow(); }
                catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("game-watch", ex); }
            }
            while (await timer.WaitForNextTickAsync(stop).ConfigureAwait(false));
        }
        catch (OperationCanceledException) { /* the last lease was given back, or EmberDeck closes */ }
    }

    private static bool Differs(RunningGame? before, RunningGame? now) => before?.Id != now?.Id || before?.MonitorId != now?.MonitorId;

    private void Report(RunningGame? game)
    {
        if (_disposed) return;
        foreach (var listener in Changed?.GetInvocationList() ?? [])
        {
            try { ((Action<RunningGame?>)listener)(game); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("game-changed", ex); }
        }
    }

    /// <summary>The windows of one process: whether one covers its whole monitor, and where the largest is.</summary>
    internal readonly record struct WindowView(bool Full, IntPtr Monitor, long Area)
    {
        /// <summary>Together with another window. Equally large ones are decided by the monitor, not by their order: Windows
        /// lists the front window first, and that changes with every click.</summary>
        public WindowView With(WindowView other)
        {
            var larger = other.Area > Area || (other.Area == Area && other.Monitor < Monitor) ? other : this;
            return larger with { Full = Full || other.Full };
        }
    }

    /// <summary>The monitor of the largest window among all processes of a game, or 0 while it has none. Equally large ones:
    /// the detected process first.</summary>
    internal static IntPtr MonitorOf(IReadOnlyList<ProcessView> processes, IReadOnlyCollection<int> family, int detected) =>
        processes.Where(p => p.Area > 0 && family.Contains(p.Pid))
            .OrderByDescending(p => p.Area).ThenByDescending(p => p.Pid == detected).ThenBy(p => p.Pid)
            .Select(p => p.Monitor).FirstOrDefault();
}
