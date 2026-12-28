namespace EmberDeck.Services.Capture;

// The seam between everything that decides (CaptureService, ReplayMachine: no Windows, all tested with a fake) and
// everything that captures, encodes and writes. Failures cross it as CaptureException.

/// <summary>What is kept ready. Two equal plans need no new start.</summary>
/// <param name="MonitorId"><see cref="MonitorInfo.Id"/>.</param>
/// <param name="Quality">After the memory limit (<see cref="CaptureSizes.Used"/>).</param>
internal sealed record ReplayPlan(string MonitorId, int Seconds, CaptureQuality Quality, bool Sound, bool Microphone);

internal interface ICaptureEngine : IDisposable
{
    /// <summary>One picture of a whole screen: upright, 8-bit sRGB, no pointer.</summary>
    Task<CapturedPicture> TakeAsync(MonitorInfo screen, CancellationToken cancel);
    /// <summary>Whether clips work here; the answer is kept per card, driver and size.</summary>
    Task<CaptureAbility> ProbeAsync(ReplayPlan plan, CancellationToken cancel);
    /// <param name="news">Called on threads of the engine. It must return at once and never throw.</param>
    Task<IReplay> StartAsync(ReplayPlan plan, Action<ReplayNews> news, CancellationToken cancel);
}

/// <summary>The kept seconds. Disposing drops them.</summary>
internal interface IReplay : IAsyncDisposable
{
    /// <summary>The oldest and the newest kept picture: performance counter in units of 100 ns (<see cref="Interop.SynchApi.Now"/>).</summary>
    long FirstAt { get; }
    long LastAt { get; }
    /// <summary>Stops recording and keeps what is there.</summary>
    Task FreezeAsync();
    void Trim(int seconds);
    /// <summary>The seconds before the tap. The cut holds references, so recording goes on meanwhile.</summary>
    /// <param name="tap">Performance counter in units of 100 ns.</param>
    Task<IReplayCut> CutAsync(long tap, int seconds, CancellationToken cancel);
}

internal interface IReplayCut : IDisposable
{
    double Seconds { get; }
    /// <summary>The moment of the tap.</summary>
    CapturedPicture Picture { get; }
    /// <summary>Writes the whole clip. May be called again after a failure, also with another path.</summary>
    Task WriteAsync(string partPath, CancellationToken cancel);
}

internal enum ReplayNews { FirstPicture, NoPicture, PictureBack, Busy, DriverReset, SoundLost, ScreenGone, Failed }

/// <summary>A finished picture in memory: 4 bytes per pixel (blue, green, red, 255), rows from top to bottom without gaps.</summary>
internal sealed class CapturedPicture
{
    public CapturedPicture(int width, int height, byte[] pixels)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(width);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(height);
        if (pixels.LongLength != (long)width * height * 4) throw new ArgumentException("The pixels do not match the size.", nameof(pixels));
        Width = width; Height = height; Pixels = pixels;
    }
    public int Width { get; }
    public int Height { get; }
    /// <summary>Shared, not copied: read only.</summary>
    public byte[] Pixels { get; }
    /// <summary>Bytes per row.</summary>
    public int Stride => Width * 4;
}
