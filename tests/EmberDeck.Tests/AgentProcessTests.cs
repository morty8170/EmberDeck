using System.Diagnostics;
using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The search for an agent's CLI. It moves the current folder, which belongs to the whole process: alone, so no program
/// another test starts meanwhile begins in (and holds) this test's folder.</summary>
[Collection("AppPaths")]
public sealed class AgentSearchTests
{
    [Fact]
    public void CliSearchSkipsRelativePathEntries()
    {
        var folder = Path.Combine(TestDataFolder.Root, "agent-search-" + Guid.NewGuid().ToString("N"));
        var bin = Directory.CreateDirectory(Path.Combine(folder, "bin")).FullName;
        File.WriteAllText(Path.Combine(bin, "tool.exe"), "");
        var previous = Environment.CurrentDirectory;
        try
        {
            // A relative entry would resolve against the current folder, which here holds a matching file.
            Environment.CurrentDirectory = bin;
            Assert.Null(AgentProcesses.Find([], "." + Path.PathSeparator + "bin" + Path.PathSeparator, "tool.exe"));
            Assert.Equal(Path.Combine(bin, "tool.exe"), AgentProcesses.Find([], " " + Path.PathSeparator + bin, "tool.exe"));
        }
        finally { Environment.CurrentDirectory = previous; }
    }
}

