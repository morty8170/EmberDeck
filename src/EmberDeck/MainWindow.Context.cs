using EmberDeck.Services;
using EmberDeck.Services.Report;

namespace EmberDeck;

// "Problem melden": the detailed log for the next session (report.verbose) and the hint after an unexpected end.
// The command name and payload are fixed (VerboseState in src/ui/src/report/types.ts).
public partial class MainWindow
{
    /// <summary>Reads ({}) or switches ({ on }) the detailed log; answers { on, until } (until: Unix ms or null).</summary>
    private object ReportVerbose(JsonNode args)
    {
        if (args?["on"] is JsonValue value && value.TryGetValue<bool>(out var on)) Log.SwitchVerbose(on);
        var until = Log.VerboseUntil(DateTimeOffset.UtcNow);
        return new { on = until != null, until };
    }

    /// <summary>The previous run did not end normally: what Windows recorded about it decides the hint. Windows itself
    /// went down unexpectedly (Kernel-Power 41, EventLog 6008) and EmberDeck left no crash of its own: a calm note that
    /// this is not EmberDeck's fault. Otherwise the way to "Problem melden". The event logs are read off the interface
    /// thread (at most 2 s), from the start of the run that ended (24 hours when its marker did not say).</summary>
    private async Task NoticeUncleanExitAsync()
    {
        var since = RunMarker.Previous?.Started is { } started && started < DateTimeOffset.UtcNow ? started : DateTimeOffset.UtcNow.AddHours(-24);
        var facts = await Task.Run(() => CrashHistory.Read(since));
        if (_closed) return;
        // Safety net: Windows shut down or restarted normally after that run and EmberDeck left no crash or hang there,
        // so the run ended with Windows (the marker was not cleared in time). No hint for that. A hang the watchdog noted
        // in the marker still counts (Windows often writes no hang event when it ends a frozen program at shutdown).
        if (UncleanByShutdown(facts, RunMarker.Previous?.Hang == true)) { Breadcrumbs.Add("start", "unclean", "shutdown"); return; }
        // Another version now: a setup closed that run to update EmberDeck, by force if it did not answer in time.
        if (UncleanByUpdate(facts, RunMarker.Previous?.Version, AppInfo.Version, RunMarker.Previous?.Hang == true)) { Breadcrumbs.Add("start", "unclean", "update"); return; }
        var powerLoss = UncleanByPowerLoss(facts);
        Breadcrumbs.Add("start", "unclean", powerLoss ? "power-loss" : facts.AppCrashes + facts.RuntimeErrors > 0 ? "crash" : facts.AppHangs > 0 ? "hang" : "unknown");
        Try("unclean-exit", () => _notifications.Add("unclean-exit:" + DateTimeOffset.UtcNow.ToUnixTimeSeconds(), "EmberDeck", "EmberDeck wurde nicht normal beendet",
            powerLoss
                ? "EmberDeck wurde beendet, weil Windows unerwartet ausgegangen ist (z. B. Stromausfall). Das liegt nicht an EmberDeck."
                : "Beim letzten Mal wurde EmberDeck unerwartet beendet. Falls das öfter passiert: Einstellungen → Problem melden.", "normal"));
    }

    /// <summary>The unclean end came from Windows going down (power cut, hard switch-off), not from EmberDeck: a power
    /// loss in the window and no crash, hang or .NET error of EmberDeck there.</summary>
    internal static bool UncleanByPowerLoss(CrashFacts facts) => facts.PowerLoss && facts.AppCrashes + facts.AppHangs + facts.RuntimeErrors == 0;

    /// <summary>The unclean end came from a normal Windows shutdown or restart: one in the window, no power loss there
    /// and no crash, hang (Windows' or the watchdog's, <paramref name="hangInRun"/>) or .NET error of EmberDeck.
    /// Signing out leaves no such event; it relies on the marker being cleared at the session end.</summary>
    internal static bool UncleanByShutdown(CrashFacts facts, bool hangInRun = false) =>
        facts.Shutdown && !hangInRun && !facts.PowerLoss && facts.AppCrashes + facts.AppHangs + facts.RuntimeErrors == 0;

    /// <summary>The unclean end came from an update: the run had another version than this one, and there was no crash,
    /// hang, .NET error or power loss in it. The setup asks EmberDeck to close and ends it by force only when it does not
    /// answer; that is no reason to send anyone to "Problem melden".</summary>
    internal static bool UncleanByUpdate(CrashFacts facts, string? previousVersion, string version, bool hangInRun = false) =>
        previousVersion is { Length: > 0 } && previousVersion != version && !hangInRun && !facts.PowerLoss && facts.AppCrashes + facts.AppHangs + facts.RuntimeErrors == 0;
}
