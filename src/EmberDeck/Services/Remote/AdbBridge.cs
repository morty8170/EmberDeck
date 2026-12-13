using System.ComponentModel;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

/// <summary>What one adb call left: its exit code and what it wrote. Never logged (serial numbers, models).</summary>
public sealed record AdbRun(int ExitCode, string Output, string Error);

/// <summary>A device as "adb devices -l" lists it: its serial (ip:port for a wirelessly paired one) and "device",
/// "unauthorized" (the phone has not allowed this PC yet) or "offline".</summary>
public sealed record UsbDevice(string Serial, string State);

/// <summary>The adb side of the USB mode as the status shows it (commands.ts: RemoteUsbStatus). <paramref name="Adb"/>:
/// "ok", "missing", "hashChanged" (the chosen folder's files changed: choose it again), "versionMismatch" (another adb
/// of another version runs its server), "failed" (adb did not start or answer) or "unknown" (not looked for yet);
/// <paramref name="Source"/>: "chosen", "path", "androidSdk" or null; <paramref name="Reverse"/>: at least one device
/// reaches the server.</summary>
public sealed record UsbStatus(string Adb, string? Source, IReadOnlyList<UsbDevice> Devices, bool Reverse)
{
    public static UsbStatus Unknown { get; } = new("unknown", null, [], false);

    public bool Same(UsbStatus other) =>
        Adb == other.Adb && Source == other.Source && Reverse == other.Reverse && Devices.SequenceEqual(other.Devices);
}

/// <summary>The adb side of the USB mode as RemoteController uses it (AdbBridge; tests use a fake).</summary>
public interface IUsbBridge
{
    UsbStatus Status { get; }
    /// <summary>The device watch runs.</summary>
    bool Running { get; }
    /// <summary>Looks for adb without starting it (the status while the USB mode is off).</summary>
    void Check();
    /// <summary>Starts the device watch.</summary>
    void Start();
    /// <summary>Ends the watch, removes EmberDeck's own rule from the devices that got it and ends the adb server when
    /// EmberDeck started it.</summary>
    Task StopAsync();
    /// <summary>The status changed (any thread).</summary>
    event Action? Changed;
}

