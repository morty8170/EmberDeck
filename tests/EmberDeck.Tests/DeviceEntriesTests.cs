using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>A device's entry has one writer, the PC's interface: the host asks it with "device.entry" and answers the
/// device only once a profile saved after that holds the entry, or says after a while that nothing was saved.</summary>
public sealed class DeviceEntriesTests
{
    private static JsonObject A(string json) => JsonNode.Parse(json)!.AsObject();
    /// <summary>A profile whose Start page holds one widget "w1" with this configuration; <paramref name="tablet"/>: the
    /// configuration of a widget with the same id on a device's own page.</summary>
    private static JsonNode Profile(string kind, string config, string tablet = "{}") => JsonNode.Parse($$"""
        { "layouts": { "standard": [ { "id": "p1", "widgets": [ { "id": "w0", "kind": "clock", "config": {} }, { "id": "w1", "kind": "{{kind}}", "config": {{config}} } ] } ], "gaming": [] },
          "deviceLayouts": [ { "id": "d1", "mode": "auto" }, { "id": "d2", "mode": "custom", "pages": [ { "id": "q1", "widgets": [ { "id": "w1", "kind": "{{kind}}", "config": {{tablet}} } ] } ] } ] }
        """)!;

    private readonly List<JsonObject> _asked = [];
    /// <summary>The profile saved last, before the entry came.</summary>
    private JsonNode? _saved;
    private readonly DeviceEntries _entries;
    public DeviceEntriesTests() => _entries = new DeviceEntries(_asked.Add, () => _saved, TimeSpan.FromSeconds(30));

    private const string TaskEntry = """{"op":"task","widget":"w1","list":"l1","item":{"id":"i9","text":"Brot"}}""";

    [Fact]
    public async Task A_task_is_answered_once_it_is_saved_with_the_list_it_stands_in()
    {
        var answer = _entries.WriteAsync(A(TaskEntry));
        Assert.Equal(TaskEntry, Assert.Single(_asked).ToJsonString());
        // A save that was on its way does not hold it yet; another widget's list does not count.
        _entries.Saved(Profile("checklist", """{"lists":[{"id":"l1","title":"Einkauf","items":[]}]}"""));
        _entries.Saved(null);
        _entries.Saved(JsonNode.Parse(Profile("checklist", """{"lists":[{"id":"l1","items":[{"id":"i9","text":"Brot","done":false}]}]}""").ToJsonString().Replace("w1", "w2")));
        Assert.False(answer.IsCompleted);
        // Two first tasks at once: the interface put this one into the list the other one had made.
        _entries.Saved(Profile("checklist", """{"lists":[{"id":"l7","title":"Aufgaben","items":[{"id":"i8","text":"Milch","done":false},{"id":"i9","text":"Brot","done":false}]}]}"""));
        Assert.Equal("""{"list":"l7","id":"i9"}""", (await answer).ToJsonString());
    }

