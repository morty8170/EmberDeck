using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>
/// The measurement server is selected before the run. There is no automatic failover to a different operator.
/// </summary>
public interface ISpeedTestProvider
{
    /// <summary>The provider's name as the interface shows it (the privacy note names it).</summary>
    string Name { get; }
    /// <summary>Smallest downloadable block. Reserve full blocks so the cap also bounds the server's response.</summary>
    int DownloadBlock => 1;
    /// <summary>The largest download of at most <paramref name="wanted"/> bytes that the server is meant to answer.</summary>
    long DownloadSize(long wanted) => wanted;
    /// <summary>Largest single upload the server is asked to take.</summary>
    long MaxUpload => long.MaxValue;
    /// <summary>A request the server answers at once with (almost) nothing.</summary>
    Uri Latency();
    /// <summary>A download of <paramref name="bytes"/> bytes.</summary>
    Uri Download(long bytes);
    /// <summary>Where the upload is sent to (POST, any content).</summary>
    Uri Upload(long bytes);
    /// <summary>How long the server worked on a request, when it says (taken out of a latency sample).</summary>
    TimeSpan? ServerTime(HttpResponseMessage response);
}

/// <summary>
/// Cloudflare's public measurement endpoints (speed.cloudflare.com, the same the browser speed test uses): "__down?bytes=N"
/// answers N bytes, "__up?bytes=N" takes a POST, and the Server-Timing header says the server's own time ("cfRequestDuration", or
/// now "cfSpeedEdge" and "cfSpeedWorker"). Only the request pattern of Cloudflare's MIT-licensed reference
/// (github.com/cloudflare/speedtest) is followed; the code is EmberDeck's own. Cloudflare sees the PC's IP address and the
/// measurement; the location headers it answers with are never read or kept.
/// </summary>
public sealed partial class CloudflareSpeedProvider : ISpeedTestProvider
{
    private static readonly Uri Base = new("https://speed.cloudflare.com/");
    public string Name => "Cloudflare";
    public Uri Latency() => new(Base, "__down?bytes=0");
    /// <summary>Above 10 MB Cloudflare serves the sizes of its own test page and refuses many others with 403 (measured in
    /// December 2026: 12, 15 and 16 MB refused every time; every size up to 10 MB and 25 MB answered every time). 16 MB
    /// was the fourth request of a stream, so the test failed on every line fast enough to get there.</summary>
    public long DownloadSize(long wanted) => wanted >= 25_000_000 ? 25_000_000 : Math.Min(wanted, 10_000_000);
    public Uri Download(long bytes) => new(Base, "__down?bytes=" + bytes.ToString(CultureInfo.InvariantCulture));
    public Uri Upload(long bytes) => new(Base, "__up?bytes=" + bytes.ToString(CultureInfo.InvariantCulture));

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

/// <summary>
/// LibreSpeed public server 50 (Clouvider, Frankfurt) in https://librespeed.org/backend-servers/servers.php.
/// Only the fixed HTTPS measurement endpoints, no server discovery, getIP or telemetry requests.
/// The LibreSpeed PHP backend serves ckSize blocks of 1 MiB and accepts uploads at empty.php.
/// </summary>
internal sealed class LibreSpeedProvider : ISpeedTestProvider
{
    private static readonly Uri Base = new("https://fra.speedtest.clouvider.net/backend/");
    public string Name => "LibreSpeed";
    public int DownloadBlock => 1_048_576;
    /// <summary>The upload size LibreSpeed's own client uses: a server set up for it accepts at least this much.</summary>
    public long MaxUpload => 20 * 1_048_576;
    public Uri Latency() => new(Base, "empty.php");
    public Uri Download(long bytes) => new(Base, "garbage.php?ckSize=" + (bytes / DownloadBlock).ToString(CultureInfo.InvariantCulture));
    public Uri Upload(long bytes) => new(Base, "empty.php");
    public TimeSpan? ServerTime(HttpResponseMessage response) => null;
}

/// <summary>A speed test that cannot go on, with a German host text for the interface (English in en-host.ts).
/// <paramref name="definitive"/>: the server's decision (403, 429) or an answer that makes the numbers wrong; it ends the
/// whole test. Anything else counts like a broken connection: it ends one stream while the others go on.
/// <paramref name="size"/>: a refusal that can be about the size asked for (403, 413).</summary>
public sealed class SpeedTestException(string message, Exception? inner = null, bool definitive = false, bool size = false) : Exception(message, inner)
{
    public bool Definitive => definitive;
    public bool Size => size;
}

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
    /// <summary>First upload of a stream. Small, because an upload only counts once the server has answered it: also a
    /// line with a few hundred kbit/s confirms several of these in time. A fast line outgrows it within a few round trips.</summary>
    public long FirstUpload { get; init; } = 32_000;
    public long MaxRequest { get; init; } = 25_000_000;
    public TimeSpan PhaseLimit { get; init; } = TimeSpan.FromSeconds(12);
    /// <summary>How long an upload may run past <see cref="PhaseLimit"/> while the server has not confirmed anything yet.</summary>
    public TimeSpan FirstAnswer { get; init; } = TimeSpan.FromSeconds(25);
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
/// Everything goes through the given clients (<see cref="Clients"/>). Cancelled with the token.
/// </summary>
public sealed class SpeedTestRunner(ISpeedTestProvider provider, HttpClient transfer, HttpClient probe, SpeedTestOptions? options = null)
{
    private readonly SpeedTestOptions _o = options ?? new SpeedTestOptions();
    private readonly List<double> _loaded = [];

