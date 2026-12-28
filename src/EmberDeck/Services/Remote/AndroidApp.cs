using System.Globalization;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

/// <summary>The EmberDeck app this EmberDeck ships (android\EmberDeck.apk next to EmberDeck.exe): its full path and
/// version code, found only when the file's SHA-256 is <see cref="Sha256"/> – the checksum the build embedded
/// (<see cref="AndroidApp.Shipped(string)"/>).</summary>
public sealed record AndroidAppPackage(string Path, int VersionCode)
{
    /// <summary>The checksum the file had when it was found (lower-case hex); checked again from the open file before
    /// every installation.</summary>
    public string Sha256 { get; init; } = "";
    /// <summary>Its version name ("1.0.0", the build's AndroidAppVersionName; ruling R16), or null when the build gives
    /// none that is valid (<see cref="AndroidApp.ValidVersionName"/>).</summary>
    public string? VersionName { get; init; }
}

/// <summary>The adb side looks after the EmberDeck app on the devices on the cable (AdbBridge): with the APK of this build,
/// or null when this build has none (or its checksum does not match: state "unavailable").</summary>
public sealed record AndroidAppSupport(AndroidAppPackage? Shipped);

/// <summary>
/// The fixed codes of the EmberDeck app (vocabulary of the app state, the diagnosis, "Problem melden" and the
/// documentation). The installation codes come from EmberDeck (adb's answer), the last six from the app itself: it keeps
/// them and the phone page reports them to the PC once it runs (<see cref="Reported"/>). Never rename one.
/// </summary>
public static class AndroidAppCodes
{
    /// <summary>This EmberDeck has no APK, or its checksum does not match (damaged installation).</summary>
    public const string Missing = "E-APP-MISSING";
    /// <summary>Installing over USB is switched off on the phone (Xiaomi "Über USB installieren", Samsung "Automatische
    /// Sperre"), or the person declined it there.</summary>
    public const string InstallRestricted = "E-APP-INSTALL-RESTRICTED";
    /// <summary>Play Protect (or another verifier on the phone) refused the app.</summary>
    public const string InstallVerify = "E-APP-INSTALL-VERIFY";
    /// <summary>Another EmberDeck app (another signature) is installed: it has to go first.</summary>
    public const string InstallSignature = "E-APP-INSTALL-SIGNATURE";
    /// <summary>The phone runs Android older than 10.</summary>
    public const string InstallAndroid = "E-APP-INSTALL-ANDROID";
    /// <summary>Not enough storage on the phone.</summary>
    public const string InstallStorage = "E-APP-INSTALL-STORAGE";
    /// <summary>No answer within <see cref="AndroidApp.InstallTimeout"/> (a confirmation on the phone was not given).</summary>
    public const string InstallTimeout = "E-APP-INSTALL-TIMEOUT";
    /// <summary>Any other failure of the installation.</summary>
    public const string InstallFailed = "E-APP-INSTALL-FAILED";
    /// <summary>The app did not reach the PC (neither over the cable nor the Wi-Fi address).</summary>
    public const string Unreachable = "E-APP-UNREACHABLE";
    /// <summary>Something answered on the phone's cable port but could not prove to be this PC (the app's cable proof:
    /// the device was removed on the PC, or another app holds the port).</summary>
    public const string CableProof = "E-APP-CABLE-PROOF";
    /// <summary>EmberDeck answered the app's page itself with an HTTP error (403, 421 …).</summary>
    public const string Http = "E-APP-HTTP";
    /// <summary>The phone's Android System WebView is too old for the page.</summary>
    public const string WebViewOld = "E-APP-WEBVIEW-OLD";
    /// <summary>The WebView's renderer ended (crash or memory); the app started it again.</summary>
    public const string Renderer = "E-APP-RENDERER";
    /// <summary>The PC refused a message with the phone's notifications twice (a fault in the app or an app that is too old):
    /// the app sends none until it starts again.</summary>
    public const string Notice = "E-APP-NOTICE";

    public static readonly IReadOnlyList<string> All =
    [
        Missing, InstallRestricted, InstallVerify, InstallSignature, InstallAndroid, InstallStorage, InstallTimeout, InstallFailed,
        Unreachable, CableProof, Http, WebViewOld, Renderer, Notice,
    ];

    /// <summary>The codes the app itself shows and keeps (android AppCodes.java; the phone page may pass them on in its
    /// start report, RemotePhoneReport). The app has no code for "no PC yet": its set-up screen asks for the address
    /// instead.</summary>
    public static readonly IReadOnlyList<string> Reported = [Unreachable, CableProof, Http, WebViewOld, Renderer, Notice];
}

