using System.ComponentModel;
using System.Diagnostics;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The firewall rule of the phone and tablet display (E7, R11): fixed netsh arguments by full path, private
/// networks and the local subnet only, this program only; read without admin rights.</summary>
public sealed class FirewallRuleTests
{
    private const string Exe = @"C:\Program Files\EmberDeck\EmberDeck.exe";
    private const string CopyExe = @"D:\EmberDeck-dev\EmberDeck.exe";

    private static FirewallRule.Rule Ours(string? name = FirewallRule.RuleName, string? app = Exe, string? ports = "47823", int protocol = 6, int direction = 1,
        bool enabled = true, int profiles = 2, int action = 1, string? remote = "LocalSubnet") => new(name, app, ports, protocol, direction, enabled, profiles, action, remote);

    [Fact]
    public void Netsh_arguments_are_fixed_private_localsubnet()
    {
        Assert.Equal(
            "advfirewall firewall add rule name=\"EmberDeck Remote Display\" dir=in action=allow protocol=TCP localport=47823 profile=private remoteip=localsubnet program=\"C:\\Program Files\\EmberDeck\\EmberDeck.exe\" enable=yes",
            FirewallRule.AddArguments(47823, Exe, testCopy: false));
        // A copy with its own data folder: its own rule name and its own program path.
        Assert.Equal(
            "advfirewall firewall add rule name=\"EmberDeck Remote Display (test copy)\" dir=in action=allow protocol=TCP localport=47900 profile=private remoteip=localsubnet program=\"D:\\EmberDeck-dev\\EmberDeck.exe\" enable=yes",
            FirewallRule.AddArguments(47900, CopyExe, testCopy: true));
        // Removing takes only this copy's rule (name and program), on any port.
        Assert.Equal("advfirewall firewall delete rule name=\"EmberDeck Remote Display\" dir=in program=\"C:\\Program Files\\EmberDeck\\EmberDeck.exe\"",
            FirewallRule.RemoveArguments(Exe, testCopy: false));
        Assert.Equal("advfirewall firewall delete rule name=\"EmberDeck Remote Display (test copy)\" dir=in program=\"D:\\EmberDeck-dev\\EmberDeck.exe\"",
            FirewallRule.RemoveArguments(CopyExe, testCopy: true));
        // netsh by its full path under %SystemRoot%\System32.
        Assert.Equal(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32", "netsh.exe"), FirewallRule.Netsh);
        Assert.True(Path.IsPathFullyQualified(FirewallRule.Netsh));
    }

    [Theory]
    [InlineData(@"C:\Program Files\EmberDeck\Ember""Deck.exe")]   // a quote would end the program= value
    [InlineData(@"\\server\share\EmberDeck.exe")]                // network path
    [InlineData(@"\\?\C:\EmberDeck\EmberDeck.exe")]              // device path
    [InlineData(@"EmberDeck.exe")]                               // not a full path
    [InlineData(@"C:\EmberDeck\EmberDeck.cmd")]                  // not a program
    [InlineData("C:\\EmberDeck\\Ember\nDeck.exe")]               // control character
    [InlineData("")]
    public void Program_paths_that_could_break_out_are_refused(string exe)
    {
        Assert.Throws<InvalidOperationException>(() => FirewallRule.AddArguments(47823, exe, false));
        Assert.Throws<InvalidOperationException>(() => FirewallRule.RemoveArguments(exe, false));
    }

    [Theory]
    [InlineData(1023)]
    [InlineData(65536)]
    [InlineData(0)]
    public void Ports_outside_the_range_are_refused(int port) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => FirewallRule.AddArguments(port, Exe, false));

