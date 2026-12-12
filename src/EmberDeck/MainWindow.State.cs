using EmberDeck.Services;

namespace EmberDeck;

// State to the interface: the full snapshot, then deltas of changed keys, and pushed patches.
public partial class MainWindow
{
    // The full state is ~200 KB and mostly unchanged (Discord avatars, Home Assistant entities, agent sessions).
    // After the first full "snapshot" only changed top-level keys go out as "delta"; removed keys as null.
    private readonly Dictionary<string, string> _sent = [];
    private bool _fullSent;
    /// <summary>Counts pushes; per key the push that last changed it. An update only keeps keys pushed before it began.</summary>
    private long _generation;
    private readonly Dictionary<string, long> _patchedAt = [];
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
            _fullSent = true; Emit("snapshot", state); return;
        }
        Emit("delta", PollCarry.Delta(state, _sent, unchanged));
    }
    private readonly PollCarry _carry = new();
    private long _haVersion, _agentVersion, _discordVersion;
    /// <summary>Pushes changed top-level keys right away ("patch") and records them as sent, so the next 2-second update
    /// does not send the same values a second time (until 0.23 every media push was repeated by the next poll). Keys
    /// whose value did not change are left out; when nothing changed, nothing is sent.</summary>
    private void Patch(JsonObject patch)
    {
        if (_closed) return;
        var changed = new JsonObject();
        _generation++;
        foreach (var key in patch.Select(p => p.Key).ToList())
        {
            var value = patch[key];
            patch.Remove(key);
            _patchedAt[key] = _generation;
            _snapshot[key] = value?.DeepClone();
            if (_fullSent)
            {
                var json = value?.ToJsonString() ?? "null";
                if (_sent.TryGetValue(key, out var old) && old == json) continue;
                _sent[key] = json;
            }
            changed[key] = value;
        }
        if (changed.Count > 0) Emit("patch", changed);
    }
}
