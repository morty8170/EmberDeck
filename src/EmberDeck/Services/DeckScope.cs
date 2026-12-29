using System.Diagnostics;
using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>Where the window goes at its first Show (see <see cref="DeckScope.StartPlace"/>).</summary>
public enum StartPlace { Normal, Panel, Outside }

/// <summary>
/// What only the deck that is full screen on its panel may do, and what no EmberDeck may do to another one. Several
/// copies can run at once (the installed one on the panel, a developer copy or a test run with its own data folder in
/// a window on the main monitor); each of them used to act on the whole PC: brightness (DDC/CI) for the monitor its
/// window happened to be on – the main monitor during the start or in window mode –, Standby's OLED black-out on "the
/// other monitor" – the panel of the installed copy –, the touch cursor guard after touches on another copy's deck and
/// the Windows taskbar setting given back every 2 s. The rules here are plain functions (unit-tested); the host feeds
/// them what it measures.
/// </summary>
public static class DeckScope
{
    /// <summary>The process name every EmberDeck copy runs under.</summary>
    public const string ProcessName = "EmberDeck";

    /// <summary>The first Show: a deck that belongs on a connected panel is placed there before it is shown (never an
    /// empty window on the main monitor first); a deck whose panel is missing waits outside every screen until the start
    /// decides (hidden with the notice); a normal window shows where it is.</summary>
    public static StartPlace Start(bool panelFullscreen, bool panelPresent) =>
        !panelFullscreen ? StartPlace.Normal : panelPresent ? StartPlace.Panel : StartPlace.Outside;

    /// <summary>The brightness a view may set on monitor <paramref name="id"/>: its own value only on the panel the deck
    /// is full screen on right now (<paramref name="panelId"/>, null when it is not); anywhere else only the way back
    /// (null: a brightness EmberDeck set there before is given back, nothing is dimmed).</summary>
    public static uint? ViewBrightness(string? panelId, string id, uint? value) =>
        panelId != null && string.Equals(panelId, id, StringComparison.OrdinalIgnoreCase) ? value : null;

    /// <summary>Why OLED protection must not start, or null when it may: a deck meant for its panel that is not on it yet
    /// (start, panel missing) would black out the main monitor's neighbour from the wrong place, and a monitor that
    /// shows another EmberDeck's full-screen deck is never covered.</summary>
    public static string? OledRefusal(bool panelFullscreen, bool onPanel, bool otherDeckOnTarget) =>
        otherDeckOnTarget ? Loc.T("Auf diesem Monitor läuft ein anderes EmberDeck im Vollbild; der OLED-Schutz deckt es nicht ab.", "Another EmberDeck runs full screen on this monitor; OLED protection does not cover it.")
        : panelFullscreen && !onPanel ? Loc.T("Der OLED-Schutz startet erst, wenn EmberDeck auf seinem Panel ist.", "OLED protection starts only once EmberDeck is on its panel.")
        : null;

    /// <summary>Whether the screen the deck is on belongs to it: only in full screen. A window on a screen leaves it a screen like every other
    /// one, and a deck nobody sees has none.</summary>
    public static bool TakesScreen(bool hidden, bool panelFullscreen, bool panelMissing) => !hidden && panelFullscreen && !panelMissing;
    /// <summary>The screen the deck takes for itself right now, else null: the one answer for captures, HDR, brightness and the names
    /// (MainWindow.DeckScreenId).</summary>
    /// <param name="windowScreen">The screen its window is on.</param>
    public static string? TakenScreen(bool hidden, bool panelFullscreen, bool panelMissing, string? windowScreen) => TakesScreen(hidden, panelFullscreen, panelMissing) ? windowScreen : null;

    /// <summary>Whether the deck is on its panel now: meant for full screen there, the panel connected, borderless, shown
    /// and on the panel's monitor (the screen Windows counts the window to). No exact size check: after a new scaling or
    /// resolution, or when Windows refused the exact bounds (KeepOnPanel), the deck is still on its panel.</summary>
    public static bool OnPanel(bool panelFullscreen, bool panelMissing, bool titleBar, bool visible, string? windowScreen, string? panelScreen) =>
        panelFullscreen && !panelMissing && !titleBar && visible && windowScreen != null
        && string.Equals(windowScreen, panelScreen, StringComparison.OrdinalIgnoreCase);

    /// <summary>The window of another program the foreground goes back to: still there and visible, not minimised (it
    /// would pop up) and not on the deck's own monitor (it would cover the deck).</summary>
    public static bool GiveBackTo(bool exists, bool visible, bool minimised, bool onDeckMonitor) =>
        exists && visible && !minimised && !onDeckMonitor;

