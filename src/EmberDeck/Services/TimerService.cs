using System.Globalization;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>
/// The kitchen timers (timer widgets that are not sleep timers), one per widget id, in the host (Android app plan, lane
/// L8a): the panel and every phone or tablet show and change the same timer, it keeps running while the interface reloads
/// or shows another view, and it rings on the PC as before – a notice of the source "Timer" (<see cref="Notice"/>), which
/// the panel shows even with "Nicht stören". Until 0.30 each timer lived in the panel's local storage and the panel rang
/// it; the panel still keeps a copy there and hands it over once after EmberDeck starts (<see cref="Adopt"/>), so a timer
/// survives a restart as before. Nothing is written to the profile or to a file of its own.
/// <para>"Nicht stören" belongs to the profile, which the panel saves: a timer that should switch it on asks the panel
/// (<see cref="DndWanted"/>) only when it is off, and asks to switch it off again when it ends or is reset.</para>
/// <para>Thread-safe; the events come outside the lock on the caller's thread or the timer's (MainWindow takes them to the
/// UI thread).</para>
/// </summary>
public sealed partial class TimerService : IDisposable
{
    /// <summary>A new timer's length, as the widget always had it.</summary>
    public const int DefaultSeconds = 25 * 60;
    /// <summary>At most a day.</summary>
    public const int MaxSeconds = 24 * 60 * 60;
    /// <summary>How many own lengths are kept for one tap (the picker's history).</summary>
    public const int MaxRecent = 5;
    /// <summary>A repeating alarm ends by itself after this long (safety cutoff: nobody is there, or a device was lost).</summary>
    public const int AlarmMaxSeconds = 30 * 60;
    /// <summary>So long after a timer gave "Nicht stören" back, who starts it again may still say that it is on: the panel hears of it by an event,
    /// and the saved profile a device's start goes by follows with the autosave.</summary>
    private static readonly TimeSpan DndLag = TimeSpan.FromSeconds(3);

    /// <summary>One timer: its length, its end while it runs, the time left while it stands, whether it switched "Nicht
    /// stören" on, and when it last rang (for a device that shows it later).</summary>
    public sealed record Kitchen(int Duration, DateTimeOffset? Ends, int Remaining, bool DndSet, DateTimeOffset? Rang)
    {
        public static readonly Kitchen Fresh = new(DefaultSeconds, null, DefaultSeconds, false, null);
        /// <summary>The last own lengths in seconds (<see cref="SetSeconds"/>), the newest first, at most <see cref="MaxRecent"/>.</summary>
        public IReadOnlyList<int> Recent { get; init; } = [];
        /// <summary>Since when the alarm repeats (the widget's "Alarm wiederholen, bis ich ihn beende"), until somebody ends
        /// it or <see cref="AlarmMaxSeconds"/> have passed.</summary>
        public DateTimeOffset? Alarm { get; init; }
        /// <summary>When it last gave "Nicht stören" back (<see cref="DndLag"/>).</summary>
        public DateTimeOffset? DndBack { get; init; }
        /// <summary>It stands again and holds "Nicht stören" no more.</summary>
        public Kitchen Quiet(DateTimeOffset now) => this with { Ends = null, DndSet = false, Alarm = null, DndBack = DndSet ? now : DndBack };
        public bool Running => Ends != null;
        /// <summary>Whole seconds left, rounded up as the widget shows them.</summary>
        public int Left(DateTimeOffset now) => Ends is { } end ? (int)Math.Max(0, Math.Ceiling((end - now).TotalMilliseconds / 1000)) : Remaining;
    }

    /// <summary>A timer ran out: its widget id, its length in seconds, whether it had switched "Nicht stören" on.</summary>
    public sealed record Finish(string Id, int Duration, bool DndSet);

    /// <summary>The notice on the PC when a timer ran out (NotificationCenter.Add).</summary>
    public sealed record TimeUp(string Id, string Source, string Title, string Message);

    private readonly object _gate = new();
    private readonly Dictionary<string, Kitchen> _timers = new(StringComparer.Ordinal);
    private readonly Func<DateTimeOffset> _now;
    private readonly ITimer? _tick;
    private bool _disposed;

