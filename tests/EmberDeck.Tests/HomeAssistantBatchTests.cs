using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Home Assistant changes reach the interface only when a control changed in what EmberDeck shows (state, name,
/// a kept attribute). The first change goes out at once; further changes within the batch time come as one update with
/// the newest values at its end.</summary>
public sealed class HomeAssistantBatchTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "emberdeck-test-" + Guid.NewGuid().ToString("N"));
    public HomeAssistantBatchTests() => Directory.CreateDirectory(_folder);
    public void Dispose() { try { Directory.Delete(_folder, true); } catch (IOException) { } }

    [Fact]
    public async Task OnlyRealChangesReachTheInterfaceAndBurstsComeAsOne()
    {
        using var ha = new HomeAssistantService(new NotificationCenter(_folder)) { ControlsBatch = TimeSpan.FromMilliseconds(80) };
        var updates = 0;
        ha.ControlsChanged += () => Interlocked.Increment(ref updates);
        var watched = new Dictionary<string, (string State, string Name)>(StringComparer.Ordinal);
        ha.ApplyEntities(JsonNode.Parse("""{"a":{"light.desk":{"s":"on","a":{"friendly_name":"Desk","brightness":100,"supported_color_modes":["brightness"]}}}}"""), [], watched);
        await FakeScope.Until(() => Volatile.Read(ref updates) == 1);

        // Five changes of attributes EmberDeck does not use, with the same state: nothing to send.
        for (var i = 0; i < 5; i++)
            ha.ApplyEntities(JsonNode.Parse("{\"c\":{\"light.desk\":{\"+\":{\"s\":\"on\",\"a\":{\"rgb_color\":[" + i + ",0,0],\"last_triggered\":\"t" + i + "\"}}}}}"), [], watched);
        await Task.Delay(300);
        Assert.Equal(1, Volatile.Read(ref updates));

        // A dimmer sends five brightness values in a row: the first at once, then one update with the last one.
        for (var i = 1; i <= 5; i++)
            ha.ApplyEntities(JsonNode.Parse("""{"c":{"light.desk":{"+":{"a":{"brightness":""" + (100 + i) + "}}}}}"), [], watched);
        await FakeScope.Until(() => Volatile.Read(ref updates) == 3);
        await Task.Delay(300);
        Assert.Equal(3, Volatile.Read(ref updates));
        Assert.Equal(105, ha.ControlsSnapshot().Single()!["attributes"]!["brightness"]!.GetValue<int>());

        // Switched off and removed: each is a change.
        ha.ApplyEntities(JsonNode.Parse("""{"c":{"light.desk":{"+":{"s":"off"}}}}"""), [], watched);
        await FakeScope.Until(() => Volatile.Read(ref updates) == 4);
        ha.ApplyEntities(JsonNode.Parse("""{"r":["light.desk"]}"""), [], watched);
        await FakeScope.Until(() => Volatile.Read(ref updates) == 5);
        Assert.Empty(ha.ControlsSnapshot());
    }

    [Fact]
    public async Task ASingleChangeGoesOutAtOnceAndOnlyFollowersWait()
    {
        // A long batch time, so "at once" cannot be a batch that happened to end.
        using var ha = new HomeAssistantService(new NotificationCenter(_folder)) { ControlsBatch = TimeSpan.FromMilliseconds(1000) };
        var updates = 0;
        ha.ControlsChanged += () => Interlocked.Increment(ref updates);
        var watched = new Dictionary<string, (string State, string Name)>(StringComparer.Ordinal);
        string Brightness(int value) => """{"c":{"light.desk":{"+":{"a":{"brightness":""" + value + "}}}}}";

        // The first change is delivered before ApplyEntities returns (it used to wait for the whole batch time).
        ha.ApplyEntities(JsonNode.Parse("""{"a":{"light.desk":{"s":"on","a":{"friendly_name":"Desk","brightness":100,"supported_color_modes":["brightness"]}}}}"""), [], watched);
        Assert.Equal(1, Volatile.Read(ref updates));

        // Changes right after it wait for the end of the batch time and come as one update with the newest value.
        ha.ApplyEntities(JsonNode.Parse(Brightness(110)), [], watched);
        ha.ApplyEntities(JsonNode.Parse(Brightness(120)), [], watched);
        Assert.Equal(1, Volatile.Read(ref updates));
        await FakeScope.Until(() => Volatile.Read(ref updates) == 2);
        Assert.Equal(120, ha.ControlsSnapshot().Single()!["attributes"]!["brightness"]!.GetValue<int>());

        // After a quiet batch time, a single change goes out at once again.
        await Task.Delay(1300);
        Assert.Equal(2, Volatile.Read(ref updates));
        ha.ApplyEntities(JsonNode.Parse("""{"c":{"light.desk":{"+":{"s":"off"}}}}"""), [], watched);
        Assert.Equal(3, Volatile.Read(ref updates));
    }
}
