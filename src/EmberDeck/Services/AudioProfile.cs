namespace EmberDeck.Services;

/// <summary>
/// Applies a saved audio profile (the profiles live in the UI profile, settings.audioProfiles) with the existing
/// primitives, in a fixed order: output device, microphone, device volumes, then app volumes. A device is found by its
/// Windows id and, when the id changed (a new driver), by its exact name if only one device has it. Devices that are not
/// there and apps that are not playing are skipped and reported, as are steps Windows refused; one failing step does not
/// stop the others. Changing the default device uses the same undocumented Windows interface as the device buttons.
/// </summary>
internal static class AudioProfile
{
    internal const int MaxDevices = 16;
    internal const int MaxApps = 32;

    /// <summary>What happened: steps done, devices not found, apps without an audio session, steps Windows refused.</summary>
    internal sealed record Result(int Applied, List<string> Missing, List<string> Idle, List<string> Failed);

    /// <summary>Checks the request (sizes, names, volumes between 0 and 1) before anything is changed.</summary>
    internal static void Validate(JsonNode? profile)
    {
        static bool Text(JsonNode? n, int max, bool required = true) => n == null ? !required : n is JsonValue v && v.TryGetValue<string>(out var s) && s.Length > 0 && s.Length <= max;
        static bool Level(JsonNode? n) => n == null || (n is JsonValue v && v.TryGetValue<double>(out var x) && double.IsFinite(x) && x >= 0 && x <= 1);
        static bool Flag(JsonNode? n) => n == null || (n is JsonValue v && v.TryGetValue<bool>(out _));
        static bool Device(JsonNode? d) => d is JsonObject && Text(d["id"], 300) && Text(d["name"], 200);
        var ok = profile is JsonObject && Text(profile["name"], 60)
            && (profile["output"] == null || Device(profile["output"])) && (profile["input"] == null || Device(profile["input"]))
            && (profile["devices"] == null || (profile["devices"] is JsonArray devices && devices.Count <= MaxDevices && devices.All(d => Device(d)
                && d!["flow"] is JsonValue f && f.TryGetValue<string>(out var flow) && flow is "Render" or "Capture" && Level(d["volume"]) && Flag(d["mute"]))))
            && (profile["apps"] == null || (profile["apps"] is JsonArray apps && apps.Count <= MaxApps && apps.All(a => a is JsonObject && Text(a["name"], 100) && Level(a["volume"]) && Flag(a["mute"]))));
        if (!ok) throw new InvalidDataException("Ungültiges Audioprofil.");
    }

    /// <summary>Applies <paramref name="profile"/> to the audio state that <paramref name="read"/> returns (devices and
    /// sessions as in the snapshot); <paramref name="setDefault"/> and <paramref name="set"/> are AudioService.SetDefault
    /// and AudioService.Set (fakes in the tests).</summary>
    internal static Result Apply(JsonNode profile, Func<JsonNode> read, Action<string> setDefault, Action<JsonNode> set)
    {
        Validate(profile);
        var missing = new List<string>(); var idle = new List<string>(); var failed = new List<string>();
        var applied = 0;
        var state = read();
        void Step(string name, Action action)
        {
            try { action(); applied++; }
            catch (Exception ex) when (ex is InvalidOperationException or ArgumentException or System.Runtime.InteropServices.COMException or UnauthorizedAccessException)
            {
                Log.Error("audio-profile", ex);
                failed.Add(name);
            }
        }
        foreach (var (key, flow) in new[] { ("output", "Render"), ("input", "Capture") })
        {
            if (profile[key] is not JsonObject wanted) continue;
            var name = Str(wanted["name"])!;
            if (Find(state, flow, Str(wanted["id"]), name) is not { } device) { missing.Add(name); continue; }
            // Already the default for everything the snapshot shows (for microphones also the call role): nothing to do.
            if (device["active"]?.GetValue<bool>() == true && (flow == "Render" || device["communications"]?.GetValue<bool>() == true)) { applied++; continue; }
            Step(name, () => setDefault(Str(device["id"])!));
            state = read();
        }
        foreach (var wanted in profile["devices"]?.AsArray() ?? [])
        {
            var name = Str(wanted!["name"])!;
            if (Find(state, Str(wanted["flow"])!, Str(wanted["id"]), name) is not { } device) { missing.Add(name); continue; }
            var change = Change(wanted);
            if (change.Count == 0) continue;
            change["deviceId"] = Str(device["id"]);
            Step(name, () => set(change));
        }
        foreach (var wanted in profile["apps"]?.AsArray() ?? [])
        {
            var name = Str(wanted!["name"])!;
            // Not EmberDeck's own sounds: they play in a web view like those of other programs, and that name may be saved.
            var sessions = (state["sessions"]?.AsArray() ?? []).Where(s => string.Equals(Str(s?["name"])?.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase)
                && !string.Equals(Str(s?["owner"]), DeckScope.ProcessName, StringComparison.OrdinalIgnoreCase)).ToList();
            if (sessions.Count == 0) { idle.Add(name); continue; }
            var change = Change(wanted);
            if (change.Count == 0) continue;
            // Discord and browsers have several sessions: all of them, like the mixer.
            Step(name, () =>
            {
                foreach (var session in sessions)
                {
                    var one = change.DeepClone();
                    one["deviceId"] = Str(session!["deviceId"]); one["sessionId"] = Str(session["id"]);
                    set(one);
                }
            });
        }
        return new Result(applied, missing, idle, failed);
    }

    /// <summary>The saved audio profile with this id in the dashboard profile (settings.audioProfiles), as a copy, or
    /// null: the chain step "Audioprofil" of a shortcut names its profile only by the id.</summary>
    internal static JsonNode? Saved(JsonNode? dashboard, string id) =>
        (dashboard?["settings"]?["audioProfiles"] as JsonArray)?.FirstOrDefault(p => p is JsonObject && Str(p["id"]) == id)?.DeepClone();

    /// <summary>The active device of <paramref name="flow"/> with this id, else the only one with exactly this name.</summary>
    internal static JsonNode? Find(JsonNode state, string flow, string? id, string name)
    {
        var devices = (state["devices"]?.AsArray() ?? []).Where(d => Str(d?["flow"]) == flow).ToList();
        if (devices.FirstOrDefault(d => id != null && Str(d!["id"]) == id) is { } byId) return byId;
        var byName = devices.Where(d => string.Equals(Str(d!["name"]), name, StringComparison.OrdinalIgnoreCase)).ToList();
        return byName.Count == 1 ? byName[0] : null;
    }

    private static JsonObject Change(JsonNode wanted)
    {
        var change = new JsonObject();
        if (wanted["volume"] is JsonValue v && v.TryGetValue<double>(out var volume)) change["volume"] = (float)volume;
        if (wanted["mute"] is JsonValue m && m.TryGetValue<bool>(out var mute)) change["mute"] = mute;
        return change;
    }
    private static string? Str(JsonNode? node) => node is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
}
