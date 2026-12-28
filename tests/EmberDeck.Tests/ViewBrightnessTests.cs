using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Panel brightness per view and the way back (Discord report: Standby lowered the monitor's DDC/CI brightness to
/// 40 % and nothing gave the earlier brightness back). Only fake monitors in memory: the real monitors of the test PC are
/// never asked or changed.</summary>
public sealed class ViewBrightnessTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.ViewBrightnessTests." + Guid.NewGuid().ToString("N"));
    private string Saved => Path.Combine(_directory, "view-brightness.json");

    public ViewBrightnessTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { if (Directory.Exists(_directory)) Directory.Delete(_directory, true); }

    /// <summary>DDC/CI monitors in memory: their brightness, the values sent, and switches for an unplugged, a silent and
    /// a refusing monitor (the ways MonitorService.Brightness fails).</summary>
    private sealed class FakeMonitors
    {
        public Dictionary<string, uint> Brightness { get; } = [];
        public List<(string Id, uint Value)> Sent { get; } = [];
        public bool Unplugged, Silent, Refuses;
        public uint? Read(string id)
        {
            if (Unplugged) throw new InvalidOperationException("Monitor ist nicht angeschlossen. Bitte erneut zuordnen.");
            return Silent ? null : Brightness.TryGetValue(id, out var value) ? value : null;
        }
        public uint? Set(string id, uint value)
        {
            if (Unplugged) throw new InvalidOperationException("Monitor ist nicht angeschlossen. Bitte erneut zuordnen.");
            if (Refuses) throw new InvalidOperationException("Monitor lehnt DDC/CI-Helligkeitsänderung ab.");
            if (Silent) return null;
            Sent.Add((id, value)); Brightness[id] = value;
            return value;
        }
        /// <summary>Without asking again later, unless a test gives pauses.</summary>
        public ViewBrightness Views(string file, params TimeSpan[] retries) => new(Read, Set, file, retries);
        /// <summary>Asks again after the app's own pauses, on the test's clock.</summary>
        public ViewBrightness Views(string file, TimeProvider time) => new(Read, Set, file, time: time);
    }

    [Fact]
    public async Task TheBrightnessFromBeforeComesBackWhenStandbyEnds()
    {
        var monitors = new FakeMonitors { Brightness = { ["deck"] = 70 } };
        var views = monitors.Views(Saved);
        Assert.Null(await views.ApplyAsync("deck", null)); // Start without its own value: nothing to do
        Assert.Equal(40u, await views.ApplyAsync("deck", 40)); // Standby 40 %
        Assert.True(File.Exists(Saved)); // the way back is on disk before the monitor goes dark
        Assert.Null(await views.ApplyAsync("deck", null)); // back to Start ("Wie vorher")
        Assert.Equal(70u, monitors.Brightness["deck"]);
        Assert.Equal([("deck", 40u), ("deck", 70u)], monitors.Sent);
        Assert.Empty(views.Remembered);
        Assert.False(File.Exists(Saved));
        await views.ApplyAsync("deck", null);
        Assert.Equal(2, monitors.Sent.Count);
    }

    [Fact]
    public async Task ViewsWithTheirOwnBrightnessKeepTheOriginalOneToGiveBack()
    {
        var monitors = new FakeMonitors { Brightness = { ["deck"] = 70 } };
        var views = monitors.Views(Saved);
        await views.ApplyAsync("deck", 40);  // Standby
        await views.ApplyAsync("deck", 80);  // Gaming with its own value
        await views.ApplyAsync("deck", 40);  // Standby again
        await views.ApplyAsync("deck", null); // Media without one
        Assert.Equal(70u, monitors.Brightness["deck"]);
    }

    [Fact]
    public async Task ABrightnessTheUserChangedDuringStandbyWins()
    {
        // Monitor buttons or another tool: the monitor no longer shows EmberDeck's 40, so nothing is given back.
        var monitors = new FakeMonitors { Brightness = { ["deck"] = 70 } };
        var views = monitors.Views(Saved);
        await views.ApplyAsync("deck", 40);
        monitors.Brightness["deck"] = 55;
        await views.ApplyAsync("deck", null);
        Assert.Equal(55u, monitors.Brightness["deck"]);
        Assert.Single(monitors.Sent);
        Assert.False(File.Exists(Saved));

        // Changed in Standby, then a view with its own value: the user's value is the one that comes back later.
        await views.ApplyAsync("deck", 40);
        monitors.Brightness["deck"] = 30;
        await views.ApplyAsync("deck", 80);
        await views.ApplyAsync("deck", null);
        Assert.Equal(30u, monitors.Brightness["deck"]);

        // The settings slider (display.brightness by hand) forgets the way back, even for the very value of the view.
        await views.ApplyAsync("deck", 40);
        await views.ForgetAsync("deck");
        await views.ApplyAsync("deck", null);
        Assert.Equal(40u, monitors.Brightness["deck"]);
    }

    [Fact]
    public async Task AQuitOrACrashInStandbyDoesNotLeaveThePanelDark()
    {
        var monitors = new FakeMonitors { Brightness = { ["deck"] = 70 } };
        // Quit: everything remembered is given back.
        var views = monitors.Views(Saved);
        await views.ApplyAsync("deck", 40);
        await views.RestoreAllAsync();
        Assert.Equal(70u, monitors.Brightness["deck"]);
        Assert.False(File.Exists(Saved));

        // Crash in Standby: the next start reads the way back from disk; the first view without its own value uses it.
        await monitors.Views(Saved).ApplyAsync("deck", 40);
        Assert.Equal(40u, monitors.Brightness["deck"]);
        var restarted = monitors.Views(Saved);
        Assert.Equal(new ViewBrightness.Held(70, 40), restarted.Remembered["deck"]);
        await restarted.ApplyAsync("deck", null);
        Assert.Equal(70u, monitors.Brightness["deck"]);

        // Crash, and the next start goes straight to Standby again: 70 is still the brightness to give back.
        await monitors.Views(Saved).ApplyAsync("deck", 40);
        var straightToStandby = monitors.Views(Saved);
        await straightToStandby.ApplyAsync("deck", 40);
        await straightToStandby.ApplyAsync("deck", null);
        Assert.Equal(70u, monitors.Brightness["deck"]);
    }

    [Fact]
    public async Task AMonitorThatDoesNotAnswerKeepsTheWayBackForLater()
    {
        var monitors = new FakeMonitors { Brightness = { ["deck"] = 70 } };
        var views = monitors.Views(Saved);
        await views.ApplyAsync("deck", 40);
        // Unplugged or still waking up after the PC's sleep: nothing is set and nothing is forgotten.
        monitors.Unplugged = true;
        await views.ApplyAsync("deck", null);
        monitors.Unplugged = false; monitors.Silent = true;
        await views.ApplyAsync("deck", null);
        Assert.True(File.Exists(Saved));
        monitors.Silent = false;
        await views.RestoreAllAsync();
        Assert.Equal(70u, monitors.Brightness["deck"]);
        Assert.Empty(views.Remembered);
    }

    [Fact]
    public async Task AMonitorStillWakingUpAfterSleepIsAskedAgainUnlessTheViewChanges()
    {
        var time = new SteppedTime();
        var monitors = new FakeMonitors { Brightness = { ["deck"] = 70 } };
        var views = monitors.Views(Saved, time);
        await views.ApplyAsync("deck", 40);
        // The PC wakes up in Standby, a tap switches to Start at once, and the monitor does not answer DDC/CI yet.
        monitors.Silent = true;
        await views.ApplyAsync("deck", null);
        time.Advance(ViewBrightness.DefaultRetries[0]); // asked again, still no answer
        await WaitForAsync(() => time.Running == 1);     // the next pause runs
        Assert.Equal(40u, monitors.Brightness["deck"]);
        monitors.Silent = false;
        time.Advance(ViewBrightness.DefaultRetries[1]);
        await WaitForAsync(() => views.Remembered.Count == 0);
        Assert.Equal(70u, monitors.Brightness["deck"]);

        // A newer view with its own value ends the asking: Standby's 40 stays.
        await views.ApplyAsync("deck", 40);
        monitors.Silent = true;
        await views.ApplyAsync("deck", null);
        monitors.Silent = false;
        await views.ApplyAsync("deck", 40);
        // The pause ends on this thread and finds the newer view: no other one starts, nothing is asked any more.
        time.Advance(TimeSpan.FromHours(1));
        Assert.Equal(0, time.Running);
        Assert.Equal(40u, monitors.Brightness["deck"]);
        Assert.Equal(new ViewBrightness.Held(70, 40), views.Remembered["deck"]);
    }

    private static async Task WaitForAsync(Func<bool> done)
    {
        var until = DateTime.UtcNow.AddSeconds(5);
        while (!done() && DateTime.UtcNow < until) await Task.Delay(10);
        Assert.True(done(), "condition not reached within 5 s");
    }

    [Fact]
    public async Task AMonitorThatRefusesRemembersNothing()
    {
        var monitors = new FakeMonitors { Brightness = { ["deck"] = 70 }, Refuses = true };
        var views = monitors.Views(Saved);
        await Assert.ThrowsAsync<InvalidOperationException>(() => views.ApplyAsync("deck", 40));
        Assert.Empty(views.Remembered);
        Assert.False(File.Exists(Saved));
        // One that does not answer at all (no DDC/CI): nothing changed, nothing remembered.
        monitors.Refuses = false; monitors.Silent = true;
        Assert.Null(await views.ApplyAsync("deck", 40));
        Assert.Empty(views.Remembered);
    }

    [Fact]
    public async Task TheOldMonitorGetsItsBrightnessBackWhenTheDeckMoves()
    {
        var monitors = new FakeMonitors { Brightness = { ["oled"] = 70, ["panel"] = 90 } };
        var views = monitors.Views(Saved);
        await views.ApplyAsync("oled", 40);
        await views.ApplyAsync("panel", null);
        Assert.Equal(70u, monitors.Brightness["oled"]);
        Assert.Equal(90u, monitors.Brightness["panel"]);
        Assert.Empty(views.Remembered);
    }

    [Fact]
    public void ADamagedFileOnlyLosesItsBadEntries()
    {
        File.WriteAllText(Saved, """{"deck":{"own":70,"set":40},"loud":{"own":300,"set":40},"odd":"x","half":{"own":50}}""");
        Assert.Equal(new Dictionary<string, ViewBrightness.Held> { ["deck"] = new(70, 40) }, ViewBrightness.Load(Saved));
        File.WriteAllText(Saved, "{ cut off");
        Assert.Empty(ViewBrightness.Load(Saved));
        Assert.True(File.Exists(Saved + ".broken")); // moved aside, so the next save starts clean
    }

    [Theory]
    [InlineData(40u, 40u, true)]
    [InlineData(25u, 24u, true)] // a monitor with a range of 0-255 reports EmberDeck's 25 % back as 24 %
    [InlineData(40u, 42u, false)]
    public void EmberDecksOwnValueIsRecognisedWithinOneStep(uint set, uint read, bool same) =>
        Assert.Equal(same, ViewBrightness.Near(read, set));
}
