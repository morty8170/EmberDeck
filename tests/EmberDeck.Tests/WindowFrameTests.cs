using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Interop;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The window's frame (R32): a normal window has the Windows title bar (move, minimise, maximise, close, snap,
/// system menu), full screen on the chosen panel stays borderless. A panel user starts borderless on the panel as before
/// (no title bar first), a panel found later takes the deck back to borderless full screen by itself, the hidden autostart
/// stays invisible, and the close button only hides EmberDeck while phones and tablets keep the server running.</summary>
[Collection("Desktop windows")]
public sealed class WindowFrameTests
{
    [Fact]
    public void Window_mode_has_the_title_bar_and_full_screen_on_the_panel_none()
    {
        // Borderless only in full screen on a panel that is there; every other case is a normal window.
        Assert.False(WindowFrame.TitleBar(panelFullscreen: true, panelMissing: false));
        Assert.True(WindowFrame.TitleBar(panelFullscreen: false, panelMissing: false));
        // The panel is missing while the window has to be shown (notice clicked, notification-area icon): a real window.
        Assert.True(WindowFrame.TitleBar(panelFullscreen: true, panelMissing: true));
        Assert.True(WindowFrame.TitleBar(panelFullscreen: false, panelMissing: true));

        // The usages: "devices" is never full screen ("Handy & Tablet"), "panel" and "both" follow the setting; the setup
        // before a screen is chosen has full screen off.
        foreach (var usage in new[] { RemoteUsage.Panel, RemoteUsage.Both })
        {
            Assert.False(WindowFrame.TitleBar(UsageMode.PanelFullscreen(usage, fullscreenSetting: true), panelMissing: false));
            Assert.True(WindowFrame.TitleBar(UsageMode.PanelFullscreen(usage, fullscreenSetting: false), panelMissing: false));
        }
        Assert.True(WindowFrame.TitleBar(UsageMode.PanelFullscreen(RemoteUsage.Devices, fullscreenSetting: true), panelMissing: false));
    }

    [Fact]
    public void The_frame_switches_both_ways_on_a_real_window_and_a_hidden_window_stays_hidden()
    {
        RunSta(() =>
        {
            // As MainWindow.xaml starts: borderless; the frame is applied before the first Show.
            var window = new Window { WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.CanResizeWithGrip, ShowInTaskbar = false, Width = 400, Height = 300 };
            // Closed even when a check fails (finding A3-6): a window left open keeps the STA thread's dispatcher alive.
            try
            {
                NativeFrame.Apply(window, titleBar: true);
                Assert.Equal(WindowStyle.SingleBorderWindow, window.WindowStyle);
                Assert.Equal(ResizeMode.CanResize, window.ResizeMode);
                var handle = new WindowInteropHelper(window).EnsureHandle();
                var style = Style(handle);
                Assert.Equal(WsCaption, style & WsCaption);
                foreach (var part in new[] { WsSysMenu, WsThickFrame, WsMinimizeBox, WsMaximizeBox }) Assert.True((style & part) == part, $"style 0x{style:X} lacks 0x{part:X}");

                // Full screen on the panel: no caption, no border to resize, no buttons.
                NativeFrame.Apply(window, titleBar: false);
                Assert.Equal(WindowStyle.None, window.WindowStyle);
                Assert.Equal(ResizeMode.NoResize, window.ResizeMode);
                style = Style(handle);
                Assert.Equal(0, style & WsCaption);
                Assert.Equal(0, style & WsThickFrame);

                // And back (the panel is gone, the window must be shown).
                NativeFrame.Apply(window, titleBar: true);
                Assert.Equal(WsCaption, Style(handle) & WsCaption);
                // The switches never showed the window: a hidden start (or a hidden deck) stays hidden.
                Assert.False(window.IsVisible);
                Assert.False(IsWindowVisible(handle));
                // The dark title bar never throws (older Windows keeps the light one).
                NativeFrame.Dark(handle);
                NativeFrame.Dark(IntPtr.Zero);
            }
            finally { window.Close(); }
        });
    }

