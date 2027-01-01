using System.Collections.Concurrent;
using System.ComponentModel;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>A simulated Codex app server that answers by itself: accounts, sign-ins and conversations are invented, no program
/// starts and no page opens.</summary>
internal sealed class FakeCodex
{
    public sealed class Refused(string message, int code = -32600) : Exception(message) { public int Code => code; }

    public readonly ConcurrentQueue<(string Method, JsonNode? Params)> Calls = new();
    /// <summary>What it answers per request (a Task&lt;object&gt; later, others meanwhile); a <see cref="Refused"/> becomes an error, a
    /// request without an entry is unknown.</summary>
    public readonly ConcurrentDictionary<string, Func<JsonNode?, object>> Answers = new();
    public volatile string? AccountType = "chatgpt";
    public int Starts;
    /// <summary>EmberDeck ended it (or it ended by itself).</summary>
    public volatile bool Ended;
    private Channel<string>? _output;

    public FakeCodex()
    {
        Answers["initialize"] = _ => new { userAgent = "emberdeck/0.177.4 (Windows 10.0.1; x86_64) unknown (emberdeck; 0.1.0)" };
        Answers["account/read"] = _ => new { account = AccountType == null ? null : new { type = AccountType, email = "person@example.com" }, requiresOpenaiAuth = true };
        Answers["thread/list"] = _ => new { data = Array.Empty<object>() };
        Answers["account/rateLimits/read"] = _ => new { rateLimits = new { limitId = "codex", primary = new { usedPercent = 10, windowDurationMins = 300 } } };
        Answers["model/list"] = _ => new
        {
            data = new object[]
            {
                new { id = "a", model = "model-a", displayName = "A", isDefault = true, defaultReasoningEffort = "medium", supportedReasoningEfforts = new[] { new { reasoningEffort = "medium", description = "" }, new { reasoningEffort = "high", description = "" } } },
                new { id = "b", model = "model-b", displayName = "B", isDefault = false, defaultReasoningEffort = "low", supportedReasoningEfforts = new[] { new { reasoningEffort = "low", description = "" } } },
            },
        };
        Answers["thread/unsubscribe"] = _ => new { };
        Answers["account/login/cancel"] = _ => new { status = "canceled" };
    }
    public string[] Methods => [.. Calls.Select(call => call.Method)];
    public int Count(string method) => Calls.Count(call => call.Method == method);
    public JsonNode? Last(string method) => Calls.Last(call => call.Method == method).Params;

    public CodexServer Start(string executable)
    {
        Interlocked.Increment(ref Starts); Ended = false;
        var output = _output = Channel.CreateUnbounded<string>();
        return new CodexServer(new Lines(output.Reader), new Sink(line => Hear(output, line)), end: () => Close(output));
    }
    private void Hear(Channel<string> output, string line)
    {
        var message = JsonNode.Parse(line)!;
        if (message["method"]?.GetValue<string>() is not { } method) return;
        Calls.Enqueue((method, message["params"]?.DeepClone()));
        if (message["id"]?.DeepClone() is not { } id) return;
        void Answer(object answer) => output.Writer.TryWrite(JsonOptions.Node(answer).ToJsonString());
        try
        {
            var result = Answers.TryGetValue(method, out var known) ? known(message["params"]) : throw new Refused($"Invalid request: unknown variant `{method}`, expected one of …");
            if (result is Task<object> later) _ = later.ContinueWith(done => Answer(new { id, result = done.Result }), TaskScheduler.Default);
            else Answer(new { id, result });
        }
        catch (Refused refused) { Answer(new { id, error = new { code = refused.Code, message = refused.Message } }); }
    }
    private void Close(Channel<string> output) { Ended = true; output.Writer.TryComplete(); }
    /// <summary>A request of Codex to EmberDeck.</summary>
    public void Ask(int id, string method, object data) => _output!.Writer.TryWrite(JsonOptions.Node(new { id, method, @params = data }).ToJsonString());
    public void Send(string method, object data) => _output!.Writer.TryWrite(JsonOptions.Node(new { method, @params = data }).ToJsonString());
    /// <summary>The server ends by itself.</summary>
    public void Die() => Close(_output!);

    // In memory and without a waiting thread: a pipe holds one per server, and with many tests side by side the pool runs dry.
    private sealed class Lines(ChannelReader<string> lines) : TextReader
    {
        public override async ValueTask<string?> ReadLineAsync(CancellationToken cancel) =>
            await lines.WaitToReadAsync(cancel) && lines.TryRead(out var line) ? line : null;
    }
    private sealed class Sink(Action<string> heard) : TextWriter
    {
        public override Encoding Encoding => Encoding.UTF8;
        public override Task WriteLineAsync(string? value) { heard(value!); return Task.CompletedTask; }
        public override Task FlushAsync() => Task.CompletedTask;
    }
}

