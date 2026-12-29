using EmberDeck.Services.Capture.Interop;
using Format = EmberDeck.Services.Capture.Interop.Dxgi.Format;

namespace EmberDeck.Services.Capture;

/// <summary>How a screen shows brightness right now.</summary>
/// <param name="White">Normal white, 1 = 80 nits. Counts only with HDR.</param>
/// <param name="Nits">The brightest value of the screen; 0 when it does not say.</param>
internal readonly record struct ScreenLook(bool Hdr, double White, double Nits)
{
    /// <summary>Null: no such screen is in use. HDR whose white nobody knows counts as a normal picture: better a little dull than
    /// no clip.</summary>
    public static ScreenLook? Of(string deviceName) =>
        DisplayColorInfo.Read(deviceName) is not { } info ? null : info is { Hdr: true, White: { } white } ? new(true, white, info.Screen.MaxLuminance) : new(false, 1, 0);
}

/// <summary>What a recorder needs from outside, so the tests can hand it a window of their own instead of a screen.</summary>
/// <param name="Open">Begins to capture on this device.</param>
/// <param name="Look">Asked at the start and then once a second; null: the screen is gone.</param>
/// <param name="Outputs">The PC's sound; null: a clip without.</param>
internal sealed record ReplaySource(Func<CaptureDevice, WgcSource.Options, WgcSource> Open, Func<ScreenLook?> Look, ISoundOutputs? Outputs);

/// <summary>Keeps the last seconds of one screen: a picture per tick from the screen through the converter into the encoder of the
/// graphics card, the sound beside it, both only in memory. The dashboard and the callbacks of Windows never wait for it. Ends by
/// itself only when something breaks; it then says so once and keeps what it has until it is disposed.</summary>
internal sealed class ReplayRecorder : IReplay
{
    /// <summary>What a tick waits for an encoder that is a little behind (ms). Without it some chips leave out ticks on a busy PC.</summary>
    private const int EncoderWait = 8;
    /// <summary>Longer than this nobody waits for the picture of the tap.</summary>
    private const long TapWait = 250 * TimeSpan.TicksPerMillisecond;
    /// <summary>A copy on the graphics card is read only so much later (ms): nobody has to wait for the card then.</summary>
    private const int CopyTime = 40;
    /// <summary>A driver that hangs reports nothing: without an encoded picture for so long it counts as broken.</summary>
    private const long Silent = 3 * TimeSpan.TicksPerSecond;
    private const long FirstWithin = 6 * TimeSpan.TicksPerSecond;

    private readonly CaptureDevice _on;
    private readonly ReplaySource _from;
    private readonly Action<ReplayNews> _news;
    private readonly IDisposable _starting;
    private readonly IDisposable _media;
    private readonly EncodedSize _size;
    private readonly WgcSource _source;
    private readonly FrameConverter _converter;
    private readonly VideoEncoder _encoder;
    private readonly ReplayAudio? _audio;
    private readonly ReplayRing _pictures, _sound;
    /// <summary>One for each of the encoder's textures.</summary>
    private readonly Dictionary<D3D11.Texture2D, FrameConverter.Target> _targets = [];
    private readonly Thread _pacer;
    private readonly System.Threading.Timer _watch;
    /// <summary>Lights brighter than white are kept only when it began for a game on an HDR screen; fixed, so the brightness of a clip
    /// never jumps.</summary>
    private readonly bool _lights;
    private readonly long _start;
    private readonly SemaphoreSlim _life = new(1);

    private volatile bool _stop, _looking, _ended;
    private int _said, _first;
    private ScreenLook _look;
    private readonly Lock _lookGate = new();
    private long _seen;
    /// <summary>Somebody wants the picture that is shown now.</summary>
    private TaskCompletionSource<Shot>? _wanted;
    /// <summary>A picture in memory of its own on the card.</summary>
    private sealed record Shot(D3D11.Texture2D Copy, int Width, int Height, double? White);
    /// <summary>The last picture that was shown, once recording has ended.</summary>
    private Shot? _tail;
    private volatile bool _dropped;
    private long _frozenAt;
    private CapturedPicture? _last;
    private MfObjects.MediaType? _pictureType, _soundType;

    /// <summary>Counted for the tests.</summary>
    internal int Ticks, Skipped, Lost;
    internal long Allocated => _pictures.Allocated + _sound.Allocated;
    internal EncodedSize Size => _size;
    /// <summary>Everything has ended in order. False: the next recorder gets another device.</summary>
    internal bool Clean { get; private set; } = true;
    /// <summary>A thread of ours still hangs in the driver: what it uses is never let go.</summary>
    internal bool Stuck { get; private set; }

