using System.Runtime.InteropServices;
using EmberDeck.Services;
using NAudio.Wave;

namespace EmberDeck.Tests;

/// <summary>An error on a thread of EmberDeck's own, on the pool or in something Windows calls ends the whole program, because
/// nobody above can catch it. These parts keep theirs to themselves. Fakes only: no sound and no trace session.</summary>
public sealed class HostThreadTests
{
    [Fact]
    public void Whoever_listens_for_the_program_in_front_cannot_end_the_program()
    {
        // Windows calls the guard; a listener that tells the panel meets an interface that is just restarting.
        using var guard = new FocusGuard(IntPtr.Zero);
        var told = 0;
        guard.Foreign += _ => { told++; throw new InvalidOperationException(); };
        Assert.Null(Record.Exception(() => guard.CameToFront(new IntPtr(5))));
        Assert.Equal((1, new IntPtr(5)), (told, guard.LastForeign));
    }

    [Fact]
    public void A_sound_device_that_is_gone_ends_the_spectrum_quietly()
    {
        // Its end also runs on a thread of the pool (the lease ran out) and on the recording's own thread.
        using var spectrum = new AudioSpectrum(() => "speakers", () => new GoneCapture());
        spectrum.Set(Holders.Panel, true);
        Assert.Null(Record.Exception(() => spectrum.Release(Holders.Panel)));
        spectrum.Set(Holders.Panel, true);
        GoneCapture.Last!.End();
        Assert.False(spectrum.Leased("nobody"));
    }

    private sealed class GoneCapture : IWaveIn
    {
        public static GoneCapture? Last;
        public GoneCapture() => Last = this;
        public WaveFormat WaveFormat { get; set; } = WaveFormat.CreateIeeeFloatWaveFormat(48000, 2);
        public event EventHandler<WaveInEventArgs>? DataAvailable { add { } remove { } }
        public event EventHandler<StoppedEventArgs>? RecordingStopped;
        public void End() => RecordingStopped?.Invoke(this, new StoppedEventArgs());
        public void StartRecording() { }
        public void StopRecording() { }
        public void Dispose() => throw new COMException("", unchecked((int)0x88890004)); // the device was unplugged
    }

    [Fact]
    public async Task A_frame_measurement_that_fails_while_it_is_being_ended_stays_quiet()
    {
        // On its own thread: an error here is not caught by anybody.
        using var opening = new ManualResetEventSlim();
        using var ended = new ManualResetEventSlim();
        var capture = new FrameCapture("EmberDeck-Test-None", _ => { opening.Set(); ended.Wait(5000); Thread.Sleep(50); throw new COMException(); });
        Assert.True(opening.Wait(5000));
        var ending = Task.Run(() => { ended.Set(); capture.Dispose(); });
        await ending.WaitAsync(TimeSpan.FromSeconds(5));
        await Task.Delay(200);
        Assert.False(capture.Running);
        Assert.Null(capture.Error);
    }
}