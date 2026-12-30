using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
namespace EmberDeck.Tests;

/// <summary>scripts/release/ReleaseChecks.ps1: Prepare-Release.ps1 stops early when the interface changed visibly since
/// the last tag and the new minor version has no what's-new tour (src/ui/src/onboarding/newsTour.ts), unless -NoTour
/// gives a reason. Patch versions may show their minor version's tour.</summary>
public sealed class ReleaseChecksTests
{
    private static readonly string Checks = Path.Combine(Repository.Root, "scripts", "release", "ReleaseChecks.ps1");

    [Fact]
    public void Finds_the_tours_of_newsTour_ts_including_a_fix_release_that_reuses_one()
    {
        var tours = Run("Get-TourVersions ([IO.File]::ReadAllText('" + Path.Combine(Repository.Root, "src", "ui", "src", "onboarding", "newsTour.ts") + "'))").AsArray()
            .Select(v => v!.GetValue<string>()).ToArray();
        Assert.Contains("0.25.0", tours);
        Assert.Contains("0.25.1", tours); // tours["0.25.1"] = tours["0.25.0"]
        Assert.Contains("0.23.0", tours);
    }

    [Theory]
    [InlineData("0.25.2", "0.25.1")] // a patch shows the newest tour of its minor version
    [InlineData("0.25.0", "0.25.0")]
    [InlineData("0.24.3", "0.24.0")]
    [InlineData("0.26.0", "")] // a new minor version needs its own
    [InlineData("1.25.0", "")]
    public void A_version_shows_the_newest_tour_of_its_minor_version(string version, string expected)
    {
        var found = RunOrNull($"Find-TourForVersion @('0.24.0', '0.25.0', '0.25.1', '0.25.3') '{version}'");
        Assert.Equal(expected, found?.GetValue<string>() ?? "");
    }

    [Fact]
    public void Counts_only_stylesheets_components_and_layout_code_of_the_interface()
    {
        var change = Run("""
            Get-LayoutChange @(
              "40`t10`tsrc/ui/src/widgets/Media.tsx",
              "5`t5`tsrc/ui/src/styles/app.css",
              "30`t0`tsrc/ui/src/gridCapacity.ts",
              "300`t0`tsrc/ui/src/widgets/Media.test.tsx",
              "200`t0`tsrc/ui/src/locales/en.ts",
              "90`t0`tsrc/ui/src/onboarding/newsTour.ts",
              "90`t0`tsrc/ui/src/onboarding/whatsNew.ts",
              "50`t0`tsrc/ui/src/bridge.ts",
              "-`t-`tsrc/ui/src/assets/art.tsx")
            """);
        Assert.Equal(4, change["files"]!.GetValue<int>());
        Assert.Equal(90, change["lines"]!.GetValue<int>());
        Assert.False(change["visible"]!.GetValue<bool>());
        Assert.True(Run("(Get-LayoutChange @(1..8 | ForEach-Object { \"1`t0`tsrc/ui/src/w$_.tsx\" })).visible").GetValue<bool>());
        Assert.True(Run("(Get-LayoutChange @(\"60`t40`tsrc/ui/src/shell/Dock.tsx\")).visible").GetValue<bool>());
    }

