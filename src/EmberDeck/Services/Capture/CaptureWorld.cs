namespace EmberDeck.Services.Capture;

/// <summary>Everything from outside that decides about captures, so tests need no Windows. Free space is asked by
/// <see cref="CaptureFiles"/>.</summary>
internal interface ICaptureWorld
{
    IReadOnlyList<MonitorInfo> Monitors { get; }
    /// <summary>The screen the deck fills; null while it is hidden or a window among others.</summary>
    string? DeckMonitorId { get; }
    /// <summary>The screen of the last window of another program in front.</summary>
    string? FrontMonitorId { get; }
    (string Title, string MonitorId, bool InFront)? Game { get; }
    bool Unlocked { get; }
    /// <summary>Goes up by one with every lock, unlock and change of user, before <see cref="Changed"/>. The news of a lock may
    /// arrive only when the person is already back; whoever compares this number notices the break all the same. Takes no lock.</summary>
    long Breaks { get; }
    bool Asleep { get; }
    bool ScreensOn { get; }
    bool OnBattery { get; }
    /// <summary>The game draws pictures right now (its frame rate was measured a moment ago).</summary>
    bool GameDraws { get; }
    /// <summary>Somebody waits for games: they are looked for every two seconds, also while the deck is hidden.</summary>
    void Games(bool wanted);
    bool RemoteSession { get; }
    /// <summary>A copy driven by a program (--inspect-ui): it captures nothing, so no test can photograph somebody's screen.</summary>
    bool TestCopy { get; }
    long InstalledMemory { get; }
    event Action? Changed;
}

/// <summary>The world as the window reports it, one line per event there. Any thread; <see cref="Changed"/> only when something is
/// different from before.</summary>
/// <param name="presence">Asked anew every time: only Windows knows whether it is locked (<see cref="SessionLock.Presence"/>).</param>
/// <param name="front">Asked when a capture without a key starts.</param>
/// <param name="watch">Keeps the search for games going until it is disposed (<see cref="GameService.Watch"/>).</param>
internal sealed class CaptureWorld(Func<SessionPresence> presence, bool testCopy, Func<string?> front, Func<bool> remoteSession, long installedMemory, Func<IDisposable>? watch = null) : ICaptureWorld
{
    /// <summary>A measured frame rate counts for so long (ms): the regular update may rest.</summary>
    private const long Fresh = 5000;
    private long _drewAt = long.MinValue / 2;
    private readonly Lock _leaseGate = new();
    private IDisposable? _lease;
    private readonly object _gate = new();
    private MonitorInfo[] _monitors = [];
    private string? _deck;
    private (string, string, bool)? _game;
    private bool _asleep, _dark, _battery;
    private long _breaks;

    public IReadOnlyList<MonitorInfo> Monitors { get { lock (_gate) return _monitors; } }
    public string? DeckMonitorId { get { lock (_gate) return _deck; } }
    public string? FrontMonitorId => front();
    public (string Title, string MonitorId, bool InFront)? Game { get { lock (_gate) return _game; } }
    public bool Unlocked => presence() == SessionPresence.Unlocked;
    public long Breaks => Interlocked.Read(ref _breaks);
    public bool Asleep { get { lock (_gate) return _asleep; } }
    public bool ScreensOn { get { lock (_gate) return !_dark; } }
    public bool OnBattery { get { lock (_gate) return _battery; } }
    public bool GameDraws => Environment.TickCount64 - Interlocked.Read(ref _drewAt) < Fresh;
    /// <summary>The frame rate of the running game was measured; null: it draws nothing.</summary>
    public void Frames(int? perSecond) => Interlocked.Exchange(ref _drewAt, perSecond > 5 ? Environment.TickCount64 : long.MinValue / 2);
    public void Games(bool wanted)
    {
        lock (_leaseGate)
        {
            if (wanted) { _lease ??= watch?.Invoke(); return; }
            _lease?.Dispose();
            _lease = null;
        }
    }
    public bool RemoteSession => remoteSession();
    public bool TestCopy => testCopy;
    public long InstalledMemory => installedMemory;
    public event Action? Changed;

    /// <summary>The connected screens, at the start and after every change.</summary>
    public void Screens(IReadOnlyList<MonitorInfo> monitors)
    {
        lock (_gate) { if (_monitors.SequenceEqual(monitors)) return; _monitors = [.. monitors]; }
        Changed?.Invoke();
    }
    public void Deck(string? monitorId) => Set(ref _deck, monitorId);
    /// <summary>The screens were switched on or off to save power.</summary>
    public void Lights(bool on) => Set(ref _dark, !on);
    public void Battery(bool on) => Set(ref _battery, on);
    public void Sleep() => Set(ref _asleep, true);
    public void Awake() => Set(ref _asleep, false);
    /// <summary>Null: no game runs.</summary>
    public void Playing((string Title, string MonitorId, bool InFront)? game) => Set(ref _game, game);
    /// <summary>Windows was locked, unlocked or left to somebody else.</summary>
    public void Session()
    {
        Interlocked.Increment(ref _breaks);
        Changed?.Invoke();
    }

    private void Set<T>(ref T field, T value)
    {
        lock (_gate) { if (EqualityComparer<T>.Default.Equals(field, value)) return; field = value; }
        Changed?.Invoke();
    }
}
