using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shapes;
using EmberDeck.Services;

namespace EmberDeck.Setup;

/// <summary>
/// The branded front of the installer: welcome with checks, options, progress, done/error. The EmberDeck mark is
/// the progress indicator (tiles light up along the E, as in the in-app setup), so installer and first run read
/// as one flow. German or English (L); the language switch sits top right on the first pages.
/// Arguments: --page=welcome|options|usage|rights|rights-own|progress|done|consent|consent-details|consent-thanks|error|cancelled
/// shows a page for screenshots (no install, nothing written), --language=de|en preselects the language. For the consent pages only:
/// --stats=offline (the fallback, no request), --stats=loading (the skeleton stays) or --stats-url=http://127.0.0.1:&lt;port&gt;/…
/// (fixed numbers from a server on this PC; any other address is refused and shows the fallback).
/// </summary>
public partial class MainWindow : Window
{
    private readonly PayloadInfo _payload = PayloadInfo.Read();
    private readonly ExistingInstall? _existing;
    private readonly Border[] _tiles = new Border[9];
    private readonly bool _reducedMotion = !SystemParameters.ClientAreaAnimation;
    private string _logPath = "";
    private bool _installing, _directoryTouched;
    private CancellationTokenSource? _cts;
    private Engine.CancelSignal? _cancel;
    private string _stage = "";
    private static readonly (int c, int r)[] EOrder = { (2, 0), (1, 0), (0, 0), (0, 1), (1, 1), (0, 2), (1, 2), (2, 2) };

    public MainWindow()
    {
        InitializeComponent();
        _existing = Engine.FindExisting(_payload.AppId);
        // Preselected from the monitor count: more than one monitor most likely means a second screen, otherwise a phone or tablet.
        (MonitorCount() > 1 ? UsagePanel : UsageDevices).IsChecked = true;
        BuildRightRows();
        RightsAll.IsChecked = true;
        Track.SizeChanged += (_, _) => FillTrack(animate: false);
        BuildMark();
        foreach (var (picture, usage) in new[] { (UsagePanelArt, "panel"), (UsageDevicesArt, "devices"), (UsageBothArt, "both") }) picture.Child = SetupArt.Draw(usage, this);
        ApplyTexts();
        PrepareWelcome();
        ((FrameworkElement)Content).SizeChanged += (_, _) => ApplyLayout();
        SourceInitialized += (_, _) => { RoundCorners(); FitToScreen(start: true); };
        DpiChanged += (_, _) => Dispatcher.BeginInvoke(new Action(() => FitToScreen(start: false)));
        // Alt+F4 or the taskbar never close the window while the engine is installing; where cancelling is still
        // possible they ask for it, as the Cancel button does. On the question about the usage numbers they are no
        // answer: nothing is written (EmberDeck asks once at its first start), and EmberDeck still starts as chosen.
        Closing += (_, e) => { if (_installing) { e.Cancel = true; if (CanCancel) RequestCancel(); } else if (_consentOpen) CloseConsentWithoutAnswer(); else if (_thanksOpen) CloseThanks(); };
        Loaded += (_, _) =>
        {
            AnimateMark();
            var page = Environment.GetCommandLineArgs().FirstOrDefault(a => a.StartsWith("--page="))?.Substring(7);
            if (page != null) PreviewPage(page);
            else _ = ReadProtectionAsync();
        };
    }

    /* ---------------- language ---------------- */
    /// <summary>All fixed texts of the window in the current language (dynamic ones are set where they change).</summary>
    private void ApplyTexts()
    {
        Language = System.Windows.Markup.XmlLanguage.GetLanguage(L.English ? "en" : "de");
        VersionText.Text = $"Version {_payload.Version}" + (_payload.TestBuild ? " · Test" : "");
        AutomationProperties.SetName(CloseButton, L.T("Schließen", "Close"));
        AutomationProperties.SetName(Mark, L.T("EmberDeck-Logo", "EmberDeck logo"));
        AutomationProperties.SetName(LanguageSwitch, "Sprache · Language");
        foreach (var (button, active) in new[] { (LangDe, !L.English), (LangEn, L.English) })
        {
            button.FontWeight = active ? FontWeights.Bold : FontWeights.Normal;
            button.Foreground = (Brush)FindResource(active ? "Ink" : "Muted");
            AutomationProperties.SetItemStatus(button, active ? L.T("ausgewählt", "selected") : "");
        }
        WelcomeTitle.Text = L.T("EmberDeck installieren", "Install EmberDeck");
        // First the sentence of the app's own welcome (onboarding/Setup.tsx).
        WelcomeText.Text = L.T("Dein Touch-Dashboard für Leistung, Musik, Spiele und Smart Home: auf einem kleinen Bildschirm, auf Handy oder Tablet. Nach der Installation richtest du es in wenigen Schritten ein.",
            "Your touch dashboard for performance, music, games and smart home: on a small screen, a phone or a tablet. After the installation you set it up in a few steps.");
        // The three choices in the words of the app's first-run step (onboarding/UsageStep.tsx).
        UsageTitle.Text = L.T("Wie möchtest du EmberDeck nutzen?", "How do you want to use EmberDeck?");
        UsagePanelTitle.Text = L.T("Zweiter Bildschirm", "Second screen");
        UsagePanelText.Text = L.T("Ein kleiner Monitor oder Touch-Panel neben dem PC.", "A small monitor or touch panel next to the PC.");
        UsageDevicesTitle.Text = L.T("Handy & Tablet", "Phone & tablet");
        UsageDevicesText.Text = L.T("Dein Dashboard auf Handy oder Tablet. Kein zweiter Monitor nötig.", "Your dashboard on a phone or tablet. No second monitor needed.");
        UsageBothTitle.Text = L.T("Beides", "Both");
        UsageBothText.Text = L.T("Ein Bildschirm am PC und dazu Handy oder Tablet.", "A screen at the PC plus a phone or tablet.");
        // What comes after the installation, one column for each thing the choice brings (RefreshUsageNote shows them).
        UsageNextTitle.Text = L.T("So geht es nach der Installation weiter", "What happens after the installation");
        NextScreenTitle.Text = L.T("Bildschirm", "Screen");
        NextAndroidTitle.Text = "Android";
        NextAndroidText.Text = L.T("Einmal per Kabel, dann über WLAN.", "Once by cable, then over Wi-Fi.");
        NextAppleTitle.Text = L.T("iPhone und iPad", "iPhone and iPad");
        NextAppleText.Text = L.T("Per WLAN: Code am PC scannen, in Safari öffnen und zum Home-Bildschirm hinzufügen.", "Over Wi-Fi: scan the code on the PC, open it in Safari and add it to the Home Screen.");
        // Nothing here is final (the app's step says so too).
        UsageLater.Text = L.T("Du kannst das später jederzeit ändern (Einstellungen → Anzeige & Geräte).", "You can change this any time later (Settings → Display & devices).");
        UsageLaterBeside.Text = KeepPathTogether(UsageLater.Text);
        UsageBackButton.Content = L.T("Zurück", "Back");
        // The question and its three answers in the words of the app's own choice (devices/RightsPart.tsx, RightsChoice).
        RightsTitle.Text = L.T("Was darf ein Handy oder Tablet?", "What may a phone or tablet do?");
        RightsAllTitle.Text = L.T("Alles erlauben", "Allow everything");
        RightsAllText.Text = L.T("Steuert den PC und zeigt alle Daten.", "Controls the PC and shows all data.");
        RightsViewTitle.Text = L.T("Nur ansehen", "View only");
        RightsViewText.Text = L.T("Zeigt dein Dashboard, ändert aber nichts.", "Shows your dashboard, changes nothing.");
        RightsOwnTitle.Text = L.T("Selbst wählen", "Let me choose");
        RightsOwnText.Text = L.T("Du bestimmst jeden Punkt einzeln.", "You decide each point yourself.");
        // The page sets the defaults for new devices: where those are changed later (as the app's step "Was darf das Gerät?").
        RightsLater.Text = L.T("Du kannst das später ändern (Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“).", "You can change this later (Settings → Phone & tablet → “Default rights for new devices”).");
        RightsNetwork.Text = L.T("Das gilt nur für Geräte, die du am PC koppelst – im WLAN oder per USB-Kabel.", "This applies only to devices you pair on the PC – over Wi-Fi or the USB cable.");
        // Always in sight, with every answer: everything is preselected here.
        RightsWifi.Text = L.T("Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.", "Unencrypted over Wi-Fi – only on your own home network. Safest over the USB cable with the EmberDeck app.");
        RightsBackButton.Content = L.T("Zurück", "Back");
        RightsInstallButton.Content = L.T("Installieren", "Install");
        foreach (var row in _rightRows)
        {
            row.Title.Text = row.Item.Title(L.English);
            row.Detail.Text = row.Item.Detail(L.English);
            AutomationProperties.SetName(row.Box, row.Title.Text);
            AutomationProperties.SetHelpText(row.Box, row.Detail.Text);
        }
        ShowRights();
        RefreshUsageNote();
        OptionsButton.Content = L.T("Optionen", "Options");
        InstallButton.Content = InstallButton2.Content = L.T("Installieren", "Install");
        OptionsTitle.Text = L.T("Optionen", "Options");
        AllUsersTitle.Text = L.T("Für alle Benutzer", "For all users");
        AllUsersText.Text = L.T("Mit CPU-Temperatur und FPS in Spielen. Windows fragt einmal nach Adminrechten.",
            "With CPU temperature and FPS in games. Windows asks for admin rights once.");
        CurrentUserTitle.Text = L.T("Nur für mich", "Just for me");
        CurrentUserText.Text = L.T("Ohne Adminrechte. Die CPU-Temperatur fehlt; FPS kannst du später freischalten.",
            "Without admin rights. No CPU temperature; you can enable FPS later.");
        // A screen reader says a tile's title and then its sentence, as for the switches with a detail.
        foreach (var (tile, title, detail) in new[]
        {
            (AllUsers, AllUsersTitle, AllUsersText), (CurrentUser, CurrentUserTitle, CurrentUserText),
            (UsagePanel, UsagePanelTitle, UsagePanelText), (UsageDevices, UsageDevicesTitle, UsageDevicesText), (UsageBoth, UsageBothTitle, UsageBothText),
            (RightsAll, RightsAllTitle, RightsAllText), (RightsView, RightsViewTitle, RightsViewText), (RightsOwn, RightsOwnTitle, RightsOwnText),
        })
        {
            AutomationProperties.SetName(tile, title.Text);
            AutomationProperties.SetHelpText(tile, detail.Text);
        }
        ScopeLockedText.Text = L.T("Zum Wechseln erst in Windows deinstallieren (Einstellungen → Apps), dann neu installieren. Deine Daten bleiben.",
            "To switch, first uninstall it in Windows (Settings → Apps), then install again. Your data stays.");
        PawnIoTitle.Text = L.T("Treiber für die CPU-Temperatur mitinstallieren", "Also install the driver for the CPU temperature");
        PawnIoText.Text = L.T("PawnIO, signiert und vor der Installation geprüft (bleibt beim Entfernen von EmberDeck erhalten)",
            "PawnIO, signed and verified before it is installed (stays when EmberDeck is removed)");
        AutomationProperties.SetName(PawnIoBox, PawnIoTitle.Text);
        AutomationProperties.SetHelpText(PawnIoBox, PawnIoText.Text);
        PawnIoBox.ToolTip = L.T("PawnIO: offizieller, signierter Treiber. Setup lädt genau diese Version, prüft Prüfsumme und Signatur und installiert sie. Bleibt beim Entfernen von EmberDeck erhalten.",
            "PawnIO: official, signed driver. Setup downloads exactly this version, checks its checksum and signature and installs it. It stays when EmberDeck is removed.");
        FolderLabel.Text = L.T("Ordner", "Folder");
        AutomationProperties.SetName(FolderBox, L.T("Installationsordner", "Installation folder"));
        BrowseButton.Content = L.T("Ändern …", "Change …");
        DesktopBox.Content = L.T("Desktop-Verknüpfung", "Desktop shortcut");
        AutostartBox.Content = L.T("Mit Windows starten", "Start with Windows");
        AutostartBox.ToolTip = L.T("Mit einem zweiten Bildschirm startet EmberDeck nur, wenn dieser angeschlossen ist.", "With a second screen, EmberDeck only starts when that screen is connected.");
        UpdatesBox.Content = L.T("Updates automatisch installieren", "Install updates automatically");
        UpdatesBox.ToolTip = L.T("Neue Versionen von GitHub werden nach einem kurzen Hinweis selbst installiert, nur mit gültiger Signatur. Ausgeschaltet meldet EmberDeck sie nur. Änderbar unter Einstellungen → Hilfe & Info.", "New versions from GitHub are installed by themselves after a short notice, only with a valid signature. Switched off, EmberDeck only reports them. Can be changed under Settings → Help & info.");
        StartBox.Content = L.T("Danach starten und einrichten", "Start and set up afterwards");
        BackButton.Content = L.T("Zurück", "Back");
        ProgressTitle.Text = L.T("Wird installiert …", "Installing …");
        StageText.Text = L.T("Wird vorbereitet …", "Preparing …");
        DoneTitle.Text = L.T("EmberDeck ist bereit", "EmberDeck is ready");
        DoneText.Text = NextSteps(Usage, startsNow: true);
        DoneCloseButton.Content = L.T("Schließen", "Close");
        LaunchButton.Content = L.T("Jetzt einrichten", "Set up now");
        ErrorTitle.Text = L.T("Das hat nicht geklappt", "That did not work");
        LogButton.Content = L.T("Protokoll öffnen", "Open log");
        UserInstallButton.Content = L.T("Nur für mich installieren", "Install just for me");
        RetryButton.Content = L.T("Erneut versuchen", "Try again");
        CancelInstallButton.Content = L.T("Abbrechen", "Cancel");
        ErrorCloseButton.Content = L.T("Schließen", "Close");
        ApplyConsentTexts();
        FillSecurityPage();
        ApplyLayout();
    }

