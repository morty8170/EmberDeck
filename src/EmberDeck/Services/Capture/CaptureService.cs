namespace EmberDeck.Services.Capture;

/// <summary>The only entrance for the rest of the program: every tap, keyboard shortcut, step and device comes here, and what a
/// key shows goes out as one state. Screenshots, and the last seconds that <see cref="ReplayKeeper"/> keeps. Runs on the thread pool: the dashboard's thread
/// never waits for it. One lock for its own few fields, never held while the engine, a file, the clipboard or a listener is
/// called.</summary>
/// <param name="clock">For times, and for how long something waits.</param>
internal sealed class CaptureService : IAsyncDisposable
{
    /// <summary>How long a capture waits that could not be saved.</summary>
    public static readonly TimeSpan Waits = TimeSpan.FromMinutes(10);
    /// <summary>The key of a capture that no key of a card stands for (a keyboard shortcut on a screen without one).</summary>
    public const string NoKey = "shot";
    /// <summary>A finger that drums must not fill the memory: a picture of a large screen has 30 MB.</summary>
    private const int MostAtOnce = 4, MostWaiting = 3;
    /// <summary>So many of them for all devices together: while a drive hangs, a phone must not take every place from the person.</summary>
    private const int MostByDevices = 2;
    private static readonly TimeSpan CloseLimit = TimeSpan.FromSeconds(5);

    /// <summary>A capture on its way.</summary>
    /// <param name="breaks"><see cref="ICaptureWorld.Breaks"/> when it was asked for.</param>
    private sealed class Running(string id, CaptureKind kind, string key, long at, long breaks, bool byDevice) { public bool ByDevice => byDevice; public string Id => id; public CaptureKind Kind => kind; public string Key => key; public long At => at; public long Breaks => breaks; public bool Seen; }
    /// <summary>A finished capture and everything its file needs, so it can be written again.</summary>
    /// <param name="ByDevice">A phone or tablet asked: the clipboard stays as it is, more room stays on the drive, and nothing of
    /// the person's makes way for it.</param>
    /// <param name="Png">A screenshot; that is small.</param>
    /// <param name="Cut">A clip; its seconds stay in memory until this is disposed.</param>
    private sealed record Finished(string Id, CaptureKind Kind, string Key, DateTimeOffset At, int Width, int Height, double? Seconds, bool Black, byte[] Preview, string? Game, bool ByDevice, long Bytes, byte[]? Png = null, IReplayCut? Cut = null) : IDisposable
    {
        public Task WriteAsync(string part, CancellationToken cancel) => Cut != null ? Cut.WriteAsync(part, cancel) : File.WriteAllBytesAsync(part, Png!, cancel);
        public CapturedPicture Picture() => Cut?.Picture ?? CaptureImages.Read(Png!);
        public void Dispose() => Cut?.Dispose();
    }
    private sealed record Unsaved(Finished Capture, CaptureError Error);

    /// <summary>A second tap on the same clip key within this time is a finger that bounced.</summary>
    internal static readonly TimeSpan Bounce = TimeSpan.FromSeconds(1);

    private readonly ICaptureEngine _engine;
    private readonly CaptureConfig _config;
    private readonly CaptureFiles _files;
    private readonly CaptureLibrary _library;
    private readonly ICaptureShell _shell;
    private readonly ICaptureWorld _world;
    private readonly TimeProvider _clock;
    private readonly ReplayKeeper _keeper;
    private readonly IAreaPicker? _area;
    /// <summary>Somebody is choosing an area: since when, on which screens, and how to end it.</summary>
    private sealed record Choosing(long At, long Breaks, IReadOnlyList<MonitorInfo> Screens, CancellationTokenSource Stop)
    {
        public void End() { try { Stop.Cancel(); } catch (ObjectDisposedException) { /* it has just ended by itself */ } }
    }
    private Choosing? _choosing;
    /// <summary>One clip is written at a time; the next one waits with its seconds already cut out.</summary>
    private readonly SemaphoreSlim _writing = new(1);
    private readonly CancellationTokenSource _ending = new();
    private readonly object _gate = new();
    private readonly List<Running> _running = [];
    private readonly HashSet<Task> _work = [];
    private CaptureResult? _result;
    /// <summary>What could not be saved, the newest last; all of them wait until the same moment.</summary>
    private readonly List<Unsaved> _waiting = [];
    private readonly Func<string, JsonNode?, bool?>? _hasKey;
    private DateTimeOffset _until;
    private int _turn;
    private ITimer? _over;
    private CaptureItem? _last;
    private bool _closed;
    /// <summary>What <see cref="RetryAsync"/> is writing right now: nobody takes it away meanwhile.</summary>
    private Finished? _again;
    private (string Key, DateTimeOffset At) _clipped;
    private int _holds;
    private long _breaks, _since;
    /// <summary>For the problem report: what went wrong last.</summary>
    private CaptureError? _lastError;
    private string _sent;
    /// <summary>The looks at the state are numbered: of two at the same time the later one counts, whichever ends first.</summary>
    private long _looks, _sentLook;
    private long _version;

    /// <param name="area">Lets the person choose a part of a screen; null: not possible here.</param>
    /// <param name="hasKey">Whether a paired device has the clip key of its Gaming page, with this profile; null: nobody can say right now.</param>
    public CaptureService(ICaptureEngine engine, CaptureConfig config, CaptureFiles files, CaptureLibrary library, ICaptureShell shell, ICaptureWorld world, TimeProvider clock, IAreaPicker? area = null,
        Func<string, JsonNode?, bool?>? hasKey = null)
    {
        _hasKey = hasKey;
        _area = area;
        (_engine, _config, _files, _library, _shell, _world, _clock) = (engine, config, files, library, shell, world, clock);
        (_breaks, _since) = (world.Breaks, Now());
        _keeper = new ReplayKeeper(engine, config, world, clock);
        _sent = State().ToJsonString();
        world.Changed += WorldChanged;
        library.Changed += LibraryChanged;
        _keeper.Changed += Touch;
    }

