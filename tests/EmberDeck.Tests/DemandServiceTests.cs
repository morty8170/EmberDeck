using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

public sealed class DemandServiceTests
{
    [Fact]
    public void Remote_release_keeps_panel_lease()
    {
        var demand = new DemandService();
        demand.Set(Holders.Panel, "storage", true);
        demand.Set("remote:a", "storage", true);
        demand.Set("remote:a", "storage", false);
        Assert.True(demand.Active("storage"));
        demand.Release(Holders.Panel);
        Assert.False(demand.Active("storage"));
    }

    [Fact]
    public void Release_ends_every_topic_of_the_holder_only()
    {
        var demand = new DemandService();
        demand.Set("remote:a", "storage", true);
        demand.Set("remote:a", "power", true);
        demand.Set(Holders.Panel, "power", true);
        demand.Release("remote:a");
        Assert.False(demand.Active("storage"));
        Assert.True(demand.Active("power"));
    }

    [Fact]
    public void Leases_expire_per_holder_after_25_seconds()
    {
        var now = DateTimeOffset.UtcNow;
        var demand = new DemandService(() => now);
        demand.Set(Holders.Panel, "network", true);
        now += TimeSpan.FromSeconds(20);
        demand.Set("remote:a", "network", true);
        now += TimeSpan.FromSeconds(10);              // panel lease (25 s) is over, the remote one is not
        Assert.True(demand.Active("network"));
        now += TimeSpan.FromSeconds(20);
        Assert.False(demand.Active("network"));
    }

    [Fact]
    public void Unknown_topic_is_refused()
    {
        Assert.Throws<InvalidDataException>(() => new DemandService().Set(Holders.Panel, "nope", true));
    }

    [Theory]
    [InlineData("preview", Holders.Preview)]
    [InlineData(null, Holders.Panel)]
    public void Interface_requests_hold_for_the_panel_or_its_preview_only(string? requested, string expected)
    {
        // The panel forwards the leases of the device center's preview frame with "holder":"preview"; without a holder
        // the request is the panel's own.
        Assert.Equal(expected, Holders.FromInterface(requested));
    }

    [Theory]
    [InlineData("panel")]
    [InlineData("")]
    [InlineData("Preview")]
    [InlineData("preview ")]
    [InlineData("remote:a")]
    public void Unknown_holder_from_the_interface_is_refused(string requested)
    {
        // Never a fallback to the panel: a wrong holder must not replace the panel's Home Assistant set or end its lease,
        // and a phone's holder ("remote:…") cannot be claimed through the WebView bridge.
        var error = Assert.Throws<InvalidDataException>(() => Holders.FromInterface(requested));
        Assert.Equal("Ungültige Anfrage: holder", error.Message);
    }

    [Fact]
    public void A_new_start_of_the_interface_gives_back_the_preview_leases()
    {
        // There is one preview at a time (holder "preview"). A reload of the page (also after a crash) starts with "init":
        // whatever the old preview frame held ends then instead of waiting for the leases to run out.
        var main = Repository.ReadMainWindow();
        var init = main[main.IndexOf("{ \"init\", _ =>", StringComparison.Ordinal)..];
        Assert.StartsWith("{ \"init\", _ => { ReleasePreviewLeases();", init);
        var release = main[main.IndexOf("private void ReleasePreviewLeases()", StringComparison.Ordinal)..];
        release = release[..release.IndexOf("\n    }", StringComparison.Ordinal)];
        foreach (var call in new[] { "_demand.Release(Holders.Preview);", "_spectrum.Release(Holders.Preview);", "_network.Release(Holders.Preview);", "_haInterest.Release(Holders.Preview);" })
            Assert.Contains(call, release);
    }

    [Fact]
    public void The_host_takes_the_holder_of_lease_commands_from_the_request()
    {
        var main = Repository.ReadMainWindow();
        // The panel's commands name the holder from the request (none = the panel, "preview"); a phone's holder can never
        // come through the WebView bridge.
        foreach (var core in new[] { "SetSpectrum", "SetPing", "SetDemand", "WatchEntities" })
            Assert.Contains(core + "(Holders.FromInterface(Arg.OptStr(args, \"holder\"))", main);
        // Each lease service is set in exactly one place, which takes the holder it is given: the panel's command above,
        // or a device's command through RemoteHostHooks (holder "remote:<session>", RemoteCommandTable).
        foreach (var call in new[] { "_spectrum.Set(", "_network.Ping(", "_demand.Set(", "_haInterest.Set(" })
        {
            var at = main.IndexOf(call, StringComparison.Ordinal);
            Assert.True(at > 0, call);
            Assert.StartsWith(call + "holder, ", main[at..]);
            Assert.Equal(-1, main.IndexOf(call, at + 1, StringComparison.Ordinal));
        }
        var hooks = main[main.IndexOf("private RemoteHostHooks RemoteHooks()", StringComparison.Ordinal)..];
        hooks = hooks[..hooks.IndexOf("\n    }", StringComparison.Ordinal)];
        foreach (var hook in new[] { "Demand = SetDemand", "Spectrum = SetSpectrum", "Ping = SetPing", "Watch = WatchEntities" })
            Assert.Contains(hook, hooks);
    }
}
