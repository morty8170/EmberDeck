using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Button = System.Windows.Controls.Button;
using Color = System.Windows.Media.Color;
using GroupBox = System.Windows.Controls.GroupBox;
using Size = System.Windows.Size;
using SystemColors = System.Windows.SystemColors;

namespace EmberDeck.Tests;

/// <summary>The host's pairing question in EmberDeck's dark look (user test 1, finding 1): dark window and title bar,
/// the comparison code large, every right as a ticked list in the order of the rights model (preselected from the device
/// defaults, Android app plan Task 5.2), layouts as choice cards with one Tab stop, "Erlauben" on the accent and
/// "Abbrechen" still the default and cancel button; a device that leaves still closes the question. Texts are compared in
/// the host's current language.</summary>
public sealed class RemotePairPromptTests
{
    private static string L(string german, string english) => Loc.T(german, english);

    private static readonly string[] Order = ["control", "haScripts", "launch", "pcActions", "pcControl", "discord", "approvals", "files", "data"];

    private static string[] Ticked(RemotePairPrompt.Dialog dialog) => [.. dialog.Rights.Where(box => box.IsChecked == true).Select(box => (string)box.Tag)];

    [Fact]
    public void PromptPreselectsDefaults()
    {
        Sta(() =>
        {
            // Everything (the default after the update and the installer's preselection): every right and every area ticked.
            var all = RemotePairPrompt.Build("Demo-Pixel", "690690", "qr", "phone", RemoteDefaults.Everything, null, owner: null, NativeDialog.Ember);
            try
            {
                Assert.Equal(Order, all.Rights.Select(box => (string)box.Tag));
                Assert.Equal(Order, Ticked(all));
                // The words of the rights model, in its order; each box is named for screen readers, its line is the help text.
                Assert.Equal([L("Bedienen", "Control"), L("Home-Assistant-Skripte und Szenen", "Home Assistant scripts and scenes"),
                    L("Programme und Shortcuts starten", "Start programs and shortcuts"), L("PC-Aktionen", "PC actions"), L("PC-Steuerung", "PC controls"),
                    L("Discord bedienen", "Control Discord"), L("KI-Freigaben", "AI approvals"),
                    L("Dateien an den PC senden", "Send files to the PC"), L("Alle Datenbereiche", "All data areas")],
                    all.Rights.Select(AutomationProperties.GetName));
                Assert.Equal(L("Auch Kalender, Notizen, Fotos, Meldungen, Discord, Steam-Freunde, Fenster", "Also calendar, notes, photos, notifications, Discord, Steam friends, windows"),
                    AutomationProperties.GetHelpText(all.Right("data")));
                Assert.All(all.Rights, box => Assert.False(string.IsNullOrEmpty(AutomationProperties.GetHelpText(box)), (string)box.Tag));
                // "KI-Freigaben" carries its short note about Wi-Fi, on the card and in its help text.
                var wifi = L("Im WLAN gehen Befehle und Pfade der Anfragen unverschlüsselt übers Netz.", "Over Wi‑Fi the commands and paths of the requests travel unencrypted.");
                Assert.Contains(Logical(all.Right("approvals")).OfType<TextBlock>(), t => t.Text == wifi && t.FontSize >= 12);
                Assert.EndsWith(wifi, AutomationProperties.GetHelpText(all.Right("approvals")), StringComparison.Ordinal);
                Assert.DoesNotContain(Logical(all.Right("pcControl")).OfType<TextBlock>(), t => t.Text == wifi);
                // Allowed unchanged: exactly the defaults.
                Assert.Equal<(RemoteDefaults, string?)?>((RemoteDefaults.Everything, null), all.Answer(true));
            }
            finally { all.Window.Close(); }

            // Settings with less: only what they say; data areas of their own stay as they are when "Alle" stays off.
            var some = new RemoteDefaults(RemoteTier.Control, RemoteScopes.Default | RemoteScopes.Notes, false, true, true, false, false, false);
            var dialog = RemotePairPrompt.Build("Demo-Pixel", "690690", "qr", "phone", some, null, owner: null, NativeDialog.Ember);
            try
            {
                Assert.Equal(["control", "pcActions", "pcControl"], Ticked(dialog));
                Assert.Equal<(RemoteDefaults, string?)?>((some, null), dialog.Answer(true));
            }
            finally { dialog.Window.Close(); }

            // "Nur ansehen": nothing ticked.
            var view = RemotePairPrompt.Build("Demo-Pixel", "690690", "qr", "phone", RemoteDefaults.Conservative, null, owner: null, NativeDialog.Ember);
            try
            {
                Assert.Empty(Ticked(view));
                Assert.Equal<(RemoteDefaults, string?)?>((RemoteDefaults.Conservative, null), view.Answer(true));
            }
            finally { view.Window.Close(); }
        });
        // The same without a window (what Build ticks, and what comes back).
        Assert.Equal(Order, RemotePairPrompt.Ticked(RemoteDefaults.Everything).OrderBy(t => Array.IndexOf(Order, t)));
        Assert.Empty(RemotePairPrompt.Ticked(RemoteDefaults.Conservative));
        // "Mitteilungen dieses Handys zeigen" is not asked here (a switch of its own in the device's settings), and a box
        // nobody built gives nothing.
        Assert.DoesNotContain(RemotePairPrompt.Rights, r => r.Token.Contains("otice", StringComparison.Ordinal) || r.Label.Contains(L("Mitteilungen", "notifications"), StringComparison.Ordinal));
        Assert.Equal(RemoteDefaults.Everything, RemotePairPrompt.Result(true, new HashSet<string>([.. Order, "phoneNotices"]), RemoteDefaults.Everything, 0, [(null, "x")])!.Value.Grants);
        // "PC-Steuerung" names what it covers now, HDR and capture with it.
        Assert.EndsWith(L("Fensterwechsler, HDR, Aufnahme", "window switcher, HDR, capture"), RemotePairPrompt.Rights.Single(r => r.Token == "pcControl").Detail, StringComparison.Ordinal);
    }

