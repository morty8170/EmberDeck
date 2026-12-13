using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Report;

/// <summary>Where the parts of a report come from. The host fills <see cref="Base"/> (snapshot, profile and app facts
/// it holds) and <see cref="Perf"/> (its WebView2 environment); the rest defaults to the shared services. Tests replace
/// any part, also with one that throws or never answers.</summary>
internal sealed class ReportSources
{
    /// <summary>The allowlisted facts (DiagnosticReport.Build) from the log lines, the log summarised from the given
    /// time on.</summary>
    public required Func<IReadOnlyList<string>, DateTimeOffset, JsonObject> Base { get; init; }
    public Func<IReadOnlyList<string>> LogLines { get; init; } = () => DiagnosticReport.ReadLog().ToList();
    public Func<CrashFacts> Crash { get; init; } = () => CrashHistory.Read();
    public Func<ProcessFailureCounts> BrowserFailures { get; init; } = ProcessFailures.Snapshot;
    public Func<HangFacts> Hangs { get; init; } = HangWatchdog.Snapshot;
    /// <summary>Started on the caller's thread (the interface thread for the host): the WebView2 processes are only
    /// visible from there. The measurement waits asynchronously and never blocks that thread.</summary>
    public Func<CancellationToken, Task<PerfFacts>> Perf { get; init; } = cancel => PerfSnapshot.CaptureAsync(null, cancel);
    public Func<string?, JsonObject, CancellationToken, Task<JsonObject>> Checks { get; init; } = CategoryChecks.RunAsync;
    public Func<JsonObject, string?, IReadOnlyList<Finding>> Rules { get; init; } = ProblemRules.Evaluate;
    public Func<IReadOnlyList<Breadcrumb>> HostBreadcrumbs { get; init; } = Breadcrumbs.Snapshot;
    /// <summary>"setup", "portable" or "dev" (see <see cref="ProblemReport.InstallKind"/>).</summary>
    public Func<string> Install { get; init; } = ProblemReport.InstallKind;
    /// <summary>Time limit of each part (the performance measurement takes about 2 s of it).</summary>
    public TimeSpan Limit { get; init; } = TimeSpan.FromSeconds(3);
}

/// <summary>The collected facts, the matching rules and the host's breadcrumbs of one report.</summary>
internal sealed record CollectedReport(JsonObject Facts, IReadOnlyList<Finding> Findings, IReadOnlyList<Breadcrumb> HostBreadcrumbs);

