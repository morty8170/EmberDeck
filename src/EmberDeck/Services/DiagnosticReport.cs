namespace EmberDeck.Services;

/// <summary>
/// Report for troubleshooting that a person can save and pass on. It holds states and counts only: no
/// tokens, addresses, locations, shortcut targets, prompts, track titles, names of people or file contents.
/// </summary>
public static class DiagnosticReport
{
    /// <summary>Menu bar entries the interface knows (dockLabels in src/ui/src/types.ts); anything else counts as "other".</summary>
    internal static readonly HashSet<string> DockItems = ["views", "audio", "agents", "notifications", "media", "discord", "hardware", "shortcuts", "settings", "lock", "sleep", "restart", "shutdown"];
    /// <summary>EmberDeck's own Discord states (DiscordConnection); any other text is reported as "other", so no text from
    /// elsewhere can end up in the report.</summary>
    internal static readonly HashSet<string> DiscordMessages =
    [
        "Discord wird geprüft.", "Die lokale Discord-Verbindung ist momentan nicht erreichbar.", "Discord meldet keinen Audiozustand.",
        "Unbekannte Discord-Aktion.", "Ungültige Discord-ID.", "Discord-Anwendung in den Einstellungen unter Integrationen hinterlegen.",
        "Client Secret der Discord-Anwendung fehlt. In den Einstellungen unter Integrationen ergänzen.",
        "Discord hat die Anwendung abgelehnt. Client-ID und Secret in den Einstellungen prüfen.", "Discord meldet keinen gültigen Zugang.",
        "Discord hat die Aktion abgelehnt.", "Ungültiger Discord-Datenrahmen.", "Client Secret fehlt oder ist ungültig.",
    ];

    public static JsonObject Build(JsonNode? snapshot, JsonNode? profile, IEnumerable<string> logLines, object app)
    {
        static string? Text(JsonNode? node) { try { return node?.GetValue<string>(); } catch (InvalidOperationException) { return null; } }
        static bool Flag(JsonNode? node) { try { return node?.GetValue<bool>() == true; } catch (InvalidOperationException) { return false; } }
        static int Count(JsonNode? node) => node is JsonArray array ? array.Count : 0;

        var sensors = snapshot?["sensors"] as JsonArray;
        var monitors = new JsonArray();
        foreach (var monitor in snapshot?["monitors"] as JsonArray ?? [])
            monitors.Add(new JsonObject
            {
                ["width"] = monitor?["width"]?.DeepClone(), ["height"] = monitor?["height"]?.DeepClone(), ["scale"] = monitor?["scale"]?.DeepClone(),
                ["primary"] = monitor?["primary"]?.DeepClone(), ["portrait"] = monitor?["portrait"]?.DeepClone(),
            });
        var layouts = new JsonObject();
        foreach (var (mode, pages) in profile?["layouts"] as JsonObject ?? [])
        {
            var kinds = new SortedDictionary<string, int>();
            foreach (var page in pages as JsonArray ?? [])
                foreach (var widget in page?["widgets"] as JsonArray ?? [])
                    if (Text(widget?["kind"]) is { } kind) kinds[kind] = kinds.GetValueOrDefault(kind) + 1;
            layouts[mode] = new JsonObject { ["pages"] = Count(pages), ["widgets"] = JsonOptions.Node(kinds) };
        }
        var settings = profile?["settings"];
        // The data folder only as its kind: a portable copy or an own folder can have any (personal) name.
        var appNode = JsonOptions.Node(app);
        if (appNode is JsonObject appInfo && appInfo.ContainsKey("dataDir"))
            appInfo["dataDir"] = Flag(appInfo["portable"]) ? "portable" : Flag(appInfo["isolated"]) ? "custom" : "default";
        var dock = new JsonArray();
        foreach (var item in settings?["dockItems"] as JsonArray ?? [])
            dock.Add(Text(item) is { } id && DockItems.Contains(id) ? id : "other");
        var discordMessage = Text(snapshot?["discord"]?["message"]);
        return new JsonObject
        {
            ["report"] = "EmberDeck-Diagnose",
            ["createdAt"] = DateTimeOffset.UtcNow,
            ["app"] = appNode,
            ["windows"] = Environment.OSVersion.VersionString,
            ["webview"] = SafeWebViewVersion(),
            ["monitors"] = monitors,
            ["sensors"] = new JsonObject
            {
                ["count"] = sensors?.Count ?? 0,
                ["withValue"] = sensors?.Count(s => s?["value"] is JsonValue) ?? 0,
                ["error"] = Text(snapshot?["sensorError"]),
                ["cpuTemperature"] = Text(snapshot?["cpuTemperatureIssue"]) ?? "ok",
            },
            ["audio"] = new JsonObject { ["devices"] = Count(snapshot?["audio"]?["devices"]), ["sessions"] = Count(snapshot?["audio"]?["sessions"]), ["error"] = Text(snapshot?["audioError"]) },
            ["media"] = new JsonObject { ["available"] = Flag(snapshot?["media"]?["available"]), ["error"] = Text(snapshot?["mediaError"]) },
            ["integrations"] = new JsonObject
            {
                ["homeAssistant"] = Text(snapshot?["haStatus"]),
                ["codex"] = Text(snapshot?["codex"]?["status"]),
                ["claude"] = new JsonObject { ["installed"] = Flag(snapshot?["claude"]?["installed"]), ["status"] = Text(snapshot?["claude"]?["status"]) },
                ["discord"] = new JsonObject { ["ready"] = Flag(snapshot?["discord"]?["ready"]), ["message"] = discordMessage is null ? null : DiscordMessages.Contains(discordMessage) ? discordMessage : "other" },
                ["weatherConfigured"] = Flag(settings?["weather"]?["enabled"]),
                ["network"] = Flag(snapshot?["network"]?["connected"]),
            },
            ["profile"] = new JsonObject
            {
                ["style"] = Text(settings?["style"]) ?? "ember",
                ["autoMode"] = Flag(settings?["autoMode"]),
                ["reducedMotion"] = Flag(settings?["reducedMotion"]),
                ["uiScale"] = settings?["uiScale"]?.DeepClone(),
                ["dock"] = dock,
                ["shortcuts"] = Count(profile?["shortcuts"]),
                ["layouts"] = layouts,
            },
            // Windows protection: Smart App Control state, signature, which parts are blocked and how that is known.
            ["security"] = SecurityCheck.ForDiagnostics(snapshot?["security"]),
            // Kind of error when the last protection check failed (it then waits 15 minutes before trying again).
            ["securityCheckError"] = Text(snapshot?["securityError"]),
            // Last failure the CPU sensor service reported (kind, error code, time), if any.
            ["cpuSensorError"] = CpuSensorAccess.LastError(),
            ["process"] = snapshot?["resources"]?.DeepClone(),
            // The log holds area, exception type and code only (see Log.Error).
            // The log as a summary: per problem (area, type, code) how often and when first and last, plus the last 20
            // different lines (area, type and code only, see Log.Error).
            ["log"] = SummarizeLog(logLines),
        };
    }

