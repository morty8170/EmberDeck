using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace EmberDeck.Agents;

/// <summary>Shared process helpers of the agent adapters: a time-limited run that ends the whole process tree when it
/// hangs, the search for an agent CLI on the PATH, and the Windows job object that ends EmberDeck's own helper
/// processes together with EmberDeck (also after a crash).</summary>
internal static class AgentProcesses
{
    public sealed record Result(int ExitCode, string Output, string Errors);

    /// <summary>Starts the process, reads stdout and stderr, and waits at most <paramref name="timeout"/>. A process that
    /// takes longer is ended with its child processes, so a hanging CLI never piles up in the background.</summary>
    public static async Task<Result> RunAsync(ProcessStartInfo start, TimeSpan timeout, string? input = null, CancellationToken cancel = default)
    {
        start.UseShellExecute = false; start.RedirectStandardOutput = true; start.RedirectStandardError = true;
        if (input != null) start.RedirectStandardInput = true;
        using var process = Process.Start(start) ?? throw new IOException("Prozess konnte nicht gestartet werden.");
        ChildProcessJob.Shared.Assign(process);
        var output = process.StandardOutput.ReadToEndAsync(CancellationToken.None);
        var errors = process.StandardError.ReadToEndAsync(CancellationToken.None);
        try
        {
            if (input != null) { await process.StandardInput.WriteAsync(input); process.StandardInput.Close(); }
            await process.WaitForExitAsync(cancel).WaitAsync(timeout, cancel);
        }
        catch (Exception ex) when (ex is TimeoutException or OperationCanceledException or IOException)
        {
            Kill(process);
            throw ex is OperationCanceledException ? ex : new TimeoutException("Der Prozess hat nicht rechtzeitig geantwortet und wurde beendet.", ex);
        }
        return new(process.ExitCode, await output, await errors);
    }

    /// <summary>Ends the process and its children; one that already exited is fine.</summary>
    public static void Kill(Process process)
    {
        try { if (!process.HasExited) process.Kill(true); }
        catch (Exception ex) when (ex is InvalidOperationException or Win32Exception or NotSupportedException) { /* already ended or ending: nothing left to stop */ }
    }

    /// <summary>The first existing <paramref name="fileName"/> among the fixed candidates and the PATH entries. Relative
    /// PATH entries (".", "bin") are skipped: they would resolve against whatever folder EmberDeck runs in.</summary>
    public static string? Find(IEnumerable<string> candidates, string? path, string fileName) =>
        candidates.Concat((path ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Where(Path.IsPathFullyQualified).Select(entry => Path.Combine(entry, fileName)))
            .FirstOrDefault(File.Exists);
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

    public ChildProcessJob()
    {
        var handle = CreateJobObject(IntPtr.Zero, null);
        if (handle.IsInvalid) { handle.Dispose(); return; }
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
}