    [Fact]
    public void A_visible_change_without_a_tour_stops_unless_a_reason_is_given()
    {
        const string visible = "([pscustomobject]@{ files = 9; lines = 240; visible = $true })";
        var missing = Run($"Test-ReleaseTour '0.26.0' {visible} @('0.25.0', '0.25.1') '' 'v0.25.2'");
        Assert.False(missing["ok"]!.GetValue<bool>());
        Assert.Contains("newsTour.ts", missing["message"]!.GetValue<string>());
        Assert.Contains("-NoTour", missing["message"]!.GetValue<string>());
        Assert.Contains("v0.25.2", missing["message"]!.GetValue<string>());
        var reason = Run($"Test-ReleaseTour '0.26.0' {visible} @('0.25.0') 'only colour fixes, nothing to find' 'v0.25.2'");
        Assert.True(reason["ok"]!.GetValue<bool>());
        Assert.Contains("only colour fixes", reason["message"]!.GetValue<string>());
        // A patch release reuses the tour of its minor version; a small change needs none.
        Assert.True(Run($"(Test-ReleaseTour '0.26.1' {visible} @('0.26.0') '' 'v0.26.0').ok").GetValue<bool>());
        Assert.True(Run("(Test-ReleaseTour '0.27.0' ([pscustomobject]@{ files = 2; lines = 30; visible = $false }) @() '' 'v0.26.0').ok").GetValue<bool>());
    }

    [Fact]
    public void Prepare_release_checks_the_tour_before_it_changes_anything()
    {
        var script = Repository.Read("scripts/release/Prepare-Release.ps1");
        var check = script.IndexOf("Test-ReleaseTour $Version", StringComparison.Ordinal);
        Assert.True(check > 0, "Prepare-Release.ps1 runs Test-ReleaseTour");
        Assert.True(check < script.IndexOf("Step \"1/5 Version", StringComparison.Ordinal), "the tour check comes before the version is set");
        Assert.Contains("[string]$NoTour", script);
        Assert.Contains(".no-tour.txt", script);
    }

    /// <summary>The Android app (android/) ships inside EmberDeck, and EmberDeck updates it on a phone only when its
    /// versionCode rises: a release whose app changed since the last tag needs a higher versionCode in
    /// android/version.properties. Its tests (android/test) do not change the app; a new app needs nothing.</summary>
    [Fact]
    public void Android_app_changes_since_the_last_tag_need_a_higher_versionCode()
    {
        const string v3 = "(@('versionCode=3', 'versionName=1.2.0', 'bridgeApi=1') -join \"`n\")";
        const string v4 = "(@('versionCode=4', 'versionName=1.3.0', 'bridgeApi=1') -join \"`n\")";
        var same = Run($"Test-AndroidVersion @('android/src/io/github/morty8170/emberdeck/MainActivity.java') {v3} {v3} 'v0.31.0'");
        Assert.False(same["ok"]!.GetValue<bool>());
        Assert.Contains("versionCode", same["message"]!.GetValue<string>());
        Assert.Contains("v0.31.0", same["message"]!.GetValue<string>());
        Assert.Contains("android/version.properties", same["message"]!.GetValue<string>());
        Assert.True(Run($"(Test-AndroidVersion @('android/res/values/strings.xml', 'android/version.properties') {v3} {v4} 'v0.31.0').ok").GetValue<bool>());
        // Only tests of the app or other parts of EmberDeck changed: no new app version needed.
        Assert.True(Run($"(Test-AndroidVersion @('android/test/io/github/morty8170/emberdeck/ConnectionTest.java', 'src/ui/src/App.tsx') {v3} {v3} 'v0.31.0').ok").GetValue<bool>());
        Assert.True(Run($"(Test-AndroidVersion @() {v3} {v3} 'v0.31.0').ok").GetValue<bool>());
        // The app is new since the last tag (no version file there).
        Assert.True(Run($"(Test-AndroidVersion @('android/AndroidManifest.xml') '' {v3} 'v0.30.0').ok").GetValue<bool>());
        // A lower versionCode never passes (Android refuses a downgrade), nor a missing one.
        Assert.False(Run($"(Test-AndroidVersion @() {v4} {v3} 'v0.31.0').ok").GetValue<bool>());
        Assert.False(Run($"(Test-AndroidVersion @('android/AndroidManifest.xml') {v3} 'versionName=1.0.0' 'v0.31.0').ok").GetValue<bool>());
        // The build steps that shape the APK count like the app's sources; the test bench does not.
        Assert.False(Run($"(Test-AndroidVersion @('scripts/android/Build-Apk.ps1') {v3} {v3} 'v0.31.0').ok").GetValue<bool>());
        Assert.False(Run($"(Test-AndroidVersion @('scripts/android/AndroidTools.ps1') {v3} {v3} 'v0.31.0').ok").GetValue<bool>());
        Assert.True(Run($"(Test-AndroidVersion @('scripts/android/Test-AndroidApp.ps1') {v3} {v3} 'v0.31.0').ok").GetValue<bool>());
        // A new bridge version changes the app (BuildInfo) as well.
        const string v3Bridge2 = "(@('versionCode=3', 'versionName=1.2.0', 'bridgeApi=2') -join \"`n\")";
        Assert.False(Run($"(Test-AndroidVersion @('android/version.properties') {v3} {v3Bridge2} 'v0.31.0').ok").GetValue<bool>());
    }

