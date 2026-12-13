using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

public sealed class HaInterestTests
{
    [Fact]
    public void Ha_interest_is_union()
    {
        var interest = new HaInterest();
        Assert.Null(interest.Union());                // nobody said anything: all entities go out
        interest.Set(Holders.Panel, ["light.desk"]);
        interest.Set("remote:a", ["switch.fan", "light.desk"]);
        Assert.Equal(["light.desk", "switch.fan"], interest.Union()!.Order());
        interest.Set(Holders.Panel, []);              // a new watch replaces only the holder's own set
        Assert.Equal(["light.desk", "switch.fan"], interest.Union()!.Order());
        interest.Release("remote:a");
        Assert.Empty(interest.Union()!);
    }
}
