using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using EmberDeck.Services;
using Microsoft.Win32.SafeHandles;

namespace EmberDeck.Agents;

/// <summary>Shared process helpers of the agent adapters: a time-limited run that ends the whole process tree when it
/// hangs, the search for an agent CLI on the PATH, and the Windows job object that ends EmberDeck's own helper
/// processes together with EmberDeck (also after a crash).</summary>
internal static class AgentProcesses
{
    public sealed record Result(int ExitCode, string Output, string Errors);

    /// <summary>Where a program runs that only answers or signs in: a folder nobody but Windows writes to. It could read settings
    /// of the folder it runs in, and EmberDeck may have been started in any.</summary>
    public static string NeutralFolder => Environment.SystemDirectory;

    /// <summary>How long the output of a process that has ended is waited for: its own is there at once, only a child it left
    /// behind can still hold it open.</summary>
    private static readonly TimeSpan OutputGrace = TimeSpan.FromSeconds(3);

    /// <summary>Starts the process, reads stdout and stderr, and waits at most <paramref name="timeout"/>. A process that
    /// takes longer is ended with its child processes, so a hanging CLI never piles up in the background; the same goes for
    /// children that still hold the output of one that has ended, but the answer does not wait for them.</summary>
    public static async Task<Result> RunAsync(ProcessStartInfo start, TimeSpan timeout, string? input = null, CancellationToken cancel = default)
    {
        start.UseShellExecute = false; start.RedirectStandardOutput = true; start.RedirectStandardError = true;
        // All of them write UTF-8 (Codex, Claude Code, winget, Configure-Claude.ps1); without this it is the code page of Windows.
        start.StandardOutputEncoding ??= Encoding.UTF8; start.StandardErrorEncoding ??= Encoding.UTF8;
        if (input != null) { start.RedirectStandardInput = true; start.StandardInputEncoding ??= new UTF8Encoding(false); }
        if (start.WorkingDirectory.Length == 0) start.WorkingDirectory = NeutralFolder;
        var began = Stopwatch.GetTimestamp();
        using var process = Process.Start(start) ?? throw new IOException("Prozess konnte nicht gestartet werden.");
        ChildProcessJob.Shared.Assign(process);
        // Children cannot be found any more once their parent has ended; this job knows them.
        var family = new ChildProcessJob(endOnClose: false);
        family.Assign(process);
        StringBuilder output = new(), errors = new();
        var reading = Task.WhenAll(ReadAsync(process.StandardOutput, output), ReadAsync(process.StandardError, errors));
        try
        {
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            limit.CancelAfter(timeout);
            if (input != null) { await process.StandardInput.WriteAsync(input.AsMemory(), limit.Token); process.StandardInput.Close(); }
            await process.WaitForExitAsync(limit.Token);
            await Task.WhenAny(reading, Task.Delay(OutputGrace, limit.Token));
        }
        catch (Exception ex) when (ex is OperationCanceledException or IOException)
        {
            Kill(process); family.End(); family.Dispose();
            if (cancel.IsCancellationRequested) throw;
            throw new TimeoutException("Der Prozess hat nicht rechtzeitig geantwortet und wurde beendet.", ex);
        }
        EndRestAsync(family, reading, timeout - Stopwatch.GetElapsedTime(began)).Forget("agent-run");
        return new(process.ExitCode, Text(output), Text(errors));

        static string Text(StringBuilder text) { lock (text) return text.ToString(); }
    }
    private static async Task ReadAsync(StreamReader reader, StringBuilder text)
    {
        var part = new char[4096];
        try { while (await reader.ReadAsync(part.AsMemory(), CancellationToken.None) is > 0 and var read) lock (text) text.Append(part, 0, read); }
        catch (Exception ex) when (ex is IOException or ObjectDisposedException or InvalidOperationException) { /* the pipe broke with the process: what came until then counts */ }
    }
    /// <summary>Children that still hold the output get the rest of the time limit, then they end.</summary>
    private static async Task EndRestAsync(ChildProcessJob family, Task reading, TimeSpan rest)
    {
        using (family)
            if (await Task.WhenAny(reading, Task.Delay(rest > TimeSpan.Zero ? rest : TimeSpan.Zero)) != reading) family.End();
    }

    /// <summary>Ends the process and its children; one that already exited is fine.</summary>
    public static void Kill(Process process)
    {
        try { if (!process.HasExited) process.Kill(true); }
        catch (Exception ex) when (ex is InvalidOperationException or Win32Exception or NotSupportedException) { /* already ended or ending: nothing left to stop */ }
    }

