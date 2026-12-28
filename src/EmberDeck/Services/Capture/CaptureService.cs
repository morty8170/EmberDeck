namespace EmberDeck.Services.Capture;

/// <summary>The only entrance for the rest of the program: every tap, keyboard shortcut, step and device comes here, and what a
/// key shows goes out as one state. Screenshots; the last seconds join it later. Runs on the thread pool: the dashboard's thread
/// never waits for it. One lock for its own few fields, never held while the engine, a file, the clipboard or a listener is
/// called.</summary>
/// <param name="clock">For times, and for how long something waits.</param>
internal sealed class CaptureService : IAsyncDisposable
{
    /// <summary>How long a picture waits that could not be saved.</summary>
    public static readonly TimeSpan Waits = TimeSpan.FromMinutes(10);
    /// <summary>The key of a capture that no key of a card stands for (a keyboard shortcut on a screen without one).</summary>
    public const string NoKey = "shot";
    /// <summary>A finger that drums must not fill the memory: a picture of a large screen has 30 MB.</summary>
    private const int MostAtOnce = 4;
    private static readonly TimeSpan CloseLimit = TimeSpan.FromSeconds(5);

    /// <summary>A capture on its way.</summary>
    private sealed class Running(string id, string key, long at) { public string Id => id; public string Key => key; public long At => at; public bool Seen; }
    /// <summary>A finished picture and everything its file needs. Kept as a PNG: that is small, and it can be written again.</summary>
    /// <param name="Copy">Whoever asked wants it in the clipboard, if the person does.</param>
    private sealed record Finished(string Id, string Key, DateTimeOffset At, byte[] Png, int Width, int Height, bool Black, byte[] Preview, string? Game, bool Copy);
    private sealed record Unsaved(Finished Picture, DateTimeOffset Until, CaptureError Error);

    private readonly ICaptureEngine _engine;
    private readonly CaptureConfig _config;
    private readonly CaptureFiles _files;
    private readonly CaptureLibrary _library;
    private readonly ICaptureShell _shell;
    private readonly ICaptureWorld _world;
    private readonly TimeProvider _clock;
    private readonly CancellationTokenSource _ending = new();
    private readonly object _gate = new();
    private readonly List<Running> _running = [];
    private readonly HashSet<Task> _work = [];
    private CaptureResult? _result;
    private Unsaved? _waiting;
    private ITimer? _over;
    private CaptureItem? _last;
    private bool _retrying, _closed;
    private int _holds;
    private string _sent;
    private long _version;

    public CaptureService(ICaptureEngine engine, CaptureConfig config, CaptureFiles files, CaptureLibrary library, ICaptureShell shell, ICaptureWorld world, TimeProvider clock)
    {
        (_engine, _config, _files, _library, _shell, _world, _clock) = (engine, config, files, library, shell, world, clock);
        _sent = State().ToJsonString();
        world.Changed += WorldChanged;
        library.Changed += LibraryChanged;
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
        var now = _clock.GetUtcNow();
        // What is refused leaves no trace on the key: nobody sees the deck then, and later it would only puzzle.
        if (Refusal() is { } no) return Task.FromResult(new CaptureResult(key ?? NoKey, now.ToUnixTimeMilliseconds(), Error: no));

        var (monitors, deck, saved) = (_world.Monitors, _world.DeckMonitorId, _config.Current.Screens);
        var main = CaptureScreens.MainScreen(monitors, deck);
        var screen = key != null ? CaptureScreens.Of(key, monitors, deck, saved) : monitors.FirstOrDefault(m => m.Id == _world.FrontMonitorId) ?? main;
        key ??= screen == null || screen == main ? "screen:main" : CaptureScreens.Connected(saved, monitors).FirstOrDefault(s => s.Value == screen).Key is { } known ? "screen:" + known : NoKey;
        if (screen == null) return Task.FromResult(Say(new CaptureResult(key, now.ToUnixTimeMilliseconds(), Error: CaptureError.NoScreen)));

        var game = _world.Game is { } playing && playing.MonitorId == screen.Id ? playing.Title : null;
        var one = new Running(CaptureLibrary.NewId(), key, now.ToUnixTimeMilliseconds());
        Task<CaptureResult> task;
        lock (_gate)
        {
            if (_closed) return Task.FromResult(new CaptureResult(key, one.At, Error: CaptureError.Failed));
            if (_running.Count >= MostAtOnce) return Task.FromResult(new CaptureResult(key, one.At, Error: CaptureError.TooFast));
            _running.Add(one);
            task = Task.Run(() => ShootAsync(one, screen, game, now, origin != CaptureOrigin.Device));
            Track(task);
        }
        Touch();
        return task;
    }

