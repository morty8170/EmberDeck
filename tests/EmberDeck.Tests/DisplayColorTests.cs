using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>What Windows' display calls mean for HDR: the call of Windows 11 24H2 and the older one, every bit that
/// counts, every error code, mirrored and unnamed screens. Windows is a fake in memory; no real screen is asked.</summary>
public sealed class DisplayColorTests
{
    // GET_ADVANCED_COLOR_INFO_2
    private const uint Supported = 1, Active = 2, Policy = 8, HdrSupported = 16, HdrWanted = 32, WideSupported = 64, WideWanted = 128;
    private const uint Sdr = 0, Wide = 1, Hdr = 2;
    // GET_ADVANCED_COLOR_INFO
    private const uint OldSupported = 1, OldEnabled = 2, OldWideEnforced = 4, OldForbidden = 8;

    private const string One = @"\\?\DISPLAY#DEMO001#1&1&0&UID1#{class}", Two = @"\\?\DISPLAY#DEMO002#1&1&0&UID2#{class}";

    private sealed class FakeScreen
    {
        public string Path = One, Source = @"\\.\DISPLAY1";
        public uint SourceId = 1, TargetId = 101;
        public double Hertz = 60;
        public uint NewBits = Supported | HdrSupported, Mode = Sdr, OldBits = OldSupported;
        public int NameError, NewError, OldError, SetError;
    }

    private sealed class FakeWindows : IDisplayConfig
    {
        public List<FakeScreen> Screens { get; } = [];
        public List<string> Sent { get; } = [];
        public int PathError, ChangedWhileReading, PathReads;
        public int Paths(out DisplayPath[] paths)
        {
            PathReads++;
            paths = [];
            if (ChangedWhileReading > 0) { ChangedWhileReading--; return Win32Code.InsufficientBuffer; }
            if (PathError != 0) return PathError;
            paths = [.. Screens.Select(s => new DisplayPath(new(7, 0, s.SourceId), new(7, 0, s.TargetId), s.Hertz))];
            return 0;
        }
        private FakeScreen At(DisplayEnd target) => Screens.Single(s => s.TargetId == target.Id);
        public int SourceName(DisplayEnd source, out string name) { name = Screens.First(s => s.SourceId == source.Id).Source; return 0; }
        public int TargetName(DisplayEnd target, out string path) { var s = At(target); path = s.NameError == 0 ? s.Path : ""; return s.NameError; }
        public int NewColor(DisplayEnd target, out uint bits, out uint mode) { var s = At(target); (bits, mode) = s.NewError == 0 ? (s.NewBits, s.Mode) : (0, 0); return s.NewError; }
        public int OldColor(DisplayEnd target, out uint bits) { var s = At(target); bits = s.OldError == 0 ? s.OldBits : 0; return s.OldError; }
        public int SetHdr(DisplayEnd target, bool on) { Sent.Add($"new {At(target).Path} {on}"); return At(target).SetError; }
        public int SetAdvancedColor(DisplayEnd target, bool on) { Sent.Add($"old {At(target).Path} {on}"); return At(target).SetError; }
    }

    private static (WindowsDisplayColor Color, FakeWindows Windows) With(params FakeScreen[] screens)
    {
        var windows = new FakeWindows();
        windows.Screens.AddRange(screens);
        return (new WindowsDisplayColor(windows, maySwitch: true), windows);
    }

    private static DisplayColor Only(params FakeScreen[] screens) => Assert.Single(With(screens).Color.Read().Screens);

