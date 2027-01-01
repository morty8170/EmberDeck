using System.Collections.Concurrent;
using System.Globalization;
using System.Reflection;
using System.Runtime.ExceptionServices;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Documents;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using EmberDeck.Services;
using EmberDeck.Setup;

namespace EmberDeck.Tests;

using MainWindow = EmberDeck.Setup.MainWindow; // not the app's

/// <summary>
/// Measures every page of the setup window (src/EmberDeck.Setup) in both languages and in every combination of its
/// options: nothing may be cut off, stand on top of the buttons or fall out of the window, no word is broken inside,
/// choices of equal weight are equally large, and a page has one main action. The real window class is laid out without
/// ever being shown; the engine is never started and nothing is written.
/// Set EMBERDECK_SETUP_PICTURES to a folder to get a picture of every page as well.
/// </summary>
[Collection("Desktop windows")]
public sealed class SetupLayoutTests(SetupLayoutTests.WpfThread wpf) : IClassFixture<SetupLayoutTests.WpfThread>
{
    private const double Touch = 44;
    /// <summary>The only pages that may scroll in the normal window: long texts, and every possible note at once.</summary>
    private static readonly string[] LongPages = { "guide", "finish-details", "finish-notes", "welcome-notes" };
    /// <summary>The pages that stay in sight as a whole even on an 800 × 480 panel with a taskbar.</summary>
    private static readonly string[] LowPages = { "welcome", "options", "usage", "notice", "confirm", "progress-update", "done", "error", "finish-panel", "finish-devices", "finish-both", "finish-kept", "finish-account" };
    private const string LongPath = @"C:\Program Files\A rather long company folder name\Another long folder for tools and dashboards\Yet another folder below it\EmberDeck";

    /// <summary>The normal window at 100, 125 and 150 %, and what is left of it on low, strongly scaled or narrow screens:
    /// 1920 × 1080 at 200 %, 800 × 480 with a taskbar, 1280 × 800 at 200 %, 480 × 800 standing upright.</summary>
    private static readonly (Size Size, double Scale)[] Screens =
    {
        (new(780, 540), 1), (new(780, 540), 1.25), (new(780, 540), 1.5), (new(780, 492), 2), (new(780, 432), 1), (new(640, 352), 2), (new(480, 540), 1),
    };
    /// <summary>Tiles and buttons of equal weight: equally wide and high wherever they stand together.</summary>
    private static readonly string[][] EqualRank =
    {
        new[] { "LangDe", "LangEn" }, new[] { "AllUsers", "CurrentUser" }, new[] { "UsagePanel", "UsageDevices", "UsageBoth" }, new[] { "RightsAll", "RightsView", "RightsOwn" },
        new[] { "UsagePanelArt", "UsageDevicesArt", "UsageBothArt" },
        new[] { "ConfirmCancelButton", "ConfirmInstallButton" }, new[] { "UserInstallButton", "RetryButton" },
    };

    [Fact]
    public void No_page_hides_or_cuts_off_anything()
    {
        var problems = new List<string>();
        var pages = 0;
        wpf.Run(app =>
        {
            // Windows 10 has no Segoe UI Variable: the same pages with the font it falls back to, in each size once.
            foreach (var windows10 in new[] { false, true })
            {
                app.Resources = SetupResources(windows10);
                foreach (var english in new[] { false, true })
                    foreach (var (name, prepare) in Pages())
                        foreach (var (size, scale) in windows10 ? Screens.GroupBy(s => s.Size).Select(s => s.First()) : Screens)
                        {
                            pages++;
                            var page = $"{name}-{(english ? "en" : "de")}-{size.Width:0}x{size.Height:0}{(scale == 1 ? "" : $"-{scale * 100:0}")}{(windows10 ? "-win10" : "")}";
                            problems.AddRange(Check(Open(english, prepare, size, scale), size, name).Select(p => page + ": " + p));
                            Picture(page, size, scale);
                        }
            }
        });
        if (Environment.GetEnvironmentVariable("EMBERDECK_SETUP_PICTURES") is { Length: > 0 } folder) File.WriteAllLines(Path.Combine(folder, "problems.txt"), problems);
        Assert.True(problems.Count == 0, $"{problems.Count} problems on {pages} pages:\n" + string.Join("\n", problems.Distinct().Take(80)));
    }