    [Fact]
    public void The_client_area_of_a_normal_window_is_1280_by_760_inside_the_title_bar()
    {
        RunSta(() =>
        {
            var window = new Window { WindowStyle = WindowStyle.None, ShowInTaskbar = false };
            try
            {
                NativeFrame.Apply(window, titleBar: true);
                var handle = new WindowInteropHelper(window).EnsureHandle();
                var dpi = NativeFrame.Dpi(handle);
                var (frameWidth, frameHeight) = NativeFrame.Thickness(dpi);
                Assert.True(frameWidth > 0 && frameHeight > frameWidth, $"frame {frameWidth} x {frameHeight}");
                var bounds = WindowFrame.Normal(new FrameBox(0, 0, 10_000, 10_000), frameWidth, frameHeight);
                var scale = dpi / 96.0;
                // Windows keeps a window within the largest size it allows (a small CI desktop): measured where it fits.
                var largest = System.Windows.Forms.SystemInformation.MaxWindowTrackSize;
                if (bounds.Box.Width * scale <= largest.Width && bounds.Box.Height * scale <= largest.Height)
                {
                    window.Width = bounds.Box.Width; window.Height = bounds.Box.Height;
                    Assert.True(GetClientRect(handle, out var client));
                    Assert.InRange(client.Right / scale, 1279, 1281);
                    Assert.InRange(client.Bottom / scale, 759, 761);
                }
                Assert.False(window.IsVisible);
            }
            finally { window.Close(); }
        });
        // MainWindow measures the frame at the window's own DPI.
        var main = Repository.Read("src/EmberDeck/MainWindow.Window.cs");
        Assert.Contains("var dpi = NativeFrame.Dpi(handle);\n        var (frameWidth, frameHeight) = NativeFrame.Thickness(dpi);", main.Replace("\r\n", "\n"), StringComparison.Ordinal);
    }

    [Fact]
    public void The_dark_title_bar_uses_the_dashboard_background_through_dwm()
    {
        // #100e11 as COLORREF 0x00BBGGRR.
        Assert.Equal(0x00110E10, WindowFrame.ColorRef(0x10, 0x0e, 0x11));
        Assert.Equal(WindowFrame.ColorRef(0x10, 0x0e, 0x11), NativeFrame.CaptionColor);
        var source = Repository.Read("src/EmberDeck/Services/NativeFrame.cs");
        Assert.Contains("DarkMode = 20", source, StringComparison.Ordinal);             // DWMWA_USE_IMMERSIVE_DARK_MODE
        Assert.Contains("CaptionColorAttribute = 35", source, StringComparison.Ordinal); // DWMWA_CAPTION_COLOR
        Assert.Contains("[DllImport(\"dwmapi.dll\")]", source, StringComparison.Ordinal);
        Assert.Contains("DllNotFoundException or EntryPointNotFoundException", source, StringComparison.Ordinal);
        // The XAML background is the same colour.
        Assert.Contains("Background=\"#100e11\"", Repository.Read("src/EmberDeck/MainWindow.xaml"), StringComparison.Ordinal);
        // Applied once the window handle exists (before the first Show) and with every new title bar.
        var main = Repository.Read("src/EmberDeck/MainWindow.xaml.cs");
        var init = main[main.IndexOf("SourceInitialized += (_, _) =>", StringComparison.Ordinal)..];
        Assert.Contains("NativeFrame.Dark(handle);", init[..init.IndexOf("};", StringComparison.Ordinal)], StringComparison.Ordinal);
    }

