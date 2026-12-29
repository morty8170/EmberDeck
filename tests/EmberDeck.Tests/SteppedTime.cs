namespace EmberDeck.Tests;

/// <summary>
/// A clock with timers that only move when a test says so, for code that takes a <see cref="TimeProvider"/>. A test that
/// waits for real milliseconds fails on a busy PC although the app is right; here a burst is a burst, and "nothing more
/// happens" is certain once the time has been stepped past it. Timers fire on the stepping thread, in the order they are due.
/// </summary>
internal sealed class SteppedTime : TimeProvider
{
    private readonly Lock _gate = new();
    private readonly List<Entry> _timers = [];
    private readonly DateTimeOffset _start = new(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);
    private TimeSpan _elapsed, _clockSet;

    public override DateTimeOffset GetUtcNow() { lock (_gate) return _start + _elapsed + _clockSet; }
    public override long TimestampFrequency => TimeSpan.TicksPerSecond;
    public override long GetTimestamp() { lock (_gate) return _elapsed.Ticks; }

    /// <summary>Somebody (or a time server) sets the PC's clock; the time that really passes is not touched by it.</summary>
    public void SetClock(TimeSpan by) { lock (_gate) _clockSet += by; }

    /// <summary>Timers that are running now.</summary>
    public int Running { get { lock (_gate) return _timers.Count(t => t.Due != null); } }

    /// <summary>Lets time pass and fires every timer that comes due on the way, also those started by an earlier one.</summary>
    public void Advance(TimeSpan by)
    {
        TimeSpan until;
        lock (_gate) until = _elapsed + by;
        while (true)
        {
            Entry? next;
            lock (_gate)
            {
                next = _timers.Where(t => t.Due <= until).MinBy(t => t.Due);
                if (next == null) { _elapsed = until; return; }
                if (next.Due > _elapsed) _elapsed = next.Due!.Value;
                next.Due = next.Period > TimeSpan.Zero ? _elapsed + next.Period : null;
            }
            next.Fire();
        }
    }

    public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
    {
        var timer = new Entry(this, callback, state);
        lock (_gate) _timers.Add(timer);
        timer.Change(dueTime, period);
        return timer;
    }

    private sealed class Entry(SteppedTime time, TimerCallback callback, object? state) : ITimer
    {
        public TimeSpan? Due;
        public TimeSpan Period;
        /// <summary>Like on a timer's own thread there is no synchronization context, so what waits for the timer goes on
        /// right here and is done when <see cref="Advance"/> returns.</summary>
        public void Fire()
        {
            var context = SynchronizationContext.Current;
            SynchronizationContext.SetSynchronizationContext(null);
            try { callback(state); }
            finally { SynchronizationContext.SetSynchronizationContext(context); }
        }
        public bool Change(TimeSpan dueTime, TimeSpan period)
        {
            lock (time._gate)
            {
                if (!time._timers.Contains(this)) return false;
                Due = dueTime < TimeSpan.Zero ? null : time._elapsed + dueTime;
                Period = period;
                return true;
            }
        }
        public void Dispose() { lock (time._gate) time._timers.Remove(this); }
        public ValueTask DisposeAsync() { Dispose(); return ValueTask.CompletedTask; }
    }
}
