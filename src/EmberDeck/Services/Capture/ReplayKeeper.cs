namespace EmberDeck.Services.Capture;

/// <summary>What there is of the last seconds right now.</summary>
/// <param name="Clips">Whether clips work here, as far as anybody has tried.</param>
/// <param name="Since">Running: when the first of the kept seconds was recorded (ms since 1970).</param>
/// <param name="Held">Held: how many seconds are still there.</param>
/// <param name="MonitorId">The screen they come from.</param>
internal sealed record ReplayStatus(ReplayState State, ReplayReason? Reason, CaptureAbility Clips, long? Since, double? Held, string? MonitorId);

/// <summary>Carries out what <see cref="ReplayMachine"/> decides: starts, freezes and drops the recorder of the engine whenever the
/// world, the choices or the engine itself say something new. Every thread may call it and nobody waits: the slow work of the engine
/// runs on the pool, one start after the other. Seconds from before a lock never outlive it, however late the news of it comes.</summary>
internal sealed class ReplayKeeper : IAsyncDisposable
{
    /// <summary>A game draws, but Windows hands out no picture of it for so long: it does not share any.</summary>
    internal static readonly TimeSpan NoPictureAfter = TimeSpan.FromSeconds(3);
    private static readonly TimeSpan WatchPace = TimeSpan.FromSeconds(1);

    private readonly ICaptureEngine _engine;
    private readonly CaptureConfig _config;
    private readonly ICaptureWorld _world;
    private readonly TimeProvider _clock;
    private readonly long _zero;
    private readonly ReplayMachine _machine = new();
    /// <summary>Held only to decide, never while the engine is called or somebody is told.</summary>
    private readonly Lock _gate = new();

    private int _holds;
    private long _breaks;
    /// <summary>What a try has shown, and for which screen and quality: anything else has to be tried again.</summary>
    private (CaptureAbility Ability, string Screen, CaptureQuality Quality)? _tried;
    private ReplayStep _step = new(ReplayOrder.Keep, ReplayState.Off);
    private ReplayPlan? _plan;
    private IReplay? _replay;
    private CancellationTokenSource? _start;
    /// <summary>News that came before the recorder itself was handed over.</summary>
    private readonly List<ReplayNews> _early = [];
    private long? _since;
    private double? _held;
    private bool _still, _closed;
    /// <summary>The deck's screen when this run began.</summary>
    private string? _deck;
    /// <summary>The game on the recorded screen; stays for the end of it, until the seconds go.</summary>
    private string? _game;
    private ITimer? _due, _watch;
    /// <summary>Everything the engine has been asked for, in this order.</summary>
    private Task _life = Task.CompletedTask;
    private ReplayStatus _said;

    public ReplayKeeper(ICaptureEngine engine, CaptureConfig config, ICaptureWorld world, TimeProvider clock)
    {
        (_engine, _config, _world, _clock) = (engine, config, world, clock);
        _zero = clock.GetTimestamp();
        _breaks = world.Breaks;
        _said = Status;
    }

    /// <summary>The status is another one (any thread).</summary>
    public event Action? Changed;

    public ReplayStatus Status { get { lock (_gate) return Now(); } }
    private ReplayStatus Now()
    {
        var known = _engine.Clips != CaptureAbility.Unchecked ? _engine.Clips : _tried?.Ability ?? CaptureAbility.Unchecked;
        return new(_step.State, _step.Reason, known, _step.State == ReplayState.Running ? _since : null, _step.State == ReplayState.Held ? _held : null, _plan?.MonitorId);
    }

    /// <summary>How many seconds the longest clip has that anything can ask for; 0: nothing needs clips.</summary>
    public void Needs(int seconds) { lock (_gate) _holds = seconds; Look(); }

    /// <summary>The person has tapped: another try, whatever it was before.</summary>
    public void Retry() { lock (_gate) { _tried = null; _machine.Retry(Elapsed()); } Look(); }

    /// <summary>Windows may play on another output now.</summary>
    public void OutputChanged() { IReplay? replay; lock (_gate) replay = _replay; replay?.OutputChanged(); }

    /// <summary>Asks the table again. After every change of the world and the choices.</summary>
    public void Look()
    {
        bool games;
        ReplayStatus status;
        lock (_gate)
        {
            if (_closed) return;
            // The locks of the world and the choices are taken inside ours; neither of them ever calls from inside its own.
            var (wish, breaks) = (Wish(), _world.Breaks);
            // Locked and unlocked again before anybody said so: what was kept goes all the same.
            if (breaks != _breaks) { _breaks = breaks; Carry(_machine.Next(wish with { Locked = true }, Elapsed())); wish = Wish(); }
            Carry(_machine.Next(wish, Elapsed()));
            if (_plan != null && _world.Game is { } playing && playing.MonitorId == _plan.MonitorId) _game = playing.Title;
            else if (_step.State != ReplayState.Held) _game = null;
            games = wish is { Mode: CaptureMode.Games, Crashed: false, Seconds: > 0, Clips: CaptureAbility.Ok or CaptureAbility.Unchecked };
            status = Now();
            if (status == _said) { _world.Games(games); return; }
            _said = status;
        }
        _world.Games(games);
        Changed?.Invoke();
    }

