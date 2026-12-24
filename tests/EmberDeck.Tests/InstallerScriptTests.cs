using System.Text.RegularExpressions;
using EmberDeck.Setup;

namespace EmberDeck.Tests;

/// <summary>
/// Rules of the installer engine (installer/EmberDeck.iss) that cannot run here: no installer is executed on a
/// developer PC. These checks read the script; the full lifecycle runs on a throwaway CI runner
/// (scripts/Test-Installer.ps1 -Lifecycle, workflow installer-lifecycle). ISCC compiles the script in Build.ps1.
/// </summary>
public sealed class InstallerScriptTests
{
    private static readonly string Script = File.ReadAllText(Path.Combine(RepositoryRoot(), "installer", "EmberDeck.iss"));

    private static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "installer", "EmberDeck.iss"))) dir = dir.Parent;
        return dir?.FullName ?? throw new DirectoryNotFoundException("Repository nicht gefunden.");
    }

    /// <summary>A Pascal procedure or function, up to its closing "end;" at the start of a line.</summary>
    private static string Body(string name)
    {
        var start = Regex.Match(Script, $@"^(procedure|function) {name}\b", RegexOptions.Multiline);
        Assert.True(start.Success, name + " fehlt");
        var end = Regex.Match(Script[start.Index..], @"^end;", RegexOptions.Multiline);
        Assert.True(end.Success, name + " ohne Ende");
        return Script.Substring(start.Index, end.Index + end.Length);
    }

    [Fact]
    public void Claude_hooks_are_removed_at_every_uninstall_not_only_with_the_data()
    {
        var uninstall = Body("CurUninstallStepChanged");
        Assert.Contains("RemoveClaudeHooks();", uninstall);
        Assert.DoesNotContain("Configure-Claude", Body("RemoveUserIntegrations"));
        // Not tied to the question about deleting the data (and so also run silently).
        Assert.DoesNotMatch(@"if DeleteUserData then[^;]*RemoveClaudeHooks", uninstall);
        Assert.True(uninstall.IndexOf("RemoveClaudeHooks();", StringComparison.Ordinal) < uninstall.IndexOf("DeleteUserData :=", StringComparison.Ordinal));
    }

    [Fact]
    public void Only_the_EmberDeck_of_this_installation_is_closed()
    {
        // No closing by image name (that ended development copies and other accounts' installations) …
        Assert.DoesNotContain("/IM EmberDeck.exe", Script);
        Assert.DoesNotContain("IMAGENAME eq EmberDeck.exe", Script);
        // … but by path below the installation folder, process by process.
        var instances = Body("AppInstances");
        Assert.Contains("ExecutablePath", instances);
        Assert.Contains("ExpandConstant('{app}\\EmberDeck.exe')", instances);
        Assert.Contains("/PID ", Body("StopInstances"));
        // Started again only when the copy of the person running Setup was among them.
        Assert.Contains("AppWasRunning := Own;", Body("CloseApp"));
    }

    [Fact]
    public void EmberDeck_is_asked_through_its_own_window_and_forced_only_afterwards()
    {
        // taskkill without /F reaches only a window with a taskbar button, which EmberDeck does not have by default: it
        // reported success, nothing happened, and every update ended EmberDeck by force 15 s later. So its own window gets
        // the message, found by the title it has had in every version …
        Assert.Contains("Title=\"EmberDeck\"", Repository.Read("src/EmberDeck/MainWindow.xaml"));
        var ask = Body("AskWindow");
        Assert.Contains("(Title = 'EmberDeck') and PostMessage(Wnd, WM_CLOSE, 0, 0)", ask);
        // … and only when it belongs to exactly this process (a folder window called "EmberDeck" has the same title).
        Assert.True(ask.IndexOf("if Owner <> AskedPid then Exit;", StringComparison.Ordinal) is var owner and >= 0 && owner < ask.IndexOf("PostMessage", StringComparison.Ordinal));
        // Through Windows' list: FindWindow also returns the stand-ins Explorer keeps under the same title (605 of them on
        // the PC this was found on), and never got as far as EmberDeck's own window.
        Assert.Contains("EnumWindows(CreateCallback(@AskWindow), 0);", Body("AskToClose"));
        Assert.DoesNotMatch(@"FindWindow\w*@user32", Script);
        Assert.DoesNotMatch(@"FindWindow\w*\(", Script);
        // taskkill stays for a copy without such a window (still starting, another session); /F never without asking first.
        var stop = Body("StopInstances");
        Assert.Contains("if not Force and AskToClose(Pids[I]) then Continue;", stop);
        Assert.True(stop.IndexOf("AskToClose", StringComparison.Ordinal) < stop.IndexOf("taskkill.exe", StringComparison.Ordinal));
        var close = Body("CloseApp");
        Assert.True(close.IndexOf("StopInstances(False);", StringComparison.Ordinal) is var polite and >= 0 && polite < close.IndexOf("StopInstances(True);", StringComparison.Ordinal));
        Assert.Contains("ended by force", close);
    }

    [Fact]
    public void The_test_variant_closes_its_own_copy_so_an_update_with_EmberDeck_open_can_be_tried_here()
    {
        // The hosted runner cannot keep EmberDeck open, so the local installer test is the only one that sees this. It
        // stays inside its own folder ("EmberDeck Test"): the path check is the same as in the real variant.
        Assert.DoesNotContain("TestBuild", Body("AppInstances"));
        Assert.Contains("#define AppTitle \"EmberDeck Test\"", Script);
        Assert.Contains(@"DefaultDirName={autopf}\{#AppTitle}", Script);
        var test = Repository.Read("scripts/Test-Installer.ps1");
        Assert.Contains("'Update bei laufendem EmberDeck: sauber geschlossen, nicht erzwungen'", test);
        Assert.Contains("'Deinstallation bei laufendem EmberDeck: sauber geschlossen, nicht erzwungen'", test);
        // Started again without the agents: a test never asks Codex or Claude with this PC's accounts. The real one as ever.
        Assert.Matches(@"#ifdef TestBuild[^#]*(#define[^#]*)*#define RestartArgs ""--no-agents""\s*#else", Script);
        Assert.Contains("#define RestartArgs \"\"", Script);
        Assert.Contains("ended by force", test);
    }

    [Fact]
    public void The_uninstaller_closes_EmberDeck_before_giving_back_the_taskbar()
    {
        // Behind the lines of the test variant, which only closes its own copy and leaves everything else alone.
        var whole = Body("CurUninstallStepChanged");
        Assert.Matches(@"#ifdef TestBuild[^#]*if \(Step = usUninstall\) and not CloseApp\(\) then Abort;\s*Exit;\s*#endif", whole);
        var uninstall = whole[(whole.IndexOf("#endif", StringComparison.Ordinal) + 6)..];
        var close = uninstall.IndexOf("CloseApp()", StringComparison.Ordinal);
        Assert.True(close >= 0);
        Assert.True(close < uninstall.IndexOf("RestoreTaskbar();", StringComparison.Ordinal));
        Assert.Contains("Abort;", uninstall);
        Assert.Contains("english.AppNotClosedUninstall=", Script);
        Assert.Contains("german.AppNotClosedUninstall=", Script);
    }

    [Fact]
    public void A_failing_sensor_service_does_not_skip_the_restart_after_an_update()
    {
        var step = Body("CurStepChanged");
        var tryAt = Regex.Match(step, @"^\s*try\s*$", RegexOptions.Multiline).Index;
        var exceptAt = Regex.Match(step, @"^\s*except\s*$", RegexOptions.Multiline).Index;
        var startAt = step.IndexOf("Failure := StartReader();", StringComparison.Ordinal);
        var restartAt = step.IndexOf("ExecAsOriginalUser(", StringComparison.Ordinal);
        Assert.True(tryAt >= 0 && tryAt < startAt && startAt < exceptAt && exceptAt < restartAt, "Dienstschritte müssen vor dem Neustart in try/except stehen.");
        Assert.Contains("Report('warning ' + GetExceptionMessage);", step);
        Assert.Contains("WaitForState(4);", Body("StartReader"));
    }

    [Fact]
    public void A_sensor_service_stopped_by_Setup_is_started_again_however_Setup_ends()
    {
        // StopReader remembers that it stopped a running service, before waiting (an abort while waiting counts too) …
        var stop = Body("StopReader");
        var stopped = stop.IndexOf("if Code = 0 then ReaderStopped := True;", StringComparison.Ordinal);
        Assert.True(stopped > stop.IndexOf("ServiceControl('stop ' + CpuService)", StringComparison.Ordinal) && stopped < stop.IndexOf("WaitForState(1);", StringComparison.Ordinal));
        // … and the last step of every Setup run starts it again when it does not run (an error after stopping, a cancel,
        // a closed window). Only a start that worked clears the mark.
        var end = Body("DeinitializeSetup");
        Assert.Contains("not ReaderStopped", end);
        Assert.Contains("ReaderRunning()", end);
        Assert.Contains("StartReader()", end);
        Assert.Contains("ReaderStopped := False;", Body("StartReader"));
        // The cancel while closing uses the same start with retries.
        Assert.Contains("StartReader()", Body("RestoreAfterCancel"));
    }

    [Fact]
    public void Starting_the_sensor_service_retries_and_records_a_failure_for_the_app()
    {
        var start = Body("StartReader");
        Assert.Contains("for Attempt := 1 to 3 do begin", start);
        Assert.Contains("Sleep(2000);", start);
        // Never raises: the whole attempt sits in try/except, the failure is recorded after the last attempt.
        Assert.True(start.IndexOf("except", StringComparison.Ordinal) < start.IndexOf("RecordStartFailure(Code);", StringComparison.Ordinal));
        Assert.Contains("RegDeleteValue(HKLM64, SetupStatusKey, StartErrorName);", start);
        var record = Body("RecordStartFailure");
        Assert.Contains("RegWriteStringValue(HKLM64, SetupStatusKey, StartErrorName,", record);
        // Only the code and the time: nothing personal in HKLM.
        Assert.Contains("IntToStr(Code) + ' ' + GetDateTimeString('yyyy/mm/dd hh:nn:ss', '-', ':')", record);
        // Not in the service's own (volatile) key, and removed with the program.
        Assert.DoesNotContain("SetupStatusKey = 'SOFTWARE\\EmberDeck.CpuSensor';", Script);
        Assert.Contains("RegDeleteKeyIncludingSubkeys(HKLM64, SetupStatusKey);", Body("CurUninstallStepChanged"));
    }

    [Fact]
    public void Windows_service_control_is_started_by_its_full_path_only()
    {
        Assert.Contains("Exec(ExpandConstant('{sys}\\sc.exe'), Arguments,", Body("ServiceControl"));
        // Every other use of sc.exe goes through ServiceControl.
        Assert.Single(Regex.Matches(Script, @"sc\.exe'"));
    }

    [Fact]
    public void A_cancel_while_closing_is_honoured_before_files_are_replaced()
    {
        var prepare = Body("PrepareToInstall");
        var stop = prepare.IndexOf("StopReader();", StringComparison.Ordinal);
        var cancel = prepare.IndexOf("if CancelWanted() then begin", stop, StringComparison.Ordinal);
        var copying = prepare.IndexOf("Report('stage copying');", StringComparison.Ordinal);
        Assert.True(stop >= 0 && cancel > stop && cancel < copying);
        Assert.Contains("RestoreAfterCancel();", prepare[cancel..copying]);
        Assert.Contains("ExecAsOriginalUser(", Body("RestoreAfterCancel"));
    }

    [Fact]
    public void PawnIo_runs_from_Setups_protected_temporary_folder()
    {
        var pawnIo = Body("InstallPawnIo");
        Assert.Contains("ExpandConstant('{tmp}\\PawnIO_setup.exe')", pawnIo);
        Assert.Contains("CopyFile(Source, Path, False)", pawnIo);
        // The hash is taken of the copy that runs, after copying.
        Assert.True(pawnIo.IndexOf("CopyFile(", StringComparison.Ordinal) < pawnIo.IndexOf("GetSHA256OfFile(Path)", StringComparison.Ordinal));
    }

    [Fact]
    public void An_uninstall_started_by_the_app_skips_what_the_app_already_did()
    {
        var uninstall = Body("CurUninstallStepChanged");
        Assert.Contains("{param:USERDONE|0}", uninstall);
        Assert.Matches(@"if not UserDone then begin[\s\S]*DeleteUserData :=[\s\S]*RestoreTaskbar\(\);", uninstall);
    }

    [Fact]
    public void Signed_releases_can_be_made_mandatory_and_CI_builds_say_they_are_unsigned()
    {
        var root = RepositoryRoot();
        var policy = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(Path.Combine(root, "scripts", "release", "code-signing.json")))!;
        Assert.NotNull(policy["requiredForReleases"]?.GetValue<bool>());
        var build = File.ReadAllText(Path.Combine(root, "scripts", "Build.ps1"));
        Assert.Contains("requiredForReleases -eq $true", build);
        Assert.Contains("[switch]$AllowUnsigned", build);
        foreach (var workflow in new[] { "build.yml", "installer-lifecycle.yml" })
            Assert.Contains("Build.ps1 -Installer -AllowUnsigned", File.ReadAllText(Path.Combine(root, ".github", "workflows", workflow)));
    }

    [Fact]
    public void The_installer_lifecycle_runs_only_on_a_throwaway_runner_with_pinned_actions()
    {
        var root = RepositoryRoot();
        var script = File.ReadAllText(Path.Combine(root, "scripts", "Test-Installer.ps1"));
        Assert.Contains("$env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted'", script);
        var workflow = File.ReadAllText(Path.Combine(root, ".github", "workflows", "installer-lifecycle.yml"));
        Assert.Contains("permissions:\n  contents: read", workflow.Replace("\r\n", "\n"));
        Assert.DoesNotContain("pull_request", workflow);
        foreach (Match uses in Regex.Matches(workflow, @"uses:\s*(\S+)"))
            Assert.Matches(@"@[0-9a-f]{40}$", uses.Groups[1].Value);
        // Chocolatey only offers Inno Setup 6, the installer needs 7: both workflows take the official installer with
        // the same pinned version and checksum, otherwise the lifecycle stops before its first installer step.
        Assert.DoesNotContain("choco install innosetup", workflow);
        var build = File.ReadAllText(Path.Combine(root, ".github", "workflows", "build.yml"));
        Assert.DoesNotContain("choco install innosetup", build);
        var pin = new Regex(@"\$url = '(https://github\.com/jrsoftware/issrc/releases/download/is-[0-9_]+/innosetup-[0-9.]+-x64\.exe)'\s*\r?\n\s*\$sha256 = '([0-9a-f]{64})'");
        var lifecyclePin = pin.Match(workflow);
        var buildPin = pin.Match(build);
        Assert.True(lifecyclePin.Success, "installer-lifecycle.yml installs Inno Setup without a pinned official installer");
        Assert.True(buildPin.Success, "build.yml installs Inno Setup without a pinned official installer");
        Assert.Equal(buildPin.Groups[1].Value, lifecyclePin.Groups[1].Value);
        Assert.Equal(buildPin.Groups[2].Value, lifecyclePin.Groups[2].Value);
        Assert.Contains("if ($actual -ne $sha256) { throw", workflow);
        Assert.Contains("'.tools/InnoSetup'", workflow);
    }

    /// <summary>The setup window's check list follows the engine (x64 only, Windows 10 2004 or newer): an ARM64 device
    /// is refused before the Windows confirmation with its own reason, not with the engine's general error after it.</summary>
    [Fact]
    public void The_check_list_refuses_ARM64_before_the_engine_does()
    {
        Assert.Contains("ArchitecturesAllowed=x64os", Script);
        Assert.Contains("MinVersion=10.0.19041", Script);
        Assert.True(Engine.WindowsSupported(10, 22631, is64Bit: true, arm64: false, out var description, out var reason));
        // In the setup's language, which the layout test switches meanwhile.
        Assert.Contains(description, new[] { "Windows 11 · 64 Bit", "Windows 11 · 64-bit" });
        Assert.Equal("", reason);
        Assert.False(Engine.WindowsSupported(10, 22631, is64Bit: true, arm64: true, out description, out reason));
        Assert.Equal("Windows 11 · ARM64", description);
        Assert.Contains("ARM", reason);
        Assert.False(Engine.WindowsSupported(10, 19045, is64Bit: false, arm64: false, out description, out reason));
        Assert.Contains(description, new[] { "Windows 10 · 32 Bit", "Windows 10 · 32-bit" });
        Assert.DoesNotContain("ARM", reason);
        Assert.False(Engine.WindowsSupported(10, 18363, is64Bit: true, arm64: false, out _, out reason));
        Assert.Contains("2004", reason);
        // This test PC is x64: the real check passes.
        Assert.True(Engine.WindowsSupported(out _, out _));
    }

    [Fact]
    public void Only_one_installer_runs_at_a_time_and_an_empty_WebView2_key_does_not_count()
    {
        Assert.Contains("SetupMutex=EmberDeckSetup_{#AppIdGuid},Global\\EmberDeckSetup_{#AppIdGuid}", Script);
        var present = Body("WebView2Present");
        Assert.Contains("'pv'", present);
        Assert.Contains("'0.0.0.0'", present);
        Assert.DoesNotContain("not RegKeyExists(HKLM, 'SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate", Body("InitializeSetup"));
    }

    [Fact]
    public async Task The_WebView2_download_has_a_size_limit()
    {
        using var target = new MemoryStream();
        await Engine.CopyLimitedAsync(new MemoryStream(new byte[1000]), target, 1000, CancellationToken.None);
        Assert.Equal(1000, target.Length);
        await Assert.ThrowsAsync<InvalidDataException>(() => Engine.CopyLimitedAsync(new MemoryStream(new byte[1001]), new MemoryStream(), 1000, CancellationToken.None));
        Assert.Equal(10L * 1024 * 1024, Engine.WebView2BootstrapperLimit);
    }

    [Fact]
    public void The_engine_log_is_found_in_the_temp_folder_and_links_are_skipped()
    {
        var folder = Path.Combine(TestDataFolder.Root, "inno-log-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var since = DateTime.Now;
        var old = Path.Combine(folder, "Setup Log 2026-01-01 #001.txt");
        File.WriteAllText(old, "old"); File.SetLastWriteTime(old, since.AddHours(-1));
        Assert.Equal("", Engine.FindInnoLog(folder, since));
        var fresh = Path.Combine(folder, "Setup Log 2026-12-12 #002.txt");
        File.WriteAllText(fresh, "new");
        Assert.Equal(fresh, Engine.FindInnoLog(folder, since));
        Assert.Equal("", Engine.FindInnoLog(Path.Combine(folder, "missing"), since));
    }

    [Fact]
    public void A_warning_from_the_engine_reaches_the_setup_window()
    {
        var file = Path.Combine(TestDataFolder.Root, "progress-" + Guid.NewGuid().ToString("N") + ".txt");
        File.WriteAllText(file, "stage service\r\nwarning The sensor service could not be started (1275).\r\nstage finishing\r\ndone\r\n");
        Assert.Equal("The sensor service could not be started (1275).", Engine.WarningFrom(file));
        File.WriteAllText(file, "stage copying\r\ndone\r\n");
        Assert.Null(Engine.WarningFrom(file));
    }

    [Fact]
    public void The_firewall_rule_is_created_only_for_admin_installs_that_ask_for_it_and_removed_at_every_admin_uninstall()
    {
        var add = Body("AddRemoteRule");
        foreach (var part in new[] { "name=\"EmberDeck Remote Display\"", "dir=in", "action=allow", "protocol=TCP", "localport=47823", "profile=private", "remoteip=localsubnet", "program=\"' + ExpandConstant('{app}\\EmberDeck.exe')" })
            Assert.Contains(part, add);
        Assert.Contains("{sys}\\netsh.exe", Body("NetshExe"));
        Assert.Contains("Report('warning remote ' + CustomMessage('RemoteRuleFailed'));", add);
        // Only inside the admin block, only when asked (front end: /REMOTE=1, IT: task "remote").
        var step = Body("CurStepChanged");
        Assert.Matches(@"if IsAdminInstallMode then begin[\s\S]*if RemoteRuleWanted\(\) then AddRemoteRule\(\);\s*end;", step);
        Assert.Contains("{param:REMOTE|0}", Body("RemoteRuleWanted"));
        Assert.Contains("Name: \"remote\"; Description: \"{cm:RemoteTask}\"; Flags: unchecked; Check: IsAdminInstallMode", Script);
        var uninstall = Body("CurUninstallStepChanged");
        Assert.Matches(@"if IsAdminInstallMode then begin\s*RemoveRemoteRule\(\);", uninstall);
        // The pairing secrets go at every uninstall, not tied to the question about the data nor to /USERDONE.
        var secrets = uninstall.IndexOf("remote-devices.bin", StringComparison.Ordinal);
        Assert.True(secrets > uninstall.IndexOf("CloseApp()", StringComparison.Ordinal) && secrets < uninstall.IndexOf("if not UserDone then begin", StringComparison.Ordinal));
        // So does the whole folder of Google's Android tools EmberDeck loaded for the USB mode (R37: never shipped, never
        // left behind, an interrupted download included).
        var tools = uninstall.IndexOf(@"DelTree(ExpandConstant('{localappdata}\EmberDeck\tools'), True, True, True);", StringComparison.Ordinal);
        Assert.True(tools > uninstall.IndexOf("CloseApp()", StringComparison.Ordinal) && tools < uninstall.IndexOf("if not UserDone then begin", StringComparison.Ordinal));
        // Also the damaged copy RemoteDeviceStore sets aside and an unfinished write hold pairing secrets.
        foreach (var file in new[] { "remote-devices.bin.broken", "remote-devices.bin.tmp" })
        {
            var at = uninstall.IndexOf(@"DeleteFile(ExpandConstant('{localappdata}\EmberDeck\" + file + "'));", StringComparison.Ordinal);
            Assert.True(at > uninstall.IndexOf("CloseApp()", StringComparison.Ordinal) && at < uninstall.IndexOf("if not UserDone then begin", StringComparison.Ordinal), file);
        }
    }

    [Fact]
    public void A_per_user_uninstall_asks_windows_once_for_the_rule_the_app_added_and_says_so_honestly()
    {
        // "Nur für mich" runs the uninstaller without admin rights. The rule the app added ("Freigeben") is
        // looked for read-only (exactly this program), then removed with one elevated netsh; a declined prompt is said.
        var uninstall = Body("CurUninstallStepChanged");
        Assert.Matches(@"end\s+else if not UninstallSilent then begin\s+if not RemoveUserRemoteRule\(\) then MsgBox\(CustomMessage\('RemoteRuleKept'\), mbInformation, MB_OK\);", uninstall);
        var exists = Body("UserRemoteRuleExists");
        Assert.Contains("ExpandConstant('{sys}\\cmd.exe')", exists);
        Assert.Contains("advfirewall firewall show rule name=\"EmberDeck Remote Display\" verbose", exists);
        Assert.Contains("Pos(Lowercase(ExpandConstant('{app}\\EmberDeck.exe')), Lowercase(String(Output))) > 0", exists);
        var remove = Body("RemoveUserRemoteRule");
        Assert.True(remove.IndexOf("if not UserRemoteRuleExists() then Exit;", StringComparison.Ordinal) < remove.IndexOf("ShellExec('runas', NetshExe()", StringComparison.Ordinal));
        Assert.Contains("advfirewall firewall delete rule name=\"EmberDeck Remote Display\" dir=in program=\"' + ExpandConstant('{app}\\EmberDeck.exe')", remove);
        foreach (var language in new[] { "english", "german" })
        {
            Assert.Contains(language + ".RemoteRuleKept=", Script);
            // The final message no longer claims the rule went whatever happened.
            var final = Regex.Match(Script, "^" + language + @"\.UninstalledAll=(.*)$", RegexOptions.Multiline).Groups[1].Value;
            Assert.DoesNotContain("together with the firewall rule and the pairing data", final);
            Assert.DoesNotContain("ebenso die Firewall-Regel und die Kopplungsdaten", final);
        }
    }

    [Fact]
    public void The_remote_access_rule_goes_on_uninstall_and_is_never_added_by_the_installer()
    {
        // Remote access over a private VPN: its own rule ("EmberDeck Remote Access (VPN)") comes only from the app's button.
        // Uninstall removes it like the LAN rule: as admin directly, "just for me" with one prompt when it exists.
        Assert.DoesNotContain("add rule name=\"EmberDeck Remote Access (VPN)\"", Script);
        var uninstall = Body("CurUninstallStepChanged");
        Assert.Matches(@"if IsAdminInstallMode then begin\s+RemoveRemoteRule\(\);\s+RemoveVpnRule\(\);", uninstall);
        Assert.Matches(@"if not RemoveUserVpnRule\(\) then MsgBox\(CustomMessage\('VpnRuleKept'\), mbInformation, MB_OK\);\s+end;", uninstall);
        Assert.Contains("advfirewall firewall delete rule name=\"EmberDeck Remote Access (VPN)\" program=\"' + ExpandConstant('{app}\\EmberDeck.exe')", Body("RemoveVpnRule"));
        var exists = Body("UserVpnRuleExists");
        Assert.Contains("advfirewall firewall show rule name=\"EmberDeck Remote Access (VPN)\" verbose", exists);
        Assert.Contains("Pos(Lowercase(ExpandConstant('{app}\\EmberDeck.exe')), Lowercase(String(Output))) > 0", exists);
        var remove = Body("RemoveUserVpnRule");
        Assert.True(remove.IndexOf("if not UserVpnRuleExists() then Exit;", StringComparison.Ordinal) < remove.IndexOf("ShellExec('runas', NetshExe()", StringComparison.Ordinal));
        Assert.Contains("advfirewall firewall delete rule name=\"EmberDeck Remote Access (VPN)\" dir=in program=\"' + ExpandConstant('{app}\\EmberDeck.exe')", remove);
        // The name is the app's (FirewallRule.VpnRuleName).
        Assert.Contains("\"" + EmberDeck.Services.Remote.FirewallRule.VpnRuleName + "\"", Script);
        foreach (var language in new[] { "english", "german" }) Assert.Contains(language + ".VpnRuleKept=", Script);
    }

    [Fact]
    public void An_update_never_brings_back_a_firewall_rule_from_the_tasks_of_an_earlier_run()
    {
        // Inno restores the previous run's tasks for an update; "remote" counts only when chosen for this run
        // (/REMOTE=1, /TASKS="remote" on this command line) or in a new installation.
        var wanted = Body("RemoteRuleWanted");
        Assert.Contains("(WizardIsTaskSelected('remote') and ((WizardForm.PrevAppDir = '') or (Pos('remote', Lowercase(ExpandConstant('{param:TASKS|}'))) > 0)))", wanted);
        Assert.DoesNotMatch(@"or WizardIsTaskSelected\('remote'\);", wanted);
    }

    [Fact]
    public void The_usage_choice_and_the_remote_switch_reach_the_engine_only_for_new_all_users_installs()
    {
        var all = new InstallOptions { AllUsers = true, Usage = "devices" };
        Assert.True(all.OpenRemotePort);
        Assert.True(new InstallOptions { AllUsers = true, Usage = "both" }.OpenRemotePort);
        Assert.False(new InstallOptions { AllUsers = true, Usage = "panel" }.OpenRemotePort);
        Assert.False(new InstallOptions { AllUsers = false, Usage = "devices" }.OpenRemotePort);
        var file = Path.Combine(TestDataFolder.Root, "progress-" + Guid.NewGuid().ToString("N") + ".txt");
        File.WriteAllText(file, "stage service\r\nwarning The sensor service could not be started (1275).\r\nwarning remote The rule failed.\r\ndone\r\n");
        Assert.Equal("The sensor service could not be started (1275).", Engine.WarningFrom(file));
        Assert.Equal("The rule failed.", Engine.RemoteWarningFrom(file));
        File.WriteAllText(file, "warning remote Only the rule.\r\n");
        Assert.Null(Engine.WarningFrom(file));
    }

    [Fact]
    public void An_elevated_setup_starts_EmberDeck_through_the_desktop_shell()
    {
        var folder = Path.Combine(TestDataFolder.Root, "app-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        Assert.Null(Engine.AppStart(folder, false, "de", false));
        var exe = Path.Combine(folder, "EmberDeck.exe");
        File.WriteAllText(exe, "");
        var normal = Engine.AppStart(folder, false, "en", false)!;
        Assert.Equal(exe, normal.FileName);
        Assert.Contains("--first-run", normal.Arguments);
        var elevated = Engine.AppStart(folder, false, "en", true)!;
        Assert.EndsWith("explorer.exe", elevated.FileName, StringComparison.OrdinalIgnoreCase);
        Assert.Equal("\"" + exe + "\"", elevated.Arguments);
    }
}
