namespace EmberDeck.Services;

/// <summary>
/// The allowlisted facts behind "Problem melden" (ProblemReport adds the crash, hang and performance context, the
/// area's checks and the person's choices; ReportText writes the .txt from them). It holds states and counts only: no
/// tokens, addresses, locations, shortcut targets, prompts, track titles, names of people or file contents.
/// </summary>
public static partial class DiagnosticReport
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

    /// <param name="system">Windows and hardware facts (see <see cref="SystemFacts"/>); read from this PC when null.</param>
    /// <param name="logSince">Summarise only log lines from this time on ("Problem melden" looks at the last 24 hours).</param>
    /// <param name="remote">"Handy &amp; Tablet" (RemoteDiagnostics.From: states and counts only); null when the status could
    /// not be read.</param>
    public static JsonObject Build(JsonNode? snapshot, JsonNode? profile, IEnumerable<string> logLines, object app, JsonObject? system = null, DateTimeOffset? logSince = null, JsonObject? remote = null)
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
                ["primary"] = monitor?["primary"]?.DeepClone(), ["portrait"] = monitor?["portrait"]?.DeepClone(), ["touch"] = monitor?["touch"]?.DeepClone(),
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
            // For compatibility questions: edition, build, architecture, hardware makers and touch; never names or serials.
            ["system"] = system ?? SystemFacts(),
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
            ["remote"] = remote?.DeepClone(),
            // The log holds area, exception type and code only (see Log.Error).
            // The log as a summary: per problem (area, type, code) how often and when first and last, plus the last 20
            // different lines (area, type and code only, see Log.Error).
            ["log"] = SummarizeLog(logLines, logSince),
        };
    }

    /// <summary>Windows edition, build with update revision and display version, operating system and process
    /// architecture, CPU and graphics makers (only the maker, mapped to a short known name), touch digitizer present.
    /// Read-only from the registry; models, names and serial numbers stay out.</summary>
    public static JsonObject SystemFacts()
    {
        static object? Read(string key, string value)
        {
            try { using var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(key); return k?.GetValue(value); }
            catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException) { return null; }
        }
        const string Version = @"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
        var gpus = new SortedSet<string>();
        try
        {
            using var display = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}");
            foreach (var name in display?.GetSubKeyNames() ?? [])
            {
                if (name.Length != 4 || !name.All(char.IsAsciiDigit)) continue;
                try { using var adapter = display!.OpenSubKey(name); if (adapter?.GetValue("ProviderName") is string provider) gpus.Add(Maker(provider)); }
                catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { /* a protected adapter key: that maker is missing from the report */ }
            }
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException) { /* no access to the display class: the report lists no graphics makers */ }
        return new JsonObject
        {
            ["edition"] = Read(Version, "EditionID") is string edition && edition.Length <= 40 && edition.All(char.IsAsciiLetterOrDigit) ? edition : null,
            ["build"] = Read(Version, "CurrentBuild") is string build && build.All(char.IsAsciiDigit) && Read(Version, "UBR") is int ubr ? $"{build}.{ubr}" : Environment.OSVersion.Version.Build.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["displayVersion"] = Read(Version, "DisplayVersion") is string shown && shown.Length <= 10 && shown.All(char.IsAsciiLetterOrDigit) ? shown : null,
            ["osArchitecture"] = System.Runtime.InteropServices.RuntimeInformation.OSArchitecture.ToString(),
            ["processArchitecture"] = System.Runtime.InteropServices.RuntimeInformation.ProcessArchitecture.ToString(),
            ["cpuMaker"] = Read(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0", "VendorIdentifier") is string vendor ? Maker(vendor) : null,
            ["gpuMakers"] = new JsonArray(gpus.Select(g => (JsonNode)JsonValue.Create(g)!).ToArray()),
            ["touch"] = AppInfo.Touch,
        };
    }

    /// <summary>A hardware maker as one of a few known short names ("other" for anything else), so no free text from the
    /// registry ends up in the report.</summary>
    internal static string Maker(string text) =>
        text.Contains("Intel", StringComparison.OrdinalIgnoreCase) ? "Intel"
        : text.Contains("AMD", StringComparison.OrdinalIgnoreCase) || text.Contains("Advanced Micro", StringComparison.OrdinalIgnoreCase) ? "AMD"
        : text.Contains("NVIDIA", StringComparison.OrdinalIgnoreCase) ? "NVIDIA"
        : text.Contains("Qualcomm", StringComparison.OrdinalIgnoreCase) ? "Qualcomm"
        : text.Contains("Microsoft", StringComparison.OrdinalIgnoreCase) ? "Microsoft"
        : "other";

    /// <summary>Most of a log file that is read: its end. With the detailed log a file can grow to about 10 MB; the
    /// report only needs the recent lines.</summary>
    internal const int LogTailBytes = 2_000_000;

    /// <summary>Both log files (the rotated one first), oldest line first; of each file only the last
    /// <see cref="LogTailBytes"/> (the first, cut line of that part is dropped).</summary>
    public static IEnumerable<string> ReadLog() => ReadLog(Path.Combine(AppPaths.Root, "emberdeck.log"));

    internal static List<string> ReadLog(string path, int tailBytes = LogTailBytes)
    {
        var lines = new List<string>();
        foreach (var file in new[] { path + ".1", path })
        {
            try
            {
                if (!File.Exists(file)) continue;
                // Shared with the logger, which may append while this reads.
                using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                var cut = stream.Length > tailBytes;
                if (cut) stream.Seek(-tailBytes, SeekOrigin.End);
                using var reader = new StreamReader(stream, System.Text.Encoding.UTF8, detectEncodingFromByteOrderMarks: !cut);
                if (cut) reader.ReadLine();
                while (reader.ReadLine() is { } line) lines.Add(line);
            }
            // That file's lines are missing from the summary; writing the failure into the log that failed would not help.
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* see above */ }
        }
        return lines;
    }

    /// <summary>Groups log lines by (area, type, code): count (including repeats the logger only counted), first and
    /// last time, the most severe level and the last origin ("Type.Method" frames, see Log.Origin); and the last 20
    /// different lines. "levels" counts the entries per level, "problemKinds" the groups at level E or W. Lines that are
    /// not JSON, and with <paramref name="since"/> lines older than that or without a readable time, are skipped.</summary>
    internal static JsonObject SummarizeLog(IEnumerable<string> lines, DateTimeOffset? since = null)
    {
        var groups = new Dictionary<string, (string Area, string? Type, int? Code, int Count, string? First, string? Last, string Level, string? At)>();
        var recent = new List<string>();
        var levels = new Dictionary<string, int> { ["E"] = 0, ["W"] = 0, ["D"] = 0, ["I"] = 0, ["V"] = 0 };
        foreach (var line in lines)
        {
            JsonNode? node;
            try { node = JsonNode.Parse(line); } catch (JsonException) { continue; }
            if (node is not JsonObject entry) continue;
            string? Str(string key) { try { return entry[key]?.GetValue<string>(); } catch (InvalidOperationException) { return null; } }
            int? Num(string key) { try { return entry[key]?.GetValue<int>(); } catch (Exception ex) when (ex is InvalidOperationException or FormatException) { return null; } }
            var time = entry["time"]?.ToString();
            if (since != null && !(DateTimeOffset.TryParse(time, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal, out var at) && at >= since)) continue;
            var area = Str("area") ?? "?";
            var type = Str("type");
            var code = Num("code");
            // Lines from before the levels (0.2x) were errors; V is the detailed log ("Problem melden").
            var level = Str("lvl") is "E" or "W" or "D" or "I" or "V" ? Str("lvl")! : "E";
            // Origins are frames such as "MainWindow.PollAsync < PollGuard.BoundedAsync"; anything else is left out.
            var origin = Str("at") is { Length: <= 200 } o && OriginPattern().IsMatch(o) ? o : null;
            var key = $"{area}|{type}|{code}";
            var count = 1 + (Num("repeated") ?? 0);
            levels[level] += count;
            groups[key] = groups.TryGetValue(key, out var g)
                ? g with { Count = g.Count + count, Last = time, Level = Severity(level) > Severity(g.Level) ? level : g.Level, At = origin ?? g.At }
                : (area, type, code, count, time, time, level, origin);
            recent.Remove(key); recent.Add(key);
        }
        var summary = new JsonArray(groups.Values.OrderByDescending(g => g.Count).Take(100).Select(g => (JsonNode)new JsonObject
        {
            ["area"] = g.Area, ["type"] = g.Type, ["code"] = g.Code, ["count"] = g.Count, ["first"] = g.First, ["last"] = g.Last, ["level"] = g.Level, ["at"] = g.At,
        }).ToArray());
        var last = new JsonArray(recent.TakeLast(20).Select(k => groups[k]).Select(g => (JsonNode)new JsonObject
        {
            ["area"] = g.Area, ["type"] = g.Type, ["code"] = g.Code, ["last"] = g.Last,
        }).ToArray());
        return new JsonObject
        {
            ["groups"] = summary, ["recent"] = last, ["levels"] = JsonOptions.Node(levels),
            ["problemKinds"] = groups.Values.Count(g => g.Level is "E" or "W"),
        };
    }

    private static int Severity(string level) => level switch { "E" => 4, "W" => 3, "D" => 2, "I" => 1, _ => 0 };

    /// <summary>Stack frames as Log.Origin writes them: type and method names joined by " &lt; ".</summary>
    [System.Text.RegularExpressions.GeneratedRegex(@"^[A-Za-z0-9_.`<>\[\], ]{1,200}$", System.Text.RegularExpressions.RegexOptions.CultureInvariant)]
    private static partial System.Text.RegularExpressions.Regex OriginPattern();

    private static string? SafeWebViewVersion()
    {
        try { return Microsoft.Web.WebView2.Core.CoreWebView2Environment.GetAvailableBrowserVersionString(); }
        catch (Exception ex) when (ex is Microsoft.Web.WebView2.Core.WebView2RuntimeNotFoundException or DllNotFoundException) { return null; }
    }
}
