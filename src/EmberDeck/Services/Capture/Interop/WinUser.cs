using System.ComponentModel;
using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>winuser.h: what Windows knows about the connected screens and windows, and the few calls a window over a whole screen
/// needs.</summary>
internal static unsafe class WinUser
{
    /// <param name="DeviceName">As <see cref="MonitorInfo.DeviceName"/> (<c>\\.\DISPLAY1</c>).</param>
    /// <param name="Card">As <see cref="Dxgi.Card.Luid"/>.</param>
    public readonly record struct DisplayPath(string DeviceName, long Card, uint Target);

    /// <summary>QueryDisplayConfig and DisplayConfigGetDeviceInfo: the screens in use. Two mirrored ones have the same device
    /// name. Empty when Windows does not say (no screen, a remote session).</summary>
    public static IReadOnlyList<DisplayPath> DisplayPaths()
    {
        // The arrangement may change between the two calls.
        for (var attempt = 0; attempt < 3; attempt++)
        {
            if (GetDisplayConfigBufferSizes(2 /* QDC_ONLY_ACTIVE_PATHS */, out var pathCount, out var modeCount) != 0 || pathCount == 0) return [];
            var paths = new PathInfo[pathCount];
            var modes = new ModeInfo[Math.Max(1, modeCount)];
            var result = QueryDisplayConfig(2, ref pathCount, paths, ref modeCount, modes, 0);
            if (result == 122 /* ERROR_INSUFFICIENT_BUFFER */) continue;
            if (result != 0) return [];
            var found = new List<DisplayPath>();
            foreach (var path in paths.AsSpan(0, (int)Math.Min(pathCount, (uint)paths.Length)))
            {
                var name = new SourceName { Header = new() { Type = 1, Size = (uint)sizeof(SourceName), Adapter = path.SourceAdapter, Id = path.SourceId } };
                if (DisplayConfigGetDeviceInfo(&name.Header) == 0) found.Add(new DisplayPath(new string(name.Name), path.TargetAdapter.Value, path.TargetId));
            }
            return found;
        }
        return [];
    }

    /// <summary>DISPLAYCONFIG_SDR_WHITE_LEVEL: how bright normal white is on this screen, 1 = 80 nits. Null when Windows does
    /// not say.</summary>
    public static double? WhiteLevel(DisplayPath path)
    {
        var level = new WhiteLevelInfo { Header = new() { Type = 11, Size = (uint)sizeof(WhiteLevelInfo), Adapter = new Luid(path.Card), Id = path.Target } };
        return DisplayConfigGetDeviceInfo(&level.Header) == 0 && level.Level > 0 ? level.Level / 1000d : null;
    }

    /// <summary>MonitorFromWindow, GetMonitorInfo: the screen most of a window lies on, as <see cref="MonitorInfo.DeviceName"/>. Null when
    /// it lies on none or is gone; never the nearest one instead.</summary>
    public static string? ScreenOf(nint window)
    {
        var monitor = window == 0 ? 0 : MonitorFromWindow(window, 0 /* MONITOR_DEFAULTTONULL */);
        var info = new MonitorName { Size = (uint)sizeof(MonitorName) };
        return monitor != 0 && GetMonitorInfoW(monitor, &info) != 0 ? new string(info.Device) : null;
    }

    /// <summary>GetWindowThreadProcessId: the program a window belongs to; 0 when it is gone.</summary>
    public static int ProcessOf(nint window) => window != 0 && GetWindowThreadProcessId(window, out var process) != 0 ? (int)process : 0;

