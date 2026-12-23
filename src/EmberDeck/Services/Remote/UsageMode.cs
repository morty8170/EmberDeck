namespace EmberDeck.Services.Remote;

/// <summary>How EmberDeck starts with Windows (autostart): with its window, hidden in the notification area, or not at
/// all.</summary>
public enum StartMode { Window, Hidden, Exit }

/// <summary>What the window does for the panel: full screen on it (then also kept there, KeepOnPanel) and the Windows
/// taskbar hidden on it.</summary>
public readonly record struct WindowPlan(bool Fullscreen, bool HideTaskbar);

/// <summary>What a change of the usage does to the window: nothing, back to a normal window, or back onto the panel.</summary>
public enum WindowChange { None, Normal, Panel }

/// <summary>
/// The decisions that follow from the usage (E14), pure and tested; MainWindow and App apply them. "panel": exactly the
/// behaviour from before the phone and tablet display (full screen, KeepOnPanel and the taskbar setting as saved, the
/// autostart only with its panel), server off. "devices": the window is a normal window ("Handy &amp; Tablet"), no full
/// screen, no KeepOnPanel, no taskbar care for a panel, the autostart starts hidden in the notification area; the server
/// runs while switched on. "both": the panel as with "panel", and the server.
/// </summary>
public static class UsageMode
{
    /// <summary>The local server should run: a usage with phones and tablets, and switched on (Notaus off).</summary>
    public static bool ServerWanted(RemoteUsage usage, bool enabled) => enabled && usage is RemoteUsage.Devices or RemoteUsage.Both;

    /// <summary>The window goes full screen on the panel: the saved setting, except with phones and tablets only.</summary>
    public static bool PanelFullscreen(RemoteUsage usage, bool fullscreenSetting) => fullscreenSetting && usage != RemoteUsage.Devices;

    /// <summary>The panel plan; for "panel" and "both" exactly the rules from before (full screen as saved, its taskbar
    /// hidden unless the panel is missing or "Taskleiste auf dem Panel ausblenden" is off).</summary>
    public static WindowPlan Window(RemoteUsage usage, bool fullscreenSetting, bool hideTaskbarSetting, bool panelMissing)
    {
        var fullscreen = PanelFullscreen(usage, fullscreenSetting);
        return new WindowPlan(fullscreen, fullscreen && hideTaskbarSetting && !panelMissing);
    }

    /// <summary>A switch of the usage while EmberDeck runs: only a change between full screen and a normal window moves
    /// the window (a window that was normal anyway keeps its size and place).</summary>
    public static WindowChange Switch(RemoteUsage before, RemoteUsage after, bool fullscreenSetting)
    {
        var was = PanelFullscreen(before, fullscreenSetting);
        var now = PanelFullscreen(after, fullscreenSetting);
        return was == now ? WindowChange.None : now ? WindowChange.Panel : WindowChange.Normal;
    }

    /// <summary>The autostart waits up to 30 s for the panel (Windows may detect it late after signing in) only for
    /// "panel": without it EmberDeck stays closed. "both" looks once; "devices" needs no panel.</summary>
    public static int PanelChecks(RemoteUsage usage) => usage switch
    {
        RemoteUsage.Panel => 30,
        RemoteUsage.Both => 1,
        _ => 0,
    };

    /// <summary>How the autostart starts. "panel": with its panel, otherwise not at all (as before). "devices": hidden in
    /// the notification area when "Mit Windows starten (unsichtbar im Infobereich)" is on, else with its window. "both":
    /// with the window when the panel is there, otherwise like "devices" (the window appears once the panel is back).</summary>
    public static StartMode Autostart(RemoteUsage usage, bool startHidden, bool panelPresent) => usage switch
    {
        RemoteUsage.Panel => panelPresent ? StartMode.Window : StartMode.Exit,
        RemoteUsage.Both when panelPresent => StartMode.Window,
        _ => startHidden ? StartMode.Hidden : StartMode.Window,
    };
}

/// <summary>
/// The hidden autostart (MainWindow.ShowHidden): the window loads outside every screen and hides once its embedded browser
/// runs – unless the deck was shown in between (notification-area icon, hotkey, a second start, its panel found after a
/// display change). Then the hidden start is over at once: the window stays shown, takes its normal place (RestoreDisplay
/// puts it onto its panel) and the later "browser runs" hides nothing. Each of the two ends only once.
/// </summary>
public sealed class HiddenStart
{
    private bool _active;

    /// <summary>The hidden start is still on (the window is outside every screen, without taskbar button).</summary>
    public bool Active => _active;

    public void Begin() => _active = true;

    /// <summary>The deck is shown explicitly: true when that ends a hidden start (the window then takes its normal place
    /// and gets its taskbar button back).</summary>
    public bool EndByShow()
    {
        var was = _active;
        _active = false;
        return was;
    }

    /// <summary>The embedded browser runs: true when the window must hide now (the deck was not shown in between).</summary>
    public bool EndByBrowser()
    {
        var was = _active;
        _active = false;
        return was;
    }
}
