using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Tests whose subject is a rate per real second: alone, so the rest of the suite does not take the time they measure.</summary>
[CollectionDefinition("Real time", DisableParallelization = true)]
public sealed class RealTimeCollection;

/// <summary>What went over a test's line, and how fast it really was from the first byte to the last.</summary>
internal sealed class Meter
{
    private readonly Lock _gate = new();
    private long _first, _last, _bytes;
    public void Add(int bytes)
    {
        lock (_gate)
        {
            _last = Stopwatch.GetTimestamp();
            if (_bytes == 0) _first = _last;
            _bytes += bytes;
        }
    }
    public double Mbps { get { lock (_gate) return _last > _first ? _bytes * 8 / Stopwatch.GetElapsedTime(_first, _last).TotalSeconds / 1_000_000 : 0; } }
}

/// <summary>The speed test over real connections to a small throttled HTTP server on this PC (loopback, no internet):
/// slow uploads still give a value, every stream has a connection of its own, single server errors cost one stream only.</summary>
[Collection("Real time")]
public sealed class SpeedTestLineTests
{
    /// <summary>A minimal HTTP/1.1 server. All connections together take uploads at <c>UploadRate</c> bytes per second.</summary>
    private sealed class Line : ISpeedTestProvider, IDisposable
    {
        private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
        private readonly CancellationTokenSource _stop = new();
        private readonly Lock _gate = new();
        private readonly Stopwatch _clock = Stopwatch.StartNew();
        private double _free;
        private int _latency, _downloads, _uploads;
        private readonly HashSet<int> _transfers = [];
        /// <summary>What the line really took. On a busy PC that is less than <see cref="UploadRate"/>, and then a lower result is right.</summary>
        public Meter Taken { get; } = new();

        public double UploadRate { get; init; } = double.PositiveInfinity;
        public bool AnswerUploads { get; init; } = true;
        /// <summary>The status of the n-th request of a kind (1 = the first).</summary>
        public Func<int, int> LatencyStatus { get; init; } = _ => 200;
        public Func<int, int> DownloadStatus { get; init; } = _ => 200;
        public Func<int, int> UploadStatus { get; init; } = _ => 200;
        /// <summary>The n-th download announces and sends only this much.</summary>
        public Func<int, long, long> DownloadBytes { get; init; } = (_, asked) => asked;
        public int Transfers { get { lock (_gate) return _transfers.Count; } }
        public HashSet<string> Versions { get; } = [];

        public string Name => "Test";
        public long MaxUpload { get; init; } = long.MaxValue;
        public long LargestUpload;
        private Uri At(string path) => new($"http://127.0.0.1:{((IPEndPoint)_listener.LocalEndpoint).Port}/{path}");
        public Uri Latency() => At("ping");
        public Uri Download(long bytes) => At("down/" + bytes.ToString(CultureInfo.InvariantCulture));
        public Uri Upload(long bytes) => At("up");
        public TimeSpan? ServerTime(HttpResponseMessage response) => null;

        public Line()
        {
            // Small receive buffers: what the server has not taken waits at the sender, as on a slow line.
            _listener.Server.ReceiveBufferSize = 8 * 1024;
            _listener.Start();
            _ = AcceptAsync();
        }

        private async Task AcceptAsync()
        {
            try { for (var id = 0; ; id++) _ = ServeAsync(await _listener.AcceptTcpClientAsync(_stop.Token), id); }
            catch (Exception ex) when (ex is OperationCanceledException or SocketException or ObjectDisposedException) { }
        }

        private async Task TakeAsync(int bytes)
        {
            if (double.IsInfinity(UploadRate)) return;
            double wait;
            lock (_gate)
            {
                _free = Math.Max(_free, _clock.Elapsed.TotalSeconds) + bytes / UploadRate;
                wait = _free - _clock.Elapsed.TotalSeconds;
            }
            if (wait > 0) await Task.Delay(TimeSpan.FromSeconds(wait), _stop.Token);
        }

