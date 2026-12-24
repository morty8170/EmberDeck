using System.Globalization;
using System.Net.Http;

namespace EmberDeck.Services;

public sealed class WeatherService
{
    private readonly HttpClient _http = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(15));
    private DateTimeOffset _updated;
    private string? _key;
    private JsonNode? _cached;
    /// <summary>Why the last refresh of the cached weather failed; null when it did not.</summary>
    private string? _problem;
    /// <summary>The newest request to the weather service and its place: whoever asks for the same place meanwhile waits
    /// for this one instead of sending another.</summary>
    private (string Key, Task<JsonNode> Answer)? _refresh;
    /// <summary>How long the weather of a place is reused (tests set it to zero to force a refresh).</summary>
    internal TimeSpan Fresh { get; set; } = TimeSpan.FromMinutes(15);
    /// <summary>How old weather may be to be given at once (as in the interface: weather.ts, WEATHER_KEPT_MS).</summary>
    internal static readonly TimeSpan Kept = TimeSpan.FromHours(3);
    internal Func<DateTimeOffset> Now { get; init; } = () => DateTimeOffset.UtcNow;
    /// <param name="language">Language of the place names ("de" or "en", the interface language).</param>
    public async Task<JsonNode> SearchAsync(string name, string language = "de")
    {
        name = name.Trim();
        if (name.Length is < 2 or > 100) return new JsonArray();
        string url = "https://geocoding-api.open-meteo.com/v1/search?name=" + Uri.EscapeDataString(name) + "&count=6&language=" + (language == "en" ? "en" : "de") + "&format=json";
        try
        {
            var data = JsonNode.Parse(await LimitedAsync(url));
            return data?["results"]?.DeepClone() ?? new JsonArray();
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or InvalidDataException)
        { Log.Error("weather-search", ex); throw new InvalidDataException(ServiceErrors.Describe(ex, "Open-Meteo")); }
    }
    internal static double Coarse(double value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);
    /// <summary>Weather for the place, cached for 15 minutes. When a refresh fails, the last weather of the same place
    /// comes back with <c>stale</c> (the reason) and its <c>updatedAt</c>, instead of an empty widget. With <c>kept</c> (a
    /// phone or tablet, RemoteCommands.SavedPlace) nobody waits for the refresh as long as there is weather of the last
    /// three hours: it comes at once, marked <c>renewing</c>, and the device asks for the newer one a moment later.</summary>
    public async Task<JsonNode> ReadAsync(JsonNode config)
    {
        var latitude = config["latitude"]?.GetValue<double>() ?? throw new InvalidDataException("Wetterstandort fehlt.");
        var longitude = config["longitude"]?.GetValue<double>() ?? throw new InvalidDataException("Wetterstandort fehlt.");
        if (!double.IsFinite(latitude) || !double.IsFinite(longitude) || latitude is < -90 or > 90 || longitude is < -180 or > 180) throw new InvalidDataException("Ungültige Wetterkoordinaten.");
        var unit = config["unit"]?.GetValue<string>() == "fahrenheit" ? "fahrenheit" : "celsius";
        // Two decimals (about 1 km) are enough for the weather; the exact position never leaves the PC.
        (latitude, longitude) = (Coarse(latitude), Coarse(longitude));
        var key = FormattableString.Invariant($"{latitude},{longitude},{unit}");
        var age = _key == key && _cached != null ? Now() - _updated : (TimeSpan?)null;
        if (age < Fresh) return _cached!.DeepClone();
        if (_refresh is not { } running || running.Key != key || running.Answer.IsCompleted) _refresh = running = (key, RefreshAsync(key, latitude, longitude, unit));
        if (age < Kept && Arg.Flag(config, "kept") && !running.Answer.IsCompleted)
        {
            running.Answer.Forget("weather");
            var kept = _cached!.DeepClone();
            kept["renewing"] = true;
            if (_problem != null) kept["stale"] = _problem;
            return kept;
        }
        return (await running.Answer).DeepClone();
    }

    private async Task<JsonNode> RefreshAsync(string key, double latitude, double longitude, string unit)
    {
        // Sunrise, sunset and the seconds of daylight (0.34) for the clock's day arc; in the place's clock (timezone=auto).
        // What it feels like and the chances of rain (0.35.2) for the weather sheet of a phone or tablet.
        var url = string.Create(CultureInfo.InvariantCulture, $"https://api.open-meteo.com/v1/forecast?latitude={latitude}&longitude={longitude}&current=temperature_2m,weather_code,is_day,apparent_temperature&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,daylight_duration,precipitation_probability_max&temperature_unit={unit}&forecast_days=5&timezone=auto");
        JsonNode response;
        try { response = Checked(JsonNode.Parse(await LimitedAsync(url)) ?? throw new InvalidDataException("Leere Wetterantwort.")); }
        // IOException: the connection breaks while the answer is being read.
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or JsonException or InvalidDataException)
        {
            Log.Error("weather", ex);
            var reason = ServiceErrors.Describe(ex, "Open-Meteo");
            if (_key != key || _cached == null) throw new InvalidDataException(reason);
            _problem = reason;
            var stale = _cached.DeepClone();
            stale["stale"] = reason;
            return stale;
        }
        _updated = Now(); _key = key; _problem = null;
        return _cached = JsonOptions.Node(new { provider = "Open-Meteo", attribution = "Wetterdaten: Open-Meteo · CC BY 4.0", updatedAt = _updated, data = response });
    }

    /// <summary>Open-Meteo's answer, read as it arrives and at most 2 MB (a forecast has a few kilobytes); the time limit
    /// also covers reading.</summary>
    private async Task<byte[]> LimitedAsync(string url)
    {
        using var limit = new CancellationTokenSource(SafeHttp.Deadline(_http));
        using var response = await _http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, limit.Token);
        response.EnsureSuccessStatusCode();
        return await SafeHttp.ReadLimitedAsync(response.Content, MaxAnswer, limit.Token);
    }
    internal const int MaxAnswer = 2_000_000;

    /// <summary>The answer has every field the widget reads (current temperature and code, the hours and the days with
    /// their temperatures); otherwise "Unerwartete Wetterantwort." like any other failed refresh (the last weather of the
    /// place stays, marked stale), instead of a widget that breaks on a changed provider answer.</summary>
    internal static JsonNode Checked(JsonNode response)
    {
        static bool Number(JsonNode? node) => node is JsonValue value && value.TryGetValue<double>(out var number) && double.IsFinite(number);
        static bool List(JsonNode? node) => node is JsonArray { Count: > 0 };
        var current = response["current"];
        if (current?["time"] is not JsonValue time || !time.TryGetValue<string>(out _) || !Number(current["temperature_2m"]) || !Number(current["weather_code"])
            || !List(response["hourly"]?["time"]) || !List(response["hourly"]?["temperature_2m"])
            || !List(response["daily"]?["time"]) || !List(response["daily"]?["temperature_2m_max"]) || !List(response["daily"]?["temperature_2m_min"]))
            throw new InvalidDataException("Unerwartete Wetterantwort.");
        return response;
    }
}
