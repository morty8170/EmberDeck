using EmberDeck.Services.Remote;
using Grant = EmberDeck.Services.Remote.RemoteCommandTable.Grant;

namespace EmberDeck.Tests;

/// <summary>Every shortcut kind, custom widgets and the Discord buttons on the phone (RemoteCommands.Launch.cs, lane L8b of
/// the Android app plan).</summary>
public sealed class RemoteCommandsLaunchTests
{
    [Fact]
    public void The_launch_part_is_pinned_with_tier_data_area_and_right()
    {
        // Every command this part adds is pinned here (lane L8b adds each one); nothing yet.
        var expected = new Dictionary<string, (RemoteTier Tier, RemoteScopes Scopes, Grant Grant)>(StringComparer.Ordinal);
        Assert.Equal(expected.Keys.Order(StringComparer.Ordinal), RemoteCommandTable.LaunchNames.Order(StringComparer.Ordinal));
        Assert.All(expected, entry => Assert.Equal(entry.Value,
            (RemoteCommandTable.TierOf(entry.Key), RemoteCommandTable.ScopesOf(entry.Key), RemoteCommandTable.GrantOf(entry.Key))));
        Assert.Empty(RemoteCommandTable.LaunchNames);
    }
}
