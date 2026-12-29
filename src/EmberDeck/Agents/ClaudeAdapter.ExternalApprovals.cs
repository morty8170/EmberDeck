using System.IO.Pipes;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using EmberDeck.Services;

namespace EmberDeck.Agents;

/// <summary>
/// "Freigaben externer Claude-Sitzungen am Panel beantworten" (opt-in, off by default): a PermissionRequest of a Claude
/// session started outside EmberDeck (terminal, IDE) can be allowed once or declined on the panel; a multiple-choice
/// question (AskUserQuestion) can be answered there or left to the terminal.
/// Safe fallback on every path: when the option is off, the request does not fit, nobody decides within
/// <see cref="ExternalDecisionWindow"/>, the session goes on in the terminal or EmberDeck ends, EmberDeck gives no
/// decision at all, so Claude asks in its own dialog. Never "deny" by itself, never "always allow".
/// The bridge script (Claude-Approve.ps1) only waits for EmberDeck after it took the request (ack within ~1.5 s).
/// </summary>
public sealed partial class ClaudeAdapter
{
    private bool _approvalsEnabled;
    /// <summary>The requests of sessions in a terminal or an IDE (external ones and EmberDeck's own terminal sessions), which
    /// Claude may decide itself (<see cref="Settle"/>).</summary>
    private readonly List<Asked> _asked = [];
    /// <summary>Allowed: allowed here, its tool has not reported back yet. InClaude: nobody answered here in time, so Claude
    /// asks in its own dialog. Here: waits for an answer in EmberDeck.</summary>
    private enum Place { Allowed, InClaude, Here }
    private sealed class Asked(string session, JsonNode request)
    {
        public string Session { get; } = session;
        public JsonNode Request { get; } = request;
        public Place Place { get; set; } = Place.Here;
        /// <summary>Completes once Claude decided the request itself.</summary>
        public TaskCompletionSource Retracted { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }
    /// <summary>Same derivation as the observation pipe: account-bound, and a test copy gets its own.</summary>
    internal static string ApprovalBridgePipe => "EmberDeck.Claude.Approve." + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(WindowsIdentity.GetCurrent().User!.Value)))[..24]
        + (AppPaths.Isolated ? "." + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(AppPaths.Root.ToLowerInvariant())))[..8] : "");
    /// <summary>How long the panel offers the decision. The script waits a bit longer (115 s), the hook timeout in
    /// Claude's settings (Configure-Claude.ps1) is 120 s; after that Claude asks itself.</summary>
    internal static readonly TimeSpan ExternalDecisionWindow = TimeSpan.FromSeconds(110);
    /// <summary>Tests: a shorter decision window.</summary>
    internal TimeSpan ExternalWindow { get; set; } = ExternalDecisionWindow;
    /// <summary>A request larger than this is not taken over: its command could not be shown completely.</summary>
    internal const int ExternalRequestLimit = 256 * 1024;
    internal const string ExternalAccepted = """{"accepted":true}""";
    internal const string ExternalRejected = """{"accepted":false}""";
    internal static string ExternalConnection(string session) => "external:" + session;
    /// <summary>Tests: switch the option without Claude's settings file.</summary>
    internal bool ExternalApprovalsEnabled { get { lock (_gate) return _approvalsEnabled; } set { lock (_gate) _approvalsEnabled = value; } }

    /// <summary>Switches the approval hook for external sessions in Claude's settings (needs the observation).</summary>
    public async Task<JsonNode> ConfigureApprovalsAsync(bool enabled)
    {
        if (_agentsOff) throw AgentStart.Refusal();
        ReadObservationSettings(true);
        bool observing; lock (_gate) observing = _observationEnabled;
        if (!observing) throw new InvalidOperationException("Zuerst lokales Claude anbinden.");
        return await ConfigureObservationAsync(true, enabled);
    }

    /// <summary>The command Configure-Claude.ps1 writes for the PermissionRequest hook (kept identical there).</summary>
    internal static string ApproverCommand(string bridgeScript, string pipe) =>
        "\"" + AppPaths.PowerShell + "\" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand "
        + Convert.ToBase64String(Encoding.Unicode.GetBytes("& '" + bridgeScript.Replace("'", "''") + "' -PipeName '" + pipe.Replace("'", "''") + "'"));
    /// <summary>Whether EmberDeck's approval hook for external sessions is in these Claude settings.</summary>
    internal static bool ApprovalsState(JsonNode? settings, string bridge, string pipe)
    {
        var command = ApproverCommand(bridge, pipe);
        return settings?["hooks"]?["PermissionRequest"] is JsonArray entries && entries.Any(entry => entry?["hooks"] is JsonArray hooks
            && hooks.Any(hook => hook?["command"] is JsonValue value && value.TryGetValue<string>(out var text) && text == command));
    }

    /// <summary>The request as the panel shows it, built only from documented fields (never the raw input), or null when
    /// it is no PermissionRequest of a usable session.</summary>
    internal static JsonObject? ExternalRequest(JsonNode? input)
    {
        static string Text(JsonNode? node) => ClaudeTelemetry.Text(node);
        if (input is not JsonObject o || Text(o["hook_event_name"]) != "PermissionRequest") return null;
        var id = Text(o["session_id"]); var cwd = Text(o["cwd"]); var tool = Text(o["tool_name"]);
        if (id.Length is 0 or > 128 || tool.Length is 0 or > 200 || !Path.IsPathFullyQualified(cwd) || cwd.StartsWith(@"\\", StringComparison.Ordinal)) return null;
        if (o["tool_input"] is not (null or JsonObject)) return null;
        var request = new JsonObject
        {
            ["hook_event_name"] = "PermissionRequest", ["session_id"] = id, ["cwd"] = cwd, ["tool_name"] = tool,
            ["tool_input"] = o["tool_input"]?.DeepClone() ?? new JsonObject(), ["external"] = true,
        };
        // Which agent of the session asks (none: the main agent), see Over.
        if (Text(o["agent_id"]) is { Length: > 0 and <= 128 } agent) request["agent_id"] = agent;
        return request;
    }

    private async Task ListenExternalAsync(string name)
    {
        // Same pattern as ListenAsync: EmberDeck always holds an instance, FirstPipeInstance whenever it may hold none,
        // CurrentUserOnly against other accounts; the script also checks the owner before it sends anything.
        NamedPipeServerStream? next = null;
        var first = true;
        while (!_stop.IsCancellationRequested)
        {
            NamedPipeServerStream pipe;
            if (next != null) { pipe = next; next = null; }
            else
            {
                try { pipe = CreateExternalPipe(name, first); }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    Log.Error("claude-approve-pipe-create", ex); first = true;
                    try { await Task.Delay(TimeSpan.FromSeconds(30), _stop.Token); } catch (OperationCanceledException) { break; }
                    continue;
                }
            }
            first = false;
            try { await pipe.WaitForConnectionAsync(_stop.Token); }
            catch (OperationCanceledException) { pipe.Dispose(); break; }
            catch (Exception ex) { pipe.Dispose(); Log.Error("claude-approve-pipe", ex); first = true; continue; }
            try { next = CreateExternalPipe(name, false); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("claude-approve-pipe-create", ex); first = true; }
            _ = HandleExternalAsync(pipe);
        }
        next?.Dispose();
    }
    private static NamedPipeServerStream CreateExternalPipe(string name, bool first) =>
        new(name, PipeDirection.InOut, 8, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly | (first ? PipeOptions.FirstPipeInstance : PipeOptions.None));

    private async Task HandleExternalAsync(NamedPipeServerStream pipe)
    {
        await using (pipe)
        {
            using var reader = new StreamReader(pipe, new UTF8Encoding(false), false, 8192, true);
            await using var writer = new StreamWriter(pipe, new UTF8Encoding(false), 8192, true) { AutoFlush = true };
            string? key = null; var answered = 0; Asked? asked = null;
            try
            {
                var line = await reader.ReadLineAsync(_stop.Token).AsTask().WaitAsync(TimeSpan.FromSeconds(5));
                if (line == null) return;
                var request = line.Length <= ExternalRequestLimit ? ExternalRequest(JsonNode.Parse(line)) : null;
                if (request == null) { await writer.WriteLineAsync(ExternalRejected); return; }
                var id = request["session_id"]!.GetValue<string>(); var cwd = request["cwd"]!.GetValue<string>();
                // A multiple-choice question becomes a question card; one that cannot be shown completely is left to
                // Claude's own dialog.
                var toolInput = request["tool_input"];
                var asking = request["tool_name"]!.GetValue<string>() == QuestionTool;
                if (asking && Questions(toolInput) == null) { await writer.WriteLineAsync(ExternalRejected); return; }
                var delivered = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                lock (_gate)
                {
                    // Off, or a session EmberDeck runs itself (it has its own approval hooks): Claude decides as usual.
                    if (!_approvalsEnabled || (_telemetry.Sessions.TryGetValue(id, out var own) && own["owned"]?.GetValue<bool>() == true)) request = null;
                    else
                    {
                        // Registers or updates the observed session (the project of a new one must exist) and marks it
                        // waiting. The card names the folder the command runs in, not the session's project.
                        var session = _telemetry.Apply(request, false, true);
                        request["cwd"] = cwd = ClaudeTelemetry.Folder(request);
                        request["session_title"] = session["title"]?.DeepClone();
                        _asked.Add(asked = new(id, request));
                    }
                }
                if (request == null || asked == null) { await writer.WriteLineAsync(ExternalRejected); return; }
                // Confirm first, then show the card: the script waits only ~1.5 s for this line, and an answer from the
                // panel must never be written before it (or at the same time) on the same pipe. Saving the card and
                // updating the interface happen after the confirmation, so a slow disk cannot make the script give up.
                await writer.WriteLineAsync(ExternalAccepted);
                key = _broker.Add("Claude Code", ExternalConnection(id), id, cwd, "PermissionRequest", request, asking ? QuestionChoices(headless: false) : ["accept", "decline"], async response =>
                {
                    if (Interlocked.Exchange(ref answered, 1) == 1) throw new IOException("Claude wartet nicht mehr auf diese Anfrage.");
                    // Only ever a one-time decision: no updatedPermissions, so nothing is remembered for later. A question
                    // answered "im Terminal" gives no decision, so Claude asks there.
                    try { await writer.WriteLineAsync(asking ? QuestionReply("PermissionRequest", toolInput, response, headless: false) : ApprovalAnswer("PermissionRequest", response["choice"]?.GetValue<string>() == "accept")); delivered.TrySetResult(true); }
                    finally { delivered.TrySetResult(false); }
                }, asking ? response => QuestionAccepts(toolInput, response) : null);
                Changed?.Invoke();
                using var watch = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
                var closed = WaitForCloseAsync(reader, watch.Token);
                var timeout = Task.Delay(ExternalWindow, Time, watch.Token);
                var first = await Task.WhenAny(delivered.Task, closed, timeout, asked.Retracted.Task);
                var here = false;
                if (first != delivered.Task && Interlocked.Exchange(ref answered, 1) == 0)
                {
                    if (first == timeout) AskedInClaude(asked);
                    _broker.InvalidateKey(key, unclear: _stop.IsCancellationRequested);
                    // No decision: Claude shows its own dialog. Nothing is written when the hook is gone or EmberDeck ends.
                    if (first != closed && !_stop.IsCancellationRequested)
                        try { await writer.WriteLineAsync("{}"); } catch (IOException) { /* the hook closed meanwhile: nobody waits for an answer */ }
                }
                else here = await delivered.Task;
                watch.Cancel();
                Settled(id, asked, here);
            }
            catch (OperationCanceledException) { /* EmberDeck is closing: the pipe closes with it and Claude asks itself */ }
            catch (Exception ex) when (ex is ClaudeSessionRejectedException or InvalidDataException or JsonException or TimeoutException or IOException)
            {
                // Expected: an unknown project, a malformed or slow request. No decision; Claude asks itself.
                if (key == null) try { await writer.WriteLineAsync(ExternalRejected); } catch (Exception again) when (again is IOException or ObjectDisposedException) { /* the hook is gone: no answer needed */ }
            }
            catch (Exception ex) { Log.Error("claude-approve", ex); }
            finally
            {
                Release(asked, key);
                Changed?.Invoke();
            }
        }
    }

    /// <summary>The hook of a request is done with: one that is still open (an error on the way) leaves the list with it,
    /// so no button stays that leads nowhere.</summary>
    private void Release(Asked? asked, string? key)
    {
        lock (_gate) if (asked is { Place: Place.Here }) _asked.Remove(asked);
        if (key != null) _broker.InvalidateKey(key, unclear: _stop.IsCancellationRequested);
    }

    /// <summary>EmberDeck gives no decision, so Claude asks in its own dialog: still a question, only not one for here.</summary>
    private void AskedInClaude(Asked? asked)
    {
        lock (_gate) if (asked is { Retracted.Task.IsCompleted: false }) asked.Place = Place.InClaude;
    }

    /// <summary>A request of the session is done with: answered <paramref name="here"/>, decided in Claude itself or
    /// withdrawn. Its notice goes and the session works on, unless another question of it still waits. Not while EmberDeck
    /// ends: what becomes of an open request is unclear then, so its notice is there again after the next start.</summary>
    private void Settled(string id, Asked? asked, bool here)
    {
        lock (_gate)
        {
            if (asked is { Place: Place.Here } || (asked is { Place: Place.Allowed } && !here)) _asked.Remove(asked);
            // The event that took a request away has told the telemetry already; a question may have followed since.
            if (asked is { Retracted.Task.IsCompleted: true } || Waits(id) || (!here && _stop.IsCancellationRequested)) return;
            _telemetry.Answered(id, here);
            if (_telemetry.Sessions.TryGetValue(id, out var session) && ClaudeTelemetry.Text(session["status"]) == "waiting") session["status"] = "running";
        }
    }

    /// <summary>Whether a question of the session waits for an answer, here or in Claude's own dialog (a headless session has
    /// none).</summary>
    private bool Waits(string id) => _telemetry.Sessions.TryGetValue(id, out var session) && session["headless"]?.GetValue<bool>() == true ? _broker.HasOpen(id)
        : _asked.Any(x => x.Session == id && x.Place != Place.Allowed && !x.Retracted.Task.IsCompleted);

    /// <summary>A hook event the telemetry accepted: withdraws the requests that it shows to be decided in Claude itself, without
    /// a decision, and says whether another question of the session still waits.</summary>
    private bool Settle(string id, JsonNode hook)
    {
        lock (_gate)
        {
            var over = _asked.Where(x => x.Session == id && !x.Retracted.Task.IsCompleted && Over(hook, x)).OrderBy(x => x.Place);
            // One tool that ran is one request, also when the same command was asked about twice: first the one allowed here.
            foreach (var item in (ClaudeTelemetry.Text(hook["hook_event_name"]) is "PostToolUse" or "PostToolUseFailure" ? over.Take(1) : over).ToArray())
                if (item.Place == Place.Here) item.Retracted.TrySetResult(); else _asked.Remove(item);
            return Waits(id);
        }
    }

    /// <summary>Whether an event shows that a request is over. Each agent of a session speaks for itself ("agent_id", which
    /// only the main agent does not have): its next round and its end for all it asked, a tool that ran for the request about
    /// exactly this tool. Once Claude asks in its own dialog, the agent's next step tells it too, also one it asks about (what it
    /// asks at the same time was asked before). The end of the session ends everything, and the end of the main agent's answer what agents asked when none works on in the background.</summary>
    private static bool Over(JsonNode hook, Asked asked)
    {
        static string Text(JsonNode? node) => ClaudeTelemetry.Text(node);
        string kind = Text(hook["hook_event_name"]), agent = Text(hook["agent_id"]);
        if (kind == "SessionEnd") return true;
        if (agent != Text(asked.Request["agent_id"]))
            // "background_tasks" lists what still runs. Without it (older versions of Claude Code) a request stays here, and one
            // in Claude's own dialog is not waited for.
            return agent.Length == 0 && kind == "Stop" && !(hook["background_tasks"] is JsonArray tasks
                ? tasks.Any(task => Text(task?["type"]) is not ("shell" or "monitor" or "MCP task")) : asked.Place == Place.Here);
        return kind switch
        {
            "UserPromptSubmit" or "Stop" or "StopFailure" => true,
            "PostToolUse" or "PostToolUseFailure" => JsonNode.DeepEquals(asked.Request["tool_name"], hook["tool_name"]) && JsonNode.DeepEquals(asked.Request["tool_input"], hook["tool_input"]),
            "PreToolUse" or "PermissionRequest" or "SessionStart" => asked.Place == Place.InClaude,
            "Notification" => asked.Place == Place.InClaude && Text(hook["notification_type"]) == "idle_prompt",
            _ => false,
        };
    }
}