    /// <summary>The state is another one (any thread).</summary>
    public event Action? Changed;
    public long Version => Interlocked.Read(ref _version);

    /* ---------------- a screenshot ---------------- */

    /// <summary>Takes a picture of a whole screen now. The state follows every step; the task ends when the file exists and is
    /// copied, or with the reason why not. It never fails.</summary>
    /// <param name="key">"screen:main" or "screen:" and 16 hex; null: the screen of the window in front.</param>
    /// <exception cref="ArgumentException">Another key.</exception>
    public Task<CaptureResult> ShotAsync(string? key, CaptureOrigin origin)
    {
        if (key != null && !(CaptureNeeds.IsKey(key) && key.StartsWith("screen:", StringComparison.Ordinal))) throw new ArgumentException("No key of a screen.", nameof(key));
        var (now, breaks) = (_clock.GetUtcNow(), _world.Breaks);
        // What is refused leaves no trace on the key: nobody sees the deck then, and later it would only puzzle.
        if (Refusal() is { } no) return Task.FromResult(new CaptureResult(key ?? NoKey, now.ToUnixTimeMilliseconds(), Error: no));

        var (monitors, deck, saved) = (_world.Monitors, _world.DeckMonitorId, _config.Current.Screens);
        var main = CaptureScreens.MainScreen(monitors, deck);
        var screen = key != null ? CaptureScreens.Of(key, monitors, deck, saved) : monitors.FirstOrDefault(m => m.Id == _world.FrontMonitorId) ?? main;
        key ??= screen == null || screen == main ? "screen:main" : CaptureScreens.Connected(saved, monitors).FirstOrDefault(s => s.Value == screen).Key is { } known ? "screen:" + known : NoKey;
        if (screen == null) return Task.FromResult(Say(new CaptureResult(key, now.ToUnixTimeMilliseconds(), Error: CaptureError.NoScreen), breaks));

        return Shoot(key, screen, origin, now, breaks, cancel => _engine.TakeAsync(screen, cancel));
    }

    /// <param name="take">The picture; what happens with it afterwards is always the same.</param>
    private Task<CaptureResult> Shoot(string key, MonitorInfo screen, CaptureOrigin origin, DateTimeOffset now, long breaks, Func<CancellationToken, Task<CapturedPicture>> take)
    {
        var game = _world.Game is { } playing && playing.MonitorId == screen.Id ? playing.Title : null;
        var one = new Running(CaptureLibrary.NewId(), CaptureKind.Shot, key, now.ToUnixTimeMilliseconds(), breaks, origin == CaptureOrigin.Device);
        Task<CaptureResult> task;
        lock (_gate)
        {
            if (_closed) return Task.FromResult(new CaptureResult(key, one.At, Error: CaptureError.Failed));
            if (_running.Count >= MostAtOnce || (one.ByDevice && _running.Count(r => r.ByDevice) >= MostByDevices)) return Task.FromResult(new CaptureResult(key, one.At, Error: CaptureError.TooFast));
            Begin(one);
            task = Task.Run(() => ShootAsync(one, take, game, now));
            Track(task);
        }
        Touch();
        return task;
    }

    /// <summary>A tap answers the error of the one before on the same key. Under <see cref="_gate"/>.</summary>
    private void Begin(Running one)
    {
        _running.Add(one);
        if (_result is { Error: not null } said && said.Key == one.Key) _result = null;
    }

    private async Task<CaptureResult> ShootAsync(Running one, Func<CancellationToken, Task<CapturedPicture>> take, string? game, DateTimeOffset at)
    {
        CaptureResult result;
        var (kept, saved) = (false, false);
        CapturedPicture? picture = null;
        try
        {
            picture = await take(_ending.Token).ConfigureAwait(false);
            var small = CaptureImages.Smaller(picture, CaptureLibrary.SmallEdge);
            var preview = CaptureImages.Jpeg(small, CaptureLibrary.SmallEdge, CaptureLibrary.SmallQuality);
            _library.Show(one.Id, preview);
            one.Seen = true;
            Touch();
            var png = CaptureImages.Png(picture);
            var finished = new Finished(one.Id, CaptureKind.Shot, one.Key, at, picture.Width, picture.Height, null, CaptureImages.IsBlack(small), preview, game, one.ByDevice, png.Length, Png: png);
            var (item, error) = await SaveAsync(finished, one.ByDevice, OwnFolder(finished.Kind)).ConfigureAwait(false);
            kept = saved = item != null;
            if (item == null) { kept = Wait(finished, error); result = Result(finished, error: error); }
            else result = Done(finished, item, picture, one.Breaks);
        }
        // Whatever a driver, Windows' picture parts or the memory come up with: the key says it, and EmberDeck goes on.
        catch (Exception ex)
        {
            var error = (ex as CaptureException)?.Error ?? CaptureError.Failed;
            if (ex is not (CaptureException or OperationCanceledException)) Log.Error("capture", ex);
            result = new CaptureResult(one.Key, Now(), Error: error);
        }
        if (!kept) _library.Hide(one.Id);
        Report.Breadcrumbs.Add("capture", "shot", result.Error is { } wrong ? CaptureWords.Word(wrong) : "ok");
        lock (_gate) _running.Remove(one);
        Say(result, one.Breaks);
        if (saved && picture != null) Large(one.Id, picture);
        return result;
    }

    /* ---------------- an area or a window ---------------- */

    /// <summary>The key of a card for it.</summary>
    public const string AreaKey = "area";
    /// <summary>Longer than this nobody chooses; and how often the line that explains it is shown.</summary>
    internal static readonly TimeSpan ChooseWithin = TimeSpan.FromSeconds(60);
    private const int Hints = 5;

