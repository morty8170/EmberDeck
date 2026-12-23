using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>What a phone or tablet may say about its screen (DeviceScreen): numbers within what such a device can have, the
/// page for each way it is held, and nothing else. For the preview on the PC only.</summary>
public sealed class DeviceScreenTests
{
    private static JsonObject Json(string text) => JsonNode.Parse(text)!.AsObject();
    private const string Edges = "\"top\":59,\"right\":0,\"bottom\":34,\"left\":0";
    private static readonly ScreenSide Upright = new(393, 852, 59, 0, 34, 0), Turned = new(852, 393, 0, 59, 21, 59);

    [Fact]
    public void A_report_says_the_whole_screen_and_the_page_as_it_is_held()
    {
        Assert.Equal(new DeviceScreen(393, 852, false) { Portrait = Upright }, DeviceScreen.Read(Json($$"""{"w":393,"h":852,{{Edges}},"bars":false}"""), 393, 852));
        // Android turns its screen with the page, iOS never: the same screen either way, the page says how it is held.
        foreach (var size in new[] { "\"w\":393,\"h\":852", "\"w\":852,\"h\":393" })
            Assert.Equal(new DeviceScreen(393, 852, false) { Landscape = Turned },
                DeviceScreen.Read(Json($$"""{{{size}},"top":0,"right":59,"bottom":21,"left":59,"bars":false}"""), 852, 393));
        // Between a browser's bars, and a page laid out for a computer (980 px, shown smaller on the phone).
        Assert.Equal(new DeviceScreen(393, 852, true) { Portrait = new(393, 659, 0, 0, 0, 0) },
            DeviceScreen.Read(Json("""{"w":393,"h":852,"top":0,"right":0,"bottom":0,"left":0,"bars":true}"""), 393, 659));
        Assert.Equal(new DeviceScreen(393, 852, true) { Portrait = new(980, 1643, 0, 0, 0, 0) },
            DeviceScreen.Read(Json("""{"w":393,"h":852,"top":0,"right":0,"bottom":0,"left":0,"bars":true}"""), 980, 1643));
    }

    [Theory]
    // Not the shape.
    [InlineData("null", 393, 852)]
    [InlineData("[393,852]", 393, 852)]
    [InlineData("{\"w\":393,\"h\":852,\"bars\":false}", 393, 852)]
    [InlineData("{\"w\":393,\"h\":852,\"top\":59,\"right\":0,\"bottom\":34,\"left\":0}", 393, 852)]
    [InlineData("{\"w\":393,\"h\":852,\"top\":59,\"right\":0,\"bottom\":34,\"left\":0,\"bars\":\"no\"}", 393, 852)]
    [InlineData("{\"w\":\"393\",\"h\":852,\"top\":59,\"right\":0,\"bottom\":34,\"left\":0,\"bars\":false}", 393, 852)]
    [InlineData("{\"w\":393,\"h\":852,\"top\":59.5,\"right\":0,\"bottom\":34,\"left\":0,\"bars\":false}", 393, 852)]
    [InlineData("{\"w\":393,\"h\":852,\"top\":\"59\",\"right\":0,\"bottom\":34,\"left\":0,\"bars\":false}", 393, 852)]
    // A screen no phone or tablet has.
    [InlineData("{\"w\":200,\"h\":852,\"top\":0,\"right\":0,\"bottom\":0,\"left\":0,\"bars\":false}", 393, 852)]
    [InlineData("{\"w\":393,\"h\":9000,\"top\":0,\"right\":0,\"bottom\":0,\"left\":0,\"bars\":false}", 393, 852)]
    // Free edges below nothing, wider than any, or most of the page.
    [InlineData("{\"w\":393,\"h\":852,\"top\":-1,\"right\":0,\"bottom\":34,\"left\":0,\"bars\":false}", 393, 852)]
    [InlineData("{\"w\":393,\"h\":852,\"top\":201,\"right\":0,\"bottom\":34,\"left\":0,\"bars\":false}", 393, 852)]
    [InlineData("{\"w\":393,\"h\":852,\"top\":0,\"right\":100,\"bottom\":0,\"left\":100,\"bars\":false}", 393, 852)]
    // A page that cannot be this screen's: half of it (two apps), another device's, far longer than it.
    [InlineData("{\"w\":820,\"h\":1180,\"top\":0,\"right\":0,\"bottom\":0,\"left\":0,\"bars\":false}", 400, 1180)]
    [InlineData("{\"w\":393,\"h\":852,\"top\":0,\"right\":0,\"bottom\":0,\"left\":0,\"bars\":false}", 393, 400)]
    [InlineData("{\"w\":393,\"h\":852,\"top\":0,\"right\":0,\"bottom\":0,\"left\":0,\"bars\":false}", 393, 2000)]
    [InlineData("{\"w\":300,\"h\":852,\"top\":0,\"right\":0,\"bottom\":0,\"left\":0,\"bars\":false}", 2000, 4000)]
    public void Anything_else_is_no_screen(string reported, int pageW, int pageH) => Assert.Null(DeviceScreen.Read(JsonNode.Parse(reported), pageW, pageH));

