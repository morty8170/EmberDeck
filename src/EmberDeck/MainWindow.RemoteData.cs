using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck;

// "KI-Freigaben" from a phone or tablet (Android app plan, lane L8c): the host's commands "agents.requests" and
// "agents.decide" (only a device's command table calls them, with arguments it builds itself: RemoteCommands.Data.cs)
// and the Windows notice that names the device after each answer it gave. The approvals themselves: RemoteApprovals.
public partial class MainWindow
{
    private RemoteApprovals? _remoteApprovals;

    /// <summary>Over the host's own request broker; made on first use (only a device needs it).</summary>
    private RemoteApprovals DeviceApprovals => _remoteApprovals ??= new RemoteApprovals(_requests, NoticeApproval);

    /// <summary>The open requests as a device's approval card shows them (the table replaces the keys with handles).</summary>
    private object DeviceRequests() => DeviceApprovals.Open();

    /// <summary>The answer of a device: the request's key, "accept" or "decline" and the device's stored name.</summary>
    private async Task<object> DeviceDecideAsync(JsonNode args)
    {
        await DeviceApprovals.DecideAsync(Arg.Str(args, "request"), Arg.Str(args, "choice"), Arg.Str(args, "device"));
        return true;
    }

    /// <summary>A device answered an agent's request: a Windows notice "zugelassen/abgelehnt von „&lt;Gerät&gt;“" (the
    /// person at the PC sees what a phone allowed), or – when the answer may not have reached the agent – that the device
    /// answered and the delivery is uncertain; the log only notes the choice.</summary>
    private void NoticeApproval(string device, string agent, string choice, bool delivered)
    {
        Log.Info("remote", "approval: " + choice + (delivered ? "" : " (delivery uncertain)"));
        if (_closed || _tray == null) return;
        var allow = choice == RemoteApprovals.Accept;
        _tray.Notify(Loc.T("KI-Freigabe vom Gerät", "AI approval from a device"),
            !delivered
                ? Loc.T($"Antwort von „{device}“ an „{agent}“ ({(allow ? "zulassen" : "ablehnen")}) – Zustellung unsicher. Im Agenten prüfen.",
                    $"Answer from “{device}” to “{agent}” ({(allow ? "allow" : "decline")}) – delivery uncertain. Check in the agent.")
                : allow
                    ? Loc.T($"Anfrage von „{agent}“ zugelassen von „{device}“.", $"Request of “{agent}” allowed from “{device}”.")
                    : Loc.T($"Anfrage von „{agent}“ abgelehnt von „{device}“.", $"Request of “{agent}” declined from “{device}”."),
            () => OpenRemote("center"));
    }
}
