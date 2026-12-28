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
    public async Task TheScriptCopiesOfAnOlderVersionAreRenewedAndCurrentOnesLeftAlone()
    {
        var bridge = Path.Combine(_directory, "bridge"); string[] names = ["Claude-Observe.ps1", "Claude-Approve.ps1"];
        await RunScript("Configure-Claude.ps1", ["-BridgeDirectory", bridge, "-PipeName", "test-pipe", "-ApprovalPipeName", "test-approve", "-SettingsPath", Path.Combine(_directory, "settings.json")]);
        var written = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        foreach (var name in names) File.SetLastWriteTimeUtc(Path.Combine(bridge, name), written);
        ClaudeAdapter.RenewBridge(Path.GetDirectoryName(Script(names[0]))!, bridge);
        Assert.All(names, name => Assert.Equal(written, File.GetLastWriteTimeUtc(Path.Combine(bridge, name)))); // the same: not written
        File.AppendAllText(Path.Combine(bridge, names[0]), "# older");
        File.Delete(Path.Combine(bridge, names[1]));
        ClaudeAdapter.RenewBridge(Path.GetDirectoryName(Script(names[0]))!, bridge);
        Assert.All(names, name => Assert.Equal(File.ReadAllBytes(Script(name)), File.ReadAllBytes(Path.Combine(bridge, name))));
        Assert.Equal(2, Directory.GetFiles(bridge).Length);
    }

    [Fact]
    public async Task TheScriptsTellWhichAgentAsksAndOnlyTheKindOfWhatRunsInTheBackground()
    {
        var (adapter, broker, observe, approve) = Create(enabled: true);
        var id = Guid.NewGuid().ToString();
        JsonObject Stop(string tasks) => new() { ["session_id"] = id, ["cwd"] = _directory, ["hook_event_name"] = "Stop", ["background_tasks"] = JsonNode.Parse(tasks) };
        const string Agent = """[{"id":"t1","type":"subagent","status":"running","description":"secret plan"}]""", Shell = """[{"id":"t2","type":"shell","status":"running","description":"secret plan","command":"secret command"}]""";
        using (adapter)
        {
            var asks = JsonNode.Parse(Permission(id))!; asks["agent_id"] = "agent-1";
            var hook = StartScript(approve, asks.ToJsonString());
            Assert.Equal("agent-1", (await WaitForRequest(broker)).Payload["agent_id"]!.GetValue<string>());
            // The main agent's answer ends: first while the agent works on, then without one.
            await RunScript("Claude-Observe.ps1", ["-PipeName", observe], Stop(Agent).ToJsonString());
            await WaitUntil(() => adapter.Snapshot()["sessions"]![0]!["step"]?.GetValue<string>() == "Stop");
            await Task.Delay(300);
            Assert.False(Assert.Single(broker.Read()).Stale);
            await RunScript("Claude-Observe.ps1", ["-PipeName", observe], Stop("[]").ToJsonString());
            Assert.Equal("", (await Finish(hook)).Trim());
            await WaitUntil(() => broker.Read().Length == 0);
        }
        // Descriptions and command lines never leave Claude. (The script waits only 100 ms for the pipe: it is there before.)
        var name = "EmberDeck.Tests.FakeObserve." + Guid.NewGuid().ToString("N");
        await using var pipe = new NamedPipeServerStream(name, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
        using var reader = new StreamReader(pipe, new UTF8Encoding(false));
        async Task<string?> Receive() { await pipe.WaitForConnectionAsync(); return await reader.ReadLineAsync(); }
        var received = Receive();
        var stop = Stop(Shell); stop["agent_id"] = "agent-1";
        await RunScript("Claude-Observe.ps1", ["-PipeName", name], stop.ToJsonString());
        var sent = JsonNode.Parse((await received.WaitAsync(Hang.Limit))!)!["payload"]!;
        Assert.Equal("agent-1", sent["agent_id"]!.GetValue<string>());
        Assert.Equal("""[{"type":"shell"}]""", sent["background_tasks"]!.ToJsonString());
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
            // Without waiting for a decision: the script would hold Claude for almost two minutes, RunScript waits one.
            Assert.True(Hang.Limit < ClaudeAdapter.ExternalDecisionWindow);
            Assert.Equal("", (await RunScript("Claude-Approve.ps1", ["-PipeName", approve], Permission(id))).Trim());
            Assert.Empty(broker.Read());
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
        // 1. Nobody decides in time: no answer at all, and the card goes at once (no dead buttons).
        adapter.ExternalWindow = TimeSpan.FromSeconds(1);
        var hook = StartScript(approve, Permission(id));
        var request = await WaitForRequest(broker);
        Assert.Equal("", (await Finish(hook)).Trim());
        await WaitUntil(() => broker.Read().Length == 0);
        await Assert.ThrowsAnyAsync<Exception>(() => broker.AnswerAsync(request.Key, id, request.ConnectionId, JsonOptions.Node(new { choice = "accept" })));

        // 2. The session goes on in the terminal (an observed Stop): the card is withdrawn without a decision.
        adapter.ExternalWindow = ClaudeAdapter.ExternalDecisionWindow;
        hook = StartScript(approve, Permission(id));
        request = await WaitForRequest(broker);
        await RunScript("Claude-Observe.ps1", ["-PipeName", observe], JsonOptions.Node(new { session_id = id, cwd = _directory, hook_event_name = "Stop" }).ToJsonString());
        Assert.Equal("", (await Finish(hook)).Trim());
        await WaitUntil(() => broker.Read().Length == 0);

        // 3. EmberDeck ends while the request is open: never "deny", Claude asks itself. What became of it is unclear, so it
        // stays listed for a while after the restart.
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
        // The pipe is there before the script starts; it stays until the script has closed its end, so nothing is lost unread.
        await using var pipe = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
        var server = Task.Run(async () =>
        {
            await pipe.WaitForConnectionAsync();
            using var reader = new StreamReader(pipe, new UTF8Encoding(false), false, 8192, true);
            await using var writer = new StreamWriter(pipe, new UTF8Encoding(false), 8192, true) { AutoFlush = true };
            var line = await reader.ReadLineAsync();
            await writer.WriteLineAsync(ClaudeAdapter.ExternalAccepted);
            await writer.WriteLineAsync("""{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow","updatedPermissions":[{"type":"addRules"}]}}}""");
            try { await reader.ReadLineAsync(); } catch (IOException) { }
            return line;
        });
        Assert.Equal("", (await RunScript("Claude-Approve.ps1", ["-PipeName", name], Permission(id), patient: true)).Trim());
        var sent = JsonNode.Parse((await server.WaitAsync(Hang.Limit))!)!;
        Assert.Null(sent["transcript_path"]);
        Assert.Equal("git push", sent["tool_input"]!["command"]!.GetValue<string>());

        // A server that never confirms: the script stops waiting after a moment instead of holding Claude for minutes.
        // It holds the pipe until the script is gone, so only the script itself can end the wait (within RunScript's minute): once
        // the request is not even read, once it is read and nothing comes back.
        foreach (var reads in new[] { false, true })
        {
            var silent = "EmberDeck.Tests.FakeApprove." + Guid.NewGuid().ToString("N");
            await using var mute = new NamedPipeServerStream(silent, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
            var taken = Task.Run(async () =>
            {
                await mute.WaitForConnectionAsync();
                using var reader = new StreamReader(mute, new UTF8Encoding(false), false, 8192, true);
                return reads ? await reader.ReadLineAsync() : "";
            });
            Assert.Equal("", (await RunScript("Claude-Approve.ps1", ["-PipeName", silent], Permission(id))).Trim());
            Assert.Equal(reads, (await taken.WaitAsync(Hang.Limit))!.Contains("git push", StringComparison.Ordinal));
        }
    }

    private static Task WaitUntil(Func<bool> condition) => Hang.Until(condition);
    private static async Task<PendingRequest> WaitForRequest(RequestBroker broker)
    {
        PendingRequest? open = null;
        await Hang.Until(() => (open = broker.Read().FirstOrDefault(r => !r.Stale)) != null, "an approval request");
        return open!;
    }
    private static Process StartScript(string pipe, string input)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", HookScripts.PatientApproval, "-PipeName", pipe }) start.ArgumentList.Add(arg);
        var process = Process.Start(start)!;
        process.StandardInput.Write(input); process.StandardInput.Close();
        return process;
    }
    private static async Task<string> Finish(Process process)
    {
        var output = await process.StandardOutput.ReadToEndAsync().WaitAsync(Hang.Limit);
        await process.WaitForExitAsync();
        Assert.Equal(0, process.ExitCode);
        process.Dispose();
        return output;
    }
    private static async Task<string> RunScript(string name, string[] args, string? input = null, bool patient = false)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", patient ? HookScripts.PatientApproval : Script(name) }.Concat(args)) start.ArgumentList.Add(arg);
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync(); var errors = process.StandardError.ReadToEndAsync();
        if (input != null) await process.StandardInput.WriteAsync(input);
        process.StandardInput.Close();
        await process.WaitForExitAsync().WaitAsync(Hang.Limit);
        Assert.True(process.ExitCode == 0, await errors);
        return await output;
    }
}
