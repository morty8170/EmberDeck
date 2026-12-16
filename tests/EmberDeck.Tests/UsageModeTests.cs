using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The usage (panel, devices, both, E14): window, taskbar, update pace, autostart and the notification area.
/// "panel" keeps exactly the behaviour from before the phone and tablet display.</summary>
public sealed class UsageModeTests
{
    [Fact]
    public void Remote_visible_keeps_2s_pace()
    {
        // A phone or tablet that shows the dashboard keeps the 2-second update while the deck is hidden or the screens
        // are off; on battery the shown pace is 5 s as for the deck.
        Assert.Equal(TimeSpan.FromSeconds(2), HostSchedule.PollInterval(HostSchedule.Resting(deckHidden: true, remoteVisible: true), onBattery: false));
        Assert.Equal(TimeSpan.FromSeconds(5), HostSchedule.PollInterval(HostSchedule.Resting(true, true), onBattery: true));
        Assert.Equal(TimeSpan.FromSeconds(10), HostSchedule.PollInterval(HostSchedule.Resting(true, false), onBattery: false));
        Assert.Equal(TimeSpan.FromSeconds(2), HostSchedule.PollInterval(HostSchedule.Resting(false, false), onBattery: false));
        Assert.Equal("shown", HostSchedule.Pace(HostSchedule.Resting(true, true), false));

        // The window decides with the hub's visibility and follows its changes (a device appears or goes).
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs");
        Assert.Contains("HostSchedule.Decide(hidden, battery, remoteVisible)", window, StringComparison.Ordinal);
        Assert.Contains("var remoteVisible = _remoteHub.AnyVisible;", window, StringComparison.Ordinal);
        var remote = Repository.Read("src/EmberDeck/MainWindow.Remote.cs");
        Assert.Matches(new Regex(@"_remoteHub\.Changed \+= \(\) => Dispatcher\.BeginInvoke\(\(\) => \{ if \(_closed\) return; UpdateDeckVisibility\(\);"), remote);
    }

    [Fact]
    public void Panel_plan_is_exactly_the_rule_from_before()
    {
        // "panel" and "both": full screen and the taskbar as before (fullscreen && hideTaskbar && !missing).
        foreach (var usage in new[] { RemoteUsage.Panel, RemoteUsage.Both })
            foreach (var fullscreen in new[] { false, true })
                foreach (var hide in new[] { false, true })
                    foreach (var missing in new[] { false, true })
                    {
                        var plan = UsageMode.Window(usage, fullscreen, hide, missing);
                        Assert.Equal(fullscreen, plan.Fullscreen);
                        Assert.Equal(fullscreen && hide && !missing, plan.HideTaskbar);
                    }
        // "devices": never full screen (so never kept on a panel), never a hidden taskbar.
        foreach (var fullscreen in new[] { false, true })
            foreach (var hide in new[] { false, true })
                Assert.Equal(new WindowPlan(false, false), UsageMode.Window(RemoteUsage.Devices, fullscreen, hide, false));
        Assert.True(UsageMode.PanelFullscreen(RemoteUsage.Panel, true));
        Assert.False(UsageMode.PanelFullscreen(RemoteUsage.Devices, true));
    }

    /// <summary>The window as the switches leave it: what MainWindow.ApplyUsage does with each change.</summary>
    private sealed class Window(bool fullscreenSetting, bool hideTaskbarSetting)
    {
        // The settings as fields: the parameters only initialise (CS9124, a parameter both captured and used for a field).
        private readonly bool _fullscreenSetting = fullscreenSetting;
        private readonly bool _hideTaskbarSetting = hideTaskbarSetting;
        public RemoteUsage Usage { get; private set; } = RemoteUsage.Panel;
        public bool Fullscreen { get; private set; } = fullscreenSetting;
        public bool TaskbarHidden { get; private set; } = fullscreenSetting && hideTaskbarSetting;
        public int Moves { get; private set; }

        public void Switch(RemoteUsage usage)
        {
            var change = UsageMode.Switch(Usage, usage, _fullscreenSetting);
            Usage = usage;
            if (change != WindowChange.None) Moves++;
            var plan = UsageMode.Window(usage, _fullscreenSetting, _hideTaskbarSetting, panelMissing: false);
            if (change == WindowChange.Normal) Fullscreen = false;
            if (change == WindowChange.Panel) Fullscreen = plan.Fullscreen;
            TaskbarHidden = plan.HideTaskbar;
        }
    }