    public const string Unreachable = "Der Messserver ist nicht erreichbar. Besteht eine Internetverbindung?";
    public const string TimedOut = "Zeitüberschreitung: Der Messserver antwortet nicht.";
    public const string UploadTooSlow = "Der Upload ist zu langsam für eine Messung: Der Messserver hat keine Daten bestätigt.";
    public const string Refused = "Der Messserver hat die Messung abgelehnt.";
    public const string RateLimited = "Zu viele Anfragen. Warte etwas oder wechsle den Messdienst.";
    public const string Blocked = "Cloudflare hat die Messung abgelehnt (HTTP 403). Wähle LibreSpeed für eine neue Messung.";
    public const string LibreSpeedBlocked = "LibreSpeed hat die Messung abgelehnt (HTTP 403). Wähle Cloudflare für eine neue Messung.";
    public const string Stalled = "Die Verbindung ist während der Messung stehen geblieben.";
    public const string Compressed = "Der Messserver hat komprimierte Daten geschickt; die Messung wäre falsch.";

    /// <summary>How long a stream waits before it asks again when the reserved bytes have reached a cap that may still grow.</summary>
    private static readonly TimeSpan CapWait = TimeSpan.FromMilliseconds(40);

    /// <summary>Below this upload rate (Mbit/s) written bytes say little: whole requests fit into the send buffers of
    /// Windows. The rate then comes from what the server confirmed.</summary>
    private const double SlowUpload = 2;

    /// <summary>Two clients of their own per test (public addresses only, no redirects, no cookies, no compression): one
    /// for the transfers, one for the latency samples, so a sample never waits behind a download. HTTP/1.1 on purpose:
    /// every parallel stream then has a TCP connection of its own. HTTP/2 would put all of them on one connection, where a
    /// single lost packet or a small server window limits the whole measurement (more HTTP/2 connections are only opened
    /// once the server's stream limit is used up, not for four streams).</summary>
    internal static (HttpClient Transfer, HttpClient Probe) Clients(bool publicOnly = true)
    {
        HttpClient Client(int timeout)
        {
            var client = SafeHttp.Create(publicOnly, TimeSpan.FromSeconds(timeout), redirects: false, cookies: false, decompress: false);
            client.DefaultRequestVersion = HttpVersion.Version11;
            client.DefaultVersionPolicy = HttpVersionPolicy.RequestVersionExact;
            client.DefaultRequestHeaders.AcceptEncoding.ParseAdd("identity");
            return client;
        }
        return (Client(60), Client(15));
    }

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
    private bool _retriedProbe;

