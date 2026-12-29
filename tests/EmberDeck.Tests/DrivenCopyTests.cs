using EmberDeck.Agents;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Report;

namespace EmberDeck.Tests;

/// <summary>Only a copy a program drives (tests, showcase) keeps away from the person's folders. Everybody else finds captures
/// and received files where Windows keeps such things, also in a copy with its own data folder that a person tries out. Nothing
/// here writes a file.</summary>
[Collection("AppPaths")]
public sealed class DrivenCopyTests : IDisposable
{
    private readonly string _base = Directory.CreateTempSubdirectory("emberdeck-driven-").FullName;
    public void Dispose() { TestDataFolder.Isolate(); Directory.Delete(_base, true); }

    private void Start(params string[] args) { AppPaths.Configure(args, _base); AgentStart.Configure(args); }
    private string DataDir => "--data-dir=" + Path.Combine(_base, "own");

    [Fact]
    public void A_copy_a_program_drives_keeps_away_from_the_persons_folders()
    {
        Start(DataDir, "--inspect-ui=9222");
        var files = new CaptureFiles();
        foreach (var kind in Enum.GetValues<CaptureKind>()) Assert.Equal(Path.Combine(AppPaths.Root, "captures", "files"), files.Folder(kind, null));
        Assert.Equal(AppPaths.Root + "-files", MainWindow.RemoteFilesStandard());
    }

    [Fact]
    public void The_test_run_itself_is_such_a_copy()
    {
        TestDataFolder.Isolate();
        Assert.StartsWith(AppPaths.Root, new CaptureFiles().Folder(CaptureKind.Shot, null), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Somebody_who_uses_it_finds_everything_where_windows_keeps_it(bool ownData)
    {
        Start(ownData ? [DataDir] : []);
        var files = new CaptureFiles();
        Assert.Equal(Path.Combine(ShlObj.KnownFolder(ShlObj.Pictures)!, "EmberDeck"), files.Folder(CaptureKind.Shot, null));
        Assert.Equal(Path.Combine(ShlObj.KnownFolder(ShlObj.Pictures)!, "EmberDeck"), files.Folder(CaptureKind.Area, null));
        Assert.Equal(Path.Combine(ShlObj.KnownFolder(ShlObj.Videos)!, "EmberDeck"), files.Folder(CaptureKind.Clip, null));
        Assert.Equal((Loc.T("Bilder › EmberDeck", "Pictures › EmberDeck"), "Videos › EmberDeck"), (files.Describe(CaptureKind.Shot, null).Label, files.Describe(CaptureKind.Clip, null).Label));
        Assert.Equal(Path.Combine(ReportFiles.Folder(), "EmberDeck"), MainWindow.RemoteFilesStandard());
    }

    /// <summary>What the first test version did: its folder lay below AppData, where nothing may be received, so every file of the
    /// phone was refused. Asked with the real rules, for a folder of another name beside the real one; looking makes none.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void The_folder_for_received_files_takes_files(bool ownData)
    {
        Start(ownData ? [DataDir] : []);
        var beside = Path.Combine(Path.GetDirectoryName(MainWindow.RemoteFilesStandard())!, "EmberDeck " + Guid.NewGuid().ToString("N"));
        var data = Path.Combine(_base, "own");
        var folder = new RemoteUploadFolder(Path.Combine(data, RemoteUploadFolder.FileName), () => beside, new RemoteFolderSources(data, AppContext.BaseDirectory).Read);
        Assert.Equal(RemoteFolderState.Fine, folder.Now());
        Assert.False(Directory.Exists(beside));
    }

    /// <summary>Its captures stay on the drive it came on; the settings do not claim Windows' pictures.</summary>
    [Fact]
    public void A_portable_copy_keeps_its_captures_and_says_so()
    {
        File.WriteAllText(Path.Combine(_base, AppPaths.PortableMarker), "");
        Start();
        var files = new CaptureFiles();
        foreach (var kind in new[] { CaptureKind.Shot, CaptureKind.Clip })
        {
            Assert.Equal(Path.Combine(_base, "data", "captures", "files"), files.Folder(kind, null));
            Assert.Equal(("data › captures › files", true), (files.Describe(kind, null).Label, files.Describe(kind, null).Ok));
        }
        Assert.Equal(Path.Combine(ReportFiles.Folder(), "EmberDeck"), MainWindow.RemoteFilesStandard());
    }
}
