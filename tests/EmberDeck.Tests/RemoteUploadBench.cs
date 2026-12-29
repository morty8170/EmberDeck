using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>No test of its own: the real server for the phone page's own sending client in a real browser. The spec
/// src/ui/e2e/send-server.spec.ts starts it with EMBERDECK_SEND_BENCH set to a port, tells it over the next port what is to
/// happen (a cut, the right taken away, a full drive, a restart) and asks what lies in the folder. 127.0.0.1 and a folder of its
/// own only. It ends with the spec's connection; without the variable it does nothing.</summary>
public sealed class RemoteUploadBench
{
    private const string Device = "dev-BBBBBBBBBBBBBBBBBBBB";
    private readonly DemandService _demand = new();
    private readonly NetworkService _network = new();
    private readonly SemaphoreSlim _ui = new(1, 1);
    private string _root = "", _target = "";
    private bool _allowed = true;
    /// <summary>The server's limit of commands a second, so many times as high (1: as it is).</summary>
    private double _refill = 1;
    private long _free = 100L << 30;
    private RemoteUploads? _uploads;
    private RemoteServer? _server;

    [Fact]
    public async Task Serves_the_page_until_the_spec_has_finished()
    {
        if (!int.TryParse(Environment.GetEnvironmentVariable("EMBERDECK_SEND_BENCH"), out var port)) return;
        _root = Directory.CreateTempSubdirectory("emberdeck-send-bench-").FullName;
        _target = Path.Combine(_root, "EmberDeck");
        using var spectrum = new AudioSpectrum(() => "speakers", () => throw new InvalidOperationException("no capture in tests"));
        using var limit = new CancellationTokenSource(TimeSpan.FromMinutes(20));
        using var control = new TcpListener(IPAddress.Loopback, port + 1);
        try
        {
            await StartAsync(port, spectrum);
            control.Start();
            using var client = await control.AcceptTcpClientAsync(limit.Token);
            using var reader = new StreamReader(client.GetStream(), Encoding.UTF8);
            await using var writer = new StreamWriter(client.GetStream(), new UTF8Encoding(false)) { AutoFlush = true };
            while (await reader.ReadLineAsync(limit.Token) is { } line)
            {
                var words = line.Split(' ', 2);
                await writer.WriteLineAsync((await RunAsync(words[0], words.ElementAtOrDefault(1) ?? "", port, spectrum)).ToJsonString());
            }
        }
        catch (IOException) { /* the spec is gone */ }
        finally
        {
            if (_server != null) await _server.DisposeAsync();
            _uploads?.Dispose();
            TestFolder.Delete(_root);
        }
    }

    private async Task<JsonObject> RunAsync(string what, string value, int port, AudioSpectrum spectrum)
    {
        switch (what)
        {
            // The network goes for so many milliseconds: every session ends, the uploads stay.
            case "cut":
                await _server!.StopAsync("stopped");
                await Task.Delay(int.Parse(value));
                await ListenAsync(port);
                break;
            // EmberDeck is started anew: it knows no upload any more.
            case "restart":
                await _server!.DisposeAsync();
                _uploads!.Dispose();
                await StartAsync(port, spectrum);
                break;
            case "right": _allowed = value == "on"; await _uploads!.CheckRightsAsync(); break;
            case "free": _free = long.Parse(value); break;
            case "refill": _server!.RateRefill = _refill = double.Parse(value, System.Globalization.CultureInfo.InvariantCulture); break;
            case "clear": foreach (var file in Directory.EnumerateFiles(_target)) File.Delete(file); break;
            case "running":
                return new() { ["running"] = new JsonArray([.. _uploads!.Running().Select(u => (JsonNode?)new JsonObject { ["name"] = u.Name, ["size"] = u.Size, ["received"] = u.Received })]) };
            case "files":
                var files = new JsonArray();
                string[] there = Directory.Exists(_target) ? Directory.GetFiles(_target) : [];
                foreach (var file in there.Order(StringComparer.Ordinal))
                {
                    // An unfinished one is held by the server alone: its name says enough.
                    string? sum = null;
                    try { await using var stream = File.OpenRead(file); sum = RemoteCrypto.B64Url(await SHA256.HashDataAsync(stream)); }
                    catch (IOException) { /* still being written */ }
                    files.Add(new JsonObject { ["name"] = Path.GetFileName(file), ["sha256"] = sum });
                }
                return new() { ["files"] = files };
            default: throw new InvalidOperationException(what);
        }
        return [];
    }

    private async Task StartAsync(int port, AudioSpectrum spectrum)
    {
        var devices = new RemoteDeviceStore(Path.Combine(_root, RemoteDeviceStore.FileName));
        if (devices.Find(Device) == null)
            devices.Add(new RemoteDevice(Device, "Bench", "phone", RemoteTier.Control, RemoteScopes.None, false, null, null, SHA256.HashData("send bench"u8.ToArray()), DateTimeOffset.UtcNow, DateTimeOffset.UtcNow));
        var hub = new RemoteHub(_demand, spectrum, _network, new HaInterest(), () => null, action => _ = Ui(() => { action(); return Task.CompletedTask; }));
        _uploads = new RemoteUploads(new RemoteUploadFolder(Path.Combine(_root, RemoteUploadFolder.FileName), () => _target, () => new([], [])), devices.Find) { Right = _ => _allowed, Free = _ => _free, Write = (_, _) => { } };

        // The page itself comes from the spec; the server only has to have one.
        var wwwroot = Directory.CreateDirectory(Path.Combine(_root, "wwwroot")).FullName;
        await File.WriteAllTextAsync(Path.Combine(wwwroot, "remote.html"), "<!doctype html><html><head></head><body></body></html>");
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names) host.Add(name, _ => true);
        var commands = RemoteCommandTable.Build(host, () => null, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = caller => ((RemoteSession)caller).ImageBase, Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
        });
        _server = new RemoteServer(hub, commands, devices, Ui, RemoteStatic.Load(wwwroot), new RemotePictures(new RemotePictures.Sources())) { Uploads = _uploads, LanBindable = address => address.Equals(IPAddress.Loopback), RateRefill = _refill };
        await ListenAsync(port);
    }

    private async Task ListenAsync(int port) => Assert.Equal(RemoteStartResult.Ok, await _server!.StartAsync(new RemoteBinding(IPAddress.Loopback, port, false)));

    private async Task Ui(Func<Task> step)
    {
        await _ui.WaitAsync();
        try { await step(); }
        finally { _ui.Release(); }
    }
}
