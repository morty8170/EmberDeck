using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Button = System.Windows.Controls.Button;
using Color = System.Windows.Media.Color;
using GroupBox = System.Windows.Controls.GroupBox;
using SystemColors = System.Windows.SystemColors;

namespace EmberDeck.Tests;

/// <summary>The host's pairing question in EmberDeck's dark look (user test 1, finding 1): dark window and title bar,
/// the comparison code large, rights and layouts as choice cards with one Tab stop per group, "Zulassen" on the accent and
/// "Abbrechen" still the default and cancel button; a device that leaves still closes the question. Texts are compared in
/// the host's current language.</summary>
public sealed class RemotePairPromptTests
{
    private static string L(string german, string english) => Loc.T(german, english);

    [Fact]
    public void The_question_is_dark_with_choice_cards_and_cancel_stays_the_default()
    {
        Sta(() =>
        {
            var dialog = RemotePairPrompt.Build("Demo‮Phone", "690690", "code", "phone", [new("layout-a", "Küche")], owner: null, NativeDialog.Ember);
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

                // "Abbrechen" is the default and the cancel button (Enter and Esc decline); "Zulassen" is on the accent.
                Assert.Equal(L("Abbrechen", "Cancel"), dialog.Cancel.Content);
                Assert.True(dialog.Cancel.IsDefault);
                Assert.True(dialog.Cancel.IsCancel);
                Assert.Equal(L("Zulassen", "Allow"), dialog.Allow.Content);
                Assert.False(dialog.Allow.IsDefault || dialog.Allow.IsCancel);
                Assert.Equal(Color.FromRgb(0x21, 0x16, 0x0d), ((SolidColorBrush)dialog.Allow.Foreground).Color);
                Assert.True(dialog.Allow.MinHeight >= 44 && dialog.Cancel.MinHeight >= 44);

                // Rights: "Nur ansehen" chosen; each card is named for screen readers, its line below is the help text.
                Assert.True(dialog.View.IsChecked);
                Assert.False(dialog.Control.IsChecked);
                Assert.Equal(L("Nur ansehen", "View only"), AutomationProperties.GetName(dialog.View));
                Assert.Equal(L("Bedienen", "Control"), AutomationProperties.GetName(dialog.Control));
                Assert.Equal(L("Zeigt das Dashboard und bedient nichts.", "Shows the dashboard and operates nothing."), AutomationProperties.GetHelpText(dialog.View));
                Assert.Equal(L("Musik, Lautstärke und Smart Home lassen sich auch vom Gerät aus bedienen.", "Music, volume and smart home can be operated from the device as well."),
                    AutomationProperties.GetHelpText(dialog.Control));

                // Layouts: one card per choice, the new automatic layout chosen.
                Assert.Equal([L("Neues automatisches Layout", "New automatic layout"), L("Layout „Küche“", "Layout “Küche”")], dialog.Layouts.Select(AutomationProperties.GetName));
                Assert.Equal(0, dialog.LayoutIndex);

                // One Tab stop per group, the chosen card; choosing moves it.
                Assert.Equal([true, false], new[] { dialog.View, dialog.Control }.Select(c => c.IsTabStop));
                Assert.Equal([true, false], dialog.Layouts.Select(c => c.IsTabStop));
                dialog.Control.IsChecked = true;
                dialog.Layouts[1].IsChecked = true;
                Assert.False(dialog.View.IsChecked);
                Assert.Equal([false, true], new[] { dialog.View, dialog.Control }.Select(c => c.IsTabStop));
                Assert.Equal([false, true], dialog.Layouts.Select(c => c.IsTabStop));
                Assert.Equal(1, dialog.LayoutIndex);

                // The groups carry their names; the comparison code is large and named with its label; the device's name
                // keeps hidden characters visible; nothing is smaller than 12 px.
                var groups = Logical(window).OfType<GroupBox>().Select(AutomationProperties.GetName).ToArray();
                Assert.Equal([L("Rechte", "Rights"), "Layout"], groups);
                var texts = Logical(window).OfType<TextBlock>().ToList();
                var code = texts.Single(t => AutomationProperties.GetName(t) == L("Vergleichscode", "Comparison code") + ": 690 690");
                Assert.Equal("690 690", code.Text);
                Assert.True(code.FontSize >= 40);
                Assert.Contains(texts, t => t.Text == "Demo[U+202E]Phone" && AutomationProperties.GetName(t) == L("Gerät (Name vom Gerät)", "Device (name sent by the device)") + ": Demo[U+202E]Phone");
                Assert.All(texts, t => Assert.True(t.FontSize >= 12, t.Text));
                // A shared layout says so; without existing layouts there is no such line.
                Assert.Contains(texts, t => t.Text == L("Ein vorhandenes Layout wird geteilt: Änderungen daran zeigen sich auf jedem Gerät, das es nutzt.",
                    "An existing layout is shared: changes to it show on every device that uses it."));
            }
            finally { window.Close(); }

            var alone = RemotePairPrompt.Build("Testgerät", "123456", "qr", "tablet", null, owner: null, NativeDialog.Ember);
            try
            {
                Assert.Single(alone.Layouts);
                Assert.True(alone.Layouts[0].IsChecked);
                Assert.DoesNotContain(Logical(alone.Window).OfType<TextBlock>(), t => t.Text.Contains(L("geteilt", "shared"), StringComparison.Ordinal));
            }
            finally { alone.Window.Close(); }
        });

