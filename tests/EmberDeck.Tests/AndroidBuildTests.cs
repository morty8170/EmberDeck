using System.Text.RegularExpressions;
using System.Xml.Linq;
namespace EmberDeck.Tests;

/// <summary>How EmberDeck's Android app (android/, scripts/android) gets into a release: built before the program, its
/// SHA-256 and versionCode built into the program, shipped in the installer, checked with the release artifacts, built
/// and unit-tested in CI with the runner's own JDK and SDK (no new action). The scripts themselves need the Android
/// tools and run on the release PC (scripts/android/Build-Apk.ps1, Test-AndroidApp.ps1).</summary>
public sealed class AndroidBuildTests
{
    [Fact]
    public void The_app_version_file_and_the_release_certificate_are_well_formed()
    {
        var properties = Repository.Read("android/version.properties");
        Assert.Matches(@"(?m)^versionCode=[1-9]\d*$", properties);
        Assert.Matches(@"(?m)^versionName=\d+\.\d+\.\d+$", properties);
        Assert.Matches(@"(?m)^bridgeApi=[1-9]\d*$", properties);
        Assert.Matches(@"^[0-9a-f]{64}\n?$", Repository.Read("android/release-cert.sha256"));
    }

    [Fact]
    public void The_program_carries_the_hash_and_version_of_the_app_it_ships()
    {
        var metadata = XDocument.Parse(Repository.Read("src/EmberDeck/EmberDeck.csproj")).Descendants("AssemblyMetadata")
            .ToDictionary(m => (string)m.Attribute("Include")!, m => (string)m.Attribute("Value")!);
        Assert.Equal("$(AndroidApkSha256)", metadata["AndroidApkSha256"]);
        Assert.Equal("$(AndroidAppVersionCode)", metadata["AndroidAppVersionCode"]);
        Assert.Equal("$(AndroidAppVersionName)", metadata["AndroidAppVersionName"]);
        var build = Repository.Read("scripts/Build.ps1");
        // The APK is built before the program, which gets its SHA-256, versionCode and versionName ("Version 1.0.0").
        Assert.True(build.IndexOf("android/Build-Apk.ps1", StringComparison.Ordinal) < build.IndexOf("dotnet publish src/EmberDeck/EmberDeck.csproj", StringComparison.Ordinal));
        Assert.Contains("-p:AndroidApkSha256=", build);
        Assert.Contains("-p:AndroidAppVersionCode=", build);
        Assert.Contains("-p:AndroidAppVersionName=", build);
        Assert.Contains("artifacts/publish/android", build);
        // A release takes the release key; only -AllowUnsigned (CI cross-checks, never published) may go without the app.
        Assert.Contains("android-release.p12", build);
        Assert.Contains("-WithoutAndroidApp:", build);
        Assert.Contains("'/DNoAndroidApp'", build);
        Assert.Contains("EmberDeck Android app", build);
    }

    [Fact]
    public void The_installer_ships_the_app_and_fails_without_it()
    {
        var script = Repository.Read("installer/EmberDeck.iss");
        Assert.Contains("Excludes: \"\\android\\*\"", script);
        Assert.Matches(new Regex(@"#ifndef NoAndroidApp\r?\n(;[^\r\n]*\r?\n)*Source: ""\{#PublishDir\}\\android\\EmberDeck\.apk""; DestDir: ""\{app\}\\android""; Flags: ignoreversion; AfterInstall: CheckCancel\r?\n#endif"), script);
    }

    [Fact]
    public void The_release_artifact_check_knows_the_app()
    {
        var check = Repository.Read("scripts/security/Test-ReleaseArtifacts.ps1");
        Assert.Contains("'^android/EmberDeck\\.apk$'", check);
        Assert.Contains("[switch]$WithoutAndroidApp", check);
        Assert.Contains("Test-ApkFacts", check);
        Assert.Contains("-Release", check);
        Assert.Contains("AndroidApkSha256", check);
    }

    [Fact]
    public void CI_tests_and_builds_the_app_with_the_runner_tools_and_no_new_action()
    {
        var workflow = Repository.Read(".github/workflows/build.yml");
        Assert.Contains("scripts/android/Test-AndroidLogic.ps1", workflow);
        Assert.Contains("scripts/android/Build-Apk.ps1 -Debug", workflow);
        foreach (Match uses in Regex.Matches(workflow, @"uses:\s*(\S+)"))
            Assert.Matches(@"^actions/(checkout|setup-dotnet|setup-node|upload-artifact)@[0-9a-f]{40}$", uses.Groups[1].Value);
    }

