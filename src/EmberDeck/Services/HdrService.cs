namespace EmberDeck.Services;

/// <summary>What a screen says about HDR. The names in lower case are the words the interface gets (state key "hdr") and
/// a phone or tablet ("display.list").</summary>
public enum HdrState
{
    /// <summary>Windows does not say right now. Never shown as "off".</summary>
    Unknown,
    On,
    Off,
    /// <summary>The screen, its cable or its driver cannot do HDR.</summary>
    Unsupported,
    /// <summary>Windows does not show HDR here (<see cref="HdrReason"/> says why).</summary>
    Blocked,
    /// <summary>Two screens show the same picture: Windows offers no HDR then.</summary>
    Mirrored,
}

/// <summary>Why a screen is <see cref="HdrState.Blocked"/>.</summary>
public enum HdrReason
{
    None,
    /// <summary>A policy of this PC forbids it.</summary>
    Policy,
    /// <summary>HDR is switched on, but Windows holds it back for now (on battery, for example).</summary>
    Windows,
}

/// <summary>One active screen.</summary>
/// <param name="Id">The monitor's device path, as in <see cref="MonitorInfo.Id"/>.</param>
/// <param name="Hertz">The refresh rate, 0 when Windows does not tell.</param>
/// <param name="Error">Windows' error code behind <see cref="HdrState.Unknown"/>, otherwise 0.</param>
public sealed record DisplayColor(string Id, HdrState State, HdrReason Reason = HdrReason.None, double Hertz = 0, int Error = 0);

/// <summary>What one read brought: the active screens, or Windows' error code when it gave none.</summary>
public sealed record DisplayColors(IReadOnlyList<DisplayColor> Screens, int Error = 0);

/// <summary>HDR of the screens. Real screens are behind <see cref="WindowsDisplayColor"/>; tests use a fake and never
/// switch a real one.</summary>
public interface IDisplayColor
{
    DisplayColors Read();
    /// <summary>Asks Windows to switch HDR of exactly this screen; Windows' error code, 0 when it took the wish. That is
    /// no proof: whoever calls reads again.</summary>
    int Set(string id, bool on);
}

/// <summary>Why HDR of a screen was not switched.</summary>
public enum HdrProblem
{
    NotThere, Unsupported, Policy, Windows, Mirrored,
    /// <summary>Windows gives no access right now: locked, or a remote session.</summary>
    NotNow,
    /// <summary>The state cannot be read, so nobody could tell whether a switch worked.</summary>
    Unreadable,
    /// <summary>Windows refused with an error code of no special meaning.</summary>
    Refused,
    /// <summary>Windows took the wish, but the screen did not change; or the wish ended with the sleep or the app.</summary>
    NotSwitched,
    NoAnswer,
    /// <summary>A build for tests: it never switches a real screen.</summary>
    TestBuild,
}

/// <summary>HDR was not switched; the message is the sentence the person reads (German, its English in en-host.ts).</summary>
public sealed class HdrException : InvalidOperationException
{
    public HdrProblem Problem { get; }
    private HdrException(HdrProblem problem, string message) : base(message) => Problem = problem;

    /// <param name="code">Windows' error code, for <see cref="HdrProblem.Refused"/>.</param>
    internal static HdrException For(HdrProblem problem, int code = 0) => new(problem, problem switch
    {
        HdrProblem.NotThere => "Dieser Bildschirm ist gerade aus oder nicht angeschlossen.",
        HdrProblem.Unsupported => "Dieser Bildschirm kann kein HDR.",
        HdrProblem.Policy => "HDR ist auf diesem PC gesperrt.",
        HdrProblem.Windows => "Windows lässt HDR gerade nicht zu, zum Beispiel im Akkubetrieb.",
        HdrProblem.Mirrored => "HDR geht nicht, solange zwei Bildschirme dasselbe Bild zeigen.",
        HdrProblem.NotNow => "Windows lässt das Umschalten gerade nicht zu. Versuch es gleich noch einmal.",
        HdrProblem.Unreadable => "Windows sagt gerade nicht, ob HDR an ist. Versuch es gleich noch einmal.",
        HdrProblem.Refused => $"Windows hat HDR nicht umgeschaltet (Fehler {code}).",
        HdrProblem.NoAnswer => "Windows antwortet gerade nicht. Versuch es gleich noch einmal.",
        HdrProblem.TestBuild => Loc.T("Diese Testversion schaltet HDR nicht um.", "This test build does not switch HDR."),
        _ => "HDR wurde nicht umgeschaltet. Versuch es noch einmal.",
    });
}