    /// <summary>The question about the anonymous usage numbers and its privacy details (the binding wording of the
    /// consent text, version UsageConsentFile.TextVersion; the app shows the same words).</summary>
    private void ApplyConsentTexts()
    {
        ConsentInstalled.Text = L.T("EmberDeck ist installiert", "EmberDeck is installed");
        ConsentTitle.Text = L.T("Unterstütze EmberDeck", "Support EmberDeck");
        ConsentText.Text = L.T("EmberDeck ist ein kostenloses Open-Source-Projekt, das ich in meiner Freizeit entwickle. Mit deiner Zustimmung hilfst du mir zu verstehen, wie viele Menschen EmberDeck nutzen und welche Versionen ich weiter unterstützen sollte.",
            "EmberDeck is a free open-source project that I build in my spare time. With your consent you help me understand how many people use EmberDeck and which versions I should keep supporting.");
        ConsentChecklist.Children.Clear();
        foreach (var item in new[]
        {
            L.T("Kein Name, keine E-Mail, kein Konto", "No name, no e-mail, no account"),
            L.T("EmberDeck speichert keine IP-Adressen", "EmberDeck does not store IP addresses"),
            L.T("Keine Hardwaredaten", "No hardware data"),
            L.T("Keine Spiel- oder Widget-Daten", "No game or widget data"),
            L.T("Jederzeit abschaltbar", "Switch off any time"),
        })
        {
            var row = new DockPanel { Margin = new Thickness(0, 0, 0, 5) };
            var icon = LucideIcon("M20 6 9 17l-5-5", (Brush)FindResource("Accent"), 16, 2.4);
            icon.Margin = new Thickness(1, 3, 11, 0);
            icon.VerticalAlignment = VerticalAlignment.Top;
            DockPanel.SetDock(icon, Dock.Left);
            row.Children.Add(icon);
            row.Children.Add(new TextBlock { Text = item, Style = (Style)FindResource("Body"), FontSize = 14, LineHeight = 21, Foreground = (Brush)FindResource("Ink") });
            ConsentChecklist.Children.Add(row);
        }
        ConsentDataRun.Text = L.T("Übermittelt werden nur eine zufällige Installations-ID und deine EmberDeck-Version.", "Only a random installation ID and your EmberDeck version are sent.") + " ";
        var privacyLink = L.T("Mehr zum Datenschutz", "More about privacy");
        // The link wraps as a whole (no-break spaces), never split over two lines.
        ConsentPrivacyRun.Text = privacyLink.Replace(' ', '\u00A0');
        AutomationProperties.SetName(ConsentPrivacyLink, privacyLink);
        ConsentDenyButton.Content = L.T("Nein, danke", "No, thanks");
        AutomationProperties.SetName(ConsentDenyButton, (string)ConsentDenyButton.Content);
        ConsentGrantButton.Content = L.T("Ja, gerne unterstützen", "Yes, happy to support");
        AutomationProperties.SetName(ConsentGrantButton, (string)ConsentGrantButton.Content);
        // After "Ja": thanks and the invitation to the community (the app's thank-you page uses the same words).
        ThanksTitle.Text = L.T("Danke für deine Unterstützung!", "Thank you for your support!");
        ThanksText.Text = L.T("Schön, dass du dabei bist! Komm doch auch in die EmberDeck-Community auf Discord: Dort stellst du Fragen, teilst Ideen und erfährst als Erste von neuen Versionen.",
            "Glad you're on board! Why not join the EmberDeck community on Discord too: ask questions, share ideas and be the first to hear about new versions.");
        ThanksNote.Text = KeepPathTogether(L.T("Ändern kannst du das jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen.", "You can change this any time under Settings → Help & info → Usage numbers."));
        ThanksDiscordText.Text = L.T("Zum Discord-Server", "Go to the Discord server");
        AutomationProperties.SetName(ThanksDiscordButton, ThanksDiscordText.Text);
        // An overline: capitals with a hair space between the letters (WPF has no letter spacing); read as one word.
        CommunityOverline.Text = string.Join("\u200A", "Community".ToUpperInvariant().ToCharArray().Select(c => c.ToString()));
        AutomationProperties.SetName(CommunityOverline, "Community");

        PrivacyTitle.Text = L.T("Datenschutz bei den Nutzungszahlen", "Privacy of the usage numbers");
        AutomationProperties.SetName(PrivacyCard, PrivacyTitle.Text);
        var details = new[]
        {
            (L.T("Was gesendet wird", "What is sent"),
                L.T("Eine zufällige Installations-ID und die EmberDeck-Version. Die ID entsteht erst nach deiner Zustimmung, liegt in der Datei usage-id im EmberDeck-Datenordner und ist aus nichts abgeleitet – nicht aus Hardware, Windows-Konto oder Netzwerk.",
                    "A random installation ID and the EmberDeck version. The ID is only created after you agree, lives in the file usage-id in EmberDeck's data folder and is derived from nothing – not from hardware, your Windows account or the network.")),
            (L.T("Wiedererkennung", "Recognition"),
                L.T("Über die ID erkennt der Zähldienst dieselbe Installation wieder, damit sie nur einmal zählt. Gespeichert wird nicht die ID selbst, sondern nur ein Prüfwert (Hash) davon.",
                    "The ID lets the counting service recognise the same installation so it is counted once. It does not store the ID itself, only a hash of it.")),
            (L.T("Wann", "When"),
                L.T("Etwa eine Minute nach dem Start, danach alle 30 Minuten, solange EmberDeck läuft.",
                    "About a minute after start, then every 30 minutes while EmberDeck runs.")),
            (L.T("Wie lange", "How long"),
                L.T("Gespeichert werden der Hash, die Version und der Zeitpunkt der letzten Meldung. 31 Tage nach der letzten Meldung wird der Eintrag automatisch gelöscht.",
                    "The hash, the version and the time of the last message are stored. The entry is deleted automatically 31 days after the last message.")),
            ("Cloudflare",
                L.T("Der Zähldienst läuft bei Cloudflare. Wie bei jeder Internetverbindung wird dabei deine IP-Adresse übertragen; Cloudflare verarbeitet sie zur Zustellung und zum Schutz vor Missbrauch (siehe Datenschutzerklärung von Cloudflare). EmberDeck speichert sie nicht, und alle Protokolle im Cloudflare-Konto des Projekts sind abgeschaltet.",
                    "The counting service runs on Cloudflare. As with any connection, your IP address is transmitted; Cloudflare processes it to deliver the message and to protect against abuse (see Cloudflare's privacy policy). EmberDeck does not store it, and all logging in the project's Cloudflare account is switched off.")),
            (L.T("Widerruf", "Withdrawing"),
                L.T("Jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen. EmberDeck sendet dann sofort nichts mehr, löscht die ID auf deinem PC und bittet den Zähldienst, deinen Eintrag zu löschen. Schaltest du es später wieder ein, entsteht eine neue ID.",
                    "Any time under Settings → Help & info → Usage numbers. EmberDeck then stops sending at once, deletes the ID on your PC and asks the counting service to delete your entry. If you switch it on again later, a new ID is created.")),
            (L.T("Community-Zahlen", "Community numbers"),
                L.T("Die Community-Zahlen ruft EmberDeck ohne ID ab. Das Anzeigen zählt nichts mit.",
                    "EmberDeck fetches the community numbers without any ID. Showing them counts nothing.")),
        };
        PrivacyRows.Children.Clear();
        PrivacyRows.RowDefinitions.Clear();
        for (var i = 0; i < details.Length; i++)
        {
            PrivacyRows.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            var last = i == details.Length - 1;
            var label = new TextBlock { Text = details[i].Item1, FontFamily = (FontFamily)FindResource("Text"), FontSize = 13, FontWeight = FontWeights.SemiBold, Foreground = (Brush)FindResource("Ink"), TextWrapping = TextWrapping.Wrap, LineHeight = 19, Margin = new Thickness(0, 0, 14, last ? 0 : 9) };
            var text = new TextBlock { Text = details[i].Item2, Style = (Style)FindResource("Body"), FontSize = 13, LineHeight = 19, Margin = new Thickness(0, 0, 0, last ? 0 : 9) };
            Grid.SetRow(label, i); Grid.SetRow(text, i); Grid.SetColumn(text, 1);
            PrivacyRows.Children.Add(label);
            PrivacyRows.Children.Add(text);
        }
        PrivacyPolicyRun.Text = L.T("Vollständige Datenschutzerklärung", "Full privacy policy");
        AutomationProperties.SetName(PrivacyPolicyLink, PrivacyPolicyRun.Text);
        PrivacyPolicy.Visibility = ConsentStep.PrivacyUrl(RepositoryUrl, L.English) != null ? Visibility.Visible : Visibility.Collapsed;
        PrivacyBackButton.Content = L.T("Zurück", "Back");
    }

    /// <summary>A settings path at the end of a sentence ("Einstellungen → Hilfe &amp; Info → Nutzungszahlen") wraps as a
    /// whole (no-break spaces from the word before the first arrow on), never in the middle.</summary>
    private static string KeepPathTogether(string text)
    {
        const char noBreak = (char)0x00A0;
        var arrow = text.IndexOf('→');
        if (arrow < 2) return text;
        var start = text.LastIndexOf(' ', arrow - 2) + 1;
        return text.Substring(0, start) + text.Substring(start).Replace(' ', noBreak);
    }

    /// <summary>A Lucide icon (24 × 24, stroke 2, round caps and joins) drawn at <paramref name="size"/>.</summary>
    private static FrameworkElement LucideIcon(string data, Brush stroke, double size, double strokeWidth = 2)
    {
        var path = new System.Windows.Shapes.Path { Data = Geometry.Parse(data), Stroke = stroke, StrokeThickness = strokeWidth, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round, StrokeLineJoin = PenLineJoin.Round };
        return new Viewbox { Width = size, Height = size, Child = new Canvas { Width = 24, Height = 24, Children = { path } } };
    }
    private void OnLanguage(object sender, RoutedEventArgs e)
    {
        if (_installing) return;
        L.English = (string)((Button)sender).Tag == "en";
        ApplyTexts();
        PrepareWelcome();
    }

    /* ---------------- brand mark ---------------- */
    private static Color Mix(string a, string b, double k)
    {
        byte C(string h, int i) => Convert.ToByte(h.Substring(i, 2), 16);
        byte M(int i) => (byte)Math.Round(C(a, i) * (1 - k) + C(b, i) * k);
        return Color.FromRgb(M(1), M(3), M(5));
    }
    /// <summary>A key that is not lit, as in the app's setup (setup.css, .setup-mark).</summary>
    private static readonly Color Unlit = Color.FromRgb(0x2b, 0x26, 0x30);
    private void BuildMark()
    {
        for (var i = 0; i < 9; i++)
        {
            int c = i % 3, r = i / 3;
            var dim = c == 2 && r == 1;
            var color = dim ? Color.FromRgb(0x3a, 0x2f, 0x40) : Mix("#ff7a59", "#d63d8f", (c + r) / 4.0);
            var tile = new Border
            {
                Width = 30, Height = 30, CornerRadius = new CornerRadius(8.75), HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top,
                Margin = new Thickness(7.5 + c * 37.5, 7.5 + r * 37.5, 0, 0), Tag = color, BorderThickness = new Thickness(1), BorderBrush = new SolidColorBrush(Color.FromArgb(0x12, 0xff, 0xff, 0xff)),
                Background = new SolidColorBrush(Unlit), RenderTransformOrigin = new Point(.5, .5), RenderTransform = new ScaleTransform(1, 1),
            };
            _tiles[i] = tile;
            Mark.Children.Add(tile);
            // The small one beside the title: always lit, for the pages without the big one.
            TitleMark.Children.Add(new Border
            {
                Width = 6, Height = 6, CornerRadius = new CornerRadius(1.8), HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top,
                Margin = new Thickness(c * 8, r * 8, 0, 0), Background = new SolidColorBrush(color),
            });
        }
    }
    private Border Tile(int c, int r) => _tiles[r * 3 + c];
    /// <summary>Lights the first <paramref name="lit"/> tiles along the E (0–8); 9 also shows the dark key.</summary>
    private void LightTiles(int lit, bool animate)
    {
        for (var k = 0; k < EOrder.Length; k++) SetTile(Tile(EOrder[k].c, EOrder[k].r), k < lit, animate, k);
        SetTile(Tile(2, 1), lit >= 9, animate, 8);
    }
    private void SetTile(Border tile, bool on, bool animate, int order)
    {
        var target = on ? (Color)tile.Tag : Unlit;
        var brush = (SolidColorBrush)tile.Background;
        if (brush.Color == target) return;
        if (brush.IsFrozen) tile.Background = brush = brush.Clone();
        if (!animate || _reducedMotion) { brush.Color = target; return; }
        var delay = TimeSpan.FromMilliseconds(order * 55);
        brush.BeginAnimation(SolidColorBrush.ColorProperty, new ColorAnimation(target, TimeSpan.FromMilliseconds(280)) { BeginTime = delay });
        if (on)
        {
            var scale = (ScaleTransform)tile.RenderTransform;
            var drop = new DoubleAnimation(1.45, 1, TimeSpan.FromMilliseconds(420)) { BeginTime = delay, EasingFunction = new BackEase { Amplitude = .35, EasingMode = EasingMode.EaseOut } };
            scale.BeginAnimation(ScaleTransform.ScaleXProperty, drop);
            scale.BeginAnimation(ScaleTransform.ScaleYProperty, drop);
        }
    }
    /// <summary>Welcome: the lit tiles drop along the E, then the dark key appears (the app's start animation, shortened).</summary>
    private void AnimateMark() => LightTiles(9, animate: true);

