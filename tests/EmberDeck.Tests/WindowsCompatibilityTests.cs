using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Windows and hardware compatibility of the host: manifest, panel window, power actions, DDC/CI brightness,
/// OLED start. Tests with windows use hidden throw-away windows of this test process only; nothing on the desktop is
/// switched off, moved or hooked.</summary>
[Collection("Desktop windows")]
public sealed class WindowsCompatibilityTests
{
    internal static void RunSta(Action action)
    {
        Exception? failure = null;
        var thread = new Thread(() =>
        {
            try { action(); }
            catch (Exception ex) { failure = ex; }
            finally { Dispatcher.CurrentDispatcher.InvokeShutdown(); }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        Assert.True(thread.Join(TimeSpan.FromSeconds(30)), "STA test thread hung");
        if (failure != null) throw new Xunit.Sdk.XunitException("STA thread failed: " + failure);
    }

    /// <summary>Lets the window's message loop run until the condition holds (or 3 s pass).</summary>
    internal static void PumpUntil(Func<bool> done)
    {
        var until = DateTime.UtcNow.AddSeconds(3);
        while (!done() && DateTime.UtcNow < until)
        {
            var frame = new DispatcherFrame();
            Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, () => frame.Continue = false);
            Dispatcher.PushFrame(frame);
            if (!done()) Thread.Sleep(20);
        }
    }

    internal static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "installer", "EmberDeck.iss"))) dir = dir.Parent;
        return dir?.FullName ?? throw new DirectoryNotFoundException("Repository nicht gefunden.");
    }

    [Fact]
    public void ManifestDeclaresWindows10And11()
    {
        var manifest = System.Xml.Linq.XDocument.Load(Path.Combine(RepositoryRoot(), "src", "EmberDeck", "app.manifest"));
        var ids = manifest.Descendants().Where(e => e.Name.LocalName == "supportedOS").Select(e => (string?)e.Attribute("Id")).ToArray();
        Assert.Contains("{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}", ids);
    }

    /// <summary>"Bildschirme aus" goes to EmberDeck's own window as a posted message (no broadcast that waits for every
    /// window on the PC). The throw-away window's hook takes the message itself, so the displays stay on.</summary>
    [Fact]
    public void ScreensOffIsPostedToTheOwnWindowOnly()
    {
        Assert.False(PowerService.DisplayOff(IntPtr.Zero));
        RunSta(() =>
        {
            var window = new Window { WindowStyle = WindowStyle.None, ShowInTaskbar = false, Width = 50, Height = 50 };
            var handle = new WindowInteropHelper(window).EnsureHandle();
            var seen = 0;
            HwndSource.FromHwnd(handle)!.AddHook((IntPtr _, int message, IntPtr wParam, IntPtr lParam, ref bool handled) =>
            {
                if (message == PowerService.WmSysCommand && (wParam.ToInt64() & 0xFFF0) == PowerService.ScMonitorPower) { handled = true; seen++; Assert.Equal(2, lParam.ToInt64()); }
                return IntPtr.Zero;
            });
            var watch = System.Diagnostics.Stopwatch.StartNew();
            Assert.True(PowerService.DisplayOff(handle));
            Assert.True(watch.ElapsedMilliseconds < 500, "posting must not wait for other windows");
            PumpUntil(() => seen > 0);
            Assert.Equal(1, seen);
            window.Close();
        });
    }

    /// <summary>Panels smaller than the window-mode minimum (portrait 600 × 1024, bar panels 1280 × 400, small panels at
    /// high scaling) are covered completely in full screen.</summary>
    [Theory]
    // Portrait narrower than 800 (kept below the test machine's largest window size, which a test process without
    // per-monitor scaling sees reduced) and a bar panel lower than 480.
    [InlineData(600, 700)]
    [InlineData(1280, 400)]
    public void FullScreenCoversPanelsBelowTheWindowMinimum(int width, int height)
    {
        RunSta(() =>
        {
            var window = new Window { WindowStyle = WindowStyle.None, ShowInTaskbar = false, Width = 1280, Height = 760, MinWidth = 800, MinHeight = 480 };
            var handle = new WindowInteropHelper(window).EnsureHandle();
            var panel = new MonitorInfo("panel", @"\\.\DISPLAY9", false, 0, 0, width, height);
            MonitorService.Place(window, panel);
            Assert.True(MonitorService.Fits(handle, panel), $"the window must cover the panel exactly, is {window.ActualWidth} × {window.ActualHeight}, max track {System.Windows.Forms.SystemInformation.MaxWindowTrackSize}");
            window.Close();
        });
    }

    /// <summary>A slider sends many values while a slow DDC/CI monitor handles one: never two commands at once for the same
    /// monitor, and the newest value is the last one sent (values in between are skipped).</summary>
    [Fact]
    public async Task BrightnessChangesRunOneAtATimeAndTheNewestWins()
    {
        var sent = new List<(string Id, uint Value)>();
        var running = 0; var overlap = false;
        using var gate = new SemaphoreSlim(0);
        var queue = new BrightnessQueue((id, value) =>
        {
            if (id == "a" && Interlocked.Increment(ref running) > 1) overlap = true;
            lock (sent) sent.Add((id, value));
            if (value == 10) gate.Wait(TimeSpan.FromSeconds(5));
            if (id == "a") Interlocked.Decrement(ref running);
            return value;
        });
        var first = queue.SetAsync("a", 10);
        await WaitForAsync(() => { lock (sent) return sent.Count == 1; });
        var second = queue.SetAsync("a", 20);
        var third = queue.SetAsync("a", 30);
        var other = queue.SetAsync("b", 55); // another monitor does not wait
        Assert.Equal(55u, await other.WaitAsync(TimeSpan.FromSeconds(5)));
        gate.Release();
        Assert.Equal(10u, await first.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal(30u, await second.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal(30u, await third.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.False(overlap);
        Assert.Equal([10u, 30u], sent.Where(s => s.Id == "a").Select(s => s.Value).ToArray());
        // Errors reach the caller and do not block the next value.
        var failing = new BrightnessQueue((_, v) => v == 1 ? throw new InvalidOperationException("Monitor lehnt DDC/CI-Helligkeitsänderung ab.") : v);
        await Assert.ThrowsAsync<InvalidOperationException>(() => failing.SetAsync("a", 1));
        Assert.Equal(2u, await failing.SetAsync("a", 2).WaitAsync(TimeSpan.FromSeconds(5)));
    }

    /// <summary>The OLED start waits on the thread pool: the dashboard thread is free right away, and an error still comes
    /// back readable.</summary>
    [Fact]
    public async Task OledStartDoesNotHoldTheCallingThread()
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        var start = OledSession.OpenAsync("no-such-monitor", 0x4F, false);
        var returnedAfter = watch.ElapsedMilliseconds;
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => start);
        Assert.Contains("Monitor ist nicht angeschlossen", error.Message);
        Assert.True(returnedAfter < 1000, $"the call blocked for {returnedAfter} ms");
    }

    internal static async Task WaitForAsync(Func<bool> condition)
    {
        var until = DateTime.UtcNow.AddSeconds(5);
        while (!condition()) { Assert.True(DateTime.UtcNow < until, "condition not reached"); await Task.Delay(10); }
    }
}