        // The dark title bar comes from DWM once the handle exists, like the main window's; the colours come from the
        // dialog's palette only.
        var look = Repository.Read("src/EmberDeck/Services/NativeDialog.cs");
        Assert.Contains("if (colors.DarkTitleBar) window.SourceInitialized += (_, _) => NativeFrame.Dark(new WindowInteropHelper(window).Handle);", look, StringComparison.Ordinal);
        Assert.True(NativeDialog.Ember.DarkTitleBar);
        Assert.Equal(Color.FromRgb(0x10, 0x0e, 0x11), ((SolidColorBrush)NativeDialog.Ember.Page).Color);
        Assert.DoesNotContain("SystemColors", Repository.Read("src/EmberDeck/Services/RemotePairPrompt.cs"), StringComparison.Ordinal);
    }

    [Fact]
    public void A_contrast_theme_keeps_windows_own_colours_and_title_bar()
    {
        // With a Windows contrast theme on, the question uses its colours (as the light dialog did) and no dark caption.
        Assert.False(NativeDialog.Contrast.DarkTitleBar);
        Assert.Contains("public static Palette Current => SystemParameters.HighContrast ? Contrast : Ember;", Repository.Read("src/EmberDeck/Services/NativeDialog.cs"), StringComparison.Ordinal);
        Sta(() =>
        {
            var dialog = RemotePairPrompt.Build("Testgerät", "123456", "qr", "phone", null, owner: null, NativeDialog.Contrast);
            try
            {
                Assert.Same(SystemColors.WindowBrush, dialog.Window.Background);
                Assert.Same(SystemColors.HighlightTextBrush, dialog.Allow.Foreground);
                Assert.Same(SystemColors.WindowTextBrush, dialog.Cancel.Foreground);
                Assert.All(Logical(dialog.Window).OfType<TextBlock>(), t => Assert.Same(SystemColors.WindowTextBrush, t.Foreground));
                Assert.True(dialog.Cancel.IsDefault && dialog.Cancel.IsCancel);
                Assert.True(dialog.View.IsChecked);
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

            // "Zulassen" with "Bedienen" and the existing layout.
            var allowed = RemotePairPrompt.Ask("Testgerät", "123456", "qr", "phone", [new("layout-a", "Küche")], guard.Token,
                dialog => WhenShown(dialog, () => { dialog.Control.IsChecked = true; dialog.Layouts[1].IsChecked = true; Press(dialog.Allow); }));
            Assert.Equal<(RemoteTier, string?)?>((RemoteTier.Control, "layout-a"), allowed);

            // "Abbrechen" (the cancel button, also Esc) stores nothing, whatever was chosen.
            var declined = RemotePairPrompt.Ask("Testgerät", "123456", "qr", "phone", null, guard.Token,
                dialog => WhenShown(dialog, () => { dialog.Control.IsChecked = true; Press(dialog.Cancel); }));
            Assert.Null(declined);

            // The device leaves while the question is open: the window closes by itself and nothing is answered.
            using var leaves = new CancellationTokenSource();
            using var either = CancellationTokenSource.CreateLinkedTokenSource(leaves.Token, guard.Token);
            Window? shown = null;
            var gone = RemotePairPrompt.Ask("Testgerät", "123456", "code", "phone", null, either.Token,
                dialog => { shown = dialog.Window; WhenShown(dialog, () => { dialog.Control.IsChecked = true; leaves.Cancel(); }); });
            Assert.Null(gone);
            Assert.True(leaves.IsCancellationRequested);
            Assert.False(guard.IsCancellationRequested);
            Assert.False(shown!.IsVisible);

            // Over before it was asked: no window at all.
            var built = false;
            Assert.Null(RemotePairPrompt.Ask("Testgerät", "123456", "qr", "phone", null, leaves.Token, _ => built = true));
            Assert.False(built);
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
