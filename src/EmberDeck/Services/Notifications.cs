namespace EmberDeck.Services;

public record DeckNotification(string Id, string Source, string Title, string Message, string Priority, DateTimeOffset Time, bool Read = false);
public sealed class NotificationCenter
{
    private readonly object _gate = new();
    private readonly List<DeckNotification> _items;
    private readonly string _path;
    private readonly HashSet<string> _above = [];
    // Ids the user deleted: an event that is reported again (reconnect, resumed session) must not bring
    // a deleted notification back. Kept on disk, the newest 1000.
    private readonly List<string> _deleted;
    private readonly HashSet<string> _deletedSet;
    private readonly string _deletedPath;
    private const int DeletedLimit = 1000;
    // Entries that went by themselves (Expire), and when: the same event reported again must not bring them straight back.
    // Only in memory and for a while; the list above stays for what the user deleted.
    private readonly Dictionary<string, DateTimeOffset> _expired = [];
    internal static readonly TimeSpan ExpiredFor = TimeSpan.FromMinutes(30);
    private readonly Func<DateTimeOffset> _now;
    public event Action? Changed;
    /// <param name="now">The clock (tests).</param>
    public NotificationCenter(string? directory = null, Func<DateTimeOffset>? now = null)
    {
        _now = now ?? (() => DateTimeOffset.UtcNow);
        _path = directory == null ? AppPaths.FilePath("notifications.json") : Path.Combine(directory, "notifications.json");
        _deletedPath = Path.Combine(Path.GetDirectoryName(_path)!, "notifications-deleted.json");
        Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
        try { _items = JsonSerializer.Deserialize<List<DeckNotification>>(File.ReadAllText(_path), JsonOptions.Default) ?? []; }
        catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException) { _items = []; }
        try { _deleted = File.Exists(_deletedPath) ? JsonSerializer.Deserialize<List<string>>(File.ReadAllText(_deletedPath)) ?? [] : []; }
        catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException) { _deleted = []; }
        _deletedSet = [.. _deleted];
    }
    /// <param name="instead">Entries this one takes the place of, in the same step (one write, one update).</param>
    public void Add(string id, string source, string title, string message, string priority = "normal", Func<DeckNotification, bool>? instead = null)
    {
        lock (_gate)
        {
            if (_deletedSet.Contains(id) || (_expired.TryGetValue(id, out var at) && Recent(at)) || _items.Any(x => x.Id == id)) return;
            if (instead != null) Drop(instead);
            _items.Insert(0, new(id, source, title, message, priority, _now()));
            if (_items.Count > 200) _items.RemoveRange(200, _items.Count - 200);
            SaveQuietly();
        }
        Changed?.Invoke();
    }
    public DeckNotification[] Read() { lock (_gate) return _items.ToArray(); }

    /// <summary>Takes away entries whose occasion has passed (AgentNotices): one write and one update for all of them,
    /// neither without a match. They do not count as deleted by the user.</summary>
    public void Expire(Func<DeckNotification, bool> over)
    {
        lock (_gate) { if (!Drop(over)) return; SaveQuietly(); }
        Changed?.Invoke();
    }
    private bool Drop(Func<DeckNotification, bool> match)
    {
        var gone = _items.Where(match).ToArray();
        if (gone.Length == 0) return false;
        foreach (var id in _expired.Where(entry => !Recent(entry.Value)).Select(entry => entry.Key).ToArray()) _expired.Remove(id);
        foreach (var item in gone) { _items.Remove(item); _expired[item.Id] = _now(); }
        return true;
    }
    private bool Recent(DateTimeOffset at) => (_now() - at).Duration() < ExpiredFor;

    /// <summary>Source and priority of a notification the interface adds itself (notification.add): a finished timer
    /// ("Timer") and a price alert of the Markets widget ("Kurse") keep their source with normal priority; anything
    /// else counts as "Hardware" with high priority, as before.</summary>
    internal static (string Source, string Priority) FromInterface(string? source) =>
        source is "Timer" or "Kurse" ? (source, "normal") : ("Hardware", "high");

    // One visible entry per tag: older entries with the same prefix are replaced by a fresh one,
    // so an update pops up again instead of stacking duplicates.
    public void Replace(string prefix, string source, string title, string message, string priority)
    {
        lock (_gate)
        {
            _items.RemoveAll(item => item.Id.StartsWith(prefix, StringComparison.Ordinal));
            _items.Insert(0, new(prefix + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), source, title, message, priority, DateTimeOffset.UtcNow));
            if (_items.Count > 200) _items.RemoveRange(200, _items.Count - 200);
            SaveQuietly();
        }
        Changed?.Invoke();
    }

    public bool HasPrefix(string prefix) { lock (_gate) return _items.Any(item => item.Id.StartsWith(prefix, StringComparison.Ordinal)); }

    public void DeletePrefix(string prefix)
    {
        lock (_gate) { if (_items.RemoveAll(item => item.Id.StartsWith(prefix, StringComparison.Ordinal)) == 0) return; SaveQuietly(); }
        Changed?.Invoke();
    }
    // A sensor alarm ends only when the value falls 5 % below the threshold (hysteresis), and one sensor reports at
    // most once per 10 minutes: a value that swings around the threshold must not flood the list (and the disk).
    internal static readonly TimeSpan SensorCooldown = TimeSpan.FromMinutes(10);
    private const double SensorHysteresis = 0.05;
    private readonly Dictionary<string, DateTimeOffset> _lastSensorAlert = [];
    /// <summary>Units the warning threshold of a hardware card applies to.</summary>
    internal static bool ThresholdUnit(string? unit) => unit is "%" or "°C";
    public void CheckSensors(SensorReading[] readings, JsonNode? profile, DateTimeOffset? now = null)
    {
        var at = now ?? DateTimeOffset.UtcNow;
        var alerts = new Dictionary<string, (SensorReading Sensor, double Limit)>();
        // Only the Start pages: the other views are fixed pages, their old layouts stay in the profile without a
        // visible setting and must not warn.
        if (profile?["layouts"] is not JsonObject layouts) return;
        if (layouts["standard"] is JsonArray pages)
        {
            foreach (var page in pages)
            {
                if (page is not JsonObject pageObject || pageObject["widgets"] is not JsonArray widgets) continue;
                foreach (var widget in widgets)
                {
                    if (widget is not JsonObject widgetObject || widgetObject["kind"]?.ToString() != "sensors" || widgetObject["config"] is not JsonObject config || config["warning"] is not JsonValue warning || !warning.TryGetValue<double>(out var limit) || !double.IsFinite(limit)) continue;
                    var ids = config["sensorIds"] is JsonArray selected ? selected.OfType<JsonValue>().Select(n => n.TryGetValue<string>(out var text) ? text : "").ToArray() : [];
                    if (ids.Length == 0)
                    {
                        var graphics = readings.FirstOrDefault(s => s.Id.StartsWith("/gpu-", StringComparison.Ordinal) && !s.Id.StartsWith("/gpu-intel", StringComparison.Ordinal) && s.Kind == "Load" && s.Name == "GPU Core")?.Id ?? "";
                        ids = ["windows/cpu/load", graphics, "windows/ram/load"];
                        if (config["showVram"] is JsonValue shown && shown.TryGetValue<bool>(out var vram) && vram) ids = [.. ids, HistoryMetrics.AdapterOf(graphics) + "/load/vram"];
                    }
                    // Only percent and degrees: a clock (about 4500 MHz) or a fan (about 1200 RPM) is always above a
                    // threshold such as 80 and would raise a high-priority message at once (the card follows the same rule).
                    foreach (var sensor in readings.Where(s => ids.Contains(s.Id, StringComparer.Ordinal) && ThresholdUnit(s.Unit) && s.Value is { } value && double.IsFinite(value)))
                        alerts[sensor.Id + ":" + limit.ToString("R", System.Globalization.CultureInfo.InvariantCulture)] = (sensor, limit);
                }
            }
        }
        var fresh = new List<(SensorReading Sensor, double Limit)>();
        lock (_gate)
        {
            var active = new HashSet<string>();
            foreach (var (key, (sensor, limit)) in alerts)
            {
                var value = sensor.Value!.Value;
                if (value >= limit)
                {
                    active.Add(key);
                    if (_above.Contains(key) || (_lastSensorAlert.TryGetValue(key, out var last) && at - last < SensorCooldown)) continue;
                    _lastSensorAlert[key] = at;
                    fresh.Add((sensor, limit));
                }
                else if (_above.Contains(key) && value >= limit - Math.Abs(limit) * SensorHysteresis) active.Add(key);
            }
            _above.Clear(); _above.UnionWith(active);
        }
        foreach (var (sensor, limit) in fresh)
            Add("hardware:" + Guid.NewGuid().ToString("N"), "Hardware", "Sensorschwelle erreicht", $"{sensor.Name}: {sensor.Value:0.#} {sensor.Unit} · Schwelle {limit:0.#} {sensor.Unit}", "high");
    }
    public void Delete(string? id)
    {
        lock (_gate)
        {
            var previous = _items.ToArray();
            Forget(id == null ? previous.Select(item => item.Id) : [id]);
            if (id == null) _items.Clear();
            else _items.RemoveAll(item => item.Id == id);
            try { Save(); }
            catch { _items.Clear(); _items.AddRange(previous); throw; }
        }
        Changed?.Invoke();
    }
    public void MarkRead()
    {
        lock (_gate)
        {
            if (_items.All(item => item.Read)) return;
            for (var i = 0; i < _items.Count; i++) _items[i] = _items[i] with { Read = true };
            Save();
        }
        Changed?.Invoke();
    }
    private void Forget(IEnumerable<string> ids)
    {
        foreach (var id in ids) if (_deletedSet.Add(id)) _deleted.Add(id);
        if (_deleted.Count > DeletedLimit) { foreach (var old in _deleted.Take(_deleted.Count - DeletedLimit)) _deletedSet.Remove(old); _deleted.RemoveRange(0, _deleted.Count - DeletedLimit); }
        try { AtomicFile.WriteAllText(_deletedPath, JsonSerializer.Serialize(_deleted)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("notifications-deleted", ex); }
    }
    private void Save()
    {
        AtomicFile.WriteAllText(_path, JsonSerializer.Serialize(_items, JsonOptions.Default));
    }
    /// <summary>For notifications that services add (updates, security check, hardware, Discord): a full disk, a locked
    /// file or missing rights must never reach the service. The entry is still shown (Changed) and is only missing
    /// after a restart.</summary>
    private void SaveQuietly()
    {
        try { Save(); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("notifications-save", ex); }
    }
}
