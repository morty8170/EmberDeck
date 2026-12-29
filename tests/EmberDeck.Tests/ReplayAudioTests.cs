using System.Diagnostics;
using System.Runtime.InteropServices;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Tests;

/// <summary>The sound of the kept seconds with outputs that only exist here: no sound device is opened.</summary>
public sealed class ReplayAudioTests(Xunit.Abstractions.ITestOutputHelper output) : IDisposable
{
    private const long Ms = 10_000;
    private readonly IDisposable? _media = MfApi.TryStart();
    private readonly ReplayRing _ring = new(20, pictures: false);
    private readonly Outputs _outputs = new();
    private int _lost;
    public void Dispose() { _ring.Dispose(); _media?.Dispose(); }

    private sealed class Outputs : ISoundOutputs
    {
        public volatile string? Now = "speakers";
        public volatile Exception? Refuses, Confuses;
        /// <summary>Opening one takes until this is set.</summary>
        public volatile ManualResetEventSlim? Door;
        /// <summary>Every one is over as soon as it is open.</summary>
        public volatile bool EndsAtOnce;
        public volatile int Tries;
        public readonly List<Source> Opened = [];
        public string? Current() => Confuses is { } why ? throw why : Now;
        public ISoundSource Open(string id, SoundPacket packet, Action<Exception?> ended)
        {
            Tries++;
            Door?.Wait();
            if (Refuses is { } why) throw why;
            var source = new Source(id, packet, ended);
            if (EndsAtOnce) { ended(null); return source; }
            lock (Opened) Opened.Add(source);
            return source;
        }
        public Source? Last { get { lock (Opened) return Opened.LastOrDefault(); } }
        public int Count { get { lock (Opened) return Opened.Count; } }
    }
    private sealed class Source(string id, SoundPacket packet, Action<Exception?> ended) : ISoundSource
    {
        public string Id => id;
        public volatile bool Closed;
        /// <summary>Closing takes until this is set: Windows' recorder wakes up late when nothing plays.</summary>
        public volatile ManualResetEventSlim? Slow;
        public void Tone(long from, int frames)
        {
            var pcm = new short[frames * 2];
            for (var i = 0; i < frames; i++) pcm[i * 2] = pcm[i * 2 + 1] = (short)(9000 * Math.Sin(2 * Math.PI * 1000 * i / 48000));
            packet(MemoryMarshal.AsBytes(pcm.AsSpan()), from, false);
        }
        public void End(Exception? why) => ended(why);
        public void Dispose() { Slow?.Wait(); Closed = true; }
    }
    private ReplayAudio Begin(long start, Clock? clock = null) => new(_ring, _outputs, start, () => Interlocked.Increment(ref _lost), TimeSpan.FromMilliseconds(100), clock == null ? null : clock.Now);
    private static bool Wait(Func<bool> what) => SpinWait.SpinUntil(what, Hang.Limit);
    /// <summary>A time that stands still until the test moves it, so a busy PC changes nothing.</summary>
    private sealed class Clock
    {
        private long _at = SynchApi.Now;
        /// <summary>What happens the next time the thread of the sound looks at it.</summary>
        public volatile Action? Meanwhile;
        public long At => Volatile.Read(ref _at);
        public void Forward(int ms) => Interlocked.Add(ref _at, ms * Ms);
        public long Now()
        {
            if (Thread.CurrentThread.Name == "EmberDeck replay audio" && Meanwhile is { } happens) { Meanwhile = null; happens(); }
            return At;
        }
    }
    /// <summary>How many loud samples there are between two moments.</summary>
    private static int Loud(short[] heard, int fromMs, int toMs) => heard[(fromMs * 48)..(toMs * 48)].Count(v => Math.Abs((int)v) > 1500);

    /// <summary>What a player would hear, one number per sample, from <paramref name="start"/> on.</summary>
    private short[] Heard(ReplayAudio audio, long start)
    {
        using var cut = _ring.Take(0, long.MaxValue);
        var bytes = new List<(byte[] Bytes, long Time)>();
        foreach (var item in cut.Items) item.Read(item.Time, (span, time) => bytes.Add((span.ToArray(), time)));
        Assert.All(bytes.Zip(bytes.Skip(1)), pair => Assert.InRange(pair.Second.Time - pair.First.Time, 213_332, 213_334)); // no gap, no overlap
        Assert.InRange(bytes[0].Time - start, 0, 1);
        return Aac.Decode(audio.Type, bytes.Select(b => b.Bytes));
    }

