using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The EmberDeck app on Android over the USB cable (AndroidApp, Android app plan lane L2): the APK this EmberDeck
/// ships only with its checksum, the version on the phone read from the package manager, install answers turned into
/// fixed codes, the app opened only by its explicit component with EmberDeck's own addresses, and never anything for a
/// device in the network. adb is a fake run like in AdbBridgeTests; no emulator, no real adb.</summary>
public sealed class AndroidAppTests : IDisposable
{
    private const int Port = 47823;
    private const string Folder = @"C:\Tools\platform-tools";
    private const string PairUrl = "http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv";
    private static readonly DateTimeOffset T0 = new(2026, 12, 15, 12, 0, 0, TimeSpan.Zero);

    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-android-app-" + Guid.NewGuid().ToString("N"));
    private DateTimeOffset _now = T0;

    public AndroidAppTests() => Directory.CreateDirectory(_dir);

    public void Dispose()
    {
        try { Directory.Delete(_dir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    /* ---------------- fakes ---------------- */

    /// <summary>adb on PATH, as AdbBridgeTests builds it.</summary>
    private sealed class FakeEnv : IAdbEnvironment
    {
        public readonly Dictionary<string, string> Vars = new(StringComparer.OrdinalIgnoreCase) { ["PATH"] = Folder };
        public readonly Dictionary<string, string> Files = new(StringComparer.OrdinalIgnoreCase);
        public FakeEnv() { foreach (var file in AdbLocator.Files) Files[Path.Combine(Folder, file)] = "content-" + file; }
        public string? GetVariable(string name) => Vars.GetValueOrDefault(name);
        public bool FileExists(string path) => Files.ContainsKey(path);
        public Stream OpenRead(string path) => new MemoryStream(Encoding.UTF8.GetBytes(Files[path]));
        public IEnumerable<KeyValuePair<string, string?>> Variables() => Vars.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value));
        public Process? Start(ProcessStartInfo info) => throw new InvalidOperationException("The tests never start a process.");
    }

    /// <summary>The fake adb: "devices -l" lists <see cref="Devices"/>; every reverse rule is set; the package manager says
    /// <see cref="Installed"/> per serial; "install" answers with <see cref="InstallAnswer"/> (or throws
    /// <see cref="InstallThrows"/>); "am start" and "uninstall" succeed. Records every call.</summary>
    private sealed class FakeAdb
    {
        private readonly List<string> _calls = [];
        public string Devices = "List of devices attached\n";
        public readonly Dictionary<string, int> Installed = new(StringComparer.Ordinal);
        public AdbRun InstallAnswer = new(0, "Performing Streamed Install\nSuccess\n", "");
        public Exception? InstallThrows;
        public Func<string, AdbRun?> Answer = _ => null;

        public Task<AdbRun> Run(AdbTool tool, IReadOnlyList<string> args, CancellationToken cancel)
        {
            var line = string.Join(' ', args);
            lock (_calls) _calls.Add(line);
            if (Answer(line) is { } scripted) return Task.FromResult(scripted);
            if (line == "devices -l") return Task.FromResult(new AdbRun(0, Devices, ""));
            var serial = args.Count > 1 && args[0] == "-s" ? args[1] : "";
            if (line.Contains(" shell cmd package list packages ", StringComparison.Ordinal))
                return Task.FromResult(new AdbRun(0, Installed.TryGetValue(serial, out var code) ? $"package:{AndroidApp.Package} versionCode:{code}\n" : "", ""));
            if (line.EndsWith(" shell dumpsys package " + AndroidApp.Package, StringComparison.Ordinal))
                return Task.FromResult(new AdbRun(0, Installed.TryGetValue(serial, out var named) ? Dumpsys(named, Name(named)) : "", ""));
            if (line.Contains(" install -r ", StringComparison.Ordinal))
            {
                if (InstallThrows != null) throw InstallThrows;
                return Task.FromResult(InstallAnswer);
            }
            if (line.Contains(" am start ", StringComparison.Ordinal)) return Task.FromResult(new AdbRun(0, "Starting: Intent { cmp=" + AndroidApp.Component + " }\n", ""));
            if (line.EndsWith(" uninstall " + AndroidApp.Package, StringComparison.Ordinal)) return Task.FromResult(new AdbRun(0, "Success\n", ""));
            return Task.FromResult(new AdbRun(0, "", ""));
        }

        public List<string> Taken() { lock (_calls) return [.. _calls]; }
        public int Count(Func<string, bool> which) { lock (_calls) return _calls.Count(which); }
    }

    /// <summary>The version name the fakes give a version code (android/version.properties: versionName).</summary>
    private static string Name(int code) => "1.0." + code.ToString(System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>The app state with the version names the fakes give (R16: "Version 1.0.3" instead of a bare code).</summary>
    private static AndroidAppState S(string state, int? installed, int shipped, string? code) =>
        new(state, installed, shipped, code) { InstalledName = installed is > 0 ? Name(installed.Value) : null, ShippedName = shipped > 0 ? Name(shipped) : null };

    /// <summary>What "dumpsys package io.github.morty8170.emberdeck" prints for the app (shortened, as Android 14 writes it).</summary>
    private static string Dumpsys(int code, string name) =>
        "Activity Resolver Table:\n  Non-Data Actions:\n      io.github.morty8170.emberdeck.OPEN:\n        2b1c3d4 io.github.morty8170.emberdeck/.MainActivity filter 5e6f7a8\n\n" +
        "Key Set Manager:\n  [io.github.morty8170.emberdeck]\n      Signing KeySets: 61\n\n" +
        "Packages:\n  Package [io.github.morty8170.emberdeck] (9f8e7d6):\n    appId=10234\n    pkg=Package{1a2b3c4 io.github.morty8170.emberdeck}\n" +
        "    codePath=/data/app/~~AbCdEf==/io.github.morty8170.emberdeck-XyZ==\n    resourcePath=/data/app/~~AbCdEf==/io.github.morty8170.emberdeck-XyZ==\n" +
        $"    primaryCpuAbi=null\n    versionCode={code} minSdk=29 targetSdk=35\n    minExtensionVersions=[]\n    versionName={name}\n" +
        "    usesNonSdkApi=false\n    splits=[base]\n    apkSigningVersion=2\n    flags=[ HAS_CODE ALLOW_CLEAR_USER_DATA ]\n" +
        "    timeStamp=2026-12-15 12:00:00\n    lastUpdateTime=2026-12-15 12:00:01\n    installerPackageName=null\n\n" +
        "Queries:\n  system apps queryable: false\n";

    /// <summary>An IPv4 address from its numbers (the repository keeps no private address as text: the privacy scanner).</summary>
    private static string Ip(params int[] octets) => string.Join('.', octets);

    /// <summary>The app's Wi-Fi address of a server on <paramref name="address"/>.</summary>
    private static string Lan(string address, int port = Port) => "http://" + address + ":" + port.ToString(System.Globalization.CultureInfo.InvariantCulture) + "/";

    /// <summary>{home} → a private 192.168 network (three numbers), {ten} → 10.0.0.</summary>
    private static string Private(string template) => template.Replace("{home}", Ip(192, 168, 1), StringComparison.Ordinal).Replace("{ten}", Ip(10, 0, 0), StringComparison.Ordinal);

    private static string List(params (string Serial, string State)[] devices) =>
        "List of devices attached\n" + string.Concat(devices.Select(d => $"{d.Serial,-22} {d.State} usb:1-1 product:x model:Demo_Pixel device:x transport_id:1\n")) + "\n";

    /// <summary>An APK file of this test (any bytes) and the package as this EmberDeck would ship it.</summary>
    private AndroidAppPackage Apk(int versionCode = 3, string content = "apk-bytes")
    {
        var folder = Path.Combine(_dir, "android");
        Directory.CreateDirectory(folder);
        var path = Path.Combine(folder, "EmberDeck.apk");
        File.WriteAllText(path, content);
        var sha = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(content)));
        return AndroidApp.Shipped(_dir, sha, versionCode.ToString(System.Globalization.CultureInfo.InvariantCulture), Name(versionCode))!;
    }

