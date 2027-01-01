using System.ComponentModel;
using EmberDeck.Services;

namespace EmberDeck.Agents;

// How far Codex is set up ("connection"): installing it, signing in with ChatGPT and saying what went wrong. The sign-in is
// Codex's own: EmberDeck asks its app server for one, opens the page it names and waits for its word. It never sees a
// password, key or token.
public sealed partial class CodexAdapter
{
    internal const string Package = "OpenAI.Codex";
    private const string NotInstalled = "Codex CLI ist nicht installiert oder nicht im PATH.";
    private const string TooOld = "Diese Codex-Version ist zu alt für EmberDeck. Bitte Codex aktualisieren.";
    private const string EndedInSignIn = "Codex wurde während der Anmeldung beendet.";
    /// <summary>Older versions say that a sign-in worked before they load the account: how long that is waited for.</summary>
    internal static readonly TimeSpan AccountDelay = TimeSpan.FromSeconds(5);
    private const string TookTooLong = "Die Anmeldung hat zu lange gedauert und wurde beendet.";

    /// <summary>Codex answered a request with an error.</summary>
    private sealed class CodexRefusedException(string message, bool unknown) : InvalidOperationException(message)
    {
        /// <summary>It does not know the request (or a kind in it): an older version than EmberDeck expects.</summary>
        public bool Unknown => unknown;
    }
    /// <summary>The app server could not be started or did not answer: with the text of "connection.problem", logged already.</summary>
    private sealed class CodexUnavailableException(string message, Exception inner) : InvalidOperationException(message, inner);

    /// <summary>A sign-in that runs. The address of its page stays here: never in the state, the log or a report.</summary>
    private sealed class Login(string way, string id, string page, string? code, DateTimeOffset since) : IDisposable
    {
        public string Way => way;
        public string Id => id;
        public string Page => page;
        public string? Code => code;
        public DateTimeOffset Since => since;
        public DateTimeOffset OpenedAt { get; set; }
        /// <summary>Codex said how it ended; the account is being read.</summary>
        public bool Finishing { get; set; }
        /// <summary>A ChatGPT account is there.</summary>
        public TaskCompletionSource SignedIn { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public ITimer? Limit { get; set; }
        public void Dispose() => Limit?.Dispose();
    }

    private readonly AgentSystem _system;
    private readonly AgentInstall _install;
    /// <summary>One click at a time: a second one waits for the first and then finds its sign-in.</summary>
    private readonly SemaphoreSlim _loginGate = new(1, 1);
    private Login? _login;
    /// <summary>A sign-in that ended before its start was answered.</summary>
    private (string? Id, bool Success, string? Error)? _early;
    /// <summary>The first check is done; the account was read; the server ended although nobody ended it.</summary>
    private bool _checked, _accountKnown, _lost;
    /// <summary>Why Codex does not start or answer, and what went wrong with the last installation or sign-in.</summary>
    private string? _failure, _step;
    private string? _version;
    private long _accountAsked, _accountRead;

    /* ---------------- the state ---------------- */

    /// <summary>With <see cref="_stateGate"/> held.</summary>
    /// <param name="installed">Searched before the lock: the search reads the disk.</param>
    private string Setup(bool installed) =>
        _agentsOff ? AgentSetup.Off
        : _install.Open ? AgentSetup.Installing
        : _login != null ? AgentSetup.SigningIn
        : !installed && !_up ? (_checked ? AgentSetup.Missing : AgentSetup.Checking)
        : _failure != null ? AgentSetup.Failed
        : !_accountKnown ? AgentSetup.Checking
        : _account == null ? AgentSetup.SignedOut
        : ChatGpt ? AgentSetup.Ready : AgentSetup.OtherAccount;
    private bool ChatGpt => Text(Field(_account, "type")) == "chatgpt";

    private AgentConnection Connection(bool installed)
    {
        var setup = Setup(installed);
        return new(setup, _version, setup switch { AgentSetup.Failed => _failure, AgentSetup.Ready or AgentSetup.Off or AgentSetup.Checking => null, _ => _step },
            !_agentsOff && !_system.Driven() && _install.Possible, _login is { } login ? new(login.Way, login.Code, login.Since) : null);
    }
    private string StatusOf(string setup)
    {
        if (setup != AgentSetup.Ready) return AgentConnection.Status(_lost && setup == AgentSetup.Failed ? AgentSetup.Off : setup);
        return _up ? "Verbunden" : "Bereit (pausiert)";
    }
    public string Status
    {
        get { var installed = Installed(); lock (_stateGate) return StatusOf(Setup(installed)); }
    }
    internal string SetupNow()
    {
        var installed = Installed();
        lock (_stateGate) return Setup(installed);
    }

