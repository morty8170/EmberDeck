using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit.Abstractions;

namespace EmberDeck.Tests;

/// <summary>Who sits in a voice channel ("discord.members") against a fake Discord pipe: what is told, how rarely Discord is
/// asked, and that nothing but this one question goes out. People and channels are invented.</summary>
public sealed class DiscordMembersTests
{
    private static readonly System.Text.Json.JsonSerializerOptions Json = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private DateTimeOffset _now = new(2026, 12, 31, 20, 0, 0, TimeSpan.Zero);

    private static readonly byte[] Png = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");
    private static FakeHttp Http() => new(request => Task.FromResult(request.RequestUri!.Host == "cdn.discordapp.com"
        ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Png) { Headers = { ContentType = new MediaTypeHeaderValue("image/png") } } }
        : FakeHttp.Json(new { access_token = "token-of-the-test", expires_in = 3600 })));
    private static FakeScope Scope(FakeHttp http)
    {
        var scope = new FakeScope(http);
        scope.Secrets["discord-id"] = "123456789012345678";
        scope.Secrets["discord-secret"] = "secret-of-the-test-app";
        return scope;
    }
    private DiscordConnection Connection(FakeDiscord fake) => new() { PipePrefix = fake.Prefix, Clock = () => _now };

    private static JsonObject Member(string id, string name, string voice = "{}", string? nick = null, string? avatar = null) => new()
    {
        ["nick"] = nick, ["mute"] = false, ["volume"] = 100, ["voice_state"] = JsonNode.Parse(voice),
        ["user"] = new JsonObject { ["id"] = id, ["username"] = name.ToLowerInvariant(), ["global_name"] = name, ["avatar"] = avatar, ["discriminator"] = "0", ["bot"] = false },
    };
    private static JsonObject Voice(string id, params JsonObject[] members) => new()
    {
        ["id"] = id, ["guild_id"] = "901", ["name"] = "Lounge", ["type"] = 2, ["topic"] = "Geheimes Thema", ["bitrate"] = 64000, ["position"] = 3, ["user_limit"] = 0,
        ["voice_states"] = new JsonArray([.. members]), ["messages"] = new JsonArray(new JsonObject { ["content"] = "Geheime Nachricht" }),
    };
    private static int Asked(FakeDiscord fake, string? channel = null) =>
        fake.Received.Count(c => c["cmd"]!.GetValue<string>() == "GET_CHANNEL" && (channel == null || c["args"]!["channel_id"]!.GetValue<string>() == channel));

    [Fact]
    public async Task People_come_with_their_name_and_whether_they_speak_and_hear_and_nothing_else_of_the_channel()
    {
        using var scope = Scope(Http());
        await using var fake = new FakeDiscord
        {
            Channel = id => id switch
            {
                "301" => Voice(id, Member("11", "Alex", """{"self_mute":true}"""), Member("12", "Robin", """{"self_deaf":true}""", nick: "Rob"), Member("13", "Sam", """{"suppress":true}"""), Member("14", "Kim")),
                "302" => Voice(id),
                "303" => new JsonObject { ["id"] = id, ["type"] = 0, ["voice_states"] = new JsonArray(), ["messages"] = new JsonArray() },
                "304" => new JsonObject { ["id"] = id, ["type"] = 2, ["name"] = "Ohne Angabe" },
                _ => null,
            },
        };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        var channels = (await discord.MembersAsync(["301", "302", "303", "304", "305"], shown: true))["channels"]!;
        Assert.Equal("""{"count":4,"people":[{"id":"11","name":"Alex","mute":true,"deaf":false},{"id":"12","name":"Rob","mute":true,"deaf":true},{"id":"13","name":"Sam","mute":true,"deaf":false},{"id":"14","name":"Kim","mute":false,"deaf":false}]}""",
            channels["301"]!.ToJsonString(Json));
        // Nobody there is an answer; a text channel, one Discord says nothing about and one it refuses are none.
        Assert.Equal("""{"count":0,"people":[]}""", channels["302"]!.ToJsonString());
        Assert.Equal(["303", "304", "305"], channels.AsObject().Where(c => c.Value == null).Select(c => c.Key));
        Assert.DoesNotContain("Geheim", channels.ToJsonString(Json));
        // Only this one question; no subscription to any of these channels.
        Assert.DoesNotContain(fake.Received, c => c["cmd"]!.GetValue<string>() is "SUBSCRIBE" or "SELECT_VOICE_CHANNEL" && c["args"]?["channel_id"] != null);
    }

    [Fact]
    public async Task Discord_is_asked_once_in_a_few_seconds_whoever_looks_and_rarely_about_what_it_refuses()
    {
        using var scope = Scope(Http());
        await using var fake = new FakeDiscord { Channel = id => id == "301" ? Voice(id, Member("11", "Alex")) : null };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        // The panel and two phones at the same moment.
        await Task.WhenAll(Enumerable.Range(0, 3).Select(_ => discord.MembersAsync(["301", "305"], shown: true)));
        Assert.Equal((1, 1), (Asked(fake, "301"), Asked(fake, "305")));
        _now += DiscordConnection.MembersFresh - TimeSpan.FromMilliseconds(1);
        await discord.MembersAsync(["301"], shown: true);
        Assert.Equal(1, Asked(fake, "301"));
        _now += TimeSpan.FromMilliseconds(2);
        await discord.MembersAsync(["301", "305"], shown: true);
        Assert.Equal((2, 1), (Asked(fake, "301"), Asked(fake, "305")));
        _now += DiscordConnection.MembersRefused;
        await discord.MembersAsync(["305"], shown: true);
        Assert.Equal(2, Asked(fake, "305"));
    }

    [Fact]
    public async Task The_call_of_the_pc_is_known_already_and_costs_no_question()
    {
        using var scope = Scope(Http());
        await using var fake = new FakeDiscord { Voice = Voice("900", Member("42", "Tester"), Member("11", "Alex", """{"self_mute":true}""")) };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        var call = (await discord.MembersAsync(["900"], shown: true))["channels"]!["900"]!;
        Assert.Equal("""{"count":2,"people":[{"id":"42","name":"Tester","mute":false,"deaf":false},{"id":"11","name":"Alex","mute":true,"deaf":false}]}""", call.ToJsonString());
        Assert.Equal(0, Asked(fake));
    }

    [Fact]
    public async Task Nothing_is_asked_while_nothing_shows_Discord_and_no_connection_is_made_for_it()
    {
        using var scope = Scope(Http());
        await using var fake = new FakeDiscord { Channel = id => Voice(id, Member("11", "Alex")) };
        using var discord = Connection(fake);
        // Not connected: whoever shows Discord connects it, this question never does.
        Assert.Null((await discord.MembersAsync(["301"], shown: true))["channels"]!["301"]);
        Assert.Equal(0, fake.Connections);
        await discord.ReadAsync();
        Assert.Null((await discord.MembersAsync(["301"], shown: false))["channels"]!["301"]);
        Assert.Equal(0, Asked(fake));
        await discord.MembersAsync(["301"], shown: true);
        // What was known a moment ago is still told, an old answer is not.
        _now += TimeSpan.FromSeconds(30);
        Assert.NotNull((await discord.MembersAsync(["301"], shown: false))["channels"]!["301"]);
        _now += DiscordConnection.MembersKept;
        Assert.Null((await discord.MembersAsync(["301"], shown: false))["channels"]!["301"]);
        Assert.Equal(1, Asked(fake));
    }

    [Fact]
    public async Task Names_leave_the_memory_by_themselves()
    {
        using var scope = Scope(Http());
        await using var fake = new FakeDiscord { Channel = id => id == "301" ? Voice(id, Member("11", "Alex")) : null };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        await discord.MembersAsync(["301", "305"], shown: true);
        Assert.False(discord.ForgetOld());
        // The people after a minute; that Discord refuses a channel is worth knowing a little longer.
        _now += DiscordConnection.MembersKept;
        Assert.False(discord.ForgetOld());
        await discord.MembersAsync(["305"], shown: true);
        Assert.Equal((1, 1), (Asked(fake, "301"), Asked(fake, "305")));
        _now += DiscordConnection.MembersRefused;
        Assert.True(discord.ForgetOld());
    }

    [Fact]
    public async Task When_Discord_goes_away_the_last_answer_stays_for_a_moment_and_nobody_knocks()
    {
        using var scope = Scope(Http());
        await using var fake = new FakeDiscord { Channel = id => Voice(id, Member("11", "Alex")) };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        await discord.MembersAsync(["301"], shown: true);
        fake.Drop();
        await FakeScope.Until(() => !discord.Connected);
        _now += TimeSpan.FromSeconds(10);
        var channels = (await discord.MembersAsync(["301", "302"], shown: true))["channels"]!;
        Assert.Equal(1, channels["301"]!["count"]!.GetValue<int>());
        Assert.Null(channels["302"]);
        Assert.Equal(1, fake.Connections);
        // Another application or account: nothing of the one before is told any more.
        await discord.ConfigureAsync(new JsonObject { ["clientId"] = "123456789012345679", ["clientSecret"] = "another-secret-value" });
        Assert.Null((await discord.MembersAsync(["301"], shown: true))["channels"]!["301"]);
    }

    /// <summary>The Discord page shows every voice channel of the call's server: one look at a dozen of them is a dozen questions, the same look
    /// of another display within a few seconds is none, and somebody who is muted meanwhile waits for one question, not for the round.</summary>
    [Fact]
    public async Task A_look_at_a_whole_server_costs_one_question_per_channel_and_lets_a_tap_in_between()
    {
        using var scope = Scope(Http());
        await using var fake = new FakeDiscord { Voice = Voice("900", Member("42", "Tester"), Member("11", "Alex")), Channel = id => Voice(id, Member("12", "Robin")), Slow = TimeSpan.FromMilliseconds(40) };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        string[] channels = ["900", .. Enumerable.Range(301, DiscordConnection.MaxMemberChannels - 1).Select(i => i.ToString())];
        var round = discord.MembersAsync(channels, shown: true, pictures: false);
        await FakeScope.Until(() => Asked(fake) >= 2);
        await discord.ActionAsync(new JsonObject { ["action"] = "userMute", ["id"] = "11", ["mute"] = true });
        Assert.InRange(Asked(fake), 2, 5);
        Assert.All((await round)["channels"]!.AsObject(), channel => Assert.NotNull(channel.Value));
        // The call itself is known already.
        Assert.Equal(DiscordConnection.MaxMemberChannels - 1, Asked(fake));
        await discord.MembersAsync(channels, shown: true, pictures: false);
        Assert.Equal(DiscordConnection.MaxMemberChannels - 1, Asked(fake));
    }

    [Fact]
    public async Task Pictures_are_those_of_the_call_and_can_be_left_out()
    {
        var http = Http();
        using var scope = Scope(http);
        var hash = Guid.NewGuid().ToString("N");
        await using var fake = new FakeDiscord { Channel = id => Voice(id, Member("11", "Alex", avatar: hash), Member("12", "Robin", avatar: "../../x")) };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        async Task<JsonArray> People(bool pictures = true) { _now += DiscordConnection.MembersFresh; return (await discord.MembersAsync(["301"], shown: true, pictures))["channels"]!["301"]!["people"]!.AsArray(); }
        // Fetched once in the background and there with the next look.
        Assert.Null((await People())[0]!["avatarData"]);
        await FakeScope.Until(() => http.Count("cdn.discordapp.com") == 1 && People().Result[0]!["avatarData"] != null);
        var people = await People();
        Assert.StartsWith("data:image/png;base64,", people[0]!["avatarData"]!.GetValue<string>());
        Assert.False(people[1]!.AsObject().ContainsKey("avatarData"));
        Assert.Equal(1, http.Count("cdn.discordapp.com"));
        Assert.All(await People(pictures: false), person => Assert.False(person!.AsObject().ContainsKey("avatarData")));
        // Whoever wants them at the same moment does not get an answer that was made without.
        Assert.NotNull((await discord.MembersAsync(["301"], shown: true))["channels"]!["301"]!["people"]![0]!["avatarData"]);
    }

    [Fact]
    public async Task Without_pictures_none_are_loaded()
    {
        var http = Http();
        using var scope = Scope(http);
        await using var fake = new FakeDiscord { Channel = id => Voice(id, Member("11", "Alex", avatar: Guid.NewGuid().ToString("N"))) };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        await discord.MembersAsync(["301"], shown: true, pictures: false);
        await discord.MembersAsync(["301"], shown: true, pictures: false);
        Assert.Equal((1, 0), (Asked(fake), http.Count("cdn.discordapp.com")));
    }

    [Fact]
    public async Task A_crowd_is_counted_whole_and_shown_in_part()
    {
        using var scope = Scope(Http());
        await using var fake = new FakeDiscord { Channel = id => Voice(id, [.. Enumerable.Range(1, 400).Select(i => Member(i.ToString(), "Gast " + i))]) };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        var channel = (await discord.MembersAsync(["301"], shown: true))["channels"]!["301"]!;
        Assert.Equal(400, channel["count"]!.GetValue<int>());
        Assert.Equal(DiscordConnection.MaxMembers, channel["people"]!.AsArray().Count);
    }

    [Theory]
    [InlineData("""{}""")]
    [InlineData("""{"ids":"301"}""")]
    [InlineData("""{"ids":[301]}""")]
    [InlineData("""{"ids":["301","abc"]}""")]
    [InlineData("""{"ids":["1","2","3","4","5","6","7","8","9","10","11","12","13"]}""")]
    public void Only_a_dozen_real_ids_are_a_question(string args) => Assert.ThrowsAny<InvalidDataException>(() => DiscordConnection.MemberChannels(JsonNode.Parse(args)!));

    [Fact]
    public void The_window_asks_only_while_something_shows_Discord()
    {
        Assert.Equal(["301", "302"], DiscordConnection.MemberChannels(JsonNode.Parse("""{"ids":["301","302","301"]}""")!));
        Assert.Contains("""_discordConnection.MembersAsync(DiscordConnection.MemberChannels(args), _demand.Active("discord")""", Repository.ReadMainWindow());
    }
}

