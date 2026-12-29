using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Windows.Interop;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Tests that open real windows on their own UI thread run alone: next to many parallel tests a slow CI
/// machine needed longer than the overlay's five-second start limit.</summary>
[CollectionDefinition("Desktop windows", DisableParallelization = true)]
public sealed class DesktopWindowsCollection;

[Collection("Desktop windows")]
public sealed class OledTests
{
    [Fact]
    public void HeartbeatIsLostOnlyAfterFiveSecondsWithoutABeat()
    {
        long now = 1_000;
        var heartbeat = new OledHeartbeat(() => now);
        Assert.False(heartbeat.Lost);
        now += 5_000; Assert.False(heartbeat.Lost);
        heartbeat.Beat(); now += 4_999; Assert.False(heartbeat.Lost);
        now += 2; Assert.True(heartbeat.Lost);
        heartbeat.Beat(); Assert.False(heartbeat.Lost);
    }

    /// <summary>A screenshot of a protected screen is not a black picture (0.36). The window is only created, never shown.</summary>
    [Fact]
    public void The_black_window_stays_out_of_captures()
    {
        uint affinity = 0;
        var asked = false;
        var thread = new Thread(() =>
        {
            var overlay = new OledOverlay("none", 'O', false, new OledHeartbeat(() => 0));
            var window = new System.Windows.Interop.WindowInteropHelper(overlay).EnsureHandle();
            asked = GetWindowDisplayAffinity(window, out affinity);
            overlay.Close();
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        Assert.Equal((true, OledOverlay.ExcludeFromCapture), (asked, affinity));
    }
    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool GetWindowDisplayAffinity(nint window, out uint affinity);

    /// <summary>The hint on the black screen starts in the middle, keeps moving and never leaves the screen.</summary>
    [Fact]
    public void HintDriftsAndStaysOnScreen()
    {
        var drift = new OledDrift();
        var start = drift.Step(1920, 1080, 600, 110);
        Assert.Equal((660d, 485d), start);
        var seen = new HashSet<(double, double)> { start };
        for (var i = 0; i < 5_000; i++)
        {
            var (x, y) = drift.Step(1920, 1080, 600, 110);
            Assert.InRange(x, 0, 1320); Assert.InRange(y, 0, 970);
            seen.Add((x, y));
        }
        Assert.True(seen.Count > 4_000, "the hint should not rest on the same place");
        // A hint wider than the screen sticks to the left edge instead of moving off screen.
        var narrow = new OledDrift(); narrow.Step(300, 200, 600, 110);
        Assert.Equal(0, narrow.Step(300, 200, 600, 110).X);
    }

    /// <summary>The black window runs on its own thread in this process (no second EmberDeck.exe that Windows application
    /// control could block). A failure on that thread comes back to the caller as a readable error instead of taking
    /// the process down, and the next attempt works the same way.</summary>
    [Fact]
    public void OverlayFailureComesBackAsReadableError()
    {
        for (var attempt = 0; attempt < 2; attempt++)
        {
            var error = Assert.Throws<InvalidOperationException>(() => OledSession.Open("no-such-monitor", 0x4F, false));
            Assert.Contains("Monitor ist nicht angeschlossen", error.Message);
        }
    }

    private static readonly MonitorInfo Main = new("main", @"\\.\DISPLAY8", true, 0, 0, 2560, 1440), Oled = new("oled", @"\\.\DISPLAY9", false, 2560, 0, 1920, 1080);

    private sealed class FakeSession : IOledSession
    {
        public OledHeartbeat Heartbeat { get; } = new();
        public bool IsOpen { get; private set; } = true;
        public void Close() => IsOpen = false;
    }

    /// <summary>The protection remembers the monitors it started with: a display change that moved nothing (HDR, colours,
    /// refresh rate) leaves it on, any other one ends it.</summary>
    [Fact]
    public void ProtectionOutlastsOnlyADisplayChangeThatMovedNothing() => WindowsCompatibilityTests.RunSta(() =>
    {
        MonitorInfo[] now = [Main, Oled];
        using var service = new OledService(() => now, (_, _, _) => Task.FromResult<IOledSession>(new FakeSession()));
        Assert.False(service.Outlasts(now)); // not on
        service.StartAsync("oled", IntPtr.Zero).GetAwaiter().GetResult();
        Assert.True(service.Outlasts([Main, Oled]));
        Assert.False(service.Outlasts([Main]));
        Assert.False(service.Outlasts([Main, Oled with { X = -1920 }]));
        now = [Main, Oled with { X = -1920 }]; // started again after the move: the new arrangement counts
        service.StartAsync("oled", IntPtr.Zero).GetAwaiter().GetResult();
        Assert.True(service.Outlasts(now));
        Assert.False(service.Outlasts([Main, Oled]));
        service.Stop();
        Assert.False(service.Outlasts(now));
    });

    /// <summary>The black window, never shown, with what Windows does to it from outside.</summary>
    private static void WithHiddenOverlay(Action<OledOverlay, IntPtr, MonitorInfo, Action<bool>> test) => WindowsCompatibilityTests.RunSta(() =>
    {
        var overlay = new OledOverlay("oled", 0x4F, false, new OledHeartbeat());
        var handle = new WindowInteropHelper(overlay).EnsureHandle();
        var refuses = false;
        HwndSource.FromHwnd(handle)!.AddHook((IntPtr _, int message, IntPtr _, IntPtr position, ref bool _) =>
        {
            // WM_WINDOWPOSCHANGING with SWP_NOMOVE | SWP_NOSIZE added: Windows does not accept another place.
            if (message == 0x0046 && refuses) { var flags = IntPtr.Size * 2 + 16; Marshal.WriteInt32(position, flags, Marshal.ReadInt32(position, flags) | 3); }
            return IntPtr.Zero;
        });
        try { test(overlay, handle, new MonitorInfo("oled", @"\\.\DISPLAY9", false, 100, 100, 500, 300), value => refuses = value); }
        finally { overlay.Close(); }
    });

    /// <summary>A monitor that drops out for a moment takes its windows to another one. The arrangement is the same again
    /// afterwards, so the protection stays on: it has to go back by itself.</summary>
    [Fact]
    public void ABlackWindowThatWasMovedGoesBackOntoItsMonitor() => WithHiddenOverlay((overlay, handle, monitor, _) =>
    {
        overlay.Settle(monitor);
        Assert.True(MonitorService.Fits(handle, monitor));
        Assert.True(SetWindowPos(handle, IntPtr.Zero, 0, 0, 400, 200, 0x0010 | 0x0004));
        Assert.False(MonitorService.Fits(handle, monitor));
        WindowsCompatibilityTests.PumpUntil(() => MonitorService.Fits(handle, monitor));
        Assert.True(MonitorService.Fits(handle, monitor));
        Assert.False(overlay.IsVisible);
    });

    /// <summary>Not to be put back: it ends instead of keeping another screen dark.</summary>
    [Fact]
    public void ABlackWindowThatCannotGoBackEnds() => WithHiddenOverlay((overlay, handle, monitor, refuse) =>
    {
        var closed = false;
        overlay.Closed += (_, _) => closed = true;
        overlay.Settle(monitor);
        Assert.True(SetWindowPos(handle, IntPtr.Zero, 0, 0, 400, 200, 0x0010 | 0x0004));
        refuse(true);
        for (var i = 0; i < 5 && !closed; i++) WindowsCompatibilityTests.PumpUntil(() => closed);
        Assert.True(closed);
    });

    /// <summary>While the monitor is away for a moment Windows may refuse the place: that alone does not end the protection.</summary>
    [Fact]
    public void AShortRefusalDoesNotEndTheProtection() => WithHiddenOverlay((overlay, handle, monitor, refuse) =>
    {
        var closed = false;
        overlay.Closed += (_, _) => closed = true;
        overlay.Settle(monitor);
        Assert.True(SetWindowPos(handle, IntPtr.Zero, 0, 0, 400, 200, 0x0010 | 0x0004));
        refuse(true);
        var until = DateTime.UtcNow.AddSeconds(1); // two checks
        WindowsCompatibilityTests.PumpUntil(() => closed || DateTime.UtcNow > until);
        refuse(false);
        WindowsCompatibilityTests.PumpUntil(() => closed || MonitorService.Fits(handle, monitor));
        Assert.False(closed);
        Assert.True(MonitorService.Fits(handle, monitor));
    });

    /// <summary>A screen whose exact size Windows never accepted is protected as well as it goes, as before.</summary>
    [Fact]
    public void ABlackWindowThatNeverFittedExactlyStays() => WithHiddenOverlay((overlay, handle, monitor, refuse) =>
    {
        var closed = false;
        overlay.Closed += (_, _) => closed = true;
        refuse(true);
        overlay.Settle(monitor);
        Assert.False(MonitorService.Fits(handle, monitor));
        var until = DateTime.UtcNow.AddSeconds(4); // longer than the refusals that would end it
        while (!closed && DateTime.UtcNow < until) WindowsCompatibilityTests.PumpUntil(() => closed || DateTime.UtcNow >= until);
        Assert.False(closed);
    });

    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    [Theory]
    [InlineData(AppControl.PolicyViolation)]
    [InlineData(AppControl.DisabledByPolicy)]
    public void BlockedProgramStartGetsAnExplanation(int code)
    {
        var blocked = new Win32Exception(code);
        Assert.True(AppControl.Blocked(blocked));
        Assert.Equal(AppControl.Message, AppControl.Describe(blocked));
        Assert.Equal(AppControl.Message, AppControl.Describe(new InvalidOperationException("wrapped", blocked)));
    }

    [Fact]
    public void OtherErrorsKeepTheirOwnMessage()
    {
        var missing = new Win32Exception(2);
        Assert.False(AppControl.Blocked(missing));
        Assert.Equal(missing.Message, AppControl.Describe(missing));
        Assert.Equal("Monitor fehlt", AppControl.Describe(new InvalidOperationException("Monitor fehlt")));
    }
}