    [Fact]
    public void CheckingLaunchChecksControl()
    {
        // Every right of its own needs "Bedienen": ticking one ticks "Bedienen" with it; unticking "Bedienen" unticks them
        // all ("Nur ansehen"); the data areas are on their own.
        foreach (var dependent in new[] { "haScripts", "launch", "pcActions", "pcControl", "discord", "approvals", "files" })
            Assert.Equal(["control", dependent], RemotePairPrompt.Toggle(new HashSet<string>(), dependent, true).OrderBy(t => Array.IndexOf(Order, t)));
        Assert.Equal(["data"], RemotePairPrompt.Toggle(new HashSet<string>(Order), "control", false));
        Assert.Equal(["data"], RemotePairPrompt.Toggle(new HashSet<string>(), "data", true));
        Assert.Equal(["control"], RemotePairPrompt.Toggle(new HashSet<string>(["control", "launch"]), "launch", false));

        Sta(() =>
        {
            var dialog = RemotePairPrompt.Build("Demo-Pixel", "690690", "qr", "phone", RemoteDefaults.Conservative, null, owner: null, NativeDialog.Ember);
            try
            {
                dialog.Right("launch").IsChecked = true;
                Assert.Equal(["control", "launch"], Ticked(dialog));
                dialog.Right("approvals").IsChecked = true;
                Assert.Equal(["control", "launch", "approvals"], Ticked(dialog));
                var answer = dialog.Answer(true)!.Value.Grants;
                Assert.Equal((RemoteTier.Launch, true, RemoteScopes.Default), (answer.Tier, answer.AgentApprovals, answer.Scopes));
                dialog.Right("data").IsChecked = true;
                Assert.Equal(RemoteScopes.All, dialog.Answer(true)!.Value.Grants.Scopes);
                // "Bedienen" off: back to "Nur ansehen", the areas stay.
                dialog.Right("control").IsChecked = false;
                Assert.Equal(["data"], Ticked(dialog));
                Assert.Equal(RemoteDefaults.Conservative with { Scopes = RemoteScopes.All }, dialog.Answer(true)!.Value.Grants);
                // "Alle Datenbereiche" off again gives the usual areas.
                dialog.Right("data").IsChecked = false;
                Assert.Equal(RemoteDefaults.Conservative, dialog.Answer(true)!.Value.Grants);
            }
            finally { dialog.Window.Close(); }
        });
    }