        private async Task ServeAsync(TcpClient client, int id)
        {
            try
            {
                using (client)
                {
                    await using var stream = client.GetStream();
                    var one = new byte[1];
                    var buffer = new byte[4096];
                    while (true)
                    {
                        var head = new StringBuilder();
                        while (!head.ToString().EndsWith("\r\n\r\n", StringComparison.Ordinal))
                        {
                            if (await stream.ReadAsync(one, _stop.Token) == 0) return;
                            head.Append((char)one[0]);
                        }
                        var lines = head.ToString().Split("\r\n");
                        var request = lines[0].Split(' ');
                        lock (_gate)
                        {
                            Versions.Add(request[2]);
                            if (request[1] != "/ping") _transfers.Add(id);
                        }
                        int status;
                        long body = 0;
                        if (request[1] == "/ping") status = LatencyStatus(Interlocked.Increment(ref _latency));
                        else if (request[1] == "/up")
                        {
                            var left = long.Parse(lines.Single(l => l.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase))[15..], CultureInfo.InvariantCulture);
                            lock (_gate) LargestUpload = Math.Max(LargestUpload, left);
                            while (left > 0)
                            {
                                var read = await stream.ReadAsync(buffer.AsMemory(0, (int)Math.Min(left, buffer.Length)), _stop.Token);
                                if (read == 0) return;
                                left -= read;
                                await TakeAsync(read);
                                Taken.Add(read);
                            }
                            if (!AnswerUploads) await Task.Delay(Timeout.Infinite, _stop.Token);
                            status = UploadStatus(Interlocked.Increment(ref _uploads));
                        }
                        else
                        {
                            var n = Interlocked.Increment(ref _downloads);
                            status = DownloadStatus(n);
                            if (status == 200) body = DownloadBytes(n, long.Parse(request[1]["/down/".Length..], CultureInfo.InvariantCulture));
                        }
                        await stream.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 {status} X\r\nContent-Length: {body}\r\n\r\n"), _stop.Token);
                        for (var data = new byte[32_768]; body > 0; body -= Math.Min(body, data.Length))
                            await stream.WriteAsync(data.AsMemory(0, (int)Math.Min(body, data.Length)), _stop.Token);
                    }
                }
            }
            catch (Exception ex) when (ex is OperationCanceledException or IOException or ObjectDisposedException or SocketException) { }
        }