    private TimeSpan Elapsed() => _clock.GetElapsedTime(_zero);

    /// <summary>While something is recorded, the deck as it was when that began: hiding it, showing it or moving it is no reason to throw
    /// the seconds away and look at another screen.</summary>
    private MonitorInfo? Screen(CaptureChoices choices) =>
        CaptureScreens.ForClips(choices.ClipScreen, _world.Game?.MonitorId, _world.Monitors, _plan != null && _step.State != ReplayState.Held ? _deck : _world.DeckMonitorId, choices.Screens);

    private ReplayWish Wish()
    {
        var choices = _config.Current;
        var screen = Screen(choices);
        var quality = screen == null || _holds <= 0 ? choices.Quality : CaptureSizes.Used(screen.Width, screen.Height, choices.Quality, _holds, _world.InstalledMemory);
        if (_tried is { } tried && screen != null && (tried.Screen != screen.Id || tried.Quality != quality)) _tried = null;
        var clips = _world.TestCopy ? CaptureAbility.TestCopy : _world.RemoteSession ? CaptureAbility.RemoteSession
            : _engine.Clips != CaptureAbility.Unchecked ? _engine.Clips : _tried?.Ability ?? CaptureAbility.Unchecked;
        return new(choices.Mode, choices.Crashed, clips, _holds, !_world.Unlocked || _world.Asleep, _world.Game != null, _world.OnBattery, _world.ScreensOn, screen?.Id, quality, choices.Sound);
    }

    /* ---------------- orders (under the lock, only handing work on) ---------------- */

    private void Carry(ReplayStep step)
    {
        switch (step.Order)
        {
            case ReplayOrder.Drop: End(); break;
            case ReplayOrder.Start: End(); Begin(step.Plan!, step.Run); break;
            case ReplayOrder.Freeze: Freeze(); break;
            case ReplayOrder.Trim: _plan = step.Plan; _replay?.Trim(step.Plan!.Seconds); break;
        }
        _step = step;
        _due?.Dispose();
        _due = step.Due is { } due ? _clock.CreateTimer(_ => Look(), null, due - Elapsed() is { } wait && wait > TimeSpan.Zero ? wait : TimeSpan.Zero, Timeout.InfiniteTimeSpan) : null;
    }

    /// <summary>Whatever is kept goes now, also a start that is still on its way.</summary>
    private void End()
    {
        _start?.Cancel();
        _watch?.Dispose();
        var old = _replay;
        (_start, _watch, _replay, _plan, _since, _held, _still) = (null, null, null, null, null, null, false);
        _early.Clear();
        if (old == null) return;
        var before = _life;
        _life = Task.Run(async () =>
        {
            // The seconds first: they do not wait for a driver that is still busy with something else.
            try { await old.DisposeAsync().ConfigureAwait(false); }
            catch (Exception ex) { Log.Error("capture-end", ex); }
            await before.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        });
    }

    private void Begin(ReplayPlan plan, int run)
    {
        var screen = _world.Monitors.FirstOrDefault(m => m.Id == plan.MonitorId);
        var game = _world.Game?.MonitorId == plan.MonitorId;
        var (start, before) = (new CancellationTokenSource(), _life);
        (_plan, _start, _deck) = (plan, start, _world.DeckMonitorId);
        _life = Task.Run(() => BeginAsync(before, plan, run, screen, game, start));
    }

