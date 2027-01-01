using EmberDeck.Services;

namespace EmberDeck.Agents;

/// <summary>A hook event EmberDeck turns away as expected (a session it does not own or know, another project): answered
/// without an error in the log, because hooks of other sessions reach EmberDeck all the time.</summary>
public sealed class ClaudeSessionRejectedException(string message) : InvalidOperationException(message);

// Only documented hook/statusLine fields are consumed. No transcripts or credentials are read.
/// <param name="settle">Withdraws the requests of a session that a hook event shows to be decided in Claude itself, and says
/// whether another question of it still waits for an answer (ClaudeAdapter.Settle).</param>
/// <param name="clock">The clock (tests).</param>
internal sealed class ClaudeTelemetry(NotificationCenter notifications, Func<string, JsonNode, bool>? settle = null, Func<DateTimeOffset>? clock = null)
{
    private DateTimeOffset Now => clock?.Invoke() ?? DateTimeOffset.UtcNow;
    public Dictionary<string, JsonNode> Sessions { get; } = [];
    public JsonNode? Limits { get; private set; }
    public DateTimeOffset? LimitsAt { get; private set; }
    public DateTimeOffset? UpdatedAt { get; private set; }
    /// <summary>Observed sessions report a finished answer only after a turn of at least this long, unless every turn is
    /// wanted: in the terminal the person usually watches the answer arrive. Questions and errors are always reported.</summary>
    public static readonly TimeSpan LongTurn = TimeSpan.FromSeconds(60);
    public bool NotifyEveryTurn { get; set; }

