using System.Text.RegularExpressions;
using EmberDeck.Setup;
using static EmberDeck.Setup.SetupFlow;

namespace EmberDeck.Tests;

/// <summary>The setup window's install buttons (finding A2-1): a new installation never installs without the usage page's
/// own "Installieren" – also not on the way through the Smart App Control note, the guide, the confirmation or "Nur für
/// mich installieren" – so the choice, and with it the firewall rule of an installation for all users, is always seen.</summary>
public sealed class SetupFlowTests
{
    private static readonly Button[] All = Enum.GetValues<Button>();

    [Fact]
    public void A_new_installation_passes_the_usage_page_whatever_button_leads_there()
    {
        foreach (var button in All.Where(b => b != Button.Notice && b != Button.Guide))
            foreach (var protectionNeeded in new[] { false, true })
                foreach (var protectionConfirmed in new[] { false, true })
                {
                    // The usage page's own button sets the confirmation before it asks; nothing else does.
                    var usageConfirmed = button == Button.Usage;
                    var next = Next(button, newInstall: true, usageConfirmed, protectionNeeded, protectionConfirmed);
                    if (!usageConfirmed) Assert.Equal(Step.Usage, next);
                    else Assert.NotEqual(Step.Usage, next);
                }
        // The protection pages ask their own question first, then the usage page follows.
        Assert.Equal(Step.Confirm, Next(Button.Notice, true, false, protectionNeeded: true, protectionConfirmed: false));
        Assert.Equal(Step.Confirm, Next(Button.Guide, true, false, protectionNeeded: true, protectionConfirmed: false));
        Assert.Equal(Step.Usage, Next(Button.Notice, true, false, protectionNeeded: false, protectionConfirmed: false));
        Assert.Equal(Step.Usage, Next(Button.Confirm, true, false, protectionNeeded: true, protectionConfirmed: true));
    }

    [Fact]
    public void Every_way_through_the_smart_app_control_note_ends_after_the_usage_page()
    {
        // "Mehr erfahren" → "Trotzdem installieren" → "Ja, installieren": the usage page, then the installation.
        Assert.Equal(Step.Confirm, Next(Button.Notice, true, usageConfirmed: false, true, protectionConfirmed: false));
        Assert.Equal(Step.Usage, Next(Button.Confirm, true, usageConfirmed: false, true, protectionConfirmed: true));
        Assert.Equal(Step.Install, Next(Button.Usage, true, usageConfirmed: true, true, protectionConfirmed: true));
        // The usual way: welcome → usage → note → confirmation → installation.
        Assert.Equal(Step.Usage, Next(Button.Welcome, true, false, true, false));
        Assert.Equal(Step.Notice, Next(Button.Usage, true, true, true, false));
        Assert.Equal(Step.Confirm, Next(Button.Notice, true, true, true, false));
        Assert.Equal(Step.Install, Next(Button.Confirm, true, true, true, true));
        // Without Smart App Control: welcome → usage → installation.
        Assert.Equal(Step.Install, Next(Button.Usage, true, true, false, false));
    }

    [Fact]
    public void An_update_keeps_its_usage_and_only_meets_the_protection_note()
    {
        Assert.Equal(Step.Install, Next(Button.Welcome, newInstall: false, false, false, false));
        Assert.Equal(Step.Notice, Next(Button.Welcome, false, false, true, false));
        Assert.Equal(Step.Confirm, Next(Button.Notice, false, false, true, false));
        Assert.Equal(Step.Install, Next(Button.Confirm, false, false, true, true));
        Assert.Equal(Step.Install, Next(Button.UserInstall, false, false, false, false));
    }

    // ---- "Was darf ein Handy oder Tablet?" (Android app plan, task 5.4) ----

    [Fact]
    public void RightsPageOnlyForDevicesOrBoth()
    {
        Assert.False(DeviceRightsChoice.Needed("panel"));
        Assert.True(DeviceRightsChoice.Needed("devices"));
        Assert.True(DeviceRightsChoice.Needed("both"));
        Assert.False(DeviceRightsChoice.Needed("unknown"));
        // After the usage page's own button a new installation meets the rights page, then the rest of the way.
        Assert.Equal(Step.Rights, Next(Button.Usage, true, usageConfirmed: true, false, false, rightsNeeded: true, rightsConfirmed: false));
        Assert.Equal(Step.Install, Next(Button.Usage, true, true, false, false, rightsNeeded: false, rightsConfirmed: false));
        Assert.Equal(Step.Install, Next(Button.Rights, true, true, false, false, rightsNeeded: true, rightsConfirmed: true));
        Assert.Equal(Step.Notice, Next(Button.Rights, true, true, true, false, rightsNeeded: true, rightsConfirmed: true));
        // The protection pages do not skip it: with the usage chosen but the rights not, "Ja, installieren" leads there.
        Assert.Equal(Step.Rights, Next(Button.Confirm, true, true, true, true, rightsNeeded: true, rightsConfirmed: false));
        Assert.Equal(Step.Usage, Next(Button.Welcome, true, false, false, false, rightsNeeded: true, rightsConfirmed: false));
    }

