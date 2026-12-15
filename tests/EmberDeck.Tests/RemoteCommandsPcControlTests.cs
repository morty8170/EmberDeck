using EmberDeck.Services.Remote;
using Grant = EmberDeck.Services.Remote.RemoteCommandTable.Grant;

namespace EmberDeck.Tests;

/// <summary>"PC-Steuerung" on the phone (RemoteCommands.PcControl.cs, lane L8a of the Android app plan).</summary>
public sealed class RemoteCommandsPcControlTests
{
    [Fact]
    public void The_pc_control_part_is_pinned_with_tier_data_area_and_right()
    {
        // Every command this part adds is pinned here (lane L8a adds each one); nothing yet.
        var expected = new Dictionary<string, (RemoteTier Tier, RemoteScopes Scopes, Grant Grant)>(StringComparer.Ordinal);
        Assert.Equal(expected.Keys.Order(StringComparer.Ordinal), RemoteCommandTable.PcControlNames.Order(StringComparer.Ordinal));
        Assert.All(expected, entry => Assert.Equal(entry.Value,
            (RemoteCommandTable.TierOf(entry.Key), RemoteCommandTable.ScopesOf(entry.Key), RemoteCommandTable.GrantOf(entry.Key))));
        Assert.Empty(RemoteCommandTable.PcControlNames);
    }
}