    public JsonNode Apply(JsonNode input, bool statusLine, bool observed)
    {
        var id = Text(input["session_id"]);
        var cwd = Text(input["cwd"] ?? input["workspace"]?["current_dir"]);
        if (id.Length is 0 or > 128 || !Path.IsPathFullyQualified(cwd)) throw new InvalidDataException("Ungültige Claude-Sitzung.");
        cwd = Folder(input);
        if (!Sessions.TryGetValue(id, out var session))
        {
            if (!observed || !Directory.Exists(cwd)) throw new ClaudeSessionRejectedException("Unbekannte Claude-Sitzung.");
            session = JsonOptions.Node(new { id, title = Path.GetFileName(cwd), cwd, status = "idle", owned = false, startedAt = Now, turnNumber = 0 });
            Sessions[id] = session;
            Prune(Now);
        }
        // Claude names the folder it works in, which changes with "cd" or a worktree: the session stays with the project it
        // started in. Only a local folder counts, never a network or device path.
        if (cwd.StartsWith(@"\\", StringComparison.Ordinal) && !string.Equals(Path.TrimEndingDirectorySeparator(Path.GetFullPath(Text(session["cwd"]))), cwd, StringComparison.OrdinalIgnoreCase))
            throw new ClaudeSessionRejectedException("Projektzuordnung stimmt nicht überein.");
        if (!observed && session["owned"]?.GetValue<bool>() != true) throw new ClaudeSessionRejectedException("Claude-Sitzung wird nur beobachtet.");
        // Managed sessions already have their own permission-capable hooks. Do not apply global hooks twice.
        if (observed && !statusLine && session["owned"]?.GetValue<bool>() == true) return session;
        var now = Now;
        UpdatedAt = now;
        session["updatedAt"] = now;
        if (statusLine)
        {
            session["model"] = input["model"]?["id"]?.DeepClone();
            var context = input["context_window"];
            session["context"] = context == null ? null : JsonOptions.Node(new
            {
                usedPercent = Percentage(context["used_percentage"]),
                size = Number(context["context_window_size"]),
                updatedAt = now
            });
            session["telemetryAt"] = now;
            Named(session, Text(input["session_name"]));
            // Absence is not zero: a session that has asked Claude nothing yet names no limits, which says nothing about the
            // account. Each window is optional (not every plan has the 5-hour one) and expires independently.
            if (input["rate_limits"] is not JsonObject reported) return session;
            var counts = false;
            JsonNode? primary = Reported(id, "primary", Window(reported["five_hour"], 300, now), ref counts), secondary = Reported(id, "secondary", Window(reported["seven_day"], 10080, now), ref counts);
            Limits = JsonOptions.Node(new { rateLimits = new { primary, secondary } });
            if (counts) LimitsAt = now;
            LimitNotices();
            return session;
        }
        var kind = Text(input["hook_event_name"]);
        session["step"] = Clip(Text(input["tool_name"]) is { Length: > 0 } tool ? tool : kind, 200);
        // While another question of the session waits (of an agent in the background, or beside the tool that ran), its notice
        // stays and the session keeps waiting.
        var waits = settle?.Invoke(id, input) == true;
        _atPrompt.Remove(id); _gaveUp.Remove(id);
        void Over() { if (!waits) Answered(id, here: false); }
        switch (kind)
        {
            case "SessionStart":
                // Claude summed up a conversation that became too long: in the middle of a task the work goes on.
                if (!(Text(input["source"]) == "compact" && Active(session))) { session["status"] = waits ? "waiting" : "idle"; Background(session, false); }
                if (input["model"] is JsonValue) session["model"] = input["model"]!.DeepClone();
                Named(session, Text(input["session_title"]));
                Over();
                break;
            case "UserPromptSubmit":
                NewRound(id, waits);
                session["turnNumber"] = (session["turnNumber"]?.GetValue<int>() ?? 0) + 1;
                // While agents worked on in the background it is still the same task, which began earlier.
                if (!Background(session)) session["turnStartedAt"] = now;
                Background(session, false);
                session["status"] = waits ? "waiting" : "running";
                session["error"] = null;
                // "output" is the answer of this turn, not of the one before.
                session["output"] = "";
                // A task EmberDeck started keeps the name of its first one; a watched session shows what it works on.
                if (session["owned"]?.GetValue<bool>() != true && Text(input["prompt"]) is { Length: > 0 } prompt && !FromAgent(prompt)) session["title"] = Clip(prompt, 200);
                break;
            case "PreToolUse": case "PostToolUse": case "PostToolUseFailure":
                if (waits) break;
                session["status"] = "running";
                Over();
                break;
            case "PermissionRequest":
                session["status"] = "waiting";
                // A multiple-choice question is no approval: the notice names it and its (first) question.
                if (Text(input["tool_name"]) == "AskUserQuestion")
                {
                    var question = input["tool_input"] is JsonObject toolInput && toolInput["questions"] is JsonArray { Count: > 0 } questions && questions[0] is JsonObject first ? Clip(Text(first["question"]), 2000) : "";
                    Ask(id, "permission_prompt", "Claude hat eine Rückfrage", question.Length > 0 ? question : cwd, request: true);
                }
                else Ask(id, "permission_prompt", "Claude wartet auf Freigabe", cwd, request: true);
                break;
            case "Stop":
                // The answer is there, but an agent works on in the background: Claude goes on by itself once it reports back.
                var goesOn = AgentsAtWork(input) == true;
                session["status"] = waits ? "waiting" : goesOn ? "running" : "completed";
                if (goesOn && !waits) session["step"] = "Agent";
                Background(session, goesOn);
                Over();
                // Native sessions build their output from the stream; keep earlier turns there.
                if (session["headless"]?.GetValue<bool>() != true) session["output"] = Clip(Text(input["last_assistant_message"]), 16000);
                // No end yet; who wants every answer told hears of this one too.
                if ((!goesOn || NotifyEveryTurn) && TurnWorthNotice(session, now)) TurnEnded(id, Turn(session), false, Text(session["cwd"]));
                break;
            case "StopFailure":
                session["status"] = "error"; Background(session, false);
                Over();
                session["error"] = Clip(Text(input["error_details"] ?? input["error"]), 2000);
                TurnEnded(id, Turn(session), true, Text(session["error"]) is { Length: > 0 } error ? error : Text(session["cwd"]));
                break;
            case "SessionEnd": session["status"] = "ended"; Background(session, false); Answered(id, here: false); break;
            case "Notification":
                var type = Text(input["notification_type"]);
                var message = Clip(Text(input["message"]), 2000);
                var heading = Clip(Text(input["title"]), 200);
                if (type is "permission_prompt" or "elicitation_dialog" or "elicitation_url_dialog" or "agent_needs_input")
                {
                    if (Ask(id, type == "permission_prompt" ? type : type + ":" + message, heading.Length > 0 ? heading : "Claude wartet auf dich", message)) session["status"] = "waiting";
                    break;
                }
                if (type is "elicitation_complete" or "elicitation_response")
                {
                    // The form of a server is filled in or turned down: the end of that question, and no news of its own.
                    if (!_questions.TryGetValue(id, out var form) || !form.Key.StartsWith("elicitation", StringComparison.Ordinal)) break;
                    Over();
                    if (!waits && Text(session["status"]) == "waiting") session["status"] = "running";
                    break;
                }
                // Back at the prompt ("idle_prompt"): the main agent asks nothing, and it is news only when the end of the
                // answer was not reported.
                var idle = type == "idle_prompt";
                // While its agents work Claude waits there as well: that interrupted nothing and is no news.
                if (idle && Background(session)) { Over(); break; }
                if (idle) { Over(); if (!waits) _atPrompt.Add(id); }
                var own = AgentNotices.Session(id);
                if (!idle || !notifications.HasPrefix(own + "end:"))
                    notifications.Add(own + (idle ? $"end:{Turn(session)}:stop" : $"note:{Turn(session)}:{AgentNotices.Hash(type + ":" + message)}"), "Claude Code", heading.Length > 0 ? heading : "Claude-Mitteilung", message);
                break;
        }
        return session;
    }

