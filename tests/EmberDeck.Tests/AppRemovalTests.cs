using EmberDeck.Services;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Tests;

/// <summary>"EmberDeck vollständig entfernen" from the app and the start message without WebView2. Nothing here runs an
/// uninstaller, deletes data or touches the registry: only what would be started is checked.</summary>
public sealed class AppRemovalTests
{
    private static string NewFolder()
    {
        var folder = Path.Combine(TestDataFolder.Root, "removal-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        return folder;
    }

    [Fact]
    public void Only_a_copy_installed_by_Setup_has_an_uninstaller()
    {
        var folder = NewFolder();
        Assert.Null(SelfRemoval.Uninstaller(folder));
        File.WriteAllText(Path.Combine(folder, "unins000.exe"), "");
        // Inno's uninstaller needs its .dat next to it; a lone exe is not an installation.
        Assert.Null(SelfRemoval.Uninstaller(folder));
        File.WriteAllText(Path.Combine(folder, "unins000.dat"), "");
        Assert.Equal(Path.Combine(folder, "unins000.exe"), SelfRemoval.Uninstaller(folder));
        Assert.Null(SelfRemoval.Uninstaller(Path.Combine(folder, "missing")));
    }

    [Fact]
    public void The_uninstaller_runs_silently_and_skips_what_the_app_did()
    {
        var start = SelfRemoval.UninstallerStart(@"C:\Program Files\EmberDeck\unins000.exe");
        Assert.Equal("/SILENT /USERDONE=1", start.Arguments);
        Assert.True(start.UseShellExecute); // Windows asks for admin rights for an all-users installation
        Assert.Empty(start.Verb);
    }

    [Fact]
    public void The_data_folder_goes_only_after_the_program_is_gone()
    {
        var script = SelfRemoval.CleanupScript(new SelfRemoval.Cleanup(4242, 0, @"C:\Users\x\AppData\Local\Programs\Ember'Deck\EmberDeck.exe", @"C:\Users\x\AppData\Local\EmberDeck",
            true, null, null, []));
        Assert.Contains("Wait-Process -Id 4242", script);
        // Single quotes in paths are doubled, so a path cannot end the string.
        Assert.Contains("'C:\\Users\\x\\AppData\\Local\\Programs\\Ember''Deck\\EmberDeck.exe'", script);
        // Without a known uninstaller process: up to 30 minutes for the program file, as before.
        Assert.Contains("AddMinutes(30)", script);
        var wait = script.IndexOf("while ((Test-Path", StringComparison.Ordinal);
        var giveUp = script.IndexOf("exit 1", StringComparison.Ordinal);
        var delete = script.IndexOf("[IO.Directory]::Delete(", StringComparison.Ordinal);
        Assert.True(wait >= 0 && wait < giveUp && giveUp < delete);
        // .NET removes links inside the folder without following them; no Remove-Item -Recurse.
        Assert.DoesNotContain("Remove-Item", script);
    }

    /// <summary>The uninstaller asks Windows for admin rights only after it started, so a declined prompt is only known
    /// afterwards: the clean-up waits for the uninstaller, puts autostart and Claude hooks back while the program is still
    /// there, and deletes credentials (as the signed-in user) only once it is gone.</summary>
    [Fact]
    public void A_declined_uninstall_puts_autostart_and_hooks_back_and_keeps_the_credentials()
    {
        var cleanup = new SelfRemoval.Cleanup(4242, 5151, @"C:\Program Files\EmberDeck\EmberDeck.exe", @"C:\Users\x\AppData\Local\EmberDeck", true,
            "\"C:\\Program Files\\EmberDeck\\EmberDeck.exe\" --autostart", [@"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe", "-File", @"C:\Program Files\EmberDeck\scripts\Configure-Claude.ps1", "-Approvals"],
            ["EmberDeck/github-token", "EmberDeck/steam-key"]);
        var script = SelfRemoval.CleanupScript(cleanup);
        var app = script.IndexOf("Wait-Process -Id 4242", StringComparison.Ordinal);
        var uninstaller = script.IndexOf("Wait-Process -Id 5151 -Timeout 3600", StringComparison.Ordinal);
        var stillThere = script.IndexOf("if (Test-Path -LiteralPath 'C:\\Program Files\\EmberDeck\\EmberDeck.exe') {", StringComparison.Ordinal);
        var autostart = script.IndexOf("Set-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'EmberDeck' -Value '\"C:\\Program Files\\EmberDeck\\EmberDeck.exe\" --autostart'", StringComparison.Ordinal);
        var hooks = script.IndexOf("& 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe' '-File' 'C:\\Program Files\\EmberDeck\\scripts\\Configure-Claude.ps1' '-Approvals'", StringComparison.Ordinal);
        var giveUp = script.IndexOf("exit 1", StringComparison.Ordinal);
        var credential = script.IndexOf("'/delete:EmberDeck/github-token'", StringComparison.Ordinal);
        var data = script.IndexOf("[IO.Directory]::Delete(", StringComparison.Ordinal);
        Assert.True(app >= 0 && app < uninstaller && uninstaller < stillThere, script);
        Assert.True(stillThere < autostart && autostart < giveUp && stillThere < hooks && hooks < giveUp, script);
        Assert.True(giveUp < credential && credential < data, script);
        Assert.Contains(Path.Combine(Environment.SystemDirectory, "cmdkey.exe"), script);
        // Without deleting the data, credentials and the data folder are not touched at all.
        var keep = SelfRemoval.CleanupScript(cleanup with { DeleteData = false });
        Assert.DoesNotContain("cmdkey", keep);
        Assert.DoesNotContain("[IO.Directory]::Delete(", keep);
        Assert.Contains("Set-ItemProperty", keep);
    }

    /// <summary>The pairing secrets always go with the program (also when the data is kept); a rule a per-user installation
    /// created is removed through one elevated netsh, only when a rule for this exe exists, and only after the program is gone.</summary>
    [Fact]
    public void Pairing_secrets_and_a_per_user_firewall_rule_go_with_the_program_even_when_the_data_stays()
    {
        var cleanup = new SelfRemoval.Cleanup(4242, 5151, @"C:\Users\x\AppData\Local\Programs\EmberDeck\EmberDeck.exe", @"C:\Users\x\AppData\Local\EmberDeck", false,
            null, null, []) { RemoteDevicesFile = @"C:\Users\x\AppData\Local\EmberDeck\remote-devices.bin" };
        var script = SelfRemoval.CleanupScript(cleanup);
        var giveUp = script.IndexOf("exit 1", StringComparison.Ordinal);
        var secrets = script.IndexOf("[IO.File]::Delete('C:\\Users\\x\\AppData\\Local\\EmberDeck\\remote-devices.bin')", StringComparison.Ordinal);
        var show = script.IndexOf("advfirewall firewall show rule", StringComparison.Ordinal);
        var delete = script.IndexOf("advfirewall firewall delete rule name=\"EmberDeck Remote Display\" program=\"C:\\Users\\x\\AppData\\Local\\Programs\\EmberDeck\\EmberDeck.exe\"", StringComparison.Ordinal);
        Assert.True(giveUp >= 0 && giveUp < secrets, script);
        Assert.True(giveUp < show && show < delete, script);
        Assert.Contains("-Verb RunAs", script);
        Assert.Contains("(test copy)", script);
        Assert.Contains(Path.Combine(Environment.SystemDirectory, "netsh.exe"), script);
        // The data folder itself stays.
        Assert.DoesNotContain("[IO.Directory]::Delete(", script);
        // Without a known data folder file (older callers) nothing about the remote display is touched.
        Assert.DoesNotContain("netsh", SelfRemoval.CleanupScript(cleanup with { RemoteDevicesFile = null }));
    }

    /// <summary>Findings A2-3, A2-4, A2-6: every file with pairing secrets goes (also a damaged copy set aside and an
    /// unfinished write); an adb server EmberDeck started from tools is ended before the folder goes; the Windows prompt
    /// for the firewall rule comes last, so a prompt nobody answers holds up nothing (credentials and data go first).</summary>
    [Fact]
    public void The_firewall_prompt_comes_last_after_secrets_adb_credentials_and_data()
    {
        const string Data = @"C:\Users\x\AppData\Local\EmberDeck";
        var cleanup = new SelfRemoval.Cleanup(4242, 5151, @"C:\Users\x\AppData\Local\Programs\EmberDeck\EmberDeck.exe", Data, true,
            null, null, ["EmberDeck/github-token"]) { RemoteDevicesFile = Data + @"\remote-devices.bin", AdbToolsFolder = Data + @"\tools" };
        var script = SelfRemoval.CleanupScript(cleanup);
        var giveUp = script.IndexOf("exit 1", StringComparison.Ordinal);
        foreach (var file in new[] { "remote-devices.bin", "remote-devices.bin.broken", "remote-devices.bin.tmp" })
            Assert.True(script.IndexOf($"[IO.File]::Delete('{Data}\\{file}')", StringComparison.Ordinal) > giveUp, file);
        var kill = script.IndexOf("Get-CimInstance Win32_Process", StringComparison.Ordinal);
        var tools = script.IndexOf($"[IO.Directory]::Delete('{Data}\\tools', $true)", StringComparison.Ordinal);
        var credentials = script.IndexOf("cmdkey.exe", StringComparison.Ordinal);
        var data = script.IndexOf($"[IO.Directory]::Delete('{Data}', $true)", StringComparison.Ordinal);
        var prompt = script.IndexOf("-Verb RunAs", StringComparison.Ordinal);
        Assert.True(giveUp < kill && kill < tools && tools < credentials && credentials < data && data < prompt, script);
        // Only programs from EmberDeck's own tools folder, as the signed-in user (no elevated adb anywhere).
        Assert.Contains($".ExecutablePath.StartsWith('{Data}\\tools\\', [StringComparison]::OrdinalIgnoreCase)", script);
        Assert.Equal([Data + @"\remote-devices.bin", Data + @"\remote-devices.bin.broken", Data + @"\remote-devices.bin.tmp"], SelfRemoval.RemoteDevicesFiles(Data + @"\remote-devices.bin"));
    }

    [Fact]
    public void Removing_everything_waits_for_the_devices_and_adb_before_the_window_goes()
    {
        // Finding A2-6: Shutdown right after Close would cut off the stop that sends bye and removes adb's rules and server.
        var commands = Repository.Read("src/EmberDeck/MainWindow.Commands.cs");
        Assert.Contains("_ = Dispatcher.BeginInvoke(async () => { await RemoteStoppedAsync(); Close(); Application.Current.Shutdown(); });", commands, StringComparison.Ordinal);
        Assert.DoesNotContain("BeginInvoke(() => { Close(); Application.Current.Shutdown(); })", commands, StringComparison.Ordinal);
        // The elevated uninstaller never starts adb.
        Assert.DoesNotContain("adb", Repository.Read("installer/EmberDeck.iss"), StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>The whole folder of Google's Android tools that EmberDeck loaded for the USB mode (tools, an interrupted
    /// download included) goes with the program, after it is gone, also when the person keeps the data (ruling R37).</summary>
    [Fact]
    public void The_downloaded_android_tools_go_with_the_program_even_when_the_data_stays()
    {
        var cleanup = new SelfRemoval.Cleanup(4242, 5151, @"C:\Users\x\AppData\Local\Programs\EmberDeck\EmberDeck.exe", @"C:\Users\x\AppData\Local\EmberDeck", false,
            null, null, []) { AdbToolsFolder = @"C:\Users\x\AppData\Local\EmberDeck\tools" };
        var script = SelfRemoval.CleanupScript(cleanup);
        var giveUp = script.IndexOf("exit 1", StringComparison.Ordinal);
        var tools = script.IndexOf("[IO.Directory]::Delete('C:\\Users\\x\\AppData\\Local\\EmberDeck\\tools', $true)", StringComparison.Ordinal);
        Assert.True(giveUp >= 0 && giveUp < tools, script);
        // Only that folder: the data folder itself stays.
        Assert.DoesNotContain("[IO.Directory]::Delete('C:\\Users\\x\\AppData\\Local\\EmberDeck',", script);
        Assert.DoesNotContain("EmberDeck\\tools", SelfRemoval.CleanupScript(cleanup with { AdbToolsFolder = null }));
    }

    /// <summary>The clean-up script itself, run with a stand-in for the uninstaller (no autostart, hooks or credentials
    /// involved): declined, the data folder stays; uninstalled, it goes only after the uninstaller removed the program.</summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task The_clean_up_follows_the_result_of_the_uninstaller(bool removesProgram)
    {
        var folder = NewFolder();
        var program = Path.Combine(folder, "EmberDeck.exe");
        var data = Path.Combine(folder, "data");
        File.WriteAllText(program, "");
        Directory.CreateDirectory(data);
        File.WriteAllText(Path.Combine(data, "profile.json"), "{}");
        // The stand-in ends after a moment and, for a real uninstall, removes the program first.
        var standIn = new System.Diagnostics.ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", "Start-Sleep -Seconds 2" + (removesProgram ? $"; [IO.File]::Delete('{program.Replace("'", "''")}')" : "") })
            standIn.ArgumentList.Add(arg);
        // EmberDeck itself has already exited (a short process stands in for it).
        using var app = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/c exit 0") { UseShellExecute = false, CreateNoWindow = true })!;
        await app.WaitForExitAsync();
        using var uninstaller = System.Diagnostics.Process.Start(standIn)!;
        var script = SelfRemoval.CleanupScript(new SelfRemoval.Cleanup(app.Id, uninstaller.Id, program, data, true, null, null, []) { Grace = TimeSpan.FromSeconds(1) });
        var run = new System.Diagnostics.ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(script)) })
            run.ArgumentList.Add(arg);
        using var cleanup = System.Diagnostics.Process.Start(run)!;
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        await cleanup.WaitForExitAsync(limit.Token);
        Assert.True(uninstaller.HasExited); // it waited for the uninstaller
        Assert.Equal(removesProgram ? 0 : 1, cleanup.ExitCode);
        Assert.Equal(!removesProgram, Directory.Exists(data));
    }

    [Fact]
    public void Every_credential_the_app_writes_is_removed_with_the_data()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root != null && !File.Exists(Path.Combine(root.FullName, "installer", "EmberDeck.iss"))) root = root.Parent;
        var names = Directory.GetFiles(Path.Combine(root!.FullName, "src", "EmberDeck"), "*.cs", SearchOption.AllDirectories)
            .SelectMany(file => System.Text.RegularExpressions.Regex.Matches(File.ReadAllText(file), "CredentialStore\\.Write\\(\"([a-z0-9-]+)\"").Select(m => m.Groups[1].Value))
            .Distinct().ToArray();
        Assert.NotEmpty(names);
        foreach (var name in names) Assert.Contains(name, CredentialStore.Own);
    }

    [Fact]
    public void A_missing_WebView2_runtime_gets_a_plain_message_with_the_download_page()
    {
        var text = StartupProblem.Message(new WebView2RuntimeNotFoundException("Couldn't find a compatible Webview2 Runtime installation to host WebViews."), out var offer);
        Assert.True(offer);
        Assert.Contains("WebView2", text);
        Assert.DoesNotContain("Couldn't find", text);
        Assert.StartsWith("https://developer.microsoft.com/", StartupProblem.WebView2Page);
        // Other start problems keep their technical message (also in the log).
        Assert.Equal("boom", StartupProblem.Message(new InvalidOperationException("boom"), out offer));
        Assert.False(offer);
    }
}