    [Fact]
    public async Task Adding_runs_netsh_elevated_and_reports_a_declined_prompt()
    {
        ProcessStartInfo? started = null;
        var rule = new FirewallRule(info => { started = info; return Task.FromResult(0); }, () => []);
        Assert.True(await rule.AddAsync(47823, Exe, testCopy: false));
        Assert.NotNull(started);
        Assert.Equal(FirewallRule.Netsh, started!.FileName);
        Assert.Equal(FirewallRule.AddArguments(47823, Exe, false), started.Arguments);
        Assert.Equal("runas", started.Verb);
        Assert.True(started.UseShellExecute);

        // "Nein" in the Windows confirmation: nothing added, no error.
        var declined = new FirewallRule(_ => throw new Win32Exception(1223), () => []);
        Assert.False(await declined.AddAsync(47823, Exe, false));
        Assert.False(await declined.RemoveAsync(47823, Exe, false));

        // netsh failed: said so, in German (English in en-host.ts).
        var failed = new FirewallRule(_ => Task.FromResult(1), () => []);
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => failed.AddAsync(47823, Exe, false));
        Assert.Equal("Windows hat die Firewall-Freigabe nicht angelegt.", error.Message);
        // Removing a rule that is not there is no error.
        Assert.False(await failed.RemoveAsync(47823, Exe, false));
    }

    [Fact]
    public void Only_our_enabled_inbound_private_tcp_rule_for_this_program_counts()
    {
        Assert.True(FirewallRule.Matches([Ours()], 47823, Exe));
        Assert.True(FirewallRule.Matches([Ours(app: @"c:\program files\emberdeck\EMBERDECK.EXE")], 47823, Exe));      // case
        Assert.True(FirewallRule.Matches([Ours(name: FirewallRule.TestCopyRuleName, app: CopyExe)], 47823, CopyExe));
        Assert.True(FirewallRule.Matches([Ours(profiles: 0x7FFFFFFF)], 47823, Exe));                                 // all profiles
        Assert.True(FirewallRule.Matches([Ours(ports: "80,47820-47830")], 47823, Exe));
        Assert.True(FirewallRule.Matches([Ours(ports: "*")], 47823, Exe));

        Assert.False(FirewallRule.Matches([], 47823, Exe));
        Assert.False(FirewallRule.Matches([Ours(name: "Some other rule")], 47823, Exe));
        Assert.False(FirewallRule.Matches([Ours(app: CopyExe)], 47823, Exe));             // another copy's rule
        Assert.False(FirewallRule.Matches([Ours(ports: "47824")], 47823, Exe));           // another port
        Assert.False(FirewallRule.Matches([Ours(enabled: false)], 47823, Exe));
        Assert.False(FirewallRule.Matches([Ours(direction: 2)], 47823, Exe));             // outbound
        Assert.False(FirewallRule.Matches([Ours(action: 0)], 47823, Exe));                // block
        Assert.False(FirewallRule.Matches([Ours(protocol: 17)], 47823, Exe));             // UDP
        Assert.False(FirewallRule.Matches([Ours(profiles: 4)], 47823, Exe));              // public only
        Assert.False(FirewallRule.Matches([Ours(app: null)], 47823, Exe));                // any program
        Assert.False(FirewallRule.Matches([Ours(ports: null)], 47823, Exe));
    }

    [Fact]
    public void Each_dev_executable_and_port_needs_its_own_rule()
    {
        var rule = new FirewallRule(_ => throw new InvalidOperationException("Read only"), () =>
            [Ours(), Ours(name: FirewallRule.TestCopyRuleName, app: CopyExe, ports: "47900")]);
        Assert.True(rule.Check(47823, Exe));
        Assert.True(rule.Check(47900, CopyExe));
        Assert.False(rule.Check(47823, CopyExe));
        Assert.False(rule.Check(47900, @"D:\EmberDeck-dev-v2\EmberDeck.exe"));
    }

    [Fact]
    public void A_rule_of_our_name_that_lets_any_address_in_is_not_ours()
    {
        // remoteip=localsubnet is part of the rule (R11): one of the same name with remoteip=any (or a list beside the
        // subnet) must not count as "ok" – the status says "missing" and "Freigeben" adds the right one.
        Assert.True(FirewallRule.Matches([Ours(remote: "LocalSubnet")], 47823, Exe));
        Assert.True(FirewallRule.Matches([Ours(remote: "localsubnet")], 47823, Exe));
        Assert.False(FirewallRule.Matches([Ours(remote: "*")], 47823, Exe));
        Assert.False(FirewallRule.Matches([Ours(remote: "LocalSubnet,192.0.2.0/24")], 47823, Exe));
        Assert.False(FirewallRule.Matches([Ours(remote: "198.51.100.0/24")], 47823, Exe));
        Assert.False(FirewallRule.Matches([Ours(remote: "")], 47823, Exe));
        Assert.False(FirewallRule.Matches([Ours(remote: null)], 47823, Exe));
        // Beside a wrong one, a right one still counts.
        Assert.True(FirewallRule.Matches([Ours(remote: "*"), Ours()], 47823, Exe));
    }

    [Fact]
    public void An_unreadable_firewall_is_unknown_not_missing()
    {
        var rule = new FirewallRule(_ => Task.FromResult(0), () => throw new System.Runtime.InteropServices.COMException("no access"));
        Assert.Null(rule.Check(47823, Exe));
        Assert.True(new FirewallRule(_ => Task.FromResult(0), () => [Ours()]).Check(47823, Exe));
        Assert.False(new FirewallRule(_ => Task.FromResult(0), () => []).Check(47823, Exe));
    }

    [Fact]
    public void The_real_firewall_can_be_read_without_admin_rights()
    {
        // Reads this PC's rules through HNetCfg.FwPolicy2 (read only). Whatever is there, the answer is a yes or a no;
        // null would mean the COM path does not work. Skipped where the firewall service does not run (some CI images).
        using (var services = new System.Management.ManagementObjectSearcher("SELECT State FROM Win32_Service WHERE Name = 'MpsSvc'"))
        {
            using var found = services.Get();
            if (!found.Cast<System.Management.ManagementBaseObject>().Any(s => s["State"] as string == "Running")) return;
        }
        Assert.NotNull(new FirewallRule().Check(47823, Exe));
    }
}