    [Fact]
    public void ViaAppIsNamed()
    {
        var via = L("Gekoppelt über", "Paired with");
        Assert.Equal(L("EmberDeck-App (USB-Kabel)", "EmberDeck app (USB cable)"), RemotePairPrompt.Lines("Demo-Pixel", "690690", "app", "phone").Single(l => l.Label == via).Value);
        Assert.Equal(L("USB-Kabel (von EmberDeck am Handy geöffnet)", "USB cable (opened on the phone by EmberDeck)"),
            RemotePairPrompt.Lines("Demo-Pixel", "690690", "cable", "phone").Single(l => l.Label == via).Value);
        // Every way of RemotePairVia has its own words.
        Assert.All(RemotePairVia.All, way => Assert.DoesNotContain(L("Unbekannt", "Unknown"), RemotePairPrompt.Lines("Demo-Pixel", "690690", way, "phone").Single(l => l.Label == via).Value));
    }

    [Fact]
    public void CancelStaysDefault()
    {
        Sta(() =>
        {
            using var guard = new CancellationTokenSource(TimeSpan.FromSeconds(20));
            var focused = false;
            var stayed = false;
            // Opened with everything ticked: "Abbrechen" has the focus, Enter on a box ticks it instead of answering, and
            // Enter on "Abbrechen" (or Esc) declines – nothing is stored.
            var declined = RemotePairPrompt.Ask("Demo-Pixel", "690690", "qr", "phone", RemoteDefaults.Everything, null, guard.Token, dialog => WhenShown(dialog, () =>
            {
                focused = FocusManager.GetFocusedElement(dialog.Window) == dialog.Cancel;
                var box = dialog.Right("pcControl");
                box.Focus();
                box.RaiseEvent(new System.Windows.Input.KeyEventArgs(Keyboard.PrimaryDevice, PresentationSource.FromVisual(box)!, 0, Key.Enter) { RoutedEvent = Keyboard.PreviewKeyDownEvent });
                stayed = dialog.Window.IsVisible && box.IsChecked == false;
                Press(dialog.Cancel);
            }));
            Assert.Null(declined);
            Assert.True(focused, "Abbrechen has the focus");
            Assert.True(stayed, "Enter on a box ticks it and keeps the question open");
        });
    }

