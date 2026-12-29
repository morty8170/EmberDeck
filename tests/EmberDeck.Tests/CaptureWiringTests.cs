namespace EmberDeck.Tests;

/// <summary>The few lines of the window that captures depend on. A window cannot be opened in a test, and each of these can be lost in a
/// merge without anything else turning red.</summary>
public sealed class CaptureWiringTests
{
    private static readonly string Window = Repository.ReadMainWindow();
    private static string Between(string from, string to)
    {
        var at = Window.IndexOf(from, StringComparison.Ordinal);
        Assert.True(at >= 0, from);
        return Window[at..Window.IndexOf(to, at, StringComparison.Ordinal)];
    }

    [Fact]
    public void A_copy_that_a_program_drives_captures_nothing() =>
        Assert.Contains("new CaptureWorld(() => _sessionLock.Presence, AppPaths.TestCopy && AgentStart.Inspected, ", Between("private void InitCapture()", "\n    }"), StringComparison.Ordinal);

    [Fact]
    public void Captures_hear_of_every_lock_until_the_window_is_closed()
    {
        Assert.Contains("_sessionLock.Changed += _captureWorld.Session;", Between("private void InitCapture()", "\n    }"), StringComparison.Ordinal);
        Assert.Contains("_sessionLock.Changed -= _captureWorld.Session;", Between("private void EndCapture()", "\n    }"), StringComparison.Ordinal);
        Assert.Contains("if (e.Mode == PowerModes.Suspend) _captureWorld.Sleep(); else if (e.Mode == PowerModes.Resume) _captureWorld.Awake();", Window, StringComparison.Ordinal);
    }

    [Fact]
    public void The_last_seconds_hear_of_games_their_frames_and_another_output()
    {
        var init = Between("private void InitCapture()", "\n    }");
        Assert.Contains("_games.Watch);", init, StringComparison.Ordinal);
        Assert.Contains("_audio.Changed += _capture.OutputChanged;", init, StringComparison.Ordinal);
        Assert.Contains("_audio.Changed -= _capture.OutputChanged;", Between("private void EndCapture()", "\n    }"), StringComparison.Ordinal);
        Assert.Contains("_captureWorld.Frames(fps?.Fps);", Window, StringComparison.Ordinal);
        // A crash in a driver is remembered before anything of clips may begin, and both use the same mark.
        Assert.True(init.IndexOf("marker.Recover(_captureConfig);", StringComparison.Ordinal) is > 0 and var recovered && recovered < init.IndexOf("new CaptureEngine(_captureConfig, marker)", StringComparison.Ordinal));
        // The clip ends at the moment of the key, not after the window has done something else.
        Assert.Contains("_capture.ClipAsync(null, Services.Capture.CaptureOrigin.Key)", Window, StringComparison.Ordinal);
    }

    [Fact]
    public void Only_screens_that_no_saved_profile_uses_are_forgotten() =>
        Assert.Contains("_captureConfig.Prune(key => saved.Uses(\"screen:\" + key), DateTimeOffset.UtcNow);", Between("private void PruneUnused(string json)", "\n    }"), StringComparison.Ordinal);

    [Fact]
    public void Closing_waits_for_a_capture_and_saves_what_could_not_be_saved_before()
    {
        Assert.Contains("await wait; await RemoteStoppedAsync(); await CaptureStoppedAsync(); if (!_closed) Close();", Window, StringComparison.Ordinal);
        var stopped = Between("private async Task CaptureStoppedAsync()", "\n    }");
        Assert.True(stopped.IndexOf("_capture.IdleAsync(", StringComparison.Ordinal) is > 0 and var idle && idle < stopped.IndexOf("_capture.RescueAsync(", StringComparison.Ordinal));
        // An update closes EmberDeck through its window, so it goes the same way.
        Assert.Contains("await _capture.IdleAsync(TimeSpan.FromSeconds(10));", Between("private async Task<object> InstallUpdateAsync(", "\n    }"), StringComparison.Ordinal);
    }
}
