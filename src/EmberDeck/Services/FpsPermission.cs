using System.Diagnostics;

namespace EmberDeck.Services;

/// <summary>
/// "FPS freischalten" for an installation just for one user, after the interface has explained it (FpsPermit.tsx):
/// Windows asks (UAC) whether this account may join "Performance Log Users" (S-1-5-32-559), which allows the FPS
/// measurement from the next sign-in on and stays until it is removed by hand, also after uninstalling. The answer is the
/// membership the elevated script reads back by SID (FpsService.PermitScript), not just "the prompt was confirmed".
/// </summary>
internal static class FpsPermission
{
    /// <summary>Answers to the interface ("fps.permit"): in the group (effective after signing in again), the Windows
    /// confirmation was declined, or no answer within the time limit (the result shows after signing in again).
    /// A membership Windows refused, or a prompt that could not be shown, throws with a message instead.</summary>
    internal const string Member = "member", Declined = "declined", Pending = "pending";
    internal static readonly TimeSpan Wait = TimeSpan.FromSeconds(60);

    internal static Task<string> RequestAsync() =>
        RequestAsync(Start, System.Security.Principal.WindowsIdentity.GetCurrent().User?.Value ?? throw new InvalidOperationException("Windows nennt das angemeldete Konto nicht."), Wait);

    /// <param name="start">Starts the process and returns its exit code (throws like Process.Start: Win32Exception 1223 when the prompt is declined).</param>
    internal static async Task<string> RequestAsync(Func<ProcessStartInfo, Task<int>> start, string sid, TimeSpan wait)
    {
        var encoded = Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(FpsService.PermitScript(sid)));
        var info = new ProcessStartInfo(AppPaths.PowerShell, $"-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand {encoded}") { UseShellExecute = true, Verb = "runas" };
        Task<int> exit;
        try { exit = start(info); }
        catch (System.ComponentModel.Win32Exception ex) when (ex.NativeErrorCode == 1223) { return Declined; }
        // Anything else (a Windows policy, a missing PowerShell) used to count as "declined" without a word.
        catch (System.ComponentModel.Win32Exception ex) { Log.Error("fps-permit", ex); throw new InvalidOperationException("Windows konnte die Freigabe nicht anfragen."); }
        int code;
        try { code = await exit.WaitAsync(wait); }
        catch (TimeoutException) { return Pending; } // still working: the person sees the result after signing in again
        if (code != 0)
            throw new InvalidOperationException("Windows hat dieses Konto nicht in die Gruppe „Leistungsprotokollbenutzer“ aufgenommen (bei manchen Microsoft- oder Arbeitskonten). Alternative: EmberDeck für alle Benutzer installieren, dann misst der EmberDeck-Dienst die FPS ohne diese Gruppe.");
        return Member;
    }

    /// <summary>Not async: an error of Process.Start (prompt declined) has to reach the caller right away.</summary>
    private static Task<int> Start(ProcessStartInfo info)
    {
        var process = Process.Start(info) ?? throw new InvalidOperationException("Windows konnte die Freigabe nicht anfragen.");
        return Finished(process);
        static async Task<int> Finished(Process process)
        {
            using (process) { await process.WaitForExitAsync(); return process.ExitCode; }
        }
    }
}
