using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services.Report;

/// <summary>A short measurement of EmberDeck and its WebView2 processes, taken only while a report is built: CPU over
/// about 2 s (share of the whole PC), memory, handles, GDI and USER objects of the host, the WebView2 processes' memory,
/// the uptime and the current update pace. At most about 2.5 s, cancellable, never throws (a value it cannot read stays
/// null).</summary>
internal static class PerfSnapshot
{
    internal static readonly TimeSpan Window = TimeSpan.FromSeconds(2);

    /// <param name="environment">The WebView2 environment, to find its processes. Read on the caller's thread (the
    /// interface thread, where the environment lives); everything else runs in the background.</param>
    /// <param name="time">The clock of <see cref="Window"/> (tests bring their own).</param>
    public static async Task<PerfFacts> CaptureAsync(CoreWebView2Environment? environment, CancellationToken cancel, TimeProvider? time = null)
    {
        int[] webViews = [];
        try { webViews = environment?.GetProcessInfos().Select(p => p.ProcessId).Where(id => id > 0 && id != Environment.ProcessId).Distinct().ToArray() ?? []; }
        catch (Exception ex) when (ex is InvalidOperationException or COMException or ObjectDisposedException or UnauthorizedAccessException) { Log.Swallow("perf-webview", ex); }
        try { return await Task.Run(() => MeasureAsync(webViews, time ?? TimeProvider.System, cancel), CancellationToken.None).ConfigureAwait(false); }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Warn("perf-snapshot", ex);
            return new PerfFacts(null, null, null, null, null, null, webViews.Length, null, Uptime(), HostSchedule.CurrentPace);
        }
    }

    private static async Task<PerfFacts> MeasureAsync(int[] webViews, TimeProvider time, CancellationToken cancel)
    {
        using var host = Process.GetCurrentProcess();
        var pids = new[] { Environment.ProcessId }.Concat(webViews).ToArray();
        var before = pids.ToDictionary(id => id, Cpu);
        var started = time.GetTimestamp();
        double? cpu = null;
        try
        {
            await Task.Delay(Window, time, cancel).ConfigureAwait(false);
            var elapsed = time.GetElapsedTime(started).TotalMilliseconds;
            double used = 0;
            foreach (var id in pids)
                if (before[id] is { } start && Cpu(id) is { } end && end >= start) used += (end - start).TotalMilliseconds;
            if (elapsed > 0) cpu = Math.Round(Math.Min(100, used / (elapsed * Environment.ProcessorCount) * 100), 1);
        }
        catch (OperationCanceledException) { /* cancelled: the report goes on without the CPU share */ }
        host.Refresh();
        double? webViewMemory = null;
        foreach (var id in webViews)
            if (WorkingSet(id) is { } bytes) webViewMemory = (webViewMemory ?? 0) + bytes / 1048576d;
        return new PerfFacts(
            cpu,
            Round(Try<double?>(() => host.WorkingSet64 / 1048576d)),
            Round(Try<double?>(() => host.PrivateMemorySize64 / 1048576d)),
            Try<int?>(() => host.HandleCount),
            Gui(host, 0),
            Gui(host, 1),
            webViews.Length,
            Round(webViewMemory),
            Uptime(),
            HostSchedule.CurrentPace);
    }

    /// <summary>The process's processor time so far; null when it has ended or may not be read.</summary>
    private static TimeSpan? Cpu(int id)
    {
        try { using var process = Process.GetProcessById(id); return process.TotalProcessorTime; }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception or NotSupportedException) { return null; /* ended meanwhile or not ours to read: left out */ }
    }

    private static long? WorkingSet(int id)
    {
        try { using var process = Process.GetProcessById(id); return process.WorkingSet64; }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception or NotSupportedException) { return null; /* ended meanwhile: left out */ }
    }

    /// <summary>GDI (0) or USER (1) objects of the host (GetGuiResources).</summary>
    private static int? Gui(Process host, uint kind)
    {
        try { var count = GetGuiResources(host.Handle, kind); return count == 0 ? null : (int)count; }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception or NotSupportedException) { return null; /* no handle: the value stays empty */ }
    }

    private static double Uptime()
    {
        try { using var host = Process.GetCurrentProcess(); return Math.Round((DateTime.Now - host.StartTime).TotalMinutes, 1); }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception or NotSupportedException) { return Math.Round(Environment.TickCount64 / 60000d, 1); /* the PC's uptime as an upper bound */ }
    }

    private static T? Try<T>(Func<T?> read)
    {
        try { return read(); }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception or NotSupportedException) { return default; /* that value stays empty */ }
    }

    private static double? Round(double? value) => value is { } v ? Math.Round(v, 1) : null;

    [DllImport("user32.dll")] private static extern uint GetGuiResources(IntPtr process, uint flags);
}
