using EmberDeck.Agents;

namespace EmberDeck.Services.Remote;

/// <summary>
/// "KI-Freigaben" on a phone or tablet (Android app plan E10, lane L8c): the open requests of Claude Code and Codex as the
/// device's approval card shows them, and an answer from there. The card shows the summary the PC's approval dialog
/// shows first (AgentDialogs.tsx describeRequest: what, the command, file or address, why, where), never the full
/// request, its file contents or diffs (that preview stays on the PC). A device may only allow ("accept", once) or
/// decline ("decline"): questions are answered at the PC, "for this session" and "cancel" stay there as well. The request
/// broker decides under its own lock, so an answer given at the PC first wins and the device's late answer is refused with
/// <see cref="Gone"/>. Every answer from a device that reached the agent is reported on the PC (the host shows a Windows
/// notice naming the device). The host's commands "agents.requests" and "agents.decide" (MainWindow.RemoteData.cs) run
/// this; the remote command table hands the keys to the device only as handles of its session (RemoteCommands.Data.cs).
/// Nothing here changes how a headless Claude session is started (--setting-sources user --strict-mcp-config).
/// </summary>
public sealed class RemoteApprovals
{
    public const string Accept = "accept", Decline = "decline";
    internal const int MaxDetail = 1000, MaxReason = 400, MaxWhere = 260, MaxProject = 80, MaxTool = 80, MaxFiles = 10, MaxPath = 260;

    private readonly RequestBroker _broker;
    private readonly Action<string, string, string> _answered;

    /// <param name="answered">Called after an answer reached the agent: the device's stored name, the agent ("Claude
    /// Code", "Codex") and the choice. The host shows the Windows notice with it (never logged with the name).</param>
    public RemoteApprovals(RequestBroker broker, Action<string, string, string> answered)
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
    /// what the request offers a device, <see cref="Choices"/>), then reports it. A request that is not open any more
    /// gives <see cref="Gone"/> and no report; an answer the agent could not receive is not reported either (nothing was
    /// allowed) and its message reaches the device.</summary>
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
        // device says what happened instead of a file error.
        catch (IOException ex) { throw new InvalidOperationException(ex.Message, ex); }
        _answered(device, request.Agent, choice);
    }

    /// <summary>What a device may answer: "accept" when the request offers it and is no question (a question needs its
    /// answers, which are given at the PC), "decline" when the request offers it.</summary>
    internal static IReadOnlyList<string> Choices(PendingRequest request)
    {
        var choices = new List<string>(2);
        if (request.Choices.Contains(Accept) && !Question(request)) choices.Add(Accept);
        if (request.Choices.Contains(Decline)) choices.Add(Decline);
        return choices;
    }

    private static bool Question(PendingRequest request) =>
        Kind(request) == "question" || Field(request, "questions") is JsonArray || (Field(request, "tool_input") as JsonObject)?["questions"] is JsonArray;

    /// <summary>A field of the request's payload (an object from every agent; anything else has none).</summary>
    private static JsonNode? Field(PendingRequest request, string name) => (request.Payload as JsonObject)?[name];

    /// <summary>The summary of a request as the device's card shows it: agent, project folder, kind (a fixed word the card
    /// names in its language: command, write, edit, notebook, fetch, search, question, tool, files, other), the tool's
    /// name for any other tool, the command, file, address or search (<see cref="MaxDetail"/> characters at most), why,
    /// where it runs, the files of a Codex file change (ten, the rest as a count), whether it comes from a Claude session
    /// started outside EmberDeck and whether allowing it needs a second tap (as on the PC), the answers a device may give
    /// and when it was asked. The broker's key is there for the table, which replaces it with a handle.</summary>
    internal static JsonObject Summary(PendingRequest request)
    {
        var payload = request.Payload as JsonObject ?? [];
        var kind = Kind(request);
        string? detail = null, reason = null, where = null, tool = null;
        var files = new JsonArray();
        var moreFiles = 0;
        if (Text(payload["tool_name"]) is { } name)
        {
            var input = payload["tool_input"] as JsonObject ?? [];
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
            if (kind == "tool") tool = Clip(name, MaxTool);
        }
        else if (kind == "command")
        {
            detail = payload["command"] is JsonArray parts ? string.Join(' ', parts.Select(Text).OfType<string>()) : Text(payload["command"]);
            (reason, where) = (Text(payload["reason"]), Text(payload["cwd"]));
        }
        else if (kind == "files")
        {
            (detail, reason) = (Text(payload["grantRoot"]), Text(payload["reason"]));
            var paths = (payload["affectedFiles"] as JsonArray ?? []).OfType<JsonObject>().Select(f => Text(f["path"])).OfType<string>().ToList();
            foreach (var path in paths.Take(MaxFiles)) files.Add(Clip(path, MaxPath));
            moreFiles = Math.Max(0, paths.Count - MaxFiles);
        }
        var external = payload["external"] is JsonValue flag && flag.TryGetValue<bool>(out var outside) && outside && request.ConnectionId.StartsWith("external:", StringComparison.Ordinal);
        var choices = new JsonArray();
        foreach (var choice in Choices(request)) choices.Add(choice);
        return new JsonObject
        {
            ["key"] = request.Key,
            ["agent"] = request.Agent is "Claude Code" or "Codex" ? request.Agent : null,
            ["project"] = Project(request.Project),
            ["kind"] = kind,
            ["tool"] = tool,
            ["detail"] = detail is null ? null : Clip(detail, MaxDetail),
            ["reason"] = reason is null ? null : Clip(reason, MaxReason),
            ["where"] = where is null ? null : Clip(where, MaxWhere),
            ["files"] = files,
            ["moreFiles"] = moreFiles,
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
