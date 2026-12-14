using System.Management;
using System.Net;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;

namespace EmberDeck.Services.Remote.Checks;

// The probes of the PC network checks (2.1, NetworkChecks.cs). Each only reads: the firewall through its COM interface
// and the Security Center (WMI), the adapters and TCP listeners through .NET, and the server through one HEAD request of
// the PC to itself. None changes a setting or asks for admin rights; nothing here logs or returns an address, an adapter,
// rule or product name (only fixed words, counts and exception types). Tests use fakes of the interfaces.

/// <summary>What blocks the server's port besides EmberDeck's own rule. Null fields could not be read.</summary>
/// <param name="PrivateEnabled">Windows Firewall is on for private networks.</param>
/// <param name="BlockAllInbound">"Alle eingehenden Verbindungen blockieren" for private networks (also blocks allowed apps).</param>
/// <param name="BlockRules">Enabled inbound block rules that cover this program (or any program) and the port on private networks.</param>
/// <param name="ThirdParty">Another firewall product is registered and on (Security Center; only that, never its name).</param>
public sealed record FirewallBlockState(bool? PrivateEnabled, bool? BlockAllInbound, int? BlockRules, bool? ThirdParty);

public interface IFirewallProbe
{
    FirewallBlockState Read(int port, string exe);
}

/// <summary>One adapter as the checks need it: a fixed kind word ("ethernet", "wifi", "virtual", "vpn", "other"), up,
/// and whether it holds a private address the server could bind (RemoteSecurity.IsLanBindable). No name, no address.</summary>
public sealed record AdapterFacts(string Id, string Kind, bool Up, bool HasLanAddress);

public interface IAdapterProbe
{
    IReadOnlyList<AdapterFacts> Adapters();
}

public interface IPortProbe
{
    /// <summary>Every TCP listener of the PC (any program).</summary>
    IReadOnlyList<IPEndPoint> TcpListeners();
}

public interface ISelfProbe
{
    /// <summary>The HTTP status of <c>HEAD http://address:port/</c> (Host header "address:port"), or null when nothing
    /// answered in time.</summary>
    Task<int?> HeadAsync(IPAddress address, int port, CancellationToken cancel);
}

/// <summary>The fixed kind words of <see cref="AdapterFacts.Kind"/> (the "adapterKind" parameter).</summary>
public static class AdapterKinds
{
    public const string Ethernet = "ethernet";
    public const string Wifi = "wifi";
    public const string Virtual = "virtual";
    public const string Vpn = "vpn";
    public const string Other = "other";

    /// <summary>Names and descriptions of VPN and tunnel adapters (case-insensitive parts).</summary>
    private static readonly string[] VpnMarks = ["VPN", "WireGuard", "Tailscale", "ZeroTier", "OpenVPN", "TAP-Windows", "Wintun", "Tunnel"];

    /// <summary>The kind of an adapter, or null for a loopback adapter (not a network). Virtual as NetworkWatch counts it
    /// (Hyper-V switch, WSL, Docker …), split into VPN and other virtual ones; Bluetooth is "other".</summary>
    internal static string? Of(NetworkWatch.Adapter adapter)
    {
        bool Marked(string mark) => adapter.Name.Contains(mark, StringComparison.OrdinalIgnoreCase) || adapter.Description.Contains(mark, StringComparison.OrdinalIgnoreCase);
        if (adapter.Type == NetworkInterfaceType.Loopback || Marked("Loopback")) return null;
        if (NetworkWatch.Virtual(adapter))
            return adapter.Type is NetworkInterfaceType.Ppp or NetworkInterfaceType.Tunnel || VpnMarks.Any(Marked) ? Vpn : Virtual;
        if (Marked("Bluetooth")) return Other;
        return adapter.Type switch
        {
            NetworkInterfaceType.Wireless80211 => Wifi,
            NetworkInterfaceType.Ethernet or NetworkInterfaceType.GigabitEthernet or NetworkInterfaceType.FastEthernetT
                or NetworkInterfaceType.FastEthernetFx or NetworkInterfaceType.Ethernet3Megabit => Ethernet,
            _ => Other,
        };
    }

    internal static IReadOnlyList<AdapterFacts> Facts(IEnumerable<NetworkWatch.Adapter> adapters) =>
    [
        .. adapters.Select(a => (Adapter: a, Kind: Of(a)))
            .Where(a => a.Kind != null)
            .Select(a => new AdapterFacts(a.Adapter.Id, a.Kind!, a.Adapter.Status == OperationalStatus.Up, a.Adapter.Addresses.Any(RemoteSecurity.IsLanBindable))),
    ];
}

/// <summary>The adapters as Windows lists them (System.Net.NetworkInformation, no admin rights).</summary>
public sealed class AdapterProbe : IAdapterProbe
{
    public IReadOnlyList<AdapterFacts> Adapters() => AdapterKinds.Facts(NetworkInterface.GetAllNetworkInterfaces().Select(n => new NetworkWatch.Adapter(
        n.Id, n.Name, n.Description, n.NetworkInterfaceType, n.OperationalStatus,
        [.. n.GetIPProperties().UnicastAddresses.Select(u => u.Address)])));
}

/// <summary>The PC's TCP listeners (IPGlobalProperties, no admin rights).</summary>
public sealed class PortProbe : IPortProbe
{
    public IReadOnlyList<IPEndPoint> TcpListeners() => IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners();
}

/// <summary>One HEAD request of the PC to its own LAN address: no proxy, no redirect, 3 s. HEAD, so the server neither
/// sends the page nor counts it as served (phone-reached stays the phones' own signal).</summary>
public sealed class SelfProbe : ISelfProbe
{
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(3);