    [Fact]
    public void Usage_switch_roundtrip_restores_window_and_taskbar()
    {
        // Review Focus 5: panel → devices → both → panel; window, taskbar, server and autostart are right after every step
        // and the end equals the start.
        var window = new Window(fullscreenSetting: true, hideTaskbarSetting: true);
        var start = (window.Fullscreen, window.TaskbarHidden);
        Assert.Equal((true, true), start);

        window.Switch(RemoteUsage.Devices);
        Assert.Equal((false, false), (window.Fullscreen, window.TaskbarHidden));
        Assert.True(UsageMode.ServerWanted(RemoteUsage.Devices, enabled: true));
        Assert.Equal(StartMode.Hidden, UsageMode.Autostart(RemoteUsage.Devices, startHidden: true, panelPresent: true));

        window.Switch(RemoteUsage.Both);
        Assert.Equal((true, true), (window.Fullscreen, window.TaskbarHidden));
        Assert.True(UsageMode.ServerWanted(RemoteUsage.Both, enabled: true));
        Assert.Equal(StartMode.Window, UsageMode.Autostart(RemoteUsage.Both, startHidden: true, panelPresent: true));

        window.Switch(RemoteUsage.Panel);
        Assert.Equal(start, (window.Fullscreen, window.TaskbarHidden));
        Assert.False(UsageMode.ServerWanted(RemoteUsage.Panel, enabled: true));
        Assert.Equal(StartMode.Exit, UsageMode.Autostart(RemoteUsage.Panel, startHidden: true, panelPresent: false));
        // Both ↔ panel does not move the window; devices ↔ panel/both does.
        Assert.Equal(2, window.Moves);

        // A window that is normal anyway (no full-screen setting) is never moved or resized by a switch.
        var normal = new Window(fullscreenSetting: false, hideTaskbarSetting: true);
        foreach (var usage in new[] { RemoteUsage.Devices, RemoteUsage.Both, RemoteUsage.Panel, RemoteUsage.Devices })
        {
            normal.Switch(usage);
            Assert.Equal((false, false), (normal.Fullscreen, normal.TaskbarHidden));
        }
        Assert.Equal(0, normal.Moves);

        // MainWindow applies exactly these decisions.
        var main = Repository.ReadMainWindow();
        Assert.Contains("switch (UsageMode.Switch(before, usage, fullscreen))", main, StringComparison.Ordinal);
        Assert.Contains("case WindowChange.Normal:", main, StringComparison.Ordinal);
        // Finding A2-9: the device centre opens on the main screen, not on the panel it leaves (often unplugged next).
        var normalCase = main[main.IndexOf("case WindowChange.Normal:", StringComparison.Ordinal)..];
        normalCase = normalCase[..normalCase.IndexOf("break;", StringComparison.Ordinal)];
        Assert.True(normalCase.IndexOf("MoveToMainScreen();", StringComparison.Ordinal) is var move and >= 0
            && move < normalCase.IndexOf("ApplyDisplay(JsonOptions.Node(new { id = \"\", fullscreen = false }));", StringComparison.Ordinal), normalCase);
        Assert.Contains("NativeFrame.MoveTo(handle, main.WorkingArea.Left, main.WorkingArea.Top);", main, StringComparison.Ordinal);
        Assert.Contains("case WindowChange.Panel:\n                RestoreDisplay();", main.Replace("\r\n", "\n"), StringComparison.Ordinal);
        Assert.Contains("private bool PanelFullscreen => UsageMode.PanelFullscreen(_usage, ", main, StringComparison.Ordinal);
        Assert.Contains("if (!PanelFullscreen) { ApplyTaskbar(); return; }", main, StringComparison.Ordinal);   // RestoreDisplay
        Assert.Contains("|| !PanelFullscreen) return;", main, StringComparison.Ordinal);                     // KeepOnPanel
        Assert.Contains("TaskbarService.Apply(new WindowInteropHelper(this).Handle, plan.HideTaskbar);", main, StringComparison.Ordinal);
        Assert.Contains("var fullscreen = UsageMode.PanelFullscreen(_usage, Arg.Flag(args, \"fullscreen\"));", main, StringComparison.Ordinal); // ApplyDisplay
        // The usage command saves remote.json and the server first, then moves the window.
        var usageSet = main[main.IndexOf("private async Task<object> RemoteUsageSet", StringComparison.Ordinal)..];
        Assert.Matches(new Regex(@"await _remote\.ApplyUsage\(usage\);\s+ApplyUsage\(usage\);"), usageSet[..usageSet.IndexOf("\n    }", StringComparison.Ordinal)]);
    }

