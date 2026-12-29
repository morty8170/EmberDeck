namespace EmberDeck.Services.Capture;

/// <summary>How large a clip is encoded, at how many pictures and bits per second.</summary>
internal readonly record struct EncodedSize(int Width, int Height, int Fps, long BitsPerSecond)
{
    public long PeakBitsPerSecond => BitsPerSecond * 3 / 2;
}

/// <summary>Sizes, bit rates, megabytes and the memory limit of the kept seconds. Pure.</summary>
internal static class CaptureSizes
{
    /// <summary>H.264 encoders of graphics cards refuse more.</summary>
    private const int Longest = 4096;
    private const long SoundBits = 192_000, GB = 1L << 30;
    /// <summary>The ring keeps this much more than asked for: a clip starts at the key frame before it.</summary>
    private const int Spare = 2;
    /// <summary>What the finished engine takes beside the kept seconds (driver, textures, sound), measured in the whole program: 73 MB for
    /// 1280 x 720, 91 for 1920 x 1080, 61 to 120 for 2580 x 1080, 151 for 3440 x 1440.</summary>
    private const long Engine = 60_000_000, EnginePerPixel = 18;
    /// <summary>With busy pictures the encoders go over their mean rate: up to 19 % were measured.</summary>
    private const double Peaks = 1.2;

    /// <summary>The encoded size for a screen of <paramref name="width"/> × <paramref name="height"/>, upright ones by their
    /// shorter side too: same shape, even numbers, never enlarged.</summary>
    public static EncodedSize For(int width, int height, CaptureQuality quality)
    {
        var most = quality switch { CaptureQuality.Small => 720, CaptureQuality.Normal => 1080, _ => int.MaxValue };
        int shorter = Math.Max(1, Math.Min(width, height)), longer = Math.Max(1, Math.Max(width, height));
        var scale = Math.Min(1, Math.Min(most / (double)shorter, Longest / (double)longer));
        int Even(int side) => Math.Max(2, Math.Min((int)Math.Round(side * scale / 2) * 2, side / 2 * 2));
        int w = Even(width), h = Even(height);
        return quality == CaptureQuality.Small ? new(w, h, 30, 4_000_000) : new(w, h, 60, w * (long)h * 6);
    }

    /// <summary>One step down, null below the smallest.</summary>
    public static CaptureQuality? Smaller(CaptureQuality quality) => quality switch { CaptureQuality.Full => CaptureQuality.Normal, CaptureQuality.Normal => CaptureQuality.Small, _ => null };

    /// <summary>What a clip of this length takes on the drive, with sound.</summary>
    public static long ClipBytes(EncodedSize size, double seconds) => (long)((size.BitsPerSecond + SoundBits) * seconds / 8);

    /// <summary>What the kept seconds take in memory.</summary>
    public static long RingBytes(EncodedSize size, int seconds) => (long)(ClipBytes(size, seconds + Spare) * Peaks);

    /// <summary>The smaller of 1 GB and an eighth of the installed memory; without an answer from Windows as if it were 4 GB.</summary>
    public static long RingLimit(long installedMemory) => Math.Min(GB, (installedMemory > 0 ? installedMemory : 4 * GB) / 8);

    /// <summary>The quality that fits into the limit: one step down at a time. The time is never shortened, so the smallest
    /// quality is used even where it does not fit.</summary>
    public static CaptureQuality Used(int width, int height, CaptureQuality wanted, int seconds, long installedMemory)
    {
        var quality = wanted;
        while (RingBytes(For(width, height, quality), seconds) > RingLimit(installedMemory) && Smaller(quality) is { } less) quality = less;
        return quality;
    }

    /// <summary>"braucht etwa {n} MB Arbeitsspeicher": rounded up to 50 MB.</summary>
    public static int ShownMemory(EncodedSize size, int seconds) => (int)Math.Ceiling((RingBytes(size, seconds) + Engine + EnginePerPixel * size.Width * size.Height) / 50e6) * 50;

    /// <summary>A file size as the settings say it: whole megabytes below 20, then in steps of 5, from 100 on of 10, from 1000
    /// on of 100 (one digit after the point in GB).</summary>
    public static int ShownMegabytes(long bytes)
    {
        var mb = bytes / 1e6;
        var step = mb < 20 ? 1 : mb < 100 ? 5 : mb < 1000 ? 10 : 100;
        return Math.Max(bytes > 0 ? 1 : 0, (int)Math.Round(mb / step, MidpointRounding.AwayFromZero) * step);
    }
}