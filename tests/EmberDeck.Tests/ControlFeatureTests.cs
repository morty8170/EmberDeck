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

    // ---- Home Assistant finer controls ----
    private static JsonObject HaControl(string id, string state, string attributes) => new()
    {
        ["id"] = id, ["domain"] = id.Split('.')[0], ["state"] = state, ["attributes"] = JsonNode.Parse(attributes),
    };

    [Fact]
    public void HomeAssistantFineControlsBecomeCheckedServiceCalls()
    {
        var light = HaControl("light.desk", "on", """{"supported_color_modes":["color_temp"],"min_color_temp_kelvin":2000,"max_color_temp_kelvin":6500}""");
        var (domain, service, data) = HomeAssistantService.ControlCall(light, "brightness", JsonValue.Create(40.2));
        Assert.Equal(("light", "turn_on", """{"brightness_pct":40}"""), (domain, service, data.ToJsonString()));
        Assert.Equal("""{"color_temp_kelvin":3000}""", HomeAssistantService.ControlCall(light, "colorTemp", JsonNode.Parse("3000")).Data.ToJsonString());

        var cover = HaControl("cover.living_room", "open", """{"supported_features":15,"device_class":"shutter"}""");
        Assert.Equal(("cover", "set_cover_position", """{"position":30}"""), Flat(HomeAssistantService.ControlCall(cover, "position", JsonNode.Parse("30"))));
        Assert.Equal("stop_cover", HomeAssistantService.ControlCall(cover, "stop", null).Service);

        var thermostat = HaControl("climate.office", "heat", """{"supported_features":1,"min_temp":7,"max_temp":30,"target_temp_step":0.5,"hvac_modes":["off","heat"]}""");
        Assert.Equal("""{"temperature":21.5}""", HomeAssistantService.ControlCall(thermostat, "temperature", JsonNode.Parse("21.5")).Data.ToJsonString());
        Assert.Equal("""{"hvac_mode":"off"}""", HomeAssistantService.ControlCall(thermostat, "hvacMode", JsonValue.Create("off")).Data.ToJsonString());

        var player = HaControl("media_player.kitchen", "playing", """{"supported_features":16437}""");
        Assert.Equal("""{"volume_level":0.25}""", HomeAssistantService.ControlCall(player, "volume", JsonNode.Parse("25")).Data.ToJsonString());
        Assert.Equal("media_play_pause", HomeAssistantService.ControlCall(player, "playPause", null).Service);

        var fan = HaControl("fan.ceiling", "on", """{"supported_features":1}""");
        Assert.Equal("""{"percentage":66}""", HomeAssistantService.ControlCall(fan, "percentage", JsonNode.Parse("66")).Data.ToJsonString());

        static (string, string, string) Flat((string Domain, string Service, JsonObject Data) call) => (call.Domain, call.Service, call.Data.ToJsonString());
    }

    [Fact]
    public void HomeAssistantFineControlsRefuseWhatTheDeviceDoesNotReport()
    {
        var light = HaControl("light.desk", "on", """{"supported_color_modes":["color_temp"],"min_color_temp_kelvin":2000,"max_color_temp_kelvin":6500}""");
        Assert.Throws<InvalidDataException>(() => HomeAssistantService.ControlCall(light, "brightness", null));               // empty never becomes 0
        Assert.Throws<InvalidDataException>(() => HomeAssistantService.ControlCall(light, "brightness", JsonValue.Create("50"))); // text, not a number
        Assert.Throws<InvalidDataException>(() => HomeAssistantService.ControlCall(light, "brightness", JsonNode.Parse("0")));   // off is its own action
        Assert.Throws<InvalidDataException>(() => HomeAssistantService.ControlCall(light, "colorTemp", JsonNode.Parse("9000")));
        var onOff = HaControl("light.hall", "on", """{"supported_color_modes":["onoff"]}""");
        Assert.Throws<InvalidOperationException>(() => HomeAssistantService.ControlCall(onOff, "brightness", JsonNode.Parse("50")));
        Assert.Throws<InvalidOperationException>(() => HomeAssistantService.ControlCall(onOff, "colorTemp", JsonNode.Parse("3000")));

        var thermostat = HaControl("climate.office", "heat", """{"supported_features":1,"min_temp":7,"max_temp":30,"target_temp_step":0.5,"hvac_modes":["off","heat"]}""");
        Assert.Throws<InvalidDataException>(() => HomeAssistantService.ControlCall(thermostat, "temperature", JsonNode.Parse("31")));
        Assert.Throws<InvalidDataException>(() => HomeAssistantService.ControlCall(thermostat, "temperature", JsonNode.Parse("21.3")));
        Assert.Throws<InvalidDataException>(() => HomeAssistantService.ControlCall(thermostat, "hvacMode", JsonValue.Create("cool")));
        var noRange = HaControl("climate.old", "heat", """{"supported_features":1}""");
        Assert.Throws<InvalidOperationException>(() => HomeAssistantService.ControlCall(noRange, "temperature", JsonNode.Parse("21")));

        var cover = HaControl("cover.blind", "open", """{"supported_features":3}""");
        Assert.Throws<InvalidOperationException>(() => HomeAssistantService.ControlCall(cover, "position", JsonNode.Parse("50"))); // no SET_POSITION
        var garage = HaControl("cover.garage", "closed", """{"supported_features":15,"device_class":"garage"}""");
        Assert.Throws<InvalidOperationException>(() => HomeAssistantService.ControlCall(garage, "open", null));
        var away = HaControl("fan.ceiling", "unavailable", """{"supported_features":1}""");
        Assert.Throws<InvalidOperationException>(() => HomeAssistantService.ControlCall(away, "percentage", JsonNode.Parse("50")));
        Assert.Throws<InvalidOperationException>(() => HomeAssistantService.ControlCall(HaControl("switch.plug", "on", "{}"), "brightness", JsonNode.Parse("50")));
        Assert.Throws<InvalidOperationException>(() => HomeAssistantService.ControlCall(HaControl("lock.front", "locked", "{}"), "open", null));
    }

    [Fact]
    public void HomeAssistantControlsCarryTheirAttributesAndLeaveGaragesOut()
    {
        var folder = Path.Combine(Path.GetTempPath(), "emberdeck-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        try
        {
            using var ha = new HomeAssistantService(new NotificationCenter(folder));
            var watched = new Dictionary<string, (string State, string Name)>(StringComparer.Ordinal);
            ha.ApplyEntities(JsonNode.Parse("""
                {"a":{"cover.blind":{"s":"open","a":{"friendly_name":"Blind","supported_features":15,"current_position":100,"icon":"mdi:x"}},
                      "cover.garage":{"s":"closed","a":{"friendly_name":"Garage","device_class":"garage","supported_features":3}}}}
                """), [], watched);
            ha.ApplyEntities(JsonNode.Parse("""
                {"c":{"cover.blind":{"+":{"a":{"current_position":40}}},"cover.garage":{"+":{"s":"open"}}}}
                """), [], watched);
            var control = Assert.Single(ha.ControlsSnapshot());
            Assert.Equal("cover.blind", control!["id"]!.GetValue<string>());
            Assert.Equal("""{"supported_features":15,"current_position":40}""", control["attributes"]!.ToJsonString());
        }
        finally { Directory.Delete(folder, true); }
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
