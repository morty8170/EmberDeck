using System.Collections.Concurrent;
using Microsoft.Diagnostics.Tracing;
using Microsoft.Diagnostics.Tracing.Session;

namespace EmberDeck.Services;

/// <summary>Frame rate, 1 % and 0.1 % lows (last 30 s), average frame time and the last 120 frame times.</summary>
public sealed record FrameReading(int Fps, double? Low1, double? Low01, double? FrameTime, float[] Frames);

/// <summary>Which graphics events a frame capture listens to. None: nothing renders that could be a game (no events at
/// all). Candidate: a program in the foreground covers its screen, so only the kernel's present and flip events are
/// counted (enough to notice an unknown full-screen game). Full: a game was detected, all three sources for the exact
/// frame rate and frame times.</summary>
public enum FrameLevel { None, Candidate, Full }

/// <summary>
/// Frames per second per process from the graphics stack's ETW events, as PresentMon does: DXGI and D3D9 Present
/// calls and DxgKrnl present/flip events (the latter also cover Vulkan and OpenGL). Each source is counted per
/// process for one second; the source with the most frames wins. Shared by the app (in-process, needs the Windows
/// group "Performance Log Users" or admin rights) and the EmberDeck system service (LocalSystem, no group needed).
/// </summary>
internal sealed class FrameCapture : IDisposable
{
    private static readonly Guid Dxgi = new("CA11C036-0102-4A2D-A6AD-F03CFED5D3C9");
    private static readonly Guid D3d9 = new("783ACA0A-790E-4D7F-8451-AA850511C6B9");
    private static readonly Guid DxgKrnl = new("802EC45A-1E99-4B83-9920-87C98277BA9D");
    // DXGI Present_Start, D3D9 Present_Start, DxgKrnl Flip / Present / MPO flip.
    private const int DxgiPresent = 42, D3d9Present = 1, KernelFlip = 168, KernelPresent = 184, KernelMpoFlip = 252;
    private const int HistoryFrames = 9000; // about 30 s at 300 fps

    private readonly string _sessionName;
    private readonly Func<string, TraceEventSession> _open;
    private readonly ConcurrentDictionary<(int Pid, int Source), int> _counting = new();
    private readonly ConcurrentDictionary<(int Pid, int Source), Track> _tracks = new();
    private readonly ConcurrentDictionary<int, Queue<float>> _history = new();
    private volatile Dictionary<int, int> _lastSecond = [];
    private sealed class Track { public double Last = -1; public readonly List<float> Intervals = []; }
    private readonly System.Threading.Timer _tick;
    private TraceEventSession? _session;
    private volatile bool _disposed;
    // The sources are switched on the running session (no restart: its permission state and name stay); starts with all.
    private readonly object _levelGate = new();
    private FrameLevel _level = FrameLevel.Full;

    /// <summary>True while events arrive; false before the session started or after it failed.</summary>
    public bool Running { get; private set; }
    /// <summary>Set when Windows refused the session (no admin rights and not in "Performance Log Users").</summary>
    public bool Denied { get; private set; }
    /// <summary>Any other reason the session could not start.</summary>
    public Exception? Error { get; private set; }
    /// <summary>Raised once when the session has stopped by itself or failed (not on Dispose).</summary>
    public event Action? Stopped;

    public FrameCapture(string sessionName) : this(sessionName, name => new TraceEventSession(name) { StopOnDispose = true }) { }

    /// <param name="open">Opens the trace session (tests pass a fake).</param>
    internal FrameCapture(string sessionName, Func<string, TraceEventSession> open)
    {
        _sessionName = sessionName; _open = open;
        _tick = new System.Threading.Timer(_ => Roll(), null, 1000, 1000);
        new Thread(Run) { IsBackground = true, Name = "EmberDeck FPS (ETW)" }.Start();
    }

    /// <summary>Frames per process id in the last second.</summary>
    public IReadOnlyDictionary<int, int> Presenting => _lastSecond;

    /// <summary>Reading of the process among <paramref name="pids"/> that renders most, or null without frames.</summary>
    public FrameReading? Measure(IReadOnlyCollection<int> pids)
    {
        if (pids.Count == 0) return null;
        int pid = 0, fps = -1;
        var lastSecond = _lastSecond;
        foreach (var candidate in pids)
            if (lastSecond.TryGetValue(candidate, out var value) && value > fps) { fps = value; pid = candidate; }
        if (fps < 0) return null;
        float[] frames;
        lock (_history) frames = _history.TryGetValue(pid, out var queue) ? queue.ToArray() : [];
        return Summarize(fps, frames);
    }

    /// <summary>Lows from the frame times of the last 30 s; pure, for tests.</summary>
    internal static FrameReading Summarize(int fps, float[] frames)
    {
        if (frames.Length < 20) return new FrameReading(fps, null, null, fps > 0 ? 1000d / fps : null, frames.TakeLast(120).ToArray());
        var sorted = frames.Order().ToArray();
        double Percentile(double p) => sorted[Math.Min(sorted.Length - 1, (int)Math.Ceiling(p * sorted.Length) - 1)];
        return new FrameReading(fps, Math.Round(1000 / Percentile(.99), 1), Math.Round(1000 / Percentile(.999), 1),
            Math.Round(frames.TakeLast(Math.Max(1, fps)).Average(), 2), frames.TakeLast(120).ToArray());
    }