/// <summary>
/// The EmberDeck app on Android devices on the USB cable (Android app plan, E1–E4): installed and updated with adb
/// ("install -r" of the APK this EmberDeck ships, its SHA-256 checked from the held file right before), its version read
/// from the package manager, opened by its explicit component with EmberDeck's own pairing address (never a VIEW intent
/// another app could answer), and removed on request. Every call goes through the adb side's call layer (AdbBridge: the
/// pinned adb, its argument check) and only for a device that adb lists right now on the cable in state "device" – never a
/// device in the network (SR-25). What the device answers is read only for fixed words. Logs hold codes and types only,
/// never a serial, model or address.
/// </summary>
public sealed partial class AndroidApp
{
    /// <summary>The app's package (E1).</summary>
    public const string Package = "io.github.morty8170.emberdeck";
    /// <summary>What EmberDeck starts, as "am start -n" names it (ruling R17): the activity alias "OpenFromPc", which only the
    /// adb shell may start (protected by android.permission.DUMP), never the launcher's MainActivity.</summary>
    public const string Component = Package + "/.OpenFromPc";
    /// <summary>The app's own action: open with EmberDeck's address (extras "url" and "lan").</summary>
    public const string OpenAction = Package + ".OPEN";
    /// <summary>The APK next to EmberDeck.exe.</summary>
    public const string ApkFolder = "android", ApkName = "EmberDeck.apk";
    /// <summary>An installation may wait this long (the phone may ask the person first); then it counts as "timeout".</summary>
    public static readonly TimeSpan InstallTimeout = TimeSpan.FromSeconds(120);
    /// <summary>The installation's answer words (<see cref="InstallCode"/>).</summary>
    public const string Ok = "ok", Restricted = "restricted", Verify = "verify", Signature = "signature", Android = "android", Storage = "storage",
        Downgrade = "downgrade", Timeout = "timeout", Failed = "failed";
    /// <summary>What <see cref="InstallAsync"/> says when there is no APK whose checksum matches: nothing was installed.</summary>
    public const string Unavailable = "unavailable";
    /// <summary>The assembly metadata the build sets (lane L1: scripts/Build.ps1, EmberDeck.csproj).</summary>
    public const string ShaKey = "AndroidApkSha256", VersionKey = "AndroidAppVersionCode", NameKey = "AndroidAppVersionName";
    /// <summary>A device on the cable is looked at when it is new, then every this long (its app may have changed).</summary>
    public static readonly TimeSpan CheckEvery = TimeSpan.FromSeconds(30);
    /// <summary>The last failed installation is kept for at most this many devices (EmberDeck's session only).</summary>
    private const int FailuresKept = 64;
    /// <summary>A device whose package manager did not answer yet is asked again in the next rounds, this many times at
    /// most, before it waits <see cref="CheckEvery"/> like the others.</summary>
    public const int FirstReadTries = 3;
    /// <summary>What <see cref="InstallAsync"/> says when adb could not run the installation at all: nothing happened on the
    /// device, so it counts as no failure of the version (the next round tries again, as with a cut one).</summary>
    public const string NotRun = "notRun";
    private const long ApkLimit = 64L * 1024 * 1024;
    private const string Area = "remote-app";

    private readonly Func<string, bool> _ready;
    private readonly Func<string, bool> _forwarded;
    private readonly Func<IReadOnlyList<string>, CancellationToken, Task<AdbRun?>> _call;
    private readonly Func<DateTimeOffset> _now;
    private readonly object _gate = new();
    // What the package manager said per device on the cable (only while it is there; a device that leaves is forgotten).
    private readonly Dictionary<string, Seen> _seen = new(StringComparer.Ordinal);
    // The last failed installation per device and the version it was for: the automatic update tries each version of
    // each device once (Review Focus 3); kept across cable out and in, ended by a successful installation.
    private readonly Dictionary<string, (int Version, string Code)> _failures = new(StringComparer.Ordinal);
    // The installation running per device (a second one for the same device waits for it).
    private readonly Dictionary<string, Task<string>> _installs = new(StringComparer.Ordinal);
    // Ended by Reset (the USB mode stops): a running installation is cut and not counted as failed.
    private CancellationTokenSource _stop = new();
    private volatile bool _autoUpdate = true;
    private volatile Func<string, bool>? _onScreen;
    // The APK failed its check when an installation opened it (changed or gone after EmberDeck started): every device says
    // "unavailable" (E-APP-MISSING) and nothing is updated by itself until the USB mode starts again or the person's own
    // installation finds the file right again (review I1: no loop).
    private bool _apkBroken;

    /// <summary>A device's app as last read: whether the package manager answered, the version code and name (null: not
    /// installed or not known), when it was read, and how often it did not answer before its first answer.</summary>
    private sealed record Seen(bool Known, int? Version, string? Name, DateTimeOffset At, int Tries = 0);

    /// <summary>The <see cref="Seen.At"/> of a version known to be out of date: read again in the next round.</summary>
    private static readonly DateTimeOffset ReadAgain = DateTimeOffset.MinValue;

    /// <summary>The number of installations started (tests).</summary>
    internal int Attempts;

    /// <param name="shipped">The APK of this build, or null (none, or its checksum did not match).</param>
    /// <param name="ready">The serial is listed by adb right now, on the cable, in state "device".</param>
    /// <param name="forwarded">Ready, and EmberDeck's own adb reverse rule stands for it (the app's 127.0.0.1 is EmberDeck).</param>
    /// <param name="call">One adb call through the adb side (null: adb could not run it; <see cref="TimeoutException"/>: no
    /// answer in time).</param>
    /// <param name="now">The clock (tests).</param>
    internal AndroidApp(AndroidAppPackage? shipped, Func<string, bool> ready, Func<string, bool> forwarded, Func<IReadOnlyList<string>, CancellationToken, Task<AdbRun?>> call,
        Func<DateTimeOffset>? now = null)
    {
        Apk = shipped;
        _ready = ready;
        _forwarded = forwarded;
        _call = call;
        _now = now ?? (() => DateTimeOffset.UtcNow);
    }

    /// <summary>The APK of this build, or null.</summary>
    public AndroidAppPackage? Apk { get; }