/// <summary>A screen as it is shown.</summary>
/// <param name="Busy">A switch runs; until it is done the state is the one from before.</param>
public sealed record HdrScreen(string Id, HdrState State, HdrReason Reason = HdrReason.None, bool Busy = false)
{
    /// <summary><c>{ id, state, reason?, busy? }</c>: "on", "off", "unsupported", "blocked" (reason "policy" or "windows"),
    /// "mirrored" or "unknown".</summary>
    public JsonObject ToJson()
    {
        var json = new JsonObject { ["id"] = Id, ["state"] = State.ToString().ToLowerInvariant() };
        if (Reason != HdrReason.None) json["reason"] = Reason.ToString().ToLowerInvariant();
        if (Busy) json["busy"] = true;
        return json;
    }
}

/// <summary>
/// HDR of the screens, read and switched. Switching makes the screens dark for a moment, so:
/// one switch at a time, also across screens; taps on a screen that is still waiting for its turn become one wish, the
/// last one; a switch counts only once Windows shows it in a new read, and is never tried again by itself. Until then the
/// last known states stay on show, so nothing jumps while Windows names no screen. A wish that has not reached Windows
/// when the PC goes to sleep or EmberDeck quits is dropped. A switch that Windows does not come back from makes its own
/// screen unknown, not the others: they are read on, and every tap is told at once until Windows answers. What was
/// switched stays: HDR is the person's own Windows setting, nothing is given back.
/// Everything runs off the caller's thread; any thread may call.
/// </summary>
/// <param name="color">The screens.</param>
/// <param name="pause">Waits between two looks after a switch (tests: not at all).</param>
/// <param name="limit">The longest time for one switch, counted from its own start (12 s: about 5 s of looks and the time
/// Windows needs for its answers). Waiting for the switches before it does not count.</param>
public sealed class HdrService(IDisplayColor color, Func<TimeSpan, Task>? pause = null, TimeSpan? limit = null)
{
    /// <summary>A tap: its screen and direction (a later tap on the same screen changes it while it waits).</summary>
    private sealed class Wish(string id, int epoch)
    {
        public string Id { get; } = id;
        public int Epoch { get; } = epoch;
        public bool On;
        /// <summary>Throws when whoever tapped last may no longer switch.</summary>
        public Action? Still;
        public Task<HdrScreen> Done = null!;
    }

    /// <summary>Pauses between two looks after a switch, together about 5 s: most screens are back within one or two.</summary>
    private static readonly TimeSpan[] Looks = [.. new[] { 100, 150, 250, 500, 500, 500, 1000, 1000, 1000 }.Select(ms => TimeSpan.FromMilliseconds(ms))];
    private readonly Func<TimeSpan, Task> _pause = pause ?? Task.Delay;
    private readonly TimeSpan _limit = limit ?? TimeSpan.FromSeconds(12);
    private readonly SemaphoreSlim _turn = new(1, 1);
    private readonly object _gate = new();
    // All under _gate.
    private readonly Dictionary<string, Wish> _waiting = new(StringComparer.OrdinalIgnoreCase);
    private DisplayColors? _last;
    private Task<DisplayColors>? _reading;
    /// <summary>The switch that runs, and whether it was given up because Windows does not come back from it.</summary>
    private Wish? _running;
    private bool _stuck, _ended;
    /// <summary>Cancelled once the running switch is given up: whoever waits behind it is told as well.</summary>
    private CancellationTokenSource _noAnswer = new();
    private int _switches, _epoch;
    /// <summary>The screens that cannot do HDR, as Windows last said: that does not end because it says nothing for a while.</summary>
    private readonly HashSet<string> _without = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>A state, or whether a screen is being switched, is different now. Raised on any thread.</summary>
    public event Action? Changed;

