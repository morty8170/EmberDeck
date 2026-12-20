using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>
/// Where the speed test measures: a small request for the latency, a download of a given size and an upload. One provider
/// today (<see cref="CloudflareSpeedProvider"/>); another one only needs these four parts, the measuring is the same.
/// </summary>
public interface ISpeedTestProvider
{
    /// <summary>The provider's name as the interface shows it (the privacy note names it).</summary>
    string Name { get; }
    /// <summary>A request the server answers at once with (almost) nothing.</summary>
    Uri Latency();
    /// <summary>A download of <paramref name="bytes"/> bytes.</summary>
    Uri Download(long bytes);
    /// <summary>Where the upload is sent to (POST, any content).</summary>
    Uri Upload();
    /// <summary>How long the server worked on a request, when it says (taken out of a latency sample).</summary>
    TimeSpan? ServerTime(HttpResponseMessage response);
}

/// <summary>
/// Cloudflare's public measurement endpoints (speed.cloudflare.com, the same the browser speed test uses): "__down?bytes=N"
/// answers N bytes, "__up" takes a POST, and the Server-Timing header says the server's own time ("cfRequestDuration", or
/// now "cfSpeedEdge" and "cfSpeedWorker"). Only the request pattern of Cloudflare's MIT-licensed reference
/// (github.com/cloudflare/speedtest) is followed; the code is EmberDeck's own. Cloudflare sees the PC's IP address and the
/// measurement; the location headers it answers with are never read or kept.
/// </summary>
public sealed partial class CloudflareSpeedProvider : ISpeedTestProvider
{
    private static readonly Uri Base = new("https://speed.cloudflare.com/");
    public string Name => "Cloudflare";
    public Uri Latency() => new(Base, "__down?bytes=0");
    public Uri Download(long bytes) => new(Base, "__down?bytes=" + bytes.ToString(CultureInfo.InvariantCulture));
    public Uri Upload() => new(Base, "__up");

    public TimeSpan? ServerTime(HttpResponseMessage response) =>
        response.Headers.TryGetValues("Server-Timing", out var values) ? ParseServerTiming(string.Join(",", values)) : null;

    /// <summary>The server's own time from a Server-Timing header: its "cfRequestDuration" ("cfRequestDuration;dur=12.5"),
    /// or the sum of "cfSpeedEdge" and "cfSpeedWorker" ("cfSpeedEdge;dur=4, cfSpeedWorker;dur=13"); null without either.
    /// Other entries (the connection's own figures) are left alone.</summary>
    internal static TimeSpan? ParseServerTiming(string header)
    {
        double total = 0;
        var found = false;
        foreach (Match m in ServerTimingPattern().Matches(header))
        {
            if (!double.TryParse(m.Groups[2].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var ms) || ms is < 0 or >= 60_000) return null;
            if (m.Groups[1].Value.Equals("cfRequestDuration", StringComparison.OrdinalIgnoreCase)) return TimeSpan.FromMilliseconds(ms);
            total += ms;
            found = true;
        }
        return found && total < 60_000 ? TimeSpan.FromMilliseconds(total) : null;
    }

    [GeneratedRegex(@"(?:^|,)\s*(cfRequestDuration|cfSpeedEdge|cfSpeedWorker)\s*;\s*dur=([0-9]+(?:\.[0-9]+)?)", RegexOptions.IgnoreCase)]
    private static partial Regex ServerTimingPattern();
}

