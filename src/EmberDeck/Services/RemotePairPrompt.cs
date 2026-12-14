using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using EmberDeck.Services.Remote;
using Button = System.Windows.Controls.Button;
using HorizontalAlignment = System.Windows.HorizontalAlignment;
using Orientation = System.Windows.Controls.Orientation;
using RadioButton = System.Windows.Controls.RadioButton;

namespace EmberDeck.Services;

/// <summary>
/// The host's own question before a phone or tablet is paired (E8, SR-09): a native window like
/// <see cref="LaunchConfirmation"/>, never the web interface, so a page cannot answer it. It shows the name the device
/// sent (control, direction and invisible characters as [U+XXXX]), its kind, how it was paired and the comparison code
/// that must match the device's screen. The person chooses the rights ("Nur ansehen" preselected) and the layout (a new
/// automatic layout, or an existing one). "Abbrechen" (Cancel) is the default button. In EmberDeck's dark look
/// (<see cref="NativeDialog"/>, user test 1): the comparison code large on a calm card, rights and layouts as choice
/// cards, "Zulassen" (Allow) on the accent.
/// </summary>
public static class RemotePairPrompt
{
    /// <summary>An existing device layout to offer ("wie &lt;Name&gt;").</summary>
    public sealed record LayoutOption(string Id, string Name);

    /// <summary>One line of the question.</summary>
    public sealed record Line(string Label, string Value);

    private const int TextLimit = 80;

    /// <summary>The lines the dialog shows, with every value made safe to look at.</summary>
    public static IReadOnlyList<Line> Lines(string name, string compare, string via, string form) =>
    [
        new(Loc.T("Gerät (Name vom Gerät)", "Device (name sent by the device)"), Safe(name)),
        new(Loc.T("Art", "Kind"), form switch
        {
            "phone" => Loc.T("Handy", "Phone"),
            "tablet" => "Tablet",
            _ => Loc.T("Unbekannt", "Unknown") + " (" + Safe(form) + ")",
        }),
        new(Loc.T("Gekoppelt über", "Paired with"), via switch
        {
            "qr" => Loc.T("QR-Code", "QR code"),
            "code" => Loc.T("Manueller Code", "Manual code"),
            "cable" => Loc.T("USB-Kabel (von EmberDeck am Handy geöffnet)", "USB cable (opened on the phone by EmberDeck)"),
            _ => Loc.T("Unbekannt", "Unknown") + " (" + Safe(via) + ")",
        }),
        new(Loc.T("Vergleichscode", "Comparison code"), compare is { Length: 6 } && compare.All(char.IsAsciiDigit) ? compare[..3] + " " + compare[3..] : Safe(compare)),
    ];

    /// <summary>The device layouts of the saved profile (profile.deviceLayouts) for a device of <paramref name="form"/>
    /// ("tablet" for a tablet, a phone layout for everything else), at most 8, each with a usable id and name.</summary>
    public static IReadOnlyList<LayoutOption> LayoutsFor(JsonNode? profile, string? form)
    {
        var wanted = form == "tablet" ? "tablet" : "phone";
        return [.. ((profile as JsonObject)?["deviceLayouts"] as JsonArray ?? []).OfType<JsonObject>()
            .Select(l => (Id: Text(l["id"]), Name: Text(l["name"]), Form: Text(l["form"])))
            .Where(l => l.Form == wanted && l.Id is { Length: > 0 and <= 64 } && l.Name is { Length: > 0 })
            .Take(8)
            .Select(l => new LayoutOption(l.Id!, l.Name!))];
    }

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    /// <summary>The layout choices: first a new automatic layout (Id null), then each existing layout by name. Choosing one
    /// shares it: the device uses that very layout, and changes to it show on every device it is assigned to.</summary>
    public static IReadOnlyList<(string? Id, string Label)> LayoutChoices(IReadOnlyList<LayoutOption>? layouts) =>
    [
        (null, Loc.T("Neues automatisches Layout", "New automatic layout")),
        .. (layouts ?? []).Select(l => ((string?)l.Id, Loc.T($"Layout „{Safe(l.Name)}“", $"Layout “{Safe(l.Name)}”"))),
    ];

    /// <summary>The answer: null unless "Zulassen" (Allow) was chosen; "Bedienen" (Control) only when ticked; a layout id
    /// only from the offered choices (anything else = a new automatic layout).</summary>
    public static (RemoteTier Tier, string? LayoutChoice)? Result(bool? allowed, bool control, int layoutIndex, IReadOnlyList<(string? Id, string Label)> choices) =>
        allowed == true
            ? (control ? RemoteTier.Control : RemoteTier.View, layoutIndex >= 0 && layoutIndex < choices.Count ? choices[layoutIndex].Id : null)
            : null;