    [MediaFoundationFact]
    public async Task Sound_lands_where_it_was_played_and_silence_fills_the_rest_up_to_the_tap()
    {
        var clock = new Clock();
        var start = clock.At;
        using var audio = Begin(start, clock);
        Assert.True(Wait(() => _outputs.Last != null));
        _outputs.Last!.Tone(start + 100 * Ms, 4800);
        clock.Forward(400);
        var tap = clock.At;
        var done = audio.CompleteAsync(tap);
        clock.Forward(1100);
        await done.WaitAsync(Hang.Limit);
        Assert.True(_ring.LastAt!.Value + 213_333 >= tap, $"the last {(tap - _ring.LastAt.Value) / Ms} ms are missing"); // the encoder holds the newest pieces back
        var heard = Heard(audio, start);
        var first = Array.FindIndex(heard, v => Math.Abs((int)v) > 1500);
        var last = Array.FindLastIndex(heard, v => Math.Abs((int)v) > 1500);
        Assert.InRange(first, 4800 - 200, 4800 + 200);
        Assert.InRange(last, 9600 - 200, 9600 + 200);
        Assert.Equal(0, _lost);
    }

    /// <summary>A clip beside a game: the output's thread gets no turn for a while, and what it has to hand over comes late. The tap waits for the
    /// sound, not for a time.</summary>
    [MediaFoundationFact]
    public async Task The_last_moment_before_the_tap_is_not_replaced_by_silence_however_late_it_comes()
    {
        var clock = new Clock();
        var start = clock.At;
        using var audio = Begin(start, clock);
        Assert.True(Wait(() => _outputs.Last != null));
        clock.Forward(290);
        _outputs.Last!.Tone(start + 50 * Ms, 190 * 48);
        clock.Forward(10);
        var tap = clock.At;
        var done = audio.CompleteAsync(tap);
        clock.Forward(500);
        await Task.Delay(100); // only time to do the wrong thing
        Assert.False(done.IsCompleted);
        _outputs.Last!.Tone(tap - 60 * Ms, 150 * 48);
        await done.WaitAsync(Hang.Limit); // the clock stands still: it is the sound that ends the waiting
        var heard = Heard(audio, start);
        Assert.True(Loud(heard, 95, 235) > 140 * 48 * .8 && Loud(heard, 245, 299) > 54 * 48 * .8, $"{Loud(heard, 95, 235)} and {Loud(heard, 245, 299)}");
        Assert.Equal(0, _lost);
    }

    /// <summary>The thread that puts the sound together gets no turn for one and a half seconds: what came meanwhile lies in its queue, and is
    /// taken before silence is written over it.</summary>
    [MediaFoundationFact]
    public async Task Sound_that_comes_while_this_program_is_held_up_is_kept()
    {
        var clock = new Clock();
        var start = clock.At;
        using var audio = Begin(start, clock);
        Assert.True(Wait(() => _outputs.Last != null));
        clock.Meanwhile = () => { _outputs.Last!.Tone(start, 100 * 48); clock.Forward(1500); };
        Assert.True(Wait(() => clock.Meanwhile == null));
        var done = audio.CompleteAsync(clock.At);
        clock.Forward(1100);
        await done.WaitAsync(Hang.Limit);
        Assert.True(Loud(Heard(audio, start), 5, 95) > 90 * 48 * .8);
    }

    [MediaFoundationTheory]
    [InlineData(null, 150)] [InlineData(300, 310)] // nothing has played at all; the music ended just before
    public async Task Without_sound_a_tap_does_not_wait_for_any(int? endedBefore, int ms)
    {
        var clock = new Clock();
        using var audio = Begin(clock.At, clock);
        Assert.True(Wait(() => _outputs.Last != null));
        if (endedBefore is { } ago) { _outputs.Last!.Tone(clock.At, 48); clock.Forward(ago); } else clock.Forward(300);
        var done = audio.CompleteAsync(clock.At);
        clock.Forward(ms);
        await done.WaitAsync(Hang.Limit);
    }

