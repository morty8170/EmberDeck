using System.Windows;
using EmberDeck.Services;

namespace EmberDeck;

public partial class App : Application
{
    private Mutex? _instance;
    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        // Data folder first: everything below (profile, logs, WebView data) reads it.
        AppPaths.Configure(e.Args, AppContext.BaseDirectory);
        DispatcherUnhandledException += (_, args) => { Log.Error("ui", args.Exception); args.Handled = true; };
        AppDomain.CurrentDomain.UnhandledException += (_, args) => Log.Error("fatal", args.ExceptionObject as Exception ?? new Exception("Unknown fatal error"));
        if (e.Args.Contains("--self-test"))
        {
            var report = await EmberDeck.Services.Diagnostics.RunAsync();
            var output = e.Args.SkipWhile(x => x != "--report").Skip(1).FirstOrDefault();
            if (output != null) await File.WriteAllTextAsync(output, report.ToJsonString(JsonOptions.Pretty));
            Shutdown(0); return;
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
        if (!AppPaths.Isolated) LauncherService.MigrateAutostart();
        // Started by Windows sign-in: only on the configured panel. If it is missing (unplugged, switched
        // off), wait a little for Windows to detect it, otherwise stay closed.
        if (e.Args.Contains(LauncherService.AutostartArgument) && !await PanelPresentAsync()) { Shutdown(); return; }
        var main = new MainWindow(e.Args); MainWindow = main; main.ListenForShow(mutexName + ".Show"); main.Show();
    }
    private static async Task<bool> PanelPresentAsync()
    {
        var settings = new ProfileStore().Read()?["settings"];
        if (settings?["fullscreen"]?.GetValue<bool>() != true || settings["displayId"]?.GetValue<string>() is not { Length: > 0 } id) return true;
        for (var attempt = 0; attempt < 30; attempt++)
        {
            if (MonitorService.Resolve(id, MonitorService.Read()) != null) return true;
            await Task.Delay(1000);
        }
        Log.Error("autostart", new InvalidOperationException("Das eingestellte Display ist nicht angeschlossen; EmberDeck bleibt geschlossen."));
        return false;
    }
    protected override void OnExit(ExitEventArgs e) { _instance?.Dispose(); base.OnExit(e); }
}
