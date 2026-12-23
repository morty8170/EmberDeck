namespace EmberDeck.Agents;

using EmberDeck.Services;

/// <param name="Stale">What became of the request is unclear: its answer did not arrive, the connection broke or EmberDeck
/// was restarted. Listed for a while, never answerable.</param>
public record PendingRequest(string Key, string Agent, string ConnectionId, string SessionId, string Project, string Method, JsonNode Payload, string[] Choices, DateTimeOffset CreatedAt, bool Stale = false);
public sealed class RequestBroker
{
    /// <summary>How long a request with an unclear outcome stays listed, so that the person learns of it; then it goes by
    /// itself (<see cref="Sweep"/>). After a restart its age counts: requests of earlier days never come back.</summary>
    internal static readonly TimeSpan UnclearFor = TimeSpan.FromMinutes(10);
    private readonly object _gate = new();
    private readonly Dictionary<string, (PendingRequest Request, Func<JsonNode, Task> Reply, Func<JsonNode, bool>? Accepts)> _pending = [];
    /// <summary>Requests with an unclear outcome, and since when.</summary>
    private readonly List<(PendingRequest Request, DateTimeOffset Since)> _unclear = [];
    private readonly Func<DateTimeOffset> _now;
    private readonly string _path;
    public event Action? Changed;
    /// <param name="now">The clock (tests).</param>
    public RequestBroker(string? directory = null, Func<DateTimeOffset>? now = null)
    {
        _now = now ?? (() => DateTimeOffset.UtcNow);
        var root = directory ?? AppPaths.Root; Directory.CreateDirectory(root); _path = Path.Combine(root, "pending-requests.json");
        try
        {
            var saved = JsonSerializer.Deserialize<List<PendingRequest?>>(File.ReadAllText(_path), JsonOptions.Default) ?? [];
            foreach (var request in saved.TakeLast(50))
                if (request != null && !Over(request.CreatedAt)) _unclear.Add((request with { Stale = true }, request.CreatedAt));
            // Older ones leave the file as well.
            if (_unclear.Count < saved.Count) Save();
        }
        catch (FileNotFoundException) { /* nothing was pending when EmberDeck last closed */ }
        // Unreadable or damaged: requests left from the last run are not listed; the file is written again with the next one.
        catch (Exception ex) when (ex is IOException or JsonException) { Log.Warn("requests-read", ex); }
    }
    /// <param name="accepts">Optional check of a reply before the request is given up (e.g. the selections of a
    /// question): a reply it turns down fails and the request stays open.</param>
    public string Add(string agent, string connectionId, string session, string project, string method, JsonNode payload, string[] choices, Func<JsonNode, Task> reply, Func<JsonNode, bool>? accepts = null)
    {
        var key = Guid.NewGuid().ToString("N");
        lock (_gate) { _pending.Add(key, (new(key, agent, connectionId, session, project, method, payload.DeepClone(), choices, _now()), reply, accepts)); Save(); }
        Changed?.Invoke(); return key;
    }
    public PendingRequest[] Read() { lock (_gate) return All().ToArray(); }
    private IEnumerable<PendingRequest> All() => _pending.Values.Select(x => x.Request).Concat(_unclear.Select(x => x.Request));
    /// <summary>Whether a request of this session still waits for an answer.</summary>
    public bool HasOpen(string sessionId) { lock (_gate) return _pending.Values.Any(x => x.Request.SessionId == sessionId); }
    public async Task AnswerAsync(string key, string session, string connection, JsonNode response)
    {
        Func<JsonNode, Task> reply;
        PendingRequest request;
        lock (_gate)
        {
            if (!_pending.TryGetValue(key, out var item) || item.Request.SessionId != session || item.Request.ConnectionId != connection) throw new InvalidOperationException("Anfrage ist veraltet, beantwortet oder gehört zu einer anderen Sitzung.");
            var choice = response["choice"]?.GetValue<string>() ?? "";
            if (!item.Request.Choices.Contains(choice)) throw new InvalidDataException("Diese Antwort wird vom Agenten nicht unterstützt.");
            if (item.Accepts?.Invoke(response) == false) throw new InvalidDataException("Die Auswahl passt nicht zur Rückfrage.");
            reply = item.Reply; request = item.Request; _pending.Remove(key); Save();
        }
        Changed?.Invoke();
        try { await reply(response); }
        catch
        {
            // A failed send is never retried automatically: its delivery may be ambiguous.
            lock (_gate) { Unclear(request); Save(); }
            Changed?.Invoke();
            throw new IOException("Antwortübertragung fehlgeschlagen. Agent-Sitzung prüfen; keine automatische Zustimmung erfolgt.");
        }
    }
    /// <summary>The agent no longer waits for an answer to these requests (decided in its own window, withdrawn, its time
    /// limit reached, the turn or the session over): they go at once, and nothing is answered. <paramref name="unclear"/>:
    /// nobody can say so (the connection broke, EmberDeck ends); then they stay listed for <see cref="UnclearFor"/>.</summary>
    public void Invalidate(string connectionId, string? sessionId = null, bool unclear = false) =>
        Close(request => request.ConnectionId == connectionId && (sessionId == null || request.SessionId == sessionId), unclear);
    /// <summary>The same for one request; false when it was not open any more.</summary>
    public bool InvalidateKey(string key, bool unclear = false) => Close(request => request.Key == key, unclear);
    private bool Close(Func<PendingRequest, bool> match, bool unclear)
    {
        lock (_gate)
        {
            var closed = _pending.Values.Select(x => x.Request).Where(match).ToArray();
            if (closed.Length == 0) return false;
            foreach (var request in closed) { _pending.Remove(request.Key); if (unclear) Unclear(request); }
            Save();
        }
        Changed?.Invoke();
        return true;
    }
    private void Unclear(PendingRequest request)
    {
        _unclear.Add((request with { Stale = true }, _now()));
        if (_unclear.Count > 50) _unclear.RemoveRange(0, _unclear.Count - 50);
    }
    // (Duration: a clock that was set back never keeps a request for good.)
    private bool Over(DateTimeOffset since) => (_now() - since).Duration() >= UnclearFor;
    /// <summary>Takes away the requests whose outcome has been unclear long enough (AgentNotices, once a minute); without
    /// one nothing is written.</summary>
    public void Sweep()
    {
        lock (_gate) { if (_unclear.RemoveAll(x => Over(x.Since)) == 0) return; Save(); }
        Changed?.Invoke();
    }
    /// <summary>The person takes away the requests with an unclear outcome; returns them.</summary>
    public PendingRequest[] DismissStale()
    {
        PendingRequest[] gone;
        lock (_gate) { gone = _unclear.Select(x => x.Request).ToArray(); if (gone.Length == 0) return gone; _unclear.Clear(); Save(); }
        Changed?.Invoke();
        return gone;
    }
    /// <summary>The file only lets the interface show requests of the last run for a while. It never gets the full
    /// payload (file contents, diffs): just who asked, what for and a short summary. A disk problem never stops an
    /// approval: it is logged and the request lives on in memory.</summary>
    private void Save()
    {
        try
        {
            var temp = _path + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(All().Select(Persisted), JsonOptions.Default));
            File.Move(temp, _path, true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("pending-requests", ex); }
    }

