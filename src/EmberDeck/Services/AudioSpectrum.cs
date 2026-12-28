// WasapiLoopbackCapture is marked obsolete in NAudio 3 in favour of a builder API; it still works and is used on purpose.
#pragma warning disable CS0618
using NAudio.Dsp;
using NAudio.Wave;

namespace EmberDeck.Services;

/// <summary>
/// Frequency bands of what the PC is playing right now, for the audio visualizers (media page, audio
/// island). Reads the default output through the Windows loopback (nothing is recorded or stored),
/// only while the dashboard asks for it: every request renews a 10-second lease, after that the
/// capture stops by itself. 24 log-spaced bands from 40 Hz to 16 kHz, 0..1, about 20 times a second.
/// </summary>
public sealed class AudioSpectrum : IDisposable
{
    public const int BandCount = 24;
    private const int Size = 2048, Log2Size = 11;
    private readonly Lock _gate = new();
    private readonly float[] _ring = new float[Size];
    private int _write;
    private IWaveIn? _capture;
    private string? _device;
    private readonly Dictionary<string, DateTimeOffset> _leases = [];
    private DateTimeOffset _lastEmit;
    private int _sampleRate = 48000;
    private readonly Func<string?> _defaultDevice;
    private readonly Func<IWaveIn> _open;
    private readonly Func<DateTimeOffset> _now;
    public event Action<float[]>? Bands;

    // System-wide loopback of the default output.
    public AudioSpectrum() : this(DefaultOutput, () => new WasapiLoopbackCapture()) { }
    /// <summary>For tests: where the default output's id comes from and how a capture is opened.</summary>
    internal AudioSpectrum(Func<string?> defaultDevice, Func<IWaveIn> open, Func<DateTimeOffset>? now = null) { _defaultDevice = defaultDevice; _open = open; _now = now ?? (() => DateTimeOffset.UtcNow); }

