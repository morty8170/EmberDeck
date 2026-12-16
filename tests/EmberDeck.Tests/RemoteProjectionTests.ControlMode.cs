using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>"Bedienung" of a device layout (lane L9a, ruling R24): the device gets its layout's choice with the layout,
/// as a plain value only (it is no secret; the phone reads it defensively, controlStyle.ts).</summary>
public sealed partial class RemoteProjectionTests
{
    [Fact]
    public void Device_layout_control_mode_is_sent_with_the_assigned_layout()
    {
        var profile = Profile(Widget("w1", "discord", "{}"));
        profile["deviceLayouts"] = new JsonArray(
            new JsonObject { ["id"] = "a", ["name"] = "Handy", ["form"] = "phone", ["mode"] = "auto", ["hidden"] = new JsonArray(), ["controlMode"] = "direct" },
            new JsonObject { ["id"] = "b", ["name"] = "Tablet", ["form"] = "tablet", ["mode"] = "auto", ["hidden"] = new JsonArray(), ["controlMode"] = new JsonObject { ["x"] = JwtCanary } });
        Assert.Contains("controlMode", (IReadOnlySet<string>)RemoteFieldPolicy.DeviceLayoutKeys);
        var sent = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "a")["deviceLayouts"]![0]!;
        Assert.Equal("direct", sent["controlMode"]?.GetValue<string>());
        // Anything but a plain value is left out (the phone then follows its device, "auto").
        var other = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "b")["deviceLayouts"]![0]!.AsObject();
        Assert.False(other.ContainsKey("controlMode"));
        Assert.DoesNotContain(JwtCanary, other.ToJsonString(), StringComparison.Ordinal);
    }
}
