using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class ClaudeTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.ClaudeTests." + Guid.NewGuid().ToString("N"));
    private NotificationCenter Notifications => new(_directory);
    private JsonNode Payload(string kind = "SessionStart", string id = "test-session") => JsonOptions.Node(new { session_id = id, cwd = _directory, hook_event_name = kind });
    public ClaudeTests() => Directory.CreateDirectory(_directory);

    [Theory]
    [InlineData(true, false, true, true, false)]
    [InlineData(true, false, true, false, false)]
    [InlineData(false, true, true, true, false)]
    [InlineData(false, false, false, false, false)]
    [InlineData(false, false, true, false, true)]
    [InlineData(false, false, false, true, true)]
    public void LimitProbeRequiresOptInOrManualRefreshOutsideTests(bool test, bool off, bool auto, bool force, bool expected)
        => Assert.Equal(expected, ClaudeAdapter.ProbeAllowed(test, off, auto, force));

    [Theory]
    [InlineData(new[] { "--data-dir=C:\\x" }, false)]
    [InlineData(new[] { "--data-dir=C:\\x", "--inspect-ui=9222" }, true)]
    [InlineData(new[] { "--inspect-ui" }, true)]
    [InlineData(new string[0], false)]
    public void OnlyACopyAProgramDrivesCountsAsAutomatic(string[] args, bool expected)
        => Assert.Equal(expected, AgentStart.InspectRequested(args));

    [Fact]
    public void AWindowThePlanDoesNotHaveIsNotShownAndAnExpiredOneKeepsItsPlaceWithoutItsValue()
    {
        var telemetry = new ClaudeTelemetry(Notifications);
        var resetsAt = DateTimeOffset.UtcNow.AddDays(3).ToUnixTimeSeconds();
        // A plan without the 5-hour limit: Claude names the week alone, also after an earlier report with both.
        Assert.True(telemetry.ApplyRateLimitEvent(JsonOptions.Node(new { unifiedWindows = new { five_hour = new { utilization = .35, resetsAt }, seven_day = new { utilization = .61, resetsAt } } })));
        Assert.True(telemetry.ApplyRateLimitEvent(JsonOptions.Node(new { rateLimitType = "seven_day", unifiedWindows = new { seven_day = new { utilization = .71, resetsAt } } })));
        var limits = telemetry.CurrentLimits()!["rateLimits"]!;
        Assert.Null(limits["primary"]);
        Assert.Equal(71, limits["secondary"]!["usedPercent"]!.GetValue<double>());
        // Its reset passes: known, but without the old value.
        telemetry.Limits!["rateLimits"]!["secondary"]!["resetsAt"] = DateTimeOffset.UtcNow.AddMinutes(-1).ToUnixTimeSeconds();
        var passed = telemetry.CurrentLimits()!["rateLimits"]!["secondary"]!;
        Assert.Null(passed["usedPercent"]);
        Assert.Equal(10080, passed["windowDurationMins"]!.GetValue<int>());
    }

    [Fact]
    public void StreamLimitsAcceptSeparateAndCombinedEventsWithoutInventingUsage()
    {
        var telemetry = new ClaudeTelemetry(Notifications);
        var resetsAt = DateTimeOffset.UtcNow.AddHours(2).ToUnixTimeSeconds();
        Assert.False(telemetry.ApplyRateLimitEvent(JsonOptions.Node(new { rateLimitType = "five_hour", resetsAt })));
        Assert.False(telemetry.ApplyRateLimitEvent(JsonOptions.Node(new { rateLimitType = "seven_day_opus", utilization = .19, resetsAt })));
        Assert.True(telemetry.ApplyRateLimitEvent(JsonOptions.Node(new { rateLimitType = "five_hour", utilization = .19, resetsAt })));
        Assert.True(telemetry.ApplyRateLimitEvent(JsonOptions.Node(new { rateLimitType = "seven_day", utilization = .52, resetsAt })));
        var limits = telemetry.CurrentLimits()!["rateLimits"]!;
        Assert.Equal(19, limits["primary"]!["usedPercent"]!.GetValue<double>());
        Assert.Equal(52, limits["secondary"]!["usedPercent"]!.GetValue<double>());
        Assert.True(telemetry.ApplyRateLimitEvent(JsonOptions.Node(new { unifiedWindows = new {
            five_hour = new { utilization = .35, resetsAt }, seven_day = new { utilization = .61, resetsAt } } })));
        Assert.Equal(35, telemetry.CurrentLimits()!["rateLimits"]!["primary"]!["usedPercent"]!.GetValue<double>());
    }

    [Fact]
    public void StatuslineMapsIndependentLimitsWithoutConfusingContextOrCost()
    {
        var telemetry = new ClaudeTelemetry(Notifications);
        var input = Payload();
        input["model"] = JsonNode.Parse("""{"id":"claude-opus-5-5"}""");
        input["context_window"] = JsonNode.Parse("""{"used_percentage":12.5,"context_window_size":200000,"total_input_tokens":999999}""");
        input["cost"] = JsonNode.Parse("""{"total_cost_usd":42}""");
        var reset = DateTimeOffset.UtcNow.AddHours(2).ToUnixTimeSeconds();
        input["rate_limits"] = JsonOptions.Node(new { five_hour = new { used_percentage = 29.5, resets_at = reset } });
        var session = telemetry.Apply(input, true, true);
        Assert.False(session["owned"]!.GetValue<bool>());
        Assert.Equal("idle", session["status"]!.GetValue<string>());
        Assert.Equal("claude-opus-5-5", session["model"]!.GetValue<string>());
        Assert.Equal(12.5, session["context"]!["usedPercent"]!.GetValue<double>());
        Assert.Null(session["tokenUsage"]);
        var limits = telemetry.CurrentLimits()!["rateLimits"]!;
        Assert.Equal(29.5, limits["primary"]!["usedPercent"]!.GetValue<double>());
        Assert.Equal(300, limits["primary"]!["windowDurationMins"]!.GetValue<int>());
        Assert.Equal(reset, limits["primary"]!["resetsAt"]!.GetValue<long>());
        Assert.Null(limits["secondary"]);
        Assert.NotNull(telemetry.LimitsAt);
    }
    [Fact]
    public void MissingMalformedAndExpiredLimitsNeverBecomeZeroOrInventedWindows()
    {
        var telemetry = new ClaudeTelemetry(Notifications);
        var input = Payload();
        input["rate_limits"] = JsonNode.Parse("""{"five_hour":{"used_percentage":100,"resets_at":1},"seven_day":{"used_percentage":"29","resets_at":9999999999}}""");
        telemetry.Apply(input, true, true);
        Assert.Null(telemetry.CurrentLimits()!["rateLimits"]!["primary"]);
        Assert.Null(telemetry.CurrentLimits()!["rateLimits"]!["secondary"]);
        input["rate_limits"] = JsonOptions.Node(new { seven_day = new { used_percentage = 100, resets_at = DateTimeOffset.UtcNow.AddDays(1).ToUnixTimeSeconds() } });
        telemetry.Apply(input, true, true);
        Assert.Equal(10080, telemetry.CurrentLimits()!["rateLimits"]!["secondary"]!["windowDurationMins"]!.GetValue<int>());
        // A session that has asked Claude nothing yet names no limits: what is known about the account stays, with its time.
        var known = telemetry.LimitsAt;
        input.AsObject().Remove("rate_limits");
        telemetry.Apply(input, true, true);
        Assert.Equal(100, telemetry.CurrentLimits()!["rateLimits"]!["secondary"]!["usedPercent"]!.GetValue<double>());
        Assert.Equal(known, telemetry.LimitsAt);
        // Named without the week: it is gone.
        input["rate_limits"] = JsonNode.Parse("{}");
        telemetry.Apply(input, true, true);
        Assert.Null(telemetry.CurrentLimits()!["rateLimits"]!["secondary"]);
    }
    [Fact]
    public void HooksTrackLifecycleAndDeduplicateNotificationsPerTurn()
    {
        var notifications = Notifications;
        // Every turn reported (setting); the default filter for quick turns is covered in AgentProcessTests.
        var telemetry = new ClaudeTelemetry(notifications) { NotifyEveryTurn = true };
        telemetry.Apply(Payload(), false, true);
        telemetry.Apply(Payload("UserPromptSubmit"), false, true);
        Assert.Equal("running", telemetry.Sessions["test-session"]["status"]!.GetValue<string>());
        telemetry.Apply(Payload("PermissionRequest"), false, true);
        var notification = Payload("Notification"); notification["notification_type"] = "permission_prompt"; notification["message"] = "Approve?";
        telemetry.Apply(notification, false, true);
        Assert.Single(notifications.Read());
        Assert.Equal("waiting", telemetry.Sessions["test-session"]["status"]!.GetValue<string>());
        var stop = Payload("Stop"); stop["last_assistant_message"] = "Done";
        telemetry.Apply(stop, false, true); telemetry.Apply(stop, false, true);
        notification["notification_type"] = "idle_prompt"; telemetry.Apply(notification, false, true);
        // The question is over with the turn; its end is reported once.
        Assert.Equal("Claude-Antwort beendet", Assert.Single(notifications.Read()).Title);
        Assert.Equal("Done", telemetry.Sessions["test-session"]["output"]!.GetValue<string>());
        // The next round takes the place of the last one.
        telemetry.Apply(Payload("UserPromptSubmit"), false, true);
        Assert.Empty(notifications.Read());
        telemetry.Apply(stop, false, true);
        Assert.Single(notifications.Read());
        telemetry.Apply(Payload("SessionEnd"), false, true);
        Assert.Equal("ended", telemetry.Sessions["test-session"]["status"]!.GetValue<string>());
    }
    [Fact]
    public void StatuslineDoesNotChangeTaskStateAndAccountWarningsDeduplicateAcrossSessions()
    {
        var notifications = Notifications;
        var telemetry = new ClaudeTelemetry(notifications);
        telemetry.Apply(Payload("UserPromptSubmit"), false, true);
        var input = Payload();
        input["rate_limits"] = JsonOptions.Node(new { five_hour = new { used_percentage = 100, resets_at = DateTimeOffset.UtcNow.AddHours(2).ToUnixTimeSeconds() } });
        telemetry.Apply(input, true, true);
        input["session_id"] = "other-session"; telemetry.Apply(input, true, true);
        Assert.Equal("running", telemetry.Sessions["test-session"]["status"]!.GetValue<string>());
        Assert.Single(notifications.Read());
        Assert.Equal("high", notifications.Read()[0].Priority);
    }
    [Fact]
    public void TelemetryCannotChangeProjectOrTakeOwnershipOfExternalSession()
    {
        var telemetry = new ClaudeTelemetry(Notifications);
        telemetry.Apply(Payload(), false, true);
        // Expected rejections have their own type, so the hook handler answers them without an error line in the log
        // (they were 91 % of all log lines).
        Assert.Throws<ClaudeSessionRejectedException>(() => telemetry.Apply(Payload("PermissionRequest"), false, false));
        var elsewhere = Payload("Stop");
        // Only a local folder, never a network or device path.
        foreach (var wrong in new[] { @"\\server\share", "//server/share", @"\\?\C:\Windows", @"\\.\C:\" })
        {
            elsewhere["cwd"] = wrong;
            Assert.Throws<ClaudeSessionRejectedException>(() => telemetry.Apply(elsewhere, false, true));
        }
        elsewhere["cwd"] = "relative";
        Assert.Throws<InvalidDataException>(() => telemetry.Apply(elsewhere, false, true));
        // A session nobody knows still needs an existing project.
        var stranger = Payload("Stop", "unknown"); stranger["cwd"] = Path.Combine(_directory, "missing");
        Assert.Throws<ClaudeSessionRejectedException>(() => telemetry.Apply(stranger, false, true));
        Assert.Throws<ClaudeSessionRejectedException>(() => telemetry.Apply(Payload("Stop", "unknown"), false, false));
        Assert.Throws<InvalidDataException>(() => telemetry.Apply(JsonOptions.Node(new { session_id = "", cwd = _directory }), false, true));
        Assert.Equal("idle", telemetry.Sessions["test-session"]["status"]!.GetValue<string>());
        // Claude reports the folder it works in, which changes with "cd": the session goes on in its own project.
        elsewhere["cwd"] = Path.GetTempPath();
        telemetry.Apply(elsewhere, false, true);
        Assert.Equal("completed", telemetry.Sessions["test-session"]["status"]!.GetValue<string>());
        Assert.Equal(_directory, telemetry.Sessions["test-session"]["cwd"]!.GetValue<string>());
    }
    [Fact]
    public void ManagedSessionIgnoresDuplicateObserverHooksAndRecordsFailures()
    {
        var telemetry = new ClaudeTelemetry(Notifications);
        telemetry.Sessions["test-session"] = JsonOptions.Node(new { id = "test-session", cwd = _directory, owned = true, status = "starting" });
        telemetry.Apply(Payload("UserPromptSubmit"), false, false);
        telemetry.Apply(Payload("UserPromptSubmit"), false, true);
        Assert.Equal(1, telemetry.Sessions["test-session"]["turnNumber"]!.GetValue<int>());
        var failure = Payload("StopFailure"); failure["error_details"] = "Provider unavailable";
        telemetry.Apply(failure, false, false);
        Assert.Equal("error", telemetry.Sessions["test-session"]["status"]!.GetValue<string>());
        Assert.Equal("Provider unavailable", telemetry.Sessions["test-session"]["error"]!.GetValue<string>());
    }
    [Fact]
    public async Task SetupPreservesExistingSettingsAndStatuslineAndRemovesOnlyOwnHooks()
    {
        var path = Path.Combine(_directory, "settings.json");
        const string original = """{"env":{"EXAMPLE":"preserve"},"permissions":{"defaultMode":"plan"},"disableAllHooks":true,"statusLine":{"type":"command","command":"echo existing","padding":2},"hooks":{"Stop":[{"matcher":"","hooks":[{"type":"command","command":"echo existing hook"}]}]}}""";
        File.WriteAllText(path, original);
        var result = JsonNode.Parse(await Configure(path))!;
        Assert.True(result["preservedStatusLine"]!.GetValue<bool>());
        Assert.Equal(original, File.ReadAllText(result["backupPath"]!.GetValue<string>()));
        var configured = JsonNode.Parse(File.ReadAllText(path))!;
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(original)!["statusLine"], configured["statusLine"]));
        Assert.True(configured["disableAllHooks"]!.GetValue<bool>());
        Assert.Equal(2, configured["hooks"]!["Stop"]!.AsArray().Count);
        var first = File.ReadAllText(path);
        await Configure(path); Assert.Equal(first, File.ReadAllText(path));
        await Configure(path, true);
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(original), JsonNode.Parse(File.ReadAllText(path))));
    }
    [Fact]
    public async Task SetupAddsOptionalStatuslineAndPreservesSubsequentUserChangesOnRemoval()
    {
        var path = Path.Combine(_directory, "settings.json");
        var result = JsonNode.Parse(await Configure(path))!;
        Assert.True(result["statusLineInstalled"]!.GetValue<bool>());
        var configured = JsonNode.Parse(File.ReadAllText(path))!;
        configured["statusLine"]!["command"] = "echo changed by user";
        File.WriteAllText(path, configured.ToJsonString());
        await Configure(path, true);
        var remaining = JsonNode.Parse(File.ReadAllText(path))!;
        Assert.Null(remaining["hooks"]);
        Assert.Equal("echo changed by user", remaining["statusLine"]!["command"]!.GetValue<string>());
    }
    [Fact]
    public async Task SetupKeepsOnlyItsThreeNewestBackupsAndLeavesOtherFilesAlone()
    {
        var path = Path.Combine(_directory, "settings.json");
        File.WriteAllText(path, "{\"env\":{\"EXAMPLE\":\"1\"}}");
        for (var i = 1; i <= 5; i++) File.WriteAllText(path + $".emberdeck-2020010{i}T000000000000{i}.bak", "{}");
        File.WriteAllText(path + ".user.bak", "{}");
        await Configure(path);
        await Configure(path, true);
        var backups = Directory.GetFiles(_directory, "settings.json.emberdeck-*.bak").Select(Path.GetFileName).Order().ToArray();
        Assert.Equal(3, backups.Length);
        // Two new backups (switched on, then off) plus the newest of the five older ones.
        Assert.Equal(["settings.json.emberdeck-20200105T0000000000005.bak"], backups.Where(name => name!.StartsWith("settings.json.emberdeck-2020", StringComparison.Ordinal)));
        Assert.True(File.Exists(path + ".user.bak"));
    }
    [Fact]
    public async Task SetupWritesPowerShellByFullPathAndMatchesTheHostsCommand()
    {
        var path = Path.Combine(_directory, "settings.json");
        await Configure(path);
        var configured = JsonNode.Parse(File.ReadAllText(path))!;
        var command = configured["hooks"]!["SessionStart"]![0]!["hooks"]![0]!["command"]!.GetValue<string>();
        var bridge = Path.Combine(Path.GetFullPath(Path.Combine(_directory, "bridge")), "Claude-Observe.ps1");
        Assert.StartsWith("\"" + AppPaths.PowerShell + "\" ", command);
        Assert.True(Path.IsPathFullyQualified(AppPaths.PowerShell) && File.Exists(AppPaths.PowerShell));
        Assert.Equal(ClaudeAdapter.ObserverCommand(bridge, "test-pipe", "Hook"), command);
        Assert.Equal(ClaudeAdapter.ObserverCommand(bridge, "test-pipe", "StatusLine"), configured["statusLine"]!["command"]!.GetValue<string>());
    }
    [Fact]
    public async Task UninstallerCanDisableWithoutKnowingThePipeName()
    {
        // The uninstaller calls Configure-Claude.ps1 -Disable without -PipeName; the script derives the host's name.
        var path = Path.Combine(_directory, "settings.json");
        var bridgeDirectory = Path.Combine(_directory, "bridge");
        await RunScript("Configure-Claude.ps1", ["-BridgeDirectory", bridgeDirectory, "-SettingsPath", path]);
        var bridge = Path.Combine(Path.GetFullPath(bridgeDirectory), "Claude-Observe.ps1");
        var configured = JsonNode.Parse(File.ReadAllText(path))!;
        // The script derives the pipe of the normal (installed) copy. The test run itself uses an isolated data folder
        // (TestDataFolder), whose pipe carries an extra suffix, so the expected name is built from the user SID alone.
        var installedPipe = "EmberDeck.Claude.Observe." + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes(System.Security.Principal.WindowsIdentity.GetCurrent().User!.Value)))[..24];
        Assert.Equal(ClaudeAdapter.ObserverCommand(bridge, installedPipe, "Hook"), configured["hooks"]!["SessionStart"]![0]!["hooks"]![0]!["command"]!.GetValue<string>());
        await RunScript("Configure-Claude.ps1", ["-BridgeDirectory", bridgeDirectory, "-SettingsPath", path, "-Disable"]);
        Assert.DoesNotContain("EncodedCommand", File.ReadAllText(path));
    }
    [Fact]
    public async Task SetupReplacesTheBarePowerShellCommandsOfOlderVersions()
    {
        var path = Path.Combine(_directory, "settings.json");
        var bridge = Path.Combine(Path.GetFullPath(Path.Combine(_directory, "bridge")), "Claude-Observe.ps1");
        var legacyHook = ClaudeAdapter.ObserverCommand(bridge, "test-pipe", "Hook", legacy: true);
        Assert.StartsWith("powershell.exe ", legacyHook);
        var old = new JsonObject
        {
            ["statusLine"] = new JsonObject { ["type"] = "command", ["command"] = ClaudeAdapter.ObserverCommand(bridge, "test-pipe", "StatusLine", legacy: true) },
            ["hooks"] = new JsonObject { ["Stop"] = new JsonArray(new JsonObject { ["hooks"] = new JsonArray(new JsonObject { ["type"] = "command", ["command"] = legacyHook }, new JsonObject { ["type"] = "command", ["command"] = "echo keep" }) }) },
        };
        File.WriteAllText(path, old.ToJsonString());
        await Configure(path);
        var text = File.ReadAllText(path);
        Assert.DoesNotContain(legacyHook, text);
        var configured = JsonNode.Parse(text)!;
        Assert.Equal(ClaudeAdapter.ObserverCommand(bridge, "test-pipe", "StatusLine"), configured["statusLine"]!["command"]!.GetValue<string>());
        Assert.Contains("echo keep", text);
        await Configure(path, true);
        var removed = JsonNode.Parse(File.ReadAllText(path))!;
        Assert.Null(removed["statusLine"]);
        Assert.DoesNotContain("powershell", File.ReadAllText(path), StringComparison.OrdinalIgnoreCase);
    }
    [Fact]
    public async Task HookScriptAcceptsAnswersOnlyThroughAPipeOfThisAccountAndDeniesWithoutOne()
    {
        var name = "EmberDeck.Tests.Hook." + Guid.NewGuid().ToString("N");
        using var server = new System.IO.Pipes.NamedPipeServerStream(name, System.IO.Pipes.PipeDirection.InOut, 1, System.IO.Pipes.PipeTransmissionMode.Byte, System.IO.Pipes.PipeOptions.Asynchronous | System.IO.Pipes.PipeOptions.CurrentUserOnly);
        var serve = Task.Run(async () =>
        {
            await server.WaitForConnectionAsync();
            using var reader = new StreamReader(server, new UTF8Encoding(false), false, 8192, true);
            var line = await reader.ReadLineAsync();
            await using var writer = new StreamWriter(server, new UTF8Encoding(false), 8192, true) { AutoFlush = true };
            await writer.WriteLineAsync(line!.Contains("PermissionRequest") ? "{\"answer\":\"from-emberdeck\"}" : "{}");
        });
        // The pipe belongs to this account, so the owner check passes and EmberDeck's answer is returned.
        Assert.Equal("{\"answer\":\"from-emberdeck\"}", (await RunScript("Claude-Hook.ps1", ["-PipeName", name], Payload("PermissionRequest").ToJsonString())).Trim());
        await serve;
        // Without EmberDeck there is never an approval.
        Assert.Contains("\"behavior\":\"deny\"", await RunScript("Claude-Hook.ps1", ["-PipeName", "missing-" + name], Payload("PermissionRequest").ToJsonString()));
    }
    [Fact]
    public async Task ObserverDeliversActualScriptPayloadOverPipeAndNeverOutputsApproval()
    {
        var pipe = "EmberDeck.Tests." + Guid.NewGuid().ToString("N");
        var notifications = Notifications;
        using var adapter = new ClaudeAdapter(new RequestBroker(_directory), notifications, pipe);
        var payload = Payload("PermissionRequest");
        Assert.Equal("", await RunScript("Claude-Observe.ps1", ["-PipeName", pipe], payload.ToJsonString()));
        for (var attempt = 0; attempt < 50 && adapter.Snapshot()["sessions"]!.AsArray().Count == 0; attempt++) await Task.Delay(20);
        var session = Assert.Single(adapter.Snapshot()["sessions"]!.AsArray());
        Assert.Equal("waiting", session!["status"]!.GetValue<string>());
        Assert.False(session["owned"]!.GetValue<bool>());
        Assert.Single(notifications.Read());
        Assert.Equal("", await RunScript("Claude-Observe.ps1", ["-PipeName", "missing-" + pipe], payload.ToJsonString()));
    }
    [ProcessPolicyFact]
    public async Task HookRunsUnderWindowsDefaultPolicyAndHeadlessHooksFailClosed()
    {
        var hook = Path.Combine(AppContext.BaseDirectory, "scripts", "Claude-Hook.ps1");
        var missing = "missing-" + Guid.NewGuid().ToString("N");
        var preToolUse = Payload("PreToolUse").ToJsonString();
        // Process-wide "Restricted" (Windows' default on client editions) blocks a plain -File call ... (no input: the
        // blocked PowerShell ends before it would read any, and writing into its closed pipe would fail the test itself,
        // as seen on the GitHub runner where PowerShell starts and stops faster)
        var (blockedExit, _) = await RunPowerShell(["-NoLogo", "-NoProfile", "-File", hook, "-PipeName", missing], null, restricted: true);
        Assert.NotEqual(0, blockedExit);
        // ... EmberDeck's hook arguments still run, and a headless session gets "deny" without EmberDeck.
        var (exit, output) = await RunPowerShell(ClaudeAdapter.HookArguments(hook, missing, failClosed: true), preToolUse, restricted: true);
        Assert.Equal(0, exit);
        Assert.Contains("\"permissionDecision\":\"deny\"", output);
        // Terminal sessions keep Claude's own permission dialog: no decision there.
        Assert.Equal("{}", (await RunPowerShell(ClaudeAdapter.HookArguments(hook, missing, failClosed: false), preToolUse, restricted: true)).Output.Trim());
        // An event the script cannot read is still recognised as PreToolUse and denied.
        Assert.Contains("\"permissionDecision\":\"deny\"", (await RunPowerShell(ClaudeAdapter.HookArguments(hook, missing, failClosed: true), "{\"hook_event_name\":\"PreToolUse\",", restricted: true)).Output);
        Assert.Contains("-ExecutionPolicy Bypass", ClaudeAdapter.HookCommand(hook, missing, true));
        Assert.EndsWith("-FailClosed", ClaudeAdapter.HookCommand(hook, missing, true));
        Assert.Contains("-ExecutionPolicy Bypass", ClaudeAdapter.ObserverCommand("C:\\bridge.ps1", "pipe", "Hook"));
    }
    [Fact]
    public async Task SetupReplacesTheCommandsWithoutExecutionPolicyOfVersionsUntil025()
    {
        var path = Path.Combine(_directory, "settings.json");
        var bridge = Path.Combine(Path.GetFullPath(Path.Combine(_directory, "bridge")), "Claude-Observe.ps1");
        var previous = ClaudeAdapter.ObserverCommand(bridge, "test-pipe", "Hook", ClaudeAdapter.CommandForm.NoPolicy);
        Assert.DoesNotContain("ExecutionPolicy", previous);
        File.WriteAllText(path, new JsonObject
        {
            ["statusLine"] = new JsonObject { ["type"] = "command", ["command"] = ClaudeAdapter.ObserverCommand(bridge, "test-pipe", "StatusLine", ClaudeAdapter.CommandForm.NoPolicy) },
            ["hooks"] = new JsonObject { ["Stop"] = new JsonArray(new JsonObject { ["hooks"] = new JsonArray(new JsonObject { ["type"] = "command", ["command"] = previous }) }) },
        }.ToJsonString());
        await Configure(path);
        var text = File.ReadAllText(path);
        Assert.DoesNotContain(previous, text);
        var configured = JsonNode.Parse(text)!;
        Assert.Equal(ClaudeAdapter.ObserverCommand(bridge, "test-pipe", "StatusLine"), configured["statusLine"]!["command"]!.GetValue<string>());
        Assert.Single(configured["hooks"]!["Stop"]!.AsArray());
        await Configure(path, true);
        Assert.DoesNotContain("powershell", File.ReadAllText(path), StringComparison.OrdinalIgnoreCase);
    }
    private static async Task<(int Exit, string Output)> RunPowerShell(string[] args, string? input, bool restricted)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in args) start.ArgumentList.Add(arg);
        // Process scope outranks the machine and user settings (only Group Policy is stronger, see ProcessPolicyFact).
        if (restricted) start.Environment["PSExecutionPolicyPreference"] = "Restricted";
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync(); var errors = process.StandardError.ReadToEndAsync();
        if (input != null) await process.StandardInput.WriteAsync(input);
        process.StandardInput.Close();
        await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(20));
        await errors;
        return (process.ExitCode, await output);
    }
    private Task<string> Configure(string path, bool disable = false) => RunScript("Configure-Claude.ps1", ["-BridgeDirectory", Path.Combine(_directory, "bridge"), "-PipeName", "test-pipe", "-SettingsPath", path, .. disable ? new[] { "-Disable" } : Array.Empty<string>()]);
    private static async Task<string> RunScript(string name, string[] args, string? input = null)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-File", Path.Combine(AppContext.BaseDirectory, "scripts", name) }.Concat(args)) start.ArgumentList.Add(arg);
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync(); var errors = process.StandardError.ReadToEndAsync();
        if (input != null) await process.StandardInput.WriteAsync(input);
        process.StandardInput.Close();
        await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(15));
        Assert.True(process.ExitCode == 0, await errors);
        return await output;
    }
    public void Dispose() => Directory.Delete(_directory, true);
}

