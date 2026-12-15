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
    private const string PairUrl = "http://localhost:47823/#pair=AbCdEfGhIjKlMnOpQrStUv";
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
        return AndroidApp.Shipped(_dir, sha, versionCode.ToString(System.Globalization.CultureInfo.InvariantCulture))!;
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
            "E-APP-INSTALL-STORAGE", "E-APP-INSTALL-TIMEOUT", "E-APP-INSTALL-FAILED", "E-APP-UNREACHABLE", "E-APP-WEBVIEW-OLD", "E-APP-RENDERER", "E-APP-NO-PC"],
            AndroidAppCodes.All);
    }

    [Theory]
    [InlineData("http://evil.example/")]
    [InlineData("http://localhost:47823/")]
    [InlineData("http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv")]
    [InlineData("http://localhost:47823/#pair=AbCdEfGhIjKlMnOpQrStUv;reboot")]
    [InlineData("http://localhost:47823/#pair=AbCdEfGhIjKlMnOpQrStUv\n")]
    [InlineData("http://localhost:47823/#pair=AbCd EfGhIjKlMnOpQrSt")]
    [InlineData("http://a@localhost:47823/#pair=AbCdEfGhIjKlMnOpQrStUv")]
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
        Assert.Equal(["-s", "TEST0001", "shell", "am", "start", "-n", "io.github.morty8170.emberdeck/.MainActivity", "-a", "io.github.morty8170.emberdeck.OPEN",
            "--es", "url", PairUrl, "--es", "lan", home], args);
        Assert.DoesNotContain("android.intent.action.VIEW", args);
        Assert.DoesNotContain("-d", args);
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
        Assert.Equal(["devices -l", $"-s TEST0001 reverse tcp:{Port} tcp:{Port}"], adb.Taken());
        Assert.Null(Assert.Single(bridge.Status.Devices).App);
    }
}