    /// <summary>On request, in real time: every core is busy as beside a game, and the output's thread has no priority. A tap may take longer then, but
    /// no clip ends in silence while something plays, and none has a hole.</summary>
    [CaptureDeviceFact]
    public async Task On_a_busy_PC_no_sound_before_a_tap_is_lost()
    {
        using var media = MfApi.TryStart();
        using var stop = new CancellationTokenSource();
        for (var i = 0; i < Environment.ProcessorCount * 4; i++) new Thread(() => { while (!stop.IsCancellationRequested) Thread.SpinWait(5000); }) { IsBackground = true }.Start();
        var (waits, ends, holes) = (new List<long>(), new List<int>(), new List<int>());
        try
        {
            for (var round = 0; round < 16; round++)
            {
                using var ring = new ReplayRing(20, pictures: false);
                var outputs = new Outputs();
                var start = SynchApi.Now;
                using var audio = new ReplayAudio(ring, outputs, start, () => { });
                Assert.True(Wait(() => outputs.Last != null));
                // As Windows does it: whatever was played since the last look, in pieces of 10 ms.
                using var over = new CancellationTokenSource();
                long came = 0;
                var player = new Thread(() =>
                {
                    Volatile.Write(ref came, SynchApi.Now);
                    for (var at = start; !over.IsCancellationRequested; Thread.Sleep(5))
                        for (; at + 10 * Ms <= SynchApi.Now; at += 10 * Ms) outputs.Last!.Tone(at, 480);
                }) { IsBackground = true, Priority = ThreadPriority.Highest };
                player.Start();
                Assert.True(Wait(() => Volatile.Read(ref came) != 0));
                await Task.Delay(1000 + round * 7);
                var tap = SynchApi.Now;
                await audio.CompleteAsync(tap);
                waits.Add((SynchApi.Now - tap) / Ms);
                over.Cancel();
                using var cut = ring.Take(0, long.MaxValue);
                var pieces = new List<byte[]>();
                foreach (var item in cut.Items) item.Read(item.Time, (span, _) => pieces.Add(span.ToArray()));
                var heard = Aac.Decode(audio.Type, pieces);
                // Quiet stretches of 2 ms, from the moment the first sound came: at the end of the clip, and anywhere in it.
                var (from, until) = ((int)((came - start) / Ms), (int)((tap - start) / Ms));
                var quiet = Enumerable.Range(0, until / 2).Where(i => i * 2 >= from && (i + 1) * 96 <= heard.Length && Loud(heard, i * 2, i * 2 + 2) < 20).ToList();
                var end = 0;
                while (quiet.Contains(until / 2 - 1 - end)) end++;
                ends.Add(end * 2);
                holes.Add(quiet.Count * 2 - end * 2);
            }
        }
        finally { stop.Cancel(); }
        var said = $"tap answered after {waits.Average():0} ms on average, {waits.Max()} at most; clips that end in silence {ends.Count(e => e > 4)} of {ends.Count}, longest {ends.Max()} ms; silence inside {holes.Count(h => h > 4)} of {holes.Count}, longest {holes.Max()} ms";
        output.WriteLine("MEASURED " + said);
        Assert.True(ends.Max() <= 4 && holes.Max() <= 4, said);
    }

    /// <summary>In real time, on request: a busy PC says nothing about the program.</summary>
    [CaptureDeviceFact]
    public async Task While_something_plays_a_tap_is_answered_in_less_than_200_ms()
    {
        using var media = MfApi.TryStart();
        var start = SynchApi.Now;
        using var audio = Begin(start);
        Assert.True(Wait(() => _outputs.Last != null));
        await Task.Delay(300);
        var tap = SynchApi.Now;
        var done = audio.CompleteAsync(tap);
        await Task.Delay(20); // Windows hands a packet over a little after it was played
        _outputs.Last!.Tone(tap - 60 * Ms, 150 * 48);
        await done;
        Assert.True(SynchApi.Now - tap < 200 * Ms, $"{(SynchApi.Now - tap) / Ms} ms");
    }

