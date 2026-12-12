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

    // ---- Razer batteries (fake HID, no device is touched) ----
    private sealed class FakeRazer(params RazerHidDevice[] devices) : IRazerHid
    {
        public readonly List<(string Path, byte[] Request)> Sent = [];
        public Func<string, byte[], byte[]?> Answer = (_, _) => null;
        public IReadOnlyList<RazerHidDevice> Devices() => devices;
        public byte[]? Exchange(string path, byte[] request) { Sent.Add((path, request)); return Answer(path, request); }
    }

    private static byte[] RazerAnswer(byte[] request, byte value, byte status = 0x02)
    {
        var answer = (byte[])request.Clone();
        answer[1] = status; answer[10] = value;
        answer[89] = RazerBatteryProvider.Checksum(answer.AsSpan(1));
        return answer;
    }

    [Fact]
    public void RazerRequestsAreTheTwoBatteryQueries()
    {
        var request = RazerBatteryProvider.Request(0x1F, 0x80);
        Assert.Equal(91, request.Length);
        Assert.Equal(new byte[] { 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00, 0x02, 0x07, 0x80 }, request[..9]);
        Assert.Equal((byte)(0x02 ^ 0x07 ^ 0x80), request[89]);
        Assert.Equal((byte)200, RazerBatteryProvider.Value(RazerAnswer(request, 200), 0x1F, 0x80));
        Assert.Null(RazerBatteryProvider.Value(RazerAnswer(request, 200, status: 0x01), 0x1F, 0x80)); // busy
        Assert.Null(RazerBatteryProvider.Value(RazerAnswer(request, 200), 0x3F, 0x80));             // other transaction
        Assert.Null(RazerBatteryProvider.Value(RazerAnswer(request, 200), 0x1F, 0x84));             // other command
        var broken = RazerAnswer(request, 200); broken[89] ^= 0xFF;
        Assert.Null(RazerBatteryProvider.Value(broken, 0x1F, 0x80));
        Assert.Equal(100, RazerBatteryProvider.Percent(255));
        Assert.Equal(50, RazerBatteryProvider.Percent(128));
    }

    [Fact]
    public async Task RazerReadsOnlyAllowlistedMiceAndOnlyQueries()
    {
        var hid = new FakeRazer(new("mouse", 0x00B7), new("unknown", 0x0999));
        hid.Answer = (_, request) => RazerAnswer(request, request[8] == 0x80 ? (byte)191 : (byte)1);
        var provider = new RazerBatteryProvider(hid, TimeSpan.FromSeconds(5), () => DateTimeOffset.UtcNow);
        var unsupported = new List<UnsupportedDevice>();
        var device = Assert.Single(await provider.ReadAsync(unsupported, CancellationToken.None));
        Assert.Equal(("Razer DeathAdder V3 Pro", 75, true, true), (device.Name, device.Level, device.Charging, device.Connected));
        Assert.Empty(unsupported);
        Assert.All(hid.Sent, s => Assert.Equal("mouse", s.Path));
        Assert.All(hid.Sent, s => Assert.True(s.Request[7] == 0x07 && s.Request[8] is 0x80 or 0x84));
    }

    [Fact]
    public async Task RazerNeedsTwoEqualReadingsAndPausesAfterFailures()
    {
        var now = DateTimeOffset.UtcNow;
        var hid = new FakeRazer(new RazerHidDevice("mouse", 0x007B));
        var level = (byte)100;
        hid.Answer = (_, request) => RazerAnswer(request, request[8] == 0x80 ? level++ : (byte)0); // never the same twice
        var provider = new RazerBatteryProvider(hid, TimeSpan.FromSeconds(5), () => now);
        var unsupported = new List<UnsupportedDevice>();
        Assert.Empty(await provider.ReadAsync(unsupported, CancellationToken.None));
        Assert.Equal("Razer Viper Ultimate", Assert.Single(unsupported).Name);

        await provider.ReadAsync([], CancellationToken.None);
        await provider.ReadAsync([], CancellationToken.None); // third failed round: paused
        var asked = hid.Sent.Count;
        await provider.ReadAsync([], CancellationToken.None);
        Assert.Equal(asked, hid.Sent.Count);
        now = now.AddMinutes(16);
        await provider.ReadAsync([], CancellationToken.None);
        Assert.True(hid.Sent.Count > asked);
    }

    [Fact]
    public async Task RazerKeepsTheLastLevelOfASleepingMouseAsNotConnected()
    {
        var hid = new FakeRazer(new RazerHidDevice("mouse", 0x00A6));
        var awake = true;
        hid.Answer = (_, request) => awake ? RazerAnswer(request, request[8] == 0x80 ? (byte)51 : (byte)0) : null;
        var provider = new RazerBatteryProvider(hid, TimeSpan.FromSeconds(5), () => DateTimeOffset.UtcNow);
        Assert.Equal(20, Assert.Single(await provider.ReadAsync([], CancellationToken.None)).Level);
        awake = false;
        var kept = Assert.Single(await provider.ReadAsync([], CancellationToken.None));
        Assert.Equal((20, false), (kept.Level, kept.Connected));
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
