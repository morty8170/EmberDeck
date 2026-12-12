using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Claude hooks: fewer events per session, no decision in the terminal without EmberDeck, answers that only
/// count once they reached the hook, and the terminal start without PowerShell.</summary>
public sealed class ClaudeHookTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.ClaudeHookTests." + Guid.NewGuid().ToString("N"));
    public ClaudeHookTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
    private static string HookScript => Path.Combine(AppContext.BaseDirectory, "scripts", "Claude-Hook.ps1");

    [Fact]
    public async Task ObservationNoLongerHooksToolEventsAndOlderEntriesAreReplaced()
    {
        var path = Path.Combine(_directory, "settings.json");
        var bridge = Path.Combine(Path.GetFullPath(Path.Combine(_directory, "bridge")), "Claude-Observe.ps1");
        var current = ClaudeAdapter.ObserverCommand(bridge, "test-pipe", "Hook");
        // The form until now: EmberDeck's command on every event, including the tool events, next to a user hook.
        var hooks = new JsonObject();
        foreach (var name in ClaudeAdapter.ObservedEvents.Concat(ClaudeAdapter.RetiredObservedEvents))
            hooks[name] = new JsonArray(new JsonObject { ["hooks"] = new JsonArray(new JsonObject { ["type"] = "command", ["command"] = current, ["timeout"] = 3 }) });
        hooks["PreToolUse"]!.AsArray().Add(new JsonObject { ["hooks"] = new JsonArray(new JsonObject { ["type"] = "command", ["command"] = "echo keep" }) });
        var old = new JsonObject { ["hooks"] = hooks };
        Assert.True(ClaudeAdapter.ObservationState(old, bridge, "test-pipe").Legacy);
        File.WriteAllText(path, old.ToJsonString());
        await RunScript("Configure-Claude.ps1", ["-BridgeDirectory", Path.Combine(_directory, "bridge"), "-PipeName", "test-pipe", "-SettingsPath", path]);
        var configured = JsonNode.Parse(File.ReadAllText(path))!;
        string[] Commands(string name) => configured["hooks"]![name]?.AsArray().SelectMany(e => e!["hooks"]!.AsArray()).Select(h => h!["command"]!.GetValue<string>()).ToArray() ?? [];
        foreach (var name in ClaudeAdapter.ObservedEvents) Assert.Contains(current, Commands(name));
        Assert.Null(configured["hooks"]!["PostToolUse"]);
        Assert.Null(configured["hooks"]!["PermissionRequest"]);
        Assert.Equal(new[] { "echo keep" }, Commands("PreToolUse"));
        var state = ClaudeAdapter.ObservationState(configured, bridge, "test-pipe");
        Assert.True(state.Enabled); Assert.False(state.Legacy);
    }

    [Fact]
    public void HeadlessPluginOnlyHooksApprovalsAndQuestionsTerminalKeepsAll()
    {
        Assert.Equal(new[] { "PreToolUse", "Notification" }, ClaudeAdapter.PluginEvents(headless: true));
        var terminal = ClaudeAdapter.PluginHooks("cmd", headless: false)["hooks"]!.AsObject();
        Assert.Contains("PermissionRequest", terminal.Select(p => p.Key));
        Assert.Contains("Stop", terminal.Select(p => p.Key));
        var headless = ClaudeAdapter.PluginHooks("cmd", headless: true)["hooks"]!.AsObject();
        Assert.Equal(2, headless.Count);
        Assert.Equal(600, headless["PreToolUse"]![0]!["hooks"]![0]!["timeout"]!.GetValue<int>());
    }

    [Fact]
    public async Task TerminalHookGivesNoDecisionWithoutEmberDeckHeadlessDenies()
    {
        var missing = "missing-" + Guid.NewGuid().ToString("N");
        var permission = JsonOptions.Node(new { session_id = "s", cwd = _directory, hook_event_name = "PermissionRequest" }).ToJsonString();
        // Until now a terminal session got "deny" when EmberDeck was closed or slow, instead of Claude's own dialog.
        Assert.Equal("{}", (await RunScript("Claude-Hook.ps1", [.. ClaudeAdapter.HookArguments(HookScript, missing, failClosed: false)[^3..]], permission)).Trim());
        Assert.Contains("\"behavior\":\"deny\"", await RunScript("Claude-Hook.ps1", [.. ClaudeAdapter.HookArguments(HookScript, missing, failClosed: true)[^3..]], permission));
        Assert.Equal("{}", ClaudeAdapter.FallbackAnswer("PermissionRequest", headless: false));
        Assert.Contains("deny", ClaudeAdapter.FallbackAnswer("PreToolUse", headless: true));
        Assert.EndsWith("-Interactive", ClaudeAdapter.HookCommand(HookScript, missing, false));
    }

    [Fact]
    public async Task AnswerReachesTheHookAndAClosedHookMakesItsRequestStale()
    {
        var broker = new RequestBroker(_directory);
        using var adapter = new ClaudeAdapter(broker, new NotificationCenter(_directory), "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"));
        var id = Guid.NewGuid().ToString();
        adapter.TrackOwnedSession(id, _directory, headless: false);
        var permission = JsonOptions.Node(new { session_id = id, cwd = _directory, hook_event_name = "PermissionRequest", tool_name = "Bash" }).ToJsonString();

        // 1. The person allows: the answer is written to the hook by the broker's reply.
        var hook = StartScript(["-PipeName", adapter.ApprovalPipe, "-Interactive"], permission);
        var request = await WaitForRequest(broker);
        await broker.AnswerAsync(request.Key, id, id, JsonOptions.Node(new { choice = "accept" }));
        Assert.Contains("\"behavior\":\"allow\"", await Finish(hook));

        // 2. The hook goes away (Claude cancelled, terminal closed): exactly this request becomes stale, and an answer
        // afterwards fails visibly instead of reporting success.
        hook = StartScript(["-PipeName", adapter.ApprovalPipe, "-Interactive"], permission);
        request = await WaitForRequest(broker);
        hook.Kill(true); await hook.WaitForExitAsync();
        for (var i = 0; i < 100 && !broker.Read().Single(r => r.Key == request.Key).Stale; i++) await Task.Delay(50);
        Assert.True(broker.Read().Single(r => r.Key == request.Key).Stale);
        await Assert.ThrowsAnyAsync<Exception>(() => broker.AnswerAsync(request.Key, id, id, JsonOptions.Node(new { choice = "accept" })));
        hook.Dispose();
    }

    [Fact]
    public async Task TerminalStartPassesTheTaskUnchangedWithoutPowerShell()
    {
        const string prompt = "Fix \"foo bar\" now\nzweite Zeile mit \\\"Backslash\\\" und \\\\Pfad\\ am Ende\\";
        var start = ClaudeAdapter.TerminalStart(@"C:\claude\claude.exe", _directory, Path.Combine(_directory, "plugin"), "id-1", prompt);
        Assert.False(start.UseShellExecute);
        Assert.False(start.CreateNoWindow);
        Assert.Equal(prompt, start.ArgumentList[^1]);
        Assert.Equal("--", start.ArgumentList[^2]);
        // Round trip through Windows' own argument splitting: a program receives exactly these arguments.
        var output = Path.Combine(_directory, "args.json");
        var echo = Path.Combine(_directory, "echo.ps1");
        File.WriteAllText(echo, "[IO.File]::WriteAllText('" + output.Replace("'", "''") + "', (ConvertTo-Json -Compress -InputObject @([Environment]::GetCommandLineArgs())), [Text.UTF8Encoding]::new($false))", new UTF8Encoding(true));
        var probe = ClaudeAdapter.TerminalStart(AppPaths.PowerShell, _directory, Path.Combine(_directory, "plugin"), "id-1", prompt);
        probe.CreateNoWindow = true;
        foreach (var (arg, index) in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", echo }.Select((a, i) => (a, i))) probe.ArgumentList.Insert(index, arg);
        using (var process = Process.Start(probe)!) await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(20));
        var args = JsonNode.Parse(File.ReadAllText(output))!.AsArray().Select(a => a!.GetValue<string>()).ToArray();
        Assert.Equal(prompt, args[^1]);
        Assert.Equal("--", args[^2]);
        Assert.Equal(new[] { "--plugin-dir", Path.Combine(_directory, "plugin"), "--session-id", "id-1", "--name", "EmberDeck" }, args[^8..^2]);
    }

    [Fact]
    public void ClosedTerminalEndsItsSessionAndRemovesTheHookFolder()
    {
        var broker = new RequestBroker(_directory);
        using var adapter = new ClaudeAdapter(broker, new NotificationCenter(_directory), "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"));
        var id = Guid.NewGuid().ToString();
        adapter.TrackOwnedSession(id, _directory, headless: false);
        var plugin = Directory.CreateDirectory(Path.Combine(_directory, "claude-hooks", id, "hooks")).Parent!.FullName;
        broker.Add("Claude Code", id, id, _directory, "PermissionRequest", new JsonObject(), ["accept", "decline"], _ => Task.CompletedTask);
        adapter.TerminalEnded(id, plugin, null);
        var session = adapter.Snapshot()["sessions"]!.AsArray().Single()!;
        Assert.Equal("ended", session["status"]!.GetValue<string>());
        Assert.False(Directory.Exists(plugin));
        Assert.All(broker.Read(), r => Assert.True(r.Stale));
    }

    [Fact]
    public void HeadlessResultCarriesTurnTokensAndNotifies()
    {
        var notifications = new NotificationCenter(_directory);
        using var adapter = new ClaudeAdapter(new RequestBroker(_directory), notifications, "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"));
        var id = Guid.NewGuid().ToString();
        adapter.TrackOwnedSession(id, _directory, headless: true);
        adapter.ApplyStream(id, JsonNode.Parse("""{"type":"result","is_error":false,"uuid":"u1","usage":{"input_tokens":12,"cache_read_input_tokens":3000,"cache_creation_input_tokens":200,"output_tokens":345},"total_cost_usd":1.5}"""));
        var session = adapter.Snapshot()["sessions"]!.AsArray().Single()!;
        Assert.Equal("completed", session["status"]!.GetValue<string>());
        Assert.Equal(3212, session["usage"]!["inputTokens"]!.GetValue<long>());
        Assert.Equal(345, session["usage"]!["outputTokens"]!.GetValue<long>());
        Assert.DoesNotContain("cost", session.ToJsonString());
        Assert.Single(notifications.Read());
        Assert.Null(ClaudeAdapter.ResultUsage(JsonNode.Parse("""{"input_tokens":"12","output_tokens":3}""")));
    }

    private static async Task<PendingRequest> WaitForRequest(RequestBroker broker)
    {
        for (var i = 0; i < 200; i++) { if (broker.Read().FirstOrDefault(r => !r.Stale) is { } open) return open; await Task.Delay(50); }
        throw new TimeoutException("No approval request arrived.");
    }
    private static Process StartScript(string[] args, string input)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", HookScript }.Concat(args)) start.ArgumentList.Add(arg);
        var process = Process.Start(start)!;
        process.StandardInput.Write(input); process.StandardInput.Close();
        return process;
    }
    private static async Task<string> Finish(Process process)
    {
        var output = await process.StandardOutput.ReadToEndAsync().WaitAsync(TimeSpan.FromSeconds(20));
        await process.WaitForExitAsync(); process.Dispose();
        return output;
    }
    private static async Task<string> RunScript(string name, string[] args, string? input = null)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", Path.Combine(AppContext.BaseDirectory, "scripts", name) }.Concat(args)) start.ArgumentList.Add(arg);
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync(); var errors = process.StandardError.ReadToEndAsync();
        if (input != null) await process.StandardInput.WriteAsync(input);
        process.StandardInput.Close();
        await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(20));
        Assert.True(process.ExitCode == 0, await errors);
        return await output;
    }
}
