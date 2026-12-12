using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;

namespace EmberDeck.Services;

/// <summary>
/// Frames per second of games (see <see cref="FrameCapture"/>). EmberDeck measures in-process when Windows allows it
/// (admin or the group "Performance Log Users"). Otherwise it asks the EmberDeck system service, which an installation
/// for all users sets up anyway (CPU sensor) and which measures as LocalSystem: no group, no signing in again, and
/// EmberDeck itself keeps running without admin rights. Only without both <see cref="NeedsPermission"/> is set.
/// </summary>
public sealed class FpsService : IDisposable
{
    private volatile FrameCapture? _local;
    private volatile bool _localStopped;
    private readonly object _gate = new();
    private bool _serviceUp;
    private DateTimeOffset _serviceRetry;

    /// <param name="serviceOnly">Debug test switch: never measure in-process, always ask the service.</param>
    public FpsService(bool serviceOnly = false) { if (!serviceOnly) _local = StartLocal(); }
    private FrameCapture StartLocal() { _localStopped = false; var capture = new FrameCapture(SessionName); capture.Stopped += () => _localStopped = true; return capture; }

    /// <summary>PowerShell run elevated (UAC) by "FPS freischalten": adds this account to "Performance Log Users"
    /// (S-1-5-32-559). The account is given by its SID, not by name: names of Microsoft and work (Entra) accounts
    /// ("AzureAD\…") are not accepted by Add-LocalGroupMember on every Windows version; if it still fails, `net localgroup`
    /// is tried with the group's local name. Afterwards membership is checked by SID. Exit code 0 = member, 2 = not.</summary>
    internal static string PermitScript(string userSid)
    {
        if (!System.Text.RegularExpressions.Regex.IsMatch(userSid, "^S-1-[0-9]+(-[0-9]+)+$")) throw new InvalidDataException("Ungültige Konto-ID.");
        return string.Join("; ",
            "$ErrorActionPreference = 'Stop'",
            $"$user = New-Object System.Security.Principal.SecurityIdentifier '{userSid}'",
            "$group = New-Object System.Security.Principal.SecurityIdentifier 'S-1-5-32-559'",
            "$name = $group.Translate([System.Security.Principal.NTAccount]).Value.Split('\\')[-1]",
            // Get-LocalGroupMember fails on groups with members it cannot resolve (seen with work accounts): then the
            // output of `net localgroup` is searched for the account's name.
            "function Test-Member { try { return @(Get-LocalGroupMember -SID 'S-1-5-32-559' | Where-Object { $_.SID -eq $user }).Count -gt 0 } catch { try { $account = $user.Translate([System.Security.Principal.NTAccount]).Value; return [bool](& \"$env:SystemRoot\\System32\\net.exe\" localgroup $name | Where-Object { $_.Trim() -eq $account -or $_.Trim() -eq $account.Split('\\')[-1] }) } catch { return $false } } }",
            "if (Test-Member) { exit 0 }",
            "try { Add-LocalGroupMember -SID 'S-1-5-32-559' -Member $user } catch { try { & \"$env:SystemRoot\\System32\\net.exe\" localgroup $name $user.Translate([System.Security.Principal.NTAccount]).Value /add | Out-Null } catch { } }",
            "if (Test-Member) { exit 0 } else { exit 2 }");
    }

    /// <summary>Whether an in-process session should be started again: it ended by itself or failed (for example
    /// across standby). One Windows refused stays refused; one that is still starting is left alone.</summary>
    internal static bool ShouldRevive(bool running, bool denied, bool failed, bool stopped) => !running && !denied && (failed || stopped);

    /// <summary>After standby: starts a measurement that ended by itself again and asks the system service again at once
    /// instead of after its 30-second pause. Returns true when something was restarted.</summary>
    public bool Revive()
    {
        lock (_gate)
        {
            _serviceRetry = default;
            if (_local is not { } local || !ShouldRevive(local.Running, local.Denied, local.Error != null, _localStopped)) return false;
            local.Dispose();
            _local = StartLocal();
            return true;
        }
    }
    private bool LocalRunning => _local?.Running == true;
    private bool LocalDenied => _local == null || _local.Denied;
    private Exception? LocalError => _local?.Error;

