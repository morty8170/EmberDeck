using System.ComponentModel;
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
