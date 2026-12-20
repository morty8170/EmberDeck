using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;

namespace EmberDeck.Services.Remote;

/// <summary>The Windows Firewall rule of the phone and tablet display (<see cref="FirewallRule"/>; tests use a fake).</summary>
public interface IFirewallRule
{
    /// <summary>Our rule lets phones and tablets in: true, false, or null when the firewall cannot be read.</summary>
    bool? Check(int port, string exe);
    /// <summary>Adds the rule (UAC prompt). False when the prompt was declined.</summary>
    Task<bool> AddAsync(int port, string exe, bool testCopy);
    /// <summary>Removes this copy's rule (UAC prompt). False when the prompt was declined or there was none.</summary>
    Task<bool> RemoveAsync(int port, string exe, bool testCopy);
    /// <summary>When the last "Freigeben" ended with a declined (or closed) Windows prompt; null after a rule was added
    /// and before any attempt. The diagnosis says "uac-declined" from it (firewall-rule).</summary>
    DateTimeOffset? AddDeclinedAt => null;

    /// <summary>The remote access's own rule ("EmberDeck Remote Access (VPN)") lets the tailnet in: true, false, or null when
    /// the firewall cannot be read (a fake without it: unknown).</summary>
    bool? CheckVpn(int port, string exe) => null;
    /// <summary>Adds the VPN rule (UAC prompt). False when the prompt was declined.</summary>
    Task<bool> AddVpnAsync(int port, string exe, bool testCopy) => Task.FromResult(false);
    /// <summary>Removes this copy's VPN rule (UAC prompt). False when the prompt was declined or there was none.</summary>
    Task<bool> RemoveVpnAsync(int port, string exe, bool testCopy) => Task.FromResult(false);
    /// <summary>Like <see cref="AddDeclinedAt"/>, for the VPN rule.</summary>
    DateTimeOffset? VpnAddDeclinedAt => null;
}

/// <summary>
/// The firewall rule phones and tablets need (E7, R11): inbound TCP on the server's port, only on private networks, only
/// from the local subnet, only for this EmberDeck.exe. Read without admin rights (COM <c>HNetCfg.FwPolicy2</c>); added and
/// removed only when the person asks ("Freigeben"; the installer adds it for "for all users"), through
/// <c>%SystemRoot%\System32\netsh.exe</c> by its full path with fixed arguments and a Windows confirmation (UAC), as
/// <see cref="FpsPermission"/> does. A copy with its own data folder (tests, showcase, dev copy) gets its own rule,
/// "EmberDeck Remote Display (test copy)", for its own program path, and only through that button. The server never binds
/// without the rule: Windows would otherwise ask by itself.
/// <para>The optional remote access over a private VPN ("Fernzugriff") has a rule of its own, "EmberDeck Remote Access
/// (VPN)": inbound TCP on the same port for this EmberDeck.exe, only to and from the tailnet ranges (local and remote
/// addresses 100.64/10 and fd7a:115c:a1e0::/48), on private and public networks – Windows often calls the Tailscale
/// adapter "Öffentlich", and the address limits make the profile irrelevant for anyone outside the tailnet. Added and
/// removed only through its own button (never by the installer, which only removes it on uninstall); the VPN listener
/// never binds without it. Each rule is matched on its own (<see cref="Matches"/>, <see cref="MatchesVpn"/>).</para>
/// </summary>
public sealed class FirewallRule : IFirewallRule
{
    public const string RuleName = "EmberDeck Remote Display";
    public const string TestCopyRuleName = RuleName + " (test copy)";
    /// <summary>The remote access's rule (and the one of a copy with its own data folder).</summary>
    public const string VpnRuleName = "EmberDeck Remote Access (VPN)";
    public const string VpnTestCopyRuleName = VpnRuleName + " (test copy)";
    /// <summary>The tailnet ranges as netsh writes them (RemoteSecurity.IsTailnetAddress).</summary>
    public const string TailnetRanges = "100.64.0.0/10,fd7a:115c:a1e0::/48";
    /// <summary>How long the elevated netsh may take after the prompt.</summary>
    public static readonly TimeSpan Wait = TimeSpan.FromSeconds(60);

