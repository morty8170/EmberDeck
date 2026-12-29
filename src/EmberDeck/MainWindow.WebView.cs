using System.Windows;
using EmberDeck.Services;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck;

// The embedded browser: set-up with its safety rules, page failures, crash recovery and the interface scale.
public partial class MainWindow
{
    /// <summary>The WebView part of the start (environment, safety rules, served folders, message handler, page). Also
    /// used after the browser process ended, for the new control; timers, agents and Home Assistant are not started again.</summary>
    private async Task SetUpWebViewAsync()
    {
#if DEBUG
        // UI tests (scripts/Test-UI.ps1) drive a Debug build over the DevTools protocol on 127.0.0.1. Release builds
        // ignore the switch: an open debugging port would let any local program control the interface.
        var debugArg = _args.FirstOrDefault(x => x.StartsWith("--inspect-ui=", StringComparison.Ordinal));
#else
        string? debugArg = null;
        // WEBVIEW2_* variables would override the options below (for example a DevTools port).
        foreach (var name in UiSecurity.ClearWebViewOverrides()) Log.Error("webview-environment", new InvalidOperationException("WebView2-Umgebungsvariable entfernt"), name);
#endif
        // A panel deck keeps painting while other windows change elsewhere (WebViewArguments.Rendering); a normal window
        // keeps Chromium's saving while it is covered.
        var options = new CoreWebView2EnvironmentOptions { AdditionalBrowserArguments = WebViewArguments.Join(PanelFullscreen, null) };
        if (debugArg != null && int.TryParse(debugArg.Split('=')[1], out var port) && port is >= 1024 and <= 65535) options.AdditionalBrowserArguments = WebViewArguments.Join(PanelFullscreen, "--remote-debugging-address=127.0.0.1 --remote-debugging-port=" + port);
        var environment = await CoreWebView2Environment.CreateAsync(null, AppPaths.FilePath("webview"), options);
        await WebViewArguments.StartAsync(() => Browser.EnsureCoreWebView2Async(environment));
        var core = Browser.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false; core.Settings.AreDevToolsEnabled = debugArg != null;
        core.Settings.IsStatusBarEnabled = false; core.Settings.IsZoomControlEnabled = false;
        core.SetVirtualHostNameToFolderMapping("emberdeck.local", Path.Combine(AppContext.BaseDirectory, "wwwroot"), CoreWebView2HostResourceAccessKind.DenyCors);
        // With a page that goes, nobody shows which program is in front any more; the next one says so itself.
        core.NavigationStarting += (_, e) => { if (!UiSecurity.IsAllowedNavigation(e.Uri)) e.Cancel = true; else _programInFront?.Show(false); };
        // Frames: only Wallpaper Engine web wallpapers (sandboxed iframe, Workshop or own projects), nothing from outside.
        core.FrameNavigationStarting += (_, e) => { if (!UiSecurity.IsAllowedFrame(e.Uri)) e.Cancel = true; };
        _backgrounds.Attach(core);
        _photos.Attach(core);
        _covers.Attach(core);
        _gameArt.Attach(core);
        _windows.Attach(core);
        _captures.Attach(core);
        _filePictures.Attach(core);
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        core.DownloadStarting += (_, e) => e.Cancel = true;
        core.WebMessageReceived += OnMessage;
        core.ProcessFailed += OnProcessFailed;
        core.NavigationCompleted += OnNavigationCompleted;
        ApplyUiScale();
        core.Navigate("https://emberdeck.local/index.html");
    }

    private bool _pageFailureShown;
    /// <summary>The interface page did not load (files missing or damaged): logged, and shown once with the way to
    /// repair it instead of an empty window. A navigation cancelled by a reload is not a failure.</summary>
    private void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        if (e.IsSuccess || e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
        Log.Error("navigation", new InvalidOperationException(), e.WebErrorStatus.ToString());
        if (_pageFailureShown || _closed) return;
        _pageFailureShown = true;
        MessageBox.Show(this, StartupProblem.PageFailed(e.WebErrorStatus.ToString()), "EmberDeck", MessageBoxButton.OK, MessageBoxImage.Error);
    }

