using System.Runtime.InteropServices;
using System.Windows.Threading;
using Microsoft.Win32;

namespace EmberDeck.Services.Report;

/// <summary>Watches the interface thread and counts moments it did not respond for 5 s or more. A timer on that thread
/// notes a time stamp every second; a small thread of its own looks at it every 5 s. No stacks are taken, nothing runs
/// while all is well beyond these two timers. Standby and hibernation never count: the clock leaves out the time the PC
/// sleeps, a suspend or resume resets the watch, and when the checking thread was frozen as well (modern standby,
/// a debugger, a paused virtual machine) the whole process stood still, which is no hang of the interface.</summary>
internal static class HangWatchdog
{
    private static readonly object Gate = new();
    private static HangDetector? _detector;
    private static DispatcherTimer? _beat;
    private static Thread? _checker;
    private static ManualResetEventSlim? _stop;

    public static HangFacts Snapshot() => _detector?.Facts() ?? new(0, 0, null);

    /// <summary>Starts watching the thread of <paramref name="dispatcher"/> (the interface thread, at app start).</summary>
    public static void Start(Dispatcher dispatcher)
    {
        lock (Gate)
        {
            if (_detector != null) return;
            var detector = _detector = new HangDetector(AwakeMilliseconds());
            // Normal priority: a busy but answering thread still runs it; a blocked one does not.
            _beat = new DispatcherTimer(TimeSpan.FromSeconds(1), DispatcherPriority.Normal, (_, _) => Beat(detector), dispatcher);
            var stop = _stop = new ManualResetEventSlim(false);
            _checker = new Thread(() => { while (!stop.Wait(HangDetector.CheckIntervalMs)) Check(detector); }, 256 * 1024)
            { IsBackground = true, Name = "EmberDeck hang watch", Priority = ThreadPriority.AboveNormal };
            _checker.Start();
            SystemEvents.PowerModeChanged += PowerChanged;
        }
    }

    public static void Stop()
    {
        lock (Gate)
        {
            SystemEvents.PowerModeChanged -= PowerChanged;
            _beat?.Stop(); _beat = null;
            _stop?.Set(); _stop = null; _checker = null;
        }
    }

    private static void Beat(HangDetector detector)
    {
        var (ended, counted) = detector.Beat(AwakeMilliseconds(), DateTimeOffset.UtcNow);
        if (counted) Report();
        if (ended is { } ms)
        {
            Breadcrumbs.Add("ui", "hang-end", Seconds(ms));
            if (Log.Verbose) Log.Debug("ui-hang", "ms=" + ms.ToString(System.Globalization.CultureInfo.InvariantCulture));
        }
    }

    private static void Check(HangDetector detector)
    {
        if (detector.Check(AwakeMilliseconds(), DateTimeOffset.UtcNow)) Report();
    }

    /// <summary>A hang was found: one log line (the same line within 10 minutes is only counted, see Log.Write) and a
    /// breadcrumb. Nothing about what the thread was doing.</summary>
    private static void Report()
    {
        Log.Warn("ui-hang", new TimeoutException(), "no answer >= 5 s");
        Breadcrumbs.Add("ui", "hang");
        RunMarker.NoteHang(); // the next start reports it even after a normal Windows shutdown
    }

    private static void PowerChanged(object sender, PowerModeChangedEventArgs e)
    {
        var detector = _detector;
        if (detector == null) return;
        if (e.Mode == PowerModes.Suspend) detector.Suspend(AwakeMilliseconds());
        else if (e.Mode == PowerModes.Resume) detector.Resume(AwakeMilliseconds());
    }

    internal static string Seconds(long ms) => (ms / 1000).ToString(System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>Milliseconds of the unbiased interrupt time: a monotonic clock that does not run while the PC sleeps or
    /// hibernates, so a night in standby is never a gap. Falls back to the tick count.</summary>
    internal static long AwakeMilliseconds() => QueryUnbiasedInterruptTime(out var time) ? (long)(time / 10_000) : Environment.TickCount64;

    [DllImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool QueryUnbiasedInterruptTime(out ulong time);
}

/// <summary>The decisions of <see cref="HangWatchdog"/> on a clock in milliseconds (tested with a simulated one).
/// Beat: the interface thread is alive. Check: the watching thread looks (every <see cref="CheckIntervalMs"/>).</summary>
internal sealed class HangDetector
{
    /// <summary>No beat for this long while the watching thread runs: a hang.</summary>
    public const long ThresholdMs = 5000;
    public const int CheckIntervalMs = 5000;
    /// <summary>The watching thread itself was this late: the whole process was frozen, not only the interface.</summary>
    public const long FrozenMs = 12_000;
    /// <summary>After a suspend notice the watch rests this long (awake time; the clock stops while the PC sleeps).</summary>
    public const long SuspendGraceMs = 60_000;

    private readonly object _gate = new();
    private long _lastBeat, _lastCheck, _hangStart;
    private long? _suspendedAt;
    private bool _inHang;
    private int _count, _longest;
    private DateTimeOffset? _lastAt;

    public HangDetector(long now) { _lastBeat = now; _lastCheck = now; }

    public HangFacts Facts() { lock (_gate) return new(_count, _longest, _lastAt); }

    /// <summary>The interface thread answered. Returns the length of a hang that just ended (null when none) and whether
    /// that hang was only counted now (the watching thread had not seen it yet).</summary>
    public (long? Ended, bool Counted) Beat(long now, DateTimeOffset at)
    {
        lock (_gate)
        {
            var gap = now - _lastBeat;
            _lastBeat = now;
            if (_inHang)
            {
                _inHang = false;
                var length = now - _hangStart;
                _longest = (int)Math.Min(int.MaxValue, Math.Max(_longest, length));
                return (length, false);
            }
            // A short hang between two looks of the watching thread: counted here, if that thread kept running meanwhile.
            if (gap >= ThresholdMs && !Resting(now) && now - _lastCheck <= FrozenMs)
            {
                _count++; _lastAt = at;
                _longest = (int)Math.Min(int.MaxValue, Math.Max(_longest, gap));
                return (gap, true);
            }
            return (null, false);
        }
    }

    /// <summary>The watching thread looks. True when a hang has just begun to count (log it once).</summary>
    public bool Check(long now, DateTimeOffset at)
    {
        lock (_gate)
        {
            var sinceCheck = now - _lastCheck;
            _lastCheck = now;
            // Frozen as a whole (both threads stood still): start the watch again from here.
            if (sinceCheck > FrozenMs) { _lastBeat = now; _inHang = false; return false; }
            if (_inHang || Resting(now)) return false;
            if (now - _lastBeat < ThresholdMs) return false;
            _inHang = true; _hangStart = _lastBeat;
            _count++; _lastAt = at;
            return true;
        }
    }

    /// <summary>Windows is going to sleep: nothing counts until the resume (or for <see cref="SuspendGraceMs"/> of awake
    /// time, should the resume notice never come).</summary>
    public void Suspend(long now) { lock (_gate) { _suspendedAt = now; _inHang = false; } }

    /// <summary>Back from sleep: the watch starts again from here; the gap across the sleep is never a hang.</summary>
    public void Resume(long now) { lock (_gate) { _suspendedAt = null; _inHang = false; _lastBeat = now; _lastCheck = now; } }

    private bool Resting(long now)
    {
        if (_suspendedAt is not { } since) return false;
        if (now - since < SuspendGraceMs) return true;
        _suspendedAt = null;
        return false;
    }
}