    [Fact]
    public void A_panel_user_starts_borderless_on_the_panel_without_a_title_bar_first()
    {
        // The frame is decided in the constructor, before App shows the window: from the usage (remote.json) and the
        // saved full-screen setting. A panel user (panel or both, full screen on) gets no title bar at any moment.
        var xaml = Repository.Read("src/EmberDeck/MainWindow.xaml");
        Assert.Contains("WindowStyle=\"None\"", xaml, StringComparison.Ordinal);
        var main = Repository.Read("src/EmberDeck/MainWindow.xaml.cs").Replace("\r\n", "\n");
        var ctor = main[main.IndexOf("public MainWindow(string[] args)", StringComparison.Ordinal)..];
        ctor = ctor[..ctor.IndexOf("\n    }", StringComparison.Ordinal)];
        var usage = ctor.IndexOf("InitRemote();", StringComparison.Ordinal);
        var frame = ctor.IndexOf("UpdateFrame();", StringComparison.Ordinal);
        Assert.True(usage > 0 && frame > usage, "the frame follows the usage read by InitRemote");
        Assert.True(ctor.IndexOf("_profile = _profiles.Read();", StringComparison.Ordinal) < frame);
        var app = Repository.Read("src/EmberDeck/App.xaml.cs");
        Assert.Matches(new Regex(@"var main = new MainWindow\(e\.Args\);[^\n]*\n\s+if \(start == StartMode\.Hidden\) main\.ShowHidden\(\); else main\.ShowPlaced\(\);"), app.Replace("\r\n", "\n"));

        // The frame a start gets, for every usage and setting: borderless exactly when it goes full screen on its panel.
        foreach (var usage2 in new[] { RemoteUsage.Panel, RemoteUsage.Both, RemoteUsage.Devices })
            foreach (var fullscreen in new[] { false, true })
            {
                var deck = new FrameModel(UsageMode.PanelFullscreen(usage2, fullscreen));
                deck.Construct();
                Assert.Equal(!UsageMode.PanelFullscreen(usage2, fullscreen), deck.TitleBar);
                deck.Show();
                deck.Start(panelThere: true);
                Assert.Equal(UsageMode.PanelFullscreen(usage2, fullscreen), deck.OnPanel);
                // Never a title bar while shown on the way to the panel.
                if (UsageMode.PanelFullscreen(usage2, fullscreen)) Assert.Equal(0, deck.TitleBarShown);
            }

        // ApplyDisplay switches the frame before it places the window (a borderless window covers the panel exactly).
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs").Replace("\r\n", "\n");
        var apply = window[window.IndexOf("private object ApplyDisplay(JsonNode args)", StringComparison.Ordinal)..];
        apply = apply[..apply.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.True(apply.IndexOf("SetFrame(WindowFrame.TitleBar(fullscreen, panelMissing: false));", StringComparison.Ordinal) is var set and > 0
            && set < apply.IndexOf("MonitorService.Place(this, panel);", StringComparison.Ordinal));
        Assert.Contains("_focus?.SetPanel(fullscreen);", apply, StringComparison.Ordinal);
    }

    [Fact]
    public void A_panel_found_later_takes_the_deck_back_to_borderless_full_screen_by_itself()
    {
        // Started by hand while the panel was missing: hidden with a title bar (shown from the notice, it is a real window);
        // the panel appears (DisplayChanged → RestoreDisplay): borderless before it is shown, then placed on the panel.
        var deck = new FrameModel(panelFullscreen: true);
        deck.Construct();
        deck.Show();
        deck.Start(panelThere: false);
        Assert.False(deck.Visible);
        Assert.True(deck.TitleBar);
        deck.RestoreDisplay(panelThere: true);
        Assert.True(deck.Visible && deck.OnPanel && !deck.TitleBar);
        Assert.Equal(0, deck.TitleBarShown);

        // Shown from the notice while still missing: a normal window with its title bar; the panel then comes back.
        var shown = new FrameModel(panelFullscreen: true);
        shown.Construct(); shown.Show(); shown.Start(panelThere: false);
        shown.ShowDeck(panelThere: false);
        Assert.True(shown.Visible && shown.TitleBar && !shown.OnPanel);
        // A normal window takes the focus like any window (clicks, Alt+Space, Alt+F4, Win+arrow keys reach it).
        Assert.False(shown.Protected);
        shown.RestoreDisplay(panelThere: true);
        Assert.True(shown.Visible && shown.OnPanel && !shown.TitleBar);
        Assert.True(shown.Protected);

        // The panel is back, but DisplayChanged has not said so yet, and the deck is shown from the notification area:
        // it goes onto the panel borderless, without a title bar for a moment.
        var early = new FrameModel(panelFullscreen: true);
        early.Construct(); early.Show(); early.Start(panelThere: false);
        Assert.False(early.Protected);
        early.ShowDeck(panelThere: true);
        Assert.True(early.Visible && early.OnPanel && !early.TitleBar && early.Protected);
        Assert.Equal(0, early.TitleBarShown);
        Assert.Equal(0, early.ShownOffPanel);

        // A hidden start ("both") whose panel appears: straight onto the panel, never a stop in the middle of the main
        // screen (finding A2-7: placed before it is shown).
        var hidden = new FrameModel(panelFullscreen: true);
        hidden.Construct(); hidden.ShowHidden();
        hidden.RestoreDisplay(panelThere: true);
        Assert.True(hidden.Visible && hidden.OnPanel && !hidden.OffScreen && hidden.TaskbarButton);
        Assert.Equal(0, hidden.ShownOffPanel);

        // MainWindow does exactly that: the missing branch hides first, then takes the title bar; the way back takes the
        // borderless frame before Reveal; DisplayChanged looks again.
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs").Replace("\r\n", "\n");
        var restore = window[window.IndexOf("private void RestoreDisplay()", StringComparison.Ordinal)..];
        restore = restore[..restore.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("HideDeck(); UpdateFrame(); NoticeMissingPanel();", restore, StringComparison.Ordinal);
        Assert.Contains("if (back) { _panelMissing = false; Breadcrumbs.Add(\"display\", \"panel\", \"back\"); UpdateFrame(); if (_hiddenStart.EndByShow()) ShowInTaskbar = TaskbarButton; }", restore, StringComparison.Ordinal);
        // Placed on the panel before it is shown (finding A2-7).
        Assert.True(restore.IndexOf("ApplyDisplay(JsonOptions.Node(new { id, fullscreen = true }));", StringComparison.Ordinal)
            < restore.IndexOf("if (back) { ShowActivated = false; Reveal(); }", StringComparison.Ordinal));
        Assert.Contains("_oled.Stop(); RestoreDisplay();", window, StringComparison.Ordinal);
        // ShowDeck looks for a missing panel before it reveals; UpdateFrame lets a title bar window take the focus.
        Assert.Contains("ShowActivated = activate; if (_panelMissing) RestoreDisplay(); Reveal(); RestoreDisplay();", window, StringComparison.Ordinal);
        var update = window[window.IndexOf("private void UpdateFrame()", StringComparison.Ordinal)..];
        update = update[..update.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.True(update.IndexOf("_focus?.SetPanel(!_titleBar);", StringComparison.Ordinal) > update.IndexOf("SetFrame(", StringComparison.Ordinal));
    }

    [Fact]
    public void The_hidden_start_stays_invisible_and_takes_its_frame_before_it_is_shown()
    {
        // "both" without its panel: the frame changes while the window is outside every screen, without taskbar button.
        var deck = new FrameModel(panelFullscreen: true);
        deck.Construct();
        deck.ShowHidden();
        Assert.True(deck.OffScreen && !deck.TaskbarButton);
        Assert.Equal(0, deck.TitleBarShown);
        deck.BrowserRuns();
        Assert.False(deck.Visible);
        // The panel appears: back to borderless before the deck is revealed on it.
        deck.RestoreDisplay(panelThere: true);
        Assert.True(deck.Visible && deck.OnPanel && !deck.TitleBar);
        Assert.Equal(0, deck.TitleBarShown);

        // "devices": the title bar from the start, still hidden until shown.
        var devices = new FrameModel(panelFullscreen: false);
        devices.Construct();
        devices.ShowHidden();
        devices.BrowserRuns();
        Assert.False(devices.Visible);
        Assert.True(devices.TitleBar);

        // MainWindow: ShowHidden sets the frame before Show (off-screen), and a normal place taken during the hidden start
        // keeps the window outside every screen (TakeNormalPlace places it when the hidden start ends).
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs").Replace("\r\n", "\n");
        var showHidden = window[window.IndexOf("public void ShowHidden()", StringComparison.Ordinal)..];
        showHidden = showHidden[..showHidden.IndexOf("\n    }", StringComparison.Ordinal)];
        var frame = showHidden.IndexOf("UpdateFrame();", StringComparison.Ordinal);
        Assert.True(frame > showHidden.IndexOf("_panelMissing = PanelFullscreen;", StringComparison.Ordinal) && frame < showHidden.IndexOf("Left = SystemParameters.VirtualScreenLeft", StringComparison.Ordinal));
        Assert.True(frame < showHidden.IndexOf("Show();", StringComparison.Ordinal));
        var place = window[window.IndexOf("private void PlaceNormal()", StringComparison.Ordinal)..];
        place = place[..place.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("if (handle != IntPtr.Zero && !_hiddenStart.Active && WindowState == WindowState.Normal)", place, StringComparison.Ordinal);
        Assert.Contains("if (!_hiddenStart.Active) { WindowStartupLocation = WindowStartupLocation.Manual; Left = bounds.Box.Left; Top = bounds.Box.Top; }", place, StringComparison.Ordinal);
    }

    [Fact]
    public void A_normal_window_is_placed_in_one_step_and_by_hand_before_the_first_show()
    {
        // On screen: one SetWindowPos in physical pixels (a move and a resize apart could cross onto a screen with other
        // scaling, and WM_DPICHANGED would rescale the size). It never shows or activates the window.
        RunSta(() =>
        {
            var window = new Window { WindowStyle = WindowStyle.None, ShowInTaskbar = false, Width = 300, Height = 200 };
            try
            {
                NativeFrame.Apply(window, titleBar: true);
                var handle = new WindowInteropHelper(window).EnsureHandle();
                NativeFrame.Place(handle, new FrameBox(40, 30, 520, 410), scale: 1);
                Assert.True(GetWindowRect(handle, out var rect));
                Assert.Equal((40, 30, 520, 410), (rect.Left, rect.Top, rect.Right - rect.Left, rect.Bottom - rect.Top));
                NativeFrame.Place(handle, new FrameBox(10, 20, 400, 300), scale: 1.5);
                Assert.True(GetWindowRect(handle, out rect));
                Assert.Equal((15, 30, 600, 450), (rect.Left, rect.Top, rect.Right - rect.Left, rect.Bottom - rect.Top));
                Assert.False(IsWindowVisible(handle));
                NativeFrame.Place(IntPtr.Zero, new FrameBox(0, 0, 1, 1), 1);
            }
            finally { window.Close(); }
        });

        var window2 = Repository.Read("src/EmberDeck/MainWindow.Window.cs").Replace("\r\n", "\n");
        var place = window2[window2.IndexOf("private void PlaceNormal()", StringComparison.Ordinal)..];
        place = place[..place.IndexOf("\n    }", StringComparison.Ordinal)];
        // On screen: the work area of its screen at its DPI, one placing call, no WPF Left/Top/Width/Height on that path.
        var onScreen = place[place.IndexOf("if (handle != IntPtr.Zero", StringComparison.Ordinal)..place.IndexOf("else", StringComparison.Ordinal)];
        Assert.Contains("System.Windows.Forms.Screen.FromHandle(handle).WorkingArea", onScreen, StringComparison.Ordinal);
        Assert.Contains("NativeFrame.Place(handle, bounds.Box, scale);", onScreen, StringComparison.Ordinal);
        foreach (var property in new[] { "Left =", "Top =", "Width =", "Height =" }) Assert.DoesNotContain(property, onScreen.Replace("MinWidth", "").Replace("MinHeight", ""), StringComparison.Ordinal);
        // Before the window exists: placed by hand (CenterScreen would centre it on the screen under the mouse, beyond the
        // work area of a small one), position before size.
        var byHand = place[place.IndexOf("else", StringComparison.Ordinal)..];
        Assert.True(byHand.IndexOf("WindowStartupLocation = WindowStartupLocation.Manual;", StringComparison.Ordinal) < byHand.IndexOf("Left = bounds.Box.Left;", StringComparison.Ordinal));
        Assert.True(byHand.IndexOf("Top = bounds.Box.Top;", StringComparison.Ordinal) < byHand.IndexOf("Width = bounds.Box.Width;", StringComparison.Ordinal));
        // An old minimum cannot hold the new size: it goes to 0 first and is set again at the end.
        Assert.True(place.IndexOf("MinWidth = 0; MinHeight = 0;", StringComparison.Ordinal) < place.IndexOf("NativeFrame.Place(", StringComparison.Ordinal));
        Assert.True(place.LastIndexOf("MinWidth = bounds.MinWidth; MinHeight = bounds.MinHeight;", StringComparison.Ordinal) > place.IndexOf("Width = bounds.Box.Width;", StringComparison.Ordinal));
        // The constructor sets the frame (and with a title bar this place) before App shows the window.
        var main = Repository.Read("src/EmberDeck/MainWindow.xaml.cs");
        Assert.True(main.IndexOf("UpdateFrame();", StringComparison.Ordinal) < main.IndexOf("Loaded += async (_, _) => await InitializeAsync();", StringComparison.Ordinal));
    }

    [Fact]
    public void The_close_button_hides_with_phones_and_tablets_and_closes_with_the_panel()
    {
        // Window mode: "devices" and "both" keep the server, so the close button (X, Alt+F4) hides; "panel" closes.
        Assert.Equal(CloseButton.Hide, WindowFrame.OnClose(RemoteUsage.Devices, titleBar: true));
        Assert.Equal(CloseButton.Hide, WindowFrame.OnClose(RemoteUsage.Both, titleBar: true));
        Assert.Equal(CloseButton.Close, WindowFrame.OnClose(RemoteUsage.Panel, titleBar: true));
        // Borderless full screen on the panel: Alt+F4 closes as before, whatever the usage.
        foreach (var usage in new[] { RemoteUsage.Panel, RemoteUsage.Both, RemoteUsage.Devices })
            Assert.Equal(CloseButton.Close, WindowFrame.OnClose(usage, titleBar: false));
        Assert.Equal(WindowFrame.ScClose, WindowFrame.SysCommand(new IntPtr(0xF063)));   // the low four bits are Windows' own
        Assert.Equal(WindowFrame.ScMinimize, WindowFrame.SysCommand(new IntPtr(0xF020)));

        // The window message hook decides on WM_SYSCOMMAND/SC_CLOSE only: the quit dialog (window.close), the tray's
        // "EmberDeck beenden", an update or uninstaller (WM_CLOSE) and signing out (WM_ENDSESSION) close as before.
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs").Replace("\r\n", "\n");
        var hook = window[window.IndexOf("private IntPtr SessionHook(", StringComparison.Ordinal)..];
        hook = hook[..hook.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("if (message == WindowFrame.WmSysCommand && SystemCommand(WindowFrame.SysCommand(wParam))) { handled = true; return IntPtr.Zero; }", hook, StringComparison.Ordinal);
        Assert.Contains("Dispatcher.BeginInvoke(() => { Close(); Application.Current.Shutdown(); });", hook, StringComparison.Ordinal);
        var command = window[window.IndexOf("private bool SystemCommand(int command)", StringComparison.Ordinal)..];
        command = command[..command.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("command == WindowFrame.ScClose && WindowFrame.OnClose(_usage, _titleBar) == CloseButton.Hide", command, StringComparison.Ordinal);
        Assert.Contains("private object CloseWindow() { Close(); return true; }", window, StringComparison.Ordinal);
        var main = Repository.Read("src/EmberDeck/MainWindow.xaml.cs");
        Assert.Contains("() => ReportFromTrayAsync().Forget(\"tray-report\"), () => Close(),", main, StringComparison.Ordinal);
        // Closing still saves first and gives the devices their bye.
        Assert.Contains("if (e.Cancel || !_closeFlush.Begin(!_closed && Browser.CoreWebView2 != null, out var wait)) return;", window, StringComparison.Ordinal);
        Assert.Contains("BeginRemoteStop(); // the devices get their bye while the interface saves", window, StringComparison.Ordinal);
        // Hiding by the close button hides the window (no taskbar button left), the server keeps running.
        var hide = window[window.IndexOf("private void HideByButton()", StringComparison.Ordinal)..];
        hide = hide[..hide.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("Hide();", hide, StringComparison.Ordinal);
        Assert.DoesNotContain("_remote.", hide, StringComparison.Ordinal);
        Assert.DoesNotContain("Close()", hide, StringComparison.Ordinal);
    }

    [Fact]
    public void The_notice_after_hiding_comes_only_once()
    {
        var folder = Path.Combine(Path.GetTempPath(), "emberdeck-tests", "once-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        try
        {
            var path = Path.Combine(folder, "tray-hint.txt");
            var notice = new OnceNotice(path);
            Assert.True(notice.Take());
            Assert.False(notice.Take());
            // Remembered across starts.
            Assert.False(new OnceNotice(path).Take());
            // A marker that cannot be written still keeps it to once in this run.
            var blocked = new OnceNotice(Path.Combine(folder, "missing-folder", "tray-hint.txt"));
            Assert.True(blocked.Take());
            Assert.False(blocked.Take());
        }
        finally { Directory.Delete(folder, recursive: true); }

        // The text, word for word, through the notification-area icon.
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs");
        Assert.Contains("Loc.T(\"EmberDeck läuft im Infobereich weiter. Beenden über das Symbol unten rechts.\",", window, StringComparison.Ordinal);
        Assert.Contains("_trayHint.Take()", window, StringComparison.Ordinal);
    }

    [Fact]
    public void A_normal_window_keeps_its_client_minimum_on_the_work_area()
    {
        // A large screen: client 1280 × 760 plus the frame, centred; the minimum is the client 800 × 480 plus the frame.
        var large = WindowFrame.Normal(new FrameBox(0, 0, 2560, 1400), frameWidth: 16, frameHeight: 39);
        Assert.Equal(new FrameBox((2560 - 1296) / 2.0, (1400 - 799) / 2.0, 1296, 799), large.Box);
        Assert.Equal((816d, 519d), (large.MinWidth, large.MinHeight));
        // A laptop work area (1366 × 728): never larger than the work area, inside it.
        var laptop = WindowFrame.Normal(new FrameBox(0, 0, 1366, 728), 16, 39);
        Assert.Equal(728, laptop.Box.Height);
        Assert.Equal(0, laptop.Box.Top);
        Assert.Equal(1296, laptop.Box.Width);
        // A bar panel's screen (1280 × 400) on the right of the main screen: even the minimum stays on it.
        var bar = WindowFrame.Normal(new FrameBox(1920, 0, 1280, 400), 16, 39);
        Assert.True(bar.Box.Left >= 1920 && bar.Box.Left + bar.Box.Width <= 3200 && bar.Box.Height <= 400);
        Assert.True(bar.MinHeight <= 400 && bar.MinWidth <= 1280);
    }

    /// <summary>The window through start, hidden start and the panel coming and going, step by step as MainWindow does
    /// it (constructor, Show/ShowHidden, InitializeAsync's RestoreDisplay, DisplayChanged, ShowDeck), with the shared
    /// decisions (WindowFrame.TitleBar, HiddenStart). Counts every moment a title bar would be seen on the way.</summary>
    private sealed class FrameModel(bool panelFullscreen)
    {
        private readonly HiddenStart _hidden = new();
        private bool _panelMissing;
        public bool TitleBar { get; private set; }
        public bool Visible { get; private set; }
        public bool OffScreen { get; private set; }
        public bool OnPanel { get; private set; }
        public bool TaskbarButton { get; private set; } = true;
        /// <summary>Moments a title bar was on screen (visible and not off-screen) while the panel was there.</summary>
        public int TitleBarShown { get; private set; }
        /// <summary>FocusGuard keeps the deck from taking the focus (WS_EX_NOACTIVATE): only the borderless panel.</summary>
        public bool Protected { get; private set; }
        /// <summary>The panel is really connected (what RestoreDisplay would find).</summary>
        private bool _panelPresent = true;

        private void UpdateFrame() { TitleBar = WindowFrame.TitleBar(panelFullscreen, _panelMissing); Protected = FocusGuard.ShouldProtect(!TitleBar, false); Seen(); }
        private void Seen()
        {
            if (!Visible || OffScreen) return;
            if (TitleBar && panelFullscreen && _panelPresent) TitleBarShown++;
        }
        public void Construct() => UpdateFrame();
        public void Show() { Visible = true; Seen(); }
        public void ShowHidden() { _hidden.Begin(); _panelMissing = panelFullscreen; _panelPresent = !panelFullscreen; UpdateFrame(); TaskbarButton = false; OffScreen = true; Visible = true; }
        /// <summary>Moments the deck was revealed beside its panel while the panel was there (a stop on the main screen).</summary>
        public int ShownOffPanel { get; private set; }
        /// <summary>A hidden start that ends by being shown takes the middle of the main screen (TakeNormalPlace).</summary>
        private void Reveal()
        {
            if (_hidden.EndByShow()) { TaskbarButton = true; OffScreen = false; OnPanel = false; }
            Visible = true; Seen();
            if (panelFullscreen && _panelPresent && !OnPanel) ShownOffPanel++;
        }
        private void ApplyDisplay(bool fullscreen) { TitleBar = WindowFrame.TitleBar(fullscreen, false); Protected = FocusGuard.ShouldProtect(fullscreen, false); OnPanel = fullscreen; if (fullscreen) OffScreen = false; Seen(); }
        public void RestoreDisplay(bool panelThere)
        {
            _panelPresent = panelThere;
            if (!panelFullscreen) return;
            if (!panelThere) { if (!_panelMissing) { _panelMissing = true; Visible = false; OnPanel = false; UpdateFrame(); } return; }
            var back = _panelMissing;
            if (back) { _panelMissing = false; UpdateFrame(); if (_hidden.EndByShow()) TaskbarButton = true; }
            ApplyDisplay(true);
            if (back) Reveal();
        }
        /// <summary>InitializeAsync: the hidden start hides (unless shown), then RestoreDisplay.</summary>
        public void Start(bool panelThere) => RestoreDisplay(panelThere);
        public void BrowserRuns() { if (_hidden.EndByBrowser()) { Visible = false; OffScreen = false; TaskbarButton = true; } }
        /// <summary>Notification-area icon, hotkey, a second start: as MainWindow.ShowDeck (a missing panel is looked for
        /// before the reveal).</summary>
        public void ShowDeck(bool panelThere) { _panelPresent = panelThere; if (_panelMissing) RestoreDisplay(panelThere); Reveal(); RestoreDisplay(panelThere); }
    }

    private const int GwlStyle = -16;
    private const long WsCaption = 0x00C00000, WsSysMenu = 0x00080000, WsThickFrame = 0x00040000, WsMinimizeBox = 0x00020000, WsMaximizeBox = 0x00010000;
    private static long Style(IntPtr handle) => GetWindowLongPtr(handle, GwlStyle).ToInt64();
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern IntPtr GetWindowLongPtr(IntPtr window, int index);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool IsWindowVisible(IntPtr window);
    [StructLayout(LayoutKind.Sequential)] private struct Rect32 { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetClientRect(IntPtr window, out Rect32 rect);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetWindowRect(IntPtr window, out Rect32 rect);

    private static void RunSta(Action body)
    {
        Exception? failure = null;
        var thread = new Thread(() => { try { body(); } catch (Exception ex) { failure = ex; } });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        if (failure != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(failure).Throw();
    }
}