    private static string? DefaultOutput()
    {
        try
        {
            using var enumerator = new NAudio.CoreAudioApi.MMDeviceEnumerator();
            using var device = enumerator.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia);
            return device.ID;
        }
        catch (System.Runtime.InteropServices.COMException) { return null; }
    }

    /// <summary>Starts the capture (if needed) or, when no holder is left, stops it; a start renews the holder's lease.
    /// When the default output changed since the capture started (headset instead of speakers), the old, now silent
    /// device is left for the new one.</summary>
    public void Set(string holder, bool enabled)
    {
        IWaveIn? old;
        lock (_gate)
        {
            if (!enabled)
            {
                _leases.Remove(holder);
                old = !LeasedLocked() ? DetachLocked() : null;
            }
            else
            {
                _leases[holder] = _now().AddSeconds(10);
                var device = _defaultDevice();
                if (_capture != null && (device == null || device == _device)) return;
                old = DetachLocked();
                StartLocked(device);
            }
        }
        // Outside the lock: stopping waits for the capture thread, which may be waiting for the lock in OnData.
        Stop(old);
    }

    /// <summary>The holder is gone (session ended): its lease ends at once; the capture stops with the last one.</summary>
    public void Release(string holder) => Set(holder, false);

    /// <summary>True while <paramref name="holder"/>'s lease runs: a phone or tablet gets the bands only then.</summary>
    public bool Leased(string holder)
    {
        lock (_gate) return _leases.TryGetValue(holder, out var until) && until > _now();
    }

    private bool LeasedLocked() { var now = _now(); return _leases.Values.Any(until => until > now); }

    private void StartLocked(string? device)
    {
        try
        {
            var capture = _open();
            _sampleRate = capture.WaveFormat.SampleRate;
            capture.DataAvailable += OnData;
            capture.RecordingStopped += (_, e) => { if (e.Exception != null) Log.Error("audio-spectrum", e.Exception); lock (_gate) if (_capture == capture) { End(capture); _capture = null; _device = null; } };
            capture.StartRecording();
            _capture = capture; _device = device;
        }
        catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or InvalidOperationException or ArgumentException) { Log.Error("audio-spectrum", ex); }
    }

    private void OnData(object? sender, WaveInEventArgs e)
    {
        float[]? bands = null;
        lock (_gate)
        {
            if (_capture == null || sender != _capture) return;
            // Lease over: stop from another thread (disposing the capture on its own thread would wait for itself).
            if (!LeasedLocked())
            {
                var expired = _capture;
                ThreadPool.QueueUserWorkItem(_ => { IWaveIn? old = null; lock (_gate) if (_capture == expired) { _leases.Clear(); old = DetachLocked(); } Stop(old); });
                return;
            }
            var format = _capture.WaveFormat;
            if (format.Encoding != WaveFormatEncoding.IeeeFloat || format.BitsPerSample != 32) return;
            var channels = format.Channels;
            var frames = e.BytesRecorded / 4 / channels;
            for (var f = 0; f < frames; f++)
            {
                float sum = 0;
                for (var c = 0; c < channels; c++) sum += BitConverter.ToSingle(e.Buffer, (f * channels + c) * 4);
                _ring[_write] = sum / channels; _write = (_write + 1) % Size;
            }
            var now = DateTimeOffset.UtcNow;
            if (now - _lastEmit < TimeSpan.FromMilliseconds(48)) return;
            _lastEmit = now;
            bands = Analyse();
        }
        Bands?.Invoke(bands);
    }

    /// <summary>Hann-windowed FFT of the newest samples, summed into log-spaced bands, scaled -70..-12 dB to 0..1.</summary>
    private float[] Analyse()
    {
        var data = new Complex[Size];
        for (var i = 0; i < Size; i++)
        {
            var window = (float)(0.5 - 0.5 * Math.Cos(2 * Math.PI * i / (Size - 1)));
            data[i].X = _ring[(_write + i) % Size] * window; data[i].Y = 0;
        }
        FastFourierTransform.FFT(true, Log2Size, data);
        var bands = new float[BandCount];
        double low = 40, high = Math.Min(16000, _sampleRate / 2.0), ratio = Math.Pow(high / low, 1.0 / BandCount);
        for (var b = 0; b < BandCount; b++)
        {
            double from = low * Math.Pow(ratio, b), to = from * ratio;
            int first = Math.Max(1, (int)(from * Size / _sampleRate)), last = Math.Max(first, Math.Min(Size / 2 - 1, (int)(to * Size / _sampleRate)));
            double peak = 0;
            for (var i = first; i <= last; i++) peak = Math.Max(peak, Math.Sqrt(data[i].X * data[i].X + data[i].Y * data[i].Y));
            var db = 20 * Math.Log10(peak + 1e-9);
            bands[b] = (float)Math.Clamp((db + 70) / 58, 0, 1);
        }
        return bands;
    }

    /// <summary>Takes the running capture out (its late data is ignored); <see cref="Stop"/> stops it outside the lock.</summary>
    private IWaveIn? DetachLocked()
    {
        var capture = _capture; _capture = null; _device = null;
        if (capture != null) capture.DataAvailable -= OnData;
        return capture;
    }

    private static void Stop(IWaveIn? capture)
    {
        if (capture == null) return;
        try { capture.StopRecording(); } catch (InvalidOperationException) { /* not recording (any more): disposing is enough */ }
        catch (System.Runtime.InteropServices.COMException ex) { Log.Swallow("audio-spectrum", ex); }
        End(capture);
    }

    /// <summary>Also runs on the pool and on the recording's own thread, where an error would end EmberDeck: a device that was
    /// unplugged may refuse even this.</summary>
    private static void End(IWaveIn capture)
    {
        try { capture.Dispose(); }
        catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or InvalidOperationException) { Log.Swallow("audio-spectrum", ex); }
    }

    public void Dispose() { IWaveIn? old; lock (_gate) old = DetachLocked(); Stop(old); }
}
