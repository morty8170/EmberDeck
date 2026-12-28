using System.Runtime.InteropServices;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;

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
        public volatile Exception? Refuses;
        public readonly List<Source> Opened = [];
        public string? Current() => Now;
        public ISoundSource Open(string id, SoundPacket packet, Action<Exception?> ended)
        {
            if (Refuses is { } why) throw why;
            var source = new Source(id, packet, ended);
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
        // A second loss is a new one.
        _outputs.Refuses = new InvalidOperationException("again");
        _outputs.Last!.End(null);
        Assert.True(Wait(() => _lost == 2));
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
        output.Slow = 700;
        Thread.Sleep(150);
        var before = Environment.TickCount64;
        audio.Dispose();
        Assert.True(Environment.TickCount64 - before < 300);
        var last = _ring.LastAt;
        output.Tone(SynchApi.Now, 4800);
        Assert.True(Wait(() => output.Closed)); // it is closed all the same
        Assert.Equal(last, _ring.LastAt);
    }

    [Fact]
    public void EmberDeck_leaves_its_own_sound_session_out_of_the_mixer()
    {
        Assert.True(AudioService.Own((uint)Environment.ProcessId));
        Assert.False(AudioService.Own(0)); // Windows' own sounds
        Assert.False(AudioService.Own((uint)Environment.ProcessId + 4));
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
