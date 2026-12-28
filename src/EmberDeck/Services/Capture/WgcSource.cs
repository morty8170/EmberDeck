using EmberDeck.Services.Capture.Interop;
using Windows.Foundation.Metadata;
using Windows.Graphics;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;
using Windows.System;

namespace EmberDeck.Services.Capture;

/// <summary>Pictures that have arrived and wait for their moment. Not safe for several threads.</summary>
/// <param name="keep">More than this do not wait: the oldest goes back.</param>
internal sealed class FrameQueue<T>(int keep) where T : class, IDisposable
{
    private readonly Queue<(T Item, long At)> _waiting = new();

    public void Add(T item, long at)
    {
        _waiting.Enqueue((item, at));
        while (_waiting.Count > keep) _waiting.Dequeue().Item.Dispose();
    }

    /// <summary>The latest one not after this moment; it belongs to the caller. Earlier ones are over, later ones go on waiting.
    /// "The newest" would stutter: a picture arrives several milliseconds before the time it carries.</summary>
    public T? Take(long until)
    {
        T? found = null;
        while (_waiting.TryPeek(out var next) && next.At <= until) { found?.Dispose(); found = _waiting.Dequeue().Item; }
        return found;
    }
    public void Clear() { while (_waiting.TryDequeue(out var next)) next.Item.Dispose(); }
}

/// <summary>One picture of a screen, on the graphics card. Give it back soon: only a few exist at a time.</summary>
internal sealed class WgcFrame(Direct3D11CaptureFrame frame) : IDisposable
{
    private readonly IDirect3DSurface _surface = frame.Surface;
    private D3D11.Texture2D? _texture;
    /// <summary>May be larger than the picture.</summary>
    public D3D11.Texture2D Texture => _texture ??= Direct3D11Interop.TextureOf(_surface);
    public int Width { get; } = frame.ContentSize.Width;
    public int Height { get; } = frame.ContentSize.Height;
    /// <summary>When the screen shows it, by <see cref="SynchApi.Now"/>.</summary>
    public long At { get; } = frame.SystemRelativeTime.Ticks;
    public void Dispose() { _texture?.Dispose(); _surface.Dispose(); frame.Dispose(); }
}

/// <summary>Windows.Graphics.Capture for one screen, or for one window of a test. Runs until it is disposed. The callback of
/// Windows only swaps in the newest pictures; whoever wants one asks for it.</summary>
internal sealed class WgcSource : IDisposable
{
    private const int Buffers = 4, Waiting = 2;
    private static readonly TimeSpan CreateLimit = TimeSpan.FromSeconds(2);

    /// <param name="Hdr">Half floats in scRGB instead of 8 bits.</param>
    /// <param name="Interval">Not more often than this, where Windows can do that.</param>
    public readonly record struct Options(bool Hdr = false, bool Pointer = false, TimeSpan? Interval = null);

    /// <summary>Windows can leave out the yellow border: from Windows 11 on.</summary>
    public static bool Borderless { get; } = ApiInformation.IsPropertyPresent("Windows.Graphics.Capture.GraphicsCaptureSession", "IsBorderRequired");

    /// <summary>The thread "Closed" of a capture item needs: without a dispatcher queue on the creating thread it never comes.
    /// One for the whole run, made with the first capture.</summary>
    private static readonly Lazy<DispatcherQueue> Items = new(() => DispatcherQueueController.CreateOnDedicatedThread().DispatcherQueue);

    private readonly CaptureDevice _on;
    private readonly object _gate = new();
    private readonly AutoResetEvent _arrived = new(false);
    private readonly FrameQueue<WgcFrame> _pictures = new(Waiting);
    private readonly GraphicsCaptureItem _item;
    private readonly Direct3D11CaptureFramePool _pool;
    private readonly GraphicsCaptureSession _session;
    private SizeInt32 _size;
    private bool _hdr, _disposed;
    private volatile bool _gone;
    private volatile Exception? _broken;

    /// <summary>The screen or window is gone; no picture comes any more. Check the screen yourself as well.</summary>
    public bool Gone => _gone;
    /// <summary>What a callback of Windows ran into, for example a driver that was reset.</summary>
    public Exception? Broken => _broken;
    /// <summary>The size of the pictures now.</summary>
    public (int Width, int Height) Size { get { lock (_gate) return (_size.Width, _size.Height); } }

