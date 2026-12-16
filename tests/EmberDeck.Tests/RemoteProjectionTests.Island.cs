using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>"Audio-Insel" of a device layout (lane L10, integration item 18): the device gets its layout's choice
/// ("auto", "on", "off") with the layout, as a plain value only (it is no secret; the phone reads it defensively,
/// deviceLayouts.ts deviceIslandOn).</summary>
public sealed partial class RemoteProjectionTests
{
    [Fact]
    public void Device_layout_island_is_sent_with_the_assigned_layout()
    {
        var profile = Profile(Widget("w1", "discord", "{}"));
        profile["deviceLayouts"] = new JsonArray(
            new JsonObject { ["id"] = "a", ["name"] = "Handy", ["form"] = "phone", ["mode"] = "auto", ["hidden"] = new JsonArray(), ["island"] = "off" },
            new JsonObject { ["id"] = "b", ["name"] = "Tablet", ["form"] = "tablet", ["mode"] = "auto", ["hidden"] = new JsonArray(), ["island"] = new JsonObject { ["x"] = JwtCanary } });
        Assert.Contains("island", (IReadOnlySet<string>)RemoteFieldPolicy.DeviceLayoutKeys);
        var sent = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "a")["deviceLayouts"]![0]!;
        Assert.Equal("off", sent["island"]?.GetValue<string>());
        // Anything but a plain value is left out (the phone then follows the PC's setting, "auto").
        var other = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "b")["deviceLayouts"]![0]!.AsObject();
        Assert.False(other.ContainsKey("island"));
        Assert.DoesNotContain(JwtCanary, other.ToJsonString(), StringComparison.Ordinal);
    }
}
