using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Report;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Tests;

/// <summary>"Problem melden", the context the host keeps at almost no cost: the breadcrumb ring, the counted WebView2
/// failures, the log's area budget, retention and detailed mode, the run marker and the update pace. Shared static
/// state (ring, log, counters), so these run alone.</summary>
[Collection("AppPaths")]
public sealed class ReportContextTests
{
    private static JsonObject[] Lines(string area) => TestDataFolder.LogLines()
        .Where(l => l.Contains($"\"area\":\"{area}\"", StringComparison.Ordinal)).Select(l => JsonNode.Parse(l)!.AsObject()).ToArray();

    [Fact]
    public void The_ring_keeps_the_newest_300_in_order()
    {
        Breadcrumbs.Clear();
        var start = new DateTime(2026, 12, 13, 10, 0, 0, DateTimeKind.Utc).Ticks;
        var tick = 0L;
        var clock = Breadcrumbs.Clock;
        Breadcrumbs.Clock = () => start + TimeSpan.TicksPerSecond * tick++;
        try
        {
            for (var i = 0; i < 350; i++) Breadcrumbs.Add("test", "step", i.ToString(System.Globalization.CultureInfo.InvariantCulture));
            var kept = Breadcrumbs.Snapshot();
            Assert.Equal(Breadcrumbs.Capacity, kept.Count);
            Assert.Equal("50", kept[0].Value);
            Assert.Equal("349", kept[^1].Value);
            Assert.True(kept.Zip(kept.Skip(1)).All(p => p.First.At < p.Second.At));
            Assert.Equal(TimeSpan.Zero, kept[0].At.Offset);
            var last = Breadcrumbs.Last(3);
            Assert.Equal(["347", "348", "349"], last.Select(b => b.Value));
        }
        finally { Breadcrumbs.Clock = clock; Breadcrumbs.Clear(); }
    }

    [Fact]
    public void Only_own_identifiers_and_short_tokens_are_kept()
    {
        Breadcrumbs.Clear();
        Breadcrumbs.Add("Display", "monitors", "2");            // capital letter: ignored
        Breadcrumbs.Add("display", "", "2");                   // empty key: ignored
        Breadcrumbs.Add("-display", "x");                      // must start with a letter or digit
        Breadcrumbs.Add("display", new string('k', 41));        // too long
        Breadcrumbs.Add("display", "monitors", @"C:\Users\%USERNAME%\canary-folder"); // a path: value dropped
        Breadcrumbs.Add("ha", "status", "Verbunden mit Haus");  // spaces: value dropped
        Breadcrumbs.Add("ha", "status", new string('a', 41));   // too long: value dropped
        Breadcrumbs.Add("update", "downloading", "");          // empty value: none
        Breadcrumbs.Add("app", "start", "0.26.0-beta_1");
        var kept = Breadcrumbs.Snapshot();
        Assert.Equal(["display.monitors", "ha.status", "ha.status", "update.downloading", "app.start"], kept.Select(b => $"{b.Area}.{b.Key}"));
        Assert.Equal([null, null, null, null, "0.26.0-beta_1"], kept.Select(b => b.Value));
        Assert.DoesNotContain(kept, b => (b.Value ?? "").Contains("canary", StringComparison.Ordinal));
        Assert.True(Breadcrumbs.IsIdentifier("a"));
        Assert.True(Breadcrumbs.IsIdentifier("view-brightness.2"));
        Assert.False(Breadcrumbs.IsIdentifier(".a"));
        Assert.True(Breadcrumbs.IsToken(""));
        Assert.False(Breadcrumbs.IsToken("a/b"));
        Breadcrumbs.Clear();
    }

    [Fact]
    public void The_compact_form_counts_seconds_back_and_holds_only_tokens()
    {
        Breadcrumbs.Clear();
        var at = new DateTimeOffset(2026, 12, 13, 10, 0, 0, TimeSpan.Zero);
        var clock = Breadcrumbs.Clock;
        var times = new Queue<long>([at.UtcTicks, at.AddSeconds(30).UtcTicks]);
        Breadcrumbs.Clock = () => times.Dequeue();
        try
        {
            Breadcrumbs.Add("display", "monitors", "2");
            Breadcrumbs.Add("power", "resume");
            Assert.Equal("-42s display.monitors=2; -12s power.resume", Breadcrumbs.Compact(20, at.AddSeconds(42)));
        }
        finally { Breadcrumbs.Clock = clock; Breadcrumbs.Clear(); }
    }