    /// <summary>The touch cursor guard (TouchCursorGuard) works only for the deck that is full screen on its panel: a copy
    /// in a window would move the cursor after every touch on another copy's panel.</summary>
    public static bool CursorGuard(bool keepCursor, bool onPanel) => keepCursor && onPanel;

    /// <summary>A window of another program the deck may give the foreground back to: not EmberDeck itself, and not
    /// another EmberDeck copy (two decks would hand the focus back and forth).</summary>
    public static bool Foreign(uint pid, uint ownPid, string? processName) =>
        pid != 0 && pid != ownPid && !string.Equals(processName, ProcessName, StringComparison.OrdinalIgnoreCase);

    /// <summary>Whether this copy gives back the Windows taskbar setting and taskbars: always when it changed them itself
    /// (a panel deck that hides its panel's taskbar), otherwise only once, at its first look, when no other EmberDeck runs
    /// (a crash of the last run left the setting off). A copy in a window never undoes what the panel deck holds.</summary>
    public static bool RestoreTaskbar(bool changedHere, bool firstLook, bool othersRunning) =>
        changedHere || (firstLook && !othersRunning);

    /// <summary>Another EmberDeck process is running (any data folder).</summary>
    public static bool OthersRunning()
    {
        var own = Environment.ProcessId;
        var processes = Process.GetProcessesByName(ProcessName);
        try { return processes.Any(p => p.Id != own); }
        finally { foreach (var p in processes) p.Dispose(); }
    }

    /// <summary>Process ids of the other EmberDeck copies.</summary>
    private static HashSet<uint> OtherIds()
    {
        var own = Environment.ProcessId;
        var processes = Process.GetProcessesByName(ProcessName);
        try { return [.. processes.Where(p => p.Id != own).Select(p => (uint)p.Id)]; }
        finally { foreach (var p in processes) p.Dispose(); }
    }

    /// <summary>Whether a visible window of another EmberDeck copy covers <paramref name="screen"/> exactly (its
    /// full-screen deck).</summary>
    public static bool OtherDeckOn(MonitorInfo screen)
    {
        var others = OtherIds();
        if (others.Count == 0) return false;
        var found = false;
        EnumWindows((window, _) =>
        {
            GetWindowThreadProcessId(window, out var pid);
            if (others.Contains(pid) && IsWindowVisible(window) && MonitorService.Fits(window, screen)) { found = true; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }

    /// <summary>The process name behind a window's process id (null when it cannot be read, e.g. it has ended).</summary>
    public static string? NameOf(uint pid)
    {
        try { using var process = Process.GetProcessById((int)pid); return process.ProcessName; }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception) { return null; }
    }

    private delegate bool EnumProc(IntPtr window, IntPtr param);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc proc, IntPtr param);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
}

/// <summary>
/// A view's own brightness the deck could not set yet: the interface sends each wish once (useViewBrightness), and while
/// the deck is not on its panel (start, a moment after a display change) the host only gives brightness back. A wish for
/// the configured panel is kept and set once the deck is on it (KeepPlaced); any newer wish replaces it.
/// </summary>
public sealed class PanelBrightnessWish
{
    private (string Id, uint Value)? _held;

    /// <summary>A wish is waiting for the deck to reach its panel.</summary>
    public bool Pending => _held != null;

    /// <summary>The value to set now for the wish (<paramref name="id"/>, <paramref name="value"/>): the value on the
    /// panel the deck is on (<paramref name="shownPanelId"/>), otherwise null (only the way back). A wish with its own value
    /// for the configured panel (<paramref name="panelId"/>) is kept for later; every wish replaces a kept one.</summary>
    public uint? Admit(string? shownPanelId, string? panelId, string id, uint? value)
    {
        _held = null;
        var now = DeckScope.ViewBrightness(shownPanelId, id, value);
        if (now == null && value is { } wanted && panelId != null && string.Equals(panelId, id, StringComparison.OrdinalIgnoreCase)) _held = (id, wanted);
        return now;
    }

    /// <summary>The kept wish, once the deck is on that panel (taken: it is set once).</summary>
    public (string Id, uint Value)? Due(string? shownPanelId)
    {
        if (_held is not { } held || shownPanelId == null || !string.Equals(held.Id, shownPanelId, StringComparison.OrdinalIgnoreCase)) return null;
        _held = null;
        return held;
    }
}

/// <summary>
/// Whether this EmberDeck may give back the Windows taskbar (TaskbarService): it changed it itself (it is the panel deck
/// that hides its panel's taskbar), or it looks for the first time and no other EmberDeck runs (a crash left the setting
/// off). A copy in a window never undoes what another copy's panel deck holds.
/// </summary>
public sealed class TaskbarOwnership
{
    private bool _changed, _looked;

