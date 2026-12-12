using System.Net;
using System.Net.WebSockets;
using System.Text;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

// Home Assistant decides WHEN something matters (its automations fire "emberdeck_notification");
// EmberDeck only displays it. Optional state rules restore notifications that are still active
// after EmberDeck was closed, because events are only delivered while connected.
public sealed partial class HomeAssistantService(NotificationCenter notifications) : IDisposable
{
    public const string EventType = "emberdeck_notification";
    private const string EventPrefix = "ha-event:";
    private CancellationTokenSource? _stop;
    private Task? _task;
    private ClientWebSocket? _socket;
    private readonly SemaphoreSlim _send = new(1, 1);
    private int _nextId = 100;
    public string Status { get; private set; } = "Nicht eingerichtet";
    public event Action? Changed;

    public sealed record StateRule(string Tag, string[] Entities, string? ActiveState, string? InactiveState, string Title, string Message, string Priority, Dictionary<string, string> Labels);

    public void Configure(JsonNode config, string? token)
    {
        if (config["enabled"]?.GetValue<bool>() != true) { _stop?.Cancel(); Status = "Nicht eingerichtet"; Changed?.Invoke(); return; }
        var uri = ValidateUrl(config["url"]?.GetValue<string>() ?? "");
        if (!string.IsNullOrEmpty(token)) Secrets.Set(token, uri.GetLeftPart(UriPartial.Authority));
        var storedToken = Secrets.Read(uri.GetLeftPart(UriPartial.Authority));
        if (string.IsNullOrWhiteSpace(storedToken)) throw new InvalidDataException("Home-Assistant-Zugangstoken fehlt.");
        _stop?.Cancel();
        var entities = (config["entities"] as JsonArray ?? []).Select(x => x!.GetValue<string>()).Where(x => x.Length < 256).ToHashSet(StringComparer.Ordinal);
        var rules = ParseRules(config["stateNotifications"]);
        _token = storedToken;
        _httpBase = new UriBuilder(uri) { Scheme = uri.Scheme == "wss" ? "https" : "http", Path = "/" }.Uri;
        _stop = new CancellationTokenSource();
        _task = RunAsync(uri, storedToken, entities, rules, _stop.Token);
    }