    /// <summary>Reads the screens. Reads at the same time are one; while a switch runs nothing is read and the last states
    /// are the answer, unless that switch hangs. A read that hangs as well does not end: the regular update counts that.</summary>
    public Task<DisplayColors> ReadAsync()
    {
        lock (_gate)
        {
            if (Switching && _last != null) return Task.FromResult(_last);
            if (_reading is { IsCompleted: false }) return _reading;
            var switches = _switches;
            return _reading = Task.Run(() => Accept(color.Read(), switches));
        }
    }

    /// <summary>A switch runs that Windows may still come back from. Under _gate.</summary>
    private bool Switching => _running != null && !_stuck;

    /// <summary>A finished read becomes the known state, unless a switch began or ended since it started: it may be older.</summary>
    private DisplayColors Accept(DisplayColors read, int switches)
    {
        bool changed;
        lock (_gate)
        {
            if (Switching || switches != _switches) return _last ?? read;
            changed = !Same(_last, read);
            Learn(read);
        }
        if (changed) Raise();
        return read;
    }

    /// <summary>The known state from here on. Under _gate.</summary>
    private void Learn(DisplayColors read)
    {
        _last = read;
        foreach (var screen in read.Screens)
            if (screen.State == HdrState.Unsupported) _without.Add(screen.Id);
            else if (screen.State != HdrState.Unknown) _without.Remove(screen.Id);
    }

    private static bool Same(DisplayColors? a, DisplayColors b) => a != null && a.Error == b.Error && a.Screens.SequenceEqual(b.Screens);

    /// <summary>One screen as it is shown now.</summary>
    public HdrScreen Of(string id)
    {
        lock (_gate)
        {
            var busy = Is(_running?.Id, id);
            if (busy && _stuck) return new HdrScreen(id, HdrState.Unknown);
            var screen = _last?.Screens.FirstOrDefault(s => Is(s.Id, id));
            if (screen is { State: not HdrState.Unknown }) return new HdrScreen(id, screen.State, screen.Reason, busy);
            // No screen at all because no driver knows colours; otherwise it is asked again, never taken for "off".
            return new HdrScreen(id, _last is { Error: Win32Code.NotSupported } || _without.Contains(id) ? HdrState.Unsupported : HdrState.Unknown, HdrReason.None, busy);
        }
    }

    /// <summary>The state key "hdr": the monitors of the list (MonitorInfo.Id) in its order; null before the first read.</summary>
    public JsonArray? State(IEnumerable<string> ids)
    {
        lock (_gate) if (_last == null) return null;
        return new JsonArray([.. ids.Select(id => (JsonNode)Of(id).ToJson())]);
    }

    /// <summary>In place of <see cref="State"/> while nobody knows: never the last state and never "off". Only a screen that
    /// cannot do HDR stays one.</summary>
    public JsonArray Unreadable(IEnumerable<string> ids)
    {
        lock (_gate) return new JsonArray([.. ids.Select(id => (JsonNode)new HdrScreen(id, _without.Contains(id) ? HdrState.Unsupported : HdrState.Unknown).ToJson())]);
    }

    /// <summary>Another number after every switch, null while one runs: what Windows tells about its screens counts only when
    /// this was the same before and after asking (<see cref="HdrDesk"/>).</summary>
    public int? Calm { get { lock (_gate) return Switching ? null : _switches; } }