    private async Task<CaptureResult> ShootAsync(Running one, MonitorInfo screen, string? game, DateTimeOffset at, bool copy)
    {
        CaptureResult result;
        Finished? large = null;
        CapturedPicture? picture = null;
        try
        {
            picture = await _engine.TakeAsync(screen, _ending.Token).ConfigureAwait(false);
            var small = CaptureImages.Smaller(picture, CaptureLibrary.SmallEdge);
            var preview = CaptureImages.Jpeg(small, CaptureLibrary.SmallEdge, CaptureLibrary.SmallQuality);
            _library.Show(one.Id, preview);
            one.Seen = true;
            Touch();
            var finished = new Finished(one.Id, one.Key, at, CaptureImages.Png(picture), picture.Width, picture.Height, CaptureImages.IsBlack(small), preview, game, copy);
            var (item, error) = Save(finished);
            if (item == null) { Wait(finished, error); result = Result(finished, error: error); }
            else { large = finished; result = Done(finished, item, picture); }
        }
        // Whatever a driver, Windows' picture parts or the memory come up with: the key says it, and EmberDeck goes on.
        catch (Exception ex)
        {
            var error = (ex as CaptureException)?.Error ?? CaptureError.Failed;
            if (ex is not (CaptureException or OperationCanceledException)) Log.Error("capture", ex);
            _library.Hide(one.Id);
            result = new CaptureResult(one.Key, Now(), Error: error);
        }
        Report.Breadcrumbs.Add("capture", "shot", result.Error is { } wrong ? CaptureWords.Word(wrong) : "ok");
        lock (_gate) _running.Remove(one);
        Say(result);
        if (large != null && picture != null) Large(large.Id, picture);
        return result;
    }

    /// <summary>Writes the file and takes it into the list.</summary>
    private (CaptureItem? Item, CaptureError Error) Save(Finished one)
    {
        CaptureTarget? target = null;
        try
        {
            target = _files.Reserve(CaptureKind.Shot, _config.Current.ShotFolder, one.Game, TimeZoneInfo.ConvertTime(one.At, _clock.LocalTimeZone).DateTime, one.Png.Length);
            File.WriteAllBytes(target.PartPath, one.Png);
            var path = _files.Finish(target);
            return (_library.Add(one.Id, CaptureKind.Shot, path, one.At, one.Width, one.Height, null, one.Black, one.Preview), default);
        }
        catch (Exception ex) when (ex is CaptureException or IOException or UnauthorizedAccessException)
        {
            if (target != null) _files.Discard(target);
            Log.Swallow("capture-save", ex);
            return (null, CaptureFiles.ErrorOf(ex));
        }
    }

    /// <summary>Saved: into the clipboard, and onto the card unless Windows was locked meanwhile.</summary>
    private CaptureResult Done(Finished one, CaptureItem item, CapturedPicture picture)
    {
        bool? copied = one.Copy && _config.Current.Copy && _world.Unlocked ? _shell.CopyPicture(picture, one.Png) : null;
        var visible = _world.Unlocked;
        lock (_gate) if (visible && (_last == null || _last.At <= item.At)) _last = item;
        return Result(one, copied);
    }
    private CaptureResult Result(Finished one, bool? copied = null, CaptureError? error = null) => new(one.Key, Now(), error == null ? one.Id : null, copied, null, error);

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

