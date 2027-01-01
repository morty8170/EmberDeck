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
        var previous = Environment.CurrentDirectory;
        try
        {
            // A relative entry would resolve against the current folder, which here holds a matching file.
            Environment.CurrentDirectory = bin;
            File.WriteAllText(Path.Combine(bin, "codex.exe"), "");
            SearchPlaces Places(string path) => new(path, Path.Combine(folder, "local"), Path.Combine(folder, "roaming"), Path.Combine(folder, "home"));
            Assert.Null(AgentSearch.Codex(Places("." + Path.PathSeparator + "bin" + Path.PathSeparator)));
            Assert.Equal(Path.Combine(bin, "codex.exe"), AgentSearch.Codex(Places(" " + Path.PathSeparator + bin)));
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
        // Nobody signed in: somebody may do so in a terminal meanwhile.
        Assert.True(ClaudeAdapter.AuthDue(now, now - ClaudeAdapter.SignedOutLifetime, lastFailed: false, force: false, signedOut: true));
        Assert.False(ClaudeAdapter.AuthDue(now, now - TimeSpan.FromMinutes(1), lastFailed: false, force: false, signedOut: true));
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

    private SearchPlaces Places(params string[] path) => new(string.Join(Path.PathSeparator, path), Path.Combine(_directory, "local"), Path.Combine(_directory, "roaming"), Path.Combine(_directory, "home"));
    private string Put(params string[] parts)
    {
        var file = Path.Combine([_directory, .. parts]);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!); File.WriteAllText(file, "");
        return file;
    }

    /// <summary>npm puts only a "codex.cmd" on the search path; the program lies in the package: in "bin" since about 0.140 (then
    /// it showed as not installed), in "codex" before, and in vendor/ of the package itself in the oldest.</summary>
    [Theory]
    [InlineData("roaming/npm", "node_modules/@openai/codex-win32-x64/", "bin")]
    [InlineData("roaming/npm", "node_modules/@openai/codex-win32-arm64/", "codex")]
    [InlineData("roaming/npm", "", "codex")]
    [InlineData("tools/node", "node_modules/@openai/codex-win32-x64/", "bin")]
    public void CodexIsFoundInAnNpmInstallationWithoutStartingItsCmdShim(string prefix, string platform, string folder)
    {
        var npm = Path.GetDirectoryName(Put([.. prefix.Split('/'), "codex.cmd"]))!;
        Assert.Null(AgentSearch.Codex(Places(npm)));
        var exe = Put([.. (prefix + "/node_modules/@openai/codex/" + platform + "vendor/" + AgentSearch.CodexTarget + "/" + folder + "/codex.exe").Split('/')]);
        Assert.Equal(exe, AgentSearch.Codex(Places(npm)));
    }

    [Fact]
    public void ProgramsOfWindowsPackageManagerAreFoundWithAndWithoutItsLinks()
    {
        const string suffix = "_Microsoft.Winget.Source_8wekyb3d8bbwe";
        Assert.Null(AgentSearch.Codex(Places())); Assert.Null(AgentSearch.Claude(Places()));
        // Another package's file, and one for the other kind of processor.
        Put("local", "Microsoft", "WinGet", "Packages", "OpenAI.CodexOther" + suffix, "codex.exe");
        Put("local", "Microsoft", "WinGet", "Packages", "OpenAI.Codex" + suffix, "codex-other-pc-windows-msvc.exe");
        Assert.Null(AgentSearch.Codex(Places()));
        // Windows refused the link: the file keeps its own name.
        var codex = Put("local", "Microsoft", "WinGet", "Packages", "OpenAI.Codex" + suffix, "codex-" + AgentSearch.CodexTarget + ".exe");
        var claude = Put("local", "Microsoft", "WinGet", "Packages", "Anthropic.ClaudeCode" + suffix, "claude.exe");
        Assert.Equal((codex, claude), (AgentSearch.Codex(Places()), AgentSearch.Claude(Places())));
        var links = (Put("local", "Microsoft", "WinGet", "Links", "codex.exe"), Put("local", "Microsoft", "WinGet", "Links", "claude.exe"));
        Assert.Equal(links, (AgentSearch.Codex(Places()), AgentSearch.Claude(Places())));
    }

    [Fact]
    public void ClaudeIsFoundWhereItsOwnInstallersPutIt()
    {
        var shim = Path.GetDirectoryName(Put("tools", "node", "claude.cmd"))!;
        Assert.Null(AgentSearch.Claude(Places(shim)));
        var elsewhere = Put("tools", "node", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe");
        Assert.Equal(elsewhere, AgentSearch.Claude(Places(shim)));
        var script = Put("home", ".local", "bin", "claude.exe");
        Assert.Equal(script, AgentSearch.Claude(Places(shim)));
        var npm = Put("roaming", "npm", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe");
        Assert.Equal(npm, AgentSearch.Claude(Places(shim)));
        // Codex' own installer.
        var codex = Put("local", "Programs", "OpenAI", "Codex", "bin", "codex.exe");
        Assert.Equal(codex, AgentSearch.Codex(Places()));
    }

    [Fact]
    public async Task AnAppLinkCountsOnlyAfterItAnsweredLikeTheProgram()
    {
        var asked = new List<string>();
        AgentSystem System(string? link, Func<string> answer) => new() { AppLink = _ => link, Run = (start, _) => { asked.Add(start.FileName + " " + string.Join(' ', start.ArgumentList)); return Task.FromResult(new AgentProcesses.Result(0, answer(), "")); } };
        string Link(string name) => Path.Combine(_directory, name);
        Assert.False(await AgentSearch.ProveAsync(System(null, () => "codex-cli 0.177.4"), "codex.exe", "codex"));
        Assert.Empty(asked);
        Assert.True(await AgentSearch.ProveAsync(System(Link("good.exe"), () => "codex-cli 0.177.4"), "codex.exe", "codex"));
        Assert.Equal(Link("good.exe") + " --version", Assert.Single(asked));
        // Another program of that name, one that says nothing and one Windows does not start: never again in this run.
        foreach (var (name, answer) in new (string, Func<string>)[] { ("other.exe", () => "Something 1.2.3"), ("silent.exe", () => ""), ("denied.exe", () => throw new System.ComponentModel.Win32Exception(5)) })
        {
            asked.Clear();
            Assert.False(await AgentSearch.ProveAsync(System(Link(name), answer), "codex.exe", "codex"));
            Assert.False(await AgentSearch.ProveAsync(System(Link(name), () => "codex-cli 0.177.4"), "codex.exe", "codex"));
            Assert.Single(asked);
        }
        // Being slow once is no refusal, and whoever asks for it has a refused one asked again.
        asked.Clear();
        Assert.False(await AgentSearch.ProveAsync(System(Link("slow.exe"), () => throw new TimeoutException()), "codex.exe", "codex"));
        Assert.True(await AgentSearch.ProveAsync(System(Link("slow.exe"), () => "codex-cli 0.177.4"), "codex.exe", "codex"));
        Assert.True(await AgentSearch.ProveAsync(System(Link("denied.exe"), () => "codex-cli 0.177.4"), "codex.exe", "codex", again: true));
        Assert.Equal("0.177.4", AgentSearch.VersionOf("codex-cli 0.177.4\n", "codex"));
        Assert.Equal("1.0.0-alpha.2", AgentSearch.VersionOf("codex-cli 1.0.0-alpha.2", "codex"));
        Assert.Null(AgentSearch.VersionOf("codex", "codex"));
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
    public async Task AChildThatHoldsTheOutputDoesNotKeepTheAnswerBackAndEndsWithTheTimeLimit()
    {
        var pidFile = Path.Combine(_directory, "child.txt");
        // "start /b": the child inherits the output of a program that ends at once.
        var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"),
            $"/c start \"\" /b \"{AppPaths.PowerShell}\" -NoLogo -NoProfile -NonInteractive -Command \"Set-Content -LiteralPath '{pidFile}' -Value $PID; Start-Sleep -Seconds 600\" & echo done") { CreateNoWindow = true };
        // (Twice for a very busy PC, on which the child is ended before it has written its number.)
        foreach (var limit in new[] { 10, 40 })
        {
            var result = await AgentProcesses.RunAsync(start, TimeSpan.FromSeconds(limit)).WaitAsync(Hang.Limit);
            Assert.Equal((0, "done"), (result.ExitCode, result.Output.Trim()));
            if (await Task.Run(() => SpinWait.SpinUntil(() => File.Exists(pidFile), TimeSpan.FromSeconds(limit)))) break;
        }
        await Hang.Until(() => { try { return int.TryParse(File.ReadAllText(pidFile), out _); } catch (IOException) { return false; } }, "its number");
        var pid = int.Parse(File.ReadAllText(pidFile));
        await Hang.Until(() => { try { using var left = Process.GetProcessById(pid); return left.HasExited; } catch (ArgumentException) { return true; } }, "the child ends");
    }

    /// <summary>Codex, Claude Code, winget and EmberDeck's own script write UTF-8, whatever code page Windows has.</summary>
    [Fact]
    public async Task AnswersAreReadAsUtf8()
    {
        var file = Path.Combine(_directory, "answer.txt");
        await File.WriteAllTextAsync(file, "Prüfe größere Änderungen", new System.Text.UTF8Encoding(false));
        var type = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/c type answer.txt") { CreateNoWindow = true, WorkingDirectory = _directory };
        Assert.Equal("Prüfe größere Änderungen", (await AgentProcesses.RunAsync(type, Hang.Limit)).Output.Trim());
    }

    [Fact]
    public async Task ACheckRunsInAFolderOfWindowsUnlessItNamesOne()
    {
        // Where EmberDeck was started must not matter: a program can read settings of the folder it runs in.
        var where = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/c cd") { CreateNoWindow = true };
        Assert.Equal(Environment.SystemDirectory, (await AgentProcesses.RunAsync(where, Hang.Limit)).Output.Trim(), ignoreCase: true);
        where = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/c cd") { CreateNoWindow = true, WorkingDirectory = _directory };
        Assert.Equal(_directory, (await AgentProcesses.RunAsync(where, Hang.Limit)).Output.Trim(), ignoreCase: true);
        Assert.Equal(Environment.SystemDirectory, AgentSearch.Hidden("x.exe").WorkingDirectory);
        Assert.Equal(Environment.SystemDirectory, AgentWindow.Console("x.exe").WorkingDirectory);
    }

    [Fact]
    public void NetworkAndDevicePathsAreNoPlacesToSearch()
    {
        Assert.Equal([@"C:\Tools"], AgentProcesses.Entries(string.Join(Path.PathSeparator, @"\\server\share", @"\\?\C:\Tools", @"\\.\C:\Tools", "//server/share", @"\??\C:\Tools", @"C:\Tools", @"c:\tools")));
    }

    [Fact]
    public void OnlyWindowsOwnLinkCountsAsItsPackageManager()
    {
        var file = Path.Combine(_directory, "winget.exe");
        File.WriteAllText(file, "");
        Assert.Null(AgentSearch.Winget(file));
        Assert.Null(AgentSearch.Winget(Path.Combine(_directory, "nothing.exe")));
        // The real one, where this Windows has it.
        var real = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WindowsApps", "winget.exe");
        Assert.Equal(File.Exists(real) ? real : null, AgentSearch.Winget());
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
