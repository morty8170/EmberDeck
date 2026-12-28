using EmberDeck.Services.Capture.Interop;
using Windows.Graphics.DirectX.Direct3D11;

namespace EmberDeck.Services.Capture;

/// <summary>Direct3D on one graphics card, as capture, conversion and encoder share it. Single calls are safe on every thread;
/// a sequence that belongs together (set, draw, copy, read) needs <see cref="Gate"/>.</summary>
internal sealed class CaptureDevice : IDisposable
{
    public D3D11.Device Device { get; }
    public D3D11.Context Context { get; }
    /// <summary>The same device for Windows.Graphics.Capture.</summary>
    public IDirect3DDevice Wrapped { get; }
    public object Gate { get; } = new();

    private CaptureDevice(Dxgi.Adapter? card, bool video)
    {
        (Device, Context) = D3D11.CreateDevice(card, video);
        try
        {
            using (var threads = Device.As<D3D114.Multithread>()) threads?.Protect();
            Wrapped = Direct3D11Interop.Wrap(Device);
        }
        catch { Context.Dispose(); Device.Dispose(); throw; }
    }

    /// <summary>On the card that owns the screen: a picture never has to travel to another one.</summary>
    /// <param name="card"><see cref="DisplayColorInfo.Card"/>.</param>
    /// <param name="video">Also for the card's video part.</param>
    public static CaptureDevice On(long card, bool video = false)
    {
        using var factory = Dxgi.CreateFactory();
        for (uint i = 0; factory.AdapterAt(i) is { } next; i++)
            using (next)
                if (next.Describe().Luid == card) return new CaptureDevice(next, video);
        throw new CaptureException(CaptureError.NoScreen); // the card is gone, and its screens with it
    }

    /// <summary>Windows' own renderer, without a graphics card.</summary>
    public static CaptureDevice Software() => new(null, video: false);

    public void Dispose() { Wrapped.Dispose(); Context.Dispose(); Device.Dispose(); }
}