    // One ETW session per data folder: a test copy (--data-dir) must not stop the installed app's session, and the
    // fixed name lets a restarted EmberDeck take over a session left behind by a crash.
    private static string SessionName => string.Equals(AppPaths.Root, AppPaths.DefaultRoot, StringComparison.OrdinalIgnoreCase) ? "EmberDeck-FPS"
        : "EmberDeck-FPS-" + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(AppPaths.Root.ToLowerInvariant())))[..8];

    /// <summary>Where the frame rate comes from: "app", "service" or null (not measuring).</summary>
    public string? Source => LocalRunning ? "app" : _serviceUp ? "service" : null;

    /// <summary>Null while measuring works; otherwise why there is no frame rate.</summary>
    public string? Status => Source != null ? null
        : LocalDenied ? "FPS braucht die Windows-Gruppe „Leistungsprotokollbenutzer“."
        : LocalError != null ? LogOnce(LocalError) : "FPS-Messung startet …";
    // The reason why the measuring session failed goes to the log once (the status only says "not available").
    private bool _errorLogged;
    private string LogOnce(Exception error)
    {
        if (!_errorLogged) { _errorLogged = true; Log.Error("fps", error); }
        return "FPS-Messung nicht verfügbar.";
    }

    /// <summary>True when only the Windows group would make measuring possible (installation just for one user).</summary>
    public bool NeedsPermission => Source == null && LocalDenied;

    /// <summary>Frames per process id in the last second (empty while measuring is not possible). Game detection asks only
    /// while a program covers its screen in the foreground or a game runs (GameService.Frames), so the system service is
    /// not asked every update and can stop its own measurement while nothing renders full screen.</summary>
    public IReadOnlyDictionary<int, int> Presenting => LocalRunning ? _local!.Presenting : AskService([])?.Presenting ?? new Dictionary<int, int>();

    private bool _levelRefusedLogged;
    /// <summary>The graphics events the in-process measurement listens to (see <see cref="FrameLevel"/>): none while
    /// nothing could be a game, the kernel's flips while a program covers its screen, everything while a game runs. The
    /// system service decides for itself (it stops a minute after the last request).</summary>
    public void Want(FrameLevel level)
    {
        if (_local is not { Running: true } local || local.Want(level) || _levelRefusedLogged) return;
        _levelRefusedLogged = true;
        // Log only: Windows refused switching the sources, all of them stay on.
        Log.Warn("fps-level", new InvalidOperationException(), "refused, all sources stay on");
    }

    /// <summary>Reading of the game process (among <paramref name="pids"/>) that renders most.</summary>
    public FrameReading? Measure(IReadOnlyCollection<int> pids) => pids.Count == 0 ? null : LocalRunning ? _local!.Measure(pids) : AskService(pids)?.Reading;

    private FpsProtocol.Answer? AskService(IReadOnlyCollection<int> pids)
    {
        // Only after the in-process session has given up; a missing service is retried every 30 s.
        if (LocalRunning || (!LocalDenied && LocalError == null)) return null;
        lock (_gate)
        {
            if (!_serviceUp && DateTimeOffset.UtcNow < _serviceRetry) return null;
            var answer = FpsServiceClient.Query(FpsProtocol.PipeName, pids);
            _serviceUp = answer?.Running == true;
            if (!_serviceUp) _serviceRetry = DateTimeOffset.UtcNow.AddSeconds(30);
            return _serviceUp ? answer : null;
        }
    }

    public void Dispose() => _local?.Dispose();
}

/// <summary>Client side of <see cref="FpsProtocol"/>.</summary>
internal static class FpsServiceClient
{
    /// <summary>The service's answer, or null when there is no service, it is not EmberDeck's system service, or it
    /// does not answer within a second.</summary>
    internal static FpsProtocol.Answer? Query(string pipeName, IReadOnlyCollection<int> pids)
    {
        try
        {
            using var pipe = new NamedPipeClientStream(".", pipeName, PipeDirection.InOut, PipeOptions.Asynchronous);
            pipe.Connect(150);
            if (!OwnedBySystem(pipe)) return null;
            using var writer = new StreamWriter(pipe, new System.Text.UTF8Encoding(false), 4096, true) { AutoFlush = true };
            using var reader = new StreamReader(pipe, new System.Text.UTF8Encoding(false), false, 8192, true);
            writer.WriteLine(FpsProtocol.Request(pids));
            var read = reader.ReadLineAsync();
            return read.Wait(TimeSpan.FromSeconds(1)) ? FpsProtocol.ParseResponse(read.Result) : null;
        }
        catch (Exception ex) when (ex is TimeoutException or IOException or UnauthorizedAccessException or InvalidOperationException or AggregateException) { return null; }
    }

    /// <summary>Asks the service to publish the CPU temperature (<see cref="FpsProtocol.TemperatureRequest"/>) and waits
    /// up to 1.5 s until a current value is in the registry. False without a (current) service; an older service
    /// publishes all the time anyway.</summary>
    internal static bool AskTemperature(string pipeName)
    {
        try
        {
            using var pipe = new NamedPipeClientStream(".", pipeName, PipeDirection.InOut, PipeOptions.Asynchronous);
            pipe.Connect(150);
            if (!OwnedBySystem(pipe)) return false;
            using var writer = new StreamWriter(pipe, new System.Text.UTF8Encoding(false), 256, true) { AutoFlush = true };
            using var reader = new StreamReader(pipe, new System.Text.UTF8Encoding(false), false, 256, true);
            writer.WriteLine(FpsProtocol.TemperatureRequest);
            var read = reader.ReadLineAsync();
            return read.Wait(TimeSpan.FromSeconds(1.5)) && read.Result == FpsProtocol.TemperatureAnswer;
        }
        catch (Exception ex) when (ex is TimeoutException or IOException or UnauthorizedAccessException or InvalidOperationException or AggregateException) { return false; }
    }

    /// <summary>Only a pipe owned by LocalSystem or the Administrators group (the EmberDeck service) may answer; a
    /// normal user's program that created the name first is ignored.</summary>
    internal static bool OwnedBySystem(NamedPipeClientStream pipe)
    {
        var owner = pipe.GetAccessControl().GetOwner(typeof(SecurityIdentifier)) as SecurityIdentifier;
        return owner != null && (owner.IsWellKnown(WellKnownSidType.LocalSystemSid) || owner.IsWellKnown(WellKnownSidType.BuiltinAdministratorsSid));
    }
}
