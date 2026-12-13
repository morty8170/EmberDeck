using EmberDeck.Services;
using NAudio.Wave;
using Xunit;

namespace EmberDeck.Tests;

public sealed class AudioSpectrumLeaseTests
{
    [Fact]
    public void Spectrum_runs_while_any_holder()
    {
        var opened = new List<Capture>();
        using var spectrum = new AudioSpectrum(() => "speakers", () => { var c = new Capture(); opened.Add(c); return c; });
        spectrum.Set(Holders.Panel, true);
        spectrum.Set("remote:a", true);
        Assert.Single(opened);                        // one capture serves both
        spectrum.Set("remote:a", false);
        Assert.False(opened[0].Stopped);              // the panel still shows it
        spectrum.Set(Holders.Panel, false);
        Assert.True(opened[0].Stopped && opened[0].Disposed);
    }

    [Fact]
    public void Release_of_the_last_holder_stops_the_capture()
    {
        var opened = new List<Capture>();
        using var spectrum = new AudioSpectrum(() => "speakers", () => { var c = new Capture(); opened.Add(c); return c; });
        spectrum.Set("remote:a", true);
        spectrum.Set(Holders.Panel, true);
        spectrum.Release("remote:a");
        Assert.False(opened[0].Stopped);
        spectrum.Release(Holders.Panel);
        Assert.True(opened[0].Stopped);
    }

    private sealed class Capture : IWaveIn
    {
        public WaveFormat WaveFormat { get; set; } = WaveFormat.CreateIeeeFloatWaveFormat(48000, 2);
        public bool Stopped, Disposed;
        public event EventHandler<WaveInEventArgs>? DataAvailable { add { } remove { } }
        public event EventHandler<StoppedEventArgs>? RecordingStopped { add { } remove { } }
        public void StartRecording() { }
        public void StopRecording() => Stopped = true;
        public void Dispose() => Disposed = true;
    }
}
