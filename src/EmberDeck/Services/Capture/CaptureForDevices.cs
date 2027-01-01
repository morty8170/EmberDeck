namespace EmberDeck.Services.Capture;

/// <summary>What a phone or tablet learns of captures: how the keys of its own card stand and whether a tap worked. No picture, name,
/// folder or id of a screen, and nothing about what else is captured at the PC.</summary>
internal static class CaptureForDevices
{
    /// <summary>A device waits no longer than this for its answer; the PC goes on.</summary>
    public static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);

    /// <summary>The keys a device can tap: whole screens and the last seconds. An area is chosen at the PC.</summary>
    public static IReadOnlyList<string> Keys(JsonNode? config) => [.. CaptureNeeds.Keys(config).Where(key => key != CaptureService.AreaKey)];

    /// <summary>"capture.read": <c>{ now, screens: { "&lt;key&gt;": { place, number } or { missing } }, shots, clips, replay, locked }</c>, the
    /// screens in the order they stand in.</summary>
    /// <param name="state"><see cref="CaptureService.State"/>.</param>
    /// <param name="games">The device may know which game runs. Without it "waiting for a game" is only a pause.</param>
    public static JsonObject Read(JsonObject state, IEnumerable<string> keys, bool games, bool locked, long now)
    {
        var connected = state["screens"]!.AsArray().OfType<JsonObject>().ToList();
        var screens = new JsonObject();
        foreach (var (key, screen) in keys.Where(key => key.StartsWith("screen:", StringComparison.Ordinal))
                     .Select(key => (key, connected.Find(s => key == "screen:main" ? (bool)s["main"]! : "screen:" + (string?)s["key"] == key))).OrderBy(k => k.Item2 == null ? connected.Count : connected.IndexOf(k.Item2)))
            screens[key] = screen == null ? new JsonObject { ["missing"] = true } : new JsonObject { ["place"] = screen["place"]!.DeepClone(), ["number"] = screen["number"]!.DeepClone() };

        var kept = state["replay"]!;
        var (word, reason) = ((string)kept["state"]!, (string?)kept["reason"]);
        // "Starting" where they are on and nothing runs yet. On without anything that needs them, as before the first tap on the key of the
        // Gaming page (CaptureService.PhoneKey), nothing ever starts: there they are off, and a tap leads to the switch.
        var stands = (string)kept["mode"]! == "off" || reason == "crashed" || (int)kept["holds"]! == 0 ? "off" : word == "off" ? "starting" : word == "waiting" && !games ? "paused" : word;
        var replay = new JsonObject { ["state"] = stands, ["holds"] = kept["holds"]!.DeepClone() };
        if (reason is "battery" or "noScreen" or "crashed") replay["reason"] = reason;
        // Whether a device may switch them on again, or only ask at the PC.
        if (stands == "off") replay["asked"] = kept["asked"]!.DeepClone();
        if (stands is "running" or "held")
            foreach (var field in new[] { "since", "held", "place", "number" }) if (kept[field] is { } value) replay[field] = value.DeepClone();
        return new JsonObject { ["now"] = now, ["screens"] = screens, ["shots"] = state["shots"]!.DeepClone(), ["clips"] = state["clips"]!.DeepClone(), ["replay"] = replay, ["locked"] = locked };
    }

    /// <summary>Takes what the key says, for a device. <c>{ ok: true, seconds? }</c> once the file exists, else <c>{ ok: false, error }</c>:
    /// "tooFast", "notReady", "slow" (it goes on at the PC), "unsaved" (it waits there) or "failed".</summary>
    public static async Task<JsonObject> TakeAsync(CaptureService service, string key, TimeProvider clock)
    {
        var task = key.StartsWith("clip:", StringComparison.Ordinal) ? service.ClipAsync(int.Parse(key.AsSpan(5), System.Globalization.CultureInfo.InvariantCulture), CaptureOrigin.Device) : service.ShotAsync(key, CaptureOrigin.Device);
        CaptureResult result;
        try { result = await task.WaitAsync(Patience, clock).ConfigureAwait(false); }
        catch (TimeoutException) { return No("slow"); }
        if (result.Error is not { } error)
        {
            var saved = Yes();
            if (result.Seconds is { } seconds) saved["seconds"] = seconds;
            return saved;
        }
        return No(error switch { CaptureError.TooFast => "tooFast", CaptureError.NotReady => "notReady", CaptureError.Full or CaptureError.Gone or CaptureError.Refused => "unsaved", _ => "failed" });
    }
    /// <summary>Switches the last seconds off, or on again as the person at the PC had them (<see cref="CaptureService.Resume"/>). "never": the
    /// yes to that can only be given at the PC. Off ends the keeping only: what waits to be saved is not a device's to throw away.</summary>
    /// <param name="unkept">They are off, but that could not be written.</param>
    public static JsonObject Switch(CaptureService service, bool on, Action? unkept = null)
    {
        if (on) return service.Resume() ? Yes() : No("never");
        if (!service.SetMode(CaptureMode.Off, byDevice: true)) unkept?.Invoke();
        return Yes();
    }
    internal static JsonObject Yes() => new() { ["ok"] = true };
    internal static JsonObject No(string error) => new() { ["ok"] = false, ["error"] = error };
}

/// <summary>How much one device may capture: one a second, and so many an hour, so that a phone in the wrong hands or a page that runs
/// wild fills no drive. For what a card, a tile or a button of the device starts, together. In memory only. Any thread.</summary>
internal sealed class CaptureAllowance(Func<DateTimeOffset> now)
{
    public const int ShotsPerHour = 120, ClipsPerHour = 30;
    private static readonly TimeSpan Apart = TimeSpan.FromSeconds(1), Hour = TimeSpan.FromHours(1);
    private sealed class Used { public DateTimeOffset Last = DateTimeOffset.MinValue; public readonly List<DateTimeOffset> Shots = [], Clips = []; }
    private readonly Dictionary<string, Used> _devices = new(StringComparer.Ordinal);

    /// <summary>Null: it may, and this counts. Else "tooFast" or "often".</summary>
    /// <param name="shots">How many screenshots it is about to take, and how many clips.</param>
    public string? Take(string device, int shots, int clips)
    {
        lock (_devices)
        {
            var at = now();
            foreach (var idle in _devices.Where(d => d.Value.Last < at - Hour).Select(d => d.Key).ToList()) _devices.Remove(idle);
            if (!_devices.TryGetValue(device, out var used)) _devices[device] = used = new Used();
            // A clock that was set back must not lock a device out for hours.
            if (used.Last <= at && at - used.Last < Apart) return "tooFast";
            foreach (var list in new[] { used.Shots, used.Clips }) list.RemoveAll(t => t <= at - Hour || t > at);
            if (used.Shots.Count + shots > ShotsPerHour || used.Clips.Count + clips > ClipsPerHour) { used.Last = at; return "often"; }
            used.Last = at;
            used.Shots.AddRange(Enumerable.Repeat(at, shots)); used.Clips.AddRange(Enumerable.Repeat(at, clips));
            return null;
        }
    }

    /// <summary>Nothing came of the last one: it does not count.</summary>
    public void GiveBack(string device, bool clip)
    {
        lock (_devices) if (_devices.TryGetValue(device, out var used) && (clip ? used.Clips : used.Shots) is { Count: > 0 } list) list.RemoveAt(list.Count - 1);
    }
}