/// <summary>A speed test that cannot go on, with a German host text for the interface (English in en-host.ts).</summary>
public sealed class SpeedTestException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>Limits of one speed test. Defaults: 20 latency samples, four parallel streams per direction. A direction
/// moves at most as many bytes as about <see cref="TargetWindow"/> at the rate it measures (its cap grows with the rate
/// while it runs), never less than 50 MB down and 25 MB up as a cap and never more than 250 MB down and 100 MB up; it
/// ends after 12 s at the latest or earlier once the rate is stable for 2 s.</summary>
public sealed record SpeedTestOptions
{
    public int LatencySamples { get; init; } = 20;
    public int DownloadStreams { get; init; } = 4;
    public int UploadStreams { get; init; } = 4;
    /// <summary>The byte caps of a direction: it starts at the lower one and grows towards the upper one (see
    /// <see cref="SpeedTestRunner.NextCap"/>).</summary>
    public long DownloadMin { get; init; } = 50_000_000;
    public long DownloadMax { get; init; } = 250_000_000;
    public long UploadMin { get; init; } = 25_000_000;
    public long UploadMax { get; init; } = 100_000_000;
    /// <summary>How long a direction should be able to measure at the rate it sees (the cap follows the rate).</summary>
    public TimeSpan TargetWindow { get; init; } = TimeSpan.FromSeconds(7);
    /// <summary>First request size of a stream; each next one is up to four times larger while a request ends within a
    /// second, up to <see cref="MaxRequest"/>.</summary>
    public long FirstRequest { get; init; } = 250_000;
    public long MaxRequest { get; init; } = 25_000_000;
    public TimeSpan PhaseLimit { get; init; } = TimeSpan.FromSeconds(12);
    /// <summary>A direction is not ended as stable before this (the first second is the connections' start).</summary>
    public TimeSpan MinPhase { get; init; } = TimeSpan.FromSeconds(3);
    public TimeSpan StableFor { get; init; } = TimeSpan.FromSeconds(2);
    /// <summary>Stable: every one-second rate of the last <see cref="StableFor"/> within this share of their mean.</summary>
    public double StableWithin { get; init; } = 0.10;
    public TimeSpan Tick { get; init; } = TimeSpan.FromMilliseconds(250);
    public TimeSpan LatencyTimeout { get; init; } = TimeSpan.FromSeconds(5);
    /// <summary>No byte for this long in a direction: the connection stalls, the test ends with an error.</summary>
    public TimeSpan Stall { get; init; } = TimeSpan.FromSeconds(8);
    /// <summary>A latency sample under load every this long (loaded latency).</summary>
    public TimeSpan LoadedProbe { get; init; } = TimeSpan.FromMilliseconds(500);
}

/// <summary>Where a running test is: phase ("latency", "download", "upload"), 0–1 of the whole test, the current rate of
/// the phase in Mbit/s and the idle ping in ms once known.</summary>
public sealed record SpeedProgress(string Phase, double Progress, double? Mbps, double? Ping, double? Jitter, double? Download);

/// <summary>A finished test: download and upload in Mbit/s, idle ping and jitter in ms, the ping under load (null when no
/// sample came back) and the bytes moved.</summary>
public sealed record SpeedResult(double Download, double Upload, double Ping, double Jitter, double? LoadedPing, long DownloadBytes, long UploadBytes);

/// <summary>
/// Measures the internet line natively, in three phases: idle latency (one warm-up and <see cref="SpeedTestOptions.LatencySamples"/>
/// small requests on one connection; ping = median, jitter = mean absolute difference of consecutive samples), download
/// and upload (several parallel streams with growing request sizes; the rate is the 90th percentile of the one-second
/// rates, so the start of the connections does not pull it down; a direction ends when the rate is stable, its byte cap is
/// reached or its time is up; the byte cap follows the measured rate within its bounds, see <see cref="NextCap"/>). Small requests on their own connection during both directions give the latency under load.
/// Everything goes through the given clients (SafeHttp, public addresses only, no compression). Cancelled with the token.
/// </summary>
public sealed class SpeedTestRunner(ISpeedTestProvider provider, HttpClient transfer, HttpClient probe, SpeedTestOptions? options = null)
{
    private readonly SpeedTestOptions _o = options ?? new SpeedTestOptions();
    private readonly List<double> _loaded = [];

    public const string Unreachable = "Der Messserver ist nicht erreichbar. Besteht eine Internetverbindung?";
    public const string TimedOut = "Zeitüberschreitung: Der Messserver antwortet nicht.";
    public const string Refused = "Der Messserver hat die Messung abgelehnt.";
    public const string Stalled = "Die Verbindung ist während der Messung stehen geblieben.";
    public const string Compressed = "Der Messserver hat komprimierte Daten geschickt; die Messung wäre falsch.";

