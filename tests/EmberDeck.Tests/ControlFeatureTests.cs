using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Finer controls of the optional integrations: Discord volumes, checked before anything reaches Discord.</summary>
public sealed class ControlFeatureTests
{
    [Fact]
    public void DiscordVolumesBecomeTheDocumentedVoiceCommands()
    {
        var (command, args, key) = DiscordConnection.VoiceSettingRequest(new JsonObject { ["action"] = "inputVolume", ["value"] = 42.4 });
        Assert.Equal("SET_VOICE_SETTINGS", command);
        Assert.Equal("""{"input":{"volume":42}}""", args.ToJsonString());
        Assert.Equal("input", key);

        (command, args, _) = DiscordConnection.VoiceSettingRequest(new JsonObject { ["action"] = "outputVolume", ["value"] = 200 });
        Assert.Equal("""{"output":{"volume":200}}""", args.ToJsonString());

        (command, args, key) = DiscordConnection.VoiceSettingRequest(new JsonObject { ["action"] = "userVolume", ["id"] = "123456789012345678", ["value"] = 150 });
        Assert.Equal("SET_USER_VOICE_SETTINGS", command);
        Assert.Equal("""{"user_id":"123456789012345678","volume":150}""", args.ToJsonString());
        Assert.Equal("volume:123456789012345678", key);

        (command, args, key) = DiscordConnection.VoiceSettingRequest(new JsonObject { ["action"] = "userMute", ["id"] = "42", ["mute"] = true });
        Assert.Equal("""{"user_id":"42","mute":true}""", args.ToJsonString());
        Assert.Equal("mute:42", key);
    }

    [Theory]
    [InlineData("""{"action":"inputVolume","value":101}""")]
    [InlineData("""{"action":"inputVolume","value":-1}""")]
    [InlineData("""{"action":"inputVolume"}""")]
    [InlineData("""{"action":"inputVolume","value":"50"}""")]
    [InlineData("""{"action":"outputVolume","value":201}""")]
    [InlineData("""{"action":"userVolume","id":"abc","value":50}""")]
    [InlineData("""{"action":"userVolume","value":50}""")]
    [InlineData("""{"action":"userMute","id":"42"}""")]
    [InlineData("""{"action":"userMute","id":"42","mute":"yes"}""")]
    public void DiscordVolumesRefuseEmptyOrWrongValues(string json)
    {
        Assert.Throws<InvalidDataException>(() => DiscordConnection.VoiceSettingRequest(JsonNode.Parse(json)!));
    }

    [Fact]
    public void DiscordVolumeActionsAreRecognisedSeparately()
    {
        Assert.True(DiscordConnection.IsVoiceSetting("userVolume"));
        Assert.False(DiscordConnection.IsVoiceSetting("mute"));
        Assert.False(DiscordConnection.IsVoiceSetting(null));
    }

    [Fact]
    public void OnlyTheNewestSliderValuePerKeyIsSent()
    {
        var tickets = new LatestWins();
        var first = tickets.Take("input");
        var other = tickets.Take("volume:42");
        var second = tickets.Take("input");
        Assert.False(tickets.IsNewest("input", first));
        Assert.True(tickets.IsNewest("input", second));
        Assert.True(tickets.IsNewest("volume:42", other));
    }
}