    /// <summary>EnumWindows, from front to back: the frames of the windows a person can see, as they are drawn (without the invisible edge for
    /// resizing). Without those of this program, without minimized and hidden ones, and without the desktop itself.</summary>
    public static IReadOnlyList<PixelRect> WindowFrames(int without)
    {
        var found = new List<PixelRect>();
        EnumWindows((window, _) =>
        {
            if (IsWindowVisible(window) == 0 || IsIconic(window) != 0 || ProcessOf(window) == without) return 1;
            // DWMWA_CLOAKED: on another virtual desktop, or an app that rests.
            int cloaked = 0;
            _ = DwmGetWindowAttribute(window, 14, &cloaked, sizeof(int));
            byte alpha; uint colour, how;
            var fades = GetLayeredWindowAttributes(window, &colour, &alpha, &how) != 0 && (how & 2 /* LWA_ALPHA */) != 0;
            if (!CanBeMeant(GetWindowLongPtrW(window, -20 /* GWL_EXSTYLE */), cloaked != 0, fades ? alpha : null)) return 1;
            var name = stackalloc char[32];
            var type = new string(name, 0, Math.Max(0, GetClassNameW(window, name, 32)));
            if (type is "Progman" or "WorkerW") return 1;
            Edges edges;
            if (DwmGetWindowAttribute(window, 9 /* DWMWA_EXTENDED_FRAME_BOUNDS */, &edges, sizeof(Edges)) != 0 && GetWindowRect(window, &edges) == 0) return 1;
            if (edges.Right > edges.Left && edges.Bottom > edges.Top) found.Add(new(edges.Left, edges.Top, edges.Right - edges.Left, edges.Bottom - edges.Top));
            return 1;
        }, 0);
        return found;
    }

    /// <summary>Whether somebody who clicks there can mean this window: never one that lets the mouse through (WS_EX_TRANSPARENT, the
    /// overlays of games and chats), one Windows hides, or one that is drawn with no strength at all.</summary>
    /// <param name="alpha">The strength of the whole window; null: it has none of its own.</param>
    internal static bool CanBeMeant(long style, bool cloaked, byte? alpha) => (style & 0x20) == 0 && !cloaked && alpha != 0;

    /// <summary>GetCursorPos: where the mouse is, in pixels of the desktop.</summary>
    public static (int X, int Y) Pointer() { Place at; return GetCursorPos(&at) != 0 ? (at.X, at.Y) : (int.MinValue, int.MinValue); }

    /// <summary>The window never takes the keyboard, has no place in the task switcher and is left out of captures.</summary>
    public static void KeepBeside(nint window)
    {
        _ = SetWindowLongPtrW(window, -20 /* GWL_EXSTYLE */, GetWindowLongPtrW(window, -20) | 0x08000000 /* WS_EX_NOACTIVATE */ | 0x80 /* WS_EX_TOOLWINDOW */);
        _ = SetWindowDisplayAffinity(window, 0x11 /* WDA_EXCLUDEFROMCAPTURE */);
    }

    /// <summary>SetWindowPos: exactly over this place, above every other window, without activating it.</summary>
    public static void Cover(nint window, PixelRect at) => _ = SetWindowPos(window, -1 /* HWND_TOPMOST */, at.X, at.Y, at.Width, at.Height, 0x0010 /* SWP_NOACTIVATE */);

    /// <summary>RegisterHotKey: this key comes to the window (WM_HOTKEY) until it is given back, whichever program has the keyboard. On the
    /// window's thread. Another program may hold it already; then nothing comes.</summary>
    public static IDisposable HoldKey(nint window, uint key) => new HeldKey(window, key);
    private sealed class HeldKey : IDisposable
    {
        private readonly nint _window;
        private readonly bool _held;
        public HeldKey(nint window, uint key) { _window = window; _held = RegisterHotKey(window, 1, 0x4000 /* MOD_NOREPEAT */, key) != 0; }
        public void Dispose() { if (_held) _ = UnregisterHotKey(_window, 1); }
    }

    /// <summary>GetDC(NULL), ReleaseDC: the whole desktop as something to copy from.</summary>
    internal static void WithScreen(Action<nint> use)
    {
        var screen = GetDC(0);
        if (screen == 0) throw new Win32Exception(); // no desktop to see
        try { use(screen); }
        finally { _ = ReleaseDC(0, screen); }
    }

