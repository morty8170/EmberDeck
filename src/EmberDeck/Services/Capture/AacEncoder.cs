using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Services.Capture;

/// <summary>Sound without a gap in (16-bit stereo, <see cref="SoundTrack.Rate"/>), AAC with 192 kbit/s out. Times come from the
/// number of samples. For one thread.</summary>
/// <param name="start">The time of the first sample: performance counter in units of 100 ns.</param>
internal sealed class AacEncoder : IDisposable
{
    /// <summary>Samples in one piece of AAC: 21.3 ms.</summary>
    public const int Block = 1024;
    /// <summary>So much more has to go in before a sample has come out: the encoder looks ahead.</summary>
    public const long HeldBack = 4 * Block * TimeSpan.TicksPerSecond / SoundTrack.Rate;
    private const long BlockTime = Block * TimeSpan.TicksPerSecond / SoundTrack.Rate;
    private readonly MfTransform.Transform _encoder;
    private readonly long _start;
    private readonly EncodedBytes _made;
    private readonly byte[] _pcm = new byte[Block * SoundTrack.FrameBytes];
    private int _filled;
    private long _blocks;

    public AacEncoder(long start, EncodedBytes made)
    {
        (_start, _made) = (start, made);
        _encoder = MfTransform.CreateAacEncoder();
        try
        {
            // This one wants to know what goes in before what comes out.
            using (var type = Sound(MfApi.Subtypes.Pcm, SoundTrack.Rate * SoundTrack.FrameBytes)) { type.Set(MfApi.Keys.BlockAlignment, (uint)SoundTrack.FrameBytes); _encoder.SetInputType(type); }
            using (var type = Sound(MfApi.Subtypes.Aac, 24_000)) { type.Set(MfApi.Keys.AacPayload, 0u); type.Set(MfApi.Keys.AacProfileLevel, 0x29u); _encoder.SetOutputType(type); }
            Type = _encoder.GetOutputType();
            _encoder.Send(MfTransform.Message.BeginStreaming); _encoder.Send(MfTransform.Message.StartOfStream);
        }
        catch { _encoder.Dispose(); throw; }
    }
    private static MfObjects.MediaType Sound(Guid kind, int bytesPerSecond)
    {
        var type = MfApi.CreateMediaType();
        type.Set(MfApi.Keys.MajorType, MfApi.Major.Audio); type.Set(MfApi.Keys.Subtype, kind);
        type.Set(MfApi.Keys.SamplesPerSecond, (uint)SoundTrack.Rate); type.Set(MfApi.Keys.Channels, 2u); type.Set(MfApi.Keys.BitsPerSample, 16u); type.Set(MfApi.Keys.BytesPerSecond, (uint)bytesPerSecond);
        return type;
    }

    /// <summary>What the file needs to know about the sound. Not disposed with the encoder: a clip may wait to be written.</summary>
    public MfObjects.MediaType Type { get; }

    public void Write(ReadOnlySpan<byte> pcm)
    {
        while (pcm.Length > 0)
        {
            var part = pcm[..Math.Min(pcm.Length, _pcm.Length - _filled)];
            part.CopyTo(_pcm.AsSpan(_filled));
            _filled += part.Length;
            pcm = pcm[part.Length..];
            if (_filled < _pcm.Length) return;
            _filled = 0;
            Encode();
        }
    }

    private void Encode()
    {
        using (var sample = MfApi.CreateSample())
        {
            using (var buffer = MfApi.CreateBuffer(_pcm.Length)) { buffer.Write(_pcm); sample.Add(buffer); }
            // The time is needed, and a length of 0 would crash the encoder.
            sample.Time = _blocks++ * Block * TimeSpan.TicksPerSecond / SoundTrack.Rate; sample.Duration = BlockTime;
            if (!_encoder.TryPut(sample)) throw new InvalidOperationException("The sound encoder takes nothing.");
        }
        while (true)
        {
            using var sample = MfApi.CreateSample();
            using (var buffer = MfApi.CreateBuffer(Math.Max(_encoder.DescribeOutput().Size, 8192))) sample.Add(buffer);
            if (_encoder.Take(sample, out _) != MfTransform.Output.Sample) return;
            using var bytes = sample.Joined();
            bytes.Read((_made, Time: _start + sample.Time), static (span, to) => to._made(span, to.Time, true));
        }
    }
    public void Dispose() => _encoder.Dispose();
}