/// <summary>Whether the real Discord of this PC tells who sits in a voice channel nobody of this PC is in, by hand only
/// (EMBERDECK_DISCORD_CHECK=1). It signs in with the application saved in EmberDeck, so close EmberDeck first: Discord takes back the
/// token of an earlier sign-in. It asks for the servers and their voice channels until it met three with people in them (an empty
/// channel proves nothing; at most 80 servers and 300 channels), changes nothing, joins nothing and loads no pictures of them. It writes counts and the names of fields, never a name, an id or a text.</summary>
public sealed class DiscordMembersCheck(ITestOutputHelper output)
{
    [HandCheckFact("EMBERDECK_DISCORD_CHECK", "Asks the Discord app of this PC, with EmberDeck closed (it only reads)")]
    public async Task Discord_tells_who_sits_in_a_voice_channel()
    {
        using var discord = new DiscordConnection();
        var state = await discord.ReadAsync();
        Assert.True(state["ready"]!.GetValue<bool>(), "Discord: " + state["message"]);
        output.WriteLine($"connected; in a call: {state["voice"] != null}");
        var guilds = (await discord.AskAsync("GET_GUILDS", new { }))?["guilds"]?.AsArray() ?? [];
        output.WriteLine($"servers: {guilds.Count}");
        var voice = new List<string>();
        var looked = 0;
        List<string> filled = [];
        foreach (var guild in guilds.Take(80))
        {
            if (filled.Count >= 3 || voice.Count >= 300) break;
            var channels = (await discord.AskAsync("GET_CHANNELS", new { guild_id = guild!["id"]!.GetValue<string>() }))?["channels"]?.AsArray() ?? [];
            looked++;
            var here = channels.Where(c => c?["type"]?.GetValue<int>() is 2 or 13).Select(c => c!["id"]!.GetValue<string>()).ToArray();
            voice.AddRange(here);
            foreach (var id in here)
                try { if ((await discord.AskAsync("GET_CHANNEL", new { channel_id = id }))?["voice_states"] is JsonArray { Count: > 0 }) filled.Add(id); }
                catch (InvalidDataException) { /* counted below, for the channels asked again */ }
        }
        output.WriteLine($"servers looked at: {looked}, voice channels there: {voice.Count}, with people: {filled.Count}");
        // Those with people first: the fields below come from them.
        voice = [.. filled, .. voice.Except(filled)];
        int answered = 0, refused = 0, people = 0;
        SortedSet<string> channelFields = [], memberFields = [], userFields = [], voiceFields = [];
        static void Fields(SortedSet<string> into, JsonNode? node) { foreach (var (name, value) in node as JsonObject ?? []) into.Add(name + ":" + (value?.GetValueKind().ToString() ?? "null")); }
        var clock = System.Diagnostics.Stopwatch.StartNew();
        foreach (var id in voice.Take(DiscordConnection.MaxMemberChannels))
            try
            {
                var channel = await discord.AskAsync("GET_CHANNEL", new { channel_id = id });
                answered++;
                Fields(channelFields, channel);
                foreach (var member in channel?["voice_states"] as JsonArray ?? [])
                {
                    people++;
                    Fields(memberFields, member); Fields(userFields, member?["user"]); Fields(voiceFields, member?["voice_state"]);
                }
            }
            catch (InvalidDataException) { refused++; }
        output.WriteLine($"asked: {answered + refused} in {clock.ElapsedMilliseconds} ms, answered: {answered}, refused: {refused}, people in them: {people}");
        output.WriteLine("fields of a channel: " + string.Join(", ", channelFields));
        output.WriteLine("fields of a person's entry: " + string.Join(", ", memberFields));
        output.WriteLine("fields of a user: " + string.Join(", ", userFields));
        output.WriteLine("fields of voice_state: " + string.Join(", ", voiceFields));
        var told = (await discord.MembersAsync([.. voice.Take(DiscordConnection.MaxMemberChannels)], shown: true, pictures: false))["channels"]!.AsObject();
        output.WriteLine($"discord.members: {told.Count(c => c.Value != null)} of {told.Count} channels told, {told.Sum(c => c.Value?["count"]?.GetValue<int>() ?? 0)} people");
    }
}
