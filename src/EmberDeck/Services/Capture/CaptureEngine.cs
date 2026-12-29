using System.Runtime.InteropServices;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Services.Capture;

/// <summary>Everything that captures: screenshots, and the recorder of the last seconds. Every call into a graphics driver happens on
/// the thread pool or on threads of its own.</summary>
/// <param name="source">What a recorder captures; the tests have a window of their own.</param>
internal sealed class CaptureEngine : ICaptureEngine
{
    /// <summary>Making a device can take seconds on some cards. So one stays for a while after the last recorder: a game that ends and
    /// another that begins.</summary>
    private static readonly TimeSpan Kept = TimeSpan.FromMinutes(2);

    private sealed class Lane(CaptureDevice device, long card) { public CaptureDevice Device => device; public long Card => card; public int Used = 1; }

    private readonly ScreenshotTaker _taker;
    private readonly StartMarker _marker;
    private readonly EncoderProbe _probe;
    private readonly Func<MonitorInfo, bool, ReplaySource> _source;
    private readonly bool _borderless;
    private readonly Lock _gate = new();
    /// <summary>Held while a device is made, so there are never two; nobody else waits for that.</summary>
    private readonly Lock _making = new();
    /// <summary>The device the next recorder gets. One that was given up lives on until its recorder has ended.</summary>
    private Lane? _lane;
    private readonly System.Threading.Timer _rest;
    private (EncoderChoice Choice, string Screen, int Width, int Height, CaptureQuality Quality)? _choice;
    private bool _disposed;

    public CaptureEngine(CaptureConfig config, StartMarker marker, ScreenshotTaker? taker = null, IEncoderBench? bench = null, Func<MonitorInfo, bool, ReplaySource>? source = null, bool? borderless = null)
    {
        _taker = taker ?? new ScreenshotTaker();
        _marker = marker;
        _probe = new EncoderProbe(config, marker, bench ?? new EncoderBench());
        _source = source ?? Screen;
        _borderless = borderless ?? WgcSource.Borderless;
        _rest = new System.Threading.Timer(_ => LetGo(), null, Timeout.Infinite, Timeout.Infinite);
    }

    /// <summary>A whole screen with its pointer, and what the PC plays.</summary>
    internal static ReplaySource Screen(MonitorInfo screen, bool sound)
    {
        var name = screen.DeviceName;
        return new(
            (on, options) => WgcSource.OfMonitor(on, (DisplayColorInfo.Read(name) ?? throw new ReplayStartException(ReplayNews.ScreenGone)).Screen.Monitor, options),
            () => ScreenLook.Of(name), sound ? new SoundOutputs() : null);
    }

    /// <summary>Before Windows 11 it would draw a yellow edge around the screen for hours.</summary>
    public CaptureAbility Clips => _borderless ? CaptureAbility.Unchecked : CaptureAbility.Windows11;

    public Task<CapturedPicture> TakeAsync(MonitorInfo screen, CancellationToken cancel) => _taker.TakeAsync(screen, cancel);

    public Task<CaptureAbility> ProbeAsync(ReplayPlan plan, MonitorInfo screen, CancellationToken cancel) => Task.Run(() =>
    {
        if (!_borderless) return CaptureAbility.Windows11;
        lock (_gate) if (Known(plan, screen) != null) return CaptureAbility.Ok;
        var answer = _probe.Ask(screen.Width, screen.Height, plan.Quality, screen.DeviceName, cancel);
        if (answer.Choice is { } choice) lock (_gate) _choice = (choice, screen.DeviceName, screen.Width, screen.Height, plan.Quality);
        return answer.Ability;
    }, cancel);

    /// <summary>Under <see cref="_gate"/>.</summary>
    private EncoderChoice? Known(ReplayPlan plan, MonitorInfo screen) =>
        _choice is { } known && (known.Screen, known.Width, known.Height, known.Quality) == (screen.DeviceName, screen.Width, screen.Height, plan.Quality) ? known.Choice : null;