    [Fact]
    public void RightsPageAllCheckedByDefault()
    {
        Assert.Equal(8, DeviceRightsChoice.Items.Count);
        // The rows follow the rights table; the written token list keeps the order of RemoteDefaults.SetupTokens.
        Assert.Equal(new[] { "control", "haScripts", "launch", "pcActions", "pcControl", "discord", "approvals", "data" }, DeviceRightsChoice.Items.Select(i => i.Token));
        Assert.Equal(new[] { "control", "launch", "haScripts", "pcActions", "pcControl", "discord", "approvals", "data" }, DeviceRightsChoice.AllTokens);
        Assert.Contains("Discord-Sprachkanal", DeviceRightsChoice.Items[7].GermanDetail, StringComparison.Ordinal);
        Assert.Contains("Discord voice channel", DeviceRightsChoice.Items[7].EnglishDetail, StringComparison.Ordinal);
        Assert.All(DeviceRightsChoice.Items, i => Assert.True(i.Default));
        Assert.All(DeviceRightsChoice.Items, i => Assert.False(string.IsNullOrWhiteSpace(i.Title(false)) || string.IsNullOrWhiteSpace(i.Title(true)) || string.IsNullOrWhiteSpace(i.Detail(false)) || string.IsNullOrWhiteSpace(i.Detail(true))));
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
        // The window builds its rows from that table and checks them as it says (nothing of its own).
        Assert.Contains("foreach (var item in DeviceRightsChoice.Items)", window, StringComparison.Ordinal);
        Assert.Contains("IsChecked = item.Default", window, StringComparison.Ordinal);
        Assert.Contains("x:Name=\"RightsPage\"", Repository.Read("src/EmberDeck.Setup/MainWindow.xaml"), StringComparison.Ordinal);
    }

    [Fact]
    public void UpdateSkipsRightsPage()
    {
        foreach (var button in All)
            foreach (var protectionNeeded in new[] { false, true })
                Assert.NotEqual(Step.Rights, Next(button, newInstall: false, usageConfirmed: false, protectionNeeded, protectionConfirmed: protectionNeeded, rightsNeeded: true, rightsConfirmed: false));
        // And the window writes the choice for a new installation only.
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
        Assert.Contains("if (_existing == null && !_payload.TestBuild) { Engine.SetUpdateMode(UpdatesBox.IsChecked == true); Engine.SetUsage(options.Usage); Engine.SetDeviceRights(options.DeviceRights); }", window, StringComparison.Ordinal);
    }

    [Fact]
    public void TokensWrittenExactly()
    {
        var all = DeviceRightsChoice.Items.Select(_ => true).ToArray();
        Assert.Equal("control,launch,haScripts,pcActions,pcControl,discord,approvals,data", DeviceRightsChoice.Tokens(all));
        // Nothing checked: "view" (ruling R12), never an empty value.
        Assert.Equal("view", DeviceRightsChoice.Tokens(new bool[8]));
        // Data alone stays a choice of its own; the extra rights need "control" and are left out without it.
        Assert.Equal("view,data", DeviceRightsChoice.Tokens(new[] { false, false, false, false, false, false, false, true }));
        Assert.Equal("control", DeviceRightsChoice.Tokens(new[] { true, false, false, false, false, false, false, false }));
        Assert.Equal("view", DeviceRightsChoice.Tokens(new[] { false, true, true, true, true, true, true, false }));
        Assert.Equal("control,pcControl,data", DeviceRightsChoice.Tokens(new[] { true, false, false, false, true, false, false, true }));
        // A wrong count never writes a partial answer.
        Assert.Equal("view", DeviceRightsChoice.Tokens(new[] { true }));
        // "launch" is a tier: it carries "control" with it.
        Assert.Equal("control,launch", DeviceRightsChoice.Tokens(new[] { true, false, true, false, false, false, false, false }));
        // Rows in the order of the rights table, tokens in the order of the app's list.
        Assert.Equal("control,launch,haScripts", DeviceRightsChoice.Tokens(new[] { true, true, true, false, false, false, false, false }));
        Assert.Equal("control,haScripts,discord", DeviceRightsChoice.Tokens(new[] { true, true, false, false, false, true, false, false }));
    }

