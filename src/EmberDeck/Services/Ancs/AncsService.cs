namespace EmberDeck.Services.Ancs;

/// <summary>How far the way to the iPhone is; one calm sentence each in the settings.</summary>
public enum AncsState
{
    /// <summary>Switched off: nothing runs.</summary>
    Off,
    NoBluetooth,
    RadioOff,
    NotPaired,
    /// <summary>The iPhone is there but shares no notifications with this PC.</summary>
    NotShared,
    /// <summary>The iPhone is not near (yet), or the connection was just lost.</summary>
    Looking,
    /// <summary>The iPhone is there; whether it shares is not known yet. Nothing comes so far.</summary>
    Connected,
    /// <summary>Notifications come.</summary>
    Ready,
    /// <summary>Something unexpected; it is tried again.</summary>
    Failed,
}

/// <summary>
/// The notifications of an iPhone over Bluetooth, without an app on it (ruling R21; experimental, read only): keeps the
/// connection, starts it anew with growing pauses, and hands what comes to the <see cref="PhoneInbox"/>. It does nothing at
/// all until <see cref="Start"/>, and <see cref="StopAsync"/> takes everything of the iPhone off the deck. All Bluetooth is
/// behind <see cref="IAncsLink"/>. The log gets the type of an unexpected error, never a name, identifier or text.
/// </summary>
public sealed class AncsService : IAsyncDisposable
{
    private static readonly TimeSpan[] Pauses = [.. new[] { 1, 2, 5, 15, 30, 60 }.Select(s => TimeSpan.FromSeconds(s))];
    /// <summary>A connection that held this long was a good one: the pauses start from the beginning.</summary>
    private static readonly TimeSpan Good = TimeSpan.FromSeconds(30);

    private readonly object _gate = new();
    private readonly Func<IAncsLink> _link;
    private readonly IAncsApps _apps;
    private readonly AncsShown _shown;
    private readonly TimeProvider _clock;
    private CancellationTokenSource? _stop;
    private Task _run = Task.CompletedTask, _ending = Task.CompletedTask;
    private TaskCompletionSource _wake = new();
    private AncsSession? _session;
    private AncsState _state;
    private int _tries;
    private bool _disposed;

    /// <param name="link">Makes a new connection; asked for each try.</param>
    /// <param name="inbox">Where the notices go.</param>
    /// <param name="apps">The person's choice; a change counts at once.</param>
    /// <param name="clock">The clock (tests).</param>
    public AncsService(Func<IAncsLink> link, PhoneInbox inbox, IAncsApps apps, TimeProvider? clock = null)
    {
        _link = link ?? throw new ArgumentNullException(nameof(link));
        _apps = apps ?? throw new ArgumentNullException(nameof(apps));
        _shown = new AncsShown(inbox ?? throw new ArgumentNullException(nameof(inbox)), apps);
        _clock = clock ?? TimeProvider.System;
        _apps.Changed += OnApps;
    }

    /// <summary>App names kept of this connection (tests).</summary>
    internal int NamesHeld { get { lock (_gate) return _session?.NamesHeld ?? 0; } }

    public AncsState State { get { lock (_gate) return _state; } }

    /// <summary><see cref="State"/> changed. Any thread.</summary>
    public event Action? Changed;

    /// <summary>The person switched it on. Safe to call when it runs.</summary>
    public void Start()
    {
        lock (_gate)
        {
            if (_disposed || _stop != null) return;
            _stop = new CancellationTokenSource();
            _tries = 0;
            var (before, stop) = (_ending, _stop.Token);
            _run = Task.Run(async () =>
            {
                await before.ConfigureAwait(false);
                await RunAsync(stop).ConfigureAwait(false);
            }, CancellationToken.None);
        }
    }

    /// <summary>Switched off: the connection ends and everything of the iPhone leaves the deck.</summary>
    public Task StopAsync()
    {
        lock (_gate)
        {
            if (_stop is { } stop) _ending = EndAsync(_run, stop);
            _stop = null;
            return _ending;
        }
    }

    private async Task EndAsync(Task run, CancellationTokenSource stop)
    {
        // Not inside the caller's lock.
        await Task.Yield();
        await stop.CancelAsync().ConfigureAwait(false);
        await run.ConfigureAwait(false);
        stop.Dispose();
        _shown.Clear();
        Set(AncsState.Off);
    }

    /// <summary>The PC came back from standby: look at once instead of waiting for the next try.</summary>
    public void Wake()
    {
        lock (_gate)
        {
            _tries = 0;
            _wake.TrySetResult();
            _session?.Probe();
        }
    }

    public async ValueTask DisposeAsync()
    {
        lock (_gate) _disposed = true;
        _apps.Changed -= OnApps;
        await StopAsync().ConfigureAwait(false);
    }

    private void OnApps()
    {
        _shown.Check();
        AncsSession? session;
        lock (_gate) session = _session;
        session?.Again();
    }

    private async Task RunAsync(CancellationToken stop)
    {
        Set(AncsState.Looking);
        while (!stop.IsCancellationRequested)
        {
            AncsLinkResult result;
            long? ready = null;
            try { result = await OnceAsync(() => ready = _clock.GetTimestamp(), stop).ConfigureAwait(false); }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                Log.Error("ancs", ex);
                result = AncsLinkResult.Failed;
            }
            Set(result switch
            {
                AncsLinkResult.NoBluetooth => AncsState.NoBluetooth,
                AncsLinkResult.RadioOff => AncsState.RadioOff,
                AncsLinkResult.NotPaired => AncsState.NotPaired,
                AncsLinkResult.NotShared => AncsState.NotShared,
                AncsLinkResult.Failed => AncsState.Failed,
                _ => AncsState.Looking,
            });
            Task wake;
            TimeSpan pause;
            lock (_gate)
            {
                if (ready is { } since && _clock.GetElapsedTime(since) >= Good) _tries = 0;
                pause = Pauses[Math.Min(_tries++, Pauses.Length - 1)];
                _wake = new(TaskCreationOptions.RunContinuationsAsynchronously);
                wake = _wake.Task;
            }
            try { await wake.WaitAsync(pause, _clock, stop).ConfigureAwait(false); }
            catch (TimeoutException) { /* the next try */ }
            catch (OperationCanceledException) { return; }
        }
    }

    /// <summary>One connection, from its making to its end.</summary>
    private async Task<AncsLinkResult> OnceAsync(Action ready, CancellationToken stop)
    {
        var link = _link();
        await using (link.ConfigureAwait(false))
        {
            // A call into Windows may ignore the wish to stop: nobody waits for it then, the link lets go of what comes late.
            var opened = await link.OpenAsync(stop).WaitAsync(stop).ConfigureAwait(false);
            if (opened != AncsLinkResult.Ok) return opened;
            // A state that names a reason stays while it is tried again, so nothing flickers in the settings.
            if (State == AncsState.Looking) Set(AncsState.Connected);
            var session = new AncsSession(link, _shown, _apps, _clock);
            lock (_gate) _session = session;
            try { return await session.RunAsync(() => { ready(); Set(AncsState.Ready); }, stop).ConfigureAwait(false); }
            finally { lock (_gate) _session = null; }
        }
    }

    private void Set(AncsState state)
    {
        lock (_gate)
        {
            if (_state == state) return;
            _state = state;
        }
        try { Changed?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("ancs", ex); }
    }
}