    [Theory]
    [InlineData(Supported | HdrSupported | WideSupported, Sdr, HdrState.Off, HdrReason.None)]
    [InlineData(Supported | HdrSupported | HdrWanted | Active, Hdr, HdrState.On, HdrReason.None)]
    [InlineData(0u, Sdr, HdrState.Unsupported, HdrReason.None)]
    // Wide colours on an ordinary screen are not HDR, and a wide mode on an HDR screen is HDR off.
    [InlineData(Supported | WideSupported | WideWanted | Active, Wide, HdrState.Unsupported, HdrReason.None)]
    [InlineData(Supported | HdrSupported | WideSupported | WideWanted | Active, Wide, HdrState.Off, HdrReason.None)]
    // A policy: blocked, unless HDR is on the screen all the same.
    [InlineData(Supported | HdrSupported | Policy, Sdr, HdrState.Blocked, HdrReason.Policy)]
    [InlineData(Supported | Policy, Sdr, HdrState.Blocked, HdrReason.Policy)]
    [InlineData(Supported | HdrSupported | HdrWanted | Active | Policy, Hdr, HdrState.On, HdrReason.None)]
    // Switched on, but not shown (on battery): Windows holds it back.
    [InlineData(Supported | HdrSupported | HdrWanted, Sdr, HdrState.Blocked, HdrReason.Windows)]
    public void TheNewCallTellsHdrFromWideColours(uint bits, uint mode, HdrState state, HdrReason reason)
    {
        var screen = Only(new FakeScreen { NewBits = bits, Mode = mode });
        Assert.Equal((state, reason), (screen.State, screen.Reason));
    }

    [Theory]
    [InlineData(OldSupported, HdrState.Off, HdrReason.None)]
    [InlineData(OldSupported | OldEnabled, HdrState.On, HdrReason.None)]
    [InlineData(0u, HdrState.Unsupported, HdrReason.None)]
    [InlineData(OldSupported | OldEnabled | OldWideEnforced, HdrState.Unsupported, HdrReason.None)]
    [InlineData(OldSupported | OldForbidden, HdrState.Blocked, HdrReason.Policy)]
    public void AnOlderWindowsIsAskedTheOldWay(uint bits, HdrState state, HdrReason reason)
    {
        foreach (var refusal in new[] { Win32Code.InvalidParameter, Win32Code.NotSupported })
        {
            var screen = Only(new FakeScreen { NewError = refusal, OldBits = bits });
            Assert.Equal((state, reason), (screen.State, screen.Reason));
        }
    }

    [Theory]
    [InlineData(Win32Code.AccessDenied)]
    [InlineData(Win32Code.GeneralFailure)]
    [InlineData(1234)]
    public void AnErrorOfTheNewCallIsUnknownAndNeverOff(int error)
    {
        // The old call would answer here, but it cannot tell HDR from wide colours: it is only for a Windows without the new one.
        var screen = Only(new FakeScreen { NewError = error, OldBits = OldSupported | OldEnabled });
        Assert.Equal((HdrState.Unknown, error), (screen.State, screen.Error));
    }

    [Theory]
    [InlineData(Win32Code.NotSupported, HdrState.Unsupported)] // no driver that knows colours
    [InlineData(Win32Code.AccessDenied, HdrState.Unknown)]
    [InlineData(Win32Code.InvalidParameter, HdrState.Unknown)]
    public void AnErrorOfBothCallsIsNamed(int error, HdrState state) =>
        Assert.Equal(state, Only(new FakeScreen { NewError = Win32Code.InvalidParameter, OldError = error }).State);

    [Fact]
    public void ScreensThatShowTheSamePictureAreMirrored()
    {
        var (color, windows) = With(new FakeScreen(), new FakeScreen { Path = Two, TargetId = 102 }, new FakeScreen { Path = "third", SourceId = 2, TargetId = 103 });
        Assert.Equal([(One, HdrState.Mirrored), (Two, HdrState.Mirrored), ("third", HdrState.Off)], color.Read().Screens.Select(s => (s.Id, s.State)));
        Assert.Equal(Win32Code.NotSupported, color.Set(One, true));
        Assert.Empty(windows.Sent);
    }

    [Fact]
    public void AScreenWithoutANameGoesByItsPlace()
    {
        // The same way out as MonitorService.Read, so both still name the same screen.
        Assert.Equal(@"\\.\DISPLAY1", Only(new FakeScreen { NameError = Win32Code.GeneralFailure }).Id);
        Assert.Equal(@"\\.\DISPLAY1", Only(new FakeScreen { Path = "" }).Id);
    }

    [Fact]
    public void ScreensThatChangeWhileBeingReadAreReadAgainAFewTimes()
    {
        var (color, windows) = With(new FakeScreen());
        windows.ChangedWhileReading = 3;
        Assert.Single(color.Read().Screens);
        windows.ChangedWhileReading = int.MaxValue; windows.PathReads = 0;
        var never = color.Read();
        Assert.Empty(never.Screens);
        Assert.Equal(Win32Code.InsufficientBuffer, never.Error);
        Assert.InRange(windows.PathReads, 2, 6);
    }

