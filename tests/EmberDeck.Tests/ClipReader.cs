using System.Runtime.InteropServices;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Tests;

/// <summary>Decodes a whole MP4 file, every picture and all sound, as a player would. Media Foundation has to be started.</summary>
internal static class ClipReader
{
    /// <param name="Sound">48 kHz stereo, one number per sample (left), from <see cref="SoundAt"/> on.</param>
    public sealed record Clip(int Width, int Height, List<(long Time, byte[] Seen)> Pictures, short[] Sound, long SoundAt, bool HasSound);

    /// <param name="look">What to keep of a picture (NV12, rows of <c>stride</c> bytes).</param>
    public static Clip Read(string file, Func<byte[], int, byte[]> look)
    {
        using var with = MfApi.CreateAttributes();
        with.Set(MfApi.Keys.ReaderVideoProcessing, 0u);
        using var reader = MfReadWrite.CreateReader(file, with);
        const uint video = MfReadWrite.SourceReader.Video, audio = MfReadWrite.SourceReader.Audio;
        (int Width, int Height) size;
        using (var stored = reader.GetFileType(video)) { Assert.Equal(MfApi.Subtypes.H264, stored.GetGuid(MfApi.Keys.Subtype)); size = stored.GetPair(MfApi.Keys.FrameSize)!.Value; }
        using (var type = Wanted(MfApi.Major.Video, MfApi.Subtypes.Nv12)) reader.SetOutputType(video, type);
        var pictures = new List<(long, byte[])>();
        while (reader.Read(video) is { } sample)
            using (sample) using (var bytes = sample.Joined())
            {
                int stride;
                using (var now = reader.GetOutputType(video)) stride = (int)(now.GetUInt32(MfApi.Keys.DefaultStride) ?? (uint)size.Width);
                pictures.Add((sample.Time, look(bytes.ToArray(), stride)));
            }

        bool hasSound;
        try { using var stored = reader.GetFileType(audio); hasSound = true; Assert.Equal(MfApi.Subtypes.Aac, stored.GetGuid(MfApi.Keys.Subtype)); }
        catch (COMException) { hasSound = false; }
        var sound = new List<short>();
        long? soundAt = null;
        if (hasSound)
        {
            using (var type = Wanted(MfApi.Major.Audio, MfApi.Subtypes.Pcm)) reader.SetOutputType(audio, type);
            while (reader.Read(audio) is { } sample)
                using (sample) using (var bytes = sample.Joined())
                {
                    soundAt ??= sample.Time;
                    foreach (var frame in MemoryMarshal.Cast<byte, int>(bytes.ToArray())) sound.Add((short)frame);
                }
        }
        return new(size.Width, size.Height, pictures, [.. sound], soundAt ?? 0, hasSound);
    }
    private static MfObjects.MediaType Wanted(Guid major, Guid kind) { var type = MfApi.CreateMediaType(); type.Set(MfApi.Keys.MajorType, major); type.Set(MfApi.Keys.Subtype, kind); return type; }
}