    [MediaFoundationFact]
    public async Task Another_output_is_opened_with_silence_in_between_and_the_ring_stays()
    {
        var clock = new Clock();
        var start = clock.At;
        using var audio = Begin(start, clock);
        Assert.True(Wait(() => _outputs.Last != null));
        _outputs.Last!.Tone(start, 4800);
        _outputs.Now = "headset";
        audio.DeviceChanged();
        Assert.True(Wait(() => _outputs.Count == 2));
        Assert.True(Wait(() => _outputs.Opened[0].Closed));
        Assert.Equal("headset", _outputs.Last!.Id);
        _outputs.Opened[0].Tone(start + 200 * Ms, 4800); // too late, from the old one
        _outputs.Last!.Tone(start + 400 * Ms, 4800);
        clock.Forward(600);
        var done = audio.CompleteAsync(clock.At);
        clock.Forward(1100);
        await done.WaitAsync(Hang.Limit);
        var heard = Heard(audio, start);
        Assert.True(Loud(heard, 10, 90) > 2000 && Loud(heard, 410, 490) > 2000);
        Assert.Equal(0, Loud(heard, 120, 380));
        Assert.Equal(0, _lost);
        // The same output reported again changes nothing.
        audio.DeviceChanged(); audio.DeviceChanged();
        await Task.Delay(150);
        Assert.Equal(2, _outputs.Count);
    }

    [MediaFoundationFact]
    public async Task Without_an_output_there_is_silence_and_it_is_said_once()
    {
        _outputs.Now = null;
        var start = SynchApi.Now;
        using var audio = Begin(start);
        await Task.Delay(500);
        await audio.CompleteAsync(SynchApi.Now);
        Assert.All(Heard(audio, start), v => Assert.InRange((int)v, -3, 3));
        Assert.Equal(1, _lost);
        // One that comes later is found without a message from Windows.
        _outputs.Now = "speakers";
        Assert.True(Wait(() => _outputs.Count == 1));
    }

    [MediaFoundationFact]
    public async Task A_source_that_ends_or_refuses_is_opened_again()
    {
        using var audio = Begin(SynchApi.Now);
        Assert.True(Wait(() => _outputs.Count == 1));
        _outputs.Refuses = new COMException("exclusive", unchecked((int)0x8889000A));
        _outputs.Last!.End(new COMException("gone", unchecked((int)0x88890004)));
        Assert.True(Wait(() => _outputs.Opened[0].Closed && _lost == 1));
        await Task.Delay(400); // several tries, one message
        Assert.Equal((1, 1), (_lost, _outputs.Count));
        _outputs.Refuses = null;
        Assert.True(Wait(() => _outputs.Count == 2));
        // A second loss is a new one, once there was sound for a while.
        await Task.Delay(300);
        _outputs.Refuses = new InvalidOperationException("again");
        _outputs.Last!.End(null);
        Assert.True(Wait(() => _lost == 2));
    }

    [MediaFoundationFact]
    public async Task A_tap_does_not_wait_for_an_output_that_opens_slowly_or_never()
    {
        using var door = new ManualResetEventSlim();
        _outputs.Door = door;
        var start = SynchApi.Now;
        var audio = Begin(start);
        try
        {
            Assert.True(Wait(() => _outputs.Tries == 1));
            await Task.Delay(300);
            var tap = SynchApi.Now;
            var done = audio.CompleteAsync(tap);
            await done.WaitAsync(Hang.Limit); // the output is not open yet, so nothing waited for it
            Assert.True(_ring.LastAt!.Value + 213_333 >= tap); // with silence up to the tap
            audio.Dispose();
            Assert.True(audio.Ended);
        }
        finally { door.Set(); }
        Assert.True(Wait(() => _outputs.Last is { Closed: true })); // too late: it is closed again
    }

