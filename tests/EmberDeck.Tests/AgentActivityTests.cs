using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>When Codex and Claude worked, waited and how it ended ("agents.activity"): the last two hours in memory only,
/// limited in number, without any text of a task; fed by the adapters' real events. The clock is fed, sessions are
/// invented.</summary>
public sealed class AgentActivityTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.AgentActivityTests." + Guid.NewGuid().ToString("N"));
    private DateTimeOffset _now = new(2026, 12, 31, 18, 0, 0, TimeSpan.Zero);
    private readonly DateTimeOffset _start = new(2026, 12, 31, 18, 0, 0, TimeSpan.Zero);
    private readonly AgentActivity _activity;
    public AgentActivityTests() { Directory.CreateDirectory(_directory); _activity = new(() => _now); }
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }

    private void After(double seconds) => _now = _now.AddSeconds(seconds);
    private void See(string agent, params (string Session, string? State, string? End)[] sessions) => _activity.See(agent, sessions.Select(s => new AgentActivity.Seen(s.Session, s.State, s.End)));
    /// <summary>"claude s1 working 0-60 done": times as seconds since the start, "…" while it goes on.</summary>
    private string[] Spans() => [.. _activity.Read().Spans.Select(s => $"{s.Agent} {s.Session} {s.State} {Seconds(s.From)}-{Seconds(s.To)}{(s.End == null ? "" : " " + s.End)}")];
    private string Seconds(DateTimeOffset? at) => at is { } time ? (time - _start).TotalSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture) : "…";

    /* ---------------- the record itself ---------------- */

    [Fact]
    public void Several_tasks_of_one_agent_at_the_same_time_each_have_their_own_times()
    {
        See("codex", ("a", "working", null));
        After(10); See("codex", ("a", "working", null), ("b", "working", null));
        After(10); See("codex", ("a", "waiting", null), ("b", "working", null));
        After(10); See("codex", ("a", "working", null), ("b", null, "failed"));
        After(10); See("codex", ("a", null, "done"), ("b", null, "failed"));
        Assert.Equal(["codex a working 0-20", "codex b working 10-30 failed", "codex a waiting 20-30", "codex a working 30-40 done"], Spans());
        // The same news again is none, and the other agent's sessions are its own.
        var version = _activity.Version;
        See("codex", ("a", null, "done"), ("b", null, "failed"));
        Assert.Equal(version, _activity.Version);
        See("claude", ("a", "working", null));
        Assert.Equal(version + 1, _activity.Version);
        Assert.Equal("claude a working 40-…", Spans()[^1]);
    }

    [Fact]
    public void A_task_that_leaves_the_list_was_stopped_and_closing_ends_what_runs_as_lost()
    {
        See("codex", ("a", "working", null), ("b", "waiting", null));
        After(5); See("codex", ("b", "waiting", null));
        Assert.Equal(["codex a working 0-5 stopped", "codex b waiting 0-…"], Spans());
        After(5); _activity.End();
        Assert.Equal("codex b waiting 0-10 lost", Spans()[^1]);
        var version = _activity.Version;
        _activity.End();
        Assert.Equal(version, _activity.Version);
    }

    [Fact]
    public void Two_hours_are_kept_and_since_says_from_when_on_it_is_known()
    {
        Assert.Equal(_start, _activity.Read().Since);
        See("claude", ("long", "working", null));
        After(600); See("claude", ("long", "working", null), ("short", "working", null));
        After(60); See("claude", ("long", "working", null), ("short", null, "done"));
        After(2 * 3600 - 60);
        // The short one ended less than two hours ago: still there; a minute later it is gone, the one that runs stays whole.
        Assert.Equal(2, _activity.Read().Spans.Length);
        After(61);
        Assert.Equal(["claude long working 0-…"], Spans());
        Assert.Equal(_now - AgentActivity.Kept, _activity.Read().Since);
    }

    [Fact]
    public void Their_number_is_limited_and_the_oldest_finished_go_first()
    {
        See("codex", ("runs", "working", null));
        for (var i = 0; i < AgentActivity.MaxSpans + 50; i++)
        {
            After(2); See("codex", ("runs", "working", null), ("t" + i, "working", null));
            After(2); See("codex", ("runs", "working", null), ("t" + i, null, "done"));
        }
        var spans = _activity.Read().Spans;
        Assert.Equal(AgentActivity.MaxSpans, spans.Length);
        Assert.Equal("runs", spans[0].Session);
        Assert.Equal("t" + (AgentActivity.MaxSpans + 49), spans[^1].Session);
        Assert.Equal(spans.OrderBy(s => s.From).Select(s => s.Session), spans.Select(s => s.Session));
    }

    [Fact]
    public void What_lasted_less_than_a_second_does_not_cut_a_span_in_two()
    {
        See("claude", ("s", "working", null));
        After(30); See("claude", ("s", "waiting", null)); // answered by itself
        After(0.2); See("claude", ("s", "working", null));
        After(30); See("claude", ("s", null, "done"));
        Assert.Equal(["claude s working 0-60.2 done"], Spans());
        // An end always counts, however short it was.
        See("claude", ("x", "working", null)); See("claude", ("x", null, "failed"));
        Assert.Equal("claude x working 60.2-60.2 failed", Spans()[^1]);
    }

    [Theory]
    [InlineData(-0.5)]
    [InlineData(-7200)]
    public void A_clock_that_goes_back_gives_no_span_that_ends_before_it_began(double seconds)
    {
        See("codex", ("a", "working", null));
        After(20); See("codex", ("a", "waiting", null));
        After(seconds); See("codex", ("a", null, "done"));
        Assert.All(_activity.Read().Spans, span => Assert.True(span.To >= span.From));
        Assert.True(_activity.Read().Since <= _now.AddSeconds(1));
        Assert.All(_activity.Read().Spans, span => Assert.True(span.To <= _now.AddSeconds(1)));
    }

    /* ---------------- Codex ---------------- */

    private (CodexAdapter Adapter, string Thread) Codex()
    {
        var thread = Guid.NewGuid().ToString();
        File.WriteAllText(Path.Combine(_directory, "codex-managed.json"), $$$"""[{"id":"{{{thread}}}","title":"Geheime Aufgabe","cwd":"C:\\project","status":"completed"}]""");
        var adapter = new CodexAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), _directory);
        adapter.Changed += () => adapter.Note(_activity);
        return (adapter, thread);
    }
    private static void Turn(CodexAdapter adapter, string thread, string kind, string id, string? status = null) =>
        adapter.HandleEvent("turn/" + kind, JsonNode.Parse($$$"""{"threadId":"{{{thread}}}","turn":{"id":"{{{id}}}","status":"{{{status}}}"}}""")!);

    [Fact]
    public void Codex_tells_every_end_of_a_turn()
    {
        var (adapter, thread) = Codex();
        using var _ = adapter;
        foreach (var (status, end) in new[] { ("completed", "done"), ("interrupted", "stopped"), ("failed", "failed") })
        {
            Turn(adapter, thread, "started", "t-" + status);
            After(10);
            Turn(adapter, thread, "completed", "t-" + status, status);
            Assert.EndsWith(" " + end, Spans()[^1]);
            After(10);
        }
        // A retried error is no end; one that is not retried is.
        Turn(adapter, thread, "started", "t4");
        After(5);
        adapter.HandleEvent("error", JsonNode.Parse($$$"""{"threadId":"{{{thread}}}","willRetry":true,"error":{"message":"Geheimer Fehler"}}""")!);
        Assert.EndsWith("…", Spans()[^1]);
        After(5);
        adapter.HandleEvent("error", JsonNode.Parse($$$"""{"threadId":"{{{thread}}}","willRetry":false,"error":{"message":"Geheimer Fehler"}}""")!);
        Assert.EndsWith(" failed", Spans()[^1]);
        // Nothing of the task but its number.
        Assert.DoesNotContain("Geheim", JsonOptions.Node(_activity.Read()).ToJsonString());
        Assert.Equal(4, _activity.Read().Spans.Length);
    }

    [Fact]
    public async Task Codex_waits_for_an_answer_and_a_lost_connection_ends_the_task_as_lost()
    {
        var (adapter, thread) = Codex();
        using var _ = adapter;
        var output = new System.IO.Pipes.AnonymousPipeServerStream(System.IO.Pipes.PipeDirection.Out);
        using var reads = new StreamReader(new System.IO.Pipes.AnonymousPipeClientStream(System.IO.Pipes.PipeDirection.In, output.ClientSafePipeHandle));
        adapter.AttachForTest(reads, TextWriter.Null);
        await using var server = new StreamWriter(output) { AutoFlush = true };
        await server.WriteLineAsync("""{"method":"turn/started","params":{"threadId":"THREAD","turn":{"id":"t1"}}}""".Replace("THREAD", thread));
        await Hang.Until(() => Spans().Length == 1);
        After(10);
        await server.WriteLineAsync($$$"""{"id":7,"method":"item/commandExecution/requestApproval","params":{"threadId":"{{{thread}}}","itemId":"i1","command":"ls"}}""");
        await Hang.Until(() => Spans().Length == 2);
        Assert.Equal([$"codex {thread} working 0-10", $"codex {thread} waiting 10-…"], Spans());
        After(10);
        await server.WriteLineAsync($$$"""{"method":"serverRequest/resolved","params":{"threadId":"{{{thread}}}","requestId":7}}""");
        await Hang.Until(() => Spans().Length == 3);
        After(10);
        server.Close();
        await Hang.Until(() => !Spans()[^1].EndsWith('…'));
        Assert.Equal($"codex {thread} working 20-30 lost", Spans()[^1]);
    }

    /* ---------------- Claude ---------------- */

    private ClaudeAdapter Claude()
    {
        var adapter = new ClaudeAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"));
        adapter.Changed += () => adapter.Note(_activity);
        return adapter;
    }
    private void Hook(ClaudeAdapter adapter, string kind, string? type = null, string? source = null, string id = "watched")
    {
        adapter.ApplyObservedForTest(JsonOptions.Node(new { session_id = id, cwd = _directory, hook_event_name = kind, notification_type = type, source, prompt = "Geheime Aufgabe", message = "Geheime Frage" }));
        adapter.Note(_activity);
    }

    [Fact]
    public void A_watched_session_works_waits_and_finishes()
    {
        using var adapter = Claude();
        Hook(adapter, "SessionStart");
        Assert.Empty(Spans());
        After(5); Hook(adapter, "UserPromptSubmit");
        After(60); Hook(adapter, "Notification", "permission_prompt");
        After(30); Hook(adapter, "Stop");
        After(5); Hook(adapter, "UserPromptSubmit");
        After(5); Hook(adapter, "StopFailure");
        After(5); Hook(adapter, "UserPromptSubmit");
        After(5); Hook(adapter, "SessionEnd");
        Assert.Equal(["claude watched working 5-65", "claude watched waiting 65-95 done", "claude watched working 100-105 failed", "claude watched working 110-115 stopped"], Spans());
        Assert.DoesNotContain("Geheim", JsonOptions.Node(_activity.Read()).ToJsonString());
    }

    [Fact]
    public void Back_at_the_prompt_without_an_answer_means_stopped()
    {
        // Esc in the terminal: Claude tells no end of the answer, only a minute later that it waits at its prompt.
        using var adapter = Claude();
        Hook(adapter, "UserPromptSubmit");
        After(60); Hook(adapter, "Notification", "idle_prompt");
        Assert.Equal(["claude watched working 0-60 stopped"], Spans());
        After(60); Hook(adapter, "UserPromptSubmit");
        Assert.Equal("claude watched working 120-…", Spans()[^1]);
        // After an answer it says nothing new.
        After(10); Hook(adapter, "Stop");
        After(60); Hook(adapter, "Notification", "idle_prompt");
        Assert.Equal("claude watched working 120-130 done", Spans()[^1]);
    }

    [Fact]
    public void Claude_summing_up_its_conversation_in_the_middle_of_a_task_does_not_end_it()
    {
        using var adapter = Claude();
        Hook(adapter, "UserPromptSubmit");
        After(100); Hook(adapter, "SessionStart", source: "compact");
        Assert.Equal("running", adapter.Snapshot()["sessions"]![0]!["status"]!.GetValue<string>());
        After(100); Hook(adapter, "Stop");
        Assert.Equal(["claude watched working 0-200 done"], Spans());
        // Asked for at the prompt ("/compact"), and any other start: the session is idle.
        Hook(adapter, "SessionStart", source: "compact");
        Assert.Equal("idle", adapter.Snapshot()["sessions"]![0]!["status"]!.GetValue<string>());
        Hook(adapter, "UserPromptSubmit"); After(5); Hook(adapter, "SessionStart", source: "clear");
        Assert.EndsWith(" stopped", Spans()[^1]);
        // The watching script hands the word on.
        Assert.Contains("'source'", Repository.Read("scripts/Claude-Observe.ps1"));
    }

    [Fact]
    public void Agents_in_the_background_belong_to_the_task_until_its_last_answer()
    {
        using var adapter = Claude();
        void Stop(string tasks)
        {
            adapter.ApplyObservedForTest(new JsonObject { ["session_id"] = "watched", ["cwd"] = _directory, ["hook_event_name"] = "Stop", ["background_tasks"] = JsonNode.Parse(tasks) });
            adapter.Note(_activity);
        }
        Hook(adapter, "UserPromptSubmit");
        After(100); Stop("""[{"type":"subagent","status":"running"}]""");
        After(60); Hook(adapter, "Notification", "idle_prompt");
        After(600); Hook(adapter, "UserPromptSubmit");
        Assert.Equal(["claude watched working 0-…"], Spans());
        After(20); Stop("[]");
        Assert.Equal(["claude watched working 0-780 done"], Spans());
    }

    [Fact]
    public void A_task_nobody_hears_of_any_more_ended_when_it_was_heard_of_last()
    {
        _activity.See("claude", [new AgentActivity.Seen("a", "working", null)]);
        After(3600);
        _activity.See("claude", [new AgentActivity.Seen("a", null, "done", _start.AddSeconds(600))]);
        Assert.Equal(["claude a working 0-600 done"], Spans());
        // Never before it began and never in the future, whatever the clock did.
        _activity.See("claude", [new AgentActivity.Seen("b", "working", null), new AgentActivity.Seen("c", "working", null)]);
        After(10);
        _activity.See("claude", [new AgentActivity.Seen("b", null, "done", _start), new AgentActivity.Seen("c", null, "done", _start.AddDays(1))]);
        Assert.Equal(["claude b working 3600-3600 done", "claude c working 3600-3610 done"], Spans()[^2..]);
    }

    [Fact]
    public void A_task_of_EmberDecks_own_ends_as_its_stream_says()
    {
        using var adapter = Claude();
        foreach (var (error, end) in new[] { (false, "done"), (true, "failed") })
        {
            var id = "own-" + end;
            adapter.TrackOwnedSession(id, _directory, headless: true); adapter.Note(_activity);
            After(10);
            adapter.ApplyStream(id, JsonOptions.Node(new { type = "result", is_error = error, result = "Geheimes Ergebnis" })); adapter.Note(_activity);
            Assert.EndsWith($"{id} working {(end == "done" ? "0-10" : "10-20")} {end}", Spans()[^1]);
        }
    }

    /* ---------------- the window and the devices ---------------- */

    [Fact]
    public void The_window_feeds_it_from_both_agents_and_tells_changes_by_a_number()
    {
        var window = Repository.ReadMainWindow();
        Assert.Contains("_codex.Note(_agentActivity)", window);
        Assert.Contains("_claude.Note(_agentActivity)", window);
        Assert.Contains("""{ "agents.activity", _ => _agentActivity.Read() }""", window);
        // In memory only: nothing writes it, no log and no report knows it.
        var source = Repository.Read("src/EmberDeck/Agents/AgentActivity.cs");
        Assert.DoesNotContain("File.", source);
        Assert.DoesNotContain("Log.", source);
        foreach (var report in Directory.GetFiles(Path.Combine(Repository.Root, "src", "EmberDeck", "Services", "Report"), "*.cs"))
            Assert.DoesNotContain("AgentActivity", File.ReadAllText(report));
    }

    private static readonly System.Text.Json.JsonSerializerOptions Json = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private sealed class Caller(RemoteScopes scopes) : IRemoteCaller
    {
        public string SessionId => "s1";
        public RemoteDevice Device { get; } = new("d1", "Testgerät", "phone", RemoteTier.View, scopes, false, null, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch);
        public RemoteTier Tier => RemoteTier.View;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    [Fact]
    public async Task A_device_with_the_area_KI_Agenten_gets_states_and_times_without_the_task()
    {
        See("codex", ("thread-secret", "working", null));
        After(10); See("codex", ("thread-secret", null, "done"));
        See("claude", ("session-secret", "waiting", null));
        var calls = 0;
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names) host.Add(name, _ => { calls++; return name == "agents.activity" ? _activity.Read() : true; });
        var table = RemoteCommandTable.Build(host, () => null, new RemoteHostHooks { Snapshot = () => [], ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { } });
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(new Caller(RemoteScopes.All & ~RemoteScopes.Agents), "agents.activity", null));
        Assert.Equal(0, calls);
        var answer = (await table.RunAsync(new Caller(RemoteScopes.Agents), "agents.activity", null))!;
        Assert.Equal("""{"since":"2026-12-31T18:00:00.0000000+00:00","spans":[{"agent":"codex","state":"working","from":"2026-12-31T18:00:00.0000000+00:00","to":"2026-12-31T18:00:10.0000000+00:00","end":"done"},{"agent":"claude","state":"waiting","from":"2026-12-31T18:00:10.0000000+00:00","to":null}]}""",
            answer.ToJsonString(Json));
        // The number that says it changed goes with the same data area; words the projection does not know never pass.
        Assert.Equal(RemoteScopes.Agents, RemoteFieldPolicy.SnapshotKeys["agentActivity"]);
        Assert.Equal(3, RemoteProjection.Snapshot(new JsonObject { ["agentActivity"] = 3 }, RemoteScopes.Agents, new RemoteHandles(), "/m/CAP")["agentActivity"]!.GetValue<int>());
        var strange = JsonNode.Parse("""{"since":"C:\\x","spans":[{"agent":"other","state":"working","from":"2026-12-31T18:00:00Z"},{"agent":"codex","state":"title","from":"2026-12-31T18:00:00Z"},{"agent":"codex","state":"working","from":"text"},{"agent":"codex","state":"working","from":"2026-12-31T18:00:00Z","to":null,"end":"text","title":"x"},7]}""");
        Assert.Equal("""{"since":null,"spans":[{"agent":"codex","state":"working","from":"2026-12-31T18:00:00.0000000+00:00","to":null}]}""", RemoteProjection.AgentActivity(strange)!.ToJsonString(Json));
    }
}
