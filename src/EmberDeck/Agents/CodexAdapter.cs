using System.Collections.Concurrent;
using System.Diagnostics;
using EmberDeck.Services;

namespace EmberDeck.Agents;

public sealed partial class CodexAdapter : IDisposable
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
    /// <summary>Turns of threads no list names, by their thread, and when that was heard of last: the agents a task lets work are
    /// threads of their own and can go on after its turn. They live in this server, so it must not be paused under them.</summary>
    private readonly Dictionary<string, DateTimeOffset> _agentTurns = [];
    /// <summary>How long such a turn counts without a word from it. A thread at work tells every step, the longest silence is a single
    /// command; one whose end got lost would keep the server for good. An hour, as for a session in a terminal (tasksNow.ts).</summary>
    internal static readonly TimeSpan AgentSilence = TimeSpan.FromHours(1);
    private readonly CancellationTokenSource _stop = new();
    private CodexServer? _server;
    /// <summary>The server answered "initialize" and nobody ended or paused it.</summary>
    private bool _up;
    /// <summary>Broker keys of Codex's open server requests (connection, JSON-RPC id), so "serverRequest/resolved" can
    /// take exactly that request away.</summary>
    private readonly Dictionary<(string Connection, string Wire), string> _requestKeys = [];
    private string _connectionId = "";
    private long _nextId;
    private JsonNode? _account, _limits, _models;
    private DateTimeOffset? _limitsAt;
    public event Action? Changed;
    /// <summary>Started with --no-agents (AgentStart): the app server is never started, nothing is installed and nobody signed in;
    /// the status stays "Nicht verbunden".</summary>
    private readonly bool _agentsOff;
    public CodexAdapter(RequestBroker broker, NotificationCenter notifications, string? stateDirectory = null) : this(broker, notifications, stateDirectory, null, FindExecutable) { }
    /// <summary>Tests: switched off or not (null: AgentStart.Off), how the CLI is found and what stands in for Windows.</summary>
    internal CodexAdapter(RequestBroker broker, NotificationCenter notifications, string? stateDirectory, bool? agentsOff, Func<string?> findExecutable, AgentSystem? system = null)
    {
        this.broker = broker; this.notifications = notifications; _agentsOff = agentsOff ?? AgentStart.Off; _executable = new(findExecutable, TimeSpan.FromMinutes(5));
        _system = system ?? new(); _install = new(_system, Package, "codex");
        var root = stateDirectory ?? AppPaths.Root; Directory.CreateDirectory(root); _statePath = Path.Combine(root, "codex-managed.json");
        try
        {
            var saved = JsonNode.Parse(File.ReadAllText(_statePath))?.AsArray();
            foreach (var session in saved?.TakeLast(50) ?? [])
            {
                if (session?["id"]?.GetValue<string>() is not string id || !Guid.TryParse(id, out _)) continue;
                var item = session.DeepClone(); item["owned"] = true;
                if (item["status"]?.GetValue<string>() is "running" or "waiting" or "starting") item["status"] = "disconnected";
                item.AsObject().Remove("turnStartedAt"); // no turn runs after a start, however EmberDeck ended
                _owned.Add(id); _sessions[id] = item;
            }
        }
        catch (FileNotFoundException) { /* no task started from EmberDeck yet */ }
        // Unreadable or damaged: the list of earlier tasks starts empty and is written again with the next task.
        catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException) { Log.Warn("codex-state-read", ex); }
    }
    /// <summary>codex.exe, wherever an official way of installing it puts it (AgentSearch).</summary>
    public static string? FindExecutable() => AgentSearch.Codex(SearchPlaces.Now());
    private readonly ExecutableCache _executable;
    /// <summary>Whether the Codex CLI was found (cached; <paramref name="renew"/> searches again).</summary>
    public bool Installed(bool renew = false) => _executable.Get(renew) != null;
    /// <summary>Why no task can start here at all, or null.</summary>
    internal string? StartProblem() => _agentsOff ? AgentStart.Refusal().Message : (_executable.Get() ?? _executable.Get(renew: true)) == null ? NotInstalled : null;
    public JsonNode Snapshot()
    {
        var installed = Installed();
        lock (_stateGate)
        {
            var connection = Connection(installed);
            return JsonOptions.Node(new { installed = installed || _up, connection, status = StatusOf(connection.Setup), connectionId = _connectionId, account = _account?.DeepClone(), limits = _limits?.DeepClone(), limitsAt = _limitsAt, models = _models?.DeepClone(), sessions = _sessions.Values.Select(x => x.DeepClone()).ToArray() });
        }
    }
    /// <summary>Tests: a simulated app server instead of the program.</summary>
    internal Func<string, CodexServer> StartServer { get; init; } = CodexServer.Start;
    /// <summary>The app server answered and still runs.</summary>
    private bool Connected { get { lock (_stateGate) return _up && _server is { Ended: false }; } }
    public async Task ConnectAsync()
    {
        // Every way to the app server (start, check, sign-in, task, conversation, archive) leads through here.
        if (_agentsOff) throw AgentStart.Refusal();
        await _connectionGate.WaitAsync(_stop.Token);
        try { if (!Connected) await StartServerAsync(); }
        finally { _connectionGate.Release(); }
    }
    private async Task StartServerAsync()
    {
        var executable = await Task.Run(() => _executable.Get() ?? _executable.Get(renew: true));
        if (executable == null)
        {
            lock (_stateGate) Gone();
            Changed?.Invoke();
            throw new InvalidOperationException(NotInstalled);
        }
        CodexServer? server = null;
        try
        {
            string connection;
            var before = _connectionId;
            lock (_stateGate)
            {
                // The server before can be gone while a child still holds its output: its reader then never says so.
                if (_login != null) _step = EndedInSignIn;
                Abandon();
                connection = _connectionId = Guid.NewGuid().ToString("N"); _up = false; _loaded.Clear();
            }
            broker.Invalidate(before, unclear: true);
            _server?.Dispose();
            var started = Stopwatch.GetTimestamp();
            server = _server = StartServer(executable);
            _ = ReadLoopAsync(server, connection);
            var hello = await CallAsync("initialize", new { clientInfo = new { name = "emberdeck", title = "EmberDeck", version = "0.1.0" }, capabilities = new { experimentalApi = true } });
            await SendAsync(new { method = "initialized" });
            // "emberdeck/0.177.4 (Windows …)": the version of Codex behind the name EmberDeck gave itself.
            lock (_stateGate) { _up = true; _version = AgentSearch.VersionOf((Text(Field(hello, "userAgent")) ?? "").Split(' ')[0], "/"); }
            Services.Report.Breadcrumbs.Add("agents", "codex", "connected");
            if (Log.Verbose) Log.Debug("codex", $"connected ms={(long)Stopwatch.GetElapsedTime(started).TotalMilliseconds}");
            await RefreshAsync();
            lock (_stateGate) _checked = true;
            Changed?.Invoke();
        }
        catch (Exception ex)
        {
            var closing = ex is OperationCanceledException && _stop.IsCancellationRequested;
            lock (_stateGate) { _up = false; if (!closing) { _failure = Problem(ex); _lost = false; _checked = true; } }
            server?.Kill();
            if (closing) throw;
            Services.Report.Breadcrumbs.Add("agents", "codex", "failed");
            Log.Error("codex-connect", ex);
            Changed?.Invoke();
            throw new CodexUnavailableException(Problem(ex), ex);
        }
    }
    public async Task RefreshAsync()
    {
        if (!Connected) return;
        await ReadAccountAsync();
        await ReadRestAsync();
    }
    /// <summary>Who is signed in. That comes first and is told at once: the rest may ask the network.</summary>
    private async Task ReadAccountAsync()
    {
        var order = Interlocked.Increment(ref _accountAsked);
        var account = await CallAsync("account/read", new { refreshToken = false });
        // An answer without that field is another protocol, not somebody who is signed out.
        if (account is not JsonObject known || !known.ContainsKey("account")) throw new CodexRefusedException("account/read", unknown: true);
        lock (_stateGate)
            // Two checks at the same time: the one that asked last counts.
            if (order > _accountRead) { _accountRead = order; ApplyAccount(known["account"]); }
        Changed?.Invoke();
    }
    private async Task ReadRestAsync()
    {
        string? kind; lock (_stateGate) kind = Text(Field(_account, "type"));
        await OptionalAsync("codex-threads", "thread/list", new { limit = 30, sortKey = "updated_at", useStateDbOnly = true }, list => { if (Field(list, "data") is JsonArray threads) ApplyThreadList(threads); });
        // Limits exist only for a ChatGPT account, models only for somebody who is signed in.
        if (kind == "chatgpt") await OptionalAsync("codex-limits", "account/rateLimits/read", new { }, ApplyAccountLimits);
        if (kind != null) await ReadModelsAsync();
        Changed?.Invoke();
    }
    private Task ReadModelsAsync() => OptionalAsync("codex-models", "model/list", new { }, models => _models = Field(models, "data")?.DeepClone());
    /// <summary>A part Codex can work without: when it fails, what was known stays.</summary>
    private async Task OptionalAsync(string area, string method, object args, Action<JsonNode> apply)
    {
        try { var answer = await CallAsync(method, args); lock (_stateGate) apply(answer); }
        catch (Exception ex) when (ex is not OperationCanceledException) { Log.Error(area, ex); }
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

    /// <summary>A saved thread Codex names in no way.</summary>
    private const string Unnamed = "Gespeicherte Sitzung";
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
                var turnCount = Turns(_sessions.GetValueOrDefault(id)); // counted when its conversation was read
                _sessions[id] = JsonOptions.Node(new { id, title = Text(thread!["name"]) ?? Text(thread["preview"]) ?? Unnamed, cwd = Text(thread["cwd"]) ?? "", status = "saved", owned = false, updatedAt = At(thread["updatedAt"]) ?? At(thread["createdAt"]), model = (string?)null });
                if (turnCount != null) _sessions[id]["turnCount"] = turnCount;
            }
            foreach (var id in _sessions.Keys.Where(id => !_owned.Contains(id) && !listed.Contains(id)).ToArray()) _sessions.Remove(id);
            var finished = _owned.Where(id => _sessions.TryGetValue(id, out var s) && s["status"]?.GetValue<string>() is not ("starting" or "running" or "waiting") && !_openTurns.Contains(id))
                .OrderBy(id => _sessions[id]["startedAt"] is JsonValue at && at.TryGetValue<DateTimeOffset>(out var time) ? time : DateTimeOffset.MinValue).ToArray();
            foreach (var id in finished.Take(Math.Max(0, _owned.Count - 50))) { _owned.Remove(id); _loaded.Remove(id); _sessions.Remove(id); }
        }
    }
    public async Task ProbeAsync()
    {
        if (Connected)
            try { await RefreshAsync(); }
            catch (Exception ex) when (ex is not OperationCanceledException) { Unanswered(ex); throw; }
        else await ConnectAsync();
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
        lock (_stateGate)
        {
            if (_account == null) throw new InvalidOperationException("Bitte zuerst bei Codex anmelden.");
            if (!ChatGpt) throw new InvalidOperationException("Nur bestehende ChatGPT-Anmeldung erlaubt. API-Abrechnung ist in EmberDeck nicht aktiviert.");
        }
        var cwd = args["cwd"]?.GetValue<string>() ?? "";
        if (!Path.IsPathFullyQualified(cwd) || !Directory.Exists(cwd)) throw new DirectoryNotFoundException("Projektordner existiert nicht.");
        var prompt = args["prompt"]?.GetValue<string>() ?? "";
        if (string.IsNullOrWhiteSpace(prompt) || prompt.Length > 100_000) throw new InvalidDataException("Aufgabe fehlt oder ist zu lang.");
        // Right after a sign-in they may still be on their way.
        bool asked; lock (_stateGate) asked = _models != null;
        if (!asked) await ReadModelsAsync();
        string model; string? effort, usual;
        lock (_stateGate)
        {
            var requested = args["model"]?.GetValue<string>();
            var offered = _models as JsonArray ?? [];
            var selected = string.IsNullOrWhiteSpace(requested) ? offered.FirstOrDefault(x => Field(x, "isDefault") is JsonValue value && value.TryGetValue<bool>(out var standard) && standard) ?? offered.FirstOrDefault() : offered.FirstOrDefault(x => Text(Field(x, "model")) == requested);
            model = Text(Field(selected, "model")) ?? throw new InvalidOperationException("Kein freigegebenes Codex-Modell verfügbar. Anbieterkatalog aktualisieren.");
            usual = Text(Field(selected, "defaultReasoningEffort"));
            effort = Arg.OptStr(args, "effort") is { Length: > 0 } wanted ? wanted : null;
            if (effort != null && !(Field(selected, "supportedReasoningEfforts") as JsonArray ?? []).Any(x => Text(Field(x, "reasoningEffort")) == effort)) throw new InvalidOperationException("Diesen Denkaufwand bietet das gewählte Modell nicht an.");
        }
        var id = args["sessionId"]?.GetValue<string>();
        bool owned, loaded; int? turns; string? level, title;
        lock (_stateGate)
        {
            var before = id == null ? null : _sessions.GetValueOrDefault(id);
            if (id != null && before == null) throw new InvalidOperationException("Diese Sitzung gibt es nicht mehr.");
            turns = id == null ? 0 : Turns(before);
            // A conversation keeps its name, whatever is asked next; a copy of a saved one takes it over.
            title = Text(Field(before, "title")) is { Length: > 0 } named && named != Unnamed ? named : prompt;
            // An effort stays with its thread. A task without one goes back to the model's own only when EmberDeck had changed it.
            level = effort ?? (Field(before, "effort") == null ? null : usual);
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
            // Without its turns: a long thread with all of them would be larger than one message may be.
            var forked = await CallAsync("thread/fork", new { threadId = id, cwd, model, modelProvider = "openai", approvalPolicy = "on-request", sandbox = "workspace-write", approvalsReviewer = "user", excludeTurns = true });
            id = forked["thread"]!["id"]!.GetValue<string>();
        }
        else if (!loaded)
            await CallAsync("thread/resume", new { threadId = id, cwd, model, modelProvider = "openai", approvalPolicy = "on-request", sandbox = "workspace-write", approvalsReviewer = "user", excludeTurns = true });
        lock (_stateGate)
        {
            var now = DateTimeOffset.UtcNow;
            _owned.Add(id); _loaded.Add(id); _sessions[id] = JsonOptions.Node(new { id, title = title[..Math.Min(title.Length, 200)], cwd, status = "starting", owned = true, startedAt = now, updatedAt = now, turnStartedAt = now, model });
            if (turns != null) _sessions[id]["turnCount"] = turns;
            if (effort != null) _sessions[id]["effort"] = effort;
            _asked[id] = (prompt, now); _writing.Remove(id);
            SaveSessions();
        }
        // The model too: a thread that is still loaded would go on with the one before.
        var task = new JsonObject { ["threadId"] = id, ["input"] = JsonOptions.Node(new[] { new { type = "text", text = prompt, text_elements = Array.Empty<object>() } }), ["model"] = model };
        if (level != null) task["effort"] = level;
        JsonNode turn;
        try { turn = await CallAsync("turn/start", task); }
        catch
        {
            // Not begun: it must not count as working for good (it could neither be continued nor removed).
            lock (_stateGate)
                if (Text(_sessions[id]["status"]) == "starting") { _sessions[id]["status"] = "error"; _sessions[id].AsObject().Remove("turnStartedAt"); _asked.Remove(id); SaveSessions(); }
            Changed?.Invoke();
            throw;
        }
        lock (_stateGate)
            // What Codex has told of the turn meanwhile is newer than this answer: it may wait for an approval, or be over.
            if (_sessions[id] is { } session && Text(session["status"]) == "starting") { session["turnId"] = Field(Field(turn, "turn"), "id")?.DeepClone(); session["status"] = "running"; _openTurns.Add(id); }
        SaveSessions(); Changed?.Invoke(); return id;
    }
    /// <summary>
    /// Archives a conversation EmberDeck started (it leaves Codex's active list, also in the Codex app)
    /// and forgets it here, including its notifications, so it never pops up again.
    /// </summary>
    public async Task ArchiveAsync(string id)
    {
        // Not while a task starts: a turn that begins meanwhile would go on without anybody knowing of it.
        await _turnGate.WaitAsync(_stop.Token);
        try { await ArchiveNowAsync(id); } finally { _turnGate.Release(); }
    }
    private async Task ArchiveNowAsync(string id)
    {
        lock (_stateGate) if (!_owned.Contains(id)) throw new InvalidOperationException("Nur von EmberDeck gestartete Aufgaben können archiviert werden.");
        // Without Codex there is no list of its own to leave.
        if (_agentsOff || Installed() || Connected)
            await UseAsync(async () =>
            {
                try { return await CallAsync("thread/archive", new { threadId = id }); }
                // Codex does not have it any more: then it only leaves the list here.
                catch (CodexRefusedException ex) when (!ex.Unknown) { Log.Swallow("codex-archive", ex); return new JsonObject(); }
            });
        lock (_stateGate) { _owned.Remove(id); _loaded.Remove(id); _sessions.Remove(id); _openTurns.Remove(id); _asked.Remove(id); _writing.Remove(id); SaveSessions(); }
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
        try { if (expectedConnection != null && expectedConnection != _connectionId) throw new IOException("Veraltete Codex-Verbindung."); if (_server is not { Ended: false } server) throw new IOException("Codex-Verbindung ist unterbrochen."); await server.Input.WriteLineAsync(JsonSerializer.Serialize(message, JsonOptions.Default)); await server.Input.FlushAsync(); }
        finally { _writeGate.Release(); }
    }
    /// <summary>Tests: a connected app server simulated by a stream pair (what Codex writes, what EmberDeck sends).</summary>
    internal string AttachForTest(TextReader serverOutput, TextWriter serverInput)
    {
        lock (_stateGate)
        {
            _connectionId = Guid.NewGuid().ToString("N"); _server = new(serverOutput, serverInput); _up = _checked = true;
            ApplyAccount(new JsonObject { ["type"] = "chatgpt" });
        }
        _ = ReadLoopAsync(_server, _connectionId);
        return _connectionId;
    }
    /// <summary>The start of an answer, with the number of its request.</summary>
    [System.Text.RegularExpressions.GeneratedRegex("^\\{\"id\":(\\d{1,18}),")] private static partial System.Text.RegularExpressions.Regex AnswerStart();
    /// <summary>The message each thread's answer is being written in: the next one begins a new paragraph.</summary>
    private readonly Dictionary<string, string> _writing = [];
    private void HandleMessage(string connection, JsonObject message)
    {
        var method = message["method"]?.GetValue<string>();
        if (method == null && message["id"] is JsonValue value && value.TryGetValue<long>(out var id) && _calls.TryGetValue(id, out var completion))
        {
            if (message["error"] is { } error)
            {
                var words = Text(Field(error, "message")) ?? "Codex-Protokollfehler.";
                // An unknown request is refused by its name, or as one that cannot be read.
                var unknown = Field(error, "code") is JsonValue code && code.TryGetValue<int>(out var number) && number == -32601 || words.Contains("unknown variant", StringComparison.OrdinalIgnoreCase);
                completion.TrySetException(new CodexRefusedException(words, unknown));
            }
            else completion.TrySetResult(message["result"]?.DeepClone() ?? new JsonObject());
        }
        else if (method != null && message["id"] != null && connection == _connectionId) HandleRequest(connection, method, message["id"]!.DeepClone(), message["params"] ?? new JsonObject());
        else if (method != null && connection == _connectionId) HandleEvent(method, message["params"] ?? new JsonObject());
    }
    /// <summary>What the connection before leaves behind: its sign-in, its turns and everything that still waits for an answer.
    /// With <see cref="_stateGate"/> held.</summary>
    private void Abandon()
    {
        _login?.Dispose(); _login = null;
        _openTurns.Clear(); _agentTurns.Clear();
        foreach (var pending in _calls.Values) pending.TrySetException(CommandErrors.Thrown(new InvalidOperationException("Codex-Verbindung unterbrochen.")));
        var working = _sessions.Values.Where(x => x["owned"]?.GetValue<bool>() == true && Working(x)).ToArray();
        foreach (var session in working) { session["status"] = "disconnected"; session.AsObject().Remove("turnStartedAt"); }
        if (working.Length > 0) SaveSessions();
    }
    private async Task ReadLoopAsync(CodexServer server, string connection)
    {
        var unexpected = false; // logged once per connection
        try
        {
            while (await server.Output.ReadLineAsync(_stop.Token) is string line)
            {
                if (line.Length > 8_000_000)
                {
                    // An answer of that size (a very long conversation) fails its own request; the connection and the tasks in it stay.
                    var tooLarge = CommandErrors.Thrown(new InvalidDataException("Codex-Nachricht ist zu groß."));
                    if (AnswerStart().Match(line[..64]) is { Success: true } start && _calls.TryGetValue(long.Parse(start.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture), out var asked)) { asked.TrySetException(tooLarge); continue; }
                    throw tooLarge;
                }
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
            // Nobody hears it any more: it must not go on with a task beside the next one.
            server.Kill();
            // Nobody can say what became of requests that were still open: they stay listed as unclear for a while.
            broker.Invalidate(connection, unclear: true);
            lock (_stateGate) foreach (var wire in _requestKeys.Keys.Where(k => k.Connection == connection).ToArray()) _requestKeys.Remove(wire);
            lock (_stateGate)
                if (connection == _connectionId)
                {
                    // Paused or never answered: it did not count as running any more. Otherwise it ended by itself.
                    var lost = _up; _up = false;
                    if (lost && !_stop.IsCancellationRequested) { _lost = true; _failure = _login == null ? "Codex wurde unerwartet beendet." : EndedInSignIn; }
                    Abandon();
                    Services.Report.Breadcrumbs.Add("agents", "codex", lost ? "disconnected" : "paused");
                }
            Changed?.Invoke();
        }
    }
    internal void HandleEvent(string method, JsonNode data)
    {
        if (method == "account/login/completed") { LoginCompleted(data); return; }
        if (method == "account/updated") { AccountUpdated(data); return; }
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
            if (id != null)
            {
                // Also of a thread that is not listed any more: otherwise it would keep the server for good.
                var listed = _sessions.ContainsKey(id); var over = !listed && method == "turn/completed" && _openTurns.Remove(id);
                if (!listed || _agentTurns.ContainsKey(id)) over |= AgentTurnOver(method, id, data);
                if (over) _ = PauseIdleAsync(_connectionId);
            }
            if (id != null && _sessions.TryGetValue(id, out var session))
            {
                if (method.StartsWith("turn/", StringComparison.Ordinal)) session["updatedAt"] = DateTimeOffset.UtcNow;
                if (method == "turn/started")
                {
                    if (session["turnId"]?.ToJsonString() != data["turn"]?["id"]?.ToJsonString())
                    {
                        // "output" is the answer of this turn, not of all.
                        session["output"] = ""; session["error"] = null; _writing.Remove(id);
                        session["turnStartedAt"] = DateTimeOffset.UtcNow;
                    }
                    session["status"] = "running"; session["turnId"] = data["turn"]?["id"]?.DeepClone(); _openTurns.Add(id); notifications.Expire(AgentNotices.CodexEnds(id));
                }
                // Work goes on in a turn that is still open (e.g. after a retried error): it is running again.
                if (method is "item/started" or "item/agentMessage/delta" && _openTurns.Contains(id) && session["status"]?.GetValue<string>() == "error") session["status"] = "running";
                if (method == "turn/completed")
                {
                    if (Turns(session) is { } turns) session["turnCount"] = turns + 1;
                    _asked.Remove(id); _writing.Remove(id); session.AsObject().Remove("turnStartedAt");
                    _openTurns.Remove(id); session["status"] = data["turn"]?["status"]?.GetValue<string>() ?? "completed"; broker.Invalidate(_connectionId,id); notifications.Add("codex:" + id + ":" + data["turn"]?["id"], "Codex", "Aufgabe beendet", session["title"]?.GetValue<string>() ?? "", "normal", AgentNotices.CodexEnds(id)); _ = PauseIdleAsync(_connectionId);
                }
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
                    var text = session["output"]?.GetValue<string>() ?? "";
                    var item = Text(data["itemId"]) ?? "";
                    if (text.Length > 0 && _writing.TryGetValue(id, out var before) && before != item) text += "\n\n";
                    _writing[id] = item;
                    text += data["delta"]?.GetValue<string>();
                    session["output"] = text.Length > 12_000 ? text[^12_000..] : text;
                }
                if (method == "error")
                {
                    // willRetry (required in Codex's ErrorNotification): Codex tries again in the same turn. The session
                    // keeps running and the error is only a hint; otherwise the turn has failed.
                    session["error"] = data["error"]?["message"]?.DeepClone();
                    if (data["willRetry"] is JsonValue retry && retry.TryGetValue<bool>(out var willRetry) && willRetry) session["status"] = "running";
                    else { session["status"] = "error"; _openTurns.Remove(id); session.AsObject().Remove("turnStartedAt"); }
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
    /// <summary>An event of a thread no list names; whether its turn is over now. With <see cref="_stateGate"/> held.</summary>
    private bool AgentTurnOver(string method, string id, JsonNode data)
    {
        var now = _system.Time.GetUtcNow();
        if (method == "turn/started") { _agentTurns[id] = now; return false; }
        if (!_agentTurns.ContainsKey(id)) return false;
        // Its state says the same as the end of its turn, should that one get lost.
        var over = method is "turn/completed" or "thread/closed"
            || (method == "thread/status/changed" && Text(Field(Field(data, "status"), "type")) is { } state && state != "active")
            || (method == "error" && !(Field(data, "willRetry") is JsonValue retry && retry.TryGetValue<bool>(out var again) && again));
        if (over) _agentTurns.Remove(id); else _agentTurns[id] = now;
        return over;
    }
    /// <summary>Lets go of the turns nobody heard of for too long. With <see cref="_stateGate"/> held.</summary>
    private void ForgetSilentAgents()
    {
        var now = _system.Time.GetUtcNow();
        foreach (var id in _agentTurns.Where(pair => now - pair.Value >= AgentSilence).Select(pair => pair.Key).ToArray()) _agentTurns.Remove(id);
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
    /// <summary>A session EmberDeck manages is starting, running or waiting, or a turn has not completed yet, also one of an agent.</summary>
    internal bool HasActiveWork()
    {
        lock (_stateGate) return _openTurns.Count > 0 || _agentTurns.Count > 0 || _sessions.Values.Any(s => s["owned"]?.GetValue<bool>() == true && s["status"]?.GetValue<string>() is "starting" or "running" or "waiting");
    }
    private async Task PauseIdleAsync(string expectedConnection)
    {
        try
        {
            await _turnGate.WaitAsync(_stop.Token);
            try
            {
                // Nobody gets a server that is about to end: whoever wants one meanwhile waits here and starts a new one.
                await _connectionGate.WaitAsync(_stop.Token);
                try
                {
                    string[] loaded;
                    lock (_stateGate)
                    {
                        // The regular check goes on as long as something counts as work, so it gets here again.
                        ForgetSilentAgents();
                        // Never under a sign-in: the browser reports back to this server.
                        if (expectedConnection != _connectionId || !_up || _uses > 0 || _login != null || HasActiveWork() || broker.Read().Any(r => !r.Stale && r.ConnectionId == expectedConnection)) return;
                        loaded = _loaded.ToArray();
                    }
                    // Keep the user's MCP services and the CLI itself out of the gaming idle footprint.
                    foreach (var threadId in loaded) await CallAsync("thread/unsubscribe", new { threadId });
                    lock (_stateGate) { _up = false; _loaded.Clear(); }
                    if (_server is { } server) await server.EndAsync(_stop.Token);
                    Changed?.Invoke();
                }
                finally { _connectionGate.Release(); }
            }
            finally{_turnGate.Release();}
        }
        catch(OperationCanceledException)when(_stop.IsCancellationRequested){ /* EmberDeck is closing */ }
        catch(Exception ex){Log.Error("codex-idle-release",ex);}
    }
    /// <summary>A sign-in that still runs ends with its server.</summary>
    public void Dispose()
    {
        _stop.Cancel();
        lock (_stateGate) { _login?.Dispose(); _login = null; }
        _server?.Kill(); _server?.Dispose();
        broker.Invalidate(_connectionId, unclear: true);
    }
}