    /// <summary>Android installs an update only over the same signing key: the release certificate
    /// (android/release-cert.sha256) never changes after a release has shipped the app.</summary>
    [Fact]
    public void Android_release_certificate_never_changes_after_a_release()
    {
        const string a = "'41a271eb277180cfdbd62c2f4355acfb7850972a2176fa48184deaae38030344'";
        const string b = "'0000000000000000000000000000000000000000000000000000000000000001'";
        Assert.True(Run($"(Test-AndroidCertificate {a} {a} 'v0.31.0').ok").GetValue<bool>());
        var changed = Run($"Test-AndroidCertificate {a} {b} 'v0.31.0'");
        Assert.False(changed["ok"]!.GetValue<bool>());
        Assert.Contains("android/release-cert.sha256", changed["message"]!.GetValue<string>());
        Assert.Contains("v0.31.0", changed["message"]!.GetValue<string>());
        // The first release with the app: nothing to compare with. A missing or broken file never passes.
        Assert.True(Run($"(Test-AndroidCertificate '' {a} 'v0.30.0').ok").GetValue<bool>());
        Assert.False(Run($"(Test-AndroidCertificate {a} '' 'v0.31.0').ok").GetValue<bool>());
        Assert.False(Run($"(Test-AndroidCertificate '' 'abc' 'v0.30.0').ok").GetValue<bool>());
    }

    [Fact]
    public void Prepare_release_checks_the_android_version_before_it_changes_anything()
    {
        var script = Repository.Read("scripts/release/Prepare-Release.ps1");
        var check = script.IndexOf("Test-AndroidVersion ", StringComparison.Ordinal);
        Assert.True(check > 0, "Prepare-Release.ps1 runs Test-AndroidVersion");
        Assert.True(check < script.IndexOf("Step \"1/5 Version", StringComparison.Ordinal), "the Android check comes before the version is set");
        Assert.Contains("git diff --name-only $lastTag -- android scripts/android/Build-Apk.ps1 scripts/android/AndroidTools.ps1", script);
        var certificate = script.IndexOf("Test-AndroidCertificate ", StringComparison.Ordinal);
        Assert.True(certificate > 0, "Prepare-Release.ps1 runs Test-AndroidCertificate");
        Assert.True(certificate < script.IndexOf("Step \"1/5 Version", StringComparison.Ordinal), "the certificate check comes before the version is set");
    }