    /* ---------------- pages ---------------- */
    private FrameworkElement? _page;
    /// <summary>The gaps around the parts of a page as the markup has them (a low window halves them, ApplyLayout).</summary>
    private readonly Dictionary<FrameworkElement, Thickness> _gaps = new();

    /// <summary>What stands beside the page for this page and window size: the pages with a choice (options, usage, rights)
    /// take the whole width, so all of it is visible above the main button, and so does every page in a narrow window; the
    /// small mark then stands beside the title. A low window halves the gaps, saves the mark beside the community numbers
    /// and names those pages in the title bar. In a window too narrow for two or three columns they stand in one.</summary>
    private void ApplyLayout()
    {
        var content = (FrameworkElement)Content;
        var width = content.ActualWidth > 0 ? content.ActualWidth : Width;
        var height = content.ActualHeight > 0 ? content.ActualHeight : Height;
        var wide = new[] { (Page: (FrameworkElement)OptionsPage, Title: OptionsTitle), (UsagePage, UsageTitle), (RightsPage, RightsTitle) };
        var side = width >= 760 && wide.All(w => w.Page != _page);
        var low = height < 500;
        Side.Visibility = Glow.Visibility = side ? Visibility.Visible : Visibility.Collapsed;
        TitleMark.Visibility = side ? Visibility.Collapsed : Visibility.Visible;
        SideColumn.Width = new GridLength(side ? 246 : 0);
        PageArea.Margin = low ? new Thickness(28, 0, 32, 14) : new Thickness(28, 4, 32, 28);
        // With half the gaps and smaller titles, what fits into a low window stays in sight without scrolling.
        foreach (var part in new FrameworkElement[]
        {
            WelcomePage, WelcomeScroll, Checks, TargetText, UsageNextTitle, NoticePage, NoticeScroll, NoticeListTitle, NoticeFooter, ProgressPage, PercentText,
            StageText, StageList, DonePage, ErrorPage, ConsentPage, ConsentHead, ConsentScroll, ConsentChecklist, ConsentData,
        })
        {
            if (!_gaps.TryGetValue(part, out var gap)) _gaps[part] = gap = part.Margin;
            part.Margin = low ? new Thickness(gap.Left, gap.Top / 2, gap.Right, gap.Bottom / 2) : gap;
        }
        foreach (var title in new[] { WelcomeTitle, ProgressTitle, DoneTitle, ErrorTitle }) title.FontSize = low ? 24 : 30;
        NoticeTitle.FontSize = low ? 22 : 24;
        Mark.Visibility = low && _page == ConsentPage ? Visibility.Collapsed : Visibility.Visible;
        foreach (var (page, title) in wide)
        {
            title.Visibility = low ? Visibility.Collapsed : Visibility.Visible;
            page.Margin = new Thickness(0, low ? 0 : 8, 0, 0);
        }
        var named = wide.FirstOrDefault(w => low && w.Page == _page).Title;
        TitleText.Text = named != null ? "EmberDeck Setup · " + named.Text : "EmberDeck Setup";
        var narrow = width < 600;
        ArrangeColumns(narrow, rights: narrow ? 1 : width < 760 ? 2 : 3);
        // The pictures stand above the words, in a narrow window beside them. An 800 × 480 panel shows them smaller, so
        // the whole page stays in sight.
        var tight = height < 480;
        foreach (var (tile, picture) in new[] { (UsagePanel, UsagePanelArt), (UsageDevices, UsageDevicesArt), (UsageBoth, UsageBothArt) })
        {
            tile.Padding = tight ? new Thickness(15, 11, 15, 11) : new Thickness(15);
            DockPanel.SetDock(picture, narrow ? Dock.Left : Dock.Top);
            picture.Height = narrow ? 42 : tight ? 40 : 66;
            picture.Margin = narrow ? new Thickness(0, 0, 14, 0) : new Thickness(0, 0, 0, tight ? 6 : 9);
        }
        // Three answers beside each other in a smaller window: their words get the room of the icons.
        foreach (var icon in new[] { RightsAllIcon, RightsViewIcon, RightsOwnIcon }) icon.Visibility = width >= 600 && width < 760 ? Visibility.Collapsed : Visibility.Visible;
    }

    /// <summary>Tiles, switches and answers beside each other, or below each other in a narrow window; the switches of the
    /// rights page in <paramref name="rights"/> columns.</summary>
    private void ArrangeColumns(bool narrow, int rights)
    {
        ScopeTiles.Columns = narrow ? 1 : 2;
        // An update has one switch left there: over the whole width, below the driver's.
        OptionSwitches.Columns = narrow || _existing != null ? 1 : 2;
        // The notes between the two buttons of a page stand above them.
        foreach (var note in new[] { PlaceNote, RightsWifi })
        {
            Grid.SetRow(note, narrow ? 0 : 1); Grid.SetColumn(note, narrow ? 0 : 1); Grid.SetColumnSpan(note, narrow ? 3 : 1);
            note.Margin = narrow ? new Thickness(0, 0, 0, 8) : new Thickness(16, 0, 16, 0);
            note.TextAlignment = narrow ? TextAlignment.Left : TextAlignment.Right;
        }
        foreach (var answers in new[] { ConsentAnswers, ThanksActions }) (answers.Rows, answers.Columns) = narrow ? (2, 1) : (1, 2);
        UsageLater.Visibility = narrow ? Visibility.Visible : Visibility.Collapsed;
        UsageLaterBeside.Visibility = narrow ? Visibility.Collapsed : Visibility.Visible;
        UsageTiles.Columns = RightsTiles.Columns = narrow ? 1 : 3;
        (UsageNext.Rows, UsageNext.Columns) = narrow ? (0, 1) : (1, 0);
        RightsGap.Width = new GridLength(rights == 1 ? 0 : rights == 2 ? 32 : 20);
        RightsSecond.Width = rights == 1 ? new GridLength(0) : new GridLength(1, GridUnitType.Star);
        RightsThirdGap.Width = new GridLength(rights == 3 ? 20 : 0);
        RightsThird.Width = rights == 3 ? new GridLength(1, GridUnitType.Star) : new GridLength(0);
        for (var i = 0; i < _rightRows.Count; i++)
        {
            Grid.SetRow(_rightRows[i].Box, i / rights);
            Grid.SetColumn(_rightRows[i].Box, i % rights * 2);
        }
    }

