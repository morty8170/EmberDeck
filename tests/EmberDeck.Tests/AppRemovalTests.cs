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
        var script = SelfRemoval.CleanupScript(4242, @"C:\Users\x\AppData\Local\Programs\Ember'Deck\EmberDeck.exe", @"C:\Users\x\AppData\Local\EmberDeck");
        Assert.Contains("Wait-Process -Id 4242", script);
        // Single quotes in paths are doubled, so a path cannot end the string.
        Assert.Contains("'C:\\Users\\x\\AppData\\Local\\Programs\\Ember''Deck\\EmberDeck.exe'", script);
        var wait = script.IndexOf("while ((Test-Path", StringComparison.Ordinal);
        var giveUp = script.IndexOf("{ exit 1 }", StringComparison.Ordinal);
        var delete = script.IndexOf("[IO.Directory]::Delete(", StringComparison.Ordinal);
        Assert.True(wait >= 0 && wait < giveUp && giveUp < delete);
        // .NET removes links inside the folder without following them; no Remove-Item -Recurse.
        Assert.DoesNotContain("Remove-Item", script);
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
