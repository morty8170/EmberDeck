using System.Buffers.Binary;
using System.Diagnostics;
using System.Text;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>What the PC's card shows of received files: names, times and small pictures made here. The pictures come from a
/// device, so what they claim to be counts for nothing.</summary>
public sealed class RemoteReceivedTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("emberdeck-received-").FullName;

    public void Dispose()
    {
        TestFolder.Delete(_root);
    }

    /// <summary>A picture whose left half is red and right half blue.</summary>
    internal static byte[] Picture(int width, int height, BitmapEncoder encoder, ushort orientation = 0)
    {
        var pixels = new byte[width * height * 3];
        for (var y = 0; y < height; y++)
            for (var x = 0; x < width; x++) pixels[(y * width + x) * 3 + (x < width / 2 ? 2 : 0)] = 255;
        var source = BitmapSource.Create(width, height, 96, 96, PixelFormats.Bgr24, null, pixels, width * 3);
        BitmapMetadata? metadata = null;
        if (orientation > 0)
        {
            metadata = new BitmapMetadata("jpg");
            metadata.SetQuery("/app1/ifd/{ushort=274}", orientation);
            metadata.SetQuery("/app1/ifd/{ushort=271}", "SecretPhoneMaker");
        }
        encoder.Frames.Add(BitmapFrame.Create(source, null, metadata, null));
        using var output = new MemoryStream();
        encoder.Save(output);
        return output.ToArray();
    }

    private string Write(string name, byte[] content, bool marked = true)
    {
        var path = Path.Combine(_root, name);
        File.WriteAllBytes(path, content);
        if (marked) RemoteUploadDisk.Mark(path);
        return path;
    }

    internal static BitmapFrame Read(byte[] jpeg)
    {
        var decoder = BitmapDecoder.Create(new MemoryStream(jpeg), BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
        Assert.IsType<JpegBitmapDecoder>(decoder);
        return decoder.Frames[0];
    }

    internal static (byte Red, byte Blue) At(BitmapSource picture, double x, double y)
    {
        var pixel = new byte[4];
        new FormatConvertedBitmap(picture, PixelFormats.Bgra32, null, 0).CopyPixels(new System.Windows.Int32Rect((int)(picture.PixelWidth * x), (int)(picture.PixelHeight * y), 1, 1), pixel, 4, 0);
        return (pixel[2], pixel[0]);
    }

    [Fact]
    public void A_photo_becomes_a_small_picture_and_stays_untouched()
    {
        var original = Picture(3000, 2000, new JpegBitmapEncoder());
        var file = Write("a.jpg", original);
        var small = RemoteUploadPreview.Make(file)!;
        var picture = Read(small);
        Assert.Equal((540, 360), (picture.PixelWidth, picture.PixelHeight));
        Assert.InRange(small.Length, 100, 60_000);
        Assert.True(At(picture, 0.25, 0.5).Red > 200 && At(picture, 0.75, 0.5).Blue > 200);
        Assert.Equal(original, File.ReadAllBytes(file));
        // A small one is not blown up.
        Assert.Equal(40, Read(RemoteUploadPreview.Make(Write("b.png", Picture(40, 50, new PngBitmapEncoder())))!).PixelWidth);
        // A very long one keeps to a size too.
        var strip = Read(RemoteUploadPreview.Make(Write("c.png", Picture(8000, 400, new PngBitmapEncoder())))!);
        Assert.InRange(strip.PixelWidth, 1, 1440);
    }

    /// <summary>Phones store a picture as the sensor saw it and write beside it how it was held.</summary>
    [Theory]
    [InlineData(1, 540, 360, 0.25, 0.5)]
    [InlineData(2, 540, 360, 0.75, 0.5)]
    [InlineData(3, 540, 360, 0.75, 0.5)]
    [InlineData(6, 360, 540, 0.5, 0.25)]
    [InlineData(8, 360, 540, 0.5, 0.75)]
    [InlineData(99, 540, 360, 0.25, 0.5)]
    public void It_stands_upright_and_tells_nothing_about_the_phone(int orientation, int width, int height, double redX, double redY)
    {
        var small = RemoteUploadPreview.Make(Write("a.jpg", Picture(1200, 800, new JpegBitmapEncoder(), (ushort)orientation)))!;
        var picture = Read(small);
        Assert.Equal((width, height), (picture.PixelWidth, picture.PixelHeight));
        Assert.True(At(picture, redX, redY).Red > 200, $"{orientation}");
        Assert.DoesNotContain("SecretPhoneMaker", Encoding.Latin1.GetString(small));
        Assert.DoesNotContain("Exif", Encoding.Latin1.GetString(small));
    }

    [Fact]
    public void What_is_no_picture_of_a_known_kind_gives_none()
    {
        var png = Picture(10, 10, new PngBitmapEncoder());
        Assert.NotNull(RemoteUploadPreview.Make(Write("good.dat", png)));
        Assert.Null(RemoteUploadPreview.Make(Write("a.jpg", "MZ"u8.ToArray())));
        Assert.Null(RemoteUploadPreview.Make(Write("b.jpg", [])));
        Assert.Null(RemoteUploadPreview.Make(Write("c.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"/>"u8.ToArray())));
        // Windows could read it; phones do not send it, so its reader stays shut.
        Assert.Null(RemoteUploadPreview.Make(Write("d.tif", Picture(10, 10, new TiffBitmapEncoder()))));
        Assert.Null(RemoteUploadPreview.Make(Write("d.bmp", Picture(10, 10, new BmpBitmapEncoder()))));
        Assert.Null(RemoteUploadPreview.Make(Write("e.png", png[..40])));
        Assert.Null(RemoteUploadPreview.Make(Path.Combine(_root, "gibt es nicht.jpg")));
        var held = Write("f.png", png);
        using (new FileStream(held, FileMode.Open, FileAccess.Read, FileShare.None)) Assert.Null(RemoteUploadPreview.Make(held));
    }

    /// <summary>A few bytes can describe a picture that takes gigabytes.</summary>
    [Fact]
    public void A_picture_that_claims_to_be_huge_is_not_decoded()
    {
        var png = Picture(10, 10, new PngBitmapEncoder());
        BinaryPrimitives.WriteInt32BigEndian(png.AsSpan(16), 60_000);
        BinaryPrimitives.WriteInt32BigEndian(png.AsSpan(20), 60_000);
        BinaryPrimitives.WriteUInt32BigEndian(png.AsSpan(29), Crc(png.AsSpan(12, 17)));
        var before = Process.GetCurrentProcess().PeakWorkingSet64;
        Assert.Null(RemoteUploadPreview.Make(Write("a.png", png)));
        Assert.InRange(Process.GetCurrentProcess().PeakWorkingSet64 - before, 0, 200_000_000);

    }

    private static uint Crc(ReadOnlySpan<byte> bytes)
    {
        var crc = 0xFFFFFFFFu;
        foreach (var b in bytes)
        {
            crc ^= b;
            for (var i = 0; i < 8; i++) crc = (crc & 1) != 0 ? 0xEDB88320u ^ (crc >> 1) : crc >> 1;
        }
        return ~crc;
    }

    internal static byte[] Chunk(string type, byte[] content)
    {
        var chunk = new byte[12 + content.Length];
        BinaryPrimitives.WriteInt32BigEndian(chunk, content.Length);
        Encoding.ASCII.GetBytes(type).CopyTo(chunk, 4);
        content.CopyTo(chunk, 8);
        BinaryPrimitives.WriteUInt32BigEndian(chunk.AsSpan(8 + content.Length), Crc(chunk.AsSpan(4, 4 + content.Length)));
        return chunk;
    }

    /// <summary>Windows keeps a list of everything beside the picture, too: a million short texts took 23 seconds and 850 MB.</summary>
    [Fact]
    public void A_picture_with_thousands_of_small_parts_is_not_opened()
    {
        var png = Picture(10, 10, new PngBitmapEncoder());
        byte[] Png(string type, byte[] content, int count) => [.. png[..33], .. Enumerable.Repeat(Chunk(type, content), count).SelectMany(b => b), .. png[33..]];
        Assert.NotNull(RemoteUploadPreview.Make(Write("a.png", Png("tEXt", "a\0b"u8.ToArray(), 100))));
        Assert.Null(RemoteUploadPreview.Make(Write("b.png", Png("tEXt", "a\0b"u8.ToArray(), 3_000))));
        // A large screenshot is cut into thousands of pieces, so those count apart.
        Assert.NotNull(RemoteUploadPreview.Make(Write("c.png", Png("IDAT", [], 3_000))));
        Assert.Null(RemoteUploadPreview.Make(Write("d.png", Png("IDAT", [], 30_000))));

        var jpeg = Picture(10, 10, new JpegBitmapEncoder());
        byte[] Jpeg(byte[] into, int at, int count) => [.. into[..at], .. Enumerable.Repeat(new byte[] { 0xFF, 0xFE, 0, 3, 1 }, count).SelectMany(b => b), .. into[at..]];
        Assert.NotNull(RemoteUploadPreview.Make(Write("a.jpg", Jpeg(jpeg, 2, 100))));
        Assert.Null(RemoteUploadPreview.Make(Write("b.jpg", Jpeg(jpeg, 2, 3_000))));
        // Between its steps as well.
        var steps = Progressive(100, 100, 2);
        var second = steps.AsSpan().LastIndexOf((ReadOnlySpan<byte>)[0xFF, 0xDA]);
        Assert.NotNull(RemoteUploadPreview.Make(Write("c.jpg", Jpeg(steps, second, 100))));
        Assert.Null(RemoteUploadPreview.Make(Write("d.jpg", Jpeg(steps, second, 3_000))));
    }

    /// <summary>Texts in a PNG may be packed. Windows unpacks each one completely: 127 KB took 7 seconds and 400 MB, 1 MB took
    /// 53 seconds and 2 GB. So Windows gets the picture's own parts and nothing else.</summary>
    [Fact]
    public void Packed_texts_beside_a_picture_cost_nothing()
    {
        using var packed = new MemoryStream();
        using (var zip = new System.IO.Compression.ZLibStream(packed, System.IO.Compression.CompressionLevel.Optimal, leaveOpen: true))
            for (var i = 0; i < 128; i++) zip.Write(new byte[1 << 20]);
        byte[] text = Chunk("iTXt", [.. "a\0\u0001\0\0\0"u8, .. packed.ToArray()]), png = Picture(100, 100, new PngBitmapEncoder());
        byte[] before = [.. png[..33], .. text, .. text, .. png[33..]], behind = [.. png[..^12], .. text, .. png[^12..]];
        foreach (var file in new[] { before, behind })
        {
            var watch = Stopwatch.StartNew();
            var picture = Read(RemoteUploadPreview.Make(Write("a.png", file))!);
            Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(1.5));
            Assert.True(At(picture, 0.25, 0.5).Red > 200 && At(picture, 0.75, 0.5).Blue > 200);
        }
    }

    /// <summary>What belongs to the picture itself is still there: colours of a table, and parts one can see through.</summary>
    [Fact]
    public void A_png_with_a_table_of_colours_keeps_them()
    {
        var pixels = new byte[100 * 100];
        for (var i = 0; i < pixels.Length; i++) pixels[i] = (byte)(i % 100 < 50 ? 0 : 1);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(BitmapSource.Create(100, 100, 96, 96, PixelFormats.Indexed8, new BitmapPalette([Colors.Red, Colors.Blue]), pixels, 100)));
        using var output = new MemoryStream();
        encoder.Save(output);
        var picture = Read(RemoteUploadPreview.Make(Write("a.png", output.ToArray()))!);
        Assert.True(At(picture, 0.25, 0.5).Red > 200 && At(picture, 0.75, 0.5).Blue > 200);
    }

    /// <summary>A PNG that is really there, of one colour, so small on the drive and large in memory.</summary>
    internal static byte[] Plain(int width, int height, PngInterlaceOption interlace = PngInterlaceOption.Off)
    {
        var source = BitmapSource.Create(width, height, 96, 96, PixelFormats.BlackWhite, null, new byte[(width + 7) / 8 * height], (width + 7) / 8);
        var encoder = new PngBitmapEncoder { Interlace = interlace };
        encoder.Frames.Add(BitmapFrame.Create(source));
        using var output = new MemoryStream();
        encoder.Save(output);
        return output.ToArray();
    }

    /// <summary>PNG and GIF have to be unpacked whole; phones send screenshots that way, never photos of this size.</summary>
    [Fact]
    public void A_picture_that_must_be_unpacked_whole_may_not_be_as_large_as_a_photo()
    {
        Assert.NotNull(RemoteUploadPreview.Make(Write("screenshot.png", Plain(1440, 30_000))));
        Assert.Null(RemoteUploadPreview.Make(Write("large.png", Plain(9_000, 7_000))));
        Assert.Null(RemoteUploadPreview.Make(Write("large2.png", Plain(9_000, 7_000, PngInterlaceOption.On))));
    }

    /// <summary>A progressive JPEG, grey, without any content: a few hundred kilobytes that describe a picture of any size.</summary>
    /// <param name="steps">Further scans that say "nothing more" for one band each.</param>
    internal static byte[] Progressive(int width, int height, int steps = 0)
    {
        var bytes = new List<byte> { 0xFF, 0xD8, 0xFF, 0xDB, 0, 67, 0 };
        bytes.AddRange(Enumerable.Repeat((byte)1, 64));
        bytes.AddRange([0xFF, 0xC2, 0, 11, 8, (byte)(height >> 8), (byte)height, (byte)(width >> 8), (byte)width, 1, 1, 0x11, 0]);
        // One code of one bit: "no difference".
        bytes.AddRange([0xFF, 0xC4, 0, 20, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        bytes.AddRange([0xFF, 0xDA, 0, 8, 1, 1, 0, 0, 0, 0]);
        var blocks = (width + 7) / 8 * ((height + 7) / 8);
        bytes.AddRange(new byte[(blocks + 7) / 8]);
        // One code of one bit: a run of 2^14 blocks and 14 bits more.
        if (steps > 0) bytes.AddRange([0xFF, 0xC4, 0, 20, 0x10, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xE0]);
        for (var step = 0; step < steps; step++)
        {
            bytes.AddRange([0xFF, 0xDA, 0, 8, 1, 1, 0, (byte)(1 + step % 63), (byte)(1 + step % 63), 0]);
            bytes.AddRange(new byte[(blocks / 16384 + 1) * 15 / 8 + 1]);
        }
        bytes.AddRange([0xFF, 0xD9]);
        return [.. bytes];
    }

    /// <summary>A plain JPEG whose three colours come one after the other instead of together.</summary>
    private static byte[] OneColourAfterTheOther(int width, int height)
    {
        var bytes = new List<byte> { 0xFF, 0xD8, 0xFF, 0xDB, 0, 67, 0 };
        bytes.AddRange(Enumerable.Repeat((byte)1, 64));
        bytes.AddRange([0xFF, 0xC0, 0, 17, 8, (byte)(height >> 8), (byte)height, (byte)(width >> 8), (byte)width, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]);
        foreach (var table in new byte[] { 0x00, 0x10 }) bytes.AddRange([0xFF, 0xC4, 0, 20, table, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        for (byte colour = 1; colour <= 3; colour++)
        {
            bytes.AddRange([0xFF, 0xDA, 0, 8, 1, colour, 0, 0, 63, 0]);
            bytes.AddRange(new byte[((width + 7) / 8 * ((height + 7) / 8) * 2 + 7) / 8]);
        }
        bytes.AddRange([0xFF, 0xD9]);
        return [.. bytes];
    }

    [Fact]
    public void Nor_one_whose_colours_come_one_after_the_other()
    {
        Assert.NotNull(RemoteUploadPreview.Make(Write("small.jpg", OneColourAfterTheOther(4_000, 3_000))));
        Assert.Null(RemoteUploadPreview.Make(Write("large.jpg", OneColourAfterTheOther(9_000, 7_000))));
    }

    /// <summary>A few hundred bytes a step, and each one goes over the whole picture again.</summary>
    [Fact]
    public void A_jpeg_of_thousands_of_steps_is_not_built_up()
    {
        Assert.NotNull(RemoteUploadPreview.Make(Write("usual.jpg", Progressive(1_000, 1_000, 12))));
        Assert.Null(RemoteUploadPreview.Make(Write("steps.jpg", Progressive(1_000, 1_000, 200))));
    }

    /// <summary>Windows counts and keeps every picture of a file before the first one is shown: a few megabytes of empty ones
    /// took a gigabyte. Phones take no photos as GIF.</summary>
    [Fact]
    public void Files_of_many_pictures_are_not_opened()
    {
        Assert.Null(RemoteUploadPreview.Make(Write("a.gif", Picture(10, 10, new GifBitmapEncoder()))));
        byte[] still = [.. "RIFF"u8, 1, 0, 0, 0, .. "WEBPVP8 "u8, 1, 0, 0, 0, 0xFF, 0, 0, 0], extended = [.. "RIFF"u8, 1, 0, 0, 0, .. "WEBPVP8X"u8, 10, 0, 0, 0, 0x3D, 0, 0, 0], moving = [.. extended];
        moving[20] = 0x02;
        Assert.Equal((true, true, false), (RemoteUploadPreview.Known(still), RemoteUploadPreview.Known(extended), RemoteUploadPreview.Known(moving)));

        static MemoryStream Heic(uint list)
        {
            var bytes = new byte[24 + 8];
            BinaryPrimitives.WriteUInt32BigEndian(bytes, 24);
            "ftypheic"u8.CopyTo(bytes.AsSpan(4));
            BinaryPrimitives.WriteUInt32BigEndian(bytes.AsSpan(24), list);
            "meta"u8.CopyTo(bytes.AsSpan(28));
            return new(bytes);
        }
        Assert.True(RemoteUploadPreview.FewPictures(Heic(4_000)));
        // Too long a list, one without an end, one of 64 bits, and none at all.
        foreach (var list in new uint[] { 2_000_000, 0, 1 }) Assert.False(RemoteUploadPreview.FewPictures(Heic(list)), list + "");
        Assert.False(RemoteUploadPreview.FewPictures(new MemoryStream(new byte[100])));
    }

    [Fact]
    public void Nor_may_a_jpeg_that_is_built_up_in_steps()
    {
        Assert.NotNull(RemoteUploadPreview.Make(Write("small.jpg", Progressive(4_000, 3_000))));
        Assert.Null(RemoteUploadPreview.Make(Write("large.jpg", Progressive(9_000, 7_000))));
    }

    private static async Task<RemoteReceived> Shown(Func<string, byte[]?>? make = null)
    {
        var received = new RemoteReceived { Make = make ?? RemoteUploadPreview.Make };
        await received.WantAsync(true);
        return received;
    }

    /// <summary>What nobody looks at costs nothing: the bytes come from a device.</summary>
    [Fact]
    public async Task Pictures_are_made_only_while_somebody_looks()
    {
        var made = 0;
        var received = new RemoteReceived { Make = _ => { made++; return [1]; } };
        await received.AddAsync(Write("a.jpg", [1]));
        received.Restore(_root);
        Assert.Equal((0, "a.jpg", false), (made, received.List().Single().Name, received.List().Single().Picture));
        await received.WantAsync(true);
        Assert.True(received.List().Single().Picture);
        await received.WantAsync(false);
        await received.AddAsync(Write("b.jpg", [1]));
        Assert.Equal(1, made);
        await received.WantAsync(true);
        await received.WantAsync(true);
        Assert.Equal(2, made);
    }

    /// <summary>A phone that sends hundreds: only what is shown is unpacked, the newest first.</summary>
    [Fact]
    public async Task Of_many_only_the_newest_are_made()
    {
        var made = new List<string>();
        var received = new RemoteReceived { Make = file => { made.Add(Path.GetFileName(file)); return file.EndsWith(".pdf", StringComparison.Ordinal) ? null : [1]; } };
        for (var i = 0; i < 40; i++) await received.AddAsync(Write($"{i:00}.jpg", [1]));
        for (var i = 0; i < 5; i++) await received.AddAsync(Write($"{i}.pdf", [1]));
        await received.WantAsync(true);
        // Five that are no pictures, then the ones that are shown.
        Assert.Equal(5 + RemoteReceived.Pictures, made.Count);
        Assert.Equal(["4.pdf", "39.jpg", $"{40 - RemoteReceived.Pictures:00}.jpg"], new[] { made[0], made[5], made[^1] });
        Assert.Equal(RemoteReceived.Pictures, received.List().Count(f => f.Picture));
        await received.WantAsync(true);
        Assert.Equal(5 + RemoteReceived.Pictures, made.Count);
    }

    [Fact]
    public async Task When_newer_ones_are_deleted_an_older_picture_comes_back()
    {
        var received = await Shown(_ => [1]);
        for (var i = 0; i < RemoteReceived.Pictures + 2; i++) await received.AddAsync(Write($"{i:00}.jpg", [1]));
        File.Delete(Path.Combine(_root, $"{RemoteReceived.Pictures + 1:00}.jpg"));
        Assert.Equal(RemoteReceived.Pictures - 1, received.List().Count(f => f.Picture));
        await received.WantAsync(true);
        var list = received.List();
        Assert.All(list.Take(RemoteReceived.Pictures), f => Assert.True(f.Picture, f.Name));
        Assert.Equal(("00.jpg", false), (list[^1].Name, list[^1].Picture));
    }

    /// <summary>Deleted by the person and sent again: the new file, not what is left of the old one.</summary>
    [Fact]
    public async Task A_file_sent_again_under_the_same_name_is_the_new_one()
    {
        var received = await Shown(file => [(byte)new FileInfo(file).Length]);
        await received.AddAsync(Write("a.jpg", new byte[1]));
        await received.AddAsync(Write("b.jpg", new byte[2]));
        File.Delete(Path.Combine(_root, "a.jpg"));
        await received.AddAsync(Write("a.jpg", new byte[3]));
        var list = received.List();
        Assert.Equal([("a.jpg", 3L), ("b.jpg", 2L)], list.Select(f => (f.Name, f.Size)));
        Assert.Equal([3], received.Preview(list[0].Id)!);
    }

    [Fact]
    public async Task The_newest_come_first_with_a_picture_where_there_is_one()
    {
        var received = await Shown();
        var changes = 0;
        received.Changed += () => Interlocked.Increment(ref changes);
        await received.AddAsync(Write("a.pdf", new byte[5]));
        await received.AddAsync(Write("b.jpg", Picture(800, 600, new JpegBitmapEncoder())));
        var list = received.List();
        Assert.Equal([("b.jpg", true), ("a.pdf", false)], list.Select(f => (f.Name, f.Picture)));
        Assert.Equal(5, list[1].Size);
        Assert.NotNull(received.Preview(list[0].Id));
        Assert.Null(received.Preview(list[1].Id));
        Assert.Null(received.Preview("x"));
        // An id is no place on the drive.
        Assert.All(list, file => Assert.Matches("^[A-Za-z0-9_-]{16}$", file.Id));
        Assert.True(changes >= 2);
    }

    [Fact]
    public async Task What_the_person_deleted_is_not_shown_any_more()
    {
        var received = await Shown();
        var file = Write("a.png", Picture(10, 10, new PngBitmapEncoder()));
        await received.AddAsync(file);
        var id = received.List().Single().Id;
        File.Delete(file);
        Assert.Empty(received.List());
        Assert.Null(received.Preview(id));
    }

    [Fact]
    public async Task Only_so_many_are_kept_and_fewer_pictures()
    {
        var received = await Shown();
        var picture = Picture(10, 10, new PngBitmapEncoder());
        for (var i = 0; i < RemoteReceived.Kept + 5; i++) await received.AddAsync(Write($"{i}.png", picture));
        var list = received.List();
        Assert.Equal(RemoteReceived.Kept, list.Count);
        Assert.Equal((RemoteReceived.Kept + 4) + ".png", list[0].Name);
        Assert.Equal(RemoteReceived.Pictures, list.Count(f => f.Picture));
        Assert.All(list.Take(RemoteReceived.Pictures), f => Assert.NotNull(received.Preview(f.Id)));
    }

    /// <summary>After a restart the card is not empty. Only files with EmberDeck's own mark count: in a folder the person
    /// chose, other pictures are nobody's business.</summary>
    [Fact]
    public async Task After_a_restart_the_newest_received_ones_are_back_and_no_others()
    {
        var picture = Picture(10, 10, new PngBitmapEncoder());
        for (var i = 0; i < RemoteReceived.Pictures + 3; i++) File.SetLastWriteTimeUtc(Write($"{i:00}.png", picture), DateTime.UtcNow.AddHours(-100 + i));
        Write("mine.png", picture, marked: false);
        Write(".emberdeck-AAAAAAAAAAAAAAAAAAAAAA.part", picture);
        var received = await Shown();
        await received.AddAsync(Write("new.png", picture));
        received.Restore(_root);
        await received.WantAsync(true);
        var names = received.List().Select(f => f.Name).ToList();
        Assert.Equal("new.png", names[0]);
        Assert.Equal($"{RemoteReceived.Pictures + 2:00}.png", names[1]);
        Assert.Equal(names.Count, names.Distinct().Count());
        Assert.DoesNotContain("mine.png", names);
        Assert.DoesNotContain(names, name => name.EndsWith(".part", StringComparison.Ordinal));
        Assert.Equal(RemoteReceived.Pictures, received.List().Count(f => f.Picture));
        // All of them count, not only the ones with a picture.
        Assert.Equal(RemoteReceived.Pictures + 4, names.Count);
        // Nothing new: nobody is told, for whoever looks because of that would look again and again.
        var told = 0;
        received.Changed += () => told++;
        Assert.True(received.Restore(_root));
        new RemoteReceived().Restore(Path.Combine(_root, "gibt es nicht"));
        Assert.Equal(0, told);
    }

    /// <summary>The card shows what lies in the folder in use. The one from before keeps its files; they only leave the list.</summary>
    [Fact]
    public async Task Another_folder_takes_the_place_of_the_one_before()
    {
        var received = await Shown(_ => [1]);
        await received.AddAsync(Write("a.jpg", [1]));
        var other = Directory.CreateDirectory(Path.Combine(_root, "Fotos")).FullName;
        File.WriteAllBytes(Path.Combine(other, "b.jpg"), [1]);
        RemoteUploadDisk.Mark(Path.Combine(other, "b.jpg"));
        received.Restore(other + "\\");
        Assert.Equal(["b.jpg"], received.List().Select(f => f.Name));
        Assert.True(File.Exists(Path.Combine(_root, "a.jpg")));
        // The same folder by a link: what arrived is known by where it really lies, so nothing stands there twice.
        var link = Path.Combine(_root, "link");
        using (var run = Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), $"/c mklink /J \"{link}\" \"{other}\"") { CreateNoWindow = true, UseShellExecute = false, RedirectStandardOutput = true })!)
        {
            run.WaitForExit();
            Assert.Equal(0, run.ExitCode);
        }
        received.Restore(link);
        Assert.Equal(["b.jpg"], received.List().Select(f => f.Name));
    }

    /// <summary>The page gets the small picture by its id, and nobody else gets anything.</summary>
    [Fact]
    public async Task Only_the_dashboard_gets_a_picture_and_only_by_its_id()
    {
        var received = await Shown(_ => [7, 8, 9]);
        await received.AddAsync(Write("a.jpg", [1]));
        var file = Assert.Single(received.List());
        var pictures = new ReceivedPictures(received);
        static string At(string id) => $"https://{ReceivedPictures.Host}/{id}";
        const string deck = "https://emberdeck.local/";
        Assert.Equal([7, 8, 9], pictures.Serve(At(file.Id), deck));
        foreach (var referrer in new[] { null, "", "https://wallpaper.emberdeck.local/1/index.html", "https://emberdeck.local.example.com/", "http://emberdeck.local/" }) Assert.Null(pictures.Serve(At(file.Id), referrer));
        foreach (var id in new[] { "", "a.jpg", "x/a.jpg", file.Id + "/", file.Id + "x", _root }) Assert.Null(pictures.Serve(At(id), deck));
        Assert.Null(pictures.Serve($"https://cover.emberdeck.local/{file.Id}", deck));
        // The page may load it: its policy names the host.
        Assert.Contains($"https://{ReceivedPictures.Host}", Repository.Read("src/ui/index.html"), StringComparison.Ordinal);
    }
}