    /// <summary>The folders of a search path, each once. Relative entries (".", "bin") are skipped: they would resolve against
    /// whatever folder EmberDeck runs in; and those of a network or a device ("\\server", "\\?\", "\\.\"): no installer puts a
    /// program there, and asking for one would log in to that server.</summary>
    public static IEnumerable<string> Entries(string? path) =>
        (path ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(entry => Path.IsPathFullyQualified(entry) && entry[0] is not ('\\' or '/')).Distinct(StringComparer.OrdinalIgnoreCase);
}

/// <summary>When the host checks the agents again on its own (Codex app server, Claude sign-in, Claude limits): every
/// 60 s, but only while something needs the data: an agent or limits widget or the KI-Center is shown ("agents" demand),
/// or a task EmberDeck started is still running. Otherwise only on start, on wake-up and on "Aktualisieren".</summary>
internal static class AgentSchedule
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(60);
    public static bool ProbeDue(DateTimeOffset now, DateTimeOffset lastProbe, bool shown, bool ownWork) => (shown || ownWork) && now - lastProbe > Interval;
}

/// <summary>Bundles bursts of signals (agent "Changed" events while text streams in, Home Assistant control changes)
/// into at most one action per interval: the first signal is handled at once, the ones that follow within the interval
/// once at its end. The interval counts the time that really passes: a PC clock set back would otherwise hold every
/// update back for as long as it was set back.</summary>
internal sealed class Coalescer(TimeSpan interval, Action action, TimeProvider? time = null)
{
    private readonly TimeProvider _time = time ?? TimeProvider.System;
    private readonly object _gate = new();
    private bool _queued;
    private long? _last;
    public void Signal()
    {
        TimeSpan wait;
        lock (_gate)
        {
            if (_queued) return;
            _queued = true;
            wait = _last is { } last ? interval - _time.GetElapsedTime(last) : TimeSpan.Zero;
        }
        if (wait <= TimeSpan.Zero) Run();
        else _ = RunLaterAsync(wait);
    }
    private async Task RunLaterAsync(TimeSpan wait)
    {
        await Task.Delay(wait, _time).ConfigureAwait(false);
        Run();
    }
    private void Run()
    {
        lock (_gate) { _queued = false; _last = _time.GetTimestamp(); }
        action();
    }
}

/// <summary>Remembers where an agent CLI was found, so the 2-second update does not search the PATH every time. The
/// adapters renew it on start, on "Aktualisieren" and after a failed start.</summary>
internal sealed class ExecutableCache(Func<string?> find, TimeSpan lifetime)
{
    private readonly object _gate = new();
    private string? _path;
    private DateTimeOffset _foundAt = DateTimeOffset.MinValue;
    public string? Get(bool renew = false)
    {
        lock (_gate)
        {
            if (renew || DateTimeOffset.UtcNow - _foundAt > lifetime) { _path = find(); _foundAt = DateTimeOffset.UtcNow; }
            return _path;
        }
    }
}

/// <summary>A Windows job object with "kill on job close": every process assigned to it ends when the last handle
/// closes, which the system does when EmberDeck exits for any reason (a crash or the task manager included). Only
/// EmberDeck's own helper processes (agent servers, headless tasks, probes) are assigned, never programs the user
/// starts (launcher entries, games, the Claude terminal).</summary>
internal sealed class ChildProcessJob : IDisposable
{
    public static ChildProcessJob Shared { get; } = new();
    private readonly SafeFileHandle? _job;

    /// <param name="endOnClose">False: closing it leaves the processes alone, only <see cref="End"/> ends them.</param>
    public ChildProcessJob(bool endOnClose = true)
    {
        var handle = CreateJobObject(IntPtr.Zero, null);
        if (handle.IsInvalid) { handle.Dispose(); return; }
        if (!endOnClose) { _job = handle; return; }
        var info = new ExtendedLimitInformation { BasicLimitInformation = new BasicLimitInformation { LimitFlags = KillOnJobClose } };
        var size = Marshal.SizeOf<ExtendedLimitInformation>();
        var buffer = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(info, buffer, false);
            if (!SetInformationJobObject(handle, ExtendedLimitInformationClass, buffer, (uint)size)) { handle.Dispose(); return; }
        }
        finally { Marshal.FreeHGlobal(buffer); }
        _job = handle;
    }

    /// <summary>Assigns the process; false when Windows refuses (then it only ends on a normal exit, as before).</summary>
    public bool Assign(Process process)
    {
        if (_job == null) return false;
        try { return AssignProcessToJobObject(_job, process.Handle); }
        catch (Exception ex) when (ex is InvalidOperationException or Win32Exception) { return false; }
    }

    /// <summary>Ends every process in it, also those its processes started.</summary>
    public void End() { if (_job is { IsClosed: false }) TerminateJobObject(_job, 1); }

    public void Dispose() => _job?.Dispose();

    private const uint KillOnJobClose = 0x2000;
    private const int ExtendedLimitInformationClass = 9;
    [StructLayout(LayoutKind.Sequential)]
    private struct BasicLimitInformation
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct IoCounters { public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount; }
    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedLimitInformation
    {
        public BasicLimitInformation BasicLimitInformation;
        public IoCounters IoInfo;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern SafeFileHandle CreateJobObject(IntPtr attributes, string? name);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetInformationJobObject(SafeFileHandle job, int infoClass, IntPtr info, uint length);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool AssignProcessToJobObject(SafeFileHandle job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool TerminateJobObject(SafeFileHandle job, uint exitCode);
}