    /// <summary>Lets the person choose at the PC, on the screens as they are now, and saves that like a screenshot. With a game in front
    /// nothing may lie over it: then it is the whole screen of the game, and the key says so before. The state says the rest; the task
    /// ends when nothing is on its way any more. It never fails.</summary>
    /// <returns>Null: nothing was taken.</returns>
    public Task<CaptureResult?> AreaAsync()
    {
        var (now, breaks) = (_clock.GetUtcNow(), _world.Breaks);
        CaptureResult No(CaptureError error) => new(AreaKey, now.ToUnixTimeMilliseconds(), Error: error);
        if (_area == null || Refusal() != null) return Task.FromResult<CaptureResult?>(null);
        var (monitors, deck) = (_world.Monitors, _world.DeckMonitorId);
        async Task<CaptureResult?> Whole(MonitorInfo screen) => await Shoot(AreaKey, screen, CaptureOrigin.Card, now, breaks, cancel => _engine.TakeAsync(screen, cancel)).ConfigureAwait(false);
        if (_world.Game is { InFront: true } game && monitors.FirstOrDefault(m => m.Id == game.MonitorId) is { } playing) return Whole(playing);
        // Not over a deck that fills its screen, or its own key could not cancel it any more; unless it is the only screen. Over a deck in
        // a window it lies like over every other one: Escape, the right mouse button and the minute end it there.
        IReadOnlyList<MonitorInfo> screens = monitors.Count > 1 ? [.. monitors.Where(m => m.Id != deck)] : monitors;
        if (screens.Count == 0) return Task.FromResult<CaptureResult?>(Say(No(CaptureError.NoScreen), breaks));

        Task<CaptureResult?> task;
        lock (_gate)
        {
            if (_closed || _choosing != null) return Task.FromResult<CaptureResult?>(null);
            if (_result is { Error: not null, Key: AreaKey }) _result = null;
            var choosing = _choosing = new Choosing(now.ToUnixTimeMilliseconds(), breaks, monitors, CancellationTokenSource.CreateLinkedTokenSource(_ending.Token));
            task = Task.Run(() => ChooseAsync(choosing, screens, now));
            Track(task);
        }
        Touch();
        return task;
    }

    /// <summary>Ends the choosing: the key was tapped again.</summary>
    public void Cancel() { Choosing? choosing; lock (_gate) choosing = _choosing; choosing?.End(); }

    private async Task<CaptureResult?> ChooseAsync(Choosing choosing, IReadOnlyList<MonitorInfo> screens, DateTimeOffset at)
    {
        AreaPick? pick = null;
        CaptureError? error = null;
        try
        {
            using var late = _clock.CreateTimer(_ => choosing.End(), null, ChooseWithin, Timeout.InfiniteTimeSpan);
            // The windows in the same moment as the pictures: what is seen is what a click takes.
            var windows = _area!.Windows();
            var taken = await Task.WhenAll(screens.Select(async screen =>
            {
                try { return new AreaStill(screen, await _engine.TakeAsync(screen, choosing.Stop.Token).ConfigureAwait(false)); }
                catch (CaptureException ex) { Log.Swallow("capture-area", ex); return null; } // the others can still be chosen from
            })).ConfigureAwait(false);
            var stills = taken.OfType<AreaStill>().ToArray();
            if (stills.Length == 0) error = CaptureError.Failed;
            else
            {
                var hint = _config.Current.AreaHints < Hints;
                if (hint) _config.Update(c => c with { AreaHints = c.AreaHints + 1 });
                pick = await _area.PickAsync(stills, windows, hint, choosing.Stop.Token).ConfigureAwait(false);
            }
        }
        catch (OperationCanceledException) { /* cancelled before anything was shown: nothing was taken */ }
        catch (Exception ex) { Log.Error("capture-area", ex); error = CaptureError.Failed; }
        lock (_gate) _choosing = null;
        choosing.Stop.Dispose();
        Report.Breadcrumbs.Add("capture", "area", pick != null ? "chosen" : error is { } wrong ? CaptureWords.Word(wrong) : "cancelled");
        if (error is { } said) return Say(new CaptureResult(AreaKey, Now(), Error: said), choosing.Breaks);
        // Locked in the last moment: the still is from before that.
        if (pick == null || _world.Breaks != choosing.Breaks) { Touch(); return null; }
        return await Shoot(AreaKey, pick.From.Screen, CaptureOrigin.Card, at, choosing.Breaks, _ => Task.FromResult(pick.Cut())).ConfigureAwait(false);
    }

    /* ---------------- the last seconds as a clip ---------------- */

    /// <summary>Saves the last seconds, as many as there are. The state follows every step; the task ends when the file exists, or with
    /// the reason why not. It never fails. The seconds end now: call it at the tap, on any thread.</summary>
    /// <param name="seconds"><see cref="CaptureNeeds.IsLength"/>; null: the longest that is kept, or what the person has chosen for the
    /// keyboard shortcut.</param>
    /// <exception cref="ArgumentException">Another length.</exception>
    public Task<CaptureResult> ClipAsync(int? seconds, CaptureOrigin origin)
    {
        if (origin == CaptureOrigin.Key) seconds ??= _config.Current.ClipLength;
        if (seconds is { } asked && !CaptureNeeds.IsLength(asked)) throw new ArgumentException("No length of a clip.", nameof(seconds));
        var (tap, now, breaks) = (Interop.SynchApi.Now, _clock.GetUtcNow(), _world.Breaks);
        int holds; lock (_gate) holds = _holds;
        var length = seconds ?? (holds > 0 ? holds : CaptureNeeds.Usual);
        var key = $"clip:{length}";
        CaptureResult No(CaptureError error) => new(key, now.ToUnixTimeMilliseconds(), Error: error);
        if (Refusal() is { } no) return Task.FromResult(No(no));
        // Off, waiting for a game, paused: a key on the card says so already, and a shortcut's step has words of its own. The keyboard has
        // nothing that could show it, so the state tells every press.
        if (_keeper.Status.State is ReplayState.Off or ReplayState.Waiting or ReplayState.Paused or ReplayState.Failed)
            return Task.FromResult(origin == CaptureOrigin.Key ? Say(No(CaptureError.NotReady), breaks) : No(CaptureError.NotReady));

        var one = new Running(CaptureLibrary.NewId(), CaptureKind.Clip, key, now.ToUnixTimeMilliseconds(), breaks, origin == CaptureOrigin.Device);
        Task<CaptureResult> task;
        lock (_gate)
        {
            if (_closed) return Task.FromResult(No(CaptureError.Failed));
            if (_clipped.Key == key && now - _clipped.At < Bounce) return Task.FromResult(No(CaptureError.TooFast));
            if (_running.Count >= MostAtOnce || (one.ByDevice && _running.Count(r => r.ByDevice) >= MostByDevices)) return Task.FromResult(No(CaptureError.TooFast));
            _clipped = (key, now);
            Begin(one);
            task = Task.Run(() => CutAsync(one, tap, length, now));
            Track(task);
        }
        Touch();
        return task;
    }

