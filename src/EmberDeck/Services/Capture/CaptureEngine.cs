namespace EmberDeck.Services.Capture;

/// <summary>Everything that captures. Screenshots work; the last seconds are not part of it yet, and it says so.</summary>
internal sealed class CaptureEngine(ScreenshotTaker? taker = null) : ICaptureEngine
{
    private readonly ScreenshotTaker _taker = taker ?? new ScreenshotTaker();

    public Task<CapturedPicture> TakeAsync(MonitorInfo screen, CancellationToken cancel) => _taker.TakeAsync(screen, cancel);
    public Task<CaptureAbility> ProbeAsync(ReplayPlan plan, CancellationToken cancel) => Task.FromResult(CaptureAbility.Unchecked);
    public Task<IReplay> StartAsync(ReplayPlan plan, Action<ReplayNews> news, CancellationToken cancel) => Task.FromException<IReplay>(new CaptureException(CaptureError.Failed));
    public void Dispose() { /* every screenshot gives everything back by itself */ }
}
