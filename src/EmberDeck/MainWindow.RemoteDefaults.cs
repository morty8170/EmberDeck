using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck;

// The rights of phones and tablets on the PC (Android app plan, lane L5a): "remote.defaults" – the rights a newly paired
// device gets (Einstellungen → Handy & Tablet, the setup's step), panel only, never on a device's command table – and the
// one Windows notification after the one-time raise of the paired devices (RemoteController.Defaults.cs).
public partial class MainWindow
{
    /// <summary>"remote.defaults": the device defaults; with <c>set</c> saved first (read strictly, normalized), with
    /// <c>noticeSeen: true</c> the card about the raise in "Handy &amp; Tablet" closed for good.</summary>
    private async Task<object> RemoteDefaultsCommand(JsonNode args)
    {
        if (args is not JsonObject fields) throw Arg.Invalid("args");
        if (fields["noticeSeen"] is not null && Arg.Bool(args, "noticeSeen")) await _remote.NoticeSeen();
        if (fields["set"] is { } set) return (await _remote.SetDefaults(RemoteDefaults.Read(set))).ToJson();
        return _remote.Config.DeviceDefaults.ToJson();
    }

    /// <summary>The one-time raise gave paired devices more rights (once, on the first start of this version): one
    /// Windows notification that says what happened and where to restrict it; a click opens "Handy &amp; Tablet". The log
    /// only notes the count.</summary>
    private void NoticeGrantsRaised(int devices)
    {
        Log.Info("remote", "rights raised notice: " + devices);
        if (_closed || _tray == null) return;
        _tray.Notify(Loc.T("Handys und Tablets dürfen jetzt alles", "Phones and tablets may now do everything"),
            Loc.T("Einschränken: Handy & Tablet → Gerät → Einstellungen → Rechte. Standard für neue Geräte: Einstellungen → Handy & Tablet.",
                "Restrict it under Phone & tablet → device → Settings → Rights. Default for new devices: Settings → Phone & tablet."),
            () => OpenRemote("center"));
    }
}
