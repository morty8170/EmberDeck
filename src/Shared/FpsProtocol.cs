using System.Text.Json;
using System.Text.Json.Nodes;

namespace EmberDeck.Services;

/// <summary>
/// Local pipe between the EmberDeck system service (measures frames as LocalSystem) and the app. One JSON line each
/// way: the app sends the process ids of the running game, the service answers with frames per process of the last
/// second and the reading of the game. Read-only data; sizes are limited on both sides.
/// </summary>
internal static class FpsProtocol
{
    internal const string PipeName = "EmberDeck.Fps";
    internal const int MaxRequest = 2048, MaxPids = 64, MaxResponse = 512 * 1024, MaxPresenting = 512;

    internal sealed record Answer(bool Running, IReadOnlyDictionary<int, int> Presenting, FrameReading? Reading);

    /// <summary>The app shows the CPU temperature: the service publishes it while such requests keep coming
    /// (<see cref="CpuSample.PublishFor"/>) and answers once a current value is published. A service from before this
    /// request closes the connection without an answer and publishes all the time, as it always did.</summary>
    internal const string TemperatureRequest = "{\"temperature\":true}", TemperatureAnswer = "{\"temperature\":\"published\"}";
    internal static bool IsTemperatureRequest(string? line) => line == TemperatureRequest;

    internal static string Request(IReadOnlyCollection<int> pids) => JsonSerializer.Serialize(new { pids = pids.Where(p => p > 0).Distinct().Take(MaxPids).ToArray() });

    /// <summary>Process ids of a request, or null for anything that is not a small, valid request.</summary>
    internal static int[]? ParseRequest(string? line)
    {
        if (string.IsNullOrEmpty(line) || line.Length > MaxRequest) return null;
        try
        {
            if (JsonNode.Parse(line, documentOptions: new JsonDocumentOptions { MaxDepth = 4 }) is not JsonObject request || request["pids"] is not JsonArray list || list.Count > MaxPids) return null;
            var pids = new List<int>();
            foreach (var item in list)
                if (item is JsonValue value && value.TryGetValue<int>(out var pid) && pid > 0) pids.Add(pid); else return null;
            return pids.Distinct().ToArray();
        }
        catch (JsonException) { return null; }
    }

    internal static string Response(bool running, IReadOnlyDictionary<int, int> presenting, FrameReading? reading) => JsonSerializer.Serialize(new
    {
        running,
        presenting = presenting.OrderByDescending(p => p.Value).Take(MaxPresenting).ToDictionary(p => p.Key.ToString(System.Globalization.CultureInfo.InvariantCulture), p => p.Value),
        reading = reading == null ? null : new { fps = reading.Fps, low1 = reading.Low1, low01 = reading.Low01, frameTime = reading.FrameTime, frames = reading.Frames },
    });

    /// <summary>The service's answer, or null for anything malformed or oversized.</summary>
    internal static Answer? ParseResponse(string? line)
    {
        if (string.IsNullOrEmpty(line) || line.Length > MaxResponse) return null;
        try
        {
            if (JsonNode.Parse(line, documentOptions: new JsonDocumentOptions { MaxDepth = 6 }) is not JsonObject answer) return null;
            var presenting = new Dictionary<int, int>();
            foreach (var (key, value) in answer["presenting"] as JsonObject ?? [])
                if (presenting.Count < MaxPresenting && int.TryParse(key, out var pid) && pid > 0 && value is JsonValue v && v.TryGetValue<int>(out var fps) && fps is >= 0 and < 100_000) presenting[pid] = fps;
            FrameReading? reading = null;
            if (answer["reading"] is JsonObject r && r["fps"] is JsonValue f && f.TryGetValue<int>(out var readingFps) && readingFps is >= 0 and < 100_000)
            {
                static double? Number(JsonNode? node) => node is JsonValue value && value.TryGetValue<double>(out var number) && double.IsFinite(number) ? number : null;
                var frames = (r["frames"] as JsonArray ?? []).Take(120).Select(x => x is JsonValue value && value.TryGetValue<float>(out var ms) && float.IsFinite(ms) ? ms : float.NaN).Where(float.IsFinite).ToArray();
                reading = new FrameReading(readingFps, Number(r["low1"]), Number(r["low01"]), Number(r["frameTime"]), frames);
            }
            return new Answer(answer["running"] is JsonValue run && run.TryGetValue<bool>(out var running) && running, presenting, reading);
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException or FormatException) { return null; }
    }
}
