using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck;

// The card "Vom Handy" (0.36): the notifications of phones and the files that came from them. The notifications live in the
// memory of this process alone (PhoneInbox) and come from the EmberDeck app on Android (RemoteNotices); the files are what
// RemoteUploads saved (MainWindow.RemoteFiles.cs). Both go to the PC's own interface as the state keys "phone" and "files"
// (PhoneState) and nowhere else.
public partial class MainWindow
{
    private PhoneInbox _phoneInbox = null!;
    private RemoteNotices _phoneNotices = null!;
    private RemoteFilesView _filesView = null!;
    private RemoteReceivedPictures _filePictures = null!;
    /// <summary>Counts the pushes of the notifications (PollCarry).</summary>
    private long _phoneVersion;
    /// <summary><see cref="PhonesOn"/> when it was looked at last.</summary>
    private bool _phonesWereOn;

    /// <summary>Built before the server that hands the notifications over (constructor).</summary>
    private void InitPhone()
    {
        _phoneInbox = new(_sessionLock);
        _phoneInbox.Changed += PushPhone;
        _phoneNotices = new(_remoteDevices, _phoneInbox, device => device.PhoneNotices && PhonesOn);
        // The list is written already when this is told: what the phone sends from now on hears "off".
        _remoteDevices.RightsChanged += _phoneNotices.Sync;
        _filesView = new(_remoteUploads, _remoteReceived, _remoteFolder, () => PhoneWay(device => device.Files));
        _filesView.Changed += PushFiles;
        _filePictures = new(_remoteReceived);
    }

    /// <summary>Phones and tablets may connect: the usage includes them and the switch is on.</summary>
    private bool PhonesOn
    {
        get
        {
            var config = _remote.Config;
            return UsageMode.ServerWanted(config.Usage, config.Enabled);
        }
    }

    /// <summary>Whether a phone or tablet may send this at all (<see cref="PhoneState.Way"/>).</summary>
    private string PhoneWay(Func<RemoteDevice, bool> may) => PhoneState.Way(PhonesOn, _remoteDevices, may);

    /// <summary>Something about "Handy &amp; Tablet" changed (UI thread): a phone was paired, the switch turned.</summary>
    private void PhonesChanged()
    {
        // Switched off: no phone could take its notifications back any more, so they go. Switched on again, it sends them anew.
        if (_phonesWereOn != PhonesOn)
        {
            _phonesWereOn = !_phonesWereOn;
            _phoneNotices.Sync();
        }
        PushPhone();
        PushFiles();
    }

    private JsonObject PhoneNow() => PhoneState.Of(_phoneInbox, PhoneState.NoticesWay(PhonesOn, _remoteDevices));

    /// <summary>The notifications as they may be shown now go to the interface. Any thread.</summary>
    private void PushPhone() => Dispatcher.BeginInvoke(() =>
    {
        if (_closed) return;
        _phoneVersion++;
        Patch(new JsonObject { [PhoneState.Notices] = PhoneNow() });
    });

    /// <summary>The same for the files; nothing while no card shows them. Any thread.</summary>
    private void PushFiles() => Dispatcher.BeginInvoke(() =>
    {
        if (!_closed && _filesView.Now() is { } files) Patch(new JsonObject { [PhoneState.Files] = files });
    });

    /// <summary>"phone.folder": where received files go, as the card's settings show it. "choose" asks for a folder in Windows' own
    /// dialog, "standard" goes back to EmberDeck's, "open" shows it in Explorer. Nothing in it is ever opened from here.</summary>
    private async Task<object?> PhoneFolder(JsonNode args)
    {
        RemoteFolderState? refused = null;
        switch (Arg.OptStr(args, "action"))
        {
            case null: break;
            case "choose":
                var dialog = new Microsoft.Win32.OpenFolderDialog { Title = Loc.T("Ordner für Dateien vom Handy wählen", "Choose a folder for files from the phone") };
                if (dialog.ShowDialog(this) != true) break;
                // Asks the drive and reads the saved profiles.
                refused = await Task.Run(() => _remoteFolder.Choose(dialog.FolderName));
                _filesView.FolderChanged();
                break;
            case "standard":
                await Task.Run(() => _remoteFolder.Choose(null));
                _filesView.FolderChanged();
                break;
            case "open":
                // Made if it is EmberDeck's own; one that takes nothing is not opened, the settings say why.
                if (await Task.Run(() => _remoteFolder.Open(out _)) is { } folder) LauncherService.ShowFolder(folder.Path);
                break;
            default: throw Arg.Invalid("action");
        }
        return await Task.Run(() => PhoneState.Folder(_remoteFolder, refused));
    }

    /// <summary>The regular update's part. The notifications are built again after a change, and every 30 s in case Windows locked
    /// without saying so; the files stay as they were pushed.</summary>
    private void CollectPhone(Action<string, string, long, bool, Func<JsonNode?>> part, List<string> carried)
    {
        part(PhoneState.Notices, "phone", _phoneVersion, false, PhoneNow);
        // A card that went away without a word (the page was loaded anew): its lease has run out.
        if (!_demand.Active("files")) _filesView.Want(false);
        carried.Add(PhoneState.Files);
    }
}
