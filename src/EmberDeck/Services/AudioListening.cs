namespace EmberDeck.Services;

/// <summary>An audio session the watcher keeps open.</summary>
internal interface IListenSession
{
    string Id { get; }
    /// <summary>The program it belongs to (AudioService.KeyOf).</summary>
    string Program { get; }
    string Output { get; }
    /// <summary>A session of a microphone: only its state is known, its level is never read.</summary>
    bool Microphone { get; }
    /// <summary>A stream runs, as Windows last reported it (no call to Windows).</summary>
    bool Running { get; }
    /// <summary>Whether a person hears it at this moment; null when Windows has no level for it.</summary>
    bool? Audible();
}

/// <summary>
/// Looks at the levels of the running sessions four times a second and tells <see cref="AudioHeard"/>. Without a running
/// stream nothing is read; the timer then wakes only for the moment a program stops being heard. Between changes nothing
/// is reported, so no level ever reaches the dashboard or a device. The timer runs on the thread pool.
/// </summary>
internal sealed class AudioListening : IDisposable
{
    internal static readonly TimeSpan Every = TimeSpan.FromMilliseconds(250);

    private readonly AudioHeard _heard;
    private readonly TimeProvider _time;
    private readonly Action _changed;
    private readonly ITimer _timer;
    /// <summary>Held while levels are read, so the watcher never releases a session in the middle of a reading. Windows'
    /// notifications must not take it: releasing a session waits for them.</summary>
    private readonly Lock _reading = new();
    /// <summary>Held from the look at the running sessions until it is told, so an older look never overtakes a newer one
    /// (Windows notifies on several threads). Nothing under it waits for Windows.</summary>
    private readonly Lock _looking = new();
    private readonly Lock _schedule = new();
    private volatile IReadOnlyList<IListenSession>? _sessions;
    private volatile bool _reads;
    private long? _due;

    /// <param name="changed">Called when a program's state changed (AudioHeard.Moved) or levels became (un)readable.</param>
    public AudioListening(AudioHeard heard, TimeProvider time, Action changed)
    {
        _heard = heard; _time = time; _changed = changed;
        _timer = time.CreateTimer(_ => Tick(), null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }

    /// <summary>Levels are read: what is not marked as heard is silent. Otherwise nobody knows.</summary>
    public bool Reads => _reads;

    /// <summary>Watching begins: levels will be read, and until somebody knows better nothing is heard. So no silent open
    /// stream stands in for the first seconds.</summary>
    public void Begin() => _reads = true;

    /// <summary>The sessions from now on.</summary>
    public void Keep(IReadOnlyList<IListenSession> sessions)
    {
        lock (_reading) { _sessions = sessions; _reads = true; }
        RunningChanged();
    }

    /// <summary>The sessions are about to be released and listed again: no reading touches them after this returns. What is
    /// known stays, a call has no break.</summary>
    public void Release() { lock (_reading) _sessions = null; }

    /// <summary>The sessions cannot be watched, and not only for a moment (AudioService.Patience): no levels, no streams.</summary>
    public void Lost()
    {
        lock (_reading) { _sessions = null; _reads = false; }
        lock (_looking) _heard.Streams([], []);
        Report(false);
    }

    /// <summary>A stream started or stopped. Called on Windows' notification threads: short, without a call to Windows.</summary>
    public void RunningChanged()
    {
        lock (_looking)
        {
            if (_sessions is not { } sessions) return;
            _heard.Streams([.. sessions.Where(s => s.Running && !s.Microphone).Select(s => new AudioHeard.Stream(s.Program, s.Output, s.Id))],
                [.. sessions.Where(s => s.Running && s.Microphone).Select(s => s.Program).Distinct()]);
        }
        Report(false);
    }

    private void Tick()
    {
        lock (_schedule) _due = null;
        try
        {
            var before = _reads;
            lock (_reading)
            {
                var running = (_sessions ?? []).Where(s => s.Running && !s.Microphone).ToList();
                var levels = 0;
                foreach (var session in running)
                    if (session.Audible() is { } audible) { levels++; _heard.Reading(session.Program, session.Id, audible); }
                if (running.Count > 0) _reads = levels > 0;
            }
            Report(before != _reads);
        }
        // An exception on a timer thread would end EmberDeck.
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("audio-level", ex); Schedule(); }
    }

    private void Report(bool changed)
    {
        if (_heard.Moved() || changed) _changed();
        Schedule();
    }

    private void Schedule()
    {
        var wait = (_sessions ?? []).Any(s => s.Running && !s.Microphone) ? Every : _heard.NextChange;
        if (wait is not { } delay) return;
        // Rounded up: a timer counts whole milliseconds and must not wake before the change.
        delay = TimeSpan.FromMilliseconds(Math.Ceiling(delay.TotalMilliseconds));
        lock (_schedule)
        {
            var due = _time.GetTimestamp() + (long)(delay.TotalSeconds * _time.TimestampFrequency);
            // A reading that is due earlier stays: many events never push it away.
            if (_due is { } waiting && waiting <= due) return;
            _due = due;
            _timer.Change(delay, Timeout.InfiniteTimeSpan);
        }
    }

    public void Dispose() { _timer.Dispose(); Release(); }
}
