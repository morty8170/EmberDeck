namespace EmberDeck.Services;

/// <summary>
/// Report for troubleshooting that a person can save and pass on. It holds states and counts only: no
/// tokens, addresses, locations, shortcut targets, prompts, track titles, names of people or file contents.
/// </summary>
public static class DiagnosticReport
{
    /// <param name="system">Windows and hardware facts (see <see cref="SystemFacts"/>); read from this PC when null.</param>
    public static JsonObject Build(JsonNode? snapshot, JsonNode? profile, IEnumerable<string> logLines, object app, JsonObject? system = null)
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
        return new JsonObject
        {
            ["report"] = "EmberDeck-Diagnose",
            ["createdAt"] = DateTimeOffset.UtcNow,
            ["app"] = JsonOptions.Node(app),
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
                ["discord"] = new JsonObject { ["ready"] = Flag(snapshot?["discord"]?["ready"]), ["message"] = Text(snapshot?["discord"]?["message"]) },
                ["weatherConfigured"] = Flag(settings?["weather"]?["enabled"]),
                ["network"] = Flag(snapshot?["network"]?["connected"]),
            },
            ["profile"] = new JsonObject
            {
                ["style"] = Text(settings?["style"]) ?? "ember",
                ["autoMode"] = Flag(settings?["autoMode"]),
                ["reducedMotion"] = Flag(settings?["reducedMotion"]),
                ["uiScale"] = settings?["uiScale"]?.DeepClone(),
                ["dock"] = settings?["dockItems"]?.DeepClone(),
                ["shortcuts"] = Count(profile?["shortcuts"]),
                ["layouts"] = layouts,
            },
            // Windows protection: Smart App Control state, signature, which parts are blocked and how that is known.
            ["security"] = SecurityCheck.ForDiagnostics(snapshot?["security"]),
            ["process"] = snapshot?["resources"]?.DeepClone(),
            // The log holds area, exception type and code only (see Log.Error).
            ["log"] = new JsonArray(logLines.TakeLast(200).Select(line => (JsonNode)JsonValue.Create(line)!).ToArray()),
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
                catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { }
            }
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException) { }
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

    public static IEnumerable<string> ReadLog()
    {
        var path = Path.Combine(AppPaths.Root, "emberdeck.log");
        try { return File.Exists(path) ? File.ReadLines(path).TakeLast(200).ToArray() : []; }
        catch (IOException) { return []; }
    }

    private static string? SafeWebViewVersion()
    {
        try { return Microsoft.Web.WebView2.Core.CoreWebView2Environment.GetAvailableBrowserVersionString(); }
        catch (Exception ex) when (ex is Microsoft.Web.WebView2.Core.WebView2RuntimeNotFoundException or DllNotFoundException) { return null; }
    }
}