    /// <summary>The session's last news was that Claude waits at its prompt: a task that still counts as running was
    /// interrupted there (Esc), which Claude tells in no other way (AgentActivity).</summary>
    public bool AtPrompt(string id) => _atPrompt.Contains(id);
    private readonly HashSet<string> _atPrompt = [];

    /// <summary>Whether the end of an answer ("Stop") says that an agent of the session works on in the background:
    /// "background_tasks" lists what still runs there, each with its kind and how it is. A command, a watch or a request to a server
    /// is no agent: what was started for good would keep the task open for days. Null: an older Claude does not tell.</summary>
    internal static bool? AgentsAtWork(JsonNode hook) => hook["background_tasks"] is not JsonArray tasks ? null
        : tasks.OfType<JsonObject>().Any(task => Text(task["type"]) is not ("shell" or "monitor" or "MCP task")
            && Text(task["status"]) is not ("completed" or "failed" or "killed" or "stopped" or "cancelled" or "canceled"));
    /// <summary>A prompt Claude gave itself: what an agent reports back, or a message of another session. Nobody typed it.</summary>
    internal static bool FromAgent(string prompt)
    {
        var text = prompt.AsSpan().TrimStart();
        return text.StartsWith("<task-notification", StringComparison.Ordinal) || text.StartsWith("<agent-message", StringComparison.Ordinal);
    }

    /// <summary>The session works on the word of its last answer alone: an agent is busy in the background.</summary>
    private static bool Background(JsonNode session) => session["background"] is JsonValue value && value.TryGetValue<bool>(out var on) && on;
    private static void Background(JsonNode session, bool on) { if (on) session["background"] = true; else session.AsObject().Remove("background"); }
    /// <summary>How long such a session counts as working without hearing from it. Claude tells when an agent reports back, but that
    /// word can get lost: the agent was stopped, Claude was ended hard, a hook did not start. Agents that did report back took up to
    /// 75 minutes; two hours leave them room, and are as long as the record of the agents' work (<see cref="AgentActivity.Kept"/>).</summary>
    internal static readonly TimeSpan AgentsLimit = TimeSpan.FromHours(2);
    private IEnumerable<KeyValuePair<string, JsonNode>> OnItsWord => Sessions.Where(pair => Background(pair.Value) && Text(pair.Value["status"]) == "running");
    /// <summary>When the next one of them is given up; null: none is like that.</summary>
    public DateTimeOffset? GiveUpAt() => OnItsWord.Select(pair => (DateTimeOffset?)(LastSeen(pair.Value) + AgentsLimit)).Min();
    /// <summary>Takes those nobody heard of for too long as finished with their last answer, without a notice: it would be news of
    /// hours ago. Whether there was one.</summary>
    public bool GiveUp()
    {
        var now = Now; var late = OnItsWord.Where(pair => now - LastSeen(pair.Value) >= AgentsLimit).ToArray();
        foreach (var (id, session) in late)
        {
            session["status"] = "completed"; session["step"] = null; Background(session, false);
            _gaveUp[id] = LastSeen(session);
        }
        return late.Length > 0;
    }
    /// <summary>When a session that was given up was heard of last: nobody knows of work after that (AgentActivity).</summary>
    public DateTimeOffset? GaveUpFrom(string id) => _gaveUp.TryGetValue(id, out var at) ? at : null;
    private readonly Dictionary<string, DateTimeOffset> _gaveUp = [];