    /// <summary>Slow (a driver is loaded): on the thread pool.</summary>
    /// <param name="on">On the encoder's card; stays when this goes.</param>
    /// <param name="starting"><see cref="StartMarker.Begin"/>; disposed with the first encoded picture or at the end.</param>
    public ReplayRecorder(ReplayPlan plan, EncoderChoice choice, bool game, CaptureDevice on, ReplaySource from, IDisposable starting, Action<ReplayNews> news)
    {
        (_on, _from, _news, _starting, _size) = (on, from, news, starting, choice.Size);
        _media = MfApi.TryStart() ?? throw new ReplayStartException(ReplayNews.Failed);
        _pictures = new(plan.Seconds, pictures: true);
        _sound = new(plan.Seconds, pictures: false);
        var made = new Stack<IDisposable>();
        try
        {
            _look = from.Look() ?? throw new ReplayStartException(ReplayNews.ScreenGone);
            _lights = game && _look.Hdr;
            made.Push(_converter = new FrameConverter(on));
            made.Push(_encoder = VideoEncoder.Open(choice.Encoder, on.Device, _size, Encoded, Broke));
            // Half a picture: Windows may leave out every second one otherwise.
            made.Push(_source = from.Open(on, new(Hdr: _look.Hdr, Pointer: true, Interval: TimeSpan.FromTicks(TimeSpan.TicksPerSecond / _size.Fps / 2))));
            _start = _seen = SynchApi.Now + 200_000;
            if (Heard(plan, from) is { } outputs) made.Push(_audio = new ReplayAudio(_sound, outputs, _start, () => { Interlocked.Increment(ref Lost); Say(ReplayNews.SoundLost, once: false); }));
            _soundType = _audio?.Type;
            _pacer = new Thread(Pace) { IsBackground = true, Name = "EmberDeck capture pacer", Priority = ThreadPriority.AboveNormal };
            _pacer.Start();
            _watch = new System.Threading.Timer(_ => Watch(), null, 1000, 1000);
        }
        catch
        {
            while (made.TryPop(out var one)) one.Dispose();
            _pictures.Dispose(); _sound.Dispose(); _media.Dispose();
            throw;
        }
    }

    /// <summary>What a recorder listens to: nothing while the person has the sound of the PC switched off.</summary>
    internal static ISoundOutputs? Heard(ReplayPlan plan, ReplaySource from) => plan.Sound ? from.Outputs : null;

    public long FirstAt => _pictures.FirstAt ?? 0;
    public long LastAt => _pictures.LastAt ?? 0;
    public TimeSpan Still => TimeSpan.FromTicks(Math.Max(0, SynchApi.Now - Interlocked.Read(ref _seen)));
    public void OutputChanged() => _audio?.DeviceChanged();
    public void Trim(int seconds) { _pictures.Trim(seconds); _sound.Trim(seconds); }

    /* ---------------- while it runs ---------------- */

    /// <summary>On the encoder's thread.</summary>
    private void Encoded(ReadOnlySpan<byte> bytes, long time, bool key)
    {
        _pictures.Add(bytes, time, key);
        if (Interlocked.Exchange(ref _first, 1) != 0) return;
        _starting.Dispose(); // the driver has survived it
        Say(ReplayNews.FirstPicture, once: false);
    }

    private void Broke(Exception ex)
    {
        if (_stop) return;
        Log.Swallow("capture-replay", ex);
        Say(VideoEncoder.DriverLost(ex, _on.Device) ? ReplayNews.DriverReset : ReplayNews.Failed);
    }

    /// <param name="once">Something that ends it: only the first one counts.</param>
    private void Say(ReplayNews news, bool once = true)
    {
        if (once && Interlocked.Exchange(ref _said, 1) != 0) return;
        if (once) _stop = true;
        _news(news);
    }

    /// <summary>Once a second: is the screen still there, and does it still show brightness the same way? And does the driver still answer?</summary>
    private void Watch()
    {
        if (_stop || _looking) return;
        _looking = true;
        try
        {
            var now = SynchApi.Now;
            if (_pictures.LastAt is { } last ? now - last > Silent : now - _start > FirstWithin) { Say(ReplayNews.DriverReset); return; }
            if (_from.Look() is not { } look) { Say(ReplayNews.ScreenGone); return; }
            lock (_lookGate) _look = look;
        }
        catch (Exception ex) { Log.Swallow("capture-watch", ex); } // asked again in a second
        finally { _looking = false; }
    }