    [Fact]
    public void The_question_is_dark_with_choice_cards_and_cancel_stays_the_default()
    {
        Sta(() =>
        {
            var dialog = RemotePairPrompt.Build("Demo‮Phone", "690690", "code", "phone", RemoteDefaults.Conservative, [new("layout-a", "Küche")], owner: null, NativeDialog.Ember, room: new Size(1024, 1000));
            var window = dialog.Window;
            try
            {
                // The window: the dashboard's background, above other windows, as before (no owner: centred, own button).
                Assert.Equal(L("Gerät koppeln?", "Pair this device?"), window.Title);
                Assert.Equal(Color.FromRgb(0x10, 0x0e, 0x11), ((SolidColorBrush)window.Background).Color);
                Assert.True(window.Topmost);
                Assert.Equal(ResizeMode.NoResize, window.ResizeMode);
                Assert.Equal(WindowStartupLocation.CenterScreen, window.WindowStartupLocation);
                Assert.True(window.ShowInTaskbar);

                // "Abbrechen" is the default and the cancel button (Enter and Esc decline); "Erlauben" is on the accent.
                Assert.Equal(L("Abbrechen", "Cancel"), dialog.Cancel.Content);
                Assert.True(dialog.Cancel.IsDefault);
                Assert.True(dialog.Cancel.IsCancel);
                Assert.Equal(L("Erlauben", "Allow"), dialog.Allow.Content);
                Assert.False(dialog.Allow.IsDefault || dialog.Allow.IsCancel);
                Assert.Equal(Color.FromRgb(0x21, 0x16, 0x0d), ((SolidColorBrush)dialog.Allow.Foreground).Color);
                Assert.True(dialog.Allow.MinHeight >= 44 && dialog.Cancel.MinHeight >= 44);

                // Rights: one box each, all reachable with Tab (a box is no radio group), touch-sized; nothing ticked here.
                Assert.Equal(9, dialog.Rights.Count);
                Assert.All(dialog.Rights, box => Assert.True(box.IsTabStop && box.MinHeight >= 44 && box.IsChecked == false, (string)box.Tag));
                // The note about Wi-Fi, and the safer way.
                Assert.Contains(Logical(window).OfType<TextBlock>(), t => t.Text == L("Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.",
                    "Unencrypted over Wi-Fi – only on your own home network. Safest over the USB cable with the EmberDeck app."));

                // Layouts: one card per choice, the one like the PC chosen.
                Assert.Equal([L("Wie am PC", "Same as the PC"), L("Layout „Küche“", "Layout “Küche”")], dialog.Layouts.Select(AutomationProperties.GetName));
                Assert.Equal(0, dialog.LayoutIndex);

                // One Tab stop for the layouts, the chosen card; choosing moves it.
                Assert.Equal([true, false], dialog.Layouts.Select(c => c.IsTabStop));
                dialog.Layouts[1].IsChecked = true;
                Assert.Equal([false, true], dialog.Layouts.Select(c => c.IsTabStop));
                Assert.Equal(1, dialog.LayoutIndex);

                // The groups carry their names; the comparison code is large and named with its label; the device's name
                // keeps hidden characters visible; nothing is smaller than 12 px.
                var groups = Logical(window).OfType<GroupBox>().Select(AutomationProperties.GetName).ToArray();
                Assert.Equal([L("Was darf dieses Gerät?", "What may this device do?"), "Layout"], groups);
                // On a wide screen the rights stand beside the rest, read from left to right.
                var beside = RemotePairPrompt.Build("Demo-Pixel", "690690", "code", "phone", RemoteDefaults.Conservative, null, owner: null, NativeDialog.Ember, room: new Size(1540, 720));
                Assert.Equal(["Layout", L("Was darf dieses Gerät?", "What may this device do?")], Logical(beside.Window).OfType<GroupBox>().Select(AutomationProperties.GetName));
                beside.Window.Close();
                var texts = Logical(window).OfType<TextBlock>().ToList();
                var code = texts.Single(t => AutomationProperties.GetName(t) == L("Vergleichscode", "Comparison code") + ": 690 690");
                Assert.Equal("690 690", code.Text);
                Assert.True(code.FontSize >= 40);
                Assert.Contains(texts, t => t.Text == "Demo[U+202E]Phone" && AutomationProperties.GetName(t) == L("Gerät (Name vom Gerät)", "Device (name sent by the device)") + ": Demo[U+202E]Phone");
                Assert.All(texts, t => Assert.True(t.FontSize >= 12, t.Text));
                // A shared layout says so; without existing layouts there is no such line.
                var shared = L("Ein vorhandenes Layout wird geteilt: Änderungen daran zeigen sich auf jedem Gerät, das es nutzt.",
                    "An existing layout is shared: changes to it show on every device that uses it.");
                Assert.Contains(texts, t => new System.Windows.Documents.TextRange(t.ContentStart, t.ContentEnd).Text is var words && words.StartsWith("Layout ", StringComparison.Ordinal) && words.EndsWith(shared, StringComparison.Ordinal));
                Assert.Equal(shared, AutomationProperties.GetHelpText(Logical(window).OfType<GroupBox>().Single(g => AutomationProperties.GetName(g) == "Layout")));
            }
            finally { window.Close(); }

            // With phones and tablets only the PC shows no dashboard: nothing is "like the PC" there.
            var alone = RemotePairPrompt.Build("Testgerät", "123456", "qr", "tablet", RemoteDefaults.Everything, null, owner: null, NativeDialog.Ember, pcShows: false);
            try
            {
                Assert.Equal(L("Standardseiten", "Default pages"), AutomationProperties.GetName(Assert.Single(alone.Layouts)));
                Assert.True(alone.Layouts[0].IsChecked);
                Assert.DoesNotContain(Logical(alone.Window).OfType<TextBlock>(), t => t.Text.Contains(L("geteilt", "shared"), StringComparison.Ordinal));
            }
            finally { alone.Window.Close(); }
        });

        // The title bar takes the dialog's colours from DWM once the handle exists; they come from the palette only.
        var look = Repository.Read("src/EmberDeck/Services/NativeDialog.cs");
        Assert.Contains("if (colors.OwnTitleBar) NativeFrame.Caption(handle, colors.DarkTitleBar, ColorRef(colors.Page), ColorRef(colors.Body), ColorRef(colors.ChoiceEdge));", look, StringComparison.Ordinal);
        Assert.True(NativeDialog.Ember.OwnTitleBar && NativeDialog.Ember.DarkTitleBar);
        Assert.Equal(Color.FromRgb(0x10, 0x0e, 0x11), ((SolidColorBrush)NativeDialog.Ember.Page).Color);
        Assert.DoesNotContain("SystemColors", Repository.Read("src/EmberDeck/Services/RemotePairPrompt.cs"), StringComparison.Ordinal);
    }