    private static bool Is(string? a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    /// <summary>Switches HDR of exactly this screen on or off (never "the other way": a tap that comes twice or late must not
    /// turn it round). The answer is the state read afterwards; <see cref="HdrException"/> says why it did not work.</summary>
    /// <param name="still">Asked right before the switch goes to Windows, on another thread, because a tap may have waited
    /// behind others: throws when it must not happen any more (the PC is locked, the device lost its right).</param>
    public async Task<HdrScreen> SetAsync(string id, bool on, Action? still = null)
    {
        Wish wish;
        lock (_gate)
        {
            if (_ended) throw HdrException.For(HdrProblem.NotSwitched);
            if (_stuck) throw HdrException.For(HdrProblem.NoAnswer);
            if (!_waiting.TryGetValue(id, out wish!))
            {
                var added = _waiting[id] = wish = new Wish(id, _epoch);
                added.Done = Task.Run(() => RunAsync(added));
                // Seen here even when every caller has given up waiting.
                _ = added.Done.ContinueWith(done => _ = done.Exception, CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
            }
            wish.On = on; wish.Still = still;
        }
        return await wish.Done.ConfigureAwait(false);
    }

    /// <summary>Waits for its turn, however many switches are before it, and then at most <see cref="_limit"/> for its own.</summary>
    private async Task<HdrScreen> RunAsync(Wish wish)
    {
        CancellationToken noAnswer;
        lock (_gate) noAnswer = _noAnswer.Token;
        try { await _turn.WaitAsync(noAnswer).ConfigureAwait(false); }
        catch (OperationCanceledException)
        {
            // Taken off the list, so it never switches minutes later.
            lock (_gate) Remove(wish);
            throw HdrException.For(HdrProblem.NoAnswer);
        }
        // On a thread of its own: Windows holds it as long as it likes, and the turn is given on only when it comes back.
        var turn = Task.Run(() => TurnAsync(wish));
        _ = turn.ContinueWith(done => _ = done.Exception, CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
        try { return await turn.WaitAsync(_limit).ConfigureAwait(false); }
        catch (TimeoutException) when (GiveUp(wish)) { throw Failed(HdrProblem.NoAnswer, 0); }
        catch (TimeoutException) { return await turn.ConfigureAwait(false); } // it ended at this very moment
    }

    /// <summary>Windows does not come back from the switch: the screen no longer claims to be switching. False when the
    /// switch has just ended.</summary>
    private bool GiveUp(Wish wish)
    {
        CancellationTokenSource waiting;
        lock (_gate)
        {
            if (_running != wish) return false;
            _stuck = true;
            waiting = _noAnswer;
        }
        waiting.Cancel();
        Raise();
        return true;
    }

    private async Task<HdrScreen> TurnAsync(Wish wish)
    {
        try
        {
            bool on; Action? still;
            lock (_gate)
            {
                Remove(wish);
                if (Dropped(wish)) throw HdrException.For(HdrProblem.NotSwitched);
                on = wish.On; still = wish.Still; _running = wish; _switches++;
            }
            Raise();
            DisplayColors? seen = null;
            try
            {
                await SwitchAsync(wish, on, still, read => seen = read).ConfigureAwait(false);
            }
            finally
            {
                lock (_gate)
                {
                    _running = null; _switches++;
                    if (_stuck) { _stuck = false; _noAnswer = new CancellationTokenSource(); }
                    if (seen != null) Learn(seen);
                }
                Raise();
            }
            return Of(wish.Id);
        }
        finally { _turn.Release(); }
    }

    private void Remove(Wish wish) { if (_waiting.GetValueOrDefault(wish.Id) == wish) _waiting.Remove(wish.Id); }
    private bool Dropped(Wish wish) => _ended || wish.Epoch != _epoch;

    private async Task SwitchAsync(Wish wish, bool on, Action? still, Action<DisplayColors> seen)
    {
        var target = on ? HdrState.On : HdrState.Off;
        var before = color.Read();
        seen(before);
        var screen = Find(before, wish.Id);
        if (screen?.State == target) return;
        if (Refusal(screen, before.Error, on) is { } refusal) throw Failed(refusal, screen?.Error ?? before.Error);
        still?.Invoke();
        // Also when this look took so long that the wish was given up: the person was told so.
        lock (_gate) if (Dropped(wish) || _stuck) throw HdrException.For(HdrProblem.NotSwitched);

        Report.Breadcrumbs.Add("display", "hdr", on ? "on" : "off");
        var error = color.Set(wish.Id, on);
        var after = color.Read();
        // After a refusal one look is enough. Otherwise wait for the screen, and for the others that went dark with it.
        for (var look = 0; error == Win32Code.Success && look < Looks.Length && !(Find(after, wish.Id)?.State == target && Back(before, after)); look++)
        {
            await _pause(Looks[look]).ConfigureAwait(false);
            after = color.Read();
        }
        seen(after);
        var now = Find(after, wish.Id);
        if (now?.State != target)
            throw Failed(error != Win32Code.Success ? Meaning(error) : now is { State: HdrState.Blocked, Reason: HdrReason.Windows } ? HdrProblem.Windows : HdrProblem.NotSwitched, error);
        if (RateChange(screen!.Hertz, now.Hertz, on) is { } change) Log.Info("hdr", change);
    }

    /// <summary>The line for the log when the refresh rate is another one after the switch, otherwise null. Only written
    /// down: whether Windows changes it with HDR is not known yet.</summary>
    internal static string? RateChange(double before, double after, bool on) =>
        before > 0 && after > 0 && Math.Abs(before - after) >= 0.5
            ? string.Create(System.Globalization.CultureInfo.InvariantCulture, $"refresh rate {before:0.#} Hz before, {after:0.#} Hz after switching {(on ? "on" : "off")}") : null;

    private static DisplayColor? Find(DisplayColors read, string id) => read.Screens.FirstOrDefault(s => Is(s.Id, id));

    /// <summary>Every screen that was readable before is so again.</summary>
    private static bool Back(DisplayColors before, DisplayColors after) =>
        before.Screens.All(old => old.State == HdrState.Unknown || Find(after, old.Id) is { State: not HdrState.Unknown });

    /// <summary>Why this screen cannot be switched, known without asking Windows to; null when it can. A wish that Windows
    /// holds back can be taken back ("off").</summary>
    internal static HdrProblem? Refusal(DisplayColor? screen, int error, bool on) => screen switch
    {
        null => error == Win32Code.Success ? HdrProblem.NotThere : Meaning(error),
        { State: HdrState.Unsupported } => HdrProblem.Unsupported,
        { State: HdrState.Mirrored } => HdrProblem.Mirrored,
        { State: HdrState.Blocked, Reason: HdrReason.Windows } => on ? HdrProblem.Windows : null,
        { State: HdrState.Blocked } => HdrProblem.Policy,
        { State: HdrState.Unknown } => screen.Error == Win32Code.AccessDenied ? HdrProblem.NotNow : HdrProblem.Unreadable,
        _ => null,
    };

    private static HdrProblem Meaning(int error) => error switch
    {
        Win32Code.AccessDenied => HdrProblem.NotNow,
        Win32Code.NotSupported => HdrProblem.Unsupported,
        Win32Code.NotFound => HdrProblem.NotThere,
        Win32Code.TestBuild => HdrProblem.TestBuild,
        _ => HdrProblem.Refused,
    };

    /// <summary>The reason also goes to the events of a problem report: fixed words, never the screen.</summary>
    private static HdrException Failed(HdrProblem problem, int code)
    {
        Report.Breadcrumbs.Add("display", "hdr-failed", problem.ToString());
        return HdrException.For(problem, code);
    }

    /// <summary>The PC goes to sleep: taps that still wait for their turn must not switch a screen after it woke up.</summary>
    public void DropWaiting()
    {
        lock (_gate) { _epoch++; _waiting.Clear(); }
    }

    /// <summary>EmberDeck quits: no new switch, no waiting one, no event any more. One that Windows already has finishes
    /// there by itself; nobody waits for it.</summary>
    public void End()
    {
        lock (_gate) { _ended = true; _waiting.Clear(); }
    }

    private void Raise()
    {
        lock (_gate) if (_ended) return;
        Changed?.Invoke();
    }
}