    /// <summary>"App automatisch aktualisieren" (remote.json appAutoUpdate): an app older than the shipped one on a device
    /// on the cable is updated by itself, once per device and version when it fails.</summary>
    public bool AutoUpdate { get => _autoUpdate; set => _autoUpdate = value; }

    /// <summary>Whether the app shows EmberDeck on the device with this serial right now (set by RemoteController, which
    /// knows the sessions). Android ends an app it updates and does not start it again: one that was on the screen is
    /// started again once its update is installed (<see cref="RestartArgs"/>).</summary>
    internal Func<string, bool>? OnScreen { get => _onScreen; set => _onScreen = value; }

    /// <summary>Something <see cref="StateOf"/> says changed outside a round (an installation started or ended); any
    /// thread.</summary>
    public event Action? Changed;

    /* ---------------- the state per device ---------------- */

    /// <summary>The app on a device ready on the cable, as the status shows it (commands.ts: RemoteAppState): "unavailable"
    /// with E-APP-MISSING when this build has no APK, "installing" while EmberDeck installs it, "failed" with the code when
    /// the last installation of this version failed and the device does not have it, else by the version on the device:
    /// "missing", "outdated", "current" or "newer". Null when the device was not read yet (or the package manager did not
    /// answer the first time).</summary>
    public AndroidAppState? StateOf(string serial)
    {
        if (Apk is not { } apk) return new AndroidAppState(AndroidAppStates.Unavailable, null, 0, AndroidAppCodes.Missing);
        lock (_gate)
        {
            if (_apkBroken && !_installs.ContainsKey(serial)) return new AndroidAppState(AndroidAppStates.Unavailable, null, 0, AndroidAppCodes.Missing);
            _seen.TryGetValue(serial, out var seen);
            var installed = seen is { Known: true } ? seen.Version : null;
            var name = seen is { Known: true } ? seen.Name : null;
            AndroidAppState Of(string state, string? code = null) => new(state, installed, apk.VersionCode, code) { InstalledName = name, ShippedName = apk.VersionName };
            if (_installs.ContainsKey(serial)) return Of(AndroidAppStates.Installing);
            if (seen is not { Known: true }) return null;
            if (_failures.TryGetValue(serial, out var failure) && failure.Version == apk.VersionCode && installed != apk.VersionCode)
                return Of(AndroidAppStates.Failed, failure.Code);
            return installed switch
            {
                null => Of(AndroidAppStates.Missing),
                { } v when v < apk.VersionCode => Of(AndroidAppStates.Outdated),
                { } v when v > apk.VersionCode => Of(AndroidAppStates.Newer),
                _ => Of(AndroidAppStates.Current),
            };
        }
    }

    /// <summary>A round of the adb side (inside its turn, <paramref name="ready"/> are the devices on the cable in state
    /// "device" it just listed): forgets the devices that left and reads the app of each one that is new or was read
    /// <see cref="CheckEvery"/> ago; one whose package manager has not answered yet is asked again in the next round, up to
    /// <see cref="FirstReadTries"/> times (review M3). Nothing is asked without an APK, or while it failed its check.</summary>
    internal async Task PollAsync(IReadOnlyCollection<string> ready, CancellationToken cancel)
    {
        lock (_gate)
        {
            foreach (var gone in _seen.Keys.Where(serial => !ready.Contains(serial)).ToList()) _seen.Remove(gone);
            if (_apkBroken) return;
        }
        if (Apk is null) return;
        var now = _now();
        foreach (var serial in ready)
        {
            if (!AdbBridge.ValidSerial(serial) || !AdbBridge.OnCable(serial)) continue;
            Seen? seen;
            lock (_gate)
            {
                if (_installs.ContainsKey(serial)) continue;
                _seen.TryGetValue(serial, out seen);
            }
            var retry = seen is { Known: false, Tries: < FirstReadTries };
            if (seen != null && !retry && now - seen.At < CheckEvery && now >= seen.At) continue;
            var (known, version) = await QueryAsync(serial, cancel, listedNow: true).ConfigureAwait(false);
            // The name only when the version is new to EmberDeck (one more call, not every round).
            var name = known && version is > 0 && (seen?.Version != version || seen.Name == null)
                ? await NameAsync(serial, cancel).ConfigureAwait(false)
                : seen?.Name;
            lock (_gate)
                _seen[serial] = known ? new Seen(true, version, version is > 0 ? name : null, now)
                    : seen is { Known: true } ? seen with { At = now }
                    : new Seen(false, null, null, now, (seen?.Tries ?? 0) + 1);
        }
    }

    /// <summary>After a round was published: starts the automatic update of each device on the cable with an outdated app
    /// (it runs on by itself, outside the round) – only with <see cref="AutoUpdate"/> on, never for a version that failed on
    /// that device before (no loop), never for a missing or newer app or one whose version the phone does not name (0),
    /// never without an APK or while it failed its check.</summary>
    internal void UpdateOutdated()
    {
        if (!AutoUpdate || Apk is not { } apk) return;
        List<string> due;
        lock (_gate)
        {
            if (_apkBroken) return;
            due = [.. _seen.Where(e => e.Value is { Known: true, Version: { } v } && v > 0 && v < apk.VersionCode && e.Value.At != ReadAgain && !_installs.ContainsKey(e.Key)
                && !(_failures.TryGetValue(e.Key, out var failure) && failure.Version == apk.VersionCode)).Select(e => e.Key)];
        }
        foreach (var serial in due)
        {
            Log.Info(Area, "automatic update");
            _ = InstallAsync(serial);
        }
    }

