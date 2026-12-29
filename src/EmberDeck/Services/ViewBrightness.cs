namespace EmberDeck.Services;

/// <summary>Panel brightness per view (DDC/CI) with the way back. A view with its own brightness (for example Standby
/// at 40 %) first remembers the brightness the monitor has, then sets its value; a view without one ("Wie vorher") gives
/// the remembered brightness back. Before that the monitor is asked: when it no longer shows what EmberDeck set, someone
/// changed it meanwhile (monitor buttons, another tool, the settings slider) and that value stays. The remembered
/// brightness also waits on disk until it is given back, so a quit, a crash or a power cut in Standby does not leave the
/// panel dark: the next view change, the quit or the next start gives it back. One step at a time, off the caller's
/// thread (DDC/CI answers slowly).</summary>
public sealed class ViewBrightness
{
    /// <summary>The monitor's own brightness from before the first view with its own value, and the value EmberDeck set
    /// last (both 0-100).</summary>
    internal sealed record Held(uint Own, uint Set);

    /// <summary>At most this many monitors are remembered (more in the file are ignored).</summary>
    private const int MaxMonitors = 16;
    private readonly Func<string, uint?> _read;
    private readonly Func<string, uint, uint?> _set;
    private readonly string _file;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly Dictionary<string, Held> _held;
    private readonly TimeSpan[] _retries;
    private readonly TimeProvider _time;
    // Counts view changes: asking again later only goes on while no newer one came.
    private int _change;

    /// <summary>Pauses before asking again when a monitor did not answer while its brightness was to come back (still
    /// waking up after the PC's sleep, plugged in again).</summary>
    internal static readonly TimeSpan[] DefaultRetries = [TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(15), TimeSpan.FromSeconds(40)];

    /// <param name="read">The monitor's brightness (0-100), or null when it does not answer. Throws
    /// <see cref="InvalidOperationException"/> when the monitor is not connected.</param>
    /// <param name="set">Sets the brightness; null when the monitor does not answer, an exception when it refuses.</param>
    /// <param name="file">Where the remembered brightness waits (deleted when nothing is remembered).</param>
    /// <param name="retries">Pauses before asking again (<see cref="DefaultRetries"/>).</param>
    /// <param name="time">The timers of these pauses (tests bring their own).</param>
    public ViewBrightness(Func<string, uint?> read, Func<string, uint, uint?> set, string file, IReadOnlyList<TimeSpan>? retries = null, TimeProvider? time = null)
    {
        _read = read; _set = set; _file = file; _retries = [.. retries ?? DefaultRetries]; _time = time ?? TimeProvider.System;
        _held = Load(file);
    }

    /// <summary>The real monitors (MonitorService), remembered in the data folder (created only when something is saved).</summary>
    public static ViewBrightness ForMonitors() =>
        new(id => MonitorService.Brightness(id), (id, value) => MonitorService.Brightness(id, value), Path.Combine(AppPaths.Root, "view-brightness.json"));

    /// <summary>A copy of what is remembered now (tests).</summary>
    internal IReadOnlyDictionary<string, Held> Remembered { get { lock (_held) return new Dictionary<string, Held>(_held); } }

    /// <summary>The view on the dashboard monitor <paramref name="id"/> changed: <paramref name="value"/> is the view's own
    /// brightness (0-100), null for a view without one. A monitor remembered under another id (the deck moved to another
    /// screen) gets its brightness back first. Returns the brightness set, or null when nothing was set. A monitor that
    /// did not answer when its brightness was to come back is asked again a few times, unless the view changes again.</summary>
    public async Task<uint?> ApplyAsync(string id, uint? value)
    {
        var change = Interlocked.Increment(ref _change);
        Report.Breadcrumbs.Add("display", "view-brightness", value?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "before");
        var result = await Serial(() => Apply(id, value)).ConfigureAwait(false);
        if (value == null && Waiting()) RetryLaterAsync(change).Forget("view-brightness");
        return result;
    }

    private async Task RetryLaterAsync(int change)
    {
        foreach (var pause in _retries)
        {
            await Task.Delay(pause, _time).ConfigureAwait(false);
            if (Volatile.Read(ref _change) != change) return;
            await Serial<uint?>(() =>
            {
                if (Volatile.Read(ref _change) == change) foreach (var id in Ids()) Restore(id);
                return null;
            }).ConfigureAwait(false);
            if (!Waiting()) return;
        }
    }

