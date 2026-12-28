using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture.Interop;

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
