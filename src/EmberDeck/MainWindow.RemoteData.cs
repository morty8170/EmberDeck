using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck;

// "KI-Freigaben" from a phone or tablet (Android app plan, lane L8c): the host's commands "agents.requests" and
// "agents.decide" (only a device's command table calls them, with arguments it builds itself: RemoteCommands.Data.cs)
// and the line each answer leaves in the log (RemoteTrail). The approvals themselves: RemoteApprovals.
public partial class MainWindow
{
    private RemoteApprovals? _remoteApprovals;

    /// <summary>Over the host's own request broker; made on first use (only a device needs it).</summary>
    private RemoteApprovals DeviceApprovals => _remoteApprovals ??= new RemoteApprovals(_requests, _remoteTrail.Answered);

    /// <summary>The open requests as a device's approval card shows them (the table replaces the keys with handles).</summary>
    private object DeviceRequests() => DeviceApprovals.Open();

    /// <summary>The answer of a device: the request's key, "accept" or "decline" and the device's id (for the log).</summary>
    private async Task<object> DeviceDecideAsync(JsonNode args)
    {
        await DeviceApprovals.DecideAsync(Arg.Str(args, "request"), Arg.Str(args, "choice"), Arg.Str(args, "device"));
        return true;
    }
}