    public Task<IReplay> StartAsync(ReplayPlan plan, MonitorInfo screen, bool game, Action<ReplayNews> news, CancellationToken cancel) => Task.Run<IReplay>(() =>
    {
        EncoderChoice choice;
        lock (_gate) choice = Known(plan, screen) ?? throw new ReplayStartException(ReplayNews.Failed);
        cancel.ThrowIfCancellationRequested();
        var starting = _marker.Begin();
        Lane? lane = null;
        try
        {
            var on = lane = Take(choice.Encoder.Card);
            return new Lent(this, new ReplayRecorder(plan, choice, game, on.Device, _source(screen, plan.Sound), starting, said =>
            {
                // After a reset nothing on this device works any more, and the driver may be another one.
                if (said == ReplayNews.DriverReset) Forget(on);
                news(said);
            }), on);
        }
        catch (Exception ex)
        {
            starting.Dispose();
            var lost = lane != null && VideoEncoder.DriverLost(ex, lane.Device.Device);
            if (lane != null) { if (lost) Forget(lane); GiveBack(lane); }
            throw ex switch
            {
                ReplayStartException or OperationCanceledException => ex,
                CaptureException { Error: CaptureError.NoScreen or CaptureError.NoPicture } => new ReplayStartException(ReplayNews.ScreenGone, ex),
                // The encoder was tried before and worked: now somebody else uses its places.
                COMException { HResult: not MfApi.InvalidMediaType } or InvalidOperationException when !lost => new ReplayStartException(ReplayNews.Busy, ex),
                _ => new ReplayStartException(lost ? ReplayNews.DriverReset : ReplayNews.Failed, ex),
            };
        }
    }, cancel);

    /* ---------------- one device for as long as it lasts ---------------- */

    private Lane Take(long card)
    {
        lock (_making)
        {
            Lane? old = null;
            lock (_gate)
            {
                ObjectDisposedException.ThrowIf(_disposed, this);
                _rest.Change(Timeout.Infinite, Timeout.Infinite);
                if (_lane is { } there && there.Card == card && there.Device.Device.RemovedReason() == 0) { there.Used++; return there; }
                if (_lane is { Used: 0 }) old = _lane;
                _lane = null;
            }
            old?.Device.Dispose();
            var made = new Lane(CaptureDevice.On(card, video: true), card);
            lock (_gate) if (!_disposed) _lane = made;
            return made;
        }
    }

    private void GiveBack(Lane lane)
    {
        lock (_gate)
        {
            if (--lane.Used > 0) return;
            if (_lane == lane && !_disposed) { _rest.Change(Kept, Timeout.InfiniteTimeSpan); return; }
            if (_lane == lane) _lane = null;
        }
        lane.Device.Dispose();
    }

    private void Forget(Lane lane) { lock (_gate) { _choice = null; if (_lane == lane) _lane = null; } }

    private void LetGo()
    {
        Lane? old = null;
        lock (_gate) if (_lane is { Used: 0 }) (old, _lane) = (_lane, null);
        old?.Device.Dispose();
    }

    /// <summary>A recorder on a device that others may use after it.</summary>
    private sealed class Lent(CaptureEngine from, ReplayRecorder recorder, Lane lane) : IReplay
    {
        private int _ended;
        public long FirstAt => recorder.FirstAt;
        public long LastAt => recorder.LastAt;
        public TimeSpan Still => recorder.Still;
        public void OutputChanged() => recorder.OutputChanged();
        public Task FreezeAsync() => recorder.FreezeAsync();
        public void Trim(int seconds) => recorder.Trim(seconds);
        public Task<IReplayCut> CutAsync(long tap, int seconds, CancellationToken cancel) => recorder.CutAsync(tap, seconds, cancel);
        public async ValueTask DisposeAsync()
        {
            await recorder.DisposeAsync().ConfigureAwait(false);
            if (Interlocked.Exchange(ref _ended, 1) != 0) return;
            if (!recorder.Clean) from.Forget(lane);
            if (!recorder.Stuck) from.GiveBack(lane);
        }
    }

    public void Dispose()
    {
        lock (_gate) _disposed = true;
        _rest.Dispose();
        LetGo();
    }
}
