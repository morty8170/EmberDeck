using EmberDeck.Services;
using EmberDeck.Services.Capture;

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

    /// <summary>What only the real recorder does and only the tests on a graphics card see (ReplayRecorderTests, on request): each of these
    /// lines keeps a promise to the person.</summary>
    [Fact]
    public void The_recorder_keeps_its_promises()
    {
        var recorder = Repository.Read("src/EmberDeck/Services/Capture/ReplayRecorder.cs");
        string Part(string from) { var at = recorder.IndexOf(from, StringComparison.Ordinal); Assert.True(at >= 0, from); return recorder[at..recorder.IndexOf("\n    }", at, StringComparison.Ordinal)]; }
        // The sound of the PC only where the person has left it on: asked in one place, and nothing else opens it.
        Assert.Contains("if (Heard(plan, from) is { } outputs) made.Push(_audio = new ReplayAudio(_sound, outputs, ", recorder, StringComparison.Ordinal);
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(recorder, "new ReplayAudio\\("));
        // Beside a game the thread that fetches the sound gets its turn first, or Windows throws away what nobody has fetched in time.
        Assert.Contains(".WithMmcssThreadPriority(\"Audio\").WithBufferLength(200)", Repository.Read("src/EmberDeck/Services/Capture/SoundOutputs.cs"), StringComparison.Ordinal);
        // Dropping: the memory of pictures and sound goes first, before anybody waits for a driver.
        var drop = Part("public async ValueTask DisposeAsync()");
        Assert.True(drop.IndexOf("_dropped = true;", StringComparison.Ordinal) is > 0 and var dropped && dropped < drop.IndexOf("_pictures.Dispose(); _sound.Dispose();", StringComparison.Ordinal)
            && drop.IndexOf("_pictures.Dispose(); _sound.Dispose();", StringComparison.Ordinal) < drop.IndexOf("await ", StringComparison.Ordinal));
        // The mark of a start goes with the first picture, and with every end: else the next start of EmberDeck reads a crash.
        Assert.Contains("_starting.Dispose();", Part("private void Encoded("), StringComparison.Ordinal);
        Assert.Contains("_starting.Dispose();", Part("private void Stop()"), StringComparison.Ordinal);
        Assert.Contains("starting.Dispose();", Repository.Read("src/EmberDeck/Services/Capture/CaptureEngine.cs"), StringComparison.Ordinal);
    }

    [Fact]
    public void Sound_switched_off_is_not_even_opened()
    {
        var screen = new EmberDeck.Services.MonitorInfo("a", @"\\.\DISPLAY9", false, 0, 0, 640, 360);
        var (with, without) = (CaptureEngine.Screen(screen, sound: true), CaptureEngine.Screen(screen, sound: false));
        Assert.NotNull(with.Outputs);
        Assert.Null(without.Outputs);
        var plan = new ReplayPlan("a", 30, CaptureQuality.Normal, Sound: true);
        Assert.Same(with.Outputs, ReplayRecorder.Heard(plan, with));
        Assert.Null(ReplayRecorder.Heard(plan with { Sound = false }, with));
    }

    /// <summary>The icon in the notification area is the only sign while the deck is hidden.</summary>
    [Theory]
    [InlineData("always", "running", true)] [InlineData("games", "held", true)] [InlineData("always", "failed", true, "noPicture")] [InlineData("always", "failed", false, "driver")] [InlineData("games", "waiting", false)] [InlineData("always", "starting", false)] [InlineData("always", "paused", false)] [InlineData("off", "off", false)]
    public void The_tray_says_clips_are_ready_exactly_while_seconds_are_kept(string mode, string state, bool ready, string? reason = null)
    {
        var (offered, on, keeping) = CaptureService.Tray(System.Text.Json.Nodes.JsonNode.Parse($$"""{ "clips": "ok", "replay": { "asked": true, "mode": "{{mode}}", "state": "{{state}}", "reason": "{{reason}}" } }""")!.AsObject());
        Assert.Equal((true, mode != "off", ready), (offered, on, keeping));
        using var tray = new TrayService(() => { }, () => { }, () => { }, () => { }, clips: _ => { }, showIcon: false);
        tray.SetCapture(offered, on, keeping);
        Assert.Equal(ready, tray.Tooltip.Contains("lips", StringComparison.Ordinal)); // "Clips bereit", "clips ready"
        Assert.False(CaptureService.Tray(System.Text.Json.Nodes.JsonNode.Parse("""{ "clips": "noEncoder", "replay": { "asked": true, "mode": "off", "state": "off" } }""")!.AsObject()).Offered);
        var told = Between("private void TellCaptureTray(JsonObject state)", "\n    }");
        Assert.Contains("var (offered, on, keeping) = CaptureService.Tray(state);", told, StringComparison.Ordinal);
        Assert.Contains("_tray?.SetCapture(offered, on, keeping);", told, StringComparison.Ordinal);
    }

    /// <summary>A deck in a window is a window like any other: its screen has a key, clips and areas as every screen.</summary>
    [Theory]
    [InlineData(false, true, false, true)] [InlineData(false, false, false, false)] [InlineData(true, true, false, false)] [InlineData(false, true, true, false)] // in full screen; a window; hidden; its panel is missing
    public void A_deck_has_its_screen_for_itself_only_in_full_screen(bool hidden, bool fullscreen, bool missing, bool takes) =>
        Assert.Equal(takes, DeckScope.TakesScreen(hidden, fullscreen, missing));

    [Fact]
    public void Only_a_deck_in_full_screen_takes_its_screen() =>
        Assert.Contains("_captureWorld.Deck(DeckScreenId());", Window, StringComparison.Ordinal);

    /// <summary>A phone that has never been allowed clips only brings up the PC's own question, and only where somebody can see it.</summary>
    [Fact]
    public void A_device_that_asks_gets_the_pcs_own_question()
    {
        Assert.Contains("Clips = ClipsForDeviceAsync,", Window, StringComparison.Ordinal);
        Assert.Contains("if (_closed || DeckHidden) return CaptureForDevices.No(\"hidden\");", Window, StringComparison.Ordinal);
        Assert.Contains("if (_clipQuestion.Ask(device.Id) is { } no) return no == ClipQuestion.Asked ? CaptureForDevices.Yes() : CaptureForDevices.No(no);", Window, StringComparison.Ordinal);
        Assert.Contains("Emit(\"capture.ask\", new { device = device.Name, seconds = (int)ClipQuestion.Stands.TotalSeconds });", Window, StringComparison.Ordinal);
        Assert.Contains("{ \"capture.notNow\", args => ", Window, StringComparison.Ordinal);
        Assert.Contains("CaptureForDevices.Switch(_capture, mode == \"last\", TellClipsOff)", Window, StringComparison.Ordinal);
    }

    /// <summary>The key of a phone's Gaming page: that it was used comes in, and that the device has it no more, whichever way that happened.</summary>
    [Fact]
    public void The_window_tells_captures_of_the_key_of_a_phones_gaming_page()
    {
        Assert.Contains("ClipKeyUsed = device => TellPhoneKey(device.Id, used: true),", Window, StringComparison.Ordinal);
        Assert.Contains("hasKey: HasClipKey);", Between("private void InitCapture()", "\n    }"), StringComparison.Ordinal);
        Assert.Contains("if (_clipQuestion.NotNow() is { } device) TellPhoneKey(device, used: false);", Between("\"capture.notNow\"", "\n"), StringComparison.Ordinal);
        Assert.Contains("ClipKeysChanged();", Between("private void RemoteChanged()", "\n    }"), StringComparison.Ordinal);
        var has = Between("private bool? HasClipKey(", "\n    }");
        Assert.Contains("RemoteCommandTable.HasGamingClip(device, profile)", has, StringComparison.Ordinal);
        Assert.Contains("catch (InvalidOperationException) { return null; }", has, StringComparison.Ordinal);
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
        // A start in a driver gets its time as well, and one that is still on its way when the window goes is no crash.
        Assert.True(stopped.IndexOf("await _capture.EndReplayAsync(", StringComparison.Ordinal) > stopped.IndexOf("_capture.RescueAsync(", StringComparison.Ordinal));
        Assert.Contains("_captureStart.Close();", Between("private void EndCapture()", "\n    }"), StringComparison.Ordinal);
        Assert.Contains("var marker = _captureStart = new StartMarker();", Between("private void InitCapture()", "\n    }"), StringComparison.Ordinal);
        // An update closes EmberDeck through its window, so it goes the same way.
        Assert.Contains("await _capture.IdleAsync(TimeSpan.FromSeconds(10));", Between("private async Task<object> InstallUpdateAsync(", "\n    }"), StringComparison.Ordinal);
    }
}
