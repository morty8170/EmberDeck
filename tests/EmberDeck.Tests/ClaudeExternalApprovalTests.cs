using System.Diagnostics;
using System.IO.Pipes;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Opt-in approvals of external Claude sessions: off by default, one-time decisions only, and no decision at
/// all (Claude asks itself) whenever EmberDeck is off, closed, slow, or the session went on in the terminal.
/// Only test pipes, test folders and a test settings file; never the person's Claude configuration.</summary>
public sealed class ClaudeExternalApprovalTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.ClaudeExternalTests." + Guid.NewGuid().ToString("N"));
    public ClaudeExternalApprovalTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
    private static string Script(string name) => Path.Combine(AppContext.BaseDirectory, "scripts", name);
    private string Permission(string id, string command = "git push") =>
        JsonOptions.Node(new { session_id = id, cwd = _directory, hook_event_name = "PermissionRequest", tool_name = "Bash", tool_input = new { command }, transcript_path = "C:\\secret\\t.jsonl" }).ToJsonString();
    private (ClaudeAdapter Adapter, RequestBroker Broker, string Observe, string Approve) Create(bool enabled)
    {
        var broker = new RequestBroker(_directory);
        var observe = "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N");
        var approve = "EmberDeck.Tests.Approve." + Guid.NewGuid().ToString("N");
        var adapter = new ClaudeAdapter(broker, new NotificationCenter(_directory), observe, approve) { ExternalApprovalsEnabled = enabled };
        return (adapter, broker, observe, approve);
    }

    [Fact]
    public async Task SetupAddsTheApprovalHookOnlyOnRequestAndRemovesItAgain()
    {
        var path = Path.Combine(_directory, "settings.json");
        File.WriteAllText(path, """{"hooks":{"PermissionRequest":[{"hooks":[{"type":"command","command":"echo keep"}]}]}}""");
        var bridge = Path.Combine(_directory, "bridge");
        var approver = ClaudeAdapter.ApproverCommand(Path.Combine(Path.GetFullPath(bridge), "Claude-Approve.ps1"), "test-approve");
        string[] Commands(JsonNode settings) => settings["hooks"]?["PermissionRequest"]?.AsArray().SelectMany(e => e!["hooks"]!.AsArray()).Select(h => h!["command"]!.GetValue<string>()).ToArray() ?? [];
        string[] Base = ["-BridgeDirectory", bridge, "-PipeName", "test-pipe", "-ApprovalPipeName", "test-approve", "-SettingsPath", path];

        // Observation alone (the default): no approval hook, the person's own PermissionRequest hook stays.
        await RunScript("Configure-Claude.ps1", Base);
        var settings = JsonNode.Parse(File.ReadAllText(path))!;
        Assert.Equal(new[] { "echo keep" }, Commands(settings));
        Assert.False(ClaudeAdapter.ApprovalsState(settings, Path.Combine(Path.GetFullPath(bridge), "Claude-Approve.ps1"), "test-approve"));

        // Switched on: exactly the host's command with a 120 s timeout, observation not seen as an older form.
        var result = JsonNode.Parse(await RunScript("Configure-Claude.ps1", [.. Base, "-Approvals"]))!;
        Assert.True(result["approvals"]!.GetValue<bool>());
        settings = JsonNode.Parse(File.ReadAllText(path))!;
        Assert.Equal(new[] { "echo keep", approver }, Commands(settings));
        var entry = settings["hooks"]!["PermissionRequest"]!.AsArray().Single(e => e!["hooks"]![0]!["command"]!.GetValue<string>() == approver)!;
        Assert.Equal(120, entry["hooks"]![0]!["timeout"]!.GetValue<int>());
        Assert.StartsWith("\"" + AppPaths.PowerShell + "\" ", approver);
        Assert.True(ClaudeAdapter.ApprovalsState(settings, Path.Combine(Path.GetFullPath(bridge), "Claude-Approve.ps1"), "test-approve"));
        Assert.False(ClaudeAdapter.ObservationState(settings, Path.Combine(Path.GetFullPath(bridge), "Claude-Observe.ps1"), "test-pipe").Legacy);
        Assert.True(File.Exists(Path.Combine(bridge, "Claude-Approve.ps1")));

        // Running again without the switch (e.g. the observation is renewed) removes it; -Disable removes everything.
        await RunScript("Configure-Claude.ps1", [.. Base, "-Approvals"]);
        await RunScript("Configure-Claude.ps1", Base);
        Assert.Equal(new[] { "echo keep" }, Commands(JsonNode.Parse(File.ReadAllText(path))!));
        await RunScript("Configure-Claude.ps1", [.. Base, "-Approvals"]);
        await RunScript("Configure-Claude.ps1", [.. Base, "-Disable"]);
        Assert.DoesNotContain("powershell", File.ReadAllText(path), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task WithoutEmberDeckOrSwitchedOffTheScriptGivesNoDecision()
    {
        var id = Guid.NewGuid().ToString();
        var missing = await RunScript("Claude-Approve.ps1", ["-PipeName", "missing-" + Guid.NewGuid().ToString("N")], Permission(id));
        Assert.Equal("", missing.Trim());

        var (adapter, broker, _, approve) = Create(enabled: false);
        using (adapter)
        {
            var watch = Stopwatch.StartNew();
            Assert.Equal("", (await RunScript("Claude-Approve.ps1", ["-PipeName", approve], Permission(id))).Trim());
            Assert.Empty(broker.Read());
            Assert.True(watch.Elapsed < TimeSpan.FromSeconds(15));
        }
    }

    [Fact]
    public async Task ThePanelAllowsOnceOrDeclinesWithFullDetails()
    {
        var (adapter, broker, _, approve) = Create(enabled: true);
        using (adapter)
        {
            var id = Guid.NewGuid().ToString();
            var hook = StartScript(approve, Permission(id, "git push --force"));
            var request = await WaitForRequest(broker);
            Assert.Equal(ClaudeAdapter.ExternalConnection(id), request.ConnectionId);
            Assert.Equal(new[] { "accept", "decline" }, request.Choices);
            Assert.True(request.Payload["external"]!.GetValue<bool>());
            Assert.Equal("git push --force", request.Payload["tool_input"]!["command"]!.GetValue<string>());
            Assert.Equal(_directory, request.Project);
            // Only documented fields: nothing else from Claude's input (like the transcript path) is kept.
            Assert.Null(request.Payload["transcript_path"]);
            Assert.Equal("waiting", adapter.Snapshot()["sessions"]!.AsArray().Single()!["status"]!.GetValue<string>());
            await broker.AnswerAsync(request.Key, id, request.ConnectionId, JsonOptions.Node(new { choice = "accept" }));
            var output = await Finish(hook);
            var decision = JsonNode.Parse(output)!["hookSpecificOutput"]!["decision"]!;
            Assert.Equal("allow", decision["behavior"]!.GetValue<string>());
            Assert.Null(decision["updatedPermissions"]);

            hook = StartScript(approve, Permission(id));
            request = await WaitForRequest(broker);
            await broker.AnswerAsync(request.Key, id, request.ConnectionId, JsonOptions.Node(new { choice = "decline" }));
            Assert.Contains("\"behavior\":\"deny\"", await Finish(hook));
            Assert.True(adapter.Snapshot()["approvalsEnabled"]!.GetValue<bool>());
        }
    }

    [Fact]
    public async Task TimeoutTerminalDecisionAndAppEndGiveNoDecisionAndWithdrawTheCard()
    {
        var (adapter, broker, observe, approve) = Create(enabled: true);
        var id = Guid.NewGuid().ToString();
        // 1. Nobody decides in time: no answer at all, and the card goes stale.
        adapter.ExternalWindow = TimeSpan.FromSeconds(1);
        var hook = StartScript(approve, Permission(id));
        var request = await WaitForRequest(broker);
        Assert.Equal("", (await Finish(hook)).Trim());
        await WaitUntil(() => broker.Read().Single(r => r.Key == request.Key).Stale);
        await Assert.ThrowsAnyAsync<Exception>(() => broker.AnswerAsync(request.Key, id, request.ConnectionId, JsonOptions.Node(new { choice = "accept" })));

        // 2. The session goes on in the terminal (an observed Stop): the card is withdrawn without a decision.
        adapter.ExternalWindow = ClaudeAdapter.ExternalDecisionWindow;
        hook = StartScript(approve, Permission(id));
        request = await WaitForRequest(broker);
        await RunScript("Claude-Observe.ps1", ["-PipeName", observe], JsonOptions.Node(new { session_id = id, cwd = _directory, hook_event_name = "Stop" }).ToJsonString());
        Assert.Equal("", (await Finish(hook)).Trim());
        await WaitUntil(() => broker.Read().Single(r => r.Key == request.Key).Stale);

        // 3. EmberDeck ends while the request is open: never "deny", Claude asks itself.
        hook = StartScript(approve, Permission(id));
        request = await WaitForRequest(broker);
        adapter.Dispose();
        Assert.Equal("", (await Finish(hook)).Trim());
        Assert.True(broker.Read().Single(r => r.Key == request.Key).Stale);
    }

    [Fact]
    public async Task OwnSessionsUnknownProjectsAndOversizedRequestsAreNotTakenOver()
    {
        var (adapter, broker, _, approve) = Create(enabled: true);
        using (adapter)
        {
            var own = Guid.NewGuid().ToString();
            adapter.TrackOwnedSession(own, _directory, headless: false);
            Assert.Equal("", (await RunScript("Claude-Approve.ps1", ["-PipeName", approve], Permission(own))).Trim());
            var gone = JsonOptions.Node(new { session_id = Guid.NewGuid().ToString(), cwd = Path.Combine(_directory, "missing"), hook_event_name = "PermissionRequest", tool_name = "Bash", tool_input = new { command = "ls" } }).ToJsonString();
            Assert.Equal("", (await RunScript("Claude-Approve.ps1", ["-PipeName", approve], gone)).Trim());
            Assert.Equal("", (await RunScript("Claude-Approve.ps1", ["-PipeName", approve], Permission(Guid.NewGuid().ToString(), new string('x', 300_000)))).Trim());
            Assert.Empty(broker.Read());
        }
        Assert.Null(ClaudeAdapter.ExternalRequest(JsonNode.Parse("""{"hook_event_name":"PreToolUse","session_id":"s","cwd":"C:\\p","tool_name":"Bash"}""")));
        Assert.Null(ClaudeAdapter.ExternalRequest(JsonNode.Parse("""{"hook_event_name":"PermissionRequest","session_id":"s","cwd":"\\\\server\\share","tool_name":"Bash"}""")));
        Assert.Null(ClaudeAdapter.ExternalRequest(JsonNode.Parse("""{"hook_event_name":"PermissionRequest","session_id":"s","cwd":"C:\\p","tool_name":"Bash","tool_input":"rm"}""")));
    }

    [Fact]
    public async Task TheScriptIgnoresAMissingConfirmationAndNeverPassesOnAlwaysAllow()
    {
        var id = Guid.NewGuid().ToString();
        // A server that takes the request but sends an "always allow" (updatedPermissions): nothing reaches Claude.
        var name = "EmberDeck.Tests.FakeApprove." + Guid.NewGuid().ToString("N");
        var server = Task.Run(async () =>
        {
            await using var pipe = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
            await pipe.WaitForConnectionAsync();
            using var reader = new StreamReader(pipe, new UTF8Encoding(false), false, 8192, true);
            await using var writer = new StreamWriter(pipe, new UTF8Encoding(false), 8192, true) { AutoFlush = true };
            var line = await reader.ReadLineAsync();
            await writer.WriteLineAsync(ClaudeAdapter.ExternalAccepted);
            await writer.WriteLineAsync("""{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow","updatedPermissions":[{"type":"addRules"}]}}}""");
            await Task.Delay(500);
            return line;
        });
        Assert.Equal("", (await RunScript("Claude-Approve.ps1", ["-PipeName", name], Permission(id))).Trim());
        var sent = JsonNode.Parse((await server)!)!;
        Assert.Null(sent["transcript_path"]);
        Assert.Equal("git push", sent["tool_input"]!["command"]!.GetValue<string>());

        // A server that never confirms: the script stops waiting after a moment instead of holding Claude for minutes.
        var silent = "EmberDeck.Tests.FakeApprove." + Guid.NewGuid().ToString("N");
        var hold = Task.Run(async () =>
        {
            await using var pipe = new NamedPipeServerStream(silent, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
            await pipe.WaitForConnectionAsync();
            await Task.Delay(TimeSpan.FromSeconds(12));
        });
        var watch = Stopwatch.StartNew();
        Assert.Equal("", (await RunScript("Claude-Approve.ps1", ["-PipeName", silent], Permission(id))).Trim());
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(10), watch.Elapsed.ToString());
        await hold;
    }

    private static async Task WaitUntil(Func<bool> condition)
    {
        for (var i = 0; i < 200 && !condition(); i++) await Task.Delay(50);
        Assert.True(condition());
    }
    private static async Task<PendingRequest> WaitForRequest(RequestBroker broker)
    {
        for (var i = 0; i < 300; i++) { if (broker.Read().FirstOrDefault(r => !r.Stale) is { } open) return open; await Task.Delay(50); }
        throw new TimeoutException("No approval request arrived.");
    }
    private static Process StartScript(string pipe, string input)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", Script("Claude-Approve.ps1"), "-PipeName", pipe }) start.ArgumentList.Add(arg);
        var process = Process.Start(start)!;
        process.StandardInput.Write(input); process.StandardInput.Close();
        return process;
    }
    private static async Task<string> Finish(Process process)
    {
        var output = await process.StandardOutput.ReadToEndAsync().WaitAsync(TimeSpan.FromSeconds(30));
        await process.WaitForExitAsync();
        Assert.Equal(0, process.ExitCode);
        process.Dispose();
        return output;
    }
    private static async Task<string> RunScript(string name, string[] args, string? input = null)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", Script(name) }.Concat(args)) start.ArgumentList.Add(arg);
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync(); var errors = process.StandardError.ReadToEndAsync();
        if (input != null) await process.StandardInput.WriteAsync(input);
        process.StandardInput.Close();
        await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(30));
        Assert.True(process.ExitCode == 0, await errors);
        return await output;
    }
}