/// <summary>
/// Collects what a report says, only when a person asks for one (no work while idle). Every part runs with its own
/// time limit; a part that throws or does not answer in time becomes "nicht ermittelbar" with a reason key in
/// facts.unavailable, so the collector never throws and never hangs.
/// <para>Shape of the facts (the input of <see cref="ProblemRules"/> and <see cref="CategoryChecks"/>):
/// everything of <see cref="DiagnosticReport.Build"/> (app, system, webview, monitors, sensors, audio, media,
/// integrations, profile, security, securityCheckError, cpuSensorError, process, remote ("Handy &amp; Tablet",
/// RemoteDiagnostics), log with the last 24 hours) plus
/// <c>install</c> ("setup", "portable", "dev"), <c>runtime</c> { dotnet }, <c>versionHistory</c> { since, previous,
/// sure } or null, <c>context</c> { crash: CrashFacts, processFailures: ProcessFailureCounts, hangs: HangFacts, perf:
/// PerfFacts } (camelCase, null when not available), <c>checks</c> (CategoryChecks' result), <c>user</c> { category,
/// frequency, source, errorKey } and <c>unavailable</c> { part: reason } (reason "timeout" or "error:Type").</para>
/// </summary>
internal static partial class ProblemReport
{
    public static async Task<CollectedReport> CollectAsync(ReportRequest request, ReportSources sources, DateTimeOffset now, CancellationToken cancel)
    {
        var limit = sources.Limit;
        var baseTask = BoundedAsync("base", _ =>
        {
            var log = sources.LogLines();
            var facts = sources.Base(log, now.AddHours(-24));
            facts["versionHistory"] = VersionHistory(log, AppInfo.Version);
            return Task.FromResult(facts);
        }, limit, cancel);
        var crashTask = BoundedAsync("crash", _ => Task.FromResult(sources.Crash()), limit, cancel);
        var failuresTask = BoundedAsync("processFailures", _ => Task.FromResult(sources.BrowserFailures()), limit, cancel);
        var hangsTask = BoundedAsync("hangs", _ => Task.FromResult(sources.Hangs()), limit, cancel);
        // All parts start before the first await, so this one starts on the caller's (interface) thread.
        var perfTask = BoundedAsync("perf", sources.Perf, limit, cancel, onCaller: true);
        var crumbsTask = BoundedAsync("breadcrumbs", _ => Task.FromResult(sources.HostBreadcrumbs()), limit, cancel);
        var installTask = BoundedAsync("install", _ => Task.FromResult(sources.Install()), limit, cancel);
        await Task.WhenAll(baseTask, crashTask, failuresTask, hangsTask, perfTask, crumbsTask, installTask).ConfigureAwait(false);

        var missing = new JsonObject();
        void Note<T>(string part, Outcome<T> outcome) where T : class { if (outcome.Missing != null) missing[part] = outcome.Missing; }
        Note("base", baseTask.Result); Note("crash", crashTask.Result); Note("processFailures", failuresTask.Result);
        Note("hangs", hangsTask.Result); Note("perf", perfTask.Result); Note("breadcrumbs", crumbsTask.Result); Note("install", installTask.Result);

        // Nodes from other parts are copied before they are attached: a node that already has a parent cannot be added,
        // and a part that ran out of time may still be reading its own copy.
        var facts = baseTask.Result.Value is { } built ? (JsonObject)built.DeepClone() : Fallback(now);
        facts["install"] = installTask.Result.Value is "setup" or "portable" or "dev" ? installTask.Result.Value : null;
        facts["runtime"] = new JsonObject { ["dotnet"] = Runtime() };
        facts["context"] = new JsonObject
        {
            ["crash"] = Node(crashTask.Result.Value), ["processFailures"] = Node(failuresTask.Result.Value),
            ["hangs"] = Node(hangsTask.Result.Value), ["perf"] = Node(perfTask.Result.Value),
        };
        facts["user"] = new JsonObject
        {
            ["category"] = request.Category, ["frequency"] = request.Frequency, ["source"] = request.Source, ["errorKey"] = request.ErrorKey,
        };
        facts["unavailable"] = missing.DeepClone();

        var forChecks = (JsonObject)facts.DeepClone();
        var checks = await BoundedAsync("checks", c => sources.Checks(request.Category, forChecks, c), limit, cancel).ConfigureAwait(false);
        Note("checks", checks);
        facts["checks"] = checks.Value?.DeepClone() ?? new JsonObject();
        facts["unavailable"] = missing.DeepClone();

        var forRules = (JsonObject)facts.DeepClone();
        var rules = await BoundedAsync("rules", _ => Task.FromResult(sources.Rules(forRules, request.Category)), limit, cancel).ConfigureAwait(false);
        Note("rules", rules);
        facts["unavailable"] = missing.DeepClone();

        var findings = rules.Value?.Where(f => f != null).Take(50).ToArray() ?? [];
        return new CollectedReport(facts, findings, crumbsTask.Result.Value ?? []);
    }

    /// <summary>The result of one part, or why it is missing ("timeout", "error:Type").</summary>
    internal readonly record struct Outcome<T>(T? Value, string? Missing) where T : class;

