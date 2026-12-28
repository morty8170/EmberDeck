using System.Runtime.InteropServices;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Services.Capture;

/// <summary>One encoded picture or piece of sound. The span must not be kept.</summary>
/// <param name="time">Performance counter in units of 100 ns.</param>
internal delegate void EncodedBytes(ReadOnlySpan<byte> bytes, long time, bool key);

/// <summary>The H.264 encoder of a graphics card. It works by itself: it says when it wants a picture and when one is ready, on a
/// thread of its own. The caller draws into <see cref="FreeTexture"/> and hands it over with <see cref="TrySend"/>; when either
/// says no, the encoder is behind and this tick is left out. Nothing ever queues up.</summary>
internal sealed class VideoEncoder : IDisposable
{
    /// <summary>More are never with the encoder; the last one sent is kept to be sent again while the screen stands still.</summary>
    public const int Textures = 4;
    /// <summary>Without a key frame for so many seconds the kept seconds would never end and never could be cut.</summary>
    private const int LongestGroup = 3;
    private static readonly TimeSpan DrainTime = TimeSpan.FromSeconds(1), EndTime = TimeSpan.FromMilliseconds(500), MostToStop = DrainTime + EndTime;

    private sealed class Slot(D3D11.Texture2D texture) { public readonly D3D11.Texture2D Texture = texture; public int Own; public bool Sent; }

    private readonly MfTransform.Transform _encoder;
    private readonly IDisposable? _owner;
    private readonly EncodedSize _size;
    private readonly EncodedBytes _made;
    private readonly Action<Exception> _failed;
    private readonly MfObjects.DeviceManager? _manager;
    private readonly MfObjects.EventGenerator? _events;
    private readonly List<Slot> _slots = [];
    private readonly SemaphoreSlim _wanted = new(0);
    private readonly ManualResetEventSlim _drained = new();
    private readonly Lock _gate = new();
    private readonly Thread? _thread;
    private volatile MfObjects.MediaType? _type;
    private volatile Exception? _error;
    private volatile bool _over;
    private Slot? _last;
    private int _next, _sinceKey;
    private readonly Lock _ending = new();
    private bool? _clean;

    /// <summary>Loads the encoder that <see cref="EncoderProbe"/> has chosen. Media Foundation has to be started.</summary>
    /// <param name="device">On the same card. It is protected for several threads here.</param>
    /// <param name="made">Called on the encoder's thread, in the order of the times.</param>
    /// <param name="failed">Called once, on the encoder's thread or the one that sends: nothing more will come. Whether the driver
    /// was the reason is said by <see cref="DriverLost"/>.</param>
    /// <exception cref="COMException"><see cref="MfApi.InvalidMediaType"/>: the size is too large for it. Everything else: it
    /// cannot run right now.</exception>
    public static VideoEncoder Open(EncoderCandidate encoder, D3D11.Device device, EncodedSize size, EncodedBytes made, Action<Exception> failed)
    {
        MfObjects.Activate? mine = null;
        foreach (var found in MfApi.FindVideoEncoders(encoder.Card))
            if (mine == null && found.GetGuid(MfApi.Keys.TransformClsid) == encoder.Encoder) mine = found;
            else found.Dispose();
        if (mine == null) throw ComBase.Error(Dxgi.NotFound, "MFTEnum2");
        var owner = new Loaded(mine);
        MfTransform.Transform loaded;
        try { loaded = mine.Load(); }
        catch { owner.Dispose(); throw; }
        return new VideoEncoder(loaded, owner, device, size, made, failed);
    }
    private sealed class Loaded(MfObjects.Activate activate) : IDisposable { public void Dispose() { activate.Shutdown(); activate.Dispose(); } }

    /// <param name="owner">Disposed after the encoder.</param>
    internal VideoEncoder(MfTransform.Transform encoder, IDisposable? owner, D3D11.Device device, EncodedSize size, EncodedBytes made, Action<Exception> failed)
    {
        (_encoder, _owner, _size, _made, _failed) = (encoder, owner, size, made, failed);
        try
        {
            using (var attributes = encoder.GetAttributes()) attributes?.Set(MfApi.Keys.AsyncUnlock, 1u);
            using (var threads = device.As<D3D114.Multithread>()) threads?.Protect();
            _manager = MfApi.CreateDeviceManager(device);
            encoder.Attach(_manager);
            Configure();
            // This order is required: what comes out before what goes in.
            using (var type = Pictures(MfApi.Subtypes.H264)) { type.Set(MfApi.Keys.BitRate, (uint)size.BitsPerSecond); type.Set(MfApi.Keys.Profile, 100u /* High */); encoder.SetOutputType(type); }
            using (var type = Pictures(MfApi.Subtypes.Nv12)) encoder.SetInputType(type);
            for (var i = 0; i < Textures; i++) _slots.Add(new Slot(CreateTexture(device)));
            encoder.Send(MfTransform.Message.BeginStreaming); encoder.Send(MfTransform.Message.StartOfStream);
            _events = encoder.As<MfObjects.EventGenerator>() ?? throw new InvalidOperationException("The encoder has no events.");
            _thread = new Thread(Listen) { IsBackground = true, Name = "EmberDeck encoder events", Priority = ThreadPriority.AboveNormal };
            _thread.SetApartmentState(ApartmentState.MTA);
            _thread.Start();
        }
        catch { _over = true; Release(); throw; }
    }