    /// <summary>The emulator test never passes silently: exit code 2 (no emulator) blocks unless -SkipAndroidE2E gives a
    /// reason; the logic tests cannot be skipped; a build without the APK blocks.</summary>
    [Fact]
    public void Android_tests_and_the_apk_block_a_release_instead_of_passing_silently()
    {
        Assert.True(Run("(Test-AndroidLogicRun 0).ok").GetValue<bool>());
        Assert.False(Run("(Test-AndroidLogicRun 1).ok").GetValue<bool>());
        Assert.True(Run("(Test-AndroidE2ERun 0 $null).ok").GetValue<bool>());
        var noEmulator = Run("Test-AndroidE2ERun 2 $null");
        Assert.False(noEmulator["ok"]!.GetValue<bool>());
        Assert.Contains("-SkipAndroidE2E", noEmulator["message"]!.GetValue<string>());
        Assert.False(Run("(Test-AndroidE2ERun 1 $null).ok").GetValue<bool>());
        // The second bench (sharing) has the same rules and is called by its name.
        foreach (var code in new[] { 1, 2 })
        {
            var share = Run($"Test-AndroidE2ERun {code} $null 'Test-AndroidShare.ps1'");
            Assert.False(share["ok"]!.GetValue<bool>());
            Assert.Contains("Test-AndroidShare.ps1", share["message"]!.GetValue<string>());
        }
        var skipped = Run("Test-AndroidE2ERun 2 'no emulator, tested on a real phone'");
        Assert.True(skipped["ok"]!.GetValue<bool>());
        Assert.True(skipped["skipped"]!.GetValue<bool>());
        Assert.Contains("real phone", skipped["message"]!.GetValue<string>());
        Assert.False(Run("(Test-AndroidE2ERun 2 '  ').ok").GetValue<bool>()); // a reason is required
        Assert.True(Run("(Test-AndroidApkBuilt $true 'artifacts/android/EmberDeck.apk' 'AB12' 'AB12').ok").GetValue<bool>());
        Assert.False(Run("(Test-AndroidApkBuilt $false 'artifacts/android/EmberDeck.apk' '' '-').ok").GetValue<bool>());
        // A stale APK of an earlier build (hash differs from the shipped one, or none shipped) never passes.
        Assert.False(Run("(Test-AndroidApkBuilt $true 'artifacts/android/EmberDeck.apk' 'AB12' 'CD34').ok").GetValue<bool>());
        Assert.False(Run("(Test-AndroidApkBuilt $true 'artifacts/android/EmberDeck.apk' 'AB12' '-').ok").GetValue<bool>());
    }

    /// <summary>The phone page on the virtual iPhone: as with the emulator, no iPhone and no memory block a release unless a
    /// reason is given, and -RecordGate carries its result along.</summary>
    [Fact]
    public void The_iphone_test_blocks_a_release_instead_of_passing_silently()
    {
        Assert.True(Run("(Test-IPhoneRun 0 $null).ok").GetValue<bool>());
        foreach (var code in new[] { 1, 2, 3 })
        {
            var run = Run($"Test-IPhoneRun {code} $null");
            Assert.False(run["ok"]!.GetValue<bool>());
            if (code > 1) Assert.Contains("-SkipIPhone", run["message"]!.GetValue<string>());
        }
        var skipped = Run("Test-IPhoneRun 2 'tried on a real iPhone'");
        Assert.True(skipped["ok"]!.GetValue<bool>() && skipped["skipped"]!.GetValue<bool>());
        Assert.False(Run("(Test-IPhoneRun 2 '  ').ok").GetValue<bool>()); // a reason is required
        var carried = Run("Get-AndroidGateCarry \"tree=abc`nandroid=passed`niphone=skipped`niphoneSkipReason=tried on a real iPhone`n\" 'abc'");
        Assert.Equal("android=passed\niphone=skipped\niphoneSkipReason=tried on a real iPhone\n", carried["lines"]!.GetValue<string>());
    }