    /// <summary>The name Claude gives a session, for example after "/rename"; not the one EmberDeck started it with.</summary>
    private static void Named(JsonNode session, string name)
    {
        if (name.Length > 0 && !(name == ClaudeAdapter.TerminalName && session["owned"]?.GetValue<bool>() == true)) session["title"] = Clip(name, 200);
    }

    /// <summary>The question a session waits with, and when it was answered in EmberDeck. Claude announces one and the same
    /// question twice: as "PermissionRequest" (<paramref name="Request"/>) and some seconds later as the notification
    /// "permission_prompt".</summary>
    private sealed record Question(string Key, bool Request, DateTimeOffset? Answered);
    private readonly Dictionary<string, Question> _questions = [];
    private int _asked;
    /// <summary>A "permission_prompt" this soon after an answer in EmberDeck still belongs to the answered question.</summary>
    internal static readonly TimeSpan Echo = TimeSpan.FromSeconds(15);

    /// <summary>A session asks: one notice per session, the newest question. False when the event only repeats a question
    /// that is answered already.</summary>
    private bool Ask(string id, string key, string title, string message, bool request = false)
    {
        if (!request && _questions.TryGetValue(id, out var last) && last.Key == key)
        {
            if (last.Answered is not { } answered) return true;
            if (last.Request && (Now - answered).Duration() < Echo) return false;
        }
        _questions[id] = new(key, request, null);
        var questions = AgentNotices.Session(id) + "ask:";
        notifications.Add($"{questions}{Now.ToUnixTimeMilliseconds()}-{++_asked}", "Claude Code", title, message, "high", AgentNotices.With(questions));
        return true;
    }
    /// <summary>The session's question is answered in EmberDeck (<paramref name="here"/>), or it is over in another way: its
    /// notice goes. After any other end the next "permission_prompt" is a new question.</summary>
    public void Answered(string id, bool here = true)
    {
        if (_questions.TryGetValue(id, out var question) && question.Answered == null)
        {
            if (here) _questions[id] = question with { Answered = Now }; else _questions.Remove(id);
        }
        notifications.Expire(AgentNotices.With(AgentNotices.Session(id) + "ask:"));
    }
    /// <summary>A session starts its next round: whatever it reported before is over, but not a question that still
    /// <paramref name="waits"/>.</summary>
    public void NewRound(string id, bool waits = false)
    {
        if (!waits) _questions.Remove(id);
        var own = AgentNotices.Session(id);
        notifications.Expire(notice => notice.Id.StartsWith(own, StringComparison.Ordinal) && !(waits && notice.Id.StartsWith(own + "ask:", StringComparison.Ordinal)));
    }
    /// <summary>The end of a session's answer: one notice per session, the newest takes the place of the one before.</summary>
    private void TurnEnded(string id, string turn, bool failed, string message)
    {
        var ends = AgentNotices.Session(id) + "end:";
        notifications.Add(ends + turn + (failed ? ":error" : ":stop"), "Claude Code", failed ? "Claude-Fehler" : "Claude-Antwort beendet", message, failed ? "high" : "normal", AgentNotices.With(ends));
    }
    /// <summary>Names a turn by its number and its start: the numbers begin again with every start of EmberDeck.</summary>
    private static string Turn(JsonNode session) =>
        (session["turnNumber"]?.GetValue<int>() ?? 0) + "-" + ((session["turnStartedAt"] ?? session["startedAt"]) is JsonValue value && value.TryGetValue<DateTimeOffset>(out var at) ? at.ToUnixTimeMilliseconds() : 0);
    /// <summary>A window at 100 % is reported once; a lower value takes the notice back (its reset: AgentNotices). A window
    /// that is not reported says nothing.</summary>
    private void LimitNotices()
    {
        foreach (var key in new[] { "primary", "secondary" })
        {
            var window = Limits?["rateLimits"]?[key];
            if (window?["usedPercent"]?.GetValue<double>() is not { } used) continue;
            var notices = AgentNotices.LimitPrefix + key + ":";
            if (used < 100) notifications.Expire(AgentNotices.With(notices));
            else notifications.Add(notices + window["resetsAt"], "Claude Code", key == "primary" ? "5-Stunden-Limit erreicht" : "Wochenlimit erreicht", "Claude meldet 100 % Nutzung. Resetzeit im KI-Center.", "high", AgentNotices.With(notices));
        }
    }

