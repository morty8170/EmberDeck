using System.ComponentModel;
using System.Text.RegularExpressions;
using EmberDeck.Services;

namespace EmberDeck.Agents;

// How far Claude Code is set up ("connection"): installing it, its own sign-in in its own window, and saying what went wrong.
// EmberDeck starts only the unmodified program ("claude auth login"); it never sees a password, code or token.
public sealed partial class ClaudeAdapter
{
    internal const string Package = "Anthropic.ClaudeCode";
    private const string NotInstalled = "Claude Code ist nicht installiert.";
    private const string TooOld = "Diese Version von Claude Code ist zu alt für EmberDeck. Bitte Claude Code aktualisieren.";

    /// <summary>The window with "claude auth login".</summary>
    private sealed class Login(AgentWindow window, DateTimeOffset since)
    {
        public AgentWindow Window => window;
        public DateTimeOffset Since => since;
        public CancellationTokenSource Cancelled { get; } = new();
    }

    private readonly AgentSystem _system;
    private readonly AgentInstall _install;
    private Login? _login;
    private bool _checked;
    /// <summary>Why Claude Code does not start or answer, and what went wrong with the last installation or sign-in.</summary>
    private string? _failure, _step;
    private string? _version;
    /// <summary>The levels of "--effort" the installed program names in its help; none when it has no such option.</summary>
    private string[] _efforts = [];
    /// <summary>The file version and levels were read from: they are asked again only for another one.</summary>
    private (string Path, DateTime Written, long Size)? _inspected;
    /// <summary>One check at a time: an answer from before a sign-in never takes the place of the one after it.</summary>
    private readonly SemaphoreSlim _checking = new(1, 1);

    /// <summary>With <see cref="_gate"/> held.</summary>
    private string Setup(bool installed) =>
        _agentsOff ? AgentSetup.Off
        : _install.Open ? AgentSetup.Installing
        : _login != null ? AgentSetup.SigningIn
        : !installed ? (_checked ? AgentSetup.Missing : AgentSetup.Checking)
        : _failure != null ? AgentSetup.Failed
        : _auth == null ? AgentSetup.Checking
        : SignedIn ? AgentSetup.Ready : AgentSetup.SignedOut;
    private bool SignedIn => Yes(_auth?["loggedIn"]);
    private static bool Yes(JsonNode? node) => node is JsonValue value && value.TryGetValue<bool>(out var yes) && yes;

    private AgentConnection Connection(bool installed)
    {
        var setup = Setup(installed);
        return new(setup, _version, setup switch { AgentSetup.Failed => _failure, AgentSetup.Ready or AgentSetup.Off or AgentSetup.Checking => null, _ => _step },
            !_agentsOff && !_system.Driven() && _install.Possible, _login is { } login ? new("window", null, login.Since) : null);
    }

    /* ---------------- checking ---------------- */

    /// <summary>"agents.check": looks for the program again and asks it; what goes wrong is in "connection" afterwards.</summary>
    public async Task<string> CheckAsync()
    {
        if (!_agentsOff && !_system.Driven())
        {
            lock (_gate) _step = null;
            await RefreshAsync(force: true, asked: true);
        }
        var installed = _executable.Get() != null;
        lock (_gate) return Setup(installed);
    }

    /// <summary>Asks the program whether somebody is signed in, and a new one for its version and options first.</summary>
    /// <param name="asked">A person asked for it: a program that was refused before gets another chance.</param>
    private async Task AskAsync(bool force, bool asked)
    {
        if (force) await _checking.WaitAsync(_stop.Token);
        // Another check runs: its answer is as good.
        else if (!_checking.Wait(0)) return;
        try
        {
            var executable = await Task.Run(() => _executable.Get(renew: force));
            if (executable == null && force && await AgentSearch.ProveAsync(_system, "claude.exe", "Claude Code", asked)) executable = _executable.Get(renew: true);
            if (executable == null)
            {
                lock (_gate) { _checked = true; _auth = null; _account = null; _failure = null; _version = null; _efforts = []; _inspected = null; }
                _authAt = DateTimeOffset.MinValue;
                Changed?.Invoke();
                return;
            }
            bool signedOut; lock (_gate) signedOut = _auth != null && !SignedIn;
            if (!AuthDue(DateTimeOffset.UtcNow, _authAt, _authFailed, force, signedOut)) return;
            _authAt = DateTimeOffset.UtcNow; _authFailed = true;
            string? failure = null;
            try
            {
                await InspectAsync(executable);
                // Hangs, for example on the network: ended after 15 s instead of piling up a process per check.
                var run = await _system.Run(AgentSearch.Hidden(executable, "auth", "status"), TimeSpan.FromSeconds(15));
                // Nothing at all is no older version, it did not get that far.
                if (string.IsNullOrWhiteSpace(run.Output)) throw new IOException();
                if (JsonNode.Parse(run.Output) is not JsonObject status || !status.ContainsKey("loggedIn")) throw new JsonException();
                ApplyAuth(status);
                _authFailed = false;
            }
            catch (Exception ex) when (ex is JsonException or TimeoutException or Win32Exception or IOException or InvalidOperationException)
            {
                Log.Error("claude-auth", ex);
                failure = AppControl.Blocked(ex) ? AppControl.Message
                    : ex is JsonException ? TooOld
                    : ex is TimeoutException ? "Claude Code antwortet nicht. Bitte noch einmal versuchen."
                    : "Claude Code startet nicht. Bitte Claude Code neu installieren oder aktualisieren.";
            }
            lock (_gate) { _failure = failure; _checked = true; if (failure == null && SignedIn && _login == null) _step = null; }
            Changed?.Invoke();
        }
        finally { _checking.Release(); }
    }