    [MediaFoundationFact]
    public async Task A_tap_does_not_wait_for_an_output_that_closes_slowly()
    {
        using var audio = Begin(SynchApi.Now);
        Assert.True(Wait(() => _outputs.Last != null));
        var old = _outputs.Last!;
        using var closing = new ManualResetEventSlim();
        old.Slow = closing;
        _outputs.Now = "headset";
        audio.DeviceChanged();
        await Task.Delay(200);
        await audio.CompleteAsync(SynchApi.Now).WaitAsync(Hang.Limit); // the old one still closes, so nothing waited for it
        Assert.False(old.Closed);
        closing.Set();
        Assert.True(Wait(() => _outputs.Last!.Id == "headset"));
    }

    [MediaFoundationTheory]
    [InlineData(true)] [InlineData(false)]
    public async Task Whatever_an_output_throws_costs_only_its_sound(bool whileAsking)
    {
        using var audio = Begin(SynchApi.Now);
        Assert.True(Wait(() => _outputs.Count == 1));
        await Task.Delay(300);
        if (whileAsking) _outputs.Confuses = new InvalidCastException("odd"); else _outputs.Refuses = new InvalidCastException("odd");
        _outputs.Last!.End(null);
        Assert.True(Wait(() => _lost == 1));
        Assert.True(Wait(() => _ring.LastAt != null)); // the first piece takes about 300 ms
        var before = _ring.LastAt!.Value;
        Assert.True(Wait(() => _ring.LastAt!.Value - before > 400 * Ms), "no silence any more");
        (_outputs.Confuses, _outputs.Refuses) = (null, null);
        Assert.True(Wait(() => _outputs.Count == 2));
        Assert.Equal(1, _lost);
    }

    [MediaFoundationFact]
    public async Task Whoever_is_told_about_the_loss_cannot_stop_the_silence()
    {
        _outputs.Now = null;
        var start = SynchApi.Now;
        using var audio = new ReplayAudio(_ring, _outputs, start, () => { if (Interlocked.Increment(ref _lost) == 1) throw new DivideByZeroException(); }, TimeSpan.FromMilliseconds(100));
        Assert.True(Wait(() => _lost == 1));
        await Task.Delay(600);
        await audio.CompleteAsync(SynchApi.Now);
        Assert.True(_ring.LastAt!.Value - start > 500 * Ms);
        Assert.Equal(1, _lost);
    }

    [MediaFoundationFact]
    public async Task An_output_that_ends_at_once_is_opened_again_with_a_pause()
    {
        _outputs.EndsAtOnce = true;
        using var audio = Begin(SynchApi.Now);
        // Once every 100 ms here, however long this PC really takes for the waiting.
        var since = Stopwatch.StartNew();
        int Most() => (int)(since.ElapsedMilliseconds / 100) + 2;
        Assert.True(Wait(() => _outputs.Tries >= 4));
        await Task.Delay(200);
        var tries = _outputs.Tries;
        Assert.InRange(tries, 4, Most());
        // Windows reports each of our own tries as a change, too.
        since.Restart();
        for (var i = 0; i < 50; i++) { audio.DeviceChanged(); await Task.Delay(10); }
        var more = _outputs.Tries - tries;
        Assert.InRange(more, 2, Most());
        Assert.Equal(1, _lost);
        // Another output is worth a try at once.
        _outputs.EndsAtOnce = false; _outputs.Now = "headset";
        audio.DeviceChanged();
        Assert.True(Wait(() => _outputs.Last?.Id == "headset"));
    }

    [MediaFoundationFact]
    public async Task When_the_sound_itself_breaks_taps_are_answered_and_the_output_is_closed()
    {
        _ring.Add([1], long.MaxValue / 2); // nothing fits behind this
        using var audio = Begin(SynchApi.Now);
        Assert.True(Wait(() => _outputs.Last is { Closed: true }));
        Assert.Equal(1, _lost);
        var done = audio.CompleteAsync(SynchApi.Now + 60_000 * Ms);
        await done.WaitAsync(Hang.Limit);
        await Task.Delay(300);
        Assert.Equal(1, _outputs.Tries); // nobody listens any more
    }