    [Fact]
    public void WithoutPathsTheErrorIsPassedOn()
    {
        var (color, windows) = With(new FakeScreen());
        windows.PathError = Win32Code.AccessDenied;
        Assert.Equal(Win32Code.AccessDenied, color.Read().Error);
        Assert.Equal(Win32Code.AccessDenied, color.Set(One, true));
        Assert.Empty(windows.Sent);
    }

    [Fact]
    public void ExactlyTheNamedScreenIsSwitchedTheWayItWasRead()
    {
        var (color, windows) = With(new FakeScreen(), new FakeScreen { Path = Two, SourceId = 2, TargetId = 102, NewError = Win32Code.InvalidParameter });
        Assert.Equal(0, color.Set(One.ToLowerInvariant(), true));
        Assert.Equal(0, color.Set(Two, false));
        Assert.Equal([$"new {One} True", $"old {Two} False"], windows.Sent);
    }

    [Fact]
    public void AnotherScreenOfTheSameModelIsNeverSwitchedInstead()
    {
        var (color, windows) = With(new FakeScreen());
        Assert.Equal(Win32Code.NotFound, color.Set(One.Replace("UID1", "UID9"), true));
        Assert.Equal(Win32Code.NotFound, color.Set("", true));
        Assert.Empty(windows.Sent);
    }

    [Fact]
    public void AScreenWithoutHdrIsNotSwitched()
    {
        // The old switch on a screen that only has wide colours would change those.
        var (color, windows) = With(new FakeScreen { NewError = Win32Code.InvalidParameter, OldBits = OldSupported | OldWideEnforced },
            new FakeScreen { Path = Two, SourceId = 2, TargetId = 102, NewBits = Supported | WideSupported });
        Assert.Equal(Win32Code.NotSupported, color.Set(One, true));
        Assert.Equal(Win32Code.NotSupported, color.Set(Two, true));
        Assert.Empty(windows.Sent);
    }

    [Fact]
    public void AScreenThatCannotBeReadIsNotSwitched()
    {
        var (color, windows) = With(new FakeScreen { NewError = Win32Code.AccessDenied });
        Assert.Equal(Win32Code.AccessDenied, color.Set(One, true));
        Assert.Empty(windows.Sent);
    }

    [Fact]
    public void WindowsRefusalComesBackAsItIs()
    {
        var (color, _) = With(new FakeScreen { SetError = Win32Code.GeneralFailure });
        Assert.Equal(Win32Code.GeneralFailure, color.Set(One, true));
    }

    [Fact]
    public void ABuildForTestsReadsButNeverSwitches()
    {
        var windows = new FakeWindows { Screens = { new FakeScreen() } };
        var color = new WindowsDisplayColor(windows, maySwitch: false);
        Assert.Equal(HdrState.Off, Assert.Single(color.Read().Screens).State);
        Assert.Equal(Win32Code.TestBuild, color.Set(One, true));
        Assert.Empty(windows.Sent);
    }

    [Fact]
    public void TheStructuresHaveTheSizesOfTheWindowsSdk()
    {
        // Windows refuses a request whose size field is wrong (wingdi.h, SDK 10.0.26100).
        Assert.Equal((20, 72, 64), (Size<DisplayConfig.InfoHeader>(), Size<DisplayConfig.PathInfo>(), Size<DisplayConfig.ModeInfo>()));
        Assert.Equal((84, 420), (Size<DisplayConfig.SourceNameInfo>(), Size<DisplayConfig.TargetNameInfo>()));
        Assert.Equal((32, 36, 24), (Size<DisplayConfig.OldColorInfo>(), Size<DisplayConfig.NewColorInfo>(), Size<DisplayConfig.SwitchInfo>()));
        static int Size<T>() => System.Runtime.InteropServices.Marshal.SizeOf<T>();
    }

    [Fact]
    public void TheRefreshRateComesAlong() => Assert.Equal(143.9, Only(new FakeScreen { Hertz = 143.9 }).Hertz);
}