/// <summary>"connection" of Codex on every path, its sign-in, and its conversations.</summary>
public sealed class CodexConnectionTests : IDisposable
{
    private const string Page = "https://auth.openai.com/oauth/authorize?client_id=example&state=SECRET-STATE";
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.CodexConnectionTests." + Guid.NewGuid().ToString("N"));
    private readonly FakeCodex _codex = new();
    private readonly SteppedTime _time = new();
    private readonly ConcurrentQueue<string> _opened = new();
    private readonly List<(System.Diagnostics.ProcessStartInfo Start, TaskCompletionSource<int?> Ended)> _windows = [];
    private volatile string? _program = @"C:\Example\codex.exe";
    private bool _driven, _elevated;
    private Action<string>? _browser;
    public CodexConnectionTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }

    private AgentSystem Windows() => new()
    {
        Driven = () => _driven, Elevated = () => _elevated, Winget = () => @"C:\Example\winget.exe", Time = _time, AppLink = _ => null,
        Browse = page => { _browser?.Invoke(page); _opened.Enqueue(page); },
        Run = (_, _) => throw new InvalidOperationException("No program is started here."),
        Open = start => { var ended = new TaskCompletionSource<int?>(TaskCreationOptions.RunContinuationsAsynchronously); _windows.Add((start, ended)); return new AgentWindow(ended.Task, () => ended.TrySetResult(-1)); },
    };
    private CodexAdapter Adapter(bool off = false) => new(new RequestBroker(_directory), new NotificationCenter(_directory), _directory, off, () => _program, Windows()) { StartServer = _codex.Start };
    private static JsonNode Connection(CodexAdapter adapter) => adapter.Snapshot()["connection"]!;
    private static string Setup(CodexAdapter adapter) => Connection(adapter)["setup"]!.GetValue<string>();
    private static string? Problem(CodexAdapter adapter) => Connection(adapter)["problem"]?.GetValue<string>();
    private static Task Until(CodexAdapter adapter, string setup) => Hang.Until(() => Setup(adapter) == setup, setup);
    private void LoginAnswers(string page = Page, string id = "login-1") =>
        _codex.Answers["account/login/start"] = args => args!["type"]!.GetValue<string>() == "chatgpt"
            ? new { type = "chatgpt", loginId = id, authUrl = page } : new { type = "chatgptDeviceCode", loginId = id, verificationUrl = "https://auth.openai.com/codex/device", userCode = "ABCD-12345" };

    /* ---------------- how far it is set up ---------------- */

    [Fact]
    public async Task BeforeTheFirstCheckNothingIsClaimedAndWithoutTheProgramItIsMissing()
    {
        _program = null;
        using var adapter = Adapter();
        Assert.Equal(("checking", "Nicht verbunden"), (Setup(adapter), adapter.Status));
        Assert.Equal("missing", await adapter.CheckAsync(renew: true));
        var snapshot = adapter.Snapshot();
        Assert.Equal("Nicht installiert", snapshot["status"]!.GetValue<string>());
        Assert.False(snapshot["installed"]!.GetValue<bool>());
        Assert.True(snapshot["connection"]!["canInstall"]!.GetValue<bool>());
        Assert.Equal(0, _codex.Starts);
        // Whoever starts a task hears the reason, not "Datei oder Ordner wurde nicht gefunden".
        var refused = await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.StartAsync(JsonOptions.Node(new { cwd = _directory, prompt = "x" })));
        Assert.Equal(refused.Message, CommandErrors.Describe(refused, "codex.start"));
        // Installed meanwhile: the next check finds it.
        _program = @"C:\Example\codex.exe";
        Assert.Equal("ready", await adapter.CheckAsync(renew: true));
    }

    [Fact]
    public async Task ASignedInCodexIsReadyAlsoWhileItsServerIsPaused()
    {
        using var adapter = Adapter();
        Assert.Equal("ready", await adapter.CheckAsync(renew: true));
        var snapshot = adapter.Snapshot();
        Assert.Equal("Bereit (pausiert)", snapshot["status"]!.GetValue<string>());
        Assert.True(snapshot["installed"]!.GetValue<bool>());
        Assert.Equal("0.177.4", snapshot["connection"]!["version"]!.GetValue<string>());
        Assert.Null(snapshot["connection"]!["problem"]); Assert.Null(snapshot["connection"]!["login"]);
        Assert.Equal("high", snapshot["models"]![0]!["supportedReasoningEfforts"]![1]!["reasoningEffort"]!.GetValue<string>());
        Assert.Equal(10, snapshot["limits"]!["rateLimits"]!["primary"]!["usedPercent"]!.GetValue<int>());
    }

    [Theory]
    [InlineData(null, "signedOut", "Nicht angemeldet")]
    [InlineData("apiKey", "otherAccount", "Ohne ChatGPT-Anmeldung")]
    [InlineData("amazonBedrock", "otherAccount", "Ohne ChatGPT-Anmeldung")]
    public async Task WithoutAChatGptAccountNoLimitsAreAskedAndNoTaskStarts(string? type, string setup, string status)
    {
        _codex.AccountType = type;
        using var adapter = Adapter();
        Assert.Equal(setup, await adapter.CheckAsync(renew: true));
        Assert.Equal(status, adapter.Status);
        Assert.Equal(0, _codex.Count("account/rateLimits/read"));
        await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.StartAsync(JsonOptions.Node(new { cwd = _directory, prompt = "x" })));
        Assert.Equal(0, _codex.Count("thread/start"));
    }

    [Fact]
    public async Task WhatDoesNotStartOrAnswerSaysWhyAndTheNextCheckTriesAgain()
    {
        var error = new Win32Exception(2);
        using (var adapter = new CodexAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), _directory, false, () => _program, Windows()) { StartServer = path => error != null ? throw error : _codex.Start(path) })
        {
            Assert.Equal("failed", await adapter.CheckAsync(renew: true));
            Assert.Equal("Startet nicht", adapter.Status);
            Assert.Equal("Codex startet nicht. Bitte Codex neu installieren oder aktualisieren.", Problem(adapter));
            error = new Win32Exception(AppControl.PolicyViolation);
            await adapter.CheckAsync(renew: true);
            Assert.Equal(AppControl.Message, Problem(adapter));
            error = null;
            Assert.Equal("ready", await adapter.CheckAsync(renew: true));
            Assert.Null(Problem(adapter));
        }
        // Too old to know a request, or with an answer in another form: it says so instead of throwing.
        using var old = Adapter();
        foreach (var answer in new Func<JsonNode?, object>[] { _ => throw new FakeCodex.Refused("method not found", -32601), _ => throw new FakeCodex.Refused("Invalid request: unknown variant `account/read`"), _ => new { user = "x" }, _ => new[] { 1 } })
        {
            _codex.Answers["account/read"] = answer;
            Assert.Equal("failed", await old.CheckAsync(renew: true));
            Assert.Equal("Diese Codex-Version ist zu alt für EmberDeck. Bitte Codex aktualisieren.", Problem(old));
        }
    }

    [Fact]
    public async Task APartCodexDoesNotAnswerDoesNotMakeItUnusable()
    {
        foreach (var part in new[] { "thread/list", "account/rateLimits/read", "model/list" }) _codex.Answers[part] = _ => throw new FakeCodex.Refused("offline", -32603);
        using var adapter = Adapter();
        Assert.Equal("ready", await adapter.CheckAsync(renew: true));
    }

    [Fact]
    public async Task WithoutAgentsAndInADrivenCopyNothingOfThisStarts()
    {
        using var off = Adapter(off: true);
        Assert.Equal("off", await off.CheckAsync(renew: true, asked: true));
        Assert.Equal(("off", "Nicht verbunden", false), (Setup(off), off.Status, Connection(off)["canInstall"]!.GetValue<bool>()));
        _driven = true; LoginAnswers();
        using var driven = Adapter();
        Assert.Equal("checking", await driven.CheckAsync(renew: true, asked: true));
        Assert.False(Connection(driven)["canInstall"]!.GetValue<bool>());
        foreach (var adapter in new[] { off, driven })
        {
            Assert.Throws<InvalidOperationException>(() => adapter.Install());
            Assert.Throws<InvalidOperationException>(() => adapter.OpenLoginPage());
            await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.LoginAsync("browser"));
            adapter.ApplyThreadList(new JsonArray(new JsonObject { ["id"] = "saved" }));
            await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.SessionAsync("saved"));
        }
        Assert.Equal(0, _codex.Starts); Assert.Empty(_windows); Assert.Empty(_opened);
        // The test run itself is such a copy: the real Windows is never asked to install or sign in from here.
        Assert.True(new AgentSystem().Driven());
    }

    /* ---------------- installing ---------------- */

    [Fact]
    public async Task TheInstallerWindowIsOpenedOnceAndTheProgramSearchedWhenItCloses()
    {
        _program = null;
        using var adapter = Adapter();
        await adapter.CheckAsync(renew: true);
        Assert.True(JsonOptions.Node(adapter.Install())["started"]!.GetValue<bool>());
        adapter.Install();
        var (start, ended) = Assert.Single(_windows);
        Assert.Equal(@"C:\Example\winget.exe", start.FileName);
        Assert.Equal(["install", "--id", "OpenAI.Codex", "--exact", "--source", "winget", "--wait"], start.ArgumentList);
        Assert.False(start.UseShellExecute); Assert.False(start.CreateNoWindow);
        Assert.Equal(("installing", "Wird installiert"), (Setup(adapter), adapter.Status));
        // Closed without installing.
        ended.SetResult(-1);
        await Until(adapter, "missing");
        Assert.Equal("Die Installation wurde nicht abgeschlossen.", Problem(adapter));
        // Once more, this time it is there; winget's number does not matter.
        adapter.Install();
        Assert.Null(Problem(adapter));
        _program = @"C:\Example\codex.exe"; _codex.AccountType = null;
        _windows[1].Ended.SetResult(unchecked((int)0x8A15002B));
        await Until(adapter, "signedOut");
        Assert.Null(Problem(adapter));
    }

    /* ---------------- signing in ---------------- */

    private async Task<CodexAdapter> SignedOut()
    {
        _codex.AccountType = null; LoginAnswers();
        var adapter = Adapter();
        Assert.Equal("signedOut", await adapter.CheckAsync(renew: true));
        return adapter;
    }

    [Fact]
    public async Task ASignInInTheBrowserLastsUntilCodexSaysHowItEnded()
    {
        using var adapter = await SignedOut();
        var answer = JsonOptions.Node(await adapter.LoginAsync("browser"));
        Assert.Equal("browser", answer["way"]!.GetValue<string>()); Assert.Null(answer["code"]);
        Assert.Equal(Page, Assert.Single(_opened));
        Assert.Equal("""{"type":"chatgpt"}""", _codex.Last("account/login/start")!.ToJsonString());
        Assert.Equal(("signingIn", "Anmeldung läuft"), (Setup(adapter), adapter.Status));
        var login = Connection(adapter)["login"]!;
        Assert.Equal("browser", login["way"]!.GetValue<string>());
        Assert.Equal(_time.GetUtcNow(), login["since"]!.GetValue<DateTimeOffset>());
        // The address stays in the host.
        Assert.DoesNotContain("SECRET-STATE", adapter.Snapshot().ToJsonString());

        // The checks of the host and "Aktualisieren" leave it alone, and so does the idle pause.
        var starts = _codex.Starts;
        Assert.Equal("signingIn", await adapter.CheckAsync());
        Assert.Equal("signingIn", await adapter.CheckAsync(renew: true));
        _time.Advance(CodexAdapter.IdleAfterUse + TimeSpan.FromSeconds(1));
        Assert.Equal("signingIn", await adapter.CheckAsync(renew: true, asked: true));
        // A second click opens the page again and starts nothing new.
        await adapter.LoginAsync("browser");
        Assert.Equal(2, _opened.Count);
        adapter.OpenLoginPage();
        Assert.Equal([Page, Page, Page], _opened);
        Assert.Equal((starts, 1), (_codex.Starts, _codex.Count("account/login/start")));

        _codex.AccountType = "chatgpt";
        _codex.Send("account/login/completed", new { loginId = "login-1", success = true, error = (string?)null });
        await Until(adapter, "ready");
        Assert.Null(Connection(adapter)["login"]); Assert.Null(Problem(adapter));
        Assert.Equal("Verbunden", adapter.Status);
        Assert.NotNull(adapter.Snapshot()["models"]);
        // Then the server is paused like after every other use.
        await Hang.Until(() => { _time.Advance(CodexAdapter.IdleAfterUse); return adapter.Status == "Bereit (pausiert)"; }, "the pause");
        Assert.Throws<InvalidOperationException>(() => adapter.OpenLoginPage());
    }

    [Fact]
    public async Task ASignInThatEndsBeforeItsStartIsAnsweredIsNotWaitedFor()
    {
        using var adapter = await SignedOut();
        _codex.Answers["account/login/start"] = _ =>
        {
            _codex.AccountType = "chatgpt";
            _codex.Send("account/login/completed", new { loginId = "login-1", success = true, error = (string?)null });
            return new { type = "chatgpt", loginId = "login-1", authUrl = Page };
        };
        await adapter.LoginAsync("browser");
        await Until(adapter, "ready");
        Assert.Null(Connection(adapter)["login"]);
    }

    /// <summary>Older versions of Codex say that it worked, load the account and then say that it changed.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task AnAccountThatWasReadTooEarlyIsReadAgain(bool changes)
    {
        using var adapter = await SignedOut();
        await adapter.LoginAsync("browser");
        var reads = _codex.Count("account/read");
        _codex.Send("account/login/completed", new { loginId = "login-1", success = true, error = (string?)null });
        await Hang.Until(() => _codex.Count("account/read") > reads, "the account is read");
        await Task.Delay(100);
        Assert.Equal(("signingIn", (string?)null), (Setup(adapter), Problem(adapter))); // nobody says yet that it failed
        if (changes)
        {
            _codex.AccountType = "chatgpt";
            _codex.Send("account/updated", new { authMode = "chatgpt", planType = "plus" });
            await Until(adapter, "ready");
            Assert.Null(Problem(adapter));
            return;
        }
        // It never becomes one: that is said after a moment.
        await Hang.Until(() => { _time.Advance(TimeSpan.FromSeconds(1)); return Setup(adapter) == "signedOut"; }, "the end of the wait");
        Assert.Equal("Die Anmeldung wurde nicht abgeschlossen.", Problem(adapter));
    }

    [Fact]
    public async Task WhoIsSignedInAlreadyIsNotSignedInAgain()
    {
        using var adapter = await SignedOut();
        _codex.AccountType = "chatgpt"; // in a terminal, while EmberDeck's own server is paused
        Assert.Equal("browser", JsonOptions.Node(await adapter.LoginAsync("browser"))["way"]!.GetValue<string>());
        Assert.Equal("ready", Setup(adapter));
        Assert.Equal(0, _codex.Count("account/login/start")); Assert.Empty(_opened);
    }

    [Fact]
    public async Task ASignInIsOverOnceTheAccountIsReadAndAClickMeanwhileChangesNothing()
    {
        using var adapter = await SignedOut();
        await adapter.LoginAsync("browser");
        // The account takes its time: whoever clicks now gets the sign-in that is about to end.
        var account = new TaskCompletionSource<object>(TaskCreationOptions.RunContinuationsAsynchronously);
        var limits = new TaskCompletionSource<object>(TaskCreationOptions.RunContinuationsAsynchronously);
        _codex.Answers["account/read"] = _ => account.Task;
        _codex.Answers["account/rateLimits/read"] = _ => limits.Task;
        var reads = _codex.Count("account/read");
        _codex.Send("account/login/completed", new { loginId = "login-1", success = true, error = (string?)null });
        await Hang.Until(() => _codex.Count("account/read") > reads, "the account is asked");
        Assert.Equal("browser", JsonOptions.Node(await adapter.LoginAsync("code"))["way"]!.GetValue<string>());
        Assert.Equal(1, _codex.Count("account/login/start"));
        // Signed in: that is shown at once, not after the limits, for which Codex asks the network.
        var shown = 0; adapter.Changed += () => { if (Setup(adapter) == "ready") Interlocked.Increment(ref shown); };
        account.SetResult(new { account = new { type = "chatgpt" }, requiresOpenaiAuth = true });
        await Hang.Until(() => Volatile.Read(ref shown) > 0, "the news");
        Assert.Null(Connection(adapter)["login"]);
        // A task can start right away, although the models were not asked yet.
        _codex.Answers["thread/start"] = _ => new { thread = new { id = "t" } };
        _codex.Answers["turn/start"] = _ => new { turn = new { id = "turn-1" } };
        await adapter.StartAsync(JsonOptions.Node(new { cwd = _directory, prompt = "x" })).WaitAsync(Hang.Limit);
        limits.SetResult(new { });
    }

    [Fact]
    public async Task AServerThatIsGoneBeforeItsOutputEndsLeavesNothingBehind()
    {
        _codex.AccountType = null; LoginAnswers();
        var starts = 0; var gone = false;
        using var adapter = new CodexAdapter(new RequestBroker(_directory), new NotificationCenter(_directory), _directory, false, () => _program, Windows())
        { StartServer = path => { var server = _codex.Start(path); return starts++ == 0 ? new CodexServer(server.Output, server.Input, ended: () => gone) : server; } };
        await adapter.LoginAsync("browser");
        gone = true; // a child still holds its output
        Assert.Equal("signedOut", await adapter.CheckAsync(renew: true));
        Assert.Equal(2, starts);
        Assert.Null(Connection(adapter)["login"]);
        Assert.Equal("Codex wurde während der Anmeldung beendet.", Problem(adapter));
        _time.Advance(AgentSystem.LoginLimit); // nor its time limit
        Assert.Equal(0, _codex.Count("account/login/cancel"));
    }

    [Fact]
    public async Task WithAdministratorRightsNothingIsInstalledAndNobodySignedIn()
    {
        using var adapter = await SignedOut();
        _elevated = true;
        const string said = "EmberDeck läuft mit Administratorrechten. Zum Installieren und Anmelden bitte EmberDeck normal starten.";
        Assert.Equal(said, Assert.Throws<InvalidOperationException>(() => adapter.Install()).Message);
        Assert.Equal(said, (await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.LoginAsync("browser"))).Message);
        Assert.Empty(_windows); Assert.Empty(_opened); Assert.Equal(0, _codex.Count("account/login/start"));
        Assert.Equal("signedOut", await adapter.CheckAsync(renew: true, asked: true)); // looking is allowed
    }

    [Fact]
    public async Task ADoubleClickOpensThePageOnce()
    {
        using var adapter = await SignedOut();
        await Task.WhenAll(adapter.LoginAsync("browser"), adapter.LoginAsync("browser"));
        Assert.Single(_opened);
        Assert.Equal(1, _codex.Count("account/login/start"));
    }

    [Fact]
    public async Task TheOneTimeCodeIsForThePanelAndTheOtherWayTakesItsPlace()
    {
        using var adapter = await SignedOut();
        var answer = JsonOptions.Node(await adapter.LoginAsync("code"));
        Assert.Equal("ABCD-12345", answer["code"]!.GetValue<string>());
        Assert.Equal("ABCD-12345", Connection(adapter)["login"]!["code"]!.GetValue<string>());
        Assert.Equal("https://auth.openai.com/codex/device", Assert.Single(_opened));
        LoginAnswers(id: "login-2");
        await adapter.LoginAsync("browser");
        Assert.Equal("login-1", _codex.Last("account/login/cancel")!["loginId"]!.GetValue<string>());
        Assert.Equal("browser", Connection(adapter)["login"]!["way"]!.GetValue<string>());
        // What Codex says of the first one does not touch the second.
        _codex.Send("account/login/completed", new { loginId = "login-1", success = false, error = "Login was not completed" });
        await adapter.CheckAsync();
        Assert.Equal("signingIn", Setup(adapter));
        await Assert.ThrowsAsync<InvalidDataException>(() => adapter.LoginAsync("password"));
    }

    [Fact]
    public async Task CancellingLeadsBackToTheStateBefore()
    {
        using var adapter = await SignedOut();
        Assert.Equal(true, await adapter.CancelLoginAsync()); // nothing runs: nothing happens
        await adapter.LoginAsync("browser");
        Assert.Equal(true, await adapter.CancelLoginAsync());
        Assert.Equal("login-1", _codex.Last("account/login/cancel")!["loginId"]!.GetValue<string>());
        Assert.Equal("signedOut", Setup(adapter)); Assert.Null(Problem(adapter));
        // It worked at the very last moment.
        await adapter.LoginAsync("browser");
        _codex.AccountType = "chatgpt"; _codex.Answers["account/login/cancel"] = _ => new { status = "notFound" };
        await adapter.CancelLoginAsync();
        Assert.Equal("ready", Setup(adapter));
    }

    [Fact]
    public async Task ASignInEndsAfterItsTimeLimit()
    {
        using var adapter = await SignedOut();
        await adapter.LoginAsync("code");
        _time.Advance(AgentSystem.LoginLimit - TimeSpan.FromSeconds(1));
        Assert.Equal("signingIn", Setup(adapter));
        _time.Advance(TimeSpan.FromSeconds(1));
        await Until(adapter, "signedOut");
        Assert.Equal("Die Anmeldung hat zu lange gedauert und wurde beendet.", Problem(adapter));
        await Hang.Until(() => _codex.Count("account/login/cancel") == 1, "Codex hears of it");
        // A check of the host keeps the reason, a click on "try again" does not.
        await adapter.CheckAsync(); Assert.NotNull(Problem(adapter));
        await adapter.CheckAsync(renew: true, asked: true); Assert.Null(Problem(adapter));
    }

    [Theory]
    [InlineData("browser", "Login was not completed", "Die Anmeldung wurde nicht abgeschlossen.")]
    [InlineData("browser", "Login timed out", "Die Anmeldung hat zu lange gedauert und wurde beendet.")]
    [InlineData("code", "device auth failed with status 403 at https://auth.openai.com/x", "Die Anmeldung wurde nicht abgeschlossen. In den Sicherheitseinstellungen von ChatGPT muss die Anmeldung mit Gerätecode erlaubt sein.")]
    [InlineData("browser", null, "Die Anmeldung wurde nicht abgeschlossen.")]
    public async Task ARefusedSignInSaysSoInEmberDecksOwnWords(string way, string? error, string problem)
    {
        using var adapter = await SignedOut();
        await adapter.LoginAsync(way);
        _codex.Send("account/login/completed", new { loginId = "login-1", success = false, error });
        await Until(adapter, "signedOut");
        Assert.Equal(problem, Problem(adapter));
    }

    [Theory]
    [InlineData("browser", "failed to start login server: An attempt was made to access a socket (os error 10013)", "Windows gibt den Anschluss für die Anmeldung im Browser nicht frei. Bitte mit Code anmelden.")]
    [InlineData("browser", "ChatGPT login is disabled. Use API key login instead.", "Codex ist auf diesem PC so eingestellt, dass keine Anmeldung mit ChatGPT möglich ist.")]
    [InlineData("browser", "something at C:\\Users\\<user>", "Codex konnte die Anmeldung nicht starten. Bitte noch einmal versuchen.")]
    [InlineData("code", "failed to request device code", "Codex hat keinen Code bekommen. Bitte die Internetverbindung prüfen und in den Sicherheitseinstellungen von ChatGPT die Anmeldung mit Gerätecode erlauben, oder im Browser anmelden.")]
    [InlineData("code", "Invalid request: unknown variant `chatgptDeviceCode`", "Diese Codex-Version ist zu alt für EmberDeck. Bitte Codex aktualisieren.")]
    public async Task ASignInThatDoesNotStartIsExplained(string way, string error, string problem)
    {
        using var adapter = await SignedOut();
        _codex.Answers["account/login/start"] = _ => throw new FakeCodex.Refused(error);
        var refused = await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.LoginAsync(way));
        Assert.Equal(problem, CommandErrors.Describe(refused, "codex.login"));
        Assert.Equal(("signedOut", problem), (Setup(adapter), Problem(adapter)));
        Assert.Empty(_opened);
    }

    [Theory]
    [InlineData("http://auth.openai.com/oauth")]
    [InlineData("https://auth.openai.com.example.com/oauth")]
    [InlineData("https://auth.openai.com@example.com/oauth")]
    [InlineData("https://example.com/?next=auth.openai.com")]
    [InlineData("file:///C:/Windows/System32/calc.exe")]
    [InlineData("https://evil.com\uff0f.openai.com/")] // full-width slash, number sign and at sign: a browser may read them as such
    [InlineData("https://evil.com\uff03.openai.com/")]
    [InlineData("https://evil.com\uff20auth.openai.com/")]
    public async Task AForeignPageIsNeverOpened(string page)
    {
        using var adapter = await SignedOut();
        LoginAnswers(page);
        await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.LoginAsync("browser"));
        Assert.Empty(_opened);
        Assert.Equal(1, _codex.Count("account/login/cancel"));
        Assert.Equal(("signedOut", "Codex hat eine unbekannte Anmeldeseite genannt. Sie wurde nicht geöffnet."), (Setup(adapter), Problem(adapter)));
    }

    [Fact]
    public void OnlyOpenAIsOwnPagesCount()
    {
        foreach (var page in new[] { Page, "https://chatgpt.com/auth", "https://platform.openai.com/x", "https://a.chatgpt.com/", "https://AUTH.OpenAI.com/x" }) Assert.NotNull(SignInPage.Allowed(page));
        foreach (var page in new[] { null, "", "auth.openai.com", "https://openai.com/", "https://evilopenai.com/", "https://auth.openai.com:8443/", "https://:@auth.openai.com/", "https://127.0.0.1/", "javascript:alert(1)", "https://\u0430uth.openai.com/", "https://auth\u3002openai.com/", "https://auth.openai.com/\u202e", "https://evil.com%2f.openai.com/" }) Assert.Null(SignInPage.Allowed(page));
        // Nothing in it can end the browser's command line and begin another argument.
        Assert.Equal("https://auth.openai.com/a%22%20--b", SignInPage.Allowed("https://auth.openai.com/a\" --b"));
    }

    [Theory]
    [InlineData("""{"type":"chatgpt"}""")]
    [InlineData("""{"type":"chatgpt","loginId":7,"authUrl":[]}""")]
    [InlineData("""[]""")]
    public async Task AnAnswerInAnotherFormIsAnOldVersionNotACrash(string answer)
    {
        using var adapter = await SignedOut();
        _codex.Answers["account/login/start"] = _ => JsonNode.Parse(answer)!;
        await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.LoginAsync("browser"));
        Assert.Equal(("signedOut", "Diese Codex-Version ist zu alt für EmberDeck. Bitte Codex aktualisieren."), (Setup(adapter), Problem(adapter)));
    }

    [Fact]
    public async Task WithoutABrowserTheSignInWaitsForTheNextTry()
    {
        using var adapter = await SignedOut();
        _browser = _ => throw new Win32Exception(1155);
        await adapter.LoginAsync("browser");
        Assert.Equal(("signingIn", "Der Browser ließ sich nicht öffnen."), (Setup(adapter), Problem(adapter)));
        _browser = null;
        adapter.OpenLoginPage();
        Assert.Single(_opened); Assert.Null(Problem(adapter));
    }

    [Fact]
    public async Task ASignInEndsWithItsServerAndTheNextCheckRecovers()
    {
        using var adapter = await SignedOut();
        await adapter.LoginAsync("browser");
        _codex.Die();
        await Until(adapter, "failed");
        Assert.Equal("Codex wurde während der Anmeldung beendet.", Problem(adapter));
        Assert.Null(Connection(adapter)["login"]);
        Assert.Equal("signedOut", await adapter.CheckAsync(renew: true, asked: true));
        Assert.Null(Problem(adapter));
        _time.Advance(AgentSystem.LoginLimit); // its time limit is gone with it
        Assert.Equal("signedOut", Setup(adapter));
    }

    [Fact]
    public async Task SigningInOrOutElsewhereIsNoticed()
    {
        using var adapter = await SignedOut();
        await adapter.LoginAsync("browser");
        // Signed in, but the word about it never comes: the next check ends the wait.
        _codex.AccountType = "chatgpt";
        // (Its list takes its time: a paused server would hear nothing of what follows, only the next check would.)
        var list = new TaskCompletionSource<object>(TaskCreationOptions.RunContinuationsAsynchronously);
        _codex.Answers["thread/list"] = _ => list.Task;
        var check = adapter.CheckAsync();
        await Until(adapter, "ready");
        var reads = _codex.Count("account/read");
        _codex.Send("account/updated", new { authMode = "chatgpt", planType = "plus" }); // no news
        _codex.AccountType = null;
        _codex.Send("account/updated", new { authMode = (string?)null, planType = (string?)null });
        await Until(adapter, "signedOut");
        Assert.Equal(reads + 1, _codex.Count("account/read"));
        Assert.Null(adapter.Snapshot()["limits"]);
        list.SetResult(new { data = Array.Empty<object>() });
        Assert.Equal("signedOut", await check);
    }

    [Fact]
    public async Task NeitherLogNorReportNamesPageCodeOrAccount()
    {
        var lines = new ConcurrentQueue<string>();
        void Keep(string line) => lines.Enqueue(line);
        Log.Offered += Keep;
        try
        {
            using var adapter = await SignedOut();
            await adapter.LoginAsync("code");
            var report = DiagnosticReport.Build(new JsonObject { ["codex"] = adapter.Snapshot() }, null, [], new { }).ToJsonString();
            Assert.Contains("Anmeldung läuft", JsonNode.Parse(report)!["integrations"]!["codex"]!.GetValue<string>());
            _codex.Send("account/login/completed", new { loginId = "login-1", success = false, error = "refused for person@example.com with ABCD-12345" });
            await Until(adapter, "signedOut");
            _codex.Answers["account/login/start"] = _ => throw new FakeCodex.Refused("https://auth.openai.com/?state=SECRET-STATE");
            await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.LoginAsync("browser"));
            var crumbs = Services.Report.Breadcrumbs.Compact(300, DateTimeOffset.UtcNow);
            foreach (var secret in new[] { "ABCD-12345", "SECRET-STATE", "auth.openai.com", "person@example.com", "login-1" })
            {
                Assert.DoesNotContain(secret, report); Assert.DoesNotContain(secret, crumbs);
                Assert.DoesNotContain(lines, line => line.Contains(secret, StringComparison.Ordinal));
            }
        }
        finally { Log.Offered -= Keep; }
    }

    /* ---------------- tasks and conversations ---------------- */

    private async Task<(CodexAdapter Adapter, string Thread)> Started(object? extra = null)
    {
        var thread = Guid.NewGuid().ToString();
        _codex.Answers["thread/start"] = _ => new { thread = new { id = thread } };
        _codex.Answers["turn/start"] = _ => new { turn = new { id = "turn-" + _codex.Count("turn/start") } };
        _codex.Answers["thread/resume"] = _ => new { };
        var adapter = Adapter();
        var args = JsonOptions.Node(new { cwd = _directory, prompt = "First task" }).AsObject();
        foreach (var (key, value) in extra == null ? [] : JsonOptions.Node(extra).AsObject()) args[key] = value?.DeepClone();
        Assert.Equal(thread, await adapter.StartAsync(args));
        return (adapter, thread);
    }
    private static JsonNode Session(CodexAdapter adapter, string id) => adapter.Snapshot()["sessions"]!.AsArray().Single(s => s!["id"]!.GetValue<string>() == id)!;

    [Fact]
    public async Task TheEffortIsOneOfTheModelAndGoesBackToItsOwn()
    {
        var (adapter, thread) = await Started(new { effort = "high" });
        using var _ = adapter;
        Assert.Equal(("model-a", "high"), (_codex.Last("turn/start")!["model"]!.GetValue<string>(), _codex.Last("turn/start")!["effort"]!.GetValue<string>()));
        adapter.HandleEvent("turn/completed", JsonOptions.Node(new { threadId = thread, turn = new { id = "turn-1", status = "completed" } }));
        // Another model without that level: refused, nothing is sent.
        Task Next(object more) { var args = JsonOptions.Node(more).AsObject(); args["cwd"] = _directory; args["prompt"] = "Next"; args["sessionId"] = thread; return adapter.StartAsync(args); }
        await Assert.ThrowsAsync<InvalidOperationException>(() => Next(new { model = "model-b", effort = "high" }));
        Assert.Equal(1, _codex.Count("turn/start"));
        // Without one: the thread would keep "high", so the model's own is named; after that nothing has to be.
        await Next(new { });
        Assert.Equal("medium", _codex.Last("turn/start")!["effort"]!.GetValue<string>());
        adapter.HandleEvent("turn/completed", JsonOptions.Node(new { threadId = thread, turn = new { id = "turn-2", status = "completed" } }));
        await Next(new { model = "model-b" });
        Assert.Null(_codex.Last("turn/start")!["effort"]);
        Assert.Equal("model-b", _codex.Last("turn/start")!["model"]!.GetValue<string>());
    }

    [Fact]
    public async Task OutputIsTheCurrentTurnAndFinishedTurnsAreCounted()
    {
        var (adapter, thread) = await Started();
        using var _ = adapter;
        void Event(string method, object data) { var node = JsonOptions.Node(data); node["threadId"] = thread; adapter.HandleEvent(method, node); }
        Assert.Equal(0, Session(adapter, thread)["turnCount"]!.GetValue<int>());
        Assert.NotNull(Session(adapter, thread)["turnStartedAt"]!.GetValue<DateTimeOffset>().ToString());
        Event("item/agentMessage/delta", new { itemId = "m1", delta = "On " }); Event("item/agentMessage/delta", new { itemId = "m1", delta = "it." });
        Event("item/agentMessage/delta", new { itemId = "m2", delta = "Done." });
        Assert.Equal("On it.\n\nDone.", Session(adapter, thread)["output"]!.GetValue<string>());
        Event("turn/completed", new { turn = new { id = "turn-1", status = "completed" } });
        Assert.Equal(1, Session(adapter, thread)["turnCount"]!.GetValue<int>());
        Assert.Null(Session(adapter, thread)["turnStartedAt"]);
        Event("turn/started", new { turn = new { id = "turn-x" } });
        Event("item/agentMessage/delta", new { itemId = "m3", delta = "Second." });
        Assert.Equal("Second.", Session(adapter, thread)["output"]!.GetValue<string>());
        // Kept over a restart.
        Event("turn/completed", new { turn = new { id = "turn-x", status = "interrupted" } });
        using var next = Adapter();
        Assert.Equal(2, Session(next, thread)["turnCount"]!.GetValue<int>());
    }

    [Fact]
    public async Task AContinuedTaskKeepsItsNameAndACopyTakesTheSavedOne()
    {
        var notifications = new NotificationCenter(_directory);
        var made = 0; var own = Guid.NewGuid().ToString();
        _codex.Answers["thread/start"] = _ => new { thread = new { id = own } };
        _codex.Answers["thread/fork"] = _ => new { thread = new { id = "copy-" + ++made } };
        _codex.Answers["thread/resume"] = _ => new { };
        _codex.Answers["turn/start"] = _ => new { turn = new { id = "turn-" + _codex.Count("turn/start") } };
        _codex.Answers["thread/list"] = _ => new { data = new object[] { new { id = "named", name = "Tidy the invoices", preview = "please", cwd = _directory }, new { id = "asked", preview = "What does this do?" + new string('x', 400), cwd = _directory }, new { id = "blank", cwd = _directory } } };
        using var adapter = new CodexAdapter(new RequestBroker(_directory), notifications, _directory, false, () => _program, Windows()) { StartServer = _codex.Start };
        async Task<string> Ask(string prompt, string? id = null)
        {
            var thread = await adapter.StartAsync(JsonOptions.Node(new { cwd = _directory, prompt, sessionId = id }));
            adapter.HandleEvent("turn/completed", JsonOptions.Node(new { threadId = thread, turn = new { id = "turn-" + _codex.Count("turn/start"), status = "completed" } }));
            return thread;
        }
        string Title(string id) => Session(adapter, id)["title"]!.GetValue<string>();
        await Ask("Build the report");
        await Ask("go on", own);
        Assert.Equal("Build the report", Title(own));
        // The notice names the conversation as the list does.
        Assert.Equal(("Aufgabe beendet", "Build the report"), notifications.Read().Where(n => n.Id.StartsWith("codex:" + own + ":", StringComparison.Ordinal)).Select(n => (n.Title, n.Message)).Single());
        await adapter.CheckAsync();
        Assert.Equal("Tidy the invoices", Title(await Ask("and now the tax", "named")));
        Assert.Equal(200, Title(await Ask("shorter please", "asked")).Length);
        Assert.StartsWith("What does this do?", Title("copy-2"));
        // One without any name is called after what is asked, not after the words that stand in for a name.
        Assert.Equal("Explain it", Title(await Ask("Explain it", "blank")));
        // Kept over a restart.
        using var next = Adapter();
        Assert.Equal("Build the report", Session(next, own)["title"]!.GetValue<string>());
    }

    [Fact]
    public async Task ATaskCodexRefusesDoesNotCountAsWorking()
    {
        _codex.Answers["thread/start"] = _ => new { thread = new { id = "t" } };
        _codex.Answers["turn/start"] = _ => throw new FakeCodex.Refused("no");
        _codex.Answers["thread/archive"] = _ => new { };
        using var adapter = Adapter();
        await Assert.ThrowsAnyAsync<InvalidOperationException>(() => adapter.StartAsync(JsonOptions.Node(new { cwd = _directory, prompt = "x" })));
        Assert.Equal("error", Session(adapter, "t")["status"]!.GetValue<string>());
        Assert.False(adapter.HasActiveWork());
        await adapter.RemoveAsync("t");
        Assert.Empty(adapter.Snapshot()["sessions"]!.AsArray());
    }

    private static object User(string text) => new { type = "userMessage", id = "u", content = new object[] { new { type = "text", text }, new { type = "localImage", path = "x.png" } } };
    private static object Agent(string text, string? phase) => new { type = "agentMessage", id = "a", text, phase };
    private void ListsOneThread() => _codex.Answers["thread/list"] = _ => new { data = new[] { new { id = "saved", name = "Saved", cwd = _directory, updatedAt = 1_790_000_000 } } };

    [Fact]
    public async Task AConversationIsReadOldestFirstWithoutRemarksAndWithoutTheRunningAnswer()
    {
        ListsOneThread();
        _codex.Answers["thread/turns/list"] = _ => new
        {
            data = new object[] // newest first
            {
                new { id = "3", status = "inProgress", startedAt = 1_790_000_200, items = new[] { User("Third"), Agent("half an ans", null) } },
                new { id = "2", status = "completed", startedAt = 1_790_000_100, completedAt = 1_790_000_150, items = new[] { User("Second"), Agent("B", null) } },
                new { id = "1", status = "completed", startedAt = 1_790_000_000, completedAt = 1_790_000_050, items = new[] { User("First"), Agent("looking …", "commentary"), Agent("A", "final_answer") } },
            },
            nextCursor = (string?)null,
        };
        using var adapter = Adapter();
        await adapter.CheckAsync(renew: true);
        var saved = Session(adapter, "saved");
        Assert.Equal(DateTimeOffset.FromUnixTimeSeconds(1_790_000_000), saved["updatedAt"]!.GetValue<DateTimeOffset>()); // text the interface can read
        Assert.Null(saved["turnCount"]);
        var answer = JsonOptions.Node(await adapter.SessionAsync("saved"));
        Assert.Equal(["you:First", "agent:A", "you:Second", "agent:B", "you:Third"], answer["turns"]!.AsArray().Select(t => t!["who"] + ":" + t["text"]));
        Assert.Equal(DateTimeOffset.FromUnixTimeSeconds(1_790_000_050), answer["turns"]![1]!["at"]!.GetValue<DateTimeOffset>());
        Assert.False(answer["more"]!.GetValue<bool>());
        // The short view, never the whole thread with every command in it.
        var asked = _codex.Last("thread/turns/list")!;
        Assert.Equal(("saved", "summary", 40), (asked["threadId"]!.GetValue<string>(), asked["itemsView"]!.GetValue<string>(), asked["limit"]!.GetValue<int>()));
        Assert.Equal(0, _codex.Count("thread/read"));
        Assert.Equal(2, Session(adapter, "saved")["turnCount"]!.GetValue<int>());
        // Another one right after: the same server; then it is paused again.
        var starts = _codex.Starts;
        await adapter.SessionAsync("saved");
        Assert.Equal(starts, _codex.Starts);
        await Hang.Until(() => { _time.Advance(CodexAdapter.IdleAfterUse); return adapter.Status == "Bereit (pausiert)"; }, "the pause");
        await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.SessionAsync("unknown"));
    }

    [Fact]
    public async Task TheServerIsNotPausedWhileAConversationIsRead()
    {
        ListsOneThread();
        var answer = new TaskCompletionSource<object>(TaskCreationOptions.RunContinuationsAsynchronously);
        _codex.Answers["thread/turns/list"] = _ => answer.Task;
        using var adapter = Adapter();
        await adapter.CheckAsync(renew: true);
        var reading = adapter.SessionAsync("saved");
        await Hang.Until(() => _codex.Count("thread/turns/list") == 1, "the question");
        // The regular check of the host ends with the pause.
        await adapter.CheckAsync();
        Assert.False(_codex.Ended);
        answer.SetResult(new { data = Array.Empty<object>(), nextCursor = (string?)null });
        Assert.Empty(JsonOptions.Node(await reading)["turns"]!.AsArray());
    }

    [Fact]
    public async Task AnOlderCodexGivesTheWholeThreadAndLongConversationsAreCut()
    {
        ListsOneThread();
        _codex.Answers["thread/read"] = _ => new { thread = new { id = "saved", turns = Enumerable.Range(1, 30).Select(i => new { id = i.ToString(), status = "completed", items = new[] { User("Q" + i), Agent("A" + i, null) } }) } };
        using var adapter = Adapter();
        await adapter.CheckAsync(renew: true);
        var answer = JsonOptions.Node(await adapter.SessionAsync("saved"));
        Assert.True(answer["more"]!.GetValue<bool>());
        Assert.Equal((40, "Q11", "A30"), (answer["turns"]!.AsArray().Count, answer["turns"]![0]!["text"]!.GetValue<string>(), answer["turns"]![39]!["text"]!.GetValue<string>()));
        _codex.Answers["thread/read"] = _ => throw new FakeCodex.Refused("no rollout");
        Assert.Equal("Dieses Gespräch ist gerade nicht lesbar.", (await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.SessionAsync("saved"))).Message);
    }

    [Fact]
    public async Task ATaskThatJustBeganShowsItsQuestion()
    {
        var (adapter, thread) = await Started();
        using var _ = adapter;
        _codex.Answers["thread/read"] = _ => throw new FakeCodex.Refused("thread is not materialized yet");
        var answer = JsonOptions.Node(await adapter.SessionAsync(thread));
        Assert.Equal("First task", Assert.Single(answer["turns"]!.AsArray())!["text"]!.GetValue<string>());
        // Codex knows the thread but not yet the question; and with it, it stands there once.
        _codex.Answers["thread/turns/list"] = _ => new { data = Array.Empty<object>(), nextCursor = (string?)null };
        Assert.Single(JsonOptions.Node(await adapter.SessionAsync(thread))["turns"]!.AsArray());
        _codex.Answers["thread/turns/list"] = _ => new { data = new[] { new { id = "turn-1", status = "inProgress", items = new[] { User("First task") } } }, nextCursor = (string?)null };
        Assert.Single(JsonOptions.Node(await adapter.SessionAsync(thread))["turns"]!.AsArray());
    }

    [Fact]
    public async Task AFinishedTaskIsRemovedAlsoWhenCodexHasForgottenIt()
    {
        var (adapter, thread) = await Started();
        using var _ = adapter;
        await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.RemoveAsync(thread));
        adapter.HandleEvent("turn/completed", JsonOptions.Node(new { threadId = thread, turn = new { id = "turn-1", status = "completed" } }));
        _codex.Answers["thread/archive"] = _ => throw new FakeCodex.Refused("no rollout found for thread id");
        await adapter.RemoveAsync(thread);
        Assert.Equal(thread, _codex.Last("thread/archive")!["threadId"]!.GetValue<string>());
        Assert.Empty(adapter.Snapshot()["sessions"]!.AsArray());
        await Assert.ThrowsAsync<InvalidOperationException>(() => adapter.RemoveAsync(thread)); // not one of EmberDeck's
    }

    [Fact]
    public async Task AFollowUpThatComesWhileATaskIsRemovedStartsNothing()
    {
        var (adapter, thread) = await Started();
        using var _ = adapter;
        adapter.HandleEvent("turn/completed", JsonOptions.Node(new { threadId = thread, turn = new { id = "turn-1", status = "completed" } }));
        var archived = new TaskCompletionSource<object>(TaskCreationOptions.RunContinuationsAsynchronously);
        _codex.Answers["thread/archive"] = _ => archived.Task;
        var removing = adapter.RemoveAsync(thread);
        await Hang.Until(() => _codex.Count("thread/archive") == 1, "the archive");
        var followUp = adapter.StartAsync(JsonOptions.Node(new { cwd = _directory, prompt = "Next", sessionId = thread }));
        await Task.WhenAny(followUp, Task.Delay(300)); // long enough to start a turn, were it let through
        archived.SetResult(new { });
        await removing;
        Assert.Equal("Diese Sitzung gibt es nicht mehr.", (await Assert.ThrowsAsync<InvalidOperationException>(() => followUp)).Message);
        Assert.Equal(1, _codex.Count("turn/start"));
        Assert.Empty(adapter.Snapshot()["sessions"]!.AsArray());
        Assert.False(adapter.HasActiveWork());
        // The other way round: it works again, so it stays.
        (var second, thread) = await Started();
        using var __ = second;
        second.HandleEvent("turn/completed", JsonOptions.Node(new { threadId = thread, turn = new { id = "turn-1", status = "completed" } }));
        var begun = new TaskCompletionSource<object>(TaskCreationOptions.RunContinuationsAsynchronously);
        _codex.Answers["turn/start"] = _ => begun.Task;
        followUp = second.StartAsync(JsonOptions.Node(new { cwd = _directory, prompt = "Next", sessionId = thread }));
        await Hang.Until(() => _codex.Count("turn/start") == 3, "the follow-up");
        removing = second.RemoveAsync(thread);
        begun.SetResult(new { turn = new { id = "turn-2" } });
        await followUp;
        await Assert.ThrowsAsync<InvalidOperationException>(() => removing);
        Assert.Equal("running", Session(second, thread)["status"]!.GetValue<string>());
    }

    [Fact]
    public async Task ATurnNobodyListsAnyMoreDoesNotKeepTheServer()
    {
        var (adapter, thread) = await Started();
        using var _ = adapter;
        _codex.Answers["thread/archive"] = _ => new { };
        await adapter.ArchiveAsync(thread); // "codex.archive" does not ask whether it works
        Assert.False(adapter.HasActiveWork());
        // However it became unknown: its end counts.
        var open = (HashSet<string>)typeof(CodexAdapter).GetField("_openTurns", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!.GetValue(adapter)!;
        open.Add("forgotten");
        Assert.True(adapter.HasActiveWork());
        adapter.HandleEvent("turn/completed", JsonOptions.Node(new { threadId = "forgotten", turn = new { id = "t", status = "completed" } }));
        Assert.False(adapter.HasActiveWork());
    }

    /// <summary>A task whose agent (a thread of its own, which no list names) still works when the task's own turn is over.</summary>
    private async Task<(CodexAdapter Adapter, string Thread)> WithAnAgentAtWork()
    {
        var (adapter, thread) = await Started();
        adapter.HandleEvent("turn/started", JsonOptions.Node(new { threadId = "agent", turn = new { id = "a1" } }));
        adapter.HandleEvent("turn/completed", JsonOptions.Node(new { threadId = thread, turn = new { id = "turn-1", status = "completed" } }));
        Assert.Equal("completed", Session(adapter, thread)["status"]!.GetValue<string>());
        // The regular check of the host ends with the pause.
        await adapter.CheckAsync();
        Assert.False(_codex.Ended);
        Assert.True(adapter.HasActiveWork());
        return (adapter, thread);
    }

    [Theory]
    [InlineData("turn/completed", """{"threadId":"agent","turn":{"id":"a1","status":"completed"}}""")]
    [InlineData("thread/closed", """{"threadId":"agent"}""")]
    [InlineData("thread/status/changed", """{"threadId":"agent","status":{"type":"idle"}}""")]
    [InlineData("error", """{"threadId":"agent","turnId":"a1","willRetry":false,"error":{"message":"gone"}}""")]
    public async Task TheServerStaysWhileAnAgentOfATaskWorksAndPausesAfterIt(string end, string data)
    {
        var (adapter, _) = await WithAnAgentAtWork();
        using var __ = adapter;
        adapter.HandleEvent("thread/status/changed", JsonNode.Parse("""{"threadId":"agent","status":{"type":"active","activeFlags":[]}}""")!);
        adapter.HandleEvent("error", JsonNode.Parse("""{"threadId":"agent","willRetry":true,"error":{"message":"again"}}""")!);
        await adapter.CheckAsync();
        Assert.False(_codex.Ended);
        adapter.HandleEvent(end, JsonNode.Parse(data)!);
        await Hang.Until(() => _codex.Ended, "the pause");
        Assert.Equal("Bereit (pausiert)", adapter.Status);
        Assert.False(adapter.HasActiveWork());
    }

    [Fact]
    public async Task AnAgentThatIsNeverHeardOfAgainDoesNotKeepTheServerForGood()
    {
        var (adapter, _) = await WithAnAgentAtWork();
        using var __ = adapter;
        _time.Advance(CodexAdapter.AgentSilence - TimeSpan.FromSeconds(1));
        await adapter.CheckAsync();
        Assert.False(_codex.Ended);
        // Everything it tells is a sign of life.
        adapter.HandleEvent("item/started", JsonNode.Parse("""{"threadId":"agent","item":{"id":"i1","type":"commandExecution"}}""")!);
        _time.Advance(CodexAdapter.AgentSilence - TimeSpan.FromSeconds(1));
        await adapter.CheckAsync();
        Assert.False(_codex.Ended);
        _time.Advance(TimeSpan.FromSeconds(1));
        await adapter.CheckAsync();
        await Hang.Until(() => _codex.Ended, "the pause");
        Assert.False(adapter.HasActiveWork());
        // Only what begins a turn counts as one.
        adapter.HandleEvent("item/started", JsonNode.Parse("""{"threadId":"agent","item":{"id":"i2","type":"commandExecution"}}""")!);
        Assert.False(adapter.HasActiveWork());
    }

    [Fact]
    public async Task AServerThatEndsTakesItsAgentsAlong()
    {
        var (adapter, _) = await WithAnAgentAtWork();
        using var __ = adapter;
        _codex.Die();
        await Until(adapter, "failed");
        Assert.False(adapter.HasActiveWork());
    }

    [Fact]
    public async Task AServerWhoseMessagesAreNoLongerReadIsEnded()
    {
        var (adapter, thread) = await Started();
        using var _ = adapter;
        _codex.Send("item/completed", new { threadId = thread, text = new string('x', 8_100_000) });
        await Until(adapter, "failed");
        await Hang.Until(() => _codex.Ended, "its end");
        Assert.Equal("disconnected", Session(adapter, thread)["status"]!.GetValue<string>());
        Assert.Equal("ready", await adapter.CheckAsync(renew: true));
        Assert.Equal(2, _codex.Starts);
    }

    [Fact]
    public void TheServerStartsInAFolderOfWindows()
    {
        var start = CodexServer.Command(@"C:\Example\codex.exe");
        Assert.Equal(Environment.SystemDirectory, start.WorkingDirectory);
        Assert.Equal(["app-server", "--listen", "stdio://"], start.ArgumentList);
    }

    /// <summary>Codex speaks UTF-8. Without saying so, a program without a console reads and writes in the code page of Windows:
    /// "Prüfe" arrived as "PrÃ¼fe".</summary>
    [Fact]
    public void TheServerIsReadAndWrittenInUtf8()
    {
        var start = CodexServer.Command(@"C:\Example\codex.exe");
        Assert.All([start.StandardOutputEncoding, start.StandardErrorEncoding, start.StandardInputEncoding], encoding => Assert.Equal("utf-8", encoding?.WebName));
        Assert.Empty(start.StandardInputEncoding!.GetPreamble());
    }

    [Theory]
    [InlineData("completed")]
    [InlineData("failed")]
    public async Task ATurnThatEndsBeforeItsStartIsAnsweredIsOver(string end)
    {
        var thread = Guid.NewGuid().ToString();
        _codex.Answers["thread/start"] = _ => new { thread = new { id = thread } };
        _codex.Answers["thread/archive"] = _ => new { };
        _codex.Answers["turn/start"] = _ =>
        {
            _codex.Send("turn/started", new { threadId = thread, turn = new { id = "turn-1" } });
            _codex.Send("turn/completed", new { threadId = thread, turn = new { id = "turn-1", status = end } });
            return new { turn = new { id = "turn-1" } };
        };
        using var adapter = Adapter();
        await adapter.StartAsync(JsonOptions.Node(new { cwd = _directory, prompt = "x" }));
        Assert.Equal((end, false), (Session(adapter, thread)["status"]!.GetValue<string>(), adapter.HasActiveWork()));
        await adapter.RemoveAsync(thread);
    }

    [Fact]
    public async Task ATurnThatAsksBeforeItsStartIsAnsweredKeepsWaiting()
    {
        var thread = Guid.NewGuid().ToString();
        _codex.Answers["thread/start"] = _ => new { thread = new { id = thread } };
        _codex.Answers["turn/start"] = _ =>
        {
            _codex.Send("turn/started", new { threadId = thread, turn = new { id = "turn-1" } });
            _codex.Ask(7, "item/commandExecution/requestApproval", new { threadId = thread, itemId = "i1", command = "ls" });
            return new { turn = new { id = "turn-1" } };
        };
        using var adapter = Adapter();
        await adapter.StartAsync(JsonOptions.Node(new { cwd = _directory, prompt = "x" }));
        Assert.Equal(("waiting", true), (Session(adapter, thread)["status"]!.GetValue<string>(), adapter.HasActiveWork()));
        Assert.Equal("turn-1", Session(adapter, thread)["turnId"]!.GetValue<string>());
    }

    [Fact]
    public async Task AHardEndInTheMiddleOfATurnLeavesNoRunningClock()
    {
        var (adapter, thread) = await Started();
        using var _ = adapter;
        Assert.NotNull(Session(adapter, thread)["turnStartedAt"]);
        using var next = Adapter(); // only the file is left
        Assert.Equal("disconnected", Session(next, thread)["status"]!.GetValue<string>());
        Assert.Null(Session(next, thread)["turnStartedAt"]);
    }

    [Fact]
    public async Task AnAnswerLargerThanAMessageMayBeFailsAloneAndTheTaskGoesOn()
    {
        var (adapter, thread) = await Started();
        using var _ = adapter;
        _codex.Answers["thread/turns/list"] = _ => new { data = new string('x', 8_100_000) };
        await Assert.ThrowsAsync<InvalidDataException>(() => adapter.SessionAsync(thread));
        Assert.Equal("running", Session(adapter, thread)["status"]!.GetValue<string>());
        Assert.Equal("Verbunden", adapter.Status);
    }

    [Fact]
    public async Task ClosingEmberDeckEndsTheServerAndWithItTheSignIn()
    {
        var adapter = await SignedOut();
        await adapter.LoginAsync("browser");
        Assert.False(_codex.Ended);
        adapter.Dispose();
        Assert.True(_codex.Ended);
        Assert.Null(Connection(adapter)["login"]);
    }
}