    /// <summary>The program is gone: nothing of what it said before counts any more. With <see cref="_stateGate"/> held.</summary>
    private void Gone()
    {
        _checked = true; _lost = false; _failure = null; _version = null;
        _account = null; _accountKnown = false; _limits = null; _limitsAt = null; _models = null;
    }

    /// <summary>Codex as a sentence for "connection.problem". Its own words never are: they can carry addresses and folders.</summary>
    private static string Problem(Exception error) =>
        AppControl.Blocked(error) ? AppControl.Message
        : error is CodexRefusedException { Unknown: true } ? TooOld
        : error is TimeoutException ? "Codex antwortet nicht. Bitte noch einmal versuchen."
        : "Codex startet nicht. Bitte Codex neu installieren oder aktualisieren.";

    /* ---------------- checking ---------------- */

    /// <summary>Looks for the program and asks it: at the start, for the KI-Center, "Aktualisieren", "agents.check" and after an
    /// installation. What goes wrong is in "connection" afterwards, not an exception.</summary>
    /// <param name="renew">Search the program again instead of trusting the last search.</param>
    /// <param name="asked">A person asked: what went wrong before is over.</param>
    public async Task<string> CheckAsync(bool renew = false, bool asked = false)
    {
        if (_agentsOff) return AgentSetup.Off;
        // The checks of the host itself go on in such a copy, as before.
        if (asked && _system.Driven()) return SetupNow();
        try
        {
            if (asked) lock (_stateGate) _step = null;
            var found = await Task.Run(() => _executable.Get(renew));
            if (found == null && renew && await AgentSearch.ProveAsync(_system, "codex.exe", "codex", asked)) found = _executable.Get(renew: true);
            // Without the program nothing is logged: many people do not use Codex.
            if (found == null && !Connected) lock (_stateGate) Gone();
            else await ProbeAsync();
        }
        catch (OperationCanceledException) when (_stop.IsCancellationRequested) { /* EmberDeck is closing */ }
        catch (CodexUnavailableException) { /* said and logged where it happened */ }
        catch (Exception ex) { Log.Error("codex-connect", ex); }
        lock (_stateGate) _checked = true;
        Changed?.Invoke();
        return SetupNow();
    }

    /// <summary>The running server did not answer a check. While a task or a sign-in runs in it, it stays (the next check asks
    /// again); otherwise it ends, so the next one starts afresh.</summary>
    private void Unanswered(Exception error)
    {
        CodexServer? server;
        lock (_stateGate)
        {
            ForgetSilentAgents();
            if (!_up || _login != null || HasActiveWork()) return;
            _failure = Problem(error); _lost = false; _up = false;
            server = _server;
        }
        Services.Report.Breadcrumbs.Add("agents", "codex", "failed");
        server?.Kill();
        Changed?.Invoke();
    }

    /// <summary>The account as Codex names it now. With <see cref="_stateGate"/> held.</summary>
    private void ApplyAccount(JsonNode? account)
    {
        var before = Text(Field(_account, "type")); var known = _accountKnown;
        _account = (account as JsonObject)?.DeepClone(); _accountKnown = true; _failure = null; _lost = false;
        var now = Text(Field(_account, "type"));
        if (!known || before != now) Services.Report.Breadcrumbs.Add("agents", "codex", now == "chatgpt" ? "signed-in" : now == null ? "signed-out" : "other-account");
        if (now != "chatgpt") { _limits = null; _limitsAt = null; }
        if (now == null) _models = null;
        if (now != "chatgpt") return;
        _login?.SignedIn.TrySetResult();
        if (_login == null) _step = null;
        // Signed in although Codex did not say so (another version, or a sign-in elsewhere on this PC): the wait is over.
        else if (before != "chatgpt" && !_login.Finishing) Finish(_login, success: true, error: null);
    }

    /* ---------------- installing ---------------- */