    [Fact]
    public void The_app_asks_only_for_the_network_and_backs_nothing_up()
    {
        var manifest = XDocument.Parse(Repository.Read("android/AndroidManifest.xml"));
        XNamespace android = "http://schemas.android.com/apk/res/android";
        Assert.Equal(["android.permission.ACCESS_NETWORK_STATE", "android.permission.INTERNET"],
            manifest.Descendants("uses-permission").Select(p => (string)p.Attribute(android + "name")!).Order().ToArray());
        var application = manifest.Descendants("application").Single();
        Assert.Equal("false", (string?)application.Attribute(android + "allowBackup"));
        Assert.Equal("false", (string?)application.Attribute(android + "fullBackupContent"));
        Assert.Equal("@xml/data_extraction_rules", (string?)application.Attribute(android + "dataExtractionRules"));
        var meta = application.Elements("meta-data").ToDictionary(m => (string)m.Attribute(android + "name")!, m => (string)m.Attribute(android + "value")!);
        Assert.Equal("false", meta["android.webkit.WebView.EnableSafeBrowsing"]);
        Assert.Equal("true", meta["android.webkit.WebView.MetricsOptOut"]);
        // Exported: the launcher's activity, and "Share to EmberDeck". EmberDeck's OPEN (addresses, pairing code) has its
        // own entrance that only the adb shell may start: android.permission.DUMP is held by the shell and granted to no
        // store app. The others are the app's own: the restart after a cable gap and the choice of notifications.
        XElement Activity(string name) => manifest.Descendants("activity").Single(a => (string?)a.Attribute(android + "name") == name);
        Assert.Equal([".MainActivity", ".NoticeSetupActivity", ".Restart", ".ShareActivity"],
            manifest.Descendants("activity").Select(a => (string)a.Attribute(android + "name")!).Order(StringComparer.Ordinal).ToArray());
        Assert.Equal([".MainActivity", ".ShareActivity"], manifest.Descendants("activity")
            .Where(a => (string?)a.Attribute(android + "exported") == "true").Select(a => (string)a.Attribute(android + "name")!).Order(StringComparer.Ordinal).ToArray());
        var activity = Activity(".MainActivity");
        var restart = Activity(".Restart");
        Assert.Equal("false", (string?)restart.Attribute(android + "exported"));
        Assert.Equal(":restart", (string?)restart.Attribute(android + "process"));
        Assert.Empty(restart.Descendants("intent-filter"));
        Assert.Equal(["android.intent.action.MAIN"],
            activity.Descendants("action").Select(a => (string)a.Attribute(android + "name")!).Distinct().ToArray());
        var entrance = manifest.Descendants("activity-alias").Single();
        Assert.Equal(".OpenFromPc", (string?)entrance.Attribute(android + "name"));
        Assert.Equal(".MainActivity", (string?)entrance.Attribute(android + "targetActivity"));
        Assert.Equal("android.permission.DUMP", (string?)entrance.Attribute(android + "permission"));
        Assert.Equal(["io.github.morty8170.emberdeck.OPEN"],
            entrance.Descendants("action").Select(a => (string)a.Attribute(android + "name")!).Distinct().ToArray());
        // Contract with the host (Task 0/R17): the addresses come as string extras "url" and "lan", never as data.
        Assert.Empty(entrance.Descendants("data"));
        // The activity takes launch values only from that entrance and only from a fresh start (never a restored
        // activity or a start from Recents, never the same intent twice).
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        Assert.Contains("static final String FROM_PC = \"io.github.morty8170.emberdeck.OpenFromPc\";", code);
        Assert.Contains("static final String EXTRA_URL = \"url\";", code);
        Assert.Contains("intent.getStringExtra(EXTRA_URL)", code);
        Assert.DoesNotContain("getDataString()", code);
        Assert.Contains("handleIntent(getIntent(), state == null);", code);
        Assert.Contains("Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY", code);
        Assert.Contains("!fromPc(intent) || !ACTION_OPEN.equals(intent.getAction())", code);
    }

    [Fact]
    public void Nothing_runs_or_listens_in_the_app_but_the_notification_listener()
    {
        var manifest = XDocument.Parse(Repository.Read("android/AndroidManifest.xml"));
        XNamespace android = "http://schemas.android.com/apk/res/android";
        string? Of(XElement e, string name) => (string?)e.Attribute(android + name);
        // One service: Android's own binding for a notification listener, which nobody but the system may use. It has a
        // process of its own, so the restart after a cable gap (Restart ends the main process) never meets it.
        var service = manifest.Descendants("service").Single();
        Assert.Equal(".NoticeListener", Of(service, "name"));
        Assert.Equal("android.permission.BIND_NOTIFICATION_LISTENER_SERVICE", Of(service, "permission"));
        Assert.Equal("false", Of(service, "exported"));
        Assert.Equal(":listener", Of(service, "process"));
        Assert.Null(service.Attribute(android + "foregroundServiceType"));
        Assert.Equal(["android.service.notification.NotificationListenerService"], service.Descendants("action").Select(a => Of(a, "name")!).ToArray());
        // One receiver, for the app's own word to that process; no boot receiver, no provider.
        var receiver = manifest.Descendants("receiver").Single();
        Assert.Equal(".NoticePoke", Of(receiver, "name"));
        Assert.Equal("false", Of(receiver, "exported"));
        Assert.Equal(":listener", Of(receiver, "process"));
        Assert.Empty(receiver.Descendants("intent-filter"));
        Assert.Empty(manifest.Descendants("provider"));
        // The choice of notifications is opened by the app only; a page can ask for it, never answer it.
        var setup = manifest.Descendants("activity").Single(a => Of(a, "name") == ".NoticeSetupActivity");
        Assert.Equal("false", Of(setup, "exported"));
        Assert.Empty(setup.Descendants("intent-filter"));
        // Sharing takes files (never a link or a text), in a process of its own.
        var share = manifest.Descendants("activity").Single(a => Of(a, "name") == ".ShareActivity");
        Assert.Equal(":share", Of(share, "process"));
        Assert.Equal(["android.intent.action.SEND", "android.intent.action.SEND_MULTIPLE"],
            share.Descendants("action").Select(a => Of(a, "name")!).Order(StringComparer.Ordinal).ToArray());
        Assert.DoesNotContain("text/plain", share.Descendants("intent-filter").Single(f => f.Descendants("action").Any(a => Of(a, "name") == "android.intent.action.SEND"))
            .Descendants("data").Select(d => Of(d, "mimeType")));
        Assert.All(share.Descendants("data"), d => Assert.Null(d.Attribute(android + "scheme")));
        // The apps to choose from: those with a symbol in the launcher, not every package.
        Assert.Equal(["android.intent.action.MAIN"], manifest.Descendants("queries").Single().Descendants("action").Select(a => Of(a, "name")!).ToArray());
        Assert.Empty(manifest.Descendants("queries").Descendants("package"));
        // The built APK is read back for the same (a merged or hand-made manifest cannot slip through).
        var tools = Repository.Read("scripts/android/AndroidTools.ps1");
        Assert.Contains("$AndroidComponents", tools);
        Assert.Contains("'xmltree'", tools);
    }

