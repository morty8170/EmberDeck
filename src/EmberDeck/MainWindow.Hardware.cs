using System.Net.Http;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck;

// The hardware detail views (0.34): about an hour of history (appended with every sensor reading of the regular update),
// the top programs while a detail view is open (demand "processes") and the speed test of the network detail view.
public partial class MainWindow
{
    private readonly SensorHistory _history = new();
    private readonly ProcessSampler _processes = new();
    private SpeedTestService? _speedTest;
    private Task<ProcessTop?>? _processRead;
    private bool _processesActive;
    /// <summary>Host text (German; English in en-host.ts).</summary>
    internal const string ProcessListUnreadable = "Die Programmliste ist gerade nicht lesbar.";

    /// <summary>Wires the speed test (constructor): its state goes out as the patch "speedtest", at most four times a
    /// second while a test runs.</summary>
    private void InitHardwareDetails()
    {
        var speedTest = _speedTest = new SpeedTestService(new CloudflareSpeedProvider(), new WindowsConnectionInfo(), SpeedTestClients, AppPaths.FilePath("speedtest-history.json"));
        var push = new Coalescer(TimeSpan.FromMilliseconds(250), () => Dispatcher.BeginInvoke(() =>
        {
            if (!_closed && speedTest.Snapshot() is { } state) Patch(new JsonObject { ["speedtest"] = state });
        }));
        speedTest.Changed += push.Signal;
    }

    /// <summary>Two clients of their own per test (public addresses only, no redirects, no cookies, no compression): one
    /// for the transfers, one for the latency samples, so a sample never waits behind a download.</summary>
    private static (HttpClient Transfer, HttpClient Probe) SpeedTestClients() =>
        (SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(60), redirects: false, cookies: false, decompress: false),
         SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(15), redirects: false, cookies: false, decompress: false));

    /// <summary>A new sensor reading of the regular update joins the history (the only thing the detail views add to it).</summary>
    private void RecordHistory(SensorReading[] read) =>
        Try("history", () => _history.Append(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), HistoryMetrics.From(read, _hardware.NetworkRates, _network.PingInternet)));

    /// <summary>The regular update's part of the detail views: the top programs only while one is open, and the speed
    /// test's state once a test ran (built again only after a change).</summary>
    private async Task CollectHardwareDetailsAsync(JsonObject state, Action<string, string, long, bool, Func<JsonNode?>> part)
    {
        if (_demand.Active("processes"))
        {
            _processesActive = true;
            var top = await BoundedAsync("processes", _processRead is { IsCompleted: false } ? _processRead : _processRead = Task.Run<ProcessTop?>(_processes.Sample), null);
            if (top != null) state["processes"] = JsonOptions.Node(top);
            else if (Stale("processes")) state["processes"] = JsonOptions.Node(new ProcessTop(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), [], [], [], false, null, ProcessListUnreadable));
            else if (_publisher.Snapshot["processes"] is JsonNode last) state["processes"] = last.DeepClone();
        }
        else if (_processesActive)
        {
            // The last detail view closed: the counters close and nothing of the last reading is kept.
            _processesActive = false;
            _ = Task.Run(_processes.Reset);
        }
        if (_speedTest is { } speedTest && speedTest.Snapshot() is { } speed)
            part("speedtest", "speedtest", speedTest.Version, false, () => speed);
    }

    /// <summary>"hardware.history": one group's series of the last hour ("cpu", "gpu", "ram", "net").</summary>
    private object HardwareHistory(JsonNode args)
    {
        var group = Arg.Str(args, "group");
        if (!SensorHistory.Groups.Contains(group)) throw Arg.Invalid("group");
        return _history.Query(group, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), Arg.Int(args, "points", SensorHistory.MaxPoints));
    }

    /// <summary>"speedtest.start": on the PC itself, or from a phone or tablet (its command table passes "device").</summary>
    private object StartSpeedTest(JsonNode args) =>
        _speedTest!.Start(Arg.Flag(args, "confirmMetered"), Arg.OptStr(args, "source") == "device" ? "device" : "pc");

    /// <summary>Closing: a running test stops, the counters close.</summary>
    private void DisposeHardwareDetails()
    {
        _speedTest?.Dispose();
        _processes.Dispose();
    }
}
