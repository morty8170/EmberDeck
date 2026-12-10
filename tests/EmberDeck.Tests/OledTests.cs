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
