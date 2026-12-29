using System.Globalization;
using System.Net;
using System.Net.Sockets;

namespace EmberDeck.Services.Remote;

// The optional remote access over a private VPN ("Fernzugriff", plan 14): a third listener of the local server on the PC's
// tailnet address (Tailscale's 100.64/10, or fd7a:115c:a1e0::/48 without an IPv4 one), beside the LAN listener and the
// USB mode's 127.0.0.1 listener and on its own. EmberDeck never installs, calls or asks Tailscale: the address comes from
// Windows' adapter list (INetworkWatch.Tailnet: an adapter named Tailscale's and an address of the tailnet ranges). The
// listener runs only with the switch "Zugriff über VPN erlauben" (remote.json "vpnEnabled", off by default), a usage that
// includes devices and the main switch on, and the remote access's own firewall rule in place (FirewallRule.MatchesVpn:
// tailnet addresses only). The LAN listener's gate on a "Privat" network does not apply here – Windows often calls the
// Tailscale adapter "Öffentlich"; the trust is the verified Tailscale adapter with its tailnet address plus the rule's
// address limits, and the profile is shown in the status and the diagnosis. Pairing, sign-in, rights and every command are
// exactly those of the LAN: what a device may do at home it may do on the road.
public sealed partial class RemoteController
{
    // Why the VPN listener does not run; its firewall rule as last read; the Tailscale adapter's profile as last read.
    private string? _vpnReason = RemoteReasons.Off;
    private bool? _vpnRule;
    private NetworkCategory _vpnCategory;

    /// <summary>"remote.vpn" <c>enabled</c>: "Zugriff über VPN erlauben" on or off (remote.json "vpnEnabled"). Off stops the
    /// VPN listener at once (its devices get bye); the LAN and the USB mode stay as they are.</summary>
    public Task SetVpn(bool enabled) => Turn(async () =>
    {
        Save(Config with { VpnEnabled = enabled });
        _halted = false;
        await VpnAlone().ConfigureAwait(false);
    });

    /// <summary>"remote.vpn" <c>name</c>: the PC's MagicDNS name the VPN listener's Host check accepts beside the tailnet
    /// address (RemoteSecurity.NormalizeTailnetName; null or empty removes it). A running VPN listener restarts with it.</summary>
    /// <exception cref="ArgumentException">Not a valid "&lt;machine&gt;.&lt;tailnet&gt;.ts.net" name.</exception>
    public Task SetVpnName(string? name)
    {
        string? normalized = null;
        if (!string.IsNullOrWhiteSpace(name))
            normalized = RemoteSecurity.NormalizeTailnetName(name) ?? throw new ArgumentException("Kein gültiger Tailscale-Name (…ts.net).", nameof(name));
        return Turn(async () =>
        {
            if (Config.VpnName == normalized) { Raise(); return; }
            Save(Config with { VpnName = normalized });
            if (_server?.VpnBinding != null) await StopVpn("stopped", null).ConfigureAwait(false);
            await VpnAlone().ConfigureAwait(false);
        });
    }

    /// <summary>"Freigeben" of the remote access: adds the VPN firewall rule (Windows asks first) and starts the VPN listener
    /// when it may run.</summary>
    public async Task AddVpnFirewallRule()
    {
        var config = Config;
        string? reason;
        lock (_gate) reason = _vpnReason;
        RequirePort(reason);
        // Not on the caller's thread: starting an elevated process waits for the Windows confirmation.
        var added = await Task.Run(() => _firewall.AddVpnAsync(config.Port, _exe, _isolated));
        await Turn(async () =>
        {
            lock (_gate) _vpnRule = _firewall.CheckVpn(Config.Port, _exe);
            if (added) await VpnAlone().ConfigureAwait(false);
            else Raise();
        });
    }

    /// <summary>Removes this copy's VPN firewall rule (Windows asks first); a running VPN listener stops.</summary>
    public async Task RemoveVpnFirewallRule()
    {
        var config = Config;
        await Task.Run(() => _firewall.RemoveVpnAsync(config.Port, _exe, _isolated));
        await Turn(async () =>
        {
            var rule = _firewall.CheckVpn(Config.Port, _exe);
            lock (_gate) _vpnRule = rule;
            if (rule != true) SwitchedOff(RemoteListeners.Vpn);
            if (rule != true && _server?.VpnBinding != null) await StopVpn("stopped", RemoteReasons.NoFirewallRule).ConfigureAwait(false);
            else Raise();
        });
    }

    /// <summary>The server knows the switch before any listener takes a device (RemoteServer.VpnWanted): while it is on, no
    /// device is told that the way on the road is gone, whatever keeps the VPN listener from running.</summary>
    private void SayVpnWanted()
    {
        if (_server != null) _server.VpnWanted = Config.VpnEnabled;
    }

    /// <summary>The VPN listener without the others; all of them when the port is taken there (they use one port). Inside a
    /// turn.</summary>
    private async Task VpnAlone()
    {
        await ReconcileVpn().ConfigureAwait(false);
        if (PortBlocked) await Reconcile().ConfigureAwait(false);
    }