    [Fact]
    public void A_contrast_theme_keeps_windows_own_colours_and_title_bar()
    {
        // With a Windows contrast theme on, the question uses its colours (as the light dialog did) and no dark caption.
        Assert.False(NativeDialog.Contrast.OwnTitleBar || NativeDialog.Contrast.DarkTitleBar);
        Assert.Contains("public static Palette Current => SystemParameters.HighContrast ? Contrast : _theme ?? Ember;", Repository.Read("src/EmberDeck/Services/NativeDialog.cs"), StringComparison.Ordinal);
        Sta(() =>
        {
            var dialog = RemotePairPrompt.Build("Testgerät", "123456", "qr", "phone", RemoteDefaults.Everything, null, owner: null, NativeDialog.Contrast);
            try
            {
                Assert.Same(SystemColors.WindowBrush, dialog.Window.Background);
                Assert.Same(SystemColors.HighlightTextBrush, dialog.Allow.Foreground);
                Assert.Same(SystemColors.WindowTextBrush, dialog.Cancel.Foreground);
                Assert.All(Logical(dialog.Window).OfType<TextBlock>(), t => Assert.Same(SystemColors.WindowTextBrush, t.Foreground));
                Assert.True(dialog.Cancel.IsDefault && dialog.Cancel.IsCancel);
                Assert.All(dialog.Rights, box => Assert.True(box.IsChecked));
                // A ticked box is drawn in the contrast theme's own highlight, never in EmberDeck's colours.
                dialog.Rights[0].ApplyTemplate();
                var mark = (Border)dialog.Rights[0].Template.FindName("box", dialog.Rights[0]);
                Assert.Same(SystemColors.HighlightBrush, mark.Background);
            }
            finally { dialog.Window.Close(); }
        });
    }

    [Fact]
    public void Arrow_keys_move_within_a_group_like_the_interfaces_radio_groups()
    {
        const ModifierKeys none = ModifierKeys.None;
        // Rights are careful: the arrows stop at the first and last card (an arrow never lands on a wider right by going round).
        Assert.Equal(1, NativeDialog.RadioStep(Key.Down, none, 0, 2, careful: true));
        Assert.Equal(1, NativeDialog.RadioStep(Key.Right, none, 1, 2, careful: true));
        Assert.Equal(0, NativeDialog.RadioStep(Key.Up, none, 0, 2, careful: true));
        // Layouts go round.
        Assert.Equal(0, NativeDialog.RadioStep(Key.Down, none, 2, 3, careful: false));
        Assert.Equal(2, NativeDialog.RadioStep(Key.Left, none, 0, 3, careful: false));
        Assert.Equal(1, NativeDialog.RadioStep(Key.Right, none, 0, 3, careful: false));
        // Home and End: first and last.
        Assert.Equal(0, NativeDialog.RadioStep(Key.Home, none, 2, 3, careful: true));
        Assert.Equal(2, NativeDialog.RadioStep(Key.End, none, 0, 3, careful: false));
        // Other keys and modified arrows stay with Windows (Tab, Shift+Tab, Alt+arrows …).
        Assert.Null(NativeDialog.RadioStep(Key.Tab, none, 0, 3, careful: false));
        Assert.Null(NativeDialog.RadioStep(Key.Down, ModifierKeys.Shift, 0, 3, careful: false));
        Assert.Null(NativeDialog.RadioStep(Key.Space, none, 0, 3, careful: false));
        Assert.Null(NativeDialog.RadioStep(Key.Down, none, 0, 0, careful: false));
    }

