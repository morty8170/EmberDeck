using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Applying a saved audio profile against a fake audio state: no real device, volume or microphone is touched.</summary>
public sealed class AudioProfileTests
{
    private const string State = """
        { "devices": [
            { "id": "out-speakers", "name": "Speakers (Example Audio)", "flow": "Render", "volume": 0.5, "mute": false, "active": true, "communications": false },
            { "id": "out-headset", "name": "Headset (Example USB)", "flow": "Render", "volume": 0.3, "mute": false, "active": false, "communications": false },
            { "id": "in-desk", "name": "Desk mic (Example)", "flow": "Capture", "volume": 0.8, "mute": false, "active": true, "communications": true },
            { "id": "in-headset", "name": "Headset mic (Example USB)", "flow": "Capture", "volume": 0.6, "mute": true, "active": false, "communications": false } ],
          "sessions": [
            { "id": "s1", "deviceId": "out-speakers", "name": "Discord", "pid": 10, "volume": 1, "mute": false },
            { "id": "s2", "deviceId": "out-speakers", "name": "discord", "pid": 11, "volume": 1, "mute": false },
            { "id": "s3", "deviceId": "out-speakers", "name": "Spotify", "pid": 12, "volume": 1, "mute": false } ] }
        """;

    private sealed class Fake
    {
        public readonly List<string> Calls = [];
        public string? FailDefault;
        public JsonNode Read() => JsonNode.Parse(State)!;
        public void SetDefault(string id) { if (id == FailDefault) throw new InvalidOperationException("Windows hat das Audiogerät nicht übernommen."); Calls.Add("default " + id); }
        public void Set(JsonNode args) => Calls.Add("set " + args.ToJsonString());
    }

    private static AudioProfile.Result Apply(string profile, Fake fake) => AudioProfile.Apply(JsonNode.Parse(profile)!, fake.Read, fake.SetDefault, fake.Set);

    [Fact]
    public void AppliesOutputMicrophoneDeviceVolumesAndAppsInThisOrder()
    {
        var fake = new Fake();
        var result = Apply("""
            { "name": "Headset", "output": { "id": "out-headset", "name": "Headset (Example USB)" },
              "input": { "id": "in-headset", "name": "Headset mic (Example USB)" },
              "devices": [ { "id": "in-headset", "name": "Headset mic (Example USB)", "flow": "Capture", "volume": 0.7, "mute": false } ],
              "apps": [ { "name": "Discord", "volume": 0.4 } ] }
            """, fake);
        Assert.Equal([
            "default out-headset", "default in-headset",
            """set {"volume":0.7,"mute":false,"deviceId":"in-headset"}""",
            """set {"volume":0.4,"deviceId":"out-speakers","sessionId":"s1"}""",
            """set {"volume":0.4,"deviceId":"out-speakers","sessionId":"s2"}""",
        ], fake.Calls);
        Assert.Equal(4, result.Applied);
        Assert.Empty(result.Missing); Assert.Empty(result.Idle); Assert.Empty(result.Failed);
    }

    [Fact]
    public void DeviceWithANewIdIsFoundByItsExactNameAndCurrentDefaultsAreNotSetAgain()
    {
        var fake = new Fake();
        var result = Apply("""
            { "name": "Desk", "output": { "id": "old-driver-id", "name": "Speakers (Example Audio)" },
              "input": { "id": "in-desk", "name": "Desk mic (Example)" },
              "devices": [ { "id": "old-driver-id", "name": "speakers (example audio)", "flow": "Render", "volume": 0.25 } ] }
            """, fake);
        Assert.Equal(["""set {"volume":0.25,"deviceId":"out-speakers"}"""], fake.Calls);
        Assert.Equal(3, result.Applied);
    }

    [Fact]
    public void MissingDevicesAndAppsWithoutSoundAreSkippedAndReported()
    {
        var fake = new Fake();
        var result = Apply("""
            { "name": "Stream", "output": { "id": "gone", "name": "USB DAC (unplugged)" },
              "devices": [ { "id": "gone-mic", "name": "Studio mic", "flow": "Capture", "mute": true } ],
              "apps": [ { "name": "obs64", "volume": 1 }, { "name": "Spotify", "mute": true } ] }
            """, fake);
        Assert.Equal(["USB DAC (unplugged)", "Studio mic"], result.Missing);
        Assert.Equal(["obs64"], result.Idle);
        Assert.Equal(["""set {"mute":true,"deviceId":"out-speakers","sessionId":"s3"}"""], fake.Calls);
    }

    /// <summary>A saved "msedgewebview2" means the web view of another program: EmberDeck's own alarm plays in one, too.</summary>
    [Fact]
    public void TheSoundsOfAnEmberDeckAreNobodysProfile()
    {
        var calls = new List<string>();
        var state = JsonNode.Parse("""
            { "devices": [], "sessions": [
                { "id": "alarm", "deviceId": "out", "name": "msedgewebview2", "owner": "EmberDeck", "pid": 20 },
                { "id": "call", "deviceId": "out", "name": "msedgewebview2", "owner": "ms-teams", "pid": 21 } ] }
            """)!;
        var result = AudioProfile.Apply(JsonNode.Parse("""{ "name": "Quiet", "apps": [ { "name": "msedgewebview2", "volume": 0.2 } ] }""")!, () => state, _ => { }, args => calls.Add(args.ToJsonString()));
        Assert.Equal(["""{"volume":0.2,"deviceId":"out","sessionId":"call"}"""], calls);
        Assert.Equal(1, result.Applied);
    }

    [Fact]
    public void ARefusedStepIsReportedAndTheRestStillRuns()
    {
        var fake = new Fake { FailDefault = "out-headset" };
        var result = Apply("""
            { "name": "Headset", "output": { "id": "out-headset", "name": "Headset (Example USB)" },
              "apps": [ { "name": "Spotify", "volume": 0.5 } ] }
            """, fake);
        Assert.Equal(["Headset (Example USB)"], result.Failed);
        Assert.Single(fake.Calls);
        Assert.Equal(1, result.Applied);
    }

    [Theory]
    [InlineData("""{ "output": { "id": "a", "name": "b" } }""")]
    [InlineData("""{ "name": "" }""")]
    [InlineData("""{ "name": "x", "devices": [ { "id": "a", "name": "b", "flow": "Render", "volume": 1.5 } ] }""")]
    [InlineData("""{ "name": "x", "devices": [ { "id": "a", "name": "b", "flow": "Loopback" } ] }""")]
    [InlineData("""{ "name": "x", "apps": [ { "name": "a", "mute": "yes" } ] }""")]
    [InlineData("""{ "name": "x", "output": "out-headset" }""")]
    public void InvalidProfilesChangeNothing(string profile)
    {
        var fake = new Fake();
        Assert.Throws<InvalidDataException>(() => Apply(profile, fake));
        Assert.Empty(fake.Calls);
    }
}
