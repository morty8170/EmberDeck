using System.Diagnostics;
using System.Runtime.InteropServices;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;
using NAudio.CoreAudioApi.Interfaces;

namespace EmberDeck.Tests;

/// <summary>The sound of the kept seconds with outputs that only exist here: no sound device is opened.</summary>
public sealed class ReplayAudioTests : IDisposable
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
        /// <summary>How long closing takes: Windows' recorder wakes up late when nothing plays.</summary>
        public int Slow;
        public void Tone(long from, int frames)
        {
            var pcm = new short[frames * 2];
            for (var i = 0; i < frames; i++) pcm[i * 2] = pcm[i * 2 + 1] = (short)(9000 * Math.Sin(2 * Math.PI * 1000 * i / 48000));
            packet(MemoryMarshal.AsBytes(pcm.AsSpan()), from, false);
        }
        public void End(Exception? why) => ended(why);
        public void Dispose() { Thread.Sleep(Slow); Closed = true; }
    }
    private ReplayAudio Begin(long start) => new(_ring, _outputs, start, () => Interlocked.Increment(ref _lost), TimeSpan.FromMilliseconds(100));
    private static bool Wait(Func<bool> what) => SpinWait.SpinUntil(what, 5000);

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
        var start = SynchApi.Now;
        using var audio = Begin(start);
        Assert.True(Wait(() => _outputs.Last != null));
        _outputs.Last!.Tone(start + 100 * Ms, 4800);
        await Task.Delay(400);
        var tap = SynchApi.Now;
        await audio.CompleteAsync(tap);
        Assert.True(_ring.LastAt!.Value + 213_333 >= tap, $"the last {(tap - _ring.LastAt.Value) / Ms} ms are missing"); // the encoder holds the newest pieces back
        var heard = Heard(audio, start);
        var first = Array.FindIndex(heard, v => Math.Abs((int)v) > 1500);
        var last = Array.FindLastIndex(heard, v => Math.Abs((int)v) > 1500);
        Assert.InRange(first, 4800 - 200, 4800 + 200);
        Assert.InRange(last, 9600 - 200, 9600 + 200);
        Assert.Equal(0, _lost);
    }

    [MediaFoundationFact]
    public async Task The_last_moment_before_the_tap_is_not_replaced_by_silence()
    {
        var start = SynchApi.Now;
        using var audio = Begin(start);
        Assert.True(Wait(() => _outputs.Last != null));
        await Task.Delay(300);
        var tap = SynchApi.Now;
        var done = audio.CompleteAsync(tap);
        await Task.Delay(20); // Windows hands a packet over a little after it was played
        _outputs.Last!.Tone(tap - 60 * Ms, 60 * 48);
        await done;
        Assert.True(SynchApi.Now - tap < 200 * Ms);
        var heard = Heard(audio, start);
        Assert.True(heard.Length - Array.FindIndex(heard, v => Math.Abs((int)v) > 1500) > 5 * 48);
    }

    [MediaFoundationFact]
    public async Task Another_output_is_opened_with_silence_in_between_and_the_ring_stays()
    {
        var start = SynchApi.Now;
        using var audio = Begin(start);
        Assert.True(Wait(() => _outputs.Last != null));
        _outputs.Last!.Tone(start, 4800);
        _outputs.Now = "headset";
        audio.DeviceChanged();
        Assert.True(Wait(() => _outputs.Count == 2));
        Assert.True(Wait(() => _outputs.Opened[0].Closed));
        Assert.Equal("headset", _outputs.Last!.Id);
        _outputs.Opened[0].Tone(start + 200 * Ms, 4800); // too late, from the old one
        _outputs.Last!.Tone(start + 400 * Ms, 4800);
        await Task.Delay(600);
        await audio.CompleteAsync(SynchApi.Now);
        var heard = Heard(audio, start);
        int Loud(int fromMs, int toMs) => heard[(fromMs * 48)..(toMs * 48)].Count(v => Math.Abs((int)v) > 1500);
        Assert.True(Loud(10, 90) > 2000 && Loud(410, 490) > 2000);
        Assert.Equal(0, Loud(120, 380));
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
            Assert.True(await Task.WhenAny(done, Task.Delay(1500)) == done, "the tap waits for the output");
            Assert.True(_ring.LastAt!.Value + 213_333 >= tap); // with silence up to the tap
            var before = Environment.TickCount64;
            audio.Dispose();
            Assert.InRange(Environment.TickCount64 - before, 0, 1000);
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
        old.Slow = 2500;
        _outputs.Now = "headset";
        audio.DeviceChanged();
        await Task.Delay(200);
        var done = audio.CompleteAsync(SynchApi.Now);
        Assert.True(await Task.WhenAny(done, Task.Delay(1500)) == done, "the tap waits for the output");
        Assert.False(old.Closed);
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
        Assert.True(await Task.WhenAny(done, Task.Delay(1000)) == done);
        await Task.Delay(300);
        Assert.Equal(1, _outputs.Tries); // nobody listens any more
    }

    [MediaFoundationFact]
    public void The_end_closes_the_output_and_answers_whoever_still_waits()
    {
        var audio = Begin(SynchApi.Now);
        Assert.True(Wait(() => _outputs.Last != null));
        var waiting = audio.CompleteAsync(SynchApi.Now + 60_000 * Ms);
        var before = Environment.TickCount64;
        audio.Dispose(); audio.Dispose();
        Assert.True(Environment.TickCount64 - before < 1000);
        Assert.True(Wait(() => _outputs.Last!.Closed));
        Assert.True(waiting.Wait(1000));
        Assert.True(audio.CompleteAsync(SynchApi.Now).Wait(1000));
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
        output.Slow = 1500;
        Thread.Sleep(150);
        audio.Dispose();
        Assert.False(output.Closed, "the end waited for the output");
        var last = _ring.LastAt;
        output.Tone(SynchApi.Now, 4800);
        Assert.True(Wait(() => output.Closed)); // it is closed all the same
        Assert.Equal(last, _ring.LastAt);
    }

    [Fact]
    public void EmberDeck_leaves_its_own_sound_session_out_of_the_mixer()
    {
        uint own = (uint)Environment.ProcessId, other = own + 4, windows = 0;
        Assert.Equal((false, true, true), (AudioService.InMixer(own), AudioService.InMixer(other), AudioService.InMixer(windows)));
        const AudioSessionState plays = AudioSessionState.AudioSessionStateActive, rests = AudioSessionState.AudioSessionStateInactive;
        Assert.Equal((false, true, false), (AudioService.IsMusic(own, plays), AudioService.IsMusic(other, plays), AudioService.IsMusic(windows, plays)));
        Assert.False(AudioService.IsMusic(other, rests));
        // Real sessions need a sound card, so ClipEngineTests check them only on request. That mixer and sleep timer ask at all, whatever
        // they are rebuilt into, is checked here.
        var code = CatchScanner.Mask(Repository.Read("src/EmberDeck/Services/AudioService.cs"));
        Assert.Matches(@"\bif \(!InMixer\(", code);
        Assert.Matches(@"\bif \(!IsMusic\(", code);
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
