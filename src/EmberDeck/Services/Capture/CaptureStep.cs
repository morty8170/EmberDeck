using EmberDeck.Services.Steps;

namespace EmberDeck.Services.Capture;

/// <summary>The step "capture" of a shortcut: a screenshot of the screen of the window in front, as with the keyboard shortcut, or of the one chosen for it. The last
/// seconds come with the clips. From a device the file stays on the PC, nothing of it goes back and the clipboard stays as it is.</summary>
internal sealed class CaptureStep(CaptureService service, ICaptureWorld world) : IStepCapture
{
    internal const string NotRemote = "Über Remotedesktop gibt es keine Screenshots.";

    public string? Unavailable(string target) => target != "screenshot" ? StepTable.NotThereYet : world.RemoteSession ? NotRemote : null;

    public async Task CaptureAsync(string what, string? screen, StepOrigin origin, CancellationToken cancel)
    {
        if (Unavailable(what) is { } why) throw new InvalidOperationException(why);
        var result = await service.ShotAsync(screen, origin == StepOrigin.Device ? CaptureOrigin.Device : CaptureOrigin.Step).WaitAsync(cancel);
        if (result.Error is { } error) throw new CaptureException(error);
    }
}