    private AdbBridge Bridge(FakeAdb adb, AndroidAppPackage? shipped) =>
        new(new AdbLocator(new FakeEnv()), null, Port, adb.Run, () => _now, new AndroidAppSupport(shipped));

    /* ---------------- Task 2.1 ---------------- */

    [Fact]
    public void ParsesVersionCode()
    {
        Assert.Equal(3, AndroidApp.ParseInstalledVersion("package:io.github.morty8170.emberdeck versionCode:3"));
        Assert.Equal(12, AndroidApp.ParseInstalledVersion("package:com.example.other versionCode:7\r\npackage:io.github.morty8170.emberdeck versionCode:12\r\n"));
    }

    [Fact]
    public void MissingPackageGivesNull()
    {
        Assert.Null(AndroidApp.ParseInstalledVersion(""));
        Assert.Null(AndroidApp.ParseInstalledVersion("package:com.example.other versionCode:7\n"));
        // The package manager filters by text: a package whose name only starts like the app's is another app.
        Assert.Null(AndroidApp.ParseInstalledVersion("package:io.github.morty8170.emberdeck.debug versionCode:9\n"));
        Assert.Null(AndroidApp.ParseInstalledVersion("package:io.github.morty8170.emberdeckx versionCode:9\n"));
        Assert.Null(AndroidApp.ParseInstalledVersion("versionCode:9 package:io.github.morty8170.emberdeck\n"));
    }

    [Theory]
    [InlineData(0, "Performing Streamed Install\nSuccess\n", "", "ok")]
    [InlineData(1, "Performing Streamed Install\n", "adb: failed to install x.apk: Failure [INSTALL_FAILED_USER_RESTRICTED: Install canceled by user]\n", "restricted")]
    [InlineData(1, "", "adb: failed to install x.apk: Failure [INSTALL_FAILED_VERIFICATION_FAILURE]\n", "verify")]
    [InlineData(1, "", "adb: failed to install x.apk: Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package io.github.morty8170.emberdeck signatures do not match newer version; ignoring!]\n", "signature")]
    [InlineData(1, "", "adb: failed to install x.apk: Failure [INSTALL_FAILED_OLDER_SDK: Failed parse during installPackageLI]\n", "android")]
    [InlineData(1, "", "adb: failed to install x.apk: Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]\n", "storage")]
    [InlineData(1, "", "adb: failed to install x.apk: Failure [INSTALL_FAILED_VERSION_DOWNGRADE]\n", "downgrade")]
    // Older adb writes the failure on stdout.
    [InlineData(0, "Failure [INSTALL_FAILED_USER_RESTRICTED]\n", "", "restricted")]
    [InlineData(1, "", "adb: failed to install x.apk: Failure [INSTALL_FAILED_INTERNAL_ERROR]\n", "failed")]
    [InlineData(1, "", "error: device offline\n", "failed")]
    // "Success" only counts on a run that ended well and as a line of its own.
    [InlineData(1, "Success\n", "", "failed")]
    [InlineData(0, "NoSuccess\n", "", "failed")]
    public void InstallCodes(int exit, string output, string error, string code)
    {
        Assert.Equal(code, AndroidApp.InstallCode(new AdbRun(exit, output, error)));
    }

    [Fact]
    public void InstallCode_without_an_answer_in_time_is_timeout()
    {
        Assert.Equal("timeout", AndroidApp.InstallCode(null));
        Assert.Equal(TimeSpan.FromSeconds(120), AndroidApp.InstallTimeout);
        // The real adb run waits that long only for an installation; every other call keeps its short limit.
        Assert.Equal(AndroidApp.InstallTimeout, AdbBridge.TimeoutFor(["-s", "TEST0001", "install", "-r", @"C:\x.apk"]));
        Assert.Equal(AdbBridge.CallTimeout, AdbBridge.TimeoutFor(["-s", "TEST0001", "uninstall", AndroidApp.Package]));
        Assert.Equal(AdbBridge.CallTimeout, AdbBridge.TimeoutFor(["-s", "TEST0001", "shell", "pm", "install"]));
        Assert.Equal(AdbBridge.CallTimeout, AdbBridge.TimeoutFor(["devices", "-l"]));
    }

    [Fact]
    public void Every_install_code_has_its_app_code()
    {
        Assert.Null(AndroidApp.ErrorCode("ok"));
        Assert.Equal(AndroidAppCodes.InstallRestricted, AndroidApp.ErrorCode("restricted"));
        Assert.Equal(AndroidAppCodes.InstallVerify, AndroidApp.ErrorCode("verify"));
        Assert.Equal(AndroidAppCodes.InstallSignature, AndroidApp.ErrorCode("signature"));
        Assert.Equal(AndroidAppCodes.InstallAndroid, AndroidApp.ErrorCode("android"));
        Assert.Equal(AndroidAppCodes.InstallStorage, AndroidApp.ErrorCode("storage"));
        Assert.Equal(AndroidAppCodes.InstallTimeout, AndroidApp.ErrorCode("timeout"));
        Assert.Equal(AndroidAppCodes.InstallFailed, AndroidApp.ErrorCode("downgrade"));
        Assert.Equal(AndroidAppCodes.InstallFailed, AndroidApp.ErrorCode("failed"));
        Assert.Equal(AndroidAppCodes.Missing, AndroidApp.ErrorCode(AndroidApp.Unavailable));
        Assert.Equal(["E-APP-MISSING", "E-APP-INSTALL-RESTRICTED", "E-APP-INSTALL-VERIFY", "E-APP-INSTALL-SIGNATURE", "E-APP-INSTALL-ANDROID",
            "E-APP-INSTALL-STORAGE", "E-APP-INSTALL-TIMEOUT", "E-APP-INSTALL-FAILED", "E-APP-UNREACHABLE", "E-APP-CABLE-PROOF", "E-APP-HTTP", "E-APP-WEBVIEW-OLD",
            "E-APP-RENDERER", "E-APP-NOTICE"], AndroidAppCodes.All);
        // Exactly the codes the app itself keeps and shows (android/.../AppCodes.java) are "reported"; it has none for "no
        // PC yet" (its set-up screen asks for the address).
        var appSource = Repository.Read("android/src/io/github/morty8170/emberdeck/AppCodes.java");
        var appCodes = System.Text.RegularExpressions.Regex.Matches(appSource, "\"(E-APP-[A-Z-]+)\"").Select(m => m.Groups[1].Value).Distinct().Order().ToArray();
        Assert.Equal(appCodes, AndroidAppCodes.Reported.Order().ToArray());
    }