    /// <summary>A moment is never thrown away because of a drive or a folder. One at a time, the newest wins.</summary>
    private void Wait(Finished one, CaptureError error)
    {
        Unsaved? before; ITimer? timer;
        var waiting = new Unsaved(one, _clock.GetUtcNow() + Waits, error);
        lock (_gate)
        {
            (before, _waiting, timer) = (_waiting, waiting, _over);
            _over = _clock.CreateTimer(_ => Over(one.Id), null, Waits, Timeout.InfiniteTimeSpan);
        }
        timer?.Dispose();
        if (before != null) _library.Hide(before.Picture.Id);
    }

    private void Over(string id)
    {
        lock (_gate)
        {
            if (_waiting?.Picture.Id != id) return;
            // "Did not work" on the key belonged to it.
            if (_result is { Error: not null } said && said.Key == _waiting.Picture.Key) _result = null;
            _waiting = null;
        }
        _library.Hide(id);
        Touch();
    }

    /// <summary>Saves the waiting picture now, also into a folder that was chosen meanwhile. True when it is saved.</summary>
    public async Task<bool> RetryAsync()
    {
        if (Refusal() != null) return false;
        Unsaved waiting; Running one;
        Task<bool> task;
        lock (_gate)
        {
            if (_waiting == null || _retrying || _closed) return false;
            waiting = _waiting;
            _retrying = true;
            one = new Running(waiting.Picture.Id, waiting.Picture.Key, Now()) { Seen = true };
            _running.Add(one);
            task = Task.Run(() => Again(waiting, one));
            Track(task);
        }
        Touch();
        return await task.ConfigureAwait(false);
    }

    private bool Again(Unsaved waiting, Running one)
    {
        CaptureResult result;
        CapturedPicture? picture = null;
        try
        {
            var (item, error) = Save(waiting.Picture);
            if (item != null)
            {
                picture = CaptureImages.Read(waiting.Picture.Png);
                result = Done(waiting.Picture, item, picture);
                ITimer? timer = null;
                lock (_gate) if (_waiting?.Picture.Id == item.Id) (_waiting, timer, _over) = (null, _over, null);
                timer?.Dispose();
            }
            else
            {
                lock (_gate) if (_waiting?.Picture.Id == waiting.Picture.Id) _waiting = _waiting with { Error = error };
                result = Result(waiting.Picture, error: error);
            }
        }
        catch (Exception ex) { Log.Error("capture", ex); result = Result(waiting.Picture, error: CaptureError.Failed); }
        lock (_gate) { _running.Remove(one); _retrying = false; }
        Say(result);
        if (result.Error == null && picture != null) Large(waiting.Picture.Id, picture);
        return result.Error == null;
    }

    /* ---------------- the world ---------------- */

    private CaptureError? Refusal() =>
        _world.TestCopy || _world.RemoteSession ? CaptureError.Failed
        : !_world.Unlocked || _world.Asleep ? CaptureError.Locked : null;

    private void WorldChanged()
    {
        // A picture of a chat must not lie open on the deck after the break.
        if (!_world.Unlocked) lock (_gate) (_last, _result) = (null, null);
        Touch();
    }

    private void LibraryChanged()
    {
        CaptureItem? last;
        lock (_gate) last = _last;
        if (last != null && !_library.Has(last.Id)) lock (_gate) if (_last == last) _last = null;
        Touch();
    }

    /// <summary>The saved profile, at the start and after every change: whether anything needs clips, and how long ones.</summary>
    public void ProfileChanged(JsonNode? profile)
    {
        var seconds = CaptureNeeds.Seconds(profile, _config.Current.Hotkeys.Clip);
        lock (_gate) _holds = seconds;
        Touch();
    }

    /// <summary>Once after the start: half files and previews of a run that ended in between.</summary>
    public Task TidyAsync() => Task.Run(() =>
    {
        var choices = _config.Current;
        _files.CleanUp([choices.ShotFolder, choices.ClipFolder]);
        _library.Tidy();
    });

