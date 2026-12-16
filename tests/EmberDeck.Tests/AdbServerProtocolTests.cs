using System.Net;
using System.Net.Sockets;
using System.Text;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>A stand-in for the adb server on 127.0.0.1 (a free port, never the real 5037): it reads each request (four hex
/// digits of length, then the text), records it and answers with <see cref="Answer"/> – the bytes the server and the
/// device would send for the request, by request text; null closes the connection.</summary>
internal sealed class FakeAdbServer : IDisposable
{
    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly CancellationTokenSource _stop = new();
    private readonly List<string> _requests = [];
    public Func<string, string?> Answer = _ => "OKAY";

    public FakeAdbServer()
    {
        _listener.Start();
        _ = Task.Run(AcceptAsync);
    }

    public int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;
    public List<string> Requests() { lock (_requests) return [.. _requests]; }

    private async Task AcceptAsync()
    {
        while (!_stop.IsCancellationRequested)
        {
            TcpClient client;
            try { client = await _listener.AcceptTcpClientAsync(_stop.Token); }
            catch (Exception) { return; }
            _ = Task.Run(() => ServeAsync(client));
        }
    }

    private async Task ServeAsync(TcpClient client)
    {
        using var _ = client;
        var stream = client.GetStream();
        try
        {
            while (true)
            {
                var head = new byte[4];
                await stream.ReadExactlyAsync(head, _stop.Token);
                var body = new byte[Convert.ToInt32(Encoding.ASCII.GetString(head), 16)];
                await stream.ReadExactlyAsync(body, _stop.Token);
                var request = Encoding.ASCII.GetString(body);
                lock (_requests) _requests.Add(request);
                if (Answer(request) is not { } answer) return;
                await stream.WriteAsync(Encoding.ASCII.GetBytes(answer), _stop.Token);
                // The device closes its service after its answer.
                if (!request.StartsWith("host:", StringComparison.Ordinal)) return;
            }
        }
        catch (Exception) { /* the client went away */ }
    }

    public void Dispose()
    {
        _stop.Cancel();
        _listener.Stop();
    }

    /// <summary>An adb "FAIL" with its message.</summary>
    public static string Fail(string message) => "FAIL" + message.Length.ToString("x4", System.Globalization.CultureInfo.InvariantCulture) + message;
}

/// <summary>The loopback rule through the adb server's protocol (H-I1, ruling R44): exactly the two requests adb's own
/// client would send for "adb -s &lt;serial&gt; reverse …", the device's answer as adb's exit code and message, and only
/// the exact call shape is taken.</summary>
public sealed class AdbServerProtocolTests
{
    private const int Port = 47823;

    [Fact]
    public async Task The_rule_goes_to_the_device_as_the_loopback_spec_and_its_okay_is_exit_code_0()
    {
        using var server = new FakeAdbServer();
        // A newer adbd answers OKAY and the port as a length-prefixed text (measured on the Android 15 emulator).
        server.Answer = request => request.StartsWith("host:", StringComparison.Ordinal) ? "OKAY" : "OKAYOKAY000547823";
        var run = await AdbServerProtocol.ReverseLoopbackAsync("TEST0001", Port, server.Port, CancellationToken.None);
        Assert.Equal(new AdbRun(0, "47823\n", ""), run);
        Assert.Equal(["host:transport:TEST0001", $"reverse:forward:tcp:localhost:{Port};tcp:{Port}"], server.Requests());

        // An older adbd answers OKAY alone.
        server.Answer = request => request.StartsWith("host:", StringComparison.Ordinal) ? "OKAY" : "OKAYOKAY";
        Assert.Equal(new AdbRun(0, "", ""), await AdbServerProtocol.ReverseLoopbackAsync("TEST0001", Port, server.Port, CancellationToken.None));
    }

    [Fact]
    public async Task A_refusal_of_the_device_comes_back_as_adbs_error_text()
    {
        using var server = new FakeAdbServer();
        server.Answer = request => request.StartsWith("host:", StringComparison.Ordinal) ? "OKAY"
            : "OKAY" + FakeAdbServer.Fail("cannot bind listener: listening on specified hostname currently unsupported");
        var run = await AdbServerProtocol.ReverseLoopbackAsync("TEST0001", Port, server.Port, CancellationToken.None);
        Assert.Equal(1, run.ExitCode);
        Assert.Equal("", run.Output);
        Assert.Equal("error: cannot bind listener: listening on specified hostname currently unsupported\n", run.Error);

        server.Answer = request => request.StartsWith("host:", StringComparison.Ordinal) ? "OKAY" : "OKAY" + FakeAdbServer.Fail("cannot bind listener: Address already in use");
        Assert.Contains("Address already in use", (await AdbServerProtocol.ReverseLoopbackAsync("TEST0001", Port, server.Port, CancellationToken.None)).Error);
    }

    [Fact]
    public async Task An_unknown_device_is_refused_by_the_server_before_any_service()
    {
        using var server = new FakeAdbServer();
        server.Answer = request => request.StartsWith("host:", StringComparison.Ordinal) ? FakeAdbServer.Fail("device 'TEST0009' not found") : "OKAYOKAY";
        var run = await AdbServerProtocol.ReverseLoopbackAsync("TEST0009", Port, server.Port, CancellationToken.None);
        // The server's refusal says nothing about the phone (review FX3 I-2): exit code 2, never the device's 1.
        Assert.Equal(new AdbRun(AdbServerProtocol.ServerFailed, "", "error: adb server: device 'TEST0009' not found\n"), run);
        Assert.Equal(["host:transport:TEST0009"], server.Requests());
    }

    [Fact]
    public async Task No_server_or_an_answer_out_of_protocol_is_a_plain_failure()
    {
        // Nothing listens on the port (a listener started and stopped again frees it).
        var free = new TcpListener(IPAddress.Loopback, 0);
        free.Start();
        var port = ((IPEndPoint)free.LocalEndpoint).Port;
        free.Stop();
        var none = await AdbServerProtocol.ReverseLoopbackAsync("TEST0001", Port, port, CancellationToken.None);
        Assert.Equal(AdbServerProtocol.ServerFailed, none.ExitCode);
        Assert.StartsWith("error: adb server not reachable", none.Error, StringComparison.Ordinal);

        using var server = new FakeAdbServer();
        foreach (var answer in new[] { "HTTP/1.1 200 OK\r\n\r\n", "OKAYOK", "OKAYFAIL", "OKAYFAILzzzz" })
        {
            server.Answer = request => request.StartsWith("host:", StringComparison.Ordinal) ? "OKAY" : answer;
            var odd = await AdbServerProtocol.ReverseLoopbackAsync("TEST0001", Port, server.Port, CancellationToken.None);
            Assert.Equal(AdbServerProtocol.ServerFailed, odd.ExitCode);
            Assert.StartsWith("error: adb server not reachable", odd.Error, StringComparison.Ordinal);
        }
        // The connection closed before the device answered.
        server.Answer = request => request.StartsWith("host:", StringComparison.Ordinal) ? "OKAY" : null;
        Assert.Equal(AdbServerProtocol.ServerFailed, (await AdbServerProtocol.ReverseLoopbackAsync("TEST0001", Port, server.Port, CancellationToken.None)).ExitCode);
        // The server closes the service before the device answered (adbd restarting): "FAIL closed" is the server's.
        server.Answer = request => request.StartsWith("host:", StringComparison.Ordinal) ? "OKAY" : FakeAdbServer.Fail("closed");
        Assert.Equal(new AdbRun(AdbServerProtocol.ServerFailed, "", "error: adb server: closed\n"), await AdbServerProtocol.ReverseLoopbackAsync("TEST0001", Port, server.Port, CancellationToken.None));
        // After the device's OKAY the rule stands: a cut-off rest (the optional port) is still success.
        server.Answer = request => request.StartsWith("host:", StringComparison.Ordinal) ? "OKAY" : "OKAYOKAY00";
        Assert.Equal(new AdbRun(0, "", ""), await AdbServerProtocol.ReverseLoopbackAsync("TEST0001", Port, server.Port, CancellationToken.None));
    }

    [Fact]
    public async Task A_server_that_stays_silent_is_ended_by_the_time_limit()
    {
        // Review FX3 M-4: the bridge's runner cancels after its call limit (TimeoutException there); nothing waits for ever.
        using var server = new FakeAdbServer();
        server.Answer = _ => "";
        using var limit = new CancellationTokenSource(TimeSpan.FromMilliseconds(300));
        var watch = System.Diagnostics.Stopwatch.StartNew();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => AdbServerProtocol.ReverseLoopbackAsync("TEST0001", Port, server.Port, limit.Token));
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(5));
    }

    [Fact]
    public void Only_the_exact_loopback_call_goes_to_the_protocol()
    {
        Assert.True(AdbServerProtocol.TryLoopbackReverse(AdbBridge.LoopbackRule("TEST0001", Port), out var serial, out var port));
        Assert.Equal(("TEST0001", Port), (serial, port));
        Assert.Equal(["-s", "TEST0001", "reverse", "tcp:localhost:47823", "tcp:47823"], AdbBridge.LoopbackRule("TEST0001", Port));
        foreach (var args in new[]
        {
            new[] { "-s", "TEST0001", "reverse", "tcp:47823", "tcp:47823" },
            new[] { "-s", "TEST0001", "reverse", "tcp:localhost:47823", "tcp:47824" },
            new[] { "-s", "TEST0001", "reverse", "tcp:localhost:47823", "tcp:47823", "x" },
            new[] { "-s", "TEST0001", "forward", "tcp:localhost:47823", "tcp:47823" },
            new[] { "-s", "-a", "reverse", "tcp:localhost:47823", "tcp:47823" },
            new[] { "-s", "TEST;0001", "reverse", "tcp:localhost:47823", "tcp:47823" },
            new[] { "-s", "TEST0001", "reverse", "tcp:localhost:80", "tcp:80" },
            new[] { "-s", "TEST0001", "reverse", "tcp:127.0.0.1:47823", "tcp:47823" },
            new[] { "-s", "TEST0001", "reverse", "tcp:localhost:47823\n", "tcp:47823" },
            new[] { "-s", "TEST0001", "reverse", "tcp:localhost:047823", "tcp:47823" },
            new[] { "reverse", "tcp:localhost:47823", "tcp:47823" },
        })
            Assert.False(AdbServerProtocol.TryLoopbackReverse(args, out _, out _), string.Join(' ', args));
    }
}
