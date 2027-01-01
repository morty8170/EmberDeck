using System.Net;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The EmberDeck app on Android as the PC looks after it once it is paired: its Wi-Fi address given over the cable
/// without a new pairing, and what the status and the ready frame say about an older app.</summary>
public sealed partial class RemoteControllerTests
{
    private const string Client = "app 1.0.0 · WebView 124";
    private const string AppId = "dev-AAAAAAAAAAAAAAAAAAAA";
    private static string LanOf(IPAddress address) => "http://" + address + ":47823/";

    /// <summary>The app on the phone on the cable signs in and (unless <paramref name="visible"/> is false) shows the page.</summary>
    private RemoteSession AppSignsIn(string id, bool secure = true, bool visible = true, string? client = Client)
    {
        _clients.Set(id, client);
        var link = new Link();
        var session = new RemoteSession("s" + Guid.NewGuid().ToString("N")[..8], _devices.Find(id)! with { LastClient = client }, link.Send, link.Close, secure: secure, time: new SteppedTime());
        _hub.Add(session);
        if (visible) session.HandleControl(new JsonObject { ["t"] = "vis", ["visible"] = true, ["w"] = 412, ["h"] = 915 });
        return session;
    }

    private static List<string> Taken(List<string> calls) { lock (calls) return [.. calls]; }

    private async Task<(RemoteController Controller, List<string> Calls)> AppOnTheCable(bool lan)
    {
        if (!lan) _firewall.Rule = false;
        var (app, calls) = FakeApp();
        _nextApp = app;
        var (controller, _) = await ReadyToOpen();
        Assert.Equal(lan, controller.Status().Listening);
        return (controller, calls);
    }

    [Fact]
    public async Task An_app_paired_before_the_home_network_was_ready_gets_the_address_without_a_new_pairing()
    {
        // The setup's order on Android: the app over the cable first, then the home network (no firewall rule yet).
        var (controller, calls) = await AppOnTheCable(lan: false);
        Assert.True((await controller.OpenApp("TEST0001"))["ok"]!.GetValue<bool>());
        Assert.DoesNotContain("--es lan", Assert.Single(Taken(calls)));
        Pair(AppId);
        AppSignsIn(AppId);
        await Eventually(() => _devices.Find(AppId)!.AppLan == "", "what the opening carried is kept");
        Assert.Single(Taken(calls));

        // "Freigeben": the server listens in the home network, and the app on the cable hears of it by itself.
        await controller.AddFirewallRule();
        await Eventually(() => _devices.Find(AppId)!.AppLan == LanOf(Home), "the address is given");
        var given = Taken(calls)[^1];
        Assert.Equal(string.Join(' ', AndroidApp.AddressArgs("TEST0001", 47823, LanOf(Home))), given);
        // No pairing code: the app keeps its key, and nothing on the phone can pair with it.
        Assert.DoesNotContain("#pair=", given);
        Assert.False(Assert.Single(controller.Status().Devices).AppAddressOld);
        // Once per address: the app loads its page again and signs in anew.
        AppSignsIn(AppId);
        await Task.Delay(50);
        Assert.Equal(2, Taken(calls).Count);
    }

    [Fact]
    public async Task An_app_that_got_the_address_with_its_pairing_is_left_alone()
    {
        var (controller, calls) = await AppOnTheCable(lan: true);
        await controller.OpenApp("TEST0001");
        Assert.Contains("--es lan " + LanOf(Home), Assert.Single(Taken(calls)), StringComparison.Ordinal);
        Pair(AppId);
        AppSignsIn(AppId);
        await Eventually(() => _devices.Find(AppId)!.AppLan == LanOf(Home), "what the opening carried is kept");
        await Task.Delay(50);
        Assert.Single(Taken(calls));
    }

    [Fact]
    public async Task A_new_address_of_the_pc_reaches_the_app_when_the_phone_is_plugged_in()
    {
        var (controller, calls) = await AppOnTheCable(lan: true);
        Pair(AppId);
        _devices.SetAppLan(AppId, LanOf(Home));
        _clients.Set(AppId, Client);
        Assert.False(Assert.Single(controller.Status().Devices).AppAddressOld);
        _network.Clear();
        _network.Add("{eth}", "Ethernet", HomeNew, NetworkCategory.Private);
        _network.Raise();
        await Eventually(() => controller.Status().Address == HomeNew.ToString(), "on the new address");
        // The phone is away: the status says that the cable helps, and that paired devices look for the old address.
        Assert.True(Assert.Single(controller.Status().Devices).AppAddressOld);
        Assert.NotNull(controller.Status().AddressChangedAt);
        Assert.Empty(Taken(calls));
        // In the background nothing jumps to the front; once it shows EmberDeck, it gets the address.
        var session = AppSignsIn(AppId, visible: false);
        await Task.Delay(50);
        Assert.Empty(Taken(calls));
        session.HandleControl(new JsonObject { ["t"] = "vis", ["visible"] = true });
        await Eventually(() => _devices.Find(AppId)!.AppLan == LanOf(HomeNew), "the new address is given");
        Assert.Contains("--es lan " + LanOf(HomeNew), Assert.Single(Taken(calls)), StringComparison.Ordinal);
        await Eventually(() => controller.Status().AddressChangedAt == null, "nothing asks for a new pairing any more");
        Assert.False(Assert.Single(controller.Status().Devices).AppAddressOld);
    }