    /* ---------------- the state ---------------- */

    private long Now() => _clock.GetUtcNow().ToUnixTimeMilliseconds();

    private CaptureResult Say(CaptureResult result)
    {
        var visible = _world.Unlocked;
        lock (_gate) if (visible) _result = result;
        Touch();
        return result;
    }

    /// <summary>Tells the listeners if the state really is another one.</summary>
    private void Touch()
    {
        var state = State().ToJsonString();
        lock (_gate)
        {
            if (state == _sent) return;
            _sent = state;
        }
        Interlocked.Increment(ref _version);
        Changed?.Invoke();
    }

    /// <summary>The state key "capture". No path, no title, no name.</summary>
    public JsonObject State()
    {
        // The world and the settings have locks of their own: asked before ours is taken.
        var (monitors, deck, choices, unlocked) = (_world.Monitors, _world.DeckMonitorId, _config.Current, _world.Unlocked);
        var ability = _world.TestCopy ? CaptureAbility.TestCopy : _world.RemoteSession ? CaptureAbility.RemoteSession : CaptureAbility.Ok;
        var (count, game) = (_library.Count, _world.Game);
        CaptureState state;
        lock (_gate)
        {
            var newest = _running.Count > 0 ? _running[^1] : null;
            state = new CaptureState(ability, ability == CaptureAbility.Ok ? CaptureAbility.Unchecked : ability,
                CaptureScreens.View(monitors, deck, choices.Screens), CaptureScreens.Missing(monitors, choices.Screens), Replay(choices, monitors, deck, game?.MonitorId), game?.InFront == true,
                newest == null ? null : new CaptureBusy(CaptureKind.Shot, newest.Key, newest.At, newest.Seen ? newest.Id : null), _result,
                _waiting is { } w && unlocked ? new CaptureWaiting(CaptureKind.Shot, w.Picture.Key, w.Until.ToUnixTimeMilliseconds(), w.Error) : null, _last, count);
        }
        return JsonSerializer.SerializeToNode(state, JsonOptions.Default)!.AsObject();
    }

    /// <summary>Nothing keeps seconds yet: what the person has chosen, and what it would take.</summary>
    private CaptureReplay Replay(CaptureChoices choices, IReadOnlyList<MonitorInfo> monitors, string? deck, string? gameMonitor)
    {
        var screen = CaptureScreens.ForClips(choices.ClipScreen, gameMonitor, monitors, deck, choices.Screens);
        var seconds = _holds > 0 ? _holds : CaptureNeeds.Usual;
        var memory = screen == null ? 0 : CaptureSizes.ShownMemory(CaptureSizes.For(screen.Width, screen.Height, CaptureSizes.Used(screen.Width, screen.Height, choices.Quality, seconds, _world.InstalledMemory)), seconds);
        return new CaptureReplay(choices.Mode, choices.Asked, ReplayState.Off, choices.Crashed ? ReplayReason.Crashed : null, null, null, _holds, null, null, choices.Microphone, memory);
    }

    /* ---------------- the end ---------------- */

    /// <summary>Waits until everything that was started is saved. False: it takes longer than this.</summary>
    public async Task<bool> IdleAsync(TimeSpan limit)
    {
        Task[] work;
        lock (_gate) work = [.. _work];
        try { await Task.WhenAll(work).WaitAsync(limit).ConfigureAwait(false); return true; }
        catch (TimeoutException) { return false; }
    }

    public async ValueTask DisposeAsync()
    {
        ITimer? timer;
        lock (_gate) { if (_closed) return; _closed = true; (timer, _over) = (_over, null); }
        _world.Changed -= WorldChanged;
        _library.Changed -= LibraryChanged;
        timer?.Dispose();
        await IdleAsync(CloseLimit).ConfigureAwait(false);
        await _ending.CancelAsync().ConfigureAwait(false);
        _engine.Dispose();
    }
}
