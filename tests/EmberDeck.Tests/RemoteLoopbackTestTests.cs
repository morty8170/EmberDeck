#if DEBUG
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The end-to-end test switch of the phone and tablet display (RemoteLoopbackTest, Debug builds only): only in a
/// copy with its own data folder, only a valid port, 127.0.0.1 without LAN or adb, and the first choice a person would
/// make when a pairing is confirmed.</summary>
public sealed class RemoteLoopbackTestTests
{
    [Fact]
    public void The_switch_works_only_with_its_own_data_folder_and_a_valid_port()
    {
        Assert.Equal(47901, RemoteLoopbackTest.Port(["--data-dir=x", "--remote-loopback-test=47901"], isolated: true));
        // The normal data folder: never, whatever the switch says.
        Assert.Null(RemoteLoopbackTest.Port(["--remote-loopback-test=47901"], isolated: false));
        foreach (var bad in new[] { "--remote-loopback-test=80", "--remote-loopback-test=70000", "--remote-loopback-test=+47901", "--remote-loopback-test= 47901",
            "--remote-loopback-test=47901x", "--remote-loopback-test=", "--remote-loopback-test", "--REMOTE-LOOPBACK-TEST=47901" })
            Assert.Null(RemoteLoopbackTest.Port([bad], isolated: true));
        Assert.Null(RemoteLoopbackTest.Port([], isolated: true));
    }

    [Fact]
    public void The_test_copy_listens_on_loopback_only_without_adb()
    {
        var config = RemoteLoopbackTest.Config(47901);
        Assert.Equal(RemoteUsage.Both, config.Usage);
        Assert.True(config.Enabled);
        Assert.True(config.UsbEnabled);
        Assert.Equal(47901, config.Port);
        Assert.Null(config.Adb);
        var network = new RemoteLoopbackTest.NoLan();
        Assert.Empty(network.LanAddresses());
        Assert.Equal(NetworkCategory.Unknown, network.CategoryFor(System.Net.IPAddress.Loopback));
        var usb = new RemoteLoopbackTest.NoAdb();
        usb.Check(); usb.Start();
        Assert.False(usb.Running);
        Assert.Equal("unknown", usb.Status.Adb);
        Assert.Empty(usb.Status.Devices);
    }

    [Fact]
    public void A_pairing_gets_the_first_choice_of_the_dialog()
    {
        var first = RemoteLoopbackTest.Confirm([new RemotePairPrompt.LayoutOption("phone-1", "Testhandy"), new RemotePairPrompt.LayoutOption("phone-2", "Zweites")]);
        Assert.Equal(RemoteTier.View, first.Tier);
        Assert.Equal("phone-1", first.LayoutChoice);
        Assert.Null(RemoteLoopbackTest.Confirm([]).LayoutChoice);
    }

    [Fact]
    public void The_host_uses_the_switch_only_inside_debug_blocks()
    {
        var window = Repository.ReadMainWindow();
        var release = System.Text.RegularExpressions.Regex.Replace(window, @"(?s)#if DEBUG\b.*?(?=#else\b|#elif\b|#endif\b)", "");
        Assert.Contains("RemoteLoopbackTest.Port(_args, AppPaths.Isolated)", window);
        Assert.DoesNotContain("RemoteLoopbackTest", release);
        Assert.DoesNotContain("_remoteLoopbackTest", release);
        Assert.StartsWith("#if DEBUG", Repository.Read("src/EmberDeck/Services/Remote/RemoteLoopbackTest.cs"));
    }
}
#endif