    /// <summary>Something changed (a command, a timer ran out, a hand-over).</summary>
    public event Action? Changed;
    /// <summary>A timer ran out (once; it is back at its length already).</summary>
    public event Action<Finish>? Finished;
    /// <summary>Asks the panel to switch "Nicht stören" on (true) or off again (false).</summary>
    public event Action<bool>? DndWanted;

    /// <param name="now">The clock (tests).</param>
    /// <param name="schedule">False: no timer of its own, <see cref="Check"/> is called by hand (tests).</param>
    /// <param name="time">Where its own timer comes from (tests).</param>
    public TimerService(Func<DateTimeOffset>? now = null, bool schedule = true, TimeProvider? time = null)
    {
        _now = now ?? (() => DateTimeOffset.UtcNow);
        if (schedule) _tick = (time ?? TimeProvider.System).CreateTimer(_ => Check(), null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }

    /// <summary>The timers as the interface reads them: <c>{ now, timers: { id: { duration, end, remaining, dndSet, rang } } }</c>
    /// (times in Unix milliseconds of the PC's clock; a device sets its own clock against <c>now</c>). With
    /// <paramref name="ids"/> exactly those (a timer never used is fresh), otherwise every timer that was used.</summary>
    public JsonObject Read(IEnumerable<string>? ids = null)
    {
        var now = _now();
        var timers = new JsonObject();
        lock (_gate)
        {
            if (ids == null) foreach (var (id, timer) in _timers) timers[id] = Json(timer);
            else foreach (var id in ids.Distinct(StringComparer.Ordinal)) timers[id] = Json(_timers.GetValueOrDefault(id) ?? Kitchen.Fresh);
        }
        return new JsonObject { ["now"] = now.ToUnixTimeMilliseconds(), ["timers"] = timers };
    }

    /// <summary>Starts the timer, or lets a paused one go on, with the time it has left. <paramref name="wantsDnd"/>: the
    /// widget's "Nicht stören während der Timer läuft"; it is switched on only when <paramref name="dndOn"/> says it is
    /// off, so the timer never switches off what the person switched on.</summary>
    public JsonObject Start(string id, bool wantsDnd, bool dndOn)
    {
        ValidId(id);
        var askDnd = false;
        lock (_gate)
        {
            var timer = Get(id);
            if (!timer.Running)
            {
                var since = _now() - timer.DndBack;
                askDnd = wantsDnd && (!dndOn || since >= TimeSpan.Zero && since < DndLag);
                var left = Math.Max(1, timer.Left(_now()));
                _timers[id] = timer with { Ends = _now().AddSeconds(left), Remaining = left, DndSet = askDnd || timer.DndSet, Alarm = null };
            }
        }
        if (askDnd) DndWanted?.Invoke(true);
        return Done(id);
    }

    /// <summary>Stops a running timer where it is. The seconds are rounded up; in the first one it has a second less all the same, or it would
    /// look as if it had never begun.</summary>
    public JsonObject Pause(string id)
    {
        ValidId(id);
        lock (_gate)
        {
            var timer = Get(id);
            if (timer.Running) _timers[id] = timer with { Ends = null, Remaining = Math.Min(timer.Left(_now()), Math.Max(1, timer.Duration - 1)) };
        }
        return Done(id);
    }

    /// <summary>More time ("+1 Minute"): the length and, running or not, the time left grow by it.</summary>
    public JsonObject Extend(string id, double minutes)
    {
        ValidId(id);
        if (!double.IsFinite(minutes) || minutes <= 0 || minutes > 120) throw Arg.Invalid("minutes");
        var seconds = (int)Math.Round(minutes * 60);
        lock (_gate)
        {
            var timer = Get(id);
            var duration = Math.Min(MaxSeconds, timer.Duration + seconds);
            var added = duration - timer.Duration;
            _timers[id] = timer.Running
                ? timer with { Duration = duration, Ends = timer.Ends!.Value.AddSeconds(added), Alarm = null }
                : timer with { Duration = duration, Remaining = Math.Min(MaxSeconds, timer.Remaining + added), Alarm = null };
        }
        return Done(id);
    }

    /// <summary>Back to its length, stopped ("Zurücksetzen"); "Nicht stören" the timer switched on goes off again.</summary>
    public JsonObject Reset(string id)
    {
        ValidId(id);
        bool dndSet;
        lock (_gate)
        {
            var timer = Get(id);
            dndSet = timer.DndSet;
            _timers[id] = timer.Quiet(_now()) with { Remaining = timer.Duration };
        }
        if (dndSet) DndWanted?.Invoke(false);
        return Done(id);
    }

    /// <summary>A new length (the presets 5, 15, 25, 45 minutes), stopped.</summary>
    public JsonObject Set(string id, double minutes)
    {
        ValidId(id);
        if (!double.IsFinite(minutes) || minutes < 1 || minutes > MaxSeconds / 60) throw Arg.Invalid("minutes");
        return SetLength(id, (int)Math.Round(minutes * 60), remember: false);
    }

    /// <summary>An own length in whole seconds (1 second up to a day), stopped; it goes to the front of the last own
    /// lengths (<see cref="MaxRecent"/>, each only once) that every device offers for one tap.</summary>
    public JsonObject SetSeconds(string id, int seconds)
    {
        ValidId(id);
        if (seconds < 1 || seconds > MaxSeconds) throw Arg.Invalid("seconds");
        return SetLength(id, seconds, remember: true);
    }

    private JsonObject SetLength(string id, int seconds, bool remember)
    {
        bool dndSet;
        lock (_gate)
        {
            var timer = Get(id);
            dndSet = timer.DndSet;
            var recent = remember ? Remember(timer.Recent, seconds) : timer.Recent;
            _timers[id] = timer.Quiet(_now()) with { Duration = seconds, Remaining = seconds, Recent = recent };
        }
        if (dndSet) DndWanted?.Invoke(false);
        return Done(id);
    }

    /// <summary>`seconds` first, the same lengths after it, at most <see cref="MaxRecent"/> in all.</summary>
    public static IReadOnlyList<int> Remember(IEnumerable<int> recent, int seconds) =>
        new[] { seconds }.Concat(recent.Where(s => s != seconds)).Take(MaxRecent).ToArray();

    /// <summary>A timer that ran out starts its repeating alarm (the widget asks for it): the devices read it with the
    /// timer and ring until <see cref="Dismiss"/> or <see cref="AlarmMaxSeconds"/>. Nothing for a timer that is gone, or
    /// that runs or was changed since (a new start ends the alarm).</summary>
    public bool Ring(string id)
    {
        lock (_gate)
        {
            if (!_timers.TryGetValue(id, out var timer) || timer.Running || timer.Alarm != null) return false;
            _timers[id] = timer with { Alarm = _now() };
        }
        Changed?.Invoke();
        Schedule();
        return true;
    }

    /// <summary>Ends a repeating alarm ("Alarm beenden", on the panel or a device); false when none rings.</summary>
    public bool Dismiss(string id)
    {
        ValidId(id);
        lock (_gate)
        {
            if (!_timers.TryGetValue(id, out var timer) || timer.Alarm == null) return false;
            _timers[id] = timer with { Alarm = null };
        }
        Changed?.Invoke();
        Schedule();
        return true;
    }

    /// <summary>Whether a repeating alarm rings (the PC's sound goes on while it does).</summary>
    public bool IsRinging { get { lock (_gate) return _timers.Values.Any(t => t.Alarm != null); } }

    /// <summary>The panel hands over a timer it kept in its local storage before this start (until 0.30 the timers lived
    /// there). Taken only when the host has none for that widget yet: the host's own state always wins. A timer whose
    /// end passed while EmberDeck was closed rings right away, as the panel did.</summary>
    public bool Adopt(string id, int duration, long? end, int remaining, bool dndSet, IReadOnlyList<int>? recent = null)
    {
        ValidId(id);
        if (duration is < 1 or > MaxSeconds) throw Arg.Invalid("duration");
        if (remaining < 0 || remaining > duration) throw Arg.Invalid("remaining");
        // The kept own lengths: only valid ones, each once, at most MaxRecent (a list that is not one is not taken).
        var kept = (recent ?? []).Where(s => s is >= 1 and <= MaxSeconds).Distinct().Take(MaxRecent).ToArray();
        DateTimeOffset? ends = null;
        if (end is { } ms)
        {
            try { ends = DateTimeOffset.FromUnixTimeMilliseconds(ms); }
            catch (ArgumentOutOfRangeException) { throw Arg.Invalid("end"); }
            if (ends > _now().AddSeconds(MaxSeconds)) throw Arg.Invalid("end");
        }
        lock (_gate)
        {
            if (_timers.ContainsKey(id)) return false;
            _timers[id] = new Kitchen(duration, ends, remaining, dndSet, null) { Recent = kept };
        }
        Changed?.Invoke();
        Check();
        return true;
    }

    /// <summary>A timer whose widget is gone: forgotten (it never rings again).</summary>
    public void Forget(string id)
    {
        bool removed;
        lock (_gate) removed = _timers.Remove(id);
        if (removed) Changed?.Invoke();
        Schedule();
    }

    /// <summary>Rings every timer whose end has come (once each: it is back at its length right away) and plans the next
    /// check. Called by its own timer; tests call it by hand.</summary>
    public void Check()
    {
        var finished = new List<Finish>();
        var silenced = false;
        lock (_gate)
        {
            if (_disposed) return;
            var now = _now();
            foreach (var (id, timer) in _timers.ToList())
            {
                // A repeating alarm that nobody ended: it stops by itself (safety cutoff).
                if (timer.Alarm is { } since && since.AddSeconds(AlarmMaxSeconds) <= now) { _timers[id] = timer with { Alarm = null }; silenced = true; continue; }
                if (timer.Ends is not { } end || end > now) continue;
                finished.Add(new Finish(id, timer.Duration, timer.DndSet));
                _timers[id] = timer.Quiet(now) with { Remaining = timer.Duration, Rang = now };
            }
        }
        if (silenced && finished.Count == 0) Changed?.Invoke();
        if (finished.Count > 0)
        {
            Changed?.Invoke();
            foreach (var done in finished) Finished?.Invoke(done);
            if (finished.Any(done => done.DndSet)) DndWanted?.Invoke(false);
        }
        Schedule();
    }

    /// <summary>The notice on the PC for a timer that ran out, in the host's language (the interface shows host texts as
    /// they come, translating only fixed ones).</summary>
    public static TimeUp Notice(Finish done, DateTimeOffset now, bool english)
    {
        // Whole minutes as before; an own length with seconds as "1:30" (hours: "1:02:03").
        var exact = done.Duration % 60 != 0;
        var length = !exact ? Math.Round(done.Duration / 60.0).ToString(CultureInfo.InvariantCulture)
            : done.Duration >= 3600 ? $"{done.Duration / 3600}:{done.Duration % 3600 / 60:00}:{done.Duration % 60:00}"
            : $"{done.Duration / 60}:{done.Duration % 60:00}";
        return new TimeUp($"timer-{done.Id}-{now.ToUnixTimeMilliseconds()}", "Timer",
            english ? "Timer finished" : "Timer abgelaufen",
            english ? $"{length} minutes are up." : $"{length} Minuten sind um.");
    }

    /// <summary>The widget asks for a repeating alarm ("Alarm wiederholen, bis ich ihn beende").</summary>
    public static bool IsRepeating(JsonObject widget) =>
        IsKitchen(widget) && (widget["config"] as JsonObject)?["timerRepeat"] is JsonValue v && v.TryGetValue<bool>(out var on) && on;

    /// <summary>The ids of the kitchen timers that repeat their alarm, on every page of every view and device layout.</summary>
    public static IReadOnlySet<string> RepeatingIds(JsonNode? profile) => IdsOf(profile, IsRepeating);

    /// <summary>The ids of the kitchen timers of a saved profile: timer widgets that are not sleep timers, on every page
    /// of every view and of every device layout.</summary>
    public static IReadOnlySet<string> KitchenIds(JsonNode? profile) => IdsOf(profile, IsKitchen);

    private static IReadOnlySet<string> IdsOf(JsonNode? profile, Func<JsonObject, bool> wanted)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        if (profile is not JsonObject saved) return ids;
        var pages = new List<JsonNode?>();
        if (saved["layouts"] is JsonObject layouts) foreach (var (_, list) in layouts) pages.AddRange(list as JsonArray ?? []);
        foreach (var layout in (saved["deviceLayouts"] as JsonArray ?? []).OfType<JsonObject>()) pages.AddRange(layout["pages"] as JsonArray ?? []);
        foreach (var widget in pages.OfType<JsonObject>().SelectMany(page => (page["widgets"] as JsonArray ?? []).OfType<JsonObject>()))
            if (wanted(widget) && Text(widget["id"]) is { } id) ids.Add(id);
        return ids;
    }