    private void Show(FrameworkElement page)
    {
        _page = page;
        ApplyLayout();
        foreach (var p in new FrameworkElement[] { WelcomePage, OptionsPage, UsagePage, RightsPage, NoticePage, GuidePage, ProgressPage, DonePage, ConsentPage, ErrorPage }) p.Visibility = p == page ? Visibility.Visible : Visibility.Collapsed;
        // The language is chosen before installing; afterwards the switch would only change half the texts.
        LanguageSwitch.Visibility = page == WelcomePage || page == OptionsPage || page == UsagePage || page == RightsPage || page == NoticePage || page == GuidePage ? Visibility.Visible : Visibility.Collapsed;
        // The community numbers belong to the question about the usage numbers only.
        CommunityPanel.Visibility = page == ConsentPage ? Visibility.Visible : Visibility.Collapsed;
        if (_reducedMotion) return;
        if (page == ConsentPage) CommunityPanel.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(420)));
        SlideIn(page);
    }

    /// <summary>The page change: a short fade with a slide from the right (none with reduced motion).</summary>
    private void SlideIn(FrameworkElement page)
    {
        if (_reducedMotion) return;
        page.Opacity = 0;
        page.RenderTransform = new TranslateTransform(14, 0);
        page.BeginAnimation(OpacityProperty, new DoubleAnimation(1, TimeSpan.FromMilliseconds(260)));
        ((TranslateTransform)page.RenderTransform).BeginAnimation(TranslateTransform.XProperty, new DoubleAnimation(0, TimeSpan.FromMilliseconds(320)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut } });
    }

    private void PrepareWelcome()
    {
        var allUsers = _existing?.AllUsers ?? !_payload.TestBuild;
        if (AllUsers.IsChecked != true && CurrentUser.IsChecked != true) (allUsers ? AllUsers : CurrentUser).IsChecked = true;
        AllUsers.IsEnabled = !_payload.TestBuild && _existing == null;
        CurrentUser.IsEnabled = _existing == null;
        if (!_directoryTouched) FolderBox.Text = _existing?.Location is { Length: > 0 } location ? location : Engine.DefaultDirectory(AllUsers.IsChecked == true, _payload.Title);
        FolderBox.IsEnabled = BrowseButton.IsEnabled = _existing == null;
        ScopeTiles.Visibility = FolderRow.Visibility = _existing == null ? Visibility.Visible : Visibility.Collapsed;
        ScopeLockedText.Visibility = _existing != null ? Visibility.Visible : Visibility.Collapsed;
        InstalledInfo.Visibility = ScopeLockedText.Visibility;
        InstalledScope.Text = AllUsers.IsChecked == true ? L.T("Installiert für alle Benutzer", "Installed for all users") : L.T("Nur für dich installiert", "Installed just for you");
        InstalledPlace.Text = FolderBox.Text;
        // An update keeps the update mode and the autostart from the settings and the shortcuts of the installation (the
        // engine passes no tasks for an update); only a new installation asks.
        UpdatesBox.Visibility = DesktopBox.Visibility = _existing == null ? Visibility.Visible : Visibility.Collapsed;
        AutostartBox.Visibility = UpdatesBox.Visibility;
        if (_existing != null)
        {
            StartBox.Content = L.T("Danach starten", "Start afterwards");
            var newer = CompareVersions(_existing.Version, _payload.Version);
            WelcomeTitle.Text = newer > 0 ? L.T("Neuere Version installiert", "Newer version installed") : newer == 0 ? L.T("EmberDeck reparieren", "Repair EmberDeck") : L.T("EmberDeck aktualisieren", "Update EmberDeck");
            WelcomeText.Text = newer > 0
                ? L.T($"Installiert ist bereits Version {_existing.Version}. Diese Version ({_payload.Version}) ist älter; deine Einstellungen bleiben in jedem Fall erhalten.",
                    $"Version {_existing.Version} is already installed. This version ({_payload.Version}) is older; your settings stay either way.")
                : newer == 0 ? L.T($"Version {_existing.Version} ist schon installiert. Erneut installieren ersetzt die Programmdateien; deine Einstellungen und Dashboards bleiben.",
                    $"Version {_existing.Version} is already installed. Installing again replaces the program files; your settings and dashboards stay.")
                : L.T($"Aktualisiert Version {_existing.Version} auf {_payload.Version}. Deine Einstellungen, Dashboards und Zugangsdaten bleiben erhalten.",
                    $"Updates version {_existing.Version} to {_payload.Version}. Your settings, dashboards and credentials stay.");
            InstallButton.Content = InstallButton2.Content = newer > 0 ? L.T("Trotzdem installieren", "Install anyway") : newer == 0 ? L.T("Erneut installieren", "Install again") : L.T("Aktualisieren", "Update");
        }
        RefreshChecks();
    }

    private void RefreshChecks()
    {
        Checks.Children.Clear();
        var supported = Engine.WindowsSupported(out var windows, out var reason);
        AddCheck(supported, supported ? windows : windows + ": " + reason);
        var free = Engine.FreeBytes(FolderBox.Text);
        var enough = free < 0 || free > _payload.InstalledBytes * 1.2;
        var tooSmall = L.T($"Zu wenig Platz: {Format(free)} frei, etwa {Format((long)(_payload.InstalledBytes * 1.2))} nötig", $"Not enough space: {Format(free)} free, about {Format((long)(_payload.InstalledBytes * 1.2))} needed");
        AddCheck(enough, free < 0 ? L.T("Freier Speicher: nicht lesbar", "Free space: cannot be read") : !enough ? tooSmall
            : L.T($"{Format(free)} frei · braucht etwa {Format(_payload.InstalledBytes)}", $"{Format(free)} free · needs about {Format(_payload.InstalledBytes)}"));
        var webview = Engine.WebView2Installed();
        AddCheck(webview, webview ? L.T("Microsoft WebView2 ist vorhanden", "Microsoft WebView2 is present") : L.T("Microsoft WebView2 fehlt (wird für die Oberfläche gebraucht)", "Microsoft WebView2 is missing (needed for the interface)"),
            webview ? null : L.T("Jetzt installieren", "Install now"), OnInstallWebView);
        if (!_payload.Present) AddCheck(false, L.T("Vorschau: dieses Setup enthält keine Installationsdateien.", "Preview: this setup contains no installation files."));
        var placeOk = CurrentUser.IsChecked == true || _payload.TestBuild || Engine.AllowedAllUsersDirectory(FolderBox.Text);
        if (!placeOk) AddCheck(false, _existing != null
            ? L.T("Die vorhandene Installation liegt außerhalb von „Programme“ und kann so nicht aktualisiert werden: bitte unter Einstellungen → Apps → Installierte Apps deinstallieren (Einstellungen bleiben erhalten) und neu installieren.",
                "The existing installation is outside “Program Files” and cannot be updated like this: please uninstall it under Settings → Apps → Installed apps (your settings stay) and install again.")
            : L.T("Für alle Benutzer nur unter „Programme“: in anderen Ordnern könnten alle Konten die Programmdateien verändern.",
                "For all users only under “Program Files”: in other folders every account could change the program files."));
        // The list above belongs to the welcome page; the options page says beside its button why that is grey.
        PlaceNote.Text = !supported ? reason : !enough ? tooSmall + "." : placeOk ? "" : _existing != null
            ? L.T("Die vorhandene Installation liegt außerhalb von „Programme“. Bitte zuerst deinstallieren.", "The existing installation is outside “Program Files”. Please uninstall it first.")
            : L.T("Für alle Benutzer geht nur ein Ordner unter „Programme“.", "For all users, only a folder under “Program Files” works.");
        PlaceNote.Visibility = PlaceNote.Text.Length == 0 ? Visibility.Collapsed : Visibility.Visible;
        var possible = supported && enough && _payload.Present && placeOk;
        InstallButton.IsEnabled = InstallButton2.IsEnabled = UsageInstallButton.IsEnabled = SecurityInstallButton.IsEnabled = NoticeInstallButton.IsEnabled = possible;
        // Smart App Control: a note with the way to the details, never a reason to refuse the installation.
        if (ProtectionNoteNeeded) AddCheck(false, _sac!.State == SmartAppControlState.On
                ? L.T("Intelligente App-Steuerung ist eingeschaltet: Windows kann einzelne Teile blockieren", "Smart App Control is on: Windows may block some parts")
                : L.T("Intelligente App-Steuerung prüft noch (Auswertungsmodus)", "Smart App Control is still evaluating (evaluation mode)"),
            L.T("Mehr erfahren", "Learn more"), (_, _) => ShowNotice());
        FolderBox.ToolTip = FolderBox.Text;
        TargetText.ToolTip = FolderBox.Text;
        TargetText.Text = (CurrentUser.IsChecked == true ? L.T("Nur für dich", "Just for you") : L.T("Für alle Benutzer", "For all users")) + " · " + FolderBox.Text;
        // CPU temperature: the service needs the PawnIO driver (Intel, AMD Ryzen). Offered only where it is missing and an
        // installation for all users can install it.
        var offerPawnIo = !_payload.TestBuild && CurrentUser.IsChecked != true && _pawnIoMissing;
        PawnIoBox.Visibility = offerPawnIo ? Visibility.Visible : Visibility.Collapsed;
        // Said only where the installation it comes with is possible.
        if (offerPawnIo && possible && PawnIoBox.IsChecked == true) AddCheck(true, L.T("Treiber für die CPU-Temperatur (PawnIO) wird geprüft mitinstalliert", "The CPU temperature driver (PawnIO) is verified and installed too"));
    }

    // Read once: the PawnIO uninstall entry and the CPU vendor do not change while Setup is open.
    private readonly bool _pawnIoMissing = PawnIoDriver.SupportedCpu() &&!PawnIoDriver.Installed();

    private void AddCheck(bool ok, string text, string? action = null, RoutedEventHandler? onAction = null)
    {
        var row = new DockPanel { Margin = new Thickness(0, 0, 0, 8), LastChildFill = true };
        var icon = ok
            ? (UIElement)new System.Windows.Shapes.Path { Data = Geometry.Parse("M2,8 L6,12 L14,3"), Stroke = (Brush)FindResource("Good"), StrokeThickness = 2.2, Width = 16, Height = 16, Margin = new Thickness(0, 3, 12, 0), StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round }
            : new Ellipse { Width = 9, Height = 9, Fill = (Brush)FindResource("Warn"), Margin = new Thickness(3, 6, 15, 0), VerticalAlignment = VerticalAlignment.Top };
        DockPanel.SetDock(icon, Dock.Left);
        row.Children.Add(icon);
        if (action != null)
        {
            var button = new Button { Content = action, Style = (Style)FindResource("Link"), Margin = new Thickness(8, -4, 0, -4) };
            button.Click += onAction;
            DockPanel.SetDock(button, Dock.Right);
            row.Children.Add(button);
        }
        // Beside a button the short text stands in its middle.
        var label = new TextBlock { Text = text, Style = (Style)FindResource("Body"), Foreground = (Brush)FindResource(ok ? "Ink" : "Muted"), VerticalAlignment = action != null ? VerticalAlignment.Center : VerticalAlignment.Top };
        row.Children.Add(label);
        Checks.Children.Add(row);
    }

    /// <summary>342,4 GB in German, 342.4 GB in English, whatever Windows is set to.</summary>
    private static string Format(long bytes) => bytes >= 1L << 30
        ? (bytes / (double)(1L << 30)).ToString("0.#", new NumberFormatInfo { NumberDecimalSeparator = L.T(",", ".") }) + " GB"
        : $"{bytes / (double)(1 << 20):0} MB";
    /// <summary>SemVer order (pre-releases before the release of the same core); 0 when one of them is not a version.</summary>
    private static int CompareVersions(string a, string b) => SemVer.Compare(a, b) ?? 0;

    /* ---------------- events ---------------- */
    private void OnDrag(object sender, MouseButtonEventArgs e) { if (e.ButtonState != MouseButtonState.Pressed) return; DragMove(); FitToScreen(start: false); }
    private void OnClose(object sender, RoutedEventArgs e) { if (!_installing) Close(); else if (CanCancel) RequestCancel(); }
    private void OnCancelInstall(object sender, RoutedEventArgs e) => RequestCancel();

    /// <summary>Before the engine copies anything, always; while files are copied only for a new installation (Inno
    /// removes them again, but does not restore files an update has replaced); never once the service is set up.</summary>
    private bool CanCancel => _installing && _cancel is { Requested: false }
        && (_stage is "" or "prepare" or "closing" or "driver-download" || (_stage == "copying" && _existing == null));

    private void RequestCancel()
    {
        if (!CanCancel) return;
        _cancel!.Request();
        // Only the driver download listens to the token; a running engine stops through the signal file.
        if (_stage == "driver-download") _cts?.Cancel();
        CancelInstallButton.IsEnabled = false;
        StageText.Text = L.T("Wird abgebrochen …", "Cancelling …");
    }

    private void UpdateCancelButton()
    {
        CancelInstallButton.Visibility = CanCancel || _cancel?.Requested == true ? Visibility.Visible : Visibility.Collapsed;
        CloseButton.IsEnabled = !_installing || CanCancel;
    }
    private void OnOptions(object sender, RoutedEventArgs e) { Show(OptionsPage); if (!AllUsers.Focus() && !CurrentUser.Focus() && !PawnIoBox.Focus()) StartBox.Focus(); }

    /* ---------------- usage (new installations) ---------------- */
    private static int MonitorCount()
    {
        try { return System.Windows.Forms.Screen.AllScreens.Length; }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception) { return 1; }
    }
    private string Usage => UsageBoth.IsChecked == true ? "both" : UsageDevices.IsChecked == true ? "devices" : "panel";
    private void OnUsage(object sender, RoutedEventArgs e) { if (IsLoaded) RefreshUsageNote(); }
    /// <summary>What the choice brings, in the current language: what happens after the installation (one column each for
    /// the screen, Android and iPhone/iPad), what it means for the Windows firewall (nothing for a second screen alone),
    /// and the main button, which leads on to the rights as long as a phone or tablet is part of the choice.</summary>
    private void RefreshUsageNote()
    {
        var devices = DeviceRightsChoice.Needed(Usage);
        NextScreen.Visibility = Usage == "devices" ? Visibility.Collapsed : Visibility.Visible;
        NextAndroid.Visibility = NextApple.Visibility = devices ? Visibility.Visible : Visibility.Collapsed;
        // EmberDeck's setup asks for the screen only when there is more than one.
        NextScreenText.Text = MonitorCount() > 1
            ? L.T("EmberDeck fragt dich, auf welchem Bildschirm es laufen soll.", "EmberDeck asks you which screen it should run on.")
            : L.T("Schließ ihn am besten vorher an, dann kannst du ihn gleich auswählen.", "Connect it first, so you can choose it right away.");
        UsageNote.Text = !devices ? ""
            : CurrentUser.IsChecked == true
                ? L.T("Ohne Adminrechte öffnet Setup keine Firewall-Regel. EmberDeck fragt dich bei der Einrichtung danach.",
                    "Without admin rights Setup adds no firewall rule. EmberDeck asks you about it during its setup.")
                : L.T("Windows fragt einmal nach Adminrechten: Setup erlaubt EmberDeck in der Firewall nur Zugriffe aus deinem Heimnetz.",
                    "Windows asks for admin rights once: Setup allows EmberDeck in the firewall only for access from your home network.");
        UsageNote.Visibility = devices ? Visibility.Visible : Visibility.Collapsed;
        UsageInstallButton.Content = devices ? L.T("Weiter", "Next") : L.T("Installieren", "Install");
    }
    /// <summary>What to have at hand for a phone or tablet, the same words while installing and on the done page.</summary>
    private static string DeviceReady => L.T("Halte dein Handy oder Tablet bereit: Android mit USB-Kabel, iPhone und iPad im WLAN.", "Have your phone or tablet ready: Android with a USB cable, iPhone and iPad on Wi-Fi.");
    private void ShowProgressNext(bool devices)
    {
        ProgressNext.Text = devices ? L.T("Danach geht es mit der Einrichtung weiter. ", "Next, you set up EmberDeck. ") + DeviceReady : "";
        ProgressNext.Visibility = devices ? Visibility.Visible : Visibility.Collapsed;
    }
    /// <summary>The done page of a new installation, for the usage that was chosen.</summary>
    private static string NextSteps(string usage, bool startsNow)
    {
        var start = startsNow ? L.T("Gleich startet die Einrichtung.", "EmberDeck starts in a moment.") : L.T("Beim ersten Start richtest du EmberDeck in wenigen Schritten ein.", "The first time it starts, you set up EmberDeck in a few steps.");
        return start + " " + (DeviceRightsChoice.Needed(usage) ? DeviceReady : L.T("Du wählst Bildschirm, Dashboard und Design.", "You choose the screen, dashboard and design."));
    }
    private void OnBack(object sender, RoutedEventArgs e) { RefreshChecks(); Show(WelcomePage); }

    /* ---------------- rights (new installations with a phone or tablet) ---------------- */
    private sealed class RightRow
    {
        public RightRow(DeviceRightsChoice.Item item, CheckBox box, TextBlock title, TextBlock detail) { Item = item; Box = box; Title = title; Detail = detail; }
        public DeviceRightsChoice.Item Item { get; }
        public CheckBox Box { get; }
        public TextBlock Title { get; }
        public TextBlock Detail { get; }
    }
    private readonly System.Collections.Generic.List<RightRow> _rightRows = new();

    /// <summary>The answer and what it hands over (DeviceRightsChoice.State); the page only shows it.</summary>
    private readonly DeviceRightsChoice.State _rights = new();

    /// <summary>One switch per row of DeviceRightsChoice.Items, in its order, for "Selbst wählen". Up to three beside each other,
    /// read line by line (ArrangeColumns).</summary>
    private void BuildRightRows()
    {
        foreach (var item in DeviceRightsChoice.Items)
        {
            RightsList.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            var title = new TextBlock { FontWeight = FontWeights.SemiBold, FontSize = 14, TextWrapping = TextWrapping.Wrap };
            var detail = new TextBlock { Style = (Style)FindResource("Small"), FontSize = 12, LineHeight = 16 };
            // The titles of a line stand level, whatever their details need; so do the switches.
            var box = new CheckBox { Style = (Style)FindResource("Check"), VerticalContentAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 0, 0, 6), Content = new StackPanel { Children = { title, detail } } };
            box.Checked += OnRightChanged; box.Unchecked += OnRightChanged;
            _rightRows.Add(new RightRow(item, box, title, detail));
            RightsList.Children.Add(box);
        }
    }
    /// <summary>One of the three tiles. "Selbst wählen" opens the switches as the answer before left them.</summary>
    private void OnRightsAnswer(object sender, RoutedEventArgs e)
    {
        _rights.Choose(sender == RightsOwn ? DeviceRightsChoice.Answer.Own : sender == RightsView ? DeviceRightsChoice.Answer.ViewOnly : DeviceRightsChoice.Answer.Everything);
        ShowRights();
        if (sender == RightsOwn && !_reducedMotion) RightsList.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(180)));
    }
    private void OnRightChanged(object sender, RoutedEventArgs e)
    {
        if (_showingRights) return;
        _rights.Switch(_rightRows.FindIndex(r => r.Box == sender), ((CheckBox)sender).IsChecked == true);
        ShowRights();
    }
    /// <summary>The switches are being set here, not by the person.</summary>
    private bool _showingRights;
    /// <summary>What stands below the tiles: what the answer includes, or with "Selbst wählen" the switches in its place.
    /// They always show what is handed over.</summary>
    private void ShowRights()
    {
        _showingRights = true;
        for (var i = 0; i < _rightRows.Count; i++) _rightRows[i].Box.IsChecked = _rights.Rows[i];
        _showingRights = false;
        var own = _rights.Answer == DeviceRightsChoice.Answer.Own;
        RightsList.Visibility = own ? Visibility.Visible : Visibility.Collapsed;
        RightsAbout.Visibility = own ? Visibility.Collapsed : Visibility.Visible;
        RightsIncludes.Text = DeviceRightsChoice.Includes(_rights.Answer, L.English);
    }
    /// <summary>The token list of the rights page (DeviceRightsChoice.Tokens), empty for a usage without phones and tablets.</summary>
    private string DeviceRightsTokens => DeviceRightsChoice.Needed(Usage) ? DeviceRightsChoice.Tokens(_rights.Rows) : "";
    private void OnRightsBack(object sender, RoutedEventArgs e) { RefreshUsageNote(); Show(UsagePage); (UsagePanel.IsChecked == true ? UsagePanel : UsageDevices.IsChecked == true ? UsageDevices : UsageBoth).Focus(); }
    private void OnScope(object sender, RoutedEventArgs e)
    {
        if (!IsLoaded || _existing != null) return;
        RefreshUsageNote();
        if (!_directoryTouched) FolderBox.Text = Engine.DefaultDirectory(AllUsers.IsChecked == true, _payload.Title);
        RefreshChecks();
    }
    private void OnFolderChanged(object sender, TextChangedEventArgs e) { if (IsLoaded && FolderBox.IsKeyboardFocused) _directoryTouched = true; if (IsLoaded) RefreshChecks(); }
    private void OnBrowse(object sender, RoutedEventArgs e)
    {
        using var dialog = new System.Windows.Forms.FolderBrowserDialog { Description = L.T("Ordner für EmberDeck wählen", "Choose a folder for EmberDeck"), SelectedPath = FolderBox.Text, ShowNewFolderButton = true };
        if (dialog.ShowDialog() != System.Windows.Forms.DialogResult.OK) return;
        _directoryTouched = true;
        FolderBox.Text = dialog.SelectedPath.TrimEnd('\\').EndsWith(_payload.Title, StringComparison.OrdinalIgnoreCase) ? dialog.SelectedPath : System.IO.Path.Combine(dialog.SelectedPath, _payload.Title);
    }

    private async void OnInstallWebView(object sender, RoutedEventArgs e)
    {
        ((Button)sender).IsEnabled = false; ((Button)sender).Content = L.T("Wird geladen …", "Downloading …");
        try { await Engine.InstallWebView2Async(CancellationToken.None); }
        catch (Exception ex) { MessageBox.Show(this, L.T("WebView2 konnte nicht installiert werden: ", "WebView2 could not be installed: ") + ex.Message, "EmberDeck Setup"); }
        RefreshChecks();
    }

    /// <summary>With Smart App Control on or evaluating, "Installieren" first shows the short note; "Trotzdem installieren"
    /// there (or in the guide) asks once more in a small dialog. After that yes, installing goes on without asking again.
    /// A new installation always passes the usage page first (SetupFlow): only its own button confirms the choice.</summary>
    private void OnInstall(object sender, RoutedEventArgs e)
    {
        if (sender == UsageInstallButton) _usageConfirmed = true;
        // A new look at the usage page asks the rights again (the usage may have changed); only the rights page's own button confirms them.
        if (sender == UsageInstallButton) _rightsConfirmed = false;
        if (sender == RightsInstallButton) _rightsConfirmed = true;
        Go(sender == UsageInstallButton ? SetupFlow.Button.Usage : sender == RightsInstallButton ? SetupFlow.Button.Rights : sender == NoticeInstallButton ? SetupFlow.Button.Notice
            : sender == SecurityInstallButton ? SetupFlow.Button.Guide : SetupFlow.Button.Welcome);
    }
    private void OnUserInstall(object sender, RoutedEventArgs e) { CurrentUser.IsChecked = true; if (!_directoryTouched) FolderBox.Text = Engine.DefaultDirectory(false, _payload.Title); Go(SetupFlow.Button.UserInstall); }

    /// <summary>The usage page's own main button was pressed (a new installation never installs without it).</summary>
    private bool _usageConfirmed;
    /// <summary>The rights page's own "Installieren" was pressed (only asked with a phone or tablet in the usage).</summary>
    private bool _rightsConfirmed;

    /// <summary>The next page for this button (SetupFlow.Next), or the installation.</summary>
    private void Go(SetupFlow.Button button)
    {
        switch (SetupFlow.Next(button, _existing == null, _usageConfirmed, ProtectionNoteNeeded, _protectionConfirmed, DeviceRightsChoice.Needed(Usage), _rightsConfirmed))
        {
            case SetupFlow.Step.Usage:
                RefreshUsageNote();
                Show(UsagePage);
                (UsagePanel.IsChecked == true ? UsagePanel : UsageDevices.IsChecked == true ? UsageDevices : UsageBoth).Focus();
                break;
            case SetupFlow.Step.Rights:
                Show(RightsPage);
                (RightsOwn.IsChecked == true ? RightsOwn : RightsView.IsChecked == true ? RightsView : RightsAll).Focus();
                break;
            case SetupFlow.Step.Notice: ShowNotice(); break;
            case SetupFlow.Step.Confirm: ShowConfirm(); break;
            default: _ = InstallAsync(CurrentUser.IsChecked != true); break;
        }
    }
    private void OnRetry(object sender, RoutedEventArgs e) { RefreshChecks(); Show(WelcomePage); }
    private void OnLog(object sender, RoutedEventArgs e) { if (File.Exists(_logPath)) Process.Start(new ProcessStartInfo(System.IO.Path.Combine(Environment.SystemDirectory, "notepad.exe"), "\"" + _logPath + "\"") { UseShellExecute = true }); }

    private async Task InstallAsync(bool allUsers)
    {
        if (_installing) return;
        _installing = true; _stage = ""; _cancel = new Engine.CancelSignal();
        CancelInstallButton.IsEnabled = true; UpdateCancelButton();
        ProgressTitle.Text = _existing != null ? L.T("Wird aktualisiert …", "Updating …") : L.T("Wird installiert …", "Installing …");
        SetProgress(0, L.T("Wird vorbereitet …", "Preparing …"));
        BuildStages(allUsers, _existing != null);
        ShowProgressNext(_existing == null && DeviceRightsChoice.Needed(Usage));
        LightTiles(0, animate: false);
        // The done page of a new installation asks about the anonymous usage numbers when the data folder EmberDeck will
        // use has no decision yet; its community numbers load meanwhile (in the background, never waited for).
        _consentDataDirectory = ConsentStep.DataDirectory(_payload.TestBuild);
        _askConsent = ConsentStep.ShouldAsk(_existing == null, _consentDataDirectory);
        if (_askConsent) _community = CommunityStats.FetchAsync(new Uri(CommunityStats.Url), () => DateTime.UtcNow, CancellationToken.None);
        Show(ProgressPage);
        var options = new InstallOptions
        {
            AllUsers = allUsers, Directory = FolderBox.Text.Trim().TrimEnd('\\'), DesktopIcon = DesktopBox.IsChecked == true,
            Autostart = AutostartBox.IsChecked == true, StartAfter = StartBox.IsChecked == true, Update = _existing != null,
            PawnIo = allUsers && PawnIoBox.Visibility == Visibility.Visible && PawnIoBox.IsChecked == true,
            Usage = Usage,
            DeviceRights = DeviceRightsTokens,
        };
        if (allUsers) StageText.Text = L.T("Windows fragt gleich nach Adminrechten …", "Windows will ask for admin rights …");
        _cts = new CancellationTokenSource();
        Engine.Result result;
        try
        {
            result = await Engine.InstallAsync(_payload, options, new Progress<(int percent, string stage)>(p =>
            {
                if (p.stage.Length > 0 && p.stage != "cancelling") _stage = p.stage;
                AdvanceStage(p.stage);
                SetProgress(p.percent, _cancel.Requested && p.stage != "done" ? L.T("Wird abgebrochen …", "Cancelling …") : StageName(p.stage));
                UpdateCancelButton();
            }), _cts.Token, _cancel);
        }
        catch (Exception ex) { result = new Engine.Result { ExitCode = -1, Error = ex.Message }; }
        _installing = false; CloseButton.IsEnabled = true; _logPath = result.LogPath; UpdateCancelButton();
        if (result.ExitCode == 0)
        {
            SetProgress(100, L.T("Fertig.", "Done."));
            LightTiles(9, animate: true);
            DoneTitle.Text = _existing != null ? L.T("EmberDeck ist aktualisiert", "EmberDeck is updated") : L.T("EmberDeck ist bereit", "EmberDeck is ready");
            DoneText.Text = _existing != null ? L.T("Deine Einstellungen und Dashboards sind geblieben. In „Hilfe & Info“ siehst du, was neu ist.", "Your settings and dashboards are unchanged. “Help & info” shows what is new.")
                : NextSteps(options.Usage, options.StartAfter);
            var notes = "";
            // Installed, but a part did not start (e.g. the CPU sensor service): EmberDeck runs, the value is missing.
            if (result.Warning != null) notes += " " + L.T("Hinweis: ", "Note: ") + result.Warning + " " + L.T("CPU-Temperatur und FPS über den Dienst fehlen; alles andere funktioniert.", "CPU temperature and FPS through the service are missing; everything else works.");
            // The firewall rule for the phone/tablet display failed: everything else works, the app can ask again in its setup.
            if (result.RemoteWarning != null) notes += " " + L.T("Hinweis: ", "Note: ") + result.RemoteWarning;
            DoneText.Text += notes;
            ConsentNote.Text = notes.Trim();
            ConsentNote.Visibility = notes.Length > 0 ? Visibility.Visible : Visibility.Collapsed;
            LaunchButton.Content = _existing != null ? L.T("EmberDeck starten", "Start EmberDeck") : L.T("Jetzt einrichten", "Set up now");
            _installedDirectory = options.Directory;
            _startAfter = options.StartAfter;
            // A new installation without a decision asks about the usage numbers first; EmberDeck starts after the answer.
            if (_askConsent) ShowConsent();
            else Show(DonePage);
            // Autostart belongs to the signed-in user: written here (not elevated), never by the elevated engine,
            // which could run under another administrator's account.
            if (options.Autostart && !_payload.TestBuild) Engine.SetAutostart(options.Directory);
            // The update choice is handed to EmberDeck's next start the same way (signed-in user, read once).
            if (_existing == null && !_payload.TestBuild) { Engine.SetUpdateMode(UpdatesBox.IsChecked == true); Engine.SetUsage(options.Usage); Engine.SetDeviceRights(options.DeviceRights); }
            if (options.StartAfter && !_askConsent) { await Task.Delay(_reducedMotion ? 400 : 1300); Launch(); }
        }
        else if (result.Cancelled) ShowCancelled(result.Error ?? Engine.CancelledText(_existing != null));
        else
        {
            ErrorTitle.Text = L.T("Das hat nicht geklappt", "That did not work");
            RetryButton.Content = L.T("Erneut versuchen", "Try again");
            ErrorCloseButton.Visibility = Visibility.Visible;
            ErrorText.Text = result.Error ?? L.T("Unbekannter Fehler.", "Unknown error.");
            // Declined UAC: "only for me" is offered for a new installation, never beside an existing all-users one
            // (that would create a second copy instead of updating it).
            UserInstallButton.Visibility = result.ExitCode == -1223 && !_payload.TestBuild && _existing == null ? Visibility.Visible : Visibility.Collapsed;
            if (result.ExitCode == -1223 && _existing?.AllUsers == true)
                ErrorText.Text = L.T("Die vorhandene Installation gilt für alle Benutzer; das Update braucht deshalb einmal Adminrechte. Deine Einstellungen bleiben dabei erhalten.",
                    "The existing installation is for all users, so the update needs admin rights once. Your settings stay.");
            LogButton.Visibility = File.Exists(_logPath) ? Visibility.Visible : Visibility.Collapsed;
            Show(ErrorPage);
        }
    }
    /// <summary>The page after a cancel: what happened to the files, then close or start again.</summary>
    private void ShowCancelled(string text)
    {
        ErrorTitle.Text = _existing != null ? L.T("Update abgebrochen", "Update cancelled") : L.T("Installation abgebrochen", "Installation cancelled");
        ErrorText.Text = text;
        UserInstallButton.Visibility = Visibility.Collapsed;
        LogButton.Visibility = File.Exists(_logPath) ? Visibility.Visible : Visibility.Collapsed;
        ErrorCloseButton.Visibility = Visibility.Visible;
        RetryButton.Content = _existing != null ? L.T("Erneut versuchen", "Try again") : L.T("Erneut installieren", "Install again");
        LightTiles(0, animate: true);
        Show(ErrorPage);
    }
    private string _installedDirectory = "";
    private void OnLaunch(object sender, RoutedEventArgs e) => Launch();
    private void OnFinishClose(object sender, RoutedEventArgs e) => Close();
    /// <summary>Starts EmberDeck (no admin rights: Setup runs as the user) and fades this window out into it.</summary>
    private void Launch()
    {
        if (_launched) return;
        StartInstalledApp();
        if (_reducedMotion) { Close(); return; }
        var fade = new DoubleAnimation(0, TimeSpan.FromMilliseconds(350));
        fade.Completed += (_, _) => Close();
        BeginAnimation(OpacityProperty, fade);
    }
    /// <summary>Starts the installed EmberDeck once (also from the window's closing, see CloseConsentWithoutAnswer).</summary>
    private void StartInstalledApp()
    {
        if (_launched) return;
        _launched = true;
        try { Engine.StartApp(_installedDirectory, _payload.TestBuild, L.Code); }
        catch (System.ComponentModel.Win32Exception ex) when (Engine.BlockedByWindows(ex)) { MessageBox.Show(this, L.T("EmberDeck ist installiert. ", "EmberDeck is installed. ") + Engine.BlockedText, "EmberDeck Setup"); }
        catch (Exception ex) { MessageBox.Show(this, L.T("EmberDeck konnte nicht gestartet werden: ", "EmberDeck could not be started: ") + ex.Message, "EmberDeck Setup"); }
    }
    private bool _launched;

    /* ---------------- the question about the anonymous usage numbers (new installations) ---------------- */
    /// <summary>The data folder EmberDeck will use (ConsentStep.DataDirectory), read when the installation starts.</summary>
    private string _consentDataDirectory = "";
    /// <summary>The done page asks instead of starting EmberDeck by itself (ConsentStep.ShouldAsk).</summary>
    private bool _askConsent;
    /// <summary>The question is on screen and not answered yet.</summary>
    private bool _consentOpen;
    /// <summary>The thank-you state after "Ja, gerne unterstützen" is on screen (the decision is written).</summary>
    private bool _thanksOpen;
    /// <summary>"Danach starten und einrichten" was on for this installation.</summary>
    private bool _startAfter;
    /// <summary>A page for screenshots (--page=…): nothing is written or started.</summary>
    private bool _preview;
    private Task<CommunitySnapshot?>? _community;

    /// <summary>The project's repository (RepositoryUrl of src/EmberDeck/EmberDeck.csproj, put into this assembly at build time).</summary>
    private static readonly string? RepositoryUrl = typeof(MainWindow).Assembly.GetCustomAttributes(typeof(System.Reflection.AssemblyMetadataAttribute), false)
        .OfType<System.Reflection.AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == "RepositoryUrl")?.Value;

    private void ShowConsent()
    {
        _consentOpen = true;
        // Neither answer is the Enter default, and no other page's default button may answer for the person.
        LaunchButton.IsDefault = InstallButton.IsDefault = false;
        ConsentQuestion.Visibility = Visibility.Visible;
        ConsentThanks.Visibility = Visibility.Collapsed;
        Show(ConsentPage);
        // Focus on the title, not on an answer: Tab then reaches the privacy link, "Nein, danke", "Ja, gerne unterstützen".
        Dispatcher.BeginInvoke(new Action(() => ConsentTitle.Focus()), System.Windows.Threading.DispatcherPriority.Input);
        _ = ShowCommunityAsync(_community);
    }

    /// <summary>The skeleton until the numbers are there (or failed), then the numbers, the calm line or the fallback.</summary>
    private async Task ShowCommunityAsync(Task<CommunitySnapshot?>? pending)
    {
        if (pending == null) { ShowCommunity(CommunityStats.Decide(null, L.English)); return; }
        if (!pending.IsCompleted) ShowCommunitySkeleton();
        var snapshot = await pending;
        if (pending == _community) ShowCommunity(CommunityStats.Decide(snapshot, L.English));
    }

    private void ShowCommunitySkeleton()
    {
        CommunitySkeleton.Visibility = Visibility.Visible;
        CommunityTiles.Visibility = CommunityZero.Visibility = CommunityFallback.Visibility = Visibility.Collapsed;
        CommunityCaption.Visibility = Visibility.Visible;
        CommunityCaption.Text = L.T("Gezählt werden nur Installationen, die Nutzungszahlen senden.", "Only installations that send usage numbers are counted.");
        if (!_reducedMotion)
            CommunitySkeleton.BeginAnimation(OpacityProperty, new DoubleAnimation(1, 0.45, TimeSpan.FromMilliseconds(900)) { AutoReverse = true, RepeatBehavior = RepeatBehavior.Forever, EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut } });
    }

    private void ShowCommunity(CommunityDisplay display)
    {
        CommunitySkeleton.BeginAnimation(OpacityProperty, null);
        CommunitySkeleton.Visibility = Visibility.Collapsed;
        CommunityTiles.Visibility = display.View == CommunityView.Numbers ? Visibility.Visible : Visibility.Collapsed;
        CommunityZero.Visibility = display.View == CommunityView.Zero ? Visibility.Visible : Visibility.Collapsed;
        CommunityFallback.Visibility = display.View == CommunityView.Unavailable ? Visibility.Visible : Visibility.Collapsed;
        CommunityCaption.Text = display.Caption;
        CommunityCaption.Visibility = display.Caption.Length > 0 ? Visibility.Visible : Visibility.Collapsed;
        CommunityZero.Text = display.View == CommunityView.Zero ? display.Message : "";
        CommunityFallbackText.Text = display.View == CommunityView.Unavailable ? display.Message : "";
        LiveDot.Visibility = display.Second == CommunitySecond.Live ? Visibility.Visible : Visibility.Collapsed;
        PulseLiveDot(display.Second == CommunitySecond.Live);
        if (display.View != CommunityView.Numbers) return;
        CommunityMonthLabel.Text = display.MonthLabel;
        CommunityMonthSub.Text = display.MonthSub;
        CommunitySecondTile.Visibility = display.Second == CommunitySecond.None ? Visibility.Collapsed : Visibility.Visible;
        CommunitySecondLabel.Text = display.SecondLabel;
        CountUp(CommunityMonth, display.Month);
        CountUp(CommunitySecondValue, display.SecondValue);
    }

    /// <summary>The number counts up from 0 in about 900 ms (ease-out); with reduced motion it simply stands there.</summary>
    private void CountUp(TextBlock target, long value)
    {
        if (_reducedMotion || value <= 0) { target.Text = CommunityStats.FormatNumber(value, L.English); return; }
        var clock = Stopwatch.StartNew();
        target.Text = CommunityStats.FormatNumber(0, L.English);
        EventHandler? tick = null;
        tick = (_, _) =>
        {
            var t = Math.Min(1, clock.Elapsed.TotalMilliseconds / 900);
            target.Text = CommunityStats.FormatNumber((long)Math.Round(value * (1 - Math.Pow(1 - t, 3))), L.English);
            if (t >= 1) CompositionTarget.Rendering -= tick;
        };
        CompositionTarget.Rendering += tick;
    }

    /// <summary>The live dot: a soft ring grows and fades around it; still with reduced motion.</summary>
    private void PulseLiveDot(bool on)
    {
        var scale = (ScaleTransform)LiveHalo.RenderTransform;
        LiveHalo.BeginAnimation(OpacityProperty, null);
        scale.BeginAnimation(ScaleTransform.ScaleXProperty, null);
        scale.BeginAnimation(ScaleTransform.ScaleYProperty, null);
        LiveHalo.Opacity = 0;
        if (!on || _reducedMotion) return;
        var period = TimeSpan.FromMilliseconds(2000);
        var ease = new CubicEase { EasingMode = EasingMode.EaseOut };
        LiveHalo.BeginAnimation(OpacityProperty, new DoubleAnimation(0.6, 0, new Duration(period)) { RepeatBehavior = RepeatBehavior.Forever, EasingFunction = ease });
        var grow = new DoubleAnimation(1, 2.6, new Duration(period)) { RepeatBehavior = RepeatBehavior.Forever, EasingFunction = ease };
        scale.BeginAnimation(ScaleTransform.ScaleXProperty, grow);
        scale.BeginAnimation(ScaleTransform.ScaleYProperty, grow);
    }

    private void OnConsentGrant(object sender, RoutedEventArgs e) => AnswerConsent(granted: true);
    private void OnConsentDeny(object sender, RoutedEventArgs e) => AnswerConsent(granted: false);

    /// <summary>Both answers: the decision goes into the data folder EmberDeck will read (never the real one for a test
    /// build; a preview writes nothing). "Nein, danke" then goes on at once; "Ja, gerne unterstützen" first shows the
    /// thanks with the invitation to the community, and EmberDeck starts from there.</summary>
    private void AnswerConsent(bool granted)
    {
        if (!_consentOpen) return;
        _consentOpen = false;
        if (!_preview) ConsentStep.Write(_consentDataDirectory, granted, DateTime.UtcNow, _payload.Version);
        if (granted) ShowThanks();
        else FinishConsent();
    }

    /// <summary>EmberDeck starts as "Danach starten und einrichten" said, or the window closes (a preview only closes).</summary>
    private void FinishConsent()
    {
        if (_startAfter && !_preview) Launch();
        else Close();
    }

    /// <summary>The thank-you state in place of the question (the same slide as a page change); the left column stays.</summary>
    private void ShowThanks()
    {
        _thanksOpen = true;
        ThanksDoneButton.Content = ConsentStep.ThanksButton(_startAfter, L.English);
        AutomationProperties.SetName(ThanksDoneButton, (string)ThanksDoneButton.Content);
        ConsentQuestion.Visibility = Visibility.Collapsed;
        ConsentThanks.Visibility = Visibility.Visible;
        SlideIn(ConsentThanks);
        // The main button now stands where "Ja, gerne unterstützen" was: the second click of a double click must not
        // start EmberDeck past the thanks.
        ThanksActions.IsHitTestVisible = false;
        var guard = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromMilliseconds(500) };
        guard.Tick += (_, _) => { guard.Stop(); ThanksActions.IsHitTestVisible = true; };
        guard.Start();
        Dispatcher.BeginInvoke(new Action(() => ThanksTitle.Focus()), System.Windows.Threading.DispatcherPriority.Input);
    }

    private void OnThanksDone(object sender, RoutedEventArgs e)
    {
        if (!_thanksOpen) return;
        _thanksOpen = false;
        FinishConsent();
    }

    /// <summary>The window closed on the thanks (X, Alt+F4, Esc): the decision is written already; EmberDeck still starts
    /// as chosen.</summary>
    private void CloseThanks()
    {
        _thanksOpen = false;
        if (!_preview && _startAfter) StartInstalledApp();
    }

    /// <summary>"Zum Discord-Server": the community's permanent invite in Discord or the browser. Then the app never
    /// invites again (HKCU\Software\EmberDeck "Community"; not for a test build). The button says that it worked and
    /// stays usable. A preview opens and writes nothing, it only shows the confirmation.</summary>
    private void OnDiscord(object sender, RoutedEventArgs e)
    {
        if (!_preview)
        {
            try { using (Process.Start(new ProcessStartInfo(ConsentStep.DiscordInvite) { UseShellExecute = true })) { /* Discord or the browser runs on its own */ } }
            catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException or FileNotFoundException) { SetupLog.Failed("discord-invite", ex); return; }
            if (!_payload.TestBuild) Engine.SetCommunityJoined();
        }
        // Same width as before, so the row does not jump.
        ThanksDiscordButton.MinWidth = Math.Max(ThanksDiscordButton.MinWidth, ThanksDiscordButton.ActualWidth);
        ThanksDiscordCheck.Visibility = Visibility.Visible;
        ThanksDiscordText.Text = L.T("Discord geöffnet", "Discord opened");
        AutomationProperties.SetName(ThanksDiscordButton, ThanksDiscordText.Text);
        AutomationProperties.SetHelpText(ThanksDiscordButton, L.T("Öffnet die Einladung noch einmal.", "Opens the invitation again."));
    }

    /// <summary>The window closed on the question (X, Alt+F4, Esc): no answer, nothing written – EmberDeck asks once at its
    /// first start – and it still starts as chosen.</summary>
    private void CloseConsentWithoutAnswer()
    {
        _consentOpen = false;
        if (!_preview && _startAfter) StartInstalledApp();
    }

    private void OnPrivacyDetails(object sender, RoutedEventArgs e) => ShowPrivacy();
    private void OnPrivacyBack(object sender, RoutedEventArgs e) => HidePrivacy();

    /// <summary>The details over the window; Esc and "Zurück" close them (the window's own Esc is off meanwhile).</summary>
    private void ShowPrivacy()
    {
        CloseButton.IsCancel = false; PrivacyBackButton.IsCancel = true;
        PrivacyOverlay.Visibility = Visibility.Visible;
        if (!_reducedMotion)
        {
            PrivacyOverlay.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(180)));
            var lift = new TranslateTransform(0, 10);
            PrivacyCard.RenderTransform = lift;
            lift.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(0, TimeSpan.FromMilliseconds(240)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut } });
        }
        Dispatcher.BeginInvoke(new Action(() => PrivacyTitle.Focus()), System.Windows.Threading.DispatcherPriority.Input);
    }
    private void HidePrivacy()
    {
        PrivacyOverlay.Visibility = Visibility.Collapsed;
        PrivacyBackButton.IsCancel = false; CloseButton.IsCancel = true;
        ConsentPrivacyLink.Focus();
    }

    /// <summary>The full privacy policy in the browser (German or English page of the repository).</summary>
    private void OnPrivacyPolicy(object sender, RoutedEventArgs e)
    {
        var url = ConsentStep.PrivacyUrl(RepositoryUrl, L.English);
        if (url == null) return;
        try { using (Process.Start(new ProcessStartInfo(url) { UseShellExecute = true })) { /* the browser runs on its own */ } }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException or FileNotFoundException) { SetupLog.Failed("privacy-link", ex); }
    }

    /// <summary>Steps of this run, shown as a short list under the bar (done, current, still to come).</summary>
    private (string id, string label)[] _stages = Array.Empty<(string, string)>();
    private int _stageIndex = -1;
    private void BuildStages(bool allUsers, bool update)
    {
        _stages = new[] { ("prepare", update ? L.T("Laufendes EmberDeck schließen", "Close EmberDeck") : L.T("Vorbereiten", "Prepare")), ("copying", L.T("Dateien kopieren", "Copy files")) }
            .Concat(allUsers && !_payload.TestBuild && PawnIoBox.IsChecked == true && PawnIoBox.Visibility == Visibility.Visible ? new[] { ("driver", L.T("Treiber für CPU-Temperatur", "CPU temperature driver")) } : Array.Empty<(string, string)>())
            .Concat(allUsers && !_payload.TestBuild ? new[] { ("service", L.T("EmberDeck-Dienst einrichten", "Set up the EmberDeck service")) } : Array.Empty<(string, string)>())
            .Concat(new[] { ("finishing", L.T("Abschließen", "Finish")) }).ToArray();
        _stageIndex = 0; DrawStages();
    }
    private void AdvanceStage(string stage)
    {
        var index = stage == "done" ? _stages.Length : Array.FindIndex(_stages, s => s.id == stage || (stage == "closing" && s.id == "prepare"));
        if (index > _stageIndex) { _stageIndex = index; DrawStages(); }
    }
    private void DrawStages()
    {
        StageList.Children.Clear();
        for (var i = 0; i < _stages.Length; i++)
        {
            var done = i < _stageIndex; var current = i == _stageIndex;
            var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 8) };
            row.Children.Add(done
                ? (UIElement)new System.Windows.Shapes.Path { Data = Geometry.Parse("M2,8 L6,12 L14,3"), Stroke = (Brush)FindResource("Good"), StrokeThickness = 2.2, Width = 16, Height = 16, Margin = new Thickness(0, 2, 12, 0) }
                : new Ellipse { Width = 8, Height = 8, Fill = (Brush)FindResource(current ? "Accent" : "Rail"), Margin = new Thickness(4, 6, 16, 0), VerticalAlignment = VerticalAlignment.Top });
            row.Children.Add(new TextBlock { Text = _stages[i].label, Style = (Style)FindResource("Body"), Foreground = (Brush)FindResource(done || current ? "Ink" : "Muted") });
            StageList.Children.Add(row);
        }
    }

    private static string StageName(string stage) => stage switch
    {
        "closing" => L.T("EmberDeck wird kurz beendet …", "Closing EmberDeck for a moment …"),
        "copying" => L.T("Dateien werden kopiert …", "Copying files …"),
        "driver-download" => L.T("Treiber für die CPU-Temperatur wird geladen und geprüft …", "Downloading and verifying the CPU temperature driver …"),
        "driver" => L.T("Treiber für die CPU-Temperatur wird installiert …", "Installing the CPU temperature driver …"),
        "service" => L.T("EmberDeck-Dienst wird eingerichtet …", "Setting up the EmberDeck service …"),
        "finishing" => L.T("Letzte Schritte …", "Last steps …"),
        "done" => L.T("Fertig.", "Done."),
        _ => "",
    };
    private void SetProgress(int percent, string stage)
    {
        if (stage.Length > 0) StageText.Text = stage;
        if (percent < 0) return;
        _percent = percent;
        PercentText.Text = L.T($"{percent}\u202f%", $"{percent}%");
        FillTrack(animate: !_reducedMotion);
        LightTiles(Math.Min(8, percent * 8 / 100), animate: true);
    }
    private int _percent;
    /// <summary>The bar is as long as the number says, also when its place changes: before the first layout, and when the
    /// window gets another width on another screen.</summary>
    private void FillTrack(bool animate)
    {
        var width = Track.ActualWidth * _percent / 100.0;
        Fill.BeginAnimation(WidthProperty, animate ? new DoubleAnimation(width, TimeSpan.FromMilliseconds(180)) : null);
        if (!animate) Fill.Width = width;
    }

    /* ---------------- Windows protection (Smart App Control) ---------------- */
    // Read once in the background after the window is shown (Defender's WMI status takes a moment) and again on
    // "Erneut prüfen". Only reads: Setup never changes a Windows setting or adds an exception.
    private SmartAppControlStatus? _sac;
    private SignatureInfo? _setupSignature;
    private bool _securityOpenFailed;

    private async Task ReadProtectionAsync()
    {
        try
        {
            var path = System.Reflection.Assembly.GetEntryAssembly()?.Location ?? "";
            var (sac, signature) = await Task.Run(() => (WindowsProtection.ReadSmartAppControl(), WindowsProtection.ReadSignature(path)));
            _sac = sac; _setupSignature = signature;
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception or UnauthorizedAccessException) { _sac = new SmartAppControlStatus(SmartAppControlState.Unknown, "none"); }
        if (_installing) return;
        FillSecurityPage();
        if (WelcomePage.Visibility == Visibility.Visible || OptionsPage.Visibility == Visibility.Visible) RefreshChecks();
    }

    /// <summary>Smart App Control on or evaluating, and this setup not signed with a trusted certificate (a signed setup
    /// comes with signed files that Smart App Control lets run). Off, unavailable or unknown: no note at all.</summary>
    private bool ProtectionNoteNeeded => _sac?.State is SmartAppControlState.On or SmartAppControlState.Evaluation && _setupSignature?.State != SignatureState.Trusted;

    private bool _protectionConfirmed;

    /// <summary>Fills both protection screens (note and guide) and the confirmation for the current state and language.</summary>
    private void FillSecurityPage()
    {
        var state = _sac?.State ?? SmartAppControlState.Unknown;
        var protecting = state is SmartAppControlState.On or SmartAppControlState.Evaluation;
        // Screen 1: the short note.
        NoticeTitle.Text = state switch
        {
            SmartAppControlState.On => L.T("Intelligente App-Steuerung ist eingeschaltet", "Smart App Control is on"),
            SmartAppControlState.Evaluation => L.T("Intelligente App-Steuerung im Auswertungsmodus", "Smart App Control is in evaluation mode"),
            SmartAppControlState.Off => L.T("Intelligente App-Steuerung ist aus", "Smart App Control is off"),
            _ => L.T("Windows-Schutz", "Windows protection"),
        };
        var why = L.T("EmberDeck hat noch kein öffentlich vertrauenswürdiges Code-Signing-Zertifikat. Deshalb kann Windows einzelne Teile blockieren. An einer dauerhaften Lösung wird gearbeitet; ein Termin steht noch nicht fest.",
            "EmberDeck does not have a publicly trusted code signing certificate yet, so Windows may block some of its parts. A permanent solution is being worked on; there is no date yet.");
        NoticeText.Text = state switch
        {
            SmartAppControlState.Evaluation => L.T("Sie blockiert noch nichts, kann sich aber später selbst einschalten. ", "It does not block anything yet, but it may turn itself on later. ") + why,
            SmartAppControlState.On => why,
            _ => L.T("Windows blockiert EmberDeck damit nicht. Du kannst normal installieren.", "Windows does not block EmberDeck this way. You can install as usual."),
        };
        NoticeListTitle.Text = L.T("Betroffen sein können", "What may be affected");
        NoticeListTitle.Visibility = NoticeList.Visibility = protecting ? Visibility.Visible : Visibility.Collapsed;
        NoticeList.Children.Clear();
        foreach (var item in new[]
        {
            L.T("EmberDeck erneut starten (Neustart, Autostart)", "Starting EmberDeck again (restart, autostart)"),
            L.T("CPU-Temperatur und FPS (EmberDeck-Dienst)", "CPU temperature and FPS (EmberDeck service)"),
            L.T("Updates und die Deinstallation", "Updates and uninstalling"),
        })
        {
            var row = new DockPanel { Margin = new Thickness(0, 0, 0, 4) };
            var dot = new Ellipse { Width = 6, Height = 6, Fill = (Brush)FindResource("Warn"), Margin = new Thickness(2, 8, 12, 0), VerticalAlignment = VerticalAlignment.Top };
            DockPanel.SetDock(dot, Dock.Left);
            row.Children.Add(dot);
            row.Children.Add(new TextBlock { Text = item, Style = (Style)FindResource("Body"), FontSize = 14, Foreground = (Brush)FindResource("Ink") });
            NoticeList.Children.Add(row);
        }
        NoticeFooter.Text = protecting
            ? L.T("Alles andere funktioniert normal. Nach der Installation zeigt Einstellungen → Sicherheit & Kompatibilität genau, ob und was Windows blockiert.",
                "Everything else works normally. After installing, Settings → Security & compatibility shows exactly whether and what Windows blocks.")
            : "";
        NoticeBackButton.Content = L.T("Zurück", "Back");
        NoticeGuideButton.Content = L.T("Anleitung", "Guide");
        NoticeInstallButton.Content = protecting ? L.T("Trotzdem installieren", "Install anyway") : L.T("Installieren", "Install");
        // The confirmation.
        ConfirmTitle.Text = L.T("Trotzdem installieren?", "Install anyway?");
        AutomationProperties.SetName(ConfirmCard, ConfirmTitle.Text);
        ConfirmText.Text = L.T("Solange die Intelligente App-Steuerung eingeschaltet ist, können einzelne Funktionen von EmberDeck eingeschränkt sein, zum Beispiel ein erneuter Start, die CPU-Temperatur oder Updates. Alles andere funktioniert normal.",
            "While Smart App Control is on, some EmberDeck features may be limited, for example starting it again, the CPU temperature or updates. Everything else works normally.");
        ConfirmCancelButton.Content = L.T("Abbrechen", "Cancel");
        ConfirmInstallButton.Content = L.T("Ja, installieren", "Yes, install");
        // Screen 2: the guide.
        SecurityTitle.Text = L.T("So prüfst du die Einstellung", "How to check the setting");
        SecurityText.Text = state switch
        {
            SmartAppControlState.On => L.T("Gerade geprüft: eingeschaltet.", "Just checked: on."),
            SmartAppControlState.Evaluation => L.T("Gerade geprüft: Auswertungsmodus.", "Just checked: evaluation mode."),
            SmartAppControlState.Off => L.T("Gerade geprüft: ausgeschaltet. Windows blockiert EmberDeck damit nicht.", "Just checked: off. Windows does not block EmberDeck this way."),
            _ => L.T("Der Zustand ließ sich nicht lesen.", "The state could not be read."),
        };
        BuildSecuritySteps();
        SecurityOpenButton.Content = L.T("Windows-Sicherheit öffnen", "Open Windows Security");
        var (build, revision, _) = WindowsProtection.WindowsVersion();
        var again = WindowsProtection.ReenableWay(build, revision) switch
        {
            "direct" => L.T("Auf diesem Windows lässt sie sich später in der Windows-Sicherheit wieder einschalten.", "On this Windows it can be turned on again later in Windows Security."),
            "reset" => L.T("Auf diesem Windows lässt sie sich danach nur durch Zurücksetzen oder Neuinstallieren von Windows wieder einschalten; ein Windows-Update kann das ändern.", "On this Windows it can only be turned on again by resetting or reinstalling Windows; a Windows update may change that."),
            _ => L.T("Ob sie sich danach wieder einschalten lässt, zeigt die Windows-Sicherheit auf derselben Seite.", "Whether it can be turned on again afterwards is shown on the same page in Windows Security."),
        };
        SecurityWarning.Text = L.T("Vor dem Ausschalten: Das senkt den Schutz für alle Programme auf diesem PC, nicht nur für EmberDeck. EmberDeck ändert keine Windows-Einstellungen und braucht keinen ausgeschalteten Schutz, um grundsätzlich zu funktionieren. ",
            "Before turning it off: this lowers the protection for every program on this PC, not just for EmberDeck. EmberDeck does not change Windows settings and does not need the protection turned off to work in general. ") + again;
        SecurityFallback.Text = L.T("Die Windows-Sicherheit ließ sich nicht direkt öffnen. Von Hand: Start → „Windows-Sicherheit“ → „App- & Browsersteuerung“ → „Einstellungen für intelligente App-Steuerung“.",
            "Windows Security could not be opened directly. By hand: Start → “Windows Security” → “App & browser control” → “Smart App Control settings”.");
        SecurityFallback.Visibility = _securityOpenFailed ? Visibility.Visible : Visibility.Collapsed;
        SecurityBackButton.Content = L.T("Zurück", "Back");
        SecurityRecheckButton.Content = L.T("Erneut prüfen", "Check again");
        SecurityInstallButton.Content = state is SmartAppControlState.On or SmartAppControlState.Evaluation ? L.T("Trotzdem installieren", "Install anyway") : L.T("Installieren", "Install");
    }

    /// <summary>The four steps, each with a small drawing of what to look for (shield, window, shield with tick, switch).</summary>
    private void BuildSecuritySteps()
    {
        var steps = new (string Icon, string Text)[]
        {
            ("M8,1 L14,3.5 V8 C14,11.5 11.5,14 8,15 C4.5,14 2,11.5 2,8 V3.5 Z", L.T("Windows-Sicherheit öffnen (Taste unten oder Start → „Windows-Sicherheit“)", "Open Windows Security (button below or Start → “Windows Security”)")),
            ("M2,3 H14 V13 H2 Z M2,6 H14", L.T("„App- & Browsersteuerung“ wählen", "Choose “App & browser control”")),
            ("M8,1 L14,3.5 V8 C14,11.5 11.5,14 8,15 C4.5,14 2,11.5 2,8 V3.5 Z M5.4,8.1 L7.3,10 L10.8,6.4", L.T("„Einstellungen für intelligente App-Steuerung“ öffnen (fehlt der Eintrag, bietet Windows sie hier gerade nicht an)", "Open “Smart App Control settings” (if the entry is missing, Windows does not offer it here right now)")),
            ("M5,4.5 H11 A3.5,3.5 0 0 1 11,11.5 H5 A3.5,3.5 0 0 1 5,4.5 Z M11,6 A2,2 0 1 1 10.99,6", L.T("Zustand ansehen: Ein, Auswertung oder Aus. Ob du etwas änderst, entscheidest du.", "Look at the state: On, Evaluation or Off. Whether you change anything is up to you.")),
        };
        SecuritySteps.Children.Clear();
        for (var i = 0; i < steps.Length; i++)
        {
            var badge = new Grid { Width = 34, Height = 34, Margin = new Thickness(0, 0, 14, 0), VerticalAlignment = VerticalAlignment.Top };
            badge.Children.Add(new Border { CornerRadius = new CornerRadius(11), Background = (Brush)FindResource("Soft") });
            badge.Children.Add(new System.Windows.Shapes.Path { Data = Geometry.Parse(steps[i].Icon), Stroke = (Brush)FindResource("Accent"), StrokeThickness = 1.5, Width = 16, Height = 16, Stretch = Stretch.Uniform, StrokeLineJoin = PenLineJoin.Round, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center });
            badge.Children.Add(new Border { Width = 18, Height = 18, CornerRadius = new CornerRadius(9), Background = (Brush)FindResource("Accent"), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(0, 0, -6, -6),
                Child = new TextBlock { Text = (i + 1).ToString(), FontSize = 12, FontWeight = FontWeights.Bold, Foreground = (Brush)FindResource("AccentInk"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center } });
            var row = new DockPanel { Margin = new Thickness(0, 0, 0, 10), LastChildFill = true };
            AutomationProperties.SetName(row, $"{i + 1}. {steps[i].Text}");
            DockPanel.SetDock(badge, Dock.Left);
            row.Children.Add(badge);
            row.Children.Add(new TextBlock { Text = steps[i].Text, Style = (Style)FindResource("Body"), FontSize = 14, LineHeight = 20, Foreground = (Brush)FindResource("Ink"), VerticalAlignment = VerticalAlignment.Center });
            SecuritySteps.Children.Add(row);
        }
    }

    private void ShowNotice() { FillSecurityPage(); Show(NoticePage); NoticeInstallButton.Focus(); }
    private void OnShowGuide(object sender, RoutedEventArgs e) { FillSecurityPage(); Show(GuidePage); SecurityOpenButton.Focus(); }
    private void OnGuideBack(object sender, RoutedEventArgs e) => ShowNotice();

    /// <summary>The small dialog over the window. Esc or "Abbrechen" closes it; the window's own close stays off meanwhile.</summary>
    private void ShowConfirm()
    {
        FillSecurityPage();
        CloseButton.IsCancel = false; ConfirmCancelButton.IsCancel = true;
        ConfirmOverlay.Visibility = Visibility.Visible;
        if (!_reducedMotion)
        {
            ConfirmOverlay.Opacity = 0;
            ConfirmOverlay.BeginAnimation(OpacityProperty, new DoubleAnimation(1, TimeSpan.FromMilliseconds(180)));
        }
        ConfirmInstallButton.Focus();
    }
    private void HideConfirm()
    {
        ConfirmOverlay.Visibility = Visibility.Collapsed;
        ConfirmCancelButton.IsCancel = false; CloseButton.IsCancel = true;
    }
    private void OnConfirmCancel(object sender, RoutedEventArgs e) { HideConfirm(); NoticeInstallButton.Focus(); }
    private void OnConfirmInstall(object sender, RoutedEventArgs e)
    {
        _protectionConfirmed = true;
        HideConfirm();
        Go(SetupFlow.Button.Confirm);
    }

    private void OnSecurityOpen(object sender, RoutedEventArgs e)
    {
        _securityOpenFailed = WindowsProtection.OpenSmartAppControlSettings(_sac?.State) == null;
        SecurityFallback.Visibility = _securityOpenFailed ? Visibility.Visible : Visibility.Collapsed;
        SecurityStatus.Text = _securityOpenFailed ? "" : L.T("Nach einer Änderung: „Erneut prüfen“ tippen.", "After a change: tap “Check again”.");
    }

    private async void OnSecurityRecheck(object sender, RoutedEventArgs e)
    {
        SecurityRecheckButton.IsEnabled = false;
        SecurityStatus.Text = L.T("Wird geprüft …", "Checking …");
        await ReadProtectionAsync();
        SecurityRecheckButton.IsEnabled = true;
        SecurityStatus.Text = L.T($"Gerade geprüft ({DateTime.Now:t}).", $"Just checked ({DateTime.Now:t}).");
    }

    private void PreviewPage(string page)
    {
        _preview = true;
        switch (page)
        {
            // The question about the usage numbers as after a new installation (nothing is read from or written to a data
            // folder or the registry; the answers and the thanks only close the window, the Discord button opens nothing).
            case "consent":
            case "consent-details":
            case "consent-thanks":
                LightTiles(9, false);
                _startAfter = StartBox.IsChecked == true;
                _community = PreviewCommunity();
                ShowConsent();
                if (page == "consent-details") ShowPrivacy();
                if (page == "consent-thanks") AnswerConsent(granted: true);
                break;
            case "options": Show(OptionsPage); break;
            case "usage": RefreshUsageNote(); Show(UsagePage); break;
            case "rights":
            case "rights-own": UsageDevices.IsChecked = true; RightsOwn.IsChecked = page == "rights-own"; Show(RightsPage); break;
            // Screenshots of the note: shows the page as with Smart App Control on, without reading this PC's state.
            case "security": _sac = new SmartAppControlStatus(SmartAppControlState.On, "defender"); ShowNotice(); break;
            case "security-guide": _sac = new SmartAppControlStatus(SmartAppControlState.On, "defender"); FillSecurityPage(); Show(GuidePage); break;
            case "security-confirm": _sac = new SmartAppControlStatus(SmartAppControlState.On, "defender"); ShowNotice(); ShowConfirm(); break;
            case "welcome-security": _sac = new SmartAppControlStatus(SmartAppControlState.On, "defender"); RefreshChecks(); break;
            case "progress": ProgressTitle.Text = L.T("Wird installiert …", "Installing …"); LightTiles(0, false); BuildStages(true, false); ShowProgressNext(DeviceRightsChoice.Needed(Usage)); AdvanceStage("copying"); SetProgress(45, StageName("copying")); Show(ProgressPage); break;
            case "done": LightTiles(9, false); Show(DonePage); break;
            case "error": ErrorText.Text = L.T("Die Windows-Bestätigung wurde abgelehnt. Ohne Adminrechte kannst du EmberDeck „Nur für mich“ installieren.", "The Windows confirmation was declined. Without admin rights you can install EmberDeck “Just for me”."); UserInstallButton.Visibility = Visibility.Visible; Show(ErrorPage); break;
            case "cancelled": ShowCancelled(Engine.CancelledText(_existing != null)); break;
        }
    }

    /// <summary>The community numbers of a preview: --stats=offline (fallback, no request), --stats=loading (skeleton),
    /// --stats-url= a server on this PC only (ConsentStep.PreviewStatsUrl; anything else shows the fallback), else the
    /// counting service itself.</summary>
    private static Task<CommunitySnapshot?> PreviewCommunity()
    {
        var args = Environment.GetCommandLineArgs();
        var stats = args.FirstOrDefault(a => a.StartsWith("--stats=", StringComparison.Ordinal))?.Substring("--stats=".Length);
        if (stats == "offline") return Task.FromResult<CommunitySnapshot?>(null);
        if (stats == "loading") return new TaskCompletionSource<CommunitySnapshot?>().Task;
        var custom = args.FirstOrDefault(a => a.StartsWith("--stats-url=", StringComparison.Ordinal))?.Substring("--stats-url=".Length);
        var url = custom != null ? ConsentStep.PreviewStatsUrl(custom) : new Uri(CommunityStats.Url);
        return url == null ? Task.FromResult<CommunitySnapshot?>(null) : CommunityStats.FetchAsync(url, () => DateTime.UtcNow, CancellationToken.None);
    }

    /// <summary>The window never reaches out of its screen: on a low or strongly scaled one it is as large as the area
    /// beside the taskbar (WindowFit). Asked when it opens and after it was moved to another screen; a window that fits
    /// stays where it is.</summary>
    private void FitToScreen(bool start)
    {
        var handle = new WindowInteropHelper(this).Handle;
        if (handle == IntPtr.Zero || !GetWindowRect(handle, out var now)) return;
        var area = System.Windows.Forms.Screen.FromHandle(handle).WorkingArea;
        var current = new Int32Rect(now.Left, now.Top, now.Right - now.Left, now.Bottom - now.Top);
        var place = WindowFit.Place(new Int32Rect(area.X, area.Y, area.Width, area.Height), VisualTreeHelper.GetDpi(this).DpiScaleX, current);
        if (place == current || (!start && place.Width == current.Width && place.Height == current.Height)) return;
        SetWindowPos(handle, IntPtr.Zero, place.X, place.Y, place.Width, place.Height, 0x0004 | 0x0010 /* SWP_NOZORDER | SWP_NOACTIVATE */);
    }
    [StructLayout(LayoutKind.Sequential)] private struct NativeRect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hwnd, out NativeRect rect);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int width, int height, uint flags);

    /* Windows 11: rounded window corners like other modern windows. */
    private void RoundCorners()
    {
        try { var preference = 2; DwmSetWindowAttribute(new WindowInteropHelper(this).Handle, 33, ref preference, sizeof(int)); }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { /* older Windows: square corners */ }
    }
    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
}
