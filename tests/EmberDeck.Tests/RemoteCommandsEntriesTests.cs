using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>A task, a tick or a note from a phone or tablet ("lists.add", "lists.tick", "notes.add"): only with "Bedienen"
/// and the data area Notizen, only into a card on the device's own dashboard, only as plain text the PC checks and cleans.
/// The device never sends a configuration, and nothing is pushed out when a card is full.</summary>
public sealed class RemoteCommandsEntriesTests
{
    private const string NotGranted = "Für dieses Gerät nicht freigegeben.";
    private const string TooLong = "Dieser Text ist zu lang (eine Aufgabe hat höchstens 200 Zeichen, eine Überschrift 60, eine Notiz 20.000).";
    private const string ListFull = "Diese Liste ist voll (höchstens 150 Aufgaben). Lösche am PC zuerst eine Aufgabe.";
    private const string NotesFull = "Diese Karte ist voll (höchstens 12 Notizen). Lösche am PC zuerst eine Notiz.";
    private const string ListGone = "Diese Liste gibt es nicht mehr.";
    private const string TaskGone = "Diese Aufgabe gibt es nicht mehr.";

    private const string ProfileJson = """
    {
      "version": 1,
      "layouts": { "standard": [ { "id": "p1", "name": "Start", "widgets": [
        { "id": "w-list", "kind": "checklist", "x": 0, "y": 0, "w": 3, "h": 2, "config": { "lists": [
          { "id": "l1", "title": "Einkauf", "items": [ { "id": "i1", "text": "Milch", "done": false } ] },
          { "id": "l2", "title": "Garten", "items": [ { "id": "i2", "text": "Rasen", "done": true } ] } ] } },
        { "id": "w-empty", "kind": "checklist", "x": 3, "y": 0, "w": 3, "h": 2, "config": {} },
        { "id": "w-notes", "kind": "notes", "x": 6, "y": 0, "w": 3, "h": 2, "config": { "notes": [ { "id": "n1", "title": "Idee", "text": "Alt" } ] } },
        { "id": "w-hidden", "kind": "checklist", "x": 9, "y": 0, "w": 3, "h": 2, "config": { "lists": [ { "id": "l3", "title": "Privat", "items": [] } ] } }
      ] } ] },
      "deviceLayouts": [
        { "id": "auto-1", "name": "Handy", "form": "phone", "mode": "auto", "hidden": ["w-hidden"] },
        { "id": "custom-1", "name": "Tablet", "form": "tablet", "mode": "custom", "pages": [ { "id": "c1", "name": "Küche", "widgets": [
          { "id": "c-list", "kind": "checklist", "x": 0, "y": 0, "w": 3, "h": 2, "config": { "lists": [ { "id": "l1", "title": "Einkauf", "items": [] } ] } } ] } ] }
      ],
      "settings": { "language": "de" }
    }
    """;

    private static readonly string[] HostNames = Regex.Matches(Repository.ReadMainWindow(), @"^\s*\{\s*""([a-z]+(?:\.[A-Za-z]+){0,2})""\s*,", RegexOptions.Multiline)
        .Select(m => m.Groups[1].Value).Distinct(StringComparer.Ordinal).ToArray();

    private sealed class Caller(RemoteTier tier = RemoteTier.Control, RemoteScopes scopes = RemoteScopes.Notes, string? layoutId = "auto-1") : IRemoteCaller
    {
        public string SessionId => "s1";
        public RemoteDevice Device { get; } = new("d1", "Testgerät", "phone", tier, scopes, false, layoutId, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch);
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    private sealed class Host
    {
        public readonly List<(string Name, JsonObject Args)> Calls = [];
        /// <summary>What the table reported (RemoteHostHooks.Entry), each with the host's calls made so far.</summary>
        public readonly List<string> Reports = [];
        public JsonNode Profile = JsonNode.Parse(ProfileJson)!;
        public object? Answer = true;

        public RemoteCommandTable Table()
        {
            var commands = new BridgeCommands();
            foreach (var name in HostNames) commands.Add(name, args => { Calls.Add((name, (JsonObject)args.DeepClone())); return Answer; });
            return RemoteCommandTable.Build(commands, () => Profile, new RemoteHostHooks
            {
                Snapshot = () => [], ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
                Entry = (caller, what) => Reports.Add($"{caller.Device.Id}|{what}|{Calls.Count}"),
            });
        }

        /// <summary>The configuration of a widget on the Start page.</summary>
        public JsonObject Config(string id) => Profile["layouts"]!["standard"]![0]!["widgets"]!.AsArray().Single(w => (string)w!["id"]! == id)!["config"]!.AsObject();
    }

