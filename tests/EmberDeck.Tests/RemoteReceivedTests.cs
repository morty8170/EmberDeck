using System.Buffers.Binary;
using System.Diagnostics;
using System.Text;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>What the PC's card shows of received files: names, times and small pictures made here. The pictures come from a
/// device, so what they claim to be counts for nothing.</summary>
public sealed class RemoteReceivedTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("emberdeck-received-").FullName;

    public void Dispose()
    {
        try { Directory.Delete(_root, true); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* left to Windows */ }
    }

    /// <summary>A picture whose left half is red and right half blue.</summary>
    private static byte[] Picture(int width, int height, BitmapEncoder encoder, ushort orientation = 0)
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

    private static BitmapFrame Read(byte[] jpeg)
    {
        var decoder = BitmapDecoder.Create(new MemoryStream(jpeg), BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
        Assert.IsType<JpegBitmapDecoder>(decoder);
        return decoder.Frames[0];
    }

    private static (byte Red, byte Blue) At(BitmapSource picture, double x, double y)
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

        static uint Crc(ReadOnlySpan<byte> bytes)
        {
            var crc = 0xFFFFFFFFu;
            foreach (var b in bytes)
            {
                crc ^= b;
                for (var i = 0; i < 8; i++) crc = (crc & 1) != 0 ? 0xEDB88320u ^ (crc >> 1) : crc >> 1;
            }
            return ~crc;
        }
    }

    [Fact]
    public async Task The_newest_come_first_with_a_picture_where_there_is_one()
    {
        var received = new RemoteReceived();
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
        var received = new RemoteReceived();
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
        var received = new RemoteReceived();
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
        var received = new RemoteReceived();
        await received.AddAsync(Write("new.png", picture));
        await received.RestoreAsync(_root);
        var names = received.List().Select(f => f.Name).ToList();
        Assert.Equal("new.png", names[0]);
        Assert.Equal("14.png", names[1]);
        Assert.Equal(names.Count, names.Distinct().Count());
        Assert.DoesNotContain("mine.png", names);
        Assert.DoesNotContain(names, name => name.EndsWith(".part", StringComparison.Ordinal));
        Assert.Equal(RemoteReceived.Pictures, received.List().Count(f => f.Picture));
        await new RemoteReceived().RestoreAsync(Path.Combine(_root, "gibt es nicht"));
    }
}
