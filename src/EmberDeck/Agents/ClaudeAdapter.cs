using System.Diagnostics;
using System.IO.Pipes;
using System.Text;
using System.Security.Cryptography;
using System.Security.Principal;
using EmberDeck.Services;

namespace EmberDeck.Agents;

public sealed partial class ClaudeAdapter : IDisposable
{
    private readonly RequestBroker _broker;
    private readonly object _gate = new();
    private readonly ClaudeTelemetry _telemetry;
    private readonly CancellationTokenSource _stop = new();
    private readonly string _pipe = "EmberDeck.Claude." + Guid.NewGuid().ToString("N");
    /// <summary>Sessions in a terminal have a channel of their own. So one EmberDeck does not know (after "/clear" Claude gives it a new
    /// number, or it has left the list) is still one with a dialog of its own, and is never refused in silence.</summary>
    private readonly string _terminalPipe = "EmberDeck.Claude.Terminal." + Guid.NewGuid().ToString("N");
    private JsonNode? _auth;
    private JsonNode? _account;
    private bool _observationEnabled, _statusLineEnabled;
    // A test copy with its own data folder gets its own channel: the installed EmberDeck already holds the user's one.
    internal static string ObservationPipe => "EmberDeck.Claude.Observe." + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(WindowsIdentity.GetCurrent().User!.Value)))[..24]
        + (AppPaths.Isolated ? "." + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(AppPaths.Root.ToLowerInvariant())))[..8] : "");
    public event Action? Changed;
    /// <summary>claude.exe, wherever an official way of installing it puts it (AgentSearch).</summary>
    public static string? FindExecutable() => AgentSearch.Claude(SearchPlaces.Now());
    // The 2-second snapshot asks for the installation; the PATH is searched again at most every 5 minutes, on
    // "Aktualisieren" and when a start finds nothing.
    private readonly ExecutableCache _executable;
    /// <summary>"Claude-Limits automatisch aktualisieren" (setting, default off): only then do the host's automatic
    /// probes spend a request of the person's Claude plan; "Aktualisieren" always works.</summary>
    public bool AutoLimits { get; set; }
    /// <summary>"Jede Antwort beobachteter Claude-Sitzungen melden" (default off: only turns of a minute or longer).</summary>
    public bool NotifyEveryTurn { get => _telemetry.NotifyEveryTurn; set => _telemetry.NotifyEveryTurn = value; }
    /// <summary>Started with --no-agents (AgentStart): no "claude auth status", no sign-in, no installation, no task, no limits
    /// request and no change to Claude's settings; the status says "Nicht verbunden".</summary>
    private readonly bool _agentsOff;
    public ClaudeAdapter(RequestBroker broker, NotificationCenter notifications) : this(broker, notifications, ObservationPipe) { }
    /// <param name="agentsOff">Tests: switched off or not (null: AgentStart.Off).</param>
    /// <param name="findExecutable">Tests: how the CLI is found (null: the real search).</param>
    /// <param name="system">Tests: what stands in for Windows.</param>
    internal ClaudeAdapter(RequestBroker broker, NotificationCenter notifications, string observationPipe, string? approvalBridgePipe = null, bool? agentsOff = null, Func<string?>? findExecutable = null, AgentSystem? system = null)
    {
        _system = system ?? new(); _install = new(_system, Package, "claude");
        _broker = broker; _telemetry = new(notifications, Settle, () => Time.GetUtcNow()); _agentsOff = agentsOff ?? AgentStart.Off; _executable = new(findExecutable ?? FindExecutable, TimeSpan.FromMinutes(5));
        _ = ListenAsync(_pipe, false); _ = ListenAsync(_terminalPipe, false); _ = ListenAsync(observationPipe, true);
        // Tests with their own observation channel get their own approval channel too.
        _ = ListenExternalAsync(approvalBridgePipe ?? (observationPipe == ObservationPipe ? ApprovalBridgePipe : observationPipe + ".Approve"));
    }
    public JsonNode Snapshot()
    {
        var installed = _executable.Get() != null;
        lock (_gate)
        {
            var connection = Connection(installed);
            return JsonOptions.Node(new
            {
                installed, connection, efforts = _efforts, auth = _auth?.DeepClone(), account = _account?.DeepClone(), approvalsEnabled = _approvalsEnabled,
                status = connection.Setup != AgentSetup.Ready ? AgentConnection.Status(connection.Setup) : _observationEnabled ? "Lokale Hooks eingerichtet" : "CLI angemeldet",
                integration = "local-cli-hooks-statusline", observationEnabled = _observationEnabled, statusLineEnabled = _statusLineEnabled,
                telemetryAt = _telemetry.UpdatedAt, limits = _telemetry.CurrentLimits(), limitsAt = _telemetry.LimitsAt,
                limitsProbing = Volatile.Read(ref _probing) == 1, limitsAuto = AutoLimits,
                limitsBlocked = _agentsOff ? "agentsOff" : AgentStart.DrivenCopy ? "testCopy" : null,
                limitsProbeEmpty = ProbeProblem() == "empty",
                limitsProbeError = ProbeProblem() is "timeout" or "failed" ? _probeProblem : null,
                sessions = _telemetry.Sessions.Values.OrderByDescending(x => x["updatedAt"]?.GetValue<DateTimeOffset>() ?? x["startedAt"]?.GetValue<DateTimeOffset>()).Select(SnapshotSession).ToArray()
            });
        }
    }
    /// <summary>Output sent to the interface for observed sessions (their last answer): the end of it, a few KB; the
    /// session keeps up to 16 KB.</summary>
    internal const int ObservedOutputLimit = 4000;
    private static JsonNode SnapshotSession(JsonNode session)
    {
        var copy = session.DeepClone();
        if (copy["owned"]?.GetValue<bool>() != true && copy["output"] is JsonValue value && value.TryGetValue<string>(out var text) && text.Length > ObservedOutputLimit)
            copy["output"] = text[^ObservedOutputLimit..];
        // Kept afterwards for the notices (ClaudeTelemetry.Turn); for the interface it means a turn that runs.
        if (!ClaudeTelemetry.Active(copy)) copy.AsObject().Remove("turnStartedAt");
        return copy;
    }
    /// <param name="approvals">Also register the approval hook for external sessions; null keeps the current state.
    /// Removing the observation always removes it too.</param>
    public async Task<JsonNode> ConfigureObservationAsync(bool enabled, bool? approvals = null)
    {
        if (_agentsOff) throw AgentStart.Refusal();
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var arg in ObservationArguments(enabled, approvals ?? _approvalsEnabled)) start.ArgumentList.Add(arg);
        // A script that hangs is ended after 15 s, so it can no longer write the settings after the error was shown.
        AgentProcesses.Result run;
        try { run = await AgentProcesses.RunAsync(start, TimeSpan.FromSeconds(15)); }
        catch (TimeoutException) { throw new InvalidOperationException("Claude-Anbindung konnte nicht konfiguriert werden. Bestehende Einstellungen prüfen."); }
        if (run.ExitCode != 0) throw new InvalidOperationException("Claude-Anbindung konnte nicht konfiguriert werden. Bestehende Einstellungen prüfen.");
        var result = JsonNode.Parse(run.Output)!;
        ReadObservationSettings(true); Changed?.Invoke(); return result;
    }
    /// <summary>The arguments of Configure-Claude.ps1 for this user's hooks; also what puts them back after a declined
    /// uninstall (SelfRemoval's clean-up).</summary>
    internal static string[] ObservationArguments(bool enabled, bool approvals) =>
    [
        "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", Path.Combine(AppContext.BaseDirectory, "scripts", "Configure-Claude.ps1"),
        "-BridgeDirectory", Path.Combine(AppPaths.Root, "claude-bridge"), "-PipeName", ObservationPipe, "-ApprovalPipeName", ApprovalBridgePipe,
        .. (!enabled ? new[] { "-Disable" } : approvals ? new[] { "-Approvals" } : Array.Empty<string>()),
    ];
    private DateTime _settingsStamp = DateTime.MinValue;
    private bool _settingsLegacy;
    /// <summary>Reads whether EmberDeck's hooks are in Claude's settings; true when only an older form is there. The file
    /// is read again only when its time stamp changed (or <paramref name="force"/>).</summary>
    private bool ReadObservationSettings(bool force = false)
    {
        var settingsPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".claude", "settings.json");
        DateTime stamp;
        try { stamp = File.Exists(settingsPath) ? File.GetLastWriteTimeUtc(settingsPath) : DateTime.MinValue; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { stamp = DateTime.MaxValue; }
        if (!force && stamp == _settingsStamp && stamp != DateTime.MaxValue) return _settingsLegacy;
        _settingsStamp = stamp;
        var enabled = false; var lineEnabled = false; var legacy = false; var approvals = false;
        try
        {
            if (File.Exists(settingsPath))
            {
                var settings = JsonNode.Parse(File.ReadAllText(settingsPath));
                (enabled, lineEnabled, legacy) = ObservationState(settings, Path.Combine(AppPaths.Root, "claude-bridge", "Claude-Observe.ps1"), ObservationPipe);
                approvals = enabled && ApprovalsState(settings, Path.Combine(AppPaths.Root, "claude-bridge", "Claude-Approve.ps1"), ApprovalBridgePipe);
            }
        }
        catch (Exception ex) when (ex is IOException or JsonException or InvalidOperationException) { Log.Error("claude-settings", ex); }
        lock (_gate) { _observationEnabled = enabled; _statusLineEnabled = lineEnabled; _approvalsEnabled = approvals; }
        // An older form stays "legacy" until a rewrite succeeded (the next read after it sees the new time stamp).
        _settingsLegacy = legacy;
        return legacy;
    }
    private bool _bridgeCurrent;
    /// <summary>Claude runs copies of the hook scripts beside EmberDeck's data (Configure-Claude.ps1). After an update they are
    /// still those of the version before: written again, once per start and without touching Claude's settings.</summary>
    internal static void RenewBridge(string scripts, string bridge)
    {
        foreach (var name in new[] { "Claude-Observe.ps1", "Claude-Approve.ps1" })
        {
            var shipped = File.ReadAllBytes(Path.Combine(scripts, name)); var copy = Path.Combine(bridge, name);
            if (File.Exists(copy) && File.ReadAllBytes(copy).AsSpan().SequenceEqual(shipped)) continue;
            Directory.CreateDirectory(bridge);
            File.WriteAllBytes(copy + ".tmp", shipped);
            File.Move(copy + ".tmp", copy, true);
        }
    }
    /// <summary>Hook events of the observation (kept identical in Configure-Claude.ps1): enough for status, questions and
    /// answers. Tool events (PreToolUse, PostToolUse, PostToolUseFailure) and PermissionRequest are no longer
    /// registered: each hook starts a PowerShell (~0.5 s) that Claude waits for, around every tool call.</summary>
    internal static readonly string[] ObservedEvents = ["SessionStart", "SessionEnd", "UserPromptSubmit", "Stop", "StopFailure", "Notification"];
    internal static readonly string[] RetiredObservedEvents = ["PreToolUse", "PostToolUse", "PostToolUseFailure", "PermissionRequest"];
    /// <summary>Whether EmberDeck's observation hooks and status line are in these Claude settings, and whether an older
    /// form is there that RefreshAsync rewrites once: before 0.15 a bare "powershell.exe", until 0.25 without
    /// "-ExecutionPolicy Bypass", and until this version also hooks on the tool events. Only the exact generated commands
    /// are compared; no unrelated setting values are exposed.</summary>
    internal static (bool Enabled, bool StatusLine, bool Legacy) ObservationState(JsonNode? settings, string bridge, string pipe)
    {
        bool HasHook(string eventName, string command) => settings?["hooks"]?[eventName] is JsonArray entries && entries.Any(entry => entry?["hooks"] is JsonArray hooks && hooks.Any(hook => hook?["command"] is JsonValue value && value.TryGetValue<string>(out var text) && text == command));
        var current = ObserverCommand(bridge, pipe, "Hook");
        var enabled = HasHook("SessionStart", current);
        var line = settings?["statusLine"]?["command"] is JsonValue lineValue && lineValue.TryGetValue<string>(out var lineText) && lineText == ObserverCommand(bridge, pipe, "StatusLine");
        var legacy = (!enabled && (HasHook("SessionStart", ObserverCommand(bridge, pipe, "Hook", CommandForm.Bare)) || HasHook("SessionStart", ObserverCommand(bridge, pipe, "Hook", CommandForm.NoPolicy))))
            || (enabled && RetiredObservedEvents.Any(name => HasHook(name, current)));
        return (enabled, line, legacy);
    }
    /// <summary>Forms of the observer command: the current one, the one until 0.25 (without an execution policy) and the
    /// one before 0.15 (bare "powershell.exe"). The older ones are recognised so they can be replaced or removed.</summary>
    internal enum CommandForm { Current, NoPolicy, Bare }
    /// <summary>The hook/status line command Configure-Claude.ps1 writes into Claude's settings (kept identical there).
    /// PowerShell by full, quoted path: Claude runs hooks in the project folder, where a bare name could resolve to a
    /// program from the project. "-ExecutionPolicy Bypass": on Windows' default policy (Restricted) the script would
    /// not run at all.</summary>
    internal static string ObserverCommand(string bridgeScript, string pipe, string mode, bool legacy = false) =>
        ObserverCommand(bridgeScript, pipe, mode, legacy ? CommandForm.Bare : CommandForm.Current);
    internal static string ObserverCommand(string bridgeScript, string pipe, string mode, CommandForm form) =>
        (form == CommandForm.Bare ? "powershell.exe" : "\"" + AppPaths.PowerShell + "\"") + " -NoLogo -NoProfile -NonInteractive"
        + (form == CommandForm.Current ? " -ExecutionPolicy Bypass" : "") + " -WindowStyle Hidden -EncodedCommand "
        + Convert.ToBase64String(Encoding.Unicode.GetBytes("& '" + bridgeScript.Replace("'", "''") + "' -PipeName '" + pipe.Replace("'", "''") + "' -Mode " + mode));
    /// <summary>Arguments of the approval and status hook of EmberDeck's own sessions. Headless sessions answer a
    /// PreToolUse with "deny" when EmberDeck cannot be reached (-FailClosed): there it is the only approval channel.
    /// Terminal sessions (-Interactive) give no decision then, so Claude shows its own permission dialog.</summary>
    internal static string[] HookArguments(string hookScript, string pipe, bool failClosed) =>
        ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", hookScript, "-PipeName", pipe, failClosed ? "-FailClosed" : "-Interactive"];
    internal static string HookCommand(string hookScript, string pipe, bool failClosed) =>
        "\"" + AppPaths.PowerShell + "\" " + string.Join(' ', HookArguments(hookScript, pipe, failClosed).Select(a => a.StartsWith('-') || a == "Bypass" ? a : "\"" + a + "\""));
    private DateTimeOffset _authAt = DateTimeOffset.MinValue;
    private bool _authFailed;
    /// <summary>The last sign-in state put into the breadcrumbs (null: none yet).</summary>
    private bool? _signedIn;
    /// <summary>How long a successful "claude auth status" is trusted: the sign-in only changes through
    /// "claude auth login/logout". It is asked again on start, when the KI-Center opens, on "Aktualisieren" and after an
    /// error (<paramref name="force"/> or a failed last check).</summary>
    internal static readonly TimeSpan AuthLifetime = TimeSpan.FromMinutes(20);
    /// <summary>Nobody signed in: somebody may do so in a terminal meanwhile.</summary>
    internal static readonly TimeSpan SignedOutLifetime = TimeSpan.FromMinutes(5);
    internal static bool AuthDue(DateTimeOffset now, DateTimeOffset checkedAt, bool lastFailed, bool force, bool signedOut = false) =>
        force || lastFailed || now - checkedAt >= (signedOut ? SignedOutLifetime : AuthLifetime);
    public async Task RefreshAsync(bool force = false, bool asked = false)
    {
        if (_agentsOff) return;
        if (ReadObservationSettings(force))
        {
            try { await ConfigureObservationAsync(true); }
            catch (Exception ex) when (ex is InvalidOperationException or IOException or TimeoutException or JsonException) { Log.Error("claude-settings-migrate", ex); }
        }
        bool observing; lock (_gate) observing = _observationEnabled;
        if (observing && !_bridgeCurrent)
        {
            try { RenewBridge(Path.Combine(AppContext.BaseDirectory, "scripts"), Path.Combine(AppPaths.Root, "claude-bridge")); _bridgeCurrent = true; }
            // A hook that runs right now holds its script: the next check writes it.
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("claude-bridge", ex); }
        }
        await AskAsync(force, asked);
    }
    // Tools that never change files or run commands. Everything else needs an explicit EmberDeck approval
    // in native sessions, because print mode cannot show Claude's own permission dialog.
    internal static readonly HashSet<string> ReadOnlyTools = new(StringComparer.Ordinal)
    {
        "Read", "Glob", "Grep", "LS", "NotebookRead", "TodoWrite", "TodoRead", "Task", "Agent", "ToolSearch",
        "TaskCreate", "TaskUpdate", "TaskList", "TaskGet", "TaskOutput",
    };
    private readonly Dictionary<string, Process> _runs = [];
    /// <summary>What the command-line self-test reports about Claude: status fields only, never the account e-mail,
    /// plan, limits or session contents.</summary>
    internal static object SelfTestSummary(JsonNode snapshot) => new
    {
        installed = snapshot["installed"]?.GetValue<bool>() == true,
        loggedIn = snapshot["auth"]?["loggedIn"]?.GetValue<bool>() == true,
        authMethod = snapshot["auth"]?["authMethod"]?.GetValue<string>(),
        sessionCount = snapshot["sessions"]?.AsArray().Count ?? 0,
        limitsAvailable = snapshot["limits"] != null,
    };
    /// <summary>Tests: the private approval pipe and a session as if EmberDeck had started it.</summary>
    internal string ApprovalPipe => _pipe;
    internal string TerminalPipe => _terminalPipe;
    internal void TrackOwnedSession(string id, string cwd, bool headless)
    {
        lock (_gate) _telemetry.Sessions[id] = JsonOptions.Node(new { id, title = "Test", cwd, status = "running", owned = true, headless, startedAt = DateTimeOffset.UtcNow, connectionId = id, output = "" });
    }
    internal void ApplyObservedForTest(JsonNode payload) { lock (_gate) _telemetry.Apply(payload, false, true); }
    internal void ApplyStatusLineForTest(JsonNode payload) { lock (_gate) _telemetry.Apply(payload, true, true); }
    /// <summary>A task EmberDeck started headless is still running.</summary>
    internal bool HasActiveWork() { lock (_gate) return _runs.Count > 0; }

    /// <summary>Why no task can start here at all, or null.</summary>
    internal string? StartProblem() => _agentsOff ? AgentStart.Refusal().Message : (_executable.Get() ?? _executable.Get(renew: true)) == null ? NotInstalled : null;
    public string Launch(JsonNode args)
    {
        if (_agentsOff) throw AgentStart.Refusal();
        var executable =_executable.Get() ?? _executable.Get(renew: true) ?? throw new InvalidOperationException(NotInstalled);
        var cwd = args["cwd"]?.GetValue<string>() ?? ""; var prompt = args["prompt"]?.GetValue<string>() ?? "";
        var model = args["model"]?.GetValue<string>() ?? "";
        var terminal = args["terminal"]?.GetValue<bool>() == true;
        var resume = args["sessionId"]?.GetValue<string>() ?? "";
        if (prompt.Length is 0 or > 100_000) throw new InvalidDataException("Aufgabe fehlt oder ist zu lang.");
        // The terminal start passes the task on the command line (Windows allows about 32,000 characters there).
        if (terminal && prompt.Length > TerminalPromptLimit) throw new InvalidDataException("Für den Start im Claude-Terminal ist die Aufgabe zu lang (höchstens 30.000 Zeichen). Ohne Terminal starten oder kürzen.");
        if (model.Length > 64 || model.Any(c => !(char.IsAsciiLetterOrDigit(c) || c is '-' or '.' or '_' or '[' or ']'))) throw new InvalidDataException("Ungültiges Modell.");
        var effort = Arg.OptStr(args, "effort") is { Length: > 0 } wanted ? wanted : null;
        lock (_gate) if (effort != null && !_efforts.Contains(effort, StringComparer.Ordinal)) throw new InvalidOperationException("Diesen Denkaufwand kennt das installierte Claude Code nicht.");
        string id;
        bool resuming = false;
        lock (_gate)
        {
            if (resume.Length > 0 && _telemetry.Sessions.TryGetValue(resume, out var existing))
            {
                if (existing["owned"]?.GetValue<bool>() != true) throw new InvalidOperationException("Beobachtete Sitzungen werden direkt in Claude fortgesetzt.");
                if (existing["headless"]?.GetValue<bool>() != true) throw new InvalidOperationException("Terminal-Sitzungen im Claude-Terminal fortsetzen.");
                if (_runs.ContainsKey(resume)) throw new InvalidOperationException("Claude arbeitet noch an dieser Sitzung.");
                id = resume; resuming = true; cwd = existing["cwd"]!.GetValue<string>();
            }
            else id = Guid.NewGuid().ToString();
        }
        // Checked before anything changes: until now the session was set to "starting" first and stayed so.
        if (terminal && resuming) throw new InvalidOperationException("Terminal-Start ist nur für neue Aufgaben verfügbar.");
        if (!Path.IsPathFullyQualified(cwd) || !Directory.Exists(cwd)) throw new DirectoryNotFoundException("Projektordner existiert nicht.");
        var plugin = CreatePlugin(id, !terminal);
        lock (_gate)
        {
            var now = DateTimeOffset.UtcNow;
            if (resuming)
            {
                var session = _telemetry.Sessions[id];
                session["status"] = "starting"; session["error"] = null; session["step"] = null;
                session["output"] = ""; session["turnStartedAt"] = now; session["updatedAt"] = now;
                _telemetry.NewRound(id);
            }
            else { _telemetry.Sessions[id] = JsonOptions.Node(new { id, title = prompt[..Math.Min(prompt.Length, 200)], cwd, status = "starting", owned = true, headless = !terminal, startedAt = now, turnStartedAt = now, turnCount = 0, connectionId = id, output = "" }); _telemetry.Prune(now); }
            // A terminal session tells its tasks itself, also the first one (UserPromptSubmit).
            if (!terminal) Said(id).You(prompt, now);
        }
        if (terminal)
        {
            StartTerminal(executable, id, cwd, plugin, prompt, model, effort);
            return id;
        }
        StartHeadless(executable, id, cwd, plugin, prompt, model, effort, resuming);
        return id;
    }

    internal const int TerminalPromptLimit = 30_000;
    /// <summary>What a session EmberDeck starts in a terminal is called there. Claude tells it back: it is no title.</summary>
    internal const string TerminalName = "EmberDeck";
    /// <summary>The terminal start: claude.exe itself in a new console window (a console program started by a window
    /// program without one gets its own; Windows Terminal takes it over when it is the default terminal). The arguments
    /// go through ArgumentList, whose quoting matches how claude.exe splits them again, so quotes, backslashes and line
    /// breaks in the task arrive unchanged (Windows PowerShell 5.1 broke a task like 'Fix "foo bar" now' apart).</summary>
    internal static ProcessStartInfo TerminalStart(string executable, string cwd, string plugin, string id, string prompt, string model = "", string? effort = null)
    {
        var start = new ProcessStartInfo(executable) { UseShellExecute = false, CreateNoWindow = false, WorkingDirectory = cwd };
        if (model.Length > 0) { start.ArgumentList.Add("--model"); start.ArgumentList.Add(model); }
        if (effort != null) { start.ArgumentList.Add("--effort"); start.ArgumentList.Add(effort); }
        foreach (var arg in new[] { "--plugin-dir", plugin, "--session-id", id, "--name", TerminalName, "--", prompt }) start.ArgumentList.Add(arg);
        start.Environment.Remove("CLAUDECODE"); start.Environment.Remove("CLAUDE_CODE_ENTRYPOINT");
        return start;
    }
    private void StartTerminal(string executable, string id, string cwd, string plugin, string prompt, string model, string? effort)
    {
        // Not part of EmberDeck's job object: the terminal is the person's own session and stays open after EmberDeck.
        var process = new Process { StartInfo = TerminalStart(executable, cwd, plugin, id, prompt, model, effort), EnableRaisingEvents = true };
        process.Exited += (_, _) => TerminalEnded(id, plugin, process);
        try { process.Start(); }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            process.Dispose(); TerminalEnded(id, plugin, null);
            throw new InvalidOperationException("Das Claude-Terminal konnte nicht geöffnet werden.");
        }
        Changed?.Invoke();
    }
    /// <summary>The terminal window was closed (or Claude ended in it): the session ends and its hook folder goes, so it
    /// no longer counts as running (it kept "Startet/Arbeitet" and the Development auto mode until a restart).</summary>
    internal void TerminalEnded(string id, string plugin, Process? process)
    {
        lock (_gate)
            if (_telemetry.Sessions.TryGetValue(id, out var session) && session["status"]?.GetValue<string>() != "ended")
            { session["status"] = "ended"; session["step"] = null; session["updatedAt"] = DateTimeOffset.UtcNow; }
        Withdraw(id);
        process?.Dispose();
        // A hook still closing can hold a file for a moment; the folder then stays in the data folder (nothing removes it later).
        try { Directory.Delete(plugin, true); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("claude-hooks-cleanup", ex); }
        Changed?.Invoke();
    }
    /// <summary>The session or its task is over: nothing waits for an answer any more.</summary>
    private void Withdraw(string id)
    {
        _broker.Invalidate(id);
        lock (_gate) { _asked.RemoveAll(x => x.Session == id); _telemetry.Answered(id, here: false); }
    }

    /// <summary>Hook events of EmberDeck's own sessions. Headless ones only need the approval (PreToolUse) and questions
    /// (Notification): status, tool names and the result already come from stream-json, and every hook costs a
    /// PowerShell start. Terminal sessions have no stream, so they keep the full list.</summary>
    internal static string[] PluginEvents(bool headless) => headless
        ? ["PreToolUse", "Notification"]
        : ["SessionStart", "SessionEnd", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "PermissionRequest", "Stop", "StopFailure", "Notification"];
    internal string CreatePlugin(string id, bool headless)
    {
        var hookScript = Path.Combine(AppContext.BaseDirectory, "scripts", "Claude-Hook.ps1");
        var plugin = Path.Combine(AppPaths.Root, "claude-hooks", id);
        Directory.CreateDirectory(Path.Combine(plugin, ".claude-plugin")); Directory.CreateDirectory(Path.Combine(plugin, "hooks"));
        File.WriteAllText(Path.Combine(plugin, ".claude-plugin", "plugin.json"), JsonSerializer.Serialize(new { name = "emberdeck-local", version = "0.1.0", description = "Local EmberDeck status and permission hooks" }));
        File.WriteAllText(Path.Combine(plugin, "hooks", "hooks.json"), PluginHooks(HookCommand(hookScript, headless ? _pipe : _terminalPipe, headless), headless).ToJsonString());
        return plugin;
    }
    internal static JsonObject PluginHooks(string command, bool headless)
    {
        var hooks = new JsonObject();
        foreach (var name in PluginEvents(headless))
            hooks[name] = JsonOptions.Node(new[] { new { matcher = "", hooks = new[] { new { type = "command", command, timeout = name == "PermissionRequest" || (headless && name == "PreToolUse") ? 600 : 5 } } } });
        return new JsonObject { ["hooks"] = hooks };
    }

    private void StartHeadless(string executable, string id, string cwd, string plugin, string prompt, string model, string? effort, bool resuming)
    {
        var start = new ProcessStartInfo(executable)
        {
            UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = cwd,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8, StandardInputEncoding = new UTF8Encoding(false),
        };
        // Print mode shows no workspace-trust dialog, so the project's own settings (hooks, permissions) and MCP servers
        // would run unasked in any folder. Headless runs use only the user's settings, no MCP servers, and EmberDeck's
        // approval plugin; the terminal start keeps Claude's normal trust dialog and full configuration.
        foreach (var arg in new[] { "-p", "--output-format", "stream-json", "--verbose", "--setting-sources", "user", "--strict-mcp-config", "--plugin-dir", plugin, resuming ? "--resume" : "--session-id", id }) start.ArgumentList.Add(arg);
        if (model.Length > 0) { start.ArgumentList.Add("--model"); start.ArgumentList.Add(model); }
        if (effort != null) { start.ArgumentList.Add("--effort"); start.ArgumentList.Add(effort); }
        // A host started from inside another Claude session must not make the child refuse to start.
        start.Environment.Remove("CLAUDECODE"); start.Environment.Remove("CLAUDE_CODE_ENTRYPOINT");
        var process = new Process { StartInfo = start, EnableRaisingEvents = true };
        try { process.Start(); }
        catch (System.ComponentModel.Win32Exception)
        {
            // Not begun: it must not count as working for good.
            lock (_gate) if (_telemetry.Sessions.TryGetValue(id, out var session)) session["status"] = "error";
            process.Dispose(); Changed?.Invoke();
            throw;
        }
        // Ends with EmberDeck, also after a crash: a task nobody can see or approve any more must not keep running.
        ChildProcessJob.Shared.Assign(process);
        lock (_gate) _runs[id] = process;
        Changed?.Invoke();
        _ = Task.Run(async () =>
        {
            var errors = new StringBuilder();
            var stderr = Task.Run(async () => { string? line; while ((line = await process.StandardError.ReadLineAsync()) != null) if (errors.Length < 4000) errors.AppendLine(line); });
            bool finished = false;
            try
            {
                await process.StandardInput.WriteAsync(prompt); process.StandardInput.Close();
                string? line;
                while ((line = await process.StandardOutput.ReadLineAsync()) != null)
                {
                    if (line.Length is 0 or > 2_000_000) continue;
                    try { finished |= ApplyStream(id, JsonNode.Parse(line)); }
                    // A line that is not JSON is skipped; if Claude's stream format changed, every line fails, so it is
                    // recorded (type only, never the line).
                    catch (JsonException ex) { Log.Swallow("claude-stream", ex); }
                    Changed?.Invoke();
                }
                await process.WaitForExitAsync(); await stderr;
            }
            catch (Exception ex) when (ex is IOException or InvalidOperationException or ObjectDisposedException) { Log.Error("claude-run", ex); }
            finally
            {
                // While it still counts as running: a task that goes on in this session writes its hooks to the same place, and
                // without them nothing would ask for approval.
                try { Directory.Delete(plugin, true); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("claude-hooks-cleanup", ex); }
                lock (_gate)
                {
                    _runs.Remove(id);
                    if (!finished && _telemetry.Sessions.TryGetValue(id, out var session))
                    {
                        if (session["status"]?.GetValue<string>() is not ("interrupted" or "completed"))
                        {
                            session["status"] = "error";
                            session["error"] = Clip(errors.Length > 0 ? errors.ToString().Trim() : "Claude wurde ohne Ergebnis beendet.", 2000);
                        }
                        TurnOver(id, session);
                    }
                }
                Withdraw(id);
                process.Dispose();
                Changed?.Invoke();
            }
        });
    }

    /// <summary>Input (including cached input) and output tokens of a result event; null when they are missing or not
    /// plain non-negative numbers.</summary>
    internal static JsonNode? ResultUsage(JsonNode? usage)
    {
        static long? Count(JsonNode? node) => node is JsonValue value && value.TryGetValue<long>(out var number) && number >= 0 ? number : null;
        var input = Count(usage?["input_tokens"]); var output = Count(usage?["output_tokens"]);
        if (input == null || output == null) return null;
        return JsonOptions.Node(new { inputTokens = input + (Count(usage!["cache_read_input_tokens"]) ?? 0) + (Count(usage["cache_creation_input_tokens"]) ?? 0), outputTokens = output });
    }
    // Applies one stream-json event; returns true for the final result.
    internal bool ApplyStream(string id, JsonNode? item)
    {
        lock (_gate)
        {
            if (item == null || !_telemetry.Sessions.TryGetValue(id, out var session)) return false;
            switch (item["type"]?.GetValue<string>())
            {
                case "rate_limit_event":
                    ApplyRateLimits(item["rate_limit_info"]);
                    return false;
                case "system" when item["subtype"]?.GetValue<string>() == "init":
                    session["model"] = item["model"]?.DeepClone(); session["status"] = "running"; break;
                case "assistant":
                    session["status"] = "running";
                    foreach (var part in item["message"]?["content"]?.AsArray() ?? [])
                    {
                        var kind = part?["type"]?.GetValue<string>();
                        if (kind == "text" && part!["text"]?.GetValue<string>() is { Length: > 0 } text)
                        {
                            // Several messages of one answer: a paragraph each.
                            var before = session["output"]?.GetValue<string>() ?? "";
                            session["output"] = Clip(before.Length > 0 ? before + "\n\n" + text : text, 16000); session["step"] = "agentMessage";
                            Said(id).Write(text);
                        }
                        else if (kind == "tool_use") session["step"] = Clip(part!["name"]?.GetValue<string>() ?? "", 200);
                        else if (kind == "thinking") session["step"] = "reasoning";
                    }
                    break;
                case "result":
                    var failed = item["is_error"]?.GetValue<bool>() == true;
                    session["status"] = session["status"]?.GetValue<string>() == "interrupted" ? "interrupted" : failed ? "error" : "completed";
                    session["step"] = null;
                    TurnOver(id, session);
                    if (failed) session["error"] = Clip(item["result"]?.ToString() ?? item["subtype"]?.ToString() ?? "Claude-Fehler", 2000);
                    session["updatedAt"] = DateTimeOffset.UtcNow;
                    // Tokens of this turn, for the AI Center next to the model (never costs, never account limits).
                    session["usage"] = ResultUsage(item["usage"]);
                    // Headless tasks have no Stop hook any more: the end of the turn is reported from the stream.
                    if (session["status"]?.GetValue<string>() != "interrupted")
                        _telemetry.NotifyTaskEnd(id, item["uuid"]?.ToString() ?? DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString(), failed,
                            failed ? session["error"]?.GetValue<string>() ?? "" : session["title"]?.GetValue<string>() ?? "");
                    return true;
            }
            session["updatedAt"] = DateTimeOffset.UtcNow;
            return false;
        }
    }

    private DateTimeOffset _limitsProbe;
    /// <summary>How the last probe ended: null (limits received, or none asked yet), "empty" (Claude answered without
    /// limits), "timeout" (no answer in time) or "failed" (Claude ended with an error or did not start).</summary>
    private volatile string? _probeProblem;
    internal void LimitsProbeForTest(DateTimeOffset started, string? problem) { _limitsProbe = started; _probeProblem = problem; }
    /// <summary>The last probe's problem while it still matters: limits that arrived since then (from a task, a session's
    /// status line or a later probe) end it.</summary>
    private string? ProbeProblem()
    {
        if (_probeProblem == null || _telemetry.LimitsAt is not { } at || at < _limitsProbe) return _probeProblem;
        var limits = _telemetry.CurrentLimits()?["rateLimits"];
        return limits?["primary"]?["usedPercent"] == null && limits?["secondary"]?["usedPercent"] == null ? _probeProblem : null;
    }
    internal bool ApplyRateLimits(JsonNode? info) { lock (_gate) return _telemetry.ApplyRateLimitEvent(info); }
    internal static bool ProbeAllowed(bool automaticCopy, bool agentsOff, bool auto, bool force)
        => !automaticCopy && !agentsOff && (auto || force);
    private int _probing;
    /// <summary>
    /// Reads the account limits with a minimal print-mode request (no tools, no MCP, one-line system
    /// prompt, not persisted; ~1.6k tokens). The CLI reports the account's windows in its rate_limit_event (the 5-hour one
    /// is missing where the plan has none).
    /// Status line data only exists in interactive terminal sessions, Desktop never provides it.
    /// </summary>
    public async Task<bool> ProbeLimitsAsync(bool force = false)
    {
        // An automatic copy (tests, showcase) never spends the person's Claude usage on this request.
        // Automatic probes only with "Claude-Limits automatisch aktualisieren" (the host also asks only while a limits or
        // agent widget or the KI-Center is shown); "Aktualisieren" (force) always works.
        if (!ProbeAllowed(AgentStart.DrivenCopy, _agentsOff, AutoLimits, force)) return false;
        if (!force && DateTimeOffset.UtcNow - _limitsProbe < TimeSpan.FromMinutes(15)) return false;
        if (force && DateTimeOffset.UtcNow - _limitsProbe < TimeSpan.FromSeconds(30)) return false;
        if (Interlocked.Exchange(ref _probing, 1) == 1) return false;
        var mcp = Path.Combine(AppPaths.Root, "claude-limits-mcp.json");
        Process? process = null;
        Changed?.Invoke();
        try
        {
            var executable = _executable.Get();
            lock (_gate) if (executable == null || _auth?["loggedIn"]?.GetValue<bool>() != true) return false;
            _limitsProbe = DateTimeOffset.UtcNow;
            _probeProblem = null;
            File.WriteAllText(mcp, """{"mcpServers":{}}""");
            var start = new ProcessStartInfo(executable!)
            {
                UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = AppPaths.Root,
                RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardInputEncoding = new UTF8Encoding(false),
            };
            foreach (var arg in new[] { "-p", "--output-format", "stream-json", "--verbose", "--model", "haiku", "--tools", "", "--setting-sources", "",
                "--strict-mcp-config", "--mcp-config", mcp, "--system-prompt", "Reply with one character.", "--no-session-persistence" }) start.ArgumentList.Add(arg);
            start.Environment.Remove("CLAUDECODE"); start.Environment.Remove("CLAUDE_CODE_ENTRYPOINT");
            process = Process.Start(start)!;
            ChildProcessJob.Shared.Assign(process);
            _ = process.StandardError.ReadToEndAsync();
            await process.StandardInput.WriteAsync("."); process.StandardInput.Close();
            var applied = false;
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(45));
            string? line;
            while ((line = await process.StandardOutput.ReadLineAsync(timeout.Token)) != null)
            {
                if (!line.Contains("rate_limit_event", StringComparison.Ordinal)) continue;
                try { applied |= ApplyRateLimits(JsonNode.Parse(line)?["rate_limit_info"]); }
                // The limits then stay as they were; a changed event format would fail every probe, so it is recorded.
                catch (JsonException ex) { Log.Swallow("claude-limits-event", ex); }
            }
            await process.WaitForExitAsync(timeout.Token);
            _probeProblem = applied ? null : process.ExitCode == 0 ? "empty" : "failed";
            return applied;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException or OperationCanceledException or System.ComponentModel.Win32Exception)
        {
            Log.Error("claude-limits", ex);
            _probeProblem = ex is OperationCanceledException ? "timeout" : "failed";
            return false;
        }
        finally
        {
            // A probe that timed out is ended with its children instead of staying in the background.
            if (process != null) { AgentProcesses.Kill(process); process.Dispose(); }
            try { File.Delete(mcp); } catch (IOException) { /* still held by the ending probe: the next probe overwrites the same file */ }
            Interlocked.Exchange(ref _probing, 0); Changed?.Invoke();
        }
    }

    public bool Interrupt(string id)
    {
        Process? process;
        lock (_gate)
        {
            if (!_runs.TryGetValue(id, out process)) return false;
            if (_telemetry.Sessions.TryGetValue(id, out var session)) session["status"] = "interrupted";
        }
        try { process.Kill(true); } catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception) { /* already ended: the run loop reports it */ }
        Withdraw(id); Changed?.Invoke();
        return true;
    }

    /// <summary>How long the panel offers the decision of a session EmberDeck started; the hook's own timeout is 10 minutes
    /// (PluginHooks).</summary>
    internal TimeSpan DecisionWindow { get; set; } = TimeSpan.FromMinutes(9);
    /// <summary>The timers of the decision windows (tests bring their own).</summary>
    internal TimeProvider Time { get; init; } = TimeProvider.System;
    private static string Clip(string text, int length) => text.Length <= length ? text : text[^length..];
    private bool _lookingAfter;
    /// <summary>While a session works on the word of its last answer alone, that an agent is busy in the background, somebody looks
    /// whether it is ever heard of again (<see cref="ClaudeTelemetry.AgentsLimit"/>). With <see cref="_gate"/> held.</summary>
    private void LookAfterAgents()
    {
        if (_lookingAfter || _telemetry.GiveUpAt() == null) return;
        _lookingAfter = true;
        LookAsync().Forget("claude-agents");
        async Task LookAsync()
        {
            while (true)
            {
                DateTimeOffset? next; bool over;
                lock (_gate) { over = _telemetry.GiveUp(); next = _telemetry.GiveUpAt(); _lookingAfter = next != null; }
                if (over) Changed?.Invoke();
                if (next is not { } at) return;
                // Never longer than the limit, whatever somebody did to the clock.
                var wait = at - Time.GetUtcNow();
                try { await Task.Delay(wait < TimeSpan.Zero ? TimeSpan.Zero : wait < ClaudeTelemetry.AgentsLimit ? wait : ClaudeTelemetry.AgentsLimit, Time, _stop.Token); }
                catch (OperationCanceledException) { return; }
            }
        }
    }
    private async Task ListenAsync(string name, bool observe)
    {
        // A listening instance created with FirstPipeInstance refuses to join a pipe some other program (e.g. of
        // another account) already holds under this name. The next instance is created while the connected one is
        // still open, so one of EmberDeck's own instances always exists, and their CurrentUserOnly ACL keeps others
        // from adding instances. Whenever there may be none (start, after an error), FirstPipeInstance is used again.
        NamedPipeServerStream? next = null;
        var first = true;
        while (!_stop.IsCancellationRequested)
        {
            NamedPipeServerStream pipe;
            if (next != null) { pipe = next; next = null; }
            else
            {
                try { pipe = CreatePipe(name, observe, first); }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    Log.Error("claude-pipe-create", ex); first = true;
                    try { await Task.Delay(TimeSpan.FromSeconds(30), _stop.Token); } catch (OperationCanceledException) { break; }
                    continue;
                }
            }
            first = false;
            try { await pipe.WaitForConnectionAsync(_stop.Token); }
            catch (OperationCanceledException) { pipe.Dispose(); break; }
            catch (Exception ex) { pipe.Dispose(); Log.Error("claude-pipe", ex); first = true; continue; }
            try { next = CreatePipe(name, observe, false); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("claude-pipe-create", ex); first = true; }
            _ = HandleAsync(pipe, observe, terminal: name == _terminalPipe);
        }
        next?.Dispose();
    }
    private static NamedPipeServerStream CreatePipe(string name, bool observe, bool first) =>
        new(name, observe ? PipeDirection.In : PipeDirection.InOut, 16, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly | (first ? PipeOptions.FirstPipeInstance : PipeOptions.None));
    private async Task HandleAsync(NamedPipeServerStream pipe, bool observe, bool terminal)
    {
        await using (pipe)
        {
            using var reader = new StreamReader(pipe, new UTF8Encoding(false), false, 8192, true);
            await using var writer = observe ? null : new StreamWriter(pipe, new UTF8Encoding(false), 8192, true) { AutoFlush = true };
            // An approval that cannot be handled (too large, an error while storing it, no answer in time) gets the
            // fallback answer: "deny" for headless sessions (closing the pipe without an answer would let Claude fall back
            // to its own rules), no decision for terminal sessions (Claude then shows its own permission dialog).
            // "answered" makes sure only one answer reaches the hook: the person's or the fallback.
            // A session EmberDeck does not know is of the kind its channel is for.
            var mustAnswer = ""; var headless = !terminal; var answered = 0; string? key = null; Asked? asked = null;
            try
            {
                var line = await reader.ReadLineAsync(_stop.Token).AsTask().WaitAsync(TimeSpan.FromSeconds(5));
                if (line == null) return;
                if (line.Length > 1_000_000)
                {
                    if (writer != null && OversizedApproval(line, terminal) is { } oversized) { answered = 1; await writer.WriteLineAsync(FallbackAnswer(oversized.Kind, oversized.Headless)); }
                    return;
                }
                var input = JsonNode.Parse(line)!;
                if (observe || writer == null)
                {
                    var source = input["kind"]?.GetValue<string>();
                    if (source is not ("Hook" or "StatusLine")) return;
                    lock (_gate) { _telemetry.Apply(input["payload"]!, source == "StatusLine", true); LookAfterAgents(); }
                    Changed?.Invoke(); return;
                }
                var id = input["session_id"]?.GetValue<string>() ?? ""; var kind = input["hook_event_name"]?.GetValue<string>() ?? "";
                if (kind == "PermissionRequest") mustAnswer = kind;
                string cwd;
                lock (_gate)
                {
                    // A known own session decides the fallback even when Apply turns the event away below.
                    if (_telemetry.Sessions.TryGetValue(id, out var known) && known["owned"]?.GetValue<bool>() == true) headless = known["headless"]?.GetValue<bool>() == true;
                    var session = _telemetry.Apply(input, false, false);
                    // Where the command runs, which is not the session's project after a "cd".
                    cwd = ClaudeTelemetry.Folder(input);
                    headless = session["headless"]?.GetValue<bool>() == true;
                    if (!headless) Heard(id, session, kind, input);
                    LookAfterAgents();
                    // Only a session in a terminal can go on without this answer (a headless one has no dialog of its own).
                    if (kind == "PermissionRequest" && !headless) _asked.Add(asked = new(id, input));
                }
                Changed?.Invoke();
                var tool = input["tool_name"]?.GetValue<string>() ?? "";
                var approve = kind == "PermissionRequest" || (headless && kind == "PreToolUse" && !ReadOnlyTools.Contains(tool));
                if (!approve) { await writer.WriteLineAsync("{}"); if (kind == "SessionEnd") _broker.Invalidate(id); return; }
                mustAnswer = kind;
                // A multiple-choice question (AskUserQuestion) becomes a question card instead of an approval: "allow"
                // alone would let it run without any answer. One that cannot be shown completely gets the fallback.
                var toolInput = input["tool_input"];
                var asking = tool == QuestionTool;
                if (asking && Questions(toolInput) == null) { answered = 1; AskedInClaude(asked); await writer.WriteLineAsync(FallbackAnswer(kind, headless)); return; }
                if (kind == "PreToolUse") lock (_gate) if (_telemetry.Sessions.TryGetValue(id, out var waiting)) waiting["status"] = "waiting";
                Changed?.Invoke();
                var delivered = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                // The person's answer is written to the hook by the broker's reply itself: if the hook is gone, the
                // broker lists the request as unclear and the interface reports "Antwortübertragung fehlgeschlagen" instead
                // of a success.
                key = _broker.Add("Claude Code", id, id, cwd, "PermissionRequest", input, asking ? QuestionChoices(headless) : ["accept", "decline"], async response =>
                {
                    if (Interlocked.Exchange(ref answered, 1) == 1) throw new IOException("Claude wartet nicht mehr auf diese Anfrage.");
                    var allow = response["choice"]?.GetValue<string>() == "accept";
                    // Its tool reports back later: that event is not about another request with the same command.
                    if (allow && asked != null) lock (_gate) asked.Place = Place.Allowed;
                    try { await writer.WriteLineAsync(asking ? QuestionReply(kind, toolInput, response, headless) : ApprovalAnswer(kind, allow)); delivered.TrySetResult(true); }
                    finally { delivered.TrySetResult(false); }
                }, asking ? response => QuestionAccepts(toolInput, response) : null);
                // The hook script sends nothing more: a finished read means it closed the pipe (Claude cancelled the
                // request, the terminal was closed or the decision was made in the terminal).
                using var watch = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
                var closed = WaitForCloseAsync(reader, watch.Token);
                var timeout = Task.Delay(DecisionWindow, Time, watch.Token);
                var first = await (asked == null ? Task.WhenAny(delivered.Task, closed, timeout) : Task.WhenAny(delivered.Task, closed, timeout, asked.Retracted.Task));
                var here = false;
                if (first != delivered.Task && Interlocked.Exchange(ref answered, 1) == 0)
                {
                    if (first == timeout) AskedInClaude(asked);
                    _broker.InvalidateKey(key, unclear: _stop.IsCancellationRequested);
                    if (first != closed && !_stop.IsCancellationRequested)
                        try { await writer.WriteLineAsync(FallbackAnswer(kind, headless)); } catch (IOException) { /* the hook closed meanwhile: nobody waits for an answer */ }
                }
                else here = await delivered.Task;
                watch.Cancel();
                Settled(id, asked, here);
                Changed?.Invoke();
            }
            catch (OperationCanceledException) { /* EmberDeck is closing: the pipe closes with it */ }
            catch (ClaudeSessionRejectedException)
            {
                // Expected: a hook of a session EmberDeck does not own or that belongs to another project. Not an error.
                await AnswerFallbackAsync();
            }
            catch (Exception ex)
            {
                Log.Error("claude-hook", ex);
                await AnswerFallbackAsync();
            }
            finally { Release(asked, key); }
            async Task AnswerFallbackAsync()
            {
                if (writer == null || mustAnswer.Length == 0 || Interlocked.Exchange(ref answered, 1) == 1) return;
                try { await writer.WriteLineAsync(FallbackAnswer(mustAnswer, headless)); }
                catch (Exception again) when (again is IOException or ObjectDisposedException or InvalidOperationException) { Log.Error("claude-hook-deny", again); }
            }
        }
    }
    /// <summary>Completes when the other end closed the pipe (or on cancellation); never throws.</summary>
    private static async Task WaitForCloseAsync(StreamReader reader, CancellationToken cancel)
    {
        try { while (await reader.ReadLineAsync(cancel) != null) { } }
        catch (Exception ex) when (ex is IOException or ObjectDisposedException or OperationCanceledException or InvalidOperationException) { /* a broken or cancelled pipe counts as closed */ }
    }
    /// <summary>The person's decision for an approval hook. Claude Code shows the reason in its terminal and hands it to
    /// Claude, so this and the reasons below are in the interface's language, unlike the texts for the interface.</summary>
    internal static string ApprovalAnswer(string kind, bool allow)
    {
        var message = allow ? Loc.T("Einmalig in EmberDeck erlaubt.", "Allowed once in EmberDeck.") : Loc.T("In EmberDeck abgelehnt.", "Declined in EmberDeck.");
        return kind == "PreToolUse"
            ? JsonSerializer.Serialize(new { hookSpecificOutput = new { hookEventName = "PreToolUse", permissionDecision = allow ? "allow" : "deny", permissionDecisionReason = message } })
            : JsonSerializer.Serialize(new { hookSpecificOutput = new { hookEventName = "PermissionRequest", decision = new { behavior = allow ? "allow" : "deny", message } } });
    }
    /// <summary>The answer when nobody decided: "deny" for headless sessions, no decision ("{}") for terminal sessions,
    /// whose own permission dialog then decides.</summary>
    internal static string FallbackAnswer(string kind, bool headless) => headless ? DenyAnswer(kind) : "{}";
    /// <summary>The "deny" answer for an approval hook.</summary>
    internal static string DenyAnswer(string kind) => kind == "PreToolUse"
        ? JsonSerializer.Serialize(new { hookSpecificOutput = new { hookEventName = "PreToolUse", permissionDecision = "deny", permissionDecisionReason = NothingAllowed } })
        : JsonSerializer.Serialize(new { hookSpecificOutput = new { hookEventName = "PermissionRequest", decision = new { behavior = "deny", message = NothingAllowed } } });
    private static string NothingAllowed => Loc.T("EmberDeck konnte diese Anfrage nicht verarbeiten; nichts wurde erlaubt.", "EmberDeck could not handle this request; nothing was allowed.");
    /// <summary>An oversized line that is an approval (PermissionRequest, or PreToolUse of a headless session), found
    /// cheaply in its text without parsing it, with whether its session is headless (an unknown one is what its channel is
    /// for); null otherwise.</summary>
    private (string Kind, bool Headless)? OversizedApproval(string line, bool terminal)
    {
        var head = line.Length > 4096 ? line[..4096] + line[^4096..] : line;
        var kind = System.Text.RegularExpressions.Regex.Match(head, "\"hook_event_name\"\\s*:\\s*\"(PreToolUse|PermissionRequest)\"").Groups[1].Value;
        if (kind is not ("PermissionRequest" or "PreToolUse")) return null;
        var session = System.Text.RegularExpressions.Regex.Match(head, "\"session_id\"\\s*:\\s*\"([0-9a-fA-F-]{36})\"").Groups[1].Value;
        bool known, headless;
        lock (_gate) { known = _telemetry.Sessions.TryGetValue(session, out var s) && s["owned"]?.GetValue<bool>() == true; headless = known ? s!["headless"]?.GetValue<bool>() == true : !terminal; }
        if (kind == "PreToolUse" && !(known && headless)) return null;
        return (kind, headless);
    }
    public void Dispose()
    {
        _stop.Cancel();
        lock (_gate)
        {
            // Nobody would hear what comes of it; an installation goes on.
            _login?.Window.Close();
            foreach (var process in _runs.Values) try { process.Kill(true); } catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception) { /* already ended */ }
            // Nobody can say what becomes of the requests that are open now: the next start lists them for a while.
            foreach (var id in _telemetry.Sessions.Keys) { _broker.Invalidate(id, unclear: true); _broker.Invalidate(ExternalConnection(id), unclear: true); }
        }
    }
}