    private SpeedTestException Rejection(HttpResponseMessage response) => new(response.StatusCode switch
    {
        HttpStatusCode.TooManyRequests => RateLimited,
        HttpStatusCode.Forbidden => provider is LibreSpeedProvider ? LibreSpeedBlocked : Blocked,
        _ when (int)response.StatusCode >= 500 => Unreachable,
        _ => Refused,
    }, definitive: response.StatusCode is HttpStatusCode.TooManyRequests or HttpStatusCode.Forbidden,
        size: response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.RequestEntityTooLarge);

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
            // Retry only a small latency probe, once and after the provider's delay. A transfer retry
            // could double-count uploaded bytes and distort the result. Never loop on a refusal.
            if (response.StatusCode == HttpStatusCode.TooManyRequests && !_retriedProbe)
            {
                var retry = response.Headers.RetryAfter;
                var wait = retry?.Delta ?? (retry?.Date - DateTimeOffset.UtcNow) ?? TimeSpan.FromSeconds(5);
                if (wait <= TimeSpan.FromSeconds(5))
                {
                    _retriedProbe = true;
                    response.Dispose();
                    if (wait > TimeSpan.Zero) await Task.Delay(wait, token);
                    return await SampleAsync(token);
                }
            }
            if (!response.IsSuccessStatusCode)
            {
                // Only the server's own "no" ends the test; a single 502 or 503 is a lost sample like a time-out.
                var refusal = Rejection(response);
                if (refusal.Definitive) throw refusal;
                _lastFailure = refusal.Message;
                return null;
            }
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
        var block = upload ? 1 : provider.DownloadBlock;
        long Align(long bytes) => bytes / block * block;
        floor = Align(floor);
        ceiling = Align(ceiling);
        if (floor <= 0) throw new SpeedTestException(Refused);
        ceiling = Math.Max(floor, ceiling);
        long cap = floor;
        var streams = upload ? _o.UploadStreams : _o.DownloadStreams;
        // moved: bytes on their way; acknowledged: in requests the server answered with success; dropped: in uploads that
        // failed after bytes were written. answeredAt: when the last success came (ticks of the clock).
        // served: the largest download the server answered so far.
        long moved = 0, reserved = 0, acknowledged = 0, dropped = 0, answeredAt = 0, served = 0;
        var broken = 0;
        var unanswered = false;
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(token);
        var clock = Stopwatch.StartNew();
        Exception? failure = null;
        SpeedTestException? rejection = null;

        long Reserve(long wanted)
        {
            while (true)
            {
                var now = Interlocked.Read(ref reserved);
                var take = Math.Min(wanted, Interlocked.Read(ref cap) - now);
                if (take <= 0) return 0;
                if (!upload) take = provider.DownloadSize(take);
                if (Interlocked.CompareExchange(ref reserved, now + take, now) == now) return take;
            }
        }

        async Task StreamAsync()
        {
            var largest = upload ? Math.Min(_o.MaxRequest, provider.MaxUpload) : _o.MaxRequest;
            var size = Math.Max(block, Align(upload ? _o.FirstUpload : _o.FirstRequest));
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
                long own = 0;
                void Count(int n) { own += n; Interlocked.Add(ref moved, n); }
                try
                {
                    if (upload) await UploadAsync(take, Count, stop.Token);
                    else
                    {
                        await DownloadAsync(take, Count, stop.Token);
                        for (var most = Interlocked.Read(ref served); take > most; most = Interlocked.Read(ref served))
                            Interlocked.CompareExchange(ref served, take, most);
                    }
                    Interlocked.Exchange(ref answeredAt, clock.Elapsed.Ticks);
                    Interlocked.Add(ref acknowledged, take);
                }
                catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
                catch (SpeedTestException ex) when (ex.Size && !upload && Interlocked.Read(ref served) is > 0 and var fits && fits < take)
                {
                    // Smaller downloads were answered, so the server refuses this size, not the test: the stream goes on
                    // with the size that works and never asks for more again (at most one such refusal per stream).
                    Interlocked.Add(ref reserved, -take);
                    largest = size = fits;
                    continue;
                }
                catch (Exception ex) when (ex is not OutOfMemoryException)
                {
                    // A broken stream must not mask a definitive refusal from a parallel request.
                    if (ex is SpeedTestException { Definitive: true } denied) Interlocked.CompareExchange(ref rejection, denied, null);
                    else Interlocked.CompareExchange(ref failure, ex, null);
                    if (upload) Interlocked.Add(ref dropped, own);
                    Interlocked.Increment(ref broken);
                    return;
                }
                // Larger requests while one ends within a second: fewer request starts, a steadier stream.
                if (clock.Elapsed - started < TimeSpan.FromSeconds(1)) size = Math.Max(block, Align(Math.Min(largest, size * 4)));
            }
        }