/// <summary>Agent checks only on demand, cached CLI search, time limits that end hanging processes, and the job object
/// that ends EmberDeck's own helper processes with EmberDeck.</summary>
public sealed class AgentProcessTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.AgentProcessTests." + Guid.NewGuid().ToString("N"));
    public AgentProcessTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }

    [Fact]
    public void AgentsAreOnlyCheckedWhileSomethingShowsThemOrAnOwnTaskRuns()
    {
        var now = DateTimeOffset.UtcNow;
        var lastMinute = now - TimeSpan.FromMinutes(5);
        // Until now the host started the Codex app server every 60 s regardless of what was on screen.
        Assert.False(AgentSchedule.ProbeDue(now, lastMinute, shown: false, ownWork: false));
        Assert.True(AgentSchedule.ProbeDue(now, lastMinute, shown: true, ownWork: false));
        Assert.True(AgentSchedule.ProbeDue(now, lastMinute, shown: false, ownWork: true));
        Assert.False(AgentSchedule.ProbeDue(now, now - TimeSpan.FromSeconds(30), shown: true, ownWork: true));
        Assert.True(new DemandService().Set(Holders.Panel, "agents", true));
    }

    [Fact]
    public void ClaudeSignInIsAskedRarelyUnlessForcedOrFailed()
    {
        var now = DateTimeOffset.UtcNow;
        Assert.False(ClaudeAdapter.AuthDue(now, now - TimeSpan.FromMinutes(1), lastFailed: false, force: false));
        Assert.True(ClaudeAdapter.AuthDue(now, now - TimeSpan.FromMinutes(1), lastFailed: true, force: false));
        Assert.True(ClaudeAdapter.AuthDue(now, now - TimeSpan.FromMinutes(1), lastFailed: false, force: true));
        Assert.True(ClaudeAdapter.AuthDue(now, now - ClaudeAdapter.AuthLifetime, lastFailed: false, force: false));
    }

    [Fact]
    public void TheCliSearchIsCached()
    {
        var searches = 0;
        var cache = new ExecutableCache(() => { searches++; return "found"; }, TimeSpan.FromMinutes(5));
        Assert.Equal("found", cache.Get()); cache.Get(); cache.Get();
        Assert.Equal(1, searches);
        cache.Get(renew: true);
        Assert.Equal(2, searches);
    }

    [Fact]
    public void CodexIsFoundInAnNpmInstallationWithoutStartingItsCmdShim()
    {
        var appData = Path.Combine(_directory, "roaming"); var local = Path.Combine(_directory, "local");
        var npm = Directory.CreateDirectory(Path.Combine(appData, "npm")).FullName;
        File.WriteAllText(Path.Combine(npm, "codex.cmd"), "@echo off");
        Assert.Null(CodexAdapter.FindExecutable(npm, local, appData));
        var target = System.Runtime.InteropServices.RuntimeInformation.OSArchitecture == System.Runtime.InteropServices.Architecture.Arm64 ? "aarch64-pc-windows-msvc" : "x86_64-pc-windows-msvc";
        var exe = Path.Combine(npm, "node_modules", "@openai", "codex", "node_modules", "@openai", "codex-win32-x64", "vendor", target, "codex", "codex.exe");
        Directory.CreateDirectory(Path.GetDirectoryName(exe)!); File.WriteAllText(exe, "");
        Assert.Equal(exe, CodexAdapter.FindExecutable(npm, local, appData));
    }

    [Fact]
    public async Task TimeLimitEndsAHangingProcess()
    {
        var pidFile = Path.Combine(_directory, "pid.txt");
        var start = new ProcessStartInfo(AppPaths.PowerShell) { CreateNoWindow = true };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", $"Set-Content -LiteralPath '{pidFile}' -Value $PID; Start-Sleep -Seconds 600" }) start.ArgumentList.Add(arg);
        // On a very busy PC PowerShell is stopped before it has written its number: then once more with a longer limit.
        foreach (var limit in new[] { 4, 30 })
        {
            var watch = Stopwatch.StartNew();
            await Assert.ThrowsAsync<TimeoutException>(() => AgentProcesses.RunAsync(start, TimeSpan.FromSeconds(limit)));
            // Real time is the subject (the process would sleep for ten minutes); the minute beside the limit is for a busy PC.
            Assert.True(watch.Elapsed < TimeSpan.FromSeconds(limit) + Hang.Limit);
            if (File.Exists(pidFile)) break;
        }
        // The hanging process is gone: until now the 15-s limit only stopped waiting and left it running.
        var pid = int.Parse(File.ReadAllText(pidFile).Trim());
        await Hang.Until(() => { try { using var left = Process.GetProcessById(pid); return left.HasExited; } catch (ArgumentException) { return true; } }, "the hanging process ends");
        var quick = new ProcessStartInfo(AppPaths.PowerShell) { CreateNoWindow = true };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", "'done'" }) quick.ArgumentList.Add(arg);
        var result = await AgentProcesses.RunAsync(quick, Hang.Limit);
        Assert.Equal(0, result.ExitCode); Assert.Equal("done", result.Output.Trim());
    }

    [Fact]
    public async Task JobObjectEndsAssignedProcessesWhenItCloses()
    {
        using var job = new ChildProcessJob();
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", "Start-Sleep -Seconds 600" }) start.ArgumentList.Add(arg);
        using var process = Process.Start(start)!;
        try
        {
            Assert.True(job.Assign(process));
            Assert.False(process.HasExited);
            // Closing the last handle is what Windows does when EmberDeck exits, also after a crash.
            job.Dispose();
            Assert.True(await Task.Run(() => process.WaitForExit(Hang.Limit)));
        }
        finally { AgentProcesses.Kill(process); }
    }

    [Fact]
    public void ObservedQuickTurnsDoNotNotifyButLongOnesAndEveryTurnSettingDo()
    {
        var notifications = new NotificationCenter(_directory);
        var telemetry = new ClaudeTelemetry(notifications);
        JsonNode Event(string kind) => JsonOptions.Node(new { session_id = "observed", cwd = _directory, hook_event_name = kind });
        telemetry.Apply(Event("SessionStart"), false, true);
        telemetry.Apply(Event("UserPromptSubmit"), false, true);
        telemetry.Apply(Event("Stop"), false, true);
        Assert.Empty(notifications.Read());
        telemetry.Apply(Event("UserPromptSubmit"), false, true);
        telemetry.Sessions["observed"]["turnStartedAt"] = DateTimeOffset.UtcNow - TimeSpan.FromMinutes(2);
        telemetry.Apply(Event("Stop"), false, true);
        Assert.Single(notifications.Read());
        telemetry.NotifyEveryTurn = true;
        telemetry.Apply(Event("UserPromptSubmit"), false, true);
        Assert.Empty(notifications.Read()); // the new round replaces the last one's notice
        telemetry.Apply(Event("Stop"), false, true);
        Assert.Single(notifications.Read());
        // A failure is always reported.
        telemetry.NotifyEveryTurn = false;
        telemetry.Apply(Event("UserPromptSubmit"), false, true);
        telemetry.Apply(Event("StopFailure"), false, true);
        Assert.Equal("Claude-Fehler", Assert.Single(notifications.Read()).Title);
    }
}
