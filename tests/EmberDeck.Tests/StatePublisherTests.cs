using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The state protocol to the interface without a window: one full "snapshot", then "delta" with changed keys
/// only, "patch" for pushes without repeats, and a push that arrives during an update is not overwritten by the older
/// value that update read.</summary>
public sealed class StatePublisherTests
{
    private readonly List<(string Name, JsonNode? Data)> _sent = [];
    private readonly StatePublisher _publisher;

    public StatePublisherTests() => _publisher = new((name, data) => _sent.Add((name, (data as JsonNode)?.DeepClone())));

    private static JsonObject O(string json) => JsonNode.Parse(json)!.AsObject();
    private static void Same(string expected, JsonNode? actual) =>
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(expected), actual), $"expected {expected}, got {actual?.ToJsonString()}");
    private void Update(string json, params string[] carried) => _publisher.Publish(O(json), _publisher.Generation, carried);

    [Fact]
    public void The_first_update_goes_out_whole_and_later_ones_only_with_changed_keys()
    {
        Update("""{"a":1,"b":"x"}""");
        Update("""{"a":2,"b":"x","c":true}""");
        Update("""{"a":2,"c":true}""");
        Update("""{"a":2,"c":true}""");
        Assert.Equal(["snapshot", "delta", "delta", "delta"], _sent.Select(s => s.Name));
        Same("""{"a":1,"b":"x"}""", _sent[0].Data);
        Same("""{"a":2,"c":true}""", _sent[1].Data);
        // A removed key goes out as null.
        Same("""{"b":null}""", _sent[2].Data);
        // Nothing changed: an empty delta still goes out (the interface counts every update as "connected").
        Same("{}", _sent[3].Data);
        Same("""{"a":2,"c":true}""", _publisher.Snapshot);
    }

    [Fact]
    public void A_patch_sends_only_changed_keys_and_the_next_update_does_not_repeat_them()
    {
        Update("""{"media":"a","audio":1}""");
        _publisher.Patch(O("""{"media":"b","audio":1}"""));
        _publisher.Patch(O("""{"media":"b"}"""));
        Assert.Equal(["snapshot", "patch"], _sent.Select(s => s.Name));
        Same("""{"media":"b"}""", _sent[1].Data);
        Same("""{"media":"b","audio":1}""", _publisher.Snapshot);
        // The next update reads the same values: nothing goes out a second time.
        Update("""{"media":"b","audio":1}""");
        Same("{}", _sent[2].Data);
    }

    [Fact]
    public void A_push_during_an_update_wins_over_the_older_value_the_update_read()
    {
        Update("""{"media":"old","sensors":0}""");
        var since = _publisher.Generation;            // the update starts reading
        _publisher.Patch(O("""{"media":"new"}"""));   // a push arrives meanwhile
        _publisher.Publish(O("""{"media":"old","sensors":1}"""), since, []);
        Same("""{"media":"new"}""", _sent[1].Data);
        Same("""{"sensors":1}""", _sent[2].Data);
        Assert.Equal("new", _publisher.Snapshot["media"]!.GetValue<string>());
        // A push from before the update began is older than what the update read: the update wins.
        _publisher.Patch(O("""{"sensors":5}"""));
        _publisher.Publish(O("""{"media":"new","sensors":6}"""), _publisher.Generation, []);
        Same("""{"sensors":6}""", _sent[^1].Data);
        Assert.Equal(6, _publisher.Snapshot["sensors"]!.GetValue<int>());
    }

    [Fact]
    public void Pushes_before_the_first_snapshot_always_go_out()
    {
        _publisher.Patch(O("""{"audio":1}"""));
        _publisher.Patch(O("""{"audio":1}"""));
        Assert.Equal(["patch", "patch"], _sent.Select(s => s.Name));
        Update("""{"audio":1,"time":2}""");
        Assert.Equal("snapshot", _sent[^1].Name);
        Same("""{"audio":1,"time":2}""", _sent[^1].Data);
    }

    [Fact]
    public void After_a_reload_the_next_update_is_a_full_snapshot_again()
    {
        Update("""{"a":1,"b":2}""");
        Update("""{"a":1,"b":3}""");
        _publisher.ResendFull();
        Update("""{"a":1,"b":3}""");
        Assert.Equal(["snapshot", "delta", "snapshot"], _sent.Select(s => s.Name));
        Same("""{"a":1,"b":3}""", _sent[2].Data);
    }

    [Fact]
    public void Carried_parts_are_taken_over_and_not_sent_again()
    {
        Update("""{"codex":{"sessions":[1,2]},"time":1}""");
        var codex = _publisher.Snapshot["codex"];
        Update("""{"time":2}""", "codex");
        Same("""{"time":2}""", _sent[1].Data);
        // The same node, moved into the new state without a copy.
        Assert.Same(codex, _publisher.Snapshot["codex"]);
        // A carried part that a push replaced during the update keeps the pushed value.
        var since = _publisher.Generation;
        _publisher.Patch(O("""{"codex":{"sessions":[3]}}"""));
        _publisher.Publish(O("""{"time":3}"""), since, ["codex"]);
        Same("""{"sessions":[3]}""", _publisher.Snapshot["codex"]);
        Same("""{"time":3}""", _sent[^1].Data);
    }
}