    [Fact]
    public void Ask_answers_allow_and_cancel_and_closes_when_the_device_leaves()
    {
        Sta(() =>
        {
            // A question that is never answered ends after 20 s as "cancelled" instead of hanging the run.
            using var guard = new CancellationTokenSource(TimeSpan.FromSeconds(20));

            // "Erlauben" with "Bedienen" ticked on top of "Nur ansehen" and the existing layout.
            var allowed = RemotePairPrompt.Ask("Testgerät", "123456", "qr", "phone", RemoteDefaults.Conservative, [new("layout-a", "Küche")], guard.Token,
                dialog => WhenShown(dialog, () => { dialog.Right("control").IsChecked = true; dialog.Layouts[1].IsChecked = true; Press(dialog.Allow); }));
            Assert.Equal<(RemoteDefaults, string?)?>((RemoteDefaults.Conservative with { Tier = RemoteTier.Control }, "layout-a"), allowed);

            // Everything preselected and allowed as it is.
            var everything = RemotePairPrompt.Ask("Testgerät", "123456", "qr", "phone", RemoteDefaults.Everything, null, guard.Token,
                dialog => WhenShown(dialog, () => Press(dialog.Allow)));
            Assert.Equal<(RemoteDefaults, string?)?>((RemoteDefaults.Everything, null), everything);

            // "Abbrechen" (the cancel button, also Esc) stores nothing, whatever was chosen.
            var declined = RemotePairPrompt.Ask("Testgerät", "123456", "qr", "phone", RemoteDefaults.Everything, null, guard.Token,
                dialog => WhenShown(dialog, () => { dialog.Right("pcActions").IsChecked = false; Press(dialog.Cancel); }));
            Assert.Null(declined);

            // The device leaves while the question is open: the window closes by itself and nothing is answered.
            using var leaves = new CancellationTokenSource();
            using var either = CancellationTokenSource.CreateLinkedTokenSource(leaves.Token, guard.Token);
            Window? shown = null;
            var gone = RemotePairPrompt.Ask("Testgerät", "123456", "code", "phone", RemoteDefaults.Everything, null, either.Token,
                dialog => { shown = dialog.Window; WhenShown(dialog, () => { dialog.Right("control").IsChecked = true; leaves.Cancel(); }); });
            Assert.Null(gone);
            Assert.True(leaves.IsCancellationRequested);
            Assert.False(guard.IsCancellationRequested);
            Assert.False(shown!.IsVisible);

            // Over before it was asked: no window at all.
            var built = false;
            Assert.Null(RemotePairPrompt.Ask("Testgerät", "123456", "qr", "phone", RemoteDefaults.Everything, null, leaves.Token, _ => built = true));
            Assert.False(built);
        });
    }