    /// <summary>The sources a level listens to.</summary>
    internal static Guid[] Providers(FrameLevel level) => level switch
    {
        FrameLevel.Full => [Dxgi, D3d9, DxgKrnl],
        FrameLevel.Candidate => [DxgKrnl],
        _ => [],
    };

    /// <summary>Sources to switch on (true) or off (false) to go from one level to another; pure, for tests.</summary>
    internal static (Guid Provider, bool On)[] Changes(FrameLevel from, FrameLevel to)
    {
        var before = Providers(from); var after = Providers(to);
        return [.. after.Where(p => !before.Contains(p)).Select(p => (p, true)), .. before.Where(p => !after.Contains(p)).Select(p => (p, false))];
    }

    /// <summary>The level the session listens on now.</summary>
    public FrameLevel Level { get { lock (_levelGate) return _level; } }

    /// <summary>Switches the sources of the running session. False when Windows refused a switch: then all sources stay
    /// on (frames are never lost because of a level).</summary>
    public bool Want(FrameLevel level)
    {
        lock (_levelGate)
        {
            if (level == _level || _disposed || _session == null || !Running) return true;
            try
            {
                foreach (var (provider, on) in Changes(_level, level))
                    if (on) Enable(_session, provider); else _session.DisableProvider(provider);
                _level = level;
                return true;
            }
            catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or InvalidOperationException or UnauthorizedAccessException or ArgumentException)
            {
                try { foreach (var provider in Providers(FrameLevel.Full)) Enable(_session, provider); _level = FrameLevel.Full; }
                catch (Exception again) when (again is System.Runtime.InteropServices.COMException or InvalidOperationException or UnauthorizedAccessException or ArgumentException) { /* the full level failed too: false says the switch did not happen (shared code without a log) */ }
                return false;
            }
        }
    }

    private static void Enable(TraceEventSession session, Guid provider)
    {
        if (provider == DxgKrnl) session.EnableProvider(DxgKrnl, TraceEventLevel.Informational, 0x1 | 0x8000000); // Base | Present
        else session.EnableProvider(provider, TraceEventLevel.Informational);
    }

    private void Run()
    {
        try
        {
            TraceEventSession session;
            lock (_levelGate)
            {
                session = _session = _open(_sessionName);
                foreach (var provider in Providers(_level)) Enable(session, provider);
                session.Source.AllEvents += OnEvent;
                Running = true;
            }
            session.Source.Process(); // blocks until the session stops
        }
        catch (UnauthorizedAccessException) { Denied = true; }
        // On a thread of its own, so nothing may get out, also not what fails because the session is being ended.
        catch (Exception ex) { if (!_disposed) Error = ex; }
        finally
        {
            Running = false;
            if (!_disposed) Stopped?.Invoke();
        }
    }

    private void OnEvent(TraceEvent e)
    {
        var id = (int)e.ID;
        int source;
        if (e.ProviderGuid == Dxgi) { if (id != DxgiPresent) return; source = 0; }
        else if (e.ProviderGuid == D3d9) { if (id != D3d9Present) return; source = 1; }
        else if (e.ProviderGuid == DxgKrnl) { if (id is not (KernelFlip or KernelPresent or KernelMpoFlip)) return; source = 2; }
        else return;
        if (e.ProcessID <= 0) return;
        _counting.AddOrUpdate((e.ProcessID, source), 1, (_, n) => n + 1);
        var track = _tracks.GetOrAdd((e.ProcessID, source), _ => new Track());
        var now = e.TimeStampRelativeMSec;
        lock (track)
        {
            // Gaps over 1 s are pauses (menu, alt-tab), not frames.
            if (track.Last >= 0 && now - track.Last is > 0 and < 1000) track.Intervals.Add((float)(now - track.Last));
            track.Last = now;
        }
    }

    // Every second: per process the source with the most frames (a frame can be seen by several sources).
    private void Roll()
    {
        var result = new Dictionary<int, int>();
        var winner = new Dictionary<int, int>();
        foreach (var key in _counting.Keys)
            if (_counting.TryRemove(key, out var count) && (!result.TryGetValue(key.Pid, out var best) || count > best))
            { result[key.Pid] = count; winner[key.Pid] = key.Source; }
        _lastSecond = result;
        foreach (var (key, track) in _tracks)
        {
            float[] intervals;
            lock (track) { intervals = [.. track.Intervals]; track.Intervals.Clear(); }
            if (!winner.TryGetValue(key.Pid, out var source)) { _tracks.TryRemove(key, out _); continue; }
            if (source != key.Source || intervals.Length == 0) continue;
            lock (_history)
            {
                var queue = _history.GetOrAdd(key.Pid, _ => new Queue<float>());
                foreach (var interval in intervals) queue.Enqueue(interval);
                while (queue.Count > HistoryFrames) queue.Dequeue();
            }
        }
        lock (_history) foreach (var pid in _history.Keys.Where(p => !result.ContainsKey(p)).ToList()) _history.TryRemove(pid, out _);
    }

    public void Dispose()
    {
        _disposed = true;
        _tick.Dispose();
        lock (_levelGate)
            try { _session?.Dispose(); } catch (Exception ex) when (ex is InvalidOperationException or UnauthorizedAccessException) { /* the trace session ended already or belongs to another account: Windows ends it with the process */ }
    }
}