    [Fact]
    public void Both_ways_are_known_once_each_was_seen_and_another_screen_starts_again()
    {
        var upright = new DeviceScreen(393, 852, false) { Portrait = Upright };
        var turned = new DeviceScreen(393, 852, false) { Landscape = Turned };
        var both = upright with { Landscape = Turned };
        Assert.Equal(both, DeviceScreen.Known(turned, upright));
        Assert.Equal(both, DeviceScreen.Known(upright, both));
        // Nothing said (the keyboard is open, two apps side by side): what was known stays.
        Assert.Equal(both, DeviceScreen.Known(null, both));
        Assert.Null(DeviceScreen.Known(null, null));
        // The newest page of an orientation counts.
        var newer = new DeviceScreen(393, 852, false) { Portrait = Upright with { Top = 62 } };
        Assert.Equal(both with { Portrait = Upright with { Top = 62 } }, DeviceScreen.Known(newer, both));
        // A foldable phone opened, and the browser instead of the home screen: the other way of the old one says nothing.
        var opened = new DeviceScreen(701, 841, false) { Landscape = new(841, 701, 0, 0, 0, 0) };
        Assert.Equal(opened, DeviceScreen.Known(opened, both));
        var browser = new DeviceScreen(393, 852, true) { Portrait = new(393, 659, 0, 0, 0, 0) };
        Assert.Equal(browser, DeviceScreen.Known(browser, both));
    }

    [Fact]
    public void The_interface_gets_it_with_the_size_and_only_when_there_is_one()
    {
        var viewport = new Viewport(393, 852, 3) { Platform = "ios", Screen = new DeviceScreen(393, 852, false) { Portrait = Upright } };
        Assert.Equal("""{"w":393,"h":852,"dpr":3,"platform":"ios","screen":{"w":393,"h":852,"bars":false,"portrait":{"w":393,"h":852,"top":59,"right":0,"bottom":34,"left":0},"landscape":null}}""",
            JsonSerializer.Serialize(viewport, JsonOptions.Default));
        Assert.Equal("""{"w":393,"h":852,"dpr":3}""", JsonSerializer.Serialize(new Viewport(393, 852, 3), JsonOptions.Default));
    }

    [Fact]
    public void The_page_reports_only_these_numbers()
    {
        // remote/screenReport.ts: the names this side reads, and no word about the browser or the model.
        var page = Repository.Read("src/ui/src/remote/screenReport.ts");
        Assert.Contains("export interface ScreenReport extends Insets { w: number; h: number; bars: boolean }", page, StringComparison.Ordinal);
        Assert.DoesNotContain("userAgent", page, StringComparison.Ordinal);
        // The preview takes the same free edges.
        Assert.Contains($"const MAX_INSET = {ScreenSide.MaxInset};", Repository.Read("src/ui/src/remote/previewInsets.ts"), StringComparison.Ordinal);
    }
}