    [Fact]
    public void Autostart_devices_starts_hidden()
    {
        Assert.Equal(StartMode.Hidden, UsageMode.Autostart(RemoteUsage.Devices, startHidden: true, panelPresent: false));
        Assert.Equal(StartMode.Hidden, UsageMode.Autostart(RemoteUsage.Devices, startHidden: true, panelPresent: true));
        Assert.Equal(StartMode.Window, UsageMode.Autostart(RemoteUsage.Devices, startHidden: false, panelPresent: false));
        // "both" without its panel like "devices"; with it, the window on the panel.
        Assert.Equal(StartMode.Hidden, UsageMode.Autostart(RemoteUsage.Both, startHidden: true, panelPresent: false));
        Assert.Equal(StartMode.Window, UsageMode.Autostart(RemoteUsage.Both, startHidden: false, panelPresent: false));
        Assert.Equal(StartMode.Window, UsageMode.Autostart(RemoteUsage.Both, startHidden: true, panelPresent: true));
        // "panel" as before: only with its panel, otherwise closed (whatever StartHidden says).
        foreach (var hidden in new[] { false, true })
        {
            Assert.Equal(StartMode.Window, UsageMode.Autostart(RemoteUsage.Panel, hidden, panelPresent: true));
            Assert.Equal(StartMode.Exit, UsageMode.Autostart(RemoteUsage.Panel, hidden, panelPresent: false));
        }
        // Only "panel" waits 30 s for its panel; "devices" does not look for one.
        Assert.Equal(30, UsageMode.PanelChecks(RemoteUsage.Panel));
        Assert.Equal(1, UsageMode.PanelChecks(RemoteUsage.Both));
        Assert.Equal(0, UsageMode.PanelChecks(RemoteUsage.Devices));

        var app = Repository.Read("src/EmberDeck/App.xaml.cs");
        Assert.Contains("start = UsageMode.Autostart(remote.Usage, remote.StartHidden, checks == 0 || await PanelPresentAsync(checks));", app, StringComparison.Ordinal);
        Assert.Contains("if (start == StartMode.Exit) { Shutdown(); return; }", app, StringComparison.Ordinal);
        Assert.Contains("if (start == StartMode.Hidden) main.ShowHidden(); else main.ShowPlaced();", app, StringComparison.Ordinal);
        // Hidden: loaded like any window (interface, updates, server), without activation, taskbar button or a place on a
        // screen, and hidden as soon as the embedded browser runs (so the page learns it is hidden), before anything else.
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs");
        var showHidden = window[window.IndexOf("public void ShowHidden()", StringComparison.Ordinal)..];
        showHidden = showHidden[..showHidden.IndexOf("\n    }", StringComparison.Ordinal)];
        foreach (var part in new[] { "ShowActivated = false;", "ShowInTaskbar = false;", "Left = SystemParameters.VirtualScreenLeft - Width - 100;", "Show();" })
            Assert.Contains(part, showHidden, StringComparison.Ordinal);
        var main = Repository.Read("src/EmberDeck/MainWindow.xaml.cs");
        Assert.Contains("Loaded += async (_, _) => await InitializeAsync();", main, StringComparison.Ordinal);
        Assert.Matches(new Regex(@"try \{ await SetUpWebViewAsync\(\); \}[\s\S]*?HideAfterHiddenStart\(\);\s+RestoreDisplay\(\);"), main);
    }