    private static JsonObject A(string json) => JsonNode.Parse(json)!.AsObject();
    private static JsonObject Args(params (string Name, string Value)[] fields) => new(fields.Select(f => KeyValuePair.Create<string, JsonNode?>(f.Name, f.Value)));

    /// <summary>The event the interface gets, with the PC's new ids replaced by their place ("item id" …) after a check that
    /// each is one the profile takes and none is used twice.</summary>
    private static string Shown(JsonObject args)
    {
        var copy = args.DeepClone().AsObject();
        var made = new HashSet<string>(StringComparer.Ordinal);
        void New(JsonNode? holder, string key, string place)
        {
            if (holder is not JsonObject o || o[key] is not JsonValue value || value.GetValue<string>() is not { Length: 36 } id) return;
            Assert.Matches(@"^[\w-]{1,64}$", id);
            Assert.True(made.Add(id));
            o[key] = place;
        }
        New(copy, "list", "new list");
        New(copy["item"], "id", "new item");
        New(copy["note"], "id", "new note");
        return copy.ToJsonString();
    }

    [Theory]
    [InlineData("""{"widget":"w-list","list":"l2","text":"Hecke"}""", """{"op":"task","widget":"w-list","list":"l2","item":{"id":"new item","text":"Hecke"}}""")]
    // Without a list the first one; none at all: the first task makes it.
    [InlineData("""{"widget":"w-list","text":"Brot"}""", """{"op":"task","widget":"w-list","list":"l1","item":{"id":"new item","text":"Brot"}}""")]
    [InlineData("""{"widget":"w-empty","text":"Brot"}""", """{"op":"task","widget":"w-empty","list":"new list","item":{"id":"new item","text":"Brot"},"listTitle":"Aufgaben"}""")]
    // One line, no control characters, nothing blank around it; anything else the device sends goes nowhere.
    [InlineData("""{"widget":"w-list","text":" \t Brot\r\nund\u2028Butter\u0000\u001b\u0085 ","op":"note","id":"x","item":{"id":"i1"},"config":{"lists":[]},"listTitle":"x"}""",
        """{"op":"task","widget":"w-list","list":"l1","item":{"id":"new item","text":"Brot und Butter"}}""")]
    public async Task A_task_reaches_the_interface_as_clean_text_with_ids_of_the_PC(string args, string entry)
    {
        var host = new Host { Answer = A("""{"list":"l1","id":"i9","more":"x"}""") };
        var answer = await host.Table().RunAsync(new Caller(), "lists.add", A(args));
        var call = Assert.Single(host.Calls);
        Assert.Equal(("lists.add", entry), (call.Name, Shown(call.Args)));
        Assert.Equal("""{"list":"l1","id":"i9"}""", answer!.ToJsonString());
        Assert.Equal("d1|task added|0", Assert.Single(host.Reports));
    }

    [Theory]
    [InlineData(true, "task ticked")]
    [InlineData(false, "task unticked")]
    public async Task A_tick_names_the_saved_task(bool done, string what)
    {
        var host = new Host();
        var answer = await host.Table().RunAsync(new Caller(), "lists.tick", A($$"""{"widget":"w-list","list":"l1","item":"i1","done":{{(done ? "true" : "false")}},"text":"Anders"}"""));
        Assert.Equal($$"""{"op":"tick","widget":"w-list","list":"l1","item":{"id":"i1","text":"Milch"},"done":{{(done ? "true" : "false")}}}""", Assert.Single(host.Calls).Args.ToJsonString());
        Assert.Equal("true", answer!.ToJsonString());
        Assert.Equal($"d1|{what}|0", Assert.Single(host.Reports));
    }

