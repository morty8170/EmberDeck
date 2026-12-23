using EmberDeck.Agents;

namespace EmberDeck.Services.Remote;

/// <summary>
/// "KI-Freigaben" on a phone or tablet (Android app plan E10, lane L8c): the open requests of Claude Code and Codex as the
/// device's approval card shows them, and an answer from there. The card shows the summary the PC's approval dialog
/// shows first (AgentDialogs.tsx describeRequest: what, the command, file or address, why, where), never the full
/// request, its file contents or diffs (that preview stays on the PC). A device may decline every request it may answer,
/// and allow ("accept", once) only what it shows completely (review L8c, ruling R18): a command, a web page or a search
/// whose texts are whole – not cut, not rewritten on the way to the device. File changes and other tools (their content
/// or preview is not on the device), questions (their answers), "for this session" and "cancel" stay at the PC. The
/// request broker decides under its own lock, so an answer given at the PC first wins and the device's late answer is
/// refused with <see cref="Gone"/>. Every answer from a device that reached the agent – or whose delivery is uncertain – is
/// reported once with the device's id; the host writes it to its log (RemoteTrail), without a notification on the PC.
/// The host's commands "agents.requests" and
/// "agents.decide" (MainWindow.RemoteData.cs) run this; the remote command table hands the keys to the device only as
/// handles of its session (RemoteCommands.Data.cs). Nothing here changes how a headless Claude session is started
/// (--setting-sources user --strict-mcp-config).
/// </summary>
public sealed class RemoteApprovals
{
    public const string Accept = "accept", Decline = "decline";
    internal const int MaxDetail = 1000, MaxReason = 400, MaxWhere = 260, MaxProject = 80, MaxTool = 80, MaxFiles = 10, MaxPath = 260;
    /// <summary>The kinds a device may allow (ruling R18): what the card shows is the whole request.</summary>
    private static readonly HashSet<string> AllowableKinds = new(StringComparer.Ordinal) { "command", "fetch", "search" };
    /// <summary>The input fields of Claude's tools a device may allow (re-review L8c, 6): what the card shows (command and
    /// description, address, search) and what does not change what runs (a time limit, the question about a fetched page,
    /// a search's domain filters). Any other field – "dangerouslyDisableSandbox", "run_in_background", one Claude adds
    /// later – is not on the card, so the request counts as incomplete.</summary>
    private static readonly Dictionary<string, HashSet<string>> ShownInput = new(StringComparer.Ordinal)
    {
        ["Bash"] = new(StringComparer.Ordinal) { "command", "description", "timeout" },
        ["PowerShell"] = new(StringComparer.Ordinal) { "command", "description", "timeout" },
        ["WebFetch"] = new(StringComparer.Ordinal) { "url", "prompt" },
        ["WebSearch"] = new(StringComparer.Ordinal) { "query", "allowed_domains", "blocked_domains" },
    };
    /// <summary>The fields of a Codex command request a device may allow: its ids and the command, folder and reason the
    /// card shows, when it started ("startedAtMs", always sent) and the same command parsed for display ("commandActions";
    /// Codex's app server 0.177: CommandExecutionRequestApprovalParams, integration B16). "kind" only as "command" and
    /// any field that is null carry nothing (<see cref="CodexShown"/>). Any other field with a value (an environment, a
    /// network approval, a policy change, input for a terminal, one Codex adds later) counts as not shown.</summary>
    private static readonly HashSet<string> CodexCommandFields = new(StringComparer.Ordinal)
    {
        "threadId", "turnId", "itemId", "callId", "approvalId", "command", "cwd", "reason", "startedAtMs", "commandActions",
    };

    /// <summary>Whether a field of a Codex command request is on the card or carries nothing that changes what runs.</summary>
    private static bool CodexShown(string name, JsonNode? value) =>
        value is null || CodexCommandFields.Contains(name) || (name == "kind" && Text(value) == "command");

    private readonly RequestBroker _broker;
    private readonly Action<string, string, string, bool> _answered;

    /// <param name="answered">Called after a device's answer went to the agent: the device's id, the agent
    /// ("Claude Code", "Codex"), the choice and whether it was delivered (false: the delivery is uncertain).</param>
    public RemoteApprovals(RequestBroker broker, Action<string, string, string, bool> answered)
    {
        _broker = broker ?? throw new ArgumentNullException(nameof(broker));
        _answered = answered ?? throw new ArgumentNullException(nameof(answered));
    }

    /// <summary>The refusal of an answer to a request that is no longer open (answered at the PC or elsewhere, gone stale,
    /// or the agent stopped waiting): EmberDeck's own text, which a device shows as it is.</summary>
    public static InvalidOperationException Gone() => new InvalidOperationException("Diese Anfrage ist nicht mehr offen: Sie wurde schon beantwortet oder ist abgelaufen.");

    /// <summary>The open requests (stale ones cannot be answered) as summaries, each with the broker's key.</summary>
    public JsonArray Open() => [.. _broker.Read().Where(r => !r.Stale).Select(r => (JsonNode)Summary(r))];

