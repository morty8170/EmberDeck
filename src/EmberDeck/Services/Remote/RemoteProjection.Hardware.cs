using System.Collections.Frozen;

namespace EmberDeck.Services.Remote;

// What the hardware detail views send to a phone or tablet (0.34): the speed test's state and results, the top programs
// and the hour of history. Like the rest of the projection an allowlist of known fields with a fixed vocabulary for every
// word that is not a measured number; program names only as names (never a path), the graphics adapters of the history
// the same way as in the sensor ids (SensorId), so the device finds the adapter of a sensor row.
public static partial class RemoteProjection
{
    private static readonly FrozenSet<string> SpeedPhases = new[] { "latency", "download", "upload", "done", "error", "cancelled" }.ToFrozenSet(StringComparer.Ordinal);
    private static readonly FrozenSet<string> ConnectionKinds = new[] { "lan", "wlan", "mobile" }.ToFrozenSet(StringComparer.Ordinal);
    /// <summary>The fixed keys of the history (HistoryMetrics); a graphics adapter's keys are "&lt;adapter&gt;|&lt;metric&gt;".</summary>
    private static readonly FrozenSet<string> HistoryKeys = new[] { "cpu.load", "cpu.temp", "cpu.clock", "cpu.power", "ram.load", "ram.used", "net.down", "net.up", "net.ping", HistoryMetrics.FpsAverage, HistoryMetrics.FpsLow }.ToFrozenSet(StringComparer.Ordinal);
    private static readonly FrozenSet<string> AdapterMetrics = new[] { "load", "temp", "clock", "power", "fan", "vram" }.ToFrozenSet(StringComparer.Ordinal);
    private static readonly FrozenSet<string> HistoryUnits = new[] { "%", "°C", "MHz", "W", "GB", "MB", "B/s", "ms", "RPM", "FPS" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>The speed test's state ("speedtest"): numbers and fixed words only; an error as a host text.</summary>
    private static JsonObject? SpeedTest(JsonNode node)
    {
        if (Pick(node, "running", "progress", "mbps", "ping", "jitter", "download", "upload", "loadedPing", "at", "metered") is not { } kept) return null;
        if (Str(node["phase"]) is { } phase && SpeedPhases.Contains(phase)) kept["phase"] = phase;
        if (Str(node["source"]) is "pc" or "device") kept["source"] = Str(node["source"]);
        if (Str(node["connection"]) is { } kind && ConnectionKinds.Contains(kind)) kept["connection"] = kind;
        if (ProviderName(Str(node["provider"])) is { } provider) kept["provider"] = provider;
        if (node["error"] is { } error) kept["error"] = Text(error);
        return kept;
    }

    /// <summary>The top programs ("processes"): with the data area Windows (the policy) and System (here), names and
    /// figures only.</summary>
    private static JsonNode? Processes(JsonNode node, Ctx ctx)
    {
        if (!ctx.Has(RemoteScopes.System) || node is not JsonObject o) return null;
        var output = new JsonObject();
        Put(output, o, "at", Scalar);
        Put(output, o, "warming", Scalar);
        Put(output, o, "gpuError", Text);
        Put(output, o, "error", Text);
        foreach (var list in new[] { "cpu", "memory", "gpu" }) Put(output, o, list, items => Each(items, Program));
        return output;
    }

    private static JsonObject? Program(JsonNode item) =>
        Pick(item, "count", "cpu", "memory", "gpu", "vram") is { } kept && ProgramName(Str(item["name"])) is { } name ? With(kept, "name", name) : null;

    /// <summary>A program's name as a device may get it: short, no path, no address.</summary>
    internal static string? ProgramName(string? name) =>
        name is { Length: > 0 and <= 64 } && RemoteFieldPolicy.SafeText(name) is { } safe && !RemoteFieldPolicy.LocalPath(safe) && !safe.Contains('/') ? safe : null;

    private static string? ProviderName(string? name) => name is { Length: > 0 and <= 40 } && RemoteFieldPolicy.SafeText(name) is { } safe && !safe.Contains('/') ? safe : null;

    /// <summary>"hardware.history" for a device: the known keys (a graphics adapter as in its sensor ids), each series'
    /// unit from a fixed list, the values as numbers or null (a gap), lowest, average and highest value. The frame rate only
    /// with the data area it has in the state too (Spiele): it also tells when somebody played.</summary>
    public static JsonNode? HardwareHistory(JsonNode? answer, RemoteHandles handles, RemoteScopes scopes)
    {
        if (answer is not JsonObject o) return null;
        ArgumentNullException.ThrowIfNull(handles);
        var ctx = new Ctx(scopes, handles, "", null);
        var output = new JsonObject();
        Put(output, o, "now", Scalar);
        Put(output, o, "from", Scalar);
        Put(output, o, "times", times => Each(times, Scalar));
        var series = new JsonObject();
        if (o["series"] is JsonObject all)
            foreach (var (key, value) in all)
            {
                if (value is not JsonObject one || HistoryKey(key, ctx) is not { } shown || series.ContainsKey(shown)) continue;
                var kept = Pick(one, "min", "avg", "max")!;
                if (Str(one["unit"]) is { } unit && HistoryUnits.Contains(unit)) kept["unit"] = unit;
                kept["values"] = new JsonArray((one["values"] as JsonArray ?? []).Select(v => IsPlain(v) && v is JsonValue number && number.GetValueKind() == JsonValueKind.Number ? v!.DeepClone() : null).ToArray());
                series[shown] = kept;
            }
        output["series"] = series;
        return output;
    }

    private static string? HistoryKey(string key, Ctx ctx)
    {
        if (HistoryKeys.Contains(key)) return HistoryMetrics.GroupOf(key) == "fps" && !ctx.Has(RemoteScopes.Games) ? null : key;
        var bar = key.LastIndexOf('|');
        if (bar <= 0 || !key.StartsWith("/gpu-", StringComparison.Ordinal) || !AdapterMetrics.Contains(key[(bar + 1)..])) return null;
        return SensorId(key[..bar], ctx) + "|" + key[(bar + 1)..];
    }

    /// <summary>"speedtest.history" for a device: the provider and per result its time, rates, ping, jitter, ping under
    /// load and the connection's kind.</summary>
    public static JsonNode? SpeedTestHistory(JsonNode? answer)
    {
        if (answer is not JsonObject o) return null;
        var output = new JsonObject();
        if (ProviderName(Str(o["provider"])) is { } provider) output["provider"] = provider;
        output["results"] = Each(o["results"], result =>
        {
            if (Pick(result, "at", "download", "upload", "ping", "jitter", "loadedPing") is not { } kept) return null;
            if (Str(result["connection"]) is { } kind && ConnectionKinds.Contains(kind)) kept["connection"] = kind;
            if (ProviderName(Str(result["provider"])) is { } name) kept["provider"] = name;
            return kept;
        }) ?? [];
        return output;
    }

    /// <summary>"speedtest.start" for a device: whether it started, and whether the connection is metered.</summary>
    public static JsonNode? SpeedTestStarted(JsonNode? answer) => Pick(answer, "started", "metered");
}
