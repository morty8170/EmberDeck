using System.ComponentModel;
using System.Diagnostics;
using EmberDeck.Services;

namespace EmberDeck.Agents;

/// <summary>How far an agent is set up: the words of "connection.setup" (AgentSetup in src/ui/src/types.ts). Exactly one is
/// true at a time; the interface shows one next step for it.</summary>
internal static class AgentSetup
{
    public const string Off = "off", Checking = "checking", Missing = "missing", Installing = "installing", SignedOut = "signedOut",
        OtherAccount = "otherAccount", SigningIn = "signingIn", Failed = "failed", Ready = "ready";
}

/// <summary>A sign-in EmberDeck started. The address of its page is never part of it: this goes to the panel.</summary>
internal sealed record AgentLogin(string Way, string? Code, DateTimeOffset Since);

/// <summary>"connection" in the state of an agent, for the panel only (RemoteProjection never passes it to a device).</summary>
internal sealed record AgentConnection(string Setup, string? Version, string? Problem, bool CanInstall, AgentLogin? Login)
{
    /// <summary>The one line for places without room for more (cards, phone, help) while an agent is not ready. The interface
    /// compares some of them: German, with their English in en-host.ts and ReportStatus.</summary>
    internal static string Status(string setup) => setup switch
    {
        AgentSetup.Missing => "Nicht installiert",
        AgentSetup.Installing => "Wird installiert",
        AgentSetup.SignedOut => "Nicht angemeldet",
        AgentSetup.OtherAccount => "Ohne ChatGPT-Anmeldung",
        AgentSetup.SigningIn => "Anmeldung läuft",
        AgentSetup.Failed => "Startet nicht",
        _ => "Nicht verbunden",
    };
}

/// <summary>What the adapters use of Windows when a person connects an agent. Tests bring their own: none of them opens a
/// window or a browser, or starts a real sign-in or installation.</summary>
internal sealed class AgentSystem
{
    /// <summary>A sign-in ends after this time, like the one of Codex itself.</summary>
    public static readonly TimeSpan LoginLimit = TimeSpan.FromMinutes(10);
    /// <summary>How long the check after a window closed may hold on to "installing" or "signingIn"; what it finds later still
    /// counts.</summary>
    public static readonly TimeSpan CheckLimit = TimeSpan.FromSeconds(60);
    /// <summary>A copy a program drives (tests, pictures) installs nothing and signs nobody in.</summary>
    public Func<bool> Driven { get; init; } = () => AgentStart.DrivenCopy;
    /// <summary>EmberDeck runs with administrator rights.</summary>
    public Func<bool> Elevated { get; init; } = () => Environment.IsPrivilegedProcess;
    /// <summary>Windows' package manager, by its full path; null when this Windows has none.</summary>
    public Func<string?> Winget { get; init; } = AgentSearch.Winget;
    /// <summary>Opens a program in a window the person sees.</summary>
    public Func<ProcessStartInfo, AgentWindow> Open { get; init; } = AgentWindow.Start;
    /// <summary>Opens a page in the default browser.</summary>
    public Action<string> Browse { get; init; } = page => Process.Start(new ProcessStartInfo(page) { UseShellExecute = true })?.Dispose();
    /// <summary>A short run without a window ("--version").</summary>
    public Func<ProcessStartInfo, TimeSpan, Task<AgentProcesses.Result>> Run { get; init; } = (start, limit) => AgentProcesses.RunAsync(start, limit);
    /// <summary>App links of the Microsoft Store for a program (AgentSearch.AppLinks).</summary>
    public Func<string, string?> AppLink { get; init; } = AgentSearch.AppLink;
    public TimeProvider Time { get; init; } = TimeProvider.System;

    /// <summary>Refused in a copy where nothing of this may start.</summary>
    public void Require(bool agentsOff)
    {
        if (agentsOff) throw AgentStart.Refusal();
        if (Driven()) throw new InvalidOperationException("Diese Kopie von EmberDeck wird von einem Programm gesteuert. Sie installiert nichts, meldet niemanden an und fragt keinen Agenten.");
    }
    /// <summary>The same for installing and signing in. Not with administrator rights either: winget, both programs and the
    /// browser would get them, and all of them lie where every program of this account may write.</summary>
    public void RequireSetup(bool agentsOff)
    {
        Require(agentsOff);
        if (Elevated()) throw new InvalidOperationException("EmberDeck läuft mit Administratorrechten. Zum Installieren und Anmelden bitte EmberDeck normal starten.");
    }

    /// <summary>Waits for <paramref name="work"/>, but not longer than <paramref name="limit"/>; then it goes on by itself.</summary>
    public async Task WithinAsync(Task work, TimeSpan limit)
    {
        using var over = new CancellationTokenSource();
        if (await Task.WhenAny(work, Task.Delay(limit, Time, over.Token)) == work) { over.Cancel(); await work; }
        else work.Forget("agent-check");
    }
}

