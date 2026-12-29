using EmberDeck.Services;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>A folder of its own for one test, gone afterwards.</summary>
internal sealed class CaptureFolders : IDisposable
{
    public string Root { get; } = Directory.CreateTempSubdirectory("emberdeck-capture-").FullName;
    public string Data => Directory.CreateDirectory(Path.Combine(Root, "data")).FullName;
    public string Pictures => Directory.CreateDirectory(Path.Combine(Root, "pictures")).FullName;
    public void Dispose()
    {
        try { Directory.Delete(Root, true); }
        catch (IOException) { /* a scanner still looks at a file: Windows clears its temporary folder some day */ }
    }
}

/// <summary>Windows as captures see it, without a clipboard, a recycle bin or a program that opens.</summary>
internal sealed class FakeShell : ICaptureShell
{
    public bool Bin = true, ClipboardFree = true, BinTakesIt = true;
    public readonly List<string> Did = [];
    public CapturedPicture? Copied;
    public Action? BeforeCopy;
    public bool HasBin(string path) => Bin;
    public bool Recycle(string path) { if (!BinTakesIt) return false; File.Delete(path); Did.Add("bin " + Path.GetFileName(path)); return true; }
    public bool CopyPicture(CapturedPicture picture, byte[] png) { BeforeCopy?.Invoke(); if (!ClipboardFree) return false; lock (Did) Did.Add("picture"); Copied = picture; return true; }
    public bool CopyFile(string path) { if (!ClipboardFree) return false; Did.Add("file " + Path.GetFileName(path)); return true; }
    public void Open(string path) => Did.Add("open " + Path.GetFileName(path));
    public void Reveal(string path) => Did.Add("reveal " + Path.GetFileName(path));
    public void OpenFolder(string path) => Did.Add("folder " + Path.GetFileName(path));
}

/// <summary>A clock that stands still until the test moves it; timers fire on the way.</summary>
internal sealed class FakeClock : TimeProvider
{
    private readonly List<Timer> _timers = [];
    private DateTimeOffset _now = new(2026, 12, 28, 20, 14, 5, TimeSpan.Zero);
    public override DateTimeOffset GetUtcNow() => _now;
    public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
    public override long TimestampFrequency => TimeSpan.TicksPerSecond;
    public override long GetTimestamp() => _now.Ticks;
    public void Forward(TimeSpan by)
    {
        _now += by;
        Timer[] due;
        lock (_timers) due = [.. _timers.Where(t => t.Due <= _now)];
        foreach (var timer in due) timer.Fire();
    }
    public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
    {
        var timer = new Timer(this, () => callback(state));
        timer.Change(dueTime, period);
        lock (_timers) _timers.Add(timer);
        return timer;
    }
    private sealed class Timer(FakeClock clock, Action callback) : ITimer
    {
        public DateTimeOffset Due = DateTimeOffset.MaxValue;
        private TimeSpan _period = Timeout.InfiniteTimeSpan;
        private DateTimeOffset After(TimeSpan wait) => wait == Timeout.InfiniteTimeSpan ? DateTimeOffset.MaxValue : clock._now + wait;
        public void Fire() { Due = After(_period); callback(); }
        public bool Change(TimeSpan dueTime, TimeSpan period) { (Due, _period) = (After(dueTime), period); return true; }
        public void Dispose() { lock (clock._timers) clock._timers.Remove(this); }
        public ValueTask DisposeAsync() { Dispose(); return default; }
    }
}

/// <summary>An engine that hands out one-coloured pictures and captures nothing.</summary>
internal sealed class FakeEngine : ICaptureEngine
{
    public Func<MonitorInfo, Task<CapturedPicture>> Take = _ => Task.FromResult(Plain(800, 400, 200, 120, 40));
    public readonly List<string> Asked = [];
    public static CapturedPicture Plain(int width, int height, byte r, byte g, byte b)
    {
        var pixels = new byte[width * height * 4];
        for (var i = 0; i < pixels.Length; i += 4) { pixels[i] = b; pixels[i + 1] = g; pixels[i + 2] = r; pixels[i + 3] = 255; }
        return new CapturedPicture(width, height, pixels);
    }
    public Task<CapturedPicture> TakeAsync(MonitorInfo screen, CancellationToken cancel) { lock (Asked) Asked.Add(screen.Id); return Take(screen); }
    public CaptureAbility Clips { get; set; } = CaptureAbility.Unchecked;
    /// <summary>What a try shows, and how a start goes.</summary>
    public Func<ReplayPlan, Task<CaptureAbility>> Probe = _ => Task.FromResult(CaptureAbility.Ok);
    public Func<ReplayPlan, Task>? Starting;
    /// <summary>Tells the first picture by itself, as a real start does.</summary>
    public bool Works = true;
    public readonly List<FakeReplay> Replays = [];
    public FakeReplay Last { get { lock (Replays) return Replays[^1]; } }
    public Task<CaptureAbility> ProbeAsync(ReplayPlan plan, MonitorInfo screen, CancellationToken cancel) => Probe(plan);
    public async Task<IReplay> StartAsync(ReplayPlan plan, MonitorInfo screen, bool game, Action<ReplayNews> news, CancellationToken cancel)
    {
        if (Starting != null) await Starting(plan).WaitAsync(cancel);
        var replay = new FakeReplay(plan, game, news);
        lock (Replays) Replays.Add(replay);
        if (Works) news(ReplayNews.FirstPicture);
        return replay;
    }
    public bool Disposed;
    public void Dispose() => Disposed = true;
}

/// <summary>Kept seconds that are only a note of what was asked for.</summary>
internal sealed class FakeReplay(ReplayPlan plan, bool game, Action<ReplayNews> news) : IReplay
{
    public ReplayPlan Plan => plan;
    public bool Game => game;
    public void Say(ReplayNews what) => news(what);
    public volatile bool Frozen, Dropped;
    public int Seconds = plan.Seconds, Outputs;
    /// <summary>How many seconds there are at a tap.</summary>
    public double Have = plan.Seconds;
    public long CutBytes = 5000;
    public Func<Task>? BeforeCut;
    public readonly List<FakeCut> Cuts = [];
    /// <summary>What happens when the file is written; the path is the half file's.</summary>
    public Action<string> Write = path => File.WriteAllBytes(path, new byte[5000]);
    public long FirstAt => 0;
    public long LastAt => 0;
    public TimeSpan Still { get; set; }
    public void OutputChanged() => Outputs++;
    public Task FreezeAsync() { Frozen = true; return Task.CompletedTask; }
    public void Trim(int seconds) => Seconds = seconds;
    public async Task<IReplayCut> CutAsync(long tap, int seconds, CancellationToken cancel)
    {
        if (BeforeCut != null) await BeforeCut();
        var cut = new FakeCut(this, Math.Min(seconds, Have));
        lock (Cuts) Cuts.Add(cut);
        return cut;
    }
    public ValueTask DisposeAsync() { Dropped = true; return default; }
}
internal sealed class FakeCut(FakeReplay from, double seconds) : IReplayCut
{
    public int Written;
    public volatile bool Gone;
    public double Seconds => seconds;
    public CapturedPicture Picture { get; } = FakeEngine.Plain(800, 400, 40, 120, 200);
    public (int Width, int Height) Size => (640, 320);
    public long Bytes { get; } = from.CutBytes;
    public Task WriteAsync(string partPath, CancellationToken cancel) { ObjectDisposedException.ThrowIf(Gone, this); Written++; from.Write(partPath); return Task.CompletedTask; }
    public void Dispose() => Gone = true;
}
