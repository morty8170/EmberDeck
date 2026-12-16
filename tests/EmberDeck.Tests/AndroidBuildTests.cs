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
        // One activity, exported for the launcher only. EmberDeck's OPEN (addresses, pairing code) has its own entrance
        // that only the adb shell may start: android.permission.DUMP is held by the shell and granted to no store app.
        var activity = manifest.Descendants("activity").Single();
        Assert.Equal("true", (string?)activity.Attribute(android + "exported"));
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
}