/// <summary>A window of another program that EmberDeck opened for the person (Windows' package manager, the sign-in of Claude
/// Code). It is not in EmberDeck's job object: an installation goes on when EmberDeck ends.</summary>
internal sealed class AgentWindow(Task<int?> ended, Action close)
{
    /// <summary>The program ended or its window was closed; its exit code, when Windows told one.</summary>
    public Task<int?> Ended => ended;
    /// <summary>Ends exactly this program. What it started stays: the browser can be one of them.</summary>
    public void Close() => close();

    /// <summary>A console program gets a console window of its own when a window program starts it like this (as
    /// ClaudeAdapter.TerminalStart). It begins in a folder of Windows, never in a project.</summary>
    public static ProcessStartInfo Console(string program, params string[] arguments)
    {
        var start = new ProcessStartInfo(program) { UseShellExecute = false, CreateNoWindow = false, WorkingDirectory = AgentProcesses.NeutralFolder };
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        return start;
    }

    public static AgentWindow Start(ProcessStartInfo start)
    {
        var process = new Process { StartInfo = start, EnableRaisingEvents = true };
        var ended = new TaskCompletionSource<int?>(TaskCreationOptions.RunContinuationsAsynchronously);
        process.Exited += (_, _) =>
        {
            int? code;
            try { code = process.ExitCode; } catch (InvalidOperationException) { code = null; }
            process.Dispose();
            ended.TrySetResult(code);
        };
        try { process.Start(); } catch { process.Dispose(); throw; }
        return new(ended.Task, () =>
        {
            try { if (!process.HasExited) process.Kill(); }
            catch (Exception ex) when (ex is InvalidOperationException or Win32Exception or NotSupportedException) { /* it ended by itself meanwhile */ }
        });
    }
}

/// <summary>The pages of Codex's sign-in EmberDeck opens: OpenAI's own, nothing else an answer may name.</summary>
internal static class SignInPage
{
    /// <summary>The address to hand to Windows (written out by .NET, so no quote or space reaches the browser's command
    /// line), or null when it is none of OpenAI's. ASCII only: a full-width slash or a letter of another alphabet in the
    /// host could be read by the browser in another way than here.</summary>
    public static string? Allowed(string? address) =>
        address is { Length: > 0 and <= 8192 } && address.All(char.IsAscii) && Uri.TryCreate(address, UriKind.Absolute, out var page)
        && page.Scheme == Uri.UriSchemeHttps && page.IsDefaultPort && page.UserInfo.Length == 0 && page.HostNameType == UriHostNameType.Dns
        && page.IdnHost is var host && host.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '.')
        && (host is "auth.openai.com" or "chatgpt.com" || host.EndsWith(".openai.com", StringComparison.Ordinal) || host.EndsWith(".chatgpt.com", StringComparison.Ordinal))
            ? page.AbsoluteUri : null;
}

/// <summary>"agents.install" of one agent: Windows' package manager in a window of its own, for one fixed package. The person
/// sees what it asks and answers it; EmberDeck accepts no licence for them.</summary>
internal sealed class AgentInstall(AgentSystem system, string package, string agent)
{
    private readonly ExecutableCache _winget = new(system.Winget, TimeSpan.FromMinutes(5));
    private readonly object _gate = new();
    private AgentWindow? _window;
    public bool Open { get { lock (_gate) return _window != null; } }
    public bool Possible => _winget.Get() != null;

    /// <summary>"--wait": the window stays until a key is pressed, else what went wrong would be gone at once.</summary>
    internal static ProcessStartInfo Command(string winget, string package) =>
        AgentWindow.Console(winget, "install", "--id", package, "--exact", "--source", "winget", "--wait");

    /// <summary>Opens the window, unless it is open already.</summary>
    /// <param name="ended">After the window closed: searches the program again. Until it is done (at most
    /// <see cref="AgentSystem.CheckLimit"/>) the agent counts as being installed, so nothing in between is shown.</param>
    public void Start(Func<Task> ended, Action changed)
    {
        AgentWindow window;
        lock (_gate)
        {
            if (_window != null) return;
            var winget = _winget.Get() ?? _winget.Get(renew: true)
                ?? throw new InvalidOperationException("Auf diesem PC fehlt die Paketverwaltung von Windows (winget). Bitte das Programm von der Seite des Anbieters installieren.");
            try { window = _window = system.Open(Command(winget, package)); }
            catch (Exception ex) when (ex is Win32Exception or IOException or InvalidOperationException)
            {
                Log.Error("agent-install", ex, agent);
                throw new InvalidOperationException(AppControl.Blocked(ex) ? AppControl.Message : "Das Fenster ließ sich nicht öffnen.");
            }
        }
        Services.Report.Breadcrumbs.Add("agents", agent, "install-opened");
        changed();
        WatchAsync(window, ended, changed).Forget("agent-install");
    }

    private async Task WatchAsync(AgentWindow window, Func<Task> ended, Action changed)
    {
        var code = await window.Ended;
        Services.Report.Breadcrumbs.Add("agents", agent, "install-closed");
        // Only a hint for the log ("already there", "stopped"): whether it worked shows the search afterwards.
        Log.Info("agent-install", $"{agent} exit=0x{code ?? -1:X8}");
        try { await system.WithinAsync(ended(), AgentSystem.CheckLimit); }
        finally { lock (_gate) _window = null; changed(); }
    }
}
