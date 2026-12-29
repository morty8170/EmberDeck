using System.Diagnostics;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;
using Xunit.Abstractions;

namespace EmberDeck.Tests;

/// <summary>The recorder of the last seconds and the engine around it on a real graphics card, but only with a window and a tone of its
/// own. How exact pictures and sound are is proven in <see cref="ClipEngineTests"/>; here it is about starting, tapping, ending.</summary>
[Collection(DesktopCollection.Name)]
public sealed class ReplayRecorderTests(ITestOutputHelper output) : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("emberdeck-recorder-").FullName;
    public void Dispose() => Directory.Delete(_folder, true);
    private void Say(FormattableString text) => output.WriteLine("MEASURED " + FormattableString.Invariant(text));
    private static double Ms(long ticks) => ticks / 1e4;

    /// <summary>The real engine; instead of a screen it gets this window, instead of the PC's sound this output.</summary>
    private sealed class Rig : IDisposable
    {
        public readonly PatternWindow Window;
        public readonly CaptureEngine Engine;
        public readonly MonitorInfo Screen;
        public readonly List<ReplayNews> News = [];
        public volatile bool Gone;
        public ISoundOutputs? Outputs;
        public Rig(string folder, int width, int height, ISoundOutputs? outputs = null)
        {
            Window = new(width, height);
            Outputs = outputs;
            Screen = new("test", MonitorService.Read().FirstOrDefault(m => m.Primary)?.DeviceName ?? "", true, 0, 0, width, height);
            Engine = new(new CaptureConfig(Path.Combine(folder, "capture.json")), new StartMarker(Path.Combine(folder, "capture.starting")),
                source: (_, sound) => new((on, options) => WgcSource.OfWindow(on, Window.Handle, options), () => Gone ? null : new ScreenLook(false, 1, 0), sound ? Outputs : null));
        }
        public ReplayPlan Plan(int seconds, CaptureQuality quality = CaptureQuality.Normal) => new(Screen.Id, seconds, quality, Outputs != null, false);
        public async Task<IReplay> StartAsync(ReplayPlan plan)
        {
            Assert.Equal(CaptureAbility.Ok, await Engine.ProbeAsync(plan, Screen, default));
            var replay = await Engine.StartAsync(plan, Screen, false, news => { lock (News) News.Add(news); }, default);
            Assert.True(SpinWait.SpinUntil(() => Heard(ReplayNews.FirstPicture), 6000));
            return replay;
        }
        public bool Heard(ReplayNews news) { lock (News) return News.Contains(news); }
        public void Dispose() { Engine.Dispose(); Window.Dispose(); }
    }
    private static long Memory() { using var me = Process.GetCurrentProcess(); return me.PrivateMemorySize64; }

    /// <summary>Decodes the whole file. The numbers in the pictures never go back.</summary>
    private static (int Pictures, double Seconds, int? Last, bool Sound) Read(string file, Rig rig, double scale)
    {
        using var media = MfApi.TryStart()!;
        var clip = ClipReader.Read(file, (nv12, stride) => rig.Window.Look(nv12, stride, scale));
        var numbers = clip.Pictures.Select(p => PatternWindow.Number(p.Seen)).OfType<int>().ToArray();
        Assert.All(numbers.Zip(numbers.Skip(1)), p => Assert.True(p.Second >= p.First));
        return (clip.Pictures.Count, clip.Pictures[^1].Time / 1e7, numbers[^1], clip.HasSound);
    }

    [CaptureDeviceFact]
    public async Task A_tap_becomes_a_file_while_it_goes_on_and_after_it_has_ended()
    {
        var free = QuietTone.FreeOutputs();
        Assert.True(free.Count > 0, "No sound output that nobody uses.");
        using var tone = new QuietTone(free[0]);
        using var rig = new Rig(_folder, 3440, 1440, new ChosenOutput(free[0]));
        // The try loads drivers that stay: they belong to the price of the first start.
        var before = Memory();
        var began = SynchApi.Now;
        await using var replay = await rig.StartAsync(rig.Plan(15));
        Say($"probe and start to the first encoded picture {Ms(SynchApi.Now - began):0} ms");
        await Task.Delay(8000);
        for (var i = 0; i < 3; i++)
        {
            var tap = SynchApi.Now;
            using var cut = await replay.CutAsync(tap, 5, default);
            var ready = Ms(SynchApi.Now - tap);
            var file = Path.Combine(_folder, $"{i}.part.mp4");
            await cut.WriteAsync(file, default);
            Say($"tap {i + 1}: picture and seconds after {ready:0} ms, file after {Ms(SynchApi.Now - tap):0} ms, {new FileInfo(file).Length / 1e6:0.0} MB");
            Assert.Equal((5d, 3440, 1440, 2580, 1080), (cut.Seconds, cut.Picture.Width, cut.Picture.Height, cut.Size.Width, cut.Size.Height));
            Assert.InRange(new FileInfo(file).Length, cut.Bytes * .97, cut.Bytes * 1.05 + 50_000); // the parameters in front of every key frame stand in the file once
            var read = Read(file, rig, 2580 / 3440.0);
            Assert.True(read.Sound);
            Assert.InRange(read.Seconds, 4.9, 6.1);
            Assert.InRange(ready, 0, 400);
            // The last picture of the file is the one of the tap, not one from later.
            Assert.InRange(Ms(tap - rig.Window.PaintedAt(read.Last!.Value)), -5, 90);
            await Task.Delay(500);
        }
        // Two taps at the same moment.
        var both = await Task.WhenAll(replay.CutAsync(SynchApi.Now, 5, default), replay.CutAsync(SynchApi.Now, 2, default));
        Assert.Equal([5d, 2d], both.Select(c => c.Seconds));
        foreach (var one in both) one.Dispose();

        var recorder = Inside(replay);
        Say($"engine without the ring {(Memory() - before - recorder.Allocated) / 1e6:0} MB, ring {recorder.Allocated / 1e6:0.0} MB for {CaptureSizes.ClipBytes(recorder.Size, 15 + 2) / 1e6:0.0} MB planned; ticks {recorder.Ticks}, skipped {recorder.Skipped}");
        var ended = SynchApi.Now;
        await replay.FreezeAsync();
        Say($"froze in {Ms(SynchApi.Now - ended):0} ms");
        await Task.Delay(1500);
        using (var cut = await replay.CutAsync(SynchApi.Now, 15, default))
        {
            var file = Path.Combine(_folder, "held.part.mp4");
            await cut.WriteAsync(file, default);
            var read = Read(file, rig, 2580 / 3440.0);
            Assert.InRange(Ms(ended - rig.Window.PaintedAt(read.Last!.Value)), -60, 120); // nothing from after the end
            Assert.Equal((3440, 1440), (cut.Picture.Width, cut.Picture.Height));
        }
        Assert.DoesNotContain(rig.News, n => n is not ReplayNews.FirstPicture);
        Assert.False(File.Exists(Path.Combine(_folder, "capture.starting")));
        Assert.Null(tone.Failure);
    }

    /// <summary>The recorder inside what the engine hands out.</summary>
    private static ReplayRecorder Inside(IReplay replay) =>
        replay.GetType().GetFields(System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance).Select(f => f.GetValue(replay)).OfType<ReplayRecorder>().Single();

    [CaptureDeviceFact]
    public async Task Dropping_gives_all_memory_back_also_in_the_middle_of_a_clip()
    {
        using var rig = new Rig(_folder, 1920, 1080);
        var replay = await rig.StartAsync(rig.Plan(15));
        await Task.Delay(2500);
        var recorder = Inside(replay);
        var cut = await replay.CutAsync(SynchApi.Now, 15, default);
        Assert.Equal(2, cut.Seconds, 1.0);
        var watch = Stopwatch.StartNew();
        await replay.DisposeAsync();
        Say($"dropped in {watch.ElapsedMilliseconds} ms");
        Assert.True(recorder.Allocated > 0); // what the clip still needs
        await cut.WriteAsync(Path.Combine(_folder, "late.part.mp4"), default);
        cut.Dispose();
        Assert.Equal(0, recorder.Allocated);
        await Assert.ThrowsAsync<CaptureException>(() => replay.CutAsync(SynchApi.Now, 15, default));
    }

    [CaptureDeviceFact]
    public async Task A_screen_that_goes_is_said_once_and_the_seconds_before_it_stay()
    {
        using var rig = new Rig(_folder, 1920, 1080);
        await using var replay = await rig.StartAsync(rig.Plan(15));
        await Task.Delay(3000);
        rig.Gone = true;
        Assert.True(SpinWait.SpinUntil(() => rig.Heard(ReplayNews.ScreenGone), 3000));
        await Task.Delay(1500);
        Assert.Single(rig.News, ReplayNews.ScreenGone);
        using var cut = await replay.CutAsync(SynchApi.Now, 15, default);
        Assert.InRange(cut.Seconds, 2, 5);
        await cut.WriteAsync(Path.Combine(_folder, "gone.part.mp4"), default);
        Assert.True(Read(Path.Combine(_folder, "gone.part.mp4"), rig, 1).Pictures > 100);
    }

    /// <summary>capture-design 22, row 4: a picture of the same source by a session of its own, while the seconds are recorded.</summary>
    [CaptureDeviceFact]
    public async Task A_screenshot_beside_it_works_and_costs_no_picture()
    {
        using var rig = new Rig(_folder, 3440, 1440);
        await using var replay = await rig.StartAsync(rig.Plan(15));
        await Task.Delay(2000);
        var recorder = Inside(replay);
        var skipped = recorder.Skipped;
        for (var i = 0; i < 5; i++)
        {
            var began = SynchApi.Now;
            var picture = await Task.Run(() =>
            {
                using var on = CaptureDevice.On(Card(rig));
                using var source = WgcSource.OfWindow(on, rig.Window.Handle, new());
                return ScreenshotTaker.Read(on, source, null, default);
            });
            Assert.Equal((3440, 1440), (picture.Width, picture.Height));
            Say($"screenshot {i + 1} beside it {Ms(SynchApi.Now - began):0} ms");
            await Task.Delay(400);
        }
        Say($"skipped meanwhile {recorder.Skipped - skipped} of {recorder.Ticks}");
        Assert.DoesNotContain(rig.News, n => n is not ReplayNews.FirstPicture);
    }
    private static long Card(Rig rig) => DisplayColorInfo.Read(rig.Screen.DeviceName)!.Card;

    [CaptureDeviceFact]
    public async Task Ten_starts_on_one_device_leave_nothing_behind()
    {
        using var rig = new Rig(_folder, 1920, 1080);
        var rounds = new List<(int Handles, int Threads, double Memory, double Start, double Stop)>();
        for (var i = 0; i < 12; i++)
        {
            lock (rig.News) rig.News.Clear();
            var began = SynchApi.Now;
            var replay = await rig.StartAsync(rig.Plan(15));
            var up = Ms(SynchApi.Now - began);
            await Task.Delay(600);
            began = SynchApi.Now;
            await replay.DisposeAsync();
            var down = Ms(SynchApi.Now - began);
            Assert.True(Inside(replay).Clean);
            GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect();
            using var me = Process.GetCurrentProcess();
            rounds.Add((me.HandleCount, me.Threads.Count, me.PrivateMemorySize64 / 1e6, up, down));
        }
        Say($"first start {rounds[0].Start:0} ms, later ones {rounds.Skip(1).Average(r => r.Start):0} ms (most {rounds.Skip(1).Max(r => r.Start):0}); stop {rounds.Average(r => r.Stop):0} ms (most {rounds.Max(r => r.Stop):0})");
        foreach (var (r, i) in rounds.Select((r, i) => (r, i))) Say($"round {i + 1}: {r.Handles} handles, {r.Threads} threads, {r.Memory:0} MB");
        var (first, last) = (rounds[4], rounds[^1]);
        Assert.True((last.Handles - first.Handles) / 7.0 <= 5, "handles"); Assert.True(last.Threads <= first.Threads + 4, "threads"); Assert.True(last.Memory <= first.Memory + 40, "memory");
        Assert.True(rounds.Skip(1).All(r => r is { Start: < 2000, Stop: < 300 }));
    }

    /// <summary>What the settings promise as "about {n} MB": the program with everything the seconds need, per size.</summary>
    [CaptureDeviceFact]
    public async Task What_the_kept_seconds_really_take()
    {
        var free = QuietTone.FreeOutputs();
        foreach (var (width, height, quality) in new[] { (1920, 1080, CaptureQuality.Small), (1920, 1080, CaptureQuality.Normal), (3440, 1440, CaptureQuality.Normal), (3440, 1440, CaptureQuality.Full) })
        {
            using var rig = new Rig(_folder, width, height, free.Count > 0 ? new ChosenOutput(free[0]) : null);
            GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect();
            await Task.Delay(300);
            var before = Memory();
            var replay = await rig.StartAsync(rig.Plan(15, quality));
            await Task.Delay(19_000);
            var recorder = Inside(replay);
            var (all, ring, planned) = (Memory() - before, recorder.Allocated, CaptureSizes.ClipBytes(recorder.Size, 15 + 2));
            Say($"{width}x{height} {quality}: {all / 1e6:0} MB in all, ring {ring / 1e6:0.0} MB ({ring / (double)planned:0.00} of the planned bits), the rest {(all - ring) / 1e6:0} MB; shown {CaptureSizes.ShownMemory(recorder.Size, 15)} MB");
            await replay.DisposeAsync();
        }
    }
}
