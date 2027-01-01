using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Setup;

namespace EmberDeck.Tests;

/// <summary>The setup's last page and the anonymous usage numbers: when the box is offered, where the decision goes (never
/// the real data folder for a test build) and under which name, that an existing decision is never changed, and the wording
/// in both languages. What the page does with its boxes: SetupLayoutTests.</summary>
public sealed class SetupConsentTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "EmberDeckConsentTest-" + Guid.NewGuid().ToString("N"));
    private static readonly DateTime Now = new(2026, 12, 18, 10, 0, 0, DateTimeKind.Utc);

    public void Dispose() { if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true); }

    private string Folder(string name)
    {
        var path = Path.Combine(_root, name);
        Directory.CreateDirectory(path);
        return path;
    }

    // ---- when the box is offered, and where the decision goes ----

    [Fact]
    public void A_data_folder_that_was_kept_is_recognised_by_what_EmberDeck_leaves_in_it()
    {
        Assert.False(ConsentStep.HasData(Path.Combine(_root, "missing")));
        Assert.False(ConsentStep.HasData(Folder("empty")));
        // Only the setup's own download or a log is no sign that EmberDeck was set up here.
        var other = Folder("other");
        File.WriteAllText(Path.Combine(other, "something.txt"), "");
        Assert.False(ConsentStep.HasData(other));
        foreach (var name in new[] { "profile.json", "profile.backup.json", UsageConsentFile.FileName, UsageConsentFile.IdFileName, UsageConsentFile.LegacyOffFileName })
        {
            var kept = Folder("kept-" + name);
            // Whatever is in it: a damaged decision is one the setup never replaces.
            File.WriteAllText(Path.Combine(kept, name), "damaged");
            Assert.True(ConsentStep.HasData(kept), name);
        }
    }

    [Fact]
    public void The_decision_says_that_the_box_was_ticked_in_advance()
    {
        var folder = Folder("ticked");
        Assert.True(ConsentStep.Write(folder, granted: true, Now, "0.37.0"));
        Assert.Equal(UsageConsentFile.ReadResult.Ok, UsageConsentFile.TryRead(ConsentStep.DecisionPath(folder), out var record));
        // Not "setup": up to 0.36.1 that name stood for a pressed "Ja, gerne unterstützen".
        Assert.Equal("setup-preselected", record.Source);
        Assert.Equal(2, record.Text);
        Assert.Equal("0.37.0", record.App);
        Assert.Equal(Now, record.At);
        Assert.True(UsageConsentFile.IsValidGrant(record));

        // Taking the tick out is the person's own act.
        folder = Folder("unticked");
        Assert.True(ConsentStep.Write(folder, granted: false, Now, "0.37.0"));
        UsageConsentFile.TryRead(ConsentStep.DecisionPath(folder), out record);
        Assert.Equal((UsageConsentRecord.Denied, "setup"), (record.Choice, record.Source));
    }

    [Theory]
    [InlineData(true, "settings")]
    [InlineData(false, "prompt")]
    [InlineData(false, "setup")]
    public void A_decision_that_exists_is_never_changed(bool granted, string source)
    {
        // For example answered in EmberDeck, started from its shortcut, while the setup's last page was still open.
        var folder = Folder("decided");
        UsageConsentFile.Write(ConsentStep.DecisionPath(folder), UsageConsentFile.Decision(granted, source, Now, "0.36.1"));
        var before = File.ReadAllText(ConsentStep.DecisionPath(folder));
        Assert.False(ConsentStep.Write(folder, granted: !granted, Now.AddMinutes(5), "0.37.0"));
        Assert.Equal(before, File.ReadAllText(ConsentStep.DecisionPath(folder)));

        var off = Folder("off");
        File.WriteAllText(Path.Combine(off, UsageConsentFile.LegacyOffFileName), "off");
        Assert.False(ConsentStep.Write(off, granted: true, Now, "0.37.0"));
        Assert.False(File.Exists(ConsentStep.DecisionPath(off)));
    }

    [Fact]
    public void A_test_build_decides_for_its_own_data_folder_only()
    {
        var temp = Folder("temp");
        var local = Folder("local");
        Assert.Equal(Path.Combine(temp, "EmberDeckTestData"), ConsentStep.DataDirectory(testBuild: true, temp, local));
        Assert.Equal(Path.Combine(local, "EmberDeck"), ConsentStep.DataDirectory(testBuild: false, temp, local));

        var real = ConsentStep.DataDirectory(false, temp, local);
        UsageConsentFile.Write(ConsentStep.DecisionPath(real), UsageConsentFile.Decision(true, "settings", Now));
        var realBefore = File.ReadAllText(ConsentStep.DecisionPath(real));
        var test = ConsentStep.DataDirectory(true, temp, local);
        Assert.True(ConsentStep.HasData(real));
        Assert.False(ConsentStep.HasData(test));
        Assert.True(ConsentStep.Write(test, granted: false, Now, "0.37.0"));
        Assert.True(ConsentStep.HasData(test));
        Assert.Equal(realBefore, File.ReadAllText(ConsentStep.DecisionPath(real)));
    }

    [Fact]
    public void The_test_data_folder_is_the_one_the_test_app_is_started_with()
    {
        var install = Folder("install");
        File.WriteAllText(Path.Combine(install, "EmberDeck.exe"), "");
        var start = Engine.AppStart(install, testBuild: true, "de", elevated: false)!;
        Assert.Contains($"\"--data-dir={ConsentStep.DataDirectory(true)}\"", start.Arguments, StringComparison.Ordinal);
        Assert.Equal(Path.Combine(Path.GetTempPath(), "EmberDeckTestData"), ConsentStep.DataDirectory(true));
        Assert.Equal(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EmberDeck"), ConsentStep.DataDirectory(false));
        Assert.Equal(AppPaths.DefaultRoot, ConsentStep.DataDirectory(false));
    }

    [Fact]
    public void A_decision_that_cannot_be_written_never_reaches_the_person_as_an_error()
    {
        var blocker = Path.Combine(Folder("blocked"), "file");
        File.WriteAllText(blocker, "");
        var logs = Folder("logs");
        using (var log = new SetupLog(logs))
        {
            Assert.False(ConsentStep.Write(Path.Combine(blocker, "EmberDeck"), granted: true, Now, "0.37.0", log));
            Assert.NotNull(log.FilePath);
        }
        // Only the step and the error type are logged, never the path.
        var line = File.ReadAllText(Directory.GetFiles(logs).Single());
        Assert.Contains(" usage-consent IOException 0x", line, StringComparison.Ordinal);
        Assert.DoesNotContain(_root, line, StringComparison.OrdinalIgnoreCase);
    }

    // ---- links ----

    [Fact]
    public void The_privacy_policy_link_follows_the_repository_and_the_language()
    {
        Assert.Equal("https://github.com/octo/demo/blob/main/docs/PRIVACY.de.md#anonyme-nutzungszahlen", ConsentStep.PrivacyUrl("https://github.com/octo/demo", english: false));
        Assert.Equal("https://github.com/octo/demo/blob/main/docs/PRIVACY.md#anonymous-usage-numbers", ConsentStep.PrivacyUrl("https://github.com/octo/demo", english: true));
        Assert.Null(ConsentStep.PrivacyUrl(null, true));
        Assert.Null(ConsentStep.PrivacyUrl("", true));
        Assert.Null(ConsentStep.PrivacyUrl("https://example.com/octo/demo", true));
        Assert.Null(ConsentStep.PrivacyUrl("https://github.com/octo/demo/", true));
        // The setup takes the repository from the app's project file at build time (one source, not named in code).
        var project = Repository.Read("src/EmberDeck.Setup/EmberDeck.Setup.csproj");
        Assert.Contains("XmlInputPath=\"$(MSBuildThisFileDirectory)..\\EmberDeck\\EmberDeck.csproj\" Query=\"/Project/PropertyGroup/RepositoryUrl/text()\"", project, StringComparison.Ordinal);
        Assert.Contains("<_Parameter1>RepositoryUrl</_Parameter1>", project, StringComparison.Ordinal);
    }

    // ---- the window ----

    private static string Window() => Repository.Read("src/EmberDeck.Setup/MainWindow.xaml.cs").Replace("\r\n", "\n");
    private static string Xaml() => Repository.Read("src/EmberDeck.Setup/MainWindow.xaml").Replace("\r\n", "\n");

    [Fact]
    public void Only_a_new_installation_ends_on_the_page_with_the_boxes()
    {
        var window = Window();
        Assert.Contains("if (_existing == null) ShowFinish(", window, StringComparison.Ordinal);
        // The automatic start only for an update or a repair.
        Assert.Contains("if (_existing != null && options.StartAfter) { await Task.Delay(_reducedMotion ? 400 : 1300); Launch(); }", window, StringComparison.Ordinal);
        // Decision and autostart are written in one place each: "Fertig".
        Assert.Single(Regex.Matches(window, @"ConsentStep\.Write\("));
        Assert.Single(Regex.Matches(window, @"_setAutostart\("));
        var finish = Body(window, "private void OnFinish(object sender, RoutedEventArgs e)");
        Assert.Contains("ConsentStep.Write(", finish, StringComparison.Ordinal);
        Assert.Contains("_setAutostart(", finish, StringComparison.Ordinal);
        Assert.DoesNotContain("UsageConsentFile.Write(", window, StringComparison.Ordinal);
        // The setup fetches nothing for this page any more.
        Assert.DoesNotContain("workers.dev", window, StringComparison.Ordinal);
        Assert.False(File.Exists(Path.Combine(Repository.Root, "src/EmberDeck.Setup/CommunityStats.cs")));
    }

    [Fact]
    public void A_silent_installation_decides_nothing()
    {
        // The engine alone (IT, the updater): autostart only when asked for by name, no usage decision at all.
        var script = Repository.Read("installer/EmberDeck.iss");
        Assert.Contains("Name: \"autostart\"; Description: \"{cm:Autostart}\"; Flags: unchecked", script, StringComparison.Ordinal);
        Assert.DoesNotContain("usage-consent", script, StringComparison.Ordinal);
        // The setup window never passes it on: it would be written for the account that gave the admin rights.
        Assert.DoesNotContain("autostart,", Repository.Read("src/EmberDeck.Setup/Engine.cs"), StringComparison.Ordinal);
    }

    [Fact]
    public void The_second_button_of_a_pair_is_a_real_button_with_a_visible_border()
    {
        var app = Repository.Read("src/EmberDeck.Setup/App.xaml").Replace("\r\n", "\n");
        string Color(string key) => Regex.Match(app, $"<SolidColorBrush x:Key=\"{key}\" Color=\"(#[0-9A-Fa-f]{{6}})\"/>").Groups[1].Value;
        var style = app[app.IndexOf("<Style x:Key=\"Secondary\"", StringComparison.Ordinal)..];
        style = style[..style.IndexOf("</Style>", StringComparison.Ordinal)];
        var primary = app[app.IndexOf("<Style x:Key=\"Primary\"", StringComparison.Ordinal)..];
        primary = primary[..primary.IndexOf("</Style>", StringComparison.Ordinal)];
        foreach (var setter in new[] { "<Setter Property=\"FontSize\" Value=\"16\"/>", "<Setter Property=\"FontWeight\" Value=\"Bold\"/>", "<Setter Property=\"MinHeight\" Value=\"54\"/>", "<Setter Property=\"MinWidth\" Value=\"200\"/>" })
        {
            Assert.Contains(setter, style, StringComparison.Ordinal);
            Assert.Contains(setter, primary, StringComparison.Ordinal);
        }
        Assert.Contains("<Setter Property=\"Background\" Value=\"{StaticResource Surface}\"/>", style, StringComparison.Ordinal);
        Assert.Contains("<Setter Property=\"Foreground\" Value=\"{StaticResource Ink}\"/>", style, StringComparison.Ordinal);
        Assert.Contains("<Setter Property=\"BorderBrush\" Value=\"{StaticResource SecondaryEdge}\"/>", style, StringComparison.Ordinal);
        Assert.DoesNotContain("Accent", style, StringComparison.Ordinal);
        // WCAG 1.4.11: the border at least 3:1 against the window, the text at least 4.5:1 on the fill.
        Assert.True(Contrast(Color("SecondaryEdge"), Color("Back")) >= 3.0, $"border {Contrast(Color("SecondaryEdge"), Color("Back")):0.00}:1");
        Assert.True(Contrast(Color("SecondaryEdgeHover"), Color("Back")) >= 3.0);
        Assert.True(Contrast(Color("Ink"), Color("Surface")) >= 4.5);
        Assert.True(Contrast(Color("Ink"), Color("SurfaceHover")) >= 4.5);
    }

    [Fact]
    public void The_tick_box_can_be_seen_ticked_and_empty()
    {
        var app = Repository.Read("src/EmberDeck.Setup/App.xaml").Replace("\r\n", "\n");
        string Color(string key) => Regex.Match(app, $"<SolidColorBrush x:Key=\"{key}\" Color=\"(#[0-9A-Fa-f]{{6}})\"/>").Groups[1].Value;
        // WCAG 1.4.11: the empty box's line and the ticked fill at least 3:1 against the list, the tick against its fill.
        Assert.True(Contrast(Color("SecondaryEdge"), Color("Surface")) >= 3.0, $"line {Contrast(Color("SecondaryEdge"), Color("Surface")):0.00}:1");
        Assert.True(Contrast(Color("Accent"), Color("Surface")) >= 3.0);
        Assert.True(Contrast(Color("AccentInk"), Color("Accent")) >= 4.5);
    }

    [Fact]
    public void The_privacy_policy_link_is_the_apps()
    {
        Assert.Equal(LauncherService.WebTarget("privacy-usage"), ConsentStep.PrivacyUrl("https://github.com/" + UpdateService.Repository, english: true));
        Assert.Equal(LauncherService.WebTarget("privacy-usage-de"), ConsentStep.PrivacyUrl("https://github.com/" + UpdateService.Repository, english: false));
    }

    private static double Contrast(string a, string b)
    {
        static double Luminance(string hex)
        {
            double Channel(int i)
            {
                var c = Convert.ToInt32(hex.Substring(i, 2), 16) / 255.0;
                return c <= 0.04045 ? c / 12.92 : Math.Pow((c + 0.055) / 1.055, 2.4);
            }
            return 0.2126 * Channel(1) + 0.7152 * Channel(3) + 0.0722 * Channel(5);
        }
        double x = Luminance(a), y = Luminance(b);
        return (Math.Max(x, y) + 0.05) / (Math.Min(x, y) + 0.05);
    }

    private static string Body(string source, string signature)
    {
        var start = source.IndexOf(signature, StringComparison.Ordinal);
        Assert.True(start >= 0, signature);
        var body = source[start..];
        return body[..body.IndexOf("\n    }", StringComparison.Ordinal)];
    }

    // ---- the wording (docs/usage-consent-text.md, version 2), German with its English counterpart ----

    public static TheoryData<string, string> Texts() => new()
    {
        { "EmberDeck ist installiert", "EmberDeck is installed" },
        { "So geht es weiter. Ändere, was du möchtest.", "This is what happens next. Change what you like." },
        { "Jetzt starten und einrichten", "Start and set up now" },
        { "Mit Windows starten", "Start with Windows" },
        { "Anonyme Nutzungszahlen senden", "Send anonymous usage numbers" },
        { "Nur Zufalls-ID und Version. In den Einstellungen abschaltbar.", "Only a random ID and the version. Switch off in Settings." },
        { "Details", "Details" },
        { "Fertig", "Done" },
        { "Datenschutz bei den Nutzungszahlen", "Privacy of the usage numbers" },
        { "Was gesendet wird", "What is sent" },
        { "Eine zufällige Installations-ID und die EmberDeck-Version. Die ID entsteht erst, wenn das Senden eingeschaltet ist, liegt in der Datei usage-id im EmberDeck-Datenordner und ist aus nichts abgeleitet – nicht aus Hardware, Windows-Konto oder Netzwerk.",
            "A random installation ID and the EmberDeck version. The ID is only created once sending is switched on, lives in the file usage-id in EmberDeck's data folder and is derived from nothing – not from hardware, your Windows account or the network." },
        { "Wiedererkennung", "Recognition" },
        { "Über die ID erkennt der Zähldienst dieselbe Installation wieder, damit sie nur einmal zählt. Gespeichert wird nicht die ID selbst, sondern nur ein Prüfwert (Hash) davon.",
            "The ID lets the counting service recognise the same installation so it is counted once. It does not store the ID itself, only a hash of it." },
        { "Wann", "When" },
        { "Etwa eine Minute nach dem Start, danach alle 30 Minuten, solange EmberDeck läuft.", "About a minute after start, then every 30 minutes while EmberDeck runs." },
        { "Wie lange", "How long" },
        { "Gespeichert werden der Hash, die Version und der Zeitpunkt der letzten Meldung. 31 Tage nach der letzten Meldung wird der Eintrag automatisch gelöscht.",
            "The hash, the version and the time of the last message are stored. The entry is deleted automatically 31 days after the last message." },
        { "Der Zähldienst läuft bei Cloudflare. Wie bei jeder Internetverbindung wird dabei deine IP-Adresse übertragen; Cloudflare verarbeitet sie zur Zustellung und zum Schutz vor Missbrauch (siehe Datenschutzerklärung von Cloudflare). EmberDeck speichert sie nicht, und alle Protokolle im Cloudflare-Konto des Projekts sind abgeschaltet.",
            "The counting service runs on Cloudflare. As with any connection, your IP address is transmitted; Cloudflare processes it to deliver the message and to protect against abuse (see Cloudflare's privacy policy). EmberDeck does not store it, and all logging in the project's Cloudflare account is switched off." },
        { "Widerruf", "Withdrawing" },
        { "Jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen. EmberDeck sendet dann sofort nichts mehr, löscht die ID auf deinem PC und bittet den Zähldienst, deinen Eintrag zu löschen. Schaltest du es später wieder ein, entsteht eine neue ID.",
            "Any time under Settings → Help & info → Usage numbers. EmberDeck then stops sending at once, deletes the ID on your PC and asks the counting service to delete your entry. If you switch it on again later, a new ID is created." },
        { "Vollständige Datenschutzerklärung", "Full privacy policy" },
    };

    [Theory]
    [MemberData(nameof(Texts))]
    public void Every_text_is_there_in_both_languages_and_in_the_record(string german, string english)
    {
        var sources = Window();
        var pair = new Regex("\"" + Regex.Escape(german) + "\",\\s*\"" + Regex.Escape(english) + "\"");
        Assert.True(pair.IsMatch(sources), $"missing: L.T(\"{german}\", \"{english}\")");
        // The record of what people saw names the same words, under the current version.
        var record = Repository.Read("docs/usage-consent-text.md");
        var current = record[record.IndexOf("## Text version 2", StringComparison.Ordinal)..record.IndexOf("## Text version 1", StringComparison.Ordinal)];
        Assert.Contains(german, current, StringComparison.Ordinal);
        Assert.Contains(english, current, StringComparison.Ordinal);
    }

    [Fact]
    public void The_cloudflare_row_and_the_old_ip_wording()
    {
        var window = Window();
        Assert.Contains("(\"Cloudflare\",\n                L.T(\"Der Zähldienst läuft bei Cloudflare.", window, StringComparison.Ordinal);
        // The absolute claim of the first draft is gone (the legal check: Cloudflare processes the IP).
        Assert.DoesNotContain("Keine Speicherung deiner IP-Adresse", window, StringComparison.Ordinal);
        Assert.DoesNotContain("Your IP address is not stored", window, StringComparison.Ordinal);
    }
}
