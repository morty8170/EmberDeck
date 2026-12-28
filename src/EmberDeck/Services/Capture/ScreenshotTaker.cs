using EmberDeck.Services.Capture.Interop;
using Format = EmberDeck.Services.Capture.Interop.Dxgi.Format;

namespace EmberDeck.Services.Capture;

/// <summary>The old way to a picture: Windows copies what lies on the screen. No border, no graphics card, but only 8 bits:
/// never for a screen in HDR.</summary>
internal static class GdiSource
{
    public static CapturedPicture Take(DisplayColorInfo screen, CancellationToken cancel)
    {
        cancel.ThrowIfCancellationRequested();
        using var picture = new WinGdi.Bitmap(screen.Screen.Width, screen.Screen.Height);
        picture.CopyScreen(screen.Screen.X, screen.Screen.Y);
        return new CapturedPicture(picture.Width, picture.Height, picture.ToArray());
    }
}

/// <summary>One picture of a whole screen (capture-design 12.7): upright, normal colours, without the mouse pointer. Has a
/// capture session of its own, so it also works while clips are kept.</summary>
/// <param name="capture">Windows' screen capture.</param>
/// <param name="copy">The old way.</param>
/// <param name="colours">What Windows says about a screen, null when it is not there.</param>
/// <param name="borderless">The capture draws no border.</param>
/// <param name="limit">A driver that hangs must not hold anybody for longer.</param>
internal sealed class ScreenshotTaker(Func<DisplayColorInfo, CancellationToken, CapturedPicture> capture, Func<DisplayColorInfo, CancellationToken, CapturedPicture> copy,
    Func<string, DisplayColorInfo?> colours, bool borderless, TimeSpan? limit = null)
{
    private static readonly TimeSpan FirstPicture = TimeSpan.FromMilliseconds(500);
    /// <summary>So many calls may be lost in a driver that hangs. Each keeps a thread and a graphics device until it comes back.</summary>
    private const int MostLost = 2;
    private readonly TimeSpan _limit = limit ?? TimeSpan.FromSeconds(5);
    private int _lost;

    public ScreenshotTaker() : this(Capture, GdiSource.Take, DisplayColorInfo.Read, WgcSource.Borderless) { }

    /// <exception cref="CaptureException">NoScreen or Failed.</exception>
    public async Task<CapturedPicture> TakeAsync(MonitorInfo screen, CancellationToken cancel)
    {
        if (Volatile.Read(ref _lost) >= MostLost) throw new CaptureException(CaptureError.Failed); // a third one would hang as well
        var call = Task.Run(() => Take(screen, cancel), cancel);
        try { return await call.WaitAsync(_limit, cancel).ConfigureAwait(false); }
        catch (TimeoutException ex)
        {
            Interlocked.Increment(ref _lost);
            _ = call.ContinueWith(ended => { _ = ended.Exception; Interlocked.Decrement(ref _lost); }, TaskScheduler.Default); // however it ends one day
            throw new CaptureException(CaptureError.Failed, ex);
        }
    }

    private CapturedPicture Take(MonitorInfo screen, CancellationToken cancel)
    {
        var info = colours(screen.DeviceName) ?? throw new CaptureException(CaptureError.NoScreen);
        if (info.Hdr)
        {
            // The old way knows no HDR: better no picture than wrong colours without a word.
            if (info.White == null) throw new CaptureException(CaptureError.Failed);
            return Try(capture, info, cancel, out var why) ?? throw new CaptureException(CaptureError.Failed, why);
        }
        var (first, second) = borderless ? (capture, copy) : (copy, capture);
        return Try(first, info, cancel, out _) ?? Try(second, info, cancel, out var error) ?? throw new CaptureException(CaptureError.Failed, error);
    }

    private static CapturedPicture? Try(Func<DisplayColorInfo, CancellationToken, CapturedPicture> way, DisplayColorInfo info, CancellationToken cancel, out Exception? error)
    {
        error = null;
        try { return way(info, cancel); }
        catch (CaptureException ex) when (ex.Error == CaptureError.NoScreen) { throw; }
        // Windows' capture answers with many kinds of errors, from "not supported" to a driver that was reset.
        catch (Exception ex) when (ex is not OperationCanceledException) { Log.Swallow("capture-shot", ex); error = ex; return null; }
    }

    private static CapturedPicture Capture(DisplayColorInfo screen, CancellationToken cancel)
    {
        using var on = CaptureDevice.On(screen.Card);
        using var source = WgcSource.OfMonitor(on, screen.Screen.Monitor, new(Hdr: screen.Hdr));
        return Read(on, source, screen.Hdr ? screen.White : null, cancel);
    }

    /// <summary>The first picture of a source in memory.</summary>
    /// <param name="white">For half floats: how bright white is.</param>
    internal static CapturedPicture Read(CaptureDevice on, WgcSource source, double? white, CancellationToken cancel)
    {
        using var frame = source.Wait(FirstPicture, cancel) ?? throw new CaptureException(source.Gone ? CaptureError.NoScreen : CaptureError.NoPicture, source.Broken);
        using var staging = on.Device.CreateTexture(new(frame.Width, frame.Height, white == null ? Format.Bgra8 : Format.Rgba16Float, D3D11.Bind.None, D3D11.Usage.Staging, D3D11.Cpu.Read));
        byte[] pixels;
        lock (on.Gate)
        {
            on.Context.CopyPart(staging, frame.Texture, 0, 0, frame.Width, frame.Height);
            pixels = on.Context.Read(staging);
        }
        if (white is { } level) return HdrPicture.ToSrgb(pixels, frame.Width, frame.Height, level);
        foreach (ref var pixel in System.Runtime.InteropServices.MemoryMarshal.Cast<byte, uint>(pixels.AsSpan())) pixel |= 0xFF000000;
        return new CapturedPicture(frame.Width, frame.Height, pixels);
    }
}