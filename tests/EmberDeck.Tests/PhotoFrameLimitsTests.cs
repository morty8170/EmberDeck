using System.Diagnostics;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>A picture frame may show the very folder phones send into. What Windows gets of a picture there is held to the limits
/// of the small pictures (<see cref="RemoteUploadPreview"/>), and the person's own photos go on being shown, large ones too.</summary>
public sealed class PhotoFrameLimitsTests : IDisposable
{
    private const string Id = "0123456789abcdef";
    private readonly string _root = Directory.CreateTempSubdirectory("emberdeck-frame-").FullName;
    private readonly PhotoService _photos;

    public PhotoFrameLimitsTests()
    {
        Directory.CreateDirectory(Folder);
        var registry = Path.Combine(_root, "photos.json");
        File.WriteAllText(registry, JsonSerializer.Serialize(new Dictionary<string, PhotoService.Source> { [Id] = new(Folder, null, "frame", DateTimeOffset.UtcNow) }, JsonOptions.Default));
        _photos = new PhotoService(registry, _ => new(null, null, false));
    }

    public void Dispose() => TestFolder.Delete(_root);

    private string Folder => Path.Combine(_root, "Bilder");
    private string Write(string name, byte[] content, bool received = false)
    {
        var file = Path.Combine(Folder, name);
        File.WriteAllBytes(file, content);
        if (received) RemoteUploadDisk.Mark(file);
        return file;
    }

    private (string Name, DateTimeOffset? Taken, int Width) Info(string name)
    {
        var info = JsonSerializer.SerializeToNode(_photos.Info(PhotoService.Url(Id, name)), JsonOptions.Default)!;
        return ((string)info["name"]!, info["taken"] is { } taken ? DateTimeOffset.FromUnixTimeMilliseconds((long)taken) : null, (int)info["width"]!);
    }
    private string[] Listed() => [.. JsonSerializer.SerializeToNode(_photos.List(Id), JsonOptions.Default)!["items"]!.AsArray().Select(item => (string)item!["name"]!)];

    private static byte[] Zip(int megabytes)
    {
        using var packed = new MemoryStream();
        using (var zip = new ZLibStream(packed, CompressionLevel.Optimal, leaveOpen: true)) for (var i = 0; i < megabytes; i++) zip.Write(new byte[1 << 20]);
        return packed.ToArray();
    }
    /// <summary>Puts parts of its own behind the head of a PNG.</summary>
    private static byte[] With(byte[] png, params byte[][] parts) => [.. png[..33], .. parts.SelectMany(part => part), .. png[33..]];
    /// <summary>A part nobody knows, so the file is one that is made smaller before it is sent.</summary>
    private static byte[] Heavy => RemoteReceivedTests.Chunk("prVt", new byte[7_000_000]);
    /// <summary>The same for a JPEG: notes behind its first two bytes.</summary>
    private static byte[] HeavyJpeg(byte[] jpeg) => [.. jpeg[..2], .. Enumerable.Repeat((byte[])[0xFF, 0xFE, 0xFF, 0xFF, .. new byte[0xFFFD]], 110).SelectMany(note => note), .. jpeg[2..]];

    /// <summary>Red on the left, blue on the right, with noise like that of a camera: about as many bytes as a real photo.</summary>
    private static byte[] Photo(int width, int height, BitmapEncoder encoder, int noise, BitmapMetadata? about = null, bool alpha = false)
    {
        var bytes = alpha ? 4 : 3;
        var pixels = new byte[width * height * bytes];
        new Random(36).NextBytes(pixels);
        for (var y = 0; y < height; y++)
            for (var x = 0; x < width; x++)
            {
                var at = (y * width + x) * bytes;
                for (var c = 0; c < 3; c++) pixels[at + c] = (byte)(pixels[at + c] % noise + (c == (x < width / 2 ? 2 : 0) ? 200 : 20));
                if (alpha) pixels[at + 3] = 255;
            }
        encoder.Frames.Add(BitmapFrame.Create(BitmapSource.Create(width, height, 96, 96, alpha ? PixelFormats.Bgra32 : PixelFormats.Bgr24, null, pixels, width * bytes), null, about, null));
        using var output = new MemoryStream();
        encoder.Save(output);
        return output.ToArray();
    }