    /// <summary>How long a stream waits before it asks again when the reserved bytes have reached a cap that may still grow.</summary>
    private static readonly TimeSpan CapWait = TimeSpan.FromMilliseconds(40);

    public async Task<SpeedResult> RunAsync(IProgress<SpeedProgress>? progress, CancellationToken token)
    {
        progress?.Report(new("latency", 0, null, null, null, null));
        var (ping, jitter) = await LatencyAsync(progress, token);
        progress?.Report(new("download", 0.15, null, ping, jitter, null));
        var (down, downBytes) = await TransferAsync(upload: false, ping, jitter, null, progress, token);
        progress?.Report(new("upload", 0.6, null, ping, jitter, down));
        var (up, upBytes) = await TransferAsync(upload: true, ping, jitter, down, progress, token);
        double? loaded;
        lock (_loaded) loaded = _loaded.Count == 0 ? null : Math.Round(Median(_loaded), 1);
        return new SpeedResult(Math.Round(down, 2), Math.Round(up, 2), Math.Round(ping, 1), Math.Round(jitter, 1), loaded, downBytes, upBytes);
    }

    /* ---------------- latency ---------------- */

    private async Task<(double Ping, double Jitter)> LatencyAsync(IProgress<SpeedProgress>? progress, CancellationToken token)
    {
        // The first two requests open the connection (DNS, TCP, TLS) and wake the server (measured: the first two answers
        // take three to five times longer than the rest): no latency samples, they would only inflate the jitter.
        for (var i = 0; i < 2; i++) await SampleAsync(token);
        var samples = new List<double>();
        var failures = 0;
        for (var i = 0; i < _o.LatencySamples; i++)
        {
            if (await SampleAsync(token) is { } ms) samples.Add(ms); else failures++;
            if (failures > _o.LatencySamples / 2) throw new SpeedTestException(_lastFailure ?? Unreachable);
            progress?.Report(new("latency", 0.15 * (i + 1) / _o.LatencySamples, null, samples.Count > 0 ? Median(samples) : null, null, null));
        }
        if (samples.Count == 0) throw new SpeedTestException(_lastFailure ?? Unreachable);
        return (Median(samples), Jitter(samples));
    }

    private string? _lastFailure;

