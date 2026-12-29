using System.Collections.Concurrent;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The Home Assistant connection against a local test server: sign-in, the filtered live subscription, a
/// refused token, back-off, service results, the old subscription, disconnects, error reasons and calendars.</summary>
public sealed class HomeAssistantConnectionTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.HaTests." + Guid.NewGuid().ToString("N"));
    private readonly List<HomeAssistantService> _services = [];
    public void Dispose()
    {
        foreach (var service in _services) service.Dispose();
        try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    private (HomeAssistantService Ha, NotificationCenter Notes, ConcurrentQueue<int> Waits) Start(Uri url, HashSet<string>? entities = null)
    {
        var notes = new NotificationCenter(_directory);
        var waits = new ConcurrentQueue<int>();
        var ha = new HomeAssistantService(notes) { RetryWait = attempt => { waits.Enqueue(attempt); return TimeSpan.FromMilliseconds(30); } };
        _services.Add(ha);
        ha.Connect(HomeAssistantService.ValidateUrl(url.ToString()), "test-token", entities ?? [], []);
        return (ha, notes, waits);
    }

    private static FakeHomeAssistant Server() => new()
    {
        States =
        [
            FakeHomeAssistant.State("light.desk", "on", "Schreibtisch"),
            FakeHomeAssistant.State("sensor.fast", "21.5", "Schneller Sensor"),
            FakeHomeAssistant.State("switch.fan", "off", "Lüfter"),
            FakeHomeAssistant.State("binary_sensor.door", "off", "Haustür"),
        ],
    };

    private static string ControlState(HomeAssistantService ha, string id) =>
        ha.ControlsSnapshot().FirstOrDefault(c => c?["id"]?.GetValue<string>() == id)?["state"]?.GetValue<string>() ?? "";

    [Fact]
    public async Task DisconnectingAwaitsTheOldLoopAndForgetsTheSwitches()
    {
        await using var server = Server();
        var (ha, _, _) = Start(server.Url);
        await FakeScope.Until(() => ha.Status == "Verbunden" && ha.ControlsSnapshot().Count == 2);
        var before = ha.Generation;
        await ha.ConfigureAsync(new JsonObject { ["enabled"] = false }, null);
        Assert.Empty(ha.ControlsSnapshot());
        Assert.Equal("Nicht eingerichtet", ha.Status);
        await Task.Delay(300); // the old loop has ended and cannot put its status back
        Assert.Equal("Nicht eingerichtet", ha.Status);
        Assert.Equal(before, ha.Generation);
    }

    [Fact]
    public async Task SwitchesAreDroppedAfterThirtySecondsWithoutConnection()
    {
        await using var server = Server();
        var (ha, _, _) = Start(server.Url);
        await FakeScope.Until(() => ha.Status == "Verbunden" && ha.ControlsSnapshot().Count == 2);
        ha.DisconnectedAt = DateTimeOffset.UtcNow.AddSeconds(-10);
        Assert.Equal(2, ha.ControlsSnapshot().Count); // a short drop keeps them
        ha.DisconnectedAt = DateTimeOffset.UtcNow - HomeAssistantService.ControlsKeptWhileDown - TimeSpan.FromSeconds(1);
        Assert.Empty(ha.ControlsSnapshot());
        Assert.True(HomeAssistantService.MaxMessage >= 32_000_000);
        Assert.Equal(TimeSpan.FromMinutes(5), HomeAssistantService.TooLargeWait);
    }

    [Fact]
    public async Task SignsInAndFollowsOnlyTheEntitiesItUses()
    {
        await using var server = Server();
        var (ha, notes, _) = Start(server.Url, ["binary_sensor.door"]);
        await FakeScope.Until(() => server.EntityEvents == 1 && ha.Status == "Verbunden");
        var subscription = server.Received.Single(m => m["type"]?.GetValue<string>() == "subscribe_entities");
        Assert.Equal(["light.desk", "switch.fan", "binary_sensor.door"], subscription["entity_ids"]!.AsArray().Select(e => e!.GetValue<string>()));
        Assert.DoesNotContain(server.Received, m => m["event_type"]?.GetValue<string>() == "state_changed");
        Assert.Equal(2, ha.ControlsSnapshot().Count);

        var session = server.Sessions.Single();
        await session.SendAsync(new
        {
            id = subscription["id"]!.GetValue<int>(), type = "event", @event = new
            {
                c = new Dictionary<string, object>
                {
                    ["light.desk"] = new Dictionary<string, object> { ["+"] = new { s = "off", lc = 1_700_000_100.0 } },
                    ["binary_sensor.door"] = new Dictionary<string, object> { ["+"] = new { s = "on", lu = 1_700_000_101.0 } },
                    ["switch.fan"] = new Dictionary<string, object> { ["+"] = new { a = new { icon = "mdi:fan" } } },
                },
            },
        });
        await FakeScope.Until(() => ControlState(ha, "light.desk") == "off" && notes.Read().Any(n => n.Title == "Haustür"));
        Assert.Equal("on", notes.Read().Single(n => n.Title == "Haustür").Message);
        Assert.Equal("off", ControlState(ha, "switch.fan")); // attribute-only change keeps the state
        Assert.DoesNotContain(notes.Read(), n => n.Title == "Schreibtisch"); // not a reported entity
    }

    [Fact]
    public async Task ARefusedTokenStopsTheRetries()
    {
        await using var server = Server();
        server.SignIn = false;
        var (ha, notes, _) = Start(server.Url);
        await FakeScope.Until(() => ha.Status == HomeAssistantService.TokenInvalid);
        await Task.Delay(400); // with 30 ms between tries the old loop would have connected again many times
        Assert.Equal(1, server.Connections);
        Assert.Contains(notes.Read(), n => n.Title == "Token ungültig");
    }

    [Fact]
    public async Task BacksOffWhenTheConnectionFailsRightAfterSigningIn()
    {
        await using var server = Server();
        server.CloseAfterSignIn = true;
        var (_, _, waits) = Start(server.Url);
        await FakeScope.Until(() => waits.Count >= 4);
        Assert.Equal([1, 2, 3, 4], waits.Take(4)); // never back to the first step while it keeps failing
        Assert.Equal(TimeSpan.FromSeconds(4), HomeAssistantService.RetryDelay(1, 0.5));
        Assert.Equal(TimeSpan.FromSeconds(3.2), HomeAssistantService.RetryDelay(1, 0));
        Assert.Equal(TimeSpan.FromSeconds(4.8), HomeAssistantService.RetryDelay(1, 1));
        Assert.Equal(TimeSpan.FromSeconds(30), HomeAssistantService.RetryDelay(9, 0.5));
    }

    [Fact]
    public async Task ARefusedSubscriptionAlsoBacksOff()
    {
        await using var server = Server();
        server.SubscribeEntitiesRefused = true;
        var (ha, _, waits) = Start(server.Url);
        await FakeScope.Until(() => waits.Count >= 3);
        Assert.Equal([1, 2, 3], waits.Take(3));
        Assert.Contains(server.Received, m => m["type"]?.GetValue<string>() == "subscribe_entities");
        _ = ha;
    }

    /// <summary>A token without administrator rights may not subscribe to EmberDeck's own event: the connection stays,
    /// switches and live updates keep running, nothing reconnects, and one notification names the cause.</summary>
    [Fact]
    public async Task ARefusedOwnEventKeepsSwitchesConnected()
    {
        await using var server = Server();
        server.OwnEventRefused = true;
        var (ha, notes, waits) = Start(server.Url);
        await FakeScope.Until(() => ha.Status == "Verbunden" && server.EntityEvents == 1 && ha.ControlsSnapshot().Count == 2 && ha.NotificationsRefused);
        await Task.Delay(400); // with 30 ms between tries a refused subscription would have reconnected many times
        Assert.Equal(1, server.Connections);
        Assert.Empty(waits);
        Assert.Equal("Verbunden", ha.Status);
        Assert.Single(notes.Read(), n => n.Title == "Meldungen aus Home Assistant nicht abonniert");
        Assert.DoesNotContain(notes.Read(), n => n.Title == "Verbindung unterbrochen");
        // Switching still works over the same connection.
        var subscription = server.Received.Single(m => m["type"]?.GetValue<string>() == "subscribe_entities")["id"]!.GetValue<int>();
        await server.Sessions.Single().SendAsync(new
        {
            id = subscription, type = "event", @event = new { c = new Dictionary<string, object> { ["light.desk"] = new Dictionary<string, object> { ["+"] = new { s = "off", lc = 1_700_000_100.0 } } } },
        });
        await FakeScope.Until(() => ControlState(ha, "light.desk") == "off");
    }

    /// <summary>Home Assistant refuses an id that is not larger than every id before it on the connection (id_reuse).
    /// 0.26.0 sent the entity subscription as 2 after the states as 3, so a real Home Assistant refused it and the
    /// connection started again every half minute. Every message, also switching in between, must count upwards.</summary>
    [Fact]
    public async Task EveryMessageCountsUpSoHomeAssistantKeepsTheSubscription()
    {
        await using var server = Server();
        var (ha, _, waits) = Start(server.Url);
        await FakeScope.Until(() => ha.Status == "Verbunden" && server.EntityEvents == 1);
        await ha.ToggleAsync("light.desk");
        await ha.ToggleAsync("switch.fan");
        await Task.Delay(300); // a refused subscription would have reconnected meanwhile (30 ms between tries)
        Assert.Equal(0, server.IdReuses);
        Assert.Equal(1, server.Connections);
        Assert.Empty(waits);
        var ids = server.Received.Where(m => m["id"] != null).Select(m => m["id"]!.GetValue<int>()).ToArray();
        Assert.Equal(ids.Order(), ids);
        Assert.Equal(ids.Distinct().Count(), ids.Length);
        Assert.Equal("Verbunden", ha.Status);
    }

    /// <summary>The step of a shortcut names the state it wants instead of switching over, so running it twice changes
    /// nothing; only for the devices the home switches know, never a lock.</summary>
    [Fact]
    public async Task OnAndOffAreCallsOfTheirOwn()
    {
        await using var server = Server();
        var (ha, _, _) = Start(server.Url);
        await FakeScope.Until(() => ha.Status == "Verbunden" && server.EntityEvents == 1);
        await ha.TurnAsync("light.desk", true);
        await ha.TurnAsync("light.desk", false);
        Assert.Equal(["homeassistant.turn_on", "homeassistant.turn_off"], server.Received.Where(m => m["type"]?.GetValue<string>() == "call_service").Select(m => $"{m["domain"]}.{m["service"]}"));
        await Assert.ThrowsAsync<InvalidOperationException>(() => ha.TurnAsync("light.unknown", true));
        // Known before the first step of a shortcut runs.
        Assert.Null(ha.SwitchProblem("light.desk"));
        Assert.Equal("Unbekannte oder nicht schaltbare Entität.", ha.SwitchProblem("light.unknown"));
        await ha.ConfigureAsync(new JsonObject { ["enabled"] = false }, null);
        Assert.Equal("Home Assistant ist nicht verbunden.", ha.SwitchProblem("light.desk"));
        Assert.Equal(("cover", "close_cover"), HomeAssistantService.TurnCall("cover.blind", false));
        Assert.Equal(("media_player", "media_play"), HomeAssistantService.TurnCall("media_player.room", true));
        foreach (var never in new[] { "lock.front", "alarm_control_panel.home", "climate.room", "script.evening", "camera.door" })
            Assert.Throws<InvalidOperationException>(() => HomeAssistantService.TurnCall(never, true));
    }

    [Fact]
    public void AThermostatIsRefusedInItsOwnWordsBeforeAnythingAsks()
    {
        // A button or long press can hold one since long before 0.36. It never switched it: a thermostat has no plain on and off. The
        // sentence says what to do, connected or not, and Home Assistant hears nothing.
        var ha = new HomeAssistantService(new NotificationCenter());
        Assert.StartsWith("Thermostate lassen sich nicht einfach umschalten.", ha.SwitchProblem("climate.room"));
        var step = EmberDeck.Services.Steps.Step.Parse(JsonNode.Parse("""{"type":"ha","target":"climate.room","value":"toggle"}"""));
        Assert.Equal("toggle", step.Word);
        // Every device a button could hold in 0.35.3 is a step a button can hold now.
        foreach (var domain in HomeAssistantService.ControlDomains)
            Assert.Equal("ha", EmberDeck.Services.Steps.Step.Parse(EmberDeck.Services.Steps.WidgetAction.AsStep(new JsonObject { ["kind"] = "ha", ["entity"] = domain + ".room" })).Kind);
    }

    [Fact]
    public void ARefusedSubscriptionLogsOnlyHomeAssistantsCodeWord()
    {
        Assert.Equal("id_reuse", HomeAssistantService.SubscribeError(JsonValue.Create("id_reuse")));
        Assert.Equal("other", HomeAssistantService.SubscribeError(JsonValue.Create("light.kitchen not found")));
        Assert.Equal("other", HomeAssistantService.SubscribeError(null));
    }

    [Fact]
    public async Task StartsTheBackOffAgainOnlyAfterTheStatesArrived()
    {
        await using var server = Server();
        var (ha, notes, waits) = Start(server.Url);
        await FakeScope.Until(() => server.EntityEvents == 1);
        await server.Sessions.Single().CloseAsync();
        await FakeScope.Until(() => server.EntityEvents == 2);
        await server.Sessions.Last().CloseAsync();
        await FakeScope.Until(() => server.EntityEvents == 3 && waits.Count == 2);
        Assert.Equal([1, 1], waits);
        Assert.Contains(notes.Read(), n => n.Title == "Verbindung unterbrochen");
        await FakeScope.Until(() => ha.Status == "Verbunden");
    }

    [Fact]
    public async Task ServiceCallsReportHomeAssistantsAnswer()
    {
        await using var server = Server();
        var (ha, _, _) = Start(server.Url);
        await FakeScope.Until(() => server.EntityEvents == 1 && ha.Status == "Verbunden");
        server.CallResult = call => new { id = call["id"]!.GetValue<int>(), type = "result", success = false, error = new { code = "not_found", message = "Service script.emberdeck_test not found." } };
        var refused = await Assert.ThrowsAsync<InvalidOperationException>(() => ha.ToggleAsync("light.desk"));
        Assert.Equal("Home Assistant kennt diesen Dienst nicht.", refused.Message);
        var missing = JsonOptions.Node(await ha.TestAsync());
        Assert.True(missing["missingScript"]!.GetValue<bool>());
        Assert.False(missing["sent"]!.GetValue<bool>());

        server.CallResult = call => new { id = call["id"]!.GetValue<int>(), type = "result", success = false, error = new { code = "unauthorized", message = "Unauthorized" } };
        Assert.StartsWith("Keine Berechtigung", (await Assert.ThrowsAsync<InvalidOperationException>(() => ha.ToggleAsync("light.desk"))).Message);

        server.CallResult = call => new { id = call["id"]!.GetValue<int>(), type = "result", success = true, result = new { } };
        Assert.True(JsonOptions.Node(await ha.TestAsync())["sent"]!.GetValue<bool>());
        Assert.Equal(true, await ha.ToggleAsync("light.desk"));
        var toggle = server.Received.Last(m => m["type"]?.GetValue<string>() == "call_service");
        Assert.Equal(("homeassistant", "toggle", "light.desk"), (toggle["domain"]!.GetValue<string>(), toggle["service"]!.GetValue<string>(), toggle["target"]!["entity_id"]!.GetValue<string>()));

        // Only this service's limit: as a static one it also cut off the calls of tests running at the same time.
        ha.CallTimeout = TimeSpan.FromMilliseconds(300);
        server.CallResult = _ => null; // no answer at all
        Assert.Equal("Home Assistant hat nicht rechtzeitig geantwortet.", (await Assert.ThrowsAsync<InvalidOperationException>(() => ha.ToggleAsync("light.desk"))).Message);
    }

    [Fact]
    public async Task ACallThatLosesItsConnectionSaysSoInWordsThePersonReads()
    {
        await using var server = Server();
        var (ha, _, _) = Start(server.Url);
        await FakeScope.Until(() => server.EntityEvents == 1 && ha.Status == "Verbunden");
        server.CallResult = call => { _ = server.Sessions.Single().CloseAsync(); return null; };
        var lost = await Assert.ThrowsAsync<InvalidOperationException>(() => ha.ToggleAsync("light.desk"));
        Assert.Equal("Home Assistant ist nicht verbunden.", lost.Message);
        Assert.Equal(lost.Message, CommandErrors.Describe(lost, "ha.toggle"));
    }

    [Fact]
    public async Task OlderHomeAssistantGetsTheStateChangedSubscription()
    {
        await using var server = Server();
        server.SubscribeEntitiesKnown = false;
        var (ha, _, _) = Start(server.Url);
        await FakeScope.Until(() => server.Received.Any(m => m["event_type"]?.GetValue<string>() == "state_changed"));
        var legacy = server.Received.Single(m => m["event_type"]?.GetValue<string>() == "state_changed")["id"]!.GetValue<int>();
        await server.Sessions.Single().SendAsync(new
        {
            id = legacy, type = "event", @event = new { data = new { entity_id = "light.desk", old_state = new { state = "on" }, new_state = new { entity_id = "light.desk", state = "off", attributes = new { friendly_name = "Schreibtisch" } } } },
        });
        await FakeScope.Until(() => ControlState(ha, "light.desk") == "off");
        Assert.Equal("Verbunden", ha.Status);
    }

    [Fact]
    public async Task ARefusedConnectionNamesThePort()
    {
        // A port that stays bound without a listener: connections are refused, and the port cannot be handed to another
        // test's server meanwhile (a stopped listener's port could be reused at once by a test running in parallel).
        using var reserved = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        reserved.Bind(new IPEndPoint(IPAddress.Loopback, 0));
        var port = ((IPEndPoint)reserved.LocalEndPoint!).Port;
        // The reason shows only between two attempts (here 30 ms before "Verbinde …" again; a refused connection to this
        // PC takes Windows about 2 s). Polling the status could miss that window on a busy machine, so the status is
        // taken at each change, from the first attempt on.
        var ha = new HomeAssistantService(new NotificationCenter(_directory)) { RetryWait = _ => TimeSpan.FromMilliseconds(30) };
        _services.Add(ha);
        var reason = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        ha.Changed += () => { if (ha.Status is { } status && status.StartsWith("Home Assistant:", StringComparison.Ordinal)) reason.TrySetResult(status); };
        ha.Connect(HomeAssistantService.ValidateUrl($"http://127.0.0.1:{port}/"), "test-token", [], []);
        Assert.Equal("Home Assistant: Verbindung verweigert. Läuft der Dienst, und stimmt der Port?", await reason.Task.WaitAsync(TimeSpan.FromSeconds(30)));
    }

    [Fact]
    public async Task CalendarsLoadTogetherSortedByTimeAndNameTheOnesThatFailed()
    {
        await using var server = Server();
        server.States.Add(FakeHomeAssistant.State("calendar.work", "off", "Arbeit"));
        server.States.Add(FakeHomeAssistant.State("calendar.home", "off", "Familie"));
        var http = new FakeHttp(request => Task.FromResult(request.RequestUri!.AbsolutePath switch
        {
            "/api/calendars/calendar.work" => FakeHttp.Json(new object[]
            {
                new { summary = "New York", start = new { dateTime = "2026-12-15T10:00:00-05:00" }, end = new { dateTime = "2026-12-15T11:00:00-05:00" } },
                new { summary = "Berlin", start = new { dateTime = "2026-12-15T15:00:00+01:00" }, end = new { dateTime = "2026-12-15T16:00:00+01:00" } },
                new { summary = "Ganztag", start = new { date = "2026-12-15" }, end = new { date = "2026-12-16" } },
            }),
            _ => FakeHttp.Text("<html>error</html>", "text/html", HttpStatusCode.InternalServerError),
        }));
        using var scope = new FakeScope(http);
        var (ha, _, _) = Start(server.Url);
        await FakeScope.Until(() => server.EntityEvents == 1 && ha.Status == "Verbunden");
        var result = JsonOptions.Node(await ha.EventsAsync(7));
        // Sorted by the real moment (a text sort would put 10:00-05:00 before 15:00+01:00, although it is an hour later).
        Assert.Equal(["Ganztag", "Berlin", "New York"], result["events"]!.AsArray().Select(e => e!["title"]!.GetValue<string>()));
        Assert.Equal(["Familie"], result["failed"]!.AsArray().Select(e => e!.GetValue<string>()));
        Assert.All(http.Requests, r => Assert.StartsWith("GET " + server.Url, r));
    }

    [Theory]
    [InlineData("http://homeassistant:8123")]
    [InlineData("http://myha.lan:8123")]
    [InlineData("http://ha.home.arpa:8123")]
    [InlineData("http://ha.internal:8123")]
    [InlineData("http://homeassistant.local:8123")]
    [InlineData("http://ha.fritz.box")]
    [InlineData("http://[fd00::20]:8123")]
    [InlineData("https://example.com")]
    public void LocalNamesAndHttpsAreAccepted(string url) => Assert.StartsWith("ws", HomeAssistantService.ValidateUrl(url).Scheme);

    [Theory]
    [InlineData("http://example.com:8123", "HTTPS")]
    [InlineData("http://[2001:4860::8888]:8123", "HTTPS")] // a public IPv6 address has no dot, but is not local
    [InlineData("homeassistant", "nicht erkannt")]
    [InlineData("ftp://homeassistant.local", "nicht erkannt")]
    public void PublicPlainHttpAndUnknownAddressesAreExplained(string url, string reason) =>
        Assert.Contains(reason, Assert.Throws<InvalidDataException>(() => HomeAssistantService.ValidateUrl(url)).Message);

    [Fact]
    public void LocalMeansTheSameForFeedsAndHomeAssistant()
    {
        Assert.True(SafeHttp.LooksLocal(new Uri("http://myha.lan")));
        Assert.True(SafeHttp.LooksLocal(new Uri("http://ha.fritz.box")));
        Assert.False(SafeHttp.LooksLocal(new Uri("http://[2001:4860::8888]/feed")));
        Assert.True(SafeHttp.LooksLocal(new Uri("http://[fe80::1]/feed")));
    }

    [Fact]
    public void AllDayEventsSortAtLocalMidnight()
    {
        var day = HomeAssistantService.EventTime("2026-12-15", allDay: true);
        Assert.Equal(new DateTime(2026, 12, 15, 0, 0, 0), day.LocalDateTime);
        Assert.Equal(DateTimeOffset.MaxValue, HomeAssistantService.EventTime("kein Datum", allDay: false));
    }
}