    public static Uri ValidateUrl(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https") || !string.IsNullOrEmpty(uri.UserInfo) || !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment)) throw new InvalidDataException("Ungültige Home-Assistant-Adresse.");
        var local = uri.IsLoopback || uri.Host.EndsWith(".local", StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith(".fritz.box", StringComparison.OrdinalIgnoreCase);
        if (IPAddress.TryParse(uri.Host, out var ip))
        {
            var bytes = ip.GetAddressBytes();
            local |= ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || (bytes.Length == 16 && (bytes[0] & 0xFE) == 0xFC) || (bytes.Length == 4 && (bytes[0] == 10 || bytes[0] == 192 && bytes[1] == 168 || bytes[0] == 172 && bytes[1] is >= 16 and <= 31 || bytes[0] == 100 && bytes[1] is >= 64 and <= 127));
        }
        if (uri.Scheme == "http" && !local) throw new InvalidDataException("Für öffentliche Home-Assistant-Adressen ist HTTPS erforderlich.");
        return new UriBuilder(uri) { Scheme = uri.Scheme == "https" ? "wss" : "ws", Path = "/api/websocket", Port = uri.IsDefaultPort ? -1 : uri.Port }.Uri;
    }

    internal static StateRule[] ParseRules(JsonNode? node)
    {
        var rules = new List<StateRule>();
        foreach (var item in node as JsonArray ?? [])
        {
            try
            {
                var tag = item?["tag"]?.GetValue<string>() ?? "";
                var entities = (item?["entities"] as JsonArray ?? []).Select(x => x!.GetValue<string>()).Where(x => x.Length is > 0 and < 256).ToArray();
                if (!ValidTag(tag) || entities.Length == 0) continue;
                var labels = (item?["labels"] as JsonObject ?? []).Where(x => x.Value is JsonValue).ToDictionary(x => x.Key, x => x.Value!.GetValue<string>(), StringComparer.Ordinal);
                rules.Add(new(tag, entities, item?["activeState"]?.GetValue<string>(), item?["inactiveState"]?.GetValue<string>(),
                    Clip(item?["title"]?.GetValue<string>() ?? tag, 120), Clip(item?["message"]?.GetValue<string>() ?? "", 500),
                    item?["priority"]?.GetValue<string>() == "high" ? "high" : "normal", labels));
            }
            catch (Exception ex) when (ex is InvalidOperationException or FormatException) { }
        }
        return rules.ToArray();
    }

    /// <summary>Applies one emberdeck_notification event. Returns false for invalid data.</summary>
    internal static bool ApplyEvent(NotificationCenter center, JsonNode? data)
    {
        var tag = Text(data?["tag"]);
        if (!ValidTag(tag)) return false;
        if (data?["clear"] is JsonValue clear && clear.TryGetValue<bool>(out var remove) && remove) { center.DeletePrefix(EventPrefix + tag + ":"); return true; }
        var title = Text(data?["title"]).Trim(); var message = Text(data?["message"]).Trim();
        if (title.Length == 0) return false;
        center.Replace(EventPrefix + tag + ":", "Home Assistant", Clip(title, 120), Clip(message, 500), Text(data?["priority"]) == "high" ? "high" : "normal");
        return true;
    }

    /// <summary>Restores or clears rule-based notifications from current states (missed while offline).</summary>
    public string[] LastCheck { get; private set; } = [];

    internal static string[] Reconcile(NotificationCenter center, StateRule[] rules, IReadOnlyDictionary<string, string> states)
    {
        var summary = new List<string>();
        foreach (var rule in rules)
        {
            var active = rule.Entities.Where(id => states.TryGetValue(id, out var state) && state is not ("unknown" or "unavailable")
                && (rule.ActiveState != null ? state == rule.ActiveState : rule.InactiveState != null && state != rule.InactiveState)).ToArray();
            var missing = rule.Entities.Count(id => !states.ContainsKey(id));
            summary.Add($"{rule.Title}: {(active.Length > 0 ? "steht an" : "nichts offen")} · " + string.Join(", ", rule.Entities.Select(id => (rule.Labels.TryGetValue(id, out var l) ? l + " " : "") + (states.TryGetValue(id, out var s) ? s : "nicht gefunden")))
                + (missing > 0 ? $" ({missing} Entität fehlt)" : ""));
            var prefix = EventPrefix + rule.Tag + ":";
            // Unknown is not done: right after a Home Assistant restart many entities are "unavailable" or not loaded
            // yet. Only when every entity of the rule reports a known state and none is active is the notice cleared.
            var unknown = rule.Entities.Any(id => !states.TryGetValue(id, out var state) || state is "unknown" or "unavailable");
            if (active.Length == 0) { if (!unknown) center.DeletePrefix(prefix); continue; }
            if (center.HasPrefix(prefix)) continue;
            var names = string.Join(", ", active.Select(id => rule.Labels.TryGetValue(id, out var label) ? label : id));
            var message = rule.Message.Replace("{names}", names).Replace("{state}", states[active[0]]);
            center.Replace(prefix, "Home Assistant", rule.Title, Clip(message, 500), rule.Priority);
        }
        return summary.ToArray();
    }

    // ---------- Controls (switch widget) and calendar ----------
    private static readonly string[] ControlDomains = ["light", "switch", "input_boolean", "fan", "scene", "script"];
    private readonly object _controlsGate = new();
    private readonly SortedDictionary<string, JsonObject> _controls = new(StringComparer.Ordinal);
    private Uri? _httpBase; private string? _token;
    private readonly System.Net.Http.HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(10) };
    public event Action? ControlsChanged;
    private static bool Controllable(string entity) => ControlDomains.Contains(entity.Split('.')[0]) || entity.StartsWith("calendar.", StringComparison.Ordinal);
    private void StoreControl(JsonNode? state)
    {
        var entity = Text(state?["entity_id"]);
        if (entity.Length == 0 || !Controllable(entity)) return;
        _controls[entity] = new JsonObject
        {
            ["id"] = entity, ["domain"] = entity.Split('.')[0], ["state"] = Text(state!["state"]),
            ["name"] = Clip(Text(state["attributes"]?["friendly_name"]) is { Length: > 0 } n ? n : entity, 80),
        };
    }
    public JsonArray ControlsSnapshot() { lock (_controlsGate) return new JsonArray(_controls.Values.Select(v => (JsonNode)v.DeepClone()).ToArray()); }

