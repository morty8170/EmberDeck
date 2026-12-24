namespace EmberDeck.Services.Remote;

// The one thing about updates a phone or tablet may do: confirm the update it was shown (RemoteUpdateOffer). Looking for
// updates, their mode, the notes and the release page stay on the PC.
public sealed partial class RemoteCommandTable
{
    /// <summary>The start under way and its version (UI thread, like every command): another tap or another device waits for the
    /// same one and learns the same about it.</summary>
    private (string Version, Task Run)? _updateStart;

    /// <summary>"update.install" with "PC-Aktionen": starts exactly the update this PC offers right now, the way the PC does it
    /// (MainWindow.InstallUpdateAsync: signature and checksum are checked again, and once more for a game right before the
    /// start). The device names the version its card showed and nothing else; any other one is refused. While Windows is
    /// locked an update for this user installs as it does by itself; one for all users needs someone to answer Windows, so not
    /// then. When the installer runs the server stops: the device usually gets the bye "update" instead of an answer.</summary>
    private async Task<JsonNode?> InstallUpdate(Call c)
    {
        if (!RemoteUpdateOffer.Allowed(c.Caller)) throw RemoteRefused.NotGranted();
        var version = Arg.Str(c.Args, "version");
        if (_updateStart is not { } start || start.Run.IsCompleted || start.Version != version)
        {
            var state = _hooks.Snapshot();
            // Started already, by the PC or another device: no second start and no error.
            if (RemoteUpdateOffer.Installs(state, version)) return Installing();
            if (RemoteUpdateOffer.Of(state, _savedProfile()) is not { } offer || offer.Version != version)
                throw state["game"] != null ? RemoteRefused.UpdateWaits() : RemoteRefused.UpdateGone();
            if (offer.Confirm && _hooks.Session() != SessionPresence.Unlocked) throw RemoteRefused.UpdateNeedsPc();
            _hooks.PcAction?.Invoke(c.Caller, "update");
            start = (version, StartUpdate(version));
            _updateStart = start;
        }
        await start.Run;
        return Installing();
    }

    private async Task StartUpdate(string version)
    {
        var state = await Host("update.install", new() { ["automatic"] = true, ["version"] = version }) as JsonObject;
        if (Text(state?["status"]) is "downloading" or "verifying" or "installing") return;
        // The PC's own notice says why; a device only learns that nothing happened.
        throw Text(state?["deferred"]) == "game" ? RemoteRefused.UpdateWaits() : RemoteRefused.UpdateFailed();
    }

    /// <summary>Nothing of the PC's update state but that it is under way.</summary>
    private static JsonObject Installing() => new() { ["status"] = "installing" };
}
