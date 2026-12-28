using System.Runtime.InteropServices;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;
using Format = EmberDeck.Services.Capture.Interop.Dxgi.Format;

namespace EmberDeck.Tests;

/// <summary>From a captured picture to what the encoder takes: colours, size and black bars, with Windows' software renderer.</summary>
public sealed class FrameConverterTests
{
    private static readonly (byte R, byte G, byte B)[] Patches =
        [(255, 255, 255), (0, 0, 0), (255, 0, 0), (0, 255, 0), (0, 0, 255), (128, 128, 128), (200, 120, 40), (30, 90, 160)];
    private const int Patch = 16;

    /// <summary>One colour beside the other, each 16 x 16.</summary>
    private static D3D11.Texture2D Bgra(CaptureDevice on, (byte R, byte G, byte B)[] patches, int spareX = 0, int spareY = 0)
    {
        int width = patches.Length * Patch + spareX, height = Patch + spareY;
        var pixels = new byte[width * height * 4];
        for (var y = 0; y < height; y++) for (var x = 0; x < width; x++)
        {
            var (r, g, b) = x < patches.Length * Patch && y < Patch ? patches[x / Patch] : ((byte)255, (byte)0, (byte)255); // what does not belong to the picture is pink
            ReadOnlySpan<byte> pixel = [b, g, r, 255];
            pixel.CopyTo(pixels.AsSpan((y * width + x) * 4));
        }
        return on.Device.CreateTexture(new(width, height, Format.Bgra8, D3D11.Bind.ShaderResource), pixels, width * 4);
    }
    private static D3D11.Texture2D Float(CaptureDevice on, float[] patches)
    {
        var width = patches.Length * Patch;
        var pixels = new Half[width * Patch * 4];
        for (var i = 0; i < width * Patch; i++) { var v = (Half)patches[i % width / Patch]; pixels[i * 4] = pixels[i * 4 + 1] = pixels[i * 4 + 2] = v; pixels[i * 4 + 3] = (Half)1; }
        return on.Device.CreateTexture(new(width, Patch, Format.Rgba16Float, D3D11.Bind.ShaderResource), MemoryMarshal.AsBytes(pixels.AsSpan()), width * 8);
    }
    /// <summary>The NV12 picture back as colours, BT.709 limited range.</summary>
    private static Func<int, int, (int R, int G, int B)> Read(CaptureDevice on, FrameConverter.Target target)
    {
        using var staging = on.Device.CreateTexture(new(target.Width, target.Height, Format.Nv12, D3D11.Bind.None, D3D11.Usage.Staging, D3D11.Cpu.Read));
        on.Context.Copy(staging, target.Texture);
        var bytes = on.Context.Read(staging);
        int w = target.Width, h = target.Height;
        return (x, y) =>
        {
            double luma = (bytes[y * w + x] - 16) / 219d, u = (bytes[w * h + y / 2 * w + x / 2 * 2] - 128) / 224d, v = (bytes[w * h + y / 2 * w + x / 2 * 2 + 1] - 128) / 224d;
            double r = luma + 1.5748 * v, b = luma + 1.8556 * u, g = (luma - .2126 * r - .0722 * b) / .7152;
            static int Byte(double c) => (int)Math.Round(Math.Clamp(c, 0, 1) * 255);
            return (Byte(r), Byte(g), Byte(b));
        };
    }
    private static void Near((int R, int G, int B) expected, (int R, int G, int B) found, int off, string what) =>
        Assert.True(Math.Abs(expected.R - found.R) <= off && Math.Abs(expected.G - found.G) <= off && Math.Abs(expected.B - found.B) <= off, $"{what}: {expected} became {found}");

    [Fact]
    public void Every_colour_arrives_within_three_steps()
    {
        using var on = CaptureDevice.Software();
        using var converter = new FrameConverter(on);
        using var source = Bgra(on, Patches);
        using var target = converter.CreateTarget(Patches.Length * Patch, Patch);
        converter.Convert(source, Patches.Length * Patch, Patch, target);
        var at = Read(on, target);
        for (var i = 0; i < Patches.Length; i++) Near(Patches[i], at(i * Patch + 8, 8), 3, $"patch {i}");
    }

