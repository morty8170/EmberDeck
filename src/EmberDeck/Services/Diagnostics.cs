using System.Diagnostics;
using System.Runtime.InteropServices;
using EmberDeck.Agents;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

public static class Diagnostics
{
    public static async Task<JsonObject> RunAsync()
    {
        var checks = new JsonObject();
        async Task Check(string name, Func<Task<object>> action)
        {
            try { checks[name] = JsonOptions.Node(new { passed = true, result = await action() }); }
            catch (Exception ex) { checks[name] = JsonOptions.Node(new { passed = false, error = ex.Message }); }
        }
        await Check("runtime", () => Task.FromResult<object>(new { os = RuntimeInformation.OSDescription, dotnet = Environment.Version.ToString(), architecture = RuntimeInformation.OSArchitecture.ToString(), app = AppInfo.Version }));
        await Check("webview", () => Task.FromResult<object>(CoreWebView2Environment.GetAvailableBrowserVersionString()));
        await Check("monitors", () => Task.FromResult<object>(MonitorService.Read()));
        await Check("audio", () => Task.FromResult<object>(new AudioService().Read()));
        await Check("media", async () => await new MediaService().ReadAsync());
        await Check("sensors", async () => await Task.Run<object>(() => { using var hardware = new HardwareService(); hardware.Read(); Thread.Sleep(500); return hardware.Read(); }));
        // The agent checks keep their requests and notifications in a temporary folder: they must never overwrite the
        // running EmberDeck's open approvals (pending-requests.json) or notifications.
        var scratch = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "EmberDeck.SelfTest." + Guid.NewGuid().ToString("N"))).FullName;
        try
        {
            await Check("codex", async () =>
            {
                var broker = new RequestBroker(scratch); using var codex = new CodexAdapter(broker, new NotificationCenter(scratch), scratch); await codex.ConnectAsync();
                var snapshot = codex.Snapshot(); var sessions = snapshot["sessions"]?.AsArray().Count ?? 0;
                return new { status = snapshot["status"]?.GetValue<string>(), authType = snapshot["account"]?["type"]?.GetValue<string>(), sessionCount = sessions, limitsAvailable = snapshot["limits"] != null, limits = snapshot["limits"]?.DeepClone() };
            });
            await Check("claude", async () =>
            {
                using var claude = new ClaudeAdapter(new RequestBroker(scratch), new NotificationCenter(scratch), "EmberDeck.Claude.Diagnostics." + Guid.NewGuid().ToString("N"));
                await claude.RefreshAsync(force: true);
                return ClaudeAdapter.SelfTestSummary(claude.Snapshot());
            });
        }
        finally { try { Directory.Delete(scratch, true); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* a folder in %TEMP% for this one check: left to Windows' temp clean-up */ } }
        using var process = Process.GetCurrentProcess();
        checks["process"] = JsonOptions.Node(new { workingSetMB = process.WorkingSet64 / 1048576d, cpuSeconds = process.TotalProcessorTime.TotalSeconds, measuredAt = DateTimeOffset.UtcNow });
        return checks;
    }
}