    /// <summary>This copy hides the panel's taskbar (or decided the Windows setting) from now on.</summary>
    public void Changed() { _changed = true; _looked = true; }

    /// <summary>This copy wants the taskbar hidden (even before its window is on the panel): its first look is over.</summary>
    public void Seen() => _looked = true;

    /// <summary>Hiding is off for this copy: true when it gives the taskbar back now (then nothing is held any more).</summary>
    public bool Release(Func<bool> othersRunning)
    {
        var first = !_looked; _looked = true;
        var restore = DeckScope.RestoreTaskbar(_changed, first, !_changed && first && othersRunning());
        if (restore) _changed = false;
        return restore;
    }

    /// <summary>EmberDeck ends: true when it gives the setting back (it changed it, or no other EmberDeck runs).</summary>
    public bool ReleaseOnExit(Func<bool> othersRunning) => _changed || !othersRunning();
}

/// <summary>Arguments for the embedded browser (WebView2), merged with the Debug build's DevTools arguments.</summary>
public static class WebViewArguments
{
    /// <summary>Chromium's native window occlusion off: Chromium decides from the windows above it whether the deck is
    /// covered and then stops painting it. The deck is a window that never takes the focus (WS_EX_NOACTIVATE) and lives
    /// full screen on a second monitor; on this PC every recalculation (another window maximised or the auto-hidden
    /// taskbar shown on the main monitor, the foreground changing, another EmberDeck starting) left the panel blank until
    /// the deck had the focus again. The deck must paint whenever it is shown; when it is really hidden the host says so
    /// itself (UpdateDeckVisibility: Browser.Visibility, the 10-second pace). Only for a deck that starts full screen on
    /// its panel: a normal window that is really covered keeps Chromium's saving (no frames, less GPU and battery). A
    /// later change of the setting takes effect with the next start of the embedded browser.</summary>
    public const string Rendering = "--disable-features=CalculateNativeWinOcclusion";

    /// <summary>EmberDeck's own names never leave the PC. What lies under emberdeck.local comes from folders and stores on
    /// this PC, yet Chromium also looked the name up in the network for every page and frame it loads, and for a .local
    /// name (multicast DNS) it waited about two seconds for an answer nobody gives: the interface, the phone preview and a
    /// web wallpaper came that much later. With this rule the lookup ends at once; who answers a request stays the same
    /// (folder mappings, <see cref="PictureHost"/>). Only EmberDeck's own names, never "MAP *": a web wallpaper that may go
    /// online needs the others. A later Chromium that no longer knows the switch ignores it: loading is slow again, nothing
    /// breaks.</summary>
    public const string LocalNames = "--host-resolver-rules=\"MAP emberdeck.local ~NOTFOUND, MAP *.emberdeck.local ~NOTFOUND\"";

    /// <summary>The arguments: <see cref="Rendering"/> for a panel deck, always <see cref="LocalNames"/>, plus
    /// <paramref name="debug"/> when set.</summary>
    public static string Join(bool panelDeck, string? debug) =>
        string.Join(" ", new[] { panelDeck ? Rendering : null, LocalNames, string.IsNullOrWhiteSpace(debug) ? null : debug }.Where(x => x != null));

    /// <summary>How long <see cref="StartAsync"/> waits for the browser process of the copy that just closed, and how often
    /// it looks.</summary>
    internal static readonly TimeSpan Patience = TimeSpan.FromSeconds(5), Look = TimeSpan.FromMilliseconds(100);

    /// <summary>Starts the embedded browser (<paramref name="start"/>). WebView2 refuses a data folder while a browser
    /// process with other arguments still works in it: right after an update that changed them, the old copy is closed but
    /// its browser process is still ending. Only this refusal is tried again, for about 5 seconds; every other error is
    /// told at once.</summary>
    internal static async Task StartAsync(Func<Task> start, Func<TimeSpan, Task>? wait = null)
    {
        for (var waited = TimeSpan.Zero; ; waited += Look)
        {
            try { await start(); return; }
            catch (Exception ex) when (waited < Patience && StillTaken(ex)) { if (waited == TimeSpan.Zero) Log.Warn("webview-busy", ex); }
            await (wait ?? Task.Delay)(Look);
        }
    }

    /// <summary>ERROR_INVALID_STATE, as Windows reports it or wrapped by the WebView2 library.</summary>
    private static bool StillTaken(Exception error) => error.HResult == unchecked((int)0x8007139F) || error.InnerException?.HResult == unchecked((int)0x8007139F);
}