    /// <summary>Starts or stops the VPN listener so it runs exactly when it should: one that runs keeps running while its
    /// tailnet address is still on the Tailscale adapter (with the same port and name); one whose address went away stops and
    /// starts again on the new one, if there is one. Inside a turn.</summary>
    private async Task ReconcileVpn()
    {
        var config = Config;
        SayVpnWanted();
        var wanted = _server != null && !_halted && config.VpnEnabled && UsageMode.ServerWanted(config.Usage, config.Enabled);
        if (!wanted)
        {
            await StopVpn("stopped", _server == null && config.VpnEnabled ? RemoteReasons.NotAvailable : RemoteReasons.Off).ConfigureAwait(false);
            // The settings show the rule before the switch goes on: read it once while it is not known.
            bool? known;
            lock (_gate) known = _vpnRule;
            if (known == null && config.Usage != RemoteUsage.Panel)
            {
                var rule = _firewall.CheckVpn(config.Port, _exe);
                lock (_gate) _vpnRule = rule;
                Raise();
            }
            return;
        }
        var tailnet = _network.Tailnet();
        if (_server!.VpnBinding is { } running)
        {
            if (running.Port == config.Port && running.DnsName == config.VpnName && tailnet.Addresses.Any(a => a.Address.Equals(running.Address)))
            {
                Raise();
                return;
            }
            Log.Info("remote", "vpn stop: address changed");
            await StopVpn("stopped", RemoteReasons.AddressChanged).ConfigureAwait(false);
        }
        await StartVpn(config, tailnet).ConfigureAwait(false);
    }

    /// <summary>Takes the first tailnet address of the Tailscale adapter (IPv4 first), reads its profile (information only)
    /// and the VPN firewall rule, then starts the VPN listener. Inside a turn.</summary>
    private async Task StartVpn(RemoteConfig config, TailnetInfo tailnet)
    {
        if (!tailnet.AdapterUp) { SetVpnReason(RemoteReasons.NoVpnAdapter); return; }
        if (tailnet.Addresses.Count == 0) { SetVpnReason(RemoteReasons.NoVpnAddress); return; }
        var chosen = tailnet.Addresses[0];
        var category = _network.CategoryFor(chosen.Address);
        // The port before the rule, as for the home network.
        var taken = PortTaken(chosen.Address, config.Port);
        var rule = taken == null ? _firewall.CheckVpn(config.Port, _exe) : null;
        lock (_gate) { _vpnRule = rule; _vpnCategory = category; }
        if (taken != null) { SetVpnReason(taken); return; }
        if (rule != true) { SetVpnReason(RemoteReasons.NoFirewallRule); return; }
        RemoteStartResult result;
        try { result = await _server!.StartVpnAsync(new RemoteBinding(chosen.Address, config.Port, false) { Vpn = true, DnsName = config.VpnName }).ConfigureAwait(false); }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Error("remote-vpn-start", ex);
            SetVpnReason(RemoteReasons.NotAvailable);
            return;
        }
        if (result != RemoteStartResult.Ok) Log.Info("remote", "vpn start: " + result);
        SetVpnReason(result switch
        {
            RemoteStartResult.Ok => null,
            RemoteStartResult.PortInUse => RemoteReasons.PortInUse,
            RemoteStartResult.PortReserved => RemoteReasons.PortReserved,
            _ => RemoteReasons.NotAvailable,
        });
    }

    /// <summary>Stops a running VPN listener (bye with <paramref name="bye"/>) and ends an open pairing window when no other
    /// listener runs. Inside a turn.</summary>
    private async Task StopVpn(string bye, string? reason)
    {
        if (_server?.VpnBinding != null)
        {
            if (!_server.Listening && _server.LoopbackBinding == null)
            {
                _server.Pairing.Cancel();
                lock (_gate) _offer = null;
            }
            try { await _server.StopVpnAsync(bye).ConfigureAwait(false); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-vpn-stop", ex); }
        }
        SetVpnReason(reason);
    }

    private void SetVpnReason(string? reason)
    {
        lock (_gate) _vpnReason = reason;
        Raise();
    }

    /// <summary>The remote access in the status: the switch, the listener or why not, the address in use (else the one it
    /// would take), the rule, the adapter's profile, the Tailscale adapter and the MagicDNS name.</summary>
    private RemoteVpnInfo VpnStatus(RemoteConfig config)
    {
        string? reason;
        bool? rule;
        NetworkCategory category;
        lock (_gate) (reason, rule, category) = (_vpnReason, _vpnRule, _vpnCategory);
        var binding = _server?.VpnBinding;
        var tailnet = _network.Tailnet();
        var address = binding?.Address ?? (tailnet.Addresses.Count > 0 ? tailnet.Addresses[0].Address : null);
        return new RemoteVpnInfo(config.VpnEnabled, binding != null, address?.ToString(), binding != null ? null : Said(reason), RemoteStatusView.FirewallText(rule),
            RemoteStatusView.CategoryText(category), tailnet.AdapterFound, tailnet.AdapterUp, config.VpnName);
    }

    /// <summary>The address a phone opens over the VPN: the MagicDNS name the person set, else the tailnet address, with the
    /// port and the QR secret in the fragment.</summary>
    internal static string VpnPairUrl(RemoteBinding binding, string secret)
    {
        var host = binding.DnsName ?? (binding.Address.AddressFamily == AddressFamily.InterNetworkV6 ? "[" + binding.Address + "]" : binding.Address.ToString());
        return "http://" + host + ":" + binding.Port.ToString(CultureInfo.InvariantCulture) + "/#pair=" + secret;
    }

    /// <summary>The VPN listener's address for the EmberDeck app over the cable ("vpn", AndroidApp.VpnFor).</summary>
    private string? VpnForApp() => AndroidApp.VpnFor(_server?.VpnBinding);

    /// <summary>The VPN listener's tailnet address, for the diagnosis (null while it does not run).</summary>
    internal IPAddress? VpnAddress => _server?.VpnBinding?.Address;
}
