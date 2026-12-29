using System.Net;

namespace EmberDeck.Services.Remote.Checks;

using static RemoteCheckStates;
using C = RemoteCheckCodes;
using P = RemoteCheckParams;

// The checks of the optional remote access over a private VPN ("Fernzugriff"), listed in RemoteChecks.Standard after the
// others. They read the status's VPN part (RemoteStatus.Vpn), the VPN firewall rule and the Tailscale adapter's profile
// again, and ask the VPN listener over its own tailnet address. While "Zugriff über VPN erlauben" is off every one says
// "off" (unknown): a PC that does not use the remote access gets no warnings about it. Fixed words only
// (RemoteDiagnosticCheck.Of): never an address, an adapter or a MagicDNS name.

/// <summary>vpn-adapter: a Tailscale adapter is listed, up, and has a tailnet address (Windows' adapter list only).</summary>
public sealed class VpnAdapterCheck : IRemoteCheck
{
    public string Id => RemoteCheckIds.VpnAdapter;

    public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        if (c.Status.Vpn is not { Enabled: true } vpn) return VpnChecks.Off(Id);
        if (!vpn.AdapterFound) return NetworkChecks.Done(Id, Fail, C.VpnAdapterMissing);
        if (!vpn.AdapterUp) return NetworkChecks.Done(Id, Fail, C.VpnAdapterDown);
        return vpn.Address == null ? NetworkChecks.Done(Id, Fail, C.VpnAddressMissing) : NetworkChecks.Done(Id, Ok, C.Ok, (P.AdapterKind, AdapterKinds.Vpn));
    }
}

/// <summary>vpn-profile: the Windows profile of the Tailscale adapter, read again now. Information: the VPN listener does
/// not need "Privat" (the adapter is often "Öffentlich", and the VPN firewall rule covers private and public networks);
/// "domain" warns, because that rule does not cover company networks.</summary>
public sealed class VpnProfileCheck : IRemoteCheck
{
    public string Id => RemoteCheckIds.VpnProfile;

    public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        if (c.Status.Vpn is not { Enabled: true } vpn) return VpnChecks.Off(Id);
        if (!IPAddress.TryParse(vpn.Address, out var address)) return NetworkChecks.Done(Id, Unknown, C.NotRun);
        var category = RemoteStatusView.CategoryText(c.Network.CategoryFor(address));
        return category switch
        {
            "private" or "public" => NetworkChecks.Done(Id, Ok, C.Ok, (P.Category, category)),
            "domain" => NetworkChecks.Done(Id, Warn, C.ProfileDomain, (P.Category, category)),
            _ => NetworkChecks.Done(Id, Unknown, C.ProfileUnknown, (P.Category, "unknown")),
        };
    }
}

/// <summary>vpn-firewall: EmberDeck's own VPN rule, read again now (FirewallRule.MatchesVpn: enabled, inbound TCP on the
/// port, this program, tailnet addresses only, private and public). A declined Windows prompt of the last "Freigeben" says
/// "uac-declined" while the rule is still missing.</summary>
public sealed class VpnFirewallCheck : IRemoteCheck
{
    public string Id => RemoteCheckIds.VpnFirewall;

    public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        if (c.Status.Vpn is not { Enabled: true } vpn) return VpnChecks.Off(Id);
        if (vpn.Reason is RemoteReasons.PortInUse or RemoteReasons.PortReserved) return NetworkChecks.Done(Id, Unknown, C.NotRun);
        var rule = c.Firewall.CheckVpn(c.Status.Port, c.Exe);
        if (rule == true) return NetworkChecks.Done(Id, Ok, C.Ok);
        if (c.Firewall.VpnAddDeclinedAt != null) return NetworkChecks.Done(Id, Fail, C.UacDeclined);
        return rule == false ? NetworkChecks.Done(Id, Fail, C.RuleMissing) : NetworkChecks.Done(Id, Unknown, C.RuleUnreadable);
    }
}

/// <summary>vpn-listener: the VPN listener runs, or why not (the status's reason as a fixed word).</summary>
public sealed class VpnListenerCheck : IRemoteCheck
{
    public string Id => RemoteCheckIds.VpnListener;

    public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        if (c.Status.Vpn is not { Enabled: true } vpn) return VpnChecks.Off(Id);
        if (vpn.Listening) return NetworkChecks.Done(Id, Ok, C.Ok, (P.Listener, RemoteListeners.Vpn));
        return vpn.Reason switch
        {
            RemoteReasons.Off => NetworkChecks.Done(Id, Fail, C.Off),
            RemoteReasons.NotAvailable => NetworkChecks.Done(Id, Fail, C.NotAvailable),
            RemoteReasons.PortInUse => NetworkChecks.Done(Id, Fail, C.PortInUse, (P.Listener, RemoteListeners.Vpn)),
            RemoteReasons.PortReserved => NetworkChecks.Done(Id, Fail, C.PortReserved, (P.Listener, RemoteListeners.Vpn)),
            { } reason when RemoteDiagnostics.Reasons.Contains(reason) => NetworkChecks.Done(Id, Fail, C.NotListening, (P.Reason, reason)),
            _ => NetworkChecks.Done(Id, Fail, C.NotListening),
        };
    }
}

/// <summary>vpn-self-reach: the PC asks its own server over the tailnet address (HEAD /, Host "address:port") and expects
/// 200. The PC's traffic to its own tailnet address stays on the PC: "ok" says the VPN listener answers there, not that a
/// phone in the tailnet gets through.</summary>
public sealed class VpnSelfReachCheck(ISelfProbe probe) : IRemoteCheck
{
    public string Id => RemoteCheckIds.VpnSelfReach;

    public async Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        if (c.Status.Vpn is not { Enabled: true } vpn) return RemoteDiagnosticCheck.Of(Id, Unknown, C.Off);
        if (!vpn.Listening) return RemoteDiagnosticCheck.Of(Id, Unknown, C.NotRun);
        if (!IPAddress.TryParse(vpn.Address, out var address)) return RemoteDiagnosticCheck.Of(Id, Unknown, C.CheckFailed);
        var status = await probe.HeadAsync(address, c.Status.Port, cancel).ConfigureAwait(false);
        return status == 200 ? RemoteDiagnosticCheck.Of(Id, Ok, C.Ok) : RemoteDiagnosticCheck.Of(Id, Fail, C.SelfUnreachable);
    }
}

internal static class VpnChecks
{
    /// <summary>The remote access is switched off (or the host has no VPN part): nothing to check.</summary>
    internal static Task<RemoteDiagnosticCheck> Off(string id) => NetworkChecks.Done(id, Unknown, C.Off);
}