    public const int MaxSessions = 50;
    public static readonly TimeSpan SessionLifetime = TimeSpan.FromHours(24);
    internal static bool Active(JsonNode session) => session["status"]?.GetValue<string>() is "starting" or "running" or "waiting";
    private static DateTimeOffset LastSeen(JsonNode session) =>
        (session["updatedAt"] ?? session["startedAt"]) is JsonValue value && value.TryGetValue<DateTimeOffset>(out var at) ? at : DateTimeOffset.MinValue;
    /// <summary>Keeps the session list bounded over days of uptime: sessions that are not working any more go after 24
    /// hours, and beyond 50 entries the oldest inactive ones go first. Active sessions always stay.</summary>
    public void Prune(DateTimeOffset now)
    {
        foreach (var (id, session) in Sessions.ToArray())
            if (!Active(session) && now - LastSeen(session) > SessionLifetime) Forget(id);
        foreach (var (id, _) in Sessions.Where(pair => !Active(pair.Value)).OrderBy(pair => LastSeen(pair.Value)).Take(Math.Max(0, Sessions.Count - MaxSessions)).ToArray())
            Forget(id);
    }
    /// <summary>The person takes a finished session off the list, and its notices with it.</summary>
    public void Remove(string id)
    {
        Forget(id);
        notifications.Expire(AgentNotices.With(AgentNotices.Session(id)));
    }
    private void Forget(string id)
    {
        Sessions.Remove(id); _questions.Remove(id); _atPrompt.Remove(id); _gaveUp.Remove(id);
        foreach (var key in new[] { "primary", "secondary" }) _reported.Remove((id, key));
    }

    /// <summary>End of a turn of a task EmberDeck runs headless: its status comes from stream-json, not from hooks.</summary>
    public void NotifyTaskEnd(string id, string turnKey, bool failed, string message) => TurnEnded(id, turnKey, failed, message);

    /// <summary>EmberDeck's own sessions always report the end of an answer; observed ones only after a long turn (or a
    /// turn whose start was not seen), unless every turn is wanted.</summary>
    private bool TurnWorthNotice(JsonNode session, DateTimeOffset now) =>
        NotifyEveryTurn || session["owned"]?.GetValue<bool>() == true
        || session["turnStartedAt"] is not JsonValue started || !started.TryGetValue<DateTimeOffset>(out var at) || now - at >= LongTurn;

    /// <summary>Account limits from a CLI "rate_limit_event" (stream-json); utilization is 0..1.</summary>
    public bool ApplyRateLimitEvent(JsonNode? info)
    {
        if (info is not JsonObject) return false;
        var windows = info["unifiedWindows"] as JsonObject;
        var single = Text(info["rateLimitType"]);
        var now = Now;
        JsonNode? Unified(JsonNode? window, int duration)
        {
            if (window is not JsonObject) return null;
            var used = Number(window["utilization"]);
            var reset = Number(window?["resetsAt"]);
            if (used == null || used > 1.5 || reset == null || reset <= now.ToUnixTimeSeconds() || reset > 253402300799 || reset != Math.Truncate(reset.Value)) return null;
            return JsonOptions.Node(new { usedPercent = Math.Round(Math.Min(100, used.Value * 100), 1), windowDurationMins = duration, resetsAt = (long)reset.Value });
        }
        var primary = Unified(windows?["five_hour"], 300) ?? (single == "five_hour" ? Unified(info, 300) : null);
        var secondary = Unified(windows?["seven_day"], 10080) ?? (single == "seven_day" ? Unified(info, 10080) : null);
        if (primary == null && secondary == null) return false;
        // A single-window update is incremental; one with all windows also leaves out those whose reset has passed. Never
        // infer the missing percentage or revive expired data.
        JsonNode? Live(string key, JsonNode? window)
        {
            if (window == null) return Known(key) is { } known && (windows == null || known["usedPercent"] == null) ? known : null;
            _reporter.Remove(key);
            return window;
        }
        primary = Live("primary", primary); secondary = Live("secondary", secondary);
        Limits = JsonOptions.Node(new { rateLimits = new { primary, secondary } });
        LimitsAt = now; UpdatedAt = now;
        LimitNotices();
        return true;
    }

