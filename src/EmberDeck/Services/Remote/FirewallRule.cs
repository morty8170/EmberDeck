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
}

/// <summary>
/// The firewall rule phones and tablets need (E7, R11): inbound TCP on the server's port, only on private networks, only
/// from the local subnet, only for this EmberDeck.exe. Read without admin rights (COM <c>HNetCfg.FwPolicy2</c>); added and
/// removed only when the person asks ("Freigeben"; the installer adds it for "for all users"), through
/// <c>%SystemRoot%\System32\netsh.exe</c> by its full path with fixed arguments and a Windows confirmation (UAC), as
/// <see cref="FpsPermission"/> does. A copy with its own data folder (tests, showcase, dev copy) gets its own rule,
/// "EmberDeck Remote Display (test copy)", for its own program path, and only through that button. The server never binds
/// without the rule: Windows would otherwise ask by itself.
/// </summary>
public sealed class FirewallRule : IFirewallRule
{
    public const string RuleName = "EmberDeck Remote Display";
    public const string TestCopyRuleName = RuleName + " (test copy)";
    /// <summary>How long the elevated netsh may take after the prompt.</summary>
    public static readonly TimeSpan Wait = TimeSpan.FromSeconds(60);

    /// <summary>netsh by its full path (a bare name would be looked up in the working directory first).</summary>
    public static string Netsh { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32", "netsh.exe");

    // INetFwRule values (icftypes.h).
    private const int Inbound = 1, Allow = 1, Tcp = 6, PrivateProfile = 2;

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

    /* ---------------- reading ---------------- */

    public bool? Check(int port, string exe)
    {
        try { return Matches(_rules(), port, exe); }
        catch (Exception ex) when (ex is COMException or InvalidCastException or UnauthorizedAccessException or Microsoft.CSharp.RuntimeBinder.RuntimeBinderException)
        {
            Log.Info("firewall", "read: " + ex.GetType().Name);
            return null;
        }
    }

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

    /// <summary>The rules named like ours, read through the firewall's COM interface (no admin rights needed).</summary>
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
                    if (name is not (RuleName or TestCopyRuleName)) continue;
                    found.Add(new Rule(name, (string?)rule.ApplicationName, (string?)rule.LocalPorts, (int)rule.Protocol, (int)rule.Direction,
                        (bool)rule.Enabled, (int)rule.Profiles, (int)rule.Action, (string?)rule.RemoteAddresses));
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

    private long _addDeclinedTicks; // UTC ticks, 0: none

    public DateTimeOffset? AddDeclinedAt
    {
        get
        {
            var ticks = Interlocked.Read(ref _addDeclinedTicks);
            return ticks > 0 ? new DateTimeOffset(ticks, TimeSpan.Zero) : null;
        }
    }

    public async Task<bool> AddAsync(int port, string exe, bool testCopy)
    {
        var code = await RunAsync(AddArguments(port, exe, testCopy));
        // Declined (null) is remembered for the diagnosis; added clears it. A netsh error throws and changes nothing.
        if (code is null) Interlocked.Exchange(ref _addDeclinedTicks, DateTimeOffset.UtcNow.UtcTicks);
        if (code is { } exit && exit != 0) throw new InvalidOperationException("Windows hat die Firewall-Freigabe nicht angelegt.");
        if (code == 0) Interlocked.Exchange(ref _addDeclinedTicks, 0);
        return code == 0;
    }

    public async Task<bool> RemoveAsync(int port, string exe, bool testCopy) => await RunAsync(RemoveArguments(exe, testCopy)) == 0;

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