        var workers = Enumerable.Range(0, streams).Select(_ => Task.Run(StreamAsync, stop.Token)).ToArray();
        var prober = ProbeUnderLoadAsync(stop.Token);
        var samples = new List<(double Seconds, long Bytes)> { (0, 0) };
        var lastChange = TimeSpan.Zero;
        long lastBytes = 0, lastAccepted = 0;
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
                var accepted = Interlocked.Read(ref acknowledged);
                if (bytes != lastBytes || accepted != lastAccepted) { lastBytes = bytes; lastAccepted = accepted; lastChange = now; }
                var current = CurrentRate(samples);
                var limit = Interlocked.Read(ref cap);
                // The rate of the last second once there is one; a line that reaches the lower bound before that is fast:
                // its average so far (low, as it includes the start) still lifts the cap instead of ending the direction.
                double? perSecond = current is { } mbps ? mbps * 1_000_000 / 8
                    : bytes >= limit && now > TimeSpan.Zero ? bytes / now.TotalSeconds : null;
                if (perSecond is { } rate)
                {
                    limit = Align(NextCap(limit, rate, _o.TargetWindow, floor, ceiling));
                    Interlocked.Exchange(ref cap, limit);
                }
                // The bar never runs backwards when the cap grows: it keeps the furthest share it showed.
                shown = Math.Max(shown, Math.Max(now / _o.PhaseLimit, (double)bytes / limit));
                progress?.Report(new(upload ? "upload" : "download", Math.Min(baseProgress + span, baseProgress + span * shown), current, ping, jitter, down));
                if (Volatile.Read(ref rejection) != null || workers.All(w => w.IsCompleted)) break;
                if (bytes >= limit)
                {
                    // A completed write is not a successful POST. At the cap no more data can be sent, so the answers
                    // that are still missing get LatencyTimeout, also past the time limit of the phase.
                    if (!upload || accepted + Interlocked.Read(ref dropped) >= bytes) break;
                    if (now - lastChange >= _o.LatencyTimeout) { unanswered = true; break; }
                    continue;
                }
                // A slow line may need longer than the phase until the first upload is confirmed; the written bytes wait
                // in the send buffers meanwhile, which is no stalled connection.
                if (upload && accepted == 0 && bytes > 0)
                {
                    if (now >= _o.FirstAnswer) break;
                    continue;
                }
                if (now >= _o.PhaseLimit) break;
                if ((!upload || accepted > 0) && now >= _o.MinPhase && Stable(samples, _o.StableWithin, _o.StableFor.TotalSeconds)) break;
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
            // The streams and the latency samples end with this cancel. Keep any earlier failures.
            try { await Task.WhenAll(workers); } catch (OperationCanceledException) { /* ended by the cancel above */ }
            try { await prober; } catch (OperationCanceledException) { /* ended by the cancel above */ }
        }
        token.ThrowIfCancellationRequested();
        var total = Interlocked.Read(ref moved);
        // A refusal or a compressed answer makes the numbers wrong: no result. A stream that broke off on a flaky line
        // while others went on still leaves a measurement of the line (the others carried it).
        if (rejection != null) throw rejection;
        if (total == 0) throw Explain(failure);
        // Every stream broke off before a single request was complete: no measurement of the line.
        if (acknowledged == 0 && failure != null && (upload || broken == streams)) throw Explain(failure);
        // At least one successful POST is required. At the byte cap every completed body must
        // have been acknowledged. Never turn a delayed refusal or a timeout into a saved result.
        if (unanswered) throw failure != null ? Explain(failure) : new SpeedTestException(TimedOut);
        if (upload && acknowledged == 0) throw new SpeedTestException(UploadTooSlow);
        if (upload && acknowledged * 8 / TimeSpan.FromTicks(answeredAt).TotalSeconds / 1_000_000 is < SlowUpload and var confirmed) return (confirmed, total);
        samples.Add((clock.Elapsed.TotalSeconds, total));
        return (RateOf(samples, upload ? acknowledged : null), total);
    }

    private async Task DownloadAsync(long bytes, Action<int> counted, CancellationToken token)
    {
        using var response = await transfer.GetAsync(provider.Download(bytes), HttpCompletionOption.ResponseHeadersRead, token);
        if (!response.IsSuccessStatusCode) throw Rejection(response);
        // The rate counts what travels: a compressed answer would count far more than arrived.
        if (response.Content.Headers.ContentEncoding.Any(value => !value.Equals("identity", StringComparison.OrdinalIgnoreCase)))
            throw new SpeedTestException(Compressed, definitive: true);
        // A captive portal or a server's HTML error page can return 200. Never record that as a download.
        if (response.Content.Headers.ContentType?.MediaType?.Equals("text/html", StringComparison.OrdinalIgnoreCase) == true)
            throw new SpeedTestException(Refused, definitive: true);
        await using var stream = await response.Content.ReadAsStreamAsync(token);
        var buffer = new byte[64 * 1024];
        long left = bytes;
        int read;
        while (left > 0 && (read = await stream.ReadAsync(buffer.AsMemory(0, (int)Math.Min(left, buffer.Length)), token)) > 0) { counted(read); left -= read; }
        if (left > 0) throw new SpeedTestException(Refused);
    }

    private async Task UploadAsync(long bytes, Action<int> counted, CancellationToken token)
    {
        using var content = new CountingContent(bytes, counted);
        using var response = await transfer.PostAsync(provider.Upload(bytes), content, token);
        if (!response.IsSuccessStatusCode) throw Rejection(response);
    }

    /// <summary>Latency samples on the probe's own connection while a direction runs (loaded latency); failures are
    /// left out (the line is busy on purpose).</summary>
    private async Task ProbeUnderLoadAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            try { await Task.Delay(_o.LoadedProbe, token); } catch (OperationCanceledException) { return; }
            // A refused optional probe should stop the probes, not replay data transfers or drop a valid result.
            try { if (await SampleAsync(token) is { } ms) lock (_loaded) _loaded.Add(ms); }
            catch (SpeedTestException) { return; }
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
    /// down and one burst does not lift it. Never less than what certainly arrived over the whole time: when the bytes went in one
    /// go (an upload that fits into the send buffers, a line that stood still), nine of ten windows are empty and would say 0.
    /// Shorter than half a second: everything over the whole time.</summary>
    /// <param name="confirmed">An upload: the bytes the server confirmed. Bytes that are only written may still wait in the send
    /// buffers and prove nothing. Without it (a download) every byte has arrived.</param>
    public static double RateOf(IReadOnlyList<(double Seconds, long Bytes)> samples, long? confirmed = null)
    {
        if (samples.Count < 2) return 0;
        var duration = samples[^1].Seconds - samples[0].Seconds;
        if (duration <= 0) return 0;
        var average = (samples[^1].Bytes - samples[0].Bytes) * 8 / duration / 1_000_000;
        if (duration < 0.5) return average;
        var window = Math.Clamp(duration / 3, 0.5, 1.0);
        var rates = new List<double>();
        foreach (var (seconds, bytes) in samples)
            if (seconds - samples[0].Seconds >= window - 1e-9)
                rates.Add((bytes - BytesAt(samples, seconds - window)) * 8 / window / 1_000_000);
        if (rates.Count == 0) return average;
        var sorted = rates.Order().ToArray();
        var arrived = confirmed is { } sure ? sure * 8 / duration / 1_000_000 : average;
        return Math.Max(arrived, sorted[(int)Math.Ceiling(0.9 * sorted.Length) - 1]);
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
