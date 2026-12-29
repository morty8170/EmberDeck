using System.Runtime.InteropServices;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>From the brightness of an HDR screen to a normal picture (capture-design 12.5).</summary>
public sealed class HighlightCurveTests
{
    private static readonly double[] Steps = [.18, .5, .75, .9, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 8, 12];

    [Theory]
    [InlineData(5, new[] { 118, 188, 225, 237, 240, 246, 248, 251, 252, 253, 254, 255, 255, 255 })]
    [InlineData(2.5, new[] { 118, 188, 225, 237, 241, 246, 249, 253, 255, 255, 255, 255, 255, 255 })]
    [InlineData(12, new[] { 118, 188, 225, 237, 240, 245, 248, 250, 252, 252, 253, 254, 254, 255 })]
    public void The_curve_has_the_values_it_was_chosen_for(double most, int[] expected) =>
        Assert.Equal(expected, Steps.Select(x => (int)HighlightCurve.Srgb(new HighlightCurve(most).At(x))));

    [Fact]
    public void A_brighter_light_is_never_darker_in_the_picture()
    {
        foreach (var most in new[] { 2, 2.5, 3.7, 5, 8, 12 })
        {
            var curve = new HighlightCurve(most);
            for (var (x, before) = (0d, -1d); x < 15; x += .001) { var y = curve.At(x); Assert.True(y >= before && y <= 1, $"{most}: {x}"); before = y; }
            Assert.Equal(1, curve.At(most), 9);
        }
    }

    [Theory]
    [InlineData(1000, 2.5, 5)] [InlineData(400, 2.5, 2)] [InlineData(10000, 1, 12)] [InlineData(0, 2.5, 2)] [InlineData(1000, 0, 12)] [InlineData(0, 0, 2)] [InlineData(double.NaN, 1, 2)]
    public void The_brightest_value_of_the_screen_stays_within_bounds(double nits, double white, double most) => Assert.Equal(most, HighlightCurve.ForScreen(nits, white).Most);

    // ---- a whole picture ----

    private static byte[] Halves(params (float R, float G, float B)[] pixels)
    {
        var all = pixels.SelectMany(p => new[] { (Half)p.R, (Half)p.G, (Half)p.B, (Half)1 }).ToArray();
        return MemoryMarshal.AsBytes(all.AsSpan()).ToArray();
    }
    private static (int R, int G, int B)[] Colours(CapturedPicture picture) =>
        [.. picture.Pixels.Chunk(4).Select(p => { Assert.Equal(255, p[3]); return ((int)p[2], (int)p[1], (int)p[0]); })];

    [Theory] [InlineData(1)] [InlineData(2.5)] [InlineData(6)]
    public void Text_and_white_stay_exact_on_a_normal_desktop(double white)
    {
        var w = (float)white;
        var picture = HdrPicture.ToSrgb(Halves((w, w, w), (0, 0, 0), (.2158605f * w, .2158605f * w, .2158605f * w), (w, 0, 0), (-w, w, 0)), 5, 1, white);
        Assert.Equal((5, 1), (picture.Width, picture.Height));
        Assert.Equal([(255, 255, 255), (0, 0, 0), (128, 128, 128), (255, 0, 0), (0, 255, 0)], Colours(picture));
    }

    [Fact]
    public void A_few_glowing_pixels_do_not_darken_the_white_of_the_whole_picture()
    {
        var pixels = Enumerable.Repeat((1f, 1f, 1f), 2000).ToArray();
        pixels[7] = (9, 9, 9);
        Assert.All(Colours(HdrPicture.ToSrgb(Halves(pixels), 200, 10, 1)), c => Assert.Equal((255, 255, 255), c));
        pixels[8] = (9, 9, 9); // two of two thousand are the thousandth part
        var picture = Colours(HdrPicture.ToSrgb(Halves(pixels), 200, 10, 1));
        Assert.Equal((255, 255, 255), picture[7]);
        Assert.Equal((240, 240, 240), picture[0]);
    }

    [Fact]
    public void Lights_keep_their_colour_and_their_steps()
    {
        // The curve goes by the brightest channel; all three get the same factor.
        var picture = Colours(HdrPicture.ToSrgb(Halves((5, 2.5f, 0), (2, 1, 0), (.5f, .25f, 0), (0, 0, 5)), 4, 1, 1));
        var curve = new HighlightCurve(5);
        foreach (var (at, x) in new[] { (0, 5d), (1, 2d), (2, .5d) })
        {
            var y = curve.At(x);
            Assert.InRange(picture[at].R, HighlightCurve.Srgb(y) - 1, HighlightCurve.Srgb(y) + 1);
            Assert.InRange(picture[at].G, HighlightCurve.Srgb(y / 2) - 1, HighlightCurve.Srgb(y / 2) + 1);
            Assert.Equal(0, picture[at].B);
        }
        Assert.Equal((0, 0, 255), picture[3]);
    }

    [Fact]
    public void A_green_and_a_blue_light_go_by_their_own_channel()
    {
        var picture = Colours(HdrPicture.ToSrgb(Halves((5, 5, 5), (0, 2, 1), (1, 0, 2)), 3, 1, 1));
        var y = new HighlightCurve(5).At(2);
        int full = HighlightCurve.Srgb(y), half = HighlightCurve.Srgb(y / 2);
        void Near(int wanted, int is_) => Assert.InRange(is_, wanted - 1, wanted + 1);
        Assert.Equal(0, picture[1].R); Near(full, picture[1].G); Near(half, picture[1].B);
        Near(half, picture[2].R); Assert.Equal(0, picture[2].G); Near(full, picture[2].B);
    }

    [Fact]
    public void White_that_is_a_hair_too_bright_is_no_light()
    {
        // A screen never meets white exactly: a whole page of 1.01 stays white, one of 1.03 is made of lights.
        Assert.All(Colours(HdrPicture.ToSrgb(Halves([.. Enumerable.Repeat((1.01f, 1.01f, 1.01f), 100)]), 10, 10, 1)), c => Assert.Equal((255, 255, 255), c));
        Assert.All(Colours(HdrPicture.ToSrgb(Halves([.. Enumerable.Repeat((1.03f, 1.03f, 1.03f), 99), (2f, 2f, 2f)]), 10, 10, 1)).Take(99), c => Assert.InRange(c.R, 230, 250));
    }

    [Fact]
    public void Broken_values_of_a_driver_give_a_picture_and_no_error()
    {
        var picture = Colours(HdrPicture.ToSrgb(Halves((float.NaN, 1, float.NegativeInfinity), (float.PositiveInfinity, 0, 0)), 2, 1, 1));
        Assert.Equal(0, picture[0].R); Assert.Equal(0, picture[0].B);
        Assert.Equal(255, picture[1].R);
        Assert.Throws<ArgumentException>(() => HdrPicture.ToSrgb(new byte[15], 2, 1, 1));
        foreach (var white in new[] { 0, -1, double.NaN, double.PositiveInfinity }) Assert.Throws<ArgumentOutOfRangeException>(() => HdrPicture.ToSrgb(new byte[8], 1, 1, white));
    }
}