using System.ComponentModel;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

/// <summary>What one adb call left: its exit code and what it wrote. Never logged (serial numbers, models).</summary>
public sealed record AdbRun(int ExitCode, string Output, string Error);

/// <summary>A device as "adb devices -l" lists it: its serial and "device", "unauthorized" (the phone has not allowed
/// this PC yet), "offline", or "wireless" for every transport through the network (ip:port of "adb tcpip" or
/// "Wireless debugging", an mDNS service name) – listed, never given a rule (Ruling R30). An emulator on this PC counts
/// like the cable. <paramref name="Model"/>: the device's model as adb names it ("model:Pixel_7" → "Pixel 7"), cleaned
/// to letters, digits, spaces and . + - (at most 40), or null – the name the assistant suggests for the pairing.
/// <paramref name="Reversed"/>: EmberDeck's adb reverse rule stands for exactly this device (only then does the assistant
/// open the pairing page on it). <paramref name="App"/>: the EmberDeck app on this device (cable devices only; null: not
/// looked at, e.g. a wireless or unauthorized device). <paramref name="Wide"/>: its rule listens on every address of the
/// phone, not only on the phone's own 127.0.0.1 – its adb could not set the loopback rule (H-I1), so devices in the
/// phone's Wi-Fi may reach the port while the cable is in; the troubleshooter says so (usb-reverse "reverse-wide").</summary>
public sealed record UsbDevice(string Serial, string State, string? Model = null, bool Reversed = false, AndroidAppState? App = null, bool Wide = false);

/// <summary>The adb side of the USB mode as the status shows it (commands.ts: RemoteUsbStatus). <paramref name="Adb"/>:
/// "ok", "missing", "hashChanged" (the chosen folder's files changed: choose it again), "versionMismatch" (another adb
/// of another version runs its server), "failed" (adb did not start or answer) or "unknown" (not looked for yet);
/// <paramref name="Source"/>: "chosen", "emberdeck" (EmberDeck's download), "androidSdk", "installed" (winget, scoop,
/// Chocolatey), "path" or null; <paramref name="Reverse"/>: at least one device reaches the server.</summary>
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
    /// <summary>Opens <paramref name="url"/> (EmberDeck's own 127.0.0.1 pairing address) in the browser of the device on
    /// the cable with this serial (adb's VIEW intent); false when the device is not there or did not open it. True only
    /// means Android took the intent – whether the browser reached EmberDeck says the server (RemoteController).</summary>
    Task<bool> OpenAsync(string serial, string url);
    /// <summary>The next round reads the rules back from the devices and sets a missing one again (the opened page never
    /// reached EmberDeck: the rule may be gone).</summary>
    void VerifySoon();
    /// <summary>The EmberDeck app on the devices on the cable (install, open, remove, the automatic update); null when this
    /// side does not look after it.</summary>
    AndroidApp? App => null;
    /// <summary>The status changed (any thread).</summary>
    event Action? Changed;
}

