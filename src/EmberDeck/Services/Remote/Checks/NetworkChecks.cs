using System.Globalization;
using System.Net;
using System.Net.Sockets;

namespace EmberDeck.Services.Remote.Checks;

using static RemoteCheckStates;
using C = RemoteCheckCodes;
using P = RemoteCheckParams;

// The PC network checks of the diagnosis (2.1), one class per check id, listed in RemoteChecks.Standard. They read the
// status the run started with and probe on their own (NetworkProbes.cs); every result is fixed words only
// (RemoteDiagnosticCheck.Of): no address, adapter, rule or product name ever reaches a parameter or the log.

/// <summary>network-profile: the Windows profile of the adapter in use (or the one that would be used). "unknown" is its
/// own code, never "public": Windows did not say (the Network List Manager could not be read, the network is still being
/// identified), so the help does not send anyone to switch a profile that may already be "Privat".</summary>
public sealed class NetworkProfileCheck : IRemoteCheck
{
    public string Id => RemoteCheckIds.NetworkProfile;

    public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        var s = c.Status;
        var category = s.Category;
        if (category is not ("private" or "public" or "domain"))
        {
            // Read again: the status may be older than the profile Windows has settled on by now.
            if (NetworkChecks.AddressInUse(s) is not { } address)
                return NetworkChecks.Done(Id, s.Reason == RemoteReasons.Off ? Unknown : Fail, s.Reason == RemoteReasons.Off ? C.Off : C.NoAddress);
            category = RemoteStatusView.CategoryText(c.Network.CategoryFor(address));
        }
        return category switch
        {
            "private" => NetworkChecks.Done(Id, Ok, C.Ok, (P.Category, category)),
            "public" => NetworkChecks.Done(Id, Fail, C.ProfilePublic, (P.Category, category)),
            "domain" => NetworkChecks.Done(Id, Fail, C.ProfileDomain, (P.Category, category)),
            // The server does not bind on it (it waits for "Privat"): a failure while it is the reason, else a hint.
            _ => NetworkChecks.Done(Id, s.Reason == RemoteReasons.PublicProfile ? Fail : Warn, C.ProfileUnknown, (P.Category, "unknown")),
        };
    }
}

/// <summary>firewall-rule: EmberDeck's own rule, read again now (FirewallRule.Matches: enabled, inbound TCP on the port,
/// this program, private profile, local subnet). A declined Windows prompt of the last "Freigeben" says "uac-declined"
/// while the rule is still missing. Not looked at while the port is taken: a rule for it would help nobody.</summary>
public sealed class FirewallRuleCheck : IRemoteCheck
{
    public string Id => RemoteCheckIds.FirewallRule;

    public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        if (c.Status.Reason is RemoteReasons.PortInUse or RemoteReasons.PortReserved) return NetworkChecks.Done(Id, Unknown, C.NotRun);
        var rule = c.Firewall.Check(c.Status.Port, c.Exe);
        if (rule == true) return NetworkChecks.Done(Id, Ok, C.Ok);
        if (c.Firewall.AddDeclinedAt != null) return NetworkChecks.Done(Id, Fail, C.UacDeclined);
        return rule == false ? NetworkChecks.Done(Id, Fail, C.RuleMissing) : NetworkChecks.Done(Id, Unknown, C.RuleUnreadable);
    }
}

/// <summary>firewall-blocking: a Windows block rule (or "block all inbound") that wins over EmberDeck's rule for phones in
/// the local network (FirewallProbe.Blocking: not one limited to foreign addresses, other local addresses or a service),
/// or another firewall product that is on (its rules cannot be read: a hint, never a guess).</summary>
public sealed class FirewallBlockingCheck(IFirewallProbe probe) : IRemoteCheck
{
    public string Id => RemoteCheckIds.FirewallBlocking;

    public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        var state = probe.Read(c.Status.Port, c.Exe, NetworkChecks.AddressInUse(c.Status));
        // With Windows Firewall off for private networks its block rules do not apply.
        var windowsOn = state.PrivateEnabled != false;
        if (windowsOn && state.BlockAllInbound == true) return NetworkChecks.Done(Id, Fail, C.BlockRule);
        if (windowsOn && state.BlockRules is int n && n > 0)
            return NetworkChecks.Done(Id, Fail, C.BlockRule, (P.Count, n.ToString(CultureInfo.InvariantCulture)));
        if (state.ThirdParty == true) return NetworkChecks.Done(Id, Warn, C.ThirdPartyFirewall);
        if (windowsOn && state.BlockRules == null) return NetworkChecks.Done(Id, Unknown, C.RuleUnreadable);
        return NetworkChecks.Done(Id, Ok, C.Ok);
    }
}

/// <summary>adapter-virtual: the adapter in use (or chosen) is a VPN or a virtual one, or no WLAN/Ethernet; the PC's
/// private address sits only on a virtual adapter (a Hyper-V external switch moves it to "vEthernet"), which EmberDeck
/// never binds; or a VPN is up beside it, which often cuts the home network off – except the Tailscale adapter while the
/// remote access is switched on (it is meant to run beside the home network).</summary>
public sealed class AdapterVirtualCheck(IAdapterProbe probe) : IRemoteCheck
{
    public string Id => RemoteCheckIds.AdapterVirtual;

