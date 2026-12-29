using EmberDeck.Agents;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Report;

namespace EmberDeck;

// Photos and files from phones and tablets: what receives them (RemoteUploads), where they go (RemoteUploadFolder) and what
// arrived (RemoteReceived). A device needs the right "Dateien an den PC senden" (RemoteFilesRight). The card that shows them:
// MainWindow.Phone.cs.
public partial class MainWindow
{
    private readonly RemoteReceived _remoteReceived = new();
    private RemoteUploadFolder _remoteFolder = null!;
    private RemoteUploads _remoteUploads = null!;

    /// <summary>Built before the server that hands the pieces over. Touches no drive.</summary>
    private void InitRemoteFiles()
    {
        // The chosen adb folder and the projects of the AI agents: things start there, too. Both agents lock their own state.
        var sources = new RemoteFolderSources(AppPaths.Root, AppContext.BaseDirectory, more: () => [_remote.Config.Adb?.Folder ?? ""], projects: () =>
            [.. RemoteFolderSources.Projects(_codex.Snapshot()), .. RemoteFolderSources.Projects(_claude.Snapshot())]);
        _remoteFolder = new(Path.Combine(AppPaths.Root, RemoteUploadFolder.FileName), RemoteFilesStandard, sources.Read);
        _remoteUploads = new(_remoteFolder, _remoteDevices.Find) { Saved = (path, id) => _remoteReceived.AddAsync(path, id).Forget("remote-file") };
    }

    /// <summary>Downloads\EmberDeck. A copy a program drives (tests, showcase) has its own beside its data folder, so it never
    /// touches or shows what the person received.</summary>
    internal static string RemoteFilesStandard() =>
        AgentStart.DrivenCopy ? Path.TrimEndingDirectorySeparator(AppPaths.Root) + "-files" : Path.Combine(ReportFiles.Folder(), "EmberDeck");

    /// <summary>The window runs: what an EmberDeck that was cut off left unfinished goes, and from now on a device that is
    /// removed or loses the right loses its uploads at once.</summary>
    private void StartRemoteFiles()
    {
        _remoteDevices.RightsChanged += () => _remoteUploads.CheckRightsAsync().Forget("remote-file");
        Task.Run(_remoteUploads.CleanLeftovers).Forget("remote-file");
    }
}
