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
    /// <summary>So many of them for all devices together: while a drive hangs, a phone must not take every place from the person.</summary>
    private const int MostByDevices = 2;
    private static readonly TimeSpan CloseLimit = TimeSpan.FromSeconds(5);

    /// <summary>A capture on its way.</summary>
    /// <param name="breaks"><see cref="ICaptureWorld.Breaks"/> when it was asked for.</param>
    private sealed class Running(string id, string key, long at, long breaks, bool byDevice) { public bool ByDevice => byDevice; public string Id => id; public string Key => key; public long At => at; public long Breaks => breaks; public bool Seen; }
    /// <summary>A finished picture and everything its file needs. Kept as a PNG: that is small, and it can be written again.</summary>
    /// <param name="ByDevice">A phone or tablet asked: the clipboard stays as it is, more room stays on the drive, and nothing of
    /// the person's makes way for it.</param>
    private sealed record Finished(string Id, string Key, DateTimeOffset At, byte[] Png, int Width, int Height, bool Black, byte[] Preview, string? Game, bool ByDevice);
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
    private long _breaks, _since;
    private string _sent;
    /// <summary>The looks at the state are numbered: of two at the same time the later one counts, whichever ends first.</summary>
    private long _looks, _sentLook;
    private long _version;

    public CaptureService(ICaptureEngine engine, CaptureConfig config, CaptureFiles files, CaptureLibrary library, ICaptureShell shell, ICaptureWorld world, TimeProvider clock)
    {
        (_engine, _config, _files, _library, _shell, _world, _clock) = (engine, config, files, library, shell, world, clock);
        (_breaks, _since) = (world.Breaks, Now());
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
        var (now, breaks) = (_clock.GetUtcNow(), _world.Breaks);
        // What is refused leaves no trace on the key: nobody sees the deck then, and later it would only puzzle.
        if (Refusal() is { } no) return Task.FromResult(new CaptureResult(key ?? NoKey, now.ToUnixTimeMilliseconds(), Error: no));

        var (monitors, deck, saved) = (_world.Monitors, _world.DeckMonitorId, _config.Current.Screens);
        var main = CaptureScreens.MainScreen(monitors, deck);
        var screen = key != null ? CaptureScreens.Of(key, monitors, deck, saved) : monitors.FirstOrDefault(m => m.Id == _world.FrontMonitorId) ?? main;
        key ??= screen == null || screen == main ? "screen:main" : CaptureScreens.Connected(saved, monitors).FirstOrDefault(s => s.Value == screen).Key is { } known ? "screen:" + known : NoKey;
        if (screen == null) return Task.FromResult(Say(new CaptureResult(key, now.ToUnixTimeMilliseconds(), Error: CaptureError.NoScreen), breaks));

        var game = _world.Game is { } playing && playing.MonitorId == screen.Id ? playing.Title : null;
        var one = new Running(CaptureLibrary.NewId(), key, now.ToUnixTimeMilliseconds(), breaks, origin == CaptureOrigin.Device);
        Task<CaptureResult> task;
        lock (_gate)
        {
            if (_closed) return Task.FromResult(new CaptureResult(key, one.At, Error: CaptureError.Failed));
            if (_running.Count >= MostAtOnce || (one.ByDevice && _running.Count(r => r.ByDevice) >= MostByDevices)) return Task.FromResult(new CaptureResult(key, one.At, Error: CaptureError.TooFast));
            Begin(one);
            task = Task.Run(() => ShootAsync(one, screen, game, now));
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

    private async Task<CaptureResult> ShootAsync(Running one, MonitorInfo screen, string? game, DateTimeOffset at)
    {
        CaptureResult result;
        var (kept, saved) = (false, false);
        CapturedPicture? picture = null;
        try
        {
            picture = await _engine.TakeAsync(screen, _ending.Token).ConfigureAwait(false);
            var small = CaptureImages.Smaller(picture, CaptureLibrary.SmallEdge);
            var preview = CaptureImages.Jpeg(small, CaptureLibrary.SmallEdge, CaptureLibrary.SmallQuality);
            _library.Show(one.Id, preview);
            one.Seen = true;
            Touch();
            var finished = new Finished(one.Id, one.Key, at, CaptureImages.Png(picture), picture.Width, picture.Height, CaptureImages.IsBlack(small), preview, game, one.ByDevice);
            var (item, error) = Save(finished, one.ByDevice, _config.Current.ShotFolder);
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

    /// <summary>Writes the file and takes it into the list.</summary>
    /// <param name="byDevice">A device is waiting for it, not the person.</param>
    /// <param name="own">The person's own folder; null: the usual one.</param>
    private (CaptureItem? Item, CaptureError Error) Save(Finished one, bool byDevice, string? own)
    {
        CaptureTarget? target = null;
        try
        {
            target = _files.Reserve(CaptureKind.Shot, own, one.Game, TimeZoneInfo.ConvertTime(one.At, _clock.LocalTimeZone).DateTime, one.Png.Length, byDevice);
            File.WriteAllBytes(target.PartPath, one.Png);
            var path = _files.Finish(target);
            return (_library.Add(one.Id, CaptureKind.Shot, path, one.At, one.Width, one.Height, null, one.Black, one.Preview, one.ByDevice), default);
        }
        catch (Exception ex) // of any kind: the picture exists, so it waits instead of being lost
        {
            if (target != null) _files.Discard(target);
            Log.Swallow("capture-save", ex);
            return (null, CaptureFiles.ErrorOf(ex));
        }
    }

    /// <summary>Saved: into the clipboard, and onto the card, unless Windows was locked meanwhile. From here on nothing turns it
    /// into an error any more.</summary>
    private CaptureResult Done(Finished one, CaptureItem item, CapturedPicture picture, long breaks)
    {
        bool? copied = null;
        if (!one.ByDevice && _config.Current.Copy && _world.Unlocked && _world.Breaks == breaks)
            try { copied = _shell.CopyPicture(picture, one.Png); }
            catch (Exception ex) { Log.Error("capture-copy", ex); copied = false; } // even without memory for a second copy
        var visible = _world.Unlocked;
        lock (_gate) if (visible && _world.Breaks == breaks && (_last == null || _last.At <= item.At)) _last = item;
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

    /// <summary>A moment is never thrown away because of a drive or a folder. One at a time, the newest wins, but a device never
    /// pushes out what the person still wants to save.</summary>
    /// <returns>False: it does not wait and is lost.</returns>
    private bool Wait(Finished one, CaptureError error)
    {
        Unsaved? before; ITimer? timer;
        var waiting = new Unsaved(one, _clock.GetUtcNow() + Waits, error);
        lock (_gate)
        {
            if (one.ByDevice && _waiting is { Picture.ByDevice: false }) return false;
            (before, _waiting, timer) = (_waiting, waiting, _over);
            _over = _clock.CreateTimer(_ => Over(one.Id), null, Waits, Timeout.InfiniteTimeSpan);
        }
        timer?.Dispose();
        if (before != null) _library.Hide(before.Picture.Id);
        return true;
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
        var breaks = _world.Breaks;
        if (Refusal() != null) return false;
        Unsaved waiting; Running one;
        Task<bool> task;
        lock (_gate)
        {
            if (_waiting == null || _retrying || _closed) return false;
            waiting = _waiting;
            _retrying = true;
            one = new Running(waiting.Picture.Id, waiting.Picture.Key, Now(), breaks, byDevice: false) { Seen = true };
            Begin(one);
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
            picture = CaptureImages.Read(waiting.Picture.Png);
            var (item, error) = Save(waiting.Picture, byDevice: false, _config.Current.ShotFolder); // now the person at the PC wants it
            if (item != null)
            {
                result = Done(waiting.Picture, item, picture, one.Breaks);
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
        Say(result, one.Breaks);
        if (result.Error == null && picture != null) Large(waiting.Picture.Id, picture);
        return result.Error == null;
    }

    /// <summary>Something could not be saved and is still there.</summary>
    public bool HasUnsaved { get { lock (_gate) return _waiting != null; } }

    /// <summary>EmberDeck ends, and with it what waits. So it is saved now: where the person wants it, or else in EmberDeck's own folder.
    /// Nobody is asked any more, so it does not matter whether Windows is locked.</summary>
    /// <param name="limit">For each of the two: a drive that hangs must not hold the end.</param>
    public async Task RescueAsync(TimeSpan limit)
    {
        Unsaved? waiting;
        lock (_gate) waiting = _waiting;
        if (waiting == null) return;
        foreach (var own in _config.Current.ShotFolder is { } chosen ? new[] { chosen, null } : [null])
        {
            try { if ((await Task.Run(() => Save(waiting.Picture, byDevice: false, own)).WaitAsync(limit).ConfigureAwait(false)).Item == null) continue; }
            catch (TimeoutException ex) { Log.Swallow("capture-rescue", ex); continue; }
            ITimer? timer = null;
            lock (_gate) if (_waiting?.Picture.Id == waiting.Picture.Id) (_waiting, timer, _over) = (null, _over, null);
            timer?.Dispose();
            Touch();
            return;
        }
    }

    /* ---------------- the world ---------------- */

    private CaptureError? Refusal() =>
        _world.TestCopy || _world.RemoteSession ? CaptureError.Failed
        : !_world.Unlocked || _world.Asleep ? CaptureError.Locked : null;

    private void WorldChanged()
    {
        var (unlocked, breaks) = (_world.Unlocked, _world.Breaks);
        lock (_gate)
        {
            // A picture of a chat must not lie open on the deck after the break, however late the news of it comes.
            var another = breaks > _breaks;
            if (!unlocked || another) (_last, _result) = (null, null);
            if (another) (_breaks, _since) = (breaks, Now());
            // The person is back: what they have deleted meanwhile is forgotten also by a deck that runs for weeks.
            if (another && unlocked && !_closed) Track(Task.Run(_library.Forget));
        }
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
        int seconds;
        try { seconds = CaptureNeeds.Seconds(profile, _config.Current.Hotkeys.Clip); }
        // The same field twice in a file somebody edited: what counted before still counts, and EmberDeck starts.
        catch (ArgumentException ex) { Log.Error("capture-needs", ex); return; }
        lock (_gate) _holds = seconds;
        Touch();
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
        lock (_gate) if (visible && _world.Breaks == breaks) _result = result;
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
        var (count, game) = (_library.Count, _world.Game);
        CaptureState state;
        lock (_gate)
        {
            var newest = _running.Count > 0 ? _running[^1] : null;
            state = new CaptureState(ability, ability == CaptureAbility.Ok ? CaptureAbility.Unchecked : ability,
                CaptureScreens.View(monitors, deck, choices.Screens), CaptureScreens.Missing(monitors, choices.Screens), Replay(choices, monitors, deck, game?.MonitorId), game?.InFront == true,
                newest == null ? null : new CaptureBusy(CaptureKind.Shot, newest.Key, newest.At, newest.Seen && unlocked && newest.Breaks == breaks ? newest.Id : null), _result,
                _waiting is { } w && unlocked ? new CaptureWaiting(CaptureKind.Shot, w.Picture.Key, w.Until.ToUnixTimeMilliseconds(), w.Error) : null, _last, _since, count);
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

    /// <summary>The settings as the person sees them: folders by a short name, sizes for the screen clips would come from.</summary>
    public CaptureSettings Settings(CaptureHotkeyStatus status)
    {
        var (choices, monitors, deck) = (_config.Current, _world.Monitors, _world.DeckMonitorId);
        int holds; lock (_gate) holds = _holds;
        var seconds = holds > 0 ? holds : CaptureNeeds.Usual;
        var screen = CaptureScreens.ForClips(choices.ClipScreen, _world.Game?.MonitorId, monitors, deck, choices.Screens);
        var used = screen == null ? choices.Quality : CaptureSizes.Used(screen.Width, screen.Height, choices.Quality, seconds, _world.InstalledMemory);
        int Clip(CaptureQuality quality) => screen == null ? 0 : CaptureSizes.ShownMegabytes(CaptureSizes.ClipBytes(CaptureSizes.For(screen.Width, screen.Height, quality), CaptureNeeds.Usual));
        return new CaptureSettings(choices.Mode, choices.ClipScreen, choices.Quality, used, choices.Sound, choices.Microphone, choices.Copy, seconds,
            Enum.GetValues<CaptureQuality>().ToDictionary(CaptureWords.Word, Clip), screen == null ? 0 : CaptureSizes.ShownMemory(CaptureSizes.For(screen.Width, screen.Height, used), seconds),
            _files.Describe(CaptureKind.Shot, choices.ShotFolder), _files.Describe(CaptureKind.Clip, choices.ClipFolder), choices.Hotkeys, status);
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
