using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>Encoded sizes, file sizes and the memory limit: the numbers of the design's table.</summary>
public sealed class CaptureSizesTests
{
    /// <summary>The threat model (T44) names it: what a device can write at most, whatever the screen, the quality and the memory, also with
    /// pictures that take more than the mean rate.</summary>
    [Fact]
    public void No_clip_is_larger_than_1100_megabytes_so_a_device_writes_at_most_33_GB_an_hour()
    {
        var largest = 0L;
        foreach (var (width, height) in new[] { (1280, 720), (1920, 1080), (2560, 1440), (3440, 1440), (3840, 1600), (3840, 2160), (5120, 1440), (5120, 2880), (7680, 4320), (2160, 3840) })
            foreach (var quality in Enum.GetValues<CaptureQuality>())
                foreach (var seconds in new[] { 5, 15, 30, 45, 60, 90, 120, 299, 300 })
                    largest = Math.Max(largest, CaptureSizes.RingBytes(CaptureSizes.For(width, height, CaptureSizes.Used(width, height, quality, seconds, 128L << 30)), seconds));
        Assert.InRange(largest, 900_000_000, 1_100_000_000);
        Assert.Equal((30, 120), (CaptureAllowance.ClipsPerHour, CaptureAllowance.ShotsPerHour));
        var model = Repository.Read("docs/security/THREAT_MODEL.md");
        Assert.Contains("höchstens 1,1 GB", model, StringComparison.Ordinal);
        Assert.Contains("höchstens 33 GB in der Stunde", model, StringComparison.Ordinal);
    }

    private const long GB = 1L << 30;

    [Theory]
    [InlineData(1920, 1080, "Small", 1280, 720, 30, 4.0, new[] { 8, 16, 31, 63, 157 })]
    [InlineData(1920, 1080, "Normal", 1920, 1080, 60, 12.4, new[] { 24, 47, 95, 190, 474 })]
    [InlineData(2560, 1440, "Full", 2560, 1440, 60, 22.1, new[] { 42, 84, 167, 335, 837 })]
    [InlineData(3440, 1440, "Normal", 2580, 1080, 60, 16.7, new[] { 32, 63, 127, 254, 634 })]
    [InlineData(3440, 1440, "Full", 3440, 1440, 60, 29.7, new[] { 56, 112, 224, 449, 1122 })]
    [InlineData(5120, 1440, "Full", 4096, 1152, 60, 28.3, new[] { 53, 107, 214, 428, 1069 })]
    public void The_table(int width, int height, string quality, int encodedWidth, int encodedHeight, int fps, double mbits, int[] megabytes)
    {
        var size = CaptureSizes.For(width, height, Enum.Parse<CaptureQuality>(quality));
        Assert.Equal((encodedWidth, encodedHeight, fps), (size.Width, size.Height, size.Fps));
        Assert.Equal(mbits, Math.Round(size.BitsPerSecond / 1e6, 1));
        Assert.Equal(size.BitsPerSecond * 3 / 2, size.PeakBitsPerSecond);
        Assert.Equal(megabytes, new[] { 15, 30, 60, 120, 300 }.Select(s => (int)Math.Round(CaptureSizes.ClipBytes(size, s) / 1e6)));
    }

    [Fact]
    public void Upright_screens_are_measured_by_their_shorter_side()
    {
        Assert.Equal((1080, 1920), Of(1440, 2560, CaptureQuality.Normal));
        Assert.Equal((720, 1280), Of(1080, 1920, CaptureQuality.Small));
        Assert.Equal((1152, 4096), Of(1440, 5120, CaptureQuality.Full));
        static (int, int) Of(int w, int h, CaptureQuality q) { var s = CaptureSizes.For(w, h, q); return (s.Width, s.Height); }
    }

    [Fact]
    public void Every_size_is_even_never_enlarged_and_keeps_its_shape()
    {
        foreach (var (w, h) in new[] { (1366, 768), (1367, 769), (800, 480), (1540, 720), (1920, 480), (1024, 600), (3840, 2160), (7680, 2160), (5120, 2160), (1081, 1921), (1, 1) })
            foreach (var quality in Enum.GetValues<CaptureQuality>())
            {
                var s = CaptureSizes.For(w, h, quality);
                Assert.True(s.Width % 2 == 0 && s.Height % 2 == 0 && s.Width >= 2 && s.Height >= 2, $"{w}x{h} {quality}: {s}");
                Assert.True(s.Width <= Math.Max(2, w) && s.Height <= Math.Max(2, h) && s.Width <= 4096 && s.Height <= 4096, $"{w}x{h} {quality}: {s}");
                if (w > 2) Assert.InRange(s.Width / (double)s.Height / (w / (double)h), 0.99, 1.01);
            }
    }

