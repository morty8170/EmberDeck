namespace EmberDeck.Services;

/// <summary>Calls <c>fire</c> once per burst of changes, when things are quiet for <c>quiet</c> (a volume drag in Windows
/// sends dozens of notifications), at the latest <c>longest</c> after the burst's first change. Runs <c>fire</c> on a
/// thread-pool thread; a change that comes while it runs begins the next burst.
/// <para>What is due is decided under the lock from the times of the changes, never from the timer having fired: on a busy
/// PC a callback can wait for a thread while the next change arms the timer again, and then there are two callbacks for one
/// burst. The first one that finds the burst due takes it, the others find nothing. Time is measured, not read from the PC's
/// clock, so setting the clock neither delays nor splits a burst.</para></summary>
internal sealed class Debounce : IDisposable
{
    private readonly Lock _gate = new();
    private readonly TimeSpan _quiet, _longest;
    private readonly Action _fire;
    private readonly TimeProvider _time;
    private readonly ITimer _timer;
    /// <summary>The first and the last change of the burst nobody was called for yet; without one, no first.</summary>
    private long? _first;
    private long _last;
    private bool _disposed;

    /// <param name="time">Time and timer (tests).</param>
    public Debounce(TimeSpan quiet, TimeSpan longest, Action fire, TimeProvider? time = null)
    {
        _quiet = quiet; _longest = longest; _fire = fire; _time = time ?? TimeProvider.System;
        _timer = _time.CreateTimer(_ => Elapsed(), null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }

    /// <summary>Something changed.</summary>
    public void Poke()
    {
        lock (_gate)
        {
            if (_disposed) return;
            _last = _time.GetTimestamp();
            _first ??= _last;
            ArmLocked(LeftLocked(_first.Value));
        }
    }

    /// <summary>The changes so far need no call any more: whoever is called looks at everything right after this.</summary>
    public void Clear() { lock (_gate) _first = null; }

    private void Elapsed()
    {
        lock (_gate)
        {
            if (_disposed || _first is not { } first) return;
            var left = LeftLocked(first);
            // A change came after the timer had fired, or Windows' timer was a few milliseconds early: wait for the rest.
            if (left > TimeSpan.Zero) { ArmLocked(left); return; }
            _first = null;
        }
        try { _fire(); }
        catch (Exception ex) { Log.Error("debounce", ex); }
    }

    private TimeSpan LeftLocked(long first)
    {
        TimeSpan quiet = _quiet - _time.GetElapsedTime(_last), longest = _longest - _time.GetElapsedTime(first);
        return quiet < longest ? quiet : longest;
    }

    /// <summary>Timers count whole milliseconds: rounded up, so the rest of one is not asked for again and again.</summary>
    private void ArmLocked(TimeSpan left) =>
        _timer.Change(left > TimeSpan.Zero ? TimeSpan.FromMilliseconds(Math.Ceiling(left.TotalMilliseconds)) : TimeSpan.Zero, Timeout.InfiniteTimeSpan);

    public void Dispose() { lock (_gate) { _disposed = true; _timer.Dispose(); } }
}
