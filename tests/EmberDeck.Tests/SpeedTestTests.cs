using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The speed test (0.34): ping and jitter, the rate of a direction, the phases against a fake server (no network),
/// refusals, compressed answers, a stalled line, time-outs and cancelling, and the history and rules of the service.</summary>
[Collection("Real time")]
public sealed class SpeedTestTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "emberdeck-speedtest-" + Guid.NewGuid().ToString("N"));
    public SpeedTestTests() => Directory.CreateDirectory(_folder);
    public void Dispose() { try { Directory.Delete(_folder, true); } catch (IOException) { } }

    /* ---------------- the numbers ---------------- */

    [Fact]
    public void Ping_is_the_median_and_jitter_the_mean_difference_of_consecutive_samples()
    {
        Assert.Equal(20, SpeedTestRunner.Median([30, 10, 20]));
        Assert.Equal(15, SpeedTestRunner.Median([10, 20, 30, 10]));
        Assert.Equal(0, SpeedTestRunner.Median([]));
        // |12-10| + |11-12| + |15-11| = 7 over three steps.
        Assert.Equal(7d / 3, SpeedTestRunner.Jitter([10, 12, 11, 15]), 6);
        Assert.Equal(0, SpeedTestRunner.Jitter([10]));
    }

    [Fact]
    public void A_steady_line_measures_its_rate_and_the_slow_start_does_not_pull_it_down()
    {
        // 12.5 MB/s = 100 Mbit/s after a slow first second.
        var samples = new List<(double, long)> { (0, 0) };
        long bytes = 0;
        for (var t = 0.25; t <= 6.0001; t += 0.25)
        {
            bytes += t <= 1 ? 500_000 : 3_125_000;
            samples.Add((t, bytes));
        }
        Assert.Equal(100, SpeedTestRunner.RateOf(samples), 0);
        Assert.Equal(100, SpeedTestRunner.CurrentRate(samples)!.Value, 0);
        Assert.True(SpeedTestRunner.Stable(samples, 0.10, 2));
        // A fast line that reached its cap within half a second: everything over the whole time.
        Assert.Equal(800, SpeedTestRunner.RateOf([(0, 0), (0.4, 40_000_000)]), 6);
        Assert.Equal(0, SpeedTestRunner.RateOf([(0, 0)]));
        Assert.Null(SpeedTestRunner.CurrentRate([(0, 0), (0.1, 10)]));
    }

    [Fact]
    public void A_rate_that_swings_is_not_stable()
    {
        // Fast for four seconds, then a tenth of it: the last two seconds' one-second rates differ.
        var samples = new List<(double, long)> { (0, 0) };
        long bytes = 0;
        for (var i = 1; i <= 24; i++) { bytes += i <= 16 ? 3_000_000 : 300_000; samples.Add((i * 0.25, bytes)); }
        Assert.False(SpeedTestRunner.Stable(samples, 0.10, 2));
        Assert.False(SpeedTestRunner.Stable([(0, 0), (0.5, 100)], 0.10, 2));
    }

    [Fact]
    public void Cloudflares_endpoints_and_server_time()
    {
        var provider = new CloudflareSpeedProvider();
        Assert.Equal("Cloudflare", provider.Name);
        Assert.Equal("https://speed.cloudflare.com/__down?bytes=0", provider.Latency().ToString());
        Assert.Equal("https://speed.cloudflare.com/__down?bytes=25000000", provider.Download(25_000_000).ToString());
        Assert.Equal("https://speed.cloudflare.com/__up?bytes=250000", provider.Upload(250_000).ToString());
        Assert.Equal(TimeSpan.FromMilliseconds(12.5), CloudflareSpeedProvider.ParseServerTiming("cfRequestDuration;dur=12.5"));
        Assert.Equal(TimeSpan.FromMilliseconds(3), CloudflareSpeedProvider.ParseServerTiming("cache;desc=x, cfRequestDuration; dur=3"));
        // The newer form: the edge's and the worker's time, never the connection's own figures (cfL4).
        Assert.Equal(TimeSpan.FromMilliseconds(17), CloudflareSpeedProvider.ParseServerTiming("cfSpeedEdge;dur=4, cfSpeedWorker;dur=13,cfL4;desc=\"?proto=TCP&rtt=11842&dur=99\""));
        Assert.Null(CloudflareSpeedProvider.ParseServerTiming("other;dur=5"));
        Assert.Null(CloudflareSpeedProvider.ParseServerTiming("cfRequestDuration;dur=99999999"));
    }

    /// <summary>An upload that fits into Windows' send buffers is written in one go; after that only the server's answers are
    /// missing. Nine out of ten windows are empty then, and the result was 0 Mbit/s for a line that had taken every byte.</summary>
    [Theory]
    [InlineData(0.05, 2.0)] // written at once, answered after two seconds
    [InlineData(1.95, 2.0)] // a line that stood still and moved everything at the end
    public void A_rate_is_never_below_what_really_went_over_the_line(double moved, double end)
    {
        List<(double Seconds, long Bytes)> samples = [(0, 0)];
        for (var i = 1; i * 0.05 <= end + 1e-9; i++) samples.Add((i * 0.05, i * 0.05 >= moved - 1e-9 ? 4_000_000 : 0));
        Assert.InRange(SpeedTestRunner.RateOf(samples), 16, 65); // 4 MB in two seconds
        Assert.InRange(SpeedTestRunner.RateOf(samples, confirmed: 4_000_000), 16, 65); // an upload the server confirmed
    }

    /// <summary>Written bytes prove nothing: 1 MB goes into the send buffers at once, then the line takes 3 Mbit/s. Only what the
    /// server confirmed counts for the whole time, or a slow upload would look faster than it is.</summary>
    [Fact]
    public void Bytes_that_wait_in_the_send_buffers_do_not_make_an_upload_faster()
    {
        List<(double Seconds, long Bytes)> samples = [(0, 0)];
        for (var i = 1; i <= 48; i++) samples.Add((i * 0.25, 1_000_000 + i * 93_750));
        Assert.Equal(3, SpeedTestRunner.RateOf(samples, confirmed: 4_300_000), 1);
    }

    /* ---------------- a whole test against a fake server ---------------- */

    private static readonly SpeedTestOptions Quick = new()
    {
        LatencySamples = 6, DownloadStreams = 3, UploadStreams = 2, DownloadMin = 3_000_000, DownloadMax = 6_000_000, UploadMin = 1_500_000, UploadMax = 3_000_000,
        TargetWindow = TimeSpan.FromSeconds(1), FirstRequest = 100_000, FirstUpload = 100_000, MaxRequest = 1_000_000, PhaseLimit = TimeSpan.FromSeconds(3), MinPhase = TimeSpan.FromSeconds(0.5), StableFor = TimeSpan.FromSeconds(0.5), Tick = TimeSpan.FromMilliseconds(40),
        // Generous for a busy build machine; a test that waits for a limit sets its own.
        LatencyTimeout = TimeSpan.FromSeconds(3), Stall = TimeSpan.FromSeconds(3), LoadedProbe = TimeSpan.FromMilliseconds(60),
    };

    /// <summary>Answers like Cloudflare's endpoints; each part can be changed by a test.</summary>
    private sealed class FakeServer : HttpMessageHandler
    {
        public Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>>? Latency, Download, Upload;
        public int Requests;
        public long Uploaded;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            Interlocked.Increment(ref Requests);
            var uri = request.RequestUri!.ToString();
            if (request.RequestUri.AbsolutePath == "/__up")
            {
                if (request.Method != HttpMethod.Post || request.RequestUri.Query != "?bytes=" + request.Content!.Headers.ContentLength)
                    return new HttpResponseMessage(HttpStatusCode.BadRequest);
                if (Upload != null) return await Upload(request, token);
                await using var body = await request.Content!.ReadAsStreamAsync(token);
                var buffer = new byte[65536];
                int read;
                while ((read = await body.ReadAsync(buffer, token)) > 0) Interlocked.Add(ref Uploaded, read);
                return new HttpResponseMessage(HttpStatusCode.OK);
            }
            var bytes = long.Parse(uri[(uri.IndexOf('=') + 1)..]);
            if (bytes == 0)
            {
                if (Latency != null) return await Latency(request, token);
                var answer = new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent([]) };
                answer.Headers.TryAddWithoutValidation("Server-Timing", "cfRequestDuration;dur=0.5");
                return answer;
            }
            if (Download != null) return await Download(request, token);
            Downloads.Enqueue(bytes);
            // Like the real endpoint: above 10 MB only the sizes of Cloudflare's own test page.
            if (bytes > 10_000_000 && bytes != 25_000_000) { Interlocked.Increment(ref Refused); return new HttpResponseMessage(HttpStatusCode.Forbidden); }
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new PacedStream(bytes, 200_000_000)) };
        }
        /// <summary>The sizes of the downloads asked for, and how many of them were refused for their size.</summary>
        public readonly System.Collections.Concurrent.ConcurrentQueue<long> Downloads = new();
        public int Refused;
    }

    /// <summary>A body of <c>length</c> bytes delivered at about <c>rate</c> bytes per second (or stopping after
    /// <c>stallAfter</c> bytes until cancelled).</summary>
    private sealed class PacedStream(long length, double rate, long stallAfter = long.MaxValue, Meter? given = null) : Stream
    {
        private long _sent;
        private double _lost;
        private readonly System.Diagnostics.Stopwatch _clock = System.Diagnostics.Stopwatch.StartNew();
        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken token = default)
        {
            if (_sent >= length) return 0;
            if (_sent >= stallAfter) await Task.Delay(Timeout.Infinite, token);
            // A line that stood still does not make up for it later: at most a tenth of a second (a busy PC let the stream wait).
            var due = _lost + _sent / rate - _clock.Elapsed.TotalSeconds;
            if (due < -0.1) { _lost += -0.1 - due; due = -0.1; }
            if (due > 0) await Task.Delay(TimeSpan.FromSeconds(due), token);
            var count = (int)Math.Min(Math.Min(buffer.Length, 32_768), length - _sent);
            buffer.Span[..count].Clear();
            _sent += count;
            given?.Add(count);
            return count;
        }
        public override int Read(byte[] buffer, int offset, int count) => ReadAsync(buffer.AsMemory(offset, count)).AsTask().GetAwaiter().GetResult();
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false;
        public override long Length => length; public override long Position { get => _sent; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    /// <summary>The bytes a download request asks for ("__down?bytes=N").</summary>
    private static long Asked(HttpRequestMessage request)
    {
        var uri = request.RequestUri!.ToString();
        return long.Parse(uri[(uri.IndexOf('=') + 1)..]);
    }

    private static SpeedTestRunner Runner(FakeServer server, SpeedTestOptions? options = null) =>
        new(new CloudflareSpeedProvider(), new HttpClient(server), new HttpClient(server), options ?? Quick);

    private sealed class Recorder : IProgress<SpeedProgress>
    {
        public readonly List<SpeedProgress> Seen = [];
        public void Report(SpeedProgress value) { lock (Seen) Seen.Add(value); }
    }

    [Fact]
    public async Task Measures_latency_download_and_upload_in_that_order_within_the_caps()
    {
        var server = new FakeServer();
        var progress = new Recorder();
        var result = await Runner(server).RunAsync(progress, CancellationToken.None);
        Assert.True(result.Download > 0);
        Assert.True(result.Upload > 0);
        Assert.InRange(result.Ping, 0, 300);
        Assert.True(result.Jitter >= 0);
        Assert.InRange(result.DownloadBytes, 1, Quick.DownloadMax);
        Assert.InRange(result.UploadBytes, 1, Quick.UploadMax);
        Assert.InRange(server.Uploaded, 1, Quick.UploadMax);
        List<string> phases;
        lock (progress.Seen) phases = progress.Seen.Select(p => p.Phase).Distinct().ToList();
        Assert.Equal(new[] { "latency", "download", "upload" }, phases);
        lock (progress.Seen) Assert.Equal(progress.Seen.Select(p => p.Progress).Order(), progress.Seen.Select(p => p.Progress));
    }

    [Fact]
    public async Task A_limited_line_is_measured_near_its_rate()
    {
        // About 2 MB/s = 16 Mbit/s per stream, three streams: about 48 Mbit/s.
        var given = new Meter();
        var server = new FakeServer { Download = (_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new PacedStream(1_000_000, 2_000_000, given: given)) }) };
        var options = Quick with { DownloadMin = 20_000_000, DownloadMax = 20_000_000, PhaseLimit = TimeSpan.FromSeconds(2), MinPhase = TimeSpan.FromSeconds(10) };
        var result = await Runner(server, options).RunAsync(null, CancellationToken.None);
        Assert.InRange(given.Mbps, 1, 55);
        Assert.InRange(result.Download, given.Mbps * 0.6, 60);
    }

    [Fact]
    public void The_byte_cap_follows_the_measured_rate_within_its_bounds()
    {
        const long min = 50_000_000, max = 250_000_000;
        var window = TimeSpan.FromSeconds(7);
        // 10 Mbit/s needs 8.75 MB for seven seconds: the lower bound stays.
        Assert.Equal(min, SpeedTestRunner.NextCap(min, 1_250_000, window, min, max));
        // 100 Mbit/s: 87.5 MB for seven seconds.
        Assert.Equal(87_500_000, SpeedTestRunner.NextCap(min, 12_500_000, window, min, max));
        // 1 Gbit/s would need 875 MB: the upper bound.
        Assert.Equal(max, SpeedTestRunner.NextCap(min, 125_000_000, window, min, max));
        // It never shrinks when the rate drops, and nothing odd lifts it.
        Assert.Equal(87_500_000, SpeedTestRunner.NextCap(87_500_000, 1_000_000, window, min, max));
        Assert.Equal(min, SpeedTestRunner.NextCap(min, double.NaN, window, min, max));
        Assert.Equal(min, SpeedTestRunner.NextCap(min, double.PositiveInfinity, window, min, max));
        Assert.Equal(min, SpeedTestRunner.NextCap(min, -5, window, min, max));
        // The upload's bounds.
        Assert.Equal(100_000_000, SpeedTestRunner.NextCap(25_000_000, 125_000_000, window, 25_000_000, 100_000_000));
        // The defaults: 50-250 MB down, 25-100 MB up, seven seconds: at most 350 MB, as the confirmation says.
        var defaults = new SpeedTestOptions();
        Assert.Equal((50_000_000L, 250_000_000L, 25_000_000L, 100_000_000L), (defaults.DownloadMin, defaults.DownloadMax, defaults.UploadMin, defaults.UploadMax));
        Assert.Equal(TimeSpan.FromSeconds(7), defaults.TargetWindow);
        Assert.Equal(350_000_000, defaults.DownloadMax + defaults.UploadMax);
    }

    [Fact]
    public async Task A_fast_line_gets_a_larger_cap_but_never_more_than_the_upper_bound()
    {
        // The fake server answers as fast as the PC copies memory: the lower bound alone would end the direction at once.
        var server = new FakeServer();
        var options = Quick with
        {
            DownloadMin = 1_000_000, DownloadMax = 8_000_000, UploadMin = 500_000, UploadMax = 2_000_000, TargetWindow = TimeSpan.FromSeconds(2),
            PhaseLimit = TimeSpan.FromSeconds(4), MinPhase = TimeSpan.FromSeconds(10),
        };
        var result = await Runner(server, options).RunAsync(null, CancellationToken.None);
        Assert.InRange(result.DownloadBytes, options.DownloadMin + 1, options.DownloadMax);
        Assert.InRange(result.UploadBytes, 1, options.UploadMax);
        Assert.InRange(server.Uploaded, 1, options.UploadMax);
    }

    [Fact]
    public void Cloudflare_is_only_asked_for_downloads_it_serves()
    {
        ISpeedTestProvider cloudflare = new CloudflareSpeedProvider(), libreSpeed = new LibreSpeedProvider();
        foreach (var (wanted, asked) in new (long, long)[] { (32_000, 32_000), (4_000_000, 4_000_000), (10_000_000, 10_000_000), (10_000_001, 10_000_000),
            (16_000_000, 10_000_000), (24_999_999, 10_000_000), (25_000_000, 25_000_000), (90_000_000, 25_000_000) })
            Assert.Equal(asked, cloudflare.DownloadSize(wanted));
        Assert.Equal(16 * 1_048_576, libreSpeed.DownloadSize(16 * 1_048_576));
    }

    [Fact]
    public async Task A_fast_line_grows_to_the_large_downloads_without_a_refusal()
    {
        // The real sizes: 250 kB, 1, 4, then 16 MB, which Cloudflare refuses. Before, that ended the test on every fast line.
        var server = new FakeServer();
        var options = new SpeedTestOptions
        {
            LatencySamples = 6, DownloadMin = 150_000_000, DownloadMax = 150_000_000, UploadMin = 1_000_000, UploadMax = 1_000_000,
            // It ends with the 150 MB; the time only bounds a hang.
            PhaseLimit = Hang.Limit, MinPhase = Hang.Limit * 2, Tick = TimeSpan.FromMilliseconds(40), LoadedProbe = TimeSpan.FromMilliseconds(100),
        };
        var result = await Runner(server, options).RunAsync(null, CancellationToken.None);
        Assert.True(result.Download > 0);
        Assert.Equal(0, server.Refused);
        Assert.Contains(10_000_000, server.Downloads);
        Assert.Contains(25_000_000, server.Downloads);
    }

    [Fact]
    public async Task A_refused_size_is_given_up_once_per_stream_and_the_measurement_goes_on()
    {
        var refused = 0;
        var server = new FakeServer { Download = (request, _) =>
        {
            if (Asked(request) <= 400_000) return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new PacedStream(Asked(request), 20_000_000)) });
            Interlocked.Increment(ref refused);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.Forbidden));
        } };
        var result = await Runner(server).RunAsync(null, CancellationToken.None);
        Assert.True(result.Download > 0);
        Assert.InRange(result.DownloadBytes, 1_000_000, Quick.DownloadMax);
        Assert.InRange(refused, 1, Quick.DownloadStreams);
    }

    [Fact]
    public async Task A_server_that_stops_answering_sizes_it_served_still_ends_the_test()
    {
        // 403 from the fifth download on, whatever its size: a refusal of the test, not of a size.
        var downloads = 0;
        var server = new FakeServer { Download = (request, _) => Task.FromResult(Interlocked.Increment(ref downloads) > 4
            ? new HttpResponseMessage(HttpStatusCode.Forbidden)
            : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new PacedStream(Asked(request), 20_000_000)) }) };
        var error = await Assert.ThrowsAsync<SpeedTestException>(() => Runner(server).RunAsync(null, CancellationToken.None));
        Assert.Equal(SpeedTestRunner.Blocked, error.Message);
        Assert.InRange(downloads, 5, 4 + 2 * Quick.DownloadStreams);
    }

    [Fact]
    public async Task A_slow_line_keeps_the_lower_bound()
    {
        // About 250 kB/s per stream, three streams: well under 1 MB in the half-second window, so the cap stays at 1 MB
        // and the direction ends there (a grown cap would run on until the time limit and move more).
        var server = new FakeServer { Download = (request, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new PacedStream(Asked(request), 250_000)) }) };
        var options = Quick with
        {
            DownloadMin = 1_000_000, DownloadMax = 8_000_000, TargetWindow = TimeSpan.FromSeconds(0.5),
            PhaseLimit = TimeSpan.FromSeconds(4), MinPhase = TimeSpan.FromSeconds(10), Stall = TimeSpan.FromSeconds(3),
        };
        var result = await Runner(server, options).RunAsync(null, CancellationToken.None);
        Assert.InRange(result.DownloadBytes, 1, options.DownloadMin);
    }

    [Fact]
    public async Task A_refused_or_compressed_download_is_an_error_not_a_number()
    {
        var refused = new FakeServer { Download = (_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Forbidden)) };
        Assert.Equal(SpeedTestRunner.Blocked, (await Assert.ThrowsAsync<SpeedTestException>(() => Runner(refused).RunAsync(null, CancellationToken.None))).Message);
        var compressed = new FakeServer
        {
            Download = (_, _) =>
            {
                var answer = new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(new byte[1000]) };
                answer.Content.Headers.ContentEncoding.Add("identity");
                answer.Content.Headers.ContentEncoding.Add("gzip");
                return Task.FromResult(answer);
            },
        };
        Assert.Equal(SpeedTestRunner.Compressed, (await Assert.ThrowsAsync<SpeedTestException>(() => Runner(compressed).RunAsync(null, CancellationToken.None))).Message);
    }

    [Fact]
    public async Task A_forbidden_probe_stops_at_once_and_a_long_rate_limit_is_not_retried()
    {
        var denied = new FakeServer { Latency = (_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Forbidden)) };
        var error = await Assert.ThrowsAsync<SpeedTestException>(() => Runner(denied).RunAsync(null, CancellationToken.None));
        Assert.Equal(SpeedTestRunner.Blocked, error.Message);
        Assert.Equal(1, denied.Requests);
        var busy = new FakeServer { Latency = (_, _) => Task.FromResult(RateLimit(60)) };
        error = await Assert.ThrowsAsync<SpeedTestException>(() => Runner(busy).RunAsync(null, CancellationToken.None));
        Assert.Equal(SpeedTestRunner.RateLimited, error.Message);
        Assert.Equal(1, busy.Requests);
    }

    private static HttpResponseMessage RateLimit(int seconds) => new(HttpStatusCode.TooManyRequests)
    {
        Headers = { RetryAfter = new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.FromSeconds(seconds)) }
    };

    [Fact]
    public async Task A_short_rate_limit_allows_one_retry_without_replaying_a_transfer()
    {
        var busy = new FakeServer { Latency = (_, _) => Task.FromResult(RateLimit(0)) };
        var error = await Assert.ThrowsAsync<SpeedTestException>(() => Runner(busy).RunAsync(null, CancellationToken.None));
        Assert.Equal(SpeedTestRunner.RateLimited, error.Message);
        Assert.Equal(2, busy.Requests);
        var first = true;
        var recovering = new FakeServer { Latency = (_, _) =>
        {
            var response = first ? RateLimit(0) : new HttpResponseMessage(HttpStatusCode.OK);
            first = false;
            return Task.FromResult(response);
        } };
        Assert.True((await Runner(recovering).RunAsync(null, CancellationToken.None)).UploadBytes > 0);
    }

    [Fact]
    public async Task A_rate_limited_upload_is_not_replayed_or_counted_as_a_success()
    {
        var uploads = 0;
        var server = new FakeServer { Upload = (_, _) =>
        {
            Interlocked.Increment(ref uploads);
            return Task.FromResult(RateLimit(0));
        } };
        var error = await Assert.ThrowsAsync<SpeedTestException>(() => Runner(server, Quick with { UploadStreams = 1 }).RunAsync(null, CancellationToken.None));
        Assert.Equal(SpeedTestRunner.RateLimited, error.Message);
        Assert.Equal(1, uploads);
    }

    private static readonly SpeedTestOptions OnePost = Quick with
    {
        UploadStreams = 1, UploadMin = Quick.FirstRequest, UploadMax = Quick.FirstRequest,
    };

    [Fact]
    public async Task A_delayed_upload_acknowledgement_is_awaited_without_sending_extra_bytes()
    {
        long accepted = 0;
        var server = new FakeServer { Upload = async (request, token) =>
        {
            await request.Content!.CopyToAsync(Stream.Null, token);
            await Task.Delay(OnePost.Tick * 3, token);
            Interlocked.Add(ref accepted, request.Content.Headers.ContentLength!.Value);
            return new HttpResponseMessage(HttpStatusCode.NoContent);
        } };
        var result = await Runner(server, OnePost).RunAsync(null, CancellationToken.None);
        Assert.Equal(OnePost.UploadMax, accepted);
        Assert.Equal(accepted, result.UploadBytes);
    }

    [Fact]
    public async Task A_delayed_refusal_of_the_last_upload_cannot_enter_history()
    {
        var uploads = 0;
        var server = new FakeServer { Upload = async (request, token) =>
        {
            await request.Content!.CopyToAsync(Stream.Null, token);
            if (Interlocked.Increment(ref uploads) == 1) return new HttpResponseMessage(HttpStatusCode.OK);
            await Task.Delay(OnePost.Tick * 3, token);
            return new HttpResponseMessage(HttpStatusCode.Forbidden);
        } };
        var path = Path.Combine(_folder, "speedtest-history.json");
        using var service = new SpeedTestService(new CloudflareSpeedProvider(), new Connection(false, "lan"),
            () => (new HttpClient(server), new HttpClient(server)), path,
            options: OnePost with { UploadMin = 2 * OnePost.FirstRequest, UploadMax = 2 * OnePost.FirstRequest });
        service.Start(false, "pc");
        await service.Current!;
        Assert.Equal(2, uploads);
        Assert.Equal(SpeedTestRunner.Blocked, service.Snapshot()!["error"]!.GetValue<string>());
        Assert.False(File.Exists(path));
    }

    [Fact]
    public async Task A_full_body_alone_is_not_success_after_timeout()
    {
        var server = new FakeServer { Upload = async (request, token) =>
        {
            await request.Content!.CopyToAsync(Stream.Null, token);
            await Task.Delay(Timeout.Infinite, token);
            return new HttpResponseMessage();
        } };
        var options = OnePost with { LatencyTimeout = TimeSpan.FromMilliseconds(200) };
        var error = await Assert.ThrowsAsync<SpeedTestException>(() => Runner(server, options).RunAsync(null, CancellationToken.None));
        Assert.Equal(SpeedTestRunner.TimedOut, error.Message);
    }

    [Fact]
    public async Task Cancellation_while_waiting_for_the_upload_reply_still_wins()
    {
        var sent = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var server = new FakeServer { Upload = async (request, token) =>
        {
            await request.Content!.CopyToAsync(Stream.Null, token);
            sent.SetResult();
            await Task.Delay(Timeout.Infinite, token);
            return new HttpResponseMessage();
        } };
        using var cancel = new CancellationTokenSource();
        var run = Runner(server, OnePost).RunAsync(null, cancel.Token);
        await sent.Task.WaitAsync(Hang.Limit);
        cancel.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => run);
    }

    [Fact]
    public async Task A_parallel_refusal_is_not_hidden_by_an_earlier_transport_error()
    {
        var requests = 0;
        var server = new FakeServer { Upload = async (_, token) =>
        {
            if (Interlocked.Increment(ref requests) == 1) throw new HttpRequestException("connection reset");
            await Task.Delay(Quick.Tick * 2, token);
            return new HttpResponseMessage(HttpStatusCode.Forbidden);
        } };
        var error = await Assert.ThrowsAsync<SpeedTestException>(() => Runner(server).RunAsync(null, CancellationToken.None));
        Assert.Equal(SpeedTestRunner.Blocked, error.Message);
        Assert.Equal(2, requests);
    }

    [Fact]
    public async Task A_line_that_stops_during_the_measurement_is_reported_as_stalled()
    {
        var server = new FakeServer { Download = (_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new PacedStream(1_000_000, 1e9, stallAfter: 64_000)) }) };
        var error = await Assert.ThrowsAsync<SpeedTestException>(() => Runner(server, Quick with { MinPhase = TimeSpan.FromSeconds(10), Stall = TimeSpan.FromMilliseconds(600) }).RunAsync(null, CancellationToken.None));
        Assert.Equal(SpeedTestRunner.Stalled, error.Message);
    }

    [Fact]
    public async Task A_server_that_does_not_answer_times_out_and_an_unreachable_one_says_so()
    {
        var silent = new FakeServer { Latency = async (_, token) => { await Task.Delay(Timeout.Infinite, token); return new HttpResponseMessage(); } };
        Assert.Equal(SpeedTestRunner.TimedOut, (await Assert.ThrowsAsync<SpeedTestException>(() => Runner(silent, Quick with { LatencyTimeout = TimeSpan.FromMilliseconds(100) }).RunAsync(null, CancellationToken.None))).Message);
        var offline = new FakeServer { Latency = (_, _) => throw new HttpRequestException("no route") };
        Assert.Equal(SpeedTestRunner.Unreachable, (await Assert.ThrowsAsync<SpeedTestException>(() => Runner(offline).RunAsync(null, CancellationToken.None))).Message);
    }

    [Fact]
    public async Task Cancelling_stops_at_once()
    {
        var server = new FakeServer { Download = (_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new PacedStream(50_000_000, 100_000)) }) };
        using var cancel = new CancellationTokenSource();
        var progress = new CancelOnDownload(cancel);
        // Without the stop the download would go on for ten minutes.
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Runner(server, Quick with { PhaseLimit = TimeSpan.FromMinutes(10) }).RunAsync(progress, cancel.Token).WaitAsync(Hang.Limit));
    }

    private sealed class CancelOnDownload(CancellationTokenSource cancel) : IProgress<SpeedProgress>
    {
        public void Report(SpeedProgress value) { if (value.Phase == "download" && value.Progress > 0.16) cancel.Cancel(); }
    }

    /* ---------------- the service: one at a time, metered connections, history ---------------- */

    private sealed class Connection(bool metered, string? kind) : IConnectionInfo
    {
        public (bool Metered, string? Kind) Current() => (metered, kind);
    }

    private SpeedTestService Service(FakeServer server, bool metered = false, string? kind = "wlan") =>
        new(new CloudflareSpeedProvider(), new Connection(metered, kind), () => (new HttpClient(server), new HttpClient(server)), Path.Combine(_folder, "speedtest-history.json"),
            options: Quick);

    [Fact]
    public async Task Forbidden_never_contacts_another_provider_until_it_is_chosen_and_metered_is_confirmed()
    {
        var servers = new ProviderServers();
        using var service = new SpeedTestService(new CloudflareSpeedProvider(), new Connection(true, "mobile"),
            () => (new HttpClient(servers, false), new HttpClient(servers, false)), Path.Combine(_folder, "speedtest-history.json"), options: Quick);
        service.Start(true, "pc");
        await service.Current!;
        Assert.Equal(SpeedTestRunner.Blocked, service.Snapshot()!["error"]!.GetValue<string>());
        Assert.Equal(1, servers.Cloudflare);
        Assert.Equal(0, servers.LibreSpeed);
        Assert.False(File.Exists(Path.Combine(_folder, "speedtest-history.json")));
        var asked = JsonSerializer.SerializeToNode(service.Start(false, "device", libreSpeed: true), JsonOptions.Default)!;
        Assert.True(asked["metered"]!.GetValue<bool>());
        Assert.False(asked["started"]!.GetValue<bool>());
        Assert.Equal(0, servers.LibreSpeed);

        service.Start(true, "device", libreSpeed: true);
        await service.Current!;
        var state = service.Snapshot()!;
        Assert.Equal("done", state["phase"]!.GetValue<string>());
        Assert.Equal("LibreSpeed", state["provider"]!.GetValue<string>());
        Assert.Equal(1, servers.Cloudflare);
        Assert.True(servers.LibreSpeed > 0);
        Assert.InRange(servers.Requested, 1_048_576, Quick.DownloadMax);
        Assert.InRange(servers.Uploaded, 1, Quick.UploadMax);
        var history = Assert.Single(SpeedTestService.Read(Path.Combine(_folder, "speedtest-history.json")));
        Assert.Equal("LibreSpeed", history.Provider);
        Assert.True(history.Download > 0 && history.Upload > 0);
    }

    private sealed class ProviderServers : HttpMessageHandler
    {
        public int Cloudflare, LibreSpeed;
        public long Requested, Uploaded;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            var uri = request.RequestUri!;
            if (uri.Host == "speed.cloudflare.com")
            {
                Interlocked.Increment(ref Cloudflare);
                return new(HttpStatusCode.Forbidden);
            }
            if (uri.GetLeftPart(UriPartial.Authority) != "https://fra.speedtest.clouvider.net") return new(HttpStatusCode.NotFound);
            Interlocked.Increment(ref LibreSpeed);
            if (uri.PathAndQuery == "/backend/empty.php")
            {
                if (request.Method == HttpMethod.Post)
                {
                    await request.Content!.CopyToAsync(Stream.Null, token);
                    Interlocked.Add(ref Uploaded, request.Content.Headers.ContentLength!.Value);
                }
                return new(HttpStatusCode.OK);
            }
            if (request.Method != HttpMethod.Get || !uri.PathAndQuery.StartsWith("/backend/garbage.php?ckSize=", StringComparison.Ordinal))
                return new(HttpStatusCode.NotFound);
            var size = Asked(request) * 1_048_576;
            if (size <= 0) return new(HttpStatusCode.BadRequest);
            Interlocked.Add(ref Requested, size);
            var body = new StreamContent(new PacedStream(size, 200_000_000));
            body.Headers.ContentEncoding.Add("Identity"); // No transformation. HTTP coding names are case-insensitive.
            return new(HttpStatusCode.OK) { Content = body };
        }
    }

    [Fact]
    public async Task Denied_upload_offers_another_provider_without_replaying_data_or_saving_partial_results()
    {
        var uploads = 0;
        var server = new FakeServer { Upload = (_, _) =>
        {
            Interlocked.Increment(ref uploads);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.Forbidden));
        } };
        using var service = Service(server);
        service.Start(false, "pc");
        await service.Current!;
        Assert.Equal(SpeedTestRunner.Blocked, service.Snapshot()!["error"]!.GetValue<string>());
        Assert.InRange(uploads, 1, Quick.UploadStreams);
        Assert.False(File.Exists(Path.Combine(_folder, "speedtest-history.json")));
    }

    [Fact]
    public async Task A_web_page_or_empty_download_cannot_be_recorded_as_a_success()
    {
        foreach (var body in new HttpContent[] { new StringContent("<html>sign in</html>", null, "text/html"), new ByteArrayContent([]) })
        {
            var server = new FakeServer { Download = (_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = body }) };
            var error = await Assert.ThrowsAsync<SpeedTestException>(() => Runner(server, Quick with { DownloadStreams = 1 }).RunAsync(null, CancellationToken.None));
            Assert.Equal(SpeedTestRunner.Refused, error.Message);
        }
    }

    [Fact]
    public async Task A_finished_test_is_kept_with_time_rates_ping_and_the_kind_of_connection_only()
    {
        using var service = Service(new FakeServer());
        var changes = 0;
        service.Changed += () => Interlocked.Increment(ref changes);
        Assert.Null(service.Snapshot());
        var answer = JsonSerializer.SerializeToNode(service.Start(confirmMetered: false, "pc"), JsonOptions.Default)!;
        Assert.True(answer["started"]!.GetValue<bool>());
        await service.Current!;
        var state = service.Snapshot()!;
        Assert.Equal("done", state["phase"]!.GetValue<string>());
        Assert.False(state["running"]!.GetValue<bool>());
        Assert.Equal("wlan", state["connection"]!.GetValue<string>());
        Assert.Equal("Cloudflare", state["provider"]!.GetValue<string>());
        Assert.True(state["download"]!.GetValue<double>() > 0);
        Assert.True(changes >= 3);
        var stored = File.ReadAllText(Path.Combine(_folder, "speedtest-history.json"));
        var entry = Assert.Single(JsonNode.Parse(stored)!["results"]!.AsArray())!.AsObject();
        Assert.Equal(new[] { "at", "download", "upload", "ping", "jitter", "loadedPing", "connection", "provider" }, entry.Select(p => p.Key).ToArray());
        var history = JsonSerializer.SerializeToNode(service.History(), JsonOptions.Default)!;
        Assert.Single(history["results"]!.AsArray());
    }

    [Fact]
    public async Task A_metered_connection_asks_first_and_only_one_test_runs_at_a_time()
    {
        var slow = new FakeServer { Download = (_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new PacedStream(10_000_000, 200_000)) }) };
        using var service = Service(slow, metered: true);
        var asked = JsonSerializer.SerializeToNode(service.Start(confirmMetered: false, "device"), JsonOptions.Default)!;
        Assert.False(asked["started"]!.GetValue<bool>());
        Assert.True(asked["metered"]!.GetValue<bool>());
        Assert.Null(service.Current);
        Assert.True(JsonSerializer.SerializeToNode(service.Start(confirmMetered: true, "device"), JsonOptions.Default)!["started"]!.GetValue<bool>());
        Assert.Equal("device", service.Snapshot()!["source"]!.GetValue<string>());
        Assert.Equal(SpeedTestService.Busy, Assert.Throws<InvalidOperationException>(() => service.Start(true, "pc")).Message);
        service.Cancel();
        await service.Current!;
        Assert.Equal("cancelled", service.Snapshot()!["phase"]!.GetValue<string>());
        Assert.False(File.Exists(Path.Combine(_folder, "speedtest-history.json")));
    }

    [Fact]
    public async Task A_failed_test_shows_the_reason_and_stores_nothing()
    {
        using var service = Service(new FakeServer { Latency = (_, _) => throw new HttpRequestException("offline") });
        service.Start(false, "pc");
        await service.Current!;
        var state = service.Snapshot()!;
        Assert.Equal("error", state["phase"]!.GetValue<string>());
        Assert.Equal(SpeedTestRunner.Unreachable, state["error"]!.GetValue<string>());
        Assert.False(File.Exists(Path.Combine(_folder, "speedtest-history.json")));
    }

    [Fact]
    public void The_history_keeps_the_newest_fifty_and_skips_what_it_cannot_read()
    {
        var path = Path.Combine(_folder, "speedtest-history.json");
        SpeedTestService.Write(path, Enumerable.Range(0, 60).Select(i => new SpeedTestEntry(i, 100 + i, 20, 15, 2, null, i % 2 == 0 ? "lan" : "wlan", "Cloudflare")));
        var read = SpeedTestService.Read(path);
        Assert.Equal(SpeedTestService.MaxHistory, read.Count);
        Assert.Equal(10, read[0].At);
        Assert.Equal(59, read[^1].At);
        // A broken entry and an unknown kind of connection.
        File.WriteAllText(path, """{"version":1,"results":[{"at":1,"download":"x"},{"at":2,"download":5,"upload":1,"ping":9,"jitter":1,"connection":"Wohnzimmer-WLAN"}]}""");
        var kept = Assert.Single(SpeedTestService.Read(path));
        Assert.Null(kept.Connection);
        // A damaged file is an empty history (moved aside by AtomicFile).
        File.WriteAllText(path, "{ cut off");
        Assert.Empty(SpeedTestService.Read(path));
        Assert.True(File.Exists(path + ".broken"));
    }
}