    private void Pace()
    {
        WgcFrame? shown = null;
        double? white = null;
        try
        {
            using var timer = new SynchApi.PreciseTimer();
            D3D11.Texture2D? last = null;
            for (long n = 0; !_stop; n++)
            {
                var at = _start + n * TimeSpan.TicksPerSecond / _size.Fps;
                timer.WaitUntil(at);
                // Held up for longer than a tick: those are left out, the picture before stands a little longer.
                var late = (SynchApi.Now - at) * _size.Fps / TimeSpan.TicksPerSecond;
                if (late > 0) { Interlocked.Add(ref Skipped, (int)late); n += late; at = _start + n * TimeSpan.TicksPerSecond / _size.Fps; }
                if (_source.Broken is { } broken) { Broke(broken); break; }
                if (_source.Gone) { Say(ReplayNews.ScreenGone); break; }
                ScreenLook look; lock (_lookGate) look = _look;
                _source.Switch(look.Hdr);
                if (_source.Next(at) is { } frame)
                {
                    Interlocked.Exchange(ref _seen, SynchApi.Now);
                    // The card may still read a picture that was just drawn: it goes back when the next one is there.
                    if (_encoder.FreeTexture() is { } into) { shown?.Dispose(); shown = frame; white = look.Hdr ? look.White : null; Draw(frame, into, look); last = into; }
                    else { frame.Dispose(); Interlocked.Increment(ref Skipped); }
                }
                if (shown != null && Volatile.Read(ref _wanted) != null) Copy(shown, white);
                if (last == null) continue;
                Ticks++;
                if (!_encoder.TrySend(last, at, EncoderWait)) Interlocked.Increment(ref Skipped);
            }
        }
        catch (Exception ex) { Broke(ex); }
        finally
        {
            // For a tap that comes later (the end of a game, a screen that was unplugged).
            try { if (shown != null && !_dropped) _tail = CopyOf(shown, white); shown?.Dispose(); }
            catch (Exception ex) { Log.Swallow("capture-last", ex); }
            _ended = true;
            Interlocked.Exchange(ref _wanted, null)?.TrySetCanceled();
        }
    }

    private void Draw(WgcFrame frame, D3D11.Texture2D into, ScreenLook look)
    {
        if (!_targets.TryGetValue(into, out var target)) _targets[into] = target = _converter.Around(into);
        _converter.Convert(frame.Texture, frame.Width, frame.Height, target, look.Hdr ? look.White : 0, look.Hdr && _lights ? HighlightCurve.ForScreen(look.Nits, look.White) : null);
    }

    /// <summary>The picture that is shown, into memory of its own on the card. Read later by <see cref="PictureAsync"/>.</summary>
    private void Copy(WgcFrame frame, double? white)
    {
        if (Interlocked.Exchange(ref _wanted, null) is not { } wanted) return;
        try { var shot = CopyOf(frame, white); if (!wanted.TrySetResult(shot)) shot.Copy.Dispose(); }
        catch (Exception ex) { wanted.TrySetException(ex); }
    }
    private Shot CopyOf(WgcFrame frame, double? white)
    {
        var copy = _on.Device.CreateTexture(new(frame.Width, frame.Height, white == null ? Format.Bgra8 : Format.Rgba16Float, D3D11.Bind.None, D3D11.Usage.Staging, D3D11.Cpu.Read));
        lock (_on.Gate) _on.Context.CopyPart(copy, frame.Texture, 0, 0, frame.Width, frame.Height);
        return new Shot(copy, frame.Width, frame.Height, white);
    }
    private CapturedPicture Read(Shot shot)
    {
        using var copy = shot.Copy;
        var pixels = _on.Context.Read(copy);
        if (shot.White is { } level) return HdrPicture.ToSrgb(pixels, shot.Width, shot.Height, level);
        foreach (ref var pixel in System.Runtime.InteropServices.MemoryMarshal.Cast<byte, uint>(pixels.AsSpan())) pixel |= 0xFF000000;
        return new CapturedPicture(shot.Width, shot.Height, pixels);
    }

    private async Task<CapturedPicture> PictureAsync(CancellationToken cancel)
    {
        var wanted = new TaskCompletionSource<Shot>(TaskCreationOptions.RunContinuationsAsynchronously);
        Interlocked.Exchange(ref _wanted, wanted)?.TrySetCanceled(cancel); // one that nobody has answered in time
        if (_ended) throw new CaptureException(CaptureError.NoPicture);
        var shot = await wanted.Task.WaitAsync(TimeSpan.FromMilliseconds(500), cancel).ConfigureAwait(false);
        await Task.Delay(CopyTime, CancellationToken.None).ConfigureAwait(false);
        return Read(shot);
    }

    /* ---------------- the end of recording, a tap ---------------- */

