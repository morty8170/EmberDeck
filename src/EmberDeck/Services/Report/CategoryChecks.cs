using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using EmberDeck.Agents;

namespace EmberDeck.Services.Report;

/// <summary>What only the window knows, for the checks that need it. Every source is optional: a missing one leaves its
/// fields "unknown". The sources are only read for fixed fields (states, counts); nothing of them is copied.</summary>
/// <param name="Snapshot">The last published state (StatePublisher.Snapshot): the update state.</param>
/// <param name="Profile">The current profile: settings.displayId, the screen chosen for the deck.</param>
/// <param name="GitHubRate">GitHubService.RateStatus(): the GitHub requests left this hour.</param>
/// <param name="Capture">Capture.CaptureService.Facts: looks at the folders, so it runs with the checks and not before.</param>
internal sealed record CheckSources(JsonNode? Snapshot = null, JsonNode? Profile = null, JsonNode? GitHubRate = null, Func<JsonObject>? Capture = null);

/// <summary>
/// The extra checks of "Problem melden": cheap reads of states EmberDeck or Windows already have, merged into the facts as
/// "checks" for the rule set (ProblemRules). No network, no new process, no Codex or Claude start: registry, credential
/// presence, file existence, the monitor list and the report's own facts. Each check has its own time limit (1.5 s) and
/// all together 2.5 s; a check that fails or runs out of time gives "unknown" instead of an error, and nothing here
/// throws. The results are fixed fields only: states from a fixed list, counts, booleans and version numbers, never a
/// text from elsewhere (no exception message, path, name or title).
/// </summary>
internal static partial class CategoryChecks
{
    public const string Unknown = "unknown";
    internal static readonly TimeSpan CheckLimit = TimeSpan.FromMilliseconds(1500), TotalLimit = TimeSpan.FromMilliseconds(2500);
    /// <summary>WebView2 runtimes before this major version (Microsoft Edge 130, October 2024) count as very old: the
    /// evergreen runtime updates itself with Edge, so such a version means its updates are blocked on this PC.</summary>
    internal const int OldWebViewMajor = 130;
    /// <summary>Less free space than this on the data folder's drive puts saving the profile, backups and the log at risk.</summary>
    internal const long LowSpaceBytes = 1L << 30;

    // Which areas run which group of checks; no area (or "other") runs all. System and WebView always run: the
    // general rules (free space, old runtime) use them.
    private static readonly Dictionary<string, string[]> Sections = new(StringComparer.Ordinal)
    {
        ["display"] = [ReportCategories.Display, ReportCategories.Start, ReportCategories.Widget, ReportCategories.Performance],
        ["sensors"] = [ReportCategories.Sensors, ReportCategories.Widget, ReportCategories.Performance],
        ["integrations"] = [ReportCategories.SmartHome, ReportCategories.Agents, ReportCategories.Media, ReportCategories.Widget],
        ["update"] = [ReportCategories.Update, ReportCategories.Start],
        ["capture"] = [ReportCategories.Display, ReportCategories.Widget, ReportCategories.Performance],
    };

    /// <summary>Results as fixed fields (states, counts, codes), merged into the facts as "checks".</summary>
    public static Task<JsonObject> RunAsync(string? category, JsonObject facts, CancellationToken cancel) => RunAsync(category, facts, cancel, null);