    /// <summary>LUID, which is aligned to 4 bytes.</summary>
    [StructLayout(LayoutKind.Sequential)] private readonly struct Luid(long value) { private readonly uint _low = (uint)value; private readonly int _high = (int)(value >> 32); public long Value => (long)_high << 32 | _low; }
    /// <summary>DISPLAYCONFIG_PATH_INFO, 72 bytes.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct PathInfo
    {
        public Luid SourceAdapter; public uint SourceId, SourceMode, SourceStatus;
        public Luid TargetAdapter; public uint TargetId, TargetMode, Technology, Rotation, Scaling, RateNumerator, RateDenominator, ScanLines; public int Available; public uint TargetStatus;
        public uint Flags;
    }
    /// <summary>DISPLAYCONFIG_MODE_INFO, 64 bytes; nothing in it is needed.</summary>
    [StructLayout(LayoutKind.Sequential)] private struct ModeInfo { public fixed ulong Content[8]; }
    [StructLayout(LayoutKind.Sequential)] private struct InfoHeader { public uint Type, Size; public Luid Adapter; public uint Id; }
    [StructLayout(LayoutKind.Sequential)] private struct SourceName { public InfoHeader Header; public fixed char Name[32]; }
    [StructLayout(LayoutKind.Sequential)] private struct WhiteLevelInfo { public InfoHeader Header; public uint Level; }

    /// <summary>MONITORINFOEXW.</summary>
    [StructLayout(LayoutKind.Sequential)] private struct MonitorName { public uint Size; public fixed int Areas[8]; public uint Flags; public fixed char Device[32]; }