    [MediaFoundationFact]
    public void The_end_closes_the_output_and_answers_whoever_still_waits()
    {
        var audio = Begin(SynchApi.Now);
        Assert.True(Wait(() => _outputs.Last != null));
        var waiting = audio.CompleteAsync(SynchApi.Now + 60_000 * Ms);
        audio.Dispose(); audio.Dispose();
        Assert.True(audio.Ended);
        Assert.True(Wait(() => _outputs.Last!.Closed));
        Assert.True(waiting.IsCompleted);
        Assert.True(audio.CompleteAsync(SynchApi.Now).IsCompleted);
        var last = _ring.LastAt;
        _outputs.Last!.Tone(SynchApi.Now, 4800);
        Thread.Sleep(100);
        Assert.Equal(last, _ring.LastAt);
        audio.Type.GetGuid(MfApi.Keys.Subtype); // still there for a clip that waits
    }

    [MediaFoundationFact]
    public void The_end_does_not_wait_for_an_output_that_closes_slowly()
    {
        var audio = Begin(SynchApi.Now);
        Assert.True(Wait(() => _outputs.Last != null));
        var output = _outputs.Last!;
        using var closing = new ManualResetEventSlim();
        output.Slow = closing;
        Thread.Sleep(150);
        audio.Dispose();
        Assert.True(audio.Ended);
        Assert.False(output.Closed, "the end waited for the output");
        var last = _ring.LastAt;
        output.Tone(SynchApi.Now, 4800);
        closing.Set();
        Assert.True(Wait(() => output.Closed)); // it is closed all the same
        Assert.Equal(last, _ring.LastAt);
    }

    [Fact]
    public void EmberDeck_leaves_its_own_sound_session_out_of_the_mixer()
    {
        uint own = (uint)Environment.ProcessId, other = own + 4, windows = 0;
        Assert.Equal((true, false, false), (AudioService.Own(own), AudioService.Own(other), AudioService.Own(windows)));
        // Real sessions need a sound card, so ClipEngineTests look at them only on request. That the mixer (it leaves ours out) and the
        // sleep timer (it takes ours for no music) really ask is checked here, whichever way the file reads its sessions.
        var code = CatchScanner.Mask(Repository.Read("src/EmberDeck/Services/AudioService.cs"));
        Assert.Matches(@"\bif \(Own\(", code);
        Assert.Matches("&& !OfDeck\\(", code);
        Assert.Matches(@"bool OfDeck\(int pid\) => Own\(", code);
    }

    /// <summary>Windows' AAC decoder.</summary>
    private static class Aac
    {
        public static short[] Decode(MfObjects.MediaType type, IEnumerable<byte[]> frames)
        {
            using var decoder = ComBase.Create<MfTransform.Transform>(new Guid("32d186a7-218f-4c75-8876-dd77273a8999")); // CMSAACDecMFT
            decoder.SetInputType(type);
            using (var pcm = MfApi.CreateMediaType())
            {
                pcm.Set(MfApi.Keys.MajorType, MfApi.Major.Audio); pcm.Set(MfApi.Keys.Subtype, MfApi.Subtypes.Pcm); pcm.Set(MfApi.Keys.SamplesPerSecond, 48000u); pcm.Set(MfApi.Keys.Channels, 2u);
                pcm.Set(MfApi.Keys.BitsPerSample, 16u); pcm.Set(MfApi.Keys.BlockAlignment, 4u); pcm.Set(MfApi.Keys.BytesPerSecond, 192000u);
                decoder.SetOutputType(pcm);
            }
            var heard = new List<short>();
            long time = 0;
            foreach (var frame in frames)
            {
                using var sample = MfApi.CreateSample();
                using (var buffer = MfApi.CreateBuffer(frame.Length)) { buffer.Write(frame); sample.Add(buffer); }
                sample.Time = time; sample.Duration = 213_333; time += 213_333;
                Assert.True(decoder.TryPut(sample));
                while (true)
                {
                    using var room = MfApi.CreateSample();
                    using (var buffer = MfApi.CreateBuffer(Math.Max(decoder.DescribeOutput().Size, 1 << 15))) room.Add(buffer);
                    if (decoder.Take(room, out _) != MfTransform.Output.Sample) break;
                    using var bytes = room.Joined();
                    foreach (var value in MemoryMarshal.Cast<byte, int>(bytes.ToArray())) heard.Add((short)value);
                }
            }
            return [.. heard];
        }
    }
}