/// <summary>
/// Android over USB (E6, E15, SR-24): every <see cref="Interval"/> "adb devices -l"; each new device on the USB cable in
/// state "device" gets the reverse rule "tcp:localhost:&lt;port&gt; → tcp:&lt;port&gt;", so the phone's browser and the
/// EmberDeck app reach the server's 127.0.0.1 listener as http://127.0.0.1:&lt;port&gt;. That rule listens on the phone's
/// own 127.0.0.1 only (H-I1, ruling R44; adb's client refuses it, so it goes through the server's protocol,
/// <see cref="AdbServerProtocol"/>). Port held by an older rule of EmberDeck's (an earlier version, a crash): that rule is
/// removed and the loopback rule set once more. A phone whose adbd itself refuses to listen on its loopback alone gets
/// adb's own rule "tcp:&lt;port&gt;" (every address of the phone) and is marked <see cref="UsbDevice.Wide"/>, which the
/// troubleshooter shows – never silently – and the loopback rule is tried again later (<see cref="WideTries"/>); a
/// failure of the server or the connection is never a reason for it (the rule is tried again). A device that leaves (cable out, restart) loses its rule with it
/// and gets it again when it is back. An emulator on this PC (its adb link is 127.0.0.1) is treated like the cable. A
/// device reached through the network (Wi-Fi: "adb tcpip" is plain text in the network, which SR-25 rules out; mDNS of
/// "Wireless debugging") is listed as "wireless" and never gets a rule, so it can never open a secure session
/// (Ruling R30). "unauthorized" and "offline" are only reported – nothing is retried for them. A rule that
/// failed is tried again after <see cref="RetryAfter"/>. Every <see cref="VerifyEvery"/>th round and after any adb error
/// the rules are read back ("reverse --list") and set again where they are gone; any call that reports a freshly started
/// adb server counts as "rules gone, server started by EmberDeck". Every call goes through <see cref="AdbLocator.Start"/>
/// (full path, held and re-checked handles, scrubbed environment, never -a); serials are passed only when they cannot read
/// as an option.
/// <para>A server version conflict ("adb server version (…) doesn't match this client") is a state of its own: the
/// server this call started is ended again at once and nothing runs until the USB mode starts again (two adb versions
/// would otherwise end each other's server in a loop). An adb error keeps what EmberDeck knows about its rules, so the
/// stop still removes them: only EmberDeck's own rule, only from the devices that got it; it ends the adb server only
/// when an adb call of EmberDeck started it. Logs hold types only.</para>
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
    /// <summary>Every this many rounds the rules are read back from adb (another tool may have restarted its server).</summary>
    public const int VerifyEvery = 10;
    /// <summary>How often a device on adb's own rule (wide) is tried with the loopback rule again while it stays connected.</summary>
    public const int WideTries = 3;
    private const string Area = "remote-usb";

    private readonly AdbLocator _locator;
    private readonly AdbChoice? _choice;
    private readonly int _port;
    private readonly Func<AdbTool, IReadOnlyList<string>, CancellationToken, Task<AdbRun>> _run;
    private readonly Func<DateTimeOffset> _now;
    // One round or stop at a time; the fields below are used only inside it.
    private readonly SemaphoreSlim _turn = new(1, 1);
    // The status is published by the round and by the app's changes (AndroidApp) under this lock, so the newer list wins.
    private readonly object _publish = new();
    private readonly HashSet<string> _reversed = new(StringComparer.Ordinal);
    // The devices of _reversed whose rule is adb's own on every address of the phone (UsbDevice.Wide); the others hold the
    // loopback rule. Always a subset of _reversed.
    private readonly HashSet<string> _wide = new(StringComparer.Ordinal);
    // When a wide device was last tried with the loopback rule, and how often, while it stays connected (WideTries).
    private readonly Dictionary<string, (DateTimeOffset At, int Tries)> _wideTried = new(StringComparer.Ordinal);
    private readonly Dictionary<string, DateTimeOffset> _failed = new(StringComparer.Ordinal);
    private readonly object _gate = new();
    private CancellationTokenSource? _loop;
    private Task? _loopTask;
    // Read without the turn by the app's calls (AndroidApp): the pinned adb of this session, or null while there is none.
    private volatile AdbTool? _tool;
    // The hashes every start of _tool is checked against: the chosen or downloaded folder's, or (adb found in the SDK, an
    // install place or PATH) the ones it had when this bridge first found it – pinned until the USB mode starts again,
    // across adb errors (after one, only this very adb is used again, and only while its files still match the pin).
    private AdbChoice? _pin;
    private AdbTool? _pinned;
    // The pinned adb changed (or is gone): "hashChanged", no adb call at all until the USB mode starts again (Start).
    private bool _changed;
    // Start was called: the next round forgets the pin and looks for adb afresh.
    private volatile bool _fresh;
    // _ownServer: the adb server that runs now was started by an adb call of EmberDeck; _startedNow: in this round.
    private bool _ownServer, _mismatch, _verify, _startedNow;
    // VerifySoon was called (any thread): the next round reads the rules back.
    private volatile bool _verifyAsked;
    private int _rounds;
    private DateTimeOffset _nextTry;
    private volatile UsbStatus _status = UsbStatus.Unknown;

    /// <param name="locator">Finds and starts adb.</param>
    /// <param name="choice">The folder the person chose (remote.json), or null: PATH, then the Android SDK.</param>
    /// <param name="port">The server's port: the same on the phone (its 127.0.0.1) and on the PC (127.0.0.1).</param>
    /// <param name="run">Runs one adb call (tests: a fake); default: <see cref="AdbLocator.Start"/> with a time limit.</param>
    /// <param name="now">The clock (tests).</param>
    /// <param name="app">The EmberDeck app on the devices on the cable (<see cref="App"/>); null: none (no app state, no
    /// app calls).</param>
    /// <param name="adbServer">The adb server's port on 127.0.0.1 for the loopback rule (<see cref="AdbServerProtocol"/>;
    /// tests with the real runner: a fake server). Always 5037 otherwise, as adb.exe uses it.</param>
    public AdbBridge(AdbLocator locator, AdbChoice? choice, int port, Func<AdbTool, IReadOnlyList<string>, CancellationToken, Task<AdbRun>>? run = null,
        Func<DateTimeOffset>? now = null, AndroidAppSupport? app = null, int adbServer = AdbServerProtocol.ServerPort)
    {
        _locator = locator ?? throw new ArgumentNullException(nameof(locator));
        if (!RemoteConfig.ValidPort(port)) throw new ArgumentException("Invalid port.", nameof(port));
        _choice = choice;
        _port = port;
        _run = run ?? ProcessRunner(locator, () => _pin, adbServer);
        _now = now ?? (() => DateTimeOffset.UtcNow);
        if (app != null)
        {
            App = new AndroidApp(app.Shipped, AppReady, AppForwarded, AppCallAsync, _now);
            App.Changed += Republish;
        }
    }

    public UsbStatus Status => _status;

    /// <summary>The EmberDeck app on the devices on the cable; null when this adb side does not look after it.</summary>
    public AndroidApp? App { get; }

    /// <summary>The device is listed right now, on the cable, in state "device" (what the last round published).</summary>
    private bool AppReady(string serial) => OnCable(serial) && _status.Devices.Any(d => d.Serial == serial && d.State == "device");

    /// <summary>Ready, and EmberDeck's own rule stands for it: the app's 127.0.0.1 is EmberDeck's.</summary>
    private bool AppForwarded(string serial) => AppReady(serial) && _status.Devices.Any(d => d.Serial == serial && d.Reversed);

    /// <summary>One adb call for the app: through the pinned adb of this session like every call (AdbLocator.Start with
    /// its pin and argument check), but outside the rounds' turn – an installation may wait two minutes for the phone, and
    /// the rounds go on meanwhile. Null when there is no adb right now or it could not run the call; a
    /// <see cref="TimeoutException"/> passes (the installation says "timeout"). It never marks adb as failed or changed:
    /// the next round finds that out by itself.</summary>
    private async Task<AdbRun?> AppCallAsync(IReadOnlyList<string> args, CancellationToken cancel)
    {
        if (_tool is not { } tool) return null;
        try { return await _run(tool, args, cancel).ConfigureAwait(false); }
        catch (TimeoutException) { throw; }
        catch (OperationCanceledException) when (cancel.IsCancellationRequested) { throw; }
        catch (Exception ex) when (ex is AdbArgumentException or InvalidOperationException or Win32Exception or IOException or InvalidDataException
            or OperationCanceledException or UnauthorizedAccessException)
        {
            Log.Info(Area, "app call: " + ex.GetType().Name);
            return null;
        }
    }

    public event Action? Changed;

    public bool Running { get { lock (_gate) return _loop != null; } }

    /// <summary>Looks for adb (no process): "ok", "missing" or "hashChanged", without devices.</summary>
    public void Check()
    {
        var lookup = _locator.Find(_choice);
        Set(new UsbStatus(Verdict(lookup), lookup.Tool is { } tool ? SourceText(tool.Source) : null, [], false));
    }

    /// <summary>Starts the device watch (a version conflict, a failure or a changed adb from before is looked at again, and
    /// adb is looked for and pinned afresh).</summary>
    public void Start()
    {
        lock (_gate)
        {
            if (_loop != null) return;
            _mismatch = false;
            _fresh = true;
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
            if (_fresh)
            {
                _fresh = false;
                (_changed, _pin, _pinned, _tool) = (false, null, null, null);
            }
            // A version conflict or a changed adb waits for the person (the USB mode off and on, or another adb folder).
            if (_mismatch || _changed || _now() < _nextTry) return;
            _startedNow = false;
            if (_tool == null)
            {
                if (_pinned is { } pinned)
                {
                    // After an adb error: only the adb of this session, from the same folder and unchanged – never another
                    // one that turned up meanwhile, never the same one with other files.
                    if (!PinHolds()) return;
                    _tool = pinned;
                }
                else
                {
                    var lookup = _locator.Find(_choice);
                    // A chosen folder that changed is never replaced by another adb behind the person's back.
                    if (lookup.Tool == null || lookup.HashChanged)
                    {
                        Set(new UsbStatus(Verdict(lookup), null, [], false));
                        return;
                    }
                    if (!Pin(lookup.Tool)) return;
                    _tool = _pinned = lookup.Tool;
                }
            }
            var tool = _tool;
            var source = SourceText(tool.Source);
            var listed = await CallAsync(tool, ["devices", "-l"], cancel).ConfigureAwait(false);
            if (listed == null) return;
            // adb's own messages come on stderr; stdout carries what the devices report (serials, lists) and could be forged.
            if (MismatchPattern().IsMatch(listed.Error))
            {
                _mismatch = true;
                Log.Info(Area, "adb server version conflict");
                // The server this call started would only be ended again by the other adb (and so on): ended now. The
                // other adb's server replaced the one with EmberDeck's rules, so none is left, and the server that runs
                // now is not EmberDeck's to end.
                if (Started(listed)) await CallAsync(tool, ["kill-server"], CancellationToken.None).ConfigureAwait(false);
                _ownServer = false;
                ForgetRules();
                _failed.Clear();
                Set(new UsbStatus("versionMismatch", source, [], false));
                return;
            }
            if (listed.ExitCode != 0)
            {
                Log.Info(Area, "devices: exit " + listed.ExitCode.ToString(System.Globalization.CultureInfo.InvariantCulture));
                _nextTry = _now() + RetryAfter;
                _verify = true;
                Set(new UsbStatus("failed", source, [], false));
                return;
            }
            Saw(listed);
            var devices = ParseDevices(listed.Output);
            // Only devices on the cable: a rule for a device in the network would make its plain-text link look secure.
            var ready = devices.Where(d => d.State == "device").Select(d => d.Serial).ToHashSet(StringComparer.Ordinal);
            _reversed.RemoveWhere(serial => !ready.Contains(serial));
            _wide.RemoveWhere(serial => !ready.Contains(serial));
            foreach (var serial in _wideTried.Keys.Where(serial => !ready.Contains(serial)).ToList()) _wideTried.Remove(serial);
            foreach (var serial in _failed.Keys.Where(serial => !ready.Contains(serial)).ToList()) _failed.Remove(serial);
            _rounds++;
            if (_verifyAsked)
            {
                _verifyAsked = false;
                _verify = true;
            }
            if (_reversed.Count > 0 && (_verify || _rounds % VerifyEvery == 0))
            {
                _verify = false;
                if (!await VerifyAsync(tool, cancel).ConfigureAwait(false)) return;
            }
            foreach (var serial in ready.Where(s => !_reversed.Contains(s)).ToList())
            {
                if (_failed.TryGetValue(serial, out var failedAt) && _now() - failedAt < RetryAfter) continue;
                var rule = await SetRuleAsync(tool, serial, cancel).ConfigureAwait(false);
                if (rule == null) return; // adb failed or changed meanwhile (the status says so)
                if (rule != Rule.Failed)
                {
                    _reversed.Add(serial);
                    if (rule == Rule.Wide)
                    {
                        _wide.Add(serial);
                        _wideTried.TryAdd(serial, (_now(), 0));
                    }
                    else _wide.Remove(serial);
                    _failed.Remove(serial);
                }
                else
                {
                    _failed[serial] = _now();
                    _verify = true;
                }
            }
            // A device on adb's own rule is tried with the loopback rule again every RetryAfter, WideTries times while it
            // stays connected (review FX3 I-2): its adbd may have refused only for a moment. Doing so removes adb's own
            // rule first, so the port is free for a moment - hence the limit.
            foreach (var serial in _wide.Where(ready.Contains).ToList())
            {
                var (at, tries) = _wideTried.GetValueOrDefault(serial);
                if (tries >= WideTries || _now() - at < RetryAfter) continue;
                _wideTried[serial] = (_now(), tries + 1);
                var rule = await SetRuleAsync(tool, serial, cancel).ConfigureAwait(false);
                if (rule == null) return;
                if (rule == Rule.Loopback) _wide.Remove(serial);
                else if (rule == Rule.Failed)
                {
                    // Not known whether adb's own rule was removed before the try failed (a server error comes before the
                    // removal, a busy port after it): the device keeps its state, and the next round reads the rules back -
                    // a rule that is still there stays known (the stop removes it), a removed one is set again.
                    _verify = true;
                }
            }
            // The EmberDeck app of each device on the cable: read when new and then every 30 s; an outdated one is updated
            // after the round is published (the installation runs on by itself, outside the turn).
            if (App is { } app) await app.PollAsync(ready, cancel).ConfigureAwait(false);
            Set(new UsbStatus("ok", source, [.. devices.Select(d => _reversed.Contains(d.Serial) ? d with { Reversed = true, Wide = _wide.Contains(d.Serial) } : d)], _reversed.Count > 0));
            App?.UpdateOutdated();
        }
        finally { _turn.Release(); }
    }

    /// <summary>Reads the rules back from each device that should have one; a device whose list was read and lacks the rule
    /// (another tool restarted the adb server, or removed it) gets it again in this round – and a server that lost the
    /// rule without an adb call of EmberDeck starting it in this round is another tool's, so the stop leaves it running.
    /// A list that could not be read keeps the entry and is read again next round. False when adb failed meanwhile.</summary>
    private async Task<bool> VerifyAsync(AdbTool tool, CancellationToken cancel)
    {
        foreach (var serial in _reversed.Order(StringComparer.Ordinal).ToList())
        {
            var listed = await CallAsync(tool, ["-s", serial, "reverse", "--list"], cancel).ConfigureAwait(false);
            if (listed == null) return false;
            Saw(listed);
            if (listed.ExitCode != 0)
            {
                _verify = true;
                continue;
            }
            if (HasRule(listed.Output, _port)) continue;
            _reversed.Remove(serial);
            _wide.Remove(serial);
            if (!_startedNow) _ownServer = false;
        }
        return true;
    }

    /// <summary>What setting a device's rule left: the loopback rule, adb's own rule on every address, or none.</summary>
    private enum Rule { Loopback, Wide, Failed }

    /// <summary>The adb call of EmberDeck's loopback rule (<see cref="AdbServerProtocol"/> answers it, not adb.exe).</summary>
    internal static string[] LoopbackRule(string serial, int port) =>
        ["-s", serial, "reverse", AdbServerProtocol.LoopbackSpec(port), Tcp(port)];

    /// <summary>Sets the rule for one device: the loopback rule; when an older rule holds the port ("Address already in
    /// use": EmberDeck's own from an earlier version or a crash, or adb's own rule of a device marked wide; newer adbd name
    /// every rule "tcp:&lt;port&gt;"), that rule is removed and the loopback rule set once more – still busy then, a program on
    /// the phone holds the port and the rule waits like any failed one. Only the device's own refusal to listen
    /// ("cannot bind listener", not busy: an adbd that cannot listen on its loopback alone) leads to adb's own rule on every
    /// address of the phone, marked <see cref="Rule.Wide"/> (the troubleshooter says so). Anything the server or the
    /// connection did (device not found, "closed" while adbd restarts, a server restarted by another tool, a broken
    /// answer) says nothing about the phone: the rule failed and is tried again after <see cref="RetryAfter"/> (review FX3
    /// I-2). Null when adb failed meanwhile.</summary>
    private async Task<Rule?> SetRuleAsync(AdbTool tool, string serial, CancellationToken cancel)
    {
        var loopback = await CallAsync(tool, LoopbackRule(serial, _port), cancel).ConfigureAwait(false);
        if (loopback == null) return null;
        Saw(loopback);
        if (loopback.ExitCode == 0) return Rule.Loopback;
        if (Busy(loopback))
        {
            var removed = await CallAsync(tool, ["-s", serial, "reverse", "--remove", Tcp(_port)], cancel).ConfigureAwait(false);
            if (removed == null) return null;
            Saw(removed);
            if (removed.ExitCode != 0)
            {
                Log.Info(Area, "reverse failed: port busy on the device");
                return Rule.Failed;
            }
            loopback = await CallAsync(tool, LoopbackRule(serial, _port), cancel).ConfigureAwait(false);
            if (loopback == null) return null;
            Saw(loopback);
            if (loopback.ExitCode == 0) return Rule.Loopback;
            if (Busy(loopback))
            {
                Log.Info(Area, "reverse failed: port busy on the device");
                return Rule.Failed;
            }
        }
        if (!DeviceRefused(loopback))
        {
            Log.Info(Area, "reverse failed: " + loopback.ExitCode.ToString(System.Globalization.CultureInfo.InvariantCulture));
            return Rule.Failed;
        }
        Log.Info(Area, "loopback reverse refused by the device: adb's own rule on every address");
        var wide = await CallAsync(tool, ["-s", serial, "reverse", Tcp(_port), Tcp(_port)], cancel).ConfigureAwait(false);
        if (wide == null) return null;
        Saw(wide);
        if (wide.ExitCode == 0) return Rule.Wide;
        Log.Info(Area, "reverse failed: " + wide.ExitCode.ToString(System.Globalization.CultureInfo.InvariantCulture));
        return Rule.Failed;
    }

    /// <summary>adbd could not bind the port: something holds it on the phone ("cannot bind listener: Address already in
    /// use"). adb's text on stderr only; stdout is the device's.</summary>
    private static bool Busy(AdbRun run) => run.Error.Contains("already in use", StringComparison.OrdinalIgnoreCase);

    /// <summary>The phone's adbd itself refused to listen (its own "FAIL" to the reverse service, exit code
    /// <see cref="AdbServerProtocol.DeviceRefused"/>, "cannot bind listener" and not busy) - never a failure of the server
    /// or the connection.</summary>
    private static bool DeviceRefused(AdbRun run) =>
        run.ExitCode == AdbServerProtocol.DeviceRefused && run.Error.Contains("cannot bind listener", StringComparison.OrdinalIgnoreCase) && !Busy(run);

    /// <summary>The hashes the found adb is started with: the chosen or downloaded folder's, or – found elsewhere – the
    /// ones it has now (a change later in this session refuses it: "hashChanged"). False when it cannot be read.</summary>
    private bool Pin(AdbTool tool)
    {
        if (tool.Source is AdbSource.Chosen or AdbSource.Downloaded) { _pin = _choice; return true; }
        try { _pin = _locator.Choose(tool.Folder); return true; }
        catch (Exception ex) when (ex is IOException or InvalidDataException or UnauthorizedAccessException)
        {
            Log.Info(Area, "pin: " + ex.GetType().Name);
            _nextTry = _now() + RetryAfter;
            Set(new UsbStatus("failed", SourceText(tool.Source), [], false));
            return false;
        }
    }

    /// <summary>The pinned adb's files still match its pin (same folder, same hashes); otherwise "hashChanged" until the
    /// USB mode starts again. Inside a turn.</summary>
    private bool PinHolds()
    {
        if (_pin != null && _locator.Verify(_pin, out _) == AdbLocator.AdbVerdict.Ok) return true;
        Log.Info(Area, "adb changed");
        MarkChanged();
        return false;
    }

    /// <summary>The pinned adb changed: nothing runs it again until the USB mode starts again.</summary>
    private void MarkChanged()
    {
        _changed = true;
        _tool = null;
        Set(new UsbStatus("hashChanged", null, [], false));
    }

    /// <summary>The address of a pairing over the cable: exactly EmberDeck's own form, so nothing but these characters ever
    /// reaches the device's shell (adb joins "shell" arguments into one command line there). Always the literal 127.0.0.1,
    /// never the name "localhost" (ruling R44): the loopback rule listens on the phone's 127.0.0.1 only, and a browser that
    /// resolves "localhost" may try ::1 first, where another app on the phone could listen. "\z", not "$": "$" also matches
    /// before a final line break.</summary>
    [GeneratedRegex(@"^http://127\.0\.0\.1:[0-9]{4,5}/#pair=[A-Za-z0-9_-]{22}\z")]
    internal static partial Regex PairUrlPattern();

    /// <summary>Opens the pairing address in the browser of a device on the cable that is ready ("device"): adb's VIEW
    /// intent as a link tapped in a browser ("shell am start -a android.intent.action.VIEW -c
    /// android.intent.category.BROWSABLE -d &lt;url&gt;", so only apps that take web links answer), the serial only as listed and checked, the
    /// address only in EmberDeck's own form (<see cref="PairUrlPattern"/>). False when the device is not ready, the call
    /// failed or the device said it could not (no browser: "Error: …"). True is no proof that the page loaded: "am start"
    /// ends with 0 although the browser may show a refusal or never ask – RemoteController waits for the server's answer.
    /// Never logged with serial or address.</summary>
    public async Task<bool> OpenAsync(string serial, string url)
    {
        if (!PairUrlPattern().IsMatch(url) || !SerialPattern().IsMatch(serial) || !OnCable(serial)) return false;
        await _turn.WaitAsync().ConfigureAwait(false);
        try
        {
            // Only a device whose own rule stands: the page it opens is EmberDeck's, not another program's on its 127.0.0.1.
            if (_tool is not { } tool || !_reversed.Contains(serial) || !_status.Devices.Any(d => d.Serial == serial && d.State == "device")) return false;
            var run = await CallAsync(tool, ["-s", serial, "shell", "am", "start", "-a", "android.intent.action.VIEW", "-c", "android.intent.category.BROWSABLE", "-d", url], CancellationToken.None).ConfigureAwait(false);
            var opened = run is { ExitCode: 0 } && !run.Output.Contains("Error", StringComparison.Ordinal) && !run.Error.Contains("Error", StringComparison.Ordinal);
            Log.Info(Area, "open on device: " + (opened ? "intent ok" : "failed"));
            return opened;
        }
        finally { _turn.Release(); }
    }

    public void VerifySoon() => _verifyAsked = true;

    /// <summary>A line of "reverse --list" ("&lt;transport&gt; tcp:&lt;port&gt; tcp:&lt;port&gt;") with exactly
    /// EmberDeck's rule: the second and third word, compared whole. The phone side is "tcp:&lt;port&gt;" (newer adbd name
    /// the loopback rule so too) or "tcp:localhost:&lt;port&gt;" (older adbd keep the name it was set with).</summary>
    internal static bool HasRule(string list, int port)
    {
        var tcp = Tcp(port);
        var loopback = AdbServerProtocol.LoopbackSpec(port);
        return list.Split('\n').Select(line => line.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
            .Any(words => words.Length >= 3 && (words[1] == tcp || words[1] == loopback) && words[2] == tcp);
    }

    /// <summary>A call that started a new adb server (EmberDeck's call, after another tool ended the old one): that
    /// server knows no rules, and it is EmberDeck's to end.</summary>
    private void Saw(AdbRun run)
    {
        if (!Started(run)) return;
        _ownServer = true;
        _startedNow = true;
        ForgetRules();
    }

    private void ForgetRules()
    {
        _reversed.Clear();
        _wide.Clear();
        _wideTried.Clear();
    }

    /// <summary>Removes EmberDeck's rule from one device: "tcp:&lt;port&gt;" (adb's own rule, and the loopback rule as newer
    /// adbd name it), else – a loopback rule on an older adbd – "tcp:localhost:&lt;port&gt;".</summary>
    private async Task RemoveRuleAsync(AdbTool tool, string serial)
    {
        var removed = await CallAsync(tool, ["-s", serial, "reverse", "--remove", Tcp(_port)], CancellationToken.None).ConfigureAwait(false);
        if (removed is { ExitCode: not 0 } && !_wide.Contains(serial))
            await CallAsync(tool, ["-s", serial, "reverse", "--remove", AdbServerProtocol.LoopbackSpec(_port)], CancellationToken.None).ConfigureAwait(false);
    }

    /// <summary>adb's own message on stderr; stdout (serials, the device's rule list) is never read for it.</summary>
    private static bool Started(AdbRun run) => run.Error.Contains("daemon started successfully", StringComparison.OrdinalIgnoreCase);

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
        // A running installation of the app ends with the USB mode (its adb process is ended; it counts as neither success
        // nor failure), and every device is read again when it is back.
        if (App is { } app)
        {
            app.Reset();
            try { await app.Idle().WaitAsync(TimeSpan.FromSeconds(5)).ConfigureAwait(false); }
            catch (TimeoutException) { Log.Info(Area, "stop: app installation still ending"); }
        }
        await _turn.WaitAsync().ConfigureAwait(false);
        try
        {
            // After an adb error only the pinned adb removes the rules EmberDeck knows of – from the same folder and while
            // its files still match; a changed adb never runs (its rules go with the cable).
            var tool = _tool;
            if (tool == null && !_changed && _pinned is { } pinned && (_reversed.Count > 0 || _ownServer)
                && _pin != null && _locator.Verify(_pin, out _) == AdbLocator.AdbVerdict.Ok) tool = pinned;
            if (tool != null)
            {
                foreach (var serial in _reversed.Order(StringComparer.Ordinal).ToList())
                    await RemoveRuleAsync(tool, serial).ConfigureAwait(false);
                if (_ownServer) await CallAsync(tool, ["kill-server"], CancellationToken.None).ConfigureAwait(false);
            }
            _ownServer = false;
            ForgetRules();
            _failed.Clear();
            var status = _status;
            Set(status with { Devices = [], Reverse = false });
        }
        finally { _turn.Release(); }
    }

    /* ---------------- helpers ---------------- */

    private static string Tcp(int port) => "tcp:" + port.ToString(System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>One adb call; null when it could not run. An adb that changed (AdbLocator.Start refuses it) is
    /// "hashChanged" until the USB mode starts again; a program that would not start or answer is tried again after
    /// <see cref="RetryAfter"/> (the same pinned adb only), and the rules are read back then. An argument adb must never
    /// get is refused without counting as an adb failure. What EmberDeck knows about its rules stays (the stop removes
    /// them).</summary>
    private async Task<AdbRun?> CallAsync(AdbTool tool, IReadOnlyList<string> args, CancellationToken cancel)
    {
        try { return await _run(tool, args, cancel).ConfigureAwait(false); }
        catch (OperationCanceledException) when (cancel.IsCancellationRequested) { throw; }
        catch (AdbArgumentException)
        {
            Log.Info(Area, "adb argument refused");
            return null;
        }
        catch (InvalidOperationException)
        {
            Log.Info(Area, "adb changed");
            MarkChanged();
            return null;
        }
        catch (Exception ex) when (ex is Win32Exception or IOException or InvalidDataException or TimeoutException or OperationCanceledException or UnauthorizedAccessException)
        {
            Log.Info(Area, "adb: " + ex.GetType().Name);
            _tool = null;
            _nextTry = _now() + RetryAfter;
            _verify = true;
            Set(new UsbStatus("failed", SourceText(tool.Source), [], false));
            return null;
        }
    }

    /// <summary>Publishes <paramref name="status"/> with the EmberDeck app's state of each device on the cable in state
    /// "device" (none for any other device); raises <see cref="Changed"/> outside the lock when it differs.</summary>
    private void Set(UsbStatus status) => Publish(status);

    /// <summary>The app's state changed outside a round (an installation started or ended): the devices as last published,
    /// with the new state.</summary>
    private void Republish() => Publish(null);

    private void Publish(UsbStatus? status)
    {
        bool changed;
        lock (_publish)
        {
            var before = _status;
            var next = WithApps(status ?? before);
            _status = next;
            changed = !before.Same(next);
        }
        if (!changed) return;
        try { Changed?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-usb-changed", ex); }
    }

    private UsbStatus WithApps(UsbStatus status) => App is not { } app ? status
        : status with { Devices = [.. status.Devices.Select(d => d with { App = d.State == "device" && OnCable(d.Serial) ? app.StateOf(d.Serial) : null })] };

    private static string Verdict(AdbLookup lookup) => lookup.HashChanged ? "hashChanged" : lookup.Tool == null ? "missing" : "ok";

    public static string SourceText(AdbSource source) => source switch
    {
        AdbSource.Chosen => "chosen",
        AdbSource.Downloaded => "emberdeck",
        AdbSource.AndroidSdk => "androidSdk",
        AdbSource.Installed => "installed",
        _ => "path",
    };

    /// <summary>The states adb lists ("no permissions" is two words); a line with anything else is no device line.</summary>
    private static readonly HashSet<string> AdbStates = new(StringComparer.Ordinal)
    {
        "device", "unauthorized", "authorizing", "offline", "bootloader", "recovery", "rescue", "sideload", "connecting", "host", "detached", "unknown", "no",
    };

    /// <summary>The devices of "adb devices -l" (at most <see cref="MaxDevices"/>): "wireless" for every transport that is
    /// not the USB cable (<see cref="OnCable"/>), else "device"; "unauthorized" (also "authorizing"); any other state adb
    /// knows "offline"; lines without a known state are no devices. A serial that could read as an option or holds other
    /// characters than letters, digits and . _ : - is left out.</summary>
    public static IReadOnlyList<UsbDevice> ParseDevices(string output)
    {
        var devices = new List<UsbDevice>();
        foreach (var raw in output.Split('\n'))
        {
            var line = raw.Trim();
            if (line.Length == 0 || line.StartsWith('*') || line.StartsWith("List of devices", StringComparison.Ordinal)) continue;
            var parts = line.Split((char[]?)null, 3, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 2 || !AdbStates.Contains(parts[1]) || !SerialPattern().IsMatch(parts[0]) || parts[0].EndsWith(':') || devices.Any(d => d.Serial == parts[0])) continue;
            var state = !OnCable(parts[0]) ? "wireless" : parts[1] switch
            {
                "device" => "device",
                "unauthorized" or "authorizing" => "unauthorized",
                _ => "offline",
            };
            devices.Add(new UsbDevice(parts[0], state, parts.Length > 2 ? Model(parts[2]) : null));
            if (devices.Count == MaxDevices) break;
        }
        return devices;
    }

    /// <summary>The "model:" word of a device line, readable ("Pixel_7" → "Pixel 7"), only letters, digits, spaces and
    /// . + -, at most 40 characters; null when there is none.</summary>
    internal static string? Model(string rest)
    {
        var word = rest.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).FirstOrDefault(w => w.StartsWith("model:", StringComparison.Ordinal));
        if (word == null) return null;
        var text = new string(word["model:".Length..].Replace('_', ' ').Where(c => char.IsAsciiLetterOrDigit(c) || c is ' ' or '.' or '+' or '-').ToArray()).Trim();
        if (text.Length > 40) text = text[..40].TrimEnd();
        return text.Length > 0 ? text : null;
    }

    /// <summary>A device on the USB cable or local to this PC. adb names network transports by their address ("ip:port" of
    /// "adb connect" and "adb tcpip"), by a host name or by an mDNS service ("adb-…._adb-tls-connect._tcp" of "Wireless
    /// debugging"); those cross the network and are excluded (SR-25). Fail-closed: every serial with a colon or a dot
    /// counts as network (host and mDNS names always have a dot; USB serials and "emulator-&lt;port&gt;" have neither).
    /// An emulator talks to adb over 127.0.0.1 on this PC, never through the network, so it counts like the cable.
    /// Windows' adb does not list the USB path for "-l", so the serial decides.</summary>
    public static bool OnCable(string serial) => !serial.Contains(':') && !serial.Contains('.');

    /// <summary>The real adb: started by <see cref="AdbLocator.Start"/>, both outputs read, ended after
    /// <see cref="CallTimeout"/> (only this process; a server it started runs on by itself).</summary>
    private static Func<AdbTool, IReadOnlyList<string>, CancellationToken, Task<AdbRun>> ProcessRunner(AdbLocator locator, Func<AdbChoice?> pin, int adbServer) => async (tool, args, cancel) =>
    {
        // The loopback rule: adb's client refuses it, the adb server's protocol takes it (same time limit as a call).
        if (AdbServerProtocol.TryLoopbackReverse(args, out var serial, out var port))
        {
            using var protocolLimit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            protocolLimit.CancelAfter(CallTimeout);
            try { return await AdbServerProtocol.ReverseLoopbackAsync(serial, port, adbServer, protocolLimit.Token).ConfigureAwait(false); }
            catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { throw new TimeoutException(); }
        }
        using var process = locator.Start(tool, args, pin()) ?? throw new Win32Exception();
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeoutFor(args));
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

    /// <summary>How long one call may take: an installation of the EmberDeck app ("[-s &lt;serial&gt;] install …") waits for
    /// the phone up to <see cref="AndroidApp.InstallTimeout"/>, every other call <see cref="CallTimeout"/>.</summary>
    internal static TimeSpan TimeoutFor(IReadOnlyList<string> args)
    {
        var first = args.Count >= 2 && args[0] == "-s" ? 2 : 0;
        return args.Count > first && args[first] == "install" ? AndroidApp.InstallTimeout : CallTimeout;
    }

    /// <summary>A serial as EmberDeck reads adb's list: never an option, only letters, digits and . _ : -.</summary>
    internal static bool ValidSerial(string serial) => SerialPattern().IsMatch(serial);

    /// <summary>"\z", not "$": "$" also matches before a final line break.</summary>
    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._:\-]{0,127}\z")]
    private static partial Regex SerialPattern();

    [GeneratedRegex(@"server version.{0,40}doesn'?t match", RegexOptions.IgnoreCase)]
    private static partial Regex MismatchPattern();
}