    /// <summary>-RecordGate re-records a green gate without running it again, but never invents an Android result: it
    /// carries over a passed (or skipped-with-reason) one for the same tree and refuses everything else.</summary>
    [Fact]
    public void Record_gate_carries_over_the_android_result_and_never_invents_one()
    {
        const string tree = "abc123";
        var passed = Run($"Get-AndroidGateCarry \"version=0.31.0`ntree={tree}`nreport=r.md`nandroid=passed`n\" '{tree}'");
        Assert.True(passed["ok"]!.GetValue<bool>());
        Assert.Equal("android=passed\n", passed["lines"]!.GetValue<string>());
        var skipped = Run($"Get-AndroidGateCarry \"tree={tree}`nandroid=e2e-skipped`nandroidE2ESkipReason=no emulator, real phone`n\" '{tree}'");
        Assert.True(skipped["ok"]!.GetValue<bool>());
        Assert.Contains("androidE2ESkipReason=no emulator, real phone", skipped["lines"]!.GetValue<string>());
        // Refused: no record, a record without Android, another tree, an empty current tree.
        foreach (var refused in new[] { "Get-AndroidGateCarry '' 'abc123'", "Get-AndroidGateCarry \"tree=abc123`n\" 'abc123'", $"Get-AndroidGateCarry \"tree=other`nandroid=passed`n\" '{tree}'", "Get-AndroidGateCarry \"tree=abc123`nandroid=passed`n\" ''" })
        {
            var result = Run(refused);
            Assert.False(result["ok"]!.GetValue<bool>(), refused);
            Assert.Contains("needs a full run (step 3b)", result["message"]!.GetValue<string>());
        }
        Assert.Contains("Get-AndroidGateCarry", Repository.Read("scripts/release/Prepare-Release.ps1"));
    }

    /// <summary>The download button switches to releases/latest/download/EmberDeck-Setup.exe only once the last tag's
    /// Publish-Release.ps1 refuses releases without that file (so the published release has it); until then the versioned
    /// link stays, and nothing else in the text changes.</summary>
    [Fact]
    public void The_download_button_switches_to_the_fixed_address_only_after_a_release_carries_the_file()
    {
        const string text = "a <a href=\"../../releases/download/v0.31.1/EmberDeck-Setup-0.31.1.exe\"> b [x](../../../releases/download/v0.31.1/EmberDeck-Setup-0.31.1.exe) c ../../releases/latest";
        Assert.Equal(text, Run($"Update-DownloadLink '{text}' ''")!.GetValue<string>());
        Assert.Equal(text, Run($"Update-DownloadLink '{text}' 'if (-not $versionedSetup) {{ $problems += \"installer missing\" }}'")!.GetValue<string>());
        var switched = Run($"Update-DownloadLink '{text}' '$problems += \"EmberDeck-Setup.exe missing in $release\"'")!.GetValue<string>();
        Assert.Equal(text.Replace("releases/download/v0.31.1/EmberDeck-Setup-0.31.1.exe", "releases/latest/download/EmberDeck-Setup.exe"), switched);
        Assert.Contains("EmberDeck-Setup.exe missing in", Repository.Read("scripts/release/Publish-Release.ps1"));
        Assert.Contains("Update-DownloadLink $text $lastPublishScript", Repository.Read("scripts/release/Prepare-Release.ps1"));
    }