    /// <summary>"agents.install".</summary>
    public object Install()
    {
        _system.RequireSetup(_agentsOff);
        lock (_stateGate) _step = null;
        _install.Start(async () =>
        {
            await CheckAsync(renew: true, asked: true);
            if (_executable.Get() == null) lock (_stateGate) _step = "Die Installation wurde nicht abgeschlossen.";
        }, () => Changed?.Invoke());
        return new { started = true };
    }

    /* ---------------- signing in ---------------- */

    private static object Answer(Login login) => new { way = login.Way, code = login.Code };

    /// <summary>"codex.login": asks Codex for a sign-in ("browser", or "code" for one with a one-time code) and opens its page.
    /// A second click opens the page of the running one again; the other way takes its place, unless it is just ending. Nothing
    /// starts for somebody who is signed in with ChatGPT already.</summary>
    public async Task<object> LoginAsync(string way)
    {
        _system.RequireSetup(_agentsOff);
        if (way is not ("browser" or "code")) throw Arg.Invalid("way");
        await _loginGate.WaitAsync(_stop.Token);
        try
        {
            Login? running; lock (_stateGate) running = _login;
            if (running is { Finishing: true }) return Answer(running);
            if (running?.Way == way)
            {
                // A double click is one click.
                if (_system.Time.GetUtcNow() - running.OpenedAt > TimeSpan.FromSeconds(3)) OpenPage(running);
                return Answer(running);
            }
            if (running != null) await EndAsync(running, null);
            return await UseAsync(async () =>
            {
                // It may have happened in a terminal while EmberDeck's own server was paused.
                await ReadAccountAsync();
                bool signedIn; lock (_stateGate) signedIn = ChatGpt;
                return signedIn ? new { way, code = (string?)null } : Answer(await StartLoginAsync(way));
            });
        }
        finally { _loginGate.Release(); }
    }

    private async Task<Login> StartLoginAsync(string way)
    {
        lock (_stateGate) { _step = null; _early = null; }
        JsonNode answer;
        try { answer = await CallAsync("account/login/start", new { type = way == "browser" ? "chatgpt" : "chatgptDeviceCode" }); }
        catch (Exception ex) when (ex is not OperationCanceledException) { Log.Error("codex-login", ex); throw Refused(NotStarted(ex, way)); }
        var id = Text(Field(answer, "loginId"));
        var named = Text(Field(answer, way == "browser" ? "authUrl" : "verificationUrl"));
        var code = way == "code" ? Text(Field(answer, "userCode")) : null;
        var page = SignInPage.Allowed(named);
        if (id == null || named == null || page == null || way == "code" && !OneTimeCode(code))
        {
            if (id != null) await CancelAtCodexAsync(id);
            throw Refused(named != null && page == null ? "Codex hat eine unbekannte Anmeldeseite genannt. Sie wurde nicht geöffnet." : TooOld);
        }
        var login = new Login(way, id, page, code, _system.Time.GetUtcNow());
        lock (_stateGate)
        {
            _login = login;
            login.Limit = _system.Time.CreateTimer(_ => TimeOutAsync(login).Forget("codex-login"), null, AgentSystem.LoginLimit, Timeout.InfiniteTimeSpan);
            if (_early is { } early && (early.Id == null || early.Id == id)) Finish(login, early.Success, early.Error);
            _early = null;
        }
        Services.Report.Breadcrumbs.Add("agents", "codex", "login-" + way);
        OpenPage(login);
        Changed?.Invoke();
        return login;
    }
    /// <summary>What went wrong stays in "connection.problem" and is the answer to the click.</summary>
    private InvalidOperationException Refused(string problem)
    {
        lock (_stateGate) _step = problem;
        Services.Report.Breadcrumbs.Add("agents", "codex", "login-refused");
        Changed?.Invoke();
        return new InvalidOperationException(problem);
    }
    /// <summary>A code a person types: letters, digits and dashes.</summary>
    private static bool OneTimeCode(string? code) => code is { Length: > 0 and <= 32 } && code.All(c => char.IsAsciiLetterOrDigit(c) || c == '-');

