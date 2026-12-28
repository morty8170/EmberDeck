using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>synchapi.h: exact waiting, and the one clock of pictures and sound.</summary>
internal static class SynchApi
{
    /// <summary>The performance counter in units of 100 ns: the clock of SystemRelativeTime (pictures) and of the sound packets.
    /// It never jumps, unlike the time of day.</summary>
    public static long Now => Stopwatch.Frequency == TimeSpan.TicksPerSecond ? Stopwatch.GetTimestamp() : (long)((Int128)Stopwatch.GetTimestamp() * TimeSpan.TicksPerSecond / Stopwatch.Frequency);

    /// <summary>CreateWaitableTimerEx(CREATE_WAITABLE_TIMER_HIGH_RESOLUTION): waits to within a millisecond without making the
    /// clock of the whole PC faster. For one thread.</summary>
    public sealed class PreciseTimer : WaitHandle
    {
        public PreciseTimer()
        {
            var handle = CreateWaitableTimerExW(0, null, 2, 0x1F0003 /* TIMER_ALL_ACCESS */);
            if (handle.IsInvalid) throw new Win32Exception();
            SafeWaitHandle = handle;
        }
        /// <summary>Waits until <see cref="Now"/> has reached <paramref name="at"/>, but never longer than a second: a wrong time must
        /// not stop a thread for good. True when the time is reached.</summary>
        public bool WaitUntil(long at)
        {
            var left = at - Now;
            if (left > 0)
            {
                var relative = -Math.Min(left, TimeSpan.TicksPerSecond);
                if (!SetWaitableTimer(SafeWaitHandle, in relative, 0, 0, 0, false)) throw new Win32Exception();
                WaitOne(1100);
            }
            return Now >= at;
        }
    }

    [DllImport("kernel32.dll", ExactSpelling = true, SetLastError = true, CharSet = CharSet.Unicode), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern SafeWaitHandle CreateWaitableTimerExW(nint security, string? name, uint flags, uint access);
    [DllImport("kernel32.dll", ExactSpelling = true, SetLastError = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWaitableTimer(SafeWaitHandle timer, in long due, int period, nint routine, nint state, [MarshalAs(UnmanagedType.Bool)] bool resume);
}

/// <summary>shlobj_core.h.</summary>
internal static class ShlObj
{
    public static readonly Guid Pictures = new("33e28130-4e1e-4676-835a-98395c3bc3bb"), Videos = new("18989b1d-99b5-455b-841c-ab7c74e4ddfc");

    /// <summary>SHGetKnownFolderPath: where Windows keeps it, also after it was moved (another drive, OneDrive). Null when there is none.</summary>
    public static string? KnownFolder(Guid folder)
    {
        var result = SHGetKnownFolderPath(in folder, 0, 0, out var text);
        try { return result == 0 && Marshal.PtrToStringUni(text) is { Length: > 0 } path ? path : null; }
        finally { Marshal.FreeCoTaskMem(text); }
    }
    [DllImport("shell32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int SHGetKnownFolderPath(in Guid folder, uint flags, nint token, out nint path);
}

/// <summary>timeapi.h.</summary>
internal static class TimeApi
{
    /// <summary>timeBeginPeriod(1) until it is disposed: Windows wakes this program to the millisecond instead of every 15.6 ms. It costs
    /// power, so only for a moment. Null when Windows refuses.</summary>
    public static IDisposable? Fine() => timeBeginPeriod(1) == 0 ? new Period() : null;
    private sealed class Period : IDisposable
    {
        private int _ended;
        public void Dispose() { if (Interlocked.Exchange(ref _ended, 1) == 0) _ = timeEndPeriod(1); }
    }
    [DllImport("winmm.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern uint timeBeginPeriod(uint milliseconds);
    [DllImport("winmm.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern uint timeEndPeriod(uint milliseconds);
}