/// <summary>
/// Android over USB (E6, E15, SR-24): every <see cref="Interval"/> "adb devices -l"; each new device in state "device"
/// gets "adb reverse tcp:&lt;port&gt; tcp:&lt;port&gt;", so the phone's browser reaches the server's 127.0.0.1 listener as
/// http://localhost:&lt;port&gt;. A device that leaves (cable out, restart) loses its rule with it and gets it again when
/// it is back; a device paired by "Wireless debugging" (serial ip:port) is treated the same (not advertised).
/// "unauthorized" and "offline" are only reported – nothing is retried for them. A rule that failed is tried again after
/// <see cref="RetryAfter"/>. Every call goes through <see cref="AdbLocator.Start"/> (full path, held and re-checked
/// handles, scrubbed environment, never -a); serials are passed only when they cannot read as an option.
/// <para>A server version conflict ("adb server version (…) doesn't match this client") is a state of its own: the
/// server this call started is ended again at once and nothing runs until the USB mode starts again (two adb versions
/// would otherwise end each other's server in a loop). The stop removes only EmberDeck's own rule, only from the devices
/// that got it, and ends the adb server only when an adb call of EmberDeck started it. Logs hold types only.</para>
/// </summary>
public sealed partial class AdbBridge : IUsbBridge
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(3);
    /// <summary>A rule that failed (the device was busy, adb hiccupped) is tried again after this time, not every round.</summary>
    public static readonly TimeSpan RetryAfter = TimeSpan.FromSeconds(30);
    /// <summary>One adb call at most (starting its server takes a few seconds); then it is ended.</summary>
    internal static readonly TimeSpan CallTimeout = TimeSpan.FromSeconds(15);
    /// <summary>Devices listed at most.</summary>
    internal const int MaxDevices = 16;
    private const string Area = "remote-usb";

    private readonly AdbLocator _locator;
    private readonly AdbChoice? _choice;
    private readonly int _port;
    private readonly Func<AdbTool, IReadOnlyList<string>, CancellationToken, Task<AdbRun>> _run;
    private readonly Func<DateTimeOffset> _now;
    // One round or stop at a time; the fields below are used only inside it.
    private readonly SemaphoreSlim _turn = new(1, 1);
    private readonly HashSet<string> _reversed = new(StringComparer.Ordinal);
    private readonly Dictionary<string, DateTimeOffset> _failed = new(StringComparer.Ordinal);
    private readonly object _gate = new();
    private CancellationTokenSource? _loop;
    private Task? _loopTask;
    private AdbTool? _tool;
    private bool _ownServer, _mismatch;
    private DateTimeOffset _nextTry;
    private volatile UsbStatus _status = UsbStatus.Unknown;

    /// <param name="locator">Finds and starts adb.</param>
    /// <param name="choice">The folder the person chose (remote.json), or null: PATH, then the Android SDK.</param>
    /// <param name="port">The server's port: the same on the phone (localhost) and on the PC (127.0.0.1).</param>
    /// <param name="run">Runs one adb call (tests: a fake); default: <see cref="AdbLocator.Start"/> with a time limit.</param>
    /// <param name="now">The clock (tests).</param>
    public AdbBridge(AdbLocator locator, AdbChoice? choice, int port, Func<AdbTool, IReadOnlyList<string>, CancellationToken, Task<AdbRun>>? run = null,
        Func<DateTimeOffset>? now = null)
    {
        _locator = locator ?? throw new ArgumentNullException(nameof(locator));
        if (!RemoteConfig.ValidPort(port)) throw new ArgumentException("Invalid port.", nameof(port));
        _choice = choice;
        _port = port;
        _run = run ?? ProcessRunner(locator, choice);
        _now = now ?? (() => DateTimeOffset.UtcNow);
    }

    public UsbStatus Status => _status;

    public event Action? Changed;

    public bool Running { get { lock (_gate) return _loop != null; } }

    /// <summary>Looks for adb (no process): "ok", "missing" or "hashChanged", without devices.</summary>
    public void Check()
    {
        var lookup = _locator.Find(_choice);
        Set(new UsbStatus(Verdict(lookup), lookup.Tool is { } tool ? SourceText(tool.Source) : null, [], false));
    }

    /// <summary>Starts the device watch (a version conflict or a failure from before is looked at again).</summary>
    public void Start()
    {
        lock (_gate)
        {
            if (_loop != null) return;
            _mismatch = false;
            _nextTry = default;
            _loop = new CancellationTokenSource();
            var token = _loop.Token;
            _loopTask = Task.Run(() => LoopAsync(token));
        }
    }

    private async Task LoopAsync(CancellationToken stop)
    {
        while (!stop.IsCancellationRequested)
        {
            try { await PollAsync(stop).ConfigureAwait(false); }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Info(Area, "round: " + ex.GetType().Name); }
            try { await Task.Delay(Interval, stop).ConfigureAwait(false); }
            catch (OperationCanceledException) { return; }
        }
    }

    /// <summary>One round: the device list, then the rule for each device that is new in state "device".</summary>
    public async Task PollAsync(CancellationToken cancel = default)
    {
        await _turn.WaitAsync(cancel).ConfigureAwait(false);
        try
        {
            // A version conflict waits for the person (the USB mode off and on, or another adb folder).
            if (_mismatch || _now() < _nextTry) return;
            if (_tool == null)
            {
                var lookup = _locator.Find(_choice);
                // A chosen folder that changed is never replaced by another adb behind the person's back.
                if (lookup.Tool == null || lookup.HashChanged)
                {
                    Forget(new UsbStatus(Verdict(lookup), null, [], false));
                    return;
                }
                _tool = lookup.Tool;
            }
            var tool = _tool;
            var source = SourceText(tool.Source);
            var listed = await CallAsync(tool, ["devices", "-l"], cancel).ConfigureAwait(false);
            if (listed == null) return;
            var said = listed.Output + "\n" + listed.Error;
            var started = said.Contains("daemon started successfully", StringComparison.OrdinalIgnoreCase);
            if (MismatchPattern().IsMatch(said))
            {
                _mismatch = true;
                Log.Info(Area, "adb server version conflict");
                // The server this call started would only be ended again by the other adb (and so on): ended now.
                if (started) await CallAsync(tool, ["kill-server"], CancellationToken.None).ConfigureAwait(false);
                Forget(new UsbStatus("versionMismatch", source, [], false));
                return;
            }
            if (listed is not { ExitCode: 0 } run)
            {
                Log.Info(Area, "devices: exit " + listed.ExitCode.ToString(System.Globalization.CultureInfo.InvariantCulture));
                _nextTry = _now() + RetryAfter;
                Forget(new UsbStatus("failed", source, [], false));
                return;
            }
            if (started)
            {
                // A new adb server knows no rules (EmberDeck's look started it, or another tool restarted it).
                _ownServer = true;
                _reversed.Clear();
            }
            var devices = ParseDevices(run.Output);
            var ready = devices.Where(d => d.State == "device").Select(d => d.Serial).ToHashSet(StringComparer.Ordinal);
            _reversed.RemoveWhere(serial => !ready.Contains(serial));
            foreach (var serial in _failed.Keys.Where(serial => !ready.Contains(serial)).ToList()) _failed.Remove(serial);
            foreach (var serial in ready.Where(s => !_reversed.Contains(s)).ToList())
            {
                if (_failed.TryGetValue(serial, out var failedAt) && _now() - failedAt < RetryAfter) continue;
                var reversed = await CallAsync(tool, ["-s", serial, "reverse", Tcp(_port), Tcp(_port)], cancel).ConfigureAwait(false);
                if (_tool == null) return; // adb changed meanwhile
                if (reversed is { ExitCode: 0 })
                {
                    _reversed.Add(serial);
                    _failed.Remove(serial);
                }
                else
                {
                    _failed[serial] = _now();
                    Log.Info(Area, "reverse failed: " + (reversed?.ExitCode.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "no answer"));
                }
            }
            Set(new UsbStatus("ok", source, devices, _reversed.Count > 0));
        }
        finally { _turn.Release(); }
    }

    public async Task StopAsync()
    {
        CancellationTokenSource? loop;
        Task? task;
        lock (_gate)
        {
            (loop, task) = (_loop, _loopTask);
            (_loop, _loopTask) = (null, null);
        }
        if (loop != null)
        {
            loop.Cancel();
            try { if (task != null) await task.ConfigureAwait(false); }
            catch (OperationCanceledException) { /* ended */ }
            loop.Dispose();
        }
        await _turn.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_tool is { } tool)
            {
                foreach (var serial in _reversed.Order(StringComparer.Ordinal).ToList())
                    await CallAsync(tool, ["-s", serial, "reverse", "--remove", Tcp(_port)], CancellationToken.None).ConfigureAwait(false);
                if (_ownServer && _tool != null) await CallAsync(_tool, ["kill-server"], CancellationToken.None).ConfigureAwait(false);
            }
            _ownServer = false;
            _reversed.Clear();
            _failed.Clear();
            var status = _status;
            Set(status with { Devices = [], Reverse = false });
        }
        finally { _turn.Release(); }
    }

    /* ---------------- helpers ---------------- */

    private static string Tcp(int port) => "tcp:" + port.ToString(System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>One adb call; null when it could not run. A chosen adb that changed (AdbLocator.Start refuses it) is
    /// "hashChanged" from then on; a program that would not start is looked up again next round.</summary>
    private async Task<AdbRun?> CallAsync(AdbTool tool, IReadOnlyList<string> args, CancellationToken cancel)
    {
        try { return await _run(tool, args, cancel).ConfigureAwait(false); }
        catch (OperationCanceledException) when (cancel.IsCancellationRequested) { throw; }
        catch (InvalidOperationException)
        {
            Log.Info(Area, "adb changed");
            _tool = null;
            Forget(new UsbStatus("hashChanged", null, [], false));
            return null;
        }
        catch (Exception ex) when (ex is Win32Exception or IOException or InvalidDataException or TimeoutException or OperationCanceledException or UnauthorizedAccessException)
        {
            Log.Info(Area, "adb: " + ex.GetType().Name);
            _tool = null;
            _nextTry = _now() + RetryAfter;
            Forget(new UsbStatus("failed", SourceText(tool.Source), [], false));
            return null;
        }
    }

    /// <summary>A status without devices: no rule is known to hold any more.</summary>
    private void Forget(UsbStatus status)
    {
        _reversed.Clear();
        _failed.Clear();
        Set(status);
    }

    private void Set(UsbStatus status)
    {
        var before = _status;
        _status = status;
        if (before.Same(status)) return;
        try { Changed?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-usb-changed", ex); }
    }

    private static string Verdict(AdbLookup lookup) => lookup.HashChanged ? "hashChanged" : lookup.Tool == null ? "missing" : "ok";

    public static string SourceText(AdbSource source) => source switch
    {
        AdbSource.Chosen => "chosen",
        AdbSource.AndroidSdk => "androidSdk",
        _ => "path",
    };

    /// <summary>The states adb lists ("no permissions" is two words); a line with anything else is no device line.</summary>
    private static readonly HashSet<string> AdbStates = new(StringComparer.Ordinal)
    {
        "device", "unauthorized", "authorizing", "offline", "bootloader", "recovery", "rescue", "sideload", "connecting", "host", "detached", "unknown", "no",
    };

    /// <summary>The devices of "adb devices -l" (at most <see cref="MaxDevices"/>): "device"; "unauthorized" (also
    /// "authorizing"); any other state adb knows "offline"; lines without a known state are no devices. A serial that
    /// could read as an option or holds other characters than letters, digits and . _ : - is left out.</summary>
    public static IReadOnlyList<UsbDevice> ParseDevices(string output)
    {
        var devices = new List<UsbDevice>();
        foreach (var raw in output.Split('\n'))
        {
            var line = raw.Trim();
            if (line.Length == 0 || line.StartsWith('*') || line.StartsWith("List of devices", StringComparison.Ordinal)) continue;
            var parts = line.Split((char[]?)null, 3, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 2 || !AdbStates.Contains(parts[1]) || !SerialPattern().IsMatch(parts[0]) || parts[0].EndsWith(':') || devices.Any(d => d.Serial == parts[0])) continue;
            var state = parts[1] switch
            {
                "device" => "device",
                "unauthorized" or "authorizing" => "unauthorized",
                _ => "offline",
            };
            devices.Add(new UsbDevice(parts[0], state));
            if (devices.Count == MaxDevices) break;
        }
        return devices;
    }

    /// <summary>The real adb: started by <see cref="AdbLocator.Start"/>, both outputs read, ended after
    /// <see cref="CallTimeout"/> (only this process; a server it started runs on by itself).</summary>
    private static Func<AdbTool, IReadOnlyList<string>, CancellationToken, Task<AdbRun>> ProcessRunner(AdbLocator locator, AdbChoice? choice) => async (tool, args, cancel) =>
    {
        using var process = locator.Start(tool, args, choice) ?? throw new Win32Exception();
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(CallTimeout);
        var output = process.StandardOutput.ReadToEndAsync(limit.Token);
        var error = process.StandardError.ReadToEndAsync(limit.Token);
        try
        {
            await process.WaitForExitAsync(limit.Token).ConfigureAwait(false);
            await Task.WhenAll(output, error).WaitAsync(limit.Token).ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            try { process.Kill(); }
            catch (Exception ex) when (ex is InvalidOperationException or Win32Exception) { /* ended meanwhile */ }
            if (cancel.IsCancellationRequested) throw;
            throw new TimeoutException();
        }
        return new AdbRun(process.ExitCode, await output.ConfigureAwait(false), await error.ConfigureAwait(false));
    };

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._:\-]{0,127}$")]
    private static partial Regex SerialPattern();

    [GeneratedRegex(@"server version.{0,40}doesn'?t match", RegexOptions.IgnoreCase)]
    private static partial Regex MismatchPattern();
}
