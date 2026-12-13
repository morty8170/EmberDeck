using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck;

// Commands of the "Handy & Tablet" settings and device centre (commands.ts: remote.*).
// Placeholder until the remote server lands (Task 8): the handlers check their arguments, do nothing and answer with the
// status that is known without a server.
public partial class MainWindow
{
    // One store per data folder: created once here and reused (the server and the commands share it).
    private readonly RemoteDeviceStore _remoteDevices = new();

    private RemoteStatus RemoteStatusNow() => RemoteStatusView.Unavailable(RemoteConfig.Load(), _remoteDevices.All, AppPaths.Isolated);

    private object RemoteUsageSet(JsonNode args)
    {
        if (RemoteConfig.ParseUsage(Arg.Str(args, "usage")) == null) throw Arg.Invalid("usage");
        return RemoteStatusNow();
    }

    private object RemoteConfigure(JsonNode args)
    {
        if (Arg.OptNumber(args, "port") is { } port && !RemoteConfig.ValidPort((int)port)) throw Arg.Invalid("port");
        Arg.OptStr(args, "interfaceId");
        Arg.Flag(args, "startHidden");
        return RemoteStatusNow();
    }

    private object RemoteFirewall(JsonNode args)
    {
        if (Arg.Str(args, "action") is not ("add" or "remove")) throw Arg.Invalid("action");
        return RemoteStatusNow();
    }

    private object RemoteDeviceSet(JsonNode args)
    {
        Arg.Str(args, "id");
        Arg.OptStr(args, "name");
        if (Arg.OptStr(args, "tier") is { } tier && tier is not ("view" or "control" or "launch")) throw Arg.Invalid("tier");
        if (args["scopes"] is { } scopes && scopes is not JsonArray) throw Arg.Invalid("scopes");
        Arg.Flag(args, "haScripts");
        Arg.OptStr(args, "layoutId");
        return RemoteStatusNow();
    }

    private object RemoteDeviceId(JsonNode args)
    {
        Arg.Str(args, "id");
        return RemoteStatusNow();
    }

    private object RemoteIdentify(JsonNode args)
    {
        Arg.Str(args, "id");
        return true;
    }

    /// <summary>Sends the current status to the interface (after every change).</summary>
    internal void EmitRemoteStatus() => Emit("remote", RemoteStatusNow());

    /// <summary>Shows the window and tells the interface where to go ("pair", "center" or "settings"); from the
    /// notification area.</summary>
    internal void OpenRemote(string target)
    {
        ShowDeck(true);
        Emit("remote.open", new { target });
    }
}
