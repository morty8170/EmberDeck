using System.Collections.Concurrent;
using System.Diagnostics;
using EmberDeck.Services;

namespace EmberDeck.Agents;

public sealed class CodexAdapter : IDisposable
{
    private readonly RequestBroker broker;
    private readonly NotificationCenter notifications;
    private readonly string _statePath;
    private readonly SemaphoreSlim _turnGate = new(1, 1);
    private readonly SemaphoreSlim _connectionGate = new(1, 1);
    private readonly SemaphoreSlim _writeGate = new(1, 1);
    private readonly object _stateGate = new();
    private readonly ConcurrentDictionary<long, TaskCompletionSource<JsonNode>> _calls = new();
    private readonly Dictionary<string, JsonNode> _sessions = [];
    private readonly HashSet<string> _owned = [];
    private readonly HashSet<string> _loaded = [];
    private readonly Dictionary<(string Thread,string Item),JsonNode> _fileChanges=[];
    /// <summary>Threads with a turn that started and has not completed yet (also while Codex retries after an error):
    /// the idle pause must never end the app server under them.</summary>
    private readonly HashSet<string> _openTurns = [];
    private readonly CancellationTokenSource _stop = new();
    private Process? _process;
    /// <summary>The app server's input; a test connects a stream pair here instead of a process.</summary>
    private TextWriter? _input;
    /// <summary>Broker keys of Codex's open server requests (connection, JSON-RPC id), so "serverRequest/resolved" can
    /// take exactly that request away.</summary>
    private readonly Dictionary<(string Connection, string Wire), string> _requestKeys = [];
    private string _connectionId = "";
    private string? _pausedConnection;
    private long _nextId;
    private JsonNode? _account, _limits, _models;
    private DateTimeOffset? _limitsAt;
    public string Status { get; private set; } = "Nicht verbunden";
    public event Action? Changed;
    /// <summary>Started with --no-agents (AgentStart): the app server is never started, the status stays "Nicht verbunden".</summary>
    private readonly bool _agentsOff;
    public CodexAdapter(RequestBroker broker, NotificationCenter notifications, string? stateDirectory = null) : this(broker, notifications, stateDirectory, null, FindExecutable) { }
    /// <summary>Tests: switched off or not (null: AgentStart.Off) and how the CLI is found.</summary>
    internal CodexAdapter(RequestBroker broker, NotificationCenter notifications, string? stateDirectory, bool? agentsOff, Func<string?> findExecutable)
    {
        this.broker = broker; this.notifications = notifications; _agentsOff = agentsOff ?? AgentStart.Off; _executable = new(findExecutable, TimeSpan.FromMinutes(5));
        var root = stateDirectory ?? AppPaths.Root; Directory.CreateDirectory(root); _statePath = Path.Combine(root, "codex-managed.json");
        try
        {
            var saved = JsonNode.Parse(File.ReadAllText(_statePath))?.AsArray();
            foreach (var session in saved?.TakeLast(50) ?? [])
            {
                if (session?["id"]?.GetValue<string>() is not string id || !Guid.TryParse(id, out _)) continue;
                var item = session.DeepClone(); item["owned"] = true;
                if (item["status"]?.GetValue<string>() is "running" or "waiting" or "starting") item["status"] = "disconnected";
                _owned.Add(id); _sessions[id] = item;
            }
        }
        catch (FileNotFoundException) { /* no task started from EmberDeck yet */ }
        // Unreadable or damaged: the list of earlier tasks starts empty and is written again with the next task.
        catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException) { Log.Warn("codex-state-read", ex); }
    }
    public static string? FindExecutable() => FindExecutable(Environment.GetEnvironmentVariable("PATH"),
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData));
    /// <summary>The official installer's location, codex.exe on the PATH, and an npm installation. npm only puts a
    /// "codex.cmd" shim on the PATH, which is never started (cmd.exe would re-parse the arguments); the codex.exe inside
    /// the npm package (folder of this PC's architecture) is used instead.</summary>
    internal static string? FindExecutable(string? path, string localAppData, string appData)
    {
        var official = Path.Combine(localAppData, "Programs", "OpenAI", "Codex", "bin", "codex.exe");
        return AgentProcesses.Find([], path, "codex.exe") ?? (File.Exists(official) ? official : null) ?? NpmExecutable(Path.Combine(appData, "npm", "node_modules", "@openai", "codex"));
    }
    private static string? NpmExecutable(string package)
    {
        if (!Directory.Exists(package)) return null;
        var target = System.Runtime.InteropServices.RuntimeInformation.OSArchitecture == System.Runtime.InteropServices.Architecture.Arm64 ? "aarch64-pc-windows-msvc" : "x86_64-pc-windows-msvc";
        // Older packages carry all platforms in vendor/, newer ones a per-platform package (@openai/codex-win32-*).
        var roots = new List<string> { package };
        var platforms = Path.Combine(package, "node_modules", "@openai");
        try { if (Directory.Exists(platforms)) roots.AddRange(Directory.GetDirectories(platforms, "codex-win32-*")); }
        // Only the older layout is searched then; Codex may show as missing although npm installed it.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("codex-find", ex); }
        return roots.Select(root => Path.Combine(root, "vendor", target, "codex", "codex.exe")).FirstOrDefault(File.Exists);
    }
    private readonly ExecutableCache _executable;
    /// <summary>Whether the Codex CLI was found (cached; <paramref name="renew"/> searches again).</summary>
    public bool Installed(bool renew = false) => _executable.Get(renew) != null;
    /// <summary>Why no task can start here at all, or null.</summary>
    internal string? StartProblem() => _agentsOff ? AgentStart.Refusal().Message : (_executable.Get() ?? _executable.Get(renew: true)) == null ? "Codex CLI ist nicht installiert oder nicht im PATH." : null;
    public JsonNode Snapshot()
    {
        lock (_stateGate) return JsonOptions.Node(new { status = Status, connectionId = _connectionId, account = _account?.DeepClone(), limits = _limits?.DeepClone(), limitsAt = _limitsAt, models = _models?.DeepClone(), sessions = _sessions.Values.Select(x => x.DeepClone()).ToArray() });
    }
    public async Task ConnectAsync()
    {
        // Every way to the app server (start, check, task, archive) leads through here.
        if (_agentsOff) throw AgentStart.Refusal();
        await _connectionGate.WaitAsync(_stop.Token);
        try
        {
            if (_process is { HasExited: false } && Status == "Verbunden") return;
            var executable = _executable.Get() ?? _executable.Get(renew: true) ?? throw new FileNotFoundException("Codex CLI ist nicht installiert oder nicht im PATH.");
            _process?.Dispose(); _connectionId = Guid.NewGuid().ToString("N");_pausedConnection=null;
            lock (_stateGate) { _loaded.Clear(); _openTurns.Clear(); }
            var start = new ProcessStartInfo(executable) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true };
            start.ArgumentList.Add("app-server"); start.ArgumentList.Add("--listen"); start.ArgumentList.Add("stdio://");
            _process = Process.Start(start) ?? throw new IOException("Codex App Server konnte nicht gestartet werden.");
            ChildProcessJob.Shared.Assign(_process);
            var process = _process; var connection = _connectionId; _input = process.StandardInput;
            _ = ReadLoopAsync(process.StandardOutput, connection); _ = DrainErrorsAsync(process);
            var started = Stopwatch.GetTimestamp();
            await CallAsync("initialize", new { clientInfo = new { name = "emberdeck", title = "EmberDeck", version = "0.1.0" }, capabilities = new { experimentalApi = true } });
            await SendAsync(new { method = "initialized" });
            Status = "Verbunden"; Services.Report.Breadcrumbs.Add("agents", "codex", "connected");
            if (Log.Verbose) Log.Debug("codex", $"connected ms={(long)Stopwatch.GetElapsedTime(started).TotalMilliseconds}");
            await RefreshAsync(); Changed?.Invoke();
        }
        catch { Status = "Nicht verbunden"; Services.Report.Breadcrumbs.Add("agents", "codex", "failed"); _process?.Kill(true); Changed?.Invoke(); throw; }
        finally { _connectionGate.Release(); }
    }
    public async Task RefreshAsync()
    {
        if (_process is not { HasExited: false }) return;
        var account = await CallAsync("account/read", new { refreshToken = false });
        var list = await CallAsync("thread/list", new { limit = 30, sortKey = "updated_at", useStateDbOnly = true });
        lock (_stateGate)
        {
            _account = Field(account, "account")?.DeepClone();
            ApplyThreadList(Field(list, "data") as JsonArray);
        }
        try { var limits = await CallAsync("account/rateLimits/read", new { }); lock (_stateGate) ApplyAccountLimits(limits); } catch (Exception ex) { Log.Error("codex-limits", ex); }
        try { var models = await CallAsync("model/list", new { }); lock (_stateGate) _models = Field(models, "data")?.DeepClone(); } catch (Exception ex) { Log.Error("codex-models", ex); }
        Changed?.Invoke();
    }
    /// <summary>A field of an answer whose shape belongs to Codex: null unless <paramref name="node"/> is an object (the
    /// indexer of JsonNode throws on a list or a plain value).</summary>
    private static JsonNode? Field(JsonNode? node, string name) => (node as JsonObject)?[name];
    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
    // App-server can return multiple budgets. Only the Codex account budget belongs in the shared
    // gauges. An update for a model-specific budget must not replace the account windows.
    private void ApplyAccountLimits(JsonNode data)
    {
        var limits = Field(Field(data, "rateLimitsByLimitId"), "codex") ?? Field(data, "rateLimits");
        if (limits is not JsonObject || limits["limitId"]?.ToString() is { Length: > 0 } id && id != "codex") return;
        _limits = new JsonObject { ["rateLimits"] = limits.DeepClone() };
        _limitsAt = DateTimeOffset.UtcNow;
    }

    /// <summary>Saved threads of other clients: exactly the latest list (until now old entries stayed until a restart and
    /// the list grew with every new thread). Own sessions are kept up to 50, the oldest finished ones go first.</summary>
    internal void ApplyThreadList(JsonArray? threads)
    {
        lock (_stateGate)
        {
            var listed = new HashSet<string>();
            foreach (var thread in threads ?? [])
            {
                if (Text(Field(thread, "id")) is not string id || _owned.Contains(id)) continue;
                listed.Add(id);
                _sessions[id] = JsonOptions.Node(new { id, title = Text(thread!["name"]) ?? Text(thread["preview"]) ?? "Gespeicherte Sitzung", cwd = Text(thread["cwd"]) ?? "", status = "saved", owned = false, updatedAt = thread["updatedAt"] is JsonValue at && at.TryGetValue<long>(out var updated) ? updated : (long?)null, model = (string?)null });
            }
            foreach (var id in _sessions.Keys.Where(id => !_owned.Contains(id) && !listed.Contains(id)).ToArray()) _sessions.Remove(id);
            var finished = _owned.Where(id => _sessions.TryGetValue(id, out var s) && s["status"]?.GetValue<string>() is not ("starting" or "running" or "waiting") && !_openTurns.Contains(id))
                .OrderBy(id => _sessions[id]["startedAt"] is JsonValue at && at.TryGetValue<DateTimeOffset>(out var time) ? time : DateTimeOffset.MinValue).ToArray();
            foreach (var id in finished.Take(Math.Max(0, _owned.Count - 50))) { _owned.Remove(id); _loaded.Remove(id); _sessions.Remove(id); }
        }
    }
    public async Task ProbeAsync()
    {
        if(_process is {HasExited:false}&&Status=="Verbunden")await RefreshAsync();else await ConnectAsync();
        await PauseIdleAsync(_connectionId);
    }
    public async Task<string> StartAsync(JsonNode args)
    {
        await _turnGate.WaitAsync(_stop.Token);
        try { return await StartTurnAsync(args); } finally { _turnGate.Release(); }
    }
    private async Task<string> StartTurnAsync(JsonNode args)
    {
        await ConnectAsync();
        lock (_stateGate) if (_account?["type"]?.GetValue<string>() != "chatgpt") throw new InvalidOperationException("Nur bestehende ChatGPT-Anmeldung erlaubt. API-Abrechnung ist in EmberDeck nicht aktiviert.");
        var cwd = args["cwd"]?.GetValue<string>() ?? "";
        if (!Path.IsPathFullyQualified(cwd) || !Directory.Exists(cwd)) throw new DirectoryNotFoundException("Projektordner existiert nicht.");
        var prompt = args["prompt"]?.GetValue<string>() ?? "";
        if (string.IsNullOrWhiteSpace(prompt) || prompt.Length > 100_000) throw new InvalidDataException("Aufgabe fehlt oder ist zu lang.");
        string model;
        lock (_stateGate)
        {
            var requested = args["model"]?.GetValue<string>();
            var offered = _models?.AsArray() ?? [];
            var selected = string.IsNullOrWhiteSpace(requested) ? offered.FirstOrDefault(x => x?["isDefault"]?.GetValue<bool>() == true) ?? offered.FirstOrDefault() : offered.FirstOrDefault(x => x?["model"]?.GetValue<string>() == requested);
            model = selected?["model"]?.GetValue<string>() ?? throw new InvalidOperationException("Kein freigegebenes Codex-Modell verfügbar. Anbieterkatalog aktualisieren.");
        }
        var id = args["sessionId"]?.GetValue<string>();
        bool owned, loaded;
        lock (_stateGate)
        {
            owned = id != null && _owned.Contains(id); loaded = id != null && _loaded.Contains(id);
            if (owned && loaded && _sessions[id!]["status"]?.GetValue<string>() is "starting" or "running" or "waiting") throw new InvalidOperationException("In dieser Sitzung läuft bereits eine Aufgabe.");
        }
        if (id == null)
        {
            var started = await CallAsync("thread/start", new { cwd, model, modelProvider = "openai", approvalPolicy = "on-request", sandbox = "workspace-write", approvalsReviewer = "user", ephemeral = false });
            id = started["thread"]!["id"]!.GetValue<string>();
        }
        else if (!owned)
        {
            // Fork saved history so EmberDeck never writes into an independently running CLI/Desktop thread.
            var forked = await CallAsync("thread/fork", new { threadId = id, cwd, model, modelProvider = "openai", approvalPolicy = "on-request", sandbox = "workspace-write", approvalsReviewer = "user" });
            id = forked["thread"]!["id"]!.GetValue<string>();
        }
        else if (!loaded)
            await CallAsync("thread/resume", new { threadId = id, cwd, model, modelProvider = "openai", approvalPolicy = "on-request", sandbox = "workspace-write", approvalsReviewer = "user", excludeTurns = true });
        lock (_stateGate)
        {
            _owned.Add(id); _loaded.Add(id); _sessions[id] = JsonOptions.Node(new { id, title = prompt[..Math.Min(prompt.Length, 200)], cwd, status = "starting", owned = true, startedAt = DateTimeOffset.UtcNow, model });
            SaveSessions();
        }
        var turn = await CallAsync("turn/start", new { threadId = id, input = new[] { new { type = "text", text = prompt, text_elements = Array.Empty<object>() } } });
        lock (_stateGate) { _sessions[id]["turnId"] = turn["turn"]?["id"]?.DeepClone(); _sessions[id]["status"] = "running"; _openTurns.Add(id); }
        SaveSessions(); Changed?.Invoke(); return id;
    }
    /// <summary>
    /// Archives a conversation EmberDeck started (it leaves Codex's active list, also in the Codex app)
    /// and forgets it here, including its notifications, so it never pops up again.
    /// </summary>
    public async Task ArchiveAsync(string id)
    {
        lock (_stateGate) if (!_owned.Contains(id)) throw new InvalidOperationException("Nur von EmberDeck gestartete Aufgaben können archiviert werden.");
        await ConnectAsync();
        await CallAsync("thread/archive", new { threadId = id });
        lock (_stateGate) { _owned.Remove(id); _loaded.Remove(id); _sessions.Remove(id); SaveSessions(); }
        foreach (var notification in notifications.Read().Where(n => n.Id.StartsWith("codex:" + id + ":", StringComparison.Ordinal))) notifications.Delete(notification.Id);
        Changed?.Invoke();
    }
    public async Task InterruptAsync(string id)
    {
        string? turnId;
        lock (_stateGate) { if (!_owned.Contains(id)) throw new InvalidOperationException("Nur von EmberDeck verwaltete Aufgaben können abgebrochen werden."); turnId = _sessions[id]["turnId"]?.GetValue<string>(); }
        if (turnId == null) throw new InvalidOperationException("Keine laufende Aufgabe.");
        await CallAsync("turn/interrupt", new { threadId = id, turnId });
    }
    private async Task<JsonNode> CallAsync(string method, object args)
    {
        var id = Interlocked.Increment(ref _nextId); var completion = new TaskCompletionSource<JsonNode>(TaskCreationOptions.RunContinuationsAsynchronously);
        _calls[id] = completion;
        try { await SendAsync(new { id, method, @params = args }); return await completion.Task.WaitAsync(TimeSpan.FromSeconds(45), _stop.Token); }
        finally { _calls.TryRemove(id, out _); }
    }
    private async Task SendAsync(object message, string? expectedConnection = null)
    {
        await _writeGate.WaitAsync(_stop.Token);
        try { if (expectedConnection != null && expectedConnection != _connectionId) throw new IOException("Veraltete Codex-Verbindung."); if (_input == null || _process is { HasExited: true }) throw new IOException("Codex-Verbindung ist unterbrochen."); await _input.WriteLineAsync(JsonSerializer.Serialize(message, JsonOptions.Default)); await _input.FlushAsync(); }
        finally { _writeGate.Release(); }
    }
    /// <summary>Tests: a connected app server simulated by a stream pair (what Codex writes, what EmberDeck sends).</summary>
    internal string AttachForTest(TextReader serverOutput, TextWriter serverInput)
    {
        _connectionId = Guid.NewGuid().ToString("N"); _pausedConnection = null; _process = null; _input = serverInput;
        Status = "Verbunden";
        _ = ReadLoopAsync(serverOutput, _connectionId);
        return _connectionId;
    }
    private static async Task DrainErrorsAsync(Process process) { try { while (await process.StandardError.ReadLineAsync() != null) { } } catch (IOException) { /* the server ended: nothing left to drain */ } }
    private void HandleMessage(string connection, JsonObject message)
    {
        var method = message["method"]?.GetValue<string>();
        if (method == null && message["id"] is JsonValue value && value.TryGetValue<long>(out var id) && _calls.TryGetValue(id, out var completion))
        {
            if (message["error"] != null) completion.TrySetException(new InvalidOperationException(Text(Field(message["error"], "message")) ?? "Codex-Protokollfehler."));
            else completion.TrySetResult(message["result"]?.DeepClone() ?? new JsonObject());
        }
        else if (method != null && message["id"] != null && connection == _connectionId) HandleRequest(connection, method, message["id"]!.DeepClone(), message["params"] ?? new JsonObject());
        else if (method != null && connection == _connectionId) HandleEvent(method, message["params"] ?? new JsonObject());
    }
    private async Task ReadLoopAsync(TextReader output, string connection)
    {
        var unexpected = false; // logged once per connection
        try
        {
            while (await output.ReadLineAsync(_stop.Token) is string line)
            {
                if (line.Length > 8_000_000) throw new InvalidDataException("Codex-Nachricht ist zu groß.");
                JsonObject? message = null;
                // One message in a form EmberDeck does not know (a newer Codex) is left out; the connection stays.
                try { message = JsonNode.Parse(line) as JsonObject; if (message != null) HandleMessage(connection, message); }
                catch (Exception ex) when (ex is JsonException or InvalidOperationException or FormatException or ArgumentException or KeyNotFoundException)
                {
                    if (!unexpected) Log.Error("codex-message", ex);
                    unexpected = true;
                    // A request waits for its answer: declined, never left open.
                    if (message?["id"] is { } wireId && message["method"] != null)
                        _ = SendAsync(new { id = wireId.DeepClone(), error = new { code = -32602, message = "EmberDeck could not read this request; no approval granted." } }, connection);
                }
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException) { Log.Error("codex-stream", ex); }
        finally
        {
            // Nobody can say what became of requests that were still open: they stay listed as unclear for a while.
            broker.Invalidate(connection, unclear: true);
            lock (_stateGate) foreach (var wire in _requestKeys.Keys.Where(k => k.Connection == connection).ToArray()) _requestKeys.Remove(wire);
            lock (_stateGate) { if (connection == _connectionId) { _openTurns.Clear(); foreach (var pending in _calls.Values) pending.TrySetException(new IOException("Codex-Verbindung unterbrochen.")); Status = _pausedConnection==connection?"Bereit (pausiert)":"Nicht verbunden"; Services.Report.Breadcrumbs.Add("agents", "codex", _pausedConnection == connection ? "paused" : "disconnected"); foreach (var session in _sessions.Values.Where(x => x["owned"]?.GetValue<bool>() == true && x["status"]?.GetValue<string>() is "starting" or "running" or "waiting")) session["status"] = "disconnected"; SaveSessions(); } }
            Changed?.Invoke();
        }
    }
    internal void HandleEvent(string method, JsonNode data)
    {
        if (method == "serverRequest/resolved")
        {
            // Codex no longer waits for this request (answered elsewhere, turn ended, interrupted): the card on the
            // panel goes at once instead of staying answerable until the turn ends.
            string? key; string? waitingThread = null;
            lock (_stateGate)
            {
                if (_requestKeys.Remove((_connectionId, data["requestId"]?.ToJsonString() ?? ""), out key)
                    && data["threadId"]?.GetValue<string>() is string thread && _sessions.TryGetValue(thread, out var session) && session["status"]?.GetValue<string>() == "waiting"
                    && !_requestKeys.Keys.Any(k => k.Connection == _connectionId))
                { session["status"] = "running"; waitingThread = thread; }
            }
            if (key != null) broker.InvalidateKey(key);
            if (key != null || waitingThread != null) Changed?.Invoke();
            return;
        }
        lock (_stateGate)
        {
            if (method == "account/rateLimits/updated") ApplyAccountLimits(data);
            var id = data["threadId"]?.GetValue<string>();
            if (id != null && _sessions.TryGetValue(id, out var session))
            {
                if (method == "turn/started") { session["status"] = "running"; session["turnId"] = data["turn"]?["id"]?.DeepClone(); _openTurns.Add(id); notifications.Expire(AgentNotices.CodexEnds(id)); }
                // Work goes on in a turn that is still open (e.g. after a retried error): it is running again.
                if (method is "item/started" or "item/agentMessage/delta" && _openTurns.Contains(id) && session["status"]?.GetValue<string>() == "error") session["status"] = "running";
                if (method == "turn/completed") { _openTurns.Remove(id); session["status"] = data["turn"]?["status"]?.GetValue<string>() ?? "completed"; broker.Invalidate(_connectionId,id); notifications.Add("codex:" + id + ":" + data["turn"]?["id"], "Codex", "Aufgabe beendet", session["title"]?.GetValue<string>() ?? "", "normal", AgentNotices.CodexEnds(id)); _ = PauseIdleAsync(_connectionId); }
                if (method == "item/started")
                {
                    session["step"] = data["item"]?["type"]?.DeepClone();
                    if(data["item"]?["type"]?.GetValue<string>()=="fileChange"&&data["item"]?["id"]?.GetValue<string>() is string itemId&&data["item"]?["changes"] is JsonArray changes)
                    {
                        _fileChanges[(id,itemId)]=changes.DeepClone();
                        while(_fileChanges.Count>64)_fileChanges.Remove(_fileChanges.Keys.First());
                    }
                }
                if (method == "thread/tokenUsage/updated") session["tokenUsage"] = data["tokenUsage"]?.DeepClone();
                if (method == "turn/plan/updated") session["plan"] = data["plan"]?.DeepClone();
                if (method == "item/agentMessage/delta")
                {
                    var text = (session["output"]?.GetValue<string>() ?? "") + data["delta"]?.GetValue<string>();
                    session["output"] = text.Length > 12_000 ? text[^12_000..] : text;
                }
                if (method == "error")
                {
                    // willRetry (required in Codex's ErrorNotification): Codex tries again in the same turn. The session
                    // keeps running and the error is only a hint; otherwise the turn has failed.
                    session["error"] = data["error"]?["message"]?.DeepClone();
                    if (data["willRetry"] is JsonValue retry && retry.TryGetValue<bool>(out var willRetry) && willRetry) session["status"] = "running";
                    else { session["status"] = "error"; _openTurns.Remove(id); }
                }
                if (method is "turn/completed" or "error")
                {
                    SaveSessions();
                    foreach(var key in _fileChanges.Keys.Where(key=>key.Thread==id).ToArray())_fileChanges.Remove(key);
                }
            }
        }
        Changed?.Invoke();
    }
    private void SaveSessions()
    {
        lock (_stateGate) try
            {
                var temp = _statePath + ".tmp";
                File.WriteAllText(temp, JsonSerializer.Serialize(_sessions.Where(pair => _owned.Contains(pair.Key)).TakeLast(50).Select(pair => pair.Value), JsonOptions.Default));
                File.Move(temp, _statePath, true);
            }
            catch (IOException ex) { Log.Error("codex-state", ex); }
    }
    private void HandleRequest(string connection, string method, JsonNode wireId, JsonNode data)
    {
        var session = data["threadId"]?.GetValue<string>() ?? "unknown"; string project;
        lock (_stateGate) project = _sessions.GetValueOrDefault(session)?["cwd"]?.GetValue<string>() ?? "";
        var reviewed=data.DeepClone();
        JsonNode? changes=null;
        if(method=="item/fileChange/requestApproval")
        {
            lock(_stateGate)if(data["itemId"]?.GetValue<string>() is string itemId)changes=_fileChanges.GetValueOrDefault((session,itemId))?.DeepClone();
            reviewed["affectedFiles"]=changes?.DeepClone();
            if(changes==null)reviewed["emberdeckNote"]="Änderungsdetails fehlen. Erlauben ist gesperrt; im ursprünglichen Agenten prüfen.";
        }
        var choices = method switch
        {
            "item/commandExecution/requestApproval" => new[] { "accept", "acceptForSession", "decline", "cancel" },
            "item/fileChange/requestApproval" => FileApprovalChoices(changes),
            "item/tool/requestUserInput" => new[] { "answer" },
            "mcpServer/elicitation/request" => new[] { "decline", "cancel" },
            _ => Array.Empty<string>()
        };
        if (choices.Length == 0)
        {
            // Still declined (fail-closed), but visibly: e.g. "item/permissions/requestApproval" used to vanish silently.
            // (With the connection: the ids of a new app server begin again.)
            notifications.Add("codex:" + session + ":unsupported:" + connection + ":" + wireId.ToJsonString(), "Codex", "Nicht unterstützte Codex-Anfrage abgelehnt",
                "Codex fragte nach „" + (method.Length > 80 ? method[..80] : method) + "“. EmberDeck unterstützt das nicht und hat abgelehnt; im ursprünglichen Agenten prüfen.", "normal");
            _ = SendAsync(new { id = wireId, error = new { code = -32601, message = "This request is not supported by EmberDeck; no approval granted." } },connection); return;
        }
        var wire = (connection, wireId.ToJsonString());
        var key = broker.Add("Codex", connection, session, project, method, reviewed, choices, async response =>
        {
            if (connection != _connectionId) throw new IOException("Veraltete Codex-Verbindung.");
            lock (_stateGate) _requestKeys.Remove(wire);
            var choice = response["choice"]!.GetValue<string>();
            object result = method switch
            {
                "item/tool/requestUserInput" => new { answers = response["answers"] ?? new JsonObject() },
                "mcpServer/elicitation/request" => new { action = choice },
                _ => new { decision = choice }
            };
            await SendAsync(new { id = wireId, result }, connection);
            if(data["itemId"]?.GetValue<string>() is string itemId)lock(_stateGate)_fileChanges.Remove((session,itemId));
            lock (_stateGate) if (_sessions.TryGetValue(session, out var item)) item["status"] = "running";
            Changed?.Invoke();
        });
        lock (_stateGate)
        {
            _requestKeys[wire] = key;
            while (_requestKeys.Count > 64) _requestKeys.Remove(_requestKeys.Keys.First());
            if (_sessions.TryGetValue(session, out var item)) item["status"] = "waiting";
        }
        Changed?.Invoke();
    }
    public static string[] FileApprovalChoices(JsonNode? changes)
    {
        var reviewable=changes is JsonArray{Count:>0} list&&list.All(change=>change is JsonObject item&&item["path"] is JsonValue path&&path.TryGetValue<string>(out var value)&&!string.IsNullOrWhiteSpace(value)&&(item["diff"] is JsonValue diff&&diff.TryGetValue<string>(out _)||item["kind"] is JsonObject));
        return reviewable?["accept","acceptForSession","decline","cancel"]:["decline","cancel"];
    }
    /// <summary>A session EmberDeck manages is starting, running or waiting, or a turn has not completed yet.</summary>
    internal bool HasActiveWork()
    {
        lock (_stateGate) return _openTurns.Count > 0 || _sessions.Values.Any(s => s["owned"]?.GetValue<bool>() == true && s["status"]?.GetValue<string>() is "starting" or "running" or "waiting");
    }
    private async Task PauseIdleAsync(string expectedConnection)
    {
        try
        {
            await _turnGate.WaitAsync(_stop.Token);
            try
            {
                lock(_stateGate)
                {
                    if(expectedConnection!=_connectionId||_pausedConnection==expectedConnection||HasActiveWork()||broker.Read().Any(r=>!r.Stale&&r.ConnectionId==expectedConnection))return;
                }
                // Keep the user's MCP services and the CLI itself out of the gaming idle footprint.
                string[] loaded;
                lock(_stateGate)loaded=_loaded.ToArray();
                foreach(var threadId in loaded)await CallAsync("thread/unsubscribe",new{threadId});
                var previous=_process;
                _pausedConnection=expectedConnection;
                if(previous is {HasExited:false}){previous.Kill(true);await previous.WaitForExitAsync(_stop.Token);}
                lock(_stateGate)_loaded.Clear();
                Status="Bereit (pausiert)";Changed?.Invoke();
            }
            finally{_turnGate.Release();}
        }
        catch(OperationCanceledException)when(_stop.IsCancellationRequested){ /* EmberDeck is closing */ }
        catch(Exception ex){Log.Error("codex-idle-release",ex);}
    }
    public void Dispose() { _stop.Cancel(); if (_process is { HasExited: false }) _process.Kill(true); _process?.Dispose(); broker.Invalidate(_connectionId, unclear: true); }
}