    [Fact]
    public void Only_the_part_with_the_picture_counts_and_a_smaller_picture_is_whole()
    {
        using var on = CaptureDevice.Software();
        using var converter = new FrameConverter(on);
        using var source = Bgra(on, Patches, spareX: 24, spareY: 8);
        using var target = converter.CreateTarget(Patches.Length * Patch / 2, Patch / 2);
        converter.Convert(source, Patches.Length * Patch, Patch, target);
        var at = Read(on, target);
        for (var i = 0; i < Patches.Length; i++) Near(Patches[i], at(i * 8 + 4, 4), 3, $"patch {i}");
        Near(Patches[^1], at(target.Width - 1, target.Height - 1), 3, "last pixel"); // nothing pink bleeds in
    }

    [Theory]
    [InlineData(128, 64, 0, 24)] // too high: bars above and below
    [InlineData(256, 16, 64, 0)] // too wide: bars on the left and right
    public void Another_shape_gets_black_bars_and_no_stretched_picture(int width, int height, int barX, int barY)
    {
        using var on = CaptureDevice.Software();
        using var converter = new FrameConverter(on);
        using var source = Bgra(on, Patches);
        using var target = converter.CreateTarget(width, height);
        converter.Convert(source, Patches.Length * Patch, Patch, target);
        var at = Read(on, target);
        Near((0, 0, 0), at(0, 0), 1, "corner"); Near((0, 0, 0), at(width - 1, height - 1), 1, "other corner");
        Near(Patches[0], at(barX + 8, barY + 8), 3, "first"); Near(Patches[^1], at(width - barX - 8, barY + 8), 3, "last");
    }

    [Fact]
    public void A_size_rounded_to_even_numbers_gets_no_hairline_bars()
    {
        using var on = CaptureDevice.Software();
        using var converter = new FrameConverter(on);
        using var source = Bgra(on, [(255, 255, 255), (255, 255, 255), (255, 255, 255)]);
        using var target = converter.CreateTarget(50, 16); // 48 x 16 would be right
        converter.Convert(source, 48, 16, target);
        var at = Read(on, target);
        Near((255, 255, 255), at(0, 0), 3, "first column"); Near((255, 255, 255), at(49, 15), 3, "last column");
    }

    [Theory] [InlineData(1, false)] [InlineData(2.5, false)] [InlineData(2.5, true)] [InlineData(6, true)]
    public void Hdr_is_brought_to_normal_colours_as_in_a_screenshot(double white, bool curve)
    {
        using var on = CaptureDevice.Software();
        using var converter = new FrameConverter(on);
        float[] patches = [0, .1f, .25f, .5f, .75f, 1, 1.5f, 2, 3, 5, 12];
        using var source = Float(on, patches);
        using var target = converter.CreateTarget(patches.Length * Patch, Patch);
        var with = curve ? HighlightCurve.ForScreen(1000, white) : null;
        converter.Convert(source, patches.Length * Patch, Patch, target, white, with);
        var at = Read(on, target);
        for (var i = 0; i < patches.Length; i++)
        {
            var x = patches[i] / white;
            var expected = HighlightCurve.Srgb(with?.At(x) ?? x);
            Near((expected, expected, expected), at(i * Patch + 8, 8), 3, $"{patches[i]} at white {white}");
        }
    }

    [Fact]
    public void What_does_not_fit_is_refused()
    {
        using var on = CaptureDevice.Software();
        using var converter = new FrameConverter(on);
        foreach (var (w, h) in new[] { (15, 16), (16, 15), (0, 16) }) Assert.Throws<ArgumentException>(() => converter.CreateTarget(w, h));
        using var source = Bgra(on, Patches);
        using var target = converter.CreateTarget(16, 16);
        Assert.Throws<ArgumentException>(() => converter.Convert(source, Patches.Length * Patch + 1, Patch, target));
        Assert.Throws<ArgumentException>(() => converter.Convert(source, 0, Patch, target));
    }
}