    private async Task<CaptureResult> CutAsync(Running one, long tap, int seconds, DateTimeOffset at)
    {
        CaptureResult result;
        var (kept, saved) = (false, false);
        IReplayCut? cut = null;
        try
        {
            (cut, var game) = await _keeper.CutAsync(tap, seconds, _ending.Token).ConfigureAwait(false);
            var small = CaptureImages.Smaller(cut.Picture, CaptureLibrary.SmallEdge);
            var preview = CaptureImages.Jpeg(small, CaptureLibrary.SmallEdge, CaptureLibrary.SmallQuality);
            _library.Show(one.Id, preview);
            one.Seen = true;
            Touch();
            var finished = new Finished(one.Id, CaptureKind.Clip, one.Key, at, cut.Size.Width, cut.Size.Height, cut.Seconds, CaptureImages.IsBlack(small), preview, game, one.ByDevice, cut.Bytes, Cut: cut);
            var (item, error) = await SaveAsync(finished, one.ByDevice, OwnFolder(finished.Kind)).ConfigureAwait(false);
            kept = saved = item != null;
            if (item == null) { kept = Wait(finished, error); result = Result(finished, error: error); }
            else result = Done(finished, item, cut.Picture, one.Breaks);
        }
        // Whatever a driver, the writer of Windows or the memory come up with: the key says it, and EmberDeck goes on.
        catch (Exception ex)
        {
            var error = (ex as CaptureException)?.Error ?? CaptureError.Failed;
            if (ex is not (CaptureException or OperationCanceledException)) Log.Error("capture", ex);
            result = new CaptureResult(one.Key, Now(), Error: error);
        }
        if (!kept) _library.Hide(one.Id);
        Report.Breadcrumbs.Add("capture", "clip", result.Error is { } wrong ? CaptureWords.Word(wrong) : "ok");
        lock (_gate) _running.Remove(one);
        Say(result, one.Breaks);
        if (saved) Large(one.Id, cut!.Picture);
        if (saved || !kept) cut?.Dispose(); // one that waits keeps its seconds
        return result;
    }

    /// <summary>When the last seconds are kept. Anything but off is the person's yes, and another try whatever went wrong before.</summary>
    /// <param name="mode">Null: the last one that was on.</param>
    /// <param name="byDevice">Off from a device: a clip that waits because it could not be saved stays, only the person at the PC throws it away.</param>
    /// <returns>False: it counts until EmberDeck ends, but could not be written.</returns>
    public bool SetMode(CaptureMode? mode, bool byDevice = false)
    {
        var written = _config.Update(c => c.With(mode ?? c.LastMode));
        // Off means nothing of them is left, also no clip that waits because it could not be saved.
        if (_config.Current.Mode != CaptureMode.Off) _keeper.Retry(); else { _keeper.Look(); if (!byDevice) Drop(null, clips: true); }
        Touch();
        return written;
    }

    /// <summary>On again as the person at the PC had it, for somebody who may not give the first yes (a device). Whether they have said yes, and
    /// that no crash stands against it, is looked at in the same step as the change.</summary>
    /// <returns>False: only the person at the PC can, and nothing changed.</returns>
    public bool Resume()
    {
        // Asked for first: with a file that cannot be read right now the change would wait and come later by itself.
        if (_config.Current is not { Asked: true, Crashed: false }) return false;
        var may = false;
        _config.Update(c => (may = c is { Asked: true, Crashed: false }) ? c.With(c.LastMode) : c);
        if (may) { _keeper.Retry(); Touch(); }
        return may;
    }

    /// <summary>What there is of the last seconds right now.</summary>
    public ReplayStatus Clips => _keeper.Status;

    /// <summary>Windows may play on another output now (any thread).</summary>
    public void OutputChanged() => _keeper.OutputChanged();

    /* ---------------- saving ---------------- */

    /// <summary>Writes the file and takes it into the list.</summary>
    /// <param name="byDevice">A device is waiting for it, not the person.</param>
    /// <param name="own">The person's own folder; null: the usual one.</param>
    /// <param name="inTurn">After the clip that is being written now.</param>
    private async Task<(CaptureItem? Item, CaptureError Error)> SaveAsync(Finished one, bool byDevice, string? own, bool inTurn = true)
    {
        CaptureTarget? target = null;
        inTurn &= one.Kind == CaptureKind.Clip;
        if (inTurn) await _writing.WaitAsync().ConfigureAwait(false);
        try
        {
            target = _files.Reserve(one.Kind, own, one.Game, TimeZoneInfo.ConvertTime(one.At, _clock.LocalTimeZone).DateTime, one.Bytes, byDevice);
            await one.WriteAsync(target.PartPath, _ending.Token).ConfigureAwait(false);
            var path = _files.Finish(target);
            return (_library.Add(one.Id, one.Kind, path, one.At, one.Width, one.Height, one.Seconds, one.Black, one.Preview, one.ByDevice), default);
        }
        catch (Exception ex) // of any kind: the capture exists, so it waits instead of being lost
        {
            if (target != null) _files.Discard(target);
            Log.Swallow("capture-save", ex);
            return (null, CaptureFiles.ErrorOf(ex));
        }
        finally { if (inTurn) _writing.Release(); }
    }
    private string? OwnFolder(CaptureKind kind) => kind == CaptureKind.Clip ? _config.Current.ClipFolder : _config.Current.ShotFolder;

