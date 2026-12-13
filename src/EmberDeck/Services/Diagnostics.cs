using System.Diagnostics;
using System.Runtime.InteropServices;
using EmberDeck.Agents;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>
/// The command-line self-test (--self-test, Debug builds only). Like the diagnostic report it holds fixed fields only:
/// states, counts, versions and, for a failed check, the exception's type and code. Never an exception message, device
/// or monitor name, window title, track, account or path (those can carry personal data).
/// </summary>
public static class Diagnostics
{
    public static async Task<JsonObject> RunAsync()
    {
        var checks = new JsonObject();
        async Task Check(string name, Func<Task<object>> action)
        {
            try { checks[name] = JsonOptions.Node(new { passed = true, result = await action() }); }
            catch (Exception ex) { checks[name] = JsonOptions.Node(new { passed = false, error = Failure(ex) }); }
        }
        await Check("runtime", () => Task.FromResult<object>(new { os = RuntimeInformation.OSDescription, dotnet = Environment.Version.ToString(), architecture = RuntimeInformation.OSArchitecture.ToString(), app = AppInfo.Version }));
        await Check("webview", () => Task.FromResult<object>(CoreWebView2Environment.GetAvailableBrowserVersionString()));
        await Check("monitors", () => Task.FromResult(Monitors(MonitorService.Read())));
        await Check("audio", () => Task.FromResult(Audio(new AudioService().Read())));
        await Check("media", async () => Media(await new MediaService().ReadAsync()));
        await Check("sensors", async () => await Task.Run<object>(() => { using var hardware = new HardwareService(); hardware.Read(); Thread.Sleep(500); return Sensors(hardware.Read()); }));
        // The agent checks keep their requests and notifications in a temporary folder: they must never overwrite the
        // running EmberDeck's open approvals (pending-requests.json) or notifications.
        var scratch = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "EmberDeck.SelfTest." + Guid.NewGuid().ToString("N"))).FullName;
        try
        {
            await Check("codex", async () =>
            {
                var broker = new RequestBroker(scratch); using var codex = new CodexAdapter(broker, new NotificationCenter(scratch), scratch); await codex.ConnectAsync();
                return Codex(codex.Snapshot());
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

    /// <summary>A failed check: the exception's type and HRESULT only. Its message can name paths, devices or accounts.</summary>
    internal static object Failure(Exception error) => new { type = error.GetType().Name, code = error.HResult };

    /// <summary>Size, scaling, position role and touch per monitor; no device path or name.</summary>
    internal static object Monitors(IEnumerable<MonitorInfo> monitors) =>
        monitors.Select(m => new { width = m.Width, height = m.Height, scale = m.Scale, primary = m.Primary, portrait = m.Portrait, touch = m.Touch }).ToArray();

    /// <summary>How many devices and app sessions Windows audio reports; no device or app names.</summary>
    internal static object Audio(JsonNode? audio) => new { devices = Count(audio?["devices"]), sessions = Count(audio?["sessions"]) };

    /// <summary>Whether a player reports to Windows and what it allows; no title, artist, album, cover or app.</summary>
    internal static object Media(JsonNode? media) => new
    {
        available = Flag(media?["available"]), playing = Flag(media?["playing"]), sessions = Count(media?["sessions"]),
        controls = new { play = Flag(media?["controls"]?["play"]), next = Flag(media?["controls"]?["next"]), seek = Flag(media?["controls"]?["seek"]) },
    };

    /// <summary>How many sensors there are and how many have a value; no hardware names.</summary>
    internal static object Sensors(IReadOnlyCollection<SensorReading> sensors) => new { count = sensors.Count, withValue = sensors.Count(s => s.Value != null) };

    /// <summary>Codex' state as fixed fields; the sign-in type only when it looks like an identifier, no limits or sessions.</summary>
    internal static object Codex(JsonNode snapshot)
    {
        var authType = Text(snapshot["account"]?["type"]);
        return new
        {
            status = Report.CategoryChecks.CodexState(Text(snapshot["status"])),
            authType = authType is { Length: <= 20 } && authType.All(char.IsAsciiLetterOrDigit) ? authType : authType == null ? null : "other",
            sessionCount = (snapshot["sessions"] as JsonArray)?.Count ?? 0,
            limitsAvailable = snapshot["limits"] != null,
        };
    }

    private static int Count(JsonNode? node) => node is JsonArray array ? array.Count : 0;
    private static bool Flag(JsonNode? node) => node is JsonValue value && value.TryGetValue<bool>(out var flag) && flag;
    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}