    /// <summary>Like <see cref="RunAsync(string?, JsonObject, CancellationToken)"/>, with the window's own states for
    /// the checks that need them (chosen screen, update state, GitHub requests).</summary>
    /// <param name="time">The clock of the two limits (tests bring their own).</param>
    public static async Task<JsonObject> RunAsync(string? category, JsonObject facts, CancellationToken cancel, CheckSources? sources, TimeProvider? time = null)
    {
        var started = Stopwatch.GetTimestamp();
        var area = ReportCategories.Known(category);
        var result = new JsonObject { ["category"] = area ?? "none" };
        try
        {
            using var total = new CancellationTokenSource(TotalLimit, time ?? TimeProvider.System);
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel, total.Token);
            // The facts are read here, on the caller's thread, before the checks run side by side.
            var cpuTemperature = ReportFacts.Str(facts, "sensors.cpuTemperature");
            var haStatus = ReportFacts.Str(facts, "integrations.homeAssistant");
            var codexStatus = ReportFacts.Str(facts, "integrations.codex");
            var claudeStatus = ReportFacts.Str(facts, "integrations.claude.status");
            var claudeInstalled = ReportFacts.Bool(facts, "integrations.claude.installed");
            var webview = ReportFacts.Str(facts, "webview");
            var spotifyPaused = ReportFacts.RecentLog(facts, a => a == "spotify-pause", TimeSpan.FromHours(24)).Any();
            var displayId = sources?.Profile is { } profile ? ReportFacts.Str(profile, "settings.displayId") ?? "" : null;
            var update = ReportFacts.At(sources?.Snapshot, "update")?.DeepClone();
            var remaining = sources?.GitHubRate is { } rate ? ReportFacts.Num(rate, "remaining") : null;
            var rateKnown = sources?.GitHubRate != null;

            var checks = new List<(string Name, Task<JsonNode> Run)>();
            void Add(string name, Func<JsonObject> work) => checks.Add((name, Bounded(work, limit.Token, time)));
            Add("system", SystemCheck);
            Add("webview", () => WebViewCheck(webview));
            if (Wants(area, "display")) Add("display", () => Display(MonitorService.Read(), displayId, AppInfo.Touch));
            if (Wants(area, "sensors")) Add("sensors", () => SensorsCheck(cpuTemperature));
            if (Wants(area, "integrations"))
                Add("integrations", () => IntegrationsCheck(haStatus, codexStatus, claudeStatus, claudeInstalled, spotifyPaused, remaining, rateKnown));
            if (Wants(area, "update")) Add("update", () => UpdateCheck(update));
            if (Wants(area, "capture") && sources?.Capture is { } capture) Add("capture", () => CaptureCheck(capture()));
            foreach (var (name, run) in checks) result[name] = await run.ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is not OutOfMemoryException) { /* never throws: what was gathered stays */ }
        result["ms"] = (int)Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        return result;
    }

    private static bool Wants(string? area, string section) => area is null or ReportCategories.Other || Sections[section].Contains(area);

    /// <summary>One check on the thread pool with its own time limit; failure, time-out or cancellation give "unknown".
    /// A check that hangs (a drive that does not answer) is left behind, never waited for.</summary>
    internal static async Task<JsonNode> Bounded(Func<JsonObject> work, CancellationToken cancel, TimeProvider? time = null)
    {
        try { return await Task.Run(work, CancellationToken.None).WaitAsync(CheckLimit, time ?? TimeProvider.System, cancel).ConfigureAwait(false); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { return Unknown; }
    }

    /// <summary>One field: its value, or "unknown" when reading it failed.</summary>
    private static JsonNode Field(Func<JsonNode?> read)
    {
        try { return read() ?? Unknown; }
        catch (Exception ex) when (ex is not OutOfMemoryException) { return Unknown; }
    }

    /* ---------------- the checks ---------------- */

    /// <summary>Elevation and free space on the data folder's drive (rounded to whole GB).</summary>
    private static JsonObject SystemCheck()
    {
        long? free = null;
        try { free = new DriveInfo(Path.GetPathRoot(AppPaths.Root)!).AvailableFreeSpace; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or System.Security.SecurityException) { /* UNC folder or drive gone: unknown */ }
        return new JsonObject
        {
            ["admin"] = Field(() => Environment.IsPrivilegedProcess),
            ["dataFreeGB"] = free is { } bytes ? (JsonNode)(int)Math.Round(bytes / (double)(1L << 30)) : Unknown,
            ["dataDriveLow"] = free is { } left ? (JsonNode)(left < LowSpaceBytes) : Unknown,
        };
    }

    /// <summary>The runtime version from the facts (the diagnostic report read it already), else asked once.</summary>
    private static JsonObject WebViewCheck(string? known)
    {
        string? version = known;
        if (version == null)
            try { version = Microsoft.Web.WebView2.Core.CoreWebView2Environment.GetAvailableBrowserVersionString(); }
            catch (Exception ex) when (ex is Microsoft.Web.WebView2.Core.WebView2RuntimeNotFoundException or DllNotFoundException) { version = null; }
        var (clean, major, state) = WebViewState(version);
        return new JsonObject { ["version"] = clean, ["major"] = major is { } m ? (JsonNode)m : Unknown, ["state"] = state };
    }

    /// <summary>Monitors, whether their scaling differs, whether the chosen screen is connected and whether Windows maps
    /// the touch to it (the same rule as the setup's touch hint, src/ui/src/touchMapping.ts).</summary>
    /// <param name="displayId">The profile's chosen screen ("" for none), or null when the profile is not known.</param>
    internal static JsonObject Display(IReadOnlyList<MonitorInfo> monitors, string? displayId, bool touchPresent)
    {
        var chosen = string.IsNullOrEmpty(displayId) ? null : MonitorService.Resolve(displayId, monitors);
        return new JsonObject
        {
            ["monitors"] = monitors.Count,
            ["scalesDiffer"] = monitors.Select(m => Math.Round(m.Scale, 2)).Distinct().Count() > 1,
            ["assigned"] = displayId == null ? Unknown : displayId.Length == 0 ? "none" : chosen != null ? "present" : "missing",
            ["touch"] = !touchPresent ? "none" : !monitors.Any(m => m.Touch) || chosen == null ? Unknown : chosen.Touch ? "ok" : "elsewhere",
        };
    }

    /// <summary>The CPU temperature service and its preconditions, and the hint the dashboard shows as a code.</summary>
    private static JsonObject SensorsCheck(string? cpuTemperature) => new()
    {
        ["cpuIssue"] = CpuIssue(cpuTemperature),
        ["cpuService"] = Field(() => !AppInfo.CpuSensorService ? "absent" : ServiceRunning(CpuSample.ServiceName) switch { true => "running", false => "stopped", null => Unknown }),
        ["cpuSupported"] = Field(() => CpuSensorAccess.SupportedCpu()),
        ["pawnIo"] = Field(() => CpuSensorAccess.PawnIoInstalled()),
        // The Windows error of the setup's last failed start of the service (installer, RecordStartFailure), or "none".
        ["setupStartError"] = Field(() => CpuSensorAccess.SetupStartError() is { } code ? (JsonNode)code : "none"),
    };

    /// <summary>States of the optional integrations: from the facts, plus whether keys are stored (presence only, never
    /// the value) and whether the Codex CLI exists (file checks, no start).</summary>
    private static JsonObject IntegrationsCheck(string? haStatus, string? codexStatus, string? claudeStatus, bool? claudeInstalled, bool spotifyPaused, double? githubRemaining, bool rateKnown) => new()
    {
        ["ha"] = HaState(haStatus),
        ["agentsOff"] = AgentStart.Off,
        ["codex"] = CodexState(codexStatus),
        ["codexCli"] = Field(() => CodexAdapter.FindExecutable() != null ? "found" : "missing"),
        ["claude"] = ClaudeState(claudeStatus),
        ["claudeCli"] = claudeInstalled switch { true => "found", false => "missing", null => Unknown },
        ["discordApp"] = Field(() => CredentialStore.HasOwn("discord-id") && CredentialStore.HasOwn("discord-secret")),
        ["githubToken"] = Field(() => CredentialStore.HasOwn("github-token")),
        ["githubRemaining"] = githubRemaining is { } left && left is >= 0 and <= 100_000 ? (JsonNode)(int)left : Unknown,
        ["githubRateKnown"] = rateKnown,
        ["spotify"] = Field(() => CredentialStore.HasOwn("spotify-refresh") ? "connected" : "off"),
        ["spotifyPause"] = spotifyPaused ? "recent" : "none",
    };

    /// <summary>Whether this copy updates itself, whether the last update arrived (the updater's attempt record) and
    /// the updater's state and error as codes.</summary>
    private static JsonObject UpdateCheck(JsonNode? update)
    {
        var attempt = Path.Combine(AppPaths.Root, "updates", "attempt.json");
        return new JsonObject
        {
            ["canInstall"] = UpdateService.CanInstall,
            ["failedAttempt"] = Field(() => FailedAttempt(File.Exists(attempt) ? File.ReadAllText(attempt) : null, AppInfo.Version)),
            ["status"] = update == null ? Unknown : UpdateStatus(ReportFacts.Str(update, "status")),
            ["error"] = update == null ? Unknown : UpdateError(ReportFacts.Str(update, "error")),
        };
    }

    /// <summary>Captures: whether they work here and how the last seconds stand, as the words and counts of its own lists. Whatever is no such
    /// word (a name, a path, a window title) becomes "other".</summary>
    internal static JsonObject CaptureCheck(JsonObject facts)
    {
        JsonNode Of<T>(string field) where T : struct, Enum => ReportFacts.Str(facts, field) is not { } word ? "none" : Capture.CaptureWords.Read<T>(word) is { } known ? Capture.CaptureWords.Word(known) : "other";
        JsonNode Count(string field) => ReportFacts.Num(facts, field) is { } number && number is >= 0 and <= 1_000_000 ? (JsonNode)(int)number : Unknown;
        JsonNode Yes(string field) => ReportFacts.Bool(facts, field) is { } value ? (JsonNode)value : Unknown;
        JsonNode Folder(string field) => ReportFacts.Str(facts, field) is "default" or "own" or "cloud" or "missing" ? ReportFacts.Str(facts, field)! : Unknown;
        return new JsonObject
        {
            ["shots"] = Of<Capture.CaptureAbility>("shots"), ["clips"] = Of<Capture.CaptureAbility>("clips"),
            ["mode"] = Of<Capture.CaptureMode>("mode"), ["state"] = Of<Capture.ReplayState>("state"), ["reason"] = Of<Capture.ReplayReason>("reason"),
            ["quality"] = Of<Capture.CaptureQuality>("quality"), ["used"] = Of<Capture.CaptureQuality>("used"), ["sound"] = Yes("sound"),
            ["seconds"] = Count("seconds"), ["encoderOk"] = Yes("encoderOk"), ["screens"] = Count("screens"), ["kept"] = Count("kept"), ["waiting"] = Count("waiting"),
            ["shotFolder"] = Folder("shotFolder"), ["clipFolder"] = Folder("clipFolder"), ["spaceLow"] = Yes("spaceLow"), ["lastError"] = Of<Capture.CaptureError>("lastError"),
        };
    }

    /* ---------------- states as codes (pure, tested) ---------------- */

    /// <summary>Home Assistant's status (HomeAssistantService.Status, EmberDeck's own German texts) as a fixed state.</summary>
    internal static string HaState(string? status) => status switch
    {
        null or "" => Unknown,
        "Nicht eingerichtet" => "off",
        "Verbinde …" => "connecting",
        "Verbunden" => "connected",
        HomeAssistantService.TokenInvalid => "tokenInvalid",
        HomeAssistantService.ConfigBroken => "configBroken",
        HomeAssistantService.CertificateChanged => "certificateChanged",
        _ when status.Contains("Zertifikat nicht vertraut", StringComparison.Ordinal) => "certificateUntrusted",
        _ when status.Contains("Adresse nicht gefunden", StringComparison.Ordinal) => "notFound",
        _ when status.Contains("Verbindung verweigert", StringComparison.Ordinal) => "refused",
        _ when status.StartsWith("Zeitüberschreitung", StringComparison.Ordinal) || status.Contains("nicht rechtzeitig", StringComparison.Ordinal) => "timeout",
        _ when status.Contains("unterbrochen", StringComparison.Ordinal) => "interrupted",
        _ when status.Contains("nicht erreichbar", StringComparison.Ordinal) => "unreachable",
        _ when status.Contains("Zugangstoken fehlt", StringComparison.Ordinal) => "tokenMissing",
        _ when status.Contains("Anmeldung fehlgeschlagen", StringComparison.Ordinal) => "authFailed",
        _ when status.Contains("Abonnement abgelehnt", StringComparison.Ordinal) => "subscriptionRefused",
        _ => "other",
    };

    /// <summary>States in which Home Assistant cannot be reached at all.</summary>
    internal static readonly string[] HaUnreachable = ["notFound", "refused", "timeout", "interrupted", "unreachable"];

    /// <summary>The dashboard's hint for a missing CPU temperature (CpuSensorAccess, HardwareService) as a code.</summary>
    internal static string CpuIssue(string? hint) => hint switch
    {
        null or "" or "ok" => "ok",
        HardwareService.ImplausibleServiceTemperature => "implausible",
        CpuSensorAccess.ServiceStopped => "serviceStopped",
        CpuSensorAccess.ServiceMissing => "serviceMissing",
        _ when hint.Contains("liefert noch keinen Messwert", StringComparison.Ordinal) => "noSample",
        _ when hint.Contains("Intel-Prozessoren und AMD Ryzen", StringComparison.Ordinal) => "unsupported",
        _ when hint.Contains("Treiber PawnIO", StringComparison.Ordinal) => "pawnio",
        _ when hint.Contains("Lesefehler des Treibers", StringComparison.Ordinal) => "driverError",
        _ when hint.Contains("Package-Temperatur", StringComparison.Ordinal) => "noPackage",
        _ when hint.Contains("veraltet", StringComparison.Ordinal) => "stale",
        _ when hint.Contains("nicht lesbar", StringComparison.Ordinal) => "unreadable",
        _ => "other",
    };

    /// <summary>CodexAdapter.Status as a code.</summary>
    internal static string CodexState(string? status) => status switch
    {
        null or "" => Unknown,
        "Verbunden" => "connected",
        "Bereit (pausiert)" => "paused",
        "Nicht verbunden" => "disconnected",
        _ => AgentState(status),
    };

    /// <summary>The states of an agent that is not ready (AgentConnection.Status) as codes, the same for both.</summary>
    private static string AgentState(string status) => status switch
    {
        "Nicht installiert" => "missing",
        "Wird installiert" => "installing",
        "Nicht angemeldet" => "signedOut",
        "Ohne ChatGPT-Anmeldung" => "otherAccount",
        "Anmeldung läuft" => "signingIn",
        "Startet nicht" => "failed",
        _ => "other",
    };

    /// <summary>ClaudeAdapter's status as a code.</summary>
    internal static string ClaudeState(string? status) => status switch
    {
        null or "" => Unknown,
        "Lokale Hooks eingerichtet" => "hooks",
        "CLI angemeldet" => "signedIn",
        "Nicht verbunden" => "off",
        _ => AgentState(status),
    };

    private static readonly HashSet<string> UpdateStates = ["idle", "checking", "current", "available", "downloading", "verifying", "installing", "error"];
    /// <summary>UpdateService's status, only from its own list.</summary>
    internal static string UpdateStatus(string? status) => status == null ? Unknown : UpdateStates.Contains(status) ? status : "other";

    /// <summary>UpdateService's error text (its own German texts) as a code.</summary>
    internal static string UpdateError(string? error) => error switch
    {
        null or "" => "none",
        AppControl.UpdateMessage => "blocked",
        _ when error.Contains("GitHub begrenzt", StringComparison.Ordinal) => "rateLimit",
        _ when error.Contains("Update-Prüfung fehlgeschlagen", StringComparison.Ordinal) => "checkFailed",
        _ when error.Contains("Windows-Bestätigung wurde abgelehnt", StringComparison.Ordinal) => "declined",
        _ when error.Contains("Signatur", StringComparison.Ordinal) || error.Contains("Prüfsumme", StringComparison.Ordinal) => "verification",
        _ when error.Contains("kann Updates nicht prüfen", StringComparison.Ordinal) => "noRepository",
        _ when error.Contains("Update fehlgeschlagen", StringComparison.Ordinal) => "failed",
        _ => "other",
    };

    /// <summary>The runtime version as digits and dots only (a channel name such as "beta" is dropped), its major
    /// version and "ok", "old" (before <see cref="OldWebViewMajor"/>), "missing" or "unknown".</summary>
    internal static (string Version, int? Major, string State) WebViewState(string? version)
    {
        if (version == null) return ("missing", null, "missing");
        var match = VersionShape().Match(version);
        if (!match.Success || !int.TryParse(match.Groups[1].Value, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var major)) return (Unknown, null, Unknown);
        return (match.Value, major, major < OldWebViewMajor ? "old" : "ok");
    }
    [GeneratedRegex(@"^(\d{1,4})(\.\d{1,6}){0,3}")] private static partial Regex VersionShape();

    /// <summary>The updater's attempt record (updates/attempt.json): true when an update to a newer version than this one
    /// was marked as failed (it did not arrive), false otherwise. A damaged record counts as no record.</summary>
    internal static bool FailedAttempt(string? record, string current)
    {
        if (record == null) return false;
        try
        {
            var node = JsonNode.Parse(record);
            return ReportFacts.Str(node, "version") is { } version && ReportFacts.Is(node, "failed") && UpdateService.IsNewer(version, current);
        }
        catch (JsonException) { return false; }
    }

    /* ---------------- Windows ---------------- */

    /// <summary>Whether a service runs (null when the service manager cannot be asked). Read rights only.</summary>
    private static bool? ServiceRunning(string name)
    {
        var manager = OpenSCManager(null, null, 0x0001); // SC_MANAGER_CONNECT
        if (manager == IntPtr.Zero) return null;
        try
        {
            var service = OpenService(manager, name, 0x0004); // SERVICE_QUERY_STATUS
            if (service == IntPtr.Zero) return null;
            try { return QueryServiceStatus(service, out var status) ? status.CurrentState == 4 : null; } // SERVICE_RUNNING
            finally { CloseServiceHandle(service); }
        }
        finally { CloseServiceHandle(manager); }
    }

    [StructLayout(LayoutKind.Sequential)] private struct ServiceStatus { public int ServiceType, CurrentState, ControlsAccepted, Win32ExitCode, ServiceSpecificExitCode, CheckPoint, WaitHint; }
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "OpenSCManagerW")] private static extern IntPtr OpenSCManager(string? machine, string? database, uint access);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "OpenServiceW")] private static extern IntPtr OpenService(IntPtr manager, string name, uint access);
    [DllImport("advapi32.dll", SetLastError = true)] private static extern bool QueryServiceStatus(IntPtr service, out ServiceStatus status);
    [DllImport("advapi32.dll")] private static extern bool CloseServiceHandle(IntPtr handle);
}
