using System.ComponentModel;
using System.Diagnostics;
using System.IO.Pipes;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Agents;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>"connection" of Claude Code on every path, its own sign-in window, and the conversations EmberDeck started. The
/// program is simulated: nothing starts, no window opens and nobody signs in.</summary>
public sealed class ClaudeConnectionTests : IDisposable
{
    private const string Help = "Options:\n  --effort <level>                      Effort level for the current session\n                                        (low, medium, high, xhigh, max)\n  --environment <environment_id>        Create a new cloud session (ccpool_...).\n";
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.ClaudeConnectionTests." + Guid.NewGuid().ToString("N"));
    private readonly SteppedTime _time = new();
    private readonly List<(ProcessStartInfo Start, TaskCompletionSource<int?> Ended)> _windows = [];
    private readonly List<string> _runs = [], _folders = [];
    private Func<Task<AgentProcesses.Result>>? _hanging;
    private volatile string? _program = @"C:\Example\claude.exe";
    private volatile string _help = Help;
    private Func<string> _status = () => """{"loggedIn":true,"authMethod":"claude.ai","email":"person@example.com","subscriptionType":"max"}""";
    private bool _driven, _elevated;
    private string? _winget = @"C:\Example\winget.exe";
    public ClaudeConnectionTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }

    private void SignedIn(bool yes) => _status = () => yes ? """{"loggedIn":true,"authMethod":"claude.ai"}""" : """{"loggedIn":false,"authMethod":"none"}""";
    private ClaudeAdapter Adapter(bool off = false) => new(new RequestBroker(_directory), new NotificationCenter(_directory), "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"), agentsOff: off, findExecutable: () => _program, system: new AgentSystem
    {
        Driven = () => _driven, Elevated = () => _elevated, Winget = () => _winget, Time = _time, AppLink = _ => null,
        Browse = _ => throw new InvalidOperationException("Claude Code opens its page itself."),
        Run = (start, _) =>
        {
            var arguments = string.Join(' ', start.ArgumentList);
            lock (_runs) { _runs.Add(arguments); _folders.Add(start.WorkingDirectory); }
            if (_hanging != null) return _hanging();
            Assert.True(start.CreateNoWindow);
            return Task.FromResult(new AgentProcesses.Result(0, arguments switch { "--version" => "2.1.337 (Claude Code)\n", "--help" => _help, "auth status" => _status(), _ => throw new InvalidOperationException(arguments) }, ""));
        },
        Open = start => { var ended = new TaskCompletionSource<int?>(TaskCreationOptions.RunContinuationsAsynchronously); _windows.Add((start, ended)); return new AgentWindow(ended.Task, () => ended.TrySetResult(-1)); },
    });
    private static JsonNode Connection(ClaudeAdapter adapter) => adapter.Snapshot()["connection"]!;
    private static string Setup(ClaudeAdapter adapter) => Connection(adapter)["setup"]!.GetValue<string>();
    private static string Status(ClaudeAdapter adapter) => adapter.Snapshot()["status"]!.GetValue<string>();
    private static string? Problem(ClaudeAdapter adapter) => Connection(adapter)["problem"]?.GetValue<string>();
    private static Task Until(ClaudeAdapter adapter, string setup) => Hang.Until(() => Setup(adapter) == setup, setup);

    [Fact]
    public async Task EveryStateHasItsWordAndWhatIsReadOnceIsKept()
    {
        _program = null;
        using var adapter = Adapter();
        Assert.Equal(("checking", "Nicht verbunden"), (Setup(adapter), Status(adapter)));
        Assert.Equal("missing", await adapter.CheckAsync());
        Assert.Equal("Nicht installiert", Status(adapter));
        _program = @"C:\Example\claude.exe"; SignedIn(false);
        Assert.Equal("signedOut", await adapter.CheckAsync());
        Assert.Equal("Nicht angemeldet", Status(adapter));
        SignedIn(true);
        Assert.Equal("ready", await adapter.CheckAsync());
        var snapshot = adapter.Snapshot();
        Assert.Contains(snapshot["status"]!.GetValue<string>(), new[] { "CLI angemeldet", "Lokale Hooks eingerichtet" }); // the hooks of this PC's own settings
        Assert.Equal("2.1.337", snapshot["connection"]!["version"]!.GetValue<string>());
        Assert.Equal(["low", "medium", "high", "xhigh", "max"], snapshot["efforts"]!.AsArray().Select(e => e!.GetValue<string>()));
        // Version and options are asked once per program file, the sign-in with every check.
        Assert.Equal((1, 1, 2), (_runs.Count(r => r == "--version"), _runs.Count(r => r == "--help"), _runs.Count(r => r == "auth status")));
        // Uninstalled: nothing of it is left.
        _program = null;
        Assert.Equal("missing", await adapter.CheckAsync());
        Assert.Null(Connection(adapter)["version"]); Assert.Empty(adapter.Snapshot()["efforts"]!.AsArray()); Assert.Null(adapter.Snapshot()["account"]);
    }

    [Theory]
    [InlineData("api_key")] [InlineData("oauth_token")] [InlineData("third_party")]
    public async Task EveryWayOfBeingSignedInCounts(string method)
    {
        _status = () => $$"""{"loggedIn":true,"authMethod":"{{method}}"}""";
        using var adapter = Adapter();
        Assert.Equal("ready", await adapter.CheckAsync());
    }

    [Fact]
    public async Task WhatDoesNotStartOrAnswerSaysWhy()
    {
        using var adapter = Adapter();
        foreach (var (status, problem) in new (Func<string>, string)[]
        {
            (() => throw new Win32Exception(193), "Claude Code startet nicht. Bitte Claude Code neu installieren oder aktualisieren."),
            (() => throw new Win32Exception(AppControl.PolicyViolation), AppControl.Message),
            (() => throw new TimeoutException(), "Claude Code antwortet nicht. Bitte noch einmal versuchen."),
            (() => "", "Claude Code startet nicht. Bitte Claude Code neu installieren oder aktualisieren."),
            (() => "Unknown command: auth", "Diese Version von Claude Code ist zu alt für EmberDeck. Bitte Claude Code aktualisieren."),
            (() => "[1]", "Diese Version von Claude Code ist zu alt für EmberDeck. Bitte Claude Code aktualisieren."),
        })
        {
            _status = status;
            Assert.Equal("failed", await adapter.CheckAsync());
            Assert.Equal(("Startet nicht", problem), (Status(adapter), Problem(adapter)));
        }
        // A field in another form is nobody signed in, not a crash.
        _status = () => """{"loggedIn":"yes","authMethod":3}""";
        Assert.Equal("signedOut", await adapter.CheckAsync());
        Assert.Null(Problem(adapter));
    }

    [Fact]
    public async Task WithoutAgentsAndInADrivenCopyNothingOfThisStarts()
    {
        using var off = Adapter(off: true);
        Assert.Equal("off", await off.CheckAsync());
        Assert.Equal("Nicht verbunden", Status(off));
        _driven = true;
        using var driven = Adapter();
        Assert.Equal("checking", await driven.CheckAsync());
        foreach (var adapter in new[] { off, driven })
        {
            Assert.False(Connection(adapter)["canInstall"]!.GetValue<bool>());
            Assert.Throws<InvalidOperationException>(() => adapter.Install());
            Assert.Throws<InvalidOperationException>(() => adapter.SignIn());
            Assert.Equal(true, adapter.CancelSignIn());
        }
        Assert.Empty(_windows); Assert.Empty(_runs);
    }

    /* ---------------- installing and signing in ---------------- */

    [Fact]
    public async Task TheInstallerIsWindowsOwnForExactlyThisPackage()
    {
        _program = null; _winget = null;
        using var adapter = Adapter();
        await adapter.CheckAsync();
        Assert.False(Connection(adapter)["canInstall"]!.GetValue<bool>());
        Assert.StartsWith("Auf diesem PC fehlt die Paketverwaltung", Assert.Throws<InvalidOperationException>(() => adapter.Install()).Message);
        _winget = @"C:\Example\winget.exe";
        adapter.Install();
        var (start, ended) = Assert.Single(_windows);
        Assert.Equal((_winget, false, false), (start.FileName, start.UseShellExecute, start.CreateNoWindow));
        Assert.Equal(["install", "--id", "Anthropic.ClaudeCode", "--exact", "--source", "winget", "--wait"], start.ArgumentList);
        Assert.Equal("installing", Setup(adapter));
        // Closed without installing.
        ended.SetResult(-1);
        await Until(adapter, "missing");
        Assert.Equal("Die Installation wurde nicht abgeschlossen.", Problem(adapter));
        adapter.Install();
        _program = @"C:\Example\claude.exe"; SignedIn(false);
        _windows[1].Ended.SetResult(0);
        await Until(adapter, "signedOut");
        Assert.Null(Problem(adapter));
    }

    [Fact]
    public async Task ClaudeCodeSignsInInItsOwnWindowAndTheResultIsSaidHere()
    {
        SignedIn(false);
        using var adapter = Adapter();
        await adapter.CheckAsync();
        Assert.Equal("window", JsonOptions.Node(adapter.SignIn())["way"]!.GetValue<string>());
        adapter.SignIn(); // a second click: the window is there already
        var (start, ended) = Assert.Single(_windows);
        Assert.Equal((_program, false, false), (start.FileName, start.UseShellExecute, start.CreateNoWindow));
        Assert.Equal(["auth", "login"], start.ArgumentList);
        // Everything that only asks or signs in runs in a folder of Windows: one with settings of its own could answer for it.
        Assert.Equal(Environment.SystemDirectory, start.WorkingDirectory);
        Assert.All(_folders, folder => Assert.Equal(Environment.SystemDirectory, folder));
        Assert.False(start.Environment.ContainsKey("CLAUDECODE"));
        Assert.Equal(("signingIn", "Anmeldung läuft"), (Setup(adapter), Status(adapter)));
        Assert.Equal("window", Connection(adapter)["login"]!["way"]!.GetValue<string>()); Assert.Null(Connection(adapter)["login"]!["code"]);
        Assert.Equal("signingIn", await adapter.CheckAsync());
        // Closed, or refused.
        ended.SetResult(1);
        await Until(adapter, "signedOut");
        Assert.Equal("Die Anmeldung bei Claude Code wurde nicht abgeschlossen.", Problem(adapter));
        adapter.SignIn();
        Assert.Null(Problem(adapter));
        SignedIn(true);
        _windows[1].Ended.SetResult(0);
        await Until(adapter, "ready");
        Assert.Null(Connection(adapter)["login"]); Assert.Null(Problem(adapter));
    }

    [Fact]
    public async Task ACancelledOrForgottenWindowIsClosed()
    {
        SignedIn(false);
        using var adapter = Adapter();
        await adapter.CheckAsync();
        adapter.SignIn();
        Assert.Equal(true, adapter.CancelSignIn());
        Assert.Equal("signedOut", Setup(adapter));
        Assert.Equal(-1, await _windows[0].Ended.Task.WaitAsync(Hang.Limit));
        await adapter.CheckAsync(); // after the check that follows the window
        Assert.Null(Problem(adapter));

        adapter.SignIn();
        await Hang.Until(() => _time.Running > 0, "the time limit");
        _time.Advance(AgentSystem.LoginLimit);
        Assert.Equal(-1, await _windows[1].Ended.Task.WaitAsync(Hang.Limit));
        await Until(adapter, "signedOut");
        Assert.Equal("Die Anmeldung hat zu lange gedauert und wurde beendet.", Problem(adapter));

        adapter.SignIn();
        adapter.Dispose(); // EmberDeck closes
        Assert.Equal(-1, await _windows[2].Ended.Task.WaitAsync(Hang.Limit));
    }

    [Fact]
    public async Task ClosingEndsExactlyThatProgramAndTellsItsEnd()
    {
        // A real program of Windows, without a window: the sign-in's browser would be such a child.
        var child = Path.Combine(_directory, "child.txt");
        var start = AgentWindow.Console(AppPaths.PowerShell, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
            $"$p = Start-Process -FilePath '{AppPaths.PowerShell}' -ArgumentList '-NoProfile','-Command','Start-Sleep 600' -WindowStyle Hidden -PassThru; Set-Content -LiteralPath '{child}' -Value $p.Id; Start-Sleep 600");
        start.CreateNoWindow = true;
        var window = AgentWindow.Start(start);
        await Hang.Until(() => File.Exists(child) && new FileInfo(child).Length > 0, "the child");
        await Hang.Until(() => { try { return int.TryParse(File.ReadAllText(child), out _); } catch (IOException) { return false; } }, "its number");
        using var left = Process.GetProcessById(int.Parse(File.ReadAllText(child)));
        try
        {
            Assert.False(window.Ended.IsCompleted);
            window.Close();
            Assert.NotNull(await window.Ended.WaitAsync(Hang.Limit));
            Assert.False(left.HasExited);
            window.Close(); // ended already: nothing happens
        }
        finally { AgentProcesses.Kill(left); }
        var quick = AgentWindow.Console(AppPaths.PowerShell, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", "exit 7");
        quick.CreateNoWindow = true;
        Assert.Equal(7, await AgentWindow.Start(quick).Ended.WaitAsync(Hang.Limit));
        Assert.Throws<Win32Exception>(() => { AgentWindow.Start(AgentWindow.Console(Path.Combine(_directory, "nothing.exe"))); });
    }

    [Fact]
    public async Task ACheckThatNeverEndsKeepsNeitherInstallerNorSignIn()
    {
        SignedIn(false);
        using var adapter = Adapter();
        await adapter.CheckAsync();
        var never = new TaskCompletionSource<AgentProcesses.Result>();
        _hanging = () => never.Task;
        adapter.Install();
        _windows[0].Ended.SetResult(0);
        await Task.Delay(100);
        Assert.Equal("installing", Setup(adapter)); // it is still being looked at
        await Hang.Until(() => { _time.Advance(TimeSpan.FromSeconds(10)); return Setup(adapter) != "installing"; }, "the way out");
        adapter.SignIn();
        _windows[1].Ended.SetResult(0);
        await Hang.Until(() => { _time.Advance(TimeSpan.FromSeconds(10)); return Setup(adapter) != "signingIn"; }, "the way out");
        never.SetResult(new(0, _status(), ""));
    }

    [Fact]
    public async Task WithAdministratorRightsNothingIsInstalledAndNobodySignedIn()
    {
        SignedIn(false); _elevated = true;
        using var adapter = Adapter();
        Assert.Equal("signedOut", await adapter.CheckAsync()); // looking is allowed
        const string said = "EmberDeck läuft mit Administratorrechten. Zum Installieren und Anmelden bitte EmberDeck normal starten.";
        Assert.Equal(said, Assert.Throws<InvalidOperationException>(() => adapter.Install()).Message);
        Assert.Equal(said, Assert.Throws<InvalidOperationException>(() => adapter.SignIn()).Message);
        Assert.Empty(_windows);
    }

    /* ---------------- tasks and conversations ---------------- */

    [Fact]
    public async Task AnEffortIsPassedOnOnlyWhenTheProgramKnowsIt()
    {
        Assert.Empty(ClaudeAdapter.Efforts("Options:\n  --model <model>  Model (low, high)\n"));
        Assert.Equal(["low", "high"], ClaudeAdapter.Efforts("  --effort <level>  Effort (low, high)"));
        _help = "Options:\n  --model <model>";
        using var adapter = Adapter();
        await adapter.CheckAsync();
        Assert.Empty(adapter.Snapshot()["efforts"]!.AsArray());
        Assert.Equal("Diesen Denkaufwand kennt das installierte Claude Code nicht.",
            Assert.Throws<InvalidOperationException>(() => adapter.Launch(JsonOptions.Node(new { cwd = _directory, prompt = "x", effort = "high" }))).Message);
        Assert.Empty(adapter.Snapshot()["sessions"]!.AsArray());
        var terminal = ClaudeAdapter.TerminalStart(@"C:\Example\claude.exe", _directory, "plugin", "id", "task", "opus", "high");
        Assert.Equal(["--model", "opus", "--effort", "high", "--plugin-dir", "plugin"], terminal.ArgumentList.Take(6));
        Assert.DoesNotContain("--effort", ClaudeAdapter.TerminalStart(@"C:\Example\claude.exe", _directory, "plugin", "id", "task").ArgumentList);
    }

    private static string[] Turns(object answer) => [.. JsonOptions.Node(answer)["turns"]!.AsArray().Select(t => t!["who"] + ":" + t["text"])];
    private static JsonNode Text(string text) => JsonOptions.Node(new { type = "assistant", message = new { content = new[] { new { type = "text", text } } } });
    private static JsonNode Result(bool failed = false) => JsonOptions.Node(new { type = "result", is_error = failed, result = "x", uuid = Guid.NewGuid().ToString() });

    [Fact]
    public void OutputIsTheCurrentTurnAndTheConversationHoldsTheFinishedOnes()
    {
        using var adapter = Adapter();
        var id = Guid.NewGuid().ToString();
        adapter.TrackOwnedSession(id, _directory, headless: true);
        JsonNode Session() => adapter.Snapshot()["sessions"]!.AsArray().Single()!;
        adapter.ApplyStream(id, Text("One moment."));
        adapter.ApplyStream(id, Text("Done."));
        Assert.Equal("One moment.\n\nDone.", Session()["output"]!.GetValue<string>());
        Assert.Empty(Turns(adapter.Session(id))); // still being written: that is "output"
        Assert.Throws<InvalidOperationException>(() => adapter.Remove(id));
        adapter.ApplyStream(id, Result());
        Assert.Equal(["agent:One moment.\n\nDone."], Turns(adapter.Session(id)));
        Assert.Equal(1, Session()["turnCount"]!.GetValue<int>());
        Assert.Null(Session()["turnStartedAt"]);
        adapter.Remove(id);
        Assert.Empty(adapter.Snapshot()["sessions"]!.AsArray());
        Assert.Throws<InvalidOperationException>(() => adapter.Session(id));
        adapter.Remove(id); // twice is no mistake
    }

    /// <summary>What a hook of a session EmberDeck started gets as its answer; null: none, the pipe was closed.</summary>
    private async Task<string?> Ask(string channel, string session, string kind, object more)
    {
        var input = JsonOptions.Node(more); input["session_id"] = session; input["cwd"] = _directory; input["hook_event_name"] = kind;
        await using var pipe = new NamedPipeClientStream(".", channel, PipeDirection.InOut, PipeOptions.Asynchronous);
        await pipe.ConnectAsync((int)Hang.Limit.TotalMilliseconds);
        await using var writer = new StreamWriter(pipe, new UTF8Encoding(false), 8192, true) { AutoFlush = true };
        using var reader = new StreamReader(pipe, new UTF8Encoding(false), false, 8192, true);
        await writer.WriteLineAsync(input.ToJsonString());
        return await reader.ReadLineAsync().WaitAsync(Hang.Limit);
    }

    [Fact]
    public async Task ATerminalWhoseTurnFailedStaysUntilItsWindowIsClosed()
    {
        using var adapter = Adapter();
        var id = Guid.NewGuid().ToString();
        adapter.TrackOwnedSession(id, _directory, headless: false);
        await Ask(adapter.TerminalPipe, id, "StopFailure", new { error = "overloaded" });
        Assert.Equal("error", adapter.Snapshot()["sessions"]![0]!["status"]!.GetValue<string>());
        Assert.Throws<InvalidOperationException>(() => adapter.Remove(id));
        adapter.TerminalEnded(id, Path.Combine(_directory, "none"), null);
        adapter.Remove(id);
        Assert.Empty(adapter.Snapshot()["sessions"]!.AsArray());
    }

    /// <summary>A terminal can go on as a session EmberDeck does not know: after "/clear" Claude gives it a new number, and one that
    /// was quiet for a day has left the list. Its own dialog then decides. A task without a window has none and is refused.</summary>
    [Fact]
    public async Task AnUnknownSessionInATerminalIsNeverRefusedSilently()
    {
        using var adapter = Adapter();
        var command = new { tool_name = "Bash", tool_input = new { command = "npm test" } };
        Assert.Equal("{}", await Ask(adapter.TerminalPipe, Guid.NewGuid().ToString(), "PermissionRequest", command));
        Assert.Equal("{}", await Ask(adapter.TerminalPipe, Guid.NewGuid().ToString(), "PermissionRequest", new { tool_name = "Write", tool_input = new { content = new string('x', 1_100_000) } }));
        Assert.Contains("\"deny\"", await Ask(adapter.ApprovalPipe, Guid.NewGuid().ToString(), "PermissionRequest", command));
        Assert.Contains("\"deny\"", await Ask(adapter.ApprovalPipe, Guid.NewGuid().ToString(), "PermissionRequest", new { tool_name = "Write", tool_input = new { content = new string('x', 1_100_000) } }));
        // Each kind of session is given its own channel.
        foreach (var (headless, own, other) in new[] { (true, adapter.ApprovalPipe, adapter.TerminalPipe), (false, adapter.TerminalPipe, adapter.ApprovalPipe) })
        {
            var plugin = adapter.CreatePlugin(Guid.NewGuid().ToString(), headless);
            var hooks = File.ReadAllText(Path.Combine(plugin, "hooks", "hooks.json"));
            Assert.Contains(own, hooks); Assert.DoesNotContain(other, hooks);
            Directory.Delete(plugin, true);
        }
    }

    [Fact]
    public async Task ATerminalSessionTellsItsConversationThroughItsHooks()
    {
        using var adapter = Adapter();
        var id = Guid.NewGuid().ToString();
        adapter.TrackOwnedSession(id, _directory, headless: false);
        async Task Hook(string kind, object more) => Assert.Equal("{}", await Ask(adapter.TerminalPipe, id, kind, more));
        await Hook("UserPromptSubmit", new { prompt = "First" });
        var session = adapter.Snapshot()["sessions"]!.AsArray().Single()!;
        Assert.NotNull(session["turnStartedAt"]);
        await Hook("Stop", new { last_assistant_message = "A" });
        // The status line tells the name EmberDeck gave the session: no title.
        adapter.ApplyStatusLineForTest(JsonOptions.Node(new { session_id = id, cwd = _directory, session_name = ClaudeAdapter.TerminalName }));
        await Hook("UserPromptSubmit", new { prompt = "Second" });
        Assert.Equal(["you:First", "agent:A", "you:Second"], Turns(adapter.Session(id)));
        session = adapter.Snapshot()["sessions"]!.AsArray().Single()!;
        Assert.Equal("Test", session["title"]!.GetValue<string>()); // the name of its first task (TrackOwnedSession)
        adapter.ApplyStatusLineForTest(JsonOptions.Node(new { session_id = id, cwd = _directory, session_name = "Renamed by hand" }));
        Assert.Equal("Renamed by hand", adapter.Snapshot()["sessions"]![0]!["title"]!.GetValue<string>());
        Assert.Equal((1, ""), (session["turnCount"]!.GetValue<int>(), session["output"]!.GetValue<string>()));
        await Hook("Stop", new { last_assistant_message = "B" });
        // Its window is still open: it is not finished.
        Assert.Throws<InvalidOperationException>(() => adapter.Remove(id));
        adapter.TerminalEnded(id, Path.Combine(_directory, "none"), null);
        adapter.Remove(id);
        Assert.Empty(adapter.Snapshot()["sessions"]!.AsArray());
    }

    [Fact]
    public async Task AResumedTaskKeepsItsNameAndItsConversation()
    {
        // A stand-in that ends at once instead of Claude Code: a small program of Windows that knows none of the options.
        _program = Path.Combine(Environment.SystemDirectory, "where.exe");
        using var adapter = Adapter();
        await adapter.CheckAsync();
        JsonNode Session() => adapter.Snapshot()["sessions"]!.AsArray().Single()!;
        async Task Over(int turns)
        {
            await Hang.Until(() => Session()["turnCount"]!.GetValue<int>() == turns && !adapter.HasActiveWork(), "the end of the run");
            // Its hooks are gone before the next task may begin: cleared away later they would take the approval of that one along.
            Assert.False(Directory.Exists(Path.Combine(AppPaths.Root, "claude-hooks", Session()["id"]!.GetValue<string>())));
        }
        var id = adapter.Launch(JsonOptions.Node(new { cwd = _directory, prompt = "Build the report", effort = "high" }));
        await Over(1);
        Assert.Equal(("error", "Build the report"), (Session()["status"]!.GetValue<string>(), Session()["title"]!.GetValue<string>())); // it ended without a result
        Assert.Equal(id, adapter.Launch(JsonOptions.Node(new { cwd = _directory, prompt = "go on", sessionId = id })));
        await Over(2);
        Assert.Equal("Build the report", Session()["title"]!.GetValue<string>());
        Assert.Equal(["you:Build the report", "you:go on"], Turns(adapter.Session(id)));
        adapter.Remove(id);
    }

    [Fact]
    public void AWatchedSessionAnswersItsLastAnswerOnly()
    {
        using var adapter = Adapter();
        void Event(object data) { var node = JsonOptions.Node(data); node["session_id"] = "watched"; node["cwd"] = _directory; adapter.ApplyObservedForTest(node); }
        Event(new { hook_event_name = "UserPromptSubmit", prompt = "Q" });
        Assert.Empty(Turns(adapter.Session("watched")));
        Event(new { hook_event_name = "Stop", last_assistant_message = "Last answer" });
        var answer = JsonOptions.Node(adapter.Session("watched"));
        Assert.Equal(["agent:Last answer"], Turns(adapter.Session("watched")));
        Assert.True(answer["more"]!.GetValue<bool>());
        Assert.NotNull(answer["turns"]![0]!["at"]!.GetValue<DateTimeOffset>().ToString());
        Assert.Throws<InvalidOperationException>(() => adapter.Remove("watched"));
        Assert.Throws<InvalidOperationException>(() => adapter.Session("unknown"));
    }

    [Fact]
    public void AConversationKeepsItsEndWithinTheLimits()
    {
        var long_ = new Conversation();
        for (var i = 0; i < 50; i++) long_.You("Q" + i, null);
        long_.You("   ", null); // nothing said
        Assert.True(long_.More);
        Assert.Equal((40, "you:Q10", "you:Q49"), (Turns(long_.Answer()).Length, Turns(long_.Answer())[0], Turns(long_.Answer())[^1]));
        var wide = new Conversation();
        wide.You("Question", null);
        wide.Agent("\ud83d\ude00" + new string('x', Conversation.MaxCharacters - 1), null);
        var kept = Assert.Single(JsonOptions.Node(wide.Answer())["turns"]!.AsArray())!["text"]!.GetValue<string>();
        Assert.Equal(new string('x', Conversation.MaxCharacters - 1), kept); // no half emoji at its beginning
        Assert.True(wide.More);
        var small = new Conversation(); small.You("a", null); small.Write("b"); small.Write("c"); small.Finish(DateTimeOffset.UnixEpoch);
        Assert.False(small.More);
        Assert.Equal(["you:a", "agent:b\n\nc"], Turns(small.Answer()));
    }

    /* ---------------- never on a phone or tablet ---------------- */

    [Fact]
    public async Task NothingOfThisReachesADevice()
    {
        var codex = new FakeCodex { AccountType = null };
        codex.Answers["account/login/start"] = _ => new { type = "chatgptDeviceCode", loginId = "login-1", verificationUrl = "https://auth.openai.com/codex/device", userCode = "ABCD-12345" };
        using var signingIn = new CodexAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), _directory, false, () => _program,
            new AgentSystem { Driven = () => false, Elevated = () => false, Winget = () => _winget, Time = _time, AppLink = _ => null, Browse = _ => { } }) { StartServer = codex.Start };
        await signingIn.LoginAsync("code");
        SignedIn(false);
        using var claude = Adapter();
        await claude.CheckAsync();
        claude.SignIn();
        var state = new JsonObject { ["codex"] = signingIn.Snapshot(), ["claude"] = claude.Snapshot() };
        Assert.Contains("ABCD-12345", state.ToJsonString());
        var everything = Enum.GetValues<RemoteScopes>().Aggregate((a, b) => a | b);
        foreach (var sent in new[] { RemoteProjection.Snapshot((JsonObject)state.DeepClone(), everything, new RemoteHandles(), "/m/CAP"), RemoteProjection.Patch((JsonObject)state.DeepClone(), everything, new RemoteHandles(), "/m/CAP") })
        {
            Assert.Equal("Anmeldung läuft", sent["codex"]!["status"]!.GetValue<string>()); // the one line it may show
            var text = sent.ToJsonString();
            foreach (var secret in new[] { "ABCD-12345", "connection", "setup", "login", "efforts", "2.1.337", "canInstall" }) Assert.DoesNotContain(secret, text, StringComparison.Ordinal);
        }
        // And no device can ask for any of it.
        var source = Repository.ReadMainWindow();
        foreach (var command in new[] { "agents.check", "agents.install", "agents.session", "agents.remove", "codex.login", "codex.login.open", "codex.login.cancel", "claude.login", "claude.login.cancel" })
        {
            Assert.Matches(new Regex(@"\{ """ + Regex.Escape(command) + @""", "), source);
            Assert.DoesNotContain(command, RemoteCommandTable.Names);
        }
    }
}