    [Fact]
    public async Task A_pc_that_goes_back_and_forth_between_two_addresses_gives_each_change()
    {
        var (controller, calls) = await AppOnTheCable(lan: true);
        Pair(AppId);
        _devices.SetAppLan(AppId, LanOf(Home));
        foreach (var (address, turn) in new[] { (HomeNew, 1), (Home, 2), (HomeNew, 3), (Home, 4) })
        {
            _network.Clear();
            _network.Add("{eth}", "Ethernet", address, NetworkCategory.Private);
            _network.Raise();
            await Eventually(() => controller.Status().Address == address.ToString(), "on address " + turn);
            var session = AppSignsIn(AppId);
            await Eventually(() => _devices.Find(AppId)!.AppLan == LanOf(address), "address given, change " + turn);
            Assert.False(Assert.Single(controller.Status().Devices).AppAddressOld);
            _hub.Remove(session);
            // Signing in again on the same address asks nothing of the phone.
            _hub.Remove(AppSignsIn(AppId));
            await Task.Delay(30);
            Assert.Equal(turn, Taken(calls).Count);
        }
    }

    [Fact]
    public async Task Only_the_one_app_showing_on_the_one_phone_on_the_cable_gets_an_address()
    {
        var (controller, calls) = await AppOnTheCable(lan: true);
        Pair(AppId);
        // Over Wi-Fi, or a browser on the cable: not the app on the cable.
        _hub.Remove(AppSignsIn(AppId, secure: false));
        _hub.Remove(AppSignsIn(AppId, client: null));
        // Two phones on the cable: nothing says on which one the session runs.
        LastBridge.Status = new UsbStatus("ok", "path",
            [new UsbDevice("TEST0001", "device", "Testmodell", Reversed: true), new UsbDevice("TEST0002", "device", "Testmodell", Reversed: true)], true);
        _hub.Remove(AppSignsIn(AppId));
        // EmberDeck's rule does not stand for it (yet).
        LastBridge.Status = new UsbStatus("ok", "path", [new UsbDevice("TEST0001", "device", "Testmodell")], false);
        _hub.Remove(AppSignsIn(AppId));
        await Task.Delay(50);
        Assert.Empty(Taken(calls));
        // An app paired before EmberDeck kept the address: not known, so nothing is claimed; on the cable it gets it once.
        Assert.Null(_devices.Find(AppId)!.AppLan);
        Assert.False(Assert.Single(controller.Status().Devices).AppAddressOld);
        LastBridge.Status = new UsbStatus("ok", "path", [new UsbDevice("TEST0001", "device", "Testmodell", Reversed: true)], true);
        AppSignsIn(AppId);
        await Eventually(() => _devices.Find(AppId)!.AppLan == LanOf(Home), "given once");
        Assert.Single(Taken(calls));
    }

    [Fact]
    public async Task Every_device_hears_of_the_shipped_app_whether_it_updates_itself_or_not()
    {
        // The phone asks for the cable in both cases; only what plugging it in does is different.
        var none = Controller();
        Assert.Null(none.AppForDevices());
        none.Dispose();
        _shipped = new AndroidAppPackage(Path.Combine(_folder, "EmberDeck.apk"), 3) { VersionName = "1.1.0" };
        var controller = Controller(usbEnabled: true);
        Assert.Equal(new RemoteShippedApp(3, true), controller.AppForDevices());
        await controller.SetAppAutoUpdate(false);
        Assert.Equal(new RemoteShippedApp(3, false), controller.AppForDevices());
        // With the USB connection off nothing happens by itself on the cable either.
        await controller.SetAppAutoUpdate(true);
        Assert.Equal(new RemoteShippedApp(3, true), controller.AppForDevices());
        await controller.SetUsb(false);
        Assert.Equal(new RemoteShippedApp(3, false), controller.AppForDevices());
    }

    [Fact]
    public void The_status_names_the_devices_whose_app_is_older_than_the_shipped_one()
    {
        _shipped = new AndroidAppPackage(Path.Combine(_folder, "EmberDeck.apk"), 3) { VersionName = "1.1.0" };
        var controller = Controller();
        Pair(AppId);
        bool Outdated() => Assert.Single(controller.Status().Devices).AppOutdated;
        // A browser (or a device that has not said anything yet).
        Assert.False(Outdated());
        _clients.Set(AppId, Client);
        Assert.True(Outdated());
        _clients.Set(AppId, "app 1.1.0 · WebView 124");
        Assert.False(Outdated());
        _clients.Set(AppId, "app 1.2.0 · WebView 124");
        Assert.False(Outdated());
    }
}
