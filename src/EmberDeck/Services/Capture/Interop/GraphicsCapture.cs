using System.Runtime.InteropServices;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX.Direct3D11;
using WinRT;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>windows.graphics.capture.interop.h and the newer switches of windows.graphics.capture.h, which the Windows
/// version this program is built for does not know yet. Everything else comes from Windows.Graphics.Capture itself.</summary>
internal static unsafe class GraphicsCapture
{
    /// <summary>IGraphicsCaptureItemInterop::CreateForMonitor. Only a description of what could be captured; no picture is taken.
    /// <c>Closed</c> fires only when the calling thread has a dispatcher queue.</summary>
    /// <param name="monitor">HMONITOR.</param>
    public static GraphicsCaptureItem ForMonitor(nint monitor) => Create(4, monitor, "IGraphicsCaptureItemInterop::CreateForMonitor");
    /// <summary>IGraphicsCaptureItemInterop::CreateForWindow, otherwise the same.</summary>
    public static GraphicsCaptureItem ForWindow(nint window) => Create(3, window, "IGraphicsCaptureItemInterop::CreateForWindow");

    private static GraphicsCaptureItem Create(int method, nint handle, string name)
    {
        // For Windows monitor 0 is the whole desktop: a handle that got lost would show every screen instead of none.
        if (handle == 0) throw new ArgumentException("Nothing to capture.", nameof(handle));
        const string type = "Windows.Graphics.Capture.GraphicsCaptureItem";
        nint text = 0, factory = 0, item = 0;
        ComBase.Check(WindowsCreateString(type, (uint)type.Length, &text), "WindowsCreateString");
        try { ComBase.Check(RoGetActivationFactory(text, ItemInterop.Iid, &factory), "RoGetActivationFactory"); }
        finally { _ = WindowsDeleteString(text); }
        using var interop = ComObject.Own<ItemInterop>(factory);
        using var me = ComObject.Hold(interop);
        var iid = new Guid("79c3f95b-31f7-4ec2-a464-632ef5d30760"); // IGraphicsCaptureItem
        ComBase.Check(((delegate* unmanaged<nint, nint, Guid*, nint*, int>)me[method])(me.This, handle, &iid, &item), name);
        try { return GraphicsCaptureItem.FromAbi(item); }
        finally { Marshal.Release(item); }
    }

    /// <summary>IGraphicsCaptureSession3::put_IsBorderRequired, from Windows 11 on. False: this Windows always draws its yellow border.</summary>
    public static bool TrySetBorder(GraphicsCaptureSession session, bool required)
    {
        using var three = Of(session).As<Session3>();
        if (three == null) return false;
        using var me = ComObject.Hold(three);
        return ((delegate* unmanaged<nint, byte, int>)me[7])(me.This, required ? (byte)1 : (byte)0) >= 0;
    }
    /// <summary>IGraphicsCaptureSession3::get_IsBorderRequired; null where Windows has no such switch.</summary>
    public static bool? Border(GraphicsCaptureSession session)
    {
        using var three = Of(session).As<Session3>();
        if (three == null) return null;
        using var me = ComObject.Hold(three);
        byte value;
        ComBase.Check(((delegate* unmanaged<nint, byte*, int>)me[6])(me.This, &value), "IGraphicsCaptureSession3::get_IsBorderRequired");
        return value != 0;
    }
    /// <summary>IGraphicsCaptureSession5::put_MinUpdateInterval, from Windows 11 24H2 on. False: Windows sends as many pictures as it likes.</summary>
    public static bool TrySetInterval(GraphicsCaptureSession session, TimeSpan interval)
    {
        using var five = Of(session).As<Session5>();
        if (five == null) return false;
        using var me = ComObject.Hold(five);
        return ((delegate* unmanaged<nint, long, int>)me[7])(me.This, interval.Ticks) >= 0;
    }
    /// <summary>IGraphicsCaptureSession5::get_MinUpdateInterval; null where Windows has no such switch.</summary>
    public static TimeSpan? Interval(GraphicsCaptureSession session)
    {
        using var five = Of(session).As<Session5>();
        if (five == null) return null;
        using var me = ComObject.Hold(five);
        long value;
        ComBase.Check(((delegate* unmanaged<nint, long*, int>)me[6])(me.This, &value), "IGraphicsCaptureSession5::get_MinUpdateInterval");
        return new TimeSpan(value);
    }