    /// <summary>netsh by its full path (a bare name would be looked up in the working directory first).</summary>
    public static string Netsh { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32", "netsh.exe");

    // INetFwRule values (icftypes.h).
    private const int Inbound = 1, Allow = 1, Tcp = 6, PrivateProfile = 2, PublicProfile = 4;

    /// <summary>A firewall rule as far as it matters here (pure input of <see cref="Matches"/> and of the diagnosis's
    /// block-rule count). <paramref name="RemoteAddresses"/>: the rule's remote addresses as the firewall names them
    /// ("LocalSubnet" for <c>remoteip=localsubnet</c>, "*" for any); <paramref name="LocalAddresses"/> likewise ("*" for
    /// any), <paramref name="ServiceName"/> the service it is limited to (empty: none), <paramref name="InterfaceTypes"/>
    /// "All" or a list of "Lan", "Wireless", "RemoteAccess". Null: not read.</summary>
    internal sealed record Rule(string? Name, string? Application, string? LocalPorts, int Protocol, int Direction, bool Enabled, int Profiles, int Action,
        string? RemoteAddresses, string? LocalAddresses = null, string? ServiceName = null, string? InterfaceTypes = null);

    private readonly Func<ProcessStartInfo, Task<int>> _start;
    private readonly Func<IReadOnlyList<Rule>> _rules;

    public FirewallRule() : this(Start, ReadRules) { }

    /// <param name="start">Starts a process and returns its exit code (throws like Process.Start: Win32Exception 1223
    /// when the prompt is declined).</param>
    /// <param name="rules">The firewall's rules named like ours.</param>
    internal FirewallRule(Func<ProcessStartInfo, Task<int>> start, Func<IReadOnlyList<Rule>> rules) => (_start, _rules) = (start, rules);

    public static string Name(bool testCopy) => testCopy ? TestCopyRuleName : RuleName;

    /// <summary>The VPN rule's name for this copy.</summary>
    public static string VpnName(bool testCopy) => testCopy ? VpnTestCopyRuleName : VpnRuleName;

    /* ---------------- reading ---------------- */

    public bool? Check(int port, string exe) => Read(rules => Matches(rules, port, exe));

    public bool? CheckVpn(int port, string exe) => Read(rules => MatchesVpn(rules, port, exe));

    private bool? Read(Func<IReadOnlyList<Rule>, bool> match)
    {
        try { return match(_rules()); }
        catch (Exception ex) when (ex is COMException or InvalidCastException or UnauthorizedAccessException or Microsoft.CSharp.RuntimeBinder.RuntimeBinderException)
        {
            Log.Info("firewall", "read: " + ex.GetType().Name);
            return null;
        }
    }

    /// <summary>One of the remote access's rules (either name) lets TCP on <paramref name="port"/> in for exactly
    /// <paramref name="exe"/>, enabled, on private and public networks, and only between tailnet addresses: every remote
    /// and every local address it names lies in 100.64/10 or fd7a:115c:a1e0::/48 (<see cref="TailnetOnly"/>; "*", a
    /// keyword or anything beside them is not ours). The LAN rule never counts here, nor this one for the LAN.</summary>
    internal static bool MatchesVpn(IEnumerable<Rule> rules, int port, string exe) => rules.Any(r =>
        r.Name is VpnRuleName or VpnTestCopyRuleName && r.Enabled && r.Direction == Inbound && r.Action == Allow && r.Protocol == Tcp
        && (r.Profiles & (PrivateProfile | PublicProfile)) == (PrivateProfile | PublicProfile) && SameProgram(r.Application, exe) && PortListed(r.LocalPorts, port)
        && TailnetOnly(r.RemoteAddresses) && TailnetOnly(r.LocalAddresses));

    /// <summary>A non-empty address list of which every part is an address, range or subnet inside the tailnet ranges (as
    /// the firewall lists them: "address/255.192.0.0", "fd7a:115c:a1e0::/48", "first-last"); "*", "LocalSubnet" and
    /// the other keywords are not.</summary>
    internal static bool TailnetOnly(string? addresses) =>
        addresses?.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries) is { Length: > 0 } parts
        && parts.All(p => Checks.FirewallProbe.TryRange(p, out var family, out var low, out var high) && InTailnet(family, low, high));

    /// <summary>The two ranges of <see cref="TailnetRanges"/> as first and last address.</summary>
    private static readonly (System.Net.Sockets.AddressFamily Family, UInt128 Low, UInt128 High)[] Tailnets = [.. TailnetRanges.Split(',').Select(Range)];

    private static (System.Net.Sockets.AddressFamily, UInt128, UInt128) Range(string subnet) =>
        Checks.FirewallProbe.TryRange(subnet, out var family, out var low, out var high) ? (family, low, high) : throw new System.Diagnostics.UnreachableException();

    private static bool InTailnet(System.Net.Sockets.AddressFamily family, UInt128 low, UInt128 high) =>
        Tailnets.Any(t => t.Family == family && low >= t.Low && high <= t.High);