    private void ApplyAuth(JsonObject status)
    {
        var signedIn = Yes(status["loggedIn"]);
        var method = ClaudeTelemetry.Text(status["authMethod"]);
        static string? Text(JsonNode? node) => ClaudeTelemetry.Text(node) is { Length: > 0 } text ? text : null;
        lock (_gate)
        {
            _auth = JsonOptions.Node(new { loggedIn = signedIn, authMethod = method.Length > 0 ? method : "none" });
            _account = signedIn ? JsonOptions.Node(new { type = Text(status["authMethod"]), email = Text(status["email"]), planType = Text(status["subscriptionType"]) }) : null;
        }
        if (_signedIn != signedIn) { _signedIn = signedIn; Services.Report.Breadcrumbs.Add("agents", "claude", signedIn ? "signed-in" : "signed-out"); }
    }

    private async Task InspectAsync(string executable)
    {
        var file = new FileInfo(executable);
        var identity = (executable, file.Exists ? file.LastWriteTimeUtc : default, file.Exists ? file.Length : 0);
        lock (_gate) if (_inspected == identity) return;
        var version = AgentSearch.VersionOf((await _system.Run(AgentSearch.Hidden(executable, "--version"), AgentSearch.VersionLimit)).Output, "Claude");
        lock (_gate) { _version = version; _efforts = []; }
        try
        {
            var efforts = Efforts((await _system.Run(AgentSearch.Hidden(executable, "--help"), AgentSearch.VersionLimit)).Output);
            lock (_gate) { _efforts = efforts; _inspected = identity; }
        }
        // Tasks work without it: no level is offered until the next check.
        catch (TimeoutException ex) { Log.Swallow("claude-help", ex); }
    }
    /// <summary>The levels in "--effort &lt;level&gt;  Effort level for the current session (low, medium, …)" of the program's help.</summary>
    internal static string[] Efforts(string help) =>
        Regex.Match(help, @"--effort\s+<[^>]{1,20}>[^()]{0,200}\(([a-z][a-z,\s]{1,120})\)", RegexOptions.CultureInvariant) is { Success: true } match
            ? match.Groups[1].Value.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Where(level => level.All(char.IsAsciiLetterLower)).ToArray() : [];

    /* ---------------- installing ---------------- */

    /// <summary>"agents.install".</summary>
    public object Install()
    {
        _system.RequireSetup(_agentsOff);
        lock (_gate) _step = null;
        _install.Start(async () =>
        {
            await RefreshAsync(force: true, asked: true);
            if (_executable.Get() == null) lock (_gate) _step = "Die Installation wurde nicht abgeschlossen.";
        }, () => Changed?.Invoke());
        return new { started = true };
    }

    /* ---------------- signing in ---------------- */