    private static string NotStarted(Exception error, string way)
    {
        bool Says(params string[] words) => words.Any(word => error.Message.Contains(word, StringComparison.OrdinalIgnoreCase));
        if (error is CodexRefusedException { Unknown: true }) return TooOld;
        if (error is TimeoutException) return "Codex antwortet nicht. Bitte noch einmal versuchen.";
        if (Says("login is disabled")) return "Codex ist auf diesem PC so eingestellt, dass keine Anmeldung mit ChatGPT möglich ist.";
        if (way == "code") return "Codex hat keinen Code bekommen. Bitte die Internetverbindung prüfen und in den Sicherheitseinstellungen von ChatGPT die Anmeldung mit Gerätecode erlauben, oder im Browser anmelden.";
        // The browser reports back to Codex on this PC (port 1455, then 1457); Windows can have reserved both.
        if (Says("10013", "10048", "address already in use", "in use", "1455", "1457")) return "Windows gibt den Anschluss für die Anmeldung im Browser nicht frei. Bitte mit Code anmelden.";
        return "Codex konnte die Anmeldung nicht starten. Bitte noch einmal versuchen.";
    }
    private static string NotFinished(string? error, string way) =>
        error != null && (error.Contains("timed out", StringComparison.OrdinalIgnoreCase) || error.Contains("timeout", StringComparison.OrdinalIgnoreCase) || error.Contains("expired", StringComparison.OrdinalIgnoreCase)) ? TookTooLong
        : way == "code" ? "Die Anmeldung wurde nicht abgeschlossen. In den Sicherheitseinstellungen von ChatGPT muss die Anmeldung mit Gerätecode erlaubt sein."
        : "Die Anmeldung wurde nicht abgeschlossen.";

    private void OpenPage(Login login)
    {
        login.OpenedAt = _system.Time.GetUtcNow();
        try { _system.Browse(login.Page); lock (_stateGate) if (_login == login) _step = null; }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or IOException)
        {
            // The sign-in goes on: the page can be opened again.
            Log.Error("codex-login-page", ex);
            lock (_stateGate) _step = "Der Browser ließ sich nicht öffnen.";
        }
    }
    /// <summary>"codex.login.open".</summary>
    public object OpenLoginPage()
    {
        _system.RequireSetup(_agentsOff);
        Login login; lock (_stateGate) login = _login ?? throw new InvalidOperationException("Gerade läuft keine Anmeldung.");
        OpenPage(login);
        Changed?.Invoke();
        return true;
    }

    /// <summary>"codex.login.cancel": back to the state before.</summary>
    public async Task<object> CancelLoginAsync()
    {
        await _loginGate.WaitAsync(_stop.Token);
        try
        {
            Login? login; lock (_stateGate) login = _login;
            if (login != null) await EndAsync(login, null);
        }
        finally { _loginGate.Release(); }
        return true;
    }
    private async Task TimeOutAsync(Login login)
    {
        try
        {
            await _loginGate.WaitAsync(_stop.Token);
            try { await EndAsync(login, TookTooLong); } finally { _loginGate.Release(); }
        }
        catch (OperationCanceledException) when (_stop.IsCancellationRequested) { /* EmberDeck is closing */ }
    }
    private async Task EndAsync(Login login, string? problem)
    {
        lock (_stateGate)
        {
            if (_login != login || login.Finishing) return;
            _login = null; _step = problem; login.Dispose(); _uses++;
        }
        Services.Report.Breadcrumbs.Add("agents", "codex", problem == null ? "login-cancelled" : "login-timeout");
        Changed?.Invoke();
        try
        {
            await CancelAtCodexAsync(login.Id);
            // It may have worked at the very last moment.
            await RefreshAsync();
        }
        catch (Exception ex) when (ex is not OperationCanceledException) { Log.Error("codex-login", ex); }
        finally { Released(); Changed?.Invoke(); }
    }
    private async Task CancelAtCodexAsync(string id)
    {
        try { await CallAsync("account/login/cancel", new { loginId = id }); }
        // Ended meanwhile, or the server is gone and the sign-in with it.
        catch (Exception ex) when (ex is not OperationCanceledException) { Log.Swallow("codex-login", ex); }
    }

