using System.Net.Http;

namespace EmberDeck.Services;

/// <summary>What the speed test needs to know about the PC's internet connection: whether Windows counts it as metered
/// (then the person confirms first) and its kind ("lan", "wlan", "mobile"; never the adapter's or network's name).</summary>
public interface IConnectionInfo
{
    (bool Metered, string? Kind) Current();
}

/// <summary>Windows' own view of the internet connection (NetworkInformation): metered when its cost is fixed or variable,
/// while roaming or over the data limit; the kind from the connection profile.</summary>
public sealed class WindowsConnectionInfo : IConnectionInfo
{
    public (bool Metered, string? Kind) Current()
    {
        try
        {
            var profile = global::Windows.Networking.Connectivity.NetworkInformation.GetInternetConnectionProfile();
            if (profile == null) return (false, null);
            var cost = profile.GetConnectionCost();
            var metered = cost.NetworkCostType is global::Windows.Networking.Connectivity.NetworkCostType.Fixed or global::Windows.Networking.Connectivity.NetworkCostType.Variable
                || cost.Roaming || cost.OverDataLimit;
            return (metered, profile.IsWlanConnectionProfile ? "wlan" : profile.IsWwanConnectionProfile ? "mobile" : "lan");
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Warn("speedtest-connection", ex);
            return (false, null);
        }
    }
}

/// <summary>One stored result of the speed test history (speedtest-history.json in the data folder).</summary>
public sealed record SpeedTestEntry(long At, double Download, double Upload, double Ping, double Jitter, double? LoadedPing, string? Connection, string Provider);

/// <summary>
/// The speed test of the network detail view: one test at a time, started by hand on the PC or from a phone or tablet with
/// the tier "Bedienen" (never on a schedule), cancelled by hand. Its state is the snapshot key "speedtest" (phase, progress,
/// live rate, result or error), pushed as it changes. A connection Windows counts as metered needs a confirmation first.
/// The last <see cref="MaxHistory"/> results are kept in speedtest-history.json (time, download, upload, ping, jitter, ping
/// under load, the connection's kind, the provider) – nothing else, no address and no adapter name.
/// </summary>
public sealed class SpeedTestService : IDisposable
{
    public const int MaxHistory = 50;
    public const string Busy = "Es läuft schon eine Messung.";
    public const string Failed = "Die Messung ist fehlgeschlagen.";

    private readonly ISpeedTestProvider _provider;
    private readonly IConnectionInfo _connection;
    private readonly Func<(HttpClient Transfer, HttpClient Probe)> _clients;
    private readonly string _historyPath;
    private readonly Func<DateTimeOffset> _now;
    private readonly SpeedTestOptions? _options;
    private readonly Lock _gate = new();
    private CancellationTokenSource? _running;
    private Task? _task;
    private JsonObject? _state;
    private long _version;

    public SpeedTestService(ISpeedTestProvider provider, IConnectionInfo connection, Func<(HttpClient Transfer, HttpClient Probe)> clients, string historyPath,
        Func<DateTimeOffset>? now = null, SpeedTestOptions? options = null)
    {
        _provider = provider; _connection = connection; _clients = clients; _historyPath = historyPath; _now = now ?? (() => DateTimeOffset.UtcNow); _options = options;
    }

    /// <summary>The state changed (a new phase, progress, the result): the host pushes <see cref="Snapshot"/>.</summary>
    public event Action? Changed;

    /// <summary>Counts every change (the regular update builds the key again only after one).</summary>
    public long Version => Interlocked.Read(ref _version);

    /// <summary>The state for the snapshot key "speedtest", or null before the first test of this run.</summary>
    public JsonObject? Snapshot() { lock (_gate) return (JsonObject?)_state?.DeepClone(); }

    public bool Running { get { lock (_gate) return _running != null; } }

    /// <summary>The running test's work (tests wait for it).</summary>
    internal Task? Current { get { lock (_gate) return _task; } }

    /// <summary>Starts a test. On a metered connection without <paramref name="confirmMetered"/> nothing starts and the
    /// answer says so ({ metered: true }); a second test while one runs is refused. <paramref name="source"/>: "pc" or
    /// "device" (shown in the state).</summary>
    public object Start(bool confirmMetered, string source, bool libreSpeed = false)
    {
        var (metered, kind) = _connection.Current();
        if (metered && !confirmMetered) return new { started = false, metered = true };
        ISpeedTestProvider provider = libreSpeed ? new LibreSpeedProvider() : _provider;
        CancellationTokenSource cancel;
        lock (_gate)
        {
            if (_running != null) throw new InvalidOperationException(Busy);
            _running = cancel = new CancellationTokenSource();
            _state = new JsonObject
            {
                ["running"] = true, ["phase"] = "latency", ["progress"] = 0, ["at"] = _now().ToUnixTimeMilliseconds(),
                ["source"] = source == "device" ? "device" : "pc", ["provider"] = provider.Name, ["connection"] = kind, ["metered"] = metered,
            };
            _task = Task.Run(() => RunAsync(provider, kind, cancel));
        }
        Signal();
        return new { started = true, metered };
    }

    /// <summary>Cancels the running test (nothing happens without one).</summary>
    public object Cancel()
    {
        lock (_gate) _running?.Cancel();
        return true;
    }

