using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The pictures of Discord's servers for a phone or tablet: as data URIs like the pictures of the people in a call
/// (RemoteProjection.DiscordUser), but for a list of a hundred servers and more in one message, and everything else the
/// device waits for comes behind it. Discord's 96 pixel PNGs have about 11 KB each; a picture without transparent parts
/// (about three of four) goes as a JPEG of the same 96 pixels, which leaves about 40 % of a whole list (measured). Beyond
/// <see cref="Room"/> the servers at the end of the list have none, and the device shows their initials.
/// </summary>
internal static class RemoteServerIcons
{
    /// <summary>Characters of one picture and of all pictures of a message: a PNG of 96 pixels is never larger than the
    /// first, and a slow line of 1 Mbit/s has the second through before the connection counts as gone (15 s).</summary>
    internal const int Each = 60_000, Room = 1_000_000;
    /// <summary>The largest picture looked at (DiscordConnection keeps up to 500 KB) and its largest side in pixels.</summary>
    private const int Source = 700_000, Side = 512;

    /// <summary>The pictures as a device may get them, one for each of <paramref name="pictures"/>: null for none, for
    /// anything that is no embedded picture, and where there is no more room.</summary>
    internal static List<string?> ForDevice(IEnumerable<string?> pictures)
    {
        var room = Room;
        return pictures.Select(picture =>
        {
            if (RemoteProjection.DataImage(picture, Source) is not { } image) return null;
            if (Jpeg(image) is { } jpeg && jpeg.Length < image.Length) image = jpeg;
            if (image.Length > Math.Min(Each, room)) return null;
            room -= image.Length;
            return image;
        }).ToList();
    }

    /// <summary>The first picture of a moving one, as a JPEG or, with transparent parts, a PNG; null: it cannot be read.</summary>
    internal static string? First(string image) => Jpeg(image, orPng: true);

    /// <summary>The picture as a JPEG of the same size, or null when it has transparent parts (<paramref name="orPng"/>: then a PNG), is larger
    /// than <see cref="Side"/> or cannot be read.</summary>
    private static string? Jpeg(string image, bool orPng = false)
    {
        try
        {
            using var input = new MemoryStream(Convert.FromBase64String(image[(image.IndexOf(',') + 1)..]));
            // Only the header first: a small file can still describe a huge picture.
            var frame = BitmapDecoder.Create(input, BitmapCreateOptions.DelayCreation | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None).Frames[0];
            if (frame.PixelWidth is < 1 or > Side || frame.PixelHeight is < 1 or > Side) return null;
            var bitmap = new FormatConvertedBitmap(frame, PixelFormats.Bgra32, null, 0);
            var pixels = new byte[bitmap.PixelWidth * bitmap.PixelHeight * 4];
            bitmap.CopyPixels(pixels, bitmap.PixelWidth * 4, 0);
            var clear = false;
            for (var alpha = 3; alpha < pixels.Length && !clear; alpha += 4) clear = pixels[alpha] != byte.MaxValue;
            if (clear && !orPng) return null;
            BitmapEncoder encoder = clear ? new PngBitmapEncoder() : new JpegBitmapEncoder { QualityLevel = 88 };
            encoder.Frames.Add(BitmapFrame.Create(bitmap));
            using var output = new MemoryStream();
            encoder.Save(output);
            return $"data:image/{(clear ? "png" : "jpeg")};base64," + Convert.ToBase64String(output.ToArray());
        }
        // Windows cannot read it: it goes as Discord gave it, the device's browser may know the format.
        catch (Exception ex) when (ex is FormatException or NotSupportedException or FileFormatException or ArgumentException or InvalidOperationException
            or IOException or OutOfMemoryException or OverflowException or System.Runtime.InteropServices.COMException)
        {
            return null;
        }
    }
}