    [Fact]
    public async Task A_card_on_a_devices_own_page_counts_as_well()
    {
        var answer = _entries.WriteAsync(A(TaskEntry));
        _entries.Saved(Profile("checklist", "{}", """{"lists":[{"id":"l1","items":[{"id":"i9","text":"Brot","done":false}]}]}"""));
        Assert.Equal("""{"list":"l1","id":"i9"}""", (await answer).ToJsonString());
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_tick_is_answered_once_the_task_is_saved_that_way(bool done)
    {
        string Lists(bool ticked) => $$"""{"lists":[{"id":"l1","items":[{"id":"i1","text":"Milch","done":{{(ticked ? "true" : "false")}}}]}]}""";
        var answer = _entries.WriteAsync(A($$"""{"op":"tick","widget":"w1","list":"l1","item":{"id":"i1","text":"Milch"},"done":{{(done ? "true" : "false")}}}"""));
        _entries.Saved(Profile("checklist", Lists(!done)));
        Assert.False(answer.IsCompleted);
        _entries.Saved(Profile("checklist", Lists(done)));
        Assert.Equal("true", (await answer).ToJsonString());
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_tick_the_saved_profile_already_holds_is_answered_at_once(bool done)
    {
        // Two devices tick the same task, or one still shows how it was: the interface then has nothing to save.
        var ticked = done ? "true" : "false";
        _saved = Profile("checklist", $$"""{"lists":[{"id":"l1","items":[{"id":"i1","text":"Milch","done":{{ticked}}}]}]}""");
        var answer = _entries.WriteAsync(A($$"""{"op":"tick","widget":"w1","list":"l1","item":{"id":"i1","text":"Milch"},"done":{{ticked}}}"""));
        Assert.True(answer.IsCompletedSuccessfully);
        Assert.Equal("true", (await answer).ToJsonString());
        // It hears of the tick all the same: what was ticked there a moment ago may not be saved yet, and the last one counts.
        Assert.Single(_asked);
    }

    [Fact]
    public async Task A_note_is_answered_with_its_id()
    {
        var answer = _entries.WriteAsync(A("""{"op":"note","widget":"w1","note":{"id":"n9","title":"","text":"Text"}}"""));
        _entries.Saved(Profile("notes", """{"notes":[{"id":"n1","title":"Idee","text":""}]}"""));
        Assert.False(answer.IsCompleted);
        _entries.Saved(Profile("notes", """{"notes":[{"id":"n1","title":"Idee","text":""},{"id":"n9","title":"","text":"Text"}]}"""));
        Assert.Equal("""{"id":"n9"}""", (await answer).ToJsonString());
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_discord_favourite_is_answered_once_the_saved_settings_hold_it_or_no_longer_do(bool on)
    {
        static JsonNode Favorites(string list) => JsonNode.Parse($$"""{ "settings": { "discordFavorites": [{{list}}] } }""")!;
        const string other = """{"id":"111","name":"Spiele","guildId":"900","guildName":"Demo-Server"}""", mine = """{"id":"301","name":"Lounge","guildId":"901","guildName":"Zweiter Server"}""";
        var entry = $$"""{"op":"discordFavorite","on":{{(on ? "true" : "false")}},"channel":{{(on ? mine : """{"id":"301"}""")}}}""";
        JsonNode wanted = Favorites(on ? other + "," + mine : other), before = Favorites(on ? other : other + "," + mine);
        var answer = _entries.WriteAsync(A(entry));
        Assert.Equal(entry, Assert.Single(_asked).ToJsonString());
        // A save from before it; a profile nobody could read or without settings says nothing about favourites.
        _entries.Saved(before);
        _entries.Saved(null);
        _entries.Saved(JsonNode.Parse("{}"));
        Assert.False(answer.IsCompleted);
        _entries.Saved(wanted);
        Assert.Equal("true", (await answer).ToJsonString());
        // Saved that way already (two devices at once): answered at once.
        _saved = wanted;
        Assert.True(_entries.WriteAsync(A(entry)).IsCompletedSuccessfully);
        // The last favourite taken away: the interface leaves out an empty list.
        if (on) return;
        _saved = JsonNode.Parse("""{ "settings": {} }""");
        Assert.True(_entries.WriteAsync(A(entry)).IsCompletedSuccessfully);
    }

    [Fact]
    public async Task Never_saved_the_device_hears_it_without_the_text()
    {
        var entries = new DeviceEntries(_asked.Add, () => _saved, TimeSpan.FromMilliseconds(30));
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => entries.WriteAsync(A(TaskEntry)));
        // EmberDeck's own text reaches the device as it is, and the log gets nothing of the entry.
        Assert.Equal(error.Message, CommandErrors.Describe(error, "lists.add"));
        Assert.Contains($"\"{error.Message}\":", Repository.Read("src/ui/src/locales/en-host.ts"));
        Assert.DoesNotContain("Brot", error.ToString());
        Assert.Equal(TimeSpan.FromSeconds(5), DeviceEntries.Patience);
    }

    [Fact]
    public async Task An_entry_the_command_table_did_not_build_is_no_request()
    {
        // The panel's own page writes its cards itself; if it sent the command, nothing would be asked.
        foreach (var args in new[] { """{"widget":"w1","text":"Brot"}""", """{"op":"config","widget":"w1"}""", """{"op":"task","widget":"w1"}""", """{"op":"task","list":"l1","item":{"id":"i9","text":"Brot"}}""",
                     """{"op":"discordFavorite","on":true}""", """{"op":"discordFavorite","channel":{"id":"301"}}""" })
            await Assert.ThrowsAsync<InvalidDataException>(() => _entries.WriteAsync(A(args)));
        Assert.Empty(_asked);
    }

    [Fact]
    public void Every_saved_profile_is_looked_through_after_the_devices_got_it()
    {
        // The interface saves with "profile.save": the devices get the new profile first, then the answer.
        var save = Repository.ReadMainWindow().Split('\n').Single(l => l.Contains("private object? SaveProfile(JsonNode node)"));
        Assert.True(save.IndexOf("_remoteHub.PublishProfile(_profile)", StringComparison.Ordinal) is > 0 and var published
            && save.IndexOf("_deviceEntries?.Saved(_profile)", StringComparison.Ordinal) > published);
    }
}