    [Theory]
    [InlineData("http://evil.example/")]
    [InlineData("http://127.0.0.1:47823/")]
    // Ruling R44: the name "localhost" never, also not in the old form the app still accepts from an older PC.
    [InlineData("http://localhost:47823/#pair=AbCdEfGhIjKlMnOpQrStUv")]
    [InlineData("http://[::1]:47823/#pair=AbCdEfGhIjKlMnOpQrStUv")]
    [InlineData("http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv;reboot")]
    [InlineData("http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv\n")]
    [InlineData("http://127.0.0.1:47823/#pair=AbCd EfGhIjKlMnOpQrSt")]
    [InlineData("http://a@127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv")]
    public void OpenArgsRejectForeignUrl(string url)
    {
        Assert.ThrowsAny<ArgumentException>(() => AndroidApp.OpenArgs("TEST0001", url, null));
    }

    /// <summary>Wi-Fi addresses the app must never get: public, documentation, link-local and loopback ones, and private ones
    /// in any other form. {home} stands for a private 192.168 network and {ten} for 10/8 (built from numbers: the repository
    /// keeps no private address as text).</summary>
    public static TheoryData<string> ForeignLans => new()
    {
        "http://8.8.8.8:47823/", "http://192.0.2.10:47823/", "http://172.32.0.1:47823/", "http://169.254.1.1:47823/", "http://127.0.0.1:47823/",
        "http://{home}.10:47823/x", "https://{home}.10:47823/", "http://{home}.10/", "http://{home}.10:80/", "http://{home}.010:47823/",
        "http://{home}.10:47823/ ;reboot", "http://{home}.10:47823/\n", "http://{ten}.256:47823/", "http://[fd00::1]:47823/", "http://homeassistant.local:47823/",
    };

    [Theory]
    [MemberData(nameof(ForeignLans))]
    public void OpenArgsRejectPublicLan(string lan)
    {
        Assert.ThrowsAny<ArgumentException>(() => AndroidApp.OpenArgs("TEST0001", PairUrl, Private(lan)));
    }

    [Fact]
    public void OpenArgsUseExplicitComponent()
    {
        var home = Lan(Ip(192, 168, 1, 10));
        var args = AndroidApp.OpenArgs("TEST0001", PairUrl, home);
        Assert.Equal(["-s", "TEST0001", "shell", "am", "start", "-n", "io.github.morty8170.emberdeck/.OpenFromPc", "-a", "io.github.morty8170.emberdeck.OPEN",
            "--es", "url", PairUrl, "--es", "lan", home], args);
        Assert.DoesNotContain("android.intent.action.VIEW", args);
        Assert.DoesNotContain("-d", args);
        // Ruling R17: the alias only the adb shell may start, never the launcher's activity.
        Assert.DoesNotContain(AndroidApp.Package + "/.MainActivity", args);
        // Without a LAN address the app knows only the cable; every private range counts.
        Assert.Equal(["-s", "TEST0001", "shell", "am", "start", "-n", AndroidApp.Component, "-a", AndroidApp.OpenAction, "--es", "url", PairUrl],
            AndroidApp.OpenArgs("TEST0001", PairUrl, null));
        foreach (var lan in new[] { Lan(Ip(10, 0, 0, 7)), Lan(Ip(172, 16, 0, 1), 1024), Lan(Ip(172, 31, 255, 254), 65535), Lan(Ip(192, 168, 0, 20)) })
            Assert.Equal(lan, AndroidApp.OpenArgs("emulator-5554", PairUrl, lan)[^1]);
        // The serial is EmberDeck's own reading of adb's list: never an option, never a device in the network.
        foreach (var serial in new[] { "-d", "TEST0001\n", Ip(192, 168, 1, 5) + ":5555", "phone.lan", "x;y" })
            Assert.ThrowsAny<ArgumentException>(() => AndroidApp.OpenArgs(serial, PairUrl, null));
        // adb's own argument check lets it through (the -a and -n belong to "am start").
        AdbLocator.CheckArguments(args);
    }

    [Fact]
    public void AddressArgsCarryNoPairingCode()
    {
        var home = Lan(Ip(192, 168, 1, 10));
        Assert.Equal(["-s", "TEST0001", "shell", "am", "start", "-n", AndroidApp.Component, "-a", AndroidApp.OpenAction, "--es", "url", "http://127.0.0.1:47823/", "--es", "lan", home],
            AndroidApp.AddressArgs("TEST0001", Port, home));
        // The app itself takes exactly that address without a code (android Connection.CABLE).
        Assert.Contains("(#pair=[A-Za-z0-9_-]{1,128})?\")", Repository.Read("android/src/io/github/morty8170/emberdeck/Connection.java"), StringComparison.Ordinal);
        // A Wi-Fi address is needed (without one the app would drop the way it has), and only a private one goes out.
        Assert.ThrowsAny<ArgumentException>(() => AndroidApp.AddressArgs("TEST0001", Port, null!));
        Assert.ThrowsAny<ArgumentException>(() => AndroidApp.AddressArgs("TEST0001", Port, "http://192.0.2.10:47823/"));
        Assert.ThrowsAny<ArgumentException>(() => AndroidApp.AddressArgs("TEST0001", 80, home));
        Assert.ThrowsAny<ArgumentException>(() => AndroidApp.AddressArgs(Ip(192, 168, 1, 5) + ":5555", Port, home));
        AdbLocator.CheckArguments(AndroidApp.AddressArgs("TEST0001", Port, home));
    }

