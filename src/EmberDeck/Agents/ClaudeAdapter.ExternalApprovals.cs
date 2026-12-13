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
    private readonly Dictionary<string, (string Session, TaskCompletionSource Retracted)> _external = [];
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
    /// <summary>Hook events of the observation that show the session went on without the panel's answer.</summary>
    internal static readonly HashSet<string> RetractingEvents = new(StringComparer.Ordinal) { "UserPromptSubmit", "Stop", "StopFailure", "SessionEnd" };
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
        static string Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";
        if (input is not JsonObject o || Text(o["hook_event_name"]) != "PermissionRequest") return null;
        var id = Text(o["session_id"]); var cwd = Text(o["cwd"]); var tool = Text(o["tool_name"]);
        if (id.Length is 0 or > 128 || tool.Length is 0 or > 200 || !Path.IsPathFullyQualified(cwd) || cwd.StartsWith(@"\\", StringComparison.Ordinal)) return null;
        if (o["tool_input"] is not (null or JsonObject)) return null;
        return new JsonObject
        {
            ["hook_event_name"] = "PermissionRequest", ["session_id"] = id, ["cwd"] = cwd, ["tool_name"] = tool,
            ["tool_input"] = o["tool_input"]?.DeepClone() ?? new JsonObject(), ["external"] = true,
        };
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
            string? key = null; var answered = 0;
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
                var retracted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                var delivered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                lock (_gate)
                {
                    // Off, or a session EmberDeck runs itself (it has its own approval hooks): Claude decides as usual.
                    if (!_approvalsEnabled || (_telemetry.Sessions.TryGetValue(id, out var own) && own["owned"]?.GetValue<bool>() == true)) request = null;
                    else
                    {
                        // Registers or updates the observed session (project must exist and match) and marks it waiting.
                        var session = _telemetry.Apply(request, false, true);
                        request["cwd"] = cwd = session["cwd"]!.GetValue<string>();
                        request["session_title"] = session["title"]?.DeepClone();
                    }
                }
                if (request == null) { await writer.WriteLineAsync(ExternalRejected); return; }
                // Confirm first, then show the card: the script waits only ~1.5 s for this line, and an answer from the
                // panel must never be written before it (or at the same time) on the same pipe. Saving the card and
                // updating the interface happen after the confirmation, so a slow disk cannot make the script give up.
                await writer.WriteLineAsync(ExternalAccepted);
                key = _broker.Add("Claude Code", ExternalConnection(id), id, cwd, "PermissionRequest", request, asking ? QuestionChoices(headless: false) : ["accept", "decline"], async response =>
                {
                    if (Interlocked.Exchange(ref answered, 1) == 1) throw new IOException("Claude wartet nicht mehr auf diese Anfrage.");
                    // Only ever a one-time decision: no updatedPermissions, so nothing is remembered for later. A question
                    // answered "im Terminal" gives no decision, so Claude asks there.
                    try { await writer.WriteLineAsync(asking ? QuestionReply("PermissionRequest", toolInput, response, headless: false) : ApprovalAnswer("PermissionRequest", response["choice"]?.GetValue<string>() == "accept")); }
                    finally { delivered.TrySetResult(); }
                }, asking ? response => QuestionAccepts(toolInput, response) : null);
                lock (_gate) _external[key] = (id, retracted);
                Changed?.Invoke();
                using var watch = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
                var closed = WaitForCloseAsync(reader, watch.Token);
                var timeout = Task.Delay(ExternalWindow, watch.Token);
                var first = await Task.WhenAny(delivered.Task, closed, timeout, retracted.Task);
                if (first != delivered.Task && Interlocked.Exchange(ref answered, 1) == 0)
                {
                    _broker.InvalidateKey(key);
                    // No decision: Claude shows its own dialog. Nothing is written when the hook is gone or EmberDeck ends.
                    if (first != closed && !_stop.IsCancellationRequested)
                        try { await writer.WriteLineAsync("{}"); } catch (IOException) { /* the hook closed meanwhile: nobody waits for an answer */ }
                }
                else await delivered.Task;
                watch.Cancel();
                lock (_gate) if (_telemetry.Sessions.TryGetValue(id, out var resumed) && resumed["status"]?.GetValue<string>() == "waiting") resumed["status"] = "running";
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
                if (key != null) { lock (_gate) _external.Remove(key); if (Volatile.Read(ref answered) == 0) _broker.InvalidateKey(key); }
                Changed?.Invoke();
            }
        }
    }

    /// <summary>An observed event shows the session went on (new prompt, end of turn, end of session): open external
    /// approvals of it are withdrawn without a decision.</summary>
    private void RetractExternal(JsonNode? session, JsonNode? hookEvent)
    {
        if (session is not JsonValue sessionValue || !sessionValue.TryGetValue<string>(out var id)) return;
        if (hookEvent is not JsonValue eventValue || !eventValue.TryGetValue<string>(out var name) || !RetractingEvents.Contains(name)) return;
        lock (_gate)
            foreach (var (_, item) in _external.Where(pair => pair.Value.Session == id)) item.Retracted.TrySetResult();
    }
}