    [Fact]
    public void The_rights_page_shows_the_switches_for_the_own_choice_and_hands_over_what_they_say()
    {
        wpf.Run(app =>
        {
            app.Resources = SetupResources(windows10: false);
            var w = new MainWindow();
            Set(w, "_reducedMotion", true);
            string HandedOver() => (string)typeof(MainWindow).GetProperty("DeviceRightsTokens", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(w)!;
            void Shows(bool switches)
            {
                Assert.Equal(switches ? Visibility.Visible : Visibility.Collapsed, w.RightsList.Visibility);
                Assert.Equal(switches ? Visibility.Collapsed : Visibility.Visible, w.RightsAbout.Visibility);
            }
            // A second screen alone hands nothing over; with a phone or tablet everything is preselected.
            w.UsagePanel.IsChecked = true;
            Assert.Equal("", HandedOver());
            w.UsageDevices.IsChecked = true;
            Assert.True(w.RightsAll.IsChecked);
            Assert.Equal("control,launch,haScripts,pcActions,pcControl,discord,approvals,files,data", HandedOver());
            Shows(switches: false);

            w.RightsView.IsChecked = true;
            Assert.Equal("view,data", HandedOver());
            Shows(switches: false);

            // The switches start from there; none of them is locked.
            w.RightsOwn.IsChecked = true;
            Shows(switches: true);
            var rows = Rights(w);
            Assert.Equal(new[] { false, false, false, false, false, false, false, false, true }, rows.Select(r => r.IsChecked == true));
            Assert.All(rows, r => Assert.True(r.IsEnabled));
            rows[3].IsChecked = true;
            Assert.True(rows[0].IsChecked);
            Assert.Equal("control,pcActions,data", HandedOver());
            rows[0].IsChecked = false;
            Assert.False(rows[3].IsChecked);
            Assert.Equal("view,data", HandedOver());

            // Everything switched on by hand keeps the switches open; the simple answer closes them again.
            foreach (var row in rows) row.IsChecked = true;
            Assert.True(w.RightsOwn.IsChecked);
            Shows(switches: true);
            Assert.Equal("control,launch,haScripts,pcActions,pcControl,discord,approvals,files,data", HandedOver());
            w.RightsAll.IsChecked = true;
            Shows(switches: false);
            Assert.False(w.RightsOwn.IsChecked);
        });
    }

    // ---- the last page of a new installation: what its boxes do ----

    /// <summary>What "Fertig" did, in its order. Nothing of it reaches this PC's registry or starts a program: both ways out
    /// of the window are replaced, the decision goes into a folder of its own.</summary>
    private sealed class Outcome : IDisposable
    {
        public Outcome(FinishPlan plan)
        {
            Window = new MainWindow();
            Set(Window, "_reducedMotion", true);
            Set(Window, "_setAutostart", new Action<string, bool>((directory, on) => Steps.Add($"autostart {(on ? "on" : "off")} in {directory}, decision {Choice}")));
            Set(Window, "_startApp", new Action(() => Steps.Add("start, decision " + Choice)));
            Set(Window, "_installedDirectory", @"C:\Program Files\EmberDeck");
            Window.Closed += (_, _) => Closed = true;
            Finish(Window, plan, dataDirectory: Data);
        }
        public string Data { get; } = Path.Combine(Path.GetTempPath(), "EmberDeckFinishTest-" + Guid.NewGuid().ToString("N"));
        public MainWindow Window { get; }
        public List<string> Steps { get; } = new();
        public bool Closed { get; private set; }
        public UsageConsentRecord? Decision => UsageConsentFile.TryRead(ConsentStep.DecisionPath(Data), out var record) == UsageConsentFile.ReadResult.Ok ? record : null;
        private string Choice => Decision?.Choice ?? "none";
        /// <summary>The first moment, in which a press does not count, is over.</summary>
        public Outcome Ready() { Set(Window, "_finishFrom", DateTime.MinValue); return this; }
        public void Press() => Window.FinishButton.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        public void Dispose() { if (!Closed) Window.Close(); if (Directory.Exists(Data)) Directory.Delete(Data, recursive: true); }
    }

    [Fact]
    public void Fertig_does_exactly_what_the_boxes_show()
    {
        wpf.Run(app =>
        {
            app.Resources = SetupResources(windows10: false);
            foreach (var start in new[] { true, false })
                foreach (var autostart in new[] { true, false })
                    foreach (var usage in new[] { true, false })
                    {
                        using var page = new Outcome(NewPlan);
                        // All three are ticked in advance.
                        Assert.Equal((true, true, true), (page.Window.StartNow.IsChecked, page.Window.AutostartNow.IsChecked, page.Window.UsageNow.IsChecked));
                        (page.Window.StartNow.IsChecked, page.Window.AutostartNow.IsChecked, page.Window.UsageNow.IsChecked) = (start, autostart, usage);
                        // Nothing happens while the page is open.
                        Assert.Empty(page.Steps);
                        Assert.False(Directory.Exists(page.Data));
                        page.Ready().Press();
                        var choice = usage ? "granted" : "denied";
                        Assert.Equal(choice, page.Decision!.Choice);
                        Assert.Equal(usage ? "setup-preselected" : "setup", page.Decision.Source);
                        // The decision and the autostart stand before EmberDeck starts, which reads both.
                        Assert.Equal(new[] { $"autostart {(autostart ? "on" : "off")} in C:\\Program Files\\EmberDeck, decision {choice}" }.Concat(start ? new[] { "start, decision " + choice } : Array.Empty<string>()), page.Steps);
                        Assert.True(page.Closed);
                    }
        });
    }

    [Fact]
    public void Closing_the_last_page_decides_nothing()
    {
        wpf.Run(app =>
        {
            app.Resources = SetupResources(windows10: false);
            using var page = new Outcome(NewPlan);
            page.Ready().Window.Close();
            Assert.True(page.Closed);
            Assert.Empty(page.Steps);
            Assert.False(Directory.Exists(page.Data));
            // A press that arrives after it changes nothing either.
            page.Press();
            Assert.Empty(page.Steps);
            Assert.False(Directory.Exists(page.Data));
        });
    }

    [Fact]
    public void A_press_in_the_first_moment_confirms_nothing_unseen_and_a_second_one_nothing_twice()
    {
        wpf.Run(app =>
        {
            app.Resources = SetupResources(windows10: false);
            using var page = new Outcome(NewPlan);
            page.Press();
            Assert.Empty(page.Steps);
            Assert.False(page.Closed);
            page.Ready().Press();
            page.Press();
            Assert.Equal(2, page.Steps.Count);
        });
    }

    [Fact]
    public void A_box_out_of_sight_is_shown_before_it_is_confirmed()
    {
        wpf.Run(app =>
        {
            app.Resources = SetupResources(windows10: false);
            using var page = new Outcome(NewPlan);
            var w = page.Ready().Window;
            // Two notes in a low window: the box about the usage numbers is below the edge.
            w.FinishNote.Text = Notes; w.FinishNote.Visibility = Visibility.Visible;
            var root = (FrameworkElement)w.Content;
            Layout(root, new Size(640, 352));
            Assert.True(Seen(w.UsageNow, root) is var before && (before.IsEmpty || before.Height < w.UsageNow.ActualHeight - 1));
            page.Press();
            Assert.Empty(page.Steps);
            Assert.False(page.Closed);
            root.UpdateLayout();
            Assert.True(Seen(w.UsageNow, root).Height >= w.UsageNow.ActualHeight - 1);
            page.Press();
            Assert.True(page.Closed);
            Assert.Equal("granted", page.Decision!.Choice);
        });
    }

    [Fact]
    public void Over_kept_data_the_last_page_changes_no_decision_and_switches_no_autostart_on()
    {
        wpf.Run(app =>
        {
            app.Resources = SetupResources(windows10: false);
            foreach (var kept in new[] { "granted", "denied", "damaged" })
            {
                using var page = new Outcome(FinishPlan.For(keptData: true, ownAccount: true, autostartNow: false));
                Directory.CreateDirectory(page.Data);
                var path = ConsentStep.DecisionPath(page.Data);
                if (kept == "damaged") File.WriteAllText(path, "choice=maybe"); else UsageConsentFile.Write(path, UsageConsentFile.Decision(kept == "granted", "settings", DateTime.UtcNow, "0.36.1"));
                var before = File.ReadAllText(path);
                Assert.Equal(Visibility.Collapsed, page.Window.UsageRow.Visibility);
                Assert.False(page.Window.AutostartNow.IsChecked);
                page.Ready().Press();
                Assert.Equal(before, File.ReadAllText(path));
                Assert.StartsWith("autostart off", page.Steps[0], StringComparison.Ordinal);
            }
        });
    }

    [Fact]
    public void Under_another_account_the_last_page_only_starts()
    {
        wpf.Run(app =>
        {
            app.Resources = SetupResources(windows10: false);
            using var page = new Outcome(FinishPlan.For(keptData: false, ownAccount: false, autostartNow: false));
            Assert.Equal((Visibility.Collapsed, Visibility.Collapsed), (page.Window.AutostartNow.Visibility, page.Window.UsageRow.Visibility));
            page.Ready().Press();
            Assert.Equal(new[] { "start, decision none" }, page.Steps);
        });
    }

    [Fact]
    public void The_last_page_is_in_order_for_the_keyboard_and_a_screen_reader()
    {
        wpf.Run(app =>
        {
            app.Resources = SetupResources(windows10: false);
            var w = new MainWindow();
            Set(w, "_reducedMotion", true);
            Finish(w, NewPlan);
            Layout((FrameworkElement)w.Content, new Size(780, 540));
            // In reading order, each one reached with Tab; Enter is "Fertig".
            var controls = Visible(w.FinishPage).OfType<ButtonBase>().ToList();
            Assert.Equal(new[] { "StartNow", "AutostartNow", "UsageNow", "DetailsButton", "FinishButton" }, controls.Select(c => c.Name));
            Assert.All(controls, c => Assert.True(c.Focusable && c.IsTabStop && c.TabIndex == int.MaxValue, c.Name));
            Assert.True(w.FinishButton.IsDefault);
            foreach (var box in new[] { w.StartNow, w.AutostartNow, w.UsageNow })
            {
                var toggle = (System.Windows.Automation.Provider.IToggleProvider)UIElementAutomationPeer.CreatePeerForElement(box).GetPattern(PatternInterface.Toggle);
                Assert.Equal(System.Windows.Automation.ToggleState.On, toggle.ToggleState);
                toggle.Toggle();
                Assert.False(box.IsChecked);
            }
            // While the details are open, Enter must not confirm the page behind them.
            Call(w, "ShowPrivacy");
            Assert.False(w.FinishButton.IsDefault);
            Assert.Equal((false, true), (w.CloseButton.IsCancel, w.PrivacyBackButton.IsCancel));
            Call(w, "HidePrivacy");
            Assert.True(w.FinishButton.IsDefault);
            Assert.Equal((true, false), (w.CloseButton.IsCancel, w.PrivacyBackButton.IsCancel));
            // "Details" alone would not say what about.
            Assert.Equal(L.T("Details zu den Nutzungszahlen", "Details about the usage numbers"), UIElementAutomationPeer.CreatePeerForElement(w.DetailsButton).GetName());
        });
    }

    [Theory]
    [InlineData(1920, 1040, 1.0, 780, 540)]
    [InlineData(1920, 1032, 1.25, 975, 675)]
    [InlineData(1920, 1008, 1.75, 1365, 945)]
    [InlineData(1920, 984, 2.0, 1560, 984)] // 1080p at 200 %: 492 units are left beside the taskbar
    [InlineData(800, 432, 1.0, 780, 432)]
    [InlineData(1024, 552, 1.0, 780, 540)]
    [InlineData(1024, 528, 1.5, 1024, 528)]
    [InlineData(480, 800, 1.0, 480, 540)]
    public void The_window_stays_on_its_screen(int width, int height, double scale, int expectedWidth, int expectedHeight)
    {
        // A second screen left of the main one, and a window that reaches out of it on the lower right.
        var area = new Int32Rect(-width, 100, width, height);
        var place = WindowFit.Place(area, scale, new Int32Rect(-200, height - 50, (int)(780 * scale), (int)(540 * scale)));
        Assert.Equal((expectedWidth, expectedHeight), (place.Width, place.Height));
        Assert.InRange(place.X, area.X, area.X + area.Width - place.Width);
        Assert.InRange(place.Y, area.Y, area.Y + area.Height - place.Height);
        // One that fits is left alone.
        Assert.Equal(place, WindowFit.Place(area, scale, place));
    }

    // ---- the pages ----

    /// <summary>Every page in every state that changes its height.</summary>
    private static IEnumerable<(string Name, Action<MainWindow> Prepare)> Pages()
    {
        yield return ("welcome", w => Page(w, w.WelcomePage));
        yield return ("welcome-notes", w =>
        {
            Protection(w, SmartAppControlState.On); Driver(w, true);
            w.FolderBox.Text = @"D:\" + LongPath[3..]; Call(w, "RefreshChecks"); Page(w, w.WelcomePage);
        });
        // With and without the driver, so the list is the same on every PC that runs this; in a folder that is not allowed
        // for all users the update is not possible, and the list names no driver that would come with it.
        foreach (var version in new[] { "0.0.0-alpha", "0.0.0", "9.9.9" })
            foreach (var driver in new[] { true, false })
                foreach (var outside in new[] { true, false })
                    yield return ($"welcome-installed-{version}{(driver ? "-driver" : "")}{(outside ? "-outside" : "")}", w =>
                    {
                        Driver(w, driver);
                        Existing(w, version, outside ? @"D:\Tools\EmberDeck" : @"C:\Program Files\EmberDeck");
                        Page(w, w.WelcomePage);
                        Assert.Equal(!outside, w.InstallButton.IsEnabled);
                        Assert.Equal(driver && !outside, w.Checks.Children.OfType<DockPanel>().SelectMany(row => row.Children.OfType<TextBlock>()).Any(text => text.Text.Contains("PawnIO", StringComparison.Ordinal)));
                    });

        // A drive with too little space: said in the list and beside the grey button of the options.
        yield return ("welcome-full", w => { Full(w); Page(w, w.WelcomePage); Assert.False(w.InstallButton.IsEnabled); });
        yield return ("options-full", w =>
        {
            Driver(w, true); Full(w); Page(w, w.OptionsPage);
            Assert.False(w.InstallButton2.IsEnabled);
            Assert.Equal(Visibility.Visible, w.PlaceNote.Visibility);
            Assert.StartsWith(L.T("Zu wenig Platz: ", "Not enough space: "), w.PlaceNote.Text);
        });
        // A Windows EmberDeck does not run on, without the part its interface needs.
        yield return ("welcome-old-windows", w =>
        {
            Page(w, w.WelcomePage);
            w.Checks.Children.Clear();
            Engine.WindowsSupported(10, 18363, is64Bit: false, arm64: false, out var windows, out var reason);
            Call(w, "AddCheck", false, windows + ": " + reason, null!, null!);
            Call(w, "AddCheck", false, L.T("Microsoft WebView2 fehlt (wird für die Oberfläche gebraucht)", "Microsoft WebView2 is missing (needed for the interface)"), L.T("Jetzt installieren", "Install now"), new RoutedEventHandler((_, _) => { }));
        });

        foreach (var installed in new[] { false, true })
            foreach (var allUsers in new[] { true, false })
                foreach (var driver in new[] { true, false })
                    foreach (var longPath in new[] { false, true })
                        yield return ($"options{(installed ? "-installed" : "")}{(allUsers ? "-all" : "-me")}{(driver ? "-driver" : "")}{(longPath ? "-longpath" : "")}", w =>
                        {
                            Driver(w, driver);
                            if (installed) Existing(w, "0.0.0-alpha", longPath ? LongPath : @"C:\Program Files\EmberDeck", allUsers);
                            else Scope(w, allUsers);
                            if (longPath) w.FolderBox.Text = LongPath;
                            Call(w, "RefreshChecks");
                            Page(w, w.OptionsPage);
                        });

        foreach (var installed in new[] { false, true })
            foreach (var driver in new[] { true, false })
                yield return ($"options-outside{(installed ? "-installed" : "")}{(driver ? "-driver" : "")}", w =>
                {
                    Driver(w, driver);
                    if (installed) Existing(w, "0.0.0-alpha", @"D:\Tools\EmberDeck", allUsers: true); else Scope(w, true);
                    w.FolderBox.Text = @"D:\Tools\EmberDeck";
                    Call(w, "RefreshChecks");
                    Page(w, w.OptionsPage);
                    // The grey button says why on the same page, and only then.
                    Assert.False(w.InstallButton2.IsEnabled);
                    Assert.Equal(Visibility.Visible, w.PlaceNote.Visibility);
                    Assert.Contains(L.T("„Programme“", "“Program Files”"), w.PlaceNote.Text);
                });
        yield return ("options-outside-me", w =>
        {
            Scope(w, false);
            w.FolderBox.Text = @"D:\Tools\EmberDeck";
            Call(w, "RefreshChecks");
            Page(w, w.OptionsPage);
            Assert.Equal(Visibility.Collapsed, w.PlaceNote.Visibility); // allowed just for me
        });

        foreach (var allUsers in new[] { true, false })
            foreach (var usage in new[] { "panel", "devices", "both" })
                yield return ($"usage-{usage}{(allUsers ? "-all" : "-me")}", w =>
                {
                    Scope(w, allUsers);
                    (usage == "panel" ? w.UsagePanel : usage == "devices" ? w.UsageDevices : w.UsageBoth).IsChecked = true;
                    Call(w, "RefreshUsageNote"); Page(w, w.UsagePage);
                    // The rights follow only with a phone or tablet: the main button says so.
                    Assert.Equal(usage == "panel" ? L.T("Installieren", "Install") : L.T("Weiter", "Next"), w.UsageInstallButton.Content);
                });

        yield return ("rights", w => Page(w, w.RightsPage));
        yield return ("rights-view", w => { w.RightsView.IsChecked = true; Page(w, w.RightsPage); });
        yield return ("rights-own", w => { w.RightsOwn.IsChecked = true; Rights(w)[3].IsChecked = Rights(w)[6].IsChecked = false; Page(w, w.RightsPage); });

        foreach (var state in new[] { SmartAppControlState.On, SmartAppControlState.Evaluation })
        {
            yield return ("notice-" + state, w => { Protection(w, state); Page(w, w.NoticePage); });
            yield return ("guide-" + state, w => { Protection(w, state); Set(w, "_securityOpenFailed", true); Call(w, "FillSecurityPage"); Page(w, w.GuidePage); });
        }
        yield return ("confirm", w => { Protection(w, SmartAppControlState.On); Page(w, w.NoticePage); w.ConfirmOverlay.Visibility = Visibility.Visible; });

        // As the engine reports them (Engine.InstallAsync): the driver before it starts, the files with a number, the rest after it.
        yield return ("progress", w => Progress(w, update: false, ("copying", 45)));
        yield return ("progress-driver", w => Progress(w, update: false, ("driver-download", -1)));
        yield return ("progress-last", w => Progress(w, update: false, ("copying", 100), ("driver", -1), ("service", -1), ("finishing", -1)));
        yield return ("progress-update", w => Progress(w, update: true, ("closing", -1)));

        yield return ("done", w => { Existing(w, "0.0.0-alpha", @"C:\Program Files\EmberDeck"); Page(w, w.DonePage); });
        yield return ("done-notes", w => { w.DoneText.Text += " " + Notes; Page(w, w.DonePage); });
        yield return ("error-declined", w =>
        {
            w.ErrorText.Text = L.T("Die Windows-Bestätigung wurde abgelehnt. Ohne Adminrechte kannst du EmberDeck „Nur für mich“ installieren.", "The Windows confirmation was declined. Without admin rights you can install EmberDeck “Just for me”.");
            w.UserInstallButton.Visibility = Visibility.Visible; Page(w, w.ErrorPage);
        });
        yield return ("error-long", w => { w.ErrorText.Text = Notes + " " + Notes; Page(w, w.ErrorPage); });
        // The engine's own words for a failed installation (Inno's code 3), with a log to open.
        yield return ("error-engine", w => { w.ErrorText.Text = (string)typeof(Engine).GetMethod("ErrorText", BindingFlags.Static | BindingFlags.NonPublic)!.Invoke(null, new object[] { 3, "", Environment.ProcessPath! })!; Page(w, w.ErrorPage); });
        foreach (var update in new[] { false, true })
            yield return (update ? "cancelled-update" : "cancelled", w => { if (update) Existing(w, "0.0.0-alpha", @"C:\Program Files\EmberDeck"); Call(w, "ShowCancelled", Engine.CancelledText(update)); });

        // The last page of a new installation: for each use, with every box empty, over kept data, under another account,
        // with every note, with the details open.
        foreach (var usage in new[] { "panel", "devices", "both" })
            yield return ("finish-" + usage, w => Finish(w, NewPlan, usage));
        yield return ("finish-empty", w => { Finish(w, NewPlan); w.StartNow.IsChecked = w.AutostartNow.IsChecked = w.UsageNow.IsChecked = false; });
        yield return ("finish-kept", w => Finish(w, FinishPlan.For(keptData: true, ownAccount: true, autostartNow: false)));
        yield return ("finish-account", w => Finish(w, FinishPlan.For(keptData: false, ownAccount: false, autostartNow: false)));
        yield return ("finish-notes", w => { w.FinishNote.Text = Notes; w.FinishNote.Visibility = Visibility.Visible; Finish(w, NewPlan); });
        yield return ("finish-details", w => { Finish(w, NewPlan); w.PrivacyPolicy.Visibility = w.PrivacyOverlay.Visibility = Visibility.Visible; });
    }

    private static string Notes => L.T("Hinweis: Der EmberDeck-Dienst konnte nicht gestartet werden (Fehler 1053). CPU-Temperatur und FPS über den Dienst fehlen; alles andere funktioniert. Hinweis: Die Firewall-Regel für Handy und Tablet konnte nicht angelegt werden.",
        "Note: The EmberDeck service could not be started (error 1053). CPU temperature and FPS through the service are missing; everything else works. Note: The firewall rule for phones and tablets could not be added.");

    private static FinishPlan NewPlan => FinishPlan.For(keptData: false, ownAccount: true, autostartNow: false);
    private static void Finish(MainWindow w, FinishPlan plan, string usage = "devices", string dataDirectory = "")
    {
        (usage == "panel" ? w.UsagePanel : usage == "devices" ? w.UsageDevices : w.UsageBoth).IsChecked = true;
        Call(w, "ShowFinish", plan, dataDirectory);
    }

    /// <summary>The progress page after these reports of the engine (−1: a step without a number).</summary>
    private static void Progress(MainWindow w, bool update, params (string Stage, int Percent)[] reports)
    {
        Driver(w, true); Call(w, "RefreshChecks");
        w.ProgressTitle.Text = update ? L.T("Wird aktualisiert …", "Updating …") : L.T("Wird installiert …", "Installing …");
        Call(w, "SetProgress", 0, "");
        Call(w, "BuildStages", true, update);
        Call(w, "ShowProgressNext", !update);
        Call(w, "LightTiles", 0, false);
        foreach (var (stage, percent) in reports) { Call(w, "AdvanceStage", stage); Call(w, "SetProgress", percent, Call(w, "StageName", stage)!); }
        Page(w, w.ProgressPage);
    }
    /// <summary>Nearly as much space as there is on the drive, and Setup needs a fifth more than that.</summary>
    private static void Full(MainWindow w)
    {
        Payload(w).InstalledBytes = Math.Max(1L << 30, Engine.FreeBytes(w.FolderBox.Text));
        Call(w, "RefreshChecks");
    }
    private static PayloadInfo Payload(MainWindow w) => (PayloadInfo)typeof(MainWindow).GetField("_payload", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(w)!;

    private static void Page(MainWindow w, FrameworkElement page) => Call(w, "Show", page);
    private static void Scope(MainWindow w, bool allUsers) => (allUsers ? w.AllUsers : w.CurrentUser).IsChecked = true;
    private static void Driver(MainWindow w, bool missing) => Set(w, "_pawnIoMissing", missing);
    private static CheckBox[] Rights(MainWindow w) => w.RightsList.Children.OfType<CheckBox>().ToArray();
    private static void Protection(MainWindow w, SmartAppControlState state) { Set(w, "_sac", new SmartAppControlStatus(state, "defender")); Call(w, "FillSecurityPage"); }
    private static void Existing(MainWindow w, string version, string location, bool allUsers = true)
    {
        Set(w, "_existing", new ExistingInstall { Version = version, Location = location, AllUsers = allUsers });
        w.AllUsers.IsChecked = w.CurrentUser.IsChecked = false;
        Call(w, "PrepareWelcome");
    }

    private static object? Call(MainWindow w, string method, params object[] arguments)
    {
        var found = typeof(MainWindow).GetMethod(method, BindingFlags.Instance | BindingFlags.Static | BindingFlags.NonPublic);
        Assert.True(found != null, method + " is gone");
        return found!.Invoke(w, arguments);
    }
    private static void Set(MainWindow w, string field, object value)
    {
        var found = typeof(MainWindow).GetField(field, BindingFlags.Instance | BindingFlags.NonPublic);
        Assert.True(found != null, field + " is gone");
        found!.SetValue(w, value);
    }

    // ---- measuring ----

    private static FrameworkElement? _root;

    /// <summary>A new window in this state, as the finished setup has it (with its engine); only its content is laid out (a
    /// window that is never shown does no layout), rounded to the pixels of a screen with this scale.</summary>
    private static FrameworkElement Open(bool english, Action<MainWindow> prepare, Size size, double scale)
    {
        L.English = english;
        var window = new MainWindow();
        Set(window, "_reducedMotion", true);
        Payload(window).Present = true;
        Call(window, "RefreshChecks");
        Call(window, "LightTiles", 9, false);
        prepare(window);
        _root = (FrameworkElement)window.Content;
        VisualTreeHelper.SetRootDpi(_root, new DpiScale(scale, scale));
        window.Width = size.Width; window.Height = size.Height;
        Layout(_root, size);
        return _root;
    }

    private static void Layout(FrameworkElement root, Size size)
    {
        root.Measure(size);
        root.Arrange(new Rect(size));
        root.UpdateLayout();
    }

    private static IEnumerable<string> Check(FrameworkElement root, Size size, string page)
    {
        // An open dialog covers the page: only its own content counts.
        var overlay = new[] { "ConfirmOverlay", "PrivacyOverlay" }.Select(n => (FrameworkElement)root.FindName(n)).FirstOrDefault(o => o.Visibility == Visibility.Visible);
        var all = Visible(overlay ?? root).ToList();
        foreach (var bar in all.OfType<ScrollViewer>().Where(s => s.TemplatedParent == null))
        {
            var text = $"{bar.ScrollableHeight:0.#} px to scroll, {bar.ViewportHeight:0.#} px visible";
            // Down to 1920 × 1080 at 200 % only long pages scroll. A narrow window stands the tiles in one column.
            if (bar.ScrollableHeight > 0.5 && size.Width >= 780 && size.Height >= (LowPages.Any(p => page.StartsWith(p, StringComparison.Ordinal)) ? 432 : 492) && !LongPages.Any(p => page.StartsWith(p, StringComparison.Ordinal))) yield return $"{Describe(bar)} scrolls ({text})";
            if (bar.ScrollableHeight > 0.5 && bar.ComputedVerticalScrollBarVisibility != Visibility.Visible) yield return $"{Describe(bar)} scrolls without a visible bar ({text})";
            if (bar.ScrollableHeight > 0.5 && bar.ViewportHeight < 2 * Touch) yield return $"{Describe(bar)} leaves too little room ({text})";
            if (bar.ScrollableHeight > 0.5 && bar.PanningMode != PanningMode.VerticalOnly) yield return $"{Describe(bar)} cannot be scrolled with a finger";
        }

        var items = all.Where(e => e is ButtonBase or TextBoxBase || (e is TextBlock t && Text(t).Length > 0 && !all.OfType<ButtonBase>().Any(b => b.IsAncestorOf(t)))).ToList();
        foreach (var item in items)
        {
            var bounds = Bounds(item, root);
            var scroller = Ancestor<ScrollViewer>(item);
            if (item is Control && (item.ActualHeight < Touch - 0.01 || item.ActualWidth < Touch - 0.01)) yield return $"{Describe(item)} is only {item.ActualWidth:0.#} × {item.ActualHeight:0.#}";
            // Inside a scroll area the whole content can be reached; the area itself must stay in the window.
            var area = scroller != null ? new Rect(0, 0, Math.Max(scroller.ExtentWidth, scroller.ViewportWidth), Math.Max(scroller.ExtentHeight, scroller.ViewportHeight)) : new Rect(size);
            var place = scroller != null ? Bounds(item, (FrameworkElement)scroller.Content) : bounds;
            if (scroller != null) place.Offset(((FrameworkElement)scroller.Content).Margin.Left, ((FrameworkElement)scroller.Content).Margin.Top);
            area.Inflate(0.6, 0.6);
            if (!area.Contains(place)) yield return $"{Describe(item)} reaches out: {place} of {area}";
        }
        // Every control has a name for screen readers; a tile or switch with a sentence below its title says that too.
        foreach (var control in all.OfType<Control>().Where(c => c is ButtonBase or TextBoxBase))
        {
            var peer = UIElementAutomationPeer.CreatePeerForElement(control);
            if (string.IsNullOrWhiteSpace(peer.GetName())) yield return $"{Describe(control)} has no name for screen readers";
            if (control is ToggleButton && all.OfType<TextBlock>().Where(control.IsAncestorOf).Skip(1).FirstOrDefault() is { } sentence && peer.GetHelpText() != Text(sentence)) yield return $"{Describe(control)} does not say \"{Text(sentence)}\"";
        }
        foreach (var small in all.OfType<TextBlock>().Where(t => t.FontSize < 12 && Text(t).Length > 0)) yield return $"{Describe(small)} is only {small.FontSize} px";
        // Lines end between words (or at a hyphen, but not at the one of "Wi-Fi"), in either language and however narrow the column is.
        foreach (var block in all.OfType<TextBlock>().Where(t => Text(t).Contains("Wi-Fi", StringComparison.Ordinal))) yield return $"{Describe(block)} may break \"Wi-Fi\"";
        foreach (var block in all.OfType<TextBlock>())
            foreach (var word in Regex.Split(Text(block), @"\s+|(?<=[-–/])").Where(word => word.Length * block.FontSize > block.ActualWidth))
            {
                var width = new FormattedText(word, CultureInfo.InvariantCulture, FlowDirection.LeftToRight, new Typeface(block.FontFamily, block.FontStyle, block.FontWeight, block.FontStretch), block.FontSize, Brushes.Black, 1).Width;
                if (width > block.ActualWidth + 0.5) yield return $"{Describe(block)} breaks the word \"{word}\" ({width:0.#} in {block.ActualWidth:0.#})";
            }
        foreach (var group in EqualRank)
        {
            var sizes = all.Where(e => group.Contains(e.Name)).Select(e => e.RenderSize).ToList();
            if (sizes.Count > 1 && (sizes.Max(s => s.Width) - sizes.Min(s => s.Width) > 1 || sizes.Max(s => s.Height) - sizes.Min(s => s.Height) > 1)) yield return $"{string.Join(", ", group)} are not equally large ({string.Join(", ", sizes.Select(s => $"{s.Width:0.#} × {s.Height:0.#}"))})";
        }
        // Where the use can be changed later is said once: beside the button, in a narrow window below the rest.
        if (page.StartsWith("usage", StringComparison.Ordinal) && all.Count(e => e.Name.StartsWith("UsageLater", StringComparison.Ordinal)) != 1) yield return "Where to change the use later is not said once";
        if (page.StartsWith("rights", StringComparison.Ordinal))
        {
            // The Wi-Fi note is in sight with every answer, and in the normal window so are all the switches of the own choice.
            if (all.FirstOrDefault(e => e.Name == "RightsWifi") is not { } wifi || Ancestor<ScrollViewer>(wifi) != null) yield return "The Wi-Fi note can go out of sight";
            if (size.Width >= 780 && size.Height >= 540)
                foreach (var row in all.OfType<CheckBox>().Where(r => Seen(r, root).Height < r.ActualHeight - 1)) yield return $"{Describe(row)} is not in sight";
        }
        if (page.StartsWith("finish", StringComparison.Ordinal) && overlay == null)
        {
            // The boxes stand below each other, each one a whole row that says whether it is ticked.
            var boxes = all.OfType<CheckBox>().ToList();
            if (boxes.Count == 0) yield return "no box on the last page";
            foreach (var box in boxes)
            {
                if (box.ActualWidth < 250) yield return $"{Describe(box)} is only {box.ActualWidth:0.#} wide";
                if (UIElementAutomationPeer.CreatePeerForElement(box).GetPattern(PatternInterface.Toggle) is not System.Windows.Automation.Provider.IToggleProvider) yield return $"{Describe(box)} does not say whether it is ticked";
            }
            if (boxes.Select(b => Math.Round(Bounds(b, root).X)).Distinct().Count() > 1) yield return "The boxes do not stand below each other";
            // What is ticked in advance is in sight beside "Fertig", on every screen. With notes above it the list may
            // scroll in a low window; "Fertig" then shows it first (A_box_out_of_sight_is_shown_before_it_is_confirmed).
            if (!page.StartsWith("finish-notes", StringComparison.Ordinal))
                foreach (var box in boxes.Where(b => Seen(b, root).Height < b.ActualHeight - 1)) yield return $"{Describe(box)} is not in sight";
            // Two lines below a title keep their distance from the line between the rows.
            foreach (var sentence in all.OfType<TextBlock>().Where(s => s.Name is "StartNowText" or "AutostartNowText" or "UsageNowText"))
            {
                var row = Ancestor<CheckBox>(sentence)!;
                var free = Bounds(row, root).Bottom - Bounds(sentence, root).Bottom;
                if (free < (size.Height >= 500 ? 9 : 3)) yield return $"{Describe(sentence)} has only {free:0.#} px to the edge of its row";
            }
        }
        if (page.StartsWith("progress", StringComparison.Ordinal))
        {
            // The bar is as long as the number says.
            FrameworkElement track = (FrameworkElement)root.FindName("Track"), fill = (FrameworkElement)root.FindName("Fill");
            var percent = int.Parse(Regex.Match(Text((TextBlock)root.FindName("PercentText")), @"\d+").Value);
            if (Math.Abs(fill.ActualWidth - track.ActualWidth * percent / 100) > 1) yield return $"The bar shows {100 * fill.ActualWidth / track.ActualWidth:0} % beside {percent} %";
        }
        var main = all.OfType<Button>().Where(b => b.Background == Application.Current.Resources["Accent"]).ToList();
        if (main.Count > 1) yield return $"{main.Count} main actions: {string.Join(", ", main.Select(Describe))}";
        foreach (var button in all.OfType<Button>().Where(b => b.MinHeight > Touch && b.ActualHeight > b.MinHeight + 1)) yield return $"{Describe(button)} is stretched to {button.ActualHeight:0.#}";
        // Cut off by its own place (a layout clip), whichever element of the page it is.
        foreach (var element in all.Where(e => e is not ScrollContentPresenter && Clipped(e))) yield return $"{Describe(element)} is cut off ({element.RenderSize})";
        // Nothing on top of anything else; what a scroll area hides below its edge does not count.
        var shown = items.Select(i => (Item: i, Bounds: Seen(i, root))).Where(i => !i.Bounds.IsEmpty && i.Bounds.Width > 1 && i.Bounds.Height > 1).ToList();
        for (var a = 0; a < shown.Count; a++)
            for (var b = a + 1; b < shown.Count; b++)
            {
                if (shown[a].Item.IsAncestorOf(shown[b].Item) || shown[b].Item.IsAncestorOf(shown[a].Item)) continue;
                var common = Rect.Intersect(shown[a].Bounds, shown[b].Bounds);
                if (!common.IsEmpty && common.Width > 1 && common.Height > 1) yield return $"{Describe(shown[a].Item)} and {Describe(shown[b].Item)} overlap ({common})";
            }
    }

    private static bool Clipped(FrameworkElement element)
    {
        var clip = LayoutInformation.GetLayoutClip(element);
        // Layout rounding may leave a clip of the element's own size.
        return clip != null && (clip.Bounds.Width < element.RenderSize.Width - 1 || clip.Bounds.Height < element.RenderSize.Height - 1);
    }

    private static Rect Bounds(FrameworkElement element, FrameworkElement root)
    {
        // A text is as wide as its longest line, not as the column it stands in.
        var size = element is TextBlock ? new Size(Math.Min(element.ActualWidth, Math.Max(0, element.DesiredSize.Width - element.Margin.Left - element.Margin.Right)), element.ActualHeight) : element.RenderSize;
        return ReferenceEquals(element, root) ? new Rect(size) : element.TransformToAncestor(root).TransformBounds(new Rect(size));
    }

    /// <summary>What of the element is on screen: cut at the edges of its scroll area.</summary>
    private static Rect Seen(FrameworkElement element, FrameworkElement root)
    {
        var bounds = Bounds(element, root);
        return Ancestor<ScrollViewer>(element) is { } scroller ? Rect.Intersect(bounds, Bounds(scroller, root)) : bounds;
    }

    private static T? Ancestor<T>(DependencyObject element) where T : FrameworkElement
    {
        // The box of a text field has a scroll area of its own.
        for (var parent = VisualTreeHelper.GetParent(element); parent != null; parent = VisualTreeHelper.GetParent(parent))
            if (parent is T { TemplatedParent: null } found) return found;
        return null;
    }

    private static IEnumerable<FrameworkElement> Visible(DependencyObject parent)
    {
        if (parent is UIElement { Visibility: not Visibility.Visible }) yield break;
        if (parent is FrameworkElement self) yield return self;
        // What is inside a text field or a scaled drawing is not layout of the page.
        if (parent is TextBoxBase or Viewbox or ScrollBar) yield break;
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(parent); i++)
            foreach (var below in Visible(VisualTreeHelper.GetChild(parent, i))) yield return below;
    }

    private static string Text(TextBlock block) => new TextRange(block.ContentStart, block.ContentEnd).Text.Trim();
    private static string Describe(FrameworkElement element)
    {
        var text = element is TextBlock block ? Text(block) : element is ContentControl { Content: string content } ? content : System.Windows.Automation.AutomationProperties.GetName(element);
        return $"{element.GetType().Name} {element.Name} \"{(text.Length > 40 ? text[..40] + "…" : text)}\"";
    }

    private static void Picture(string name, Size size, double scale)
    {
        var folder = Environment.GetEnvironmentVariable("EMBERDECK_SETUP_PICTURES");
        if (string.IsNullOrEmpty(folder) || _root == null) return;
        Directory.CreateDirectory(folder);
        var bitmap = new RenderTargetBitmap((int)(size.Width * scale), (int)(size.Height * scale), 96 * scale, 96 * scale, PixelFormats.Pbgra32);
        var back = new DrawingVisual();
        using (var drawing = back.RenderOpen()) drawing.DrawRectangle((Brush)Application.Current.Resources["Back"], null, new Rect(size));
        bitmap.Render(back);
        bitmap.Render(_root);
        var png = new PngBitmapEncoder { Frames = { BitmapFrame.Create(bitmap) } };
        using var file = File.Create(Path.Combine(folder, name + ".png"));
        png.Save(file);
    }

    /// <summary>The colours and styles of the setup's App.xaml.</summary>
    private static ResourceDictionary SetupResources(bool windows10)
    {
        var xaml = Repository.Read("src/EmberDeck.Setup/App.xaml");
        var resources = Regex.Match(xaml, @"<Application\.Resources>(.*)</Application\.Resources>", RegexOptions.Singleline).Groups[1].Value;
        if (windows10) resources = Regex.Replace(resources, "Segoe UI Variable (Display|Text), ", "");
        return (ResourceDictionary)XamlReader.Parse("<ResourceDictionary xmlns=\"http://schemas.microsoft.com/winfx/2006/xaml/presentation\" xmlns:x=\"http://schemas.microsoft.com/winfx/2006/xaml\">" + resources + "</ResourceDictionary>");
    }

    /// <summary>One thread with a WPF application for the setup's resources, for all tests of this class: WPF allows a
    /// process one Application, ever. It ends with the class, so other tests see none.</summary>
    public sealed class WpfThread : IDisposable
    {
        private readonly BlockingCollection<Action<Application>> _work = new();
        private readonly Thread _thread;

        public WpfThread()
        {
            _thread = new Thread(() =>
            {
                var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
                foreach (var body in _work.GetConsumingEnumerable()) body(app);
                app.Shutdown();
                Dispatcher.CurrentDispatcher.InvokeShutdown();
            });
            _thread.SetApartmentState(ApartmentState.STA);
            _thread.Start();
        }

        internal void Run(Action<Application> body)
        {
            Exception? failure = null;
            var language = L.English;
            using var done = new ManualResetEventSlim();
            _work.Add(app =>
            {
                try { body(app); }
                catch (Exception ex) { failure = ex; }
                finally { done.Set(); }
            });
            done.Wait();
            L.English = language;
            if (failure != null) ExceptionDispatchInfo.Capture(failure).Throw();
        }

        public void Dispose()
        {
            _work.CompleteAdding();
            _thread.Join();
            _work.Dispose();
        }
    }
}