    [Fact]
    public void Notifications_need_a_yes_on_the_phone_that_no_page_can_give()
    {
        const string folder = "android/src/io/github/morty8170/emberdeck/";
        var bridge = Repository.Read(folder + "AppBridge.java");
        var store = Repository.Read(folder + "CredentialStore.java");
        // The page may open the app's own screen, nothing more: no method switches sharing on or names an app.
        Assert.Matches(@"public void openNotificationSetup\(\) \{[\s\S]*?activity\.pageShown\(\)", bridge);
        Assert.DoesNotContain("switchOn(", bridge);
        Assert.DoesNotContain("ShareChoice", bridge);
        // First the hand-over file, then the key: a new PC never meets the yes that was meant for the old one.
        Assert.Matches(@"boolean saveKey\(String device, String key\) \{[\s\S]*?keyChanging\(new String\[\] \{device, key\}\)[\s\S]*?\.commit\(\);", store);
        Assert.Matches(@"void clearKey\(\) \{[\s\S]*?keyChanging\(null\)[\s\S]*?remove\(DEVICE\)", store);
        // The listener never gets the device key, never touches the WebView and never logs what it reads.
        var listener = Repository.Read(folder + "NoticeListener.java");
        foreach (var forbidden in new[] { "CredentialStore(", "WebView", "getLargeIcon", "EXTRA_LARGE_ICON", "EXTRA_PICTURE", "EXTRA_MESSAGES", "CompanionDeviceManager", "startForeground" })
            Assert.DoesNotContain(forbidden, listener);
        foreach (var file in new[] { "NoticeListener", "NotifyCourier", "NotifyCrypto", "NotificationFilter", "HandoverFile", "PcSession", "FileSender" })
            Assert.DoesNotMatch(@"Log\.[a-z]+\(", Repository.Read(folder + file + ".java"));
        // Taps through a window of another app do not count where something is allowed.
        Assert.Contains("setFilterTouchesWhenObscured(true)", Repository.Read(folder + "NoticeSetupActivity.java"));
        Assert.Contains("setFilterTouchesWhenObscured(true)", Repository.Read(folder + "ShareActivity.java"));
    }

    [Fact]
    public void Files_go_only_from_a_page_the_app_trusts_or_after_a_tap_on_send()
    {
        const string folder = "android/src/io/github/morty8170/emberdeck/";
        var code = Repository.Read(folder + "MainActivity.java");
        Assert.Matches(@"public boolean onShowFileChooser\([\s\S]*?!pageShown\(\) \|\| keyReadToken\(\) < 0", code);
        // Answered exactly once, also when nothing was chosen, the picker is missing or the WebView is replaced.
        Assert.Contains("answerFiles(null);", code);
        Assert.Matches(@"onRenderProcessGone\([\s\S]*?answerFiles\(null\);", code);
        // Setting a WebChromeClient must not give the page dialogs it never had.
        Assert.Matches(@"onJsAlert\([\s\S]*?result\.cancel\(\);\s*return true;", code);
        // The page itself still reads neither files nor content addresses.
        Assert.Contains("s.setAllowFileAccess(false);", code);
        Assert.Contains("s.setAllowContentAccess(false);", code);
        var share = Repository.Read(folder + "ShareActivity.java");
        Assert.Contains("FileRules.allowed(", share);
        Assert.Contains("FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY", share);
        Assert.DoesNotContain("saveKey", share);
        Assert.DoesNotContain("clearKey", share);
        // Android builds the window anew in the middle (light and dark, text size, language): the new one takes the running
        // transfer over and can end it. Without a window that takes it over nothing goes on unseen.
        Assert.Matches(@"onRetainNonConfigurationInstance\(\) \{\s*return transfer;", share);
        Assert.Contains("(Transfer) getLastNonConfigurationInstance()", share);
        Assert.Matches(@"if \(isFinishing\(\) \|\| !isChangingConfigurations\(\)\) \{\s*(//[^\n]*\s*)?transfer\.stop\(\);", share);
    }

    [Fact]
    public void Every_request_of_the_app_ends_as_a_whole()
    {
        // A read time-out begins anew with every byte: whoever holds the cable's port or the PC's Wi-Fi address could keep a
        // request open, and with it the listener's only thread or every later check of the cable.
        const string folder = "android/src/io/github/morty8170/emberdeck/";
        foreach (var source in Directory.GetFiles(Path.Combine(Repository.Root, folder.Replace('/', Path.DirectorySeparatorChar)), "*.java"))
        {
            var code = File.ReadAllText(source);
            var answers = Regex.Matches(code, @"\.getResponseCode\(\)").Count;
            Assert.True(Regex.Matches(code, @"new (PcHttp\.)?Limit\(").Count == answers, Path.GetFileName(source));
        }
    }