    public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        var adapters = probe.Adapters();
        var s = c.Status;
        var inUseId = s.Listening && s.Address != null ? s.Interfaces.FirstOrDefault(i => i.Address == s.Address)?.Id ?? s.InterfaceId : s.InterfaceId;
        var inUse = inUseId == null ? null : adapters.FirstOrDefault(a => a.Id == inUseId);
        if (inUse is { Kind: AdapterKinds.Virtual or AdapterKinds.Vpn })
            return NetworkChecks.Done(Id, Fail, C.AdapterVirtual, (P.AdapterKind, inUse.Kind));
        if (inUse is { Kind: AdapterKinds.Other })
            return NetworkChecks.Done(Id, Warn, C.AdapterVirtual, (P.AdapterKind, inUse.Kind));
        var real = adapters.Any(a => a.Up && a.HasLanAddress && a.Kind is AdapterKinds.Ethernet or AdapterKinds.Wifi or AdapterKinds.Other);
        if (!real && adapters.FirstOrDefault(a => a.Up && a.HasLanAddress && a.Kind is AdapterKinds.Virtual or AdapterKinds.Vpn) is { } only)
            return NetworkChecks.Done(Id, Fail, C.AdapterVirtual, (P.AdapterKind, only.Kind));
        var remoteAccess = s.Vpn?.Enabled == true;
        if (adapters.Any(a => a.Up && a.Kind == AdapterKinds.Vpn && !(remoteAccess && a.Tailscale)))
            return NetworkChecks.Done(Id, Warn, C.AdapterVirtual, (P.AdapterKind, AdapterKinds.Vpn));
        return inUse != null
            ? NetworkChecks.Done(Id, Ok, C.Ok, (P.AdapterKind, inUse.Kind))
            : NetworkChecks.Done(Id, real ? Ok : Unknown, real ? C.Ok : C.NoAddress);
    }
}

/// <summary>port-free: a listener's own reason (port taken or reserved), else whether another program listens on the
/// port while EmberDeck does not (it would fail once the server may start). Reserved ranges are known only from a failed
/// start.</summary>
public sealed class PortFreeCheck(IPortProbe probe) : IRemoteCheck
{
    public string Id => RemoteCheckIds.PortFree;

    public Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        var s = c.Status;
        var fromStatus = RemoteChecks.PortFree(c);
        if (fromStatus.State != Unknown || s.Listening || s.Usb?.Listening == true) return Task.FromResult(fromStatus);
        var taken = probe.TcpListeners().FirstOrDefault(e => e.Port == s.Port);
        if (taken != null)
            return NetworkChecks.Done(Id, Fail, C.PortInUse, (P.Listener, IPAddress.IsLoopback(taken.Address) ? "loopback" : "lan"));
        return NetworkChecks.Done(Id, Ok, C.Ok);
    }
}

/// <summary>self-reach-lan: the PC asks its own server over the LAN address (HEAD /, right Host header) and expects 200.
/// The PC's traffic to itself does not pass the firewall or the WLAN: "ok" says the server answers there, not that a
/// phone gets through.</summary>
public sealed class SelfReachCheck(ISelfProbe probe) : IRemoteCheck
{
    public string Id => RemoteCheckIds.SelfReachLan;

    public async Task<RemoteDiagnosticCheck> RunAsync(RemoteCheckContext c, CancellationToken cancel)
    {
        var s = c.Status;
        if (!s.Listening) return RemoteDiagnosticCheck.Of(Id, Unknown, s.Reason == RemoteReasons.Off ? C.Off : C.NotRun);
        if (!IPAddress.TryParse(s.Address, out var address)) return RemoteDiagnosticCheck.Of(Id, Unknown, C.CheckFailed);
        var status = await probe.HeadAsync(address, s.Port, cancel).ConfigureAwait(false);
        return status == 200 ? RemoteDiagnosticCheck.Of(Id, Ok, C.Ok) : RemoteDiagnosticCheck.Of(Id, Fail, C.SelfUnreachable);
    }
}

internal static class NetworkChecks
{
    internal static Task<RemoteDiagnosticCheck> Done(string id, string state, string code, params (string, string)[] parameters) =>
        Task.FromResult(RemoteDiagnosticCheck.Of(id, state, code, parameters));

    /// <summary>The address in use, else the chosen adapter's, else the first one (what the server would take).</summary>
    internal static IPAddress? AddressInUse(RemoteStatus s)
    {
        var text = s.Listening && s.Address != null ? s.Address
            : s.Interfaces.FirstOrDefault(i => i.Id == s.InterfaceId)?.Address ?? (s.InterfaceId == null ? s.Interfaces.FirstOrDefault()?.Address : null);
        return IPAddress.TryParse(text, out var address) ? address : null;
    }

    /// <summary>The adapters lie in different IPv4 networks (their first three bytes differ): the phone may be in the one
    /// EmberDeck did not choose. One adapter with IPv4 and IPv6 counts once.</summary>
    internal static bool ApartNetworks(IEnumerable<RemoteInterfaceInfo> interfaces)
    {
        var list = interfaces.ToList();
        if (list.Select(i => i.Id).Distinct(StringComparer.Ordinal).Count() < 2) return false;
        var nets = list.Select(i => IPAddress.TryParse(i.Address, out var a) && a.AddressFamily == AddressFamily.InterNetwork ? a.GetAddressBytes() : null)
            .Where(b => b != null).Select(b => (b![0], b[1], b[2])).Distinct().Count();
        return nets > 1;
    }
}
