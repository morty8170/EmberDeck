using System.Net;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

public sealed class NetworkTargetTests
{
    private static IPAddress Of(string? target) =>
        NetworkService.TargetOf(new JsonObject { ["settings"] = target == null ? new JsonObject() : new JsonObject { ["pingTarget"] = target } });

    [Theory]
    [InlineData("8.8.8.8")]
    [InlineData("203.0.113.7")]
    [InlineData("2606:4700:4700::1111")]
    public void A_chosen_address_is_the_ping_target(string target) => Assert.Equal(IPAddress.Parse(target), Of(target));

    [Theory]
    [InlineData(null)]
    [InlineData("example.com")]
    [InlineData("1")]
    [InlineData("0.0.0.0")]
    [InlineData("255.255.255.255")]
    [InlineData("224.0.0.1")]
    [InlineData("::")]
    public void Anything_else_pings_the_default(string? target) => Assert.Equal(IPAddress.Parse("1.1.1.1"), Of(target));

    [Fact]
    public void A_target_that_is_not_text_pings_the_default() =>
        Assert.Equal(IPAddress.Parse("1.1.1.1"), NetworkService.TargetOf(JsonNode.Parse("""{"settings":{"pingTarget":5}}""")));
}