    /// <summary>One latency sample in ms (the time to the answer's headers, less the server's own time), or null.</summary>
    private async Task<double?> SampleAsync(CancellationToken token)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(token);
        limit.CancelAfter(_o.LatencyTimeout);
        var clock = Stopwatch.StartNew();
        try
        {
            using var response = await probe.GetAsync(provider.Latency(), HttpCompletionOption.ResponseHeadersRead, limit.Token);
            var elapsed = clock.Elapsed;
            if (!response.IsSuccessStatusCode) { _lastFailure = Refused; return null; }
            await response.Content.CopyToAsync(Stream.Null, limit.Token);
            var server = provider.ServerTime(response) ?? TimeSpan.Zero;
            return Math.Max(0, (elapsed - (server < elapsed ? server : TimeSpan.Zero)).TotalMilliseconds);
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested) { _lastFailure = TimedOut; return null; }
        catch (HttpRequestException ex) { _lastFailure = Unreachable; Log.Warn("speedtest", ex, "latency"); return null; }
    }

    /* ---------------- download and upload ---------------- */

    private async Task<(double Mbps, long Bytes)> TransferAsync(bool upload, double ping, double jitter, double? down, IProgress<SpeedProgress>? progress, CancellationToken token)
    {
        // The cap starts at the lower bound and follows the measured rate up to the upper bound (see NextCap), so a fast
        // line gets enough bytes for a real measurement window and a slow one never moves more than the lower bound.
        var (floor, ceiling) = upload ? (_o.UploadMin, _o.UploadMax) : (_o.DownloadMin, _o.DownloadMax);
        ceiling = Math.Max(floor, ceiling);
        long cap = floor;
        var streams = upload ? _o.UploadStreams : _o.DownloadStreams;
        long moved = 0, reserved = 0;
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(token);
        var clock = Stopwatch.StartNew();
        Exception? failure = null;

        long Reserve(long wanted)
        {
            while (true)
            {
                var now = Interlocked.Read(ref reserved);
                var take = Math.Min(wanted, Interlocked.Read(ref cap) - now);
                if (take <= 0) return 0;
                if (Interlocked.CompareExchange(ref reserved, now + take, now) == now) return take;
            }
        }

        async Task StreamAsync()
        {
            var size = _o.FirstRequest;
            while (!stop.IsCancellationRequested)
            {
                var take = Reserve(size);
                if (take <= 0)
                {
                    // At the upper bound nothing more comes; below it the cap may still grow with the rate.
                    if (Interlocked.Read(ref cap) >= ceiling) return;
                    try { await Task.Delay(CapWait, stop.Token); } catch (OperationCanceledException) { return; }
                    continue;
                }
                var started = clock.Elapsed;
                try
                {
                    if (upload) await UploadAsync(take, n => Interlocked.Add(ref moved, n), stop.Token);
                    else await DownloadAsync(take, n => Interlocked.Add(ref moved, n), stop.Token);
                }
                catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
                catch (Exception ex) when (ex is not OutOfMemoryException)
                {
                    Interlocked.CompareExchange(ref failure, ex, null);
                    return;
                }
                // Larger requests while one ends within a second: fewer request starts, a steadier stream.
                if (clock.Elapsed - started < TimeSpan.FromSeconds(1)) size = Math.Min(_o.MaxRequest, size * 4);
            }
        }

        var workers = Enumerable.Range(0, streams).Select(_ => Task.Run(StreamAsync, stop.Token)).ToArray();
        var prober = ProbeUnderLoadAsync(stop.Token);
        var samples = new List<(double Seconds, long Bytes)> { (0, 0) };
        var lastChange = TimeSpan.Zero;
        long lastBytes = 0;
        var baseProgress = upload ? 0.6 : 0.15;
        var span = upload ? 0.4 : 0.45;
        var shown = 0.0;
        try
        {
            while (true)
            {
                await Task.Delay(_o.Tick, token);
                var now = clock.Elapsed;
                var bytes = Interlocked.Read(ref moved);
                samples.Add((now.TotalSeconds, bytes));
                if (bytes != lastBytes) { lastBytes = bytes; lastChange = now; }
                var current = CurrentRate(samples);
                var limit = Interlocked.Read(ref cap);
                // The rate of the last second once there is one; a line that reaches the lower bound before that is fast:
                // its average so far (low, as it includes the start) still lifts the cap instead of ending the direction.
                double? perSecond = current is { } mbps ? mbps * 1_000_000 / 8
                    : bytes >= limit && now > TimeSpan.Zero ? bytes / now.TotalSeconds : null;
                if (perSecond is { } rate)
                {
                    limit = NextCap(limit, rate, _o.TargetWindow, floor, ceiling);
                    Interlocked.Exchange(ref cap, limit);
                }
                // The bar never runs backwards when the cap grows: it keeps the furthest share it showed.
                shown = Math.Max(shown, Math.Max(now / _o.PhaseLimit, (double)bytes / limit));
                progress?.Report(new(upload ? "upload" : "download", Math.Min(baseProgress + span, baseProgress + span * shown), current, ping, jitter, down));
                var finished = workers.All(w => w.IsCompleted);
                if (finished || bytes >= limit || now >= _o.PhaseLimit) break;
                if (now >= _o.MinPhase && Stable(samples, _o.StableWithin, _o.StableFor.TotalSeconds)) break;
                if (now - lastChange >= _o.Stall)
                {
                    if (bytes == 0 && failure != null) break;
                    throw new SpeedTestException(Stalled);
                }
            }
        }
        finally
        {
            stop.Cancel();
            // The streams and the latency samples end with this cancel, as wanted; their own failures are in `failure`.
            try { await Task.WhenAll(workers); } catch (OperationCanceledException) { /* ended by the cancel above */ }
            try { await prober; } catch (OperationCanceledException) { /* ended by the cancel above */ }
        }
        token.ThrowIfCancellationRequested();
        var total = Interlocked.Read(ref moved);
        // A refusal or a compressed answer makes the numbers wrong: no result. A stream that broke off on a flaky line
        // while others went on still leaves a measurement of the line (the others carried it).
        if (total == 0 || failure is SpeedTestException) throw Explain(failure);
        samples.Add((clock.Elapsed.TotalSeconds, total));
        return (RateOf(samples), total);
    }

    private async Task DownloadAsync(long bytes, Action<int> counted, CancellationToken token)
    {
        using var response = await transfer.GetAsync(provider.Download(bytes), HttpCompletionOption.ResponseHeadersRead, token);
        if (!response.IsSuccessStatusCode) throw new SpeedTestException(Refused);
        // The rate counts what travels: a compressed answer would count far more than arrived.
        if (response.Content.Headers.ContentEncoding.Count > 0) throw new SpeedTestException(Compressed);
        await using var stream = await response.Content.ReadAsStreamAsync(token);
        var buffer = new byte[64 * 1024];
        long left = bytes;
        int read;
        while (left > 0 && (read = await stream.ReadAsync(buffer, token)) > 0) { counted(read); left -= read; }
    }

    private async Task UploadAsync(long bytes, Action<int> counted, CancellationToken token)
    {
        using var content = new CountingContent(bytes, counted);
        using var response = await transfer.PostAsync(provider.Upload(), content, token);
        if (!response.IsSuccessStatusCode) throw new SpeedTestException(Refused);
    }

    /// <summary>Latency samples on the probe's own connection while a direction runs (loaded latency); failures are
    /// left out (the line is busy on purpose).</summary>
    private async Task ProbeUnderLoadAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            try { await Task.Delay(_o.LoadedProbe, token); } catch (OperationCanceledException) { return; }
            if (await SampleAsync(token) is { } ms) lock (_loaded) _loaded.Add(ms);
        }
    }

    private static SpeedTestException Explain(Exception? failure) => failure switch
    {
        SpeedTestException own => own,
        OperationCanceledException => new SpeedTestException(TimedOut, failure),
        null => new SpeedTestException(Unreachable),
        _ => new SpeedTestException(Unreachable, failure),
    };

    /* ---------------- the numbers (pure, tested) ---------------- */

    /// <summary>The byte cap of a direction after a new rate estimate: enough for <paramref name="window"/> at
    /// <paramref name="bytesPerSecond"/>, never below the cap so far (it only grows) and always within
    /// <paramref name="min"/> and <paramref name="max"/>.</summary>
    public static long NextCap(long current, double bytesPerSecond, TimeSpan window, long min, long max)
    {
        max = Math.Max(min, max);
        var wanted = double.IsFinite(bytesPerSecond) && bytesPerSecond > 0
            ? Math.Min((double)max, bytesPerSecond * Math.Max(0, window.TotalSeconds))
            : 0;
        return Math.Clamp(Math.Max(current, (long)wanted), min, max);
    }

    public static double Median(IReadOnlyList<double> values)
    {
        if (values.Count == 0) return 0;
        var sorted = values.Order().ToArray();
        var middle = sorted.Length / 2;
        return sorted.Length % 2 == 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    }

    /// <summary>Jitter: the mean absolute difference of consecutive samples (0 for fewer than two).</summary>
    public static double Jitter(IReadOnlyList<double> samples)
    {
        if (samples.Count < 2) return 0;
        double sum = 0;
        for (var i = 1; i < samples.Count; i++) sum += Math.Abs(samples[i] - samples[i - 1]);
        return sum / (samples.Count - 1);
    }

    /// <summary>The bytes moved by <paramref name="seconds"/>, read between two of the cumulative samples.</summary>
    internal static double BytesAt(IReadOnlyList<(double Seconds, long Bytes)> samples, double seconds)
    {
        if (samples.Count == 0) return 0;
        if (seconds <= samples[0].Seconds) return samples[0].Bytes;
        for (var i = 1; i < samples.Count; i++)
            if (samples[i].Seconds >= seconds)
            {
                var (t0, b0) = samples[i - 1];
                var (t1, b1) = samples[i];
                return t1 <= t0 ? b1 : b0 + (b1 - b0) * (seconds - t0) / (t1 - t0);
            }
        return samples[^1].Bytes;
    }

    /// <summary>The rate of a direction in Mbit/s from its cumulative samples: the 90th percentile of the rates over a
    /// sliding window (a third of the time, between 0.5 and 1 s), so the slow start of the connections does not pull it
    /// down and one burst does not lift it. Shorter than half a second: everything over the whole time.</summary>
    public static double RateOf(IReadOnlyList<(double Seconds, long Bytes)> samples)
    {
        if (samples.Count < 2) return 0;
        var duration = samples[^1].Seconds - samples[0].Seconds;
        if (duration <= 0) return 0;
        if (duration < 0.5) return (samples[^1].Bytes - samples[0].Bytes) * 8 / duration / 1_000_000;
        var window = Math.Clamp(duration / 3, 0.5, 1.0);
        var rates = new List<double>();
        foreach (var (seconds, bytes) in samples)
            if (seconds - samples[0].Seconds >= window - 1e-9)
                rates.Add((bytes - BytesAt(samples, seconds - window)) * 8 / window / 1_000_000);
        if (rates.Count == 0) return (samples[^1].Bytes - samples[0].Bytes) * 8 / duration / 1_000_000;
        var sorted = rates.Order().ToArray();
        return sorted[(int)Math.Ceiling(0.9 * sorted.Length) - 1];
    }

    /// <summary>The rate of the last second in Mbit/s (the live value while a direction runs), null before a second.</summary>
    public static double? CurrentRate(IReadOnlyList<(double Seconds, long Bytes)> samples)
    {
        if (samples.Count < 2) return null;
        var end = samples[^1];
        var window = Math.Min(1.0, end.Seconds - samples[0].Seconds);
        if (window < 0.25) return null;
        return Math.Round((end.Bytes - BytesAt(samples, end.Seconds - window)) * 8 / window / 1_000_000, 2);
    }

    /// <summary>Stable: the one-second rates at each sample of the last <paramref name="forSeconds"/> are all within
    /// <paramref name="within"/> of their mean (and above zero).</summary>
    public static bool Stable(IReadOnlyList<(double Seconds, long Bytes)> samples, double within, double forSeconds)
    {
        if (samples.Count < 3) return false;
        var end = samples[^1].Seconds;
        if (end - samples[0].Seconds < forSeconds + 1) return false;
        var rates = samples.Where(s => s.Seconds >= end - forSeconds - 1e-9)
            .Select(s => s.Bytes - BytesAt(samples, s.Seconds - 1)).ToList();
        if (rates.Count < 3) return false;
        var mean = rates.Average();
        return mean > 0 && rates.All(r => Math.Abs(r - mean) <= within * mean);
    }

    /// <summary>The upload's body: <c>length</c> bytes of random data (never compressible), counted as they are written.</summary>
    private sealed class CountingContent : HttpContent
    {
        private static readonly byte[] Block = RandomNumberGenerator.GetBytes(64 * 1024);
        private readonly long _length;
        private readonly Action<int> _counted;
        public CountingContent(long length, Action<int> counted)
        {
            _length = length; _counted = counted;
            Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        }
        protected override async Task SerializeToStreamAsync(Stream stream, TransportContext? context, CancellationToken token)
        {
            var left = _length;
            while (left > 0)
            {
                var part = (int)Math.Min(left, Block.Length);
                await stream.WriteAsync(Block.AsMemory(0, part), token);
                _counted(part);
                left -= part;
            }
        }
        protected override Task SerializeToStreamAsync(Stream stream, TransportContext? context) => SerializeToStreamAsync(stream, context, CancellationToken.None);
        protected override bool TryComputeLength(out long length) { length = _length; return true; }
    }
}