        public void Dispose() { _stop.Cancel(); _listener.Dispose(); }
    }

    private static readonly SpeedTestOptions Short = new()
    {
        LatencySamples = 6, DownloadMin = 4_000_000, DownloadMax = 4_000_000, PhaseLimit = TimeSpan.FromSeconds(3), MinPhase = TimeSpan.FromSeconds(30),
        Tick = TimeSpan.FromMilliseconds(50), Stall = TimeSpan.FromSeconds(4), FirstAnswer = TimeSpan.FromSeconds(15),
    };

    private static async Task<SpeedResult> RunAsync(Line line, SpeedTestOptions? options = null)
    {
        var (transfer, probe) = SpeedTestRunner.Clients(publicOnly: false);
        using (transfer)
        using (probe)
            return await new SpeedTestRunner(line, transfer, probe, options ?? Short).RunAsync(null, CancellationToken.None).WaitAsync(TimeSpan.FromSeconds(60));
    }

    [Fact]
    public async Task A_slow_upload_is_measured_at_its_rate()
    {
        // 50 kB/s = 0.4 Mbit/s. The requests fit into the send buffers, so only the server's answers tell the rate.
        using var line = new Line { UploadRate = 50_000 };
        var result = await RunAsync(line, Short with { PhaseLimit = TimeSpan.FromSeconds(6) });
        Assert.InRange(result.Upload, line.Taken.Mbps / 2, 0.5);
        Assert.True(result.Download > 0);
    }

    [Fact]
    public async Task A_very_slow_upload_gets_more_time_for_its_first_answer()
    {
        // Four uploads of 32 kB at 20 kB/s need about 6 s: longer than the phase, the stall limit and any written byte.
        using var line = new Line { UploadRate = 20_000 };
        var result = await RunAsync(line);
        Assert.InRange(result.Upload, line.Taken.Mbps / 8, 0.2);
    }

    [Fact]
    public async Task An_upload_that_is_never_confirmed_says_that_it_is_too_slow()
    {
        using var line = new Line { AnswerUploads = false };
        var error = await Assert.ThrowsAsync<SpeedTestException>(() => RunAsync(line, Short with { PhaseLimit = TimeSpan.FromSeconds(1), FirstAnswer = TimeSpan.FromSeconds(2) }));
        Assert.Equal(SpeedTestRunner.UploadTooSlow, error.Message);
    }

    [Fact]
    public async Task Every_stream_has_a_connection_of_its_own()
    {
        using var line = new Line { UploadRate = 2_000_000 };
        var result = await RunAsync(line);
        // One client per test, four parallel streams: four connections, reused for the upload.
        Assert.InRange(line.Transfers, 4, 8);
        Assert.Equal(["HTTP/1.1"], line.Versions);
        Assert.InRange(result.Upload, line.Taken.Mbps / 2, 32); // 16 Mbit/s
    }

    [Fact]
    public void The_clients_speak_http_1_1_and_ask_for_no_compression()
    {
        var (transfer, probe) = SpeedTestRunner.Clients();
        using (transfer)
        using (probe)
            foreach (var client in new[] { transfer, probe })
            {
                Assert.Equal(HttpVersion.Version11, client.DefaultRequestVersion);
                Assert.Equal(HttpVersionPolicy.RequestVersionExact, client.DefaultVersionPolicy);
                Assert.Equal("identity", client.DefaultRequestHeaders.AcceptEncoding.ToString());
            }
    }

    [Fact]
    public async Task Single_server_errors_and_short_bodies_do_not_end_the_test()
    {
        using var line = new Line
        {
            LatencyStatus = n => n is 1 or 4 ? 503 : 200,
            DownloadStatus = n => n == 2 ? 502 : 200,
            DownloadBytes = (n, asked) => n == 3 ? asked / 2 : asked,
            UploadStatus = n => n == 2 ? 503 : 200,
            UploadRate = 2_000_000,
        };
        var result = await RunAsync(line);
        Assert.True(result.Download > 0);
        Assert.True(result.Upload > 0);
    }

    [Theory]
    [InlineData(403, SpeedTestRunner.Blocked)]
    [InlineData(429, SpeedTestRunner.RateLimited)]
    [InlineData(503, SpeedTestRunner.Unreachable)]
    [InlineData(413, SpeedTestRunner.Refused)]
    public async Task A_server_that_answers_no_upload_with_success_gives_no_result(int status, string message)
    {
        using var line = new Line { UploadStatus = _ => status };
        Assert.Equal(message, (await Assert.ThrowsAsync<SpeedTestException>(() => RunAsync(line))).Message);
    }

    [Fact]
    public async Task A_server_that_only_sends_short_downloads_gives_no_result()
    {
        using var line = new Line { DownloadBytes = (_, _) => 100 };
        Assert.Equal(SpeedTestRunner.Refused, (await Assert.ThrowsAsync<SpeedTestException>(() => RunAsync(line))).Message);
    }

    [Fact]
    public async Task An_upload_is_never_larger_than_the_server_is_meant_to_take()
    {
        using var line = new Line { MaxUpload = 200_000 };
        await RunAsync(line, Short with { UploadMin = 3_000_000, UploadMax = 3_000_000 });
        Assert.InRange(line.LargestUpload, 32_000, 200_000);
        Assert.Equal(20 * 1_048_576, new LibreSpeedProvider().MaxUpload);
    }
}
