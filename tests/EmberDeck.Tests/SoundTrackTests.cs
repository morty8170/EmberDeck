using System.Runtime.InteropServices;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>Where each piece of sound lands on the one clock. Every sample carries its number, silence is 0.</summary>
public sealed class SoundTrackTests
{
    private const long Start = 5_000_000_000, Ms = 10_000;
    private readonly List<short> _out = [];
    private readonly SoundTrack _track;
    public SoundTrackTests() => _track = new SoundTrack(Start, pcm => { foreach (var frame in MemoryMarshal.Cast<byte, int>(pcm)) _out.Add((short)frame); });

    private static byte[] Pcm(int frames, short value = 1) { var pcm = new int[frames]; Array.Fill(pcm, (ushort)value | value << 16); return MemoryMarshal.AsBytes(pcm.AsSpan()).ToArray(); }
    private static long At(double ms) => Start + (long)(ms * Ms);
    private int Loud => _out.Count(v => v != 0);
    private int Silent => _out.Count - Loud;

    [Fact]
    public void Packets_one_after_another_stay_as_they_are()
    {
        for (var i = 0; i < 100; i++) _track.Packet(Pcm(480, (short)(i + 1)), At(i * 10));
        Assert.Equal(Enumerable.Range(0, 48000).Select(i => (short)(i / 480 + 1)), _out);
        Assert.Equal(At(1000), _track.At);
    }

    [Fact]
    public void A_gap_becomes_silence_of_the_same_length()
    {
        _track.Packet(Pcm(480), At(0));
        _track.Packet(Pcm(480), At(500));
        Assert.Equal(500 * 48 + 480, _out.Count);
        Assert.All(_out[480..(500 * 48)], v => Assert.Equal(0, v));
        Assert.All(_out[(500 * 48)..], v => Assert.Equal(1, v));
    }

    [Fact]
    public void Sound_from_before_the_start_is_left_out()
    {
        _track.Packet(Pcm(480, 1), At(-25));
        _track.Packet(Pcm(480, 2), At(-15));
        _track.Packet(Pcm(480, 3), At(-5));
        _track.Packet(Pcm(480, 4), At(5));
        // Never earlier than it was, and at most 10 ms beside it.
        Assert.DoesNotContain((short)1, _out);
        Assert.InRange(_out.IndexOf(4), 240 - 480, 240 + 480);
        Assert.Equal(480, _out.Count(v => v == 4));
    }

    [Fact]
    public void An_empty_packet_with_time_0_changes_nothing()
    {
        _track.Packet(Pcm(480), At(0));
        _track.Packet([], 0);
        _track.Packet(Pcm(480), At(10));
        Assert.Equal((960, 0), (_out.Count, Silent));
    }

    [Fact]
    public void A_packet_without_a_time_follows_the_one_before()
    {
        _track.Packet(Pcm(480), At(0));
        _track.Packet(Pcm(480), null);
        _track.Packet(Pcm(480), At(20));
        Assert.Equal((1440, 0), (_out.Count, Silent));
    }

    [Fact]
    public void What_Windows_marks_as_silent_is_silence_whatever_the_bytes_say()
    {
        _track.Packet(Pcm(480), At(0), silent: true);
        Assert.Equal((480, 0), (_out.Count, Loud));
    }

    [Fact]
    public void Silence_fills_up_to_a_time_and_never_goes_back()
    {
        _track.SilenceUntil(At(100));
        Assert.Equal((4800, 0), (_out.Count, Loud));
        _track.SilenceUntil(At(50)); _track.SilenceUntil(long.MinValue);
        Assert.Equal(4800, _out.Count);
        // What comes later for a time that is already filled is cut, the rest stands in its place.
        _track.Packet(Pcm(960), At(90));
        Assert.Equal(4800 + 480, _out.Count);
        Assert.Equal(480, Loud);
    }

    [Theory]
    [InlineData(1.0002)] [InlineData(0.9998)]
    public void A_clock_that_runs_a_little_differently_is_followed_without_a_hole(double speed)
    {
        // 200 ppm for five minutes would be 60 ms.
        for (var i = 0; i < 30_000; i++)
        {
            _track.Packet(Pcm(480), Start + (long)(i * 100_000.0 * speed));
            if (i > 0) Assert.InRange(_track.At - (Start + (long)((i + 1) * 100_000.0 * speed)), -11 * Ms, 11 * Ms);
        }
        Assert.Equal(0, Silent);
    }

    [Fact]
    public void Times_that_tremble_change_nothing()
    {
        var random = new Random(36);
        for (var i = 0; i < 3000; i++) _track.Packet(Pcm(480), At(i * 10) + random.Next(-20_000, 20_000));
        Assert.Equal((3000 * 480, 0), (_out.Count, Silent));
    }

    [Fact]
    public void A_wild_time_cannot_fill_the_memory()
    {
        _track.Packet(Pcm(480), At(0));
        _track.Packet(Pcm(480), At(3_600_000)); // an hour ahead: the clock is wrong, not the sound late
        Assert.Equal(960, _out.Count);
        _track.Packet(Pcm(480), At(20));
        Assert.Equal((1440, 0), (_out.Count, Silent));
    }
}
