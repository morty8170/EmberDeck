using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Several EmberDeck copies at once (the installed one full screen on the panel, a developer or test copy in a
/// window on the main monitor) and the panel deck's own start and painting: only the panel deck acts on the panel, the
/// main monitor never gets an empty window, a dimmed brightness or a black-out from a copy that is not on its panel, and
/// the embedded browser keeps painting while other windows change.</summary>
public sealed class DeckScopeTests
{
    private static string Source(string relative) => File.ReadAllText(Path.Combine(Repository.Root, relative));

    [Fact]
    public void A_panel_deck_is_placed_on_its_panel_before_the_first_show()
    {
        Assert.Equal(StartPlace.Panel, DeckScope.Start(panelFullscreen: true, panelPresent: true));
        // Panel missing: outside every screen until the start hides it with the notice, never in the middle of the main monitor.
        Assert.Equal(StartPlace.Outside, DeckScope.Start(panelFullscreen: true, panelPresent: false));
        Assert.Equal(StartPlace.Normal, DeckScope.Start(panelFullscreen: false, panelPresent: true));
        Assert.Equal(StartPlace.Normal, DeckScope.Start(panelFullscreen: false, panelPresent: false));
        // The normal start goes through ShowPlaced (the hidden autostart keeps its own way).
        Assert.Contains("main.ShowHidden(); else main.ShowPlaced();", Source("src/EmberDeck/App.xaml.cs"), StringComparison.Ordinal);
    }

    [Fact]
    public void A_view_brightness_is_set_only_on_the_panel_the_deck_is_full_screen_on()
    {
        Assert.Equal(40u, DeckScope.ViewBrightness(panelId: "panel", id: "panel", value: 40));
        Assert.Equal(40u, DeckScope.ViewBrightness(panelId: "PANEL", id: "panel", value: 40));
        // On the main monitor (start before the placing, window mode, another copy): only the way back, never dimmed.
        Assert.Null(DeckScope.ViewBrightness(panelId: "panel", id: "main", value: 40));
        Assert.Null(DeckScope.ViewBrightness(panelId: null, id: "main", value: 40));
        Assert.Null(DeckScope.ViewBrightness(panelId: null, id: "panel", value: 40));
        Assert.Null(DeckScope.ViewBrightness(panelId: "panel", id: "panel", value: null));
        // Wiring: the command goes through the kept wish, which decides with the panel the deck is on and the configured one.
        Assert.Matches(new Regex(@"""display\.viewBrightness"", async args => await ViewBrightnessAsync\("), Source("src/EmberDeck/MainWindow.Bridge.cs"));
        var window = Source("src/EmberDeck/MainWindow.Window.cs");
        Assert.Contains("_brightnessWish.Admit(PanelShown()?.Id, ConfiguredPanel()?.Id, id, value)", window, StringComparison.Ordinal);
        Assert.Contains("Try(\"view-brightness\", ApplyHeldBrightness);", window, StringComparison.Ordinal);
    }

    [Fact]
    public void A_wish_for_the_panel_made_before_the_deck_got_there_is_set_once_it_is_on_it()
    {
        var wish = new PanelBrightnessWish();
        // Start (or a moment after a display change): not on the panel yet, the wish for the panel waits; nothing is dimmed.
        Assert.Null(wish.Admit(shownPanelId: null, panelId: "panel", id: "panel", value: 10));
        Assert.True(wish.Pending);
        Assert.Null(wish.Due(shownPanelId: null));
        Assert.Null(wish.Due(shownPanelId: "other"));
        Assert.Equal(("panel", 10u), wish.Due(shownPanelId: "PANEL"));
        // Set once.
        Assert.False(wish.Pending);
        Assert.Null(wish.Due(shownPanelId: "panel"));
        // On the panel: set now, nothing kept.
        Assert.Equal(40u, wish.Admit(shownPanelId: "panel", panelId: "panel", id: "panel", value: 40));
        Assert.False(wish.Pending);
        // A wish for the main monitor (the window sits there) is never kept: only the way back.
        Assert.Null(wish.Admit(shownPanelId: null, panelId: "panel", id: "main", value: 10));
        Assert.False(wish.Pending);
        // A newer wish replaces a kept one; "as before" (null) drops it.
        wish.Admit(shownPanelId: null, panelId: "panel", id: "panel", value: 10);
        Assert.Null(wish.Admit(shownPanelId: null, panelId: "panel", id: "panel", value: null));
        Assert.False(wish.Pending);
        // Window mode (no configured panel): nothing kept.
        Assert.Null(wish.Admit(shownPanelId: null, panelId: null, id: "panel", value: 10));
        Assert.False(wish.Pending);
    }

    [Fact]
    public void On_the_panel_means_its_monitor_not_its_exact_bounds()
    {
        Assert.True(DeckScope.OnPanel(panelFullscreen: true, panelMissing: false, titleBar: false, visible: true, windowScreen: @"\\.\DISPLAY1", panelScreen: @"\\.\display1"));
        // On another monitor (start on the main monitor), with a title bar, hidden, panel missing, window mode: not on the panel.
        Assert.False(DeckScope.OnPanel(true, false, false, true, @"\\.\DISPLAY2", @"\\.\DISPLAY1"));
        Assert.False(DeckScope.OnPanel(true, false, true, true, @"\\.\DISPLAY1", @"\\.\DISPLAY1"));
        Assert.False(DeckScope.OnPanel(true, false, false, false, @"\\.\DISPLAY1", @"\\.\DISPLAY1"));
        Assert.False(DeckScope.OnPanel(true, true, false, true, @"\\.\DISPLAY1", @"\\.\DISPLAY1"));
        Assert.False(DeckScope.OnPanel(false, false, false, true, @"\\.\DISPLAY1", @"\\.\DISPLAY1"));
        Assert.False(DeckScope.OnPanel(true, false, false, true, null, @"\\.\DISPLAY1"));
        // PanelShown uses it with fresh monitors, without the exact size check (Fits) that fails after a scaling change.
        var shown = Source("src/EmberDeck/MainWindow.Window.cs");
        var body = shown[shown.IndexOf("private MonitorInfo? PanelShown()", StringComparison.Ordinal)..];
        body = body[..body.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("DeckScope.OnPanel(", body, StringComparison.Ordinal);
        Assert.DoesNotContain("Fits", body, StringComparison.Ordinal);
        Assert.DoesNotContain("_lastMonitors", body, StringComparison.Ordinal);
    }

    [Fact]
    public void Oled_protection_never_covers_another_deck_and_waits_for_the_panel()
    {
        Assert.Null(DeckScope.OledRefusal(panelFullscreen: true, onPanel: true, otherDeckOnTarget: false));
        // Window mode may black out a free monitor by hand (the tile) ...
        Assert.Null(DeckScope.OledRefusal(panelFullscreen: false, onPanel: false, otherDeckOnTarget: false));
        // ... but never the monitor another copy shows its deck on.
        Assert.NotNull(DeckScope.OledRefusal(panelFullscreen: false, onPanel: false, otherDeckOnTarget: true));
        Assert.NotNull(DeckScope.OledRefusal(panelFullscreen: true, onPanel: true, otherDeckOnTarget: true));
        // A panel deck that is not on its panel yet (start, panel missing) starts nothing.
        Assert.NotNull(DeckScope.OledRefusal(panelFullscreen: true, onPanel: false, otherDeckOnTarget: false));
    }

    [Fact]
    public void The_touch_cursor_guard_runs_only_for_the_panel_deck()
    {
        Assert.True(DeckScope.CursorGuard(keepCursor: true, onPanel: true));
        Assert.False(DeckScope.CursorGuard(keepCursor: true, onPanel: false));
        Assert.False(DeckScope.CursorGuard(keepCursor: false, onPanel: true));
    }

    [Fact]
    public void The_focus_never_goes_back_to_another_EmberDeck()
    {
        Assert.True(DeckScope.Foreign(pid: 20, ownPid: 10, processName: "Game"));
        Assert.False(DeckScope.Foreign(pid: 20, ownPid: 10, processName: "EmberDeck"));
        Assert.False(DeckScope.Foreign(pid: 20, ownPid: 10, processName: "emberdeck"));
        Assert.False(DeckScope.Foreign(pid: 10, ownPid: 10, processName: "Game"));
        Assert.False(DeckScope.Foreign(pid: 0, ownPid: 10, processName: null));
        // A process whose name cannot be read (ended meanwhile) still counts as foreign; GiveBackForeground checks it is there.
        Assert.True(DeckScope.Foreign(pid: 20, ownPid: 10, processName: null));
        // The foreground goes back only to a window that is there, visible, not minimised and not on the deck's monitor.
        Assert.True(DeckScope.GiveBackTo(exists: true, visible: true, minimised: false, onDeckMonitor: false));
        Assert.False(DeckScope.GiveBackTo(exists: false, visible: true, minimised: false, onDeckMonitor: false));
        Assert.False(DeckScope.GiveBackTo(exists: true, visible: false, minimised: false, onDeckMonitor: false));
        Assert.False(DeckScope.GiveBackTo(exists: true, visible: true, minimised: true, onDeckMonitor: false));
        Assert.False(DeckScope.GiveBackTo(exists: true, visible: true, minimised: false, onDeckMonitor: true));
        // Wiring: FocusGuard asks both rules.
        var guard = Source("src/EmberDeck/Services/FocusGuard.cs");
        Assert.Contains("DeckScope.Foreign(pid, _ownProcess, _namedProcess)", guard, StringComparison.Ordinal);
        Assert.Contains("DeckScope.GiveBackTo(IsWindow(target), IsWindowVisible(target), IsIconic(target)", guard, StringComparison.Ordinal);
    }

    [Fact]
    public void Taskbar_ownership_follows_what_this_copy_changed()
    {
        var others = 0;
        Func<bool> running(bool value) => () => { others++; return value; };
        // A copy in a window next to the panel deck: never gives the taskbar back, not at its first look, not later, not at exit.
        var window = new TaskbarOwnership();
        Assert.False(window.Release(running(true)));
        Assert.False(window.Release(running(false)));
        Assert.False(window.ReleaseOnExit(running(true)));
        // Alone after a crash: gives it back once at its first look, then no more every 2 s.
        var alone = new TaskbarOwnership();
        Assert.True(alone.Release(running(false)));
        Assert.False(alone.Release(running(false)));
        // The panel deck: gives back what it changed (the option switched off, the window mode), once.
        var deck = new TaskbarOwnership();
        deck.Changed();
        Assert.True(deck.ReleaseOnExit(running(true)));
        Assert.True(deck.Release(running(true)));
        Assert.False(deck.Release(running(false)));
        // A deck that wants it hidden but is not on the panel yet has had its first look: no crash restore later.
        var starting = new TaskbarOwnership();
        starting.Seen();
        Assert.False(starting.Release(running(false)));
        // At exit, a copy that changed nothing gives back only when no other EmberDeck runs.
        Assert.True(new TaskbarOwnership().ReleaseOnExit(running(false)));
        Assert.True(others > 0);
        var taskbar = Source("src/EmberDeck/Services/TaskbarService.cs");
        Assert.Contains("if (Ownership.Release(DeckScope.OthersRunning)) Restore();", taskbar, StringComparison.Ordinal);
        Assert.Contains("if (Ownership.ReleaseOnExit(DeckScope.OthersRunning)) Restore();", taskbar, StringComparison.Ordinal);
    }

    [Fact]
    public void A_copy_in_a_window_never_gives_back_the_taskbar_the_panel_deck_holds()
    {
        Assert.True(DeckScope.RestoreTaskbar(changedHere: true, firstLook: false, othersRunning: true));
        // Crash recovery: only at the first look and only when no other EmberDeck runs.
        Assert.True(DeckScope.RestoreTaskbar(changedHere: false, firstLook: true, othersRunning: false));
        Assert.False(DeckScope.RestoreTaskbar(changedHere: false, firstLook: true, othersRunning: true));
        // Not every 2 s afterwards.
        Assert.False(DeckScope.RestoreTaskbar(changedHere: false, firstLook: false, othersRunning: false));
        Assert.Contains("TaskbarService.RestoreOnExit()", Source("src/EmberDeck/MainWindow.xaml.cs"), StringComparison.Ordinal);
    }

    [Fact]
    public void The_panel_deck_keeps_painting_while_other_windows_change_a_normal_window_keeps_the_saving()
    {
        const string debug = "--remote-debugging-address=127.0.0.1 --remote-debugging-port=9223", names = WebViewArguments.LocalNames;
        Assert.Equal("--disable-features=CalculateNativeWinOcclusion " + names, WebViewArguments.Join(panelDeck: true, null));
        Assert.Equal("--disable-features=CalculateNativeWinOcclusion " + names, WebViewArguments.Join(panelDeck: true, " "));
        Assert.Equal("--disable-features=CalculateNativeWinOcclusion " + names + " " + debug, WebViewArguments.Join(panelDeck: true, debug));
        // A normal window: Chromium may stop drawing it while it is really covered (less GPU and battery).
        Assert.Equal(names, WebViewArguments.Join(panelDeck: false, null));
        Assert.Equal(names + " " + debug, WebViewArguments.Join(panelDeck: false, debug));
        // Set in code for every build (Release clears WEBVIEW2_* variables, so an environment variable cannot do it),
        // decided by the panel setting when the browser environment is created.
        var webView = Source("src/EmberDeck/MainWindow.WebView.cs");
        Assert.Contains("new CoreWebView2EnvironmentOptions { AdditionalBrowserArguments = WebViewArguments.Join(PanelFullscreen, null) }", webView, StringComparison.Ordinal);
        Assert.Contains("WebViewArguments.Join(PanelFullscreen, \"--remote-debugging-address=127.0.0.1", webView, StringComparison.Ordinal);
        Assert.DoesNotContain("AdditionalBrowserArguments = \"", webView, StringComparison.Ordinal);
    }

    [Fact]
    public void Only_EmberDecks_own_names_are_never_looked_up_in_the_network()
    {
        Assert.Equal("--host-resolver-rules=\"MAP emberdeck.local ~NOTFOUND, MAP *.emberdeck.local ~NOTFOUND\"", WebViewArguments.LocalNames);
        // A wider pattern ("MAP *", "*.local") would cut off other names: a web wallpaper that may go online, a NAS.
        var rules = WebViewArguments.LocalNames.Split('"')[1].Split(',').Select(rule => rule.Trim().Split(' ')).ToArray();
        Assert.All(rules, rule =>
        {
            Assert.Equal(3, rule.Length);
            Assert.Equal("MAP", rule[0]);
            Assert.Matches(@"^(\*\.)?emberdeck\.local$", rule[1]);
            Assert.Equal("~NOTFOUND", rule[2]);
        });
        // Every name EmberDeck serves something under is covered.
        string[] hosts = [new Uri("https://emberdeck.local/index.html").Host, BackgroundService.MediaHost, BackgroundService.SlidesHost, BackgroundService.WallpaperHost,
            BackgroundService.ProjectsHost, PhotoService.Host, CoverStore.Host, GameArtStore.Host, IconStore.Host, EmberDeck.Services.Capture.CaptureLibrary.Host];
        Assert.All(hosts, host => Assert.Contains(rules, rule => rule[1] == host || (rule[1].StartsWith("*.", StringComparison.Ordinal) && host.EndsWith(rule[1][1..], StringComparison.Ordinal))));
    }

    [Fact]
    public async Task A_start_right_after_an_update_waits_until_the_old_browser_process_is_gone()
    {
        static COMException Taken() => new("", unchecked((int)0x8007139F));
        var waits = new List<TimeSpan>();
        Task Wait(TimeSpan time) { waits.Add(time); return Task.CompletedTask; }

        // Refused twice (as Windows reports it, or wrapped by the WebView2 library), then the old process has ended.
        var tries = 0;
        await WebViewArguments.StartAsync(() => ++tries switch { 1 => throw Taken(), 2 => throw new InvalidOperationException("", Taken()), _ => Task.CompletedTask }, Wait);
        Assert.Equal(3, tries);
        Assert.Equal(2, waits.Count);

        // Every other error is told at once.
        tries = 0; waits.Clear();
        await Assert.ThrowsAsync<COMException>(() => WebViewArguments.StartAsync(() => { tries++; throw new COMException("", unchecked((int)0x80004005)); }, Wait));
        Assert.Equal(1, tries);
        Assert.Empty(waits);

        // It stays taken: about 5 seconds, then the start fails with that error.
        await Assert.ThrowsAsync<COMException>(() => WebViewArguments.StartAsync(() => throw Taken(), Wait));
        Assert.Equal(TimeSpan.FromSeconds(5), waits.Aggregate(TimeSpan.Zero, (sum, time) => sum + time));
        Assert.Contains("await WebViewArguments.StartAsync(() => Browser.EnsureCoreWebView2Async(environment));", Source("src/EmberDeck/MainWindow.WebView.cs"), StringComparison.Ordinal);
    }
}