    [Fact]
    public void The_rights_page_names_both_ways_and_says_that_wifi_is_unencrypted()
    {
        // Review RB M4: the page preselects every right, so it carries the pairing dialog's Wi-Fi sentence
        // (RemotePairPrompt), and devices paired over the USB cable count as well as those on the Wi-Fi.
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
        Assert.Contains("RightsNetwork.Text = L.T(\"Das gilt nur für Geräte, die du am PC koppelst – im WLAN oder per USB-Kabel.\", \"This applies only to devices you pair on the PC – over Wi-Fi or the USB cable.\");", window, StringComparison.Ordinal);
        Assert.Contains("RightsWifi.Text = L.T(\"Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.\", \"Unencrypted over Wi-Fi – only in your own home network. Safest over the USB cable with the EmberDeck app.\");", window, StringComparison.Ordinal);
        Assert.Contains("Loc.T(\"Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.\",", Repository.Read("src/EmberDeck/Services/RemotePairPrompt.cs"), StringComparison.Ordinal);
        var xaml = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml");
        Assert.Contains("x:Name=\"RightsWifi\"", xaml, StringComparison.Ordinal);
        Assert.DoesNotContain("selben WLAN", xaml + window, StringComparison.Ordinal);
        // Review RC M-2: the page sets the defaults for new devices, so it names where those are changed later (as the
        // app's step does), not the rights of one paired device.
        Assert.Contains("RightsLater.Text = L.T(\"Du kannst das später ändern (Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“).\", \"You can change this later (Settings → Phone & tablet → “Default rights for new devices”).\");", window, StringComparison.Ordinal);
        Assert.DoesNotContain("Gerät → Rechte", xaml + window, StringComparison.Ordinal);
    }

    [Fact]
    public void RightsComeBackAsTheyWereWhenControlIsSwitchedOnAgain()
    {
        // Turning "Bedienen" off and on again restores the individual choices (as the app's step does), not "all checked".
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
        Assert.Contains("_rightsBeforeControlOff", window, StringComparison.Ordinal);
        Assert.Contains("_rightsBeforeControlOff[row.Item.Token] = row.Box.IsChecked == true;", window, StringComparison.Ordinal);
        Assert.Contains("_rightsBeforeControlOff.TryGetValue(row.Item.Token, out var before) ? before : row.Item.Default", window, StringComparison.Ordinal);
        Assert.DoesNotContain("row.Box.IsChecked = control.IsChecked == true;", window, StringComparison.Ordinal);
    }

    [Fact]
    public void The_registry_value_holds_the_tokens_and_only_known_ones()
    {
        var key = @"Software\EmberDeckSetupTest-" + Guid.NewGuid().ToString("N");
        try
        {
            Engine.SetDeviceRights("control,launch,data", Microsoft.Win32.Registry.CurrentUser, key);
            using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key)) Assert.Equal("control,launch,data", k!.GetValue("DeviceRights"));
            // An unknown or empty list writes nothing (the app then offers everything by default).
            Engine.SetDeviceRights("control,evil", Microsoft.Win32.Registry.CurrentUser, key);
            Engine.SetDeviceRights("", Microsoft.Win32.Registry.CurrentUser, key);
            using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key)) Assert.Equal("control,launch,data", k!.GetValue("DeviceRights"));
            Engine.SetDeviceRights("view", Microsoft.Win32.Registry.CurrentUser, key);
            using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key)) Assert.Equal("view", k!.GetValue("DeviceRights"));
        }
        finally { Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(key, throwOnMissingSubKey: false); }
    }

    [Fact]
    public void The_setup_window_routes_every_install_button_through_the_flow()
    {
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
        // Only the usage page's own button confirms the usage.
        Assert.Single(Regex.Matches(window, @"_usageConfirmed = true"));
        Assert.Contains("if (sender == UsageInstallButton) _usageConfirmed = true;", window, StringComparison.Ordinal);
        // The installation starts in one place only: Go, after SetupFlow.Next.
        Assert.Single(Regex.Matches(window, @"_ = InstallAsync\("));
        var go = window[window.IndexOf("private void Go(SetupFlow.Button button)", StringComparison.Ordinal)..];
        go = go[..go.IndexOf("\n    }", StringComparison.Ordinal)];
        Assert.Contains("SetupFlow.Next(button, _existing == null, _usageConfirmed, ProtectionNoteNeeded, _protectionConfirmed, DeviceRightsChoice.Needed(Usage), _rightsConfirmed)", go, StringComparison.Ordinal);
        Assert.Contains("default: _ = InstallAsync(CurrentUser.IsChecked != true); break;", go, StringComparison.Ordinal);
        foreach (var handler in new[] { "OnConfirmInstall", "OnUserInstall", "OnInstall" })
        {
            var body = window[window.IndexOf("private void " + handler + "(", StringComparison.Ordinal)..];
            body = body[..body.IndexOf("\n    private ", 1, StringComparison.Ordinal)];
            Assert.Contains("Go(", body, StringComparison.Ordinal);
            Assert.DoesNotContain("InstallAsync(", body, StringComparison.Ordinal);
        }
        // Finding A2-5: the usage page says the choice can be changed later, in both languages.
        Assert.Contains("UsageLater.Text = L.T(\"Du kannst das später jederzeit ändern (Einstellungen → Anzeige & Geräte).\", \"You can change this any time later (Settings → Display & devices).\");", window, StringComparison.Ordinal);
        Assert.Contains("x:Name=\"UsageLater\"", Repository.Read("src/EmberDeck.Setup/MainWindow.xaml"), StringComparison.Ordinal);
    }
}
