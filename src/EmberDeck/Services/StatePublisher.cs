namespace EmberDeck.Services;

/// <summary>
/// The state the interface sees, and what goes out for it: the first update as a full "snapshot", every later update as a
/// "delta" with only the changed top-level keys (removed keys as null), and pushes in between as a "patch". No WPF: the
/// host passes the sending as a callback (event name, data), so the protocol can be tested without a window. Not
/// thread-safe; the host calls it on its UI thread only.
/// </summary>
public sealed class StatePublisher(Action<string, object?> send)
{
    // The full state is ~200 KB and mostly unchanged (Discord avatars, Home Assistant entities, agent sessions).
    // After the first full "snapshot" only changed top-level keys go out as "delta"; removed keys as null.
    private readonly Dictionary<string, string> _sent = [];
    private bool _fullSent;
    /// <summary>Counts pushes; per key the push that last changed it. An update only keeps keys pushed before it began.</summary>
    private long _generation;
    private readonly Dictionary<string, long> _patchedAt = [];

    /// <summary>The newest state: the last update with every push since. "init" hands it to the interface, the update
    /// reads last values from it.</summary>
    public JsonObject Snapshot { get; private set; } = new JsonObject();

    /// <summary>The push count; an update notes it when it starts and passes it to <see cref="Publish"/>.</summary>
    public long Generation => _generation;

    /// <summary>The first full "snapshot" went out (until <see cref="ResendFull"/>).</summary>
    public bool FullSent => _fullSent;

    /// <summary>The next update goes out as a full "snapshot" again (the page was loaded anew and asks for everything).</summary>
    public void ResendFull() => _fullSent = false;

    /// <summary>A finished update becomes the new state and goes out.</summary>
    /// <param name="state">What the update read.</param>
    /// <param name="since">The push count when the update began (<see cref="Generation"/>).</param>
    /// <param name="carried">Parts the update did not build again (PollCarry): taken over from the last state as they are.</param>
    public void Publish(JsonObject state, long since, IEnumerable<string> carried)
    {
        // A push (media, audio, Discord, Home Assistant) that arrived while this update was reading is newer than
        // what the update read: keep it instead of sending the older value back.
        KeepNewerPatches(state, Snapshot, _patchedAt, since);
        var unchanged = PollCarry.Carry(state, Snapshot, carried);
        Snapshot = state; EmitState(state, unchanged);
    }

    internal static void KeepNewerPatches(JsonObject state, JsonNode snapshot, IReadOnlyDictionary<string, long> patchedAt, long since)
    {
        if (snapshot is not JsonObject known) return;
        foreach (var (key, at) in patchedAt)
            if (at > since && known.ContainsKey(key)) state[key] = known[key]?.DeepClone();
    }

    /// <param name="unchanged">Parts kept from the last update unchanged (PollCarry): not serialised again to compare.</param>
    private void EmitState(JsonObject state, IReadOnlySet<string> unchanged)
    {
        if (!_fullSent)
        {
            foreach (var (key, value) in state) _sent[key] = value?.ToJsonString() ?? "null";
            _fullSent = true; send("snapshot", state); return;
        }
        send("delta", PollCarry.Delta(state, _sent, unchanged));
    }

    /// <summary>Pushes changed top-level keys right away ("patch") and records them as sent, so the next 2-second update
    /// does not send the same values a second time (until 0.23 every media push was repeated by the next poll). Keys
    /// whose value did not change are left out; when nothing changed, nothing is sent.</summary>
    public void Patch(JsonObject patch)
    {
        var changed = new JsonObject();
        _generation++;
        foreach (var key in patch.Select(p => p.Key).ToList())
        {
            var value = patch[key];
            patch.Remove(key);
            _patchedAt[key] = _generation;
            Snapshot[key] = value?.DeepClone();
            if (_fullSent)
            {
                var json = value?.ToJsonString() ?? "null";
                if (_sent.TryGetValue(key, out var old) && old == json) continue;
                _sent[key] = json;
            }
            changed[key] = value;
        }
        if (changed.Count > 0) send("patch", changed);
    }
}