    [Theory]
    [InlineData("1.0.0", "1.1.0", true)]
    [InlineData("1.0.9", "1.0.10", true)]
    [InlineData("1.0", "1.0.1", true)]
    [InlineData("1.1.0", "1.1.0", false)]
    [InlineData("1.1", "1.1.0", false)]
    [InlineData("1.2.0", "1.1.9", false)]
    [InlineData("1.1.0-beta.1", "1.1.0", false)]
    [InlineData(null, "1.1.0", false)]
    [InlineData("1.0.0", null, false)]
    [InlineData("old", "1.1.0", false)]
    public void An_older_version_name_is_lower_by_its_numbers(string? installed, string? shipped, bool older) =>
        Assert.Equal(older, AndroidApp.Older(installed, shipped));

    [Fact]
    public async Task An_app_on_the_screen_comes_back_after_its_update_by_itself()
    {
        // Plugged in with an older app that shows EmberDeck: the round updates it, and because Android ends the running app
        // with the update, EmberDeck starts it again as its icon does (no address, no code).
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Installed["TEST0001"] = 2;
        var bridge = Bridge(adb, Apk(versionCode: 3));
        var asked = new List<string>();
        bridge.App!.OnScreen = serial => { asked.Add(serial); return true; };
        await Round(bridge);
        Assert.Equal(["TEST0001"], asked);
        Assert.Equal(AndroidAppStates.Current, Assert.Single(bridge.Status.Devices).App!.State);
        var start = string.Join(' ', AndroidApp.RestartArgs("TEST0001"));
        Assert.Equal("-s TEST0001 shell am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n io.github.morty8170.emberdeck/.MainActivity", start);
        for (var i = 0; i < 100 && adb.Count(c => c == start) == 0; i++) await Task.Delay(10);
        Assert.Equal(1, adb.Count(c => c == start));
        Assert.True(adb.Taken().FindIndex(IsInstall) < adb.Taken().IndexOf(start));
        Assert.DoesNotContain(adb.Taken(), c => c.Contains("--es", StringComparison.Ordinal));

        // Not on the screen, or an update that failed: nothing is brought to the front.
        foreach (var (shown, answer) in new[] { (false, new AdbRun(0, "Success\n", "")), (true, new AdbRun(1, "", "Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]\n")) })
        {
            var quiet = new FakeAdb { Devices = List(("TEST0001", "device")), InstallAnswer = answer };
            quiet.Installed["TEST0001"] = 2;
            var other = Bridge(quiet, Apk(versionCode: 3));
            other.App!.OnScreen = _ => shown;
            await Round(other);
            await Task.Delay(30);
            Assert.Equal(1, quiet.Count(IsInstall));
            Assert.DoesNotContain(quiet.Taken(), c => c.Contains(" am start ", StringComparison.Ordinal));
        }
    }

    [Fact]
    public void ShippedRejectsWrongHash()
    {
        var good = Apk(versionCode: 3, content: "the shipped apk");
        Assert.Equal((Path.Combine(_dir, "android", "EmberDeck.apk"), 3), (good.Path, good.VersionCode));
        var sha = good.Sha256;
        Assert.Null(AndroidApp.Shipped(_dir, new string('0', 64), "3"));
        Assert.Null(AndroidApp.Shipped(_dir, sha.ToUpperInvariant()[..63], "3"));
        // No checksum or no version in this build (lane L1 sets both): no APK.
        Assert.Null(AndroidApp.Shipped(_dir, null, "3"));
        Assert.Null(AndroidApp.Shipped(_dir, sha, null));
        Assert.Null(AndroidApp.Shipped(_dir, sha, "0"));
        Assert.Null(AndroidApp.Shipped(_dir, sha, "three"));
        // Upper case hex is the same checksum.
        Assert.NotNull(AndroidApp.Shipped(_dir, sha.ToUpperInvariant(), "3"));
        // A changed file is not the shipped one.
        File.WriteAllText(good.Path, "another apk");
        Assert.Null(AndroidApp.Shipped(_dir, sha, "3"));
        File.Delete(good.Path);
        Assert.Null(AndroidApp.Shipped(_dir, sha, "3"));
        // This test build carries no APK metadata: nothing is shipped (state "unavailable").
        Assert.Null(AndroidApp.Shipped(_dir));
    }

    [Fact]
    public async Task NeverRunsForWirelessSerial()
    {
        var Wifi = Ip(192, 168, 1, 5) + ":5555";
        var adb = new FakeAdb { Devices = List((Wifi, "device"), ("adb-TEST0002-AbCdEf._adb-tls-connect._tcp", "device")) };
        var bridge = Bridge(adb, Apk());
        await bridge.PollAsync();
        var app = bridge.App!;
        var before = adb.Taken();
        Assert.Equal(["devices -l"], before);
        foreach (var serial in new[] { Wifi, "adb-TEST0002-AbCdEf._adb-tls-connect._tcp", "TEST9999", "-d" })
        {
            Assert.Null(await app.InstalledAsync(serial));
            Assert.NotEqual("ok", await app.InstallAsync(serial));
            Assert.False(await app.OpenAsync(serial, PairUrl, null));
            Assert.False(await app.RemoveAsync(serial));
        }
        Assert.Equal(before, adb.Taken());
        Assert.All(bridge.Status.Devices, d => Assert.Null(d.App));
    }

    [Fact]
    public async Task The_app_is_read_installed_opened_and_removed_on_the_cable_device_only()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device"), ("TEST0002", "unauthorized")) };
        var shipped = Apk(versionCode: 3);
        var bridge = Bridge(adb, shipped);
        await bridge.PollAsync();
        var app = bridge.App!;

        adb.Installed["TEST0001"] = 2;
        Assert.Equal(2, await app.InstalledAsync("TEST0001"));
        Assert.Contains($"-s TEST0001 shell cmd package list packages --show-versioncode {AndroidApp.Package}", adb.Taken());

        Assert.Equal("ok", await app.InstallAsync("TEST0001"));
        Assert.Contains($"-s TEST0001 install -r {shipped.Path}", adb.Taken());

        var home = Lan(Ip(192, 168, 1, 10));
        Assert.True(await app.OpenAsync("TEST0001", PairUrl, home));
        Assert.Equal(string.Join(' ', AndroidApp.OpenArgs("TEST0001", PairUrl, home)), adb.Taken()[^1]);
        // Never anything but EmberDeck's own addresses into the device's shell.
        var calls = adb.Taken().Count;
        Assert.False(await app.OpenAsync("TEST0001", "http://evil.example/", null));
        Assert.False(await app.OpenAsync("TEST0001", PairUrl, "http://8.8.8.8:47823/"));
        Assert.Equal(calls, adb.Taken().Count);

        Assert.True(await app.RemoveAsync("TEST0001"));
        Assert.Equal($"-s TEST0001 uninstall {AndroidApp.Package}", adb.Taken()[^1]);