    [Theory]
    [InlineData("""{"widget":"w-notes","title":" Ein\nkauf ","text":" Milch\r\n\tBrot\u0007\n\n "}""", """{"op":"note","widget":"w-notes","note":{"id":"new note","title":"Ein kauf","text":"Milch\n\tBrot"}}""")]
    [InlineData("""{"widget":"w-notes","text":"Nur Text"}""", """{"op":"note","widget":"w-notes","note":{"id":"new note","title":"","text":"Nur Text"}}""")]
    [InlineData("""{"widget":"w-notes","title":"Nur Titel","text":""}""", """{"op":"note","widget":"w-notes","note":{"id":"new note","title":"Nur Titel","text":""}}""")]
    public async Task A_note_keeps_its_lines_and_its_heading_is_one_line(string args, string entry)
    {
        var host = new Host { Answer = A("""{"id":"n9"}""") };
        var answer = await host.Table().RunAsync(new Caller(), "notes.add", A(args));
        Assert.Equal(entry, Shown(Assert.Single(host.Calls).Args));
        Assert.Equal("""{"id":"n9"}""", answer!.ToJsonString());
        Assert.Equal("d1|note added|0", Assert.Single(host.Reports));
    }

    [Fact]
    public async Task Only_with_Bedienen_and_the_data_area_and_only_into_a_card_of_this_device()
    {
        var host = new Host();
        var table = host.Table();
        async Task Refuse(Caller caller, string method, string args) =>
            Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, method, A(args)))).Message);
        foreach (var (method, args) in new[]
        {
            ("lists.add", """{"widget":"w-list","text":"Brot"}"""), ("lists.tick", """{"widget":"w-list","list":"l1","item":"i1","done":true}"""),
            ("notes.add", """{"widget":"w-notes","text":"Text"}"""),
        })
        {
            await Refuse(new Caller(RemoteTier.View, RemoteScopes.All), method, args);
            await Refuse(new Caller(RemoteTier.Launch, RemoteScopes.All & ~RemoteScopes.Notes), method, args);
            // The tablet's own pages do not hold these cards.
            await Refuse(new Caller(layoutId: "custom-1"), method, args);
        }
        // Hidden on this device, on another device's page, of another kind, unknown.
        foreach (var widget in new[] { "w-hidden", "c-list", "w-notes", "w-gone" }) await Refuse(new Caller(), "lists.add", $$"""{"widget":"{{widget}}","text":"Brot"}""");
        await Refuse(new Caller(), "notes.add", """{"widget":"w-list","text":"Text"}""");
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
        await table.RunAsync(new Caller(layoutId: "custom-1"), "lists.add", A("""{"widget":"c-list","text":"Brot"}"""));
        Assert.Single(host.Calls);
    }

    [Fact]
    public async Task List_and_task_must_be_in_the_saved_profile()
    {
        var host = new Host();
        var table = host.Table();
        async Task<string> Fails(string method, string args) => (await Assert.ThrowsAsync<InvalidOperationException>(() => table.RunAsync(new Caller(), method, A(args)))).Message;
        // Not "nicht freigegeben": the card stays usable, only this list or task went meanwhile.
        Assert.Equal(ListGone, await Fails("lists.add", """{"widget":"w-list","list":"l3","text":"Brot"}"""));
        Assert.Equal(ListGone, await Fails("lists.add", """{"widget":"w-empty","list":"l1","text":"Brot"}"""));
        Assert.Equal(ListGone, await Fails("lists.tick", """{"widget":"w-list","list":"l3","item":"i1","done":true}"""));
        Assert.Equal(TaskGone, await Fails("lists.tick", """{"widget":"w-list","list":"l1","item":"i2","done":true}"""));
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
    }

    [Fact]
    public async Task Too_long_empty_or_no_text_is_refused_and_never_cut()
    {
        var host = new Host { Answer = A("""{"id":"n9"}""") };
        var table = host.Table();
        Task<JsonNode?> Run(string method, params (string, string)[] fields) => table.RunAsync(new Caller(), method, Args([("widget", method == "notes.add" ? "w-notes" : "w-list"), .. fields]));
        Assert.Equal(TooLong, (await Assert.ThrowsAsync<InvalidOperationException>(() => Run("lists.add", ("text", new string('a', 201))))).Message);
        Assert.Equal(TooLong, (await Assert.ThrowsAsync<InvalidOperationException>(() => Run("notes.add", ("title", new string('a', 61)), ("text", "b")))).Message);
        Assert.Equal(TooLong, (await Assert.ThrowsAsync<InvalidOperationException>(() => Run("notes.add", ("text", new string('a', 20_001))))).Message);
        foreach (var blank in new[] { "", " \n\t\u0000 " })
        {
            await Assert.ThrowsAsync<InvalidDataException>(() => Run("lists.add", ("text", blank)));
            await Assert.ThrowsAsync<InvalidDataException>(() => Run("notes.add", ("title", blank), ("text", blank)));
        }
        await Assert.ThrowsAsync<InvalidDataException>(() => Run("lists.add"));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(new Caller(), "lists.add", A("""{"widget":"w-list","text":{"a":1}}""")));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(new Caller(), "lists.tick", A("""{"widget":"w-list","list":"l1","item":"i1"}""")));
        Assert.Empty(host.Calls);
        // Exactly the longest, blanks around it not counted, passes as it is.
        await Run("lists.add", ("text", " " + new string('a', 200) + " "));
        await Run("notes.add", ("title", new string('ü', 60)), ("text", new string('a', 20_000)));
        Assert.Equal([200, 20_000], host.Calls.Select(c => ((string)(c.Args["item"] ?? c.Args["note"])!["text"]!).Length));
    }

    [Fact]
    public async Task A_full_card_says_so_and_nothing_is_pushed_out()
    {
        var host = new Host();
        var items = (JsonArray)host.Config("w-list")["lists"]![0]!["items"]!;
        while (items.Count < 150) items.Add(new JsonObject { ["id"] = "x" + items.Count, ["text"] = "a", ["done"] = true });
        var notes = (JsonArray)host.Config("w-notes")["notes"]!;
        while (notes.Count < 12) notes.Add(new JsonObject { ["id"] = "x" + notes.Count, ["title"] = "a", ["text"] = "" });
        var table = host.Table();
        Assert.Equal(ListFull, (await Assert.ThrowsAsync<InvalidOperationException>(() => table.RunAsync(new Caller(), "lists.add", A("""{"widget":"w-list","text":"Brot"}""")))).Message);
        Assert.Equal(NotesFull, (await Assert.ThrowsAsync<InvalidOperationException>(() => table.RunAsync(new Caller(), "notes.add", A("""{"widget":"w-notes","text":"Text"}""")))).Message);
        Assert.Empty(host.Calls);
        await table.RunAsync(new Caller(), "lists.add", A("""{"widget":"w-list","list":"l2","text":"Brot"}"""));
        await table.RunAsync(new Caller(), "lists.tick", A("""{"widget":"w-list","list":"l1","item":"i1","done":true}"""));
        Assert.Equal(2, host.Calls.Count);
    }

    [Fact]
    public void The_limits_are_those_of_the_PCs_cards_and_every_text_has_its_English()
    {
        var limits = Regex.Match(Repository.Read("src/ui/src/featureConfig.ts"), @"export const limits = \{([^}]*)\}").Groups[1].Value;
        int Limit(string name) => int.Parse(Regex.Match(limits, $@"\b{name}: ([\d_]+)").Groups[1].Value.Replace("_", ""));
        Assert.Equal((Limit("items"), Limit("itemText"), Limit("notes"), Limit("noteTitle"), Limit("noteText")),
            (RemoteCommandTable.MaxItems, RemoteCommandTable.MaxItemText, RemoteCommandTable.MaxNotes, RemoteCommandTable.MaxNoteTitle, RemoteCommandTable.MaxNoteText));
        var english = Repository.Read("src/ui/src/locales/en-host.ts");
        Assert.All(new[] { TooLong, ListFull, NotesFull, ListGone, TaskGone }, text => Assert.Contains($"\"{text}\":", english));
    }
}
