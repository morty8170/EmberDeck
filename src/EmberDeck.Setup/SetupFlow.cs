namespace EmberDeck.Setup;

/// <summary>
/// Where an install button of the setup window leads (pure; linked into the tests). A new installation installs only
/// after the usage page's own "Installieren": the choice – and with it the firewall rule an installation for all users
/// adds for phones and tablets – is always seen, whichever way the person came (welcome, options, the Smart App Control
/// note and guide, the confirmation, "Nur für mich installieren" after a declined prompt). The protection pages ask their
/// own question first ("Trotzdem installieren" → the small dialog), an update keeps the usage it has.
/// </summary>
public static class SetupFlow
{
    /// <summary>The button pressed: "Installieren" on the welcome or options page, on the usage page, on the protection
    /// note, in the guide, "Ja, installieren" in the confirmation, "Nur für mich installieren" on the error page.</summary>
    public enum Button { Welcome, Usage, Notice, Guide, Confirm, UserInstall }

    /// <summary>What comes next: the usage page, the protection note, the confirmation, or the installation.</summary>
    public enum Step { Usage, Notice, Confirm, Install }

    /// <param name="usageConfirmed">The usage page's own button was pressed (set by the caller before asking for it).</param>
    /// <param name="protectionNeeded">Smart App Control on or evaluating for an unsigned setup.</param>
    /// <param name="protectionConfirmed">"Ja, installieren" was pressed (set by the caller before asking for it).</param>
    public static Step Next(Button button, bool newInstall, bool usageConfirmed, bool protectionNeeded, bool protectionConfirmed)
    {
        var protectionOpen = protectionNeeded && !protectionConfirmed;
        if (protectionOpen && (button == Button.Notice || button == Button.Guide)) return Step.Confirm;
        if (newInstall && !usageConfirmed) return Step.Usage;
        if (button == Button.Confirm || button == Button.UserInstall) return Step.Install;
        return protectionOpen ? Step.Notice : Step.Install;
    }
}
