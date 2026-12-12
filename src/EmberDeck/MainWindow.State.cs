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
}