    /// <summary>Completes when no installation runs (tests; the stop waits for the cut one).</summary>
    internal Task Idle()
    {
        lock (_gate) return Task.WhenAll(_installs.Values);
    }

    /// <summary>The USB mode stops: a running installation is cut (not counted as failed) and the devices are forgotten
    /// (each is read again when it is back); an APK that failed its check is checked again at the next installation. The
    /// failures stay.</summary>
    internal void Reset()
    {
        CancellationTokenSource old;
        lock (_gate)
        {
            (old, _stop) = (_stop, new CancellationTokenSource());
            _seen.Clear();
            _apkBroken = false;
        }
        // Not disposed: an installation that took its token just before may still link to it.
        try { old.Cancel(); }
        catch (AggregateException ex) { Log.Info(Area, "reset: " + ex.GetType().Name); }
    }

    private void Raise()
    {
        try { Changed?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-app-changed", ex); }
    }

    /* ---------------- the shipped APK ---------------- */

    /// <summary>The APK of this EmberDeck in <paramref name="baseDir"/> (android\EmberDeck.apk), checked against the checksum
    /// and version code the build embedded (<see cref="ShaKey"/>, <see cref="VersionKey"/>); null when the build has none,
    /// the file is missing or its checksum differs (state "unavailable", code E-APP-MISSING).</summary>
    public static AndroidAppPackage? Shipped(string baseDir) => Shipped(baseDir, Metadata(ShaKey), Metadata(VersionKey), Metadata(NameKey));

    /// <summary><see cref="Shipped(string)"/> with the expected checksum, version code and name given (tests). An invalid
    /// name leaves only the name out.</summary>
    internal static AndroidAppPackage? Shipped(string baseDir, string? sha256, string? versionCode, string? versionName = null)
    {
        if (string.IsNullOrEmpty(baseDir) || sha256 is not { Length: 64 } || !sha256.All(char.IsAsciiHexDigit)
            || !int.TryParse(versionCode, NumberStyles.None, CultureInfo.InvariantCulture, out var version) || version < 1)
        {
            Log.Info(Area, "apk: not in this build");
            return null;
        }
        var package = new AndroidAppPackage(Path.GetFullPath(Path.Combine(baseDir, ApkFolder, ApkName)), version) { Sha256 = sha256.ToLowerInvariant(), VersionName = ValidVersionName(versionName) ? versionName : null };
        using var held = OpenVerified(package);
        if (held == null) return null;
        return package;
    }

    /// <summary>The APK opened for reading with others kept from writing, renaming or deleting it (FileShare.Read) and its
    /// checksum read from that very handle; null when it is missing, too large or another file. The caller holds it while
    /// adb reads the file, so the file adb installs is the one checked.</summary>
    internal static FileStream? OpenVerified(AndroidAppPackage package)
    {
        FileStream? stream = null;
        try
        {
            stream = new FileStream(package.Path, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (stream.Length is 0 or > ApkLimit) { Log.Info(Area, "apk: size"); stream.Dispose(); return null; }
            var hash = Convert.ToHexStringLower(SHA256.HashData(stream));
            if (!string.Equals(hash, package.Sha256, StringComparison.Ordinal)) { Log.Info(Area, "apk: checksum"); stream.Dispose(); return null; }
            return stream;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or NotSupportedException or ArgumentException)
        {
            Log.Info(Area, "apk: " + ex.GetType().Name);
            stream?.Dispose();
            return null;
        }
    }

    private static string? Metadata(string key) =>
        typeof(AndroidApp).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == key)?.Value;

    /* ---------------- reading adb's answers ---------------- */

    /// <summary>The version code of exactly this package in the output of "cmd package list packages --show-versioncode
    /// &lt;package&gt;" (lines "package:&lt;name&gt; versionCode:&lt;n&gt;"; the filter there matches by text, so a name
    /// that only starts like the app's is another app); 0 for the package without a version (an Android that does not show
    /// it), null when it is not installed. At most the first 64 lines are read.</summary>
    public static int? ParseInstalledVersion(string pmOutput)
    {
        foreach (var line in (pmOutput ?? "").Split('\n').Take(64))
        {
            var words = line.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            if (words.Length == 0 || words[0] != "package:" + Package) continue;
            foreach (var word in words.Skip(1))
                if (word.StartsWith("versionCode:", StringComparison.Ordinal)
                    && int.TryParse(word["versionCode:".Length..], NumberStyles.None, CultureInfo.InvariantCulture, out var code))
                    return code;
            return 0;
        }
        return null;
    }

    /// <summary>A version name EmberDeck shows ("1.0.0", "2.1.0-beta.1"): 1–32 letters, digits and . + - (R16) in a SemVer-like
    /// shape (review M8): up to four numbers, then at most one "-" or "+" part of letters, digits and dots.</summary>
    public static bool ValidVersionName(string? name) => name != null && VersionNamePattern().IsMatch(name);

    /// <summary>The version name of exactly this package in "dumpsys package &lt;package&gt;": the first "versionName=…"
    /// line of its own section ("Package [io.github.morty8170.emberdeck] (…):" up to the next "Package [" line), when it is
    /// a <see cref="ValidVersionName"/>; null otherwise (not installed, another package, anything else). At most the first
    /// 2000 lines are read.</summary>
    public static string? ParseInstalledName(string dumpsys)
    {
        var inside = false;
        foreach (var raw in (dumpsys ?? "").Split('\n').Take(2000))
        {
            var line = raw.Trim();
            if (line.StartsWith("Package [", StringComparison.Ordinal))
            {
                if (inside) return null;
                inside = line.StartsWith("Package [" + Package + "]", StringComparison.Ordinal);
                continue;
            }
            if (!inside || !line.StartsWith("versionName=", StringComparison.Ordinal)) continue;
            var name = line["versionName=".Length..];
            return ValidVersionName(name) ? name : null;
        }
        return null;
    }

    /// <summary>adb's answer to "install -r" as a word: "ok" (a line "Success" on a run that ended with 0), "restricted",
    /// "verify", "signature", "android", "storage", "downgrade" for the failures Android names (on stdout or stderr: adb
    /// versions differ), "failed" for anything else, and "timeout" for no answer within <see cref="InstallTimeout"/>
    /// (<paramref name="run"/> null).</summary>
    public static string InstallCode(AdbRun? run)
    {
        if (run is null) return Timeout;
        var text = run.Output + "\n" + run.Error;
        if (FailurePattern().Match(text) is { Success: true } failure)
            return failure.Groups[1].Value switch
            {
                "INSTALL_FAILED_USER_RESTRICTED" => Restricted,
                "INSTALL_FAILED_VERIFICATION_FAILURE" => Verify,
                "INSTALL_FAILED_UPDATE_INCOMPATIBLE" => Signature,
                "INSTALL_FAILED_OLDER_SDK" => Android,
                "INSTALL_FAILED_INSUFFICIENT_STORAGE" => Storage,
                "INSTALL_FAILED_VERSION_DOWNGRADE" => Downgrade,
                _ => Failed,
            };
        return run.ExitCode == 0 && run.Output.Split('\n').Any(line => line.Trim() == "Success") ? Ok : Failed;
    }

    /// <summary>The app code of an installation word (<see cref="InstallCode"/>, <see cref="Unavailable"/>); null for
    /// "ok". A downgrade (the phone has a newer app than this EmberDeck) is "E-APP-INSTALL-FAILED": the app state says
    /// "newer".</summary>
    public static string? ErrorCode(string installCode) => installCode switch
    {
        Ok => null,
        Unavailable => AndroidAppCodes.Missing,
        Restricted => AndroidAppCodes.InstallRestricted,
        Verify => AndroidAppCodes.InstallVerify,
        Signature => AndroidAppCodes.InstallSignature,
        Android => AndroidAppCodes.InstallAndroid,
        Storage => AndroidAppCodes.InstallStorage,
        Timeout => AndroidAppCodes.InstallTimeout,
        _ => AndroidAppCodes.InstallFailed,
    };

    /* ---------------- opening ---------------- */

    /// <summary>The arguments that open the app on the device with this serial: "-s &lt;serial&gt; shell am start -n
    /// io.github.morty8170.emberdeck/.OpenFromPc -a io.github.morty8170.emberdeck.OPEN --es url &lt;url&gt; [--es lan
    /// &lt;lan&gt;] [--es vpn &lt;vpn&gt;]" – the explicit component, never a VIEW intent. adb joins "shell" arguments into
    /// one command line on the device, so only EmberDeck's own forms get there: <paramref name="url"/> exactly
    /// <see cref="AdbBridge.PairUrlPattern"/>, <paramref name="lan"/> exactly "http://&lt;RFC-1918 IPv4&gt;:&lt;port&gt;/"
    /// (<see cref="ValidLan"/>), <paramref name="vpn"/> (the remote access's "Adresse für unterwegs", app 1.1) exactly
    /// "http://&lt;100.64/10 IPv4&gt;:&lt;port&gt;/" or "http://&lt;name&gt;.ts.net:&lt;port&gt;/" (<see cref="ValidVpn"/>),
    /// the serial as adb lists a device on the cable. An app before 1.1 ignores the extra "vpn".</summary>
    /// <exception cref="ArgumentException">Anything else.</exception>
    public static IReadOnlyList<string> OpenArgs(string serial, string url, string? lan, string? vpn = null)
    {
        if (serial is null || !AdbBridge.ValidSerial(serial) || !AdbBridge.OnCable(serial)) throw new ArgumentException("Not a device on the cable.", nameof(serial));
        if (url is null || !AdbBridge.PairUrlPattern().IsMatch(url)) throw new ArgumentException("Not EmberDeck's pairing address.", nameof(url));
        return LaunchArgs(serial, url, lan, vpn);
    }

    /// <summary>The arguments that give an app that is paired already the PC's present Wi-Fi address (and the address for on
    /// the road): as <see cref="OpenArgs"/>, but with EmberDeck's plain cable address "http://127.0.0.1:&lt;port&gt;/", so
    /// there is no pairing code and no trust with it. The app keeps its key and takes the cable only after its own proof, as
    /// on any other start (android MainActivity.handleIntent). <paramref name="lan"/> is needed: an opening without one tells
    /// the app that there is no Wi-Fi way.</summary>
    /// <exception cref="ArgumentException">Anything that is not EmberDeck's own form.</exception>
    public static IReadOnlyList<string> AddressArgs(string serial, int port, string lan, string? vpn = null)
    {
        if (serial is null || !AdbBridge.ValidSerial(serial) || !AdbBridge.OnCable(serial)) throw new ArgumentException("Not a device on the cable.", nameof(serial));
        if (!RemoteConfig.ValidPort(port)) throw new ArgumentException("Invalid port.", nameof(port));
        if (lan is null) throw new ArgumentException("No Wi-Fi address.", nameof(lan));
        return LaunchArgs(serial, "http://127.0.0.1:" + port.ToString(CultureInfo.InvariantCulture) + "/", lan, vpn);
    }

    /// <summary>The arguments that start the app as its icon does, without any value of EmberDeck's: it connects with what it
    /// has stored.</summary>
    /// <exception cref="ArgumentException">Not a device on the cable.</exception>
    public static IReadOnlyList<string> RestartArgs(string serial)
    {
        if (serial is null || !AdbBridge.ValidSerial(serial) || !AdbBridge.OnCable(serial)) throw new ArgumentException("Not a device on the cable.", nameof(serial));
        return ["-s", serial, "shell", "am", "start", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-n", Package + "/.MainActivity"];
    }

    /// <summary>Whether the version name <paramref name="installed"/> is lower than <paramref name="shipped"/> by its up to
    /// four numbers ("1.0.9" is lower than "1.1.0"; a missing number is 0, a part after "-" or "+" does not count). False when
    /// one of them is no <see cref="ValidVersionName"/>.</summary>
    public static bool Older(string? installed, string? shipped)
    {
        if (!ValidVersionName(installed) || !ValidVersionName(shipped)) return false;
        static long[] Numbers(string name) =>
            [.. name.Split('-', '+')[0].Split('.').Select(n => long.TryParse(n, NumberStyles.None, CultureInfo.InvariantCulture, out var value) ? value : 0).Concat([0, 0, 0, 0]).Take(4)];
        return Numbers(installed!).AsSpan().SequenceCompareTo(Numbers(shipped!)) < 0;
    }

    /// <summary>"am start" of the app's entrance with EmberDeck's addresses (<paramref name="url"/> checked by the caller).</summary>
    private static List<string> LaunchArgs(string serial, string url, string? lan, string? vpn)
    {
        if (lan != null && !ValidLan(lan)) throw new ArgumentException("Not a private Wi-Fi address of EmberDeck.", nameof(lan));
        if (vpn != null && !ValidVpn(vpn)) throw new ArgumentException("Not a VPN address of EmberDeck.", nameof(vpn));
        List<string> args = ["-s", serial, "shell", "am", "start", "-n", Component, "-a", OpenAction, "--es", "url", url];
        if (lan != null) args.AddRange(["--es", "lan", lan]);
        if (vpn != null) args.AddRange(["--es", "vpn", vpn]);
        return args;
    }

    /// <summary>"http://&lt;IPv4&gt;:&lt;port&gt;/" with an address of 100.64/10 (the tailnet's, written without leading
    /// zeros) or "http://&lt;machine&gt;.&lt;tailnet&gt;.ts.net:&lt;port&gt;/" (lower case,
    /// RemoteSecurity.NormalizeTailnetName), and a port of 1024–65535 – nothing else (no user info, path, query or IPv6).</summary>
    public static bool ValidVpn(string vpn)
    {
        if (vpn is null || VpnPattern().Match(vpn) is not { Success: true } m) return false;
        if (!int.TryParse(m.Groups["port"].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var port) || !RemoteConfig.ValidPort(port)) return false;
        var host = m.Groups["host"].Value;
        if (System.Text.RegularExpressions.Regex.IsMatch(host, @"^[0-9.]+\z"))
        {
            var octets = host.Split('.');
            if (octets.Length != 4 || octets.Any(o => o.Length is 0 or > 3 || (o.Length > 1 && o[0] == '0'))) return false;
            var bytes = octets.Select(o => int.Parse(o, NumberStyles.None, CultureInfo.InvariantCulture)).ToArray();
            return bytes.All(b => b <= 255) && bytes[0] == 100 && (bytes[1] & 0xC0) == 64;
        }
        return RemoteSecurity.NormalizeTailnetName(host) == host;
    }

    /// <summary>The app's VPN address of the remote access's listener: "http://&lt;tailnet IPv4&gt;:&lt;port&gt;/" while it
    /// listens on one (<see cref="ValidVpn"/>), else null (an IPv6-only tailnet address is not passed on).</summary>
    public static string? VpnFor(RemoteBinding? binding)
    {
        if (binding is null || !binding.Vpn || binding.Loopback || binding.Address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork) return null;
        var vpn = "http://" + binding.Address + ":" + binding.Port.ToString(CultureInfo.InvariantCulture) + "/";
        return ValidVpn(vpn) ? vpn : null;
    }

    /// <summary>"http://&lt;IPv4&gt;:&lt;port&gt;/" with an address of 10/8, 172.16/12 or 192.168/16 (written without
    /// leading zeros) and a port of 1024–65535 – nothing else.</summary>
    public static bool ValidLan(string lan)
    {
        if (lan is null || LanPattern().Match(lan) is not { Success: true } m) return false;
        if (!int.TryParse(m.Groups["port"].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var port) || !RemoteConfig.ValidPort(port)) return false;
        var octets = m.Groups["ip"].Value.Split('.');
        if (octets.Any(o => o.Length > 1 && o[0] == '0')) return false;
        var bytes = octets.Select(o => int.Parse(o, NumberStyles.None, CultureInfo.InvariantCulture)).ToArray();
        if (bytes.Any(b => b > 255)) return false;
        return bytes[0] == 10 || (bytes[0] == 172 && bytes[1] is >= 16 and <= 31) || (bytes[0] == 192 && bytes[1] == 168);
    }

    /// <summary>The app's Wi-Fi address of the LAN listener: "http://&lt;address&gt;:&lt;port&gt;/" when it listens on a
    /// private IPv4 address (<see cref="ValidLan"/>), else null (the app then knows only the cable).</summary>
    public static string? LanFor(RemoteBinding? binding)
    {
        if (binding is null || binding.Loopback || binding.Address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork) return null;
        var lan = "http://" + binding.Address + ":" + binding.Port.ToString(CultureInfo.InvariantCulture) + "/";
        return ValidLan(lan) ? lan : null;
    }

    /* ---------------- on a device ---------------- */

    /// <summary>The version code of the app on the device (0: installed, version not shown), or null when it is not
    /// installed, the device is not ready on the cable or the package manager did not answer.</summary>
    public async Task<int?> InstalledAsync(string serial) => (await QueryAsync(serial, CancellationToken.None).ConfigureAwait(false)).Version;

    /// <summary>The package manager's answer: <c>Known</c> false when it could not be asked or did not answer.
    /// <paramref name="listedNow"/>: the round asks for a device it has just listed on the cable (not published yet).</summary>
    private async Task<(bool Known, int? Version)> QueryAsync(string serial, CancellationToken cancel, bool listedNow = false)
    {
        if (!(listedNow ? AdbBridge.ValidSerial(serial) && AdbBridge.OnCable(serial) : Ready(serial))) return (false, null);
        var run = await CallAsync(["-s", serial, "shell", "cmd", "package", "list", "packages", "--show-versioncode", Package], cancel).ConfigureAwait(false);
        if (run is not { ExitCode: 0 }) return (false, null);
        return (true, ParseInstalledVersion(run.Output));
    }

    /// <summary>The version name of the app on the device ("dumpsys package"), or null.</summary>
    private async Task<string?> NameAsync(string serial, CancellationToken cancel)
    {
        var run = await CallAsync(["-s", serial, "shell", "dumpsys", "package", Package], cancel).ConfigureAwait(false);
        return run is { ExitCode: 0 } ? ParseInstalledName(run.Output) : null;
    }

    /// <summary>Installs or updates the app ("install -r") on a device ready on the cable: the APK is opened and its
    /// checksum checked from the held file first (<see cref="Unavailable"/> when there is none that matches – nothing runs),
    /// then adb installs it within <see cref="InstallTimeout"/>. The answer as an <see cref="InstallCode"/> word; "failed"
    /// without any call for a device that is not ready on the cable. While it runs the device's state is "installing" and a
    /// second call for the same device gets the same answer (one installation per device). A success makes the state
    /// "current" (Android said "Success") and ends a failure; a failure is kept for this version of the APK (the automatic
    /// update does not try it again on this device). An installation cut by the stop of the USB mode counts as neither.</summary>
    public Task<string> InstallAsync(string serial)
    {
        if (!Ready(serial)) return Task.FromResult(Failed);
        if (Apk is null) return Task.FromResult(Unavailable);
        // Asked before the installation starts: Android ends the running app with it.
        var shown = _onScreen?.Invoke(serial) == true;
        TaskCompletionSource<string> done;
        CancellationToken token;
        lock (_gate)
        {
            if (_installs.TryGetValue(serial, out var running)) return running;
            done = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
            _installs[serial] = done.Task;
            token = _stop.Token;
        }
        Raise();
        RunInstallAsync(serial, token, done, shown).Forget("remote-app-install");
        return done.Task;
    }

    private async Task RunInstallAsync(string serial, CancellationToken token, TaskCompletionSource<string> done, bool shown)
    {
        Interlocked.Increment(ref Attempts);
        var code = Failed;
        try { code = await InstallOnceAsync(serial, token).ConfigureAwait(false); }
        catch (OperationCanceledException) { /* cut by the stop: neither success nor failure */ }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Info(Area, "install: " + ex.GetType().Name); }
        finally
        {
            var cut = token.IsCancellationRequested;
            lock (_gate)
            {
                _installs.Remove(serial);
                if (!cut && Apk is { } apk)
                {
                    if (code == Ok)
                    {
                        _failures.Remove(serial);
                        _seen[serial] = new Seen(true, apk.VersionCode, apk.VersionName, _now());
                    }
                    // No APK that passes its check, or adb could not run it: nothing happened on the device, so no failure
                    // of this version (review M2); a broken APK stops the automatic update by itself (I1). A refused
                    // downgrade is no failure either: the phone has a newer app, and the state says "newer" (review RA M-5).
                    else if (code is not (Unavailable or NotRun or Downgrade))
                    {
                        if (_failures.Count >= FailuresKept && !_failures.ContainsKey(serial)) _failures.Remove(_failures.Keys.First());
                        _failures[serial] = (apk.VersionCode, ErrorCode(code) ?? AndroidAppCodes.InstallFailed);
                    }
                    // The version read before is out of date (a newer app landed meanwhile): read the phone again in the
                    // next round, and no automatic update before that (review FRA-M5).
                    if (code == Downgrade && _seen.TryGetValue(serial, out var stale)) _seen[serial] = stale with { At = ReadAgain };
                }
            }
            Log.Info(Area, "install: " + (cut ? "stopped" : code));
            Raise();
            done.TrySetResult(code);
        }
        if (shown && code == Ok && Ready(serial)) await LaunchAsync("start again", RestartArgs(serial)).ConfigureAwait(false);
    }

    private async Task<string> InstallOnceAsync(string serial, CancellationToken token)
    {
        if (Apk is not { } shipped) return Unavailable;
        using var held = OpenVerified(shipped);
        // The file changed or went away after EmberDeck started: no device gets it, and nothing tries again by itself.
        lock (_gate) _apkBroken = held == null;
        if (held == null) return Unavailable;
        AdbRun? run;
        try { run = await _call(["-s", serial, "install", "-r", shipped.Path], token).ConfigureAwait(false); }
        catch (TimeoutException) { return Timeout; }
        return run is null ? NotRun : InstallCode(run);
    }

    /// <summary>Opens the app on a device ready on the cable whose adb reverse rule stands (only then is its 127.0.0.1
    /// EmberDeck's), with EmberDeck's pairing address and, when given, its Wi-Fi address (<see cref="OpenArgs"/>). False
    /// when the device is not there, an address is not EmberDeck's own form (nothing runs), the call failed or Android said
    /// it could not ("Error: …", for example the app is not installed). True only means Android took the intent.</summary>
    public async Task<bool> OpenAsync(string serial, string url, string? lan, string? vpn = null)
    {
        if (!Ready(serial) || !_forwarded(serial)) return false;
        IReadOnlyList<string> args;
        try { args = OpenArgs(serial, url, lan, vpn); }
        catch (ArgumentException) { Log.Info(Area, "open: refused"); return false; }
        return await LaunchAsync("open", args).ConfigureAwait(false);
    }

    /// <summary>Gives the paired app on a device ready on the cable, whose adb reverse rule stands, the PC's present Wi-Fi
    /// address (<see cref="AddressArgs"/>). True only means Android took the intent.</summary>
    public async Task<bool> GiveAddressAsync(string serial, int port, string lan, string? vpn = null)
    {
        if (!Ready(serial) || !_forwarded(serial)) return false;
        IReadOnlyList<string> args;
        try { args = AddressArgs(serial, port, lan, vpn); }
        catch (ArgumentException) { Log.Info(Area, "address: refused"); return false; }
        return await LaunchAsync("address", args).ConfigureAwait(false);
    }

    private async Task<bool> LaunchAsync(string what, IReadOnlyList<string> args)
    {
        var run = await CallAsync(args, CancellationToken.None).ConfigureAwait(false);
        var started = run is { ExitCode: 0 } && !run.Output.Contains("Error", StringComparison.Ordinal) && !run.Error.Contains("Error", StringComparison.Ordinal);
        Log.Info(Area, what + ": " + (started ? "intent ok" : "failed"));
        return started;
    }

    /// <summary>Removes the app from a device ready on the cable ("uninstall"; its pairing on the phone goes with it). True
    /// when Android said "Success".</summary>
    public async Task<bool> RemoveAsync(string serial)
    {
        if (!Ready(serial)) return false;
        var run = await CallAsync(["-s", serial, "uninstall", Package], CancellationToken.None).ConfigureAwait(false);
        var removed = run is { ExitCode: 0 } && run.Output.Split('\n').Any(line => line.Trim() == "Success");
        Log.Info(Area, "remove: " + (removed ? "ok" : "failed"));
        if (removed)
        {
            // Gone from the device: "missing", and the other app's signature failure is over.
            lock (_gate)
            {
                _seen[serial] = new Seen(true, null, null, _now());
                _failures.Remove(serial);
            }
            Raise();
        }
        return removed;
    }

    /// <summary>The serial is EmberDeck's own reading of adb's list, on the cable, and ready right now.</summary>
    private bool Ready(string serial) => serial != null && AdbBridge.ValidSerial(serial) && AdbBridge.OnCable(serial) && _ready(serial);

    /// <summary>A short call; a timeout of it counts as no answer.</summary>
    private async Task<AdbRun?> CallAsync(IReadOnlyList<string> args, CancellationToken cancel)
    {
        try { return await _call(args, cancel).ConfigureAwait(false); }
        catch (TimeoutException) { return null; }
    }

    [GeneratedRegex(@"Failure \[([A-Z_]{1,64})")]
    private static partial Regex FailurePattern();

    /// <summary>"\z", not "$": "$" also matches before a final line break.</summary>
    [GeneratedRegex(@"^(?=[0-9A-Za-z.+\-]{1,32}\z)[0-9]+(\.[0-9]+){0,3}([-+][0-9A-Za-z.]+)?\z")]
    private static partial Regex VersionNamePattern();

    /// <summary>"\z", not "$": "$" also matches before a final line break.</summary>
    [GeneratedRegex(@"^http://(?<ip>[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}):(?<port>[0-9]{4,5})/\z")]
    private static partial Regex LanPattern();

    /// <summary>A host of digits and dots or of lower-case DNS letters, a port without leading zeros; "\z", not "$".</summary>
    [GeneratedRegex(@"^http://(?<host>[a-z0-9.-]{1,253}):(?<port>[1-9][0-9]{3,4})/\z")]
    private static partial Regex VpnPattern();
}