    /// <summary>What the file needs to know about the pictures; complete with the first one that came out, null before. It is not
    /// disposed with the encoder: a clip may wait to be written.</summary>
    public MfObjects.MediaType? Type => _type;

    /// <summary>Whether this error means that the graphics driver restarted: everything on the device has to be made again.</summary>
    public static bool DriverLost(Exception error, D3D11.Device device) => error is COMException { HResult: Dxgi.DeviceRemoved or Dxgi.DeviceReset } || device.RemovedReason() != 0;

    private MfObjects.MediaType Pictures(Guid kind)
    {
        var type = MfApi.CreateMediaType();
        type.Set(MfApi.Keys.MajorType, MfApi.Major.Video); type.Set(MfApi.Keys.Subtype, kind);
        type.SetPair(MfApi.Keys.FrameSize, _size.Width, _size.Height); type.SetPair(MfApi.Keys.FrameRate, _size.Fps, 1); type.SetPair(MfApi.Keys.PixelAspect, 1, 1);
        type.Set(MfApi.Keys.Interlace, 2u /* whole pictures */);
        // BT.709 with 16 to 235, as the converter draws. Without these words players guess, and colours come out wrong.
        type.Set(MfApi.Keys.YuvMatrix, 1u); type.Set(MfApi.Keys.Primaries, 2u); type.Set(MfApi.Keys.Transfer, 5u); type.Set(MfApi.Keys.NominalRange, 2u);
        return type;
    }

    /// <summary>Each of these may be refused, and the encoder works without it. What must not be missing is checked where it shows:
    /// the order in <see cref="ReplayRing"/>, key frames in <see cref="Fetch"/>.</summary>
    private void Configure()
    {
        using var api = _encoder.As<Strmif.CodecApi>();
        if (api == null) return;
        api.TrySet(Strmif.RateControl, Strmif.PeakConstrained);
        api.TrySet(Strmif.MeanBitRate, (uint)_size.BitsPerSecond);
        api.TrySet(Strmif.MaxBitRate, (uint)_size.PeakBitsPerSecond);
        api.TrySet(Strmif.KeyFrameDistance, (uint)_size.Fps);
        api.TrySet(Strmif.BetweenFrames, 0u);
        api.TrySet(Strmif.LowLatency, false); // on, some take one picture at a time and hardly reach 60 a second
    }

    private D3D11.Texture2D CreateTexture(D3D11.Device device)
    {
        try { return device.CreateTexture(new(_size.Width, _size.Height, Dxgi.Format.Nv12, D3D11.Bind.RenderTarget | D3D11.Bind.VideoEncoder)); }
        catch (COMException ex) when (ex.HResult == unchecked((int)0x80070057)) { return device.CreateTexture(new(_size.Width, _size.Height, Dxgi.Format.Nv12, D3D11.Bind.RenderTarget)); } // a device without a video part
    }

    /// <summary>A texture (NV12) to draw the next picture into; null while the encoder still holds all of them. Never the one that
    /// was sent last.</summary>
    /// <remarks>Views on it are either kept for good or let go before <see cref="TrySend"/>: references that exist then are not
    /// taken for the encoder's.</remarks>
    public D3D11.Texture2D? FreeTexture()
    {
        if (_over) return null; // after a Stop that gave up, whoever hangs in the driver still has the lock
        lock (_gate)
        {
            if (_over) return null;
            for (var i = 0; i < _slots.Count; i++)
            {
                var slot = _slots[(_next + i) % _slots.Count];
                if (slot == _last || (slot.Sent && slot.Texture.References() > slot.Own)) continue;
                slot.Sent = false;
                _next = (_next + i + 1) % _slots.Count;
                return slot.Texture;
            }
            return null;
        }
    }

    /// <summary>Hands a texture from <see cref="FreeTexture"/> over, or the last one once more.</summary>
    /// <param name="wait">Milliseconds to wait until the encoder wants one.</param>
    /// <returns>False: it takes none right now, or it is over.</returns>
    public bool TrySend(D3D11.Texture2D texture, long time, int wait = 0)
    {
        if (_over || !_wanted.Wait(wait)) return false;
        lock (_gate)
        {
            if (_over || _slots.Find(s => s.Texture == texture) is not { } slot) { _wanted.Release(); return false; }
            try
            {
                if (!slot.Sent) { slot.Own = texture.References(); slot.Sent = true; }
                using var buffer = MfApi.CreateSurfaceBuffer(texture);
                using var sample = MfApi.CreateSample();
                sample.Add(buffer); sample.Time = time; sample.Duration = TimeSpan.TicksPerSecond / _size.Fps;
                if (!_encoder.TryPut(sample)) { _wanted.Release(); return false; } // not after all: it still wants one
                _last = slot;
                return true;
            }
            catch (COMException ex) { _over = true; _error ??= ex; }
        }
        Fail(_error!);
        return false;
    }

