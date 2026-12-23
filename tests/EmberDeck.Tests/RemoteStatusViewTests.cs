using System.Text.Json;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

public sealed class RemoteStatusViewTests
{
    private static RemoteDevice Device(RemoteScopes scopes) => new(
        "d1", "Testgerät", "phone", RemoteTier.Control, scopes, true, "layout-1", new Viewport(390, 844, 3),
        Enumerable.Repeat((byte)0xAB, 32).ToArray(), DateTimeOffset.Parse("2026-01-02T03:04:05Z"), DateTimeOffset.Parse("2026-01-03T03:04:05Z"));

    [Fact]
    public void Unavailable_status_has_the_placeholder_values_and_no_pairing()
    {
        var status = RemoteStatusView.Unavailable(RemoteConfig.Default, [], true);
        Assert.Equal("panel", status.Usage);
        Assert.False(status.Enabled);
        Assert.False(status.Listening);
        Assert.Null(status.Address);
        Assert.Equal(RemoteConfig.DefaultPort, status.Port);
        Assert.Equal("notAvailable", status.Reason);
        Assert.Equal("unknown", status.Firewall);
        Assert.Equal("unknown", status.Category);
        Assert.True(status.Isolated);
        Assert.True(status.StartHidden);
        Assert.Null(status.Pairing);
        Assert.Empty(status.Devices);
    }

    [Fact]
    public void Device_info_names_tier_and_scopes_and_never_carries_the_key()
    {
        var info = RemoteStatusView.Info(Device(RemoteScopes.Default | RemoteScopes.DiscordVoice));
        Assert.Equal("control", info.Tier);
        Assert.Equal(["system", "media", "weather", "games", "homeAssistant", "agents", "discordVoice"], info.Scopes);
        Assert.False(info.Connected);
        Assert.False(info.Secure);
        var json = JsonSerializer.Serialize(RemoteStatusView.Unavailable(RemoteConfig.Default, [Device(RemoteScopes.None)], false), JsonOptions.Default);
        Assert.DoesNotContain("key", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("qqur", json);     // base64 of the key bytes
        Assert.Contains("\"layoutId\":\"layout-1\"", json);
        Assert.Contains("\"viewport\":{\"w\":390,\"h\":844,\"dpr\":3}", json);
        var known = info with { Viewport = new Viewport(412, 915, 2.625) { Platform = "android" } };
        Assert.Contains("\"viewport\":{\"w\":412,\"h\":915,\"dpr\":2.625,\"platform\":\"android\"}", JsonSerializer.Serialize(known, JsonOptions.Default));
        // The grants as commands.ts (RemoteDeviceInfo) names them.
        Assert.Contains("\"haScripts\":true", json);
        Assert.Contains("\"pcActions\":false", json);
        Assert.Contains("\"pcActions\":true", JsonSerializer.Serialize(RemoteStatusView.Info(Device(RemoteScopes.None) with { PcActions = true }), JsonOptions.Default));
    }
}
