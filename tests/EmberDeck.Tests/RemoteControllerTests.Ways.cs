using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>A shortcut a device started ends when the way it came in by (home network, cable, VPN) is switched off at the PC.
/// A connection that is only lost ends nothing: a phone that goes to sleep closes it, too.</summary>
public sealed partial class RemoteControllerTests
{
    private const string Lan = RemoteListeners.Lan, Cable = RemoteListeners.Loopback, Vpn = RemoteListeners.Vpn;

    private async Task<RemoteController> AllWaysOn()
    {
        var controller = Controller(usbEnabled: true);
        await controller.Start();
        await controller.SetVpn(true);
        return controller;
    }

    [Theory]
    [InlineData(Lan)]
    [InlineData(Cable)]
    [InlineData(Vpn)]
    public async Task Switching_phones_and_tablets_off_ends_every_way(string way)
    {
        var controller = await AllWaysOn();
        var on = controller.StaysOn(way);
        Assert.True(on());
        await controller.SetEnabled(false); // settings switch and notification area
        Assert.False(on());
        Assert.False(controller.StaysOn(way)()); // a command that slipped in just then
        // On again a moment later: what ran before does not come back to life, what starts now runs.
        await controller.SetEnabled(true);
        Assert.False(on());
        on = controller.StaysOn(way);
        Assert.True(on());
        await controller.Configure(null, false, null, null, false);
        Assert.False(on());
        await controller.Configure(null, false, null, null, true);
        on = controller.StaysOn(way);
        await controller.ApplyUsage(RemoteUsage.Panel); // "only the panel"
        Assert.False(on());
        await controller.ApplyUsage(RemoteUsage.Both);
        on = controller.StaysOn(way);
        Assert.True(on());
        await controller.StopAsync("update"); // EmberDeck ends or is replaced
        Assert.False(on());
        await controller.Restart();
        Assert.False(on());
        Assert.True(controller.StaysOn(way)());
    }

    [Fact]
    public async Task Switching_one_way_off_ends_only_what_came_in_by_it()
    {
        var controller = await AllWaysOn();
        Func<bool> lan = controller.StaysOn(Lan), cable = controller.StaysOn(Cable), vpn = controller.StaysOn(Vpn);
        await controller.SetUsb(false);
        Assert.Equal((true, false, true), (lan(), cable(), vpn()));
        await controller.SetVpn(false);
        Assert.Equal((true, false, false), (lan(), cable(), vpn()));
        // Taking back what Windows' firewall lets in closes that way, too.
        await controller.RemoveFirewallRule();
        Assert.False(lan());
        await controller.SetVpn(true);
        vpn = controller.StaysOn(Vpn);
        await controller.RemoveVpnFirewallRule();
        Assert.False(vpn());
    }

    [Fact]
    public async Task A_lost_connection_or_another_address_ends_nothing()
    {
        var controller = await AllWaysOn();
        Func<bool>[] ways = [controller.StaysOn(Lan), controller.StaysOn(Cable), controller.StaysOn(Vpn)];
        _network.Clear();
        await controller.NetworkChanged();
        Assert.False(_server.Listening);
        Assert.All(ways, on => Assert.True(on()));
        _network.Add("{eth}", "Ethernet", HomeNew, NetworkCategory.Private);
        await controller.NetworkChanged();
        await controller.Restart();
        await controller.Configure(RemoteConfig.DefaultPort + 1, true, "{eth}", false, null);
        await controller.SetEnabled(true); // on already
        Assert.True(_server.Listening);
        Assert.All(ways, on => Assert.True(on()));
    }
}