    public async Task<int?> HeadAsync(IPAddress address, int port, CancellationToken cancel)
    {
        ArgumentNullException.ThrowIfNull(address);
        using var handler = new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false, ConnectTimeout = Timeout, UseCookies = false };
        using var client = new HttpClient(handler) { Timeout = Timeout };
        // The Host header follows from the address and port, exactly as a phone's browser sends it.
        var host = address.AddressFamily == AddressFamily.InterNetworkV6 ? "[" + address + "]" : address.ToString();
        using var request = new HttpRequestMessage(HttpMethod.Head, new Uri("http://" + host + ":" + port.ToString(System.Globalization.CultureInfo.InvariantCulture) + "/"));
        try
        {
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancel).ConfigureAwait(false);
            return (int)response.StatusCode;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or SocketException)
        {
            if (cancel.IsCancellationRequested) throw;
            Log.Info("remote-diagnose", "self-reach: " + ex.GetType().Name);
            return null;
        }
    }
}

/// <summary>
/// Reads, never writes: the private profile's state and its inbound block rules through <c>HNetCfg.FwPolicy2</c> (as
/// <see cref="FirewallRule"/> reads its own rule), and whether another firewall product is on through WMI
/// <c>root\SecurityCenter2 FirewallProduct</c> (productState only; client Windows only, elsewhere null).
/// </summary>
public sealed class FirewallProbe : IFirewallProbe
{
    // icftypes.h
    private const int PrivateProfile = 2, Inbound = 1, Block = 0, Tcp = 6, AnyProtocol = 256;

    public FirewallBlockState Read(int port, string exe)
    {
        bool? enabled = null, blockAll = null;
        int? rules = null;
        try { (enabled, blockAll, rules) = ReadPolicy(port, exe); }
        catch (Exception ex) when (ex is COMException or InvalidCastException or UnauthorizedAccessException or TargetInvocationException
            or MissingMemberException or Microsoft.CSharp.RuntimeBinder.RuntimeBinderException)
        {
            Log.Info("remote-diagnose", "firewall policy: " + ex.GetType().Name);
        }
        return new FirewallBlockState(enabled, blockAll, rules, ThirdParty());
    }

    /// <summary>The enabled inbound block rules for private networks that cover TCP on <paramref name="port"/> for this
    /// program or for any program. Windows lets a block rule win over an allow rule.</summary>
    internal static int Blocking(IEnumerable<FirewallRule.Rule> rules, int port, string exe) => rules.Count(r =>
        r.Enabled && r.Direction == Inbound && r.Action == Block && (r.Profiles & PrivateProfile) != 0
        && r.Protocol is Tcp or AnyProtocol
        && (string.IsNullOrWhiteSpace(r.Application) || FirewallRule.SameProgram(r.Application, exe))
        && (string.IsNullOrWhiteSpace(r.LocalPorts) || FirewallRule.PortListed(r.LocalPorts, port)));

    /// <summary>The Security Center's productState: bits 12–15 say on (1), off (0), snoozed (2) or expired (3).</summary>
    internal static bool ProductOn(uint productState) => ((productState >> 12) & 0xF) == 1;

    private static (bool?, bool?, int?) ReadPolicy(int port, string exe)
    {
        var type = Type.GetTypeFromProgID("HNetCfg.FwPolicy2", throwOnError: true)!;
        var policy = Activator.CreateInstance(type)!;
        object? list = null;
        try
        {
            bool? Profile(string property)
            {
                try { return (bool)type.InvokeMember(property, BindingFlags.GetProperty, null, policy, [PrivateProfile], System.Globalization.CultureInfo.InvariantCulture)!; }
                catch (Exception ex) when (ex is COMException or TargetInvocationException or InvalidCastException or MissingMemberException) { return null; }
            }
            var enabled = Profile("FirewallEnabled");
            var blockAll = Profile("BlockAllInboundTraffic");
            dynamic dyn = policy;
            list = dyn.Rules;
            var found = new List<FirewallRule.Rule>();
            foreach (dynamic rule in (System.Collections.IEnumerable)list!)
            {
                try
                {
                    // Only block rules are kept, and their names never.
                    if ((int)rule.Action != Block || (int)rule.Direction != Inbound) continue;
                    found.Add(new FirewallRule.Rule(null, (string?)rule.ApplicationName, (string?)rule.LocalPorts, (int)rule.Protocol, (int)rule.Direction,
                        (bool)rule.Enabled, (int)rule.Profiles, (int)rule.Action, null));
                }
                finally { Marshal.ReleaseComObject(rule); }
            }
            return (enabled, blockAll, Blocking(found, port, exe));
        }
        finally
        {
            if (list != null && Marshal.IsComObject(list)) Marshal.ReleaseComObject(list);
            Marshal.ReleaseComObject(policy);
        }
    }

    private static bool? ThirdParty()
    {
        try
        {
            using var searcher = new ManagementObjectSearcher(new ManagementScope(@"\\.\root\SecurityCenter2"), new ObjectQuery("SELECT productState FROM FirewallProduct"),
                new System.Management.EnumerationOptions { Timeout = TimeSpan.FromSeconds(3) });
            var on = false;
            foreach (ManagementObject product in searcher.Get())
                using (product)
                    if (product["productState"] is { } state && ProductOn(Convert.ToUInt32(state, System.Globalization.CultureInfo.InvariantCulture))) on = true;
            return on;
        }
        catch (Exception ex) when (ex is ManagementException or COMException or UnauthorizedAccessException or InvalidCastException or FormatException or OverflowException)
        {
            // Windows Server has no Security Center: unknown, not "none".
            Log.Info("remote-diagnose", "security center: " + ex.GetType().Name);
            return null;
        }
    }
}