    [Fact]
    public void Hidden_start_with_both_shows_the_deck_once_its_panel_is_found()
    {
        // "both" started hidden because its panel was not there yet: the panel counts as missing, so the first
        // RestoreDisplay that finds it (at once, or after Windows detected it: DisplayChanged) takes the way back and shows
        // the deck on it. Without that, a late panel stayed without its window.
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs").Replace("\r\n", "\n");
        var showHidden = window[window.IndexOf("public void ShowHidden()", StringComparison.Ordinal)..];
        showHidden = showHidden[..showHidden.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("_panelMissing = PanelFullscreen;", showHidden, StringComparison.Ordinal);
        Assert.Contains("_missingPanelNoticed = true;", showHidden, StringComparison.Ordinal);
        var restore = window[window.IndexOf("private void RestoreDisplay()", StringComparison.Ordinal)..];
        restore = restore[..restore.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("if (!PanelFullscreen) { ApplyTaskbar(); return; }", restore, StringComparison.Ordinal);
        // The borderless frame comes before the reveal (WindowFrameTests): no title bar flashes on the way to the panel.
        Assert.Contains("if (back) { _panelMissing = false; Breadcrumbs.Add(\"display\", \"panel\", \"back\"); UpdateFrame(); if (_hiddenStart.EndByShow()) ShowInTaskbar = TaskbarButton; }", restore, StringComparison.Ordinal);
        Assert.Contains("if (back) { ShowActivated = false; Reveal(); }", restore, StringComparison.Ordinal);
        Assert.Contains("_oled.Stop(); RestoreDisplay();", window, StringComparison.Ordinal); // DisplayChanged looks again
        // "devices" has no panel: PanelFullscreen is false there, so nothing counts as missing.
        Assert.False(UsageMode.PanelFullscreen(RemoteUsage.Devices, fullscreenSetting: true));
        Assert.True(UsageMode.PanelFullscreen(RemoteUsage.Both, fullscreenSetting: true));
    }

    /// <summary>The deck window through a hidden start, step for step as MainWindow does it (ShowHidden, Reveal,
    /// RestoreDisplay's way back, DeckHidden/ToggleWindow, HideAfterHiddenStart), with the shared HiddenStart decisions.</summary>
    private sealed class DeckModel(bool panelFullscreen)
    {
        private readonly HiddenStart _hidden = new();
        private bool _panelMissing;
        public bool Visible { get; private set; }
        public bool OffScreen { get; private set; }
        public bool OnPanel { get; private set; }
        public bool TaskbarButton { get; private set; } = true;
        public int Hides { get; private set; }

        public void ShowHidden() { _hidden.Begin(); _panelMissing = panelFullscreen; TaskbarButton = false; OffScreen = true; Visible = true; }
        private bool DeckHidden => !Visible || _hidden.Active;
        private void Reveal() { if (_hidden.EndByShow()) { TaskbarButton = true; OffScreen = false; } Visible = true; }
        private void Hide() { Visible = false; Hides++; }
        /// <summary>RestoreDisplay with the panel there or not.</summary>
        public void RestoreDisplay(bool panelThere)
        {
            if (!panelFullscreen) return;
            if (!panelThere) { if (!_panelMissing) { _panelMissing = true; Hide(); } return; }
            var back = _panelMissing;
            if (back) { _panelMissing = false; if (_hidden.EndByShow()) TaskbarButton = true; }
            OnPanel = true; OffScreen = false;
            if (back) Reveal();
        }
        public void ShowDeck() { if (_panelMissing) RestoreDisplay(panelThere: OnPanel || panelFullscreen); Reveal(); RestoreDisplay(panelThere: OnPanel || panelFullscreen); }
        public void ToggleWindow() { if (DeckHidden) ShowDeck(); else Hide(); }
        public void BrowserRuns() { if (_hidden.EndByBrowser()) { Hide(); OffScreen = false; TaskbarButton = true; } }
    }

    [Fact]
    public void Hidden_start_ends_when_the_panel_appears_while_the_browser_is_set_up()
    {
        // "both", started hidden: the panel appears during the WebView set-up (DisplayChanged → RestoreDisplay). The deck
        // goes onto it and stays there – the later "browser runs" hides nothing (before, it hid the deck again).
        var deck = new DeckModel(panelFullscreen: true);
        deck.ShowHidden();
        deck.RestoreDisplay(panelThere: false);   // the App's check came too early; still nothing
        Assert.True(deck.OffScreen);
        deck.RestoreDisplay(panelThere: true);    // DisplayChanged: the panel is there
        deck.BrowserRuns();
        deck.RestoreDisplay(panelThere: true);    // InitializeAsync
        Assert.True(deck.Visible && deck.OnPanel && deck.TaskbarButton);
        Assert.Equal(0, deck.Hides);

        // Without a panel in between, the hidden start hides once the browser runs, and a later panel shows the deck.
        var late = new DeckModel(panelFullscreen: true);
        late.ShowHidden();
        late.BrowserRuns();
        late.RestoreDisplay(panelThere: false);
        Assert.False(late.Visible);
        late.RestoreDisplay(panelThere: true);
        Assert.True(late.Visible && late.OnPanel);
    }

    [Fact]
    public void Hidden_start_ends_when_the_deck_is_shown_while_the_browser_is_set_up()
    {
        // "devices", started hidden: a click on the notification-area icon (ToggleWindow), the hotkey or a second start
        // (ShowDeck) during the WebView set-up shows the deck on screen, and it stays shown.
        foreach (var show in new Action<DeckModel>[] { d => d.ToggleWindow(), d => d.ShowDeck() })
        {
            var deck = new DeckModel(panelFullscreen: false);
            deck.ShowHidden();
            show(deck);
            Assert.True(deck.Visible && !deck.OffScreen && deck.TaskbarButton);
            deck.BrowserRuns();
            Assert.True(deck.Visible);
            Assert.Equal(0, deck.Hides);
        }
        // Not shown in between: hidden once the browser runs.
        var quiet = new DeckModel(panelFullscreen: false);
        quiet.ShowHidden();
        quiet.BrowserRuns();
        Assert.False(quiet.Visible);
        Assert.Equal(1, quiet.Hides);

        // MainWindow uses exactly these decisions.
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs").Replace("\r\n", "\n");
        var reveal = window[window.IndexOf("private void Reveal()", StringComparison.Ordinal)..];
        reveal = reveal[..reveal.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("if (_hiddenStart.EndByShow()) TakeNormalPlace();", reveal, StringComparison.Ordinal);
        Assert.Contains("private bool DeckHidden => !IsVisible || WindowState == WindowState.Minimized || _hiddenStart.Active;", window, StringComparison.Ordinal);
        var hide = window[window.IndexOf("private void HideAfterHiddenStart()", StringComparison.Ordinal)..];
        hide = hide[..hide.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("if (!_hiddenStart.EndByBrowser()) return;", hide, StringComparison.Ordinal);
        Assert.Contains("_hiddenStart.Begin();", window, StringComparison.Ordinal);
        // A panel that counted as missing is looked for before the reveal (WindowFrameTests: no title bar on the way back).
        Assert.Contains("public void ShowDeck(bool activate)\n    {\n        ShowActivated = activate; if (_panelMissing) RestoreDisplay(); Reveal(); RestoreDisplay();", window, StringComparison.Ordinal);
        Assert.Contains("private object ToggleWindow() { if (DeckHidden) ShowDeck(false); else HideDeck(); return true; }", window, StringComparison.Ordinal);

        // The shared decision itself: each end only once.
        var start = new HiddenStart();
        Assert.False(start.EndByShow());
        start.Begin();
        Assert.True(start.Active);
        Assert.True(start.EndByShow());
        Assert.False(start.EndByBrowser());
        Assert.False(start.Active);
    }

    [Fact]
    public void Tray_has_remote_entries()
    {
        Sta(() =>
        {
            var calls = new List<string>();
            using var tray = new TrayService(() => calls.Add("toggle"), () => calls.Add("show"), () => calls.Add("report"), () => calls.Add("quit"),
                new TrayRemote(on => calls.Add("enabled:" + on), () => calls.Add("pair"), () => calls.Add("devices")), showIcon: false);
            var items = tray.Menu.Items.Cast<System.Windows.Forms.ToolStripItem>().ToList();
            var menu = items.OfType<System.Windows.Forms.ToolStripMenuItem>().ToList();
            System.Windows.Forms.ToolStripMenuItem Item(string de, string en) => menu.Single(i => i.Text == (Loc.English ? en : de));
            var remote = Item("Handy && Tablet", "Phone && tablet");
            var pair = Item("Gerät koppeln…", "Pair a device…");
            var devices = Item("Geräte && Layouts…", "Devices && layouts…");
            // The order: show, report, separator, the three remote entries, separator, quit.
            Assert.Equal([Item("EmberDeck anzeigen", "Show EmberDeck"), Item("Problem melden", "Report a problem")], items.Take(2));
            Assert.Equal([remote, pair, devices], items.Skip(3).Take(3));
            Assert.Same(Item("EmberDeck beenden", "Quit EmberDeck"), items[^1]);

            // Usage "panel": no remote entries.
            tray.SetRemote(available: false, enabled: false, connected: 0);
            Assert.False(remote.Available || pair.Available || devices.Available);
            Assert.Equal("EmberDeck", tray.Tooltip);

            // With phones and tablets: shown, ticked while on, the tooltip counts the connected devices.
            tray.SetRemote(available: true, enabled: true, connected: 2);
            Assert.True(remote.Available && pair.Available && devices.Available);
            Assert.True(remote.Checked);
            Assert.Equal(Loc.English ? "EmberDeck · 2 devices connected" : "EmberDeck · 2 Geräte verbunden", tray.Tooltip);
            tray.SetRemote(available: true, enabled: true, connected: 1);
            Assert.Equal(Loc.English ? "EmberDeck · 1 device connected" : "EmberDeck · 1 Gerät verbunden", tray.Tooltip);

            // Ticked → off (emergency stop), then the pairing and the device centre.
            remote.PerformClick();
            tray.SetRemote(available: true, enabled: false, connected: 0);
            remote.PerformClick();
            pair.PerformClick();
            devices.PerformClick();
            Assert.Equal(["enabled:False", "enabled:True", "pair", "devices"], calls);
        });

        // MainWindow wires them: the switch, OpenRemote("pair"|"center"), and the state after every change.
        var main = Repository.ReadMainWindow();
        Assert.Contains("new TrayRemote(SetRemoteEnabled, () => OpenRemote(\"pair\"), () => OpenRemote(\"center\"))", main, StringComparison.Ordinal);
        Assert.Contains("_tray?.SetRemote(_usage != RemoteUsage.Panel, _remote.Config.Enabled, _remoteHub.Count)", main, StringComparison.Ordinal);
        Assert.Contains("private void SetRemoteEnabled(bool enabled) => _remote.SetEnabled(enabled)", main, StringComparison.Ordinal);
    }

    [Fact]
    public void New_connections_are_announced_without_the_name_in_the_log()
    {
        var remote = Repository.Read("src/EmberDeck/MainWindow.Remote.cs");
        var notice = remote[remote.IndexOf("private void NoticeConnection(string name)", StringComparison.Ordinal)..];
        notice = notice[..notice.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("_tray.Notify(", notice, StringComparison.Ordinal);
        Assert.Contains("Log.Info(\"remote\", \"device connected\");", notice, StringComparison.Ordinal);
        Assert.DoesNotMatch(new Regex(@"Log\.\w+\([^;]*name"), notice);
        Assert.Contains("_remote.Connected += name => Dispatcher.BeginInvoke(() => NoticeConnection(name));", remote, StringComparison.Ordinal);
    }

    [Fact]
    public void Devices_get_bye_before_an_update_and_when_EmberDeck_ends()
    {
        var main = Repository.ReadMainWindow();
        Assert.Contains("{ \"update.install\", async args => await InstallUpdateAsync(Arg.Flag(args, \"automatic\")) }", main, StringComparison.Ordinal);
        Assert.Contains("await _remote.StopAsync(\"update\");", main, StringComparison.Ordinal);
        Assert.Contains("_remoteStopping ??= _remote.StopAsync(\"stopped\")", main, StringComparison.Ordinal);
        // The close starts it (overlapping the flush) and waits for it without holding the UI thread; the end removes every
        // session with its leases before the services go, and never blocks.
        Assert.Contains("BeginRemoteStop(); // the devices get their bye while the interface saves", main, StringComparison.Ordinal);
        Assert.Contains("private async Task CloseAfterAsync(Task wait) { await wait; await RemoteStoppedAsync(); if (!_closed) Close(); }", main, StringComparison.Ordinal);
        Assert.Contains("EndRemote(); // every session gets bye \"stopped\" and is removed with its leases before the services below go", main, StringComparison.Ordinal);
        var end = main[main.IndexOf("private void EndRemote()", StringComparison.Ordinal)..];
        end = end[..end.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("_remoteHub.RemoveAll();", end, StringComparison.Ordinal);
        Assert.DoesNotContain(".Wait(", end, StringComparison.Ordinal);
        Assert.DoesNotContain(".Result", end, StringComparison.Ordinal);
    }

    [Fact]
    public void The_server_is_wired_with_the_ui_queue_and_the_hosts_own_pairing_window()
    {
        var remote = Repository.Read("src/EmberDeck/MainWindow.Remote.cs");
        // Built on its first start; commands on the UI thread, finished only when the async command is.
        Assert.Contains("private IRemoteServer CreateRemoteServer() => new LazyRemoteServer(() => new RemoteServer(", remote, StringComparison.Ordinal);
        Assert.Contains("RemoteCommandTable.Build(Commands(), () => _profile, RemoteHooks())", remote, StringComparison.Ordinal);
        Assert.Contains("private Task RunOnUi(Func<Task> step) => Dispatcher.InvokeAsync(step).Task.Unwrap();", remote, StringComparison.Ordinal);
        // The confirmation: on the UI thread, the native prompt, closed when the device leaves, only existing layouts.
        var confirm = remote[remote.IndexOf("private async Task<PairDecision?> ConfirmPairingAsync", StringComparison.Ordinal)..];
        confirm = confirm[..confirm.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("await Dispatcher.InvokeAsync(", confirm, StringComparison.Ordinal);
        // Preselected with the device defaults (Android app plan, Task 5.2); the answer's rights go on as they are.
        Assert.Contains("RemotePairPrompt.Ask(request.Name, request.Compare, request.Via, request.Form, _remote.Config.DeviceDefaults, layouts, request.Cancelled)", confirm, StringComparison.Ordinal);
        Assert.Contains("new PairDecision(yes.Grants, layouts.Any(l => l.Id == yes.LayoutChoice) ? yes.LayoutChoice : null)", confirm, StringComparison.Ordinal);
        var prompt = Repository.Read("src/EmberDeck/Services/RemotePairPrompt.cs");
        Assert.Contains("cancelled.Register(() => window.Dispatcher.BeginInvoke(() => { if (window.IsVisible) window.Close(); }))", prompt, StringComparison.Ordinal);
        Assert.Contains("return cancelled.IsCancellationRequested ? null : Result(", prompt, StringComparison.Ordinal);
    }

    [Fact]
    public void The_pairing_prompt_offers_the_existing_layouts_of_the_devices_form()
    {
        var profile = System.Text.Json.Nodes.JsonNode.Parse("""
            { "deviceLayouts": [
              { "id": "a", "name": "Handy", "form": "phone", "mode": "auto", "hidden": [] },
              { "id": "b", "name": "Küche", "form": "tablet", "mode": "auto", "hidden": [] },
              { "id": "", "name": "ohne Id", "form": "phone" },
              { "id": "c", "form": "phone" },
              { "id": "d", "name": "Zweites Handy", "form": "phone", "mode": "custom", "pages": [] } ] }
            """);
        Assert.Equal([new RemotePairPrompt.LayoutOption("a", "Handy"), new RemotePairPrompt.LayoutOption("d", "Zweites Handy")], RemotePairPrompt.LayoutsFor(profile, "phone"));
        Assert.Equal([new RemotePairPrompt.LayoutOption("b", "Küche")], RemotePairPrompt.LayoutsFor(profile, "tablet"));
        // A desktop browser counts as a phone (RemotePairing stores it as one).
        Assert.Equal(2, RemotePairPrompt.LayoutsFor(profile, "desktop").Count);
        Assert.Empty(RemotePairPrompt.LayoutsFor(null, "phone"));
    }

    private static void Sta(Action body)
    {
        Exception? failure = null;
        var thread = new Thread(() => { try { body(); } catch (Exception ex) { failure = ex; } });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        if (failure != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(failure).Throw();
    }
}
