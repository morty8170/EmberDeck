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
    public void The_uninstaller_closes_EmberDeck_before_giving_back_the_taskbar()
    {
        var uninstall = Body("CurUninstallStepChanged");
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
        var waitAt = step.IndexOf("WaitForState(4);", StringComparison.Ordinal);
        var restartAt = step.IndexOf("ExecAsOriginalUser(", StringComparison.Ordinal);
        Assert.True(tryAt >= 0 && tryAt < waitAt && waitAt < exceptAt && exceptAt < restartAt, "Dienstschritte müssen vor dem Neustart in try/except stehen.");
        Assert.Contains("Report('warning ' + GetExceptionMessage);", step);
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
        Assert.Contains("choco install innosetup --version ", workflow);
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
