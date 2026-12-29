using EmberDeck.Services.Steps;

namespace EmberDeck.Services.Capture;

/// <summary>The step "capture" of a shortcut: a screenshot of the screen of the window in front, as with the keyboard shortcut, or of the one
/// chosen for it; or the last seconds as a clip, all that is kept or as many as the shortcut says. A shortcut never switches the last seconds on: it says that they are off. From a device the
/// file stays on the PC, nothing of it goes back and the clipboard stays as it is.</summary>
internal sealed class CaptureStep(CaptureService service, ICaptureWorld world) : IStepCapture
{
    internal const string NotRemote = "Über Remotedesktop gibt es keine Screenshots.", NoClipsRemote = "Über Remotedesktop gibt es keine Clips.",
        Off = "Clips sind aus. Schalte sie in den Einstellungen unter „Aufnahme“ ein.", NoGame = "Gerade läuft kein Spiel. Clips sind nur in Spielen an.", Paused = "Die letzten Sekunden werden gerade nicht bereitgehalten.",
        NotYet = "Einen Moment, die letzten Sekunden sind gleich da.", NotHere = "Clips gehen auf diesem PC nicht.";

    public string? Unavailable(string target, StepOrigin origin) => target switch
    {
        "screenshot" => world.RemoteSession ? NotRemote : null,
        "replay" => world.RemoteSession ? NoClipsRemote : service.Clips switch
        {
            { Clips: not (CaptureAbility.Ok or CaptureAbility.Unchecked) } => NotHere,
            { State: ReplayState.Off } => Off,
            { State: ReplayState.Waiting } when origin != StepOrigin.Device => NoGame,
            { State: ReplayState.Waiting or ReplayState.Paused or ReplayState.Failed } => Paused,
            _ => null,
        },
        _ => StepTable.NotThereYet,
    };

    public async Task CaptureAsync(string what, string? screen, int? seconds, StepOrigin origin, CancellationToken cancel)
    {
        if (Unavailable(what, origin) is { } why) throw new InvalidOperationException(why);
        var from = origin == StepOrigin.Device ? CaptureOrigin.Device : CaptureOrigin.Step;
        var result = await (what == "replay" ? service.ClipAsync(seconds, from) : service.ShotAsync(screen, from)).WaitAsync(cancel);
        if (result.Error == CaptureError.NotReady) throw new InvalidOperationException(NotYet);
        if (result.Error is { } error) throw new CaptureException(error);
    }
}