    private async Task RunAsync(ISpeedTestProvider provider, string? kind, CancellationTokenSource cancel)
    {
        var (transfer, probe) = _clients();
        try
        {
            var runner = new SpeedTestRunner(provider, transfer, probe, _options);
            var progress = new Progress(this);
            var result = await runner.RunAsync(progress, cancel.Token);
            var entry = new SpeedTestEntry(_now().ToUnixTimeMilliseconds(), result.Download, result.Upload, result.Ping, result.Jitter, result.LoadedPing, kind, provider.Name);
            try { Save(entry); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("speedtest-history", ex); }
            Finish(state =>
            {
                state["phase"] = "done"; state["progress"] = 1; state["mbps"] = null;
                state["download"] = result.Download; state["upload"] = result.Upload; state["ping"] = result.Ping; state["jitter"] = result.Jitter;
                state["loadedPing"] = result.LoadedPing;
            });
        }
        catch (OperationCanceledException) when (cancel.IsCancellationRequested)
        {
            Finish(state => { state["phase"] = "cancelled"; state["mbps"] = null; });
        }
        catch (SpeedTestException ex)
        {
            Log.Warn("speedtest", ex);
            Finish(state => { state["phase"] = "error"; state["error"] = ex.Message; state["mbps"] = null; });
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Log.Error("speedtest", ex);
            Finish(state => { state["phase"] = "error"; state["error"] = Failed; state["mbps"] = null; });
        }
        finally
        {
            transfer.Dispose(); probe.Dispose();
            cancel.Dispose();
        }
    }

    private void Finish(Action<JsonObject> change)
    {
        lock (_gate)
        {
            if (_state != null) { change(_state); _state["running"] = false; }
            _running = null;
        }
        Signal();
    }

    private void Report(SpeedProgress p)
    {
        lock (_gate)
        {
            if (_state == null || _running == null) return;
            _state["phase"] = p.Phase;
            _state["progress"] = Math.Round(Math.Clamp(p.Progress, 0, 1), 3);
            _state["mbps"] = p.Mbps;
            _state["ping"] = p.Ping is { } ping ? Math.Round(ping, 1) : null;
            _state["jitter"] = p.Jitter is { } jitter ? Math.Round(jitter, 1) : null;
            _state["download"] = p.Download is { } down ? Math.Round(down, 2) : null;
        }
        Signal();
    }

    private void Signal()
    {
        Interlocked.Increment(ref _version);
        Changed?.Invoke();
    }

    /// <summary>Progress straight from the runner's threads (no synchronisation context, unlike Progress&lt;T&gt;).</summary>
    private sealed class Progress(SpeedTestService owner) : IProgress<SpeedProgress>
    {
        public void Report(SpeedProgress value) => owner.Report(value);
    }

    /* ---------------- history ---------------- */

    /// <summary>"speedtest.history": the provider and the stored results, newest first.</summary>
    public object History()
    {
        List<SpeedTestEntry> results;
        lock (_gate) results = Read(_historyPath);
        return new { provider = _provider.Name, results = results.OrderByDescending(r => r.At).ToArray() };
    }

    private void Save(SpeedTestEntry entry)
    {
        lock (_gate)
        {
            var list = Read(_historyPath);
            list.Add(entry);
            Write(_historyPath, list);
        }
    }

    /// <summary>The stored results (oldest first); a missing or damaged file is an empty history (AtomicFile moves a
    /// damaged one aside), an entry with a wrong field is left out.</summary>
    internal static List<SpeedTestEntry> Read(string path)
    {
        var list = new List<SpeedTestEntry>();
        if (AtomicFile.TryReadJson(path, "speedtest-history") is not { } root || root["results"] is not JsonArray results) return list;
        foreach (var item in results.OfType<JsonObject>())
        {
            try
            {
                var at = item["at"]!.GetValue<long>();
                double Number(string key) => item[key]!.GetValue<double>();
                double? Optional(string key) => item[key] is JsonValue v && v.TryGetValue<double>(out var d) ? d : null;
                var connection = item["connection"] is JsonValue c && c.TryGetValue<string>(out var kind) && kind is "lan" or "wlan" or "mobile" ? kind : null;
                var provider = item["provider"] is JsonValue p && p.TryGetValue<string>(out var name) && name.Length is > 0 and <= 40 ? name : "Cloudflare";
                var entry = new SpeedTestEntry(at, Number("download"), Number("upload"), Number("ping"), Number("jitter"), Optional("loadedPing"), connection, provider);
                if (double.IsFinite(entry.Download) && double.IsFinite(entry.Upload) && double.IsFinite(entry.Ping) && double.IsFinite(entry.Jitter)) list.Add(entry);
            }
            catch (Exception ex) when (ex is NullReferenceException or InvalidOperationException or FormatException) { /* a broken entry: left out */ }
        }
        return list.OrderBy(r => r.At).TakeLast(MaxHistory).ToList();
    }

    /// <summary>Writes the newest <see cref="MaxHistory"/> results (whole or not at all, AtomicFile).</summary>
    internal static void Write(string path, IEnumerable<SpeedTestEntry> results)
    {
        var kept = results.OrderBy(r => r.At).TakeLast(MaxHistory).ToArray();
        var root = new JsonObject { ["version"] = 1, ["results"] = JsonSerializer.SerializeToNode(kept, JsonOptions.Default) };
        AtomicFile.WriteAllText(path, root.ToJsonString(JsonOptions.Pretty));
    }

    public void Dispose()
    {
        Task? task;
        lock (_gate) { _running?.Cancel(); task = _task; }
        // Closing: the test ends with the cancel; whatever it threw on its way out is already logged by RunAsync.
        try { task?.Wait(TimeSpan.FromSeconds(2)); } catch (AggregateException) { /* logged by RunAsync */ }
    }
}
