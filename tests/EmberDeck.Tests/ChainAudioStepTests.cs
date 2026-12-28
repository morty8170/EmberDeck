using System.Text.Json.Nodes;
using EmberDeck.Services;
using Steps = EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>The chain step "Audioprofil" of a shortcut (contract with the interface: <c>{"type":"audio","target":"&lt;id
/// of settings.audioProfiles&gt;"}</c>): the host takes the profile from the saved profile and applies it like
/// "audio.profile". Fake audio state and a fake question: no real device and no window is touched.</summary>
public sealed class ChainAudioStepTests
{
    private const string Dashboard = """
        { "settings": { "audioProfiles": [
            { "id": "p-headset", "name": "Headset", "output": { "id": "out-headset", "name": "Headset (Example USB)" }, "mode": "gaming" },
            { "id": "p-quiet", "name": "Quiet", "devices": [ { "id": "out-speakers", "name": "Speakers (Example Audio)", "flow": "Render", "volume": 0.2 } ] },
            { "id": "p-dac", "name": "Studio", "output": { "id": "gone", "name": "USB DAC (unplugged)" } } ] } }
        """;
    private const string State = """
        { "devices": [
            { "id": "out-speakers", "name": "Speakers (Example Audio)", "flow": "Render", "volume": 0.5, "mute": false, "active": true },
            { "id": "out-headset", "name": "Headset (Example USB)", "flow": "Render", "volume": 0.3, "mute": false, "active": false } ],
          "sessions": [] }
        """;

    private sealed class Fake
    {
        public readonly List<string> Calls = [];
        public readonly List<string> Applied = [];
        public IReadOnlyList<LaunchConfirmation.Row>? Asked;
        public bool Answer = true;
        public Steps.StepServices Services(JsonNode? dashboard) => TestSteps.Services(() => dashboard, profile =>
        {
            Applied.Add(profile["name"]!.GetValue<string>());
            return Task.FromResult(AudioProfile.Apply(profile, () => JsonNode.Parse(State)!, id => Calls.Add("default " + id), args => Calls.Add("set " + args.ToJsonString())));
        });
        public bool Ask(string title, IReadOnlyList<LaunchConfirmation.Row> rows) { Asked = rows; return Answer; }
    }
    private static JsonNode Chain(params string[] targets) =>
        new JsonObject { ["id"] = "s1", ["label"] = "Gaming", ["type"] = "app", ["target"] = "", ["steps"] = new JsonArray([.. targets.Select(t => (JsonNode)new JsonObject { ["type"] = "audio", ["target"] = t })]) };
    /// <summary>The same with the mark "ask first": a chain of audio profiles alone is quiet since 0.36.</summary>
    private static JsonNode Asking(params string[] targets) { var chain = Chain(targets); chain["confirm"] = true; return chain; }
    private static string L(string german, string english) => Loc.T(german, english);

    [Fact]
    public async Task AppliesEachAudioProfileOfTheChainInOrderAfterOneQuestion()
    {
        var fake = new Fake();
        await TestSteps.RunAsync(Asking("p-headset", "p-quiet"), fake.Ask, fake.Services(JsonNode.Parse(Dashboard)));
        Assert.Equal(["Headset", "Quiet"], fake.Applied);
        Assert.Equal(["default out-headset", """set {"volume":0.2,"deviceId":"out-speakers"}"""], fake.Calls);
        // The question names the profiles, not their ids.
        var rows = fake.Asked!;
        Assert.Equal(L("Audioprofil anwenden", "Apply an audio profile"), rows.Single(r => r.Label == L("Schritt 1", "Step 1") + " · " + L("Was", "What")).Value);
        Assert.Equal("Headset", rows.Single(r => r.Label == L("Schritt 1", "Step 1") + " · " + L("Audioprofil (vom Profil)", "Audio profile (from the profile)")).Value);
        Assert.Equal("Quiet", rows.Single(r => r.Label == L("Schritt 2", "Step 2") + " · " + L("Audioprofil (vom Profil)", "Audio profile (from the profile)")).Value);
        Assert.DoesNotContain(rows, r => r.Value.Contains("p-headset", StringComparison.Ordinal));
    }

    [Fact]
    public async Task ADeletedProfileStopsTheChainBeforeItAsksOrChangesAnything()
    {
        var fake = new Fake();
        var error = await Assert.ThrowsAsync<Steps.StepFailedException>(() => TestSteps.RunAsync(Asking("p-quiet", "p-deleted"), fake.Ask, fake.Services(JsonNode.Parse(Dashboard))));
        Assert.Equal($"Schritt 2 („{L("Audioprofil anwenden", "Apply an audio profile")}“): Dieses Audioprofil gibt es nicht mehr.", error.Message);
        Assert.Null(fake.Asked);
        Assert.Empty(fake.Applied);
    }

    [Fact]
    public async Task MissingDevicesAreNamedOnceTheWholeChainHasRun()
    {
        var fake = new Fake();
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => TestSteps.RunAsync(Chain("p-dac", "p-quiet"), fake.Ask, fake.Services(JsonNode.Parse(Dashboard))));
        Assert.Equal(["Studio", "Quiet"], fake.Applied);
        const string said = "Audioprofil nur teilweise angewendet, übersprungen: USB DAC (unplugged).";
        Assert.Equal(said, error.Message);
        // What the person reads.
        Assert.Equal(said, CommandErrors.Describe(error, "shortcut.run"));
    }

    [Fact]
    public async Task CancellingTheQuestionChangesNothing()
    {
        var fake = new Fake { Answer = false };
        await Assert.ThrowsAsync<StartCancelledException>(() => TestSteps.RunAsync(Asking("p-headset"), fake.Ask, fake.Services(JsonNode.Parse(Dashboard))));
        Assert.Empty(fake.Applied);
        Assert.Empty(fake.Calls);
    }

    [Fact]
    public async Task AnAudioProfileIsAlsoAnActionOfItsOwnAndNeverAsks()
    {
        var fake = new Fake();
        await TestSteps.RunAsync(new JsonObject { ["type"] = "audio", ["target"] = "p-headset" }, null, fake.Services(JsonNode.Parse(Dashboard)));
        await TestSteps.RunAsync(Chain("p-quiet"), null, fake.Services(JsonNode.Parse(Dashboard)));
        Assert.Equal(["Headset", "Quiet"], fake.Applied);
    }

    [Fact]
    public async Task AnInvalidSavedProfileIsRefusedBeforeTheQuestion()
    {
        var fake = new Fake();
        var dashboard = JsonNode.Parse("""{ "settings": { "audioProfiles": [ { "id": "p-bad", "name": "", "output": "out-headset" } ] } }""");
        await Assert.ThrowsAsync<Steps.StepFailedException>(() => TestSteps.RunAsync(Asking("p-bad"), fake.Ask, fake.Services(dashboard)));
        Assert.Null(fake.Asked);
    }

    [Fact]
    public void FindsASavedProfileByItsIdAsACopy()
    {
        var dashboard = JsonNode.Parse(Dashboard);
        var found = AudioProfile.Saved(dashboard, "p-quiet")!;
        Assert.Equal("Quiet", found["name"]!.GetValue<string>());
        found["name"] = "changed";
        Assert.Equal("Quiet", AudioProfile.Saved(dashboard, "p-quiet")!["name"]!.GetValue<string>());
        Assert.Null(AudioProfile.Saved(dashboard, "p-unknown"));
        Assert.Null(AudioProfile.Saved(JsonNode.Parse("""{ "settings": {} }"""), "p-quiet"));
        Assert.Null(AudioProfile.Saved(null, "p-quiet"));
    }
}