        // A device that has not allowed this PC gets nothing.
        calls = adb.Taken().Count;
        Assert.NotEqual("ok", await app.InstallAsync("TEST0002"));
        Assert.Null(await app.InstalledAsync("TEST0002"));
        Assert.Equal(calls, adb.Taken().Count);
    }

    [Fact]
    public async Task Install_turns_the_answer_into_a_code_and_a_timeout_into_timeout()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = Bridge(adb, Apk());
        await bridge.PollAsync();
        var app = bridge.App!;
        adb.InstallAnswer = new AdbRun(1, "", "adb: failed to install x.apk: Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match]\n");
        Assert.Equal("signature", await app.InstallAsync("TEST0001"));
        adb.InstallThrows = new TimeoutException();
        Assert.Equal("timeout", await app.InstallAsync("TEST0001"));
        // Nothing of that breaks adb itself: the next round runs as always.
        Assert.Equal("ok", bridge.Status.Adb);
        await bridge.PollAsync();
        Assert.Equal(2, adb.Count(c => c == "devices -l"));
    }

    [Fact]
    public async Task Install_without_a_verified_apk_runs_nothing()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var none = Bridge(adb, null);
        await none.PollAsync();
        Assert.Equal(AndroidApp.Unavailable, await none.App!.InstallAsync("TEST0001"));
        Assert.DoesNotContain(adb.Taken(), c => c.Contains(" install ", StringComparison.Ordinal));

        // The file changed after EmberDeck started: refused before adb sees it.
        var shipped = Apk(content: "the shipped apk");
        var bridge = Bridge(adb, shipped);
        await bridge.PollAsync();
        File.WriteAllText(shipped.Path, "swapped");
        Assert.Equal(AndroidApp.Unavailable, await bridge.App!.InstallAsync("TEST0001"));
        Assert.DoesNotContain(adb.Taken(), c => c.Contains(" install ", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_bridge_without_app_support_has_no_app_and_runs_nothing_more()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var bridge = new AdbBridge(new AdbLocator(new FakeEnv()), null, Port, adb.Run, () => _now);
        await bridge.PollAsync();
        Assert.Null(bridge.App);
        Assert.Equal(["devices -l", $"-s TEST0001 reverse tcp:localhost:{Port} tcp:{Port}"], adb.Taken());
        Assert.Null(Assert.Single(bridge.Status.Devices).App);
    }

    /* ---------------- Task 2.2: the app state per cable device, the automatic update ---------------- */

    private static string Query(string serial) => $"-s {serial} shell cmd package list packages --show-versioncode {AndroidApp.Package}";
    private static bool IsInstall(string call) => call.Contains(" install -r ", StringComparison.Ordinal);

    /// <summary>A round, then whatever installation it started.</summary>
    private static async Task Round(AdbBridge bridge)
    {
        await bridge.PollAsync();
        await bridge.App!.Idle();
    }

    [Fact]
    public void The_installed_version_name_is_read_from_dumpsys_and_nothing_else()
    {
        Assert.Equal("1.0.3", AndroidApp.ParseInstalledName(Dumpsys(3, "1.0.3")));
        Assert.Equal("2.1.0-beta.1", AndroidApp.ParseInstalledName(Dumpsys(9, "2.1.0-beta.1")));
        Assert.Equal("1.0.0+7", AndroidApp.ParseInstalledName(Dumpsys(9, "1.0.0+7")));
        // Only that shape (review M8): no second suffix, no leading word, no five numbers.
        foreach (var odd in new[] { "2.1.0-beta.1+7", "v1.0", "1.2.3.4.5", "release", "1..0", "-1.0" })
            Assert.Null(AndroidApp.ParseInstalledName(Dumpsys(9, odd)));
        Assert.Equal("1.0.3", AndroidApp.ParseInstalledName(Dumpsys(3, "1.0.3").Replace("\n", "\r\n", StringComparison.Ordinal)));
        // Not installed, another package's section, garbage, too long or with other characters: no name.
        Assert.Null(AndroidApp.ParseInstalledName(""));
        Assert.Null(AndroidApp.ParseInstalledName("Unable to find package: io.github.morty8170.emberdeck\n"));
        Assert.Null(AndroidApp.ParseInstalledName(Dumpsys(3, "1.0.3").Replace("Package [io.github.morty8170.emberdeck]", "Package [io.github.morty8170.emberdeck.debug]", StringComparison.Ordinal)));
        Assert.Null(AndroidApp.ParseInstalledName("versionName=1.0.3\n"));
        Assert.Null(AndroidApp.ParseInstalledName(Dumpsys(3, "1.0.3<script>")));
        Assert.Null(AndroidApp.ParseInstalledName(Dumpsys(3, "1.0 3")));
        Assert.Null(AndroidApp.ParseInstalledName(Dumpsys(3, new string('1', 33))));
        Assert.Null(AndroidApp.ParseInstalledName(Dumpsys(3, "")));
        Assert.Null(AndroidApp.ParseInstalledName("\u0000\u0001 Package [io.github.morty8170.emberdeck] versionName=ÿ\n"));
        // The first name of the app's own section counts (a hidden system copy listed later does not).
        Assert.Equal("1.0.3", AndroidApp.ParseInstalledName(Dumpsys(3, "1.0.3") + "Hidden system packages:\n  Package [io.github.morty8170.emberdeck] (1):\n    versionName=0.9\n"));
        // The shipped one: the build's metadata, checked the same way.
        Assert.True(AndroidApp.ValidVersionName("1.0.0"));
        Assert.False(AndroidApp.ValidVersionName("1.0.0\n"));
        Assert.Null(AndroidApp.Shipped(_dir, null, "3", "1.0.3"));
        var apk = Apk(versionCode: 5);
        Assert.Equal("1.0.5", apk.VersionName);
        Assert.Null(AndroidApp.Shipped(_dir, apk.Sha256, "5", "1.0 5")!.VersionName);
        Assert.Null(AndroidApp.Shipped(_dir, apk.Sha256, "5")!.VersionName);
    }

    [Fact]
    public async Task OnlyCableDevicesGetAppState()
    {
        var wifi = Ip(192, 168, 1, 5) + ":5555";
        var adb = new FakeAdb
        {
            Devices = List(("TEST0001", "device"), (wifi, "device"), ("TEST0002", "unauthorized"), ("TEST0003", "offline"), ("emulator-5554", "device")),
        };
        adb.Installed["TEST0001"] = 3;
        adb.Installed[wifi] = 1;
        var bridge = Bridge(adb, Apk(versionCode: 3));
        await Round(bridge);
        var devices = bridge.Status.Devices.ToDictionary(d => d.Serial);
        Assert.Equal(S(AndroidAppStates.Current, 3, 3, null), devices["TEST0001"].App);
        // The emulator on this PC counts like the cable; the app is not on it.
        Assert.Equal(S(AndroidAppStates.Missing, null, 3, null), devices["emulator-5554"].App);
        // Wireless, unauthorized and offline devices are not looked at, and never asked.
        Assert.Null(devices[wifi].App);
        Assert.Null(devices["TEST0002"].App);
        Assert.Null(devices["TEST0003"].App);
        Assert.Equal([Query("TEST0001"), Query("emulator-5554")], adb.Taken().Where(c => c.Contains(" list packages ", StringComparison.Ordinal)));
        Assert.DoesNotContain(adb.Taken(), c => c.Contains(wifi, StringComparison.Ordinal) || c.Contains("TEST0002", StringComparison.Ordinal) || c.Contains("TEST0003", StringComparison.Ordinal));

        // A build without an APK: every cable device says so, and nothing is asked.
        var none = new FakeAdb { Devices = List(("TEST0001", "device"), (wifi, "device")) };
        var bare = Bridge(none, null);
        await Round(bare);
        Assert.Equal(S(AndroidAppStates.Unavailable, null, 0, AndroidAppCodes.Missing), bare.Status.Devices.Single(d => d.Serial == "TEST0001").App);
        Assert.Null(bare.Status.Devices.Single(d => d.Serial == wifi).App);
        Assert.DoesNotContain(none.Taken(), c => c.Contains(" package ", StringComparison.Ordinal));
    }

    [Fact]
    public async Task The_first_status_that_lists_a_device_on_the_cable_carries_its_app()
    {
        // The USB assistant (lane L3) decides between the app and the browser on the first status that lists the phone:
        // its app state is in it, never in a later round.
        var adb = new FakeAdb { Devices = List(("TEST0001", "unauthorized")) };
        adb.Installed["TEST0001"] = 3;
        var bridge = Bridge(adb, Apk(versionCode: 3));
        var published = new List<UsbStatus>();
        bridge.Changed += () => { lock (published) published.Add(bridge.Status); };
        await Round(bridge);
        Assert.Null(Assert.Single(bridge.Status.Devices).App);
        // "Immer zulassen" on the phone: the very status that first shows it ready shows its app.
        adb.Devices = List(("TEST0001", "device"));
        await Round(bridge);
        UsbStatus first;
        lock (published) first = published.First(s => s.Devices.Any(d => d.Serial == "TEST0001" && d.State == "device"));
        Assert.Equal(S(AndroidAppStates.Current, 3, 3, null), first.Devices.Single().App);
        // A new device without the app: "missing" right away as well.
        adb.Devices = List(("TEST0001", "device"), ("TEST0002", "device"));
        await Round(bridge);
        lock (published) first = published.First(s => s.Devices.Any(d => d.Serial == "TEST0002"));
        Assert.Equal(S(AndroidAppStates.Missing, null, 3, null), first.Devices.Single(d => d.Serial == "TEST0002").App);
    }

    [Fact]
    public async Task A_new_device_is_looked_at_at_once_and_then_every_thirty_seconds()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Installed["TEST0001"] = 4;
        var bridge = Bridge(adb, Apk(versionCode: 3));
        await Round(bridge);
        Assert.Equal(S(AndroidAppStates.Newer, 4, 3, null), Assert.Single(bridge.Status.Devices).App);
        await Round(bridge);
        Assert.Equal(1, adb.Count(c => c == Query("TEST0001")));
        _now += AndroidApp.CheckEvery;
        await Round(bridge);
        Assert.Equal(2, adb.Count(c => c == Query("TEST0001")));
        // Cable out and in again: a new device, looked at in the first round it is back.
        adb.Devices = List();
        await Round(bridge);
        adb.Devices = List(("TEST0001", "device"));
        await Round(bridge);
        Assert.Equal(3, adb.Count(c => c == Query("TEST0001")));
        // Newer on the phone than here: never "updated" back (no downgrade).
        Assert.DoesNotContain(adb.Taken(), IsInstall);
    }

    [Fact]
    public async Task A_refused_downgrade_keeps_the_state_newer()
    {
        // Review RA M-5: "App installieren" on a phone with a newer app gets INSTALL_FAILED_VERSION_DOWNGRADE. That is no
        // failure of this version: the state stays "newer", never "failed" with E-APP-INSTALL-FAILED.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Installed["TEST0001"] = 4;
        var bridge = Bridge(adb, Apk(versionCode: 3));
        await Round(bridge);
        adb.Answer = line => IsInstall(line) ? new AdbRun(1, "", "adb: failed to install x.apk: Failure [INSTALL_FAILED_VERSION_DOWNGRADE]\n") : null;
        Assert.Equal(AndroidApp.Downgrade, await bridge.App!.InstallAsync("TEST0001"));
        Assert.Equal(S(AndroidAppStates.Newer, 4, 3, null), Assert.Single(bridge.Status.Devices).App);
        _now += AndroidApp.CheckEvery;
        await Round(bridge);
        Assert.Equal(S(AndroidAppStates.Newer, 4, 3, null), Assert.Single(bridge.Status.Devices).App);
    }

    [Fact]
    public async Task A_refused_downgrade_reads_the_phone_again_before_any_further_install()
    {
        // Review FRA-M5: a newer app landed on the phone after EmberDeck last read it (less than CheckEvery ago). The
        // automatic update is refused as a downgrade, which is no failure: EmberDeck reads the phone again before it
        // would try once more, so no install repeats on the stale version.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Installed["TEST0001"] = 2;
        var bridge = Bridge(adb, Apk(versionCode: 3));
        bridge.App!.AutoUpdate = false;
        await Round(bridge);
        adb.Installed["TEST0001"] = 4;
        adb.Answer = line => IsInstall(line) ? new AdbRun(1, "", "adb: failed to install x.apk: Failure [INSTALL_FAILED_VERSION_DOWNGRADE]\n") : null;
        bridge.App.AutoUpdate = true;
        await Round(bridge);
        Assert.Equal(1, adb.Count(IsInstall));
        await Round(bridge);
        await Round(bridge);
        Assert.Equal(1, adb.Count(IsInstall));
        Assert.Equal(S(AndroidAppStates.Newer, 4, 3, null), Assert.Single(bridge.Status.Devices).App);
    }

    [Fact]
    public async Task AutoUpdateTriesOncePerVersionAndSerial()
    {
        // Review Focus 3: a phone and the emulator on the cable, both with an older app; the update fails on the phone.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device"), ("emulator-5554", "device")) };
        adb.Installed["TEST0001"] = 2;
        adb.Installed["emulator-5554"] = 2;
        var apk = Apk(versionCode: 3);
        adb.Answer = line => IsInstall(line) && line.StartsWith("-s TEST0001 ", StringComparison.Ordinal)
            ? new AdbRun(1, "", "adb: failed to install x.apk: Failure [INSTALL_FAILED_USER_RESTRICTED: Install canceled by user]\n")
            : null;
        var bridge = Bridge(adb, apk);
        await Round(bridge);
        // Each device on its own serial, exactly once.
        Assert.Equal(new[] { $"-s TEST0001 install -r {apk.Path}", $"-s emulator-5554 install -r {apk.Path}" }.Order(StringComparer.Ordinal),
            adb.Taken().Where(IsInstall).Order(StringComparer.Ordinal));
        var devices = bridge.Status.Devices.ToDictionary(d => d.Serial);
        Assert.Equal(S(AndroidAppStates.Failed, 2, 3, AndroidAppCodes.InstallRestricted), devices["TEST0001"].App);
        Assert.Equal(S(AndroidAppStates.Current, 3, 3, null), devices["emulator-5554"].App);

        // The second look at the phone (30 s later) finds it outdated again: no second try of the same version.
        _now += AndroidApp.CheckEvery;
        await Round(bridge);
        _now += AndroidApp.CheckEvery;
        await Round(bridge);
        Assert.Equal(1, adb.Count(c => IsInstall(c) && c.StartsWith("-s TEST0001 ", StringComparison.Ordinal)));
        Assert.Equal(AndroidAppStates.Failed, bridge.Status.Devices.Single(d => d.Serial == "TEST0001").App!.State);
        // Not after the cable comes back either (no loop) …
        adb.Devices = List();
        await Round(bridge);
        adb.Devices = List(("TEST0001", "device"));
        await Round(bridge);
        Assert.Equal(1, adb.Count(c => IsInstall(c) && c.StartsWith("-s TEST0001 ", StringComparison.Ordinal)));
        Assert.Equal(S(AndroidAppStates.Failed, 2, 3, AndroidAppCodes.InstallRestricted), Assert.Single(bridge.Status.Devices).App);
        // … but the person's own "App installieren" tries again, and a success ends the failure.
        adb.Answer = _ => null;
        adb.Installed["TEST0001"] = 3;
        Assert.Equal(AndroidApp.Ok, await bridge.App!.InstallAsync("TEST0001"));
        Assert.Equal(S(AndroidAppStates.Current, 3, 3, null), Assert.Single(bridge.Status.Devices).App);

        // A newer EmberDeck ships version 4: one try for that version.
        adb.Installed["TEST0001"] = 3;
        var next = Bridge(adb, Apk(versionCode: 4, content: "version four"));
        adb.Answer = line => IsInstall(line) ? new AdbRun(1, "", "Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]\n") : null;
        var before = adb.Count(IsInstall);
        await Round(next);
        _now += AndroidApp.CheckEvery;
        await Round(next);
        Assert.Equal(before + 1, adb.Count(IsInstall));
        Assert.Equal(S(AndroidAppStates.Failed, 3, 4, AndroidAppCodes.InstallStorage), Assert.Single(next.Status.Devices).App);
    }

    [Fact]
    public async Task AutoUpdateOffDoesNothing()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Installed["TEST0001"] = 2;
        var bridge = Bridge(adb, Apk(versionCode: 3));
        bridge.App!.AutoUpdate = false;
        for (var i = 0; i < 3; i++)
        {
            await Round(bridge);
            _now += AndroidApp.CheckEvery;
        }
        Assert.DoesNotContain(adb.Taken(), IsInstall);
        Assert.Equal(S(AndroidAppStates.Outdated, 2, 3, null), Assert.Single(bridge.Status.Devices).App);
        // Switched on again: the next look updates it.
        bridge.App.AutoUpdate = true;
        await Round(bridge);
        Assert.Equal(1, adb.Count(IsInstall));
        // A missing app is never installed by itself: that is the person's choice (the USB assistant offers it).
        var missing = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var fresh = Bridge(missing, Apk(versionCode: 3));
        await Round(fresh);
        Assert.DoesNotContain(missing.Taken(), IsInstall);
        Assert.Equal(AndroidAppStates.Missing, Assert.Single(fresh.Status.Devices).App!.State);
    }

    [Fact]
    public async Task An_installation_shows_installing_runs_once_per_device_and_the_rounds_go_on()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        var release = new TaskCompletionSource<AdbRun>(TaskCreationOptions.RunContinuationsAsynchronously);
        var installs = 0;
        var gate = new Func<AdbTool, IReadOnlyList<string>, CancellationToken, Task<AdbRun>>((tool, args, cancel) =>
        {
            if (IsInstall(string.Join(' ', args)))
            {
                Interlocked.Increment(ref installs);
                return release.Task.WaitAsync(cancel);
            }
            return adb.Run(tool, args, cancel);
        });
        var bridge = new AdbBridge(new AdbLocator(new FakeEnv()), null, Port, gate, () => _now, new AndroidAppSupport(Apk(versionCode: 3)));
        bridge.App!.AutoUpdate = false;
        await bridge.PollAsync();
        var changes = 0;
        bridge.Changed += () => Interlocked.Increment(ref changes);
        var first = bridge.App.InstallAsync("TEST0001");
        var second = bridge.App.InstallAsync("TEST0001");
        Assert.Equal(AndroidAppStates.Installing, Assert.Single(bridge.Status.Devices).App!.State);
        Assert.True(Volatile.Read(ref changes) > 0);
        // The device list is still read while the phone asks the person (an installation may take two minutes).
        await bridge.PollAsync();
        Assert.Equal(2, adb.Count(c => c == "devices -l"));
        Assert.Equal(AndroidAppStates.Installing, Assert.Single(bridge.Status.Devices).App!.State);
        release.SetResult(new AdbRun(0, "Success\n", ""));
        Assert.Equal((AndroidApp.Ok, AndroidApp.Ok), (await first, await second));
        Assert.Equal(1, Volatile.Read(ref installs));
        Assert.Equal(S(AndroidAppStates.Current, 3, 3, null), Assert.Single(bridge.Status.Devices).App);
    }

    [Fact]
    public async Task The_stop_ends_a_running_installation_without_counting_it_as_failed()
    {
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Installed["TEST0001"] = 2;
        var hold = true;
        var hang = new Func<AdbTool, IReadOnlyList<string>, CancellationToken, Task<AdbRun>>((tool, args, cancel) =>
            Volatile.Read(ref hold) && IsInstall(string.Join(' ', args)) ? Task.Delay(Timeout.Infinite, cancel).ContinueWith<AdbRun>(_ => throw new OperationCanceledException(cancel), TaskScheduler.Default)
            : adb.Run(tool, args, cancel));
        var bridge = new AdbBridge(new AdbLocator(new FakeEnv()), null, Port, hang, () => _now, new AndroidAppSupport(Apk(versionCode: 3)));
        await bridge.PollAsync();
        Assert.Equal(AndroidAppStates.Installing, Assert.Single(bridge.Status.Devices).App!.State);
        await bridge.StopAsync().WaitAsync(TimeSpan.FromSeconds(5));
        await bridge.App!.Idle().WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Empty(bridge.Status.Devices);
        // Not a failure of this version: when the device is there again, it is updated again.
        Volatile.Write(ref hold, false);
        await Round(bridge);
        Assert.Equal(1, adb.Count(IsInstall));
        Assert.Equal(S(AndroidAppStates.Current, 3, 3, null), Assert.Single(bridge.Status.Devices).App);
    }

    /* ---------------- fix round 1 ---------------- */

    [Fact]
    public async Task An_apk_that_fails_its_check_later_stops_the_automatic_update_and_says_so()
    {
        // Review I1: the APK changed after EmberDeck started; the outdated phone would be "updated" every round.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device"), ("TEST0002", "device")) };
        adb.Installed["TEST0001"] = 2;
        adb.Installed["TEST0002"] = 3;
        var apk = Apk(versionCode: 3, content: "the shipped apk");
        var bridge = Bridge(adb, apk);
        File.WriteAllText(apk.Path, "damaged");
        await Round(bridge);
        Assert.Equal(1, bridge.App!.Attempts);
        // Every device says so – the apk is the problem, not the phone.
        Assert.All(bridge.Status.Devices, d => Assert.Equal(new AndroidAppState(AndroidAppStates.Unavailable, null, 0, AndroidAppCodes.Missing), d.App));
        _now += AndroidApp.CheckEvery;
        await Round(bridge);
        _now += AndroidApp.CheckEvery;
        await Round(bridge);
        Assert.Equal(1, bridge.App.Attempts);
        Assert.DoesNotContain(adb.Taken(), IsInstall);
        Assert.Equal(AndroidAppStates.Unavailable, bridge.Status.Devices[0].App!.State);
        // The person's own installation checks the file again: right again, it installs and all is as before.
        File.WriteAllText(apk.Path, "the shipped apk");
        Assert.Equal(AndroidApp.Ok, await bridge.App.InstallAsync("TEST0001"));
        Assert.Equal(S(AndroidAppStates.Current, 3, 3, null), bridge.Status.Devices.Single(d => d.Serial == "TEST0001").App);
        // So does a new start of the USB mode (the next installation checks again).
        File.WriteAllText(apk.Path, "damaged");
        Assert.Equal(AndroidApp.Unavailable, await bridge.App.InstallAsync("TEST0002"));
        await bridge.StopAsync();
        File.WriteAllText(apk.Path, "the shipped apk");
        adb.Installed["TEST0001"] = 2;
        await Round(bridge);
        // The person's installation and the automatic one after the new start; none for the current TEST0002.
        Assert.Equal(2, adb.Count(c => IsInstall(c) && c.StartsWith("-s TEST0001 ", StringComparison.Ordinal)));
        Assert.DoesNotContain(adb.Taken(), c => IsInstall(c) && c.StartsWith("-s TEST0002 ", StringComparison.Ordinal));
        Assert.Equal(AndroidAppStates.Current, bridge.Status.Devices.Single(d => d.Serial == "TEST0001").App!.State);
    }

    [Fact]
    public async Task An_app_whose_version_the_phone_does_not_name_is_not_updated_by_itself()
    {
        // Review M1: "versionCode" missing in the package manager's answer (0): not known to be older.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Answer = line => line.Contains(" list packages ", StringComparison.Ordinal) ? new AdbRun(0, $"package:{AndroidApp.Package}\n", "") : null;
        var bridge = Bridge(adb, Apk(versionCode: 3));
        await Round(bridge);
        _now += AndroidApp.CheckEvery;
        await Round(bridge);
        Assert.Equal(0, bridge.App!.Attempts);
        Assert.Equal(0, Assert.Single(bridge.Status.Devices).App!.Installed);
    }

    [Fact]
    public async Task An_installation_adb_could_not_run_is_no_failure_of_the_version()
    {
        // Review M2: nothing happened on the phone, so the next round may try again (no lasting "failed").
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Installed["TEST0001"] = 2;
        var down = true;
        var flaky = new Func<AdbTool, IReadOnlyList<string>, CancellationToken, Task<AdbRun>>((tool, args, cancel) =>
            Volatile.Read(ref down) && IsInstall(string.Join(' ', args)) ? throw new System.ComponentModel.Win32Exception() : adb.Run(tool, args, cancel));
        var bridge = new AdbBridge(new AdbLocator(new FakeEnv()), null, Port, flaky, () => _now, new AndroidAppSupport(Apk(versionCode: 3)));
        await Round(bridge);
        Assert.Equal(1, bridge.App!.Attempts);
        Assert.Equal(S(AndroidAppStates.Outdated, 2, 3, null), Assert.Single(bridge.Status.Devices).App);
        Volatile.Write(ref down, false);
        await Round(bridge);
        Assert.Equal(2, bridge.App.Attempts);
        Assert.Equal(1, adb.Count(IsInstall));
        Assert.Equal(S(AndroidAppStates.Current, 3, 3, null), Assert.Single(bridge.Status.Devices).App);
        // The person's own try that adb could not run says why it did not work, as a failed installation.
        Assert.Equal(AndroidAppCodes.InstallFailed, AndroidApp.ErrorCode(AndroidApp.NotRun));
    }

    [Fact]
    public async Task A_first_read_without_an_answer_is_tried_again_in_the_next_rounds()
    {
        // Review M3: a device the package manager did not answer for is asked again at once (three times at most), not
        // after 30 s.
        var adb = new FakeAdb { Devices = List(("TEST0001", "device")) };
        adb.Installed["TEST0001"] = 3;
        var silent = true;
        adb.Answer = line => Volatile.Read(ref silent) && line.Contains(" list packages ", StringComparison.Ordinal) ? new AdbRun(1, "", "error: closed") : null;
        var bridge = Bridge(adb, Apk(versionCode: 3));
        for (var i = 0; i < AndroidApp.FirstReadTries + 2; i++) await Round(bridge);
        Assert.Equal(AndroidApp.FirstReadTries, adb.Count(c => c == Query("TEST0001")));
        Assert.Null(Assert.Single(bridge.Status.Devices).App);
        // Then every 30 s like the others.
        Volatile.Write(ref silent, false);
        _now += AndroidApp.CheckEvery;
        await Round(bridge);
        Assert.Equal(S(AndroidAppStates.Current, 3, 3, null), Assert.Single(bridge.Status.Devices).App);
        // A device that answered once keeps its state when a later look fails, and waits 30 s as before.
        Volatile.Write(ref silent, true);
        _now += AndroidApp.CheckEvery;
        await Round(bridge);
        await Round(bridge);
        Assert.Equal(AndroidApp.FirstReadTries + 2, adb.Count(c => c == Query("TEST0001")));
        Assert.Equal(S(AndroidAppStates.Current, 3, 3, null), Assert.Single(bridge.Status.Devices).App);
    }
}
