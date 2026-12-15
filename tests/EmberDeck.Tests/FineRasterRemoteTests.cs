using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The fine raster (24 × 12, 0.30.0) on a phone or tablet: a page keeps its mark, so the device reads its places
/// in the right raster. Without it the places would be checked against 12 × 6 there.</summary>
public sealed class FineRasterRemoteTests
{
    private static readonly RemoteScopes All = Enum.GetValues<RemoteScopes>().Aggregate((a, b) => a | b);

    private static JsonObject ProfileWith(JsonNode fine) => new()
    {
        ["version"] = 1,
        ["layouts"] = new JsonObject
        {
            ["standard"] = new JsonArray(
                new JsonObject { ["id"] = "p1", ["name"] = "Fine", ["fine"] = fine, ["widgets"] = new JsonArray(
                    new JsonObject { ["id"] = "w1", ["kind"] = "clock", ["x"] = 0, ["y"] = 0, ["w"] = 6, ["h"] = 3, ["config"] = new JsonObject() }) },
                new JsonObject { ["id"] = "p2", ["name"] = "Coarse", ["widgets"] = new JsonArray() }),
        },
        ["settings"] = new JsonObject { ["columns"] = 24 },
    };

    [Fact]
    public void AFinePageKeepsItsMarkAndItsPlaces()
    {
        var pages = RemoteProjection.Profile(ProfileWith(true), All, new RemoteHandles(), "/m/CAP", null)["layouts"]!["standard"]!.AsArray();
        Assert.True(pages[0]!["fine"]!.GetValue<bool>());
        Assert.Equal(3, pages[0]!["widgets"]![0]!["h"]!.GetValue<int>());
        Assert.False(pages[1]!.AsObject().ContainsKey("fine"));
    }

    [Theory]
    [InlineData(false)]
    [InlineData("yes")]
    public void OnlyTrueMarksAPageFine(object value)
    {
        var mark = value is bool b ? JsonValue.Create(b) : JsonValue.Create((string)value);
        var pages = RemoteProjection.Profile(ProfileWith(mark), All, new RemoteHandles(), "/m/CAP", null)["layouts"]!["standard"]!.AsArray();
        Assert.False(pages[0]!.AsObject().ContainsKey("fine"));
    }
}