/// <summary>Codex: an error Codex retries keeps the task running, and the idle pause never ends an open turn.</summary>
public sealed class CodexRetryTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.CodexTests." + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } }

    [Fact]
    public void RetriedErrorKeepsTheTurnRunningAndBlocksTheIdlePause()
    {
        Directory.CreateDirectory(_directory);
        var id = Guid.NewGuid().ToString();
        File.WriteAllText(Path.Combine(_directory, "codex-managed.json"), $$$"""[{"id":"{{{id}}}","title":"Task","cwd":"C:\\project","status":"completed"}]""");
        using var adapter = new CodexAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), _directory);
        string Status() => adapter.Snapshot()["sessions"]!.AsArray().Single()!["status"]!.GetValue<string>();
        Assert.False(adapter.HasActiveWork());
        adapter.HandleEvent("turn/started", JsonNode.Parse($$$"""{"threadId":"{{{id}}}","turn":{"id":"t1"}}""")!);
        adapter.HandleEvent("error", JsonNode.Parse($$$"""{"threadId":"{{{id}}}","turnId":"t1","willRetry":true,"error":{"message":"stream disconnected, retrying"}}""")!);
        Assert.Equal("running", Status());
        Assert.True(adapter.HasActiveWork());
        // Completed: nothing keeps the app server any more. An error without retry ends the turn.
        adapter.HandleEvent("turn/completed", JsonNode.Parse($$$"""{"threadId":"{{{id}}}","turn":{"id":"t1","status":"completed"}}""")!);
        Assert.False(adapter.HasActiveWork());
        adapter.HandleEvent("turn/started", JsonNode.Parse($$$"""{"threadId":"{{{id}}}","turn":{"id":"t2"}}""")!);
        adapter.HandleEvent("error", JsonNode.Parse($$$"""{"threadId":"{{{id}}}","turnId":"t2","willRetry":false,"error":{"message":"failed"}}""")!);
        Assert.Equal("error", Status());
        Assert.False(adapter.HasActiveWork());
    }
}
