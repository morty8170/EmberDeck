using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace EmberDeck.Services;

/// <summary>
/// Pictures the person picks for shortcut icons and widget builder images. They are stored in the profile as data
/// URLs, so a large photo is scaled down to a small edge first (PNG when it can be transparent, otherwise JPEG); a few
/// icons near the old 500 KB limit made the profile larger than the 2 MB the host saves.
/// </summary>
public static class IconImage
{
    public const int DefaultEdge = 256;
    public const long MaxSource = 20_000_000, MaxResult = 500_000;
    private const long MaxPixels = 100_000_000;

    /// <summary>The picture as a data URL with at most <paramref name="maxEdge"/> pixels on its longer side.</summary>
    public static string DataUrl(byte[] bytes, string extension, int maxEdge = DefaultEdge)
    {
        var mime = extension.ToLowerInvariant() switch { ".png" => "image/png", ".jpg" or ".jpeg" => "image/jpeg", ".webp" => "image/webp", _ => throw new InvalidDataException("Unbekanntes Bildformat.") };
        if (bytes.LongLength > MaxSource) throw new InvalidDataException("Bild überschreitet 20 MB.");
        maxEdge = Math.Clamp(maxEdge, 64, 1024);
        byte[] result; string type;
        try
        {
            using var input = new MemoryStream(bytes);
            // Only the header first: a small file can still describe a huge picture.
            var frame = BitmapDecoder.Create(input, BitmapCreateOptions.DelayCreation | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None).Frames[0];
            if (frame.PixelWidth <= 0 || frame.PixelHeight <= 0 || (long)frame.PixelWidth * frame.PixelHeight > MaxPixels) throw new InvalidDataException("Dieses Bild ist zu groß.");
            var scale = (double)maxEdge / Math.Max(frame.PixelWidth, frame.PixelHeight);
            if (scale >= 1 && bytes.LongLength <= MaxResult) return $"data:{mime};base64,{Convert.ToBase64String(bytes)}";
            BitmapSource bitmap = scale < 1 ? new TransformedBitmap(frame, new ScaleTransform(scale, scale)) : frame;
            var alpha = mime != "image/jpeg" && frame.Format.Masks.Count == 4;
            BitmapEncoder encoder = alpha ? new PngBitmapEncoder() : new JpegBitmapEncoder { QualityLevel = 88 };
            encoder.Frames.Add(BitmapFrame.Create(bitmap));
            using var output = new MemoryStream();
            encoder.Save(output);
            (result, type) = (output.ToArray(), alpha ? "image/png" : "image/jpeg");
        }
        catch (Exception ex) when (ex is NotSupportedException or FileFormatException or ArgumentException or InvalidOperationException or IOException or OutOfMemoryException)
        {
            // Windows cannot decode it (e.g. no WebP codec): a small file still works as it is.
            Log.Error("icon-image", ex);
            if (bytes.LongLength <= MaxResult) return $"data:{mime};base64,{Convert.ToBase64String(bytes)}";
            throw new InvalidDataException("Dieses Bild lässt sich nicht verkleinern. Bitte ein PNG oder JPEG unter 500 KB wählen.");
        }
        if (result.LongLength > MaxResult) throw new InvalidDataException("Icon überschreitet 500 KB.");
        return $"data:{type};base64,{Convert.ToBase64String(result)}";
    }
}

/// <summary>Size limit of messages from the interface. A message over the limit is not read; when its id can be found
/// cheaply at the start, the interface gets an error at once instead of waiting for its timeout.</summary>
public static partial class WebMessageLimit
{
    public const int MaxLength = 2_500_000;
    public const string TooLarge = "Die Daten sind zu groß für EmberDeck (höchstens 2,5 MB je Aktion).";

    /// <summary>The request id from the first characters of an oversized message ({"id":"…","method":…}), or null.</summary>
    public static string? IdOf(string raw)
    {
        var match = IdPrefix().Match(raw.Length > 80 ? raw[..80] : raw);
        return match.Success ? match.Groups[1].Value : null;
    }

    [GeneratedRegex(@"^\{""id"":""([0-9a-fA-F-]{36})""")] private static partial Regex IdPrefix();
}
