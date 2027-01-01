using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>"--no-agents": automatic runs (showcase pictures, host smoke tests) never connect Codex or Claude with the
/// person's accounts. The adapters here get a CLI search that only counts: a missing switch would then fail with
/// another error instead of starting a real CLI.</summary>
[Collection("AppPaths")]
public sealed class AgentStartTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.AgentStartTests." + Guid.NewGuid().ToString("N"));
    private int _searches;
    private string? CountingSearch() { Interlocked.Increment(ref _searches); return null; }
    public AgentStartTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } }

    [Fact]
    public void Switch_is_read_like_the_other_start_arguments()
    {
        Assert.True(AgentStart.Requested(["--inspect-ui=9230", "--data-dir=" + _directory, "--no-agents"]));
        Assert.True(AgentStart.Requested(["--no-agents"]));
        Assert.False(AgentStart.Requested([]));
        Assert.False(AgentStart.Requested(["--data-dir=" + _directory]));
        Assert.False(AgentStart.Requested(["--no-agents=false"]));
        Assert.False(AgentStart.Requested(["--NO-AGENTS"]));
        Assert.False(AgentStart.Requested(["--data-dir=C:\\no-agents"]));
        // Nothing configured it: normal starts (and this test run) keep the agents.
        Assert.False(AgentStart.Off);
    }

    [Fact]
    public void Start_line_names_the_switch_and_no_path()
    {
        Assert.Matches(@"^\d+\.\d+\.\d+\S* (portable|own-folder|per-user|all-users|unknown) win\d+ no-agents$", App.StartLine(agentsOff: true));
        Assert.DoesNotContain("no-agents", App.StartLine(agentsOff: false));
        Assert.DoesNotContain(_directory, App.StartLine(agentsOff: true));
    }

    [Fact]
    public async Task Codex_starts_no_app_server_on_any_path()
    {
        using var codex = new CodexAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), _directory, agentsOff: true, CountingSearch);
        var refusal = AgentStart.Refusal().Message;
        // Start-up check, KI-Center, "Aktualisieren" and a new task all end here, before the CLI is even looked for.
        Assert.Equal(refusal, (await Assert.ThrowsAsync<InvalidOperationException>(codex.ConnectAsync)).Message);
        Assert.Equal(refusal, (await Assert.ThrowsAsync<InvalidOperationException>(codex.ProbeAsync)).Message);
        Assert.Equal(refusal, (await Assert.ThrowsAsync<InvalidOperationException>(() => codex.StartAsync(JsonOptions.Node(new { cwd = _directory, prompt = "x" })))).Message);
        Assert.Equal(0, _searches);
        Assert.Equal("Nicht verbunden", codex.Snapshot()["status"]!.GetValue<string>());
        Assert.Null(codex.Snapshot()["account"]);
    }

    [Fact]
    public async Task Claude_asks_no_sign_in_and_starts_nothing()
    {
        using var claude = new ClaudeAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"), agentsOff: true, findExecutable: CountingSearch);
        var changed = 0; claude.Changed += () => Interlocked.Increment(ref changed);
        // Start, KI-Center, "Aktualisieren": no "claude auth status", no limits request.
        await claude.RefreshAsync(force: true);
        Assert.False(await claude.ProbeLimitsAsync(force: true));
        var searchesBeforeCommands = _searches;
        var refusal = AgentStart.Refusal().Message;
        // A task (the invalid model would stop it before any process, should the switch ever be missing) and the
        // approval hook (would answer "Zuerst lokales Claude anbinden.") are refused first.
        Assert.Equal(refusal, Assert.Throws<InvalidOperationException>(() => claude.Launch(JsonOptions.Node(new { cwd = _directory, prompt = "x", model = "no model" }))).Message);
        Assert.Equal(refusal, (await Assert.ThrowsAsync<InvalidOperationException>(() => claude.ConfigureApprovalsAsync(true))).Message);
        Assert.Equal(searchesBeforeCommands, _searches);
        Assert.Equal(0, changed);
        var snapshot = claude.Snapshot();
        Assert.Equal("Nicht verbunden", snapshot["status"]!.GetValue<string>());
        Assert.Null(snapshot["auth"]);
        Assert.Null(snapshot["account"]);
    }

    [Fact]
    public void A_shortcut_learns_beforehand_that_no_task_can_start()
    {
        string Pipe() => "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N");
        using var claudeOff = new ClaudeAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), Pipe(), agentsOff: true, findExecutable: CountingSearch);
        using var codexOff = new CodexAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), _directory, agentsOff: true, CountingSearch);
        Assert.Equal(AgentStart.Refusal().Message, claudeOff.StartProblem());
        Assert.Equal(AgentStart.Refusal().Message, codexOff.StartProblem());
        using var claudeGone = new ClaudeAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), Pipe(), agentsOff: false, findExecutable: () => null);
        using var codexGone = new CodexAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), _directory, agentsOff: false, () => null);
        Assert.Equal("Claude Code ist nicht installiert.", claudeGone.StartProblem());
        Assert.Equal("Codex CLI ist nicht installiert oder nicht im PATH.", codexGone.StartProblem());
        // Only found, never started: the file does not exist.
        using var claude = new ClaudeAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), Pipe(), agentsOff: false, findExecutable: () => "claude-not-there.exe");
        using var codex = new CodexAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), _directory, agentsOff: false, () => "codex-not-there.exe");
        Assert.Null(claude.StartProblem());
        Assert.Null(codex.StartProblem());
    }

    [Fact]
    public void Adapters_without_the_switch_keep_working_as_before()
    {
        using var claude = new ClaudeAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"), agentsOff: false, findExecutable: CountingSearch);
        // Not asked yet: nothing is claimed.
        Assert.Equal("checking", claude.Snapshot()["connection"]!["setup"]!.GetValue<string>());
        // Not switched off, the task is checked as usual: without a CLI it is "not installed", not the refusal.
        Assert.Equal("Claude Code ist nicht installiert.", Assert.Throws<InvalidOperationException>(() => claude.Launch(JsonOptions.Node(new { cwd = _directory, prompt = "x" }))).Message);
    }

    [Fact]
    public void Host_takes_the_switch_at_start_up_and_never_probes_agents_with_it()
    {
        // Structural: the window needs a desktop session. App.OnStartup reads the switch right after the data folder
        // (before the self-test and the window), and every automatic agent check (start, update, demand, standby)
        // goes through ConnectAgentsAsync, which returns at once when it is set.
        var app = Repository.Read("src/EmberDeck/App.xaml.cs");
        var configure = app.IndexOf("AppPaths.Configure(", StringComparison.Ordinal);
        var agents = app.IndexOf("AgentStart.Configure(e.Args)", StringComparison.Ordinal);
        Assert.True(configure > 0 && agents > configure, "AgentStart is configured after the data folder");
        Assert.True(agents < app.IndexOf("--self-test", StringComparison.Ordinal) && agents < app.IndexOf("new MainWindow(", StringComparison.Ordinal));
        Assert.Contains("Log.Info(\"start\", StartLine())", app);
        var window = Repository.ReadMainWindow();
        Assert.Contains("if (AgentStart.Off || _agentProbe || _closed) return;", window);
        // The adapters are built with their default, which is AgentStart.Off.
        Assert.Contains("_codex = new(_requests, _notifications); _claude = new(_requests, _notifications);", window);
    }

    [Fact]
    public void Showcase_starts_its_host_without_agents()
    {
        var script = Repository.Read("scripts/showcase/Update-Showcase.ps1");
        var start = script.Split('\n').Single(line => line.Contains("Start-Process -FilePath $hostPath", StringComparison.Ordinal));
        Assert.Contains("'--no-agents'", start);
        Assert.Contains("--data-dir=$data", start);
    }
}