    public async Task<object> ToggleAsync(string entity)
    {
        var socket = _socket;
        if (socket?.State != WebSocketState.Open) throw new InvalidOperationException("Home Assistant ist nicht verbunden.");
        lock (_controlsGate) if (!_controls.ContainsKey(entity) || entity.StartsWith("calendar.", StringComparison.Ordinal)) throw new InvalidOperationException("Unbekannte oder nicht schaltbare Entität.");
        var domain = entity.Split('.')[0];
        var (serviceDomain, service) = domain switch { "scene" => ("scene", "turn_on"), "script" => ("script", "turn_on"), _ => ("homeassistant", "toggle") };
        await SendLockedAsync(socket, new { id = Interlocked.Increment(ref _nextId), type = "call_service", domain = serviceDomain, service, target = new { entity_id = entity } }, CancellationToken.None);
        return true;
    }

    /// <summary>Upcoming events of all HA calendars (REST, same token), next <paramref name="days"/> days.</summary>
    public async Task<object> EventsAsync(int days)
    {
        if (_httpBase == null || _token == null || Status != "Verbunden") throw new InvalidOperationException("Home Assistant ist nicht verbunden.");
        string[] calendars; lock (_controlsGate) calendars = _controls.Keys.Where(k => k.StartsWith("calendar.", StringComparison.Ordinal)).ToArray();
        var start = DateTimeOffset.Now; var end = start.AddDays(Math.Clamp(days, 1, 14));
        var events = new List<JsonNode>();
        foreach (var calendar in calendars)
        {
            using var request = new System.Net.Http.HttpRequestMessage(System.Net.Http.HttpMethod.Get, new Uri(_httpBase, $"api/calendars/{Uri.EscapeDataString(calendar)}?start={Uri.EscapeDataString(start.ToString("O"))}&end={Uri.EscapeDataString(end.ToString("O"))}"));
            request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", _token);
            using var response = await _http.SendAsync(request);
            if (!response.IsSuccessStatusCode) continue;
            if (JsonNode.Parse(await response.Content.ReadAsStringAsync()) is not JsonArray list) continue;
            string name; lock (_controlsGate) name = _controls.TryGetValue(calendar, out var c) ? Text(c["name"]) : calendar;
            foreach (var item in list.Take(50))
            {
                var startAt = Text(item?["start"]?["dateTime"]) is { Length: > 0 } dt ? dt : Text(item?["start"]?["date"]);
                var endAt = Text(item?["end"]?["dateTime"]) is { Length: > 0 } edt ? edt : Text(item?["end"]?["date"]);
                events.Add(JsonOptions.Node(new { calendar = name, title = Clip(Text(item?["summary"]), 120), start = startAt, end = endAt, allDay = item?["start"]?["date"] != null, location = Clip(Text(item?["location"]), 120) }));
            }
        }
        return events.OrderBy(e => Text(e["start"])).Take(40).ToArray();
    }

    public async Task<object> TestAsync()
    {
        var socket = _socket;
        if (socket?.State != WebSocketState.Open) throw new InvalidOperationException("Home Assistant ist nicht verbunden.");
        await SendLockedAsync(socket, new { id = Interlocked.Increment(ref _nextId), type = "call_service", domain = "script", service = "emberdeck_test" }, CancellationToken.None);
        return true;
    }

