namespace EmberDeck.Services;

/// <summary>
/// How often the host reads what, by what is on screen (pure decisions, tested). The regular update runs every 2 s while
/// the deck or a phone or tablet shows the dashboard, every 5 s on battery and every 10 s while nothing shows it (deck in
/// the notification area or minimised, or Windows has turned the screens off); showing it again updates at once. Window placement and the taskbar keep their own 2-second
/// check (see MainWindow.KeepPlaced), so a restarted Explorer never leaves its taskbar on the panel for longer.
/// </summary>
internal static class HostSchedule
{
    public static readonly TimeSpan Visible = TimeSpan.FromSeconds(2), OnBattery = TimeSpan.FromSeconds(5), Hidden = TimeSpan.FromSeconds(10);
    public static TimeSpan PollInterval(bool hidden, bool onBattery) => hidden ? Hidden : onBattery ? OnBattery : Visible;
    /// <summary>The pace as a token for a report: shown (2 s), battery (5 s) or hidden (10 s).</summary>
    public static string Pace(bool hidden, bool onBattery) => hidden ? "hidden" : onBattery ? "battery" : "shown";
    private static volatile string? _currentPace;
    /// <summary>The pace the regular update runs at now (read-only for others; null before the first decision).</summary>
    public static string? CurrentPace => _currentPace;
    /// <summary>The window's decision (MainWindow.UpdateDeckVisibility): the interval, remembered as <see cref="CurrentPace"/>.
    /// A phone or tablet that shows the dashboard (<paramref name="remoteVisible"/>, RemoteHub.AnyVisible) keeps the
    /// pace of a shown deck, also while the deck itself is hidden or the PC's screens are off (E14).</summary>
    public static TimeSpan Decide(bool hidden, bool onBattery, bool remoteVisible = false)
    {
        var resting = Resting(hidden, remoteVisible);
        _currentPace = Pace(resting, onBattery);
        return PollInterval(resting, onBattery);
    }
    /// <summary>Nothing shows the dashboard: neither the deck nor a phone or tablet.</summary>
    public static bool Resting(bool deckHidden, bool remoteVisible) => deckHidden && !remoteVisible;

    /// <summary>Sensors follow every update only while something shows them (demand "sensors": hardware widget, Gaming
    /// view, sensor status, a built widget with a sensor); otherwise every 15 s, which is enough for the warnings and keeps
    /// the CPU sensor service publishing (it stops 30 s after the last request).</summary>
    public static readonly TimeSpan SensorBackground = TimeSpan.FromSeconds(15);
    public static bool SensorsDue(DateTimeOffset lastTry, DateTimeOffset now, bool shown) =>
        shown || lastTry == default || now < lastTry || now - lastTry >= SensorBackground;

    /// <summary>Shown sensor values older than this count as stale (a read that hangs or fails): "sensorsStale".</summary>
    public static readonly TimeSpan SensorsStaleAfter = TimeSpan.FromSeconds(10);
    public static bool SensorsStale(DateTimeOffset readAt, DateTimeOffset now, bool shown) =>
        shown && readAt != default && now - readAt > SensorsStaleAfter;

    /// <summary>Discord's voice state comes by events (channel, members, speaking, mute and deafen); it is read again as a
    /// safety net every 30 s while something needs it (Discord widget or view, a built widget with Discord values, the
    /// Discord settings and status pages, the automatic Discord view, text channels). Once at start in any case, so the
    /// status never stays at "being checked".</summary>
    public static readonly TimeSpan DiscordFallback = TimeSpan.FromSeconds(30);
    public static bool DiscordDue(DateTimeOffset last, DateTimeOffset now, bool wanted) =>
        last == default || (wanted && (now < last || now - last >= DiscordFallback));
}
