using System.Text.RegularExpressions;
using EmberDeck.Services.Remote;
using EmberDeck.Setup;
using static EmberDeck.Setup.SetupFlow;
using Answer = EmberDeck.Setup.DeviceRightsChoice.Answer;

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
        Assert.Equal(9, DeviceRightsChoice.Items.Count);
        // The rows follow the rights table; the written token list keeps the order of RemoteDefaults.SetupTokens.
        Assert.Equal(new[] { "control", "haScripts", "launch", "pcActions", "pcControl", "discord", "approvals", "files", "data" }, DeviceRightsChoice.Items.Select(i => i.Token));
        Assert.Equal(new[] { "control", "launch", "haScripts", "pcActions", "pcControl", "discord", "approvals", "files", "data" }, DeviceRightsChoice.AllTokens);
        Assert.Contains("Steam-Freunde", DeviceRightsChoice.Items[8].GermanDetail, StringComparison.Ordinal);
        Assert.Contains("Steam friends", DeviceRightsChoice.Items[8].EnglishDetail, StringComparison.Ordinal);
        Assert.All(DeviceRightsChoice.Items, i => Assert.True(i.Default));
        Assert.All(DeviceRightsChoice.Items, i => Assert.False(string.IsNullOrWhiteSpace(i.Title(false)) || string.IsNullOrWhiteSpace(i.Title(true)) || string.IsNullOrWhiteSpace(i.Detail(false)) || string.IsNullOrWhiteSpace(i.Detail(true))));
        // The page opens with "Alles erlauben", and that is every row as the table says.
        var rights = new DeviceRightsChoice.State();
        Assert.Equal(Answer.Everything, rights.Answer);
        Assert.Equal(DeviceRightsChoice.Items.Select(i => i.Default), rights.Rows);
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
        // The window builds its switches from that table and shows them as that state says (nothing of its own).
        Assert.Contains("foreach (var item in DeviceRightsChoice.Items)", window, StringComparison.Ordinal);
        Assert.Contains("_rightRows[i].Box.IsChecked = _rights.Rows[i];", window, StringComparison.Ordinal);
        Assert.Contains("x:Name=\"RightsPage\"", Repository.Read("src/EmberDeck.Setup/MainWindow.xaml"), StringComparison.Ordinal);
    }

    [Fact]
    public void Each_answer_hands_over_what_the_app_understands_by_it()
    {
        // Preselected, and unchanged by the three tiles: every token, which the app reads as everything.
        var rights = new DeviceRightsChoice.State();
        Assert.Equal("control,launch,haScripts,pcActions,pcControl,discord,approvals,files,data", DeviceRightsChoice.Tokens(rights.Rows));
        Assert.Equal(RemoteDefaults.Everything, RemoteDefaults.FromSetupTokens(DeviceRightsChoice.Tokens(rights.Rows)));
        // "Nur ansehen": the dashboard with all its data areas and nothing to control.
        rights.Choose(Answer.ViewOnly);
        Assert.Equal("view,data", DeviceRightsChoice.Tokens(rights.Rows));
        Assert.Equal(RemoteDefaults.Conservative with { Scopes = RemoteScopes.All }, RemoteDefaults.FromSetupTokens(DeviceRightsChoice.Tokens(rights.Rows)));
        // And back again: nothing of the answer before is left.
        rights.Choose(Answer.Everything);
        Assert.All(rights.Rows, Assert.True);
    }

    [Fact]
    public void The_own_choice_starts_from_the_answer_before_and_stays_open()
    {
        var rights = new DeviceRightsChoice.State();
        rights.Choose(Answer.Own);
        Assert.All(rights.Rows, Assert.True);
        rights.Choose(Answer.ViewOnly);
        rights.Choose(Answer.Own);
        Assert.Equal("view,data", DeviceRightsChoice.Tokens(rights.Rows));
        // Everything switched on by hand, or everything off: still the own choice, so the switches stay where they are.
        for (var row = 0; row < rights.Rows.Count; row++) rights.Switch(row, true);
        Assert.Equal((Answer.Own, true), (rights.Answer, rights.Rows.All(on => on)));
        for (var row = 0; row < rights.Rows.Count; row++) rights.Switch(row, false);
        Assert.Equal((Answer.Own, "view"), (rights.Answer, DeviceRightsChoice.Tokens(rights.Rows)));
    }

    [Fact]
    public void No_right_is_locked_and_none_is_on_without_control()
    {
        // As in the app (devices/RightsPart.tsx switchRight): a right switched on brings "Bedienen" with it, the data areas do not.
        for (var row = 1; row < DeviceRightsChoice.Items.Count; row++)
        {
            var rights = new DeviceRightsChoice.State();
            rights.Choose(Answer.ViewOnly);
            rights.Choose(Answer.Own);
            rights.Switch(8, false);
            rights.Switch(row, true);
            Assert.Equal(DeviceRightsChoice.Items.Select((item, i) => i == row || (i == 0 && row != 8)), rights.Rows);
        }
        // Whatever is tapped in whatever order: the switch does what it says, and what is handed over is what is shown.
        var random = new Random(35);
        var any = new DeviceRightsChoice.State();
        for (var tap = 0; tap < 5000; tap++)
        {
            if (random.Next(20) == 0) any.Choose((Answer)random.Next(3));
            var row = random.Next(9);
            var on = !any.Rows[row];
            any.Switch(row, on);
            Assert.Equal(on, any.Rows[row]);
            Assert.True(any.Rows[0] || !any.Rows.Skip(1).Take(7).Any(r => r));
            var shown = DeviceRightsChoice.Items.Where((_, i) => any.Rows[i]).Select(i => i.Token).ToHashSet();
            Assert.Equal(shown, DeviceRightsChoice.Tokens(any.Rows).Split(',').Where(t => t != "view").ToHashSet());
        }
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
        Assert.Equal("control,launch,haScripts,pcActions,pcControl,discord,approvals,files,data", DeviceRightsChoice.Tokens(all));
        // Nothing checked: "view" (ruling R12), never an empty value.
        Assert.Equal("view", DeviceRightsChoice.Tokens(new bool[9]));
        // Data alone stays a choice of its own; the extra rights need "control" and are left out without it.
        Assert.Equal("view,data", DeviceRightsChoice.Tokens(new[] { false, false, false, false, false, false, false, false, true }));
        Assert.Equal("control", DeviceRightsChoice.Tokens(new[] { true, false, false, false, false, false, false, false, false }));
        Assert.Equal("view", DeviceRightsChoice.Tokens(new[] { false, true, true, true, true, true, true, true, false }));
        Assert.Equal("control,pcControl,data", DeviceRightsChoice.Tokens(new[] { true, false, false, false, true, false, false, false, true }));
        // A wrong count never writes a partial answer.
        Assert.Equal("view", DeviceRightsChoice.Tokens(new[] { true }));
        // "launch" is a tier: it carries "control" with it.
        Assert.Equal("control,launch", DeviceRightsChoice.Tokens(new[] { true, false, true, false, false, false, false, false, false }));
        // Rows in the order of the rights table, tokens in the order of the app's list.
        Assert.Equal("control,launch,haScripts", DeviceRightsChoice.Tokens(new[] { true, true, true, false, false, false, false, false, false }));
        Assert.Equal("control,haScripts,discord", DeviceRightsChoice.Tokens(new[] { true, true, false, false, false, true, false, false, false }));
        Assert.Equal("control,files", DeviceRightsChoice.Tokens(new[] { true, false, false, false, false, false, false, true, false }));
        // The full list fits what the registry value may hold, here and in the silent installer; the switch for a phone's
        // notifications is no word of either.
        Assert.True(DeviceRightsChoice.Valid(DeviceRightsChoice.Tokens(all)));
        Assert.False(DeviceRightsChoice.Valid("control,phoneNotices"));
        Assert.Contains("/DEVICERIGHTS=" + DeviceRightsChoice.Tokens(all) + " ", Repository.Read("installer/EmberDeck.iss"), StringComparison.Ordinal);
    }

    [Fact]
    public void The_rights_page_names_both_ways_and_says_that_wifi_is_unencrypted()
    {
        // Review RB M4: the page preselects every right, so it carries the pairing dialog's Wi-Fi sentence
        // (RemotePairPrompt), and devices paired over the USB cable count as well as those on the Wi-Fi.
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
        Assert.Contains("RightsNetwork.Text = L.T(\"Das gilt nur für Geräte, die du am PC koppelst – im WLAN oder per USB-Kabel.\", \"This applies only to devices you pair on the PC – over Wi-Fi or the USB cable.\");", window, StringComparison.Ordinal);
        Assert.Contains("RightsWifi.Text = L.T(\"Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.\", \"Unencrypted over Wi-Fi – only on your own home network. Safest over the USB cable with the EmberDeck app.\");", window, StringComparison.Ordinal);
        Assert.Contains("Loc.T(\"Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.\",", Repository.Read("src/EmberDeck/Services/RemotePairPrompt.cs"), StringComparison.Ordinal);
        var xaml = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml");
        Assert.Contains("x:Name=\"RightsWifi\"", xaml, StringComparison.Ordinal);
        Assert.DoesNotContain("selben WLAN", xaml + window, StringComparison.Ordinal);
        // Review RC M-2: the page sets the defaults for new devices, so it names where those are changed later (as the
        // app's step does), not the rights of one paired device.
        Assert.Contains("RightsLater.Text = L.T(\"Du kannst das später ändern (Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“).\", \"You can change this later (Settings → Phone & tablet → “Default rights for new devices”).\");", window, StringComparison.Ordinal);
        Assert.DoesNotContain("Gerät → Rechte", xaml + window, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(Answer.Everything, false, "Programme starten", "PC-Aktionen", "KI-Freigaben", "Dateien an den PC senden", "alle Datenbereiche", "Kalender, Notizen und Fotos")]
    [InlineData(Answer.Everything, true, "starting programs", "PC actions", "AI approvals", "sending files to the PC", "all data areas", "calendar, notes and photos")]
    [InlineData(Answer.ViewOnly, false, "alle Datenbereiche", "Kalender, Notizen und Fotos")]
    [InlineData(Answer.ViewOnly, true, "All data areas", "calendar, notes and photos")]
    public void The_sentence_below_an_answer_names_what_reaches_far(Answer answer, bool english, params string[] parts)
    {
        Assert.All(parts, part => Assert.Contains(part, DeviceRightsChoice.Includes(answer, english), StringComparison.Ordinal));
        // Under "Selbst wählen" the switches say it.
        Assert.Equal("", DeviceRightsChoice.Includes(Answer.Own, english));
    }

    // ---- one vocabulary: the setup and the app's own first steps, which open right after it ----

    /// <summary>The interface's English catalogues (src/ui/src/locales): what each German text is called in English.</summary>
    private static readonly Lazy<ILookup<string, string>> AppEnglish = new(() =>
        Directory.EnumerateFiles(Path.Combine(Repository.Root, "src/ui/src/locales"), "*.ts")
            .SelectMany(file => Regex.Matches(File.ReadAllText(file), @"""([^""\\]+)"":\s*""([^""\\]+)"""))
            .ToLookup(m => m.Groups[1].Value, m => m.Groups[2].Value, StringComparer.Ordinal));

    /// <summary>The setup says this German text of the app, and its English is the app's English.</summary>
    private static void SaysTheSame(string german)
    {
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs");
        var english = Regex.Matches(window, @"L\.T\(""" + Regex.Escape(german) + @""",\s*""([^""]*)""\)").Select(m => m.Groups[1].Value).Distinct().ToList();
        Assert.True(english.Count > 0, $"The setup does not say \"{german}\".");
        Assert.All(english, e => Assert.Contains(e, AppEnglish.Value[german]));
    }

    [Fact]
    public void The_usage_page_uses_the_words_of_the_apps_first_step()
    {
        var step = Repository.Read("src/ui/src/onboarding/UsageStep.tsx");
        var tiles = Regex.Match(step, @"usageLabels[^{]*\{(.*?)\n\};", RegexOptions.Singleline).Groups[1].Value;
        var words = Regex.Matches(tiles, @"msg\(""([^""]+)""\)").Select(m => m.Groups[1].Value).ToList();
        Assert.Equal(6, words.Count); // a name and a sentence for each of the three tiles
        Assert.All(words, SaysTheSame);
        SaysTheSame(Regex.Match(step, @"label=\{t\(""([^""]+)""\)\}").Groups[1].Value);
        // The app's step has the way back to this choice as its second line.
        SaysTheSame(AppStep("usage"));
    }

    /// <summary>The second line of a step of the app's own setup (onboarding/Setup.tsx).</summary>
    private static string AppStep(string id) =>
        Regex.Match(Repository.Read("src/ui/src/onboarding/Setup.tsx"), "\\b" + id + @": \[msg\(""[^""]+""\), msg\(""([^""]+)""\)\]").Groups[1].Value;

    [Fact]
    public void The_welcome_page_starts_with_the_sentence_of_the_apps_welcome()
    {
        var german = AppStep("welcome");
        Assert.NotEqual("", german);
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs");
        Assert.Contains($"L.T(\"{german} ", window, StringComparison.Ordinal);
        Assert.Contains(AppEnglish.Value[german], english => window.Contains($"\"{english} ", StringComparison.Ordinal));
    }

    [Fact]
    public void The_usage_page_says_how_each_kind_of_device_connects()
    {
        // Android: the app comes over the cable once and then needs none, in the words of the app's step (here a sentence).
        var german = Regex.Match(Repository.Read("src/ui/src/onboarding/DeviceStep.tsx"), @"isApple\(id\) \? t\(""[^""]+""\) : t\(""([^""]+)""\)").Groups[1].Value;
        Assert.NotEqual("", german);
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs");
        Assert.Contains(AppEnglish.Value[german], english => window.Contains($"L.T(\"{german}.\", \"{english}.\")", StringComparison.Ordinal));
        // iPhone and iPad need no cable: the code on the PC, Safari and the Home Screen.
        Assert.Contains("L.T(\"Per WLAN: Code am PC scannen, in Safari öffnen und zum Home-Bildschirm hinzufügen.\", \"Over Wi-Fi: scan the code on the PC, open it in Safari and add it to the Home Screen.\")", window, StringComparison.Ordinal);
        // Both only with a phone or tablet in the choice; a second screen alone has no firewall note either.
        Assert.Contains("NextAndroid.Visibility = NextApple.Visibility = devices ? Visibility.Visible : Visibility.Collapsed;", window, StringComparison.Ordinal);
        Assert.Contains("UsageNote.Visibility = devices ? Visibility.Visible : Visibility.Collapsed;", window, StringComparison.Ordinal);
    }

    [Fact]
    public void The_rights_page_uses_the_words_and_the_order_of_the_app()
    {
        var grants = Repository.Read("src/ui/src/remote/grants.ts");
        var order = Regex.Matches(Regex.Match(grants, @"rightOrder[^=]*= \[([^\]]*)\]").Groups[1].Value, @"""(\w+)""").Select(m => m.Groups[1].Value).ToList();
        Dictionary<string, string> Words(string table) => Regex.Matches(Regex.Match(grants, table + @"[^{]*\{(.*?)\n\};", RegexOptions.Singleline).Groups[1].Value, @"(\w+): msg\(""([^""]+)""\)").ToDictionary(m => m.Groups[1].Value, m => m.Groups[2].Value);
        Dictionary<string, string> labels = Words("rightLabels"), details = Words("rightDetails");
        Assert.Equal(8, order.Count);
        // The setup's short tokens for two of them (RemoteDefaults.SetupTokens).
        var tokens = new Dictionary<string, string> { ["discordControl"] = "discord", ["agentApprovals"] = "approvals" };
        var rights = DeviceRightsChoice.Items.Take(order.Count).ToList();
        Assert.Equal(order.Select(key => (tokens.GetValueOrDefault(key, key), labels[key], details[key])), rights.Select(i => (i.Token, i.German, i.GermanDetail)));
        Assert.All(rights, i => { Assert.Contains(i.English, AppEnglish.Value[i.German]); Assert.Contains(i.EnglishDetail, AppEnglish.Value[i.GermanDetail]); });
        // Below them one row for what a device may show, in the words of the pairing dialog, which asks the same: what one
        // would not think of, by the app's names. (All thirteen names made nine switches scroll out of sight.)
        var data = DeviceRightsChoice.Items.Skip(order.Count).Single();
        Assert.Equal("data", data.Token);
        var areas = Regex.Matches(Regex.Match(grants, @"scopeLabels[^{]*\{(.*?)\n\};", RegexOptions.Singleline).Groups[1].Value, @"msg\(""([^""]+)""\)").Select(m => m.Groups[1].Value).ToList();
        Assert.Equal(13, areas.Count);
        Assert.Contains($"Loc.T(\"{data.GermanDetail}\", \"{data.EnglishDetail}\")", Repository.Read("src/EmberDeck/Services/RemotePairPrompt.cs"), StringComparison.Ordinal);
        Assert.StartsWith("Auch ", data.GermanDetail, StringComparison.Ordinal);
        // The areas a device sees only by choice (all but RemoteScopes.Default, the first six) are all among them.
        Assert.Equal(areas.Skip(6).Select(area => area.Split('-')[0]), data.GermanDetail["Auch ".Length..].Split(", ").Select(name => name.Split('-')[0]));
    }

    [Fact]
    public void The_rights_page_asks_the_apps_own_simple_question()
    {
        // RightsChoice: three answers with a sentence each, in this order.
        var choice = Regex.Match(Repository.Read("src/ui/src/devices/RightsPart.tsx").Replace("\r\n", "\n"), @"export function RightsChoice.*?\n\}", RegexOptions.Singleline).Value;
        var answers = Regex.Matches(choice, @"value: ""(\w+)"", label: t\(""([^""]+)""\), detail: t\(""([^""]+)""\)").ToList();
        Assert.Equal(new[] { "all", "view", "own" }, answers.Select(a => a.Groups[1].Value));
        Assert.All(answers.SelectMany(a => new[] { a.Groups[2].Value, a.Groups[3].Value }), SaysTheSame);
        // The tiles stand in that order as well, each with its own two texts.
        var tiles = Regex.Matches(Repository.Read("src/EmberDeck.Setup/MainWindow.xaml"), @"GroupName=""Rights"".*?Text=""([^""]+)"".*?Text=""([^""]+)""", RegexOptions.Singleline);
        Assert.Equal(answers.Select(a => (a.Groups[2].Value, a.Groups[3].Value)), tiles.Select(t => (t.Groups[1].Value, t.Groups[2].Value)));
    }

    [Theory]
    [InlineData("Anzeige & Geräte", "")]
    [InlineData("Handy & Tablet", "Standardrechte für neue Geräte")]
    [InlineData("Hilfe & Info", "Nutzungszahlen")]
    [InlineData("Sicherheit & Kompatibilität", "")]
    public void The_places_the_setup_names_exist_in_the_apps_settings(string section, string part)
    {
        // The section in the settings window's own list, the part under exactly that name on one of its pages.
        Assert.Contains($"t(\"{section}\")]", Repository.Read("src/ui/src/dialogs/SettingsDialog.tsx"), StringComparison.Ordinal);
        if (part.Length > 0) Assert.Contains(Directory.EnumerateFiles(Path.Combine(Repository.Root, "src/ui/src"), "*.tsx", SearchOption.AllDirectories), file => File.ReadAllText(file).Contains($"{{t(\"{part}\")}}", StringComparison.Ordinal));
        // Both languages show the same way there.
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs");
        string Way(string settings, string first, string second) => Regex.Escape(settings + " → " + first) + (second.Length > 0 ? " → [„“]?" + Regex.Escape(second) + "[“”]?" : "");
        Assert.Matches(Way("Einstellungen", section, part), window);
        Assert.Contains(AppEnglish.Value[section], first => part.Length == 0 ? Regex.IsMatch(window, Way("Settings", first, "")) : AppEnglish.Value[part].Any(second => Regex.IsMatch(window, Way("Settings", first, second))));
    }

    [Fact]
    public void The_setup_names_no_place_the_settings_do_not_have()
    {
        // Besides those above only Windows' own "Apps".
        var known = new[] { "Anzeige & Geräte", "Apps", "Handy & Tablet", "Hilfe & Info", "Sicherheit & Kompatibilität" };
        var named = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Split('\n').Where(line => !line.TrimStart().StartsWith("//", StringComparison.Ordinal))
            .SelectMany(line => Regex.Matches(line, @"Einstellungen → (\w+(?: & \w+)?)")).Select(m => m.Groups[1].Value);
        Assert.Equal(known, named.Distinct().Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Old_names_of_the_phone_and_tablet_area_are_gone_from_the_setup()
    {
        foreach (var file in Directory.EnumerateFiles(Path.Combine(Repository.Root, "src/EmberDeck.Setup"), "*.*").Where(f => Path.GetExtension(f) is ".cs" or ".xaml"))
            Assert.DoesNotMatch("Geräte & Layouts|Geräte &amp; Layouts|Devices & layouts|Gerätezentrale|Device cent(re|er)|Testgrößen|Layout verwenden", File.ReadAllText(file));
    }

    [Fact]
    public void An_update_is_not_asked_about_anything_it_has_already()
    {
        // Place, scope, shortcuts and update mode stay as they are: the options of an update do not show them.
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
        Assert.Contains("ScopeTiles.Visibility = FolderRow.Visibility = _existing == null ? Visibility.Visible : Visibility.Collapsed;", window, StringComparison.Ordinal);
        Assert.Contains("UpdatesBox.Visibility = DesktopBox.Visibility = _existing == null ? Visibility.Visible : Visibility.Collapsed;", window, StringComparison.Ordinal);
    }

    [Fact]
    public void Nothing_is_asked_twice()
    {
        // Starting and autostart belong to the last page of a new installation; only an update, which has no such page,
        // is asked in its options whether EmberDeck starts afterwards.
        var window = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
        var xaml = Repository.Read("src/EmberDeck.Setup/MainWindow.xaml").Replace("\r\n", "\n");
        Assert.DoesNotContain("AutostartBox", window + xaml, StringComparison.Ordinal);
        Assert.Contains("StartBox.Visibility = _existing != null ? Visibility.Visible : Visibility.Collapsed;", window, StringComparison.Ordinal);
        var options = xaml[xaml.IndexOf("x:Name=\"OptionsPage\"", StringComparison.Ordinal)..xaml.IndexOf("x:Name=\"UsagePage\"", StringComparison.Ordinal)];
        Assert.DoesNotContain("Mit Windows starten", options, StringComparison.Ordinal);
    }

    // ---- the last page of a new installation ----

    [Fact]
    public void A_new_installation_offers_three_boxes_all_ticked()
    {
        var plan = FinishPlan.For(keptData: false, ownAccount: true, autostartNow: false);
        Assert.Equal((true, true, true, true), (plan.SetsUp, plan.OfferAutostart, plan.AutostartOn, plan.OfferUsage));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Over_kept_data_nothing_is_switched_on_and_no_decision_is_offered(bool autostartNow)
    {
        var plan = FinishPlan.For(keptData: true, ownAccount: true, autostartNow);
        Assert.False(plan.OfferUsage);
        // The box says how the autostart is; ticking it is the person's own act.
        Assert.True(plan.OfferAutostart);
        Assert.Equal(autostartNow, plan.AutostartOn);
        // EmberDeck opens with the dashboards that are there, not with its setup.
        Assert.False(plan.SetsUp);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Under_another_windows_account_only_the_start_is_offered(bool keptData)
    {
        // Setup started with somebody else's administrator account: autostart and the decision would be written for that
        // account, not for the person at the screen. EmberDeck asks both itself.
        var plan = FinishPlan.For(keptData, ownAccount: false, autostartNow: true);
        Assert.Equal((false, false, false), (plan.OfferAutostart, plan.AutostartOn, plan.OfferUsage));
        Assert.True(plan.SetsUp);
    }

    [Theory]
    [InlineData(@"DESK\anna", "DESK", "anna", true)]
    [InlineData(@"desk\Anna", "DESK", "anna", true)]
    [InlineData(@"DESK\admin", "DESK", "anna", false)]
    [InlineData(@"OFFICE\anna", "DESK", "anna", false)]
    // Windows did not say who is signed in: as before, the setup's own account counts.
    [InlineData(@"DESK\anna", "", "", true)]
    public void The_person_at_the_screen_is_compared_with_the_setups_account(string account, string domain, string user, bool same) =>
        Assert.Equal(same, Engine.SameAccount(account, domain, user));

    [Fact]
    public void Autostart_is_written_and_taken_back_for_the_signed_in_person()
    {
        var key = @"Software\EmberDeckSetupTest-" + Guid.NewGuid().ToString("N");
        var root = Microsoft.Win32.Registry.CurrentUser;
        try
        {
            Assert.False(Engine.AutostartOn(root, key));
            // Off without an entry: nothing appears.
            Engine.SetAutostart(@"C:\Program Files\EmberDeck", on: false, root, key);
            using (var k = root.OpenSubKey(key)) Assert.Null(k?.GetValue("EmberDeck"));
            Engine.SetAutostart(@"C:\Program Files\EmberDeck", on: true, root, key);
            using (var k = root.OpenSubKey(key)) Assert.Equal("\"C:\\Program Files\\EmberDeck\\EmberDeck.exe\" --autostart", k!.GetValue("EmberDeck"));
            Assert.True(Engine.AutostartOn(root, key));
            // Other programs' entries stay.
            using (var k = root.OpenSubKey(key, writable: true)) k!.SetValue("Other", "x");
            Engine.SetAutostart(@"C:\Program Files\EmberDeck", on: false, root, key);
            using (var k = root.OpenSubKey(key)) { Assert.Null(k!.GetValue("EmberDeck")); Assert.Equal("x", k.GetValue("Other")); }
            Assert.False(Engine.AutostartOn(root, key));
        }
        finally { root.DeleteSubKeyTree(key, throwOnMissingSubKey: false); }
        // The real one: HKCU of the setup's own process, which runs without admin rights (app.manifest), never the engine's.
        Assert.Contains("SetAutostart(directory, on, Registry.CurrentUser, RunKey)", Repository.Read("src/EmberDeck.Setup/Engine.cs"), StringComparison.Ordinal);
        Assert.Contains("level=\"asInvoker\"", Repository.Read("src/EmberDeck.Setup/app.manifest"), StringComparison.Ordinal);
    }

    [Fact]
    public void RightsComeBackAsTheyWereWhenControlIsSwitchedOnAgain()
    {
        // A slip on "Bedienen" costs no choice: switched on again it brings back the rights that were on, not all of them.
        var rights = new DeviceRightsChoice.State();
        rights.Choose(Answer.Own);
        rights.Switch(3, false); // "PC-Aktionen"
        var before = rights.Rows.ToArray();
        rights.Switch(0, false);
        Assert.Equal("view,data", DeviceRightsChoice.Tokens(rights.Rows));
        rights.Switch(8, false);
        rights.Switch(8, true);
        rights.Switch(0, true);
        Assert.Equal(before, rights.Rows);
        // After "Nur ansehen" there is nothing to bring back: only "Bedienen" comes on.
        rights.Choose(Answer.ViewOnly);
        rights.Choose(Answer.Own);
        rights.Switch(0, true);
        Assert.Equal("control,data", DeviceRightsChoice.Tokens(rights.Rows));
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
        // The usage page says the choice can be changed later, in both languages.
        Assert.Contains("UsageLater.Text = L.T(\"Du kannst das später jederzeit ändern (Einstellungen → Anzeige & Geräte).\", \"You can change this any time later (Settings → Display & devices).\");", window, StringComparison.Ordinal);
        Assert.Contains("x:Name=\"UsageLater\"", Repository.Read("src/EmberDeck.Setup/MainWindow.xaml"), StringComparison.Ordinal);
    }
}