    [Fact]
    public void A_serious_error_writes_the_last_events_once_in_five_minutes()
    {
        Breadcrumbs.Clear();
        Breadcrumbs.Add("display", "screens", "off");
        // Far ahead of the real clock, so an earlier test's unhandled error cannot have used the window.
        var now = DateTimeOffset.UtcNow.AddDays(100);
        var before = Lines("breadcrumbs").Length;
        Assert.True(Log.WriteBreadcrumbs(now));
        Assert.False(Log.WriteBreadcrumbs(now.AddMinutes(1)));
        Assert.True(Log.WriteBreadcrumbs(now.AddMinutes(6)));
        var lines = Lines("breadcrumbs");
        Assert.Equal(before + 2, lines.Length);
        Assert.Contains("display.screens=off", lines[^1]["crumbs"]!.GetValue<string>());
        Assert.Null(lines[^1]["detail"]);
        Breadcrumbs.Clear();
    }

    [Fact]
    public void WebView2_failures_are_counted_by_kind()
    {
        ProcessFailures.Reset();
        Assert.Equal("gpu", ProcessFailures.Classify(CoreWebView2ProcessFailedKind.GpuProcessExited));
        Assert.Equal("renderer", ProcessFailures.Classify(CoreWebView2ProcessFailedKind.RenderProcessExited));
        Assert.Equal("renderer", ProcessFailures.Classify(CoreWebView2ProcessFailedKind.FrameRenderProcessExited));
        Assert.Equal("unresponsive", ProcessFailures.Classify(CoreWebView2ProcessFailedKind.RenderProcessUnresponsive));
        Assert.Equal("browser", ProcessFailures.Classify(CoreWebView2ProcessFailedKind.BrowserProcessExited));
        Assert.Equal("utility", ProcessFailures.Classify(CoreWebView2ProcessFailedKind.UtilityProcessExited));
        Assert.Equal("utility", ProcessFailures.Classify(CoreWebView2ProcessFailedKind.SandboxHelperProcessExited));
        Assert.Equal("outofmemory", ProcessFailures.Reason(CoreWebView2ProcessFailedReason.OutOfMemory));
        Assert.Equal("other", ProcessFailures.Reason((CoreWebView2ProcessFailedReason)999));

        Breadcrumbs.Clear();
        ProcessFailures.Record(CoreWebView2ProcessFailedKind.GpuProcessExited, CoreWebView2ProcessFailedReason.Crashed);
        ProcessFailures.Record(CoreWebView2ProcessFailedKind.GpuProcessExited, CoreWebView2ProcessFailedReason.Crashed);
        ProcessFailures.Record(CoreWebView2ProcessFailedKind.RenderProcessUnresponsive, CoreWebView2ProcessFailedReason.Unresponsive);
        var at = new DateTimeOffset(2026, 12, 13, 10, 0, 0, TimeSpan.Zero);
        ProcessFailures.Record("something-new", "terminated", at);
        var counts = ProcessFailures.Snapshot();
        Assert.Equal((2, 0, 0, 1, 1), (counts.Gpu, counts.Renderer, counts.Browser, counts.Utility, counts.Unresponsive));
        Assert.Equal(("utility", "terminated", at), (counts.LastKind, counts.LastReason, counts.LastAt));
        Assert.Equal(["gpu", "gpu", "unresponsive", "utility"], Breadcrumbs.Snapshot().Where(b => b.Area == "webview").Select(b => b.Value));
        ProcessFailures.Reset();
        Breadcrumbs.Clear();
    }

