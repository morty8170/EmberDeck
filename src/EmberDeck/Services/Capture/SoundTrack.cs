namespace EmberDeck.Services.Capture;

/// <summary>16-bit stereo at <see cref="SoundTrack.Rate"/>. The span must not be kept.</summary>
internal delegate void SoundBytes(ReadOnlySpan<byte> pcm);

/// <summary>Puts packets of sound onto the one clock of pictures and sound and hands them on without a gap. Windows sends nothing
/// while nothing plays, and a sound card's clock runs a little differently from the PC's. Pure, for one thread.</summary>
/// <param name="start">The time of the first sample: performance counter in units of 100 ns.</param>
internal sealed class SoundTrack(long start, SoundBytes write)
{
    public const int Rate = 48000, FrameBytes = 4;
    /// <summary>From here on (10 ms) a difference is corrected, and until it is smaller than <see cref="Fine"/>.</summary>
    private const int Off = Rate / 100, Fine = Rate / 1000;
    /// <summary>More than this is no clock that drifts: silence or a cut puts it right at once.</summary>
    private const int Far = Rate / 20;
    /// <summary>More than this is a wrong time, not late sound.</summary>
    private const long Wild = Rate * 10L;
    /// <summary>Drift is corrected by one sample more or less in so many, which nobody hears.</summary>
    private const int Stretch = 200;

    private long _frames;
    private long? _expected;
    private bool _drifting, _behind;

    /// <summary>Up to when there is sound.</summary>
    public long At => start + _frames * TimeSpan.TicksPerSecond / Rate;

    /// <param name="time">When the first sample was played; null when Windows does not know: then it follows the one before.</param>
    /// <param name="silent">The bytes mean nothing, it is silence.</param>
    public void Packet(ReadOnlySpan<byte> pcm, long? time, bool silent = false)
    {
        // Every second call of the loopback brings nothing, with the time 0: before any calculation.
        int frames = pcm.Length / FrameBytes;
        if (frames == 0) return;
        pcm = pcm[..(frames * FrameBytes)];
        var length = frames * TimeSpan.TicksPerSecond / Rate;
        var off = time is { } at ? (long)Int128.Clamp(((Int128)at - start) * Rate / TimeSpan.TicksPerSecond - _frames, -long.MaxValue, long.MaxValue) : 0;
        if (time == null || Math.Abs(off) > Wild) { _expected += length; Write(pcm, silent); return; }

        var jumped = _expected is not { } expected || Math.Abs(time.Value - expected) >= Off * TimeSpan.TicksPerSecond / Rate;
        _expected = time.Value + length;
        if (Math.Abs(off) >= Off && (jumped || _behind || Math.Abs(off) > Far))
        {
            _drifting = false;
            if (off > 0) Silence(off);
            else
            {
                var cut = (int)Math.Min(frames, -off);
                _behind = cut == frames; // the next one is still too early
                Write(pcm[(cut * FrameBytes)..], silent);
                return;
            }
        }
        _behind = false;
        if (Math.Abs(off) >= Off && !jumped) _drifting = true;
        else if (Math.Abs(off) < Fine) _drifting = false;
        if (_drifting) Stretched(pcm, silent, longer: off > 0);
        else Write(pcm, silent);
    }

    /// <summary>Fills up with silence to this time; nothing when there is sound already.</summary>
    public void SilenceUntil(long time) { if (time > start) Silence((long)((Int128)(time - start) * Rate / TimeSpan.TicksPerSecond) - _frames); }

    private void Stretched(ReadOnlySpan<byte> pcm, bool silent, bool longer)
    {
        while (pcm.Length > 0)
        {
            var part = pcm[..Math.Min(pcm.Length, Stretch * FrameBytes)];
            pcm = pcm[part.Length..];
            if (part.Length < Stretch * FrameBytes) { Write(part, silent); return; }
            Write(longer ? part : part[..^FrameBytes], silent);
            if (longer) Write(part[^FrameBytes..], silent);
        }
    }

    private static readonly byte[] Nothing = new byte[4096];
    private void Silence(long frames)
    {
        for (; frames > 0; frames -= Nothing.Length / FrameBytes)
        {
            var part = Nothing.AsSpan(0, (int)Math.Min(frames * FrameBytes, Nothing.Length));
            _frames += part.Length / FrameBytes;
            write(part);
        }
    }
    private void Write(ReadOnlySpan<byte> pcm, bool silent)
    {
        if (silent) { Silence(pcm.Length / FrameBytes); return; }
        if (pcm.Length == 0) return;
        _frames += pcm.Length / FrameBytes;
        write(pcm);
    }
}
