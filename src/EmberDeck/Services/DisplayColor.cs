using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>One end of a display path as Windows names it for this moment (adapter and number). Valid only within one
/// read: never kept, never saved.</summary>
internal readonly record struct DisplayEnd(uint AdapterLow, int AdapterHigh, uint Id);

/// <summary>An active path: the desktop picture (source) that goes to a screen (target), and the screen's refresh rate.</summary>
internal sealed record DisplayPath(DisplayEnd Source, DisplayEnd Target, double Hertz);

/// <summary>The Windows calls behind <see cref="WindowsDisplayColor"/>, one by one, each with Windows' error code
/// (0 = done). Tests put a fake here; the real one is <see cref="DisplayConfig"/>.</summary>
internal interface IDisplayConfig
{
    /// <summary>The active paths; <see cref="Win32Code.InsufficientBuffer"/> when they changed while they were read.</summary>
    int Paths(out DisplayPath[] paths);
    /// <summary><c>\\.\DISPLAYn</c> of a source.</summary>
    int SourceName(DisplayEnd source, out string name);
    /// <summary>The monitor device path of a target: the same text as <see cref="MonitorInfo.Id"/>.</summary>
    int TargetName(DisplayEnd target, out string path);
    /// <summary>GET_ADVANCED_COLOR_INFO_2 (Windows 11 24H2 and newer): its bits and the colour mode on screen.</summary>
    int NewColor(DisplayEnd target, out uint bits, out uint mode);
    /// <summary>GET_ADVANCED_COLOR_INFO (older Windows): its bits.</summary>
    int OldColor(DisplayEnd target, out uint bits);
    /// <summary>SET_HDR_STATE, the partner of <see cref="NewColor"/>.</summary>
    int SetHdr(DisplayEnd target, bool on);
    /// <summary>SET_ADVANCED_COLOR_STATE, the partner of <see cref="OldColor"/>.</summary>
    int SetAdvancedColor(DisplayEnd target, bool on);
}

/// <summary>Windows' error codes that mean something here.</summary>
internal static class Win32Code
{
    public const int Success = 0, AccessDenied = 5, GeneralFailure = 31, NotSupported = 50, InvalidParameter = 87, InsufficientBuffer = 122, NotFound = 1168;
    /// <summary>Not from Windows: this build does not switch real screens (<see cref="WindowsDisplayColor"/>).</summary>
    public const int TestBuild = -1;
}

/// <summary>
/// HDR of the screens through Windows' display configuration. "Advanced colour" is more than HDR: since Windows 11 it is
/// also the wide colours of ordinary screens. Windows 11 24H2 tells the two apart (<see cref="IDisplayConfig.NewColor"/>);
/// only a Windows that does not know that call is asked the old way, and a screen is switched only the way it was read.
/// Every call reads the paths anew: Windows' numbers for them hold only for the moment.
/// </summary>
/// <param name="windows">The Windows calls.</param>
/// <param name="maySwitch">False in builds for tests: reading works, <see cref="Set"/> refuses.</param>
internal sealed class WindowsDisplayColor(IDisplayConfig windows, bool maySwitch) : IDisplayColor
{
    private const int PathTries = 5;
    // Bits both calls share, then those of the new and of the old one, and the colour mode "HDR".
    private const uint Supported = 1, NewPolicy = 8, NewHdrSupported = 16, NewHdrWanted = 32, OldEnabled = 2, OldWideEnforced = 4, OldForbidden = 8, HdrMode = 2;

    private enum Way { None, New, Old }

    /// <summary>The real screens of this PC.</summary>
    public static WindowsDisplayColor ForScreens(bool maySwitch) => new(new DisplayConfig(), maySwitch);

    public DisplayColors Read()
    {
        var error = Paths(out var paths);
        return error != Win32Code.Success ? new DisplayColors([], error) : new DisplayColors([.. paths.Select(path => Look(path, paths).Screen)]);
    }

    public int Set(string id, bool on)
    {
        var error = Paths(out var paths);
        if (error != Win32Code.Success) return error;
        foreach (var path in paths)
        {
            // Exactly this screen, never one of the same model: it would switch a screen nobody named.
            if (id.Length == 0 || !string.Equals(Name(path), id, StringComparison.OrdinalIgnoreCase)) continue;
            var (screen, way) = Look(path, paths);
            if (screen.State == HdrState.Unknown) return screen.Error;
            if (screen.State is HdrState.Unsupported or HdrState.Mirrored) return Win32Code.NotSupported;
            if (!maySwitch) return Win32Code.TestBuild;
            return way == Way.New ? windows.SetHdr(path.Target, on) : windows.SetAdvancedColor(path.Target, on);
        }
        return Win32Code.NotFound;
    }

