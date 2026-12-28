using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>A shortcut with a kind or step a later version saved (interface: newer.ts): the PC says that it needs a newer
/// EmberDeck and starts nothing of it – of a chain not even the steps it knows, and without a question before. No real
/// program, device or window is touched. Devices: RemoteCommandsLaunchTests.</summary>
public sealed class NewerValuesTests
{
    private const string Sentence = "Braucht ein neueres EmberDeck.";
    private const string Dashboard = """{ "settings": { "audioProfiles": [ { "id": "ap", "name": "Quiet", "devices": [ { "id": "out", "name": "Speakers", "flow": "Render", "volume": 0.2 } ] } ] } }""";

    private static async Task<(string? Error, bool Asked, int Applied)> Run(string action)
    {
        var (asked, applied) = (false, 0);
        var steps = TestSteps.Services(() => JsonNode.Parse(Dashboard), _ => { applied++; return Task.FromResult(new AudioProfile.Result(1, [], [], [])); });
        var error = await Record.ExceptionAsync(() => TestSteps.RunAsync(JsonNode.Parse(action)!, (_, _) => { asked = true; return true; }, steps));
        return (error == null ? null : CommandErrors.Describe(error, "shortcut.run"), asked, applied);
    }

    [Theory]
    [InlineData("""{"type":"teleport","target":"all","value":"toggle"}""")]
    [InlineData("""{"type":"relax"}""")]
    [InlineData("""{"type":"teleport","target":"all","confirm":true,"arguments":"--x"}""")]
    [InlineData("""{"type":"group","target":"","steps":[{"type":"audio","target":"ap"}]}""")]
    [InlineData("""{"type":"app","target":"","steps":[{"type":"audio","target":"ap"},{"type":"dim","target":"time","value":2}]}""")]
    [InlineData("""{"type":"app","target":"","steps":[{"type":"dim"},{"type":"audio","target":"ap"}]}""")]
    [InlineData("""{"type":"app","target":"","steps":[{"type":"audio","target":"gone"},{"type":"dim"}]}""")]
    public async Task Nothing_of_a_shortcut_of_a_later_version_starts_and_nobody_is_asked(string action) =>
        Assert.Equal((Sentence, false, 0), await Run(action));

    [Fact]
    public async Task What_this_version_knows_runs_as_before()
    {
        Assert.Equal((null, false, 2), await Run("""{"type":"app","target":"","steps":[{"type":"audio","target":"ap"},{"type":"audio","target":"ap"}]}"""));
        // Known, but wrong in that place, or no kind at all: not a matter of the version.
        foreach (var action in new[] { """{"type":"app","target":"","steps":[{"type":"system","target":"audio"}]}""", """{"type":"","target":"x"}""", """{"target":"x"}""" })
            Assert.Equal("Unbekannter Aktionstyp.", (await Run(action)).Error);
        Assert.Equal("Ein Schritt ist unvollständig. Bitte im Shortcut neu wählen.", (await Run("""{"type":"wait","target":"time","value":2}""")).Error);
    }
}
