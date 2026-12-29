using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace EmberDeck.Services.Capture;

/// <summary>Windows' outputs, listened to by loopback: everything that is played on one, by every program. Programs that use it
/// exclusively cannot be heard. Nothing is sent to an output and none of its settings is touched.</summary>
internal sealed class SoundOutputs : ISoundOutputs
{
    public string? Current()
    {
        try
        {
            using var enumerator = new MMDeviceEnumerator();
            using var device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            return device.ID;
        }
        catch (System.Runtime.InteropServices.COMException) { return null; } // there is none
    }

    public ISoundSource Open(string id, SoundPacket packet, Action<Exception?> ended)
    {
        using var enumerator = new MMDeviceEnumerator();
        var device = enumerator.GetDevice(id);
        WasapiRecorder? recorder = null;
        try
        {
            // Beside a game: Windows gives the thread its turn first, and keeps the sound for it twice as long as usual before any is lost.
            recorder = new WasapiRecorderBuilder().WithDevice(device).WithLoopbackCapture().WithFormat(new WaveFormat(SoundTrack.Rate, 16, 2)).WithMmcssThreadPriority("Audio").WithBufferLength(200).Build();
            return new Source(device, recorder, packet, ended);
        }
        catch { recorder?.Dispose(); device.Dispose(); throw; }
    }

    private sealed class Source : ISoundSource
    {
        private readonly MMDevice _device;
        private readonly WasapiRecorder _recorder;
        public Source(MMDevice device, WasapiRecorder recorder, SoundPacket packet, Action<Exception?> ended)
        {
            (_device, _recorder) = (device, recorder);
            recorder.DataAvailable += (pcm, flags, _, time) => packet(pcm, flags.HasFlag(AudioClientBufferFlags.TimestampError) ? null : (long)time, flags.HasFlag(AudioClientBufferFlags.Silent));
            recorder.RecordingStopped += (_, e) => ended(e.Exception);
            recorder.StartRecording();
        }
        public void Dispose()
        {
            try { _recorder.StopRecording(); }
            finally { _recorder.Dispose(); _device.Dispose(); }
        }
    }
}
