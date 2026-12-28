using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Windows and hardware compatibility of the host: manifest, panel window, power actions, DDC/CI brightness,
/// OLED start. Tests with windows use hidden throw-away windows of this test process only; nothing on the desktop is
/// switched off, moved or hooked.</summary>
[Collection("Desktop windows")]
public sealed class WindowsCompatibilityTests
{
    internal static void RunSta(Action action)
    {
        Exception? failure = null;
        var thread = new Thread(() =>
        {
            try { action(); }
            catch (Exception ex) { failure = ex; }
            finally { Dispatcher.CurrentDispatcher.InvokeShutdown(); }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        Assert.True(thread.Join(TimeSpan.FromSeconds(30)), "STA test thread hung");
        if (failure != null) throw new Xunit.Sdk.XunitException("STA thread failed: " + failure);
    }

    /// <summary>Lets the window's message loop run until the condition holds (or 3 s pass).</summary>
    internal static void PumpUntil(Func<bool> done)
    {
        var until = DateTime.UtcNow.AddSeconds(3);
        while (!done() && DateTime.UtcNow < until)
        {
            var frame = new DispatcherFrame();
            Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, () => frame.Continue = false);
            Dispatcher.PushFrame(frame);
            if (!done()) Thread.Sleep(20);
        }
    }

    internal static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "installer", "EmberDeck.iss"))) dir = dir.Parent;
        return dir?.FullName ?? throw new DirectoryNotFoundException("Repository nicht gefunden.");
    }

    [Fact]
    public void ManifestDeclaresWindows10And11()
    {
        var manifest = System.Xml.Linq.XDocument.Load(Path.Combine(RepositoryRoot(), "src", "EmberDeck", "app.manifest"));
        var ids = manifest.Descendants().Where(e => e.Name.LocalName == "supportedOS").Select(e => (string?)e.Attribute("Id")).ToArray();
        Assert.Contains("{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}", ids);
    }

    /// <summary>"Bildschirme aus" goes to EmberDeck's own window as a posted message (no broadcast that waits for every
    /// window on the PC). The throw-away window's hook takes the message itself, so the displays stay on.</summary>
    [Fact]
    public void ScreensOffIsPostedToTheOwnWindowOnly()
    {
        Assert.False(PowerService.DisplayOff(IntPtr.Zero));
        RunSta(() =>
        {
            var window = new Window { WindowStyle = WindowStyle.None, ShowInTaskbar = false, Width = 50, Height = 50 };
            var handle = new WindowInteropHelper(window).EnsureHandle();
            var seen = 0;
            HwndSource.FromHwnd(handle)!.AddHook((IntPtr _, int message, IntPtr wParam, IntPtr lParam, ref bool handled) =>
            {
                if (message == PowerService.WmSysCommand && (wParam.ToInt64() & 0xFFF0) == PowerService.ScMonitorPower) { handled = true; seen++; Assert.Equal(2, lParam.ToInt64()); }
                return IntPtr.Zero;
            });
            Assert.True(PowerService.DisplayOff(handle));
            // Posted: it lies in the queue until the window's loop runs. A sent message would have been handled by now, and a
            // sent one waits for its window (as a broadcast for every window on the PC).
            Assert.Equal(0, seen);
            PumpUntil(() => seen > 0);
            Assert.Equal(1, seen);
            window.Close();
        });
    }

    /// <summary>Panels smaller than the window-mode minimum (portrait 600 × 1024, bar panels 1280 × 400, small panels at
    /// high scaling) are covered completely in full screen.</summary>
    [Theory]
    // Portrait narrower than 800 (kept below the test machine's largest window size, which a test process without
    // per-monitor scaling sees reduced) and a bar panel lower than 480. A size this session's desktop cannot hold at all
    // (the GitHub runner's 1024 × 768) is skipped with the reason (PanelSize); on a real desktop both run.
    [PanelSize(600, 700)]
    [PanelSize(1280, 400)]
    public void FullScreenCoversPanelsBelowTheWindowMinimum(int width, int height)
    {
        RunSta(() =>
        {
            var window = new Window { WindowStyle = WindowStyle.None, ShowInTaskbar = false, Width = 1280, Height = 760, MinWidth = 800, MinHeight = 480 };
            var handle = new WindowInteropHelper(window).EnsureHandle();
            var panel = new MonitorInfo("panel", @"\\.\DISPLAY9", false, 0, 0, width, height);
            MonitorService.Place(window, panel);
            Assert.True(MonitorService.Fits(handle, panel), $"the window must cover the panel exactly, max track {System.Windows.Forms.SystemInformation.MaxWindowTrackSize} (system DPI aware {PanelSizeAttribute.LargestWindow()})");
            window.Close();
        });
    }

    /// <summary>A slider sends many values while a slow DDC/CI monitor handles one: never two commands at once for the same
    /// monitor, and the newest value is the last one sent (values in between are skipped).</summary>
    [Fact]
    public async Task BrightnessChangesRunOneAtATimeAndTheNewestWins()
    {
        var sent = new List<(string Id, uint Value)>();
        var running = 0; var overlap = false;
        using var gate = new SemaphoreSlim(0);
        var queue = new BrightnessQueue((id, value) =>
        {
            if (id == "a" && Interlocked.Increment(ref running) > 1) overlap = true;
            lock (sent) sent.Add((id, value));
            if (value == 10) gate.Wait(Hang.Limit);
            if (id == "a") Interlocked.Decrement(ref running);
            return value;
        });
        var first = queue.SetAsync("a", 10);
        await WaitForAsync(() => { lock (sent) return sent.Count == 1; });
        var second = queue.SetAsync("a", 20);
        var third = queue.SetAsync("a", 30);
        var other = queue.SetAsync("b", 55); // another monitor does not wait
        Assert.Equal(55u, await other.WaitAsync(Hang.Limit));
        gate.Release();
        Assert.Equal(10u, await first.WaitAsync(Hang.Limit));
        Assert.Equal(30u, await second.WaitAsync(Hang.Limit));
        Assert.Equal(30u, await third.WaitAsync(Hang.Limit));
        Assert.False(overlap);
        Assert.Equal([10u, 30u], sent.Where(s => s.Id == "a").Select(s => s.Value).ToArray());
        // Errors reach the caller and do not block the next value.
        var failing = new BrightnessQueue((_, v) => v == 1 ? throw new InvalidOperationException("Monitor lehnt DDC/CI-Helligkeitsänderung ab.") : v);
        await Assert.ThrowsAsync<InvalidOperationException>(() => failing.SetAsync("a", 1));
        Assert.Equal(2u, await failing.SetAsync("a", 2).WaitAsync(Hang.Limit));
    }

    /// <summary>The OLED start waits on the thread pool: the dashboard thread is free right away, and an error still comes
    /// back readable.</summary>
    [Fact]
    public async Task OledStartDoesNotHoldTheCallingThread()
    {
        // The black window's thread hangs at its start: the call is back all the same, with the start still under way.
        using var hanging = new ManualResetEventSlim();
        var held = OledSession.StartAsync(_ => hanging.Wait());
        var returnedWhileStarting = !held.IsCompleted;
        hanging.Set();
        await held.WaitAsync(Hang.Limit);
        Assert.True(returnedWhileStarting, "the call waited for the start");

        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => OledSession.OpenAsync("no-such-monitor", 0x4F, false));
        Assert.Contains("Monitor ist nicht angeschlossen", error.Message);
    }

    /// <summary>After standby or a display change the cursor guard sets its mouse hook again (Windows may have removed it
    /// silently): the old hook is released and a new one set, on the hook's own thread. Fake hooks only.</summary>
    [Fact]
    public async Task CursorGuardSetsItsHookAgainOnRequest()
    {
        var installed = new List<IntPtr>(); var removed = new List<IntPtr>(); var next = 100;
        var guard = new TouchCursorGuard(_ => { lock (installed) { var hook = new IntPtr(++next); installed.Add(hook); return hook; } }, hook => { lock (removed) removed.Add(hook); return true; });
        await WaitForAsync(() => guard.Installs == 1);
        guard.Reinstall();
        await WaitForAsync(() => guard.Installs == 2);
        lock (removed) Assert.Equal([new IntPtr(101)], removed);
        guard.Dispose();
        await WaitForAsync(() => { lock (removed) return removed.Count == 2; });
        Assert.Equal(new IntPtr(102), removed[1]);
        // A hook Windows refused (0) is tried again on the next request instead of ending the guard.
        var attempts = 0;
        var refusing = new TouchCursorGuard(_ => ++attempts == 1 ? IntPtr.Zero : new IntPtr(7), _ => true);
        await WaitForAsync(() => attempts == 1);
        refusing.Reinstall();
        await WaitForAsync(() => refusing.Installs == 1);
        refusing.Dispose();
    }

    [Theory]
    [InlineData(false, false, true, false, true)]   // failed: start again
    [InlineData(false, false, false, true, true)]   // ended by itself (e.g. across standby)
    [InlineData(false, false, false, false, false)] // still starting
    [InlineData(true, false, false, false, false)]  // running
    [InlineData(false, true, false, true, false)]   // Windows refused: stays refused
    public void FrameRateMeasurementIsRevivedOnlyWhenItEnded(bool running, bool denied, bool failed, bool stopped, bool expected) =>
        Assert.Equal(expected, FpsService.ShouldRevive(running, denied, failed, stopped));

    /// <summary>The global Windows setting "taskbar on all displays" is only switched off when the panel is the only
    /// secondary display; otherwise the other displays would lose their taskbar too.</summary>
    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(2, false)]
    [InlineData(3, false)]
    public void TaskbarSettingIsOnlyChangedWithOneSecondaryDisplay(int secondaries, bool expected) =>
        Assert.Equal(expected, TaskbarService.UseGlobalSetting(secondaries));

    private const string PanelOnPortA = @"\\?\DISPLAY#ABC1234#5&1a2b3c&0&UID4352#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}";
    private const string PanelOnPortB = @"\\?\DISPLAY#ABC1234#5&9f8e7d&0&UID4356#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}";
    private const string MainMonitor = @"\\?\DISPLAY#XYZ0001#5&1a2b3c&0&UID4353#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}";
    private static MonitorInfo Monitor(string id, int x = 0) => new(id, @"\\.\DISPLAY" + (x / 1000 + 1), x == 0, x, 0, 1024, 600);

    /// <summary>A panel moved to another port or graphics card keeps its model code: it is found again, but only when
    /// exactly one connected monitor has that code.</summary>
    [Fact]
    public void PanelIsFoundAgainOnAnotherPortByItsModel()
    {
        Assert.Equal("ABC1234", MonitorService.EdidCode(PanelOnPortA));
        Assert.Null(MonitorService.EdidCode(@"\\.\DISPLAY1"));
        var moved = new[] { Monitor(MainMonitor), Monitor(PanelOnPortB, 2000) };
        Assert.Equal(PanelOnPortB, MonitorService.Resolve(PanelOnPortA, moved)?.Id);
        // Exact id first, even when another monitor of the same model is connected.
        var twins = new[] { Monitor(PanelOnPortA), Monitor(PanelOnPortB, 2000) };
        Assert.Equal(PanelOnPortA, MonitorService.Resolve(PanelOnPortA, twins)?.Id);
        // Two identical panels and neither has the saved id: no guess.
        var third = PanelOnPortA.Replace("UID4352", "UID9999");
        Assert.Null(MonitorService.Resolve(third, twins));
        // Another model, a plain device name or nothing saved: not found.
        Assert.Null(MonitorService.Resolve(MainMonitor.Replace("XYZ0001", "QQQ0002"), moved));
        Assert.Null(MonitorService.Resolve(@"\\.\DISPLAY7", moved));
        Assert.Null(MonitorService.Resolve("", moved));
    }

    [Theory]
    [InlineData(true, false, true)]   // full-screen panel: taps do not take the focus
    [InlineData(true, true, false)]   // a text field or dialog is focused: the deck needs the keyboard
    [InlineData(false, false, false)] // window mode: normal Windows behaviour
    public void PanelOnlyStaysNonActivatingWithoutTextInput(bool panel, bool keyboard, bool expected) =>
        Assert.Equal(expected, FocusGuard.ShouldProtect(panel, keyboard));

    /// <summary>Hidden throw-away window: while protected it carries WS_EX_NOACTIVATE, answers WM_MOUSEACTIVATE and
    /// WM_POINTERACTIVATE with "no activate", and keeps the style when its styles are rewritten (as WPF does for the
    /// taskbar button). Never brought to the front here.</summary>
    [Fact]
    public void FocusGuardKeepsThePanelFromActivating()
    {
        RunSta(() =>
        {
            var window = new Window { WindowStyle = WindowStyle.None, ShowInTaskbar = false, Width = 50, Height = 50 };
            var handle = new WindowInteropHelper(window).EnsureHandle();
            using var guard = new FocusGuard(handle);
            HwndSource.FromHwnd(handle)!.AddHook(guard.Hook);
            bool NoActivate() => (GetWindowLongPtr(handle, -20).ToInt64() & FocusGuard.WsExNoActivate) != 0;
            IntPtr Ask(int message) { var handled = false; var result = guard.Hook(handle, message, IntPtr.Zero, IntPtr.Zero, ref handled); return handled ? result : new IntPtr(-1); }

            Assert.False(NoActivate());
            Assert.Equal(new IntPtr(-1), Ask(0x0021)); // window mode: not handled
            guard.SetPanel(true);
            Assert.True(guard.Protected); Assert.True(NoActivate());
            Assert.Equal(new IntPtr(3), Ask(0x0021)); // WM_MOUSEACTIVATE -> MA_NOACTIVATE
            Assert.Equal(new IntPtr(3), Ask(0x024B)); // WM_POINTERACTIVATE -> PA_NOACTIVATE
            // A style rewrite without the flag keeps it (WM_STYLECHANGING).
            SetWindowLongPtr(handle, -20, new IntPtr(GetWindowLongPtr(handle, -20).ToInt64() & ~(long)FocusGuard.WsExNoActivate));
            Assert.True(NoActivate());
            guard.SetPanel(false);
            Assert.False(guard.Protected); Assert.False(NoActivate());
            // Keyboard needed (text field): no protection even in full screen. (Set before the panel mode here so the
            // hidden test window is never brought to the front.)
            guard.SetKeyboard(true); guard.SetPanel(true);
            Assert.False(guard.Protected); Assert.False(NoActivate());
            Assert.Equal(new IntPtr(-1), Ask(0x0021));
            guard.SetKeyboard(false); // gives the foreground back only if this window had it
            Assert.True(guard.Protected); Assert.True(NoActivate());
            window.Close();
        });
    }

    /// <summary>A keyboard shortcut tile asks once per combination and run; "always ask", other action types and
    /// arguments keep asking.</summary>
    [Fact]
    public void KeyboardShortcutTilesAskOncePerRun()
    {
        var hotkey = System.Text.Json.Nodes.JsonNode.Parse("""{"type":"hotkey","target":"CTRL+SHIFT+F9"}""")!;
        Assert.True(LauncherService.RequiresConfirmation(hotkey));
        Assert.False(LauncherService.ConfirmedBefore(hotkey));
        LauncherService.RememberConfirmed(hotkey);
        Assert.True(LauncherService.ConfirmedBefore(hotkey));
        Assert.False(LauncherService.ConfirmedBefore(System.Text.Json.Nodes.JsonNode.Parse("""{"type":"hotkey","target":"CTRL+SHIFT+F10"}""")!));
        var always = System.Text.Json.Nodes.JsonNode.Parse("""{"type":"hotkey","target":"CTRL+SHIFT+F9","confirm":true}""")!;
        Assert.False(LauncherService.ConfirmedBefore(always));
        var script = System.Text.Json.Nodes.JsonNode.Parse("""{"type":"script","target":"CTRL+SHIFT+F9"}""")!;
        LauncherService.RememberConfirmed(script);
        Assert.False(LauncherService.ConfirmedBefore(script));
    }

    /// <summary>The troubleshooting report names edition, build, architecture, hardware makers and touch, but only as
    /// short known values: no model names or other free text from the registry.</summary>
    [Fact]
    public void DiagnosticsNameHardwareMakersOnly()
    {
        Assert.Equal("Intel", DiagnosticReport.Maker("GenuineIntel"));
        Assert.Equal("AMD", DiagnosticReport.Maker("AuthenticAMD"));
        Assert.Equal("AMD", DiagnosticReport.Maker("Advanced Micro Devices, Inc."));
        Assert.Equal("NVIDIA", DiagnosticReport.Maker("NVIDIA"));
        Assert.Equal("Microsoft", DiagnosticReport.Maker("Microsoft"));
        Assert.Equal("other", DiagnosticReport.Maker("Some Vendor GmbH (serial 1234)"));
        var facts = DiagnosticReport.SystemFacts();
        foreach (var key in new[] { "edition", "build", "displayVersion", "osArchitecture", "processArchitecture", "cpuMaker", "gpuMakers", "touch" }) Assert.True(facts.ContainsKey(key), key);
        foreach (var maker in facts["gpuMakers"]!.AsArray()) Assert.Contains(maker!.GetValue<string>(), new[] { "Intel", "AMD", "NVIDIA", "Qualcomm", "Microsoft", "other" });
        var report = DiagnosticReport.Build(null, null, [], new { version = "1.0.0" }, new System.Text.Json.Nodes.JsonObject { ["edition"] = "Professional" });
        Assert.Equal("Professional", report["system"]!["edition"]!.GetValue<string>());
    }

    /// <summary>"FPS freischalten" names the account by SID (Microsoft and work accounts), checks the membership afterwards
    /// and reports it by exit code. The script is only parsed here (PowerShell's parser), never run.</summary>
    [Fact]
    public void FpsPermissionScriptUsesTheSidAndChecksTheResult()
    {
        const string sid = "S-1-12-1-1111111111-2222222222-3333333333-4444444444"; // shape of a work (Entra) account
        var script = FpsService.PermitScript(sid);
        Assert.Contains($"'{sid}'", script);
        Assert.Contains("S-1-5-32-559", script);
        Assert.Contains("exit 2", script);
        Assert.Throws<InvalidDataException>(() => FpsService.PermitScript("S-1-5'; Remove-Item x; '"));
        Assert.Throws<InvalidDataException>(() => FpsService.PermitScript("AzureAD\\Someone"));
        var encoded = Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(script));
        var parse = "$errors = $null; [void][System.Management.Automation.Language.Parser]::ParseInput([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('" + encoded + "')), [ref]$null, [ref]$errors); if ($errors.Count) { $errors | ForEach-Object { $_.Message }; exit 1 }";
        using var process = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(AppPaths.PowerShell, "-NoProfile -NonInteractive -Command -") { RedirectStandardInput = true, RedirectStandardOutput = true, UseShellExecute = false, CreateNoWindow = true })!;
        process.StandardInput.WriteLine(parse); process.StandardInput.Close();
        var output = process.StandardOutput.ReadToEnd();
        Assert.True(process.WaitForExit(30_000));
        Assert.True(process.ExitCode == 0, "PowerShell parse errors: " + output);
    }

    [System.Runtime.InteropServices.DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern IntPtr GetWindowLongPtr(IntPtr window, int index);
    [System.Runtime.InteropServices.DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] private static extern IntPtr SetWindowLongPtr(IntPtr window, int index, IntPtr value);

    internal static Task WaitForAsync(Func<bool> condition) => Hang.Until(condition);
}
