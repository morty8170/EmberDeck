using System.Buffers.Binary;
using System.Text;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>Cameras store a picture as the sensor saw it and write beside it how it was held (EXIF, 1 to 8). The browser turns a
/// JPEG and a PNG by itself; what the host makes smaller has lost that note, so it has to stand upright already. What is right
/// was read off the browser: the four corners below are the ones it shows.</summary>
public sealed class PictureDirectionTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("emberdeck-direction-").FullName;
    public void Dispose() => TestFolder.Delete(_root);

    /// <summary>Red, green, blue and yellow, row by row, as the browser shows a picture with each note.</summary>
    private static readonly string[] Upright = ["", "RGBY", "GRYB", "YBGR", "BYRG", "RBGY", "BRYG", "YGBR", "GYRB"];

    /// <summary>One entry that says how the camera was held, in either order of bytes.</summary>
    private static byte[] Note(int way, bool big = false)
    {
        var note = new byte[26];
        (big ? "MM"u8 : "II"u8).CopyTo(note);
        void Two(int at, ushort value) { if (big) BinaryPrimitives.WriteUInt16BigEndian(note.AsSpan(at), value); else BinaryPrimitives.WriteUInt16LittleEndian(note.AsSpan(at), value); }
        void Four(int at, uint value) { if (big) BinaryPrimitives.WriteUInt32BigEndian(note.AsSpan(at), value); else BinaryPrimitives.WriteUInt32LittleEndian(note.AsSpan(at), value); }
        Two(2, 42); Four(4, 8); Two(8, 1); Two(10, 0x0112); Two(12, 3); Four(14, 1); Two(18, (ushort)way);
        return note;
    }

    private static byte[] Corners(BitmapEncoder encoder, int width, int height)
    {
        var pixels = new byte[width * height * 3];
        for (var y = 0; y < height; y++)
            for (var x = 0; x < width; x++)
            {
                var (red, green, blue) = (x < width / 2, y < height / 2) switch { (true, true) => (255, 0, 0), (false, true) => (0, 255, 0), (true, false) => (0, 0, 255), _ => (255, 255, 0) };
                var at = (y * width + x) * 3;
                (pixels[at], pixels[at + 1], pixels[at + 2]) = ((byte)blue, (byte)green, (byte)red);
            }
        encoder.Frames.Add(BitmapFrame.Create(BitmapSource.Create(width, height, 96, 96, PixelFormats.Bgr24, null, pixels, width * 3)));
        using var output = new MemoryStream();
        encoder.Save(output);
        return output.ToArray();
    }

    private static byte[] Segment(byte kind, byte[] content) => [0xFF, kind, (byte)((content.Length + 2) >> 8), (byte)(content.Length + 2), .. content];
    private static byte[] Jpeg(byte[] note, int width, int height, bool large)
    {
        var plain = Corners(new JpegBitmapEncoder { QualityLevel = 95 }, width, height);
        IEnumerable<byte> more = large ? Enumerable.Repeat(Segment(0xFE, new byte[65_000]), 110).SelectMany(part => part) : [];
        return [.. plain[..2], .. Segment(0xE1, [.. "Exif\0\0"u8, .. note]), .. more, .. plain[2..]];
    }
    private static byte[] Png(byte[] note, int width, int height, bool large)
    {
        var plain = Corners(new PngBitmapEncoder(), width, height);
        return [.. plain[..33], .. RemoteReceivedTests.Chunk("eXIf", note), .. large ? RemoteReceivedTests.Chunk("prVt", new byte[7_000_000]) : [], .. plain[33..]];
    }
    /// <summary>64 x 32, the same four colours: Windows cannot write WebP.</summary>
    private const string WebpPicture = "VlA4IHAAAABwBQCdASpAACAAPrVInEunJCKht+gA4BaJZADCBQA1DvkH43fgB0Y2vXABn/YYIi9kGShAAP7svYzq1XJX9c2ntgd5NR4BF8louv82+5t9zb750qY7N/dDqbkq2urHTJR3kv/hXmRHESoPV341I+AA";
    private static byte[] Webp(byte[] note, bool large)
    {
        static byte[] Part(string name, byte[] content)
        {
            var part = new byte[8 + content.Length + (content.Length & 1)];
            Encoding.ASCII.GetBytes(name).CopyTo(part, 0);
            BinaryPrimitives.WriteInt32LittleEndian(part.AsSpan(4), content.Length);
            content.CopyTo(part, 8);
            return part;
        }
        byte[] body = [.. "WEBP"u8, .. Part("VP8X", [8, 0, 0, 0, 63, 0, 0, 31, 0, 0]), .. Convert.FromBase64String(WebpPicture), .. large ? Part("prVt", new byte[7_000_000]) : [], .. Part("EXIF", note)];
        var size = new byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(size, body.Length);
        return [.. "RIFF"u8, .. size, .. body];
    }
    /// <summary>GitHub's Windows has no reader for WebP.</summary>
    private static readonly bool ReadsWebp = Reads(Webp(Note(1), large: false));
    private static bool Reads(byte[] picture)
    {
        try { return BitmapDecoder.Create(new MemoryStream(picture), BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames[0].PixelWidth == 64; }
        catch (Exception ex) when (ex is NotSupportedException or FileFormatException) { return false; }
    }

    private string Write(string name, byte[] content)
    {
        var file = Path.Combine(_root, name);
        File.WriteAllBytes(file, content);
        return file;
    }

    /// <summary>What stands in the four corners, and whether it is higher than wide.</summary>
    private static (string Corners, bool Tall) See(byte[]? picture, string what)
    {
        Assert.True(picture != null, what);
        var frame = BitmapDecoder.Create(new MemoryStream(picture!), BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames[0];
        // The browser would turn it once more.
        object? note = null;
        try { note = (frame.Metadata as BitmapMetadata)?.GetQuery("System.Photo.Orientation"); } catch (NotSupportedException) { }
        Assert.True(note is null or (ushort)1, $"{what}: {note}");
        var plain = new FormatConvertedBitmap(frame, PixelFormats.Bgr24, null, 0);
        char At(double x, double y)
        {
            var pixel = new byte[3];
            plain.CopyPixels(new System.Windows.Int32Rect((int)(plain.PixelWidth * x), (int)(plain.PixelHeight * y), 1, 1), pixel, 3, 0);
            return (pixel[2] > 128, pixel[1] > 128) switch { (true, true) => 'Y', (true, _) => 'R', (_, true) => 'G', _ => 'B' };
        }
        return ($"{At(.2, .2)}{At(.8, .2)}{At(.2, .8)}{At(.8, .8)}", plain.PixelHeight > plain.PixelWidth);
    }

    public static TheoryData<int> Ways => new(Enumerable.Range(1, 8));

    /// <summary>A photo held upright of more than 6 MB lay on its side in the picture frame and behind the Standby.</summary>
    [Theory]
    [MemberData(nameof(Ways))]
    public void A_large_picture_stands_upright_in_a_frame(int way)
    {
        var right = (Upright[way], way >= 5);
        // Once so large that it is made smaller, and once only heavy.
        foreach (var (width, height) in new[] { (3000, 2000), (400, 200) })
        {
            Assert.Equal(right, See(PhotoService.Encode(Write("a.jpg", Jpeg(Note(way), width, height, large: true))).Bytes, $"jpg {width}"));
            Assert.Equal(right, See(PhotoService.Encode(Write("a.png", Png(Note(way), width, height, large: true))).Bytes, $"png {width}"));
        }
        Assert.Equal(right, See(PhotoService.Encode(Write("b.jpg", Jpeg(Note(way, big: true), 400, 200, large: true))).Bytes, "big endian"));
        var longest = BitmapDecoder.Create(new MemoryStream(PhotoService.Encode(Path.Combine(_root, "a.jpg")).Bytes!), BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames[0];
        Assert.Equal(400, Math.Max(longest.PixelWidth, longest.PixelHeight));
        if (ReadsWebp) Assert.Equal(right, See(PhotoService.Encode(Write("a.webp", Webp(Note(way), large: true))).Bytes, "webp"));
    }

    /// <summary>Small files go out as they are and the browser turns them; it only takes no notice of the note in a WebP.</summary>
    [Theory]
    [MemberData(nameof(Ways))]
    public void A_small_picture_is_left_to_the_browser_unless_that_does_not_turn_it(int way)
    {
        foreach (var (name, picture) in new[] { ("a.jpg", Jpeg(Note(way), 60, 30, large: false)), ("a.png", Png(Note(way), 60, 30, large: false)) })
            Assert.Equal(picture, PhotoService.Encode(Write(name, picture)).Bytes);
        foreach (byte[] note in new[] { Note(way), [.. "Exif\0\0"u8, .. Note(way)] })
        {
            var webp = Webp(note, large: false);
            var (bytes, type) = PhotoService.Encode(Write("a.webp", webp));
            if (way > 1 && ReadsWebp) { Assert.Equal((Upright[way], way >= 5), See(bytes, "webp")); continue; }
            Assert.Equal(webp, bytes);
            Assert.Equal("image/webp", type);
        }
    }

    /// <summary>On a Windows without a reader for WebP (GitHub's, some editions) a photo that was turned was missing in the frame: the try had closed
    /// the file. Here Windows cannot read the picture itself.</summary>
    [Fact]
    public void A_small_picture_Windows_cannot_read_goes_out_as_it_is()
    {
        var webp = Webp(Note(6), large: false);
        var at = webp.AsSpan().IndexOf((ReadOnlySpan<byte>)[0x9D, 0x01, 0x2A]);
        Assert.True(at > 0);
        webp.AsSpan(at, 3).Clear();
        Assert.ThrowsAny<Exception>(() => BitmapDecoder.Create(new MemoryStream(webp), BitmapCreateOptions.None, BitmapCacheOption.OnLoad));
        var (bytes, type) = PhotoService.Encode(Write("a.webp", webp));
        Assert.Equal(webp, bytes);
        Assert.Equal("image/webp", type);
    }

    /// <summary>The small pictures of the card "Vom Handy".</summary>
    [Theory]
    [MemberData(nameof(Ways))]
    public void A_small_picture_of_the_card_stands_upright(int way)
    {
        var right = (Upright[way], way >= 5);
        foreach (var large in new[] { false, true })
        {
            Assert.Equal(right, See(RemoteUploadPreview.Make(Write("a.jpg", Jpeg(Note(way), 1200, 800, large))), "jpg"));
            Assert.Equal(right, See(RemoteUploadPreview.Make(Write("b.jpg", Jpeg(Note(way, big: true), 1200, 800, large))), "big endian"));
            Assert.Equal(right, See(RemoteUploadPreview.Make(Write("a.png", Png(Note(way), 1200, 800, large))), "png"));
            if (!ReadsWebp) continue;
            Assert.Equal(right, See(RemoteUploadPreview.Make(Write("a.webp", Webp(Note(way), large))), "webp"));
            Assert.Equal(right, See(RemoteUploadPreview.Make(Write("b.webp", Webp([.. "Exif\0\0"u8, .. Note(way)], large))), "webp of another program"));
        }
    }

    /// <summary>A note that is cut off, points nowhere or says something else turns nothing and stops nothing.</summary>
    [Fact]
    public void A_broken_note_turns_nothing()
    {
        var good = Note(6);
        byte[] nowhere = [.. good], endless = [.. good], text = [.. good];
        BinaryPrimitives.WriteUInt32LittleEndian(nowhere.AsSpan(4), 0xFFFFFFF0);
        BinaryPrimitives.WriteUInt16LittleEndian(endless.AsSpan(8), 0xFFFF);
        BinaryPrimitives.WriteUInt16LittleEndian(endless.AsSpan(10), 0x0100);
        BinaryPrimitives.WriteUInt16LittleEndian(text.AsSpan(12), 2);
        foreach (var note in new[] { text, Note(0), Note(9), Note(0xFFFF) }) Assert.Equal(("RGBY", false), See(PhotoService.Encode(Write("a.jpg", Jpeg(note, 400, 200, large: true))).Bytes, "jpg"));
        foreach (var note in new[] { [], good[..7], good[..19], nowhere, endless, text, Note(0), Note(9) })
        {
            foreach (var picture in new[] { Jpeg(note, 40, 20, large: false), Png(note, 40, 20, large: false), Webp(note, large: false) }) Assert.Equal(1, RemoteUploadPreview.Direction(new MemoryStream(picture)));
            Assert.Equal(("RGBY", false), See(RemoteUploadPreview.Make(Write("a.png", Png(note, 400, 200, large: false))), "png"));
            // Windows opens no JPEG whose note is cut off. No picture, then, but no fault either.
            _ = PhotoService.Encode(Write("a.jpg", Jpeg(note, 400, 200, large: true)));
        }
        foreach (var picture in new[] { [], [0xFF, 0xD8, 0xFF], Jpeg(good, 40, 20, large: false)[..30], Png(good, 40, 20, large: false)[..45] }) Assert.Equal(1, RemoteUploadPreview.Direction(new MemoryStream(picture)));
        // A camera's own note may be long; the direction still stands in its first list.
        Assert.Equal(("BRYG", true), See(PhotoService.Encode(Write("b.jpg", Jpeg([.. good, .. new byte[60_000]], 400, 200, large: true))).Bytes, "long note"));
    }
}