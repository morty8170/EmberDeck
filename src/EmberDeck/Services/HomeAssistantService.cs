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

    /// <summary>Applies a configuration. The previous connection loop is stopped and awaited first (at most 5 s), so an
    /// old loop can never put its socket, status or controls over the new one.</summary>
    public async Task ConfigureAsync(JsonNode config, string? token)
    {
        await StopAsync();
        if (config["enabled"]?.GetValue<bool>() != true)
        {
            // Disconnected: forget the token in memory and the switches, so no widget keeps showing old states.
            _token = null; ClearControls();
            Status = "Nicht eingerichtet"; Crumb("off"); Changed?.Invoke(); return;
        }
        var uri = ValidateUrl(config["url"]?.GetValue<string>() ?? "");
        if (!string.IsNullOrEmpty(token)) Secrets.Set(token, uri.GetLeftPart(UriPartial.Authority));
        var storedToken = Secrets.Read(uri.GetLeftPart(UriPartial.Authority));
        if (string.IsNullOrWhiteSpace(storedToken)) throw new InvalidDataException("Home-Assistant-Zugangstoken fehlt.");
        var entities = (config["entities"] as JsonArray ?? []).Select(x => x!.GetValue<string>()).Where(x => x.Length < 256).ToHashSet(StringComparer.Ordinal);
        var rules = ParseRules(config["stateNotifications"]);
        Connect(uri, storedToken, entities, rules, PinnedCertificate(config["certificate"], uri));
    }

    /// <summary>Starts the connection loop (also used by the tests with a local test server, without the token store).
    /// <paramref name="pinned"/>: the certificate fingerprint confirmed for this https address.</summary>
    internal void Connect(Uri uri, string token, HashSet<string> entities, StateRule[] rules, string? pinned = null)
    {
        _stop?.Cancel();
        _token = token;
        _pinned = pinned; _certificateChanged = false;
        _httpBase = new UriBuilder(uri) { Scheme = uri.Scheme == "wss" ? "https" : "http", Path = "/" }.Uri;
        _stop = new CancellationTokenSource();
        var generation = Interlocked.Increment(ref _generation);
        _task = RunAsync(uri, token, entities, rules, _stop.Token, generation);
    }
    /// <summary>Counts connection loops; only the newest may set or clear the socket.</summary>
    private int _generation;
    internal int Generation => Volatile.Read(ref _generation);
    /// <summary>Stops the running loop and waits for it (at most 5 s).</summary>
    internal async Task StopAsync()
    {
        var stop = _stop; var task = _task;
        stop?.Cancel();
        if (task != null && await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(5))) == task) stop?.Dispose();
        if (ReferenceEquals(_stop, stop)) { _stop = null; _task = null; }
    }
    private void ClearControls()
    {
        bool removed;
        lock (_controlsGate) { removed = _controls.Count > 0; _controls.Clear(); }
        if (removed) ControlsChanged?.Invoke();
    }

    /// <summary>The WebSocket address for a Home Assistant address. Plain http only for local addresses, with the same
    /// definition of "local" the feeds use (SafeHttp.LooksLocal: private IPs, short names, .local, .lan, .home.arpa,
    /// .internal, .localdomain, .fritz.box).</summary>
    public static Uri ValidateUrl(string url)
    {
        if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https") || !string.IsNullOrEmpty(uri.UserInfo) || !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment) || uri.Host.Length == 0)
            throw new InvalidDataException("Home-Assistant-Adresse nicht erkannt. Beispiel: http://homeassistant.local:8123");
        if (uri.Scheme == "http" && !SafeHttp.LooksLocal(uri)) throw new InvalidDataException("Für öffentliche Home-Assistant-Adressen ist HTTPS erforderlich.");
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
            // A rule with a wrong value type is left out; the other rules still work. Only the type is logged, never the rule.
            catch (Exception ex) when (ex is InvalidOperationException or FormatException) { Log.Swallow("ha-rule", ex); }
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

    /// <summary>What the last <see cref="Reconcile"/> found, one line per rule (shown in the settings).</summary>
    public string[] LastCheck { get; private set; } = [];

    /// <summary>Restores or clears rule-based notifications from current states (missed while offline). Answers with one
    /// line per rule: whether something is pending, the states Home Assistant reports, and last the entities it does not
    /// know. Each form has its English in en-host.ts.</summary>
    internal static string[] Reconcile(NotificationCenter center, StateRule[] rules, IReadOnlyDictionary<string, string> states)
    {
        var summary = new List<string>();
        foreach (var rule in rules)
        {
            var active = rule.Entities.Where(id => states.TryGetValue(id, out var state) && state is not ("unknown" or "unavailable")
                && (rule.ActiveState != null ? state == rule.ActiveState : rule.InactiveState != null && state != rule.InactiveState)).ToArray();
            var known = rule.Entities.Where(states.ContainsKey).Select(id => (rule.Labels.TryGetValue(id, out var label) ? label + " " : "") + states[id]).ToArray();
            var missing = rule.Entities.Where(id => !states.ContainsKey(id)).Select(id => rule.Labels.TryGetValue(id, out var label) ? label : id).ToArray();
            summary.Add((active.Length > 0 ? $"{rule.Title}: steht an" : $"{rule.Title}: nichts offen")
                + (known.Length > 0 ? " · " + string.Join(", ", known) : "") + (missing.Length > 0 ? " · nicht gefunden: " + string.Join(", ", missing) : ""));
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
    private static readonly string[] ControlDomains = ["light", "switch", "input_boolean", "fan", "scene", "script", "cover", "climate", "media_player"];
    private readonly object _controlsGate = new();
    private readonly SortedDictionary<string, JsonObject> _controls = new(StringComparer.Ordinal);
    private readonly HashSet<string> _excludedControls = new(StringComparer.Ordinal);
    private Uri? _httpBase; private string? _token;
    // Home network client (Home Assistant usually is local); no redirects, so the token never follows one elsewhere. Its
    // certificate check is the connection's own (Windows trust, or the confirmed fingerprint), so it is made on first use.
    private System.Net.Http.HttpClient? _client;
    private System.Net.Http.HttpClient Http => LazyInitializer.EnsureInitialized(ref _client, () => SafeHttp.Create(publicOnly: false, TimeSpan.FromSeconds(10), redirects: false, certificate: AcceptCertificate));
    public event Action? ControlsChanged;
    private static bool Controllable(string entity) => ControlDomains.Contains(entity.Split('.')[0]) || entity.StartsWith("calendar.", StringComparison.Ordinal);
    /// <summary>Stores a control from a full state; true when the control list changed.</summary>
    private bool StoreControl(JsonNode? state)
    {
        var entity = Text(state?["entity_id"]);
        if (entity.Length == 0 || !Controllable(entity)) return false;
        if (Excluded(entity, state!["attributes"])) { _excludedControls.Add(entity); return _controls.Remove(entity); }
        _excludedControls.Remove(entity);
        return SetControl(entity, Control(entity, Text(state["state"]), Text(state["attributes"]?["friendly_name"]) is { Length: > 0 } n ? n : entity, KeepAttributes(state["attributes"])));
    }
    /// <summary>True when the control is new or differs in what EmberDeck shows: state, name or a kept attribute (other
    /// attributes, such as a light's colour or a timestamp, are not kept and change nothing).</summary>
    private bool SetControl(string entity, JsonObject control)
    {
        if (_controls.TryGetValue(entity, out var before) && JsonNode.DeepEquals(before, control)) return false;
        _controls[entity] = control;
        return true;
    }
    /// <summary>The first change reaches the interface at once; further changes within this time follow as one update with
    /// the newest values at its end (a dimmer or a scene sends several in a row).</summary>
    internal TimeSpan ControlsBatch { get; init; } = TimeSpan.FromMilliseconds(250);
    /// <summary>The clock and timers of <see cref="ControlsBatch"/> and <see cref="ReportWindow"/> (tests bring their own).</summary>
    internal TimeProvider Time { get; init; } = TimeProvider.System;
    private EmberDeck.Agents.Coalescer? _controlsBatcher;
    private void ControlsTouched() =>
        LazyInitializer.EnsureInitialized(ref _controlsBatcher, () => new EmberDeck.Agents.Coalescer(ControlsBatch, () => ControlsChanged?.Invoke(), Time)).Signal();
    /// <summary>The switches and their states; empty once the connection has been down for 30 seconds (or after
    /// disconnecting), so built widgets never show old states as current. <paramref name="only"/>: just these entities
    /// (the ones widgets show, see MainWindow "ha.watch") and every calendar; null = all (pickers, before the interface
    /// said which it shows).</summary>
    public JsonArray ControlsSnapshot(IReadOnlySet<string>? only = null)
    {
        if (_disconnectedAt is { } since && DateTimeOffset.UtcNow - since > ControlsKeptWhileDown) ClearControls();
        lock (_controlsGate) return new JsonArray(_controls.Where(c => Shown(c.Key, only)).Select(c => (JsonNode)c.Value.DeepClone()).ToArray());
    }
    internal static bool Shown(string entity, IReadOnlySet<string>? only) =>
        only == null || only.Contains(entity) || entity.StartsWith("calendar.", StringComparison.Ordinal);
    /// <summary>The entity ids the interface shows ("ha.watch"): valid ids only, at most 2000.</summary>
    internal static HashSet<string> Interest(JsonNode? entities) =>
        new((entities as JsonArray ?? []).Select(n => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : "").Where(s => s.Length <= 255 && EntityPattern().IsMatch(s)).Take(2000), StringComparer.Ordinal);
    internal static readonly TimeSpan ControlsKeptWhileDown = TimeSpan.FromSeconds(30);
    private DateTimeOffset? _disconnectedAt;
    internal DateTimeOffset? DisconnectedAt { get => _disconnectedAt; set => _disconnectedAt = value; }

    public async Task<object> ToggleAsync(string entity)
    {
        var socket = _socket;
        if (socket?.State != WebSocketState.Open) throw new InvalidOperationException("Home Assistant ist nicht verbunden.");
        lock (_controlsGate) if (!_controls.ContainsKey(entity) || entity.StartsWith("calendar.", StringComparison.Ordinal)) throw new InvalidOperationException("Unbekannte oder nicht schaltbare Entität.");
        var domain = entity.Split('.')[0];
        // Covers open or close, players start or pause; thermostats have no plain on/off and use the finer controls.
        var (serviceDomain, service) = domain switch
        {
            "scene" => ("scene", "turn_on"), "script" => ("script", "turn_on"), "cover" => ("cover", "toggle"), "media_player" => ("media_player", "media_play_pause"),
            "climate" => throw new InvalidOperationException("Thermostate lassen sich nicht einfach umschalten. Temperatur und Modus über die Feinsteuerung einstellen."),
            _ => ("homeassistant", "toggle"),
        };
        var result = await CallServiceAsync(socket, serviceDomain, service, entity);
        if (result["success"]?.GetValue<bool>() != true) throw new InvalidOperationException(ServiceError(result["error"]));
        return true;
    }

    /// <summary>Upcoming events of all HA calendars (REST, same token), next <paramref name="days"/> days: all calendars
    /// at once, sorted by their real time, with the names of calendars that could not be read (instead of a silently
    /// shorter list). Each answer is limited to 2 MB.</summary>
    public async Task<object> EventsAsync(int days)
    {
        if (_httpBase == null || _token == null || Status != "Verbunden") throw new InvalidOperationException("Home Assistant ist nicht verbunden.");
        (string Id, string Name)[] calendars;
        lock (_controlsGate) calendars = _controls.Where(c => c.Key.StartsWith("calendar.", StringComparison.Ordinal)).Select(c => (c.Key, Text(c.Value["name"]) is { Length: > 0 } n ? n : c.Key)).ToArray();
        var start = DateTimeOffset.Now; var end = start.AddDays(Math.Clamp(days, 1, 14));
        var answers = await Task.WhenAll(calendars.Select(async calendar =>
        {
            try { return (calendar.Name, Items: await CalendarAsync(calendar.Id, start, end)); }
            catch (Exception ex) when (ex is System.Net.Http.HttpRequestException or OperationCanceledException or InvalidDataException or JsonException)
            { Log.Error("home-assistant-calendar", ex); return (calendar.Name, Items: (JsonArray?)null); }
        }));
        var events = new List<(DateTimeOffset At, JsonNode Event)>();
        foreach (var (name, items) in answers)
            foreach (var item in items?.Take(50) ?? [])
            {
                var allDay = item?["start"]?["date"] != null;
                var startAt = Text(item?["start"]?["dateTime"]) is { Length: > 0 } dt ? dt : Text(item?["start"]?["date"]);
                var endAt = Text(item?["end"]?["dateTime"]) is { Length: > 0 } edt ? edt : Text(item?["end"]?["date"]);
                events.Add((EventTime(startAt, allDay), JsonOptions.Node(new { calendar = name, title = Clip(Text(item?["summary"]), 120), start = startAt, end = endAt, allDay, location = Clip(Text(item?["location"]), 120) })));
            }
        return new { events = events.OrderBy(e => e.At).Take(40).Select(e => e.Event).ToArray(), failed = answers.Where(a => a.Items == null).Select(a => a.Name).ToArray() };
    }

    private async Task<JsonArray> CalendarAsync(string calendar, DateTimeOffset start, DateTimeOffset end)
    {
        using var request = new System.Net.Http.HttpRequestMessage(System.Net.Http.HttpMethod.Get, new Uri(_httpBase!, $"api/calendars/{Uri.EscapeDataString(calendar)}?start={Uri.EscapeDataString(start.ToString("O"))}&end={Uri.EscapeDataString(end.ToString("O"))}"));
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", _token);
        using var limit = new CancellationTokenSource(SafeHttp.Deadline(Http));
        using var response = await Http.SendAsync(request, System.Net.Http.HttpCompletionOption.ResponseHeadersRead, limit.Token);
        if (!response.IsSuccessStatusCode) throw new System.Net.Http.HttpRequestException(ServiceErrors.Status(response.StatusCode, "Home Assistant"));
        return JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 2_000_000, limit.Token)) as JsonArray ?? throw new InvalidDataException("Antwort von Home Assistant ist nicht lesbar.");
    }

    /// <summary>The moment an event starts, for sorting: an all-day date ("2026-12-15") is local midnight of that day,
    /// a date and time keeps its own offset. Unreadable values sort last.</summary>
    internal static DateTimeOffset EventTime(string value, bool allDay)
    {
        if (allDay && DateOnly.TryParseExact(value, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var day))
            return new DateTimeOffset(day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Local));
        return DateTimeOffset.TryParse(value, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeLocal, out var at) ? at : DateTimeOffset.MaxValue;
    }

    /// <summary>Calls the test script, which fires "emberdeck_notification" back (the way back from Home Assistant).
    /// <c>sent</c> when Home Assistant ran it; <c>missingScript</c> when the script does not exist yet (the settings then
    /// show how to create it); other refusals become an error.</summary>
    public async Task<object> TestAsync()
    {
        var socket = _socket;
        if (socket?.State != WebSocketState.Open) throw new InvalidOperationException("Home Assistant ist nicht verbunden.");
        var result = await CallServiceAsync(socket, "script", "emberdeck_test", null);
        if (result["success"]?.GetValue<bool>() == true) return new { sent = true, missingScript = false };
        if (Text(result["error"]?["code"]) == "not_found") return new { sent = false, missingScript = true };
        throw new InvalidOperationException(ServiceError(result["error"]));
    }

    // ---------- Service calls with their result ----------
    // Each call_service waits for Home Assistant's "result" with the same id (at most 5 s), so a refused or unknown
    // service is reported instead of silently doing nothing.
    private readonly System.Collections.Concurrent.ConcurrentDictionary<int, TaskCompletionSource<JsonNode>> _calls = new();
    internal TimeSpan CallTimeout { get; set; } = TimeSpan.FromSeconds(5);

    private async Task<JsonNode> CallServiceAsync(ClientWebSocket socket, string domain, string service, string? entity, JsonObject? data = null)
    {
        var waiter = new TaskCompletionSource<JsonNode>(TaskCreationOptions.RunContinuationsAsynchronously);
        var id = 0;
        try
        {
            id = await SendNumberedAsync(socket, next =>
            {
                _calls[next] = waiter; // known before the message leaves, so the result cannot arrive first
                return entity == null ? new { id = next, type = "call_service", domain, service }
                    : data is { Count: > 0 } ? new { id = next, type = "call_service", domain, service, service_data = data, target = new { entity_id = entity } }
                    : (object)new { id = next, type = "call_service", domain, service, target = new { entity_id = entity } };
            }, CancellationToken.None);
            return await waiter.Task.WaitAsync(CallTimeout);
        }
        catch (TimeoutException) { throw new InvalidOperationException("Home Assistant hat nicht rechtzeitig geantwortet."); }
        finally { if (id != 0) _calls.TryRemove(id, out _); }
    }

    /// <summary>Readable reason for a refused service call (Home Assistant's error codes).</summary>
    internal static string ServiceError(JsonNode? error) => Text(error?["code"]) switch
    {
        "not_found" => "Home Assistant kennt diesen Dienst nicht.",
        "unauthorized" => "Keine Berechtigung in Home Assistant. Gehört der Token einem Benutzer mit Zugriff?",
        { Length: > 0 and <= 40 } code when code.All(c => char.IsAsciiLetterOrDigit(c) || c == '_') => $"Home Assistant hat den Befehl abgelehnt ({code}).",
        _ => "Home Assistant hat den Befehl abgelehnt.",
    };

    private void FailCalls()
    {
        foreach (var id in _calls.Keys)
            if (_calls.TryRemove(id, out var waiter)) waiter.TrySetException(CommandErrors.Thrown(new InvalidOperationException("Home Assistant ist nicht verbunden.")));
    }

    // Retry waits: 4, 8, 16, 30 s … with ±20 % jitter. The count starts again only once the current states were
    // processed and the live subscription was accepted (a connection that fails right after signing in, or whose
    // subscription is refused, backs off instead of retrying every 4 s).
    internal static TimeSpan RetryDelay(int attempt, double random) =>
        TimeSpan.FromSeconds(Math.Min(30, 2 * Math.Pow(2, Math.Min(attempt, 4))) * (0.8 + 0.4 * Math.Clamp(random, 0, 1)));
    internal Func<int, TimeSpan> RetryWait { get; set; } = attempt => RetryDelay(attempt, Random.Shared.NextDouble());
    /// <summary>Home Assistant refused the token (auth_invalid): the loop stops until the connection is saved again or
    /// EmberDeck restarts, because retrying cannot fix a wrong token and may get this PC banned (login_attempts_threshold).</summary>
    public const string TokenInvalid = "Token ungültig – bitte in den Einstellungen neu eintragen.";
    public const string ConfigBroken = "Einstellungen beschädigt – bitte in den Einstellungen neu einrichten.";
    /// <summary>The start from the saved configuration failed (damaged file, token of another PC or account): shown as
    /// the status, nothing connects.</summary>
    public void Fail(string status) { _stop?.Cancel(); ClearControls(); Status = status; Crumb(status == TokenInvalid ? "auth" : status == ConfigBroken ? "config" : "failed"); Changed?.Invoke(); }
    private string? _crumb;
    /// <summary>A status change as a breadcrumb for "Problem melden": only an own token (never the address or a text
    /// from Home Assistant), and only when it differs from the last one, so retries do not fill the memory.</summary>
    private void Crumb(string token)
    {
        if (Interlocked.Exchange(ref _crumb, token) != token) EmberDeck.Services.Report.Breadcrumbs.Add("ha", "status", token);
    }

    private async Task RunAsync(Uri uri, string token, HashSet<string> entities, StateRule[] rules, CancellationToken stop, int generation)
    {
        var attempt = 0;
        var tooLarge = false;
        NotificationsRefused = false; // another token may be allowed to subscribe
        while (!stop.IsCancellationRequested)
        {
            using var socket = new ClientWebSocket();
            socket.Options.KeepAliveInterval = TimeSpan.FromSeconds(15);
            socket.Options.KeepAliveTimeout = TimeSpan.FromSeconds(15);
            socket.Options.RemoteCertificateValidationCallback = AcceptCertificate;
            var connected = false;
            _certificateChanged = false; // each attempt names its own reason
            var started = System.Diagnostics.Stopwatch.GetTimestamp();
            try
            {
                Status = "Verbinde …"; if (attempt == 0) Crumb("connecting"); Changed?.Invoke();
                if (Log.Verbose) Log.Debug("ha", $"connect attempt={attempt} secure={uri.Scheme == "wss"}");
                using var connect = CancellationTokenSource.CreateLinkedTokenSource(stop); connect.CancelAfter(TimeSpan.FromSeconds(15));
                await socket.ConnectAsync(uri, connect.Token);
                await ReceiveAsync(socket, connect.Token);
                await SendAsync(socket, new { type = "auth", access_token = token }, connect.Token);
                var auth = await ReceiveAsync(socket, connect.Token);
                if (auth["type"]?.GetValue<string>() == "auth_invalid")
                {
                    Log.Error("home-assistant", new InvalidOperationException("auth_invalid"));
                    Status = TokenInvalid; Crumb("auth"); Changed?.Invoke();
                    notifications.Add("ha-auth-invalid:" + DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 3600, "Home Assistant", "Token ungültig", "Home Assistant lehnt den gespeicherten Token ab. In den Einstellungen einen neuen Long-Lived Access Token eintragen.", "high");
                    break;
                }
                if (auth["type"]?.GetValue<string>() != "auth_ok") throw new InvalidOperationException("Home-Assistant-Anmeldung fehlgeschlagen.");
                connected = true;
                // 1: own event, 2: current states (rules, switch widget). Once the states are known, only the entities
                // EmberDeck uses (controllable ones, selected ones, rule entities) are subscribed with subscribe_entities,
                // so sensors that change every second elsewhere in Home Assistant cost nothing here; Home Assistant
                // versions without subscribe_entities get the old state_changed subscription instead. Home Assistant
                // refuses an id that is not larger than every id before it on the connection ("id_reuse"; 0.26.0 sent
                // the entity subscription as 2 after the states as 3 and reconnected every half minute), so later
                // messages take their ids from one counter while holding the send lock (SendNumberedAsync).
                await SendAsync(socket, new { id = OwnEventId, type = "subscribe_events", event_type = EventType }, connect.Token);
                await SendAsync(socket, new { id = StatesId, type = "get_states" }, connect.Token);
                int entitiesId = 0, legacyId = 0;
                if (generation == Generation) _socket = socket;
                _disconnectedAt = null;
                Status = "Verbunden"; Crumb("connected"); Changed?.Invoke();
                if (Log.Verbose) Log.Debug("ha", $"connected ms={(long)System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalMilliseconds}");
                var watched = new Dictionary<string, (string State, string Name)>(StringComparer.Ordinal);
                while (socket.State == WebSocketState.Open && !stop.IsCancellationRequested)
                {
                    var message = await ReceiveAsync(socket, stop);
                    var id = message["id"]?.GetValue<int>();
                    if (message["type"]?.GetValue<string>() == "result")
                    {
                        if (id is { } callId && _calls.TryRemove(callId, out var call)) { call.TrySetResult(message); continue; }
                        var subscription = id is { } sid && sid != 0 && (sid == entitiesId || sid == legacyId);
                        if (id is { } entitiesResult && entitiesResult == entitiesId && entitiesId != 0 && message["success"]?.GetValue<bool>() != true && Text(message["error"]?["code"]) == "unknown_command")
                        { legacyId = await SendNumberedAsync(socket, next => new { id = next, type = "subscribe_events", event_type = "state_changed" }, stop); continue; }
                        if (id == OwnEventId && message["success"]?.GetValue<bool>() != true) { EventsRefused(); continue; }
                        if (subscription && message["success"]?.GetValue<bool>() != true)
                        {
                            // Home Assistant's error code (a fixed word such as invalid_format) names the reason; its message may quote entity ids.
                            Log.Warn("home-assistant", new InvalidOperationException(id == legacyId ? "subscribe state_changed" : "subscribe_entities"), SubscribeError(message["error"]?["code"]));
                            throw new InvalidOperationException("Home-Assistant-Abonnement abgelehnt.");
                        }
                        if (subscription) attempt = 0; // states known and live updates running: the connection is stable
                        if (id == StatesId && message["result"] is JsonArray all)
                        {
                            if (rules.Length > 0) LastCheck = Reconcile(notifications, rules, all.Where(s => s?["entity_id"] != null).ToDictionary(s => s!["entity_id"]!.GetValue<string>(), s => Text(s!["state"]), StringComparer.Ordinal));
                            lock (_controlsGate) { _controls.Clear(); foreach (var s in all) StoreControl(s); }
                            Changed?.Invoke(); ControlsChanged?.Invoke();
                            var used = Watched(all, entities, rules);
                            if (used.Length > 0) entitiesId = await SendNumberedAsync(socket, next => new { id = next, type = "subscribe_entities", entity_ids = used }, stop);
                            else attempt = 0;
                        }
                        continue;
                    }
                    if (message["type"]?.GetValue<string>() != "event") continue;
                    if (id == OwnEventId) { ApplyEvent(notifications, message["event"]?["data"]); continue; }
                    if (id is { } eventId && eventId == entitiesId && entitiesId != 0) { ApplyEntities(message["event"], entities, watched); continue; }
                    var data = message["event"]?["data"]; var entity = data?["entity_id"]?.GetValue<string>();
                    if (entity != null && Controllable(entity))
                    {
                        bool changed;
                        lock (_controlsGate) changed = data!["new_state"] is JsonNode next ? StoreControl(next) : _controls.Remove(entity);
                        if (changed) ControlsTouched();
                    }
                    if (entity == null || !entities.Contains(entity)) continue;
                    var current = data!["new_state"]; var previous = data["old_state"];
                    var state = current?["state"]?.GetValue<string>();
                    if (state == null || state == previous?["state"]?.GetValue<string>() || state is "unknown" or "unavailable") continue;
                    var name = current?["attributes"]?["friendly_name"]?.GetValue<string>() ?? entity;
                    var time = current?["last_updated"]?.GetValue<string>() ?? DateTimeOffset.UtcNow.ToString("O");
                    Report(entity, name, state, time);
                }
            }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { break; }
            catch (Exception ex) when (!stop.IsCancellationRequested)
            {
                // A readable reason: address not found, connection refused (port), certificate not trusted, time-out …
                Log.Error("home-assistant", ex);
                Status = ex is InvalidOperationException or MessageTooLargeException ? ex.Message : connected ? "Verbindung zu Home Assistant unterbrochen." : _certificateChanged ? CertificateChanged : ServiceErrors.Describe(ex, "Home Assistant");
                Crumb(connected ? "lost" : _certificateChanged ? "certificate" : ex is MessageTooLargeException ? "too-large" : "error");
                if (Log.Verbose) Log.Debug("ha", $"attempt={attempt} failed={ex.GetType().Name} connected={connected} ms={(long)System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalMilliseconds}");
                _disconnectedAt ??= DateTimeOffset.UtcNow;
                Changed?.Invoke();
                if (ex is MessageTooLargeException) tooLarge = true;
                if (attempt++ == 0) notifications.Add("ha-disconnected:" + DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 300, "Home Assistant", "Verbindung unterbrochen", "Erneuter Verbindungsversuch folgt.");
            }
            finally { if (generation == Generation) _socket = null; FailCalls(); }
            // A state list too large for EmberDeck does not get smaller by asking again every few seconds.
            try { await Task.Delay(tooLarge ? TooLargeWait : RetryWait(attempt), stop); } catch (OperationCanceledException) { break; }
            tooLarge = false;
        }
    }

    /// <summary>Home Assistant's error code of a refused subscription, only when it is a plain code word (it never
    /// carries entity ids or names); anything else becomes "other".</summary>
    internal static string SubscribeError(JsonNode? code) =>
        Text(code) is { Length: > 0 and <= 40 } word && word.All(c => c is (>= 'a' and <= 'z') or '_') ? word : "other";

    /// <summary>True once Home Assistant refused the subscription to EmberDeck's own event (its permissions let only
    /// administrators subscribe to custom events). Optional: switches, calendars and rules keep running.</summary>
    public bool NotificationsRefused { get; private set; }
    /// <summary>The refused own event (id 1) does not end the connection; the person learns once a day why notifications
    /// from Home Assistant do not arrive.</summary>
    private void EventsRefused()
    {
        if (NotificationsRefused) return;
        NotificationsRefused = true;
        Log.Warn("home-assistant", new UnauthorizedAccessException("subscribe_events " + EventType));
        notifications.Add("ha-events-refused:" + DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 86400, "Home Assistant", "Meldungen aus Home Assistant nicht abonniert",
            "Home Assistant erlaubt das Ereignis „emberdeck_notification“ nur mit dem Token eines Administrators. Schalter, Kalender und Regeln laufen weiter; für Meldungen einen Token eines Administrator-Benutzers eintragen.");
    }

    /// <summary>The entities EmberDeck follows live: controllable ones (switch widget, calendars), the ones whose every
    /// change is reported, and the entities of state rules; only valid entity ids, at most 2000.</summary>
    internal static string[] Watched(JsonArray states, HashSet<string> entities, StateRule[] rules) =>
        states.Select(s => Text(s?["entity_id"])).Where(Controllable).Concat(entities).Concat(rules.SelectMany(r => r.Entities))
            .Where(e => EntityPattern().IsMatch(e)).Distinct(StringComparer.Ordinal).Take(2000).ToArray();

    /// <summary>One subscribe_entities event: "a" adds entities (first the current states), "c" changes them (only the
    /// changed parts under "+"), "r" removes them. Controls follow every change; entities whose changes are reported
    /// notify on a new state (not on the first states, and never for unknown/unavailable).</summary>
    internal void ApplyEntities(JsonNode? change, HashSet<string> entities, Dictionary<string, (string State, string Name)> watched)
    {
        var controls = false;
        foreach (var (entity, state) in change?["a"] as JsonObject ?? [])
        {
            var value = Text(state?["s"]); var name = Text(state?["a"]?["friendly_name"]) is { Length: > 0 } n ? n : entity;
            watched[entity] = (value, name);
            if (Controllable(entity))
            {
                lock (_controlsGate)
                {
                    if (Excluded(entity, state?["a"])) { _excludedControls.Add(entity); controls |= _controls.Remove(entity); }
                    else { _excludedControls.Remove(entity); controls |= SetControl(entity, Control(entity, value, name, KeepAttributes(state?["a"]))); }
                }
            }
        }
        foreach (var (entity, diff) in change?["c"] as JsonObject ?? [])
        {
            var plus = diff?["+"];
            var known = watched.TryGetValue(entity, out var k) ? k : ((string State, string Name)?)null;
            var value = plus?["s"] is JsonValue s && s.TryGetValue<string>(out var next) ? next : null;
            var name = Text(plus?["a"]?["friendly_name"]) is { Length: > 0 } n ? n : known?.Name ?? entity;
            watched[entity] = (value ?? known?.State ?? "", name);
            if (Controllable(entity))
            {
                lock (_controlsGate)
                {
                    _controls.TryGetValue(entity, out var before);
                    var attributes = KeepAttributes(plus?["a"], before?["attributes"] as JsonObject, diff?["-"]?["a"]);
                    // An excluded cover stays out even when a change does not repeat its device class.
                    if (_excludedControls.Contains(entity) || Excluded(entity, attributes)) { _excludedControls.Add(entity); controls |= _controls.Remove(entity); }
                    else controls |= SetControl(entity, Control(entity, value ?? known?.State ?? "", name, attributes));
                }
            }
            if (value == null || !entities.Contains(entity) || value == known?.State || value is "unknown" or "unavailable") continue;
            var seconds = Number(plus?["lu"]) ?? Number(plus?["lc"]);
            var time = seconds is { } at ? DateTimeOffset.FromUnixTimeMilliseconds((long)(at * 1000)).ToString("O") : DateTimeOffset.UtcNow.ToString("O");
            Report(entity, name, value, time);
        }
        foreach (var removed in change?["r"] as JsonArray ?? [])
            if (Text(removed) is { Length: > 0 } entity) { watched.Remove(entity); lock (_controlsGate) controls |= _controls.Remove(entity); }
        if (controls) ControlsTouched();
    }
    // ---------- Reported entities: at most one notice per entity and minute ----------
    // A sensor that changes often would otherwise create a notice (and a write of the notification file) per change.
    // Further changes within the minute are summed up in one notice with the latest state when the minute is over. The minute
    // is time that really passed (timestamps), so a PC clock set back does not hold the summary back.
    internal TimeSpan ReportWindow { get; set; } = TimeSpan.FromSeconds(60);
    private readonly Dictionary<string, (long Last, int Pending, string Name, string State)> _reported = new(StringComparer.Ordinal);
    private void Report(string entity, string name, string state, string time)
    {
        lock (_reported)
        {
            var now = Time.GetTimestamp();
            if (!_reported.TryGetValue(entity, out var known) || Time.GetElapsedTime(known.Last, now) >= ReportWindow)
            {
                _reported[entity] = (now, 0, name, state);
                notifications.Add("ha:" + entity + ":" + time, "Home Assistant", name, state);
                return;
            }
            _reported[entity] = (known.Last, known.Pending + 1, name, state);
            if (known.Pending == 0) _ = ReportLaterAsync(entity, ReportWindow - Time.GetElapsedTime(known.Last, now), _stop?.Token ?? CancellationToken.None);
        }
    }
    private async Task ReportLaterAsync(string entity, TimeSpan wait, CancellationToken stop)
    {
        try { await Task.Delay(wait > TimeSpan.Zero ? wait : TimeSpan.Zero, Time, stop).ConfigureAwait(false); } catch (OperationCanceledException) { return; }
        lock (_reported)
        {
            if (!_reported.TryGetValue(entity, out var known) || known.Pending == 0) return;
            _reported[entity] = (Time.GetTimestamp(), 0, known.Name, known.State);
            notifications.Add("ha:" + entity + ":" + Time.GetUtcNow().ToString("O"), "Home Assistant", known.Name, $"{known.State} ({known.Pending} weitere Änderungen)");
        }
    }

    private static JsonObject Control(string entity, string state, string name, JsonObject attributes) => new()
    {
        ["id"] = entity, ["domain"] = entity.Split('.')[0], ["state"] = state, ["name"] = Clip(name, 80), ["attributes"] = attributes,
    };
    private static double? Number(JsonNode? node) => node is JsonValue v && v.TryGetValue<double>(out var d) && double.IsFinite(d) ? d : null;
    [GeneratedRegex("^[a-z0-9_]+\\.[a-z0-9_]+$")] private static partial Regex EntityPattern();

    private static bool ValidTag(string tag) => TagPattern().IsMatch(tag);
    [GeneratedRegex("^[A-Za-z0-9_.-]{1,64}$")] private static partial Regex TagPattern();
    private static string Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";
    private static string Clip(string text, int length) => text.Length <= length ? text : text[..length];
    /// <summary>The first two messages of a connection (own event, current states).</summary>
    internal const int OwnEventId = 1, StatesId = 2;
    /// <summary>Sends a message with the next id. The id is taken while holding the send lock, so ids leave in increasing
    /// order on the connection (Home Assistant refuses a smaller or repeated id with "id_reuse"); the counter starts above
    /// the fixed ids of the connection start and never goes back.</summary>
    private async Task<int> SendNumberedAsync(ClientWebSocket socket, Func<int, object> message, CancellationToken token)
    {
        await _send.WaitAsync(token);
        try
        {
            var id = Interlocked.Increment(ref _nextId);
            await SendAsync(socket, message(id), token);
            return id;
        }
        finally { _send.Release(); }
    }
    private static Task SendAsync(ClientWebSocket socket, object data, CancellationToken token) => socket.SendAsync(new ArraySegment<byte>(JsonSerializer.SerializeToUtf8Bytes(data)), WebSocketMessageType.Text, true, token);
    private static async Task<JsonNode> ReceiveAsync(ClientWebSocket socket, CancellationToken token)
    {
        using var buffer = new MemoryStream(); var bytes = new byte[8192]; WebSocketReceiveResult result;
        do { result = await socket.ReceiveAsync(bytes, token); if (result.MessageType == WebSocketMessageType.Close) throw new IOException("Home Assistant hat die Verbindung geschlossen."); buffer.Write(bytes, 0, result.Count); if (buffer.Length > MaxMessage) throw new MessageTooLargeException(); } while (!result.EndOfMessage);
        return JsonNode.Parse(buffer.ToArray()) ?? throw new InvalidDataException("Leere Home-Assistant-Nachricht.");
    }
    /// <summary>Largest single message (the full state list of a big installation can be several megabytes).</summary>
    internal const int MaxMessage = 48_000_000;
    /// <summary>Wait after a message larger than <see cref="MaxMessage"/> before the next attempt.</summary>
    internal static readonly TimeSpan TooLargeWait = TimeSpan.FromMinutes(5);
    internal sealed class MessageTooLargeException() : IOException("Home-Assistant-Nachricht ist zu groß.");
    public void Dispose() { _stop?.Cancel(); _stop?.Dispose(); _client?.Dispose(); }
}