    /// <summary>Answers an open request from a device with <paramref name="choice"/> ("accept" or "decline", and only
    /// what the request offers a device, <see cref="Choices"/>), then reports it with
    /// the <paramref name="device"/>'s id. A request that is not open any more
    /// gives <see cref="Gone"/> and no report. An answer whose delivery failed (the broker's IOException: it may or may not
    /// have reached the agent) is reported as uncertain, and its message reaches the device.</summary>
    public async Task DecideAsync(string key, string choice, string device)
    {
        if (choice is not (Accept or Decline)) throw Arg.Invalid("choice");
        if (string.IsNullOrWhiteSpace(device)) throw Arg.Invalid("device");
        var request = _broker.Read().FirstOrDefault(r => !r.Stale && r.Key == key) ?? throw Gone();
        if (!Choices(request).Contains(choice)) throw RemoteRefused.PcOnly();
        try { await _broker.AnswerAsync(request.Key, request.SessionId, request.ConnectionId, new JsonObject { ["choice"] = choice }); }
        // Answered in between (the broker checks under its lock): the first answer counts.
        catch (InvalidOperationException) { throw Gone(); }
        // The broker's own text ("Antwortübertragung fehlgeschlagen … keine automatische Zustimmung erfolgt."), so the
        // device says what happened instead of a file error; the report says that the delivery is uncertain.
        catch (IOException ex)
        {
            _answered(device, request.Agent, choice, false);
            throw new InvalidOperationException(ex.Message, ex);
        }
        _answered(device, request.Agent, choice, true);
    }

    /// <summary>What a device may answer: "decline" when the request offers it; "accept" when the request offers it and the
    /// device shows all of it (<see cref="AllowableKinds"/>, the texts whole: <see cref="Complete"/>).</summary>
    internal static IReadOnlyList<string> Choices(PendingRequest request)
    {
        var choices = new List<string>(2);
        if (request.Choices.Contains(Accept) && !Question(request) && AllowableKinds.Contains(Kind(request)) && Complete(Texts(request))) choices.Add(Accept);
        if (request.Choices.Contains(Decline)) choices.Add(Decline);
        return choices;
    }

    private static bool Question(PendingRequest request) =>
        Kind(request) == "question" || Field(request, "questions") is JsonArray || (Field(request, "tool_input") as JsonObject)?["questions"] is JsonArray;

    /// <summary>A field of the request's payload (an object from every agent; anything else has none).</summary>
    private static JsonNode? Field(PendingRequest request, string name) => (request.Payload as JsonObject)?[name];

    /// <summary>What the card shows of a request, not cut yet; <c>Unshown</c>: the request carries input the card does not
    /// show (<see cref="ShownInput"/>, <see cref="CodexCommandFields"/>).</summary>
    private sealed record Shown(string Kind, string? Detail, string? Reason, string? Where, string? Tool, List<string> Files, bool Unshown);

    private static Shown Texts(PendingRequest request)
    {
        var payload = request.Payload as JsonObject ?? [];
        var kind = Kind(request);
        string? detail = null, reason = null, where = null, tool = null;
        var files = new List<string>();
        var unshown = false;
        if (Text(payload["tool_name"]) is { } name)
        {
            var input = payload["tool_input"] as JsonObject ?? [];
            // An input that is no object, or a field of it the card does not show, may change what runs.
            if (ShownInput.TryGetValue(name, out var shownFields))
                unshown = payload["tool_input"] is not (null or JsonObject) || input.Any(field => !shownFields.Contains(field.Key));
            detail = name switch
            {
                "Bash" or "PowerShell" => Text(input["command"]),
                "Write" or "Edit" or "MultiEdit" => Text(input["file_path"]),
                "NotebookEdit" => Text(input["notebook_path"]),
                "WebFetch" => Text(input["url"]),
                "WebSearch" => Text(input["query"]),
                _ => null,
            };
            if (kind == "command") (reason, where) = (Text(input["description"]), Text(payload["cwd"]));
            if (kind == "tool") tool = name;
        }
        else if (kind == "command")
        {
            // Exactly as the PC shows it (describeRequest: command.join(" ")): nothing trimmed, nothing left out.
            detail = payload["command"] is JsonArray parts ? Join(parts) : Text(payload["command"]);
            (reason, where) = (Text(payload["reason"]), Text(payload["cwd"]));
            unshown = payload.Any(field => !CodexShown(field.Key, field.Value));
        }
        else if (kind == "files")
        {
            (detail, reason) = (Text(payload["grantRoot"]), Text(payload["reason"]));
            files = [.. (payload["affectedFiles"] as JsonArray ?? []).OfType<JsonObject>().Select(f => Text(f["path"])).OfType<string>()];
        }
        return new Shown(kind, detail, reason, where, tool, files, unshown);
    }