    [Fact]
    public void An_area_writes_at_most_20_lines_a_minute_and_the_rest_is_counted()
    {
        var area = "budget-" + Guid.NewGuid().ToString("N")[..8];
        var now = DateTimeOffset.UtcNow;
        for (var i = 0; i < 25; i++) Log.Write("I", area, null, "tick", now.AddSeconds(i));
        Assert.Equal(Log.AreaBudget, Lines(area).Length);
        // Different failures within the same minute: also only 20 lines.
        var errors = "budget-" + Guid.NewGuid().ToString("N")[..8];
        for (var i = 0; i < 25; i++) Log.Write("E", errors, new IOException(), "part " + i, now.AddSeconds(i));
        Assert.Equal(Log.AreaBudget, Lines(errors).Length);
        // The next minute: the held-back lines go out as "repeated" with their problem's next line.
        Log.Write("I", area, null, "tick", now.AddSeconds(61));
        Assert.Equal(5, Lines(area)[^1]["repeated"]!.GetValue<int>());
        Log.Write("E", errors, new IOException(), "part 22", now.AddSeconds(62));
        var last = Lines(errors)[^1];
        Assert.Equal("part 22", last["detail"]!.GetValue<string>());
        Assert.Equal(1, last["repeated"]!.GetValue<int>());
        // A repeat of a written failure does not use the budget (it is only counted, as before).
        var repeats = "budget-" + Guid.NewGuid().ToString("N")[..8];
        for (var i = 0; i < 40; i++) Log.Write("E", repeats, new TimeoutException(), null, now.AddSeconds(i));
        Log.Write("E", repeats, new IOException(), null, now.AddSeconds(45));
        Assert.Equal(2, Lines(repeats).Length);
    }

