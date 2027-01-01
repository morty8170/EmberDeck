using System.Net;
using System.Net.Http;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The pictures of people and servers, and the server of the call, against a fake Discord pipe and a fake picture store: how large they
/// are, that a changed one is noticed, and that one that could not be loaded is not "none" for good. People and servers are invented.</summary>
public sealed class DiscordPicturesTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("emberdeck-discord-pictures-").FullName;
    private DateTimeOffset _now = new(2027, 1, 1, 12, 0, 0, TimeSpan.Zero);
    /// <summary>What the picture store answers; it may throw like a network that is gone.</summary>
    private Func<Uri, Task<HttpResponseMessage>> _store;
    private readonly FakeHttp _http;
    private readonly FakeScope _scope;

    public DiscordPicturesTests()
    {
        _store = uri => Task.FromResult(Bytes(Path.GetExtension(uri.AbsolutePath) switch { ".gif" => Gif(), ".webp" => Webp(), _ => Png }));
        _http = new(request => request.RequestUri!.Host == "cdn.discordapp.com" ? _store(request.RequestUri) : Task.FromResult(FakeHttp.Json(new { access_token = "token-of-the-test", expires_in = 3600 })));
        _scope = new FakeScope(_http);
        _scope.Secrets["discord-id"] = "123456789012345678";
        _scope.Secrets["discord-secret"] = "secret-of-the-test-app";
    }
    public void Dispose()
    {
        _scope.Dispose();
        // Something may still be on its way in the background and writes into the folder a last time.
        for (var i = 0; Directory.Exists(_folder); i++)
            try { Directory.Delete(_folder, true); }
            catch (Exception ex) when (i < 100 && ex is IOException or UnauthorizedAccessException) { Thread.Sleep(20); }
    }

    private static readonly byte[] Png = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");
    private static byte[] Gif(int size = 64) => [.. "GIF89a"u8, .. new byte[size]];
    /// <summary>A whole GIF of so many empty pictures, with a pause before each.</summary>
    private static byte[] Gif(byte[] side, int pictures) =>
        [.. "GIF89a"u8, .. side, .. side, 0x80, 0, 0, 0, 0, 0, 255, 255, 255, .. Enumerable.Repeat<byte[]>([0x21, 0xF9, 4, 0, 5, 0, 0, 0, 0x2C, 0, 0, 0, 0, .. side, .. side, 0, 2, 2, 0x4C, 1, 0], pictures).SelectMany(one => one), 0x3B];
    private static byte[] Webp() => [.. "RIFF"u8, 0, 0, 0, 0, .. "WEBPVP8 "u8, .. new byte[32]];
    private static HttpResponseMessage Bytes(byte[] bytes, HttpStatusCode status = HttpStatusCode.OK) => new(status) { Content = new ByteArrayContent(bytes) };
    private static string Hash() => Guid.NewGuid().ToString("N");
    private int Loaded(string part) => _http.Count(part);

    private DiscordConnection Connection(FakeDiscord fake) => new() { PipePrefix = fake.Prefix, Clock = () => _now, PictureFolder = _folder };
    private static JsonObject Member(string id, string name, string? avatar = null) => new()
    {
        ["nick"] = null, ["mute"] = false, ["volume"] = 100, ["voice_state"] = new JsonObject(),
        ["user"] = new JsonObject { ["id"] = id, ["username"] = name.ToLowerInvariant(), ["global_name"] = name, ["avatar"] = avatar },
    };
    private static JsonObject Call(string? guild, params JsonObject[] members) => new() { ["id"] = "300", ["guild_id"] = guild, ["name"] = "Lounge", ["type"] = 2, ["voice_states"] = new JsonArray([.. members]) };
    private static JsonObject Server(string id, string name, string? logo) => new() { ["id"] = id, ["name"] = name, ["icon_url"] = logo == null ? null : $"https://cdn.discordapp.com/icons/{id}/{logo}.png" };
    private static int Asked(FakeDiscord fake, string command, string? id = null) =>
        fake.Received.Count(c => c["cmd"]!.GetValue<string>() == command && (id == null || c["args"]!["guild_id"]!.GetValue<string>() == id));

    /// <summary>The state once it is as the test waits for it (pictures come in the background).</summary>
    private static async Task<JsonNode> Once(DiscordConnection discord, Func<JsonNode, bool> ready)
    {
        for (var until = DateTime.UtcNow + Hang.Limit; ; await Task.Delay(10))
        {
            var state = await discord.ReadAsync();
            if (ready(state)) return state;
            Assert.True(DateTime.UtcNow < until, state.ToJsonString());
        }
    }
    private static string? Own(JsonNode state) => state["user"]?["avatarData"]?.GetValue<string>();
    private static JsonNode? Of(JsonNode state) => state["voice"]?["guild"];

    /* ---------------- the own picture ---------------- */

    [Fact]
    public async Task The_own_picture_is_large_and_moves_when_it_is_animated()
    {
        var hash = "a_" + Hash();
        await using var fake = new FakeDiscord { User = new JsonObject { ["id"] = "42", ["username"] = "tester", ["avatar"] = hash } };
        using (var discord = Connection(fake))
        {
            Assert.StartsWith("data:image/gif;base64,", Own(await Once(discord, state => Own(state) != null)));
            Assert.Equal((1, 1), (Loaded("cdn."), Loaded($"/avatars/42/{hash}.gif?size=256")));
        }
        // Kept on disk: the next start loads nothing.
        using var again = Connection(fake);
        Assert.NotNull(Own(await again.ReadAsync()));
        Assert.Equal(1, Loaded("cdn."));
    }

    [Theory]
    [InlineData(1, "data:image/gif;base64,", ".gif?size=128")] // the large one is too heavy: a smaller one that moves
    [InlineData(2, "data:image/webp;base64,", ".webp?size=256")] // that one as well: a still picture
    public async Task One_that_is_too_heavy_to_move_gives_way_to_a_lighter_one(int heavy, string starts, string last)
    {
        var asked = 0;
        _store = uri => Task.FromResult(Bytes(uri.AbsolutePath.EndsWith(".gif", StringComparison.Ordinal) ? Gif(++asked <= heavy ? DiscordConnection.MostMoving + 1 : 64) : Webp()));
        await using var fake = new FakeDiscord { User = new JsonObject { ["id"] = "42", ["username"] = "tester", ["avatar"] = "a_" + Hash() } };
        using (var discord = Connection(fake)) Assert.StartsWith(starts, Own(await Once(discord, state => Own(state) != null)));
        Assert.EndsWith(last, _http.Requests.Last(request => request.Contains("cdn.", StringComparison.Ordinal)));
        // What came of it is kept, so the heavy one is not loaded again with every start.
        var loaded = Loaded("cdn.");
        using var again = Connection(fake);
        Assert.StartsWith(starts, Own(await again.ReadAsync()));
        Assert.Equal(loaded, Loaded("cdn."));
    }

    /// <summary>The interface keeps an animation only up to a number of pixels; a longer one would stand there without moving.</summary>
    [Fact]
    public async Task A_long_animation_is_taken_smaller_so_that_it_moves()
    {
        byte[] large = [0, 1], small = [128, 0];
        Assert.Equal((91L * 256 * 256, 1L * 128 * 128, 0L), (DiscordConnection.Pixels(Gif(large, 91)), DiscordConnection.Pixels(Gif(small, 1)), DiscordConnection.Pixels(Webp())));
        Assert.Contains($"const MAX_PIXELS = {DiscordConnection.MostPixels.ToString("#_###_###", System.Globalization.CultureInfo.InvariantCulture)};", Repository.Read("src/ui/src/AnimatedPicture.tsx"), StringComparison.Ordinal);
        foreach (var (pictures, size) in new[] { (91, 256), (92, 128) })
        {
            _store = uri => Task.FromResult(Bytes(uri.Query.Contains("256", StringComparison.Ordinal) ? Gif(large, pictures) : Gif(small, pictures)));
            await using var fake = new FakeDiscord { User = new JsonObject { ["id"] = "42", ["username"] = "tester", ["avatar"] = "a_" + Hash() } };
            using var discord = Connection(fake);
            Assert.Equal("data:image/gif;base64," + Convert.ToBase64String(Gif(size == 256 ? large : small, pictures)), Own(await Once(discord, state => Own(state) != null)));
        }
    }

    [Fact]
    public async Task A_picture_changed_during_a_call_is_noticed_and_one_taken_away_too()
    {
        string before = Hash(), after = "a_" + Hash();
        await using var fake = new FakeDiscord { User = new JsonObject { ["id"] = "42", ["username"] = "tester", ["avatar"] = before }, Voice = Call(null, Member("42", "Tester", before), Member("11", "Alex")) };
        using var discord = Connection(fake);
        Assert.StartsWith("data:image/webp;base64,", Own(await Once(discord, state => Own(state) != null)));
        // Discord tells it with the people of the call; the sign-in is not repeated for it.
        fake.Voice = Call(null, Member("42", "Neuer Name", after), Member("11", "Alex"));
        var state = await Once(discord, now => Own(now)?.StartsWith("data:image/gif", StringComparison.Ordinal) == true);
        Assert.Equal("Neuer Name", state["user"]!["global_name"]!.GetValue<string>());
        fake.Voice = Call(null, Member("42", "Neuer Name"), Member("11", "Alex"));
        Assert.Null(Own(await discord.ReadAsync()));
        Assert.Equal(1, fake.Connections);
        // Out of the call the last one stays what is known.
        fake.Voice = Call(null, Member("42", "Neuer Name", after));
        await discord.ReadAsync();
        fake.Voice = null;
        Assert.NotNull(Own(await discord.ReadAsync()));
    }

    /* ---------------- loading ---------------- */

    [Fact]
    public async Task What_could_not_be_loaded_is_tried_again_after_a_pause()
    {
        var store = _store;
        _store = _ => throw new HttpRequestException("offline");
        await using var fake = new FakeDiscord { User = new JsonObject { ["id"] = "42", ["username"] = "tester", ["avatar"] = Hash() } };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        await FakeScope.Until(() => Loaded("cdn.") == 1);
        // Nobody knocks with every look.
        for (var i = 0; i < 5; i++) { Assert.Null(Own(await discord.ReadAsync())); await Task.Delay(10); }
        Assert.Equal(1, Loaded("cdn."));
        _store = store;
        _now += DiscordConnection.PictureRetry;
        Assert.NotNull(Own(await Once(discord, state => Own(state) != null)));
    }

    [Theory]
    [InlineData(404)]
    [InlineData(200)] // a page instead of a picture
    public async Task What_the_store_refuses_waits_longer_and_is_no_picture(int status)
    {
        _store = _ => Task.FromResult(Bytes("<html>nothing here</html>"u8.ToArray(), (HttpStatusCode)status));
        await using var fake = new FakeDiscord { User = new JsonObject { ["id"] = "42", ["username"] = "tester", ["avatar"] = Hash() } };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        await FakeScope.Until(() => Loaded("cdn.") == 1);
        await Task.Delay(30);
        Assert.Null(Own(await discord.ReadAsync()));
        Assert.Empty(Directory.GetFiles(_folder));
        _now += DiscordConnection.PictureRetry;
        await discord.ReadAsync(); await Task.Delay(30);
        Assert.Equal(1, Loaded("cdn."));
        _now += DiscordConnection.PictureRefused;
        await discord.ReadAsync();
        await FakeScope.Until(() => Loaded("cdn.") == 2);
    }

    [Fact]
    public async Task People_are_large_in_the_call_and_small_in_the_other_channels()
    {
        string alex = Hash(), robin = Hash();
        await using var fake = new FakeDiscord { Voice = Call(null, Member("42", "Tester"), Member("11", "Alex", alex)), Channel = id => Call(null, Member("12", "Robin", robin)) };
        using var discord = Connection(fake);
        var state = await Once(discord, now => now["voice"]!["voice_states"]![1]!["user"]!["avatarData"] != null);
        Assert.StartsWith("data:image/webp;base64,", state["voice"]!["voice_states"]![1]!["user"]!["avatarData"]!.GetValue<string>());
        await discord.MembersAsync(["301"], shown: true);
        await FakeScope.Until(() => Loaded(robin) == 1);
        Assert.Equal((1, 1), (Loaded($"/avatars/11/{alex}.webp?size=256"), Loaded($"/avatars/12/{robin}.png?size=96")));
    }

    [Fact]
    public async Task A_slow_picture_store_holds_up_no_tap()
    {
        var never = new TaskCompletionSource<HttpResponseMessage>();
        _store = _ => never.Task;
        await using var fake = new FakeDiscord
        {
            Guilds = [Server("901", "Demo-Server", null), Server("902", "Zweiter Server", null)], Guild = id => Server(id, "Demo-Server", Hash()),
            Voice = Call("901", Member("42", "Tester", Hash()), Member("11", "Alex", Hash())),
        };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        await discord.ActionAsync(new JsonObject { ["action"] = "servers" });
        await FakeScope.Until(() => Loaded("/icons/") > 0);
        await discord.ActionAsync(new JsonObject { ["action"] = "userMute", ["id"] = "11", ["mute"] = true }).WaitAsync(TimeSpan.FromSeconds(3));
        Assert.Equal("""{"user_id":"11","mute":true}""", fake.Received.Single(c => c["cmd"]!.GetValue<string>() == "SET_USER_VOICE_SETTINGS")["args"]!.ToJsonString());
        never.SetException(new HttpRequestException("gone"));
    }

    /* ---------------- the server of the call ---------------- */

    [Fact]
    public async Task The_call_carries_its_server_with_the_logo_and_asks_for_it_once()
    {
        await using var fake = new FakeDiscord { Guild = id => Server(id, "Demo-Server", "0123456789abcdef0123456789abcdef"), Voice = Call("901", Member("42", "Tester")) };
        using var discord = Connection(fake);
        var pushed = 0;
        discord.VoiceChanged += () => Interlocked.Increment(ref pushed);
        // The call stands there at once; its server follows by itself.
        Assert.Null(Of(await discord.ReadAsync()));
        await FakeScope.Until(() => pushed > 0);
        var state = await Once(discord, now => Of(now)?["icon"] != null);
        Assert.Equal(("901", "Demo-Server"), (Of(state)!["id"]!.GetValue<string>(), Of(state)!["name"]!.GetValue<string>()));
        Assert.StartsWith("data:image/png;base64,", Of(state)!["icon"]!.GetValue<string>());
        for (var i = 0; i < 4; i++) { await discord.ReadAsync(); await Task.Delay(10); }
        Assert.Equal((1, 1), (Asked(fake, "GET_GUILD"), Loaded("/icons/901/")));
        // Another channel of the same server: known already, with the first look.
        fake.Voice = Call("901"); fake.Voice["id"] = "305";
        Assert.NotNull(Of(await discord.ReadAsync())!["icon"]);
    }

    [Fact]
    public async Task A_private_call_has_no_server_and_one_without_a_logo_has_its_name_alone()
    {
        await using var fake = new FakeDiscord { Guild = id => Server(id, "Ohne Logo", null), Voice = Call(null, Member("42", "Tester")) };
        using var discord = Connection(fake);
        await discord.ReadAsync(); await Task.Delay(30);
        Assert.Null(Of(await discord.ReadAsync()));
        Assert.Equal(0, Asked(fake, "GET_GUILD"));
        fake.Voice = Call("903");
        var state = await Once(discord, now => Of(now) != null);
        Assert.Equal("""{"id":"903","name":"Ohne Logo","icon":null}""", Of(state)!.ToJsonString());
        for (var i = 0; i < 4; i++) { await discord.ReadAsync(); await Task.Delay(10); }
        Assert.Equal(1, Asked(fake, "GET_GUILD"));
    }

    [Fact]
    public async Task The_server_of_the_call_goes_before_the_long_list()
    {
        await using var fake = new FakeDiscord
        {
            Guilds = [.. Enumerable.Range(1, 40).Select(i => Server($"{800 + i}", $"Server {i}", null))], Guild = id => Server(id, "Server " + id, null), Slow = TimeSpan.FromMilliseconds(25),
        };
        using var discord = Connection(fake);
        await discord.ReadAsync();
        await discord.ActionAsync(new JsonObject { ["action"] = "servers" });
        fake.Voice = Call("840");
        await discord.ReadAsync();
        await FakeScope.Until(() => Asked(fake, "GET_GUILD", "840") == 1);
        Assert.InRange(Asked(fake, "GET_GUILD"), 1, 20);
    }

    [Fact]
    public async Task A_logo_is_looked_at_again_now_and_then_and_a_failed_one_soon()
    {
        var logo = Hash();
        await using var fake = new FakeDiscord { Guilds = [Server("901", "Demo-Server", null), Server("902", "Ohne Logo", null)], Guild = id => Server(id, "Demo-Server", id == "901" ? logo : null) };
        using var discord = Connection(fake);
        async Task<(string? Icon, bool Pending)> Look()
        {
            var answer = (JsonObject)(await discord.ActionAsync(new JsonObject { ["action"] = "servers" }))!;
            return (answer["guilds"]![0]!["icon"]?.GetValue<string>(), answer["iconsPending"]!.GetValue<bool>());
        }
        // Offline: neither "none" for good nor asked with every look.
        var store = _store;
        _store = _ => throw new HttpRequestException("offline");
        Assert.Equal((null, true), await Look());
        await FakeScope.Until(() => Loaded("/icons/") == 1 && !Look().Result.Pending);
        Assert.Equal((1, 1), (Loaded("/icons/"), Asked(fake, "GET_GUILD", "902")));
        _store = store;
        _now += DiscordConnection.PictureRetry;
        await FakeScope.Until(() => Look().Result.Icon != null);
        var asked = Asked(fake, "GET_GUILD");
        await Look(); await Task.Delay(30);
        Assert.Equal(asked, Asked(fake, "GET_GUILD"));
        // A day later the server has another one, and the other server its first.
        logo = Hash();
        _now += DiscordConnection.LogoFresh;
        Assert.False((await Look()).Pending); // the old one stands there meanwhile
        await FakeScope.Until(() => Loaded(logo) == 1);
        Assert.Equal(asked + 2, Asked(fake, "GET_GUILD"));
    }

    [Fact]
    public async Task The_list_of_an_earlier_version_is_read_and_its_empty_entries_are_asked_again()
    {
        var logo = Hash();
        await using var fake = new FakeDiscord { Guilds = [Server("901", "Demo-Server", null)], Guild = id => Server(id, "Demo-Server", logo) };
        var index = Path.Combine(_folder, "index.json");
        File.WriteAllText(index, """{"901":"","902":"00112233445566778899AABBCCDDEEFF"}""");
        var before = new FileInfo(index).Length;
        using (var discord = Connection(fake))
        {
            await discord.ActionAsync(new JsonObject { ["action"] = "servers" });
            await FakeScope.Until(() => Loaded(logo) == 1);
            // From the folder's list: whoever touches the file itself can stand in the way of the new one, which is written once.
            await FakeScope.Until(() => new DirectoryInfo(_folder).EnumerateFiles("index.json").Any(file => file.Length > before));
            // Seen is not finished: another look waits for the lock under which the list is written.
            await discord.ActionAsync(new JsonObject { ["action"] = "servers" });
        }
        // What is written now is read by the next start.
        using var again = Connection(fake);
        var answer = (JsonObject)(await again.ActionAsync(new JsonObject { ["action"] = "servers" }))!;
        Assert.StartsWith("data:image/png;base64,", answer["guilds"]![0]!["icon"]!.GetValue<string>());
        Assert.Equal(1, Asked(fake, "GET_GUILD"));
    }
}