    private static BitmapFrame Read(byte[] picture) => BitmapDecoder.Create(new MemoryStream(picture), BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames[0];
    private static void Shown((byte[]? Bytes, string? Type) sent, string type, int width, string what)
    {
        Assert.True(sent.Bytes != null, what);
        Assert.Equal((what, type), (what, sent.Type));
        var picture = Read(sent.Bytes!);
        Assert.Equal((what, width), (what, picture.PixelWidth));
        Assert.True(RemoteReceivedTests.At(picture, 0.25, 0.5).Red > 180 && RemoteReceivedTests.At(picture, 0.75, 0.5).Blue > 180, what);
    }

    /* ---------------- photos as people have them ---------------- */

    /// <summary>12 to 50 million pixels, as phones and cameras write them.</summary>
    [Theory]
    [InlineData(4032, 3024)]
    [InlineData(6000, 4000)]
    [InlineData(8064, 6048)]
    [InlineData(8192, 6144)]
    public void A_large_photo_is_shown_and_says_when_it_was_taken(int width, int height)
    {
        var photo = Photo(width, height, new JpegBitmapEncoder { QualityLevel = 95 }, 56, new BitmapMetadata("jpg") { DateTaken = "2026-09-12 18:30" });
        Assert.InRange(photo.Length, 6_000_001, 60_000_000);
        foreach (var received in new[] { false, true })
        {
            var file = Write("a.jpg", photo, received);
            Shown(PhotoService.Encode(file), "image/jpeg", 2560, $"{width} x {height}, received: {received}");
            var (name, taken, wide) = Info("a.jpg");
            Assert.Equal(("a", new DateTime(2026, 9, 12, 18, 30, 0), width), (name, taken!.Value.LocalDateTime, wide));
        }
    }

    [Theory]
    [InlineData(2560, 1440, 40, false)]
    [InlineData(3840, 2160, 12, false)]
    [InlineData(3840, 2160, 30, true)]
    public void A_large_png_is_shown(int width, int height, int noise, bool alpha)
    {
        var png = Photo(width, height, new PngBitmapEncoder(), noise, alpha: alpha);
        Assert.InRange(png.Length, 6_000_001, 25_000_000);
        foreach (var received in new[] { false, true })
            Shown(PhotoService.Encode(Write("a.png", png, received)), alpha ? "image/png" : "image/jpeg", 2560, $"{width} x {height}, {png.Length} bytes, received: {received}");
        Assert.Equal(("a", null, width), Info("a.png"));
    }

    /// <summary>What picture programs write beside a PNG: plain text, which costs nothing.</summary>
    [Fact]
    public void The_date_beside_a_png_is_still_read()
    {
        var png = RemoteReceivedTests.Picture(40, 30, new PngBitmapEncoder());
        const string xmp = "<x:xmpmeta xmlns:x=\"adobe:ns:meta/\"><rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\"><rdf:Description rdf:about=\"\" xmlns:xmp=\"http://ns.adobe.com/xap/1.0/\" xmp:CreateDate=\"2026-09-12T18:30:00\"/></rdf:RDF></x:xmpmeta>";
        Write("a.png", With(png, RemoteReceivedTests.Chunk("iTXt", [.. "XML:com.adobe.xmp\0\0\0\0\0"u8, .. Encoding.UTF8.GetBytes(xmp)])));
        Write("b.png", With(png, RemoteReceivedTests.Chunk("tEXt", [.. "Creation Time\0"u8, .. "2026:09:12 18:30:00"u8])));
        foreach (var name in new[] { "a", "b" })
        {
            var (_, taken, width) = Info(name + ".png");
            Assert.Equal((name, 40, (DateTime?)new DateTime(2026, 9, 12, 18, 30, 0)), (name, width, taken?.LocalDateTime));
        }
    }

    /// <summary>Kinds a PC has and no phone sends: BMP is made smaller, GIF goes out as it is.</summary>
    [Fact]
    public void A_large_bmp_is_shown_and_a_gif_goes_out_untouched()
    {
        Shown(PhotoService.Encode(Write("a.bmp", RemoteReceivedTests.Picture(3000, 2000, new BmpBitmapEncoder()))), "image/jpeg", 2560, "bmp");
        byte[] gif = [.. RemoteReceivedTests.Picture(10, 10, new GifBitmapEncoder()), .. new byte[7_000_000]];
        foreach (var name in new[] { "a.gif", "b.jpg" })
        {
            var (bytes, type) = PhotoService.Encode(Write(name, gif));
            Assert.Equal((name, "image/gif", gif.Length), (name, type, bytes?.Length));
        }
    }

    /* ---------------- pictures made to cost a lot ---------------- */

    /// <summary>321 KB took 20 seconds and 640 MB for the line below a picture, again with every turn of the frame.</summary>
    [Fact]
    public void Packed_texts_beside_a_picture_cost_a_frame_nothing()
    {
        byte[] text = RemoteReceivedTests.Chunk("iTXt", [.. "a\0\u0001\0\0\0"u8, .. Zip(128)]), old = RemoteReceivedTests.Chunk("zTXt", [.. "a\0\0"u8, .. Zip(128)]);
        var png = RemoteReceivedTests.Picture(3000, 2000, new PngBitmapEncoder());
        Write("a.png", With(png, text, text, old), received: true);
        var large = Write("b.png", With(png, text, text, old, Heavy), received: true);
        var watch = Stopwatch.StartNew();
        Assert.Equal(("a", null, 3000), Info("a.png"));
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(1.5));
        watch.Restart();
        Shown(PhotoService.Encode(large), "image/jpeg", 2560, "packed texts");
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(2.5));
    }

    /// <summary>Windows lists all pictures of a file before it says how wide the first one is: 100,000 in a GIF of 1.4 MB.</summary>
    [Fact]
    public void Windows_never_opens_a_gif_or_an_unknown_kind_for_a_frame()
    {
        Write("a.gif", RemoteReceivedTests.Picture(10, 10, new GifBitmapEncoder()));
        Write("b.jpg", RemoteReceivedTests.Picture(10, 10, new GifBitmapEncoder()));
        Write("c.png", RemoteReceivedTests.Picture(10, 10, new TiffBitmapEncoder()));
        foreach (var name in new[] { "a.gif", "b.jpg", "c.png" }) Assert.Equal((name[..1], null, 0), Info(name));
        Assert.Null(PhotoService.Encode(Write("d.jpg", [.. RemoteReceivedTests.Picture(10, 10, new TiffBitmapEncoder()), .. new byte[7_000_000]])).Bytes);
    }

    [Fact]
    public void A_picture_built_up_in_endless_steps_or_of_endless_parts_is_refused()
    {
        var steps = HeavyJpeg(RemoteReceivedTests.Progressive(1_000, 1_000, 200));
        byte[] note = RemoteReceivedTests.Chunk("tEXt", [.. "a\0"u8, .. new byte[3_000]]), parts = With(RemoteReceivedTests.Picture(10, 10, new PngBitmapEncoder()), [.. Enumerable.Repeat(note, 3_000)]);
        foreach (var received in new[] { false, true })
        {
            Assert.Null(PhotoService.Encode(Write("a.jpg", steps, received)).Bytes);
            Assert.Null(PhotoService.Encode(Write("a.png", parts, received)).Bytes);
        }
        Assert.Equal(("a", null, 0), Info("a.jpg"));
        Assert.Equal(("a", null, 0), Info("a.png"));
        // About ten steps are usual.
        Assert.NotNull(PhotoService.Encode(Write("b.jpg", HeavyJpeg(RemoteReceivedTests.Progressive(1_000, 1_000, 12)), received: true)).Bytes);
    }

    /// <summary>What Windows must unpack whole takes memory with every pixel. From a device not more than for its small picture; a
    /// panorama of the person's own is shown as it always was.</summary>
    [Fact]
    public void Only_what_a_device_sent_may_not_be_as_large_as_a_photo_when_it_must_be_unpacked_whole()
    {
        var png = With(RemoteReceivedTests.Plain(9_000, 7_000), Heavy);
        var jpeg = HeavyJpeg(RemoteReceivedTests.Progressive(9_000, 7_000));
        Assert.Null(PhotoService.Encode(Write("a.png", png, received: true)).Bytes);
        Assert.Null(PhotoService.Encode(Write("a.jpg", jpeg, received: true)).Bytes);
        Assert.Equal(2560, Read(PhotoService.Encode(Write("b.png", png)).Bytes!).PixelWidth);
        Assert.Equal(2560, Read(PhotoService.Encode(Write("b.jpg", jpeg)).Bytes!).PixelWidth);
        // Of nobody more than any photo has.
        Assert.Null(PhotoService.Encode(Write("c.jpg", HeavyJpeg(RemoteReceivedTests.Progressive(16_000, 14_000)))).Bytes);
    }

    /// <summary>The frame goes on to the next picture when one does not load, and stops after five in a row, because a drive may be
    /// gone. Pictures that were refused leave the list, so they cannot stop it; when nothing else is there they stay, or the
    /// frame would say that the folder is empty.</summary>
    [Fact]
    public void A_refused_picture_leaves_the_list_until_its_file_changes()
    {
        byte[] bad = With(RemoteReceivedTests.Plain(9_000, 7_000), Heavy), good = RemoteReceivedTests.Picture(20, 10, new PngBitmapEncoder());
        var files = Enumerable.Range(0, 6).Select(i => Write($"bad{i}.png", bad, received: true)).ToArray();
        Assert.Equal(6, Listed().Length);
        foreach (var file in files) Assert.Null(PhotoService.Encode(file).Bytes);
        Assert.Equal(6, Listed().Length);
        Write("good.png", good);
        Assert.Equal(["good"], Listed());
        // A device gets the same list.
        Assert.Single(PhotoService.ForDevice(JsonSerializer.SerializeToNode(_photos.List(Id), JsonOptions.Default))!["items"]!.AsArray());
        File.WriteAllBytes(files[0], good);
        Assert.Equal(["bad0", "good"], Listed());
    }
}