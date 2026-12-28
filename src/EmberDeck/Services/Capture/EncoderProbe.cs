using System.Globalization;

namespace EmberDeck.Services.Capture;

/// <summary>An H.264 encoder of a graphics card.</summary>
/// <param name="Card"><see cref="Interop.Dxgi.Card.Luid"/>.</param>
/// <param name="Encoder">Its class id.</param>
/// <param name="Name">Maker, model and driver version as numbers: another driver is another candidate.</param>
internal sealed record EncoderCandidate(long Card, Guid Encoder, string Name);

/// <summary>How a try ended: <see cref="Refused"/> the size is too large for it, <see cref="Unusable"/> it does not work as clips
/// need it (pictures in another order, no events), at any size, <see cref="Costly"/> it works on the processor,
/// <see cref="Slow"/> not fast enough right now, <see cref="Unavailable"/> it did not run at all (other programs use all its
/// places, the driver restarted).</summary>
internal enum BenchResult { Good, Refused, Unusable, Costly, Slow, Unavailable }

/// <summary>The part of the probe that touches graphics cards.</summary>
internal interface IEncoderBench
{
    /// <summary>All hardware encoders: first those of the card that owns the screen. Null: Windows has no Media Foundation.</summary>
    /// <param name="screen"><see cref="MonitorInfo.DeviceName"/>.</param>
    IReadOnlyList<EncoderCandidate>? Find(string? screen);
    BenchResult Try(EncoderCandidate encoder, EncodedSize size, CancellationToken cancel);
}

/// <param name="Quality">Lower than asked for when the encoder refuses the size.</param>
internal sealed record EncoderChoice(EncoderCandidate Encoder, EncodedSize Size, CaptureQuality Quality);

/// <param name="Ability"><see cref="CaptureAbility.Unchecked"/>: nobody could be asked right now, try again later.</param>
/// <param name="Choice">Only with <see cref="CaptureAbility.Ok"/>.</param>
internal sealed record ProbeAnswer(CaptureAbility Ability, EncoderChoice? Choice);

/// <summary>Finds the encoder for clips. What Windows lists as hardware may still run on the processor, so each one is tried once
/// per card, driver and size, and the answer is kept in capture.json.</summary>
internal sealed class EncoderProbe(CaptureConfig config, StartMarker marker, IEncoderBench bench)
{
    /// <summary>Slow: call it on the thread pool. Card by card: the size for the quality, then smaller ones.</summary>
    /// <param name="width">The screen, in pixels.</param>
    public ProbeAnswer Ask(int width, int height, CaptureQuality quality, string? screen, CancellationToken cancel = default)
    {
        var sizes = new List<(EncodedSize Size, CaptureQuality Quality)>();
        for (CaptureQuality? next = quality; next is { } q; next = CaptureSizes.Smaller(q)) sizes.Add((CaptureSizes.For(width, height, q), q));
        sizes = [.. sizes.DistinctBy(s => (s.Size.Width, s.Size.Height, s.Size.Fps))];

        IReadOnlyList<EncoderCandidate>? encoders;
        using (marker.Begin()) encoders = bench.Find(screen);
        if (encoders == null) return new(CaptureAbility.MediaPack, null);
        if (encoders.Count == 0) return new(CaptureAbility.NoEncoder, null);
        if (Remembered(encoders, sizes) is { } known) return known;

        bool taken = false, slow = false;
        for (var i = 0; i < encoders.Count; i++)
            foreach (var (size, used) in sizes)
            {
                var said = Try(encoders[i], size, cancel);
                if (said == BenchResult.Good)
                {
                    // Taken or slow before it may be the game that runs right now: true for today, not for ever. The better one gets its
                    // chance again next time.
                    if (!taken && !slow) Remember(encoders.Take(i + 1), sizes[0].Size, size, ok: true);
                    return new(CaptureAbility.Ok, new EncoderChoice(encoders[i], size, used));
                }
                slow |= said == BenchResult.Slow;
                taken |= said == BenchResult.Unavailable;
                if (said is not (BenchResult.Refused or BenchResult.Slow)) break; // a smaller picture changes nothing about the others
            }
        if (taken) return new(CaptureAbility.Unchecked, null);
        if (!slow) Remember(encoders, sizes[0].Size, sizes[0].Size, ok: false);
        return new(CaptureAbility.NoEncoder, null);
    }

    private BenchResult Try(EncoderCandidate encoder, EncodedSize size, CancellationToken cancel)
    {
        using var _ = marker.Begin();
        cancel.ThrowIfCancellationRequested();
        var said = bench.Try(encoder, size, cancel);
        // Both can come from what the PC does at this moment, so they count only twice in a row.
        return said is BenchResult.Slow or BenchResult.Costly ? bench.Try(encoder, size, cancel) : said;
    }

    /* The one entry of capture.json. "card": every encoder that was asked, the chosen one last ("a + b"), so a new card or driver
       before it asks again. "size": the one wanted, and behind ">" the one it became. */

    private static string Text(EncodedSize size) => string.Create(CultureInfo.InvariantCulture, $"{size.Width}x{size.Height}@{size.Fps}");
    private static string Text(IEnumerable<EncoderCandidate> asked) => string.Join(" + ", asked.Select(e => e.Name));

    private void Remember(IEnumerable<EncoderCandidate> asked, EncodedSize wanted, EncodedSize used, bool ok) =>
        config.Update(c => c with { Encoder = new EncoderCheck(Text(asked), Text(wanted) + (wanted == used ? "" : ">" + Text(used)), ok) });

    private ProbeAnswer? Remembered(IReadOnlyList<EncoderCandidate> encoders, List<(EncodedSize Size, CaptureQuality Quality)> sizes)
    {
        if (config.Current.Encoder is not { } known) return null;
        var words = known.Size.Split('>');
        if (words[0] != Text(sizes[0].Size)) return null;
        if (!known.Ok) return known.Card == Text(encoders) ? new(CaptureAbility.NoEncoder, null) : null;
        for (var i = 0; i < encoders.Count; i++)
            if (known.Card == Text(encoders.Take(i + 1)))
                foreach (var (size, quality) in sizes) if (Text(size) == words[^1]) return new(CaptureAbility.Ok, new EncoderChoice(encoders[i], size, quality));
        return null;
    }
}
