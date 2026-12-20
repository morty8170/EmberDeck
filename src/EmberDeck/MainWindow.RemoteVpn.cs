using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck;

// The optional remote access over a private VPN ("Fernzugriff", Einstellungen → System): the switch "Zugriff über VPN
// erlauben", the PC's MagicDNS name and the VPN firewall rule (RemoteController.Vpn.cs). Panel only – a device's command
// table never contains them (RemoteCommands), like every remote.* command.
public partial class MainWindow
{
    /// <summary>"remote.vpn": <c>enabled</c> switches the VPN listener on or off; <c>name</c> sets the MagicDNS name
    /// ("…ts.net", strictly checked; null or "" removes it). Each field is optional; the answer is the status after the
    /// change.</summary>
    private async Task<object> RemoteVpn(JsonNode args)
    {
        if (args is not JsonObject fields) throw Arg.Invalid("enabled");
        if (fields.ContainsKey("name"))
        {
            var name = Arg.OptStr(args, "name");
            if (name is { Length: > RemoteSecurity.TailnetNameLimit }) throw Arg.Invalid("name");
            if (!string.IsNullOrWhiteSpace(name) && RemoteSecurity.NormalizeTailnetName(name) is null) throw Arg.Invalid("name");
            await _remote.SetVpnName(name);
        }
        if (OptBool(args, "enabled") is { } enabled) await _remote.SetVpn(enabled);
        return RemoteStatusNow();
    }

    /// <summary>"remote.vpn.firewall": adds or removes the remote access's own firewall rule (Windows asks first).</summary>
    private async Task<object> RemoteVpnFirewall(JsonNode args)
    {
        switch (Arg.Str(args, "action"))
        {
            case "add": await _remote.AddVpnFirewallRule(); break;
            case "remove": await _remote.RemoveVpnFirewallRule(); break;
            default: throw Arg.Invalid("action");
        }
        return RemoteStatusNow();
    }
}