    /// <summary>Whether a device sees all of what it would allow: a command, address or search that is there, every text
    /// whole – not cut here, and not one the way to the device removes or rewrites (a file: address, an address of the
    /// dashboard's own picture hosts: RemoteProjection.Scrub) – and no input the card does not show.</summary>
    private static bool Complete(Shown shown) =>
        !shown.Unshown && shown.Detail is { Length: > 0 and <= MaxDetail } && Whole(shown.Detail, MaxDetail) && Whole(shown.Reason, MaxReason) && Whole(shown.Where, MaxWhere);

    private static bool Whole(string? text, int max) => text is null || (text.Length <= max && !RemoteProjection.Rewritten(text));

    /// <summary>A list joined like JavaScript's Array.join(" ") (describeRequest): texts as they are, null as nothing,
    /// numbers and the like as their JSON text, an object as "[object Object]", a nested list joined with ",".</summary>
    private static string Join(JsonArray parts, string separator = " ") => string.Join(separator, parts.Select(part => part switch
    {
        null => "",
        JsonValue value when value.TryGetValue<string>(out var text) => text,
        JsonValue value => value.ToJsonString(),
        JsonArray list => Join(list, ","),
        _ => "[object Object]",
    }));

    /// <summary>The summary of a request as the device's card shows it: agent, project folder, kind (a fixed word the card
    /// names in its language: command, write, edit, notebook, fetch, search, question, tool, files, other), the tool's
    /// name for any other tool, the command, file, address or search (<see cref="MaxDetail"/> characters at most), why,
    /// where it runs, the files of a Codex file change (ten, the rest as a count), whether the texts are whole
    /// ("complete"), whether it comes from a Claude session started outside EmberDeck and whether allowing it needs a second
    /// tap (as on the PC), the answers a device may give and when it was asked. The broker's key is there for the table,
    /// which replaces it with a handle.</summary>
    internal static JsonObject Summary(PendingRequest request)
    {
        var payload = request.Payload as JsonObject ?? [];
        var shown = Texts(request);
        var files = new JsonArray();
        foreach (var path in shown.Files.Take(MaxFiles)) files.Add(Clip(path, MaxPath));
        var external = payload["external"] is JsonValue flag && flag.TryGetValue<bool>(out var outside) && outside && request.ConnectionId.StartsWith("external:", StringComparison.Ordinal);
        var choices = new JsonArray();
        foreach (var choice in Choices(request)) choices.Add(choice);
        return new JsonObject
        {
            ["key"] = request.Key,
            ["agent"] = request.Agent is "Claude Code" or "Codex" ? request.Agent : null,
            ["project"] = Project(request.Project),
            ["kind"] = shown.Kind,
            ["tool"] = shown.Tool is null ? null : Clip(shown.Tool, MaxTool),
            ["detail"] = shown.Detail is null ? null : Clip(shown.Detail, MaxDetail),
            ["reason"] = shown.Reason is null ? null : Clip(shown.Reason, MaxReason),
            ["where"] = shown.Where is null ? null : Clip(shown.Where, MaxWhere),
            ["files"] = files,
            ["moreFiles"] = Math.Max(0, shown.Files.Count - MaxFiles),
            ["complete"] = Complete(shown),
            ["external"] = external,
            // Same list as externalApproval.ts needsSecondTap and ClaudeAdapter.ReadOnlyTools.
            ["confirm"] = external && !(Text(payload["tool_name"]) is { } used && ClaudeAdapter.ReadOnlyTools.Contains(used)),
            ["choices"] = choices,
            ["at"] = request.CreatedAt.ToString("O", System.Globalization.CultureInfo.InvariantCulture),
        };
    }

    /// <summary>The kind of a request in the words of describeRequest (AgentDialogs.tsx).</summary>
    private static string Kind(PendingRequest request)
    {
        if (Text(Field(request, "tool_name")) is { } tool)
            return tool switch
            {
                "Bash" or "PowerShell" => "command",
                "Write" => "write",
                "Edit" or "MultiEdit" => "edit",
                "NotebookEdit" => "notebook",
                "WebFetch" => "fetch",
                "WebSearch" => "search",
                "AskUserQuestion" => "question",
                _ => "tool",
            };
        if (request.Method.Contains("commandExecution", StringComparison.Ordinal)) return "command";
        if (request.Method.Contains("fileChange", StringComparison.Ordinal)) return "files";
        if (request.Method == "item/tool/requestUserInput" || Field(request, "questions") is JsonArray) return "question";
        return "other";
    }

    /// <summary>The project's folder name (the agent reports its working folder), as the PC's agents card shows it.</summary>
    private static string? Project(string? folder)
    {
        var name = string.IsNullOrWhiteSpace(folder) ? null : folder.TrimEnd('\\', '/').Split('\\', '/').LastOrDefault();
        return string.IsNullOrWhiteSpace(name) ? null : Clip(name, MaxProject);
    }

    /// <summary>A text that is not empty, trimmed (as describeRequest reads it).</summary>
    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) && !string.IsNullOrWhiteSpace(text) ? text.Trim() : null;

    private static string Clip(string text, int max) => text.Length <= max ? text : text[..(max - 1)] + "…";
}