    [Fact]
    public void A_cable_without_a_good_proof_gives_the_page_no_key_and_no_cable_request()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        var bridge = Repository.Read("android/src/io/github/morty8170/emberdeck/AppBridge.java");
        // Another app's intent: component and action are checked before any of its extras is read.
        var gate = code.IndexOf("!fromPc(intent) || !ACTION_OPEN.equals(intent.getAction())", StringComparison.Ordinal);
        Assert.True(gate >= 0);
        foreach (var read in new[] { "intent.getBooleanExtra(", "intent.getStringExtra(" })
            Assert.True(code.IndexOf(read, StringComparison.Ordinal) > gate, read);
        // While the latest cable proof is not good (busy, wrong, stalled): no key for the page and every cable request
        // that is not a new main-frame load (which proves for itself) is answered 503.
        Assert.Contains("(!Connection.isCableOrigin(bound) || cableProven())", code);
        Assert.Matches(@"if \(!cableProven\(\) && store\.hasKey\(\)\) \{\s*return refused\(503, ""Busy""\);", code);
        // A busy cable counts as failed after a few checks or 15 to 30 s after the last good proof, and then shows the
        // cable proof's own code, not "unreachable".
        Assert.Matches(@"BUSY_CAP_MS = (1[5-9]|2\d|30)000;", code);
        Assert.Matches(@"BUSY_CAP_CHECKS = [23];", code);
        Assert.Contains("busyChecks >= BUSY_CAP_CHECKS || SystemClock.elapsedRealtime() - cableTrust.provenAt() > BUSY_CAP_MS", code);
        Assert.Contains("boolean refused = proof == PROOF_FOREIGN || proof == PROOF_BUSY;", code);
        // connect()'s proof covers one main-frame load: used up first thing, and only for a few seconds.
        Assert.Matches(@"if \(request\.isForMainFrame\(\)\) \{\s*ProofToken token = provenLoad\.getAndSet\(null\);", code);
        Assert.DoesNotContain("provenLoad.get()", code);
        Assert.Matches(@"PROOF_TOKEN_MS = \d{4};", code);
        // A key write belongs to the document it was allowed for (navigation token).
        Assert.Contains("int document = activity.keyWriteToken();", bridge);
        Assert.Contains("activity.keySaved(document);", bridge);
        Assert.Contains("if (token == navigation) {", code);
    }

    [Fact]
    public void Every_key_access_on_the_cable_proves_the_cable_afresh_and_a_pairing_page_recovers()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        var bridge = Repository.Read("android/src/io/github/morty8170/emberdeck/AppBridge.java");
        // I-A: loadKey, saveKey and clearKey each prove the cable on access (bridge thread, at most 2 s); a write that
        // replaces or clears a stored key proves with that old key, only a first key keeps the pairing exemption.
        Assert.Matches(@"int document = activity\.keyReadToken\(\);[\s\S]*?activity\.provenForKey\(document, stored\)", bridge);
        Assert.Matches(@"public boolean saveKey[\s\S]*?activity\.writeProven\(document\)[\s\S]*?activity\.store\(\)\.saveKey\(", bridge);
        Assert.Matches(@"public void clearKey\(\) \{[\s\S]*?activity\.writeProven\(document\)[\s\S]*?activity\.store\(\)\.clearKey\(\)", bridge);
        Assert.Matches(@"KEY_PROOF_MS = (1\d{3}|2000);", code);
        Assert.Contains(".get(KEY_PROOF_MS, TimeUnit.MILLISECONDS)", code);
        Assert.Matches(@"boolean writeProven\(int document\) \{\s*String\[\] old = proofKey\(\);", code);
        Assert.Matches(@"boolean provenForKey\(int document, String\[\] key\) \{[\s\S]*?noteProof\(ticket, key, proof\)[\s\S]*?!cableTrust\.doubted\(document\)", code);
        Assert.Matches(@"int keyReadToken\(\) \{[\s\S]*?!cableTrust\.doubted\(document\)", code);
        // M-2: every thread reports through CableTrust with a ticket; nothing writes a bare flag any more.
        Assert.DoesNotContain("cableProven =", code);
        Assert.DoesNotContain("lastProofOk", code);
        Assert.Contains("cableTrust.begin()", code);
        // I-B: a failed cable request costs only a document with a key to lose; a page without one gets the cable back.
        Assert.Matches(@"public void onReceivedError\([\s\S]*?protectsKey\(\)[\s\S]*?cableTrust\.fail\(", code);
        Assert.Matches(@"if \(key == null && onCable && proof == PROOF_OK\) \{\s*cableTrust\.ok\(ticket,", code);
        // M-3: the first good proof for a doubted cable page loads it afresh.
        Assert.Matches(@"onCable && cable && document == navigation && cableTrust\.doubted\(document\)\) \{[\s\S]*?connect\(\);", code);
        // M-4: an answer to HEAD followed by a broken-off proof is something foreign on the port, not "unreachable".
        Assert.Contains("return proof == PROOF_GONE ? PROOF_FOREIGN : proof;", code);
        // USB gone (sticky USB_STATE, only a change from connected to not connected) counts as a failure at once.
        Assert.Contains("\"android.hardware.usb.action.USB_STATE\"", code);
        Assert.Contains("Context.RECEIVER_NOT_EXPORTED", code);
    }

    [Fact]
    public void Without_a_key_the_app_uses_the_cable_only_for_the_pairing_launch_from_the_PC()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        // Review RA I-1: any app may listen on localhost:<port>. Without a key neither connect() nor the 5-second check
        // tries the cable (or pulls a Wi-Fi page over to it) unless it is EmberDeck's own pairing launch.
        foreach (var place in new[] { "private void connect() {", "private void tick() {" })
        {
            var at = code.IndexOf(place, StringComparison.Ordinal);
            Assert.True(at >= 0, place);
            var end = code.IndexOf("\n    }\n", at, StringComparison.Ordinal);
            Assert.Contains("Connection.cableAllowed(", code.Substring(at, end - at));
        }
        Assert.Contains("Connection.needsSetup(", code);
        // Without a key a cable request (main frame or not) goes out only for the pairing launch's page.
        var intercept = code.IndexOf("public WebResourceResponse shouldInterceptRequest(", StringComparison.Ordinal);
        var body = code.Substring(intercept, code.IndexOf("\n        }\n", intercept, StringComparison.Ordinal) - intercept);
        Assert.Equal(2, Regex.Matches(body, @"Connection\.cableRequestWithoutKey\(origin, keylessPairTrust\(\)\)").Count);
        // A first key: only from a trusted page (the pairing launch's page, the profile's Wi-Fi page), never from any page.
        var write = code.IndexOf("int keyWriteToken() {", StringComparison.Ordinal);
        Assert.DoesNotContain("!store.hasKey()", code.Substring(write, code.IndexOf("\n    }\n", write, StringComparison.Ordinal) - write));
    }

    [Fact]
    public void Keyless_pairing_trust_ends_with_the_PC_s_pairing_window()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        string Body(string start)
        {
            var at = code.IndexOf(start, StringComparison.Ordinal);
            Assert.True(at >= 0, start);
            return code.Substring(at, code.IndexOf("\n    }\n", at, StringComparison.Ordinal) - at);
        }
        // Review FRA-I1: the pairing page without its own key trusts a bare HEAD answer only within the PC's pairing
        // window, bound to the launch the PC sent: no HEAD re-grant, no keyless cable request and no first key after it.
        Assert.Contains("Connection.pairTrustOpen(pairLaunchAt, SystemClock.elapsedRealtime())", Body("private boolean keylessPairTrust() {"));
        Assert.Contains("pairLaunchAt = pendingPairAt;", Body("private void chosen("));
        Assert.Contains("Connection.cableAllowed(key != null, onCable && keylessPairTrust())", Body("private void tick() {"));
        Assert.Matches(@"return old == null \? document == navigation && \(!Connection\.isCableOrigin\(origin\) \|\| keylessPairTrust\(\)\)", Body("boolean writeProven(int document) {"));
    }

    [Fact]
    public void The_keyless_pairing_window_covers_the_PC_s_whole_pairing()
    {
        // FRA follow-up: the window must outlast the PC's own pairing - the cable secret takes a pair frame for 120 s,
        // and the person at the PC then has up to 2 minutes to confirm - plus a few seconds until the key is saved, so a
        // slow confirmation never leaves an orphan device on the PC. Not much more: after it a bare HEAD answer is worth
        // nothing.
        var connection = Repository.Read("android/src/io/github/morty8170/emberdeck/Connection.java");
        var value = Regex.Match(connection, @"static final long PAIR_TRUST_MS = ([0-9_]+);");
        Assert.True(value.Success);
        var window = TimeSpan.FromMilliseconds(long.Parse(value.Groups[1].Value.Replace("_", "")));
        var pc = EmberDeck.Services.Remote.RemotePairing.QrLifetime + EmberDeck.Services.Remote.RemoteServer.PairConfirmTimeout;
        Assert.InRange(window, pc + TimeSpan.FromSeconds(5), pc + TimeSpan.FromSeconds(30));
    }

    [Fact]
    public void The_app_s_own_screens_never_keep_the_display_on_for_good()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        string Body(string start)
        {
            var at = code.IndexOf(start, StringComparison.Ordinal);
            Assert.True(at >= 0, start);
            return code.Substring(at, code.IndexOf("\n    }\n", at, StringComparison.Ordinal) - at);
        }
        // Review RA I-2: the page's standby, saver and dimming go with the page. Every own screen gives the brightness
        // back and lets the display go - the reconnect screen after a short retry window, set-up and the WebView screen
        // at once; a page that loads takes it again (the page then keeps it through setKeepAwake).
        Assert.Contains("ownScreenAwake(kind);", Body("private void show(View view, int kind, String code) {"));
        var own = Body("private void ownScreenAwake(int kind) {");
        Assert.Contains("brightness(-1);", own);
        Assert.Contains("ScreenAwake.retryLeft(", own);
        // FRA-M4: the window starts once and ends only with a page that really loaded, not with every load started.
        Assert.Contains("reconnectSince = ScreenAwake.windowStart(reconnectSince, now);", own);
        Assert.Matches(@"public void onPageFinished\([\s\S]*?!mainFrameFailed[\s\S]*?reconnectSince = ScreenAwake\.NOT_STARTED;", code);
        Assert.Contains("mainFrameFailed = false;", Body("private void navigate(String url, int level) {"));
        Assert.Contains("ui.postDelayed(releaseAwake, left);", own);
        // FRA follow-up: a load attempt takes the display only outside an expired reconnect window; a page that really
        // loaded takes it in any case.
        Assert.Matches(@"if \(ScreenAwake\.takeOnLoad\(reconnectSince, SystemClock\.elapsedRealtime\(\)\)\) \{\s*keepAwake\(true\);", Body("private void navigate(String url, int level) {"));
        Assert.Matches(@"public void onPageFinished\([\s\S]*?reconnectSince = ScreenAwake\.NOT_STARTED;\s*keepAwake\(true\);", code);
        Assert.Contains("ui.removeCallbacks(releaseAwake);", Body("protected void onDestroy() {"));
    }

    [Fact]
    public void Turning_the_phone_keeps_the_window_and_with_it_the_lit_display()
    {
        // An activity Android makes anew for a turn would load the page again and lose what the page said about the display.
        var activity = Regex.Match(Repository.Read("android/AndroidManifest.xml"), @"android:name=""\.MainActivity""[\s\S]*?android:configChanges=""([^""]+)""");
        Assert.True(activity.Success);
        Assert.Superset(new HashSet<string> { "orientation", "screenSize", "screenLayout", "smallestScreenSize" }, activity.Groups[1].Value.Split('|').ToHashSet());
    }

    [Fact]
    public void The_page_and_the_app_s_own_screens_wait_as_long_for_a_PC_that_is_gone()
    {
        // One rule for every device: the display stays on while the PC is there, and three minutes longer. The page counts it
        // itself (setKeepAwake), the app for the screens it shows instead of the page.
        var app = Regex.Match(Repository.Read("android/src/io/github/morty8170/emberdeck/ScreenAwake.java"), @"RETRY_WINDOW_MS = (\d+) \* (\d+) \* (\d+);");
        var page = Regex.Match(Repository.Read("src/ui/src/remote/KeepAwakeHelp.tsx"), @"export const GONE_AFTER_MS = ([0-9_]+);");
        Assert.True(app.Success && page.Success);
        Assert.Equal(app.Groups.Values.Skip(1).Aggregate(1L, (ms, part) => ms * long.Parse(part.Value)), long.Parse(page.Groups[1].Value.Replace("_", "")));
        Assert.Equal(TimeSpan.FromMinutes(3).TotalMilliseconds, double.Parse(page.Groups[1].Value.Replace("_", ""), System.Globalization.CultureInfo.InvariantCulture));
    }

    [Fact]
    public void No_service_worker_can_get_past_the_request_filter()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        // Review RA I-3: a service worker would answer navigations and requests of its origin itself, past
        // shouldInterceptRequest (main-frame proof, 503 during a gap, 403 origin filter). Every request of a service
        // worker (script, imports, fetches) is refused and its network loads are blocked, so none can register.
        var guard = code.IndexOf("private static void refuseServiceWorkers() {", StringComparison.Ordinal);
        Assert.True(guard >= 0);
        var body = code.Substring(guard, code.IndexOf("\n    }\n", guard, StringComparison.Ordinal) - guard);
        Assert.Contains("ServiceWorkerController.getInstance()", body);
        Assert.Matches(@"setServiceWorkerClient\(new ServiceWorkerClient\(\) \{[\s\S]*?return refused\(403, ""Forbidden""\);", body);
        Assert.Contains("setBlockNetworkLoads(true);", body);
        Assert.Contains("setAllowContentAccess(false);", body);
        Assert.Contains("setAllowFileAccess(false);", body);
        var create = code.IndexOf("private void createWebView() {", StringComparison.Ordinal);
        Assert.Contains("refuseServiceWorkers();", code.Substring(create, code.IndexOf("\n    }\n", create, StringComparison.Ordinal) - create));
        // A registration's script fetch that reaches the page's own client is refused there too, before anything else.
        Assert.Matches(@"public WebResourceResponse shouldInterceptRequest\(WebView view, WebResourceRequest request\) \{\s*if \(Connection\.serviceWorkerScript\(request\.getRequestHeaders\(\)\)\) \{\s*(//[^\n]*\s*)?return refused\(403, ""Forbidden""\);", code);
        // The page's client stays the first shouldInterceptRequest in the file (the other tests read its body).
        Assert.True(code.IndexOf("public WebResourceResponse shouldInterceptRequest(WebView view", StringComparison.Ordinal)
            == code.IndexOf("public WebResourceResponse shouldInterceptRequest(", StringComparison.Ordinal));
    }

    [Fact]
    public void A_pairing_launch_is_spent_only_when_its_page_loads()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        var store = Repository.Read("android/src/io/github/morty8170/emberdeck/CredentialStore.java");
        string Body(string start)
        {
            var at = code.IndexOf(start, StringComparison.Ordinal);
            Assert.True(at >= 0, start);
            return code.Substring(at, code.IndexOf("\n    }\n", at, StringComparison.Ordinal) - at);
        }
        // Review RA M-3: a first cable check that fails must not spend the launch - the PC's one re-send (B5) carries the
        // same address. A launch only checks the address; it is marked used when the pairing page itself loads.
        Assert.Contains("!store.pairingUsed(url)", Body("private void handleIntent("));
        Assert.DoesNotContain("firstUseOfPairing", code);
        Assert.Matches(@"if \(level == TRUST_PAIR\) \{\s*store\.markPairingUsed\(url\);", Body("private void navigate(String url, int level) {"));
        Assert.Contains("synchronized boolean pairingUsed(String url) {", store);
        Assert.Contains("synchronized void markPairingUsed(String url) {", store);
    }

    [Fact]
    public void A_refused_key_read_says_pending_and_the_page_is_loaded_afresh()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        var bridge = Repository.Read("android/src/io/github/morty8170/emberdeck/AppBridge.java");
        var page = Repository.Read("src/ui/src/remote/credentials.ts");
        // Review RA M-4: a key the page would get but cannot right now is "pending" (credentials.ts keyPendingAnswer), not
        // "no key" - the page waits instead of pairing a second device.
        Assert.Contains("static final String KEY_PENDING = \"pending\";", bridge);
        Assert.Contains("export const keyPendingAnswer = \"pending\";", page);
        Assert.Matches(@"public String loadKey\(\) \{[\s\S]*?return activity\.keyPending\(\) \? KEY_PENDING : """";", bridge);
        Assert.Contains("boolean keyPending() {", code);
        // A good proof overtaken by a failure doubts the document like a failed one: the app loads it afresh once the
        // cable proves again, so a waiting page never stays without its key.
        var at = code.IndexOf("boolean provenForKey(int document, String[] key) {", StringComparison.Ordinal);
        var body = code.Substring(at, code.IndexOf("\n    }\n", at, StringComparison.Ordinal) - at);
        // FRA-M3: only the page still shown, and without a new failure (no fresh ticket after a newer good proof).
        Assert.Matches(@"if \(document == navigation\) \{\s*cableTrust\.doubt\(document\);", body);
        Assert.DoesNotContain("cableTrust.fail(cableTrust.begin(), document, true);", body);
    }

    [Fact]
    public void A_pairing_launch_survives_the_restart_after_a_cable_gap()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        var store = Repository.Read("android/src/io/github/morty8170/emberdeck/CredentialStore.java");
        // Review FRA-M2: a launch that meets a gap in a process that used the cable restarts first; its pairing address
        // goes across the restart in the app's prefs (never in the intent) and is taken once by the new process.
        var handle = code.IndexOf("private void handleIntent(", StringComparison.Ordinal);
        var gap = code.IndexOf("if (gapped && cableUsed) {", handle, StringComparison.Ordinal);
        var carry = code.IndexOf("store.savePendingPair(", gap, StringComparison.Ordinal);
        Assert.True(carry > gap && carry < code.IndexOf("restartAfterGap(\"launch from the PC\");", gap, StringComparison.Ordinal));
        var create = code.IndexOf("protected void onCreate(", StringComparison.Ordinal);
        var taken = code.IndexOf("store.takePendingPair()", create, StringComparison.Ordinal);
        Assert.True(taken > create && taken < code.IndexOf("handleIntent(getIntent(), state == null);", create, StringComparison.Ordinal));
        Assert.Contains("Connection.carriedPairUsable(", code);
        Assert.Matches(@"synchronized void savePendingPair\(String url, long at\) \{\s*prefs\.edit\(\)[^;]*\.commit\(\);", store);
    }

    [Fact]
    public void A_pairing_launch_in_a_process_that_used_the_cable_restarts_first()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        string Body(string start)
        {
            var at = code.IndexOf(start, StringComparison.Ordinal);
            Assert.True(at >= 0, start);
            return code.Substring(at, code.IndexOf("\n    }\n", at, StringComparison.Ordinal) - at);
        }
        // F1 (CHKB): the WebView's connection pools may still hold a connection to whatever answered on the cable's port
        // (a program's pairing page kept alive): a new pairing launch is never loaded in such a process. It goes across a
        // restart in the prefs and the new process loads it on a fresh network stack.
        var handle = Body("private void handleIntent(");
        var used = handle.IndexOf("if (cableUsed) {", StringComparison.Ordinal);
        Assert.True(used > 0, "cableUsed check in handleIntent");
        var carry = handle.IndexOf("store.savePendingPair(url, at);", used, StringComparison.Ordinal);
        // Review FX3 I-1: like after a gap, the new process empties the HTTP cache before its first cable load (a page the
        // program sent with a long max-age would otherwise come from the disk cache): the gap mark first, committed with
        // the carried launch.
        var gap = handle.IndexOf("markGap(", used, StringComparison.Ordinal);
        Assert.True(gap > used && gap < carry, "gap marked before the launch is carried");
        var restart = handle.IndexOf("restartNow(", used, StringComparison.Ordinal);
        var here = handle.IndexOf("pendingPair = url;", used, StringComparison.Ordinal);
        Assert.True(carry > used && restart > carry && here > restart, "carry, restart, then (only otherwise) load here");
        Assert.True(handle.IndexOf("return;", restart, StringComparison.Ordinal) < here, "nothing loads in this process after the restart");
        // Repeats of the launch (the PC's resend) never load it in the process that ends: they wait for the next one.
        Assert.Matches(@"if \(restarting\) \{[\s\S]*?url\.equals\(carriedPair\)[\s\S]*?return;\s*\}", handle);
        // No backoff for it (the new process has not used the cable), and the gap's backoff stays with the gap.
        var now = Body("private void restartNow(String why) {");
        Assert.DoesNotContain("RestartBackoff.", now);
        Assert.Contains("startRestart()", now);
        Assert.Contains("RestartBackoff.waitFor(", Body("private void restartAfterGap(String why) {"));
        Assert.Contains("restartNow(", Body("private void restartAfterGap(String why) {"));
        // The PC's resend right after its launch brings the task back to the front, and Android drops Restart before it
        // is created (emulator): the process checks that it ended and starts Restart again - only while in front, so a
        // slow Restart never gets a second one that would end the new process.
        var start = Body("private boolean startRestart() {");
        Assert.Contains("new Intent(this, Restart.class)", start);
        Assert.Contains("ui.postDelayed(restartStill, RESTART_STILL_MS);", start);
        Assert.Contains("if (resumed && restartTries < RESTART_TRIES) {", Body("private void restartStill() {"));
        Assert.Contains("restartMayBeDropped();", Body("protected void onNewIntent(Intent intent) {"));
        Assert.Contains("restartMayBeDropped();", Body("protected void onResume() {"));
        // A carried launch survives Android creating the activity anew in the same process; a main process that a launch
        // started meanwhile is not replaced by Restart's own start.
        Assert.Contains("private static volatile CredentialStore.PendingPair carriedInProcess;", code);
        var restartCode = Repository.Read("android/src/io/github/morty8170/emberdeck/Restart.java");
        Assert.Contains("if (!ended.contains(p.pid)) {", restartCode);
    }

    [Fact]
    public void Every_own_screen_leaves_no_page_running_behind_it()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        var bridge = Repository.Read("android/src/io/github/morty8170/emberdeck/AppBridge.java");
        string Body(string start)
        {
            var at = code.IndexOf(start, StringComparison.Ordinal);
            Assert.True(at >= 0, start);
            return code.Substring(at, code.IndexOf("\n    }\n", at, StringComparison.Ordinal) - at);
        }
        // Review FRA-I2: no hidden page that keeps a WebSocket, finishes a pairing or talks to the bridge behind the
        // set-up or the reconnect screen.
        var blank = Body("private void blankPage() {");
        foreach (var step in new[] { "web.stopLoading();", "web.loadUrl(\"about:blank\");", "navigation++;", "pendingLoad = null;", "provenLoad.set(null);", "origin = null;", "trust = TRUST_NONE;" })
            Assert.Contains(step, blank);
        Assert.Contains("blankPage();", Body("private void showSetup(String error) {"));
        // App 1.1: the set-up screen that keeps what was typed (both addresses) ends the page the same way.
        Assert.Contains("blankPage();", Body("private void showSetup(String error, String lan, String vpn) {"));
        Assert.Contains("blankPage();", Body("private void showUnreachable(String code, int status) {"));
        // The window calls of the bridge count only while a page of the app's own choice is shown.
        foreach (var call in new[] { "setKeepAwake", "setOrientation", "setBrightness" })
        {
            var at = bridge.IndexOf("public void " + call + "(", StringComparison.Ordinal);
            Assert.Contains("activity.pageShown()", bridge.Substring(at, bridge.IndexOf("\n    }\n", at, StringComparison.Ordinal) - at));
        }
    }

    [Fact]
    public void After_a_cable_gap_the_app_restarts_its_process_before_it_uses_the_cable_again()
    {
        var code = Repository.Read("android/src/io/github/morty8170/emberdeck/MainActivity.java");
        var restart = Repository.Read("android/src/io/github/morty8170/emberdeck/Restart.java");
        var store = Repository.Read("android/src/io/github/morty8170/emberdeck/CredentialStore.java");
        // R23: a gap is marked by USB gone, any cable check that is not good, a bridge proof that fails, a failed cable
        // page and a refused cable connection.
        foreach (var place in new[] { "private void usbLost() {", "boolean provenForKey(int document, String[] key) {", "private void connect() {",
                     "private void tick() {", "public WebResourceResponse shouldInterceptRequest(", "public void onReceivedError(" })
        {
            var at = code.IndexOf(place, StringComparison.Ordinal);
            Assert.True(at >= 0, place);
            var end = code.IndexOf("\n    }\n", at, StringComparison.Ordinal);
            var body = code.Substring(at, (end < 0 ? code.Length : end) - at);
            Assert.True(body.Contains("markGap(", StringComparison.Ordinal), place);
        }
        Assert.Contains("net::ERR_CONNECTION_REFUSED", code);
        // While a gap is marked: no cable request (503) and no key on the cable.
        Assert.Matches(@"if \(gapped\) \{\s*if \(request\.isForMainFrame\(\)\) \{\s*proofRefusal = PROOF_BUSY;\s*\}\s*return refused\(503, ""Busy""\);", code);
        Assert.Matches(@"int keyReadToken\(\) \{[\s\S]*?!gapBlocksKey\(\)", code);
        Assert.Matches(@"int keyWriteToken\(\) \{[\s\S]*?!gapBlocksKey\(\)", code);
        // The WebView's connection pools live as long as the process: "used the cable" is process-wide, and only a process
        // that let a cable request through is restarted (at most one restart per gap); a clean one just ends the gap.
        Assert.Contains("private static volatile boolean cableUsed;", code);
        Assert.Matches(@"if \(!cableUsed\) \{\s*clearGap\(\);\s*return true;\s*\}\s*restartAfterGap\(", code);
        Assert.Contains("RestartBackoff.waitFor(", code);
        Assert.Contains("RestartBackoff.nextWait(", code);
        Assert.Contains("new Intent(this, Restart.class)", code);
        // A PC launch during a gap in a used process restarts first and leaves the pairing code unused.
        var handle = code.IndexOf("private void handleIntent(", StringComparison.Ordinal);
        var launch = code.IndexOf("if (gapped && cableUsed) {", handle, StringComparison.Ordinal);
        Assert.True(launch > 0 && launch < code.IndexOf("store.pairingUsed(url)", handle, StringComparison.Ordinal));
        // The state goes across the restart in the app's prefs, never in the intent: MainActivity starts without values.
        Assert.Contains("new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK)", restart);
        Assert.DoesNotContain("putExtra", restart.Substring(restart.IndexOf("new Intent(this, MainActivity.class)", StringComparison.Ordinal)));
        Assert.Contains("\"cable.gap\"", store);
        Assert.Matches(@"synchronized void noteRestart\(long at, long wait\) \{\s*prefs\.edit\(\)[^;]*\.commit\(\);", store);
    }
}
