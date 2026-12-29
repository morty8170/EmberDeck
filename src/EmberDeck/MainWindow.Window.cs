using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Report;
using Microsoft.Win32;

namespace EmberDeck;

// Window behaviour: window messages, the panel (full screen, taskbar, placement), hiding and showing, closing,
// display changes and standby.
public partial class MainWindow
{
    private IntPtr SessionHook(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        const int QueryEndSession = 0x0011, EndSession = 0x0016, DpiChanged = 0x02E0, DisplayChange = 0x007E;
        // Windows signs out, restarts or an installer closes apps: the window is closed right after WM_ENDSESSION, with
        // no time to wait. The run marker goes first (Windows may end the process before the close is done; it would
        // count as an unexpected end), then the interface saves what it still holds back (see CloseFlush).
        if (message == QueryEndSession) { RunMarker.SessionEnding(); handled = true; Dispatcher.BeginInvoke(() => Emit("flush", null)); return new IntPtr(1); }
        // New scaling or resolution: check the full-screen bounds right away (after WPF has handled the message), not
        // only with the next update.
        if (message is DpiChanged or DisplayChange) Dispatcher.BeginInvoke(DispatcherPriority.Background, () => KeepOnPanel());
        if (message == DisplayPower.WmPowerBroadcast && DisplayPower.Read(wParam, lParam) is { } screensOn)
        {
            if (_displayOff == screensOn) Breadcrumbs.Add("display", "screens", screensOn ? "on" : "off");
            _displayOff = !screensOn;
            _captureWorld.Lights(screensOn);
            Dispatcher.BeginInvoke(UpdateDeckVisibility);
        }
        if (message == HotkeyService.WmHotkey && _hotkeys.CaptureAction(wParam) is { } press)
        {
            handled = true;
            // Here and now: a clip ends at this moment.
            (press == HotkeyService.CapturePress.Shot ? _capture.ShotAsync(null, Services.Capture.CaptureOrigin.Key) : _capture.ClipAsync(null, Services.Capture.CaptureOrigin.Key)).Forget("capture");
            return IntPtr.Zero;
        }
        if (message == HotkeyService.WmHotkey && _hotkeys.Action(wParam) is { } action) { handled = true; Emit("hotkey", new { action }); return IntPtr.Zero; }
        if (message == WindowFrame.WmSysCommand && SystemCommand(WindowFrame.SysCommand(wParam))) { handled = true; return IntPtr.Zero; }
        // A forced end sends WM_ENDSESSION without the query; false means another program cancelled it.
        if (message == EndSession && wParam == IntPtr.Zero) RunMarker.SessionContinues();
        if (message == EndSession && wParam != IntPtr.Zero)
        {
            RunMarker.SessionEnded();
            handled = true;
            Dispatcher.BeginInvoke(() => { Close(); Application.Current.Shutdown(); });
        }
        return IntPtr.Zero;
    }
    private FocusGuard? _focus;
    /// <summary>A brightness chosen by hand (settings slider) wins: a view without its own brightness does not give the
    /// earlier one back afterwards (ViewBrightness).</summary>
    private async Task<uint?> SetBrightnessByHandAsync(string id, uint value)
    {
        Breadcrumbs.Add("display", "brightness", value.ToString(System.Globalization.CultureInfo.InvariantCulture));
        await _viewBrightness.ForgetAsync(id);
        return await MonitorService.BrightnessChanges.SetAsync(id, value);
    }
    /// <summary>EmberDeck quits: a view's own brightness (for example a dark Standby) does not outlast it. Waits at most
    /// 3 s for slow DDC/CI monitors; what is not given back by then waits on disk for the next start.</summary>
    private void RestoreViewBrightness()
    {
        try { if (!_viewBrightness.RestoreAllAsync().Wait(TimeSpan.FromSeconds(3))) Log.Warn("view-brightness", new TimeoutException()); }
        catch (AggregateException ex) { Log.Error("view-brightness", ex.GetBaseException()); }
    }
    /// <summary>Full screen on the chosen panel (borderless), or a normal window with the Windows title bar. With phones
    /// and tablets only ("devices") there is no panel: the window stays normal whatever is asked (the setting is kept for
    /// "panel" and "both").</summary>
    private object ApplyDisplay(JsonNode args)
    {
        var fullscreen = UsageMode.PanelFullscreen(_usage, Arg.Flag(args, "fullscreen"));
        // The screen first: one that is not connected changes nothing (the interface says so).
        var panel = fullscreen ? MonitorService.Find(Arg.Str(args, "id")) : null;
        _oled.Stop();
        // The frame before the placing: a borderless window covers the panel exactly (MonitorService.Fits).
        SetFrame(WindowFrame.TitleBar(fullscreen, panelMissing: false));
        _focus?.SetPanel(fullscreen);
        if (panel != null) MonitorService.Place(this, panel);
        else { WindowState = WindowState.Normal; PlaceNormal(); }
        return true;
    }
    /// <summary>The window has the Windows title bar (window mode) or none (full screen on the panel); R32. The XAML starts
    /// borderless; the constructor sets the frame before the window is first shown, so a panel deck never shows a title
    /// bar on its way to the panel.</summary>
    private bool _titleBar;
    /// <summary>The frame for the window as it is now: borderless only in full screen on a panel that is there. A new
    /// title bar brings the normal size and place with it. A window with a title bar takes the focus like any window
    /// (clicks, Alt+Space, Alt+F4, Win+arrow keys reach it); only the borderless panel keeps it from taking the focus
    /// (FocusGuard).</summary>
    private void UpdateFrame()
    {
        if (SetFrame(WindowFrame.TitleBar(PanelFullscreen, _panelMissing)) && _titleBar) PlaceNormal();
        _focus?.SetPanel(!_titleBar);
        UpdateCursorGuard();
    }
    /// <summary>Sets the frame; true when it changed. The interface learns it ("titleBar": no drag strip under a title bar).</summary>
    private bool SetFrame(bool titleBar)
    {
        NativeFrame.Apply(this, titleBar);
        if (titleBar == _titleBar) return false;
        _titleBar = titleBar;
        if (titleBar) NativeFrame.Dark(new WindowInteropHelper(this).Handle);
        Patch(new JsonObject { ["titleBar"] = titleBar });
        return true;
    }
    /// <summary>The normal window: client 1280 × 760 (at least 800 × 480) inside the title bar, on the work area of its
    /// screen and centred on it. On screen in one SetWindowPos, in physical pixels at that screen's DPI: separate moves and
    /// resizes could cross onto a screen with other scaling, and WPF would then rescale the size (WM_DPICHANGED). Before
    /// the window exists in WPF units and placed by hand, position before size (CenterScreen would centre it on the
    /// screen under the mouse, beyond the work area of a small one). During a hidden start only the size: the window stays
    /// outside every screen until TakeNormalPlace. The minimum goes to 0 first, so an old one cannot hold the new size.</summary>
    private void PlaceNormal()
    {
        var handle = new WindowInteropHelper(this).Handle;
        var dpi = NativeFrame.Dpi(handle);
        var (frameWidth, frameHeight) = NativeFrame.Thickness(dpi);
        MinWidth = 0; MinHeight = 0;
        NormalBounds bounds;
        if (handle != IntPtr.Zero && !_hiddenStart.Active && WindowState == WindowState.Normal)
        {
            var scale = dpi / 96.0;
            var area = System.Windows.Forms.Screen.FromHandle(handle).WorkingArea;
            bounds = WindowFrame.Normal(new FrameBox(area.Left / scale, area.Top / scale, area.Width / scale, area.Height / scale), frameWidth, frameHeight);
            NativeFrame.Place(handle, bounds.Box, scale);
        }
        else
        {
            bounds = WindowFrame.Normal(WorkArea(), frameWidth, frameHeight);
            if (!_hiddenStart.Active) { WindowStartupLocation = WindowStartupLocation.Manual; Left = bounds.Box.Left; Top = bounds.Box.Top; }
            Width = bounds.Box.Width; Height = bounds.Box.Height;
        }
        MinWidth = bounds.MinWidth; MinHeight = bounds.MinHeight;
    }
    /// <summary>The work area (screen without taskbar) of the screen the window is on, in its device-independent pixels;
    /// the main screen's before the window exists.</summary>
    private FrameBox WorkArea()
    {
        var handle = new WindowInteropHelper(this).Handle;
        if (handle == IntPtr.Zero) { var main = SystemParameters.WorkArea; return new FrameBox(main.Left, main.Top, main.Width, main.Height); }
        var area = System.Windows.Forms.Screen.FromHandle(handle).WorkingArea;
        var dpi = System.Windows.Media.VisualTreeHelper.GetDpi(this);
        return new FrameBox(area.Left / dpi.DpiScaleX, area.Top / dpi.DpiScaleY, area.Width / dpi.DpiScaleX, area.Height / dpi.DpiScaleY);
    }
    /// <summary>The title bar's buttons where EmberDeck lives in the notification area (R32): the close button (X, Alt+F4,
    /// the system menu, the taskbar's "Close window") only hides the window while phones and tablets keep the server
    /// running ("devices", "both"); minimise hides it when there is no taskbar button to come back from (a minimised
    /// window would shrink to a small bar above the taskbar). True: handled here. Every other close (the quit dialog,
    /// the tray's "EmberDeck beenden", an update or uninstaller, signing out) is a WM_CLOSE and closes as before.</summary>
    private bool SystemCommand(int command)
    {
        var hide = command == WindowFrame.ScClose && WindowFrame.OnClose(_usage, _titleBar) == CloseButton.Hide
            || command == WindowFrame.ScMinimize && _titleBar && !TaskbarButton;
        if (hide) Dispatcher.BeginInvoke(HideByButton);
        return hide;
    }
    private readonly OnceNotice _trayHint = new(AppPaths.FilePath("tray-hint.txt"));
    /// <summary>Hidden by the close or minimise button: the server keeps running; the first time ever a Windows
    /// notification says where EmberDeck went (clicking it shows the deck again).</summary>
    private void HideByButton()
    {
        if (_closed) return;
        Hide();
        if (_tray == null || !_trayHint.Take()) return;
        _tray.Notify("EmberDeck", Loc.T("EmberDeck läuft im Infobereich weiter. Beenden über das Symbol unten rechts.",
            "EmberDeck keeps running in the notification area. Quit it from the icon at the bottom right."), () => ShowDeck(true));
    }
    /// <summary>The window goes full screen on the panel: the saved setting, unless EmberDeck runs for phones and tablets
    /// only (UsageMode).</summary>
    private bool PanelFullscreen => UsageMode.PanelFullscreen(_usage, _profile?["settings"]?["fullscreen"]?.GetValue<bool>() == true);
    private bool _panelMissing;
    /// <summary>
    /// Puts the window back on the configured panel. If the panel is gone (unplugged, switched off), the
    /// window is minimised instead of landing on the main monitor, and comes back once the panel is there.
    /// </summary>
    private void RestoreDisplay()
    {
        try
        {
            var settings = _profile?["settings"];
            if (!PanelFullscreen) { ApplyTaskbar(); return; }
            var id = settings?["displayId"]?.GetValue<string>() ?? "";
            if (MonitorService.Resolve(id, MonitorService.Read()) is not { } panel)
            {
                // Hidden first, then the title bar: shown again from the notice, it is a normal window (R32).
                if (!_panelMissing) { _panelMissing = true; Breadcrumbs.Add("display", "panel", "missing"); HideDeck(); UpdateFrame(); NoticeMissingPanel(); }
                return;
            }
            // Borderless again and placed on the panel before it is shown: no title bar and no stop on the main screen on
            // the way back. A hidden start ends here without its place in the middle of the main screen.
            var back = _panelMissing;
            if (back) { _panelMissing = false; Breadcrumbs.Add("display", "panel", "back"); UpdateFrame(); if (_hiddenStart.EndByShow()) ShowInTaskbar = TaskbarButton; }
            NoticeMovedPanel(id, panel);
            ApplyDisplay(JsonOptions.Node(new { id, fullscreen = true }));
            if (back) { ShowActivated = false; Reveal(); }
            ApplyTaskbar();
        }
        catch (Exception ex) { Log.Error("display-restore", ex); }
    }
    /// <summary>
    /// In full screen the deck covers exactly its panel. Windows can change the window behind EmberDeck's back: a new
    /// scaling, resolution or orientation of a monitor (WPF then resizes the window by the scaling ratio), a monitor
    /// that is reconnected. Checked right after such a change (window messages) and with every update as a safety net,
    /// so the deck never sticks out of the screen (seen on a portrait 1080 × 1920 panel at 125 %). If Windows does not
    /// accept the bounds, EmberDeck stops trying for this monitor layout instead of fighting Windows every two seconds,
    /// and tries again once the monitors change.
    /// </summary>
    private void KeepOnPanel(MonitorInfo[]? monitors = null)
    {
        try
        {
            // The embedded browser creates its child windows late and anew after a restart: keep their focus style.
            _focus?.Apply();
            var settings = _profile?["settings"];
            if (_closed || _panelMissing || !IsVisible || WindowState == WindowState.Minimized || !PanelFullscreen) return;
            var id = settings?["displayId"]?.GetValue<string>();
            monitors ??= MonitorService.Read();
            if (MonitorService.Resolve(id, monitors) is not { } panel) return;
            var handle = new WindowInteropHelper(this).Handle;
            if (handle == IntPtr.Zero) return;
            if (MonitorService.Fits(handle, panel)) { _placeGaveUpFor = null; return; }
            var layout = MonitorService.Layout(monitors);
            if (_placeGaveUpFor == layout) return;
            MonitorService.Place(this, panel);
            if (!MonitorService.Fits(handle, panel))
            {
                _placeGaveUpFor = layout;
                Log.Error("display-keep", new InvalidOperationException("Windows nimmt die Vollbildgröße des Panels nicht an."));
            }
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception) { Log.Error("display-keep", ex); }
    }
    /// <summary>The monitor layout for which placing the window failed (see <see cref="KeepOnPanel"/>).</summary>
    private string? _placeGaveUpFor;
    /// <summary>No Windows taskbar on the panel (setting "Taskleiste auf dem Panel ausblenden", default on); with phones
    /// and tablets only there is no panel, so the taskbar stays.</summary>
    private void ApplyTaskbar()
    {
        var settings = _profile?["settings"];
        var fullscreen = settings?["fullscreen"]?.GetValue<bool>() == true;
        var plan = UsageMode.Window(_usage, fullscreen, fullscreen && settings?["hideTaskbar"]?.GetValue<bool>() != false, _panelMissing);
        TaskbarService.Apply(new WindowInteropHelper(this).Handle, plan.HideTaskbar);
    }
    /// <summary>The configured panel, read fresh (null without full screen or when it is not connected).</summary>
    private MonitorInfo? ConfiguredPanel() =>
        PanelFullscreen ? MonitorService.Resolve(_profile?["settings"]?["displayId"]?.GetValue<string>(), MonitorService.Read()) : null;
    /// <summary>The panel this deck is full screen on right now (DeckScope.OnPanel: borderless, shown, on the panel's
    /// monitor; monitors read fresh), or null: during the start, in window mode, while the panel is missing.</summary>
    private MonitorInfo? PanelShown()
    {
        if (!PanelFullscreen || _panelMissing || _titleBar || !IsVisible) return null;
        var panel = ConfiguredPanel();
        var handle = new WindowInteropHelper(this).Handle;
        var screen = handle == IntPtr.Zero ? null : Try("screen", () => System.Windows.Forms.Screen.FromHandle(handle).DeviceName, null);
        return panel != null && DeckScope.OnPanel(PanelFullscreen, _panelMissing, _titleBar, IsVisible, screen, panel.DeviceName) ? panel : null;
    }
    private readonly PanelBrightnessWish _brightnessWish = new();
    /// <summary>"display.viewBrightness": the view's own value only on the panel the deck is on; a wish for the panel made
    /// before it got there waits (PanelBrightnessWish) and is set by <see cref="ApplyHeldBrightness"/>.</summary>
    private Task<uint?> ViewBrightnessAsync(string id, uint? value) =>
        _viewBrightness.ApplyAsync(id, _brightnessWish.Admit(PanelShown()?.Id, ConfiguredPanel()?.Id, id, value));
    /// <summary>A kept brightness wish, once the deck is on its panel (every 2 s with the placement check).</summary>
    private void ApplyHeldBrightness()
    {
        if (!_brightnessWish.Pending || _brightnessWish.Due(PanelShown()?.Id) is not { } due) return;
        _viewBrightness.ApplyAsync(due.Id, due.Value).Forget("view-brightness");
    }
    /// <summary>The touch cursor guard only for the deck full screen on its panel (DeckScope.CursorGuard): borderless
    /// means on the panel (the frame follows the placing).</summary>
    private void UpdateCursorGuard() => _cursorGuard.Enabled = DeckScope.CursorGuard(ProfileStore.KeepCursor(_profile), PanelFullscreen && !_panelMissing && !_titleBar);
    /// <summary>OLED protection: never from a panel deck that is not on its panel yet, never over another EmberDeck's
    /// full-screen deck (DeckScope.OledRefusal).</summary>
    private async Task<object> ToggleOledAsync(JsonNode args)
    {
        if (!_oled.Active)
        {
            // An unknown monitor ends here with the usual message ("not connected"), before any other check.
            var target = MonitorService.Find(Arg.Str(args, "id"));
            if (DeckScope.OledRefusal(PanelFullscreen, PanelShown() != null, DeckScope.OtherDeckOn(target)) is { } refusal) throw new InvalidOperationException(refusal);
        }
        return await ToggleOledNowAsync(args);
    }
    private async Task<object> ToggleOledNowAsync(JsonNode args) { if (_oled.Active) _oled.Stop(); else await _oled.StartAsync(Arg.Str(args, "id"), new WindowInteropHelper(this).Handle, Arg.UInt(args, "key", 0x4F), Arg.Flag(args, "exitOnInput")); return _oled.Active; }
    private object Minimize() { HideDeck(); return true; }
    /// <summary>The tray flyout takes focus itself, so IsActive cannot tell if the deck is behind another app.
    /// A deliberate tray click raises a covered desktop window. A full-screen panel keeps the game's focus.</summary>
    private void ToggleFromTray()
    {
        if (_closed) return;
        var hidden = DeckHidden;
        var panel = PanelFullscreen && !_panelMissing;
        var covered = !hidden && !panel && WindowCover.Covered(new WindowInteropHelper(this).Handle);
        if (TrayService.ShouldReveal(hidden, covered))
        {
            ShowDeck(!panel);
            if (!panel) WindowCover.ActivateDialog(new WindowInteropHelper(this).Handle);
        }
        else HideDeck();
    }

