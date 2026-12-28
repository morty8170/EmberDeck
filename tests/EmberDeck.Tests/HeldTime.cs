namespace EmberDeck.Tests;

/// <summary>A clock with its timers for tests about the moment between two threads. As in .NET, a timer that falls due
/// only puts its callback in line for a thread; here it stays there until the test runs it (<see cref="Take"/>,
/// <see cref="RunWaiting"/>). Arming a timer again does not take back a callback that waits already, and neither does
/// disposing one here (.NET's Dispose does until the callback has begun; one that has begun and waits for a lock goes on).
/// Time passes only with <see cref="Advance"/> and <see cref="Pass"/>; <see cref="SetClock"/> moves the PC's clock alone.</summary>
internal sealed class HeldTime : TimeProvider
{
    private readonly object _gate = new();
    private readonly List<HeldTimer> _timers = [];
    private readonly Queue<Action> _waiting = new();
    private DateTimeOffset _clock = new(2026, 12, 28, 12, 0, 0, TimeSpan.Zero);
    private long _passed;
    private TimeSpan _early;

    public override long TimestampFrequency => TimeSpan.TicksPerSecond;
    public override long GetTimestamp() { lock (_gate) return _passed; }
    public override DateTimeOffset GetUtcNow() { lock (_gate) return _clock; }

    /// <summary>The time that has passed since the start, whatever the clock says.</summary>
    public TimeSpan Passed => TimeSpan.FromTicks(GetTimestamp());
    /// <summary>Callbacks of timers that have fired and wait for a thread.</summary>
    public int Waiting { get { lock (_gate) return _waiting.Count; } }

    /// <summary>Somebody sets the PC's clock; no time passes.</summary>
    public void SetClock(DateTimeOffset clock) { lock (_gate) _clock = clock; }

    /// <summary>The next timer that is armed fires this much before its time (Windows counts in steps of up to 16 ms).</summary>
    public void FireEarly(TimeSpan by) { lock (_gate) _early = by; }

    /// <summary>Time passes; callbacks that fall due get in line and wait there.</summary>
    public void Advance(TimeSpan by)
    {
        lock (_gate)
        {
            var end = _passed + by.Ticks;
            while (NextLocked(end) is { } next) { MoveLocked(next.Due!.Value); FireLocked(next); }
            MoveLocked(end);
        }
    }

    /// <summary>Time passes on a PC with threads to spare: every callback runs the moment it falls due.</summary>
    public void Pass(TimeSpan by)
    {
        var end = GetTimestamp() + by.Ticks;
        RunWaiting();
        while (true)
        {
            HeldTimer? next;
            lock (_gate) next = NextLocked(end);
            if (next == null) break;
            Advance(TimeSpan.FromTicks(Math.Max(0, next.Due!.Value - GetTimestamp())));
            RunWaiting();
        }
        Advance(TimeSpan.FromTicks(end - GetTimestamp()));
    }

    /// <summary>The first callback in line, for the test to run when it wants to.</summary>
    public Action Take() { lock (_gate) return _waiting.Dequeue(); }

    /// <summary>Runs what waits, in order, also what gets in line meanwhile.</summary>
    public void RunWaiting()
    {
        while (true)
        {
            Action? next;
            lock (_gate) if (!_waiting.TryDequeue(out next)) return;
            next();
        }
    }

    public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
    {
        var timer = new HeldTimer(this, () => callback(state));
        lock (_gate) _timers.Add(timer);
        timer.Change(dueTime, period);
        return timer;
    }

    // Timers due at the same moment fire in the order they were made.
    private HeldTimer? NextLocked(long until) => _timers.Where(t => t.Due <= until).MinBy(t => t.Due);
    private void MoveLocked(long to) { if (to <= _passed) return; _clock += TimeSpan.FromTicks(to - _passed); _passed = to; }
    private void FireLocked(HeldTimer timer)
    {
        timer.Due = timer.Period > TimeSpan.Zero ? _passed + timer.Period.Ticks : null;
        _waiting.Enqueue(timer.Run);
    }

    private sealed class HeldTimer(HeldTime time, Action run) : ITimer
    {
        public long? Due;
        public TimeSpan Period;
        public Action Run => run;

        public bool Change(TimeSpan dueTime, TimeSpan period)
        {
            lock (time._gate)
            {
                if (!time._timers.Contains(this)) return false;
                if (dueTime > time._early) { dueTime -= time._early; time._early = TimeSpan.Zero; }
                // Whole milliseconds, as .NET's timers count.
                Due = dueTime == Timeout.InfiniteTimeSpan ? null : time._passed + TimeSpan.FromMilliseconds((long)dueTime.TotalMilliseconds).Ticks;
                Period = period;
                if (Due <= time._passed) time.FireLocked(this);
                return true;
            }
        }

        public void Dispose() { lock (time._gate) time._timers.Remove(this); }
        public ValueTask DisposeAsync() { Dispose(); return ValueTask.CompletedTask; }
    }
}