    private delegate int EachWindow(nint window, nint state);
    [StructLayout(LayoutKind.Sequential)] private struct Edges { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] private struct Place { public int X, Y; }
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int EnumWindows(EachWindow each, nint state);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int IsWindowVisible(nint window);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int IsIconic(nint window);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int GetLayeredWindowAttributes(nint window, uint* colour, byte* alpha, uint* how);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int GetWindowRect(nint window, Edges* edges);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int GetClassNameW(nint window, char* name, int length);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int GetCursorPos(Place* at);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint GetWindowLongPtrW(nint window, int what);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint SetWindowLongPtrW(nint window, int what, nint value);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int SetWindowDisplayAffinity(nint window, uint affinity);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int SetWindowPos(nint window, nint after, int x, int y, int width, int height, uint how);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int RegisterHotKey(nint window, int id, uint modifiers, uint key);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int UnregisterHotKey(nint window, int id);
    [DllImport("dwmapi.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int DwmGetWindowAttribute(nint window, int what, void* value, int size);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint MonitorFromWindow(nint window, uint otherwise);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern uint GetWindowThreadProcessId(nint window, out uint process);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int GetMonitorInfoW(nint monitor, MonitorName* info);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int QueryDisplayConfig(uint flags, ref uint pathCount, [Out] PathInfo[] paths, ref uint modeCount, [Out] ModeInfo[] modes, nint topology);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int DisplayConfigGetDeviceInfo(InfoHeader* request);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint GetDC(nint window);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int ReleaseDC(nint window, nint context);
}

/// <summary>wingdi.h: the old way to a picture, for Windows 10 and as the second way on SDR screens.</summary>
internal static unsafe class WinGdi
{
    /// <summary>A picture in memory that GDI can draw into: 4 bytes per pixel, rows from top to bottom.</summary>
    public sealed class Bitmap : IDisposable
    {
        private readonly object _gate = new();
        private nint _context, _bitmap, _before;
        private void* _bits;
        public int Width { get; }
        public int Height { get; }

        /// <summary>CreateCompatibleDC, CreateDIBSection, SelectObject.</summary>
        public Bitmap(int width, int height)
        {
            ArgumentOutOfRangeException.ThrowIfNegativeOrZero(width);
            ArgumentOutOfRangeException.ThrowIfNegativeOrZero(height);
            _ = checked(width * height * 4);
            Width = width; Height = height;
            var info = new BitmapInfo { Size = 40, Width = width, Height = -height, Planes = 1, Bits = 32 };
            _context = CreateCompatibleDC(0);
            void* bits = null;
            if (_context != 0) _bitmap = CreateDIBSection(_context, &info, 0, &bits, 0, 0);
            if (_bitmap == 0 || bits == null) { Dispose(); throw new OutOfMemoryException("No memory for a picture of this size."); }
            _bits = bits;
            _before = SelectObject(_context, _bitmap);
        }

        /// <summary>BitBlt with CAPTUREBLT from the desktop; x and y in physical pixels as in <see cref="MonitorInfo"/>. The
        /// thread has to be aware of every screen's scaling, as EmberDeck is.</summary>
        public void CopyScreen(int x, int y) => WinUser.WithScreen(screen => Copy(screen, x, y, 0x40CC0020));
        /// <summary>BitBlt from another picture.</summary>
        public void Copy(Bitmap from, int x, int y) { lock (from._gate) Copy(from._context, x, y, 0x00CC0020); }
        private void Copy(nint from, int x, int y, uint how)
        {
            lock (_gate)
            {
                ObjectDisposedException.ThrowIf(_bits == null || from == 0, this);
                if (!BitBlt(_context, 0, 0, Width, Height, from, x, y, how)) throw new Win32Exception(); // locked, a question of Windows on its own desktop
            }
        }

        /// <summary>Blue, green, red, 255. GDI leaves the fourth byte to chance.</summary>
        public byte[] ToArray()
        {
            lock (_gate)
            {
                ObjectDisposedException.ThrowIf(_bits == null, this);
                _ = GdiFlush();
                var all = new byte[Width * Height * 4];
                fixed (byte* to = all)
                {
                    uint* target = (uint*)to, source = (uint*)_bits;
                    for (var i = 0; i < Width * Height; i++) target[i] = source[i] | 0xFF000000;
                }
                return all;
            }
        }
        /// <summary>Puts a picture in, in the same order of bytes.</summary>
        public void Fill(ReadOnlySpan<byte> pixels)
        {
            if (pixels.Length != Width * Height * 4) throw new ArgumentException("The pixels do not match the size.", nameof(pixels));
            lock (_gate)
            {
                ObjectDisposedException.ThrowIf(_bits == null, this);
                _ = GdiFlush();
                pixels.CopyTo(new Span<byte>(_bits, pixels.Length));
            }
        }
        public void Dispose()
        {
            lock (_gate)
            {
                _bits = null;
                if (_before != 0) _ = SelectObject(_context, _before);
                if (_bitmap != 0) _ = DeleteObject(_bitmap);
                if (_context != 0) _ = DeleteDC(_context);
                _before = _bitmap = _context = 0;
            }
        }
    }

    /// <summary>BITMAPINFOHEADER.</summary>
    [StructLayout(LayoutKind.Sequential)] private struct BitmapInfo { public uint Size; public int Width, Height; public ushort Planes, Bits; public uint Compression, ImageSize; public int PixelsX, PixelsY; public uint Colours, Important; }
    [DllImport("gdi32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint CreateCompatibleDC(nint like);
    [DllImport("gdi32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint CreateDIBSection(nint context, BitmapInfo* info, uint usage, void** bits, nint section, uint offset);
    [DllImport("gdi32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint SelectObject(nint context, nint item);
    [DllImport("gdi32.dll", ExactSpelling = true, SetLastError = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool BitBlt(nint to, int x, int y, int width, int height, nint from, int fromX, int fromY, uint how);
    [DllImport("gdi32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int GdiFlush();
    [DllImport("gdi32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int DeleteObject(nint item);
    [DllImport("gdi32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int DeleteDC(nint context);
}
