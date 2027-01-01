using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Notices and requests of Claude and Codex go by themselves once their occasion has passed; every other source
/// keeps its notices, and nothing is ever answered by tidying up. The clock is fed. Sessions and texts are invented.</summary>
public sealed class AgentNoticesTests : IDisposable
{
    private const string Claude = "Claude Code", Codex = "Codex";
    private const string Approval = "Claude wartet auf Freigabe", Answer = "Claude-Antwort beendet", FiveHours = "5-Stunden-Limit erreicht", Week = "Wochenlimit erreicht";
    private static readonly string Session = AgentNotices.Session("session");
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.AgentNoticesTests." + Guid.NewGuid().ToString("N"));
    private DateTimeOffset _now = new(2026, 12, 22, 18, 0, 0, TimeSpan.Zero);
    public AgentNoticesTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }

    private string FilePath(string name) => Path.Combine(_directory, name);
    private NotificationCenter Center() => new(_directory, () => _now);
    private RequestBroker Broker() => new(_directory, () => _now);
    private AgentNotices Notices(NotificationCenter center, RequestBroker? broker = null) => new(center, broker ?? Broker(), () => _now);
    private static DeckNotification Notice(string id, string source, string title, DateTimeOffset time, bool read = false) => new(id, source, title, "Text", "normal", time, read);
    private static string[] Ids(NotificationCenter center) => [.. center.Read().Select(n => n.Id)];
    private static string Add(RequestBroker broker, string session, Func<JsonNode, Task>? reply = null) =>
        broker.Add(Codex, "c", session, "project", "approval", new JsonObject(), ["accept", "decline"], reply ?? (_ => Task.CompletedTask));

    // ---- What only the clock tells ----

    [Fact]
    public void TheStartClearsWhatIsOverAndNeverAnotherSource()
    {
        string Limit(string window, double hours) => $"{AgentNotices.LimitPrefix}{window}:{_now.AddHours(hours).ToUnixTimeSeconds()}";
        DeckNotification[] stay =
        [
            Notice(Session + "end:1-1:stop", Claude, Answer, _now.AddHours(-20)),
            Notice("codex:thread:1", Codex, "Aufgabe beendet", _now.AddHours(-2)),
            Notice(Session + "ask:1-1", Claude, Approval, _now.AddMinutes(-4), read: true),
            Notice(Limit("secondary", 30), Claude, Week, _now.AddDays(-2), read: true), // its reset is still ahead
            .. new[] { "Home Assistant", "Hardware", "Timer", "Windows", "EmberDeck", "Discord", "Kurse", "Medien" }.Select(source => Notice("other:" + source, source, "Titel", _now.AddDays(-30), read: true)),
        ];
        DeckNotification[] go =
        [
            Notice(Session + "end:0-1:error", Claude, "Claude-Fehler", _now.AddHours(-1), read: true),
            Notice("codex:thread:0", Codex, "Aufgabe beendet", _now.AddHours(-24)),
            Notice(AgentNotices.Session("other") + "ask:1-2", Claude, Approval, _now.AddMinutes(-10)), // of the last run: nobody knows
            Notice(Limit("primary", -0.01), Claude, FiveHours, _now.AddHours(-1)),
            // The form until 0.34: one hash, only the title tells what it was.
            Notice("claude:" + new string('A', 64), Claude, Approval, _now.AddHours(-3)),
            Notice("claude:" + new string('B', 64), Claude, FiveHours, _now.AddHours(-5)),
            Notice("claude:" + new string('C', 64), Claude, Answer, _now.AddDays(-3)),
        ];
        File.WriteAllText(FilePath("notifications.json"), JsonSerializer.Serialize(go.Zip(stay).SelectMany(pair => new[] { pair.First, pair.Second }).Concat(stay.Skip(go.Length)), JsonOptions.Default));

        var center = Center();
        Notices(center);
        Assert.Equal(stay.Select(n => n.Id), Ids(center));
        Assert.Equal(stay.Select(n => n.Id), Ids(Center())); // written, so the next start does not find them again
        Assert.False(File.Exists(FilePath("notifications-deleted.json"))); // nobody deleted anything
    }

    [Fact]
    public void RequestsOfEarlierDaysAreGoneAfterTheStartAndYoungOnesLeaveAfterTenMinutes()
    {
        var before = Broker();
        Add(before, "yesterday");
        _now = _now.AddDays(1);
        Add(before, "young");
        _now = _now.AddMinutes(4);

        var broker = Broker(); var changes = 0; broker.Changed += () => changes++;
        var left = Assert.Single(broker.Read());
        Assert.Equal("young", left.SessionId);
        Assert.True(left.Stale);
        Assert.DoesNotContain("yesterday", File.ReadAllText(FilePath("pending-requests.json")));

        var notices = Notices(Center(), broker);
        _now = _now.AddMinutes(5); notices.Tick();
        Assert.Single(broker.Read());
        Assert.Equal(0, changes);
        _now = _now.AddMinutes(1); notices.Tick();
        Assert.Empty(broker.Read());
        Assert.Equal(1, changes);
        Assert.Equal("[]", File.ReadAllText(FilePath("pending-requests.json")));
    }

    [Fact]
    public async Task AnAnswerThatDidNotArriveStaysVisibleForTenMinutes()
    {
        var broker = Broker(); var notices = Notices(Center(), broker);
        var key = Add(broker, "s", _ => throw new IOException());
        _now = _now.AddHours(3); notices.Tick(); // an open request waits as long as its agent does
        Assert.False(Assert.Single(broker.Read()).Stale);
        await Assert.ThrowsAsync<IOException>(() => broker.AnswerAsync(key, "s", "c", new JsonObject { ["choice"] = "accept" }));
        _now = _now.AddMinutes(9); notices.Tick();
        Assert.True(Assert.Single(broker.Read()).Stale);
        _now = _now.AddMinutes(1); notices.Tick();
        Assert.Empty(broker.Read());
    }

    [Fact]
    public async Task TakingAwayUnclearRequestsTakesTheirNoticesAlong()
    {
        var center = Center(); var broker = Broker(); var notices = Notices(center, broker);
        foreach (var session in new[] { "gone", "asks-again" })
        {
            var key = Add(broker, session, _ => throw new IOException());
            await Assert.ThrowsAsync<IOException>(() => broker.AnswerAsync(key, session, "c", new JsonObject { ["choice"] = "accept" }));
            center.Add(AgentNotices.Session(session) + "ask:1-1", Claude, Approval, "Text", "high");
            center.Add(AgentNotices.Session(session) + "end:1-1:stop", Claude, Answer, "Text");
        }
        Add(broker, "asks-again");
        notices.DismissUnclear();
        Assert.False(Assert.Single(broker.Read()).Stale); // the open one stays
        Assert.DoesNotContain(AgentNotices.Session("gone") + "ask:1-1", Ids(center));
        Assert.Equal(3, center.Read().Length);
        // Nothing unclear any more: nothing is written.
        File.Delete(FilePath("pending-requests.json"));
        notices.DismissUnclear();
        Assert.False(File.Exists(FilePath("pending-requests.json")));
    }

    [Fact]
    public void TheClockIsAskedOnceAMinuteAndNothingIsWrittenWithoutAChange()
    {
        var center = Center(); var broker = Broker();
        Add(broker, "open");
        center.Add($"{AgentNotices.LimitPrefix}primary:{_now.AddSeconds(5).ToUnixTimeSeconds()}", Claude, FiveHours, "Text", "high");
        center.Add($"{AgentNotices.LimitPrefix}secondary:{_now.AddDays(3).ToUnixTimeSeconds()}", Claude, Week, "Text", "high");
        var notices = Notices(center, broker); var changes = 0; center.Changed += () => changes++;
        File.Delete(FilePath("notifications.json")); File.Delete(FilePath("pending-requests.json"));
        for (var i = 0; i < 29; i++) { _now = _now.AddSeconds(2); notices.Tick(); }
        Assert.Equal(2, center.Read().Length); // over since 53 seconds: not asked yet
        _now = _now.AddSeconds(2); notices.Tick();
        Assert.Equal(Week, Assert.Single(center.Read()).Title);
        Assert.Equal(1, changes);
        // An hour later nothing was written again, neither list.
        File.Delete(FilePath("notifications.json"));
        for (var i = 0; i < 60; i++) { _now = _now.AddMinutes(1); notices.Tick(); }
        Assert.Equal(1, changes);
        Assert.False(File.Exists(FilePath("notifications.json")));
        Assert.False(File.Exists(FilePath("pending-requests.json")));
    }

    [Fact]
    public void WhatNobodyReadLeavesAfterADayAndAClockSetBackKeepsNothingForGood()
    {
        var center = Center(); var notices = Notices(center);
        center.Add(Session + "end:1-1:stop", Claude, Answer, "Text");
        center.Add("timer", "Timer", "Titel", "Text");
        _now = _now.AddHours(23); notices.Tick();
        Assert.Equal(2, center.Read().Length);
        _now = _now.AddHours(1); notices.Tick();
        Assert.Equal("timer", Assert.Single(center.Read()).Id);
        center.Add(Session + "end:2-1:stop", Claude, Answer, "Text");
        _now = _now.AddYears(-1); notices.Tick();
        Assert.Equal("timer", Assert.Single(center.Read()).Id);
    }

    // ---- What the reader tells ----

    [Fact]
    public void ReadMessagesGoWhenTheListIsClosedNotWhileItIsOpen()
    {
        var center = Center(); var notices = Notices(center);
        center.Add(Session + "end:1-1:stop", Claude, Answer, "Text");
        center.Add("codex:thread:1", Codex, "Aufgabe beendet", "Text");
        center.Add(Session + "ask:1-1", Claude, Approval, "Text", "high");
        center.Add($"{AgentNotices.LimitPrefix}primary:{_now.AddHours(2).ToUnixTimeSeconds()}", Claude, FiveHours, "Text", "high");
        center.Add("ha", "Home Assistant", "Titel", "Text");
        notices.ListClosed(); // nothing read yet (a banner that was only swiped away)
        Assert.Equal(5, center.Read().Length);
        center.MarkRead();
        _now = _now.AddMinutes(5); notices.Tick();
        Assert.Equal(5, center.Read().Length);
        center.Add("codex:thread:2", Codex, "Aufgabe beendet", "Text"); // arrived with the last tap
        notices.ListClosed();
        // The question is still open and the limit still reached; the new message was not read.
        Assert.Equal(["codex:thread:2", "ha", $"{AgentNotices.LimitPrefix}primary:{_now.AddMinutes(-5).AddHours(2).ToUnixTimeSeconds()}", Session + "ask:1-1"], Ids(center));
    }

    [Fact]
    public void AnExpiredNoticeDoesNotComeStraightBackAndIsNotOnTheListOfTheUsersDeletions()
    {
        var center = Center(); const string id = "claude:x:end:1-1:stop";
        center.Add(id, Claude, Answer, "Text");
        center.Expire(n => n.Id == id);
        center.Add(id, Claude, Answer, "Text"); // the same event once more
        Assert.Empty(center.Read());
        Assert.False(File.Exists(FilePath("notifications-deleted.json")));
        _now = _now.AddMinutes(31);
        center.Add(id, Claude, Answer, "Text");
        Assert.Single(center.Read());
        // Deleted by hand is for good, as before.
        center.Delete(id);
        _now = _now.AddDays(1);
        center.Add(id, Claude, Answer, "Text");
        Assert.Empty(center.Read());
    }

    // ---- What Claude tells ----

    private JsonNode Hook(string kind, string id = "session", string? type = null, string? message = null, string command = "git push", string? agent = null, string? cwd = null) =>
        JsonOptions.Node(new { session_id = id, cwd = cwd ?? _directory, hook_event_name = kind, tool_name = "Bash", tool_input = new { command }, notification_type = type, message, agent_id = agent });
    private ClaudeTelemetry Telemetry(NotificationCenter center, Func<string, bool>? waits = null) => new(center, waits == null ? null : (id, _) => waits(id), () => _now);
    private static bool Asks(NotificationCenter center, string id) => center.HasPrefix(AgentNotices.Session(id) + "ask:");

    [Theory]
    [InlineData("PreToolUse")]
    [InlineData("PostToolUse")]
    [InlineData("PostToolUseFailure")]
    [InlineData("UserPromptSubmit")]
    [InlineData("Stop")]
    [InlineData("StopFailure")]
    [InlineData("SessionEnd")]
    [InlineData("SessionStart")]
    [InlineData("Notification", "idle_prompt")]
    public void AQuestionGoesWithTheNextEventOfItsOwnSession(string kind, string? type = null)
    {
        var center = Center(); var telemetry = Telemetry(center);
        foreach (var id in new[] { "session", "other" }) { telemetry.Apply(Hook("SessionStart", id), false, true); telemetry.Apply(Hook("PermissionRequest", id), false, true); }
        telemetry.Apply(Hook("Notification", type: "auth_success", message: "Angemeldet"), false, true); // says nothing about the question
        Assert.True(Asks(center, "session"));
        telemetry.Apply(Hook(kind, type: type), false, true);
        Assert.False(Asks(center, "session"));
        Assert.True(Asks(center, "other"));
    }

    [Fact]
    public void WhileAnotherRequestOfTheSessionIsOpenItKeepsWaiting()
    {
        var center = Center(); var open = true; var telemetry = Telemetry(center, _ => open);
        telemetry.Apply(Hook("PermissionRequest"), false, true);
        telemetry.Apply(Hook("PostToolUse"), false, true); // a tool that ran beside it
        Assert.True(Asks(center, "session"));
        Assert.Equal("waiting", telemetry.Sessions["session"]["status"]!.GetValue<string>());
        open = false;
        telemetry.Apply(Hook("PostToolUse"), false, true);
        Assert.False(Asks(center, "session"));
        Assert.Equal("running", telemetry.Sessions["session"]["status"]!.GetValue<string>());
    }

    [Fact]
    public void ClaudesSecondAnnouncementOfAnAnsweredQuestionIsNoNewQuestion()
    {
        var center = Center(); var telemetry = Telemetry(center);
        telemetry.Apply(Hook("PermissionRequest"), false, true);
        var first = Assert.Single(Ids(center));
        telemetry.Answered("session"); telemetry.Sessions["session"]["status"] = "running";
        _now = _now.AddSeconds(6);
        telemetry.Apply(Hook("Notification", type: "permission_prompt", message: "Claude needs your permission"), false, true);
        Assert.Empty(center.Read());
        Assert.Equal("running", telemetry.Sessions["session"]["status"]!.GetValue<string>());
        // The next question of the same turn is a new one, at once.
        telemetry.Apply(Hook("PermissionRequest"), false, true);
        Assert.NotEqual(first, Assert.Single(Ids(center)));
        // Deleted by hand while it is open: the second announcement does not bring it back.
        center.Delete(Ids(center)[0]);
        telemetry.Apply(Hook("Notification", type: "permission_prompt", message: "Claude needs your permission"), false, true);
        Assert.Empty(center.Read());
        Assert.Equal("waiting", telemetry.Sessions["session"]["status"]!.GetValue<string>());
        // Only observed (no request here), much later: Claude really asks.
        telemetry.Answered("session");
        _now = _now.AddMinutes(1);
        telemetry.Apply(Hook("Notification", type: "permission_prompt", message: "Claude needs your permission"), false, true);
        Assert.Equal("Claude wartet auf dich", Assert.Single(center.Read()).Title);
    }

    [Theory]
    [InlineData("elicitation_response")]
    [InlineData("elicitation_complete")]
    public void AFilledInFormIsNoLongerAQuestionAndNoNews(string done)
    {
        var center = Center(); var telemetry = Telemetry(center);
        telemetry.Apply(Hook("UserPromptSubmit"), false, true);
        telemetry.Apply(Hook("Notification", type: "elicitation_dialog", message: "Which project?"), false, true);
        Assert.Equal("waiting", telemetry.Sessions["session"]["status"]!.GetValue<string>());
        telemetry.Apply(Hook("Notification", type: done, message: "Sent"), false, true);
        Assert.Empty(center.Read());
        Assert.Equal("running", telemetry.Sessions["session"]["status"]!.GetValue<string>());
        // An approval that came after the form is another question.
        telemetry.Apply(Hook("Notification", type: "permission_prompt", message: "Claude needs your permission"), false, true);
        telemetry.Apply(Hook("Notification", type: done, message: "Sent"), false, true);
        Assert.Single(center.Read());
        Assert.Equal("waiting", telemetry.Sessions["session"]["status"]!.GetValue<string>());
    }

    [Fact]
    public void AClockSetBackMakesNoQuestionOneOfTheLastRun()
    {
        var center = Center(); var telemetry = Telemetry(center);
        center.Add(AgentNotices.Session("before") + "ask:1-1", Claude, Approval, "Text", "high");
        var notices = Notices(center);
        _now = _now.AddHours(-5);
        telemetry.Apply(Hook("Notification", type: "permission_prompt", message: "Claude needs your permission"), false, true);
        for (var i = 0; i < 12; i++) { _now = _now.AddMinutes(1); notices.Tick(); }
        Assert.True(Asks(center, "session"));
        Assert.False(Asks(center, "before"));
    }

    [Fact]
    public void ASessionHasOneEndAndItsNextRoundReplacesIt()
    {
        var center = Center(); var telemetry = Telemetry(center); telemetry.NotifyEveryTurn = true;
        foreach (var id in new[] { "session", "other" }) { telemetry.Apply(Hook("UserPromptSubmit", id), false, true); telemetry.Apply(Hook("Stop", id), false, true); }
        Assert.Equal(2, center.Read().Length);
        telemetry.Apply(Hook("StopFailure"), false, true);
        telemetry.Apply(Hook("Notification", type: "idle_prompt", message: "Claude is waiting"), false, true); // never hides the error
        Assert.Equal(["Claude-Fehler", Answer], center.Read().Select(n => n.Title));
        telemetry.Apply(Hook("Notification", type: "auth_success", message: "Angemeldet"), false, true);
        Assert.Equal(3, center.Read().Length);
        telemetry.Apply(Hook("UserPromptSubmit"), false, true);
        Assert.StartsWith(AgentNotices.Session("other"), Assert.Single(Ids(center)));
    }

    // ---- Agents that work on in the background ----

    private const string Report = "<task-notification>\n<task-id>a1</task-id>\n<result>Secret result</result>\n</task-notification>";
    private JsonNode StopWith(string? tasks, string answer = "Answer")
    {
        var stop = Hook("Stop"); stop["last_assistant_message"] = answer;
        if (tasks != null) stop["background_tasks"] = JsonNode.Parse(tasks);
        return stop;
    }
    private JsonNode Prompt(string text) { var prompt = Hook("UserPromptSubmit"); prompt["prompt"] = text; return prompt; }
    private static string? Value(ClaudeTelemetry telemetry, string field) => telemetry.Sessions["session"][field]?.GetValue<string>();

    [Theory]
    [InlineData("""[{"type":"subagent","status":"running"}]""", true)]
    [InlineData("""[{"type":"shell","status":"running"},{"type":"subagent"}]""", true)] // without a word about how it is
    [InlineData("""[{"type":"workflow","status":"running"}]""", true)]
    [InlineData("""[{"type":"teammate","status":"running"}]""", true)]
    [InlineData("""[{"type":"cloud session","status":"running"}]""", true)]
    [InlineData("""[{"type":"shell","status":"running"}]""", false)] // a server that was started runs for days
    [InlineData("""[{"type":"monitor","status":"running"},{"type":"MCP task","status":"running"}]""", false)]
    [InlineData("""[{"type":"subagent","status":"completed"},{"type":"subagent","status":"failed"},{"type":"subagent","status":"killed"}]""", false)]
    [InlineData("[]", false)]
    [InlineData("""["subagent",7,null]""", false)]
    [InlineData(null, false)] // an older Claude does not tell it
    public void TheAnswerIsNoEndWhileAnAgentWorksInTheBackground(string? tasks, bool works)
    {
        var center = Center(); var telemetry = Telemetry(center);
        telemetry.Apply(Prompt("Tidy up the project"), false, true);
        _now = _now.AddMinutes(5);
        telemetry.Apply(StopWith(tasks), false, true);
        Assert.Equal(works ? "running" : "completed", Value(telemetry, "status"));
        Assert.Equal(works ? [] : new[] { Answer }, center.Read().Select(n => n.Title));
        Assert.Equal("Answer", Value(telemetry, "output")); // said all the same
    }

    [Fact]
    public void ATaskWithAgentsInTheBackgroundIsOneTaskWithOneEnd()
    {
        var center = Center(); var telemetry = Telemetry(center); var began = _now;
        telemetry.Apply(Prompt("Tidy up the project"), false, true);
        _now = _now.AddMinutes(5);
        telemetry.Apply(StopWith("""[{"type":"subagent","status":"running"}]""", "Two helpers are on it."), false, true);
        Assert.Equal("Agent", Value(telemetry, "step"));
        // Claude waits at its prompt, which says nothing about its agents.
        _now = _now.AddMinutes(1);
        telemetry.Apply(Hook("Notification", type: "idle_prompt", message: "Claude is waiting for your input"), false, true);
        Assert.Equal("running", Value(telemetry, "status"));
        Assert.False(telemetry.AtPrompt("session"));
        Assert.Empty(center.Read());
        // An agent reports back, and Claude goes on with it: the same task, by its own name.
        _now = _now.AddMinutes(10);
        telemetry.Apply(Prompt(Report), false, true);
        Assert.Equal(("running", "Tidy up the project"), (Value(telemetry, "status"), Value(telemetry, "title")));
        Assert.Equal(began, telemetry.Sessions["session"]["turnStartedAt"]!.GetValue<DateTimeOffset>());
        // The last round is short, the task was not: it is told once.
        _now = _now.AddSeconds(20);
        telemetry.Apply(StopWith("[]", "All done."), false, true);
        Assert.Equal(("completed", "All done."), (Value(telemetry, "status"), Value(telemetry, "output")));
        Assert.Equal(Answer, Assert.Single(center.Read()).Title);
        // The next one begins anew.
        _now = _now.AddMinutes(3);
        telemetry.Apply(Prompt("Next task"), false, true);
        Assert.Equal(_now, telemetry.Sessions["session"]["turnStartedAt"]!.GetValue<DateTimeOffset>());
        Assert.Equal("Next task", Value(telemetry, "title"));
    }

    [Fact]
    public void WhoWantsEveryAnswerToldHearsOfThoseInBetweenToo()
    {
        var center = Center(); var telemetry = Telemetry(center); telemetry.NotifyEveryTurn = true;
        telemetry.Apply(Prompt("Tidy up the project"), false, true);
        telemetry.Apply(StopWith("""[{"type":"subagent","status":"running"}]"""), false, true);
        Assert.Equal("running", Value(telemetry, "status"));
        Assert.Equal(Answer, Assert.Single(center.Read()).Title);
        telemetry.Apply(Prompt(Report), false, true);
        Assert.Empty(center.Read());
        telemetry.Apply(StopWith("[]"), false, true);
        Assert.Equal(Answer, Assert.Single(center.Read()).Title);
    }

    [Theory]
    [InlineData(Report)]
    [InlineData("<agent-message from=\"other\">Secret words</agent-message>")]
    public void WhatAnAgentReportsNamesNoSession(string report)
    {
        var telemetry = Telemetry(Center());
        telemetry.Apply(Prompt(report), false, true); // the first EmberDeck hears of it: known by its project
        Assert.Equal(Path.GetFileName(_directory), Value(telemetry, "title"));
        telemetry.Apply(Prompt("Tidy up <b>all</b> of it"), false, true);
        telemetry.Apply(StopWith(null), false, true);
        telemetry.Apply(Prompt(report), false, true);
        Assert.Equal("Tidy up <b>all</b> of it", Value(telemetry, "title"));
        // What the person wrote is a title, also when it begins with a tag.
        telemetry.Apply(Prompt("<title> is missing on the page"), false, true);
        Assert.Equal("<title> is missing on the page", Value(telemetry, "title"));
    }

    [Fact]
    public void ASessionWhoseAgentsAreNeverHeardOfAgainDoesNotWorkForever()
    {
        var center = Center(); var telemetry = Telemetry(center);
        telemetry.Apply(Prompt("Tidy up the project"), false, true);
        _now = _now.AddMinutes(5); var heard = _now;
        telemetry.Apply(StopWith("""[{"type":"subagent","status":"running"}]"""), false, true);
        Assert.Equal(heard + ClaudeTelemetry.AgentsLimit, telemetry.GiveUpAt());
        _now = heard + ClaudeTelemetry.AgentsLimit - TimeSpan.FromSeconds(1);
        Assert.False(telemetry.GiveUp());
        _now = _now.AddSeconds(1);
        Assert.True(telemetry.GiveUp());
        Assert.Equal("completed", Value(telemetry, "status"));
        Assert.Equal(heard, telemetry.GaveUpFrom("session")); // nobody knows more than that
        Assert.Empty(center.Read()); // no news after hours
        Assert.Null(telemetry.GiveUpAt());
        Assert.False(telemetry.GiveUp());
        // A late word of it counts as always.
        telemetry.Apply(Prompt(Report), false, true);
        Assert.Equal("running", Value(telemetry, "status"));
        Assert.Null(telemetry.GaveUpFrom("session"));
        // What works by itself is no business of this limit.
        _now = _now.AddDays(1);
        Assert.False(telemetry.GiveUp());
        Assert.Equal("running", Value(telemetry, "status"));
    }

    [Fact]
    public async Task TheAdapterLooksAfterAgentsThatAreNeverHeardOfAgain()
    {
        var broker = new RequestBroker(_directory); var center = new NotificationCenter(_directory); var time = new SteppedTime();
        string observe = PipeName("Observe"), id = Guid.NewGuid().ToString();
        using var adapter = new ClaudeAdapter(broker, center, observe) { Time = time };
        var changes = 0; adapter.Changed += () => Interlocked.Increment(ref changes);
        JsonNode With(string tasks) { var stop = Hook("Stop", id); stop["background_tasks"] = JsonNode.Parse(tasks); return stop; }
        await Observe(observe, Hook("UserPromptSubmit", id));
        await Until(() => adapter.Snapshot()["sessions"]!.AsArray().Count == 1);
        Assert.Equal(0, time.Running); // nothing to look after
        await Observe(observe, With("""[{"type":"subagent","status":"running"}]"""));
        await Until(() => time.Running == 1);
        Assert.Equal("running", Status(adapter));
        time.Advance(ClaudeTelemetry.AgentsLimit - TimeSpan.FromMinutes(1));
        // Heard of again shortly before: the time begins anew.
        await Observe(observe, With("""[{"type":"subagent","status":"running"},{"type":"shell","status":"running"}]"""));
        await Until(() => adapter.Snapshot()["sessions"]![0]!["updatedAt"]!.GetValue<DateTimeOffset>() == time.GetUtcNow());
        time.Advance(TimeSpan.FromMinutes(2));
        Assert.Equal("running", Status(adapter));
        var before = changes;
        time.Advance(ClaudeTelemetry.AgentsLimit);
        await Until(() => Status(adapter) == "completed" && changes > before);
        Assert.Equal(0, time.Running);
        Assert.Empty(center.Read());
    }

    [Fact]
    public void AReachedLimitGoesWithALowerValueOrItsReset()
    {
        var center = Center(); var telemetry = Telemetry(center); var notices = Notices(center);
        long reset = _now.AddHours(1).ToUnixTimeSeconds(), week = _now.AddDays(3).ToUnixTimeSeconds();
        void StatusLine(double? used, double? weekly, string id = "session")
        {
            var input = Hook("", id);
            input["rate_limits"] = JsonOptions.Node(new { five_hour = used == null ? null : new { used_percentage = used, resets_at = reset }, seven_day = weekly == null ? null : new { used_percentage = weekly, resets_at = week } });
            telemetry.Apply(input, true, true);
        }
        string[] Titles() => [.. center.Read().Select(n => n.Title)];
        StatusLine(100, 100);
        Assert.Equal([Week, FiveHours], Titles());
        StatusLine(null, null, "other"); // a window that is not reported says nothing
        Assert.Equal([Week, FiveHours], Titles());
        StatusLine(99.5, 100);
        Assert.Equal([Week], Titles());
        StatusLine(100, 100); // the same limit once more: not straight back
        Assert.Equal([Week], Titles());
        Assert.True(telemetry.ApplyRateLimitEvent(JsonOptions.Node(new { rateLimitType = "seven_day", utilization = .4, resetsAt = week })));
        Assert.Empty(center.Read());

        // The next window is full as well: gone within a minute after its reset, also without a new value.
        reset = _now.AddHours(5).ToUnixTimeSeconds();
        StatusLine(100, null);
        _now = _now.AddHours(5).AddMinutes(-1); notices.Tick();
        Assert.Equal([FiveHours], Titles());
        _now = _now.AddMinutes(1); notices.Tick();
        Assert.Empty(center.Read());
    }

    [Fact]
    public void AnotherSessionsOlderValueChangesNeitherTheLimitNorItsNotice()
    {
        var center = Center(); var telemetry = Telemetry(center);
        long reset = _now.AddHours(1).ToUnixTimeSeconds();
        void StatusLine(string id, double? used)
        {
            var input = Hook("", id);
            input["rate_limits"] = JsonOptions.Node(new { five_hour = used == null ? null : new { used_percentage = used, resets_at = reset }, seven_day = new { used_percentage = 20, resets_at = _now.AddDays(3).ToUnixTimeSeconds() } });
            telemetry.Apply(input, true, true);
        }
        double? Used() => telemetry.CurrentLimits()!["rateLimits"]!["primary"]?["usedPercent"]?.GetValue<double>();
        StatusLine("a", 98); StatusLine("b", 98); StatusLine("a", 100);
        var at = telemetry.LimitsAt;
        // Every session repeats what its own last answer said, here with the change of its mode.
        _now = _now.AddSeconds(20);
        StatusLine("b", 98);
        Assert.Equal(100, Used());
        Assert.Equal(FiveHours, Assert.Single(center.Read()).Title);
        // One that was never heard before and knows less, or does not know the window at all.
        StatusLine("c", 60); StatusLine("d", null);
        Assert.Equal(100, Used());
        Assert.Single(center.Read());
        // A new answer counts, also a lower one (another plan). The old 100 % of the other session no longer does.
        StatusLine("c", 40);
        Assert.Equal(40, Used());
        Assert.Empty(center.Read());
        StatusLine("a", 100);
        Assert.Equal(40, Used());
        // The next window begins at the bottom, whoever reports it.
        reset = _now.AddHours(6).ToUnixTimeSeconds();
        StatusLine("b", 1);
        Assert.Equal(1, Used());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void AWindowKeepsItsPlaceForADayAfterItsReset(bool live)
    {
        var telemetry = Telemetry(Center());
        long reset = _now.AddMinutes(30).ToUnixTimeSeconds(), week = _now.AddDays(5).ToUnixTimeSeconds();
        void Report(bool both)
        {
            if (live)
            {
                object seven = new { utilization = .2, resetsAt = week };
                Assert.True(telemetry.ApplyRateLimitEvent(JsonOptions.Node(new { unifiedWindows = both ? (object)new { five_hour = new { utilization = .9, resetsAt = reset }, seven_day = seven } : new { seven_day = seven } })));
                return;
            }
            var input = Hook("");
            input["rate_limits"] = JsonOptions.Node(new { five_hour = both ? new { used_percentage = 90, resets_at = reset } : null, seven_day = new { used_percentage = 20, resets_at = week } });
            telemetry.Apply(input, true, true);
        }
        JsonNode? Window() => telemetry.CurrentLimits()!["rateLimits"]!["primary"];
        Report(both: true);
        Assert.Equal(90, Window()!["usedPercent"]!.GetValue<double>());
        // Claude drops a window with its reset: known, but without the old value ("Zurückgesetzt").
        _now = _now.AddMinutes(30).AddSeconds(1);
        for (var i = 0; i < 2; i++)
        {
            Report(both: false);
            Assert.Equal(reset, Window()!["resetsAt"]!.GetValue<long>());
            Assert.Null(Window()!["usedPercent"]);
        }
        _now = _now.AddHours(24);
        Assert.Null(Window());
        Report(both: false);
        Assert.Null(Window());
        Assert.Equal(20, telemetry.CurrentLimits()!["rateLimits"]!["secondary"]!["usedPercent"]!.GetValue<double>());
    }

    // ---- Over Claude's hooks (real pipes, no Claude) ----

    private static async Task<string?> Send(string pipe, JsonNode payload, bool confirmed = false)
    {
        await using var client = new NamedPipeClientStream(".", pipe, PipeDirection.InOut, PipeOptions.Asynchronous);
        await client.ConnectAsync(10_000);
        using var reader = new StreamReader(client, new UTF8Encoding(false), false, 8192, true);
        await using var writer = new StreamWriter(client, new UTF8Encoding(false), 8192, true) { AutoFlush = true };
        await writer.WriteLineAsync(payload.ToJsonString());
        if (confirmed) Assert.Equal(ClaudeAdapter.ExternalAccepted, await reader.ReadLineAsync().WaitAsync(Hang.Limit));
        return await reader.ReadLineAsync().WaitAsync(Hang.Limit);
    }
    private static async Task Observe(string pipe, JsonNode payload)
    {
        await using var client = new NamedPipeClientStream(".", pipe, PipeDirection.Out, PipeOptions.Asynchronous);
        await client.ConnectAsync(10_000);
        await using var writer = new StreamWriter(client, new UTF8Encoding(false), 8192, true);
        await writer.WriteLineAsync(new JsonObject { ["kind"] = "Hook", ["payload"] = payload }.ToJsonString());
    }
    private static Task Until(Func<bool> condition) => Hang.Until(condition);
    private static async Task<PendingRequest> Open(RequestBroker broker)
    {
        await Until(() => broker.Read().Any(r => !r.Stale));
        return broker.Read().Single(r => !r.Stale);
    }
    private static string Status(ClaudeAdapter adapter) => adapter.Snapshot()["sessions"]!.AsArray().Single()!["status"]!.GetValue<string>();
    private static string PipeName(string kind) => $"EmberDeck.Tests.{kind}.{Guid.NewGuid():N}";
    private (ClaudeAdapter Adapter, RequestBroker Broker, NotificationCenter Center, string Id) Own(bool headless)
    {
        var broker = new RequestBroker(_directory); var center = new NotificationCenter(_directory);
        var adapter = new ClaudeAdapter(broker, center, PipeName("Observe")); var id = Guid.NewGuid().ToString();
        adapter.TrackOwnedSession(id, _directory, headless);
        return (adapter, broker, center, id);
    }

    [Theory]
    [InlineData("PostToolUse", "running")]
    [InlineData("UserPromptSubmit", "running")]
    [InlineData("Stop", "completed")]
    [InlineData("SessionEnd", "ended")]
    public async Task ATerminalSessionThatGoesOnTakesItsRequestAwayWithoutADecision(string kind, string status)
    {
        var (adapter, broker, center, id) = Own(headless: false);
        using var _ = adapter;
        var hook = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id));
        await Open(broker);
        Assert.Equal(Approval, Assert.Single(center.Read()).Title);
        // Another tool that ran beside it decides nothing.
        var beside = Hook("PostToolUse", id); beside["tool_input"]!["command"] = "git status";
        Assert.Equal("{}", await Send(adapter.ApprovalPipe, beside));
        Assert.False(Assert.Single(broker.Read()).Stale);
        Assert.True(Asks(center, id));
        Assert.Equal("waiting", Status(adapter));

        Assert.Equal("{}", await Send(adapter.ApprovalPipe, Hook(kind, id)));
        Assert.Equal("{}", await hook); // no decision, never "allow" or "deny"
        Assert.Empty(broker.Read());
        await Until(() => !Asks(center, id));
        Assert.Equal(status, Status(adapter));
    }

    [Fact]
    public async Task AnAnswerHereTakesTheNoticeAwayUnlessAnotherRequestWaits()
    {
        var (adapter, broker, center, id) = Own(headless: false);
        using var _ = adapter;
        var first = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id));
        var request = await Open(broker);
        var second = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id));
        await Until(() => broker.Read().Length == 2);
        await broker.AnswerAsync(request.Key, id, id, new JsonObject { ["choice"] = "accept" });
        Assert.Contains("\"allow\"", await first);
        Assert.True(Asks(center, id));
        Assert.Equal("waiting", Status(adapter));
        request = await Open(broker);
        await broker.AnswerAsync(request.Key, id, id, new JsonObject { ["choice"] = "decline" });
        Assert.Contains("\"deny\"", await second);
        await Until(() => !Asks(center, id) && Status(adapter) == "running");
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task AfterTheTimeLimitTheRequestGoesAndTheFallbackStaysAsItWas(bool headless)
    {
        var (adapter, broker, center, id) = Own(headless);
        using var _ = adapter;
        adapter.DecisionWindow = TimeSpan.FromMilliseconds(150);
        var answer = await Send(adapter.ApprovalPipe, Hook(headless ? "PreToolUse" : "PermissionRequest", id));
        Assert.Equal(ClaudeAdapter.FallbackAnswer("PreToolUse", headless), answer);
        Assert.Empty(broker.Read());
        if (headless) { await Until(() => Status(adapter) == "running"); return; }
        // In a terminal Claude now asks in its own dialog: that is still true, until the session goes on.
        Assert.True(Asks(center, id));
        Assert.Equal("waiting", Status(adapter));
        await Send(adapter.ApprovalPipe, Hook("PostToolUse", id));
        Assert.False(Asks(center, id));
        Assert.Equal("running", Status(adapter));
    }

    [Fact]
    public async Task AnExternalQuestionGoesWithItsAnswerAndAfterTheTimeLimitWithTheNextEvent()
    {
        var broker = new RequestBroker(_directory); var center = new NotificationCenter(_directory);
        string observe = PipeName("Observe"), approve = PipeName("Approve"), id = Guid.NewGuid().ToString();
        using var adapter = new ClaudeAdapter(broker, center, observe, approve) { ExternalApprovalsEnabled = true };
        var hook = Send(approve, Hook("PermissionRequest", id), confirmed: true);
        var request = await Open(broker);
        Assert.True(Asks(center, id));
        await broker.AnswerAsync(request.Key, id, request.ConnectionId, new JsonObject { ["choice"] = "decline" });
        Assert.Contains("\"deny\"", await hook);
        await Until(() => !Asks(center, id) && Status(adapter) == "running");

        adapter.ExternalWindow = TimeSpan.FromMilliseconds(150);
        Assert.Equal("{}", await Send(approve, Hook("PermissionRequest", id), confirmed: true));
        Assert.Empty(broker.Read());
        Assert.True(Asks(center, id));
        Assert.Equal("waiting", Status(adapter));
        adapter.ApplyObservedForTest(Hook("Stop", id));
        Assert.False(Asks(center, id));
    }

    [Theory]
    [InlineData("UserPromptSubmit", "waiting")] // also a turn Claude starts on its own
    [InlineData("Stop", "waiting")]
    [InlineData("StopFailure", "error")]
    public async Task ARequestOfABackgroundAgentStaysWhenTheMainAgentGoesOn(string kind, string status)
    {
        var (adapter, broker, center, id) = Own(headless: false);
        using var _ = adapter;
        var hook = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id, agent: "a1"));
        await Open(broker);
        foreach (var other in new[] { Hook(kind, id), Hook("PostToolUse", id), Hook("PostToolUse", id, agent: "a2"), Hook("Notification", id, type: "idle_prompt") })
            Assert.Equal("{}", await Send(adapter.ApprovalPipe, other));
        Assert.False(Assert.Single(broker.Read()).Stale);
        Assert.True(Asks(center, id));
        Assert.Equal(status, Status(adapter));
        // Its own next step tells that it was decided in Claude.
        Assert.Equal("{}", await Send(adapter.ApprovalPipe, Hook("PostToolUse", id, agent: "a1")));
        Assert.Equal("{}", await hook);
        Assert.Empty(broker.Read());
        await Until(() => !Asks(center, id));
    }

    [Fact]
    public async Task AnAgentDecidesNothingForTheMainAgentAndTheEndOfTheSessionEndsAll()
    {
        var (adapter, broker, center, id) = Own(headless: false);
        using var _ = adapter;
        var main = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id));
        await Open(broker);
        var agents = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id, agent: "a1", command: "npm publish"));
        await Until(() => broker.Read().Length == 2);
        await Send(adapter.ApprovalPipe, Hook("PostToolUse", id, agent: "a1")); // the main agent's command
        Assert.Equal(2, broker.Read().Length);
        await Send(adapter.ApprovalPipe, Hook("SessionEnd", id));
        Assert.All(await Task.WhenAll(main, agents), answer => Assert.Equal("{}", answer));
        Assert.Empty(broker.Read());
        await Until(() => !Asks(center, id) && Status(adapter) == "ended");
    }

    [Fact]
    public async Task AnExternalAgentsRequestStaysAsLongAsAnAgentWorksInTheBackground()
    {
        var broker = new RequestBroker(_directory); var center = new NotificationCenter(_directory);
        string observe = PipeName("Observe"), approve = PipeName("Approve"), id = Guid.NewGuid().ToString();
        using var adapter = new ClaudeAdapter(broker, center, observe, approve) { ExternalApprovalsEnabled = true };
        JsonNode Stop(params string[] tasks) { var stop = Hook("Stop", id); stop["background_tasks"] = JsonOptions.Node(tasks.Select(type => new { type })); return stop; }
        string? Output() => adapter.Snapshot()["sessions"]!.AsArray().Single()!["output"]?.GetValue<string>();
        var hook = Send(approve, Hook("PermissionRequest", id, agent: "a1"), confirmed: true);
        await Open(broker);
        var stop = Stop("shell", "subagent"); stop["last_assistant_message"] = "first";
        await Observe(observe, stop);
        await Until(() => Output() == "first");
        // Claude's own reminder of the same question brings no second notice and ends nothing.
        await Observe(observe, Hook("Notification", id, type: "permission_prompt", message: "Claude needs your permission"));
        await Task.Delay(300);
        Assert.False(hook.IsCompleted);
        Assert.False(Assert.Single(broker.Read()).Stale);
        Assert.True(Asks(center, id));
        Assert.Equal("waiting", Status(adapter));
        await Observe(observe, Stop("shell"));
        Assert.Equal("{}", await hook);
        Assert.Empty(broker.Read());
        await Until(() => !Asks(center, id) && Status(adapter) == "completed");
    }

    [Fact]
    public async Task OneToolThatRanSettlesOneOfTwoEqualRequests()
    {
        var (adapter, broker, center, id) = Own(headless: false);
        using var _ = adapter;
        var first = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id));
        var request = await Open(broker);
        var second = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id));
        await Until(() => broker.Read().Length == 2);
        // Allowed here: its tool reports back, which says nothing about the other one.
        await broker.AnswerAsync(request.Key, id, id, new JsonObject { ["choice"] = "accept" });
        Assert.Contains("\"allow\"", await first);
        await Send(adapter.ApprovalPipe, Hook("PostToolUse", id));
        await Task.Delay(200);
        Assert.False(second.IsCompleted);
        Assert.False(Assert.Single(broker.Read()).Stale);
        Assert.True(Asks(center, id));
        Assert.Equal("waiting", Status(adapter));
        // Both open: one event takes one away, the next the other.
        var third = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id));
        await Until(() => broker.Read().Length == 2);
        await Send(adapter.ApprovalPipe, Hook("PostToolUse", id));
        await Until(() => broker.Read().Length == 1);
        await Task.Delay(200);
        Assert.Single(broker.Read());
        Assert.True(Asks(center, id));
        await Send(adapter.ApprovalPipe, Hook("PostToolUse", id));
        Assert.All(await Task.WhenAll(second, third), answer => Assert.Equal("{}", answer));
        await Until(() => !Asks(center, id) && Status(adapter) == "running");
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task AQuestionClaudeAsksItselfOutlivesTheAnswerToAnotherOne(bool external)
    {
        var broker = new RequestBroker(_directory); var center = new NotificationCenter(_directory);
        string observe = PipeName("Observe"), approve = PipeName("Approve"), id = Guid.NewGuid().ToString();
        var time = new SteppedTime();
        using var adapter = new ClaudeAdapter(broker, center, observe, approve) { ExternalApprovalsEnabled = true, Time = time };
        if (!external) { adapter.TrackOwnedSession(id, _directory, headless: false); approve = adapter.ApprovalPipe; }
        // Two at the same time. Nobody answers the first one in time: Claude now asks in its own dialog.
        adapter.ExternalWindow = adapter.DecisionWindow = TimeSpan.FromSeconds(2);
        var first = Send(approve, Hook("PermissionRequest", id), confirmed: external);
        await Open(broker);
        await Until(() => time.Running == 1); // its own two seconds run
        adapter.ExternalWindow = adapter.DecisionWindow = TimeSpan.FromSeconds(60);
        var second = Send(approve, Hook("PermissionRequest", id, command: "npm publish"), confirmed: external);
        await Until(() => broker.Read().Length == 2 && time.Running == 2);
        time.Advance(TimeSpan.FromSeconds(2));
        Assert.Equal("{}", await first);
        var request = await Open(broker);
        await broker.AnswerAsync(request.Key, id, request.ConnectionId, new JsonObject { ["choice"] = "accept" });
        Assert.Contains("\"allow\"", await second);
        await Task.Delay(300);
        Assert.True(Asks(center, id));
        Assert.Equal("waiting", Status(adapter));
        if (!external)
        {
            await Send(approve, Hook("PostToolUse", id, command: "npm publish"));
            Assert.True(Asks(center, id));
            Assert.Equal("waiting", Status(adapter));
        }
        await (external ? Observe(observe, Hook("Stop", id)) : Send(approve, Hook("PostToolUse", id)));
        await Until(() => !Asks(center, id) && Status(adapter) == (external ? "completed" : "running"));
    }

    [Theory]
    [InlineData(true, null)]
    [InlineData(false, null)]
    [InlineData(true, "a1")]
    [InlineData(false, "a1")]
    public async Task ALaterRequestTellsThatTheSameAgentsQuestionInClaudesDialogIsOver(bool external, string? agent)
    {
        var broker = new RequestBroker(_directory); var center = new NotificationCenter(_directory);
        string approve = PipeName("Approve"), id = Guid.NewGuid().ToString();
        using var adapter = new ClaudeAdapter(broker, center, PipeName("Observe"), approve) { ExternalApprovalsEnabled = true };
        if (!external) { adapter.TrackOwnedSession(id, _directory, headless: false); approve = adapter.ApprovalPipe; }
        adapter.ExternalWindow = adapter.DecisionWindow = TimeSpan.FromMilliseconds(150);
        Assert.Equal("{}", await Send(approve, Hook("PermissionRequest", id), confirmed: external));
        adapter.ExternalWindow = adapter.DecisionWindow = TimeSpan.FromSeconds(60);
        var next = Send(approve, Hook("PermissionRequest", id, command: "npm publish", agent: agent), confirmed: external);
        var request = await Open(broker);
        await broker.AnswerAsync(request.Key, id, request.ConnectionId, new JsonObject { ["choice"] = "accept" });
        Assert.Contains("\"allow\"", await next);
        if (agent == null) { await Until(() => !Asks(center, id) && Status(adapter) == "running"); return; }
        await Task.Delay(300);
        Assert.True(Asks(center, id));
        Assert.Equal("waiting", Status(adapter));
    }

    [Theory]
    [InlineData("PreToolUse", null)] // the agent's next step
    [InlineData("Stop", "[]")]
    [InlineData("Stop", null)] // an older Claude does not tell what runs in the background
    [InlineData("SessionEnd", null)]
    public async Task AnAgentsQuestionInClaudesOwnDialogStaysUntilSomethingTellsThatItIsOver(string kind, string? tasks)
    {
        var (adapter, broker, center, id) = Own(headless: false);
        using var _ = adapter;
        adapter.DecisionWindow = TimeSpan.FromMilliseconds(150);
        Assert.Equal("{}", await Send(adapter.ApprovalPipe, Hook("PermissionRequest", id, agent: "a1")));
        Assert.Empty(broker.Read());
        var stop = Hook("Stop", id); stop["background_tasks"] = JsonNode.Parse("""[{"type":"subagent"}]""");
        foreach (var other in new[] { Hook("UserPromptSubmit", id), Hook("PreToolUse", id), stop, Hook("Notification", id, type: "idle_prompt") })
        {
            await Send(adapter.ApprovalPipe, other);
            Assert.True(Asks(center, id));
            Assert.Equal("waiting", Status(adapter));
        }
        var end = Hook(kind, id, command: "git status", agent: kind == "PreToolUse" ? "a1" : null);
        if (tasks != null) end["background_tasks"] = JsonNode.Parse(tasks);
        await Send(adapter.ApprovalPipe, end);
        Assert.False(Asks(center, id));
        Assert.NotEqual("waiting", Status(adapter));
    }

    [Fact]
    public async Task OnlyAnAnswerFromHereMakesClaudesReminderALateOne()
    {
        var (adapter, broker, center, id) = Own(headless: false);
        using var _ = adapter;
        var reminder = Hook("Notification", id, type: "permission_prompt", message: "Claude needs your permission");
        var hook = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id));
        var request = await Open(broker);
        await broker.AnswerAsync(request.Key, id, id, new JsonObject { ["choice"] = "decline" });
        await hook;
        await Until(() => !Asks(center, id) && Status(adapter) == "running");
        await Send(adapter.ApprovalPipe, reminder);
        Assert.False(Asks(center, id));
        // Decided in Claude: what it asks a moment later is a new question.
        hook = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id));
        await Open(broker);
        await Send(adapter.ApprovalPipe, Hook("PostToolUse", id));
        await hook;
        await Until(() => !Asks(center, id) && Status(adapter) == "running");
        await Send(adapter.ApprovalPipe, reminder);
        Assert.True(Asks(center, id));
        Assert.Equal("waiting", Status(adapter));
    }

    [Fact]
    public async Task AfterAChangeOfTheFolderTheSessionStaysWithItsProjectAndARequestShowsWhereItRuns()
    {
        var folder = Directory.CreateDirectory(FilePath("sub")).FullName;
        var (adapter, broker, center, id) = Own(headless: true);
        using var _ = adapter;
        var read = Hook("PreToolUse", id, cwd: folder); read["tool_name"] = "Read";
        Assert.Equal("{}", await Send(adapter.ApprovalPipe, read));
        var hook = Send(adapter.ApprovalPipe, Hook("PreToolUse", id, cwd: folder));
        var request = await Open(broker);
        Assert.Equal((folder, folder), (request.Project, request.Payload["cwd"]!.GetValue<string>()));
        Assert.Equal(_directory, adapter.Snapshot()["sessions"]!.AsArray().Single()!["cwd"]!.GetValue<string>());
        await broker.AnswerAsync(request.Key, id, id, new JsonObject { ["choice"] = "decline" });
        Assert.Contains("\"deny\"", await hook);
        // No network or device path, and the safe answer stays "deny".
        foreach (var wrong in new[] { @"\\server\share", "//server/share", @"\\?\C:\Windows", @"\\.\C:\" })
            Assert.Equal(ClaudeAdapter.DenyAnswer("PermissionRequest"), await Send(adapter.ApprovalPipe, Hook("PermissionRequest", id, cwd: wrong)));
        Assert.Empty(broker.Read());
    }

    [Fact]
    public async Task AnExternalSessionIsFollowedIntoAnotherFolder()
    {
        var folder = Directory.CreateDirectory(FilePath("sub")).FullName;
        var broker = new RequestBroker(_directory); var center = new NotificationCenter(_directory);
        string observe = PipeName("Observe"), approve = PipeName("Approve"), id = Guid.NewGuid().ToString();
        using var adapter = new ClaudeAdapter(broker, center, observe, approve) { ExternalApprovalsEnabled = true };
        adapter.ApplyObservedForTest(Hook("SessionStart", id));
        var hook = Send(approve, Hook("PermissionRequest", id, cwd: folder), confirmed: true);
        var request = await Open(broker);
        Assert.Equal((folder, folder), (request.Project, request.Payload["cwd"]!.GetValue<string>()));
        await Observe(observe, Hook("Stop", id, cwd: folder));
        Assert.Equal("{}", await hook);
        await Until(() => !Asks(center, id) && Status(adapter) == "completed");
        Assert.Equal(_directory, adapter.Snapshot()["sessions"]!.AsArray().Single()!["cwd"]!.GetValue<string>());
        Assert.Equal(_directory, Assert.Single(center.Read()).Message); // the end of the answer names the project
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ClosingEmberDeckKeepsTheNoticeOfAnOpenRequestForTheNextStart(bool headless)
    {
        // In a terminal session the order in which the waits end differs from run to run.
        for (var round = 0; round < (headless ? 1 : 15); round++)
        {
            var (adapter, broker, center, id) = Own(headless);
            var hook = Send(adapter.ApprovalPipe, Hook(headless ? "PreToolUse" : "PermissionRequest", id));
            await Open(broker);
            if (headless) await Send(adapter.ApprovalPipe, Hook("Notification", id, type: "permission_prompt", message: "Claude needs your permission"));
            adapter.Dispose();
            Assert.Null(await hook);
            Assert.True(Asks(new NotificationCenter(_directory), id), "round " + round);
            center.Expire(_ => true);
            broker.DismissStale();
        }
    }

    [Fact]
    public async Task ClosingEmberDeckLeavesAnOpenRequestAsUnclearForTheNextStart()
    {
        var (adapter, broker, _, id) = Own(headless: false);
        var hook = Send(adapter.ApprovalPipe, Hook("PermissionRequest", id));
        await Open(broker);
        adapter.Dispose();
        Assert.Null(await hook); // nothing is written: Claude asks itself
        await Until(() => broker.Read() is [{ Stale: true }]);
        Assert.True(Assert.Single(new RequestBroker(_directory).Read()).Stale);
    }

    [Fact]
    public void AnEndedSessionLeavesNothingBehind()
    {
        var (adapter, broker, center, id) = Own(headless: false);
        using var _ = adapter;
        center.Add(AgentNotices.Session(id) + "ask:1-1", Claude, Approval, "Text", "high");
        broker.Add(Claude, id, id, "project", "PermissionRequest", new JsonObject(), ["accept"], _ => Task.CompletedTask);
        adapter.TerminalEnded(id, FilePath("no-plugin"), null);
        Assert.Empty(broker.Read());
        Assert.Empty(center.Read());
    }
}