    [Fact]
    public void Log_files_not_written_for_14_days_are_deleted()
    {
        var folder = Path.Combine(TestDataFolder.Root, "prune-" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(folder);
        var now = new DateTime(2026, 12, 13, 10, 0, 0, DateTimeKind.Utc);
        var current = Path.Combine(folder, "emberdeck.log");
        var rotated = Path.Combine(folder, "emberdeck.log.1");
        var other = Path.Combine(folder, "profile.json");
        foreach (var file in new[] { current, rotated, other }) File.WriteAllText(file, "{}");
        File.SetLastWriteTimeUtc(current, now.AddDays(-2));
        File.SetLastWriteTimeUtc(rotated, now.AddDays(-15));
        File.SetLastWriteTimeUtc(other, now.AddDays(-400));
        Assert.Equal(1, Log.Prune(folder, now));
        Assert.True(File.Exists(current));
        Assert.False(File.Exists(rotated));
        Assert.True(File.Exists(other)); // only the log files
        File.SetLastWriteTimeUtc(current, now.AddDays(-14).AddMinutes(-1));
        Assert.Equal(1, Log.Prune(folder, now));
        Assert.False(File.Exists(current));
        Directory.Delete(folder, true);
    }

    [Fact]
    public void The_detailed_log_runs_for_the_rest_of_this_session_and_the_next_one()
    {
        var now = new DateTimeOffset(2026, 12, 13, 10, 0, 0, TimeSpan.Zero);
        var until = now.AddHours(24).ToUnixTimeMilliseconds();
        var mode = new Log.VerboseMode(until, "AAAA", null);
        // Nothing saved, or the time is over: off, file removed.
        Assert.Equal((null, false), Log.VerboseAtStart(null, "BBBB", now));
        Assert.Equal((null, false), Log.VerboseAtStart(mode, "BBBB", now.AddHours(25)));
        // A time further away than 24 h (clock set back, edited file) is not trusted.
        Assert.Equal((null, false), Log.VerboseAtStart(mode with { Until = now.AddDays(3).ToUnixTimeMilliseconds() }, "BBBB", now));
        // The next session takes it over …
        var (keep, on) = Log.VerboseAtStart(mode, "BBBB", now.AddHours(1));
        Assert.True(on);
        Assert.Equal(mode with { Next = "BBBB" }, keep);
        // … and the one after it finds it ended.
        Assert.Equal((null, false), Log.VerboseAtStart(keep, "CCCC", now.AddHours(2)));
    }

    [Fact]
    public void The_detailed_log_writes_only_while_it_is_on_and_survives_one_restart()
    {
        var path = Path.Combine(TestDataFolder.Root, "verbose-" + Guid.NewGuid().ToString("N")[..8] + ".json");
        var area = "verbose-" + Guid.NewGuid().ToString("N")[..8];
        var now = DateTimeOffset.UtcNow;
        try
        {
            Log.Debug(area, "while off");
            Assert.Empty(Lines(area));
            Assert.Null(Log.VerboseUntil(now));

            var until = Log.SwitchVerbose(true, now, path);
            Assert.Equal(now.AddHours(24).ToUnixTimeMilliseconds(), until);
            Assert.True(Log.Verbose);
            Assert.Equal(until, Log.VerboseUntil(now));
            Assert.True(File.Exists(path));
            Log.Debug(area, "connect attempt=0");
            var line = Assert.Single(Lines(area));
            Assert.Equal("V", line["lvl"]!.GetValue<string>());
            Assert.Equal("connect attempt=0", line["detail"]!.GetValue<string>());
            // Past its time it reads as off.
            Assert.Null(Log.VerboseUntil(now.AddHours(25)));

            // Restart: the next session keeps it, the one after that does not.
            Assert.True(Log.BeginVerbose(path, "BBBB", now.AddMinutes(5)));
            Assert.Contains("\"next\":\"BBBB\"", File.ReadAllText(path));
            Assert.False(Log.BeginVerbose(path, "CCCC", now.AddHours(1)));
            Assert.False(Log.Verbose);
            Assert.False(File.Exists(path));
            Log.Debug(area, "after the end");
            Assert.Single(Lines(area));

            // Switched off by hand: file gone at once.
            Log.SwitchVerbose(true, now, path);
            Assert.Null(Log.SwitchVerbose(false, now, path));
            Assert.False(File.Exists(path));
            Assert.False(Log.Verbose);
        }
        finally { Log.SwitchVerbose(false, now, path); }
    }

    [Fact]
    public void The_run_marker_keeps_session_start_and_version_only()
    {
        var written = new DateTime(2026, 12, 13, 9, 0, 0, DateTimeKind.Utc);
        var run = RunMarker.Parse("""{"sid":"AB12","started":"2026-12-13T08:59:58+00:00","version":"0.26.0","pid":42}""", written);
        Assert.Equal(new RunMarker.Run("AB12", new DateTimeOffset(2026, 12, 13, 8, 59, 58, TimeSpan.Zero), "0.26.0"), run);
        // A marker of an older version held only the process id: the time it was written stands for the start.
        Assert.Equal(new RunMarker.Run(null, new DateTimeOffset(written), null), RunMarker.Parse("1234", written));
        Assert.Equal(new RunMarker.Run(null, new DateTimeOffset(written), null), RunMarker.Parse("", written));
        Assert.Equal(new RunMarker.Run(null, new DateTimeOffset(written), null), RunMarker.Parse("{\"sid\":", written));
        // Anything that is not the expected shape is dropped.
        var odd = RunMarker.Parse("""{"sid":"C:\\Users\\x","started":"soon","version":"C:\\Users\\%USERNAME%\\canary-folder"}""", written);
        Assert.Equal(new RunMarker.Run(null, new DateTimeOffset(written), null), odd);
    }

    [Fact]
    public void The_run_marker_records_this_session_for_the_next_start()
    {
        RunMarker.End();
        Assert.False(RunMarker.Begin("AB12", new DateTimeOffset(2026, 12, 13, 8, 0, 0, TimeSpan.Zero), "0.26.0"));
        Assert.Null(RunMarker.Previous);
        // Not ended (a crash): the next start reads the run that ended.
        Assert.True(RunMarker.Begin("CD34", new DateTimeOffset(2026, 12, 13, 9, 0, 0, TimeSpan.Zero), "0.26.1"));
        Assert.Equal(new RunMarker.Run("AB12", new DateTimeOffset(2026, 12, 13, 8, 0, 0, TimeSpan.Zero), "0.26.0"), RunMarker.Previous);
        RunMarker.End();
    }

    [Fact]
    public void Windows_ending_the_session_clears_the_run_marker_and_a_cancelled_end_sets_it_again()
    {
        RunMarker.End();
        Assert.False(RunMarker.Begin("AB12", new DateTimeOffset(2026, 12, 13, 8, 0, 0, TimeSpan.Zero), "0.26.0"));
        // Shut down, restart or sign out: the marker goes at once, so the next start sees a normal end even when Windows
        // ends the process before the window has closed.
        RunMarker.SessionEnding();
        RunMarker.SessionEnding(); // asked twice (the application and the window)
        RunMarker.SessionEnded();  // WM_ENDSESSION true: the end is certain
        Assert.False(RunMarker.Begin("CD34", new DateTimeOffset(2026, 12, 13, 9, 0, 0, TimeSpan.Zero), "0.26.1"));
        // Another program cancelled the end (WM_ENDSESSION false): EmberDeck keeps running and a later crash counts again.
        RunMarker.SessionEnding();
        RunMarker.SessionContinues();
        Assert.True(RunMarker.Begin("EF56", new DateTimeOffset(2026, 12, 13, 10, 0, 0, TimeSpan.Zero), "0.26.1"));
        Assert.Equal(new RunMarker.Run("CD34", new DateTimeOffset(2026, 12, 13, 9, 0, 0, TimeSpan.Zero), "0.26.1"), RunMarker.Previous);
        // Without a session end announced nothing is written back; after a normal end neither.
        RunMarker.SessionContinues();
        RunMarker.End();
        RunMarker.SessionContinues();
        Assert.False(RunMarker.Begin("AB12", new DateTimeOffset(2026, 12, 13, 11, 0, 0, TimeSpan.Zero), "0.26.1"));
        RunMarker.End();
    }

    [Fact]
    public void An_announced_end_that_never_comes_sets_the_marker_again()
    {
        static bool Marked() => File.Exists(AppPaths.FilePath("running.marker"));
        var time = new SteppedTime();
        var almost = RunMarker.RearmAfter - TimeSpan.FromMilliseconds(1);
        // Asked (WPF's own window or the deck window), then cancelled where EmberDeck hears no WM_ENDSESSION false:
        // after the grace time the marker is back, so a later crash still counts.
        RunMarker.End();
        RunMarker.Begin("AB12", new DateTimeOffset(2026, 12, 13, 8, 0, 0, TimeSpan.Zero), "0.26.0");
        RunMarker.SessionEnding(RunMarker.RearmAfter, time);
        time.Advance(almost);
        Assert.False(Marked());
        time.Advance(TimeSpan.FromMilliseconds(1));
        Assert.True(Marked());
        Assert.True(RunMarker.Begin("CD34", new DateTimeOffset(2026, 12, 13, 9, 0, 0, TimeSpan.Zero), "0.26.1"));
        Assert.Equal("AB12", RunMarker.Previous?.Session);
        // WM_ENDSESSION true came: the end is certain, nothing is written back.
        RunMarker.SessionEnding(RunMarker.RearmAfter, time);
        RunMarker.SessionEnded();
        time.Advance(RunMarker.RearmAfter * 2);
        Assert.False(Marked());
        // A normal end cancels the grace time too.
        RunMarker.Begin("EF56", new DateTimeOffset(2026, 12, 13, 10, 0, 0, TimeSpan.Zero), "0.26.1");
        RunMarker.SessionEnding(RunMarker.RearmAfter, time);
        RunMarker.End();
        time.Advance(RunMarker.RearmAfter * 2);
        Assert.False(Marked());
    }

    [Fact]
    public void A_hang_is_noted_in_the_run_marker()
    {
        var written = new DateTime(2026, 12, 13, 9, 0, 0, DateTimeKind.Utc);
        Assert.True(RunMarker.Parse("""{"sid":"AB12","hang":true}""", written).Hang);
        Assert.False(RunMarker.Parse("""{"sid":"AB12","hang":"yes"}""", written).Hang);
        Assert.False(RunMarker.Parse("""{"sid":"AB12"}""", written).Hang);
        RunMarker.End();
        RunMarker.NoteHang(); // without a marker: nothing is written
        Assert.False(File.Exists(AppPaths.FilePath("running.marker")));
        RunMarker.Begin("AB12", new DateTimeOffset(2026, 12, 13, 8, 0, 0, TimeSpan.Zero), "0.26.0");
        RunMarker.NoteHang();
        RunMarker.NoteHang();
        Assert.True(RunMarker.Begin("CD34", new DateTimeOffset(2026, 12, 13, 9, 0, 0, TimeSpan.Zero), "0.26.1"));
        Assert.Equal(new RunMarker.Run("AB12", new DateTimeOffset(2026, 12, 13, 8, 0, 0, TimeSpan.Zero), "0.26.0", Hang: true), RunMarker.Previous);
        // A hang noted while the session ends stays in the content written back after a cancel.
        RunMarker.SessionEnding();
        RunMarker.NoteHang();
        Assert.False(File.Exists(AppPaths.FilePath("running.marker")));
        RunMarker.SessionContinues();
        Assert.True(RunMarker.Begin("EF56", new DateTimeOffset(2026, 12, 13, 10, 0, 0, TimeSpan.Zero), "0.26.1"));
        Assert.Equal(("CD34", true), (RunMarker.Previous?.Session, RunMarker.Previous?.Hang));
        RunMarker.End();
        // The watchdog notes every hang it reports.
        var watchdog = Repository.Read("src/EmberDeck/Services/Report/HangWatchdog.cs");
        var report = watchdog[watchdog.IndexOf("private static void Report()", StringComparison.Ordinal)..];
        Assert.Contains("RunMarker.NoteHang();", report[..report.IndexOf('}')], StringComparison.Ordinal);
    }

    [Fact]
    public void The_session_end_clears_the_marker_before_anything_slow()
    {
        // The window message hook: on WM_QUERYENDSESSION and WM_ENDSESSION the marker goes first, synchronously,
        // before the interface is asked to save and before the (slow) close is queued.
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs").Replace("\r\n", "\n");
        var hook = window[window.IndexOf("private IntPtr SessionHook(", StringComparison.Ordinal)..];
        hook = hook[..hook.IndexOf("\n    }", StringComparison.Ordinal)];
        var query = hook[hook.IndexOf("if (message == QueryEndSession)", StringComparison.Ordinal)..];
        Assert.True(query.IndexOf("RunMarker.SessionEnding();", StringComparison.Ordinal) is var cleared and >= 0 && cleared < query.IndexOf("Dispatcher.BeginInvoke", StringComparison.Ordinal));
        var end = hook[hook.IndexOf("if (message == EndSession",StringComparison.Ordinal)..];
        Assert.True(end.IndexOf("RunMarker.SessionEnded();", StringComparison.Ordinal) is var ended and >= 0 && ended < end.IndexOf("Dispatcher.BeginInvoke", StringComparison.Ordinal));
        Assert.Contains("RunMarker.SessionContinues();", end, StringComparison.Ordinal);
        // The application's own announcement (also without a window handle) does the same.
        var app = Repository.Read("src/EmberDeck/App.xaml.cs");
        var session = app[app.IndexOf("protected override void OnSessionEnding(", StringComparison.Ordinal)..];
        Assert.True(session.IndexOf("RunMarker.SessionEnding();", StringComparison.Ordinal) is var first and >= 0 && first < session.IndexOf("base.OnSessionEnding(", StringComparison.Ordinal));
    }

    [Fact]
    public void The_update_pace_is_kept_as_a_token()
    {
        Assert.Equal("shown", HostSchedule.Pace(false, false));
        Assert.Equal("battery", HostSchedule.Pace(false, true));
        Assert.Equal("hidden", HostSchedule.Pace(true, true));
        Assert.Equal(HostSchedule.Hidden, HostSchedule.Decide(true, false));
        Assert.Equal("hidden", HostSchedule.CurrentPace);
        Assert.Equal(HostSchedule.Visible, HostSchedule.Decide(false, false));
        Assert.Equal("shown", HostSchedule.CurrentPace);
    }

    [Fact]
    public async Task The_measurement_takes_about_two_seconds_and_never_throws()
    {
        Assert.Equal(TimeSpan.FromSeconds(2), PerfSnapshot.Window);
        var time = new SteppedTime();
        var measuring = PerfSnapshot.CaptureAsync(null, CancellationToken.None, time);
        await Hang.Until(() => time.Running == 1, "the measurement has begun");
        time.Advance(PerfSnapshot.Window - TimeSpan.FromMilliseconds(1));
        Assert.False(measuring.IsCompleted);
        time.Advance(TimeSpan.FromMilliseconds(1));
        var facts = await measuring.WaitAsync(Hang.Limit);
        Assert.NotNull(facts.CpuPercent);
        Assert.InRange(facts.CpuPercent!.Value, 0, 100);
        Assert.True(facts.HostWorkingSetMB > 0);
        Assert.True(facts.HostPrivateMB > 0);
        Assert.True(facts.Handles > 0);
        Assert.Equal(0, facts.WebViewProcesses);
        Assert.Null(facts.WebViewWorkingSetMB);
        Assert.True(facts.UptimeMinutes >= 0);

        // Cancelled: at once (the time stands still), without the CPU share.
        using var cancel = new CancellationTokenSource();
        cancel.Cancel();
        var quick = await PerfSnapshot.CaptureAsync(null, cancel.Token, time).WaitAsync(Hang.Limit);
        Assert.Null(quick.CpuPercent);
        Assert.True(quick.HostWorkingSetMB > 0);
    }
}
