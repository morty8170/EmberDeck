namespace EmberDeck.Agents;

using EmberDeck.Services;

public record PendingRequest(string Key, string Agent, string ConnectionId, string SessionId, string Project, string Method, JsonNode Payload, string[] Choices, DateTimeOffset CreatedAt, bool Stale = false);
public sealed class RequestBroker
{
    private readonly object _gate = new();
    private readonly Dictionary<string, (PendingRequest Request, Func<JsonNode, Task> Reply, Func<JsonNode, bool>? Accepts)> _pending = [];
    private readonly List<PendingRequest> _stale = [];
    private readonly string _path;
    public event Action? Changed;
    public RequestBroker(string? directory = null)
    {
        var root = directory ?? AppPaths.Root; Directory.CreateDirectory(root); _path = Path.Combine(root, "pending-requests.json");
        try { var saved = JsonSerializer.Deserialize<List<PendingRequest>>(File.ReadAllText(_path), JsonOptions.Default); if (saved != null) _stale.AddRange(saved.TakeLast(50).Select(x => x with { Stale = true })); }
        catch (FileNotFoundException) { /* nothing was pending when EmberDeck last closed */ }
        // Unreadable or damaged: requests left from the last run are not listed; the file is written again with the next one.
        catch (Exception ex) when (ex is IOException or JsonException) { Log.Warn("requests-read", ex); }
    }
    /// <param name="accepts">Optional check of a reply before the request is given up (e.g. the selections of a
    /// question): a reply it turns down fails and the request stays open.</param>
    public string Add(string agent, string connectionId, string session, string project, string method, JsonNode payload, string[] choices, Func<JsonNode, Task> reply, Func<JsonNode, bool>? accepts = null)
    {
        var key = Guid.NewGuid().ToString("N");
        lock (_gate) { _pending.Add(key, (new(key, agent, connectionId, session, project, method, payload.DeepClone(), choices, DateTimeOffset.UtcNow), reply, accepts)); Save(); }
        Changed?.Invoke(); return key;
    }
    public PendingRequest[] Read() { lock (_gate) return _pending.Values.Select(x => x.Request).Concat(_stale).ToArray(); }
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
            lock (_gate) { _stale.Add(request with { Stale = true }); Save(); }
            Changed?.Invoke();
            throw new IOException("Antwortübertragung fehlgeschlagen. Agent-Sitzung prüfen; keine automatische Zustimmung erfolgt.");
        }
    }
    public void Invalidate(string connectionId,string? sessionId=null)
    {
        lock (_gate)
        {
            foreach (var item in _pending.Values.Where(x => x.Request.ConnectionId == connectionId&&(sessionId==null||x.Request.SessionId==sessionId)).ToArray()) { _stale.Add(item.Request with { Stale = true }); _pending.Remove(item.Request.Key); }
            if (_stale.Count > 50) _stale.RemoveRange(0, _stale.Count - 50); Save();
        }
        Changed?.Invoke();
    }
    /// <summary>Marks one open request as stale (its agent no longer waits for it); unknown keys are ignored.</summary>
    public bool InvalidateKey(string key)
    {
        lock (_gate)
        {
            if (!_pending.Remove(key, out var item)) return false;
            _stale.Add(item.Request with { Stale = true });
            if (_stale.Count > 50) _stale.RemoveRange(0, _stale.Count - 50); Save();
        }
        Changed?.Invoke();
        return true;
    }
    public void DismissStale() { lock (_gate) { _stale.Clear(); Save(); } Changed?.Invoke(); }
    /// <summary>The file only lets the interface show requests that went stale after a restart. It never gets the full
    /// payload (file contents, diffs): just who asked, what for and a short summary. A disk problem never stops an
    /// approval: it is logged and the request lives on in memory.</summary>
    private void Save()
    {
        try
        {
            var temp = _path + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(_pending.Values.Select(x => x.Request).Concat(_stale).Select(Persisted), JsonOptions.Default));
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