    /// <summary>Asks on the UI thread; null for "Abbrechen", closing the window or <paramref name="cancelled"/> (the device
    /// left, the server stopped, the time ran out: the window closes by itself).</summary>
    /// <param name="via">"qr", "code" or "cable".</param>
    /// <param name="form">"phone" or "tablet" (from the device's hello).</param>
    /// <param name="layouts">Existing device layouts of the profile to offer.</param>
    public static (RemoteTier Tier, string? LayoutChoice)? Ask(string name, string compare, string via, string form, IReadOnlyList<LayoutOption>? layouts = null,
        CancellationToken cancelled = default) => Ask(name, compare, via, form, layouts, cancelled, static _ => { });

    /// <summary>As above; <paramref name="prepare"/> sees the built question just before it is shown (the tests place it
    /// off screen and answer it).</summary>
    internal static (RemoteTier Tier, string? LayoutChoice)? Ask(string name, string compare, string via, string form, IReadOnlyList<LayoutOption>? layouts,
        CancellationToken cancelled, Action<Dialog> prepare)
    {
        if (cancelled.IsCancellationRequested) return null;
        var owner = Application.Current?.MainWindow is { IsVisible: true } main ? main : null;
        var dialog = Build(name, compare, via, form, layouts, owner);
        var window = dialog.Window;
        prepare(dialog);
        // The device left or the server stopped: the question is void, the window goes (on its own thread).
        using var closeWhenCancelled = cancelled.Register(() => window.Dispatcher.BeginInvoke(() => { if (window.IsVisible) window.Close(); }));
        var allowed = window.ShowDialog();
        return cancelled.IsCancellationRequested ? null : Result(allowed, dialog.Control.IsChecked == true, dialog.LayoutIndex, dialog.Choices);
    }

    /// <summary>The built question and the parts its answer is read from.</summary>
    internal sealed record Dialog(Window Window, Button Allow, Button Cancel, RadioButton View, RadioButton Control,
        IReadOnlyList<RadioButton> Layouts, IReadOnlyList<(string? Id, string Label)> Choices)
    {
        /// <summary>The chosen layout card (-1: none).</summary>
        public int LayoutIndex => Layouts.ToList().FindIndex(card => card.IsChecked == true);
    }

