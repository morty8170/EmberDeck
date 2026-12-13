using EmberDeck.Services;

namespace EmberDeck;

// State to the interface: the full snapshot, then deltas of changed keys, and pushed patches (StatePublisher).
public partial class MainWindow
{
    private readonly PollCarry _carry = new();
    private long _haVersion, _agentVersion, _discordVersion;
    /// <summary>Pushes changed top-level keys right away ("patch", see <see cref="StatePublisher.Patch"/>); nothing once
    /// the window is closed.</summary>
    private void Patch(JsonObject patch)
    {
        if (_closed) return;
        _publisher.Patch(patch);
    }

    /// <summary>What the publisher sends to the interface goes, projected per device, to the connected phones and
    /// tablets as well: after an update the full new state (each device gets its own snapshot or delta), a push as it is.
    /// Other events reach a device only through RemoteHub.PublishEvent and its allowlist.</summary>
    private void FanOut(string name, object? data)
    {
        if (name == "patch" && data is JsonObject patch) _remoteHub.PublishPatch(patch);
        else if (name is "snapshot" or "delta") _remoteHub.PublishState(_publisher.Snapshot);
    }
}
