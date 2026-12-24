using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Error and offline paths of the internet integrations with simulated answers (429 with Retry-After, 401,
/// 403, 404, time-outs, broken JSON, HTML error pages), so "failures stay visible" is checked without any account.</summary>
[Collection("game-artwork")] // shares the artwork markers and the SteamGridDB key state with IntegrationRoundTwoTests
public sealed class ServiceHttpTests
{
    private const string ClientId = "0123456789abcdef0123456789abcdef";
    private static Task<HttpResponseMessage> Answer(HttpResponseMessage response) => Task.FromResult(response);

    /* ---------------- shared error reasons ---------------- */
    [Fact]
    public void FailuresBecomeOneReadableReason()
    {
        Assert.Equal("Zeitüberschreitung: GitHub antwortet nicht.", ServiceErrors.Describe(new TaskCanceledException("x", new TimeoutException()), "GitHub"));
        Assert.Equal("Home Assistant: Adresse nicht gefunden. Internetverbindung und Adresse prüfen.",
            ServiceErrors.Describe(new HttpRequestException(HttpRequestError.NameResolutionError, "No such host is known.", new SocketException((int)SocketError.HostNotFound)), "Home Assistant"));
        Assert.Equal("Home Assistant: Verbindung verweigert. Läuft der Dienst, und stimmt der Port?",
            ServiceErrors.Describe(new HttpRequestException(HttpRequestError.ConnectionError, "refused", new SocketException((int)SocketError.ConnectionRefused)), "Home Assistant"));
        Assert.Equal("Home Assistant: Zertifikat nicht vertraut. Windows vertraut dem HTTPS-Zertifikat des Servers nicht.",
            ServiceErrors.Describe(new System.Net.WebSockets.WebSocketException("Unable to connect", new HttpRequestException(HttpRequestError.SecureConnectionError, "SSL", new AuthenticationException("remote certificate is invalid"))), "Home Assistant"));
        Assert.Equal("Open-Meteo begrenzt gerade die Anfragen. Später erneut versuchen.", ServiceErrors.Describe(new HttpRequestException("Response status code does not indicate success: 429.", null, HttpStatusCode.TooManyRequests), "Open-Meteo"));
        Assert.Equal("Open-Meteo hat gerade ein Problem (Fehler 502).", ServiceErrors.Describe(new HttpRequestException("Response status code does not indicate success: 502 (Bad Gateway).", null, HttpStatusCode.BadGateway), "Open-Meteo"));
        // Own German texts stay; raw framework texts never reach the person.
        Assert.Equal("Feed nicht gefunden (404).", ServiceErrors.Describe(new HttpRequestException("Feed nicht gefunden (404)."), "Der Feed"));
        Assert.Equal("Antwort von GitHub ist nicht lesbar.", ServiceErrors.Describe(new System.Text.Json.JsonException("'<' is an invalid start of a value."), "GitHub"));
        Assert.Equal("GitHub ist nicht erreichbar.", ServiceErrors.Describe(new HttpRequestException(HttpRequestError.Unknown, "An error occurred while sending the request.", new Exception("raw")), "GitHub"));
    }

    /* ---------------- Spotify ---------------- */
    private static FakeScope SpotifyScope(FakeHttp http)
    {
        var scope = new FakeScope(http);
        scope.Secrets["spotify-refresh"] = "refresh-1";
        File.WriteAllText(AppPaths.FilePath("spotify.json"), new JsonObject { ["clientId"] = ClientId }.ToJsonString());
        return scope;
    }
    private static FakeHttp Spotify(Func<HttpRequestMessage, HttpResponseMessage> api, Func<HttpResponseMessage>? token = null) => new(request =>
        Answer(request.RequestUri!.Host == "accounts.spotify.com" ? (token?.Invoke() ?? FakeHttp.Json(new { access_token = "access-1", expires_in = 3600 })) : api(request)));

    [Theory]
    [InlineData("player")]
    [InlineData("queue")]
    [InlineData("playlists")]
    [InlineData("liked")]
    [InlineData("recent")]
    [InlineData("devices")]
    [InlineData("search")]
    [InlineData("playlist")]
    public async Task SpotifyWithoutAnAccountAnswersEmptyInsteadOfAnError(string part)
    {
        // A dashboard without Spotify is no fault: every part answers its empty state with connected = false, so the
        // bridge logs no "E command spotify.read" at start (an exception there is what the dispatcher logs). No request
        // reaches Spotify; whether a client ID is saved does not matter without a saved sign-in.
        var http = Spotify(_ => FakeHttp.Json(new { }));
        using var scope = new FakeScope(http);
        using var spotify = new SpotifyService();
        var answer = JsonOptions.Node(await spotify.ReadAsync(part, part is "search" ? "song" : part is "playlist" ? "spotify:playlist:abc" : null));
        Assert.False(answer["connected"]!.GetValue<bool>());
        if (part == "player") { Assert.False(answer["active"]!.GetValue<bool>()); Assert.Null(answer["track"]); }
        else Assert.Empty(answer["items"]!.AsArray());
        Assert.Empty(http.Requests);
    }

    [Fact]
    public async Task SpotifyUnknownPartStaysAnErrorWithoutAnAccount()
    {
        using var scope = new FakeScope(Spotify(_ => FakeHttp.Json(new { })));
        using var spotify = new SpotifyService();
        Assert.Equal("Unbekannte Spotify-Ansicht.", (await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ReadAsync("nonsense", null))).Message);
    }

    [Fact]
    public async Task SpotifyWithAnAccountHasNoConnectedFlag()
    {
        using var scope = SpotifyScope(Spotify(_ => FakeHttp.Json(new { devices = Array.Empty<object>() })));
        using var spotify = new SpotifyService();
        Assert.Null(JsonOptions.Node(await spotify.ReadAsync("devices", null))["connected"]);
    }

    [Theory]
    [InlineData("devices", HttpStatusCode.Unauthorized, "Spotify lehnt den Zugang ab. Bitte neu verbinden.")]
    [InlineData("search", HttpStatusCode.Forbidden, "Diese Funktion erlaubt Spotify für die eigene App nicht (Development Mode).")]
    [InlineData("queue", HttpStatusCode.NotFound, "Kein aktives Spotify-Gerät. Spotify einmal öffnen und abspielen.")]
    public async Task SpotifyStatusCodesBecomeTheirReasons(string part, HttpStatusCode status, string reason)
    {
        using var scope = SpotifyScope(Spotify(_ => FakeHttp.Json(new { error = new { status = (int)status, message = "x" } }, status)));
        using var spotify = new SpotifyService();
        var error = await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ReadAsync(part, part == "search" ? "song" : null));
        Assert.Equal(reason, error.Message);
    }

    [Fact]
    public async Task SpotifyRenewsARefusedAccessTokenOnceAndAsksAgain()
    {
        // An access token refused before its time (rights changed): renewed once, the request asked again, no message.
        var refusals = 1;
        var http = Spotify(_ => refusals-- > 0
            ? FakeHttp.Json(new { error = new { status = 401, message = "The access token expired" } }, HttpStatusCode.Unauthorized)
            : FakeHttp.Json(new { devices = Array.Empty<object>() }));
        using var scope = SpotifyScope(http);
        using var spotify = new SpotifyService();
        Assert.Empty(JsonOptions.Node(await spotify.ReadAsync("devices", null))["items"]!.AsArray());
        Assert.Equal(2, http.Count("me/player/devices"));
        Assert.Equal(2, http.Count("accounts.spotify.com"));
    }

    [Fact]
    public async Task SpotifyAsksToConnectAgainOnlyAfterASecondRefusal()
    {
        var http = Spotify(_ => FakeHttp.Json(new { error = new { status = 401 } }, HttpStatusCode.Unauthorized));
        using var scope = SpotifyScope(http);
        using var spotify = new SpotifyService();
        Assert.Equal("Spotify lehnt den Zugang ab. Bitte neu verbinden.", (await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ReadAsync("devices", null))).Message);
        Assert.Equal(2, http.Count("me/player/devices")); // exactly one more try, never a loop
    }

    [Fact]
    public async Task SpotifyPausesAnEndpointAfter429AndDoesNotAskAgain()
    {
        var http = Spotify(_ => { var r = FakeHttp.Json(new { error = new { status = 429 } }, HttpStatusCode.TooManyRequests); r.Headers.RetryAfter = new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.FromSeconds(90)); return r; });
        using var scope = SpotifyScope(http);
        using var spotify = new SpotifyService();
        Assert.Equal("Spotify bittet um eine kurze Pause.", (await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ReadAsync("devices", null))).Message);
        Assert.Equal("Spotify bittet um eine kurze Pause.", (await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ReadAsync("devices", null))).Message);
        Assert.Equal(1, http.Count("me/player/devices"));
    }

    [Fact]
    public async Task SpotifyKeepsTheLastListWhenLoadingFails()
    {
        HttpResponseMessage? failure = null;
        using var scope = SpotifyScope(Spotify(request => failure != null && request.RequestUri!.AbsolutePath.EndsWith("/me/tracks")
            ? failure
            : request.RequestUri!.AbsolutePath.EndsWith("/me/tracks")
                ? FakeHttp.Json(new { items = new[] { new { track = new { uri = "spotify:track:abc", name = "Lied", duration_ms = 1000, artists = new[] { new { name = "Band" } } } } } })
                : FakeHttp.Json(new { })));
        using var spotify = new SpotifyService();
        Assert.Single(JsonOptions.Node(await spotify.ReadAsync("liked", null))["items"]!.AsArray());
        // An outage with an HTML error page (no JSON): the last list stays, with a readable reason.
        await spotify.ActAsync(new JsonObject { ["action"] = "like", ["uri"] = "spotify:track:abc" }); // marks the list as changed
        failure = FakeHttp.Text("<html>Bad gateway</html>", "text/html", HttpStatusCode.BadGateway);
        var kept = JsonOptions.Node(await spotify.ReadAsync("liked", null));
        Assert.Single(kept["items"]!.AsArray());
        Assert.Equal("Spotify ist gerade nicht erreichbar.", kept["stale"]?.GetValue<string>());
        // A pause Spotify asks for: the last list stays with that reason.
        await spotify.ActAsync(new JsonObject { ["action"] = "unlike", ["uri"] = "spotify:track:abc" });
        failure = FakeHttp.Json(new { error = new { status = 429 } }, HttpStatusCode.TooManyRequests);
        kept = JsonOptions.Node(await spotify.ReadAsync("liked", null));
        Assert.Single(kept["items"]!.AsArray());
        Assert.Equal("Spotify bittet um eine kurze Pause.", kept["stale"]?.GetValue<string>());
    }

    [Fact]
    public async Task SpotifyForgetsAnExpiredSignIn()
    {
        using var scope = SpotifyScope(Spotify(_ => FakeHttp.Json(new { }), () => FakeHttp.Json(new { error = "invalid_grant" }, HttpStatusCode.BadRequest)));
        using var spotify = new SpotifyService();
        Assert.Equal("Die Spotify-Anmeldung ist abgelaufen. Bitte neu verbinden.", (await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ReadAsync("devices", null))).Message);
        Assert.False(scope.Secrets.ContainsKey("spotify-refresh"));
    }

    [Fact]
    public async Task SpotifyServerErrorsAndParallelRefreshesStayUnderControl()
    {
        // An HTML error page from Spotify fails as an error with a readable reason, never as data or a parser message.
        // Parallel calls share one token renewal.
        using (var scope = SpotifyScope(Spotify(_ => FakeHttp.Text("<html>Bad gateway</html>", "text/html", HttpStatusCode.BadGateway))))
        using (var spotify = new SpotifyService())
            Assert.Equal("Spotify ist gerade nicht erreichbar.", (await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ReadAsync("devices", null))).Message);
        // The token endpoint answering with an HTML page during an outage: the same reason, and the sign-in is kept.
        using (var scope = SpotifyScope(Spotify(_ => FakeHttp.Json(new { }), () => FakeHttp.Text("<html>busy</html>", "text/html", HttpStatusCode.ServiceUnavailable))))
        using (var spotify = new SpotifyService())
        {
            Assert.Equal("Spotify ist gerade nicht erreichbar.", (await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ReadAsync("devices", null))).Message);
            Assert.Equal("refresh-1", scope.Secrets["spotify-refresh"]);
        }

        var http = Spotify(_ => FakeHttp.Json(new { devices = Array.Empty<object>() }), () => FakeHttp.Json(new { access_token = "access-2", expires_in = 3600, refresh_token = "refresh-2" }));
        using (var scope = SpotifyScope(http))
        using (var spotify = new SpotifyService())
        {
            await Task.WhenAll(spotify.ReadAsync("devices", null), spotify.ReadAsync("devices", null), spotify.ReadAsync("devices", null));
            Assert.Equal("refresh-2", scope.Secrets["spotify-refresh"]);
            Assert.Equal(1, http.Count("accounts.spotify.com"));
        }
    }

    /* ---------------- GitHub ---------------- */
    [Fact]
    public async Task GitHubFailuresAreExplained()
    {
        async Task<string> Check(Func<HttpRequestMessage, Task<HttpResponseMessage>> answer)
        {
            using var scope = new FakeScope(new FakeHttp(answer));
            using var github = new GitHubService();
            var result = JsonOptions.Node(await github.CheckAsync("octo/demo"));
            Assert.False(result["ok"]!.GetValue<bool>());
            return result["error"]!.GetValue<string>();
        }
        Assert.Equal("GitHub lehnt das Token ab (abgelaufen oder falsch).", await Check(_ => Answer(FakeHttp.Json(new { message = "Bad credentials" }, HttpStatusCode.Unauthorized))));
        Assert.Equal("GitHub-Limit für diese Stunde erreicht.", await Check(_ => { var r = FakeHttp.Json(new { }, HttpStatusCode.Forbidden); r.Headers.Add("x-ratelimit-remaining", "0"); return Answer(r); }));
        Assert.Equal("Zeitüberschreitung: GitHub antwortet nicht.", await Check(_ => throw new TaskCanceledException("t", new TimeoutException())));
        Assert.Equal("Antwort von GitHub ist nicht lesbar.", await Check(_ => Answer(FakeHttp.Json("{\"full_name\":"))));
        Assert.Equal("Antwort von GitHub ist nicht lesbar.", await Check(_ => Answer(FakeHttp.Json(""))));
        Assert.Equal("GitHub: Adresse nicht gefunden. Internetverbindung und Adresse prüfen.",
            await Check(_ => throw new HttpRequestException(HttpRequestError.NameResolutionError, "No such host is known.", new SocketException((int)SocketError.HostNotFound))));
    }

    [Fact]
    public async Task ATokenGitHubRefusesIsNoLongerSignedInUntilItIsAcceptedAgain()
    {
        var refused = true;
        HttpStatusCode? other = null;
        using var scope = new FakeScope(new FakeHttp(_ => Answer(other is { } status ? FakeHttp.Json(new { message = "x" }, status) : refused
            ? FakeHttp.Json(new { message = "Bad credentials" }, HttpStatusCode.Unauthorized) : FakeHttp.Json(new { full_name = "octo/demo", login = "octo" }))));
        using var github = new GitHubService();
        (bool Authenticated, bool Rejected) State() { var s = JsonOptions.Node(github.RateStatus()); return (s["authenticated"]!.GetValue<bool>(), s["rejected"]!.GetValue<bool>()); }
        Assert.Equal((false, false), State());
        scope.Secrets["github-token"] = new string('a', 40);
        Assert.Equal((true, false), State());
        await github.CheckAsync("octo/demo");
        Assert.Equal((false, true), State());
        refused = false;
        foreach (var neutral in new[] { HttpStatusCode.TooManyRequests, HttpStatusCode.NotFound, HttpStatusCode.BadGateway, HttpStatusCode.Forbidden })
        {
            other = neutral;
            await github.CheckAsync("octo/demo");
            Assert.Equal((false, true), State()); // says nothing about the token
        }
        other = null;
        await github.CheckAsync("octo/demo");
        Assert.Equal((true, false), State());
        refused = true;
        await github.CheckAsync("octo/other");
        Assert.Equal((false, true), State());
        refused = false;
        await github.SetTokenAsync(new string('b', 40)); // a new token starts clean
        Assert.Equal((true, false), State());
    }

    /* ---------------- Weather ---------------- */
    /// <summary>An invented Open-Meteo answer with every field the widget reads.</summary>
    private static object WeatherAnswer(double temperature = 3.5) => new
    {
        current = new { time = "2026-12-12T12:00", temperature_2m = temperature, weather_code = 1, is_day = 1 },
        hourly = new { time = new[] { "2026-12-12T12:00", "2026-12-12T13:00" }, temperature_2m = new[] { 3.5, 4.0 }, weather_code = new[] { 1, 2 } },
        daily = new { time = new[] { "2026-12-12" }, weather_code = new[] { 2 }, temperature_2m_max = new[] { 6.0 }, temperature_2m_min = new[] { 1.0 } },
    };

    [Fact]
    public async Task WeatherKeepsTheLastValuesWhenARefreshFails()
    {
        var online = true;
        using var scope = new FakeScope(new FakeHttp(_ => online
            ? Answer(FakeHttp.Json(WeatherAnswer()))
            : throw new HttpRequestException(HttpRequestError.NameResolutionError, "No such host is known.", new SocketException((int)SocketError.HostNotFound))));
        var weather = new WeatherService { Fresh = TimeSpan.Zero };
        var place = new JsonObject { ["latitude"] = 52.5, ["longitude"] = 13.4 };
        var first = await weather.ReadAsync(place);
        online = false;
        var kept = await weather.ReadAsync(place);
        Assert.Equal(first["updatedAt"]!.ToJsonString(), kept["updatedAt"]!.ToJsonString());
        Assert.Equal("Open-Meteo: Adresse nicht gefunden. Internetverbindung und Adresse prüfen.", kept["stale"]!.GetValue<string>());
        Assert.Equal(3.5, kept["data"]!["current"]!["temperature_2m"]!.GetValue<double>());
        // Another place without earlier values: a German reason instead of a raw English message.
        var error = await Assert.ThrowsAsync<InvalidDataException>(() => weather.ReadAsync(new JsonObject { ["latitude"] = 48.1, ["longitude"] = 11.6 }));
        Assert.StartsWith("Open-Meteo: Adresse nicht gefunden", error.Message);
        Assert.StartsWith("Open-Meteo: Adresse nicht gefunden", (await Assert.ThrowsAsync<InvalidDataException>(() => weather.SearchAsync("Berlin"))).Message);
    }

    [Fact]
    public async Task AnUnexpectedWeatherAnswerIsAFailedRefreshNotABrokenWidget()
    {
        // A provider answer without the hours (a changed format): a clear reason, and the last good weather stays.
        object answer = WeatherAnswer();
        using var scope = new FakeScope(new FakeHttp(_ => Answer(FakeHttp.Json(answer))));
        var weather = new WeatherService { Fresh = TimeSpan.Zero };
        var place = new JsonObject { ["latitude"] = 52.5, ["longitude"] = 13.4 };
        await weather.ReadAsync(place);
        answer = new { current = new { time = "2026-12-12T13:00", temperature_2m = 9.0, weather_code = 3 }, daily = new { time = new[] { "2026-12-12" } } };
        var kept = await weather.ReadAsync(place);
        Assert.Equal("Unerwartete Wetterantwort.", kept["stale"]!.GetValue<string>());
        Assert.Equal(3.5, kept["data"]!["current"]!["temperature_2m"]!.GetValue<double>());
        // Without earlier weather the same reason comes as the error.
        var error = await Assert.ThrowsAsync<InvalidDataException>(() => weather.ReadAsync(new JsonObject { ["latitude"] = 48.1, ["longitude"] = 11.6 }));
        Assert.Equal("Unerwartete Wetterantwort.", error.Message);
        // A temperature that is not a number fails the same way.
        Assert.Throws<InvalidDataException>(() => WeatherService.Checked(JsonNode.Parse("""{"current":{"time":"x","temperature_2m":"warm","weather_code":1},"hourly":{"time":["a"],"temperature_2m":[1]},"daily":{"time":["d"],"temperature_2m_max":[1],"temperature_2m_min":[0]}}""")!));
        Assert.NotNull(WeatherService.Checked(JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(WeatherAnswer()))!));
    }

    [Fact]
    public async Task WeatherAsksForSunriseAndSunsetForTheClocksDayArc()
    {
        // 0.34: the day arc of the clock draws the sun between sunrise and sunset at the weather's place. The request
        // names them (and the seconds of daylight, for polar day and night); the answer reaches the interface as it came.
        string? asked = null;
        var answer = new
        {
            current = new { time = "2026-12-12T12:00", temperature_2m = 3.5, weather_code = 1, is_day = 1 },
            hourly = new { time = new[] { "2026-12-12T12:00" }, temperature_2m = new[] { 3.5 }, weather_code = new[] { 1 } },
            daily = new { time = new[] { "2026-12-12" }, weather_code = new[] { 2 }, temperature_2m_max = new[] { 6.0 }, temperature_2m_min = new[] { 1.0 },
                sunrise = new[] { "2026-12-12T08:09" }, sunset = new[] { "2026-12-12T15:51" }, daylight_duration = new[] { 27_720.5 } },
        };
        using var scope = new FakeScope(new FakeHttp(request => { asked = request.RequestUri!.ToString(); return Answer(FakeHttp.Json(answer)); }));
        var weather = await new WeatherService { Fresh = TimeSpan.Zero }.ReadAsync(new JsonObject { ["latitude"] = 52.5, ["longitude"] = 13.4 });
        Assert.Contains("daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,daylight_duration,", asked);
        Assert.Contains("timezone=auto", asked);
        Assert.Equal("2026-12-12T08:09", weather["data"]!["daily"]!["sunrise"]![0]!.GetValue<string>());
        Assert.Equal("2026-12-12T15:51", weather["data"]!["daily"]!["sunset"]![0]!.GetValue<string>());
        Assert.Equal(27_720.5, weather["data"]!["daily"]!["daylight_duration"]![0]!.GetValue<double>());
        // An answer without them (an older cached form) is still a valid weather answer: the clock then says so.
        Assert.NotNull(WeatherService.Checked(JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(WeatherAnswer()))!));
    }

    /// <summary>The weather of one place, as the PC's own dashboard and as a phone or tablet ("kept") read it, from a weather
    /// service that answers a request only when the test says so.</summary>
    private sealed class SlowWeather : IDisposable
    {
        private readonly Queue<TaskCompletionSource<HttpResponseMessage>> _asked = new();
        private readonly FakeHttp _http;
        private readonly FakeScope _scope;
        private readonly WeatherService _service;
        public DateTimeOffset Clock = new(2026, 12, 24, 12, 0, 0, TimeSpan.Zero);
        public SlowWeather()
        {
            _http = new FakeHttp(_ => { var answer = new TaskCompletionSource<HttpResponseMessage>(); _asked.Enqueue(answer); return answer.Task; });
            _scope = new FakeScope(_http);
            _service = new WeatherService { Now = () => Clock };
        }
        public int Requests => _http.Requests.Count;
        public void Answer(double temperature) => Answer(FakeHttp.Json(WeatherAnswer(temperature)));
        public void Answer(HttpResponseMessage response) => _asked.Dequeue().SetResult(response);
        public Task<JsonNode> Panel() => _service.ReadAsync(new JsonObject { ["latitude"] = 52.5, ["longitude"] = 13.4 });
        public Task<JsonNode> Device(double latitude = 52.5) => _service.ReadAsync(new JsonObject { ["latitude"] = latitude, ["longitude"] = 13.4, ["kept"] = true });
        public void Dispose() => _scope.Dispose();
    }
    private static double Temperature(JsonNode answer) => answer["data"]!["current"]!["temperature_2m"]!.GetValue<double>();
    private static Task<T> Soon<T>(Task<T> read) => read.WaitAsync(TimeSpan.FromSeconds(5));

    [Fact]
    public async Task ADeviceGetsTheWeatherThePcHasAtOnceAndTheNewerOneAMomentLater()
    {
        using var weather = new SlowWeather();
        // Nothing there yet: the first ones wait, all for the same request.
        var first = new[] { weather.Device(), weather.Panel(), weather.Device() };
        Assert.DoesNotContain(first, read => read.IsCompleted);
        weather.Answer(3.5);
        Assert.All(await Soon(Task.WhenAll(first)), answer => { Assert.Equal(3.5, Temperature(answer)); Assert.Null(answer["renewing"]); });
        Assert.Equal(1, weather.Requests);

        // A quarter of an hour later the device has the same weather at once, with its time, and the PC fetches the next.
        var before = weather.Clock;
        weather.Clock += TimeSpan.FromMinutes(16);
        var read = weather.Device();
        Assert.True(read.IsCompleted);
        var kept = await read;
        Assert.Equal((3.5, before), (Temperature(kept), kept["updatedAt"]!.GetValue<DateTimeOffset>()));
        Assert.True(kept["renewing"]!.GetValue<bool>());
        Assert.Null(kept["stale"]);
        // The PC's own dashboard waits for the new one, and so nobody asks the service twice.
        var panel = weather.Panel();
        Assert.False(panel.IsCompleted);
        Assert.True(weather.Device().IsCompleted);
        weather.Answer(7);
        Assert.Equal(7, Temperature(await Soon(panel)));
        var next = await Soon(weather.Device());
        Assert.Equal((7, null, weather.Clock), (Temperature(next), next["renewing"], next["updatedAt"]!.GetValue<DateTimeOffset>()));
        Assert.Equal(2, weather.Requests);
    }

    [Fact]
    public async Task ADeviceWaitsRatherThanGettingWeatherOlderThanThreeHoursOrOfAnotherPlace()
    {
        using var weather = new SlowWeather();
        var first = weather.Device();
        weather.Answer(3.5);
        await Soon(first);
        weather.Clock += TimeSpan.FromHours(3) - TimeSpan.FromMinutes(1);
        Assert.True(weather.Device().IsCompleted);
        weather.Clock += TimeSpan.FromMinutes(1);
        var late = weather.Device();
        var elsewhere = weather.Device(48.1);
        Assert.False(late.IsCompleted || elsewhere.IsCompleted);
        weather.Answer(9);
        weather.Answer(1);
        Assert.Equal((9, 1), (Temperature(await Soon(late)), Temperature(await Soon(elsewhere))));
    }

    [Fact]
    public async Task ADeviceIsToldWhenThePcCouldNotRenewTheWeatherItHas()
    {
        using var weather = new SlowWeather();
        var first = weather.Device();
        weather.Answer(3.5);
        await Soon(first);
        weather.Clock += TimeSpan.FromMinutes(20);
        Assert.Null((await Soon(weather.Device()))["stale"]);
        // The connection breaks in the middle of the answer. From then on the device's weather says so, while the PC tries again.
        weather.Answer(new HttpResponseMessage { Content = new StreamContent(new BrokenStream()) });
        JsonNode? kept = null;
        await FakeScope.Until(() => (kept = weather.Device().GetAwaiter().GetResult())["stale"] != null);
        Assert.Equal((3.5, "Verbindung zu Open-Meteo unterbrochen."), (Temperature(kept!), kept!["stale"]!.GetValue<string>()));
        // The next one that works takes the note away again.
        Assert.True((await Soon(weather.Device()))["renewing"]!.GetValue<bool>());
        Assert.Equal(3, weather.Requests);
        weather.Answer(8);
        await FakeScope.Until(() => (kept = weather.Device().GetAwaiter().GetResult())["renewing"] == null);
        Assert.Equal((8, null), (Temperature(kept!), kept!["stale"]));
    }
    private sealed class BrokenStream : MemoryStream
    {
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) => throw new IOException("The response ended prematurely.");
    }

    [Fact]
    public async Task WeatherAsksForWhatItFeelsLikeAndTheChancesOfRain()
    {
        // 0.35.2: the weather sheet of a phone or tablet shows them. The answer reaches the interface as it came, an hour
        // without a chance too; only the rounded place goes out, as before.
        string? asked = null;
        var answer = new
        {
            current = new { time = "2026-12-12T12:00", temperature_2m = 3.5, weather_code = 1, is_day = 1, apparent_temperature = -0.4 },
            hourly = new { time = new[] { "2026-12-12T12:00", "2026-12-12T13:00" }, temperature_2m = new[] { 3.5, 3.1 }, weather_code = new[] { 1, 61 }, precipitation_probability = new int?[] { 40, null } },
            daily = new { time = new[] { "2026-12-12" }, weather_code = new[] { 2 }, temperature_2m_max = new[] { 6.0 }, temperature_2m_min = new[] { 1.0 }, precipitation_probability_max = new[] { 85 } },
        };
        using var scope = new FakeScope(new FakeHttp(request => { asked = request.RequestUri!.ToString(); return Answer(FakeHttp.Json(answer)); }));
        var weather = await new WeatherService { Fresh = TimeSpan.Zero }.ReadAsync(new JsonObject { ["latitude"] = 52.51234, ["longitude"] = 13.45678 });
        Assert.StartsWith("https://api.open-meteo.com/v1/forecast?latitude=52.51&longitude=13.46&", asked);
        Assert.Contains("&current=temperature_2m,weather_code,is_day,apparent_temperature&", asked);
        Assert.Contains("&hourly=temperature_2m,weather_code,precipitation_probability&", asked);
        Assert.Contains(",precipitation_probability_max&", asked);
        var data = weather["data"]!;
        Assert.Equal(-0.4, data["current"]!["apparent_temperature"]!.GetValue<double>());
        Assert.Equal(new int?[] { 40, null }, data["hourly"]!["precipitation_probability"]!.AsArray().Select(chance => chance?.GetValue<int>()));
        Assert.Equal(85, data["daily"]!["precipitation_probability_max"]![0]!.GetValue<int>());
    }

    /* ---------------- Steam ---------------- */
    [Fact]
    public async Task SteamMarksOldAndIncompleteFriendLists()
    {
        const string me = "76561198000000001";
        var friendIds = Enumerable.Range(2, 150).Select(i => "765611980000" + i.ToString("00000")).ToArray();
        var online = true;
        var http = new FakeHttp(request =>
        {
            if (!online) throw new HttpRequestException(HttpRequestError.ConnectionError, "down", new SocketException((int)SocketError.NetworkUnreachable));
            var url = request.RequestUri!.AbsoluteUri;
            if (url.Contains("GetFriendList")) return Answer(FakeHttp.Json(new { friendslist = new { friends = friendIds.Select(id => new { steamid = id }) } }));
            var ids = System.Web.HttpUtility.ParseQueryString(request.RequestUri.Query)["steamids"]!.Split(',');
            // The second part of the list fails: friends must not silently go missing.
            if (ids.Length < 100) return Answer(FakeHttp.Json(new { }, HttpStatusCode.InternalServerError));
            return Answer(FakeHttp.Json(new { response = new { players = ids.Select(id => new { steamid = id, personaname = "P" + id[^3..], personastate = 1, communityvisibilitystate = 3 }) } }));
        });
        using var scope = new FakeScope(http);
        scope.Secrets["steam-key"] = new string('A', 32);
        using var steam = new SteamService();
        await steam.ConfigureAsync(new JsonObject { ["steamId"] = me });
        var fresh = JsonOptions.Node(await steam.FriendsAsync());
        Assert.True(fresh["partial"]!.GetValue<bool>());
        Assert.Equal(100, fresh["friends"]!.AsArray().Count);
        Assert.Null(fresh["stale"]);

        await steam.ConfigureAsync(new JsonObject { ["steamId"] = me }); // forgets the 60-second cache
        online = false;
        var old = JsonOptions.Node(await steam.FriendsAsync());
        Assert.Equal("Steam ist gerade nicht erreichbar.", old["stale"]!.GetValue<string>());
        Assert.Equal(fresh["at"]!.GetValue<long>(), old["at"]!.GetValue<long>());
        Assert.Equal(100, old["friends"]!.AsArray().Count);
        try { File.Delete(AppPaths.FilePath("steam.json")); } catch (IOException) { }
    }

    /* ---------------- SteamGridDB ---------------- */
    [Fact]
    public async Task SteamGridDbKeyIsCheckedWhenSavedAndARefusedKeyStopsRequests()
    {
        var valid = false;
        var http = new FakeHttp(_ => Answer(valid ? FakeHttp.Json(new { success = true, data = Array.Empty<object>() }) : FakeHttp.Json(new { success = false }, HttpStatusCode.Unauthorized)));
        using var scope = new FakeScope(http);
        using var games = new GameService();
        var key = new string('k', 32);
        Assert.Equal("SteamGridDB lehnt den API-Schlüssel ab.", (await Assert.ThrowsAsync<InvalidDataException>(() => games.ConfigureAsync(new JsonObject { ["apiKey"] = key }))).Message);
        Assert.False(scope.Secrets.ContainsKey("steamgriddb-key"));
        valid = true;
        var status = JsonOptions.Node(await games.ConfigureAsync(new JsonObject { ["apiKey"] = key }));
        Assert.True(status["steamGridDb"]!.GetValue<bool>());
        Assert.False(status["invalidKey"]!.GetValue<bool>());
        Assert.Contains("search/autocomplete/test", http.Requests.Last());

        // The key is withdrawn later: the first 401 marks it, the settings warn, no further requests are made with it.
        valid = false;
        var grid = typeof(GameService).GetMethod("GridAsync", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)!;
        await Assert.ThrowsAsync<InvalidOperationException>(() => (Task<JsonNode?>)grid.Invoke(games, [key, "grids/steam/1", false])!);
        Assert.True(JsonOptions.Node(GameService.Status())["invalidKey"]!.GetValue<bool>());
        var gridKey = typeof(GameService).GetMethod("GridKey", System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic)!;
        Assert.Null(gridKey.Invoke(null, []));
        await games.ConfigureAsync(new JsonObject { ["remove"] = true });
        Assert.False(JsonOptions.Node(GameService.Status())["invalidKey"]!.GetValue<bool>());
    }

    private static HttpResponseMessage Picture() =>
        new(HttpStatusCode.OK) { Content = new ByteArrayContent(Convert.FromBase64String(Png)) { Headers = { ContentType = new("image/png") } } };

    [Fact]
    public async Task BrokenSteamArtworkFallsThroughToTheNextPicture()
    {
        var http = new FakeHttp(request => Answer(request.RequestUri!.AbsolutePath.EndsWith("_2x.jpg", StringComparison.Ordinal)
            ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent([1, 2, 3]) { Headers = { ContentType = new("image/jpeg") } } }
            : Picture()));
        using var scope = new FakeScope(http);
        using var games = new GameService();
        var game = new GameEntry("steam:999999902", "Test Game", "Steam", @"C:\missing", "[]", "");
        var jpeg = await games.DownloadCoverAsync(game);
        Assert.NotNull(jpeg);
        Assert.Equal(2, http.Count("cdn.cloudflare.steamstatic.com"));
        Assert.Equal(0, http.Count("steamgriddb.com"));
    }

    [Fact]
    public async Task SteamGamesAskSteamFirstAndSteamGridDbOnlyWhenSteamHasNoPicture()
    {
        // SteamGridDB learns a Steam game only when Steam itself has no picture for it; other launchers' games by title.
        var steamHasIt = true;
        var http = new FakeHttp(request => Answer(request.RequestUri!.Host switch
        {
            "cdn.cloudflare.steamstatic.com" => steamHasIt ? Picture() : FakeHttp.Text("missing", "text/plain", HttpStatusCode.NotFound),
            "www.steamgriddb.com" => request.RequestUri.AbsolutePath.Contains("/search/", StringComparison.Ordinal)
                ? FakeHttp.Json(new { success = true, data = new[] { new { id = 77, name = "Lantern Woods" } } })
                : FakeHttp.Json(new { success = true, data = new[] { new { url = "https://cdn2.steamgriddb.com/grid/a.png" } } }),
            "cdn2.steamgriddb.com" => Picture(),
            _ => FakeHttp.Text("unexpected", "text/plain", HttpStatusCode.NotFound),
        }));
        using var scope = new FakeScope(http);
        scope.Secrets["steamgriddb-key"] = new string('k', 32);
        using var games = new GameService();
        var steamGame = new GameEntry("steam:999999901", "Test Game", "Steam", @"C:\missing", "[]", "");
        Assert.NotNull(await games.DownloadCoverAsync(steamGame));
        Assert.Equal(0, http.Count("steamgriddb.com"));

        steamHasIt = false;
        Assert.NotNull(await games.DownloadCoverAsync(steamGame));
        Assert.Contains(http.Requests, r => r.Contains("www.steamgriddb.com/api/v2/grids/steam/999999901", StringComparison.Ordinal));

        var other = new GameEntry("epic:lantern", "Lantern Woods", "Epic", @"C:\missing", "[]", "");
        Assert.NotNull(await games.DownloadCoverAsync(other));
        Assert.Contains(http.Requests, r => r.Contains("www.steamgriddb.com/api/v2/search/autocomplete/", StringComparison.Ordinal));
        Assert.Contains(http.Requests, r => r.Contains("grids/game/77", StringComparison.Ordinal));
    }

    [Fact]
    public async Task AGameWithoutCoverShowsItsIconAndIsNotAskedAgainForADay()
    {
        // A game of another launcher that SteamGridDB does not know, with a SteamGridDB key: the first look-up misses and
        // the game's own icon stands in. The next start shows the stored icon without asking again, until "Neu einlesen".
        var http = new FakeHttp(request => Answer(request.RequestUri!.AbsolutePath.Contains("/search/", StringComparison.Ordinal)
            ? FakeHttp.Json(new { success = true, data = Array.Empty<object>() })
            : FakeHttp.Text("missing", "text/plain", HttpStatusCode.NotFound)));
        using var scope = new FakeScope(http);
        scope.Secrets["steamgriddb-key"] = new string('k', 32);
        using var games = new GameService();
        var exe = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe");
        var game = new GameEntry("epic:" + Guid.NewGuid().ToString("N"), "Lantern Woods Unlisted", "Epic", Path.GetDirectoryName(exe)!,
            System.Text.Json.JsonSerializer.Serialize(new[] { exe }), "");

        var first = await games.CoverForAsync(game);
        Assert.StartsWith("data:image/png;base64,", first);
        var asked = http.Count("www.steamgriddb.com");
        Assert.True(asked > 0);

        Assert.Equal(first, await games.CoverForAsync(game));
        Assert.Equal(asked, http.Count("www.steamgriddb.com"));

        GameService.ForgetMissingArtwork(); // "Neu einlesen"
        Assert.Equal(first, await games.CoverForAsync(game));
        Assert.True(http.Count("www.steamgriddb.com") > asked);
    }

    [Fact]
    public async Task ASteamGridDbAnswerOverTwoMegabytesIsNotRead()
    {
        // No Content-Length: the limit applies while reading.
        var http = new FakeHttp(_ => Answer(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new Filler(GameService.MaxGridAnswer + 100_000)) }));
        using var scope = new FakeScope(http);
        using var games = new GameService();
        Assert.Equal("Antwort ist zu groß.", (await Assert.ThrowsAsync<InvalidDataException>(() => games.ConfigureAsync(new JsonObject { ["apiKey"] = new string('k', 32) }))).Message);
        Assert.False(scope.Secrets.ContainsKey("steamgriddb-key"));
    }

    /// <summary>A body of the given length that does not say its length (no Content-Length).</summary>
    internal sealed class Filler(long length) : Stream
    {
        private long _left = length;
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count)
        {
            var n = (int)Math.Min(count, _left);
            Array.Fill(buffer, (byte)' ', offset, n);
            _left -= n;
            return n;
        }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    /* ---------------- Feeds: headlines first, pictures after ---------------- */
    private const string Png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    [Fact]
    public async Task NewsHeadlinesComeFirstAndPicturesFollow()
    {
        var picture = HttpStatusCode.OK;
        var http = new FakeHttp(request => Answer(request.RequestUri!.AbsolutePath switch
        {
            "/feed" => FakeHttp.Text("""
                <?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Demo</title>
                <item><title>Erste</title><link>https://example.com/1</link><guid>1</guid><media:thumbnail url="https://example.com/a.png"/></item>
                <item><title>Zweite</title><link>https://example.com/2</link><guid>2</guid><media:thumbnail url="https://example.com/b.png"/></item>
                </channel></rss>
                """, "application/rss+xml", HttpStatusCode.OK),
            "/a.png" when picture == HttpStatusCode.OK => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Convert.FromBase64String(Png)) { Headers = { ContentType = new("image/png") } } },
            _ => new HttpResponseMessage(HttpStatusCode.NotFound),
        }));
        using var scope = new FakeScope(http);
        using var feeds = new FeedService();
        var read = JsonOptions.Node(await feeds.ReadAsync(new JsonObject { ["feeds"] = new JsonArray(new JsonObject { ["id"] = "f", ["url"] = "https://example.com/feed" }) }));
        var items = read["items"]!.AsArray();
        Assert.All(items, i => { Assert.True(i!["imagePending"]!.GetValue<bool>()); Assert.Null(i["image"]); });
        Assert.Equal(0, http.Count(".png")); // no picture was waited for
        var ids = new JsonArray(items.Select(i => (JsonNode?)JsonValue.Create(i!["id"]!.GetValue<string>())).ToArray());
        var pictures = JsonOptions.Node(await feeds.ImagesAsync(new JsonObject { ["ids"] = ids.DeepClone() }));
        Assert.StartsWith("data:image/jpeg;base64,", pictures[items[0]!["id"]!.GetValue<string>()]!.GetValue<string>());
        Assert.Null(pictures[items[1]!["id"]!.GetValue<string>()]);
        // A failed picture is remembered for a while (no request storm), a loaded one comes with the next headlines.
        await feeds.ImagesAsync(new JsonObject { ["ids"] = ids.DeepClone() });
        Assert.Equal(1, http.Count("b.png"));
        var again = JsonOptions.Node(await feeds.ReadAsync(new JsonObject { ["feeds"] = new JsonArray(new JsonObject { ["id"] = "f", ["url"] = "https://example.com/feed" }) }));
        Assert.NotNull(again["items"]![0]!["image"]);
        Assert.False(again["items"]![1]!["imagePending"]!.GetValue<bool>());
    }

    [Fact]
    public async Task APictureServerThatSendsByteByByteCannotHoldTheRead()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        using var stop = new CancellationTokenSource();
        _ = Task.Run(async () =>
        {
            using var client = await listener.AcceptTcpClientAsync(stop.Token);
            var stream = client.GetStream();
            var buffer = new byte[4096];
            _ = await stream.ReadAsync(buffer, stop.Token); // the request; its content does not matter
            await stream.WriteAsync(Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: image/png\r\nContent-Length: 100000\r\n\r\n"), stop.Token);
            try { while (!stop.IsCancellationRequested) { await stream.WriteAsync(new byte[] { 0 }, stop.Token); await Task.Delay(200, stop.Token); } }
            catch (Exception ex) when (ex is IOException or OperationCanceledException or ObjectDisposedException) { }
        });
        using var http = SafeHttp.Create(publicOnly: false, TimeSpan.FromSeconds(1));
        var watch = System.Diagnostics.Stopwatch.StartNew();
        Assert.Null(await SafeHttp.ThumbnailAsync(http, $"http://127.0.0.1:{port}/a.png", 64));
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(5), $"took {watch.Elapsed}");
        stop.Cancel();
    }

    private sealed class SilentStream : Stream
    {
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false;
        public override long Length => 0; public override long Position { get => 0; set { } }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken token = default) { await Task.Delay(Timeout.Infinite, token); return 0; }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    [Fact]
    public async Task AStalledUpdateDownloadEnds()
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        var error = await Assert.ThrowsAnyAsync<Exception>(() => UpdateService.ReadWithIdleLimitAsync(new SilentStream(), new byte[16], TimeSpan.FromMilliseconds(200)));
        Assert.StartsWith("Der Download ist stehen geblieben.", error.Message);
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(5));
        Assert.Equal(TimeSpan.FromSeconds(30), UpdateService.DownloadIdleLimit);
    }

    /* ---------------- Markets ---------------- */
    [Fact]
    public async Task SharesAreAskedLessOftenWhileTheExchangeIsClosedAndTheQuotaIsShown()
    {
        Assert.Equal(TimeSpan.FromMinutes(15), MarketService.QuoteFresh(closed: false));
        Assert.Equal(TimeSpan.FromHours(1), MarketService.QuoteFresh(closed: true));
        Assert.Equal(TimeSpan.FromHours(3), MarketService.ChartFresh(TimeSpan.FromMinutes(30), closed: true));
        Assert.Equal(TimeSpan.FromHours(24), MarketService.ChartFresh(TimeSpan.FromHours(24), closed: true));
        Assert.Equal(TimeSpan.FromMinutes(30), MarketService.ChartFresh(TimeSpan.FromMinutes(30), closed: false));
        using var scope = new FakeScope(new FakeHttp(request => Answer(request.RequestUri!.AbsolutePath switch
        {
            "/quote" => FakeHttp.Json(new { symbol = "AAPL", name = "Apple", close = "190.10", currency = "USD", percent_change = "1.0", is_market_open = false, datetime = "2026-12-11" }),
            "/time_series" => FakeHttp.Json(new { values = new[] { new { close = "190.10" }, new { close = "189.00" } } }),
            "/api_usage" => FakeHttp.Json(new { current_usage = 2, plan_limit = 8, daily_usage = 120, plan_daily_limit = 800 }),
            _ => FakeHttp.Json(new { }, HttpStatusCode.NotFound),
        })));
        scope.Secrets["twelvedata-key"] = "demo-key";
        using var markets = new MarketService();
        var result = JsonOptions.Node(await markets.QuotesAsync(new JsonObject { ["symbols"] = new JsonArray(new JsonObject { ["kind"] = "stock", ["symbol"] = "AAPL" }), ["currency"] = "USD" }));
        Assert.Equal(120, result["usage"]!["used"]!.GetValue<int>());
        Assert.Equal(800, result["usage"]!["limit"]!.GetValue<int>());
        Assert.False(result["quotes"]![0]!["marketOpen"]!.GetValue<bool>());
    }

    /* ---------------- Fine-tuning: GitHub, markets, feeds, Steam, weather ---------------- */
    [Fact]
    public async Task GitHubSecondaryLimitPausesAndAnOddAnswerFailsOnlyItsRepository()
    {
        var limited = true;
        Task<HttpResponseMessage> Respond(HttpRequestMessage request)
        {
            var path = request.RequestUri!.AbsolutePath;
            if (limited) { var r = FakeHttp.Json(new { message = "secondary rate limit" }, HttpStatusCode.Forbidden); r.Headers.RetryAfter = new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.FromSeconds(120)); return Answer(r); }
            if (path == "/repos/octo/odd") return Answer(FakeHttp.Json(new { full_name = 42 })); // wrong type
            if (path == "/repos/octo/demo") return Answer(FakeHttp.Json(new { full_name = "octo/demo", name = "demo", stargazers_count = 1 }));
            if (path.EndsWith("/actions/runs")) return Answer(FakeHttp.Json(new { workflow_runs = Array.Empty<object>() }));
            return Answer(FakeHttp.Json(Array.Empty<object>()));
        }
        var http = new FakeHttp(Respond);
        using var scope = new FakeScope(http);
        using var github = new GitHubService();
        var error = JsonOptions.Node(await github.CheckAsync("octo/demo"))["error"]!.GetValue<string>();
        Assert.StartsWith("GitHub bittet um eine Pause bis ", error);
        var asked = http.Requests.Count;
        await github.CheckAsync("octo/other");
        Assert.Equal(asked, http.Requests.Count); // no request during the pause
        Assert.Equal(TimeSpan.FromSeconds(5), GitHubService.SecondaryPause(new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.Zero), DateTimeOffset.UtcNow));

        limited = false;
        using var scope2 = new FakeScope(new FakeHttp(Respond));
        using var fresh = new GitHubService();
        var repos = JsonOptions.Node(await fresh.ReposAsync(new JsonObject { ["repos"] = new JsonArray("octo/demo", "octo/odd") }))["repos"]!.AsArray();
        Assert.True(repos.Single(r => r!["repo"]!.GetValue<string>() == "octo/demo")!["ok"]!.GetValue<bool>());
        Assert.Equal("Antwort von GitHub ist unerwartet.", repos.Single(r => r!["repo"]!.GetValue<string>() == "octo/odd")!["error"]!.GetValue<string>());
    }

    [Fact]
    public async Task CryptoPricesStayWithTheirTimeWhenCoinGeckoFails()
    {
        var online = true;
        using var scope = new FakeScope(new FakeHttp(_ => online
            ? Answer(FakeHttp.Json(new[] { new { id = "bitcoin", name = "Bitcoin", symbol = "btc", current_price = 50000.0, sparkline_in_7d = new { price = new[] { 1.0, 2.0 } } } }))
            : Answer(FakeHttp.Text("<html>busy</html>", "text/html", HttpStatusCode.ServiceUnavailable))));
        using var markets = new MarketService();
        var args = new JsonObject { ["symbols"] = new JsonArray(new JsonObject { ["kind"] = "crypto", ["symbol"] = "bitcoin" }), ["currency"] = "EUR", ["range"] = "1d" };
        var first = JsonOptions.Node(await markets.QuotesAsync(args.DeepClone()));
        Assert.Null(first["stale"]);
        online = false;
        var cacheField = typeof(MarketService).GetField("_cache", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!;
        var cache = (System.Collections.IDictionary)cacheField.GetValue(markets)!;
        foreach (var key in cache.Keys.Cast<string>().ToList()) { dynamic entry = cache[key]!; cache[key] = ((DateTimeOffset)entry.Item1 - TimeSpan.FromHours(1), (JsonNode)entry.Item2); }
        var kept = JsonOptions.Node(await markets.QuotesAsync(args.DeepClone()));
        Assert.NotNull(kept["stale"]);
        Assert.Empty(kept["errors"]!.AsArray());
        Assert.Equal(50000.0, kept["quotes"]![0]!["price"]!.GetValue<double>());
        Assert.Null(MarketService.Change([0, 5]));
        Assert.Null(MarketService.Change([5]));
        Assert.Equal(100, MarketService.Change([5, 10]));
    }

    [Fact]
    public void FeedsTolerateHtmlEntitiesFutureDatesAndRepeatedGuids()
    {
        var future = DateTimeOffset.UtcNow.AddYears(2).ToString("R");
        var feed = FeedService.Parse(Encoding.UTF8.GetBytes($"""
            <?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Gr&uuml;&szlig;e&nbsp;News</title>
            <item><title>Erste&hellip;</title><guid>same</guid><pubDate>{future}</pubDate></item>
            <item><title>Zweite &amp; mehr</title><guid>same</guid></item>
            </channel></rss>
            """), new Uri("https://example.com/feed"));
        Assert.Equal("Grüße News", feed.Title.Replace(' ', ' '));
        Assert.Equal("Erste…", feed.Items[0].Title);
        Assert.Equal("Zweite & mehr", feed.Items[1].Title);
        Assert.NotEqual(feed.Items[0].Id, feed.Items[1].Id);
        Assert.True(feed.Items[0].Published <= DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        var latin = Encoding.Latin1.GetBytes("""<?xml version="1.0" encoding="iso-8859-1"?><rss version="2.0"><channel><title>Käse &auml;</title></channel></rss>""");
        Assert.Equal("Käse ä", FeedService.Parse(latin).Title);
    }

    [Fact]
    public async Task SteamFriendsAskedTogetherShareOneRequest()
    {
        var http = new FakeHttp(async request =>
        {
            await Task.Delay(150);
            return request.RequestUri!.AbsoluteUri.Contains("GetFriendList") ? FakeHttp.Json(new { friendslist = new { friends = Array.Empty<object>() } }) : FakeHttp.Json(new { response = new { players = Array.Empty<object>() } });
        });
        using var scope = new FakeScope(http);
        scope.Secrets["steam-key"] = new string('B', 32);
        using var steam = new SteamService();
        await steam.ConfigureAsync(new JsonObject { ["steamId"] = "76561198000000001" });
        await Task.WhenAll(steam.FriendsAsync(), steam.FriendsAsync(), steam.FriendsAsync());
        Assert.Equal(1, http.Count("GetFriendList"));
        try { File.Delete(AppPaths.FilePath("steam.json")); } catch (IOException) { }
    }

    [Fact]
    public void WeatherCoordinatesLeaveThePcRounded()
    {
        Assert.Equal(52.52, WeatherService.Coarse(52.520008));
        Assert.Equal(-13.41, WeatherService.Coarse(-13.40954));
    }

    /* ---------------- Spotify answers (recorded shape, artificial data) ---------------- */
    [Fact]
    public async Task SpotifyAnswersMapToTheWidgetShapeAndAnUnknownHeartStaysUnknown()
    {
        var http = Spotify(request => request.RequestUri!.AbsolutePath switch
        {
            "/v1/me/player" => FakeHttp.Json(new
            {
                is_playing = true,
                device = new { id = "dev1", name = "Schreibtisch", type = "Computer", is_active = true, volume_percent = 40, is_restricted = false },
                item = new { uri = "spotify:track:abc", name = "Lied", duration_ms = 200000, artists = new[] { new { name = "Band A" }, new { name = "Band B" } }, album = new { name = "Album", images = Array.Empty<object>() } },
            }),
            "/v1/me/library/contains" => FakeHttp.Json(new { error = new { status = 429 } }, HttpStatusCode.TooManyRequests),
            "/v1/me/player/devices" => FakeHttp.Json(new { devices = new[] { new { id = "dev1", name = "Schreibtisch", type = "Computer", is_active = true, volume_percent = 40, is_restricted = false } } }),
            "/v1/me/playlists" => FakeHttp.Json(new { items = new[] { new { uri = "spotify:playlist:p1", name = "Mix", owner = new { display_name = "Ich" }, items = new { total = 12 }, images = Array.Empty<object>() } } }),
            _ => FakeHttp.Json(new { }),
        });
        using var scope = SpotifyScope(http);
        using var spotify = new SpotifyService();
        var player = JsonOptions.Node(await spotify.ReadAsync("player", null));
        Assert.Equal(("Lied", "Band A, Band B", "Album", 200000), (player["track"]!["name"]!.GetValue<string>(), player["track"]!["artists"]!.GetValue<string>(), player["track"]!["album"]!.GetValue<string>(), player["track"]!["duration"]!.GetValue<int>()));
        Assert.Equal("Schreibtisch", player["device"]!["name"]!.GetValue<string>());
        Assert.Null(player["liked"]); // Spotify paused the check: unknown, not "not liked"
        var devices = JsonOptions.Node(await spotify.ReadAsync("devices", null))["items"]!.AsArray();
        Assert.True(devices[0]!["active"]!.GetValue<bool>());
        Assert.Equal(40, devices[0]!["volume"]!.GetValue<int>());
        var playlist = JsonOptions.Node(await spotify.ReadAsync("playlists", null))["items"]![0]!;
        Assert.Equal(("Mix", "Ich", 12), (playlist["name"]!.GetValue<string>(), playlist["owner"]!.GetValue<string>(), playlist["count"]!.GetValue<int>()));

        // Disconnecting forgets the account's lists: the next account loads its own.
        spotify.Configure(new JsonObject { ["remove"] = true });
        scope.Secrets["spotify-refresh"] = "refresh-other";
        var asked = http.Count("/me/playlists");
        await spotify.ReadAsync("playlists", null);
        Assert.Equal(asked + 1, http.Count("/me/playlists"));
    }

    [Fact]
    public async Task OnlySpotifysOwnReasonMarksAnAccountWithoutPremium()
    {
        var premiumReason = false;
        using var scope = SpotifyScope(Spotify(_ => premiumReason
            ? FakeHttp.Json(new { error = new { status = 403, reason = "PREMIUM_REQUIRED" } }, HttpStatusCode.Forbidden)
            : FakeHttp.Json(new { error = new { status = 403, message = "Restricted device" } }, HttpStatusCode.Forbidden)));
        using var spotify = new SpotifyService();
        var act = new JsonObject { ["action"] = "queue", ["uri"] = "spotify:track:abc" };
        Assert.StartsWith("Spotify hat die Steuerung abgelehnt", (await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ActAsync(act.DeepClone()))).Message);
        Assert.Null(JsonOptions.Node(spotify.Status())["premium"]);
        premiumReason = true;
        Assert.Equal("Steuern über Spotify braucht Spotify Premium.", (await Assert.ThrowsAsync<InvalidDataException>(() => spotify.ActAsync(act.DeepClone()))).Message);
        Assert.False(JsonOptions.Node(spotify.Status())["premium"]!.GetValue<bool>());
    }

    /* ---------------- Discord and hotkeys ---------------- */
    [Fact]
    public void DiscordErrorCodesBecomeSetupHints()
    {
        Assert.StartsWith("Discord kennt diese Client-ID nicht.", DiscordConnection.RpcErrorMessage(new JsonObject { ["code"] = 4000, ["message"] = "Invalid Client ID" }, closed: true));
        Assert.StartsWith("Discord lehnt den gespeicherten Zugang ab", DiscordConnection.RpcErrorMessage(new JsonObject { ["code"] = 4009 }, closed: false));
        Assert.StartsWith("Discord verweigert die Berechtigung.", DiscordConnection.RpcErrorMessage(new JsonObject { ["code"] = 4006 }, closed: false));
        Assert.Null(DiscordConnection.RpcErrorMessage(new JsonObject { ["code"] = 1000 }, closed: true));
        Assert.Null(DiscordConnection.RpcErrorMessage(null, closed: false));
    }

    [Fact]
    public void HotkeysUseLeftModifiersInOneSequence()
    {
        var keys = LauncherService.KeySequence("Ctrl+Shift+F5");
        Assert.Equal(new (ushort, bool, bool)[] { (0xA2, false, false), (0xA0, false, false), (0x74, false, false), (0x74, true, false), (0xA0, true, false), (0xA2, true, false) }, keys);
        Assert.Contains(LauncherService.KeySequence("Win+D"), k => k is { Key: 0x5B, Extended: true });
        Assert.Throws<InvalidDataException>(() => LauncherService.KeySequence("Ctrl+Alt+Shift+Win+A+B"));
    }

    [Fact]
    public void HotkeysKnowNavigationNumberPadAndMediaKeys()
    {
        // Arrows and the navigation block are extended keys; without the flag Windows reads them as number pad keys.
        Assert.Equal(new (ushort, bool, bool)[] { (0xA4, false, false), (0x25, false, true), (0x25, true, true), (0xA4, true, false) }, LauncherService.KeySequence("Alt+Left"));
        Assert.Contains(LauncherService.KeySequence("ctrl+delete"), k => k is { Key: 0x2E, Extended: true });
        Assert.Contains(LauncherService.KeySequence("Ctrl+PgDn"), k => k is { Key: 0x22, Extended: true });
        Assert.Contains(LauncherService.KeySequence("RCtrl+Num7"), k => k is { Key: 0x67, Extended: false });
        Assert.Contains(LauncherService.KeySequence("RCtrl+Num7"), k => k is { Key: 0xA3, Extended: true });
        Assert.Contains(LauncherService.KeySequence("NumDivide"), k => k is { Key: 0x6F, Extended: true });
        Assert.Contains(LauncherService.KeySequence("PlayPause"), k => k is { Key: 0xB3, Extended: true });
        Assert.Contains(LauncherService.KeySequence("Strg+Space"), k => k.Key == 0x20);
        Assert.Contains(LauncherService.KeySequence("Shift+F24"), k => k.Key == 0x87);
        // Unknown names, layout-dependent punctuation and odd number forms stay refused.
        foreach (var bad in new[] { "Ctrl+Num10", "F25", "F+05x", "Ctrl+Comma", "Ctrl+ä", "Num", "" })
            Assert.Throws<InvalidDataException>(() => LauncherService.KeySequence(bad));
    }
}
