using System.Windows.Media;
using System.Windows.Media.Imaging;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Picked icons are scaled down before they go into the profile; oversized messages get an answer.</summary>
public sealed class SizeLimitTests
{
    private static byte[] Png(int width, int height, bool noise)
    {
        var pixels = new byte[width * height * 4];
        var random = new Random(1);
        if (noise) random.NextBytes(pixels);
        for (var i = 3; i < pixels.Length; i += 4) pixels[i] = 255;
        var bitmap = BitmapSource.Create(width, height, 96, 96, PixelFormats.Bgra32, null, pixels, width * 4);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using var stream = new MemoryStream();
        encoder.Save(stream);
        return stream.ToArray();
    }

    private static BitmapFrame Decode(string dataUrl)
    {
        var bytes = Convert.FromBase64String(dataUrl[(dataUrl.IndexOf(',') + 1)..]);
        return BitmapDecoder.Create(new MemoryStream(bytes), BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames[0];
    }

    [Fact]
    public void Large_icon_is_scaled_to_256_pixels_and_stays_small()
    {
        var source = Png(1200, 800, noise: true);
        Assert.True(source.Length > 500_000); // was refused with "Icon überschreitet 500 KB." before
        var url = IconImage.DataUrl(source, ".png");
        var frame = Decode(url);
        Assert.Equal(256, Math.Max(frame.PixelWidth, frame.PixelHeight));
        Assert.True(url.Length < 400_000);
    }

    [Fact]
    public void Small_icon_is_kept_as_it_is_and_larger_edges_are_capped()
    {
        var small = Png(64, 64, noise: false);
        Assert.Equal("data:image/png;base64," + Convert.ToBase64String(small), IconImage.DataUrl(small, ".png"));
        var frame = Decode(IconImage.DataUrl(Png(3000, 1000, noise: false), ".png", 5000));
        Assert.Equal(1024, frame.PixelWidth);
        Assert.Throws<InvalidDataException>(() => IconImage.DataUrl(small, ".gif"));
    }

    [Fact]
    public void Oversized_message_id_is_read_from_its_start()
    {
        const string id = "0f8fad5b-d9cb-469f-a165-70867728950e";
        var big = "{\"id\":\"" + id + "\",\"method\":\"profile.save\",\"args\":{\"x\":\"" + new string('a', 3_000_000) + "\"}}";
        Assert.Equal(id, WebMessageLimit.IdOf(big));
        Assert.Null(WebMessageLimit.IdOf("""{"method":"profile.save","id":"0f8fad5b-d9cb-469f-a165-70867728950e"}"""));
        Assert.Null(WebMessageLimit.IdOf("""{"id":"not-a-guid"}"""));
    }
}