    /// <summary>Both log files (the rotated one first), oldest line first.</summary>
    public static IEnumerable<string> ReadLog()
    {
        var path = Path.Combine(AppPaths.Root, "emberdeck.log");
        var lines = new List<string>();
        foreach (var file in new[] { path + ".1", path })
        {
            try { if (File.Exists(file)) lines.AddRange(File.ReadLines(file)); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
        }
        return lines;
    }

    /// <summary>Groups log lines by (area, type, code): count (including repeats the logger only counted), first and
    /// last time; and the last 20 different lines. Lines that are not JSON are skipped.</summary>
    internal static JsonObject SummarizeLog(IEnumerable<string> lines)
    {
        var groups = new Dictionary<string, (string Area, string? Type, int? Code, int Count, string? First, string? Last)>();
        var recent = new List<string>();
        foreach (var line in lines)
        {
            JsonNode? node;
            try { node = JsonNode.Parse(line); } catch (JsonException) { continue; }
            if (node is not JsonObject entry) continue;
            string? Str(string key) { try { return entry[key]?.GetValue<string>(); } catch (InvalidOperationException) { return null; } }
            int? Num(string key) { try { return entry[key]?.GetValue<int>(); } catch (Exception ex) when (ex is InvalidOperationException or FormatException) { return null; } }
            var area = Str("area") ?? "?";
            var type = Str("type");
            var code = Num("code");
            var time = entry["time"]?.ToString();
            var key = $"{area}|{type}|{code}";
            var count = 1 + (Num("repeated") ?? 0);
            groups[key] = groups.TryGetValue(key, out var g) ? g with { Count = g.Count + count, Last = time } : (area, type, code, count, time, time);
            recent.Remove(key); recent.Add(key);
        }
        var summary = new JsonArray(groups.Values.OrderByDescending(g => g.Count).Take(100).Select(g => (JsonNode)new JsonObject
        {
            ["area"] = g.Area, ["type"] = g.Type, ["code"] = g.Code, ["count"] = g.Count, ["first"] = g.First, ["last"] = g.Last,
        }).ToArray());
        var last = new JsonArray(recent.TakeLast(20).Select(k => groups[k]).Select(g => (JsonNode)new JsonObject
        {
            ["area"] = g.Area, ["type"] = g.Type, ["code"] = g.Code, ["last"] = g.Last,
        }).ToArray());
        return new JsonObject { ["groups"] = summary, ["recent"] = last };
    }

    private static string? SafeWebViewVersion()
    {
        try { return Microsoft.Web.WebView2.Core.CoreWebView2Environment.GetAvailableBrowserVersionString(); }
        catch (Exception ex) when (ex is Microsoft.Web.WebView2.Core.WebView2RuntimeNotFoundException or DllNotFoundException) { return null; }
    }
}