    /// <summary>Runs one part on the thread pool (with <paramref name="onCaller"/>: started on the calling thread, for
    /// asynchronous parts that need it) with a time limit. Never throws: a timeout, a cancellation or an error becomes
    /// the reason the part is missing (an error is also logged by its type, see Log.Warn).</summary>
    internal static async Task<Outcome<T>> BoundedAsync<T>(string part, Func<CancellationToken, Task<T>> work, TimeSpan limit, CancellationToken cancel, bool onCaller = false) where T : class
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        timeout.CancelAfter(limit);
        try
        {
            // Task.Run also bounds a part that blocks before its first await.
            var task = onCaller ? work(timeout.Token) : Task.Run(() => work(timeout.Token), CancellationToken.None);
            var value = await task.WaitAsync(limit, cancel).ConfigureAwait(false);
            return value is null ? new(null, "empty") : new(value, null);
        }
        catch (TimeoutException) { return new(null, "timeout"); }
        catch (OperationCanceledException) { return new(null, "timeout"); }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Warn("report-" + part, ex);
            return new(null, "error:" + (TypeName().IsMatch(ex.GetType().Name) ? ex.GetType().Name : "other"));
        }
    }

    private static JsonNode? Node(object? value) => value is null ? null : JsonOptions.Node(value);

    /// <summary>What is left when the base facts are missing: the version, so the report still names it.</summary>
    private static JsonObject Fallback(DateTimeOffset now) => new()
    {
        ["report"] = "EmberDeck-Diagnose", ["createdAt"] = now.ToUniversalTime(), ["app"] = new JsonObject { ["version"] = AppInfo.Version },
    };

    /// <summary>".NET 10.0.1": the runtime's own description, only in that shape.</summary>
    private static string? Runtime()
    {
        var text = RuntimeInformation.FrameworkDescription;
        return RuntimeText().IsMatch(text) ? text : null;
    }

    /// <summary>How this copy came to the PC: "portable" (marker next to the program), "setup" (installed by Setup,
    /// can remove itself) or "dev" (a debug build, a test copy with its own data folder, a copy from a build folder).</summary>
    internal static string InstallKind()
    {
#if DEBUG
        return "dev";
#else
        if (AppPaths.Portable) return "portable";
        return SelfRemoval.Available ? "setup" : "dev";
#endif
    }

    /// <summary>
    /// Since when this version runs, from the start lines of the log (area "start", detail "&lt;version&gt; …", see
    /// App.StartLine): the first start of the current version after the last start of another one, and that other
    /// version. "sure" is false when the log holds no other version (then the version runs at least that long). Null
    /// when the log has no start line of this version.
    /// </summary>
    internal static JsonObject? VersionHistory(IEnumerable<string> lines, string current)
    {
        string? previous = null; DateTimeOffset? since = null; var changed = false;
        foreach (var line in lines)
        {
            if (!line.Contains("\"start\"", StringComparison.Ordinal)) continue;
            JsonObject? entry;
            try { entry = JsonNode.Parse(line) as JsonObject; } catch (JsonException) { continue; }
            if (entry == null || Str(entry["area"]) != "start" || Str(entry["detail"]) is not { } detail) continue;
            var version = detail.Split(' ')[0];
            if (!VersionText().IsMatch(version)) continue;
            if (!DateTimeOffset.TryParse(Str(entry["time"]), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at)) continue;
            if (version == current) since ??= at;
            else { previous = version; since = null; changed = true; }
        }
        return since == null ? null : new JsonObject { ["since"] = since.Value.ToUniversalTime(), ["previous"] = previous, ["sure"] = changed };
    }

    private static string? Str(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    [GeneratedRegex(@"^[A-Za-z_][A-Za-z0-9_]{0,79}$", RegexOptions.CultureInvariant)]
    private static partial Regex TypeName();
    [GeneratedRegex(@"^\.NET [0-9]{1,2}\.[0-9]{1,3}\.[0-9]{1,4}[0-9A-Za-z.\-]{0,30}$", RegexOptions.CultureInvariant)]
    private static partial Regex RuntimeText();
    [GeneratedRegex(@"^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,4}[0-9A-Za-z.\-]{0,20}$", RegexOptions.CultureInvariant)]
    internal static partial Regex VersionText();
}