    /// <summary>"claude.login": Claude Code's own sign-in in a window of its own. It opens the browser itself and closes when it
    /// is done, so what came of it is said here. A second click while it is open changes nothing.</summary>
    public object SignIn()
    {
        _system.RequireSetup(_agentsOff);
        var executable = _executable.Get() ?? _executable.Get(renew: true) ?? throw new InvalidOperationException(NotInstalled);
        Login login;
        lock (_gate)
        {
            if (_login != null) return new { way = "window" };
            _step = null;
            var start = AgentWindow.Console(executable, "auth", "login");
            // A host started from inside a Claude session must not make this one refuse.
            start.Environment.Remove("CLAUDECODE"); start.Environment.Remove("CLAUDE_CODE_ENTRYPOINT");
            try { _login = login = new(_system.Open(start), _system.Time.GetUtcNow()); }
            catch (Exception ex) when (ex is Win32Exception or IOException or InvalidOperationException)
            {
                Log.Error("claude-login", ex);
                _step = AppControl.Blocked(ex) ? AppControl.Message : "Das Fenster ließ sich nicht öffnen.";
                throw new InvalidOperationException(_step);
            }
        }
        Services.Report.Breadcrumbs.Add("agents", "claude", "login-window");
        Changed?.Invoke();
        WatchAsync(login).Forget("claude-login");
        return new { way = "window" };
    }
    private async Task WatchAsync(Login login)
    {
        using var over = CancellationTokenSource.CreateLinkedTokenSource(login.Cancelled.Token, _stop.Token);
        var limit = Task.Delay(AgentSystem.LoginLimit, _system.Time, over.Token);
        await Task.WhenAny(login.Window.Ended, limit);
        var tookTooLong = limit.IsCompletedSuccessfully && !login.Window.Ended.IsCompleted;
        if (!login.Window.Ended.IsCompleted) login.Window.Close();
        over.Cancel();
        if (_stop.IsCancellationRequested) return;
        // It counts as signing in until this answer is there; a sign-in finished just before a cancel is found as well.
        try { await _system.WithinAsync(RefreshAsync(force: true), AgentSystem.CheckLimit); }
        finally
        {
            bool signedIn;
            lock (_gate)
            {
                signedIn = SignedIn;
                if (_login == login)
                {
                    _login = null;
                    _step = signedIn ? null : tookTooLong ? "Die Anmeldung hat zu lange gedauert und wurde beendet." : "Die Anmeldung bei Claude Code wurde nicht abgeschlossen.";
                }
            }
            Services.Report.Breadcrumbs.Add("agents", "claude", signedIn ? "login-done" : tookTooLong ? "login-timeout" : "login-ended");
            Changed?.Invoke();
        }
    }
    /// <summary>"claude.login.cancel": ends only that window; back to the state before.</summary>
    public object CancelSignIn()
    {
        Login? login;
        lock (_gate) { login = _login; _login = null; if (login != null) _step = null; }
        if (login == null) return true;
        login.Cancelled.Cancel();
        Changed?.Invoke();
        return true;
    }

    /* ---------------- conversations ---------------- */

    /// <summary>What was said in the sessions EmberDeck started, in memory only and as long as they are listed.</summary>
    private readonly Dictionary<string, Conversation> _conversations = [];
    /// <summary>With <see cref="_gate"/> held.</summary>
    private Conversation Said(string id)
    {
        if (_conversations.TryGetValue(id, out var known)) return known;
        foreach (var gone in _conversations.Keys.Where(key => !_telemetry.Sessions.ContainsKey(key)).ToArray()) _conversations.Remove(gone);
        return _conversations[id] = new();
    }
    /// <summary>A turn of a session EmberDeck started is over, however it ended. With <see cref="_gate"/> held.</summary>
    private void TurnOver(string id, JsonNode session)
    {
        Said(id).Finish(DateTimeOffset.UtcNow);
        session["turnCount"] = (session["turnCount"] is JsonValue value && value.TryGetValue<int>(out var count) ? count : 0) + 1;
    }

    /// <summary>A session in a terminal tells its tasks and answers through its hooks. With <see cref="_gate"/> held.</summary>
    private void Heard(string id, JsonNode session, string kind, JsonNode input)
    {
        if (kind == "UserPromptSubmit") { if (ClaudeTelemetry.Text(input["prompt"]) is var prompt && !ClaudeTelemetry.FromAgent(prompt)) Said(id).You(prompt, DateTimeOffset.UtcNow); }
        else if (kind is "Stop" or "StopFailure")
        {
            if (ClaudeTelemetry.Text(input["last_assistant_message"]) is { Length: > 0 } answer) Said(id).Write(answer);
            TurnOver(id, session);
        }
    }

    /// <summary>"agents.session". Of a watched session EmberDeck knows only the last answer: it reads no transcripts.</summary>
    public object Session(string id)
    {
        lock (_gate)
        {
            if (!_telemetry.Sessions.TryGetValue(id, out var session)) throw new InvalidOperationException("Diese Sitzung gibt es nicht mehr.");
            if (Yes(session["owned"])) return Said(id).Answer();
            var watched = new Conversation();
            watched.Agent(ClaudeTelemetry.Text(session["output"]), session["updatedAt"] is JsonValue value && value.TryGetValue<DateTimeOffset>(out var at) ? at : null);
            watched.More = true;
            return watched.Answer();
        }
    }

    /// <summary>"agents.remove": a finished session EmberDeck started leaves the list, with what was said in it.</summary>
    public void Remove(string id)
    {
        lock (_gate)
        {
            if (!_telemetry.Sessions.TryGetValue(id, out var session)) return;
            if (!Yes(session["owned"])) throw new InvalidOperationException("Nur von EmberDeck gestartete Aufgaben können entfernt werden.");
            // One in a terminal goes on until its window is closed, also after a turn that failed.
            if (_runs.ContainsKey(id) || ClaudeTelemetry.Active(session) || !Yes(session["headless"]) && ClaudeTelemetry.Text(session["status"]) != "ended")
                throw new InvalidOperationException("Diese Aufgabe läuft noch. Bitte zuerst beenden.");
            _telemetry.Remove(id); _conversations.Remove(id);
        }
        Changed?.Invoke();
    }
}
