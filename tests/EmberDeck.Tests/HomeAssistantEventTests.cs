using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class HomeAssistantEventTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.HA." + Guid.NewGuid().ToString("N"));
    private NotificationCenter Center() => new(_directory);

    [Fact]
    public void EventWithSameTagReplacesAndClearRemoves()
    {
        var center = Center();
        Assert.True(HomeAssistantService.ApplyEvent(center, JsonNode.Parse("""{"title":"Haushalt: 2 Aufgaben offen","message":"Bad putzen","tag":"chores_open"}""")));
        Assert.True(HomeAssistantService.ApplyEvent(center, JsonNode.Parse("""{"title":"Haushalt: 1 Aufgabe offen","message":"Müll","tag":"chores_open","priority":"high"}""")));
        var item = Assert.Single(center.Read());
        Assert.Equal("Haushalt: 1 Aufgabe offen", item.Title);
        Assert.Equal("high", item.Priority);
        Assert.Equal("Home Assistant", item.Source);
        Assert.True(HomeAssistantService.ApplyEvent(center, JsonNode.Parse("""{"tag":"chores_open","clear":true}""")));
        Assert.Empty(center.Read());
    }

    [Fact]
    public void InvalidEventsAreIgnored()
    {
        var center = Center();
        Assert.False(HomeAssistantService.ApplyEvent(center, JsonNode.Parse("""{"title":"x","tag":"bad tag!"}""")));
        Assert.False(HomeAssistantService.ApplyEvent(center, JsonNode.Parse("""{"message":"ohne Titel","tag":"ok"}""")));
        Assert.False(HomeAssistantService.ApplyEvent(center, null));
        Assert.Empty(center.Read());
    }

    [Fact]
    public void ReconcileRestoresActiveStatesAndClearsFinishedOnes()
    {
        var center = Center();
        var rules = HomeAssistantService.ParseRules(JsonNode.Parse("""
            [
              {"tag":"dryer_done","entities":["input_boolean.example_done"],"activeState":"on","title":"Gerät fertig","message":"Raus damit."},
              {"tag":"container_full","entities":["binary_sensor.a","binary_sensor.b"],"activeState":"on","title":"Behälter voll","message":"Bitte leeren: {names}.","labels":{"binary_sensor.a":"Büro","binary_sensor.b":"Wohnzimmer"}},
              {"tag":"vacuum_problem","entities":["sensor.err"],"inactiveState":"no_error","title":"Saugroboter","message":"Störung: {state}"}
            ]
            """));
        HomeAssistantService.ApplyEvent(center, JsonNode.Parse("""{"title":"Saugroboter","message":"alt","tag":"vacuum_problem"}"""));
        HomeAssistantService.Reconcile(center, rules, new Dictionary<string, string>
        {
            ["input_boolean.example_done"] = "on", ["binary_sensor.a"] = "on", ["binary_sensor.b"] = "on", ["sensor.err"] = "no_error",
        });
        var items = center.Read();
        Assert.Equal(2, items.Length);
        Assert.Contains(items, n => n.Title == "Gerät fertig");
        Assert.Contains(items, n => n.Message == "Bitte leeren: Büro, Wohnzimmer.");
        Assert.DoesNotContain(items, n => n.Title == "Saugroboter");
        // A reconnect with unchanged states must not duplicate or re-pop existing entries.
        var before = center.Read().Select(n => n.Id).ToArray();
        HomeAssistantService.Reconcile(center, rules, new Dictionary<string, string> { ["input_boolean.example_done"] = "on", ["binary_sensor.a"] = "on", ["binary_sensor.b"] = "unavailable", ["sensor.err"] = "unknown" });
        Assert.Equal(before, center.Read().Select(n => n.Id).ToArray());
    }

    [Fact]
    public void ReconcileSaysPerRuleWhatIsPendingAndWhichEntitiesAreMissing()
    {
        var rules = HomeAssistantService.ParseRules(JsonNode.Parse("""
            [{"tag":"container_full","entities":["binary_sensor.a","binary_sensor.b"],"activeState":"on","title":"Behälter voll","message":"Bitte leeren: {names}.","labels":{"binary_sensor.a":"Büro"}}]
            """));
        string[] Lines(Dictionary<string, string> states) => HomeAssistantService.Reconcile(Center(), rules, states);
        // The settings show these lines; hostTexts.test.ts checks the English of the same five.
        Assert.Equal(["Behälter voll: steht an · Büro on, off"], Lines(new() { ["binary_sensor.a"] = "on", ["binary_sensor.b"] = "off" }));
        Assert.Equal(["Behälter voll: nichts offen · Büro off, off"], Lines(new() { ["binary_sensor.a"] = "off", ["binary_sensor.b"] = "off" }));
        Assert.Equal(["Behälter voll: steht an · Büro on · nicht gefunden: binary_sensor.b"], Lines(new() { ["binary_sensor.a"] = "on" }));
        Assert.Equal(["Behälter voll: nichts offen · Büro off · nicht gefunden: binary_sensor.b"], Lines(new() { ["binary_sensor.a"] = "off" }));
        Assert.Equal(["Behälter voll: nichts offen · nicht gefunden: Büro, binary_sensor.b"], Lines([]));
    }

    [Fact]
    public void ReconcileKeepsNoticesWhileEntitiesAreUnavailableOrMissing()
    {
        var center = Center();
        var rules = HomeAssistantService.ParseRules(JsonNode.Parse("""
            [{"tag":"container_full","entities":["binary_sensor.a","binary_sensor.b"],"activeState":"on","title":"Behälter voll","message":"Bitte leeren: {names}."}]
            """));
        HomeAssistantService.Reconcile(center, rules, new Dictionary<string, string> { ["binary_sensor.a"] = "on", ["binary_sensor.b"] = "off" });
        Assert.Single(center.Read());
        // Home Assistant restarted: everything unavailable, or not loaded yet. The notice stays.
        HomeAssistantService.Reconcile(center, rules, new Dictionary<string, string> { ["binary_sensor.a"] = "unavailable", ["binary_sensor.b"] = "unavailable" });
        Assert.Single(center.Read());
        HomeAssistantService.Reconcile(center, rules, new Dictionary<string, string>());
        Assert.Single(center.Read());
        // One unavailable, the other inactive: still unclear, the notice stays.
        HomeAssistantService.Reconcile(center, rules, new Dictionary<string, string> { ["binary_sensor.a"] = "unavailable", ["binary_sensor.b"] = "off" });
        Assert.Single(center.Read());
        // Every entity known and none active: done.
        HomeAssistantService.Reconcile(center, rules, new Dictionary<string, string> { ["binary_sensor.a"] = "off", ["binary_sensor.b"] = "off" });
        Assert.Empty(center.Read());
    }

    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } }
}
