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
        Assert.Contains("SetupFlow.Next(button, _existing == null, _usageConfirmed, ProtectionNoteNeeded, _protectionConfirmed)", go, StringComparison.Ordinal);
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