    /// <summary>Saved: a picture into the clipboard, and onto the card, unless Windows was locked meanwhile. From here on nothing turns
    /// it into an error any more.</summary>
    private CaptureResult Done(Finished one, CaptureItem item, CapturedPicture picture, long breaks)
    {
        bool? copied = null;
        if (one.Png != null && !one.ByDevice && _config.Current.Copy && _world.Unlocked && _world.Breaks == breaks)
            try { copied = _shell.CopyPicture(picture, one.Png); }
            catch (Exception ex) { Log.Error("capture-copy", ex); copied = false; } // even without memory for a second copy
        var visible = _world.Unlocked;
        lock (_gate) if (visible && _world.Breaks == breaks && (_last == null || _last.At <= item.At)) _last = item;
        return Result(one, copied);
    }
    private CaptureResult Result(Finished one, bool? copied = null, CaptureError? error = null) => new(one.Key, Now(), error == null ? one.Id : null, copied, error == null ? one.Seconds : null, error);

    /// <summary>The large preview comes last and nobody waits for it: until then the view shows the small one.</summary>
    private void Large(string id, CapturedPicture picture)
    {
        var task = new Task(() =>
        {
            try { _library.AddLarge(id, CaptureImages.Jpeg(picture, CaptureLibrary.LargeEdge, CaptureLibrary.LargeQuality)); }
            catch (Exception ex) { Log.Error("capture-preview", ex); } // the small one has to do
        });
        Track(task);
        task.Start(TaskScheduler.Default);
    }

    /// <summary>Closing waits for it (<see cref="IdleAsync"/>).</summary>
    private void Track(Task task)
    {
        lock (_gate) _work.Add(task);
        _ = task.ContinueWith(done => { lock (_gate) _work.Remove(done); }, TaskScheduler.Default);
    }

    /* ---------------- not saved yet ---------------- */

    /// <summary>A moment is never thrown away because of a drive or a folder: the last three wait together, as long as they do not take more
    /// memory than the seconds themselves may. A device never pushes out what the person still wants to save, and its own makes room.</summary>
    /// <returns>False: it does not wait and is lost.</returns>
    private bool Wait(Finished one, CaptureError error)
    {
        var most = CaptureSizes.RingLimit(_world.InstalledMemory);
        List<Finished> gone = [];
        ITimer? timer;
        lock (_gate)
        {
            if (_closed || (one.ByDevice && _waiting.Exists(w => !w.Capture.ByDevice))) return false;
            gone.AddRange(_waiting.Where(w => w.Capture.ByDevice).Select(w => w.Capture));
            _waiting.RemoveAll(w => w.Capture.ByDevice);
            _waiting.Add(new Unsaved(one, error));
            while (_waiting.Count > MostWaiting || (_waiting.Count > 1 && _waiting.Sum(w => w.Capture.Bytes) > most)) { gone.Add(_waiting[0].Capture); _waiting.RemoveAt(0); }
            // The newest one gives all of them their time again.
            var turn = ++_turn;
            (timer, _until) = (_over, _clock.GetUtcNow() + Waits);
            _over = _clock.CreateTimer(_ => Drop(turn), null, Waits, Timeout.InfiniteTimeSpan);
        }
        timer?.Dispose();
        foreach (var old in gone) Forget(old);
        return true;
    }
    /// <summary>It does not wait any more.</summary>
    private void Forget(Finished one)
    {
        _library.Hide(one.Id);
        lock (_gate) if (_again == one) return; // still being written: goes with that
        one.Dispose();
    }

    /// <summary>The person does not want what waits.</summary>
    public void Discard() => Drop(null);
    /// <param name="turn">The time of these is over; null: the person said so.</param>
    /// <param name="clips">Only clips; a screenshot goes on waiting.</param>
    private void Drop(int? turn, bool clips = false)
    {
        List<Finished> gone;
        ITimer? timer = null;
        lock (_gate)
        {
            if (turn != null && turn != _turn) return;
            gone = [.. _waiting.Select(w => w.Capture).Where(one => !clips || one.Kind == CaptureKind.Clip)];
            if (gone.Count == 0) return;
            // "Did not work" on the key belonged to it.
            if (_result is { Error: not null } said && gone.Exists(w => w.Key == said.Key)) _result = null;
            _waiting.RemoveAll(w => gone.Contains(w.Capture));
            if (_waiting.Count == 0) (timer, _over) = (_over, null);
        }
        timer?.Dispose();
        foreach (var one in gone) Forget(one);
        Touch();
    }
    /// <summary>Saved: it does not wait any more.</summary>
    private void Saved(Finished one)
    {
        ITimer? timer = null;
        lock (_gate) if (_waiting.RemoveAll(w => w.Capture == one) > 0 && _waiting.Count == 0) (timer, _over) = (_over, null);
        timer?.Dispose();
    }

    /// <summary>Saves what waits now, the oldest first, also into a folder that was chosen meanwhile. True when all of it is saved.</summary>
    public async Task<bool> RetryAsync()
    {
        var breaks = _world.Breaks;
        if (Refusal() != null) return false;
        Task<bool> task;
        lock (_gate)
        {
            if (_waiting.Count == 0 || _again != null || _closed) return false;
            List<Finished> all = [.. _waiting.Select(w => w.Capture)];
            var first = AgainBegins(all[0], breaks);
            task = Task.Run(async () =>
            {
                var saved = await AgainAsync(all[0], first).ConfigureAwait(false);
                foreach (var next in all.Skip(1))
                {
                    Running? one = null;
                    // Thrown away meanwhile, or somebody else is at it.
                    lock (_gate) if (!_closed && _again == null && _waiting.Exists(w => w.Capture == next)) one = AgainBegins(next, breaks);
                    if (one == null) continue;
                    Touch();
                    saved &= await AgainAsync(next, one).ConfigureAwait(false);
                }
                return saved;
            });
            Track(task);
        }
        Touch();
        return await task.ConfigureAwait(false);
    }
    /// <summary>Under <see cref="_gate"/>.</summary>
    private Running AgainBegins(Finished waiting, long breaks)
    {
        _again = waiting;
        var one = new Running(waiting.Id, waiting.Kind, waiting.Key, Now(), breaks, byDevice: false) { Seen = true };
        Begin(one);
        return one;
    }