    /// <summary>The active paths; read again when the screens changed in between.</summary>
    private int Paths(out DisplayPath[] paths)
    {
        var error = windows.Paths(out paths);
        for (var tries = 1; error == Win32Code.InsufficientBuffer && tries < PathTries; tries++) error = windows.Paths(out paths);
        return error;
    }

    /// <summary>The monitor's device path, or <c>\\.\DISPLAYn</c> when Windows names none (as MonitorService.Read).</summary>
    private string Name(DisplayPath path)
    {
        if (windows.TargetName(path.Target, out var name) == Win32Code.Success && name.Length > 0) return name;
        return windows.SourceName(path.Source, out var source) == Win32Code.Success ? source : "";
    }

    private (DisplayColor Screen, Way Way) Look(DisplayPath path, DisplayPath[] all)
    {
        var (state, reason, error, way) = all.Count(other => other.Source == path.Source) > 1 ? (HdrState.Mirrored, HdrReason.None, 0, Way.None) : Color(path.Target);
        return (new DisplayColor(Name(path), state, reason, path.Hertz, error), way);
    }

    private (HdrState State, HdrReason Reason, int Error, Way Way) Color(DisplayEnd target)
    {
        var error = windows.NewColor(target, out var bits, out var mode);
        if (error == Win32Code.Success) return With(New(bits, mode), Way.New);
        // Only a Windows that does not know the new call: any other error must not end in the less exact answer.
        if (error is not (Win32Code.InvalidParameter or Win32Code.NotSupported)) return (HdrState.Unknown, HdrReason.None, error, Way.None);
        error = windows.OldColor(target, out bits);
        if (error == Win32Code.Success) return With(Old(bits), Way.Old);
        return error == Win32Code.NotSupported ? (HdrState.Unsupported, HdrReason.None, 0, Way.None) : (HdrState.Unknown, HdrReason.None, error, Way.None);

        static (HdrState, HdrReason, int, Way) With((HdrState State, HdrReason Reason) color, Way way) => (color.State, color.Reason, 0, way);
    }

    private static (HdrState, HdrReason) New(uint bits, uint mode) =>
        mode == HdrMode ? (HdrState.On, HdrReason.None)
        : (bits & Supported) != 0 && (bits & NewPolicy) != 0 ? (HdrState.Blocked, HdrReason.Policy)
        : (bits & NewHdrSupported) == 0 ? (HdrState.Unsupported, HdrReason.None)
        : (bits & NewHdrWanted) != 0 ? (HdrState.Blocked, HdrReason.Windows)
        : (HdrState.Off, HdrReason.None);

    private static (HdrState, HdrReason) Old(uint bits) =>
        (bits & Supported) == 0 || (bits & OldWideEnforced) != 0 ? (HdrState.Unsupported, HdrReason.None)
        : (bits & OldEnabled) != 0 ? (HdrState.On, HdrReason.None)
        : (bits & OldForbidden) != 0 ? (HdrState.Blocked, HdrReason.Policy)
        : (HdrState.Off, HdrReason.None);
}

/// <summary>The real calls (user32.dll). They need no administrator rights.</summary>
internal sealed class DisplayConfig : IDisplayConfig
{
    private const uint OnlyActivePaths = 2;
    private const uint SourceNameType = 1, TargetNameType = 2, OldColorType = 9, SetOldColorType = 10, NewColorType = 15, SetHdrType = 16;

    public int Paths(out DisplayPath[] paths)
    {
        paths = [];
        var error = GetDisplayConfigBufferSizes(OnlyActivePaths, out var pathCount, out var modeCount);
        if (error != Win32Code.Success) return error;
        var read = new PathInfo[pathCount];
        var modes = new ModeInfo[modeCount];
        error = QueryDisplayConfig(OnlyActivePaths, ref pathCount, read, ref modeCount, modes, IntPtr.Zero);
        if (error != Win32Code.Success) return error;
        paths = [.. read.Take((int)pathCount).Select(p => new DisplayPath(
            new(p.SourceAdapterLow, p.SourceAdapterHigh, p.SourceId), new(p.TargetAdapterLow, p.TargetAdapterHigh, p.TargetId),
            p.RefreshDenominator == 0 ? 0 : (double)p.RefreshNumerator / p.RefreshDenominator))];
        return Win32Code.Success;
    }

    public int SourceName(DisplayEnd source, out string name)
    {
        var info = new SourceNameInfo { Header = Header(SourceNameType, source, Marshal.SizeOf<SourceNameInfo>()) };
        var error = DisplayConfigGetDeviceInfo(ref info);
        name = error == Win32Code.Success ? info.Name ?? "" : "";
        return error;
    }

