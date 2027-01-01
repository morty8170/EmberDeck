using System.ComponentModel;
using System.Diagnostics;
using System.Text;

namespace EmberDeck.Agents;

/// <summary>A started Codex app server: its two streams and its process. A test simulates one with a pair of streams and no
/// process.</summary>
/// <param name="end">Tests: what ends the simulated server.</param>
/// <param name="ended">Tests: whether it ended although its output is still open.</param>
internal sealed class CodexServer(TextReader output, TextWriter input, Process? process = null, Action? end = null, Func<bool>? ended = null) : IDisposable
{
    /// <summary>What Codex writes.</summary>
    public TextReader Output => output;
    /// <summary>What EmberDeck sends.</summary>
    public TextWriter Input => input;
    public bool Ended
    {
        get
        {
            try { return ended?.Invoke() == true || process?.HasExited == true; }
            catch (InvalidOperationException) { return true; /* disposed: it was replaced by a newer one */ }
        }
    }

    internal static ProcessStartInfo Command(string executable)
    {
        var start = new ProcessStartInfo(executable) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = AgentProcesses.NeutralFolder, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            // Codex speaks UTF-8; without this a program without a console takes the code page of Windows ("PrÃ¼fe").
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8, StandardInputEncoding = new UTF8Encoding(false) };
        start.ArgumentList.Add("app-server"); start.ArgumentList.Add("--listen"); start.ArgumentList.Add("stdio://");
        return start;
    }
    public static CodexServer Start(string executable)
    {
        var process = Process.Start(Command(executable)) ?? throw new IOException("Codex App Server konnte nicht gestartet werden.");
        ChildProcessJob.Shared.Assign(process);
        _ = DrainErrorsAsync(process);
        return new(process.StandardOutput, process.StandardInput, process);
    }
    private static async Task DrainErrorsAsync(Process process)
    {
        try { while (await process.StandardError.ReadLineAsync() != null) { } }
        catch (Exception ex) when (ex is IOException or InvalidOperationException or ObjectDisposedException) { /* the server ended: nothing left to drain */ }
    }

    public void Kill()
    {
        end?.Invoke();
        if (process != null) AgentProcesses.Kill(process);
    }
    public async Task EndAsync(CancellationToken cancel)
    {
        Kill();
        try { if (process != null) await process.WaitForExitAsync(cancel); }
        catch (Exception ex) when (ex is InvalidOperationException or Win32Exception) { /* it is gone already */ }
    }
    public void Dispose() => process?.Dispose();
}
