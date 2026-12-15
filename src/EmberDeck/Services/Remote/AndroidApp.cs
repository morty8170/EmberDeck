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
}

/// <summary>The adb side looks after the EmberDeck app on the devices on the cable (AdbBridge): with the APK of this build,
/// or null when this build has none (or its checksum does not match: state "unavailable").</summary>
public sealed record AndroidAppSupport(AndroidAppPackage? Shipped);

/// <summary>
/// The fixed codes of the EmberDeck app (vocabulary of the app state, the diagnosis, "Problem melden" and the
/// documentation). The installation codes come from EmberDeck (adb's answer), the last four from the app itself: it keeps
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
    /// <summary>The phone's Android System WebView is too old for the page.</summary>
    public const string WebViewOld = "E-APP-WEBVIEW-OLD";
    /// <summary>The WebView's renderer ended (crash or memory); the app started it again.</summary>
    public const string Renderer = "E-APP-RENDERER";
    /// <summary>The app was started without a PC it knows (no pairing yet).</summary>
    public const string NoPc = "E-APP-NO-PC";

    public static readonly IReadOnlyList<string> All =
    [
        Missing, InstallRestricted, InstallVerify, InstallSignature, InstallAndroid, InstallStorage, InstallTimeout, InstallFailed,
        Unreachable, WebViewOld, Renderer, NoPc,
    ];

    /// <summary>The codes the app reports itself (through the phone page's start report, RemotePhoneReport).</summary>
    public static readonly IReadOnlyList<string> Reported = [Unreachable, WebViewOld, Renderer, NoPc];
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
    /// <summary>The app's only activity, as "am start -n" names it.</summary>
    public const string Component = Package + "/.MainActivity";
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
    public const string ShaKey = "AndroidApkSha256", VersionKey = "AndroidAppVersionCode";
    private const long ApkLimit = 64L * 1024 * 1024;
    private const string Area = "remote-app";

    private readonly Func<string, bool> _ready;
    private readonly Func<string, bool> _forwarded;
    private readonly Func<IReadOnlyList<string>, CancellationToken, Task<AdbRun?>> _call;

    /// <param name="shipped">The APK of this build, or null (none, or its checksum did not match).</param>
    /// <param name="ready">The serial is listed by adb right now, on the cable, in state "device".</param>
    /// <param name="forwarded">Ready, and EmberDeck's own adb reverse rule stands for it (the app's localhost is EmberDeck).</param>
    /// <param name="call">One adb call through the adb side (null: adb could not run it; <see cref="TimeoutException"/>: no
    /// answer in time).</param>
    internal AndroidApp(AndroidAppPackage? shipped, Func<string, bool> ready, Func<string, bool> forwarded, Func<IReadOnlyList<string>, CancellationToken, Task<AdbRun?>> call)
    {
        Apk = shipped;
        _ready = ready;
        _forwarded = forwarded;
        _call = call;
    }

    /// <summary>The APK of this build, or null.</summary>
    public AndroidAppPackage? Apk { get; }

    /* ---------------- the shipped APK ---------------- */

    /// <summary>The APK of this EmberDeck in <paramref name="baseDir"/> (android\EmberDeck.apk), checked against the checksum
    /// and version code the build embedded (<see cref="ShaKey"/>, <see cref="VersionKey"/>); null when the build has none,
    /// the file is missing or its checksum differs (state "unavailable", code E-APP-MISSING).</summary>
    public static AndroidAppPackage? Shipped(string baseDir) => Shipped(baseDir, Metadata(ShaKey), Metadata(VersionKey));

    /// <summary><see cref="Shipped(string)"/> with the expected checksum and version code given (tests).</summary>
    internal static AndroidAppPackage? Shipped(string baseDir, string? sha256, string? versionCode)
    {
        if (string.IsNullOrEmpty(baseDir) || sha256 is not { Length: 64 } || !sha256.All(char.IsAsciiHexDigit)
            || !int.TryParse(versionCode, NumberStyles.None, CultureInfo.InvariantCulture, out var version) || version < 1)
        {
            Log.Info(Area, "apk: not in this build");
            return null;
        }
        var package = new AndroidAppPackage(Path.GetFullPath(Path.Combine(baseDir, ApkFolder, ApkName)), version) { Sha256 = sha256.ToLowerInvariant() };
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
    /// io.github.morty8170.emberdeck/.MainActivity -a io.github.morty8170.emberdeck.OPEN --es url &lt;url&gt; [--es lan
    /// &lt;lan&gt;]" – the explicit component, never a VIEW intent. adb joins "shell" arguments into one command line on
    /// the device, so only EmberDeck's own forms get there: <paramref name="url"/> exactly
    /// <see cref="AdbBridge.PairUrlPattern"/>, <paramref name="lan"/> exactly "http://&lt;RFC-1918 IPv4&gt;:&lt;port&gt;/"
    /// (<see cref="ValidLan"/>), the serial as adb lists a device on the cable.</summary>
    /// <exception cref="ArgumentException">Anything else.</exception>
    public static IReadOnlyList<string> OpenArgs(string serial, string url, string? lan)
    {
        if (serial is null || !AdbBridge.ValidSerial(serial) || !AdbBridge.OnCable(serial)) throw new ArgumentException("Not a device on the cable.", nameof(serial));
        if (url is null || !AdbBridge.PairUrlPattern().IsMatch(url)) throw new ArgumentException("Not EmberDeck's pairing address.", nameof(url));
        if (lan != null && !ValidLan(lan)) throw new ArgumentException("Not a private Wi-Fi address of EmberDeck.", nameof(lan));
        List<string> args = ["-s", serial, "shell", "am", "start", "-n", Component, "-a", OpenAction, "--es", "url", url];
        if (lan != null) args.AddRange(["--es", "lan", lan]);
        return args;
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

    /// <summary>The package manager's answer: <c>Known</c> false when it could not be asked or did not answer.</summary>
    private async Task<(bool Known, int? Version)> QueryAsync(string serial, CancellationToken cancel)
    {
        if (!Ready(serial)) return (false, null);
        var run = await CallAsync(["-s", serial, "shell", "cmd", "package", "list", "packages", "--show-versioncode", Package], cancel).ConfigureAwait(false);
        if (run is not { ExitCode: 0 }) return (false, null);
        return (true, ParseInstalledVersion(run.Output));
    }

    /// <summary>Installs or updates the app ("install -r") on a device ready on the cable: the APK is opened and its
    /// checksum checked from the held file first (<see cref="Unavailable"/> when there is none that matches – nothing runs),
    /// then adb installs it within <see cref="InstallTimeout"/>. The answer as an <see cref="InstallCode"/> word; "failed"
    /// without any call for a device that is not ready on the cable.</summary>
    public async Task<string> InstallAsync(string serial)
    {
        if (!Ready(serial)) return Failed;
        if (Apk is not { } shipped) return Unavailable;
        using var held = OpenVerified(shipped);
        if (held == null) return Unavailable;
        string code;
        try { code = InstallCode(await _call(["-s", serial, "install", "-r", shipped.Path], CancellationToken.None).ConfigureAwait(false) ?? new AdbRun(-1, "", "")); }
        catch (TimeoutException) { code = Timeout; }
        Log.Info(Area, "install: " + code);
        return code;
    }

    /// <summary>Opens the app on a device ready on the cable whose adb reverse rule stands (only then is its localhost
    /// EmberDeck's), with EmberDeck's pairing address and, when given, its Wi-Fi address (<see cref="OpenArgs"/>). False
    /// when the device is not there, an address is not EmberDeck's own form (nothing runs), the call failed or Android said
    /// it could not ("Error: …", for example the app is not installed). True only means Android took the intent.</summary>
    public async Task<bool> OpenAsync(string serial, string url, string? lan)
    {
        if (!Ready(serial) || !_forwarded(serial)) return false;
        IReadOnlyList<string> args;
        try { args = OpenArgs(serial, url, lan); }
        catch (ArgumentException) { Log.Info(Area, "open: refused"); return false; }
        var run = await CallAsync(args, CancellationToken.None).ConfigureAwait(false);
        var opened = run is { ExitCode: 0 } && !run.Output.Contains("Error", StringComparison.Ordinal) && !run.Error.Contains("Error", StringComparison.Ordinal);
        Log.Info(Area, "open: " + (opened ? "intent ok" : "failed"));
        return opened;
    }

    /// <summary>Removes the app from a device ready on the cable ("uninstall"; its pairing on the phone goes with it). True
    /// when Android said "Success".</summary>
    public async Task<bool> RemoveAsync(string serial)
    {
        if (!Ready(serial)) return false;
        var run = await CallAsync(["-s", serial, "uninstall", Package], CancellationToken.None).ConfigureAwait(false);
        var removed = run is { ExitCode: 0 } && run.Output.Split('\n').Any(line => line.Trim() == "Success");
        Log.Info(Area, "remove: " + (removed ? "ok" : "failed"));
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
    [GeneratedRegex(@"^http://(?<ip>[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}):(?<port>[0-9]{4,5})/\z")]
    private static partial Regex LanPattern();
}