    /// <summary>What the status line of each session last named, and which session named the window shown (none: a live
    /// answer, <see cref="ApplyRateLimitEvent"/>).</summary>
    private readonly Dictionary<(string Session, string Window), string> _reported = [];
    private readonly Dictionary<string, string> _reporter = [];
    /// <summary>The window to show after the status line of a session. A session repeats what its own last answer said until
    /// the next one, often much later. So the value of another session than the one that named the window shown counts only
    /// when it is news: not when it is repeated, not when it is the first one heard of it and older or lower, and a window
    /// it leaves out says nothing.</summary>
    private JsonNode? Reported(string id, string key, JsonNode? window, ref bool counts)
    {
        static (long, double) Order(JsonNode window) => (window["resetsAt"]!.GetValue<long>(), window["usedPercent"]?.GetValue<double>() ?? 0);
        var known = Known(key);
        var value = window?.ToJsonString();
        var heard = _reported.TryGetValue((id, key), out var before);
        if (value != null) _reported[(id, key)] = value;
        if (known != null && _reporter.GetValueOrDefault(key) != id && (window == null || value == before || (!heard && Order(window).CompareTo(Order(known)) < 0))) return known;
        counts = true;
        // Claude drops a window with its reset; any other one it no longer names is gone.
        if (window == null) return known?["usedPercent"] == null ? known : null;
        _reporter[key] = id;
        return window;
    }

    /// <summary>How long a window keeps its place after its reset.</summary>
    internal static readonly TimeSpan PassedFor = TimeSpan.FromHours(24);
    /// <summary>A window of the last report as it counts now. One whose reset has passed keeps its place for a day without its
    /// old value (the interface says "Zurückgesetzt").</summary>
    private JsonNode? Known(string key)
    {
        if (Limits?["rateLimits"]?[key]?.DeepClone() is not JsonObject window || window["resetsAt"]?.GetValue<long>() is not { } reset) return null;
        var passed = Now.ToUnixTimeSeconds() - reset;
        if (passed >= PassedFor.TotalSeconds) return null;
        if (passed >= 0) window["usedPercent"] = null;
        return window;
    }
    /// <summary>The windows of the account that are known; one Claude did not name is not there.</summary>
    public JsonNode? CurrentLimits() => Limits == null ? null : JsonOptions.Node(new { rateLimits = new { primary = Known("primary"), secondary = Known("secondary") } });
    private static JsonNode? Window(JsonNode? window, int duration, DateTimeOffset now)
    {
        var used = Percentage(window?["used_percentage"]);
        var reset = Number(window?["resets_at"]);
        if (used == null || reset == null || reset <= now.ToUnixTimeSeconds() || reset > 253402300799 || reset != Math.Truncate(reset.Value)) return null;
        return JsonOptions.Node(new { usedPercent = used.Value, windowDurationMins = duration, resetsAt = (long)reset.Value });
    }
    private static double? Number(JsonNode? node) => node is JsonValue value && value.TryGetValue<double>(out var number) && double.IsFinite(number) && number >= 0 ? number : null;
    private static double? Percentage(JsonNode? node) => Number(node) is { } number && number <= 100 ? number : null;
    internal static string Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";
    /// <summary>The folder an event names, where its command runs: a full path, else <see cref="Apply"/> turns the event away.</summary>
    internal static string Folder(JsonNode input) => Path.TrimEndingDirectorySeparator(Path.GetFullPath(Text(input["cwd"] ?? input["workspace"]?["current_dir"])));
    private static string Clip(string text, int length) => text[..Math.Min(length, text.Length)];
}