    private WgcSource(CaptureDevice on, Func<GraphicsCaptureItem> create, Options options)
    {
        _on = on; _hdr = options.Hdr;
        _item = Create(create);
        _size = _item.Size;
        if (_size.Width <= 0 || _size.Height <= 0) throw new CaptureException(CaptureError.NoPicture);
        _pool = Direct3D11CaptureFramePool.CreateFreeThreaded(on.Wrapped, PixelFormat, Buffers, _size);
        try
        {
            _session = _pool.CreateCaptureSession(_item);
            _session.IsCursorCaptureEnabled = options.Pointer;
            GraphicsCapture.TrySetBorder(_session, false);
            if (options.Interval is { } interval) GraphicsCapture.TrySetInterval(_session, interval);
            _item.Closed += Closed;
            _pool.FrameArrived += Arrived;
            _session.StartCapture();
        }
        catch { Dispose(); throw; }
    }

    /// <param name="monitor">HMONITOR, never 0.</param>
    public static WgcSource OfMonitor(CaptureDevice on, nint monitor, Options options) => new(on, () => GraphicsCapture.ForMonitor(monitor), options);
    /// <summary>For tests: they capture nothing but a window of their own.</summary>
    public static WgcSource OfWindow(CaptureDevice on, nint window, Options options) => new(on, () => GraphicsCapture.ForWindow(window), options);

    /// <summary>The next picture, or the newest that is already there; null after this time, or when none can come any more.</summary>
    public WgcFrame? Wait(TimeSpan limit, CancellationToken cancel)
    {
        for (var until = SynchApi.Now + limit.Ticks; ;)
        {
            cancel.ThrowIfCancellationRequested();
            if (Next(long.MaxValue) is { } found) return found;
            var left = until - SynchApi.Now;
            if (left <= 0 || _gone || _broken != null) return null;
            _arrived.WaitOne(TimeSpan.FromTicks(Math.Min(left, TimeSpan.TicksPerMillisecond * 50))); // short, so that cancelling is noticed
        }
    }

    /// <summary>The latest picture not after this moment; null when nothing new was shown.</summary>
    /// <param name="until">By <see cref="SynchApi.Now"/>.</param>
    public WgcFrame? Next(long until) { lock (_gate) return _disposed ? null : _pictures.Take(until); }

    /// <summary>After HDR was switched on or off: the other kind of pictures, without starting anew.</summary>
    public void Switch(bool hdr)
    {
        lock (_gate)
        {
            if (_disposed || _hdr == hdr) return;
            _hdr = hdr;
            _pictures.Clear();
            _pool.Recreate(_on.Wrapped, PixelFormat, Buffers, _size);
        }
    }

    private DirectXPixelFormat PixelFormat => _hdr ? DirectXPixelFormat.R16G16B16A16Float : DirectXPixelFormat.B8G8R8A8UIntNormalized;

    private static GraphicsCaptureItem Create(Func<GraphicsCaptureItem> create)
    {
        var made = new TaskCompletionSource<GraphicsCaptureItem>(TaskCreationOptions.RunContinuationsAsynchronously);
        if (!Items.Value.TryEnqueue(() =>
            {
                try { made.TrySetResult(create()); }
                catch (Exception ex) { made.TrySetException(ex); } // for whoever waits; nothing may escape on this thread
            })) throw new CaptureException(CaptureError.Failed);
        return made.Task.WaitAsync(CreateLimit).GetAwaiter().GetResult();
    }

    private void Closed(GraphicsCaptureItem item, object args) { _gone = true; Wake(); }

    /// <summary>On a thread of Windows: nothing may escape from here.</summary>
    private void Arrived(Direct3D11CaptureFramePool pool, object args)
    {
        try
        {
            lock (_gate)
            {
                if (_disposed) return;
                while (pool.TryGetNextFrame() is { } frame)
                {
                    var size = frame.ContentSize;
                    if (size.Width == _size.Width && size.Height == _size.Height) { _pictures.Add(new WgcFrame(frame), frame.SystemRelativeTime.Ticks); continue; }
                    frame.Dispose();
                    if (size.Width <= 0 || size.Height <= 0) continue;
                    // Another resolution or a window that was made larger: this picture would be cut off, the next one is whole.
                    _size = size;
                    _pictures.Clear();
                    pool.Recreate(_on.Wrapped, PixelFormat, Buffers, size);
                    return;
                }
            }
        }
        catch (Exception ex) when (ex is not OutOfMemoryException) { _broken = ex; Log.Swallow("capture-frame", ex); }
        Wake();
    }
    private void Wake()
    {
        try { _arrived.Set(); }
        catch (ObjectDisposedException) { /* the last callback came after the end */ }
    }

    public void Dispose()
    {
        lock (_gate)
        {
            if (_disposed) return;
            _disposed = true;
            _pictures.Clear();
        }
        // Outside the lock: a callback that waits for it has to be able to end.
        _item.Closed -= Closed;
        _pool.FrameArrived -= Arrived;
        _session?.Dispose();
        _pool.Dispose();
        _arrived.Dispose();
    }
}