    /// <summary>One of our rules (either name) lets TCP on <paramref name="port"/> in for exactly <paramref name="exe"/>,
    /// enabled, on private networks, from the local subnet only. A rule of the same name that lets any address in
    /// (<c>remoteip=any</c>, a list beside the subnet) is not ours: the status says "missing" and "Freigeben" adds the
    /// right one.</summary>
    internal static bool Matches(IEnumerable<Rule> rules, int port, string exe) => rules.Any(r =>
        r.Name is RuleName or TestCopyRuleName && r.Enabled && r.Direction == Inbound && r.Action == Allow && r.Protocol == Tcp
        && (r.Profiles & PrivateProfile) != 0 && SameProgram(r.Application, exe) && PortListed(r.LocalPorts, port) && LocalSubnetOnly(r.RemoteAddresses));

    /// <summary>"LocalSubnet" (any case), nothing else beside it.</summary>
    internal static bool LocalSubnetOnly(string? remote) =>
        remote?.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries) is { Length: > 0 } parts
        && parts.All(p => string.Equals(p, "LocalSubnet", StringComparison.OrdinalIgnoreCase));

    /// <summary>"47823", "47820-47830", "80,47823" or "*".</summary>
    internal static bool PortListed(string? ports, int port)
    {
        if (string.IsNullOrWhiteSpace(ports)) return false;
        foreach (var part in ports.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            if (part == "*") return true;
            var dash = part.IndexOf('-');
            if (dash < 0 ? int.TryParse(part, NumberStyles.None, CultureInfo.InvariantCulture, out var single) && single == port
                : int.TryParse(part[..dash], NumberStyles.None, CultureInfo.InvariantCulture, out var low)
                  && int.TryParse(part[(dash + 1)..], NumberStyles.None, CultureInfo.InvariantCulture, out var high) && port >= low && port <= high)
                return true;
        }
        return false;
    }

    internal static bool SameProgram(string? application, string exe)
    {
        if (string.IsNullOrWhiteSpace(application)) return false;
        try { return string.Equals(Path.GetFullPath(Environment.ExpandEnvironmentVariables(application)), Path.GetFullPath(exe), StringComparison.OrdinalIgnoreCase); }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException) { return false; }
    }

    /// <summary>The rules named like ours (the LAN rule and the remote access's VPN rule), read through the firewall's COM
    /// interface (no admin rights needed).</summary>
    private static IReadOnlyList<Rule> ReadRules()
    {
        var type = Type.GetTypeFromProgID("HNetCfg.FwPolicy2", throwOnError: true)!;
        dynamic policy = Activator.CreateInstance(type)!;
        dynamic? rules = null;
        var found = new List<Rule>();
        try
        {
            rules = policy.Rules;
            foreach (dynamic rule in rules)
            {
                try
                {
                    string? name = rule.Name;
                    if (name is not (RuleName or TestCopyRuleName or VpnRuleName or VpnTestCopyRuleName)) continue;
                    found.Add(new Rule(name, (string?)rule.ApplicationName, (string?)rule.LocalPorts, (int)rule.Protocol, (int)rule.Direction,
                        (bool)rule.Enabled, (int)rule.Profiles, (int)rule.Action, (string?)rule.RemoteAddresses, (string?)rule.LocalAddresses));
                }
                finally { Marshal.ReleaseComObject(rule); }
            }
        }
        finally
        {
            if (rules != null) Marshal.ReleaseComObject(rules);
            Marshal.ReleaseComObject(policy);
        }
        return found;
    }

    /* ---------------- adding and removing ---------------- */

    /// <summary>The fixed netsh arguments that add the rule (R11).</summary>
    internal static string AddArguments(int port, string exe, bool testCopy) =>
        $"advfirewall firewall add rule name=\"{Name(testCopy)}\" dir=in action=allow protocol=TCP localport={CheckedPort(port)} profile=private remoteip=localsubnet program=\"{CheckedExe(exe)}\" enable=yes";

    /// <summary>The fixed netsh arguments that remove this copy's rule (any port; another copy's rule of the same name stays).</summary>
    internal static string RemoveArguments(string exe, bool testCopy) =>
        $"advfirewall firewall delete rule name=\"{Name(testCopy)}\" dir=in program=\"{CheckedExe(exe)}\"";

    /// <summary>The fixed netsh arguments that add the remote access's rule: inbound TCP on the port, this program, only
    /// between tailnet addresses (local and remote), on private and public networks (Windows often calls the Tailscale
    /// adapter "Öffentlich"; the address limits keep everyone outside the tailnet out on any profile).</summary>
    internal static string AddVpnArguments(int port, string exe, bool testCopy) =>
        $"advfirewall firewall add rule name=\"{VpnName(testCopy)}\" dir=in action=allow protocol=TCP localport={CheckedPort(port)} profile=private,public localip={TailnetRanges} remoteip={TailnetRanges} program=\"{CheckedExe(exe)}\" enable=yes";

    /// <summary>The fixed netsh arguments that remove this copy's VPN rule (any port; the LAN rule stays).</summary>
    internal static string RemoveVpnArguments(string exe, bool testCopy) =>
        $"advfirewall firewall delete rule name=\"{VpnName(testCopy)}\" dir=in program=\"{CheckedExe(exe)}\"";

    private long _addDeclinedTicks, _vpnDeclinedTicks; // UTC ticks, 0: none

    public DateTimeOffset? AddDeclinedAt => Declined(ref _addDeclinedTicks);

    public DateTimeOffset? VpnAddDeclinedAt => Declined(ref _vpnDeclinedTicks);

    private static DateTimeOffset? Declined(ref long field)
    {
        var ticks = Interlocked.Read(ref field);
        return ticks > 0 ? new DateTimeOffset(ticks, TimeSpan.Zero) : null;
    }

    public Task<bool> AddAsync(int port, string exe, bool testCopy) => AddRuleAsync(AddArguments(port, exe, testCopy), vpn: false);

    public Task<bool> AddVpnAsync(int port, string exe, bool testCopy) => AddRuleAsync(AddVpnArguments(port, exe, testCopy), vpn: true);

    /// <summary>Runs an add and remembers a declined prompt for the diagnosis (per rule); added clears it. A netsh error
    /// throws and changes nothing.</summary>
    private async Task<bool> AddRuleAsync(string arguments, bool vpn)
    {
        var code = await RunAsync(arguments);
        if (code is null)
        {
            if (vpn) Interlocked.Exchange(ref _vpnDeclinedTicks, DateTimeOffset.UtcNow.UtcTicks);
            else Interlocked.Exchange(ref _addDeclinedTicks, DateTimeOffset.UtcNow.UtcTicks);
        }
        if (code is { } exit && exit != 0) throw new InvalidOperationException("Windows hat die Firewall-Freigabe nicht angelegt.");
        if (code == 0)
        {
            if (vpn) Interlocked.Exchange(ref _vpnDeclinedTicks, 0);
            else Interlocked.Exchange(ref _addDeclinedTicks, 0);
        }
        return code == 0;
    }

    public async Task<bool> RemoveAsync(int port, string exe, bool testCopy) => await RunAsync(RemoveArguments(exe, testCopy)) == 0;

    public async Task<bool> RemoveVpnAsync(int port, string exe, bool testCopy) => await RunAsync(RemoveVpnArguments(exe, testCopy)) == 0;

    /// <summary>Runs netsh elevated; null when the prompt was declined.</summary>
    private async Task<int?> RunAsync(string arguments)
    {
        var info = new ProcessStartInfo(Netsh, arguments) { UseShellExecute = true, Verb = "runas", WindowStyle = ProcessWindowStyle.Hidden };
        Task<int> exit;
        try { exit = _start(info); }
        catch (System.ComponentModel.Win32Exception ex) when (ex.NativeErrorCode == 1223) { return null; }
        catch (System.ComponentModel.Win32Exception ex)
        {
            Log.Error("firewall", ex);
            throw new InvalidOperationException("Windows konnte die Firewall-Freigabe nicht anfragen.");
        }
        try { return await exit.WaitAsync(Wait); }
        catch (TimeoutException) { throw new InvalidOperationException("Die Firewall-Freigabe hat nicht rechtzeitig geantwortet."); }
    }

    private static int CheckedPort(int port) => RemoteConfig.ValidPort(port) ? port : throw new ArgumentOutOfRangeException(nameof(port));

    /// <summary>A full local path to an .exe that cannot break out of its quotes (no quote, no control character, no
    /// network or device path).</summary>
    internal static string CheckedExe(string exe)
    {
        var fine = !string.IsNullOrEmpty(exe) && exe.Length < 260 && Path.IsPathFullyQualified(exe) && !exe.StartsWith(@"\\", StringComparison.Ordinal)
            && exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && !exe.Any(c => c == '"' || char.IsControl(c));
        return fine ? exe : throw new InvalidOperationException("Der Programmpfad von EmberDeck ist für die Firewall-Freigabe ungeeignet.");
    }

    /// <summary>Not async: an error of Process.Start (prompt declined) has to reach the caller right away.</summary>
    private static Task<int> Start(ProcessStartInfo info)
    {
        var process = Process.Start(info) ?? throw new InvalidOperationException("Windows konnte die Firewall-Freigabe nicht anfragen.");
        return Finished(process);
        static async Task<int> Finished(Process process)
        {
            using (process) { await process.WaitForExitAsync(); return process.ExitCode; }
        }
    }
}