    /// <summary>Builds the question without showing it: a short headline, the comparison code and the device's facts on
    /// one card, the rights and the layouts as choice cards, then "Zulassen" and "Abbrechen" (default and cancel button,
    /// focused when the window opens). <paramref name="colors"/>: EmberDeck's, or Windows' while a contrast theme is on.</summary>
    internal static Dialog Build(string name, string compare, string via, string form, IReadOnlyList<LayoutOption>? layouts, Window? owner,
        NativeDialog.Palette? colors = null)
    {
        colors ??= NativeDialog.Current;
        var window = NativeDialog.Create(Loc.T("Gerät koppeln?", "Pair this device?"), 600, owner, showInTaskbar: owner == null, colors);
        var list = new StackPanel { Margin = new Thickness(24, 20, 24, 22) };
        list.Children.Add(NativeDialog.Words(Loc.T("Ein Gerät möchte EmberDeck anzeigen", "A device wants to show EmberDeck"), 20, colors.Body, FontWeights.SemiBold));
        var intro = NativeDialog.Words(Loc.T("Lass es nur zu, wenn es dein Gerät ist und dort derselbe Vergleichscode steht.",
            "Only allow it if it is your device and it shows the same comparison code."), 14, colors.Muted);
        intro.Margin = new Thickness(0, 4, 0, 16);
        list.Children.Add(intro);
        list.Children.Add(Facts(Lines(name, compare, via, form), colors));

        // Rights: a careful group (the arrows only move the focus, Space or Enter chooses), "Nur ansehen" chosen.
        var view = NativeDialog.ChoiceCard(Loc.T("Nur ansehen", "View only"),
            Loc.T("Zeigt das Dashboard und bedient nichts.", "Shows the dashboard and operates nothing."), "tier", colors);
        var control = NativeDialog.ChoiceCard(Loc.T("Bedienen", "Control"),
            Loc.T("Musik, Lautstärke und Smart Home lassen sich auch vom Gerät aus bedienen.", "Music, volume and smart home can be operated from the device as well."), "tier", colors);
        view.IsChecked = true;
        NativeDialog.RadioGroup([view, control], careful: true);
        var tiers = new Grid();
        tiers.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        tiers.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(10) });
        tiers.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        Grid.SetColumn(control, 2);
        tiers.Children.Add(view);
        tiers.Children.Add(control);
        var rights = NativeDialog.Section(Loc.T("Rechte", "Rights"), tiers, colors);
        rights.Margin = new Thickness(0, 20, 0, 0);
        list.Children.Add(rights);

        // Layout: a new automatic layout (chosen) or an existing one, one card each.
        var choices = LayoutChoices(layouts);
        var cards = choices.Select(choice => NativeDialog.ChoiceCard(choice.Label, null, "layout", colors)).ToList();
        cards[0].IsChecked = true;
        NativeDialog.RadioGroup(cards, careful: false);
        var stack = new StackPanel();
        foreach (var card in cards)
        {
            card.Margin = new Thickness(0, stack.Children.Count == 0 ? 0 : 8, 0, 0);
            stack.Children.Add(card);
        }
        if (choices.Count > 1)
        {
            var shared = NativeDialog.Words(Loc.T("Ein vorhandenes Layout wird geteilt: Änderungen daran zeigen sich auf jedem Gerät, das es nutzt.",
                "An existing layout is shared: changes to it show on every device that uses it."), 13, colors.Muted);
            shared.Margin = new Thickness(0, 8, 0, 0);
            stack.Children.Add(shared);
        }
        var layout = NativeDialog.Section("Layout", stack, colors);
        layout.Margin = new Thickness(0, 20, 0, 0);
        list.Children.Add(layout);

        var confirm = NativeDialog.ActionButton(Loc.T("Zulassen", "Allow"), primary: true, colors);
        var cancel = NativeDialog.ActionButton(Loc.T("Abbrechen", "Cancel"), primary: false, colors);
        cancel.IsDefault = true;
        cancel.IsCancel = true;
        confirm.Margin = new Thickness(0, 0, 10, 0);
        confirm.Click += (_, _) => window.DialogResult = true;
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right };
        buttons.Children.Add(confirm);
        buttons.Children.Add(cancel);
        var footer = new Border { BorderBrush = colors.CardEdge, BorderThickness = new Thickness(0, 1, 0, 0), Padding = new Thickness(24, 16, 24, 20), Child = buttons };
        // The content first (Tab: rights, layout, then the buttons), the buttons always visible below it.
        var root = new Grid();
        root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        root.Children.Add(new ScrollViewer { Content = list, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, IsTabStop = false });
        Grid.SetRow(footer, 1);
        root.Children.Add(footer);
        window.Content = root;
        window.Loaded += (_, _) => cancel.Focus();
        return new Dialog(window, confirm, cancel, view, control, cards, choices);
    }

    /// <summary>The comparison code large on the left, the device's name, kind and way of pairing on the right, on one
    /// calm card. Each value carries its label as its accessible name.</summary>
    private static Border Facts(IReadOnlyList<Line> lines, NativeDialog.Palette colors)
    {
        var codeLabel = Loc.T("Vergleichscode", "Comparison code");
        var code = lines.Single(line => line.Label == codeLabel);
        var grid = new Grid();
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto, MaxWidth = 240 });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        var left = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
        left.Children.Add(NativeDialog.Words(code.Label, 13, colors.Muted));
        var digits = NativeDialog.Words(code.Value, 44, colors.Numerals, FontWeights.SemiBold);
        System.Windows.Documents.Typography.SetNumeralAlignment(digits, FontNumeralAlignment.Tabular);
        AutomationProperties.SetName(digits, code.Label + ": " + code.Value);
        left.Children.Add(digits);
        grid.Children.Add(left);

        var divider = new Border { Width = 1, Background = colors.CardEdge, Margin = new Thickness(20, 0, 20, 0) };
        Grid.SetColumn(divider, 1);
        grid.Children.Add(divider);

        var right = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
        foreach (var line in lines.Where(line => line.Label != codeLabel))
        {
            right.Children.Add(NativeDialog.Words(line.Label, 13, colors.Muted));
            var value = NativeDialog.Words(line.Value, 15, colors.Body);
            value.Margin = new Thickness(0, 1, 0, right.Children.Count < 5 ? 10 : 0);
            AutomationProperties.SetName(value, line.Label + ": " + line.Value);
            right.Children.Add(value);
        }
        Grid.SetColumn(right, 2);
        grid.Children.Add(right);
        return NativeDialog.InfoCard(grid, colors);
    }

    /// <summary>Shortened, then hidden characters shown as [U+XXXX].</summary>
    private static string Safe(string? text)
    {
        text ??= "";
        return LaunchConfirmation.Visible(text.Length > TextLimit ? text[..TextLimit] + "…" : text);
    }
}
