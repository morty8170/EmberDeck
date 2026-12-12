using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit.Abstractions;

namespace EmberDeck.Tests;

/// <summary>Parts of the update that report their changes are rebuilt only after a change; Home Assistant switches only
/// for the entities widgets show; process names only when watched; EmberDeck's own deck is no "busy" full screen.</summary>
public sealed class PollCarryTests(ITestOutputHelper output)
{
    private static readonly DateTimeOffset Start = new(2026, 12, 12, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void APartIsRebuiltOnlyAfterAChangeOrEveryThirtySeconds()
    {
        var carry = new PollCarry();
        Assert.True(carry.Due("haControls", 1, Start));               // never built
        carry.Built("haControls", 1, Start);
        Assert.False(carry.Due("haControls", 1, Start.AddSeconds(2))); // same version: kept
        Assert.True(carry.Due("haControls", 2, Start.AddSeconds(2)));  // changed
        Assert.True(carry.Due("haControls", 1, Start.AddSeconds(30))); // values that age by themselves
        Assert.True(carry.Due("haControls", 1, Start.AddSeconds(-1))); // clock set back
        Assert.True(carry.Due("codex", 1, Start.AddSeconds(2)));       // each part on its own
    }

    [Fact]
    public void CarriedPartsMoveIntoTheNewStateUnlessAPushReplacedThem()
    {
        var last = new JsonObject { ["haControls"] = new JsonArray(1, 2), ["codex"] = new JsonObject { ["status"] = "alt" }, ["discord"] = null };
        var state = new JsonObject { ["time"] = "t", ["codex"] = new JsonObject { ["status"] = "neu" } }; // codex was pushed meanwhile
        var moved = PollCarry.Carry(state, last, ["haControls", "codex", "discord", "missing"]);
        Assert.Equal(["discord", "haControls"], moved.Order());
        Assert.Equal("[1,2]", state["haControls"]!.ToJsonString());
        Assert.Equal("neu", state["codex"]!["status"]!.GetValue<string>());
        Assert.False(last.ContainsKey("haControls"));                   // moved, not copied
    }

    [Fact]
    public void TheDeltaSkipsUnchangedPartsButStillFindsEveryOtherChange()
    {
        var sent = new Dictionary<string, string> { ["haControls"] = "[1]", ["time"] = "\"a\"", ["gone"] = "1" };
        var state = new JsonObject { ["haControls"] = new JsonArray(1), ["time"] = "b", ["new"] = 5 };
        var delta = PollCarry.Delta(state, sent, new HashSet<string> { "haControls" });
        Assert.Equal("""{"time":"b","new":5,"gone":null}""", delta.ToJsonString());
        Assert.Equal("\"b\"", sent["time"]);
        Assert.False(sent.ContainsKey("gone"));
    }

    [Fact]
    public void KeepingALargeUnchangedPartAllocatesAFractionOfComparingIt()
    {
        // About the size of a larger Home Assistant installation (600 switches) and a few agent sessions.
        var controls = new JsonArray([.. Enumerable.Range(0, 600).Select(i => (JsonNode)new JsonObject
        {
            ["id"] = $"light.raum_{i}", ["domain"] = "light", ["state"] = i % 2 == 0 ? "on" : "off", ["name"] = $"Licht {i}",
            ["attributes"] = new JsonObject { ["brightness"] = i % 255, ["supported_color_modes"] = new JsonArray("brightness", "color_temp") },
        })]);
        var sessions = new JsonObject { ["sessions"] = new JsonArray([.. Enumerable.Range(0, 20).Select(i => (JsonNode)new JsonObject { ["id"] = $"s{i}", ["output"] = new string('x', 2000) })]) };
        JsonObject State() => new() { ["time"] = Start.ToString("O"), ["haControls"] = controls.DeepClone(), ["codex"] = sessions.DeepClone() };
        var sent = new Dictionary<string, string>();
        PollCarry.Delta(State(), sent, new HashSet<string>());
        var compare = State(); var keep = State(); var none = new HashSet<string>(); var known = new HashSet<string> { "haControls", "codex" };
        long Allocated(Action run) { var before = GC.GetAllocatedBytesForCurrentThread(); run(); return GC.GetAllocatedBytesForCurrentThread() - before; }
        var comparing = Allocated(() => PollCarry.Delta(compare, sent, none));
        var keeping = Allocated(() => PollCarry.Delta(keep, sent, known));
        double Milliseconds(Action run) { run(); var watch = System.Diagnostics.Stopwatch.StartNew(); for (var i = 0; i < 20; i++) run(); return watch.Elapsed.TotalMilliseconds / 20; }
        output.WriteLine($"Delta mit Vergleich: {comparing} B, {Milliseconds(() => PollCarry.Delta(compare, sent, none)):F3} ms; mit übernommenen Teilen: {keeping} B, {Milliseconds(() => PollCarry.Delta(keep, sent, known)):F3} ms; JSON {sent["haControls"].Length + sent["codex"].Length} Zeichen");
        Assert.True(keeping * 20 < comparing, $"{keeping} vs {comparing}");
    }

    [Fact]
    public void OnlyTheEntitiesWidgetsShowAndEveryCalendarGoOut()
    {
        var only = HomeAssistantService.Interest(new JsonArray("light.desk", "switch.fan", "not an id", "../x", 5));
        Assert.Equal(["light.desk", "switch.fan"], only.Order());
        Assert.True(HomeAssistantService.Shown("light.desk", only));
        Assert.False(HomeAssistantService.Shown("light.hall", only));
        Assert.True(HomeAssistantService.Shown("calendar.family", only)); // the calendar widget counts and reads them
        Assert.True(HomeAssistantService.Shown("light.hall", null));      // before the interface said which: all
    }

    [Fact]
    public void ControlsSnapshotLeavesOutEntitiesNoWidgetShows()
    {
        var folder = Path.Combine(Path.GetTempPath(), "emberdeck-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        try
        {
            using var ha = new HomeAssistantService(new NotificationCenter(folder));
            ha.ApplyEntities(JsonNode.Parse("""
                {"a":{"light.desk":{"s":"on","a":{"friendly_name":"Desk"}},"light.hall":{"s":"off","a":{"friendly_name":"Hall"}},
                      "calendar.family":{"s":"off","a":{"friendly_name":"Family"}}}}
                """), [], new Dictionary<string, (string State, string Name)>(StringComparer.Ordinal));
            Assert.Equal(3, ha.ControlsSnapshot().Count);
            var shown = ha.ControlsSnapshot(new HashSet<string> { "light.desk" }).Select(c => c!["id"]!.GetValue<string>()).Order();
            Assert.Equal(["calendar.family", "light.desk"], shown);
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public void WatchedProcessNamesAreSortedSoTheSameListIsNotSentAgain()
    {
        var profile = JsonNode.Parse("""{"settings":{"gameProcesses":["Valorant.exe","cs2","  apex.EXE ","cs2"]}}""");
        Assert.Equal(["apex", "cs2", "valorant"], ActivityService.Watched(profile));
        Assert.Empty(ActivityService.Watched(null));
    }

    [Theory]
    [InlineData(2)] // QUNS_BUSY
    [InlineData(3)]
    public void EmberDecksOwnDeckInFrontIsNoBusyFullScreen(int state)
    {
        Assert.Equal("normal", ActivityService.Attention(state, ownForeground: true));
        Assert.NotEqual("normal", ActivityService.Attention(state, ownForeground: false));
    }
}