    private async Task BeginAsync(Task before, ReplayPlan plan, int run, MonitorInfo? screen, bool game, CancellationTokenSource start)
    {
        await before.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        var stop = start.Token;
        IReplay? made = null;
        ReplayNews? wrong = null;
        CaptureAbility? can = null;
        try
        {
            stop.ThrowIfCancellationRequested();
            if (screen == null) wrong = ReplayNews.ScreenGone;
            else
            {
                can = await _engine.ProbeAsync(plan, screen, stop).ConfigureAwait(false);
                if (can == CaptureAbility.Ok) made = await _engine.StartAsync(plan, screen, game, news => Heard(run, news), stop).ConfigureAwait(false);
                else if (can == CaptureAbility.Unchecked) wrong = ReplayNews.Busy; // nobody could be asked: other programs use every place
            }
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
        catch (ReplayStartException ex) { wrong = ex.News; Log.Swallow("capture-start", ex.InnerException ?? ex); }
        // Whatever a driver comes up with: the key says that it did not work, and EmberDeck goes on.
        catch (Exception ex) { wrong = ReplayNews.Failed; Log.Error("capture-start", ex); }

        lock (_gate)
        {
            if (!_closed && _start == start)
            {
                if (can is { } known && known != CaptureAbility.Unchecked) _tried = (known, plan.MonitorId, plan.Quality);
                if (made != null)
                {
                    (_replay, made) = (made, null);
                    // Fewer are wanted since it was asked for.
                    if (_plan is { } now && now.Seconds < plan.Seconds) _replay.Trim(now.Seconds);
                    foreach (var news in _early) Take(run, news);
                    _early.Clear();
                    _watch = _clock.CreateTimer(_ => Watch(), null, WatchPace, WatchPace);
                }
            }
        }
        if (made != null) await made.DisposeAsync().ConfigureAwait(false); // nobody wants it any more
        if (wrong is { } failed) Heard(run, failed, handedOver: true);
        else Look();
    }

    private void Freeze()
    {
        if (_replay is not { } replay) return;
        _held = _since is { } since ? Math.Clamp((_clock.GetUtcNow().ToUnixTimeMilliseconds() - since) / 1000, 0, Math.Max(_holds, 1)) : 0;
        var before = _life;
        _life = Task.Run(async () =>
        {
            try { await replay.FreezeAsync().ConfigureAwait(false); }
            catch (Exception ex) { Log.Error("capture-freeze", ex); }
            await before.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        });
    }

    /// <summary>The engine says something, on a thread of its own.</summary>
    private void Heard(int run, ReplayNews news, bool handedOver = false)
    {
        try
        {
            if (news == ReplayNews.SoundLost) { Report.Breadcrumbs.Add("capture", "replay", "soundLost"); return; }
            lock (_gate)
            {
                if (_closed || run != _step.Run) return;
                if (_replay == null && !handedOver) { _early.Add(news); return; }
                Take(run, news);
            }
            if (news != ReplayNews.PictureBack) Report.Breadcrumbs.Add("capture", "replay", CaptureWords.Word(news));
            Look();
        }
        catch (Exception ex) { Log.Error("capture-news", ex); } // the engine must not end because of it
    }

    /// <summary>Under <see cref="_gate"/>.</summary>
    private void Take(int run, ReplayNews news)
    {
        if (news == ReplayNews.FirstPicture) _since ??= _clock.GetUtcNow().ToUnixTimeMilliseconds();
        _machine.News(run, news, Elapsed());
    }

    /// <summary>Once a second while something is kept. First the table again: Windows is asked whether it is locked, so the seconds go also
    /// when its news of a lock never comes. Then a game that draws and yet sends no picture.</summary>
    private void Watch()
    {
        Look();
        IReplay? replay; int run; bool still;
        lock (_gate) (replay, run, still) = (_step.State == ReplayState.Held ? null : _replay, _step.Run, _still);
        if (replay == null) return;
        var none = _world.GameDraws && _world.Game?.MonitorId == Status.MonitorId && replay.Still >= NoPictureAfter;
        if (none == still) return;
        lock (_gate) { if (_replay != replay) return; _still = none; }
        Heard(run, none ? ReplayNews.NoPicture : ReplayNews.PictureBack);
    }

    /* ---------------- a tap ---------------- */

    /// <summary>The seconds before the tap, as many as there are.</summary>
    /// <param name="tap">Performance counter in units of 100 ns (<see cref="Interop.SynchApi.Now"/>).</param>
    /// <returns>And the game they show, if one runs on that screen or has just ended there.</returns>
    /// <exception cref="CaptureException">NotReady: there is nothing yet. Locked: Windows was locked meanwhile.</exception>
    public async Task<(IReplayCut Cut, string? Game)> CutAsync(long tap, int seconds, CancellationToken cancel)
    {
        IReplay replay; string? game; long breaks;
        lock (_gate)
        {
            // Asked here again: the news of a lock may still be on its way.
            if (_replay == null || _since == null || _plan == null || _breaks != _world.Breaks || !_world.Unlocked) throw new CaptureException(CaptureError.NotReady);
            (replay, game, breaks) = (_replay, _game, _breaks);
        }
        var cut = await replay.CutAsync(tap, seconds, cancel).ConfigureAwait(false);
        if (_world.Breaks == breaks && _world.Unlocked) return (cut, game);
        cut.Dispose();
        throw new CaptureException(CaptureError.Locked);
    }

    public async ValueTask DisposeAsync()
    {
        Task life;
        lock (_gate)
        {
            if (!_closed) { End(); _closed = true; _due?.Dispose(); }
            life = _life; // whoever closes it a second time waits as well: the engine goes after it
        }
        _world.Games(false);
        await life.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
    }
}