    internal const int SummaryLimit = 2000;
    private static readonly HashSet<string> SummaryKeys = new(StringComparer.OrdinalIgnoreCase) { "tool_name", "toolName", "command", "cmd", "cwd", "file_path", "filePath", "path", "paths", "url", "reason" };
    /// <summary>What is written to disk: the request with its payload reduced to a summary of commands and paths
    /// (at most <see cref="SummaryLimit"/> characters).</summary>
    internal static PendingRequest Persisted(PendingRequest request) => request with { Payload = new JsonObject { ["summary"] = Summary(request.Payload) } };
    internal static string Summary(JsonNode? payload)
    {
        var parts = new List<string>();
        void Walk(JsonNode? node, string? key, int depth)
        {
            if (node == null || depth > 6 || parts.Sum(p => p.Length) > SummaryLimit) return;
            switch (node)
            {
                case JsonObject obj: foreach (var (name, value) in obj) Walk(value, name, depth + 1); break;
                case JsonArray array: foreach (var item in array) Walk(item, key, depth + 1); break;
                case JsonValue value when key != null && SummaryKeys.Contains(key) && value.TryGetValue<string>(out var text) && text.Length > 0:
                    parts.Add($"{key}: {text}"); break;
            }
        }
        Walk(payload, null, 0);
        var summary = string.Join("\n", parts);
        return summary.Length > SummaryLimit ? summary[..SummaryLimit] + " …" : summary;
    }
}
