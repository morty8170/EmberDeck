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
        Assert.Matches(new Regex(@"""display\.viewBrightness"".*DeckScope\.ViewBrightness\(PanelShown\(\)\?\.Id"), Source("src/EmberDeck/MainWindow.Bridge.cs"));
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
    public void The_embedded_browser_keeps_painting_while_other_windows_change()
    {
        Assert.Equal("--disable-features=CalculateNativeWinOcclusion", WebViewArguments.Join(null));
        Assert.Equal("--disable-features=CalculateNativeWinOcclusion", WebViewArguments.Join(" "));
        Assert.Equal("--disable-features=CalculateNativeWinOcclusion --remote-debugging-address=127.0.0.1 --remote-debugging-port=9223",
            WebViewArguments.Join("--remote-debugging-address=127.0.0.1 --remote-debugging-port=9223"));
        // Set in code for every build (Release clears WEBVIEW2_* variables, so an environment variable cannot do it).
        var webView = Source("src/EmberDeck/MainWindow.WebView.cs");
        Assert.Contains("new CoreWebView2EnvironmentOptions { AdditionalBrowserArguments = WebViewArguments.Join(null) }", webView, StringComparison.Ordinal);
        Assert.DoesNotContain("AdditionalBrowserArguments = \"", webView, StringComparison.Ordinal);
    }
}