    private async Task RunAsync(Uri uri, string token, HashSet<string> entities, StateRule[] rules, CancellationToken stop)
    {
        var attempt = 0;
        while (!stop.IsCancellationRequested)
        {
            using var socket = new ClientWebSocket();
            socket.Options.KeepAliveInterval = TimeSpan.FromSeconds(15);
            socket.Options.KeepAliveTimeout = TimeSpan.FromSeconds(15);
            try
            {
                Status = "Verbinde …"; Changed?.Invoke();
                using var connect = CancellationTokenSource.CreateLinkedTokenSource(stop); connect.CancelAfter(TimeSpan.FromSeconds(15));
                await socket.ConnectAsync(uri, connect.Token);
                await ReceiveAsync(socket, connect.Token);
                await SendAsync(socket, new { type = "auth", access_token = token }, connect.Token);
                var auth = await ReceiveAsync(socket, connect.Token);
                if (auth["type"]?.GetValue<string>() != "auth_ok") throw new InvalidOperationException("Home-Assistant-Anmeldung fehlgeschlagen.");
                // 1: own event, 2: state changes (only when entities are selected), 3: current states for rules.
                // 2 and 3 are always needed: the switch widget shows live states of controllable entities.
                await SendAsync(socket, new { id = 1, type = "subscribe_events", event_type = EventType }, connect.Token);
                await SendAsync(socket, new { id = 2, type = "subscribe_events", event_type = "state_changed" }, connect.Token);
                await SendAsync(socket, new { id = 3, type = "get_states" }, connect.Token);
                _socket = socket;
                attempt = 0; Status = "Verbunden"; Changed?.Invoke();
                while (socket.State == WebSocketState.Open && !stop.IsCancellationRequested)
                {
                    var message = await ReceiveAsync(socket, stop);
                    var id = message["id"]?.GetValue<int>();
                    if (message["type"]?.GetValue<string>() == "result")
                    {
                        if (message["success"]?.GetValue<bool>() != true && id is 1 or 2) throw new InvalidOperationException("Home-Assistant-Abonnement abgelehnt.");
                        if (id == 3 && message["result"] is JsonArray all)
                        {
                            if (rules.Length > 0) LastCheck = Reconcile(notifications, rules, all.Where(s => s?["entity_id"] != null).ToDictionary(s => s!["entity_id"]!.GetValue<string>(), s => Text(s!["state"]), StringComparer.Ordinal));
                            lock (_controlsGate) { _controls.Clear(); foreach (var s in all) StoreControl(s); }
                            Changed?.Invoke(); ControlsChanged?.Invoke();
                        }
                        continue;
                    }
                    if (message["type"]?.GetValue<string>() != "event") continue;
                    if (id == 1) { ApplyEvent(notifications, message["event"]?["data"]); continue; }
                    var data = message["event"]?["data"]; var entity = data?["entity_id"]?.GetValue<string>();
                    if (entity != null && Controllable(entity))
                    {
                        lock (_controlsGate) { if (data!["new_state"] is JsonNode next) StoreControl(next); else _controls.Remove(entity); }
                        ControlsChanged?.Invoke();
                    }
                    if (entity == null || !entities.Contains(entity)) continue;
                    var current = data!["new_state"]; var previous = data["old_state"];
                    var state = current?["state"]?.GetValue<string>();
                    if (state == null || state == previous?["state"]?.GetValue<string>() || state is "unknown" or "unavailable") continue;
                    var name = current?["attributes"]?["friendly_name"]?.GetValue<string>() ?? entity;
                    var time = current?["last_updated"]?.GetValue<string>() ?? DateTimeOffset.UtcNow.ToString("O");
                    notifications.Add("ha:" + entity + ":" + time, "Home Assistant", name, state);
                }
            }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { break; }
            catch (Exception ex) when (!stop.IsCancellationRequested)
            {
                Log.Error("home-assistant", ex); Status = ex is InvalidOperationException ? ex.Message : "Verbindung unterbrochen"; Changed?.Invoke();
                if (attempt++ == 0) notifications.Add("ha-disconnected:" + DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 300, "Home Assistant", "Verbindung unterbrochen", "Erneuter Verbindungsversuch folgt.");
            }
            finally { _socket = null; }
            try { await Task.Delay(TimeSpan.FromSeconds(Math.Min(30, 2 * Math.Pow(2, Math.Min(attempt, 4)))), stop); } catch (OperationCanceledException) { break; }
        }
    }

    private static bool ValidTag(string tag) => TagPattern().IsMatch(tag);
    [GeneratedRegex("^[A-Za-z0-9_.-]{1,64}$")] private static partial Regex TagPattern();
    private static string Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";
    private static string Clip(string text, int length) => text.Length <= length ? text : text[..length];
    private async Task SendLockedAsync(ClientWebSocket socket, object data, CancellationToken token)
    {
        await _send.WaitAsync(token);
        try { await SendAsync(socket, data, token); } finally { _send.Release(); }
    }
    private static Task SendAsync(ClientWebSocket socket, object data, CancellationToken token) => socket.SendAsync(new ArraySegment<byte>(JsonSerializer.SerializeToUtf8Bytes(data)), WebSocketMessageType.Text, true, token);
    private static async Task<JsonNode> ReceiveAsync(ClientWebSocket socket, CancellationToken token)
    {
        using var buffer = new MemoryStream(); var bytes = new byte[8192]; WebSocketReceiveResult result;
        do { result = await socket.ReceiveAsync(bytes, token); if (result.MessageType == WebSocketMessageType.Close) throw new IOException("Home Assistant hat die Verbindung geschlossen."); buffer.Write(bytes, 0, result.Count); if (buffer.Length > 8_000_000) throw new InvalidDataException("Home-Assistant-Nachricht ist zu groß."); } while (!result.EndOfMessage);
        return JsonNode.Parse(buffer.ToArray()) ?? throw new InvalidDataException("Leere Home-Assistant-Nachricht.");
    }
    public void Dispose() { _stop?.Cancel(); _stop?.Dispose(); _http.Dispose(); }
}