    private void Listen()
    {
        try
        {
            while (true)
            {
                using var said = _events!.Next()!;
                ComBase.Check(said.Status, "encoder event");
                switch (said.Type)
                {
                    case MfObjects.EventType.NeedInput: _wanted.Release(); break;
                    case MfObjects.EventType.HaveOutput: Fetch(); break;
                    case MfObjects.EventType.DrainComplete: _drained.Set(); return;
                }
            }
        }
        catch (Exception ex) // whatever a driver or the ring does: it ends the clips, never EmberDeck
        {
            var asked = _over;
            _error ??= ex;
            _over = true;
            _drained.Set();
            if (!asked) Fail(ex);
        }
    }
    private int _told;
    private void Fail(Exception ex)
    {
        if (Interlocked.Exchange(ref _told, 1) != 0) return;
        try { _failed(ex); }
        catch (Exception mistake) { Log.Error("capture-encoder-failed", mistake); } // at the top of a thread it would end EmberDeck
    }

    private void Fetch()
    {
        var room = _encoder.DescribeOutput();
        using var own = room.ProvidesSamples ? null : MfApi.CreateSample();
        if (own != null) using (var buffer = MfApi.CreateBuffer(Math.Max(room.Size, 1 << 20))) own.Add(buffer);
        var said = _encoder.Take(own, out var made);
        using var _ = made;
        if (said == MfTransform.Output.NeedMoreInput) return;
        if (said == MfTransform.Output.StreamChange)
        {
            // Usual once, before the first picture. Later it would leave seconds of two kinds in one file.
            if (_type != null) throw new InvalidOperationException("The encoder changed its format.");
            using var offered = _encoder.GetOfferedOutputType();
            _encoder.SetOutputType(offered);
            return;
        }
        var sample = made ?? own!;
        _type ??= _encoder.GetOutputType();
        var (time, key) = (sample.Time, sample.KeyFrame);
        _sinceKey = key ? 0 : _sinceKey + 1;
        if (_sinceKey > LongestGroup * _size.Fps) throw new InvalidOperationException("The encoder makes no key frames.");
        using var bytes = sample.Joined();
        bytes.Read((_made, time, key), static (span, to) => to._made(span, to.time, to.key));
    }

    /// <summary>Lets the pictures on their way come out and ends the encoder. A driver that does not answer costs one and a half
    /// seconds, no more, whichever call it hangs in; what it holds is let go when it answers after all. Not from the encoder's own
    /// calls: it would wait for itself.</summary>
    /// <returns>False when it had failed or did not end in order.</returns>
    public bool Stop()
    {
        lock (_ending)
        {
            if (_clean is { } known) return known;
            // Every call can hang in the driver, also the one the caller of TrySend is still in: none of them on this thread.
            var clean = false;
            var ending = new Thread(() =>
            {
                try { clean = End(); }
                catch (Exception ex) { Log.Error("capture-encoder-end", ex); } // at the top of a thread it would end EmberDeck
            }) { IsBackground = true, Name = "EmberDeck encoder end" };
            ending.SetApartmentState(ApartmentState.MTA);
            ending.Start();
            var ended = ending.Join(MostToStop);
            _over = true; // when it hangs: whoever comes back from the driver sends nothing more
            _clean = ended && clean;
            return _clean.Value;
        }
    }
    private bool End()
    {
        bool working, drains = false;
        lock (_gate) { working = !_over; _over = true; }
        // From here on nobody else sends. Not under the lock: a tick that waits for it would hang with the driver, too.
        if (working)
            try { _encoder.Send(MfTransform.Message.EndOfStream); _encoder.Send(MfTransform.Message.Drain); drains = true; }
            catch (COMException ex) { _error ??= ex; }
        var clean = drains && _drained.Wait(DrainTime) && _error == null;
        Release();
        return clean;
    }

    private void Release()
    {
        try
        {
            if (_events != null) _encoder.Send(MfTransform.Message.EndStreaming);
            using var ending = _encoder.As<MfIdl.Shutdown>();
            ending?.Run(); // also wakes the thread if it still waits
        }
        catch (COMException ex) { Log.Swallow("capture-encoder-end", ex); } // the driver is gone already
        _thread?.Join(EndTime);
        foreach (var slot in _slots) slot.Texture.Dispose();
        _events?.Dispose(); _encoder.Dispose(); _manager?.Dispose(); _owner?.Dispose();
    }
    public void Dispose() => Stop();
}