    private readonly struct Borrowed(GraphicsCaptureSession session)
    {
        /// <summary>The session by another of its interfaces.</summary>
        public T? As<T>() where T : ComObject, IComType, new()
        {
            var iid = T.Iid;
            var found = Marshal.QueryInterface(((IWinRTObject)session).NativeObject.ThisPtr, in iid, out var pointer) == 0;
            GC.KeepAlive(session);
            return found ? ComObject.Own<T>(pointer) : null;
        }
    }
    private static Borrowed Of(GraphicsCaptureSession session) => new(session);
    private sealed class ItemInterop : ComObject, IComType { public static Guid Iid { get; } = new("3628e81b-3cac-4c60-b7f4-23ce0e0c3356"); }
    private sealed class Session3 : ComObject, IComType { public static Guid Iid { get; } = new("f2cdd966-22ae-5ea1-9596-3a289344c3be"); }
    private sealed class Session5 : ComObject, IComType { public static Guid Iid { get; } = new("67c0ea62-1f85-5061-925a-239be0ac09cb"); }

    [DllImport("combase.dll", ExactSpelling = true, CharSet = CharSet.Unicode), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int WindowsCreateString(string text, uint length, nint* made);
    [DllImport("combase.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int WindowsDeleteString(nint text);
    [DllImport("combase.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int RoGetActivationFactory(nint type, in Guid iid, nint* factory);
}

/// <summary>windows.graphics.directx.direct3d11.interop.h: between Direct3D here and Direct3D in Windows.Graphics.Capture.</summary>
internal static unsafe class Direct3D11Interop
{
    /// <summary>CreateDirect3D11DeviceFromDXGIDevice. The result has to be disposed as well.</summary>
    public static IDirect3DDevice Wrap(D3D11.Device device)
    {
        using var dxgi = device.As<Dxgi.Device>() ?? throw new InvalidOperationException("The device has no IDXGIDevice.");
        using var of = ComObject.Hold(dxgi);
        nint pointer = 0;
        ComBase.Check(CreateDirect3D11DeviceFromDXGIDevice(of.This, &pointer), "CreateDirect3D11DeviceFromDXGIDevice");
        try { return MarshalInterface<IDirect3DDevice>.FromAbi(pointer); }
        finally { Marshal.Release(pointer); }
    }
    /// <summary>IDirect3DDxgiInterfaceAccess::GetInterface: the texture of a captured picture. Valid as long as the picture is not disposed.</summary>
    public static D3D11.Texture2D TextureOf(IDirect3DSurface surface)
    {
        var pointer = MarshalInterface<IDirect3DSurface>.FromManaged(surface);
        try
        {
            var iid = Access.Iid;
            ComBase.Check(Marshal.QueryInterface(pointer, in iid, out var access), "IDirect3DDxgiInterfaceAccess");
            using var it = ComObject.Own<Access>(access);
            using var me = ComObject.Hold(it);
            var wanted = D3D11.Texture2D.Iid;
            nint texture = 0;
            ComBase.Check(((delegate* unmanaged<nint, Guid*, nint*, int>)me[3])(me.This, &wanted, &texture), "IDirect3DDxgiInterfaceAccess::GetInterface");
            return ComObject.Own<D3D11.Texture2D>(texture);
        }
        finally { Marshal.Release(pointer); }
    }
    private sealed class Access : ComObject, IComType { public static Guid Iid { get; } = new("a9b3d012-3df2-4ee3-b8d1-8695f457d3c1"); }
    [DllImport("d3d11.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int CreateDirect3D11DeviceFromDXGIDevice(nint device, nint* wrapped);
}