    private bool Waiting() { lock (_held) return _held.Count > 0; }

    /// <summary>The user chose a brightness by hand (settings slider): that value wins, nothing is given back later.</summary>
    public Task ForgetAsync(string id) => Serial<uint?>(() =>
    {
        lock (_held) if (!_held.Remove(id)) return null;
        Save();
        return null;
    });

    /// <summary>Gives every remembered brightness back (EmberDeck quits). A monitor that does not answer stays
    /// remembered for the next start.</summary>
    public Task RestoreAllAsync() => Serial<uint?>(() =>
    {
        foreach (var id in Ids()) Restore(id);
        return null;
    });

    private async Task<T> Serial<T>(Func<T> work)
    {
        await _gate.WaitAsync().ConfigureAwait(false);
        try { return await Task.Run(work).ConfigureAwait(false); }
        finally { _gate.Release(); }
    }

    private string[] Ids() { lock (_held) return [.. _held.Keys]; }

    private uint? Apply(string id, uint? value)
    {
        foreach (var other in Ids().Where(other => other != id)) Restore(other);
        if (value is not { } wanted) { Restore(id); return null; }
        wanted = Math.Min(wanted, 100);
        Held? before;
        lock (_held) before = _held.GetValueOrDefault(id);
        var current = _read(id);
        // First view with its own brightness: the monitor's value is the one to give back. Changed by someone since
        // EmberDeck's last value: that is the new one to give back. The monitor did not answer: keep what is known.
        var held = current is { } now
            ? before == null || !Near(now, before.Set) ? new Held(now, wanted) : before with { Set = wanted }
            : before == null ? null : before with { Set = wanted };
        // Written before the change, so a crash right after it still knows the way back.
        if (held != null) Remember(id, held);
        uint? result;
        try { result = _set(id, wanted); }
        catch { Remember(id, before); throw; }
        if (result == null) Remember(id, before); // nothing changed on the monitor
        return result;
    }

    /// <summary>Gives the remembered brightness back when the monitor still shows EmberDeck's value; forgets it either
    /// way once the monitor answered. A monitor that is not connected or does not answer stays remembered.</summary>
    private void Restore(string id)
    {
        Held? held;
        lock (_held) held = _held.GetValueOrDefault(id);
        if (held == null) return;
        try
        {
            if (_read(id) is not { } now) return;
            if (Near(now, held.Set) && !Near(now, held.Own)) _set(id, held.Own);
        }
        catch (InvalidOperationException ex) { Log.Warn("view-brightness", ex); return; }
        Remember(id, null);
    }

    /// <summary>Within one step: the percentage EmberDeck sets and the one the monitor reports back can differ by one
    /// (rounding over the monitor's own range).</summary>
    internal static bool Near(uint a, uint b) => Math.Abs((long)a - b) <= 1;

    private void Remember(string id, Held? held)
    {
        lock (_held)
        {
            if (held == null) { if (!_held.Remove(id)) return; }
            else if (_held.GetValueOrDefault(id) == held) return;
            else _held[id] = held;
        }
        Save();
    }

    private void Save()
    {
        try
        {
            JsonObject data;
            lock (_held)
            {
                data = [];
                foreach (var (id, held) in _held) data[id] = new JsonObject { ["own"] = held.Own, ["set"] = held.Set };
            }
            if (data.Count == 0) { if (File.Exists(_file)) File.Delete(_file); }
            else AtomicFile.WriteAllText(_file, data.ToJsonString());
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("view-brightness-file", ex); }
    }

    /// <summary>What a previous run left: monitor id → own and set brightness (0-100). Anything else is skipped.</summary>
    internal static Dictionary<string, Held> Load(string file)
    {
        var result = new Dictionary<string, Held>();
        try
        {
            if (AtomicFile.TryReadJson(file, "view-brightness") is not { } data) return result;
            foreach (var (id, node) in data)
            {
                if (result.Count >= MaxMonitors) break;
                if (id.Length is 0 or > 512 || node is not JsonObject entry) continue;
                if (Percent(entry["own"]) is { } own && Percent(entry["set"]) is { } set) result[id] = new Held(own, set);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("view-brightness-file", ex); }
        return result;
    }

    private static uint? Percent(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue<uint>(out var percent) && percent <= 100 ? percent : null;
}
