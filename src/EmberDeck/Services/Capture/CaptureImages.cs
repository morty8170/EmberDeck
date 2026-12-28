using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace EmberDeck.Services.Capture;

/// <summary>Pictures in memory to files and back. Pure; for the thread pool, never the dashboard's thread.</summary>
internal static class CaptureImages
{
    /// <summary>More than any screen has; a small file can still describe a huge picture.</summary>
    private const long MostPixels = 100_000_000;

    /// <summary>A longer file is no screenshot: one of a screen with 33 million pixels has 130 MB if nothing at all can be packed.</summary>
    public const long MostBytes = 256_000_000;
    private static ReadOnlySpan<byte> PngStart => [0x89, (byte)'P', (byte)'N', (byte)'G', 0x0D, 0x0A, 0x1A, 0x0A];

    /// <summary>The note in every screenshot that says who made it, as cameras and picture programs write it. By it a picture
    /// frame knows ours from those of other programs, also after it was renamed (<see cref="CaptureFiles.StaysOnThePc"/>).</summary>
    private static ReadOnlySpan<byte> Note => "Software\0EmberDeck screenshot"u8;
    /// <summary>The note as a part of a PNG: its length, its kind, the note, and the checksum of the last two.</summary>
    private static byte[] NotePart { get; } = [0, 0, 0, (byte)Note.Length, .. "tEXt"u8, .. Note, 0x72, 0xB3, 0x68, 0xEB];
    /// <summary>Where the first part of every PNG ends, which describes the picture.</summary>
    private const int AfterHeader = 33;
    /// <summary>So much of a file is enough to find the note, also when another program has put its own parts before it.</summary>
    public const int NoteWithin = 4096;

    /// <summary>The whole picture, exactly as it is, with our note.</summary>
    public static byte[] Png(CapturedPicture picture)
    {
        var plain = Save(new PngBitmapEncoder(), picture).AsSpan();
        return [.. plain[..AfterHeader], .. NotePart, .. plain[AfterHeader..]];
    }

    /// <summary>Whether a file that begins like this is a PNG with our note.</summary>
    public static bool IsOurs(ReadOnlySpan<byte> start) => start.StartsWith(PngStart) && start[..Math.Min(start.Length, NoteWithin)].IndexOf(Note) >= 0;

    /// <summary>For the card and the view, at most <paramref name="edge"/> pixels on its longer side, never enlarged.</summary>
    public static byte[] Jpeg(CapturedPicture picture, int edge, int quality) => Save(new JpegBitmapEncoder { QualityLevel = quality }, Smaller(picture, edge));

    public static CapturedPicture Smaller(CapturedPicture picture, int edge)
    {
        var longer = Math.Max(picture.Width, picture.Height);
        if (longer <= edge) return picture;
        int Side(int side) => Math.Max(1, (int)Math.Round((double)side * edge / longer));
        int width = Side(picture.Width), height = Side(picture.Height);
        return Pixels(new TransformedBitmap(Source(picture), new ScaleTransform((double)width / picture.Width, (double)height / picture.Height)), width, height);
    }

    /// <summary>A PNG that was saved here, perhaps changed since then. Nothing else: the folder may be in step with other people's,
    /// and Windows would open every format some program has ever added to it.</summary>
    /// <exception cref="Exception">Of many kinds: Windows cannot read it, or it is only half written.</exception>
    public static CapturedPicture Read(byte[] file)
    {
        if (!file.AsSpan().StartsWith(PngStart)) throw new InvalidDataException("Not a PNG.");
        using var stream = new MemoryStream(file, writable: false);
        // Only the header first.
        var frame = BitmapDecoder.Create(stream, BitmapCreateOptions.DelayCreation | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None).Frames[0];
        if ((long)frame.PixelWidth * frame.PixelHeight > MostPixels) throw new InvalidDataException("The picture is too large.");
        return Pixels(frame, frame.PixelWidth, frame.PixelHeight);
    }

    /// <summary>No light anywhere: protected content is captured like that.</summary>
    public static bool IsBlack(CapturedPicture picture)
    {
        foreach (var pixel in MemoryMarshal.Cast<byte, uint>(picture.Pixels.AsSpan())) if ((pixel & 0x00FEFEFE) != 0) return false;
        return true;
    }

    private static BitmapSource Source(CapturedPicture picture)
    {
        var source = BitmapSource.Create(picture.Width, picture.Height, 96, 96, PixelFormats.Bgr32, null, picture.Pixels, picture.Stride);
        source.Freeze();
        return source;
    }
    private static byte[] Save(BitmapEncoder encoder, CapturedPicture picture)
    {
        encoder.Frames.Add(BitmapFrame.Create(Source(picture)));
        using var file = new MemoryStream();
        encoder.Save(file);
        return file.ToArray();
    }
    /// <summary>In our order of bytes. Scaling may be a pixel off by rounding: what is missing repeats nothing and is never read
    /// past the end.</summary>
    private static CapturedPicture Pixels(BitmapSource source, int width, int height)
    {
        var plain = source.Format == PixelFormats.Bgr32 ? source : new FormatConvertedBitmap(source, PixelFormats.Bgr32, null, 0);
        (width, height) = (Math.Min(width, plain.PixelWidth), Math.Min(height, plain.PixelHeight));
        var pixels = new byte[(long)width * height * 4];
        plain.CopyPixels(new Int32Rect(0, 0, width, height), pixels, width * 4, 0);
        foreach (ref var pixel in MemoryMarshal.Cast<byte, uint>(pixels.AsSpan())) pixel |= 0xFF000000;
        return new CapturedPicture(width, height, pixels);
    }
}