    public async Task FreezeAsync()
    {
        await _life.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_frozenAt != 0) return;
            _frozenAt = SynchApi.Now;
            // The last sound is a little behind the pictures.
            if (_audio != null) await _audio.CompleteAsync(_frozenAt).ConfigureAwait(false);
            await Task.Run(Stop).ConfigureAwait(false);
        }
        finally { _life.Release(); }
    }

    public async Task<IReplayCut> CutAsync(long tap, int seconds, CancellationToken cancel)
    {
        await _life.WaitAsync(cancel).ConfigureAwait(false);
        try
        {
            CapturedPicture? picture = _last;
            var until = tap;
            if (_ended)
            {
                // Something broke, or the screen has gone, and nobody has said yet what becomes of the seconds.
                if (_frozenAt == 0) { await Task.Run(Stop, CancellationToken.None).ConfigureAwait(false); picture = _last; }
                until = Math.Min(tap, LastAt);
            }
            else
            {
                var sound = _audio?.CompleteAsync(tap) ?? Task.CompletedTask;
                var seen = PictureAsync(cancel);
                while (LastAt < tap - TimeSpan.TicksPerSecond / _size.Fps && SynchApi.Now - tap < TapWait && !_stop) await Task.Delay(1, cancel).ConfigureAwait(false);
                await sound.ConfigureAwait(false);
                try { picture = await seen.ConfigureAwait(false); }
                // A clip without its small picture is still the clip.
                catch (Exception ex) when (ex is CaptureException or TimeoutException or System.Runtime.InteropServices.COMException || (ex is OperationCanceledException && !cancel.IsCancellationRequested)) { Log.Swallow("capture-cut", ex); }
            }
            var type = _pictureType ?? _encoder.Type;
            var pictures = _pictures.Take(until - seconds * TimeSpan.TicksPerSecond, until);
            if (type == null || pictures.Items.Count == 0) { pictures.Dispose(); throw new CaptureException(CaptureError.NotReady); }
            return new Cut(type, pictures, _soundType, _sound.Take(pictures.Items[0].Time, until), _size, seconds, picture ?? Plain());
        }
        finally { _life.Release(); }
    }

    /// <summary>For a clip whose own picture could not be had (a driver that ended just then): plain grey, never black, because that has
    /// a meaning of its own.</summary>
    private static CapturedPicture Plain()
    {
        const int width = 640, height = 360;
        var pixels = new byte[width * height * 4];
        pixels.AsSpan().Fill(64);
        for (var i = 3; i < pixels.Length; i += 4) pixels[i] = 255;
        return new CapturedPicture(width, height, pixels);
    }

    /// <summary>A part of the rings, whatever becomes of them.</summary>
    private sealed class Cut(MfObjects.MediaType pictureType, RingCut pictures, MfObjects.MediaType? soundType, RingCut sound, EncodedSize size, int wanted, CapturedPicture picture) : IReplayCut
    {
        /// <summary>The clip begins at the key frame before, so it is up to a second longer than its name.</summary>
        public double Seconds { get; } = (pictures.Items[^1].Time - pictures.Items[0].Time) / (double)TimeSpan.TicksPerSecond is var have && have >= wanted - .5 ? wanted : Math.Max(1, Math.Round(have));
        public CapturedPicture Picture => picture;
        public (int Width, int Height) Size => (size.Width, size.Height);
        public long Bytes { get; } = pictures.Items.Sum(i => (long)i.Length) + sound.Items.Sum(i => (long)i.Length);
        public Task WriteAsync(string partPath, CancellationToken cancel) => Task.Run(() => Mp4Writer.Write(partPath, pictureType, pictures.Items, size.Fps, soundType, sound.Items, cancel), cancel);
        public void Dispose() { pictures.Dispose(); sound.Dispose(); }
    }

    private int _stopped;
    /// <summary>Ends recording, in this order; what is kept stays. A driver that hangs costs two seconds for the pacer and one and a half
    /// for the encoder, no more.</summary>
    private void Stop()
    {
        if (Interlocked.Exchange(ref _stopped, 1) != 0) return;
        _stop = true;
        _watch.Dispose();
        Stuck = !_pacer.Join(2000);
        if (Stuck) Task.Run(_source.Dispose).Forget("capture-replay"); // it could wait for that thread
        else _source.Dispose();
        _audio?.Dispose();
        Clean = _encoder.Stop() && !Stuck;
        _pictureType = _encoder.Type;
        if (!Stuck && Interlocked.Exchange(ref _tail, null) is { } tail)
            try { if (_dropped) tail.Copy.Dispose(); else _last = Read(tail); }
            catch (Exception ex) { Log.Swallow("capture-last", ex); }
        if (!Stuck)
        {
            foreach (var target in _targets.Values) target.Dispose();
            _targets.Clear();
            _encoder.Dispose();
            _converter.Dispose();
            lock (_on.Gate) { _on.Context.Clear(); _on.Context.Flush(); }
        }
        _starting.Dispose();
        _media.Dispose();
    }

    public async ValueTask DisposeAsync()
    {
        // The seconds first, whoever holds the rest.
        _dropped = true;
        _pictures.Dispose(); _sound.Dispose();
        _stop = true;
        await _life.WaitAsync().ConfigureAwait(false);
        try { await Task.Run(Stop).ConfigureAwait(false); }
        finally { _life.Release(); }
    }
}
