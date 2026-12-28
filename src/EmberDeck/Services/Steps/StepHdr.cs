namespace EmberDeck.Services.Steps;

/// <summary>The step "hdr": the same switch as the HDR card (<see cref="HdrService"/>), for one screen or for all. "all" passes over
/// a screen that cannot, and fails only when none can. "toggle" switches off when every screen that can is on, otherwise on.</summary>
/// <param name="patience">How long Windows may take to name its screens (default 4 s).</param>
internal sealed class StepHdr(HdrService hdr, TimeSpan? patience = null) : IStepHdr
{
    // Host texts (German; English in en-host.ts).
    internal const string NotThere = "Dieser Bildschirm ist gerade aus oder nicht angeschlossen. Hast du ihn umgesteckt, wähle ihn im Shortcut neu.";
    internal const string NoneCan = "Kein Bildschirm kann HDR.";

    private readonly TimeSpan _patience = patience ?? TimeSpan.FromSeconds(4);

    public Task CheckAsync(string monitor, string value) => PlanAsync(monitor, value, CancellationToken.None);

    public async Task SetAsync(string monitor, string value, Action still, CancellationToken cancel)
    {
        var (screens, on) = await PlanAsync(monitor, value, cancel);
        // Handed over together: HdrService switches one after the other and drops what still waits when the PC goes to sleep.
        var switches = Task.WhenAll(screens.Select(id => hdr.SetAsync(id, on, () => { cancel.ThrowIfCancellationRequested(); still(); })));
        // Seen here even when a cancelled run no longer waits for it.
        _ = switches.ContinueWith(done => _ = done.Exception, CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
        await switches.WaitAsync(cancel);
    }

    /// <summary>Which screens are switched, and which way, by what Windows says right now; throws why there is none.</summary>
    private async Task<(string[] Screens, bool On)> PlanAsync(string monitor, string value, CancellationToken cancel)
    {
        DisplayColors read;
        try { read = await hdr.ReadAsync().WaitAsync(_patience, cancel); }
        catch (TimeoutException) { throw HdrException.For(HdrProblem.NoAnswer); }

        var all = monitor == "all";
        // By the exact id, unlike MonitorService.Resolve: of two screens of one model, the other one would be switched while this one is off.
        var screens = read.Screens.Where(s => all || string.Equals(s.Id, monitor, StringComparison.OrdinalIgnoreCase)).ToList();
        if (screens.Count == 0 && read.Error == Win32Code.Success) throw new InvalidOperationException(all ? NoneCan : NotThere);

        // What can be switched off can be switched at all. HDR that Windows only holds back counts as on, like on the card.
        var able = screens.Where(s => HdrService.Refusal(s, read.Error, on: false) is null).ToList();
        var on = value == "on" || (value == "toggle" && able.Any(s => s.State == HdrState.Off));
        var can = able.Where(s => HdrService.Refusal(s, read.Error, on) is null).Select(s => s.Id).ToArray();
        if (can.Length > 0) return (can, on);

        var reasons = screens.Select(s => HdrService.Refusal(s, read.Error, on)).DefaultIfEmpty(HdrService.Refusal(null, read.Error, on)).OfType<HdrProblem>().ToList();
        if (all && reasons.All(r => r == HdrProblem.Unsupported)) throw new InvalidOperationException(NoneCan);
        // A reason that can pass helps more than that some screen has no HDR.
        throw HdrException.For(reasons.OrderBy(r => r == HdrProblem.Unsupported).First(), read.Error);
    }
}