    public int TargetName(DisplayEnd target, out string path)
    {
        var info = new TargetNameInfo { Header = Header(TargetNameType, target, Marshal.SizeOf<TargetNameInfo>()) };
        var error = DisplayConfigGetDeviceInfo(ref info);
        path = error == Win32Code.Success ? info.Path ?? "" : "";
        return error;
    }

    public int NewColor(DisplayEnd target, out uint bits, out uint mode)
    {
        var info = new NewColorInfo { Header = Header(NewColorType, target, Marshal.SizeOf<NewColorInfo>()) };
        var error = DisplayConfigGetDeviceInfo(ref info);
        (bits, mode) = error == Win32Code.Success ? (info.Bits, info.Mode) : (0, 0);
        return error;
    }

    public int OldColor(DisplayEnd target, out uint bits)
    {
        var info = new OldColorInfo { Header = Header(OldColorType, target, Marshal.SizeOf<OldColorInfo>()) };
        var error = DisplayConfigGetDeviceInfo(ref info);
        bits = error == Win32Code.Success ? info.Bits : 0;
        return error;
    }

    public int SetHdr(DisplayEnd target, bool on) => Switch(SetHdrType, target, on);
    public int SetAdvancedColor(DisplayEnd target, bool on) => Switch(SetOldColorType, target, on);

    private static int Switch(uint type, DisplayEnd target, bool on)
    {
        var info = new SwitchInfo { Header = Header(type, target, Marshal.SizeOf<SwitchInfo>()), On = on ? 1u : 0u };
        return DisplayConfigSetDeviceInfo(ref info);
    }

    private static InfoHeader Header(uint type, DisplayEnd end, int size) =>
        new() { Type = type, Size = (uint)size, AdapterLow = end.AdapterLow, AdapterHigh = end.AdapterHigh, Id = end.Id };

    // DISPLAYCONFIG_* of wingdi.h, flat; DisplayColorTests holds their sizes against the Windows SDK.
    [StructLayout(LayoutKind.Sequential)] internal struct InfoHeader { public uint Type, Size, AdapterLow; public int AdapterHigh; public uint Id; }
    [StructLayout(LayoutKind.Sequential)]
    internal struct PathInfo
    {
        public uint SourceAdapterLow; public int SourceAdapterHigh; public uint SourceId, SourceMode, SourceStatus;
        public uint TargetAdapterLow; public int TargetAdapterHigh; public uint TargetId, TargetMode, Technology, Rotation, Scaling;
        public uint RefreshNumerator, RefreshDenominator, ScanLines; public int Available; public uint TargetStatus, Flags;
    }
    /// <summary>Only its size counts here: Windows insists on the modes, nobody reads them.</summary>
    [StructLayout(LayoutKind.Sequential, Size = 64)] internal struct ModeInfo { public uint Type; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] internal struct SourceNameInfo { public InfoHeader Header; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string? Name; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    internal struct TargetNameInfo
    {
        public InfoHeader Header; public uint Flags, Technology; public ushort Manufacturer, Product; public uint Connector;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string? Name;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string? Path;
    }
    [StructLayout(LayoutKind.Sequential)] internal struct OldColorInfo { public InfoHeader Header; public uint Bits, Encoding, BitsPerChannel; }
    [StructLayout(LayoutKind.Sequential)] internal struct NewColorInfo { public InfoHeader Header; public uint Bits, Encoding, BitsPerChannel, Mode; }
    [StructLayout(LayoutKind.Sequential)] internal struct SwitchInfo { public InfoHeader Header; public uint On; }

    // They return the error code themselves (no GetLastError).
    [DllImport("user32.dll")] private static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
    [DllImport("user32.dll")] private static extern int QueryDisplayConfig(uint flags, ref uint pathCount, [In, Out] PathInfo[] paths, ref uint modeCount, [In, Out] ModeInfo[] modes, IntPtr topology);
    [DllImport("user32.dll")] private static extern int DisplayConfigGetDeviceInfo(ref SourceNameInfo info);
    [DllImport("user32.dll")] private static extern int DisplayConfigGetDeviceInfo(ref TargetNameInfo info);
    [DllImport("user32.dll")] private static extern int DisplayConfigGetDeviceInfo(ref OldColorInfo info);
    [DllImport("user32.dll")] private static extern int DisplayConfigGetDeviceInfo(ref NewColorInfo info);
    [DllImport("user32.dll")] private static extern int DisplayConfigSetDeviceInfo(ref SwitchInfo info);
}
