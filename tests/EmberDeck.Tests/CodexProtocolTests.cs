using System.IO.Pipes;
using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Codex protocol against a simulated app server (stream pair instead of a process), bounded session lists,
/// coalesced agent updates and a self-test without account data.</summary>
public sealed class CodexProtocolTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.CodexProtocolTests." + Guid.NewGuid().ToString("N"));
    public CodexProtocolTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }

    /// <summary>A simulated app server: Codex writes to <see cref="Server"/>, EmberDeck's messages arrive in <see cref="Sent"/>.</summary>
    private sealed class FakeServer
    {
        // Two in-process anonymous pipes: server -> adapter and adapter -> server.
        private readonly AnonymousPipeServerStream _toAdapter = new(PipeDirection.Out), _fromAdapter = new(PipeDirection.In);
        public TextReader AdapterReads { get; }
        public TextWriter AdapterWrites { get; }
        private readonly StreamWriter _server;
        private readonly StreamReader _sent;
        public FakeServer()
        {
            AdapterReads = new StreamReader(new AnonymousPipeClientStream(PipeDirection.In, _toAdapter.ClientSafePipeHandle));
            AdapterWrites = new StreamWriter(new AnonymousPipeClientStream(PipeDirection.Out, _fromAdapter.ClientSafePipeHandle)) { AutoFlush = true };
            _server = new StreamWriter(_toAdapter) { AutoFlush = true }; _sent = new StreamReader(_fromAdapter);
        }
        public Task Send(string json) => _server.WriteLineAsync(json);
        public async Task<JsonNode> Next() => JsonNode.Parse((await Task.Run(() => _sent.ReadLine()).WaitAsync(Hang.Limit))!)!;
        public void Close() => _server.Dispose();
    }

    private (CodexAdapter Adapter, RequestBroker Broker, NotificationCenter Notifications, FakeServer Server, string Thread) Connect()
    {
        var thread = Guid.NewGuid().ToString();
        File.WriteAllText(Path.Combine(_directory, "codex-managed.json"), $$$"""[{"id":"{{{thread}}}","title":"Task","cwd":"C:\\project","status":"completed"}]""");
        var broker = new RequestBroker(_directory); var notifications = new NotificationCenter(_directory);
        // Installed, wherever the tests run: without a program a lost connection is rightly called "Nicht installiert".
        var adapter = new CodexAdapter(broker, notifications, _directory, null, () => @"C:\Example\codex.exe");
        var server = new FakeServer();
        adapter.AttachForTest(server.AdapterReads, server.AdapterWrites);
        return (adapter, broker, notifications, server, thread);
    }
    private static async Task<T> Until<T>(Func<T?> read) where T : class
    {
        T? value = null;
        await Hang.Until(() => (value = read()) != null);
        return value!;
    }

    [Fact]
    public async Task WeeklyAccountBudgetIsNotOverwrittenByModelLimits()
    {
        var (adapter, broker, _, server, thread) = Connect();
        using var _ = adapter;
        await server.Send("""{"method":"account/rateLimits/updated","params":{"rateLimits":{"limitId":"other"},"rateLimitsByLimitId":{"codex":{"limitId":"codex","planType":"pro","primary":{"windowDurationMins":10080,"usedPercent":38}}}}}""");
        await server.Send("""{"method":"account/rateLimits/updated","params":{"rateLimits":{"limitId":"model","primary":{"windowDurationMins":300}}}}""");
        // A subsequent message proves the adapter has handled both updates.
        await server.Send($$$"""{"id":7,"method":"item/commandExecution/requestApproval","params":{"threadId":"{{{thread}}}","itemId":"i1","command":"ls"}}""");
        await Until(() => broker.Read().FirstOrDefault());
        var limits = adapter.Snapshot()["limits"]!["rateLimits"]!;
        Assert.Equal("pro", limits["planType"]!.GetValue<string>());
        Assert.Equal(10080, limits["primary"]!["windowDurationMins"]!.GetValue<int>());
        Assert.Null(limits["secondary"]);
    }

    [Theory]
    [InlineData("""{"method":"account/rateLimits/updated","params":{"rateLimitsByLimitId":[]}}""")]
    [InlineData("""{"method":"account/rateLimits/updated","params":{"rateLimitsByLimitId":"codex","rateLimits":7}}""")]
    [InlineData("""{"method":"account/rateLimits/updated","params":[1,2]}""")]
    [InlineData("""{"method":"turn/started","params":{"threadId":5}}""")]
    [InlineData("""{"method":3}""")]
    [InlineData("""[1,2]""")]
    [InlineData("""not json""")]
    public async Task AMessageInAnUnexpectedFormDoesNotEndTheConnection(string message)
    {
        var (adapter, broker, _, server, thread) = Connect();
        using var _ = adapter;
        await server.Send("""{"method":"account/rateLimits/updated","params":{"rateLimits":{"limitId":"codex","primary":{"windowDurationMins":300,"usedPercent":12}}}}""");
        await server.Send(message);
        await server.Send($$$"""{"id":7,"method":"item/commandExecution/requestApproval","params":{"threadId":"{{{thread}}}","itemId":"i1","command":"ls"}}""");
        await Until(() => broker.Read().FirstOrDefault(r => !r.Stale));
        Assert.Equal("Verbunden", adapter.Status);
        Assert.Equal(12, adapter.Snapshot()["limits"]!["rateLimits"]!["primary"]!["usedPercent"]!.GetValue<int>()); // the last good value stays
    }

    [Fact]
    public async Task AnUnreadableRequestIsDeclinedInsteadOfLeavingCodexWaiting()
    {
        var (adapter, broker, _, server, _) = Connect();
        using var _ = adapter;
        await server.Send("""{"id":9,"method":"item/commandExecution/requestApproval","params":{"threadId":5}}""");
        var answer = await server.Next();
        Assert.Equal(9, answer["id"]!.GetValue<int>());
        Assert.Equal(-32602, answer["error"]!["code"]!.GetValue<int>());
        Assert.Empty(broker.Read());
        Assert.Equal("Verbunden", adapter.Status);
    }

    [Fact]
    public void ALimitProbesProblemIsNamedAndEndsWithTheNextLimits()
    {
        using var adapter = new ClaudeAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"));
        var limits = JsonOptions.Node(new { rateLimitType = "five_hour", utilization = .2, resetsAt = DateTimeOffset.UtcNow.AddHours(1).ToUnixTimeSeconds() });
        (bool Empty, string? Error) Problem() { var s = adapter.Snapshot(); return (s["limitsProbeEmpty"]!.GetValue<bool>(), s["limitsProbeError"]?.GetValue<string>()); }
        Assert.Equal((false, null), Problem());
        foreach (var (problem, expected) in new[] { ("empty", (true, (string?)null)), ("timeout", (false, "timeout")), ("failed", (false, "failed")) })
        {
            // Limits from before the probe do not hide its problem.
            Assert.True(adapter.ApplyRateLimits(limits));
            adapter.LimitsProbeForTest(DateTimeOffset.UtcNow.AddSeconds(1), problem);
            Assert.Equal(expected, Problem());
            adapter.LimitsProbeForTest(DateTimeOffset.UtcNow.AddSeconds(-1), problem);
            Assert.True(adapter.ApplyRateLimits(limits)); // a task or the status line delivers them after all
            Assert.Equal((false, null), Problem());
        }
        // A status line without limits is no delivery: what was known before the probe stays, and so does its problem.
        adapter.ApplyObservedForTest(JsonOptions.Node(new { session_id = "observed", cwd = _directory, hook_event_name = "SessionStart" }));
        adapter.LimitsProbeForTest(DateTimeOffset.UtcNow.AddSeconds(1), "empty");
        adapter.ApplyStatusLineForTest(JsonOptions.Node(new { session_id = "observed", cwd = _directory }));
        Assert.Equal((true, null), Problem());
    }

    [Fact]
    public async Task ApprovalIsAnsweredOverTheConnectionAndResolvedElsewhereGoes()
    {
        var (adapter, broker, _, server, thread) = Connect();
        using var _ = adapter;
        await server.Send($$$"""{"id":7,"method":"item/commandExecution/requestApproval","params":{"threadId":"{{{thread}}}","itemId":"i1","command":"ls"}}""");
        var request = await Until(() => broker.Read().FirstOrDefault(r => !r.Stale));
        await broker.AnswerAsync(request.Key, thread, request.ConnectionId, JsonOptions.Node(new { choice = "decline" }));
        var answer = await server.Next();
        Assert.Equal(7, answer["id"]!.GetValue<int>());
        Assert.Equal("decline", answer["result"]!["decision"]!.GetValue<string>());

        // Answered in another client: Codex reports serverRequest/resolved and the card goes at once.
        await server.Send($$$"""{"id":"r-8","method":"item/commandExecution/requestApproval","params":{"threadId":"{{{thread}}}","itemId":"i2","command":"dir"}}""");
        var second = await Until(() => broker.Read().FirstOrDefault(r => !r.Stale));
        await server.Send($$$"""{"method":"serverRequest/resolved","params":{"threadId":"{{{thread}}}","requestId":"r-8"}}""");
        await Until(() => broker.Read().Length == 0 ? "gone" : null);
        await Assert.ThrowsAsync<InvalidOperationException>(() => broker.AnswerAsync(second.Key, thread, second.ConnectionId, JsonOptions.Node(new { choice = "accept" })));
    }

    [Fact]
    public async Task UnsupportedRequestIsDeclinedVisibly()
    {
        var (adapter, broker, notifications, server, thread) = Connect();
        using var _ = adapter;
        await server.Send($$$"""{"id":3,"method":"item/permissions/requestApproval","params":{"threadId":"{{{thread}}}","permissions":["network"]}}""");
        var error = await server.Next();
        Assert.Equal(-32601, error["error"]!["code"]!.GetValue<int>());
        Assert.Empty(broker.Read());
        var notice = Assert.Single(notifications.Read());
        Assert.Contains("item/permissions/requestApproval", notice.Message);
    }

    [Fact]
    public async Task AFinishedTaskIsReportedOncePerThreadAndGoesWithTheNextOne()
    {
        var (adapter, _, notifications, server, thread) = Connect();
        using var _ = adapter;
        void Turn(string kind, string turn) => adapter.HandleEvent("turn/" + kind, JsonNode.Parse($$$"""{"threadId":"{{{thread}}}","turn":{"id":"{{{turn}}}","status":"completed"}}""")!);
        await server.Send($$$"""{"id":3,"method":"item/permissions/requestApproval","params":{"threadId":"{{{thread}}}"}}""");
        await server.Next();
        Turn("completed", "t1"); Turn("completed", "t2");
        Assert.Equal("codex:" + thread + ":t2", Assert.Single(notifications.Read(), n => n.Title == "Aufgabe beendet").Id);
        Turn("started", "t3");
        // The declined request is a message of its own: it stays until it is read.
        Assert.Contains(":unsupported:", Assert.Single(notifications.Read()).Id);
    }

    [Fact]
    public async Task LostConnectionDisconnectsRunningTasksAndLeavesRequestsAsUnclear()
    {
        var (adapter, broker, _, server, thread) = Connect();
        using var _ = adapter;
        adapter.HandleEvent("turn/started", JsonNode.Parse($$$"""{"threadId":"{{{thread}}}","turn":{"id":"t1"}}""")!);
        await server.Send($$$"""{"id":9,"method":"item/commandExecution/requestApproval","params":{"threadId":"{{{thread}}}","itemId":"i1","command":"ls"}}""");
        await Until(() => broker.Read().FirstOrDefault(r => !r.Stale));
        server.Close();
        await Until(() => adapter.Status == "Nicht verbunden" ? "closed" : null);
        Assert.Equal("disconnected", adapter.Snapshot()["sessions"]!.AsArray().Single()!["status"]!.GetValue<string>());
        // Nobody can say what became of the request: listed for a while, never answerable.
        Assert.True(Assert.Single(broker.Read()).Stale);
        Assert.False(adapter.HasActiveWork());
    }

    [Fact]
    public void SavedThreadsFollowTheLatestListInsteadOfGrowing()
    {
        using var adapter = new CodexAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), _directory);
        JsonArray List(params string[] ids) => new(ids.Select(id => (JsonNode)new JsonObject { ["id"] = id, ["name"] = id, ["cwd"] = "C:\\p" }).ToArray());
        adapter.ApplyThreadList(List("a", "b"));
        adapter.ApplyThreadList(List("b", "c"));
        Assert.Equal(new[] { "b", "c" }, adapter.Snapshot()["sessions"]!.AsArray().Select(s => s!["id"]!.GetValue<string>()).Order().ToArray());
    }

    [Fact]
    public void ClaudeSessionListIsBoundedAndObservedOutputIsShort()
    {
        var telemetry = new ClaudeTelemetry(new NotificationCenter(_directory));
        var old = DateTimeOffset.UtcNow - TimeSpan.FromDays(2);
        telemetry.Sessions["old"] = JsonOptions.Node(new { id = "old", cwd = _directory, status = "completed", owned = false, updatedAt = old });
        telemetry.Sessions["old-active"] = JsonOptions.Node(new { id = "old-active", cwd = _directory, status = "running", owned = true, updatedAt = old });
        for (var i = 0; i < 60; i++) telemetry.Sessions["s" + i] = JsonOptions.Node(new { id = "s" + i, cwd = _directory, status = "ended", owned = false, updatedAt = DateTimeOffset.UtcNow.AddMinutes(i - 60) });
        telemetry.Prune(DateTimeOffset.UtcNow);
        Assert.Equal(ClaudeTelemetry.MaxSessions, telemetry.Sessions.Count);
        Assert.False(telemetry.Sessions.ContainsKey("old"));
        Assert.True(telemetry.Sessions.ContainsKey("old-active"));
        Assert.True(telemetry.Sessions.ContainsKey("s59"));
        Assert.False(telemetry.Sessions.ContainsKey("s0"));

        using var adapter = new ClaudeAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"));
        var stop = JsonOptions.Node(new { session_id = "observed", cwd = _directory, hook_event_name = "Stop", last_assistant_message = new string('x', 12_000) });
        adapter.ApplyObservedForTest(JsonOptions.Node(new { session_id = "observed", cwd = _directory, hook_event_name = "SessionStart" }));
        adapter.ApplyObservedForTest(stop);
        Assert.Equal(ClaudeAdapter.ObservedOutputLimit, adapter.Snapshot()["sessions"]!.AsArray().Single()!["output"]!.GetValue<string>().Length);
    }

    [Fact]
    public void AgentUpdatesAreCoalesced()
    {
        var interval = TimeSpan.FromMilliseconds(300);
        var time = new SteppedTime();
        var runs = 0;
        var coalescer = new Coalescer(interval, () => Interlocked.Increment(ref runs), time);
        for (var i = 0; i < 50; i++) coalescer.Signal();
        Assert.Equal(1, runs); // the first at once
        time.Advance(interval - TimeSpan.FromMilliseconds(1));
        Assert.Equal(1, runs);
        time.Advance(TimeSpan.FromMilliseconds(1));
        Assert.Equal(2, runs); // the other 49 together
        time.Advance(interval * 10);
        Assert.Equal(2, runs);
        coalescer.Signal();
        Assert.Equal(3, runs);
    }

    /// <summary>The interval counts the time that really passes: with the PC's clock set back an hour, the panel showed the
    /// agents (and the Home Assistant switches) as they were for that hour.</summary>
    [Theory]
    [InlineData(-3600)]
    [InlineData(3600)]
    public void AClockThatIsSetNeitherDelaysNorHurriesAnUpdate(int seconds)
    {
        var interval = TimeSpan.FromMilliseconds(300);
        var time = new SteppedTime();
        var runs = 0;
        var coalescer = new Coalescer(interval, () => Interlocked.Increment(ref runs), time);
        coalescer.Signal();
        time.SetClock(TimeSpan.FromSeconds(seconds));
        coalescer.Signal();
        Assert.Equal(1, runs);
        time.Advance(interval);
        Assert.Equal(2, runs);
    }

    [Fact]
    public void SelfTestReportsNoAccountData()
    {
        var snapshot = JsonNode.Parse("""{"installed":true,"auth":{"loggedIn":true,"authMethod":"claude.ai"},"account":{"email":"person@example.com","planType":"max"},"limits":{"rateLimits":{}},"sessions":[{"id":"a","output":"secret"}]}""")!;
        var json = JsonOptions.Node(ClaudeAdapter.SelfTestSummary(snapshot)).ToJsonString();
        Assert.DoesNotContain("example.com", json);
        Assert.DoesNotContain("secret", json);
        Assert.DoesNotContain("max", json);
        Assert.Contains("\"loggedIn\":true", json);
        Assert.Contains("\"sessionCount\":1", json);
    }
}
