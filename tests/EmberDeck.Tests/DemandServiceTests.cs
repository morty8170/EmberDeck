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
}