    [Fact]
    public void A_question_shown_on_a_small_screen_stays_on_it_and_scrolls_from_every_place()
    {
        Sta(() =>
        {
            // The window for real, limited as on a low panel, over an owner nobody sees.
            var many = Enumerable.Range(1, 8).Select(i => new RemotePairPrompt.LayoutOption("layout-" + i, "Layout " + i)).ToArray();
            var area = System.Windows.Forms.Screen.PrimaryScreen!.WorkingArea;
            var owner = new Window { Width = 300, Height = 200, AllowsTransparency = true, Opacity = 0, ShowActivated = false, ShowInTaskbar = false, WindowStyle = WindowStyle.None, WindowStartupLocation = WindowStartupLocation.Manual };
            owner.Show();
            var ownerHandle = new WindowInteropHelper(owner).Handle;
            // In the middle of the screen a little to the left and below, then in its lower right corner, reaching out.
            foreach (var (left, top) in new[] { (area.Left + area.Width / 2 - 190, area.Top + area.Height / 2 - 80), (area.Right - 120, area.Bottom - 80) })
            {
                NativeFrame.MoveTo(ownerHandle, left, top);
                var opened = RemotePairPrompt.Build("Demo-Pixel", "480903", RemotePairVia.Code, "phone", RemoteDefaults.Everything, null, owner, NativeDialog.Ember, room: new Size(800, 480)).Window;
                opened.ShowActivated = false;
                opened.Show();
                opened.Dispatcher.Invoke(() => { }, DispatcherPriority.ApplicationIdle);
                GetWindowRect(ownerHandle, out var over);
                GetWindowRect(new WindowInteropHelper(opened).Handle, out var at);
                opened.Close();
                int width = at.Right - at.Left, height = at.Bottom - at.Top;
                var centred = NativeFrame.Inside(area, new System.Drawing.Rectangle((over.Left + over.Right - width) / 2, (over.Top + over.Bottom - height) / 2, width, height));
                Assert.InRange(at.Left - centred.X, -1, 1);
                Assert.InRange(at.Top - centred.Y, -1, 1);
            }
            var dialog = RemotePairPrompt.Build("Demo-Pixel", "480903", RemotePairVia.Code, "phone", RemoteDefaults.Everything, many, owner, NativeDialog.Ember, room: new Size(800, 480));
            try
            {
                dialog.Window.ShowActivated = false;
                dialog.Window.Show();
                dialog.Window.Dispatcher.Invoke(() => { }, DispatcherPriority.ApplicationIdle);
                var handle = new WindowInteropHelper(dialog.Window).Handle;
                Assert.Equal(WindowStartupLocation.CenterOwner, dialog.Window.WindowStartupLocation);
                Assert.True(dialog.Window.ActualHeight <= 480 - 16 + 1, $"{dialog.Window.ActualHeight} high");
                Assert.True(GetWindowRect(handle, out var rect));
                Assert.True(rect.Left >= area.Left && rect.Top >= area.Top && rect.Right <= area.Right && rect.Bottom <= area.Bottom, $"{rect.Left},{rect.Top} to {rect.Right},{rect.Bottom} in {area}");
                Assert.InRange(dialog.Window.ActualHeight - ((FrameworkElement)dialog.Window.Content).ActualHeight, 0, 40);

                // "Abbrechen" has the focus, outside the part that scrolls: Page down and the wheel still move it.
                Assert.True(dialog.Scroll.ScrollableHeight > 100);
                Assert.Same(dialog.Cancel, FocusManager.GetFocusedElement(dialog.Window));
                var source = PresentationSource.FromVisual(dialog.Cancel)!;
                dialog.Cancel.RaiseEvent(new System.Windows.Input.KeyEventArgs(Keyboard.PrimaryDevice, source, 0, Key.PageDown) { RoutedEvent = Keyboard.PreviewKeyDownEvent });
                dialog.Window.UpdateLayout();
                var paged = dialog.Scroll.VerticalOffset;
                Assert.True(paged > 50, $"Page down moved it by {paged}");
                dialog.Cancel.RaiseEvent(new MouseWheelEventArgs(Mouse.PrimaryDevice, 0, 120) { RoutedEvent = Mouse.MouseWheelEvent });
                dialog.Window.UpdateLayout();
                Assert.True(dialog.Scroll.VerticalOffset < paged, "The wheel over the buttons scrolls the content above them");
            }
            finally { dialog.Window.Close(); owner.Close(); }
        });
    }

    /// <summary>Off screen and without taking the focus; <paramref name="answer"/> runs once the question is shown.</summary>
    private static void WhenShown(RemotePairPrompt.Dialog dialog, Action answer)
    {
        var window = dialog.Window;
        window.WindowStartupLocation = WindowStartupLocation.Manual;
        window.Left = -32000;
        window.Top = -32000;
        window.ShowActivated = false;
        window.ShowInTaskbar = false;
        window.Loaded += (_, _) => window.Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, answer);
    }

    /// <summary>Presses a button as a screen reader or a click does (its Click, and for the cancel button the dialog's
    /// cancel).</summary>
    private static void Press(Button button) =>
        ((IInvokeProvider)new ButtonAutomationPeer(button).GetPattern(PatternInterface.Invoke)).Invoke();

    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] private struct Bounds { public int Left, Top, Right, Bottom; }
    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out Bounds rect);

    private static IEnumerable<object> Logical(object root)
    {
        yield return root;
        if (root is not DependencyObject parent) yield break;
        foreach (var child in LogicalTreeHelper.GetChildren(parent))
            foreach (var below in Logical(child)) yield return below;
    }

    private static void Sta(Action body)
    {
        Exception? failure = null;
        var thread = new Thread(() =>
        {
            try { body(); }
            catch (Exception ex) { failure = ex; }
            finally { Dispatcher.CurrentDispatcher.InvokeShutdown(); }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        if (failure != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(failure).Throw();
    }
}
