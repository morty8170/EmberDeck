using System.Diagnostics;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;
using Xunit.Abstractions;

namespace EmberDeck.Tests;

/// <summary>The clip engine on a real graphics card and a real sound output, but only with a window and a tone of its own. It measures
/// time and handles, so nothing runs beside it.</summary>
[Collection(DesktopCollection.Name)]
public sealed class ClipEngineTests(ITestOutputHelper output) : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("emberdeck-engine-").FullName;
    public void Dispose() => Directory.Delete(_folder, true);
    private void Say(FormattableString text) => output.WriteLine("MEASURED " + FormattableString.Invariant(text));
    private static double Ms(long ticks) => ticks / 1e4;

    private EncoderChoice Choose(int width, int height, CaptureQuality quality)
    {
        var config = new CaptureConfig(Path.Combine(_folder, "capture.json"));
        var answer = new EncoderProbe(config, new StartMarker(Path.Combine(_folder, "capture.starting")), new EncoderBench()).Ask(width, height, quality, MonitorService.Read().FirstOrDefault(m => m.Primary)?.DeviceName);
        Assert.Equal(CaptureAbility.Ok, answer.Ability);
        return answer.Choice!;
    }

    [CaptureDeviceFact]
    public void Every_encoder_of_this_PC_is_judged()
    {
        var bench = new EncoderBench();
        var encoders = bench.Find(MonitorService.Read().FirstOrDefault(m => m.Primary)?.DeviceName)!;
        Assert.NotEmpty(encoders);
        Assert.Equal(encoders.Count, encoders.Select(e => (e.Card, e.Encoder)).Distinct().Count());
        foreach (var encoder in encoders)
            foreach (var size in new EncodedSize[] { new(1280, 720, 30, 4_000_000), new(1920, 1080, 60, 12_441_600), new(2580, 1080, 60, 16_718_400), new(3440, 1440, 60, 29_721_600), new(4096, 1152, 60, 28_311_552), new(5120, 1440, 60, 44_236_800) })
            {
                var watch = Stopwatch.StartNew();
                var said = bench.Try(encoder, size, default);
                Say($"encoder {encoder.Name}: {size.Width}x{size.Height}@{size.Fps} {said}, {bench.Last.Rate:0} pictures/s, {bench.Last.Work:0.0} ms of processor time each, try took {watch.ElapsedMilliseconds} ms");
                Assert.Equal(size.Width > 4096 ? BenchResult.Refused : BenchResult.Good, said);
            }
    }

    /// <summary>One decoded picture as a file, for the eyes of whoever runs this.</summary>
    private static void Look(string file, string to)
    {
        var n = 0;
        ClipReader.Read(file, (nv12, stride) =>
        {
            if (n++ != 60) return [];
            var height = nv12.Length / stride * 2 / 3;
            using var picture = new System.Drawing.Bitmap(stride, height);
            for (var y = 0; y < height; y++) for (var x = 0; x < stride; x++) { int v = nv12[y * stride + x]; picture.SetPixel(x, y, System.Drawing.Color.FromArgb(v, v, v)); }
            picture.Save(to, System.Drawing.Imaging.ImageFormat.Png);
            return [];
        });
    }

    private void Quiet(string id) { if (QuietTone.OthersPlay(id)) throw new InvalidOperationException("Somebody else plays on this output: thrown away."); }

    /// <summary>Records the window and the tone, saves, decodes everything and compares it with what was really painted and played.</summary>
    private async Task Prove(int width, int height, CaptureQuality quality, int seconds, double mostToSave)
    {
        var free = QuietTone.FreeOutputs();
        Assert.True(free.Count > 0, "No sound output that nobody uses.");
        var choice = Choose(width, height, quality);
        using var window = new PatternWindow(width, height);
        using var tone = new QuietTone(free[0]);
        await Task.Delay(500);
        long before;
        using (var me = Process.GetCurrentProcess()) before = me.PrivateMemorySize64;
        var began = SynchApi.Now;
        using var replay = new TestReplay(window, choice, seconds, new ChosenOutput(free[0]));
        Assert.True(SpinWait.SpinUntil(() => replay.Pictures.LastAt != null, 5000));
        Say($"{width}x{height} {quality} as {choice.Size.Width}x{choice.Size.Height}@{choice.Size.Fps}: first encoded picture {Ms(SynchApi.Now - began):0} ms after the start");
        await Task.Delay(1000);
        // The whole program without the window and the tone, which belong to the test.
        TimeSpan Work()
        {
            using var me = Process.GetCurrentProcess();
            var test = TimeSpan.Zero;
            foreach (ProcessThread thread in me.Threads) if (thread.Id == window.ThreadId || thread.Id == tone.ThreadId) test += thread.TotalProcessorTime;
            return me.TotalProcessorTime - test;
        }
        var (work, since) = (Work(), Stopwatch.StartNew());
        for (var i = 0; i < seconds + 1; i++) { await Task.Delay(1000); Quiet(free[0]); }
        var used = (Work() - work) / since.Elapsed;
        var file = Path.Combine(_folder, "clip.part.mp4");
        var skippedBefore = replay.Skipped;
        var saved = await replay.SaveAsync(file, seconds);
        Quiet(free[0]);
        await Task.Delay(300);
        Assert.Null(replay.Failure); Assert.Null(tone.Failure); Assert.Equal(0, replay.Lost);
        Say($"tap to finished file {saved.Milliseconds:0} ms (of it {saved.Waited:0} ms waiting for the last picture and sound), {saved.Bytes / 1e6:0.0} MB, {saved.Pictures} pictures");
        Say($"painted {window.Painted.Count}, drawn {replay.Drawn}, no free texture {replay.NoTexture}");
        using (var me = Process.GetCurrentProcess()) Say($"memory of the engine without the ring {(me.PrivateMemorySize64 - before - replay.Pictures.Allocated - replay.Sound.Allocated) / 1e6:0} MB");
        Say($"ticks {replay.Ticks}, skipped {replay.Skipped} (late {replay.Late}, while saving {replay.Skipped - skippedBefore}); processor {used * 100:0.0} % of one core = {used * 100 / Environment.ProcessorCount:0.00} % of the PC; ring {replay.Pictures.Allocated / 1e6:0.0} + {replay.Sound.Allocated / 1e6:0.0} MB");
        replay.Dispose();
        Say($"stop {replay.Milliseconds:0} ms, encoder drained {replay.Clean}; {replay.Slowest}");
        Assert.True(replay.Clean);

        var scale = choice.Size.Width / (double)width;
        using var media = MfApi.TryStart()!;
        if (Environment.GetEnvironmentVariable("EMBERDECK_CAPTURE_LOOK") is { Length: > 0 } look) Look(file, look);
        var clip = ClipReader.Read(file, (nv12, stride) => window.Look(nv12, stride, scale));
        Assert.Equal((choice.Size.Width, choice.Size.Height, saved.Pictures, true), (clip.Width, clip.Height, clip.Pictures.Count, clip.HasSound));
        var length = clip.Pictures[^1].Time / 1e7;
        Assert.InRange(length, seconds - 0.05, seconds + 1.1);
        var widest = clip.Pictures.Zip(clip.Pictures.Skip(1), (a, b) => b.Time - a.Time).Max();
        // Every picture in the file is the one that was captured for its tick, or the one before when there was nothing new.
        var drawn = replay.Source.Keys.Order().ToArray();
        var torn = 0;
        for (var i = 0; i < clip.Pictures.Count; i++)
        {
            var found = Array.BinarySearch(drawn, saved.Zero + clip.Pictures[i].Time + 5000); // the file rounds the times
            var captured = replay.Source[drawn[found >= 0 ? found : ~found - 1]];
            Assert.True(captured.SequenceEqual(clip.Pictures[i].Seen.Select(v => v > 128)), $"picture {i} is not the captured one: {string.Join(",", clip.Pictures[i].Seen)}");
            if (PatternWindow.Number(clip.Pictures[i].Seen) == null) torn++;
        }
        Say($"every picture is the captured one; {torn} were captured while the window was painting");
        Assert.True(torn < clip.Pictures.Count / 100);
        var numbers = clip.Pictures.Select(p => (p.Time, Number: PatternWindow.Number(p.Seen))).Where(n => n.Number != null).ToArray();
        Assert.All(numbers.Zip(numbers.Skip(1)), p => Assert.True(p.Second.Number >= p.First.Number));
        // How much later than painted a picture stands in the file: only where a new number begins.
        var pictureLate = numbers.Where((n, i) => i == 0 || numbers[i - 1].Number != n.Number).Skip(1).Select(n => (At: n.Time, Ms: Ms(saved.Zero + n.Time - window.PaintedAt(n.Number!.Value)))).ToArray();
        // How much later than played a tone stands in the file: by its middle, because AAC smears the edges.
        List<long> beeps; lock (tone.Beeps) beeps = [.. tone.Beeps];
        var soundLate = new List<(long At, double Ms)>();
        for (var i = 0; i < clip.Sound.Length; i++)
        {
            if (Math.Abs((int)clip.Sound[i]) < 41) continue;
            var end = i;
            for (var j = i; j < Math.Min(clip.Sound.Length, i + 7200); j++) if (Math.Abs((int)clip.Sound[j]) >= 41) end = j;
            var onset = clip.SoundAt + (long)(((i + end) / 2.0 - 2400) * 1e7 / 48000);
            if (end - i is > 4600 and < 5000) soundLate.Add((onset, Ms(saved.Zero + onset - beeps.MinBy(b => Math.Abs(b - saved.Zero - onset)))));
            i = end + 4800;
        }
        Assert.InRange(soundLate.Count, seconds - 2, seconds + 2);
        // The same against the time Windows reports for the screen: what the engine itself adds.
        var screenLate = replay.Shown.Select(s => (At: s.Key - saved.Zero, Ms: Ms(s.Key - s.Value))).Where(s => s.At >= 0 && s.At <= clip.Pictures[^1].Time).ToArray();
        double Picture(Func<long, bool> where) => screenLate.Where(p => where(p.At)).Average(p => p.Ms);
        double Heard(Func<long, bool> where) => soundLate.Where(p => where(p.At)).Average(p => p.Ms);
        bool First(long at) => at < 5e7; bool Last(long at) => at > clip.Pictures[^1].Time - 5e7;
        Say($"decoded {clip.Pictures.Count} pictures, {length:0.00} s, widest step {Ms(widest):0.0} ms, {numbers.Select(n => n.Number).Distinct().Count()} different ones; sound {clip.Sound.Length / 48000.0:0.00} s from {Ms(clip.SoundAt):0.0} ms on, {soundLate.Count} tones");
        Say($"later than on the screen: pictures {screenLate.Average(p => p.Ms):0.0} ms ({screenLate.Min(p => p.Ms):0.0} to {screenLate.Max(p => p.Ms):0.0})");
        Say($"later than painted and played: pictures {pictureLate.Average(p => p.Ms):0.0} ms ({pictureLate.Min(p => p.Ms):0.0} to {pictureLate.Max(p => p.Ms):0.0}), sound {soundLate.Average(p => p.Ms):0.0} ms ({soundLate.Min(p => p.Ms):0.0} to {soundLate.Max(p => p.Ms):0.0})");
        double first = Picture(First) - Heard(First), last = Picture(Last) - Heard(Last);
        Say($"picture minus sound: first 5 s {first:0.0} ms, last 5 s {last:0.0} ms");
        Assert.InRange(first, -40, 40); Assert.InRange(last, -40, 40);
        Assert.InRange((clip.SoundAt + clip.Sound.Length * 1e7 / 48000 - clip.Pictures[^1].Time) / 1e4, -45, 45); // sound up to the last picture
        Assert.True(saved.Milliseconds < mostToSave, $"{saved.Milliseconds} ms");
        Assert.True(replay.Milliseconds < 300, $"{replay.Milliseconds} ms");
        Assert.True(replay.Skipped <= replay.Ticks / 1000, $"{replay.Skipped}");
    }

    [CaptureDeviceFact]
    public async Task Every_encoder_of_this_PC_keeps_the_pace_of_a_recording()
    {
        var encoders = new EncoderBench().Find(null)!;
        using var window = new PatternWindow(3440, 1440);
        foreach (var encoder in encoders) foreach (var wait in new[] { 0, 8 })
        {
            using var replay = new TestReplay(window, new(encoder, CaptureSizes.For(3440, 1440, CaptureQuality.Full), CaptureQuality.Full), 15, null, wait);
            await Task.Delay(10_000);
            replay.Dispose();
            Say($"encoder {encoder.Name}, wait {wait} ms: {replay.Ticks} ticks at 3440x1440, skipped {replay.Skipped} (late {replay.Late}), stop {replay.Milliseconds:0} ms, drained {replay.Clean}; {replay.Slowest}");
            Assert.Null(replay.Failure); Assert.True(replay.Clean);
            // What the encoder did not take. That this thread woke up late says something about a busy PC, not about the encoder.
            Assert.True(replay.Ticks > 500 && (wait == 0 || replay.Skipped - replay.Late <= 1), $"{encoder.Name}: {replay.Skipped} of {replay.Ticks}, {replay.Late} late");
        }
    }

    [CaptureDeviceFact]
    public Task Thirty_seconds_with_sound_are_saved_and_decode_completely() => Prove(3440, 1440, CaptureQuality.Normal, 30, 600);

    [CaptureDeviceFact(minutes: true)]
    public Task Two_minutes_in_full_size() => Prove(3440, 1440, CaptureQuality.Full, 120, 2000);

    [CaptureDeviceFact(minutes: true)]
    public Task Five_minutes_stay_in_step() => Prove(1920, 1080, CaptureQuality.Normal, 300, 3000);

    [CaptureDeviceFact]
    public async Task Another_output_goes_on_after_a_short_silence()
    {
        var free = QuietTone.FreeOutputs();
        Assert.True(free.Count > 1, "Needs two sound outputs that nobody uses.");
        using var media = MfApi.TryStart()!;
        using var one = new QuietTone(free[0]);
        using var two = new QuietTone(free[1]);
        using var ring = new ReplayRing(20, pictures: false);
        var outputs = new ChosenOutput(free[0]);
        var start = SynchApi.Now;
        var lost = 0;
        using var audio = new ReplayAudio(ring, outputs, start, () => lost++);
        await Task.Delay(3500);
        var changed = SynchApi.Now;
        outputs.Id = free[1];
        audio.DeviceChanged();
        await Task.Delay(3500);
        await audio.CompleteAsync(SynchApi.Now);
        Quiet(free[0]); Quiet(free[1]);
        Assert.Equal((2, 0), (outputs.Opened, lost));
        using var cut = ring.Take(0, long.MaxValue);
        Assert.All(cut.Items.Zip(cut.Items.Skip(1)), p => Assert.InRange(p.Second.Time - p.First.Time, 213_332, 213_334));
        var pieces = new List<(long Time, int Length)>(); foreach (var item in cut.Items) pieces.Add((item.Time, item.Length));
        Say($"output changed after {Ms(changed - start):0} ms; {pieces.Count} pieces without a gap");
    }

    [CaptureDeviceFact]
    public void Listening_does_not_put_EmberDeck_into_its_own_mixer()
    {
        var free = QuietTone.FreeOutputs();
        Assert.True(free.Count > 0);
        var packets = 0;
        using var tone = new QuietTone(free[0]);
        using var source = new SoundOutputs().Open(free[0], (_, _, _) => packets++, _ => { });
        Assert.True(SpinWait.SpinUntil(() => packets > 20, 5000));
        // Windows really lists us, under the number the rule goes by …
        using (var enumerator = new NAudio.CoreAudioApi.MMDeviceEnumerator()) using (var device = enumerator.GetDevice(free[0]))
        {
            var sessions = device.AudioSessionManager.Sessions;
            Assert.Contains(Enumerable.Range(0, sessions.Count), i => AudioService.Own(sessions[i].GetProcessID));
        }
        // … and the mixer does not. The sleep timer asks for the output Windows plays on, and there no test may listen.
        using var audio = new AudioService();
        Assert.DoesNotContain(audio.Read()["sessions"]!.AsArray(), s => s!["pid"]!.ToString() == $"{Environment.ProcessId}");
    }

    [CaptureDeviceFact]
    public async Task Ten_starts_and_stops_leave_nothing_behind()
    {
        var free = QuietTone.FreeOutputs();
        var choice = Choose(1920, 1080, CaptureQuality.Normal);
        using var window = new PatternWindow(1920, 1080);
        var rounds = new List<(int Handles, int Threads, double Memory, double Start, double Stop)>();
        for (var i = 0; i < 12; i++)
        {
            var began = SynchApi.Now;
            var replay = new TestReplay(window, choice, 15, new ChosenOutput(free[0]));
            Assert.True(SpinWait.SpinUntil(() => replay.Pictures.LastAt != null, 5000));
            var up = Ms(SynchApi.Now - began);
            await Task.Delay(1000);
            replay.Dispose();
            Assert.Null(replay.Failure); Assert.True(replay.Clean);
            Assert.Equal(0, replay.Pictures.Allocated + replay.Sound.Allocated);
            GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect();
            using var me = Process.GetCurrentProcess();
            rounds.Add((me.HandleCount, me.Threads.Count, me.PrivateMemorySize64 / 1e6, up, replay.Milliseconds));
        }
        Say($"start {rounds.Average(r => r.Start):0} ms (most {rounds.Max(r => r.Start):0}), stop {rounds.Average(r => r.Stop):0} ms (most {rounds.Max(r => r.Stop):0})");
        foreach (var (r, i) in rounds.Select((r, i) => (r, i))) Say($"round {i + 1}: {r.Handles} handles, {r.Threads} threads, {r.Memory:0} MB");
        // The first ones load drivers. Windows itself keeps three handles each time the encoder of a card is loaded.
        var (first, last) = (rounds[4], rounds[^1]);
        Assert.True((last.Handles - first.Handles) / 7.0 <= 5, "handles"); Assert.True(last.Threads <= first.Threads + 4, "threads"); Assert.True(last.Memory <= first.Memory + 40, "memory");
        Assert.True(rounds.All(r => r is { Start: < 2000, Stop: < 300 }));
    }
}