    /// <summary>Codex says how the sign-in ended ("account/login/completed").</summary>
    private void LoginCompleted(JsonNode data)
    {
        var id = Text(Field(data, "loginId")); var success = Field(data, "success") is JsonValue value && value.TryGetValue<bool>(out var worked) && worked; var error = Text(Field(data, "error"));
        lock (_stateGate)
        {
            if (_login == null) { _early = (id, success, error); return; }
            if (id == null || id == _login.Id) Finish(_login, success, error);
        }
    }
    /// <summary>With <see cref="_stateGate"/> held. The sign-in counts as running until the account is read, so nobody sees
    /// "Nicht angemeldet" in between.</summary>
    private void Finish(Login login, bool success, string? error)
    {
        if (login.Finishing) return;
        login.Finishing = true; login.Dispose(); _uses++;
        FinishAsync(login, success, error).Forget("codex-login");
    }
    private async Task FinishAsync(Login login, bool success, string? error)
    {
        await Task.Yield(); // out of the reader and the lock
        try
        {
            try
            {
                if (success && Connected)
                {
                    await ReadAccountAsync();
                    // "account/updated" then has it read again (AccountUpdated); the last look is for one that says nothing.
                    if (!login.SignedIn.Task.IsCompleted) await Task.WhenAny(login.SignedIn.Task, Task.Delay(AccountDelay, _system.Time, _stop.Token));
                    if (!login.SignedIn.Task.IsCompleted) await ReadAccountAsync();
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { Log.Error("codex-login", ex); }
            bool signedIn;
            lock (_stateGate)
            {
                signedIn = success && ChatGpt;
                if (_login == login) { _login = null; _step = signedIn ? null : NotFinished(error, login.Way); }
            }
            Services.Report.Breadcrumbs.Add("agents", "codex", signedIn ? "login-done" : "login-failed");
            // The sign-in is over here; limits and models can take their time.
            Changed?.Invoke();
            if (signedIn && Connected) await ReadRestAsync();
        }
        finally { Released(); }
    }
    /// <summary>"account/updated": somebody signed in or out in this server; the account is read again only when that is news.</summary>
    private void AccountUpdated(JsonNode data)
    {
        var mode = Text(Field(data, "authMode"));
        lock (_stateGate)
        {
            if (!_accountKnown) return;
            var known = Text(Field(_account, "type"));
            if (mode == null ? known == null : mode.StartsWith("chatgpt", StringComparison.OrdinalIgnoreCase) ? known == "chatgpt" : known is not (null or "chatgpt")) return;
            _uses++;
        }
        ReadAgainAsync().Forget("codex-account");
        async Task ReadAgainAsync()
        {
            await Task.Yield();
            // While a sign-in ends, the rest is read there.
            try { if (Connected) { await ReadAccountAsync(); bool rest; lock (_stateGate) rest = _login == null; if (rest) await ReadRestAsync(); } }
            finally { Released(); }
        }
    }

    /* ---------------- using the server for a moment ---------------- */

    private int _uses;
    private long _lastUse;
    /// <summary>How long the server stays after a conversation was read or a sign-in ended: whoever looks through several
    /// conversations does not wait for a new start each time.</summary>
    internal static readonly TimeSpan IdleAfterUse = TimeSpan.FromSeconds(30);
    /// <summary>Work that needs the server: the idle pause waits for its end.</summary>
    private async Task<T> UseAsync<T>(Func<Task<T>> work)
    {
        lock (_stateGate) _uses++;
        try { await ConnectAsync(); return await work(); }
        finally { Released(); }
    }
    private void Released()
    {
        lock (_stateGate) _uses--;
        PauseSoonAsync().Forget("codex-idle-release");
    }
    private async Task PauseSoonAsync()
    {
        var connection = _connectionId; var use = Interlocked.Increment(ref _lastUse);
        try { await Task.Delay(IdleAfterUse, _system.Time, _stop.Token); }
        catch (OperationCanceledException) { return; }
        if (use == Interlocked.Read(ref _lastUse)) await PauseIdleAsync(connection);
    }

    /* ---------------- conversations ---------------- */

    /// <summary>The task a thread works on, as the person wrote it: Codex names it in the conversation only a moment later.</summary>
    private readonly Dictionary<string, (string Text, DateTimeOffset At)> _asked = [];

    /// <summary>"agents.session": what was said in a listed thread. Codex keeps it; EmberDeck only reads it.</summary>
    public async Task<object> SessionAsync(string id)
    {
        lock (_stateGate) if (!_sessions.ContainsKey(id)) throw new InvalidOperationException("Diese Sitzung gibt es nicht mehr.");
        if (!Connected) _system.Require(_agentsOff);
        return await UseAsync(async () =>
        {
            var (turns, more) = await TurnsAsync(id);
            var conversation = new Conversation { More = more };
            string? last = null;
            foreach (var turn in turns.OfType<JsonObject>())
            {
                var running = Text(turn["status"]) == "inProgress";
                var began = At(turn["startedAt"]);
                var items = (turn["items"] as JsonArray ?? []).OfType<JsonObject>().ToArray();
                var answers = items.Where(item => Text(item["type"]) == "agentMessage").ToArray();
                // Codex marks the answers among its remarks on the way; where it does not, the last one is the answer.
                var final = answers.Where(item => Text(item["phase"]) == "final_answer").ToArray();
                if (final.Length == 0) final = answers.TakeLast(1).ToArray();
                foreach (var item in items)
                    if (Text(item["type"]) == "userMessage") conversation.You(last = Words(item["content"]), began);
                    // The answer of a turn that still runs is the session's "output".
                    else if (!running && final.Contains(item)) conversation.Agent(Text(item["text"]) ?? "", At(turn["completedAt"]) ?? began);
            }
            lock (_stateGate)
                if (_sessions.TryGetValue(id, out var session))
                {
                    if (!more) session["turnCount"] = turns.OfType<JsonObject>().Count(turn => Text(turn["status"]) != "inProgress");
                    if (Working(session) && _asked.TryGetValue(id, out var asked) && asked.Text.Trim() != last?.Trim()) conversation.You(asked.Text, asked.At);
                }
            return conversation.Answer();
        });
    }

    /// <summary>The turns of a thread, oldest first, and whether there are more before them. The short view (question and answer
    /// of each turn) comes first: whole threads hold every command and its output, many megabytes.</summary>
    private async Task<(JsonNode?[] Turns, bool More)> TurnsAsync(string id)
    {
        try
        {
            var page = await CallAsync("thread/turns/list", new { threadId = id, limit = Conversation.MaxEntries, sortDirection = "desc", itemsView = "summary" });
            if (Field(page, "data") is JsonArray turns) return (turns.Reverse().ToArray(), Text(Field(page, "nextCursor")) != null);
        }
        // An older Codex, or a thread it cannot page through.
        catch (CodexRefusedException ex) { Log.Swallow("codex-turns", ex); }
        try
        {
            if (Field(Field(await CallAsync("thread/read", new { threadId = id, includeTurns = true }), "thread"), "turns") is JsonArray turns) return (turns.ToArray(), false);
        }
        catch (CodexRefusedException ex)
        {
            // A thread that has just begun is not written yet: its task is known here.
            lock (_stateGate) if (_sessions.TryGetValue(id, out var session) && Working(session) && _asked.ContainsKey(id)) return ([], Turns(session) != 0);
            Log.Error("codex-turns", ex);
        }
        throw new InvalidOperationException("Dieses Gespräch ist gerade nicht lesbar.");
    }
    private static string Words(JsonNode? content) =>
        string.Join("\n\n", (content as JsonArray ?? []).Where(part => Text(Field(part, "type")) == "text").Select(part => Text(Field(part, "text")) ?? ""));
    private static DateTimeOffset? At(JsonNode? seconds) =>
        seconds is JsonValue value && value.TryGetValue<double>(out var number) && number is > 0 and < 253402300799 ? DateTimeOffset.FromUnixTimeSeconds((long)number) : null;
    private static bool Working(JsonNode session) => Text(session["status"]) is "starting" or "running" or "waiting";
    /// <summary>The finished turns of a session; null when nobody counted them (a thread of another program).</summary>
    private static int? Turns(JsonNode? session) => Field(session, "turnCount") is JsonValue value && value.TryGetValue<int>(out var count) ? count : null;

    /// <summary>"agents.remove": a finished task leaves the list and Codex's own one.</summary>
    public async Task RemoveAsync(string id)
    {
        // Looked at and archived in one go: a follow-up that is sent meanwhile waits, and then finds nothing to go on with.
        await _turnGate.WaitAsync(_stop.Token);
        try
        {
            lock (_stateGate)
                if (_sessions.TryGetValue(id, out var session) && (Working(session) || _openTurns.Contains(id))) throw new InvalidOperationException("Diese Aufgabe läuft noch. Bitte zuerst beenden.");
            await ArchiveNowAsync(id);
        }
        finally { _turnGate.Release(); }
    }
}
