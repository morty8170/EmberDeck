using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Json.Nodes;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>Looking through the PC's Discord servers and their voice channels on a phone or tablet, joining one and keeping
/// it as a favourite (RemoteCommands.Discord.cs). Discord's answers here hold what Discord sends, so also what never leaves
/// the PC: real ids, text channels, topics. Invented servers.</summary>
public sealed class RemoteCommandsDiscordTests
{
    private const string PcOnly = "Nur am PC möglich.", NotGranted = "Für dieses Gerät nicht freigegeben.", LockedText = "Der PC ist gesperrt.";
    private static readonly System.Text.Json.JsonSerializerOptions Json = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private sealed class Caller(RemoteTier tier = RemoteTier.Control, RemoteScopes scopes = RemoteScopes.All, bool right = true, string session = "s1") : IRemoteCaller
    {
        public string SessionId => session;
        public RemoteDevice Device { get; } = new("d1", "Demo-Pixel", "phone", tier, scopes, false, null, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch) { DiscordControl = right };
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    /// <summary>The real command table over a host whose Discord knows two servers; "901" is the demo server.</summary>
    private sealed class Pc
    {
        public readonly List<string> Asked = [];
        public readonly List<string> Reports = [];
        public bool Locked, WithHook = true;
        public string Guilds = """{"guilds":[{"id":"902","name":"Zweiter Server","icon":null,"owner":"4711"},{"id":"901","name":"Demo-Server","icon":"data:image/png;base64,iVBORw0KGgo="}],"iconsPending":true}""";
        public string Channels = """
            {"channels":[{"id":"300","name":"regeln","type":0,"topic":"Geheimes Thema"},{"id":"301","name":"Lounge","type":2,"position":3,"guild_id":"901","bitrate":64000},
              {"id":"302","name":"Bühne","type":13,"topic":"Geheimes Thema"},{"id":"303","name":"Kategorie","type":4},{"id":"304","name":"news","type":5},{"id":"305","name":"forum","type":15}]}
            """;
        public JsonObject State = [];
        public JsonNode? Profile = JsonNode.Parse("""{"settings":{"discordFavorites":[{"id":"111","name":"Spiele","guildId":"902","guildName":"Zweiter Server"}]}}""");
        /// <summary>What the host does with "favorite": the interface writes it, and the profile is saved.</summary>
        public Func<JsonObject, Task<object?>> Favorite = _ => Task.FromResult<object?>(true);
        /// <summary>The host's "discord.members" (DiscordMembersTests), by real ids.</summary>
        public string Members = "null";

        public RemoteCommandTable Table()
        {
            var host = new BridgeCommands();
            foreach (var name in RemoteCommandTable.Names)
                host.Add(name, async args =>
                {
                    Asked.Add(args.ToJsonString(Json));
                    if (name == "discord.members") return JsonNode.Parse(Members);
                    return args["action"]?.GetValue<string>() switch
                    {
                        "servers" => JsonNode.Parse(Guilds),
                        "channels" => JsonNode.Parse(Channels),
                        "favorite" => await Favorite((JsonObject)args),
                        // Discord's own answer to "join": the whole channel.
                        _ => JsonNode.Parse("""{"id":"301","topic":"Geheimes Thema"}"""),
                    };
                });
            return RemoteCommandTable.Build(host, () => Profile, new RemoteHostHooks
            {
                Snapshot = () => State, ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
                SessionLocked = () => Locked, DiscordAction = WithHook ? (caller, action) => Reports.Add($"{caller.Device.Id} {action}") : null,
            });
        }
    }

    private readonly Pc _pc = new();
    private readonly Caller _phone = new();

    private static async Task<JsonNode> Ask(RemoteCommandTable table, IRemoteCaller caller, string args) =>
        (await table.RunAsync(caller, "discord.action", JsonNode.Parse(args)))!;
    private static async Task<string> Refused(RemoteCommandTable table, IRemoteCaller caller, string args) =>
        (await Assert.ThrowsAsync<RemoteRefused>(() => Ask(table, caller, args))).Message;
    private static async Task Invalid(RemoteCommandTable table, IRemoteCaller caller, string args, string field = "id") =>
        Assert.Equal("Ungültige Anfrage: " + field, (await Assert.ThrowsAsync<InvalidDataException>(() => Ask(table, caller, args))).Message);
    private static string With(string action, string id, string more = "") => $$"""{"action":"{{action}}","id":"{{id}}"{{more}}}""";
    private static string S(JsonNode? node) => node!.GetValue<string>();

    /// <summary>The handle this caller got for the demo server.</summary>
    private static async Task<string> DemoServer(RemoteCommandTable table, IRemoteCaller caller) =>
        S((await Ask(table, caller, """{"action":"servers"}"""))["guilds"]!.AsArray().Single(g => S(g!["name"]) == "Demo-Server")!["id"]);
    /// <summary>The handles this caller got for the voice channels of the demo server, by name.</summary>
    private static async Task<Dictionary<string, string>> DemoChannels(RemoteCommandTable table, IRemoteCaller caller) =>
        (await Ask(table, caller, With("channels", await DemoServer(table, caller))))["channels"]!.AsArray().ToDictionary(c => S(c!["name"]), c => S(c!["id"]));

    /* ---------------- looking through ---------------- */

    [Fact]
    public async Task The_servers_come_in_discords_order_with_a_handle_a_name_and_a_picture()
    {
        var table = _pc.Table();
        var answer = await Ask(table, _phone, """{"action":"servers","id":"901","value":5}""");
        var guilds = answer["guilds"]!.AsArray();
        Assert.Equal(["Zweiter Server|null", "Demo-Server|\"data:image/png;base64,iVBORw0KGgo=\""], guilds.Select(g => $"{g!["name"]}|{g["icon"]?.ToJsonString(Json) ?? "null"}"));
        Assert.All(guilds, g => Assert.Equal(["id", "name", "icon"], g!.AsObject().Select(p => p.Key)));
        Assert.All(guilds, g => Assert.StartsWith("h", S(g!["id"])));
        Assert.True(answer["iconsPending"]!.GetValue<bool>());
        foreach (var real in new[] { "901", "902", "4711" }) Assert.DoesNotContain(real, answer.ToJsonString(Json));
        // The question goes to the PC built anew, and nothing happens there: no report.
        Assert.Equal(["""{"action":"servers"}"""], _pc.Asked);
        Assert.Empty(_pc.Reports);
        // The next look (the pictures are complete now): the same servers have the same handles.
        _pc.Guilds = _pc.Guilds.Replace("true", "false");
        var again = await Ask(table, _phone, """{"action":"servers"}""");
        Assert.False(again["iconsPending"]!.GetValue<bool>());
        Assert.Equal(guilds.Select(g => S(g!["id"])), again["guilds"]!.AsArray().Select(g => S(g!["id"])));
    }

    [Fact]
    public async Task A_server_shows_its_voice_channels_and_stages_only()
    {
        var table = _pc.Table();
        var answer = await Ask(table, _phone, With("channels", await DemoServer(table, _phone)));
        // The same handle as everywhere in this session, so the device finds the call it is in and its favourites again.
        string lounge = _phone.Handles.Handle(RemoteHandles.DiscordChannel, "301"), stage = _phone.Handles.Handle(RemoteHandles.DiscordChannel, "302");
        Assert.Equal($$"""{"channels":[{"id":"{{lounge}}","name":"Lounge","type":2},{"id":"{{stage}}","name":"Bühne","type":13}]}""", answer.ToJsonString(Json));
        Assert.Equal("""{"action":"channels","id":"901"}""", _pc.Asked[^1]);
        Assert.Empty(_pc.Reports);
    }

    [Fact]
    public async Task The_server_of_the_call_opens_without_a_look_at_the_list_of_all()
    {
        // By the handle the state has for it (RemoteProjection: voice.guild), also where no channel of it is a favourite.
        _pc.State = JsonNode.Parse("""{"discord":{"ready":true,"voice":{"id":"301","guild":{"id":"901","name":"Demo-Server","icon":null}}}}""")!.AsObject();
        var table = _pc.Table();
        var server = S(RemoteProjection.Snapshot(_pc.State, RemoteScopes.All, _phone.Handles, "/m/CAP")["discord"]!["voice"]!["guild"]!["id"]);
        var channels = (await Ask(table, _phone, With("channels", server)))["channels"]!.AsArray();
        Assert.Equal(["Lounge", "Bühne"], channels.Select(c => S(c!["name"])));
        Assert.Equal(["""{"action":"channels","id":"901"}"""], _pc.Asked);
        // One of them becomes a favourite with the server's name, as if it came from the list.
        await Ask(table, _phone, With("favorite", S(channels[0]!["id"]), ""","on":true"""));
        Assert.Contains(""""guildId":"901","guildName":"Demo-Server"""", _pc.Asked[^1], StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_server_opens_only_by_the_handle_this_session_got_for_it()
    {
        var table = _pc.Table();
        var other = new Caller(session: "s2");
        var theirs = await DemoServer(table, other);
        _pc.Asked.Clear();
        // The real id, another session's handle, a handle of another kind for the same id, none, and no text.
        foreach (var id in new[] { "901", theirs, _phone.Handles.Handle(RemoteHandles.DiscordChannel, "901"), "" })
            await Invalid(table, _phone, With("channels", id));
        await Invalid(table, _phone, """{"action":"channels"}""");
        await Invalid(table, _phone, """{"action":"channels","id":901}""");
        Assert.Empty(_pc.Asked);
    }

    [Theory]
    [InlineData("servers")]
    [InlineData("channels")]
    [InlineData("join")]
    [InlineData("favorite")]
    public async Task Without_the_right_the_level_or_the_data_area_there_is_nothing(string action)
    {
        var table = _pc.Table();
        foreach (var caller in new[] { new Caller(right: false), new Caller(RemoteTier.Launch, right: false), new Caller(RemoteTier.View), new Caller(scopes: RemoteScopes.All & ~RemoteScopes.DiscordVoice) })
        {
            // Even with handles that would be right.
            var id = caller.Handles.Handle(action == "channels" ? RemoteHandles.DiscordGuild : RemoteHandles.DiscordChannel, action == "channels" ? "901" : "111");
            Assert.Equal(NotGranted, await Refused(table, caller, With(action, id, ""","on":true""")));
        }
        Assert.Empty(_pc.Asked);
        Assert.Empty(_pc.Reports);
    }

    [Fact]
    public async Task While_Windows_is_locked_nothing_is_shown_joined_or_kept()
    {
        var table = _pc.Table();
        var server = await DemoServer(table, _phone);
        var lounge = (await DemoChannels(table, _phone))["Lounge"];
        _pc.Asked.Clear();
        _pc.Locked = true;
        foreach (var args in new[] { """{"action":"servers"}""", With("channels", server), With("join", lounge), With("favorite", lounge, ""","on":true"""), With("favorite", lounge, ""","on":false""") })
            Assert.Equal(LockedText, await Refused(table, _phone, args));
        Assert.Empty(_pc.Asked);
        Assert.Empty(_pc.Reports);
        // A host without the report keeps Discord on the PC, its lists too.
        _pc.Locked = false;
        _pc.WithHook = false;
        foreach (var args in new[] { """{"action":"servers"}""", With("channels", _phone.Handles.Handle(RemoteHandles.DiscordGuild, "901")) })
            Assert.Equal(PcOnly, await Refused(_pc.Table(), _phone, args));
        Assert.Empty(_pc.Asked);
    }

    /* ---------------- joining ---------------- */

    [Fact]
    public async Task A_device_joins_a_channel_it_was_shown_also_out_of_another_call()
    {
        _pc.State = JsonNode.Parse("""{"discord":{"ready":true,"user":{"id":"500"},"voice":{"id":"888","name":"Woanders","voice_states":[]}}}""")!.AsObject();
        var table = _pc.Table();
        foreach (var (_, handle) in await DemoChannels(table, _phone)) Assert.Equal("true", (await Ask(table, _phone, With("join", handle))).ToJsonString());
        Assert.Equal(["""{"action":"join","id":"301"}""", """{"action":"join","id":"302"}"""], _pc.Asked[^2..]);
        Assert.Equal(["d1 join", "d1 join"], _pc.Reports);
    }

    [Fact]
    public async Task What_the_session_was_not_shown_it_cannot_join()
    {
        var table = _pc.Table();
        string Channel(IRemoteCaller caller, string id) => caller.Handles.Handle(RemoteHandles.DiscordChannel, id);
        // Before it looked: not even with a handle for the channel (the state gives one for the call the PC is in).
        await Invalid(table, _phone, With("join", Channel(_phone, "301")));
        var shown = await DemoChannels(table, _phone);
        // Another session was not shown it, with its own handle or with this one's.
        var other = new Caller(session: "s2");
        await Invalid(table, other, With("join", Channel(other, "301")));
        await Invalid(table, other, With("join", shown["Lounge"]));
        // A text channel and a category of the same server, a channel of a server it did not open, the server itself.
        foreach (var id in new[] { "300", "303", "304", "305", "999", "901" }) await Invalid(table, _phone, With("join", Channel(_phone, id)));
        await Invalid(table, _phone, With("join", _phone.Handles.Handle(RemoteHandles.DiscordGuild, "301")));
        await Invalid(table, _phone, With("join", "301"));
        Assert.DoesNotContain(_pc.Asked, asked => asked.Contains("join", StringComparison.Ordinal));
        // A channel the server no longer has goes with the next look at it; the others stay.
        _pc.Channels = """{"channels":[{"id":"302","name":"Bühne","type":13}]}""";
        await DemoChannels(table, _phone);
        await Invalid(table, _phone, With("join", shown["Lounge"]));
        await Ask(table, _phone, With("join", shown["Bühne"]));
        Assert.Equal("""{"action":"join","id":"302"}""", _pc.Asked[^1]);
    }

    /* ---------------- favourites ---------------- */

    [Fact]
    public async Task A_channel_becomes_a_favourite_of_the_pc_and_the_device_gets_the_new_list()
    {
        // The interface writes it (DeviceEntries.cs); here the saved profile holds it when the host answers.
        _pc.Favorite = args =>
        {
            var favorites = _pc.Profile!["settings"]!["discordFavorites"]!.AsArray();
            if (args["entry"]!["on"]!.GetValue<bool>()) favorites.Add(args["entry"]!["channel"]!.DeepClone());
            else favorites.Remove(favorites.Single(f => S(f!["id"]) == S(args["entry"]!["channel"]!["id"])));
            return Task.FromResult<object?>(true);
        };
        var table = _pc.Table();
        var lounge = (await DemoChannels(table, _phone))["Lounge"];
        var answer = await Ask(table, _phone, With("favorite", lounge, ""","on":true,"name":"Vom Gerät","guildName":"Vom Gerät" """));
        // Name and server come from what Discord said, never from the device.
        Assert.Equal("""{"action":"favorite","entry":{"op":"discordFavorite","on":true,"channel":{"id":"301","name":"Lounge","guildId":"901","guildName":"Demo-Server"}}}""", _pc.Asked[^1]);
        var games = _phone.Handles.Handle(RemoteHandles.DiscordChannel, "111");
        Assert.Equal($$"""{"channels":[{"id":"{{games}}","name":"Spiele","guildName":"Zweiter Server"},{"id":"{{lounge}}","name":"Lounge","guildName":"Demo-Server"}]}""", answer.ToJsonString(Json));
        Assert.Equal(answer.ToJsonString(Json), (await Ask(table, _phone, """{"action":"favorites"}""")).ToJsonString(Json));
        // Taken away again, and one of the PC's own: by the handle from the list.
        await Ask(table, _phone, With("favorite", games, ""","on":false"""));
        Assert.Equal("""{"action":"favorite","entry":{"op":"discordFavorite","on":false,"channel":{"id":"111"}}}""", _pc.Asked[^1]);
        Assert.Equal("""{"channels":[]}""", (await Ask(table, _phone, With("favorite", lounge, ""","on":false"""))).ToJsonString(Json));
        Assert.Equal(["d1 favorite on", "d1 favorite off", "d1 favorite off"], _pc.Reports);
    }

    [Fact]
    public async Task Only_a_channel_the_session_was_shown_becomes_a_favourite()
    {
        var table = _pc.Table();
        var other = new Caller(session: "s2");
        var theirs = (await DemoChannels(table, other))["Lounge"];
        _pc.Asked.Clear();
        foreach (var id in new[] { "301", theirs, _phone.Handles.Handle(RemoteHandles.DiscordChannel, "301"), _phone.Handles.Handle(RemoteHandles.DiscordChannel, "300"), _phone.Handles.Handle(RemoteHandles.DiscordGuild, "901") })
            await Invalid(table, _phone, With("favorite", id, ""","on":true"""));
        // Yes or no, nothing else and never a toggle.
        var games = _phone.Handles.Handle(RemoteHandles.DiscordChannel, "111");
        foreach (var on in new[] { "", ""","on":"true" """, ""","on":1""", ""","on":null""" }) await Invalid(table, _phone, With("favorite", games, on), "on");
        Assert.Empty(_pc.Asked);
        Assert.Empty(_pc.Reports);
    }

    [Fact]
    public async Task Twelve_favourites_are_enough_and_one_that_is_kept_already_stays()
    {
        var full = new JsonArray(Enumerable.Range(1, 12).Select(i => (JsonNode)new JsonObject { ["id"] = $"{400 + i}", ["name"] = $"Kanal {i}", ["guildId"] = "902", ["guildName"] = "Zweiter Server" }).ToArray());
        _pc.Profile = new JsonObject { ["settings"] = new JsonObject { ["discordFavorites"] = full } };
        var table = _pc.Table();
        var lounge = (await DemoChannels(table, _phone))["Lounge"];
        _pc.Asked.Clear();
        Assert.Equal("Es sind schon 12 Favoriten gemerkt. Entferne zuerst einen.", await Refused(table, _phone, With("favorite", lounge, ""","on":true""")));
        Assert.Empty(_pc.Asked);
        Assert.Empty(_pc.Reports);
        // Two devices at once: one that is there already, one that is gone already – the device gets the list as it is.
        var twelfth = _phone.Handles.Handle(RemoteHandles.DiscordChannel, "412");
        Assert.Equal(12, (await Ask(table, _phone, With("favorite", twelfth, ""","on":true""")))["channels"]!.AsArray().Count);
        Assert.Equal(12, (await Ask(table, _phone, With("favorite", lounge, ""","on":false""")))["channels"]!.AsArray().Count);
        // The numbers are the interface's own.
        var profile = Repository.Read("src/ui/src/profile.ts");
        Assert.Contains($"list.length <= {RemoteCommandTable.MaxDiscordFavorites} && list.every(validFavorite)", profile);
        Assert.Contains($"f.name.length <= {RemoteCommandTable.MaxDiscordName} && typeof f.guildName === \"string\" && f.guildName.length <= {RemoteCommandTable.MaxDiscordName}", profile);
    }

    [Fact]
    public async Task A_favourite_goes_through_the_window_to_the_interface_and_never_to_Discord()
    {
        // The window without its constructor: its Discord connection is null, so a favourite that went there would fail.
        var window = (MainWindow)RuntimeHelpers.GetUninitializedObject(typeof(MainWindow));
        var asked = new List<string>();
        DeviceEntries? entries = null;
        entries = new DeviceEntries(entry =>
        {
            asked.Add(entry.ToJsonString(Json));
            // The interface (devices/deviceEntries.ts) writes it and saves; the host then tells the ones that wait.
            _pc.Profile!["settings"]!["discordFavorites"]!.AsArray().Add(entry["channel"]!.DeepClone());
            entries!.Saved(_pc.Profile);
        }, () => null, TimeSpan.FromSeconds(30));
        const BindingFlags inside = BindingFlags.Instance | BindingFlags.NonPublic;
        typeof(MainWindow).GetField("_deviceEntries", inside)!.SetValue(window, entries);
        _pc.Favorite = args => (Task<object?>)typeof(MainWindow).GetMethod("DiscordActionAsync", inside)!.Invoke(window, [args])!;
        var table = _pc.Table();
        var stage = (await DemoChannels(table, _phone))["Bühne"];
        var answer = await Ask(table, _phone, With("favorite", stage, ""","on":true"""));
        Assert.Equal(["""{"op":"discordFavorite","on":true,"channel":{"id":"302","name":"Bühne","guildId":"901","guildName":"Demo-Server"}}"""], asked);
        Assert.Equal(["Spiele", "Bühne"], answer["channels"]!.AsArray().Select(c => S(c!["name"])));
    }

    /* ---------------- who sits in a channel ("discord.members") ---------------- */

    private static string Of(params string[] handles) => new JsonObject { ["ids"] = new JsonArray([.. handles.Select(h => (JsonNode)h)]) }.ToJsonString();

    [Fact]
    public async Task Who_sits_in_a_channel_reaches_a_device_with_the_area_alone_by_handles()
    {
        // "Nur ansehen" without "Discord bedienen", like the people of the PC's call; also while Windows is locked, like those.
        var viewer = new Caller(RemoteTier.View, RemoteScopes.DiscordVoice, right: false);
        _pc.Locked = true;
        _pc.Members = """
            {"channels":{"301":{"count":3,"topic":"Geheimes Thema","people":[{"id":"501","name":"Bea\u0007 B","mute":true,"deaf":false,"avatarData":"data:image/png;base64,iVBORw0KGgo=","email":"x"},
              {"id":"502","name":"file: Max","mute":false,"deaf":true,"avatarData":"https://cdn.discordapp.com/avatars/502/a.png"},{"id":"kein","name":"Ohne"}]},"302":null,"999":{"count":1,"people":[]}}}
            """;
        var table = _pc.Table();
        string lounge = viewer.Handles.Handle(RemoteHandles.DiscordChannel, "301"), stage = viewer.Handles.Handle(RemoteHandles.DiscordChannel, "302");
        var answer = (await table.RunAsync(viewer, "discord.members", JsonNode.Parse(Of(lounge, stage))))!;
        // The same handles as in the call and among the favourites; a name on one line; pictures only embedded.
        string bea = viewer.Handles.Handle(RemoteHandles.DiscordUser, "501"), max = viewer.Handles.Handle(RemoteHandles.DiscordUser, "502");
        Assert.Equal($$$"""{"channels":{"{{{lounge}}}":{"count":3,"people":[{"id":"{{{bea}}}","name":"Bea B","mute":true,"deaf":false,"avatarData":"data:image/png;base64,iVBORw0KGgo="},{"id":"{{{max}}}","name":"Max","mute":false,"deaf":true}]},"{{{stage}}}":null}}""", answer.ToJsonString(Json));
        Assert.Equal("""{"ids":["301","302"],"pictures":true}""", Assert.Single(_pc.Asked));
        foreach (var real in new[] { "301", "302", "501", "502", "999", "Geheim" }) Assert.DoesNotContain(real, answer.ToJsonString(Json));
        // Looking leaves no line in the trail; the pictures can be left out.
        Assert.Empty(_pc.Reports);
        await table.RunAsync(viewer, "discord.members", new JsonObject { ["ids"] = new JsonArray(lounge), ["pictures"] = false, ["shown"] = true });
        Assert.Equal("""{"ids":["301"],"pictures":false}""", _pc.Asked[^1]);
    }

    [Fact]
    public async Task Without_the_area_or_with_a_channel_of_somebody_else_nothing_is_asked()
    {
        var table = _pc.Table();
        foreach (var caller in new[] { new Caller(scopes: RemoteScopes.All & ~RemoteScopes.DiscordVoice), new Caller(RemoteTier.Launch, RemoteScopes.None) })
            Assert.Equal(NotGranted, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, "discord.members", JsonNode.Parse(Of(caller.Handles.Handle(RemoteHandles.DiscordChannel, "301")))))).Message);
        var mine = _phone.Handles.Handle(RemoteHandles.DiscordChannel, "301");
        var other = new Caller(session: "s2");
        // The real id, another session's handle, one of another kind; one wrong one refuses the whole question; at most twelve.
        foreach (var ids in new[] { Of("301"), Of(mine, "301"), Of(mine, other.Handles.Handle(RemoteHandles.DiscordChannel, "301")), Of(_phone.Handles.Handle(RemoteHandles.DiscordUser, "301")),
                     Of([.. Enumerable.Range(1, 13).Select(i => _phone.Handles.Handle(RemoteHandles.DiscordChannel, i.ToString()))]), "{}", """{"ids":"x"}""", """{"ids":[5]}""" })
            Assert.Equal("Ungültige Anfrage: ids", (await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(_phone, "discord.members", JsonNode.Parse(ids)))).Message);
        Assert.Empty(_pc.Asked);
        // Nothing readable from the host: nobody can say, never an error.
        Assert.Equal($$$"""{"channels":{"{{{mine}}}":null}}""", (await table.RunAsync(_phone, "discord.members", JsonNode.Parse(Of(mine))))!.ToJsonString());
    }

    [Fact]
    public async Task Twelve_full_channels_never_make_a_huge_message()
    {
        var worst = Png(96, 96, clear: true);
        var people = new JsonArray([.. Enumerable.Range(1, 60).Select(i => (JsonNode)new JsonObject { ["id"] = $"{500 + i}", ["name"] = new string('n', 300), ["mute"] = false, ["deaf"] = false, ["avatarData"] = worst })]);
        _pc.Members = new JsonObject { ["channels"] = new JsonObject(Enumerable.Range(1, 12).Select(i => KeyValuePair.Create($"{300 + i}", (JsonNode?)new JsonObject { ["count"] = 60, ["people"] = people.DeepClone() }))) }.ToJsonString();
        var answer = (await _pc.Table().RunAsync(_phone, "discord.members", JsonNode.Parse(Of([.. Enumerable.Range(1, 12).Select(i => _phone.Handles.Handle(RemoteHandles.DiscordChannel, $"{300 + i}"))]))))!;
        Assert.All(answer["channels"]!.AsObject(), c => Assert.Equal((60, DiscordConnection.MaxMembers), (c.Value!["count"]!.GetValue<int>(), c.Value["people"]!.AsArray().Count)));
        Assert.All(answer["channels"]!.AsObject(), c => Assert.All(c.Value!["people"]!.AsArray(), p => Assert.Equal(RemoteCommandTable.MaxDiscordName, S(p!["name"]).Length)));
        Assert.InRange(answer.ToJsonString().Length, RemoteServerIcons.Room / 2, RemoteServerIcons.Room + 100_000);
    }

    /* ---------------- limits ---------------- */

    [Fact]
    public async Task Lists_and_names_have_an_end_and_odd_entries_are_left_out()
    {
        string Text(string text) => JsonValue.Create(text)!.ToJsonString();
        string long100 = new('n', 100), smiley = "\U0001F600";
        // Discord's own limits (200 servers, 500 channels, 100 characters) hold whatever comes.
        _pc.Guilds = $$"""{"guilds":[{"id":"901","name":"Demo-Server"},{"id":"abc","name":"Keine Zahl"},{"id":901,"name":"Zahl"},{"name":"Ohne"},"Text",null,{"id":"{{new string('9', 21)}}","name":"Zu lang"},"""
            + string.Join(",", Enumerable.Range(1000, 250).Select(i => $$"""{"id":"{{i}}","name":{{Text(long100 + "zu lang")}}}""")) + "]}";
        _pc.Channels = $$"""{"channels":[{"id":"1","name":{{Text("Zeile\r\neins\u0007")}},"type":2},{"id":"2","name":{{Text(long100[1..] + smiley)}},"type":2},{"id":"3","type":2},{"id":"x","name":"Kaputt","type":2},{"id":"4","name":"Text","type":"2"},"""
            + string.Join(",", Enumerable.Range(1000, 600).Select(i => $$"""{"id":"{{i}}","name":"Kanal","type":2}""")) + "]}";
        var table = _pc.Table();
        var guilds = (await Ask(table, _phone, """{"action":"servers"}"""))["guilds"]!.AsArray();
        Assert.Equal(RemoteCommandTable.MaxDiscordServers, guilds.Count);
        Assert.Equal(["Demo-Server", long100], guilds.Select(g => S(g!["name"])).Distinct());
        var channels = (await Ask(table, _phone, With("channels", S(guilds[0]!["id"]))))["channels"]!.AsArray();
        Assert.Equal(RemoteCommandTable.MaxDiscordChannels, channels.Count);
        // One line without control characters; a character made of two is never cut in half; a missing name is empty.
        Assert.Equal(["Zeile eins", long100[1..], "", "Kanal"], channels.Select(c => S(c!["name"])).Distinct());
        // Nothing readable at all: empty lists.
        _pc.Guilds = "null";
        _pc.Channels = """{"channels":5}""";
        Assert.Equal("""{"guilds":[],"iconsPending":false}""", (await Ask(table, _phone, """{"action":"servers"}""")).ToJsonString());
        Assert.Equal("""{"channels":[]}""", (await Ask(table, _phone, With("channels", S(guilds[0]!["id"])))).ToJsonString());
    }

    [Theory]
    [InlineData("File: Upload", "Upload")]
    [InlineData("file:https://media.emberdeck.local/a.png", "//media.emberdeck.local/a.png")]
    [InlineData("https://example.com", "https://example.com")]
    public async Task A_name_that_looks_like_an_address_of_the_pc_never_goes_missing(string name, string shown)
    {
        // The answers' last line removes such texts whole (RemoteProjection.Answer); the device would get no name.
        _pc.Channels = $$"""{"channels":[{"id":"301","name":"{{name}}","type":2}]}""";
        Assert.Equal([shown], (await DemoChannels(_pc.Table(), _phone)).Keys);
    }

    private static readonly Random Noise = new(7);
    /// <summary>A PNG of random dots (the worst a picture can be), <paramref name="clear"/> with one transparent dot.</summary>
    private static string Png(int width, int height, bool clear = false)
    {
        var pixels = new byte[width * height * 4];
        Noise.NextBytes(pixels);
        for (var alpha = 3; alpha < pixels.Length; alpha += 4) pixels[alpha] = 255;
        if (clear) pixels[^1] = 0;
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(BitmapSource.Create(width, height, 96, 96, PixelFormats.Bgra32, null, pixels, width * 4)));
        using var stream = new MemoryStream();
        encoder.Save(stream);
        return "data:image/png;base64," + Convert.ToBase64String(stream.ToArray());
    }

    [Fact]
    public void A_server_picture_gets_small_without_getting_worse_and_stays_when_it_cannot()
    {
        string opaque = Png(96, 96), clear = Png(96, 96, clear: true);
        var sent = Assert.Single(RemoteServerIcons.ForDevice([opaque]))!;
        Assert.StartsWith("data:image/jpeg;base64,", sent);
        Assert.True(sent.Length < opaque.Length / 2, $"{sent.Length} of {opaque.Length}");
        var frame = BitmapDecoder.Create(new MemoryStream(Convert.FromBase64String(sent[(sent.IndexOf(',') + 1)..])), BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames[0];
        Assert.Equal((96, 96), (frame.PixelWidth, frame.PixelHeight));
        // A JPEG has no transparent parts; a picture Windows cannot read may be one the device's browser can.
        const string unknown = "data:image/webp;base64,AAAA";
        Assert.Equal([clear, unknown, null], RemoteServerIcons.ForDevice([clear, unknown, null]));
        // Only embedded pictures, never an address, a drawing with code or a text.
        Assert.Equal([null, null, null, null], RemoteServerIcons.ForDevice(["https://cdn.discordapp.com/icons/901/a.png", "data:image/svg+xml;base64,AAAA", "data:text/html;base64,AAAA", "C:\\a.png"]));
    }

    [Fact]
    public void Two_hundred_servers_never_make_a_huge_message()
    {
        // Transparent pictures of random dots cannot get smaller: the room ends before the list does, a normal one fits.
        var worst = Png(96, 96, clear: true);
        Assert.True(worst.Length < RemoteServerIcons.Each, $"{worst.Length}");
        var sent = RemoteServerIcons.ForDevice(Enumerable.Repeat(worst, RemoteCommandTable.MaxDiscordServers));
        Assert.Equal(RemoteCommandTable.MaxDiscordServers, sent.Count);
        var with = sent.TakeWhile(picture => picture != null).Count();
        Assert.Equal(RemoteServerIcons.Room / worst.Length, with);
        Assert.All(sent.Skip(with), Assert.Null);
        Assert.InRange(sent.Sum(picture => picture?.Length ?? 0), 1, RemoteServerIcons.Room);
        // One that is too large alone has none and takes no room from the others.
        var large = Png(200, 200, clear: true);
        Assert.True(large.Length > RemoteServerIcons.Each);
        Assert.Equal([null, worst], RemoteServerIcons.ForDevice([large, worst]));
    }
}