    [Fact]
    public void Smaller_goes_one_step_at_a_time()
    {
        Assert.Equal(CaptureQuality.Normal, CaptureSizes.Smaller(CaptureQuality.Full));
        Assert.Equal(CaptureQuality.Small, CaptureSizes.Smaller(CaptureQuality.Normal));
        Assert.Null(CaptureSizes.Smaller(CaptureQuality.Small));
    }

    [Fact]
    public void The_ring_may_take_an_eighth_of_the_memory_and_at_most_1_GB()
    {
        Assert.Equal(GB / 2, CaptureSizes.RingLimit(4 * GB));
        Assert.Equal(GB, CaptureSizes.RingLimit(8 * GB));
        Assert.Equal(GB, CaptureSizes.RingLimit(32 * GB));
        // Unknown memory: the careful end, never no limit.
        Assert.Equal(GB / 2, CaptureSizes.RingLimit(0));
        Assert.Equal(GB / 2, CaptureSizes.RingLimit(-1));
    }

    [Fact]
    public void The_ring_takes_two_seconds_more_and_room_for_busy_pictures()
    {
        // (16,718,400 + 192,000 bits) x 32 s / 8 x 1.2
        Assert.Equal(81_169_920, CaptureSizes.RingBytes(CaptureSizes.For(3440, 1440, CaptureQuality.Normal), 30));
    }

    [Theory]
    [InlineData(4, 3440, 1440, 30, "Full", "Full")] [InlineData(4, 3440, 1440, 120, "Full", "Normal")] [InlineData(4, 2560, 1440, 300, "Full", "Small")] [InlineData(4, 3440, 1440, 300, "Full", "Small")] [InlineData(4, 1920, 1080, 300, "Normal", "Small")] [InlineData(4, 1920, 1080, 120, "Normal", "Normal")]
    [InlineData(8, 3440, 1440, 120, "Full", "Full")] [InlineData(8, 3440, 1440, 300, "Full", "Normal")] [InlineData(32, 3440, 1440, 300, "Full", "Normal")] [InlineData(32, 2560, 1440, 300, "Full", "Full")]
    [InlineData(32, 1920, 1080, 15, "Small", "Small")] [InlineData(1, 3840, 2160, 300, "Full", "Small")]
    public void Too_much_memory_lowers_the_quality_and_never_the_time(int gigabytes, int width, int height, int seconds, string wanted, string used)
    {
        var got = CaptureSizes.Used(width, height, Enum.Parse<CaptureQuality>(wanted), seconds, gigabytes * GB);
        Assert.Equal(Enum.Parse<CaptureQuality>(used), got);
        if (got != CaptureQuality.Small) Assert.True(CaptureSizes.RingBytes(CaptureSizes.For(width, height, got), seconds) <= CaptureSizes.RingLimit(gigabytes * GB));
    }

    [Fact]
    public void What_the_person_reads()
    {
        Assert.Equal(200, CaptureSizes.ShownMemory(CaptureSizes.For(3440, 1440, CaptureQuality.Normal), 30));
        // Never less than what was measured in the whole program with 15 s.
        foreach (var (width, height, quality, measured) in new[] { (1920, 1080, CaptureQuality.Small, 77), (1920, 1080, CaptureQuality.Normal, 118), (3440, 1440, CaptureQuality.Normal, 163), (3440, 1440, CaptureQuality.Full, 214) })
            Assert.InRange(CaptureSizes.ShownMemory(CaptureSizes.For(width, height, quality), 15), measured, measured + 100);
        Assert.Equal(0, CaptureSizes.ShownMemory(CaptureSizes.For(3440, 1440, CaptureQuality.Full), 300) % 50);
        int Shown(double megabytes) => CaptureSizes.ShownMegabytes((long)(megabytes * 1e6));
        Assert.Equal((8, 16, 19), (Shown(7.9), Shown(15.7), Shown(19.4)));
        Assert.Equal((20, 45, 65, 95), (Shown(20), Shown(47.4), Shown(63), Shown(95.1)));
        Assert.Equal((100, 110, 250, 990), (Shown(99), Shown(112), Shown(254), Shown(989)));
        Assert.Equal((1000, 1100, 1200), (Shown(999), Shown(1122), Shown(1160)));
        Assert.Equal((0, 1), (Shown(0), Shown(0.1)));
    }
}
