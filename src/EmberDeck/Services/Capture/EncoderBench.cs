using System.Runtime.InteropServices;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Services.Capture;

/// <summary>Tries the encoders of this PC's graphics cards with pictures made here. Nothing is captured and nothing is kept.</summary>
internal sealed class EncoderBench : IEncoderBench
{
    /// <summary>The first ones are slower: the driver is still being loaded.</summary>
    private const int Pictures = 30, WarmUp = 10;
    /// <summary>More processor time for a picture means that the "hardware" works on the processor.</summary>
    private static readonly TimeSpan MostWork = TimeSpan.FromMilliseconds(10);
    private const int MostMilliseconds = 3000;

    /// <summary>How the last try went, for the tests: pictures per second and processor time for one.</summary>
    internal (double Rate, double Work) Last { get; private set; }

    public IReadOnlyList<EncoderCandidate>? Find(string? screen)
    {
        using var media = MfApi.TryStart();
        if (media == null) return null;
        var found = new List<(bool Owns, EncoderCandidate Encoder)>();
        using var factory = Dxgi.CreateFactory();
        for (uint i = 0; factory.AdapterAt(i) is { } next; i++)
            using (next)
            {
                var card = next.Describe();
                if (card.Software) continue;
                var name = $"{card.Vendor:x4}:{card.Device:x4}:{next.DriverVersion()}";
                var encoders = MfApi.FindVideoEncoders(card.Luid);
                // The same one may be listed twice.
                foreach (var (id, number) in encoders.Select(e => e.GetGuid(MfApi.Keys.TransformClsid)).OfType<Guid>().Distinct().Select((id, n) => (id, n)))
                    found.Add((Shows(next, screen), new EncoderCandidate(card.Luid, id, number == 0 ? name : $"{name}#{number + 1}")));
                foreach (var encoder in encoders) encoder.Dispose();
            }
        return [.. found.OrderByDescending(f => f.Owns).Select(f => f.Encoder)];
    }
    private static bool Shows(Dxgi.Adapter card, string? screen)
    {
        for (uint i = 0; card.OutputAt(i) is { } output; i++)
            using (output) using (var six = output.As<Dxgi16.Output6>())
                if (six?.Describe().DeviceName == screen) return true;
        return false;
    }

    /// <summary>The Direct3D device on this card, for the encoder and everything that draws for it; null when the card is gone.</summary>
    public static (D3D11.Device Device, D3D11.Context Context)? Device(long card)
    {
        using var factory = Dxgi.CreateFactory();
        for (uint i = 0; factory.AdapterAt(i) is { } next; i++)
            using (next)
                if (next.Describe().Luid == card) return D3D11.CreateDevice(next, video: true);
        return null;
    }

    public BenchResult Try(EncoderCandidate encoder, EncodedSize size, CancellationToken cancel) =>
        Try(() => Device(encoder.Card), (device, made, failed) => VideoEncoder.Open(encoder, device, size, made, failed), size, cancel);

    /// <summary>The same for any encoder: the tests have one that misbehaves.</summary>
    internal BenchResult Try(Func<(D3D11.Device Device, D3D11.Context Context)?> on, Func<D3D11.Device, EncodedBytes, Action<Exception>, VideoEncoder> open, EncodedSize size, CancellationToken cancel)
    {
        Last = default;
        using var media = MfApi.TryStart();
        if (media == null) return BenchResult.Unavailable;
        try
        {
            if (on() is not var (device, context)) return BenchResult.Unavailable;
            // Some drivers look for finished pictures only at every tick of Windows' clock, 64 times a second. At the pace of a
            // recording that is enough, but here it would hide how fast the card is.
            using var ticks = TimeApi.Fine();
            using (device) using (context) return Run(open, device, context, size, cancel);
        }
        catch (COMException ex) when (ex.HResult == MfApi.InvalidMediaType) { return BenchResult.Refused; }
        catch (COMException ex) { Log.Swallow("capture-encoder-try", ex); return BenchResult.Unavailable; }
        catch (InvalidOperationException ex) { Log.Swallow("capture-encoder-try", ex); return BenchResult.Unusable; } // thrown by us: it breaks a rule
    }

    private BenchResult Run(Func<D3D11.Device, EncodedBytes, Action<Exception>, VideoEncoder> open, D3D11.Device device, D3D11.Context context, EncodedSize size, CancellationToken cancel)
    {
        var made = 0;
        long firstAt = 0, lastAt = 0, newest = long.MinValue;
        var mixed = false;
        TimeSpan firstWork = default, lastWork = default;
        Exception? failure = null;
        using var progress = new AutoResetEvent(false);
        using var it = open(device, (_, time, _) =>
        {
            made++;
            // The ring takes pictures only in their order; every recording would fail.
            mixed |= time <= newest;
            newest = time;
            if (made == WarmUp) (firstAt, firstWork) = (SynchApi.Now, Environment.CpuUsage.TotalTime);
            if (made == Pictures) (lastAt, lastWork) = (SynchApi.Now, Environment.CpuUsage.TotalTime);
            progress.Set();
        }, ex => { failure = ex; progress.Set(); });

        var patterns = Enumerable.Range(0, 3).Select(i => device.CreateTexture(new(size.Width, size.Height, Dxgi.Format.Nv12, D3D11.Bind.ShaderResource), Pattern(size, i), size.Width)).ToArray();
        try
        {
            var until = Environment.TickCount64 + MostMilliseconds;
            for (var sent = 0; sent < Pictures && failure == null;)
            {
                cancel.ThrowIfCancellationRequested();
                if (Environment.TickCount64 > until) return BenchResult.Slow;
                if (it.FreeTexture() is { } texture)
                {
                    context.Copy(texture, patterns[sent % patterns.Length]);
                    while (failure == null && Environment.TickCount64 <= until) if (it.TrySend(texture, sent * TimeSpan.TicksPerSecond / size.Fps, 50)) { sent++; break; }
                }
                else progress.WaitOne(5);
            }
            var ended = it.Stop();
            if (mixed || failure is InvalidOperationException) return BenchResult.Unusable;
            if (failure != null || !ended || made < Pictures) { if (failure != null) Log.Swallow("capture-encoder-try", failure); return BenchResult.Unavailable; }
        }
        finally { foreach (var pattern in patterns) pattern.Dispose(); }
        const int counted = Pictures - WarmUp;
        var rate = counted / Math.Max(1e-6, (lastAt - firstAt) / (double)TimeSpan.TicksPerSecond);
        var work = (lastWork - firstWork) / counted;
        Last = (rate, work.TotalMilliseconds);
        return work >= MostWork ? BenchResult.Costly : rate < 2 * size.Fps ? BenchResult.Slow : BenchResult.Good;
    }

    /// <summary>A picture with something to do in it, a little different each time.</summary>
    private static byte[] Pattern(EncodedSize size, int number)
    {
        var bytes = new byte[size.Width * size.Height * 3 / 2];
        var random = new Random(number);
        for (var y = 0; y < size.Height; y++)
            for (var x = 0; x < size.Width; x += 16)
                bytes.AsSpan(y * size.Width + x, Math.Min(16, size.Width - x)).Fill((byte)(40 + ((x / 16 * 31 + y / 16 * 17 + number * 7) & 127) + random.Next(8)));
        bytes.AsSpan(size.Width * size.Height).Fill(128);
        return bytes;
    }
}