    private async Task<bool> AgainAsync(Finished waiting, Running one)
    {
        CaptureResult result;
        CapturedPicture? picture = null;
        try
        {
            picture = waiting.Picture();
            var (item, error) = await SaveAsync(waiting, byDevice: false, OwnFolder(waiting.Kind)).ConfigureAwait(false); // now the person at the PC wants it
            if (item != null) { result = Done(waiting, item, picture, one.Breaks); Saved(waiting); }
            else
            {
                lock (_gate) if (_waiting.FindIndex(w => w.Capture == waiting) is >= 0 and var at) _waiting[at] = _waiting[at] with { Error = error };
                result = Result(waiting, error: error);
            }
        }
        catch (Exception ex) { Log.Error("capture", ex); result = Result(waiting, error: CaptureError.Failed); }
        bool gone;
        lock (_gate) { _running.Remove(one); _again = null; gone = !_waiting.Exists(w => w.Capture == waiting); }
        Say(result, one.Breaks);
        if (result.Error == null && picture != null) Large(waiting.Id, picture);
        if (gone) waiting.Dispose(); // saved, thrown away, or its time is over
        return result.Error == null;
    }

    /// <summary>EmberDeck ends, and with it what waits. So it is saved now: where the person wants it, or else in EmberDeck's own folder.
    /// Nobody is asked any more, so it does not matter whether Windows is locked.</summary>
    /// <param name="limit">For each folder: a drive that hangs must not hold the end, and is asked only once.</param>
    public async Task RescueAsync(TimeSpan limit)
    {
        List<Finished> all;
        lock (_gate) all = [.. _waiting.Select(w => w.Capture)];
        var hangs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var one in all)
            foreach (var own in OwnFolder(one.Kind) is { } chosen ? new[] { chosen, null } : [null])
            {
                if (hangs.Contains(own ?? "")) continue;
                try { if ((await Task.Run(() => SaveAsync(one, byDevice: false, own, inTurn: false)).WaitAsync(limit).ConfigureAwait(false)).Item == null) continue; }
                catch (TimeoutException ex) { Log.Swallow("capture-rescue", ex); hangs.Add(own ?? ""); continue; }
                Saved(one);
                Forget(one);
                Touch();
                break;
            }
    }

    /* ---------------- the world ---------------- */

    private CaptureError? Refusal() =>
        _world.TestCopy || _world.RemoteSession ? CaptureError.Failed
        : !_world.Unlocked || _world.Asleep ? CaptureError.Locked : null;

    private void WorldChanged()
    {
        // The world has a lock of its own: asked before ours is taken.
        var (unlocked, breaks, monitors, asleep, gamed) = (_world.Unlocked, _world.Breaks, _world.Monitors, _world.Asleep, _world.Game is { InFront: true });
        lock (_gate)
        {
            // Nobody is there any more, the pictures lie on screens that stand elsewhere now, or a game has come to the front: nothing may
            // lie over that.
            if (_choosing is { } choosing && (!unlocked || breaks != choosing.Breaks || asleep || gamed || !monitors.SequenceEqual(choosing.Screens))) Task.Run(choosing.End).Forget("capture-area");
            // A picture of a chat must not lie open on the deck after the break, however late the news of it comes.
            var another = breaks > _breaks;
            if (!unlocked || another) (_last, _result) = (null, null);
            if (another) (_breaks, _since) = (breaks, Now());
            // The person is back: what they have deleted meanwhile is forgotten also by a deck that runs for weeks.
            if (another && unlocked && !_closed) Track(Task.Run(_library.Forget));
        }
        _keeper.Look();
        Touch();
    }

    private void LibraryChanged()
    {
        CaptureItem? last; long since;
        lock (_gate) (last, since) = (_last, _since);
        if (last != null && !_library.Has(last.Id))
        {
            // The one before it, but nothing from before a lock.
            var next = _library.List().FirstOrDefault(item => item.At >= since);
            lock (_gate) if (_last == last && _since == since) _last = next;
        }
        Touch();
    }

    /// <summary>The saved profile, at the start and after every change of it or of the paired devices: whether anything needs clips, and how long ones.
    /// <para>A yes belongs to what the person had then. Left on with nothing of theirs that saves clips, it would begin to record with
    /// the first card or button out of somebody else's file; so that yes ends here, before anything starts, and the next key asks
    /// again. The same while they are off: a device, or one tap here, would switch them on by that yes. Clips in use stay on.</para></summary>
    /// <param name="fromFile">The profile may hold something out of a file that saves clips (<see cref="Steps.ForeignSteps.BringsClips"/>).</param>
    /// <returns>False: that end counts until EmberDeck ends, but could not be written.</returns>
    public bool ProfileChanged(JsonNode? profile, bool fromFile = false)
    {
        var written = true;
        int seconds;
        try
        {
            var choices = _config.Current;
            seconds = Math.Max(CaptureNeeds.Seconds(profile, choices.Hotkeys.Clip, choices.ClipLength), ForPhones(choices, profile));
            int before; lock (_gate) before = _holds;
            // Also what is not in use yet, a template or a hidden page: it can be tomorrow, when the file is long forgotten.
            if (fromFile && before == 0 && _config.Current.Asked && CaptureNeeds.Anywhere(profile))
                written = _config.Update(c => c with { Mode = CaptureMode.Off, Asked = false });
        }
        // The same field twice in a file somebody edited: what counted before still counts, and EmberDeck starts.
        catch (ArgumentException ex) { Log.Error("capture-needs", ex); return true; }
        lock (_gate) _holds = seconds;
        _keeper.Needs(seconds);
        Touch();
        return written;
    }

    /// <summary>A phone or tablet uses the clip key of its Gaming page, or was told at the PC that it gets none. The page stands in no profile, so
    /// this alone says that the PC has to keep as many seconds as the key saves. It switches nothing on: that takes the yes at the PC, as ever.</summary>
    public void PhoneKey(string device, bool used, JsonNode? profile)
    {
        if (_config.Current.ClipDevices.Contains(device) == used) return;
        _config.Update(c => c with { ClipDevices = [.. c.ClipDevices.Where(id => id != device), .. used ? [device] : Array.Empty<string>()] });
        ProfileChanged(profile);
    }
    /// <summary>How many seconds the paired devices need for that key. One that has it no more (its right, its pages or the pairing are gone) is
    /// forgotten: given back later, it is a key nobody has used yet.</summary>
    private int ForPhones(CaptureChoices choices, JsonNode? profile)
    {
        var gone = choices.ClipDevices.Where(id => _hasKey?.Invoke(id, profile) == false).ToArray();
        if (gone.Length > 0) _config.Update(c => c with { ClipDevices = [.. c.ClipDevices.Except(gone, StringComparer.Ordinal)] });
        return choices.ClipDevices.Count > gone.Length ? CaptureNeeds.Usual : 0;
    }

    /// <summary>Once after the start: half files and previews of a run that ended in between, and captures that are gone.</summary>
    public Task TidyAsync() => Task.Run(() =>
    {
        var choices = _config.Current;
        _files.CleanUp([choices.ShotFolder, choices.ClipFolder]);
        _library.Tidy();
    });

    /* ---------------- the state ---------------- */

    private long Now() => _clock.GetUtcNow().ToUnixTimeMilliseconds();

    /// <param name="breaks">When it was asked for: nothing is said about what lies before a break.</param>
    private CaptureResult Say(CaptureResult result, long breaks)
    {
        var visible = _world.Unlocked;
        lock (_gate)
        {
            if (result.Error is { } error) _lastError = error;
            if (visible && _world.Breaks == breaks) _result = result;
        }
        Touch();
        return result;
    }

    /// <summary>Tells the listeners if the state really is another one. Never fails: no picture is lost and no closing stops
    /// because somebody else could not take the news.</summary>
    private void Touch()
    {
        var look = Interlocked.Increment(ref _looks);
        try
        {
            var state = State().ToJsonString();
            lock (_gate)
            {
                // Somebody who has looked later knows more.
                if (look < _sentLook) return;
                _sentLook = look;
                if (state == _sent) return;
                _sent = state;
                Interlocked.Increment(ref _version);
            }
            Changed?.Invoke();
        }
        catch (Exception ex) { Log.Error("capture-state", ex); }
    }

    /// <summary>The state key "capture". No path, no title, no name.</summary>
    public JsonObject State()
    {
        // The world and the settings have locks of their own: asked before ours is taken.
        var (monitors, deck, choices, unlocked) = (_world.Monitors, _world.DeckMonitorId, _config.Current, _world.Unlocked);
        var breaks = _world.Breaks;
        var ability = _world.TestCopy ? CaptureAbility.TestCopy : _world.RemoteSession ? CaptureAbility.RemoteSession : CaptureAbility.Ok;
        var (count, game, kept) = (_library.Count, _world.Game, _keeper.Status);
        CaptureState state;
        lock (_gate)
        {
            var newest = _running.Count > 0 ? _running[^1] : null;
            state = new CaptureState(ability, ability == CaptureAbility.Ok ? kept.Clips : ability,
                CaptureScreens.View(monitors, deck, choices.Screens), CaptureScreens.Missing(monitors, choices.Screens), Replay(kept, choices, monitors, deck, game?.MonitorId), game?.InFront == true,
                newest == null ? _choosing is { } choosing && unlocked ? new CaptureBusy(CaptureKind.Area, AreaKey, choosing.At) : null : new CaptureBusy(newest.Kind, newest.Key, newest.At, newest.Seen && unlocked && newest.Breaks == breaks ? newest.Id : null), _result,
                _waiting.Count > 0 && _waiting[^1] is var (waits, why) && unlocked ? new CaptureWaiting(waits.Kind, waits.Key, _until.ToUnixTimeMilliseconds(), why, _waiting.Count - 1) : null, _last, _since, count);
        }
        return JsonSerializer.SerializeToNode(state, JsonOptions.Default)!.AsObject();
    }

    /// <summary>What the icon in the notification area says of it (<see cref="TrayService.SetCapture"/>).</summary>
    internal static (bool Offered, bool On, bool Keeping) Tray(JsonObject state)
    {
        var replay = state["replay"]!;
        return ((bool)replay["asked"]! && (string?)state["clips"] is "ok" or "unchecked", (string?)replay["mode"] != "off",
            // A game that shares no picture stops nothing: the sound and what was seen before are still kept.
            (string?)replay["state"] is "running" or "held" || ((string?)replay["state"], (string?)replay["reason"]) is ("failed", "noPicture"));
    }

    /// <summary>What is kept, what the person has chosen, and what it takes. Under <see cref="_gate"/>.</summary>
    private CaptureReplay Replay(ReplayStatus kept, CaptureChoices choices, IReadOnlyList<MonitorInfo> monitors, string? deck, string? gameMonitor)
    {
        var screen = Recorded(kept, monitors) ?? CaptureScreens.ForClips(choices.ClipScreen, gameMonitor, monitors, deck, choices.Screens);
        var seconds = _holds > 0 ? _holds : CaptureNeeds.Usual;
        var memory = screen == null ? 0 : CaptureSizes.ShownMemory(CaptureSizes.For(screen.Width, screen.Height, CaptureSizes.Used(screen.Width, screen.Height, choices.Quality, seconds, _world.InstalledMemory)), seconds);
        // Where the seconds come from; before anything runs, where they would.
        var from = kept.MonitorId ?? screen?.Id;
        var place = CaptureScreens.Places(monitors).FirstOrDefault(p => p.Monitor.Id == from);
        return new CaptureReplay(choices.Mode, choices.Asked, kept.State, kept.State == ReplayState.Off ? choices.Crashed ? ReplayReason.Crashed : null : kept.Reason, kept.Since, kept.Held, _holds, place?.Place, place?.Number, memory);
    }

    /// <summary>The screen seconds are kept of right now: it stays while the deck comes and goes.</summary>
    private static MonitorInfo? Recorded(ReplayStatus kept, IReadOnlyList<MonitorInfo> monitors) => kept.State == ReplayState.Running ? monitors.FirstOrDefault(m => m.Id == kept.MonitorId) : null;

    /// <summary>The settings as the person sees them: folders by a short name, sizes for the screen clips would come from.</summary>
    public CaptureSettings Settings(CaptureHotkeyStatus status)
    {
        var (choices, monitors, deck) = (_config.Current, _world.Monitors, _world.DeckMonitorId);
        int holds; lock (_gate) holds = _holds;
        var seconds = holds > 0 ? holds : CaptureNeeds.Usual;
        var screen = Recorded(_keeper.Status, monitors) ?? CaptureScreens.ForClips(choices.ClipScreen, _world.Game?.MonitorId, monitors, deck, choices.Screens);
        var used = screen == null ? choices.Quality : CaptureSizes.Used(screen.Width, screen.Height, choices.Quality, seconds, _world.InstalledMemory);
        int Clip(CaptureQuality quality) => screen == null ? 0 : CaptureSizes.ShownMegabytes(CaptureSizes.ClipBytes(CaptureSizes.For(screen.Width, screen.Height, quality), CaptureNeeds.Usual));
        return new CaptureSettings(choices.Mode, choices.ClipScreen, choices.Quality, used, choices.Sound, choices.Copy, seconds,
            Enum.GetValues<CaptureQuality>().ToDictionary(CaptureWords.Word, Clip), screen == null ? 0 : CaptureSizes.ShownMemory(CaptureSizes.For(screen.Width, screen.Height, used), seconds),
            _files.Describe(CaptureKind.Shot, choices.ShotFolder), _files.Describe(CaptureKind.Clip, choices.ClipFolder), choices.Hotkeys, status, choices.ClipLength);
    }

    /// <summary>For the problem report (Report.CategoryChecks.CaptureCheck): states, counts and codes. No name, folder, title or screen. Looks at the
    /// folders, so not on the dashboard's thread.</summary>
    public JsonObject Facts()
    {
        var (choices, monitors) = (_config.Current, _world.Monitors);
        var (shots, clips) = (_files.Describe(CaptureKind.Shot, choices.ShotFolder), _files.Describe(CaptureKind.Clip, choices.ClipFolder));
        static string Kind(CaptureFolder folder) => !folder.Ok ? "missing" : folder.Cloud ? "cloud" : folder.Own ? "own" : "default";
        var (state, used) = (State(), Settings(new CaptureHotkeyStatus()).Used);
        CaptureError? last; int waiting; lock (_gate) (last, waiting) = (_lastError, _waiting.Count);
        return new JsonObject
        {
            ["shots"] = state["shots"]!.DeepClone(), ["clips"] = state["clips"]!.DeepClone(),
            ["mode"] = CaptureWords.Word(choices.Mode), ["state"] = state["replay"]!["state"]!.DeepClone(), ["reason"] = state["replay"]!["reason"]?.DeepClone(),
            ["quality"] = CaptureWords.Word(choices.Quality), ["used"] = CaptureWords.Word(used), ["sound"] = choices.Sound,
            ["seconds"] = state["replay"]!["holds"]!.DeepClone(), ["encoderOk"] = choices.Encoder != null, ["screens"] = monitors.Count, ["kept"] = _library.Count, ["waiting"] = waiting,
            ["shotFolder"] = Kind(shots), ["clipFolder"] = Kind(clips), ["spaceLow"] = _files.Low(CaptureKind.Shot, choices.ShotFolder) || _files.Low(CaptureKind.Clip, choices.ClipFolder),
            ["lastError"] = last is { } error ? CaptureWords.Word(error) : null,
        };
    }

    /* ---------------- the end ---------------- */

    /// <summary>Waits until everything that was started has ended, however, and also what it started at its own end: the large
    /// preview, which nobody would make again later. False: it takes longer than this. Never fails.</summary>
    public async Task<bool> IdleAsync(TimeSpan limit)
    {
        var since = System.Diagnostics.Stopwatch.GetTimestamp();
        while (true)
        {
            Task[] open;
            lock (_gate) open = [.. _work.Where(task => !task.IsCompleted)];
            if (open.Length == 0) return true;
            var left = limit - System.Diagnostics.Stopwatch.GetElapsedTime(since);
            if (left <= TimeSpan.Zero) return false;
            await Task.WhenAll(open).WaitAsync(left).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
    }

    /// <summary>Ends the last seconds for good, also a start that is still on its way in a driver. False: that takes longer than this.</summary>
    public async Task<bool> EndReplayAsync(TimeSpan limit)
    {
        var ended = _keeper.DisposeAsync().AsTask();
        await ended.WaitAsync(limit).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        return ended.IsCompleted;
    }

    public async ValueTask DisposeAsync()
    {
        ITimer? timer; List<Finished> waiting;
        lock (_gate) { if (_closed) return; _closed = true; (timer, _over, waiting) = (_over, null, [.. _waiting.Select(w => w.Capture)]); _waiting.Clear(); }
        _world.Changed -= WorldChanged;
        _library.Changed -= LibraryChanged;
        timer?.Dispose();
        var kept = _keeper.DisposeAsync().AsTask(); // a clip on its way has its seconds already
        await IdleAsync(CloseLimit).ConfigureAwait(false);
        await _ending.CancelAsync().ConfigureAwait(false);
        await kept.WaitAsync(CloseLimit).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        foreach (var one in waiting) one.Dispose();
        _engine.Dispose();
    }
}