    /// <summary>The gate record is what Publish-Release.ps1 trusts. It may only exist after the gate AND every Android
    /// check passed: parsed structurally (AST), the one call that writes it (besides -RecordGate) comes after each throw
    /// of step 3b and outside the gate block, and an older record is removed before anything runs.</summary>
    [Fact]
    public void The_gate_record_is_written_only_after_the_android_checks_passed()
    {
        var script = Path.Combine(Repository.Root, "scripts", "release", "Prepare-Release.ps1");
        var result = Run($$"""
            & {
            $e = $null; $t = $null
            $ast = [Management.Automation.Language.Parser]::ParseFile('{{script}}', [ref]$t, [ref]$e)
            function Ancestors($n) { $p = $n.Parent; while ($p) { $p; $p = $p.Parent } }
            $calls = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Write-GateRecord' }, $true))
            $writes = @($calls | Where-Object { -not (@(Ancestors $_) | Where-Object { $_ -is [Management.Automation.Language.IfStatementAst] -and $_.Clauses[0].Item1.Extent.Text -eq '$RecordGate' }) })
            $throws = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.ThrowStatementAst] -and ($n.Extent.Text -match 'e2eRun|logicRun|apkBuilt') }, $true))
            [pscustomobject]@{
                errors = @($e).Count
                writes = $writes.Count
                firstWriteLine = $(if ($writes.Count) { $writes[0].Extent.StartLineNumber } else { 0 })
                lastAndroidThrowLine = $(if ($throws.Count) { ($throws | ForEach-Object { $_.Extent.StartLineNumber } | Measure-Object -Maximum).Maximum } else { 0 })
                throwCount = $throws.Count
                inGateBlock = @($writes | Where-Object { @(Ancestors $_) | Where-Object { $_ -is [Management.Automation.Language.IfStatementAst] -and $_.Extent.Text -match 'Invoke-SecurityAudit' } }).Count
            }
            }
            """);
        Assert.Equal(0, result["errors"]!.GetValue<int>());
        Assert.Equal(1, result["writes"]!.GetValue<int>());
        Assert.Equal(3, result["throwCount"]!.GetValue<int>());      // APK, logic tests, emulator test
        Assert.True(result["firstWriteLine"]!.GetValue<int>() > result["lastAndroidThrowLine"]!.GetValue<int>(), "gate record written before the Android checks finished");
        Assert.Equal(0, result["inGateBlock"]!.GetValue<int>());
        Assert.Contains("gate.txt\") -Force", Repository.Read("scripts/release/Prepare-Release.ps1")); // older record removed first
        Assert.Contains("$gate.android", Repository.Read("scripts/release/Publish-Release.ps1"));
    }

    [Fact]
    public void Prepare_release_runs_the_four_android_checks_also_in_a_dry_run_and_the_tools_install_the_toolchain()
    {
        var script = Repository.Read("scripts/release/Prepare-Release.ps1");
        var step = script.IndexOf("Step '3b/5", StringComparison.Ordinal);
        Assert.True(step > script.IndexOf("Step '3/5", StringComparison.Ordinal) && step < script.IndexOf("Step '4/5", StringComparison.Ordinal));
        var section = script[step..script.IndexOf("Step '4/5", StringComparison.Ordinal)];
        foreach (var part in new[] { "Test-AndroidApkBuilt", "Test-AndroidLogic.ps1", "Test-AndroidApp.ps1", "Test-AndroidShare.ps1", "Test-AndroidE2ERun" }) Assert.Contains(part, section);
        // One bench after the other: the first waits until its emulator is gone, or the second would take the dying one.
        Assert.Contains("adb's list", Repository.Read("scripts/android/Test-AndroidApp.ps1"));
        Assert.DoesNotContain("-not $DryRun) { Write-Warning", section);
        Assert.Contains("[string]$SkipAndroidE2E", script);
        Assert.Contains("Install-AndroidToolchain.ps1", Repository.Read("scripts/release/Install-ReleaseTools.ps1"));
        var workflow = Repository.Read(".github/workflows/build.yml");
        Assert.Contains("Test-AndroidLogic.ps1", workflow);
        Assert.Contains("Build-Apk.ps1 -Debug", workflow);
        Assert.DoesNotContain("continue-on-error", workflow);
    }

    private static JsonNode Run(string expression) => RunOrNull(expression) ?? throw new Xunit.Sdk.XunitException($"no result: {expression}");

    private static JsonNode? RunOrNull(string expression)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command",
            $"$ErrorActionPreference = 'Stop'; . '{Checks}'; ConvertTo-Json -Compress -Depth 4 -InputObject ({expression})" }) start.ArgumentList.Add(arg);
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync(); var errors = process.StandardError.ReadToEndAsync();
        Assert.True(process.WaitForExit(30_000), "PowerShell did not finish");
        Assert.True(process.ExitCode == 0, errors.Result);
        var text = output.Result.Trim();
        return text.Length == 0 || text == "null" ? null : JsonNode.Parse(text);
    }
}
