using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
namespace EmberDeck.Tests;

/// <summary>Steam friends without the real Web API: fixed answers per API path, an invented key and SteamID, the
/// settings in a temporary file (never the Windows credential store).</summary>
public sealed class SteamFriendsTests : IDisposable
{
    private const string Self = "76561197960287930";
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "emberdeck-steam-" + Guid.NewGuid().ToString("N"));

    public SteamFriendsTests()
    {
        Directory.CreateDirectory(_folder);
        File.WriteAllText(Path.Combine(_folder, "steam.json"), new JsonObject { ["steamId"] = Self }.ToJsonString());
    }
    public void Dispose() => Directory.Delete(_folder, true);

    private sealed class Answers(Func<string, (HttpStatusCode Status, string Body)> answer) : HttpMessageHandler
    {
        public int Calls;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            var (status, body) = answer(request.RequestUri!.AbsolutePath);
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
        }
    }
    private SteamService Service(Answers answers, string? key = "placeholder") => new(new HttpClient(answers), () => key, Path.Combine(_folder, "steam.json"));
    private static JsonNode Node(object value) => JsonOptions.Node(value);
    private static string Friends(params string[] ids) => new JsonObject { ["friendslist"] = new JsonObject { ["friends"] = new JsonArray(ids.Select(id => (JsonNode)new JsonObject { ["steamid"] = id }).ToArray()) } }.ToJsonString();
    private static string Players(params (string Id, string Name, int State, string? Game)[] players) => new JsonObject { ["response"] = new JsonObject { ["players"] = new JsonArray(players.Select(p =>
        (JsonNode)new JsonObject { ["steamid"] = p.Id, ["personaname"] = p.Name, ["personastate"] = p.State, ["gameextrainfo"] = p.Game, ["communityvisibilitystate"] = 3 }).ToArray()) } }.ToJsonString();

    [Fact]
    public async Task Friends_are_mapped_with_status_and_game()
    {
        var steam = Service(new(path => path.Contains("GetFriendList") ? (HttpStatusCode.OK, Friends("76561197960287931", "invalid"))
            : (HttpStatusCode.OK, Players(("76561197960287931", "Alex", 1, "Skyline Drift")))));
        var result = Node(await steam.FriendsAsync());
        Assert.True(result["ready"]!.GetValue<bool>());
        var friend = Assert.Single(result["friends"]!.AsArray())!;
        Assert.Equal("Alex", friend["name"]!.GetValue<string>());
        Assert.Equal("Skyline Drift", friend["game"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_private_friend_list_and_a_refused_key_are_named()
    {
        Assert.Contains("nicht öffentlich", Node(await Service(new(_ => (HttpStatusCode.Unauthorized, "{}"))).FriendsAsync())["error"]!.GetValue<string>());
        Assert.Equal("Steam lehnt den Schlüssel ab.", Node(await Service(new(_ => (HttpStatusCode.Forbidden, "{}"))).FriendsAsync())["error"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_server_error_says_Steam_is_unreachable_and_keeps_the_last_list_afterwards()
    {
        Assert.Equal("Steam ist gerade nicht erreichbar.", Node(await Service(new(_ => (HttpStatusCode.ServiceUnavailable, ""))).FriendsAsync())["error"]!.GetValue<string>());
        // After one good answer, a later failure keeps showing that list (cached; the cache lasts 60 s anyway).
        var down = false;
        var answers = new Answers(path => down ? (HttpStatusCode.InternalServerError, "")
            : path.Contains("GetFriendList") ? (HttpStatusCode.OK, Friends("76561197960287931")) : (HttpStatusCode.OK, Players(("76561197960287931", "Alex", 0, null))));
        var steam = Service(answers);
        var first = Node(await steam.FriendsAsync());
        down = true;
        Assert.Equal(first.ToJsonString(), Node(await steam.FriendsAsync()).ToJsonString());
    }

    [Fact]
    public async Task A_failed_batch_of_profiles_leaves_the_others()
    {
        var ids = Enumerable.Range(0, 150).Select(i => (76561197960287931L + i).ToString()).ToArray();
        var batch = 0;
        var steam = Service(new(path =>
        {
            if (path.Contains("GetFriendList")) return (HttpStatusCode.OK, Friends(ids));
            return ++batch == 1 ? (HttpStatusCode.InternalServerError, "") : (HttpStatusCode.OK, Players(ids.Skip(100).Select(id => (id, "F" + id[^3..], 1, (string?)null)).ToArray()));
        }));
        var result = Node(await steam.FriendsAsync());
        Assert.True(result["ready"]!.GetValue<bool>());
        Assert.Equal(50, result["friends"]!.AsArray().Count);
    }

    [Fact]
    public async Task Without_key_nothing_is_requested()
    {
        var answers = new Answers(_ => (HttpStatusCode.OK, "{}"));
        var result = Node(await Service(answers, key: null).FriendsAsync());
        Assert.Equal("Steam-Web-API-Schlüssel fehlt.", result["error"]!.GetValue<string>());
        Assert.Equal(0, answers.Calls);
    }
}
