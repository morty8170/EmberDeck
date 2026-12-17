using System.Windows;
using EmberDeck.Agents;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Report;

namespace EmberDeck;

public partial class App : Application
{
    private Mutex? _instance;
    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        // Handlers before anything else, so an error while choosing the data folder is logged too (then in the default
        // folder). Background tasks nobody waits for report their failure instead of vanishing.
        DispatcherUnhandledException += (_, args) => { Log.Error("ui", args.Exception); args.Handled = true; };
        AppDomain.CurrentDomain.UnhandledException += (_, args) => Log.Error("fatal", args.ExceptionObject as Exception ?? new Exception("Unknown fatal error"));
        TaskScheduler.UnobservedTaskException += (_, args) => { Log.Error("task", args.Exception.GetBaseException()); args.SetObserved(); };
        // Data folder first: everything below (profile, logs, WebView data) reads it.
        AppPaths.Configure(e.Args, AppContext.BaseDirectory);
        // Developer switch for automatic runs: no AI agent is connected (also not by the self-test below).
        AgentStart.Configure(e.Args);
        if (e.Args.Contains("--self-test"))
        {
#if DEBUG
            // Developer tool only (like --inspect-ui): the raw report holds window titles and device names without the
            // redaction of the diagnostic report in the settings. Release builds ignore the switch and start normally.
            var report = await EmberDeck.Services.Diagnostics.RunAsync();
            var output = e.Args.SkipWhile(x => x != "--report").Skip(1).FirstOrDefault();
            if (output != null) await File.WriteAllTextAsync(output, report.ToJsonString(JsonOptions.Pretty));
            Shutdown(0); return;
#endif
        }
        // One instance per data folder: a portable copy or a test run with --data-dir may run beside the normal one.
        var mutexName = AppPaths.Isolated ? "Local\\EmberDeck.Desktop." + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(AppPaths.Root.ToLowerInvariant())))[..16] : "Local\\EmberDeck.Desktop";
        _instance = new Mutex(true, mutexName, out var created);
        if (!created)
        {
            // Already running (perhaps hidden in the notification area): bring that deck back instead of doing nothing.
            try { if (EventWaitHandle.TryOpenExisting(mutexName + ".Show", out var show)) using (show) show.Set(); }
            catch (Exception ex) { Log.Error("show-running", ex); }
            Shutdown(); return;
        }
        // Log files not written for 14 days go first (also checked once a day while EmberDeck runs).
        Log.Prune();
        // Session header: which version and installation the following lines (same "sid") belong to.
        Log.Info("start", StartLine());
        // "Problem melden" may have switched the detailed log on for this session (it ends after the next one, 24 h at most).
        Log.BeginVerbose();
        // The last run of this data folder did not end normally: logged, and the window shows a hint once. The marker
        // now holds this session's id, start time and version.
        LastRunUnclean = RunMarker.Begin(); _marked = true;
        if (LastRunUnclean) Log.Warn("unclean-exit", new InvalidOperationException());
        Breadcrumbs.Add("app", "start", LastRunUnclean ? "unclean" : null);
        // Counts moments the interface thread does not answer for 5 s or more (one timer tick a second, a look every 5 s).
        HangWatchdog.Start(Dispatcher);
        try
        {
            // Missing interface files, a data folder without write access or a missing WebView2 runtime: say so with
            // the way out and end, instead of an empty window or a raw error.
            if (StartupProblem.Check(AppContext.BaseDirectory, AppPaths.Root, () => Microsoft.Web.WebView2.Core.CoreWebView2Environment.GetAvailableBrowserVersionString(), out var offerDownload) is { } problem)
            {
                Log.Error("start-check", new InvalidOperationException(), offerDownload ? "webview2" : "files-or-folder");
                var title = Loc.T("EmberDeck konnte nicht starten", "EmberDeck could not start");
                if (!offerDownload) MessageBox.Show(problem, title, MessageBoxButton.OK, MessageBoxImage.Error);
                else if (MessageBox.Show(problem, title, MessageBoxButton.YesNo, MessageBoxImage.Warning) == MessageBoxResult.Yes)
                    try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(StartupProblem.WebView2Page) { UseShellExecute = true })?.Dispose(); }
                    catch (System.ComponentModel.Win32Exception open) { Log.Error("startup-webview2-page", open); }
                ReleaseInstance();
                Shutdown(1);
                return;
            }
            if (!AppPaths.Isolated) LauncherService.MigrateAutostart();
            // Started by Windows sign-in: "panel" only on the configured panel (if it is missing – unplugged, switched
            // off – wait a little for Windows to detect it, otherwise stay closed). With phones and tablets ("devices",
            // or "both" without its panel) EmberDeck starts hidden in the notification area when that is chosen (E14).
            var start = StartMode.Window;
            if (e.Args.Contains(LauncherService.AutostartArgument))
            {
                var remote = RemoteConfig.Load();
                var checks = UsageMode.PanelChecks(remote.Usage);
                start = UsageMode.Autostart(remote.Usage, remote.StartHidden, checks == 0 || await PanelPresentAsync(checks));
                if (start == StartMode.Exit) { Shutdown(); return; }
            }
            var main = new MainWindow(e.Args); MainWindow = main; main.ListenForShow(mutexName + ".Show");
            if (start == StartMode.Hidden) main.ShowHidden(); else main.ShowPlaced(); // a panel deck: placed on its panel first
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            // Without a window EmberDeck would stay as an invisible process holding the single-instance lock, and every
            // further start would seem to do nothing. Say what happened, free the lock and end.
            StartFailed(ex);
        }
    }
    /// <summary>The window could not be built (for example a data folder without write access): log, explain, release
    /// the single-instance lock and end with exit code 1.</summary>
    private void StartFailed(Exception error)
    {
        Log.Error("start", error);
        try
        {
            MessageBox.Show(Loc.T(
                $"EmberDeck konnte nicht starten ({error.GetType().Name}). Häufige Ursache: Der Datenordner ist nicht beschreibbar ({AppPaths.Root}). Rechte des Ordners prüfen oder EmberDeck neu installieren; Einzelheiten stehen in emberdeck.log im Datenordner.",
                $"EmberDeck could not start ({error.GetType().Name}). A common cause: the data folder cannot be written to ({AppPaths.Root}). Check the folder's permissions or reinstall EmberDeck; details are in emberdeck.log in the data folder."),
                "EmberDeck", MessageBoxButton.OK, MessageBoxImage.Error);
        }
        // No window possible either (the start error itself is already logged): only the log tells why nothing appeared.
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception) { Log.Warn("start-message", ex); }
        ReleaseInstance();
        Shutdown(1);
    }
    /// <summary>"0.26.0 all-users win26300": version, kind of installation, Windows build; no paths or names. A copy
    /// started with --no-agents ends with " no-agents".</summary>
    internal static string StartLine() => StartLine(AgentStart.Off);
    internal static string StartLine(bool agentsOff)
    {
        string kind;
        try { kind = AppPaths.Portable ? "portable" : AppPaths.Isolated ? "own-folder" : AppInfo.PerUser ? "per-user" : "all-users"; }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException) { kind = "unknown"; }
        return $"{AppInfo.Version} {kind} win{Environment.OSVersion.Version.Build}" + (agentsOff ? " no-agents" : "");
    }
    private void ReleaseInstance()
    {
        try { _instance?.ReleaseMutex(); } catch (Exception ex) when (ex is ApplicationException or ObjectDisposedException) { /* not held by this thread or already released: Windows frees it when the process ends */ }
        _instance?.Dispose(); _instance = null;
    }
    /// <summary>The configured panel is there (or none is configured); looked for <paramref name="checks"/> times, a second
    /// apart (30 for "panel": Windows may detect it late after signing in).</summary>
    private static async Task<bool> PanelPresentAsync(int checks)
    {
        var settings = new ProfileStore().Read()?["settings"];
        if (settings?["fullscreen"]?.GetValue<bool>() != true || settings["displayId"]?.GetValue<string>() is not { Length: > 0 } id) return true;
        for (var attempt = 0; attempt < checks; attempt++)
        {
            if (MonitorService.Resolve(id, MonitorService.Read()) != null) return true;
            await Task.Delay(1000);
        }
        if (checks > 1) Log.Warn("autostart", new InvalidOperationException("Das eingestellte Display ist nicht angeschlossen; EmberDeck bleibt geschlossen."));
        return false;
    }
    /// <summary>Windows shuts down, restarts or signs out (WM_QUERYENDSESSION, also seen without a window): the run
    /// marker goes before anything else, so a process Windows ends before OnExit does not count as an unexpected end.
    /// MainWindow.SessionHook does the same and sets it again when the end is cancelled.</summary>
    protected override void OnSessionEnding(SessionEndingCancelEventArgs e) { RunMarker.SessionEnding(); base.OnSessionEnding(e); }
    protected override void OnExit(ExitEventArgs e) { HangWatchdog.Stop(); if (_marked) RunMarker.End(); _instance?.Dispose(); base.OnExit(e); }
    /// <summary>The previous run of this data folder ended without OnExit (crash, power cut, ended in the task manager).</summary>
    public static bool LastRunUnclean { get; private set; }
    private bool _marked;}