    /// <summary>Hotkey: hide EmberDeck or bring it back without stealing focus from a game.</summary>
    private object ToggleWindow() { if (DeckHidden) ShowDeck(false); else HideDeck(); return true; }
    /// <summary>Setting "Auch in der Taskleiste anzeigen" (default off): EmberDeck lives in the notification area.</summary>
    private bool TaskbarButton => _profile?["settings"]?["taskbarButton"]?.GetValue<bool>() == true;
    /// <summary>Not to be seen: hidden, minimised, or still in a hidden start (shown, but outside every screen).</summary>
    private bool DeckHidden => !IsVisible || WindowState == WindowState.Minimized || _hiddenStart.Active;
    /// <summary>Without a taskbar button a minimised window would shrink to a small bar above the taskbar, so it is
    /// hidden instead; the notification-area icon, the hotkey or starting EmberDeck again bring it back.</summary>
    private void HideDeck() { if (TaskbarButton) WindowState = WindowState.Minimized; else Hide(); }
    /// <summary>Shows the deck. During a hidden start (window outside every screen) that ends the hidden start: the window
    /// takes its normal place and its taskbar button (RestoreDisplay then puts it onto its panel), and the hide planned for
    /// when the browser runs is off.</summary>
    private void Reveal()
    {
        if (_hiddenStart.EndByShow()) TakeNormalPlace();
        if (!IsVisible) Show();
        if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
    }
    private bool _started, _displayOff, _deckWasHidden, _pacedHidden;
    private IntPtr _displayPower;
    /// <summary>Hidden deck (notification area, minimised) or screens Windows turned off: the update runs every 10 s and
    /// the page is told it is hidden (the embedded browser reports document.hidden), so its timers, demand readers, ping
    /// and decoration rest. Showing it again makes it visible and updates at once. On battery the update runs every 5 s.
    /// A phone or tablet that shows the dashboard keeps the 2-second update (E14) while the page on the PC rests.</summary>
    private void UpdateDeckVisibility()
    {
        if (_closed || !_started) return;
        var hidden = DeckHidden || _displayOff;
        var battery = OnBattery();
        _captureWorld.Battery(battery); TellCaptureDeck();
        var remoteVisible = _remoteHub.AnyVisible;
        var interval = HostSchedule.Decide(hidden, battery, remoteVisible);
        var resting = HostSchedule.Resting(hidden, remoteVisible);
        if (_timer.Interval != interval)
        {
            _timer.Interval = interval;
            if (Log.Verbose) Log.Debug("view", $"pace={HostSchedule.Pace(resting, battery)} hidden={DeckHidden} screensOff={_displayOff} remote={remoteVisible}");
        }
        var visibility = hidden ? Visibility.Hidden : Visibility.Visible;
        if (Browser.Visibility != visibility) Browser.Visibility = visibility;
        if (_deckWasHidden != hidden) Breadcrumbs.Add("view", "deck", hidden ? "hidden" : "shown");
        if ((_deckWasHidden && !hidden) || (_pacedHidden && !resting)) PollAsync().Forget("poll");
        _deckWasHidden = hidden;
        _pacedHidden = resting;
    }
    private static bool OnBattery()
    {
        try { return System.Windows.Forms.SystemInformation.PowerStatus.PowerLineStatus == System.Windows.Forms.PowerLineStatus.Offline; }
        // Windows cannot tell the power state: treated as mains power (the normal 2-second pace), checked again next time.
        catch (System.ComponentModel.Win32Exception) { return false; }
    }
    /// <summary>The panel stays free: Explorer re-creates its taskbars after a restart or display change, and Windows can
    /// change the window's bounds (see <see cref="KeepOnPanel"/>). Every 2 s, independent of the update's pace.</summary>
    private void KeepPlaced()
    {
        if (_closed) return;
        Try("taskbar", ApplyTaskbar);
        // A failed monitor read keeps the last list and does not move the window (an empty list would hide it).
        var calm = _hdr.Calm;
        var monitors = Try("monitors", () => MonitorService.Read(), null);
        if (monitors != null) { _lastMonitors = monitors; _captureWorld.Screens(monitors); _hdrDesk.Seen(monitors, DeckScreenId(), calm, _hdr.Calm); KeepOnPanel(monitors); TellCaptureDeck(); TellCaptureGame(); }
        Try("view-brightness", ApplyHeldBrightness);
    }
    /// <summary>Shows the deck (notification-area icon, hotkey, a second start, a notice). A panel that counted as missing
    /// is looked for first: if it is back (before DisplayChanged said so), the deck goes onto it borderless instead of
    /// showing its title bar for a moment.</summary>
    public void ShowDeck(bool activate)
    {
        ShowActivated = activate; if (_panelMissing) RestoreDisplay(); Reveal(); RestoreDisplay();
        if (activate) Activate();
    }
    /// <summary>The first Show of a normal start (DeckScope.Start): a deck for a connected panel is placed on it before it
    /// is shown, so no empty window appears on the main monitor while the embedded browser starts (also after an update).
    /// A deck whose panel is missing is shown outside every screen; the start then hides it with the notice
    /// (RestoreDisplay). A normal window shows as before.</summary>
    public void ShowPlaced()
    {
        var id = _profile?["settings"]?["displayId"]?.GetValue<string>();
        var panel = PanelFullscreen ? MonitorService.Resolve(id, MonitorService.Read()) : null;
        switch (DeckScope.Start(PanelFullscreen, panel != null))
        {
            case StartPlace.Panel:
                WindowStartupLocation = WindowStartupLocation.Manual;
                MonitorService.Place(this, panel!);
                break;
            case StartPlace.Outside:
                ShowActivated = false;
                WindowStartupLocation = WindowStartupLocation.Manual;
                Left = SystemParameters.VirtualScreenLeft - Width - 100; Top = SystemParameters.VirtualScreenTop - Height - 100;
                break;
        }
        Show();
    }
    private readonly HiddenStart _hiddenStart = new();
    /// <summary>Autostart for phones and tablets ("Mit Windows starten (unsichtbar im Infobereich)"): the window is created
    /// and loaded like any other (interface, updates, server) without appearing – outside every screen, without
    /// activation or taskbar button – and hides as soon as its embedded browser runs, unless it was shown in between
    /// (<see cref="Reveal"/>). The notification-area icon, the hotkey or starting EmberDeck again show it.</summary>
    public void ShowHidden()
    {
        _hiddenStart.Begin();
        // "both" without its panel: no notice at every sign-in, and the panel counts as missing, so the first
        // RestoreDisplay that finds it (at once or after a display change) takes the way back and shows the deck there.
        _missingPanelNoticed = true;
        _panelMissing = PanelFullscreen;
        // The frame while still hidden: a title bar if it is shown before its panel appears, none once it goes there.
        UpdateFrame();
        ShowActivated = false; ShowInTaskbar = false;
        WindowStartupLocation = WindowStartupLocation.Manual;
        Left = SystemParameters.VirtualScreenLeft - Width - 100; Top = SystemParameters.VirtualScreenTop - Height - 100;
        Show();
    }
    /// <summary>After <see cref="ShowHidden"/>, once the embedded browser runs (InitializeAsync): hide, then take the
    /// normal place for when it is shown. Nothing when the deck was shown in between (the hidden start is over).</summary>
    private void HideAfterHiddenStart()
    {
        if (!_hiddenStart.EndByBrowser()) return;
        Hide();
        TakeNormalPlace();
    }
    /// <summary>The end of a hidden start: the taskbar button as set, the window in the middle of the main screen (a panel
    /// deck is then placed full screen by RestoreDisplay).</summary>
    private void TakeNormalPlace()
    {
        ShowInTaskbar = TaskbarButton;
        var area = SystemParameters.WorkArea;
        Left = area.Left + Math.Max(0, (area.Width - Width) / 2); Top = area.Top + Math.Max(0, (area.Height - Height) / 2);
    }
    private EventWaitHandle? _showSignal;
    private RegisteredWaitHandle? _showWait;
    /// <summary>Starting EmberDeck while it already runs (Start menu, desktop) brings the running deck back.</summary>
    public void ListenForShow(string name)
    {
        _showSignal = new EventWaitHandle(false, EventResetMode.AutoReset, name, out var created);
        if (!created) { _showSignal.Dispose(); _showSignal = null; return; }
        _showWait = ThreadPool.RegisterWaitForSingleObject(_showSignal, (_, _) => Dispatcher.BeginInvoke(() => { if (!_closed) ShowDeck(true); }), null, Timeout.Infinite, false);
    }
    private object DragWindow()
    {
        // DragMove needs the left mouse button still down; a short tap or an ended touch reaches the host after release.
        try { DragMove(); }
        catch (InvalidOperationException) { /* expected (button already up): the window stays where it is, nothing to report */ }
        return true;
    }
    private object CloseWindow() { Close(); return true; }
    /// <summary>Every close (quit button, tray icon, update or uninstaller, Alt+F4) first lets the interface save what it
    /// still holds back: this close is cancelled, "flush" goes out, and the window closes on the answer
    /// ("profile.flushed") or after 1.5 s (CloseFlush). Application.Shutdown (Windows signing out) ignores the cancel.</summary>
    protected override void OnClosing(System.ComponentModel.CancelEventArgs e)
    {
        base.OnClosing(e);
        if (e.Cancel || !_closeFlush.Begin(!_closed && Browser.CoreWebView2 != null, out var wait)) return;
        e.Cancel = true;
        BeginRemoteStop(); // the devices get their bye while the interface saves
        if (wait == null) return;
        Emit("flush", null);
        CloseAfterAsync(wait).Forget("close-flush");
    }
    private async Task CloseAfterAsync(Task wait) { await wait; await RemoteStoppedAsync(); await CaptureStoppedAsync(); if (!_closed) Close(); }
    private object Flushed() { _closeFlush.Answered(); return true; }
    // ---------- Windows compatibility: display changes, standby and the panel monitor ----------
    private void DisplayChanged(object? sender, EventArgs e) => Dispatcher.BeginInvoke(() =>
    {
        var monitors = MonitorService.Read();
        // Nothing moved (HDR of a screen, its colours or refresh rate): OLED protection on another screen stays on.
        if (_oled.Outlasts(monitors)) KeepOnPanel(monitors);
        else { _oled.Stop(); RestoreDisplay(); }
        _cursorGuard.Reinstall();
        // A monitor plugged in or removed (or a new resolution): how many there are now.
        Breadcrumbs.Add("display", "monitors", monitors.Length.ToString(System.Globalization.CultureInfo.InvariantCulture));
        Emit("monitors", monitors);
        _captureWorld.Screens(monitors); TellCaptureDeck();
    });
    private void PowerChanged(object sender, PowerModeChangedEventArgs e)
    {
        Breadcrumbs.Add("power", e.Mode switch { PowerModes.Suspend => "suspend", PowerModes.Resume => "resume", _ => "status" }, e.Mode == PowerModes.StatusChange ? (OnBattery() ? "battery" : "mains") : null);
        if (e.Mode == PowerModes.Suspend) _captureWorld.Sleep(); else if (e.Mode == PowerModes.Resume) _captureWorld.Awake();
        // A tap on HDR that still waits for its turn must not switch a screen after the sleep.
        if (e.Mode == PowerModes.Suspend) _hdr.DropWaiting();
        if (e.Mode == PowerModes.Resume) Dispatcher.BeginInvoke(() => _ = ResumeAsync());
        // Charger plugged in or pulled: the update's pace follows (5 s on battery).
        else if (e.Mode == PowerModes.StatusChange) Dispatcher.BeginInvoke(UpdateDeckVisibility);
    }
    /// <summary>Back from standby or hibernation: everything that may not have survived is checked in one place. The
    /// window goes back onto its panel, the agents reconnect, a failed update check is tried again soon, the cursor
    /// guard's mouse hook is set again (Windows may have dropped it), a frame-rate measurement that ended is started
    /// again, and the interface must answer within five seconds, otherwise it is reloaded (or replaced when its browser
    /// process is gone).</summary>
    private async Task ResumeAsync()
    {
        if (_closed) return;
        _batteries.Wake();
        RestoreDisplay(); if (AgentsWanted()) ConnectAgentsAsync().Forget("agents-connect"); _updates.Resumed();
        _cursorGuard.Reinstall();
        try { if (_fps.Revive()) Log.Error("resume-fps", new InvalidOperationException("FPS-Messung nach dem Standby neu gestartet.")); }
        catch (Exception ex) { Log.Error("resume-fps", ex); }
        if (Browser.CoreWebView2 is not { } core || _recovering) return;
        try { await core.ExecuteScriptAsync("1").WaitAsync(TimeSpan.FromSeconds(5)); }
        catch (TimeoutException ex) { Log.Error("resume-webview", ex); await RecoverWebViewAsync(browserGone: false); }
        catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or InvalidOperationException or ObjectDisposedException) { Log.Error("resume-webview", ex); await RecoverWebViewAsync(browserGone: true); }
    }
    private bool _missingPanelNoticed;
    /// <summary>Started by hand while the saved panel is missing: the deck hides in the notification area, and a Windows
    /// notification says why, once per run (clicking it shows the deck here, where another screen can be chosen).
    /// The autostart with "panel" stays closed without its panel and never gets here; a hidden start for phones and
    /// tablets ("both") does not show it either.</summary>
    private void NoticeMissingPanel()
    {
        if (_missingPanelNoticed || _tray == null) return;
        _missingPanelNoticed = true;
        _tray.Notify(Loc.T("Panel nicht gefunden", "Panel not found"),
            Loc.T("Der eingestellte Bildschirm ist nicht angeschlossen. EmberDeck wartet im Infobereich und erscheint, sobald er wieder da ist. Klicken, um EmberDeck hier anzuzeigen und einen anderen Bildschirm zu wählen.",
                "The chosen screen is not connected. EmberDeck waits in the notification area and appears once it is back. Click to show EmberDeck here and choose another screen."),
            () => ShowDeck(true));
    }
    private string? _movedPanelNoticed;
    /// <summary>The saved panel was found under another device path (other port or graphics card): say so once.</summary>
    private void NoticeMovedPanel(string savedId, MonitorInfo panel)
    {
        if (panel.Id == savedId || _movedPanelNoticed == panel.Id) return;
        _movedPanelNoticed = panel.Id;
        _notifications.Add("display-moved:" + DateTimeOffset.UtcNow.ToUnixTimeSeconds(), "Windows", "Panel wiedergefunden",
            "Das Panel hängt jetzt an einem anderen Anschluss oder einer anderen Grafikkarte. EmberDeck hat es am Modell erkannt und zeigt das Dashboard wieder dort.", "normal");
    }
}
