using System.Runtime.InteropServices;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Services.Capture;

/// <summary>Puts encoded pictures and sound into an MP4 file as they are. Nothing is encoded again, so half a minute takes a
/// fraction of a second.</summary>
internal static class Mp4Writer
{
    /// <summary>Slow like the drive, so never on the dashboard's thread. May be called again with the same items.</summary>
    /// <param name="partPath">Ends with ".mp4". An existing file is replaced. After a failure or a stop a half one is left for
    /// <see cref="CaptureFiles.Discard"/>.</param>
    /// <param name="pictures">In the order of their times, a key frame first. The file starts with it.</param>
    /// <param name="sound">Pieces from before the first picture are left out. It may begin late, end early or have holes: those are
    /// silent.</param>
    /// <exception cref="CaptureException">With the reason for the person.</exception>
    public static void Write(string partPath, MfObjects.MediaType pictureType, IReadOnlyList<RingItem> pictures, int fps, MfObjects.MediaType? soundType, IReadOnlyList<RingItem> sound, CancellationToken cancel)
    {
        cancel.ThrowIfCancellationRequested();
        if (pictures.Count == 0) throw new CaptureException(CaptureError.NotReady);
        try
        {
            // Of its own: a clip that waits is written also when nothing records any more.
            using var media = MfApi.TryStart() ?? throw new InvalidOperationException("No Media Foundation.");
            using var writer = MfReadWrite.CreateWriter(partPath);
            var zero = pictures[0].Time;
            // The writer keeps the distance of the first piece of sound to the first picture, but cannot begin before it.
            var heard = 0;
            while (heard < sound.Count && sound[heard].Time < zero) heard++;
            var pictureStream = writer.AddStream(pictureType);
            uint? soundStream = soundType != null && heard < sound.Count ? writer.AddStream(soundType) : null;
            writer.Begin();
            var heardUntil = zero;
            for (var i = 0; i < pictures.Count; i++)
            {
                cancel.ThrowIfCancellationRequested();
                if (soundStream is { } stream)
                {
                    for (; heard < sound.Count && sound[heard].Time <= pictures[i].Time; heard++) { Put(writer, stream, sound[heard], zero, AacTime); heardUntil = sound[heard].Time; }
                    if (pictures[i].Time - heardUntil >= Missing) { heardUntil = pictures[i].Time; writer.Skip(stream, heardUntil - zero); }
                }
                Put(writer, pictureStream, pictures[i], zero, i + 1 < pictures.Count ? pictures[i + 1].Time - pictures[i].Time : TimeSpan.TicksPerSecond / fps);
            }
            writer.Finish();
        }
        catch (Exception ex) when (ex is COMException or InvalidOperationException) { throw new CaptureException(CaptureFiles.ErrorOf(ex), ex); }
    }
    /// <summary>Without sound for so long the writer is told that there is none; it would wait for it.</summary>
    private const long Missing = TimeSpan.TicksPerSecond / 2;
    private const long AacTime = AacEncoder.Block * TimeSpan.TicksPerSecond / SoundTrack.Rate;

    private static void Put(MfReadWrite.SinkWriter writer, uint stream, RingItem item, long zero, long duration)
    {
        using var buffer = MfApi.CreateBuffer(item.Length);
        item.Read(buffer, static (bytes, to) => to.Write(bytes));
        using var sample = MfApi.CreateSample();
        sample.Add(buffer); sample.Time = item.Time - zero; sample.Duration = duration;
        if (item.Key) sample.KeyFrame = true;
        writer.Write(stream, sample);
    }
}
