using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>dxgi.h: graphics cards and the screens on them.</summary>
internal static unsafe class Dxgi
{
    /// <summary>DXGI_FORMAT (dxgiformat.h), the ones in use.</summary>
    public enum Format : uint { Unknown = 0, Rgba16Float = 10, Rgba8 = 28, R32Float = 41, Rg8 = 49, R8 = 61, Bgra8 = 87, Nv12 = 103 }

    public const int NotFound = unchecked((int)0x887A0002), DeviceRemoved = unchecked((int)0x887A0005), DeviceReset = unchecked((int)0x887A0007);

    /// <param name="Luid">Names the card until the next restart; the same number as in <see cref="WinUser.DisplayPath"/>.</param>
    public readonly record struct Card(string Name, uint Vendor, uint Device, long Luid, bool Software);

    public static Factory CreateFactory()
    {
        ComBase.Check(CreateDXGIFactory1(Factory.Iid, out var pointer), "CreateDXGIFactory1");
        return ComObject.Own<Factory>(pointer);
    }

    /// <summary>IDXGIFactory1.</summary>
    public sealed class Factory : ComObject, IComType
    {
        public static Guid Iid { get; } = new("770aae78-f26f-4dba-a829-253c83d1b387");
        /// <summary>EnumAdapters1; null behind the last card.</summary>
        public Adapter? AdapterAt(uint index)
        {
            using var me = Hold(this);
            nint pointer = 0;
            var result = ((delegate* unmanaged<nint, uint, nint*, int>)me[12])(me.This, index, &pointer);
            if (result == NotFound) return null;
            ComBase.Check(result, "IDXGIFactory1::EnumAdapters1");
            return Own<Adapter>(pointer);
        }
    }

    /// <summary>IDXGIAdapter1.</summary>
    public sealed class Adapter : ComObject, IComType
    {
        public static Guid Iid { get; } = new("29038f61-3839-4626-91fd-086879011a05");
        /// <summary>EnumOutputs; null behind the last screen of this card.</summary>
        public Output? OutputAt(uint index)
        {
            using var me = Hold(this);
            nint pointer = 0;
            var result = ((delegate* unmanaged<nint, uint, nint*, int>)me[7])(me.This, index, &pointer);
            if (result == NotFound) return null;
            ComBase.Check(result, "IDXGIAdapter::EnumOutputs");
            return Own<Output>(pointer);
        }
        /// <summary>CheckInterfaceSupport(IDXGIDevice): the version of the display driver as "a.b.c.d", null when Windows does not say.</summary>
        public string? DriverVersion()
        {
            using var me = Hold(this);
            var device = Device.Iid;
            long version = 0;
            if (((delegate* unmanaged<nint, Guid*, long*, int>)me[9])(me.This, &device, &version) < 0) return null;
            return $"{(version >> 48) & 0xFFFF}.{(version >> 32) & 0xFFFF}.{(version >> 16) & 0xFFFF}.{version & 0xFFFF}";
        }
        /// <summary>GetDesc1.</summary>
        public Card Describe()
        {
            using var me = Hold(this);
            AdapterDescription d;
            ComBase.Check(((delegate* unmanaged<nint, AdapterDescription*, int>)me[10])(me.This, &d), "IDXGIAdapter1::GetDesc1");
            return new Card(new string(d.Description), d.VendorId, d.DeviceId, d.AdapterLuid, (d.Flags & 2) != 0);
        }
    }

    /// <summary>IDXGIOutput. What it shows is said by <see cref="Dxgi16.Output6"/>.</summary>
    public sealed class Output : ComObject, IComType { public static Guid Iid { get; } = new("ae02eedb-c735-4690-8d52-5a8dc20213aa"); }

    /// <summary>IDXGIDevice: a Direct3D device seen from DXGI.</summary>
    public sealed class Device : ComObject, IComType
    {
        public static Guid Iid { get; } = new("54ec77fa-1377-44e6-8c32-88fd5f44c84c");
        /// <summary>GetAdapter: the card the device lives on.</summary>
        public Adapter Adapter()
        {
            using var me = Hold(this);
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, nint*, int>)me[7])(me.This, &pointer), "IDXGIDevice::GetAdapter");
            using var plain = Own<PlainAdapter>(pointer);
            return plain.As<Adapter>() ?? throw new InvalidOperationException("This Windows has no IDXGIAdapter1.");
        }
    }
    private sealed class PlainAdapter : ComObject;

    [StructLayout(LayoutKind.Sequential)]
    private struct AdapterDescription
    {
        public fixed char Description[128];
        public uint VendorId, DeviceId, SubSysId, Revision;
        public nuint DedicatedVideoMemory, DedicatedSystemMemory, SharedSystemMemory;
        public long AdapterLuid;
        public uint Flags;
    }
    [DllImport("dxgi.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int CreateDXGIFactory1(in Guid iid, out nint factory);
}

/// <summary>dxgi1_6.h: how a screen shows colours.</summary>
internal static unsafe class Dxgi16
{
    /// <param name="DeviceName">As <see cref="MonitorInfo.DeviceName"/>.</param>
    /// <param name="Monitor">HMONITOR.</param>
    /// <param name="Rotation">1: none, 2: 90°, 3: 180°, 4: 270°.</param>
    /// <param name="Hdr">Windows drives the screen in HDR right now (DXGI_COLOR_SPACE_RGB_FULL_G2084_NONE_P2020).</param>
    /// <param name="MaxLuminance">Brightest value of the screen in nits; 0 when it does not say.</param>
    public readonly record struct Screen(string DeviceName, nint Monitor, int X, int Y, int Width, int Height, int Rotation, int BitsPerColor, bool Hdr, float MaxLuminance);

    /// <summary>IDXGIOutput6.</summary>
    public sealed class Output6 : ComObject, IComType
    {
        public static Guid Iid { get; } = new("068346e8-aaec-4b84-add7-137f513f77a1");
        /// <summary>GetDesc1.</summary>
        public Screen Describe()
        {
            using var me = Hold(this);
            OutputDescription d;
            ComBase.Check(((delegate* unmanaged<nint, OutputDescription*, int>)me[27])(me.This, &d), "IDXGIOutput6::GetDesc1");
            return new Screen(new string(d.DeviceName), d.Monitor, d.Left, d.Top, d.Right - d.Left, d.Bottom - d.Top, d.Rotation, (int)d.BitsPerColor, d.ColorSpace == 12, d.MaxLuminance);
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct OutputDescription
    {
        public fixed char DeviceName[32];
        public int Left, Top, Right, Bottom, AttachedToDesktop, Rotation;
        public nint Monitor;
        public uint BitsPerColor;
        public int ColorSpace;
        public fixed float Primaries[8];
        public float MinLuminance, MaxLuminance, MaxFullFrameLuminance;
    }
}