    // ---------- WebView2 crashes: the deck runs unattended, so it heals itself (a few times) ----------
    private readonly RestartBudget _webViewRestarts = new(3, TimeSpan.FromMinutes(5));
    private bool _recovering, _restartNoticeShown;
    private void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        var kind = e.ProcessFailedKind;
        _programInFront?.Show(false);
        Log.Error("webview-failed", new InvalidOperationException(kind.ToString()), $"{kind} reason={e.Reason} exit={e.ExitCode}");
        // Counted for "Problem melden" by kind (GPU restarts are only counted: Chromium starts the GPU process again).
        Services.Report.ProcessFailures.Record(kind, e.Reason);
        // A crashed renderer or a hanging page: load the page again. The browser process ended: the control cannot be
        // used again and is replaced. The GPU process ended (graphics driver reset): Chromium starts it again, but the
        // page could stay white; it is drawn anew a moment later (WebViewRecovery). Others recover on their own.
        var step = WebViewRecovery.Decide(kind);
        Services.Report.Breadcrumbs.Add("webview", "failed", $"{kind}:{step}");
        switch (step)
        {
            case RecoveryStep.Reload or RecoveryStep.Replace:
                Dispatcher.BeginInvoke(async () => await RecoverWebViewAsync(step == RecoveryStep.Replace));
                break;
            case RecoveryStep.RedrawAfterGpu:
                Dispatcher.BeginInvoke(async () => await RedrawAfterGpuAsync());
                break;
        }
    }
    // GPU resets come in bursts (a driver reset can end the GPU process several times): at most 4 redraws in 10 minutes,
    // apart from the crash budget above, so a reset never uses up the healing of real crashes.
    private readonly RestartBudget _gpuRedraws = new(WebViewRecovery.GpuRedraws, WebViewRecovery.GpuWindow);
    private bool _gpuRedrawPending;
    /// <summary>After the GPU process ended: wait until Chromium has its new GPU process (WebViewRecovery.GpuSettle),
    /// then load the page again so the deck is drawn anew instead of staying white. Several failures in that time give one
    /// redraw; beyond the budget it stops (logged once per window), no reload loop.</summary>
    private async Task RedrawAfterGpuAsync()
    {
        if (_closed || _gpuRedrawPending) return;
        _gpuRedrawPending = true;
        try
        {
            await Task.Delay(WebViewRecovery.GpuSettle);
            if (_closed || _recovering || Browser.CoreWebView2 is not { } core) return;
            if (!_gpuRedraws.TryUse(DateTime.UtcNow)) { Log.Warn("webview-gpu", new InvalidOperationException(), "budget"); return; }
            Services.Report.Breadcrumbs.Add("webview", "gpu-redraw");
            _publisher.ResendFull();
            core.Reload();
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.Runtime.InteropServices.COMException or ObjectDisposedException) { Log.Error("webview-gpu", ex); }
        finally { _gpuRedrawPending = false; }
    }
    private async Task RecoverWebViewAsync(bool browserGone)
    {
        if (_closed || _recovering) return;
        if (!_webViewRestarts.TryUse(DateTime.UtcNow))
        {
            // Crashing again and again (graphics driver, memory): stop trying and say so once; the tray icon stays.
            if (_restartNoticeShown) return;
            _restartNoticeShown = true;
            Log.Error("webview-gave-up", new InvalidOperationException("WebView2"), "3 restarts in 5 min");
            MessageBox.Show(this, Loc.T("Die Oberfläche von EmberDeck ist mehrmals kurz hintereinander abgestürzt (zum Beispiel nach einem Grafiktreiber-Fehler). EmberDeck versucht es vorerst nicht weiter. Bitte EmberDeck über das Symbol im Infobereich beenden und neu starten.",
                "EmberDeck's interface crashed several times in a row (for example after a graphics driver error). EmberDeck stops trying for now. Please quit EmberDeck from its notification area icon and start it again."), "EmberDeck");
            return;
        }
        _recovering = true;
        try
        {
            // The page asks for everything again ("init"); the next update then sends a full snapshot.
            _publisher.ResendFull();
            if (!browserGone && Browser.CoreWebView2 != null) { Browser.CoreWebView2.Reload(); return; }
            var old = Browser;
            if (old.Parent is not System.Windows.Controls.Panel parent) return;
            parent.Children.Remove(old);
            try { old.Dispose(); } catch (Exception ex) when (ex is InvalidOperationException or System.Runtime.InteropServices.COMException or ObjectDisposedException) { Log.Error("webview-dispose", ex); }
            Browser = new Microsoft.Web.WebView2.Wpf.WebView2 { DefaultBackgroundColor = old.DefaultBackgroundColor };
            parent.Children.Add(Browser);
            await SetUpWebViewAsync();
        }
        catch (Exception ex) { Log.Error("webview-recover", ex); }
        finally { _recovering = false; }
    }
    private void ApplyUiScale()
    {
        var scale = ProfileStore.UiScale(_profile);
        if (Browser.CoreWebView2 != null && Math.Abs(Browser.ZoomFactor - scale) > 0.001) Browser.ZoomFactor = scale;
        UpdateCursorGuard();
    }
}
