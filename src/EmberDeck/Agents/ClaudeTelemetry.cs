using System.Security.Cryptography;
using System.Text;
using EmberDeck.Services;

namespace EmberDeck.Agents;

/// <summary>A hook event EmberDeck turns away as expected (a session it does not own or know, another project): answered
/// without an error in the log, because hooks of other sessions reach EmberDeck all the time.</summary>
public sealed class ClaudeSessionRejectedException(string message) : InvalidOperationException(message);

// Only documented hook/statusLine fields are consumed. No transcripts or credentials are read.
internal sealed class ClaudeTelemetry(NotificationCenter notifications)
{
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
        cwd = Path.TrimEndingDirectorySeparator(Path.GetFullPath(cwd));
        if (!Sessions.TryGetValue(id, out var session))
        {
            if (!observed || !Directory.Exists(cwd)) throw new ClaudeSessionRejectedException("Unbekannte Claude-Sitzung.");
            session = JsonOptions.Node(new { id, title = Path.GetFileName(cwd), cwd, status = "idle", owned = false, startedAt = DateTimeOffset.UtcNow, turnNumber = 0 });
            Sessions[id] = session;
            Prune(DateTimeOffset.UtcNow);
        }
        if (!string.Equals(Path.TrimEndingDirectorySeparator(Path.GetFullPath(Text(session["cwd"]))), cwd, StringComparison.OrdinalIgnoreCase))
            throw new ClaudeSessionRejectedException("Projektzuordnung stimmt nicht überein.");
        if (!observed && session["owned"]?.GetValue<bool>() != true) throw new ClaudeSessionRejectedException("Claude-Sitzung wird nur beobachtet.");
        // Managed sessions already have their own permission-capable hooks. Do not apply global hooks twice.
        if (observed && !statusLine && session["owned"]?.GetValue<bool>() == true) return session;
        var now = DateTimeOffset.UtcNow;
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
            var name = Text(input["session_name"]);
            if (name.Length > 0) session["title"] = Clip(name, 200);
            // Absence is not zero. Each window is optional and expires independently.
            Limits = JsonOptions.Node(new { rateLimits = new { primary = Window(input["rate_limits"]?["five_hour"], 300, now), secondary = Window(input["rate_limits"]?["seven_day"], 10080, now) } });
            LimitsAt = now;
            foreach (var key in new[] { "primary", "secondary" })
            {
                var window = Limits["rateLimits"]?[key];
                if (window?["usedPercent"]?.GetValue<double>() >= 100)
                    Notify(id, "limit:" + key + ":" + window["resetsAt"], key == "primary" ? "5-Stunden-Limit erreicht" : "Wochenlimit erreicht", "Claude meldet 100 % Nutzung. Resetzeit im KI-Center.", "high", accountEvent: true);
            }
            return session;
        }
        var kind = Text(input["hook_event_name"]);
        var turn = session["turnNumber"]?.GetValue<int>() ?? 0;
        session["step"] = Clip(Text(input["tool_name"]) is { Length: > 0 } tool ? tool : kind, 200);
        switch (kind)
        {
            case "SessionStart":
                session["status"] = "idle";
                if (input["model"] is JsonValue) session["model"] = input["model"]!.DeepClone();
                if (Text(input["session_title"]) is { Length: > 0 } title) session["title"] = Clip(title, 200);
                break;
            case "UserPromptSubmit":
                session["turnNumber"] = ++turn;
                session["turnStartedAt"] = now;
                session["status"] = "running";
                session["error"] = null;
                if (Text(input["prompt"]) is { Length: > 0 } prompt) session["title"] = Clip(prompt, 200);
                break;
            case "PreToolUse": case "PostToolUse": case "PostToolUseFailure":
                session["status"] = "running";
                break;
            case "PermissionRequest":
                session["status"] = "waiting";
                // A multiple-choice question is no approval: the notice names it and its (first) question.
                if (Text(input["tool_name"]) == "AskUserQuestion")
                {
                    var question = input["tool_input"] is JsonObject toolInput && toolInput["questions"] is JsonArray { Count: > 0 } questions && questions[0] is JsonObject first ? Clip(Text(first["question"]), 2000) : "";
                    Notify(id, $"{turn}:question:{question}", "Claude hat eine Rückfrage", question.Length > 0 ? question : cwd, "high");
                }
                else Notify(id, $"{turn}:permission", "Claude wartet auf Freigabe", cwd, "high");
                break;
            case "Stop":
                session["status"] = "completed";
                // Native sessions build their output from the stream; keep earlier turns there.
                if (session["headless"]?.GetValue<bool>() != true) session["output"] = Clip(Text(input["last_assistant_message"]), 16000);
                if (TurnWorthNotice(session, now)) Notify(id, $"{turn}:stop", "Claude-Antwort beendet", cwd);
                break;
            case "StopFailure":
                session["status"] = "error";
                session["error"] = Clip(Text(input["error_details"] ?? input["error"]), 2000);
                Notify(id, $"{turn}:error", "Claude-Fehler", Text(session["error"]) is { Length: > 0 } error ? error : cwd, "high");
                break;
            case "SessionEnd": session["status"] = "ended"; break;
            case "Notification":
                var type = Text(input["notification_type"]);
                var waiting = type is "permission_prompt" or "elicitation_dialog" or "elicitation_url_dialog" or "agent_needs_input";
                if (waiting) session["status"] = "waiting";
                Notify(id, type == "permission_prompt" ? $"{turn}:permission" : type == "idle_prompt" ? $"{turn}:stop" : $"{turn}:{type}:{Text(input["message"])}",
                    Text(input["title"]) is { Length: > 0 } notificationTitle ? Clip(notificationTitle, 200) : waiting ? "Claude wartet auf dich" : "Claude-Mitteilung",
                    Clip(Text(input["message"]), 2000), waiting ? "high" : "normal");
                break;
        }
        return session;
    }

    public const int MaxSessions = 50;
    public static readonly TimeSpan SessionLifetime = TimeSpan.FromHours(24);
    private static bool Active(JsonNode session) => session["status"]?.GetValue<string>() is "starting" or "running" or "waiting";
    private static DateTimeOffset LastSeen(JsonNode session) =>
        (session["updatedAt"] ?? session["startedAt"]) is JsonValue value && value.TryGetValue<DateTimeOffset>(out var at) ? at : DateTimeOffset.MinValue;
    /// <summary>Keeps the session list bounded over days of uptime: sessions that are not working any more go after 24
    /// hours, and beyond 50 entries the oldest inactive ones go first. Active sessions always stay.</summary>
    public void Prune(DateTimeOffset now)
    {
        foreach (var (id, session) in Sessions.ToArray())
            if (!Active(session) && now - LastSeen(session) > SessionLifetime) Sessions.Remove(id);
        foreach (var (id, _) in Sessions.Where(pair => !Active(pair.Value)).OrderBy(pair => LastSeen(pair.Value)).Take(Math.Max(0, Sessions.Count - MaxSessions)).ToArray())
            Sessions.Remove(id);
    }

    /// <summary>End of a turn of a task EmberDeck runs headless: its status comes from stream-json, not from hooks.</summary>
    public void NotifyTaskEnd(string id, string turnKey, bool failed, string message) =>
        Notify(id, turnKey + (failed ? ":error" : ":stop"), failed ? "Claude-Fehler" : "Claude-Antwort beendet", message, failed ? "high" : "normal");

    /// <summary>EmberDeck's own sessions always report the end of an answer; observed ones only after a long turn (or a
    /// turn whose start was not seen), unless every turn is wanted.</summary>
    private bool TurnWorthNotice(JsonNode session, DateTimeOffset now) =>
        NotifyEveryTurn || session["owned"]?.GetValue<bool>() == true
        || session["turnStartedAt"] is not JsonValue started || !started.TryGetValue<DateTimeOffset>(out var at) || now - at >= LongTurn;

    /// <summary>Account limits from a CLI "rate_limit_event" (stream-json); utilization is 0..1.</summary>
    public bool ApplyRateLimitEvent(JsonNode? info)
    {
        var windows = info?["unifiedWindows"];
        if (windows == null) return false;
        var now = DateTimeOffset.UtcNow;
        JsonNode? Unified(JsonNode? window, int duration)
        {
            var used = Number(window?["utilization"]);
            var reset = Number(window?["resetsAt"]);
            if (used == null || used > 1.5 || reset == null || reset <= now.ToUnixTimeSeconds() || reset > 253402300799) return null;
            return JsonOptions.Node(new { usedPercent = Math.Round(Math.Min(100, used.Value * 100), 1), windowDurationMins = duration, resetsAt = (long)reset.Value });
        }
        var primary = Unified(windows["five_hour"], 300); var secondary = Unified(windows["seven_day"], 10080);
        if (primary == null && secondary == null) return false;
        Limits = JsonOptions.Node(new { rateLimits = new { primary, secondary } });
        LimitsAt = now; UpdatedAt = now;
        foreach (var key in new[] { "primary", "secondary" })
        {
            var window = Limits["rateLimits"]?[key];
            if (window?["usedPercent"]?.GetValue<double>() >= 100)
                Notify("account", "limit:" + key + ":" + window["resetsAt"], key == "primary" ? "5-Stunden-Limit erreicht" : "Wochenlimit erreicht", "Claude meldet 100 % Nutzung. Resetzeit im KI-Center.", "high", accountEvent: true);
        }
        return true;
    }

    public JsonNode? CurrentLimits()
    {
        var copy = Limits?.DeepClone();
        foreach (var key in new[] { "primary", "secondary" })
            if (copy?["rateLimits"]?[key]?["resetsAt"]?.GetValue<long>() is { } reset && reset <= DateTimeOffset.UtcNow.ToUnixTimeSeconds())
                copy["rateLimits"]![key] = null;
        return copy;
    }
    private void Notify(string id, string key, string title, string message, string priority = "normal", bool accountEvent = false)
    {
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes((accountEvent ? "account" : id) + ":" + key)));
        notifications.Add("claude:" + hash, "Claude Code", title, message, priority);
    }
    private static JsonNode? Window(JsonNode? window, int duration, DateTimeOffset now)
    {
        var used = Percentage(window?["used_percentage"]);
        var reset = Number(window?["resets_at"]);
        if (used == null || reset == null || reset <= now.ToUnixTimeSeconds() || reset > 253402300799 || reset != Math.Truncate(reset.Value)) return null;
        return JsonOptions.Node(new { usedPercent = used.Value, windowDurationMins = duration, resetsAt = (long)reset.Value });
    }
    private static double? Number(JsonNode? node) => node is JsonValue value && value.TryGetValue<double>(out var number) && double.IsFinite(number) && number >= 0 ? number : null;
    private static double? Percentage(JsonNode? node) => Number(node) is { } number && number <= 100 ? number : null;
    private static string Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";
    private static string Clip(string text, int length) => text[..Math.Min(length, text.Length)];
}