    /// <summary>The focus timer of the Development page (src/ui/src/development/FocusCard.tsx). It stands on no saved page: the
    /// page draws it itself, and on a phone or tablet it is one of the fixed pages' cards (RemoteDashboard.Views.cs).</summary>
    public const string FocusId = "view-focus";

    /// <summary>Whether somebody still has this timer: a widget of the profile, or the Development page.</summary>
    public static bool IsKept(JsonNode? profile, string id) => id == FocusId || KitchenIds(profile).Contains(id);

    /// <summary>A timer widget that is not a sleep timer.</summary>
    public static bool IsKitchen(JsonObject widget) =>
        Text(widget["kind"]) == "timer" && Text((widget["config"] as JsonObject)?["timerMode"]) != "sleep";

    public void Dispose()
    {
        lock (_gate) _disposed = true;
        _tick?.Dispose();
    }

    private Kitchen Get(string id) => _timers.GetValueOrDefault(id) ?? Kitchen.Fresh;

    private JsonObject Done(string id)
    {
        Changed?.Invoke();
        Schedule();
        return Read([id]);
    }

    /// <summary>The next check: at the next end (at most a minute away, so a clock change is caught), none while no
    /// timer runs.</summary>
    private void Schedule()
    {
        if (_tick == null) return;
        lock (_gate)
        {
            if (_disposed) return;
            var ends = _timers.Values.Where(t => t.Ends != null).Select(t => t.Ends!.Value)
                .Concat(_timers.Values.Where(t => t.Alarm != null).Select(t => t.Alarm!.Value.AddSeconds(AlarmMaxSeconds))).ToList();
            var due = ends.Count == 0 ? Timeout.InfiniteTimeSpan : TimeSpan.FromMilliseconds(Math.Clamp((ends.Min() - _now()).TotalMilliseconds + 20, 0, 60_000));
            // Armed under the lock: two threads that plan at once (a timer ends, another one starts) must not leave the
            // older plan, or none, as the last word.
            try { _tick.Change(due, Timeout.InfiniteTimeSpan); }
            catch (ObjectDisposedException) { /* closing */ }
        }
    }

    private static JsonObject Json(Kitchen timer) => new()
    {
        ["duration"] = timer.Duration,
        ["end"] = timer.Ends?.ToUnixTimeMilliseconds(),
        ["remaining"] = timer.Remaining,
        ["dndSet"] = timer.DndSet,
        ["rang"] = timer.Rang?.ToUnixTimeMilliseconds(),
        ["recent"] = new JsonArray(timer.Recent.Select(s => (JsonNode?)JsonValue.Create(s)).ToArray()),
        ["ringing"] = timer.Alarm?.ToUnixTimeMilliseconds(),
    };

    private static void ValidId(string id)
    {
        if (id is null || !IdPattern().IsMatch(id)) throw Arg.Invalid("id");
    }

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    /// <summary>A widget id as the interface makes them (ids.ts: letters, digits, dashes) or older and imported profiles
    /// have them (also dots and colons); never a path, a space or a control character.</summary>
    [GeneratedRegex(@"^[A-Za-z0-9_.:-]{1,128}\z")]
    private static partial Regex IdPattern();
}
