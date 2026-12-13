using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using EmberDeck.Services.Remote;
using Button = System.Windows.Controls.Button;
using ComboBox = System.Windows.Controls.ComboBox;
using FontFamily = System.Windows.Media.FontFamily;
using HorizontalAlignment = System.Windows.HorizontalAlignment;
using Orientation = System.Windows.Controls.Orientation;
using RadioButton = System.Windows.Controls.RadioButton;
using SystemColors = System.Windows.SystemColors;

namespace EmberDeck.Services;

/// <summary>
/// The host's own question before a phone or tablet is paired (E8, SR-09): a native window like
/// <see cref="LaunchConfirmation"/>, never the web interface, so a page cannot answer it. It shows the name the device
/// sent (control, direction and invisible characters as [U+XXXX]), its kind, how it was paired and the comparison code
/// that must match the device's screen. The person chooses the rights ("Nur ansehen" preselected) and the layout (a new
/// automatic layout, or like an existing one). "Abbrechen" (Cancel) is the default button.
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
        CancellationToken cancelled = default)
    {
        if (cancelled.IsCancellationRequested) return null;
        var owner = Application.Current?.MainWindow is { IsVisible: true } main ? main : null;
        var window = new Window
        {
            Title = Loc.T("Gerät koppeln?", "Pair this device?"), Width = 560, SizeToContent = SizeToContent.Height,
            MaxHeight = SystemParameters.WorkArea.Height * 0.9,
            WindowStartupLocation = owner != null ? WindowStartupLocation.CenterOwner : WindowStartupLocation.CenterScreen,
            Owner = owner, Topmost = true, ResizeMode = ResizeMode.NoResize, ShowInTaskbar = owner == null,
            Background = SystemColors.WindowBrush,
        };
        var list = new StackPanel { Margin = new Thickness(20, 16, 20, 8) };
        list.Children.Add(new TextBlock
        {
            Text = Loc.T("Ein Gerät möchte EmberDeck anzeigen. Lass es nur zu, wenn es dein Gerät ist und dort derselbe Vergleichscode steht.",
                "A device wants to show EmberDeck. Only allow it if it is your device and it shows the same comparison code."),
            TextWrapping = TextWrapping.Wrap, FontSize = 14, Margin = new Thickness(0, 0, 0, 12),
        });
        foreach (var line in Lines(name, compare, via, form))
        {
            var compareLine = line.Label == Loc.T("Vergleichscode", "Comparison code");
            list.Children.Add(new TextBlock { Text = line.Label, FontSize = 12, Foreground = SystemColors.GrayTextBrush, Margin = new Thickness(0, 6, 0, 2) });
            var value = new TextBlock { Text = line.Value, TextWrapping = TextWrapping.Wrap, FontSize = compareLine ? 34 : 14 };
            if (compareLine) { value.FontFamily = new FontFamily("Consolas, Courier New"); value.FontWeight = FontWeights.Bold; }
            AutomationProperties.SetName(value, line.Label + ": " + line.Value);
            list.Children.Add(value);
        }

        list.Children.Add(new TextBlock { Text = Loc.T("Rechte", "Rights"), FontSize = 12, Foreground = SystemColors.GrayTextBrush, Margin = new Thickness(0, 14, 0, 4) });
        var view = new RadioButton { Content = Loc.T("Nur ansehen", "View only"), IsChecked = true, GroupName = "tier", MinHeight = 32, VerticalContentAlignment = VerticalAlignment.Center };
        var control = new RadioButton { Content = Loc.T("Bedienen (Musik, Lautstärke, Smart Home)", "Control (music, volume, smart home)"), GroupName = "tier", MinHeight = 32, VerticalContentAlignment = VerticalAlignment.Center };
        list.Children.Add(view);
        list.Children.Add(control);

        var choices = LayoutChoices(layouts);
        list.Children.Add(new TextBlock { Text = "Layout", FontSize = 12, Foreground = SystemColors.GrayTextBrush, Margin = new Thickness(0, 14, 0, 4) });
        var layout = new ComboBox { MinHeight = 36, VerticalContentAlignment = VerticalAlignment.Center };
        foreach (var choice in choices) layout.Items.Add(choice.Label);
        layout.SelectedIndex = 0;
        AutomationProperties.SetName(layout, "Layout");
        list.Children.Add(layout);

        var confirm = new Button { Content = Loc.T("Zulassen", "Allow"), MinWidth = 120, MinHeight = 44, Margin = new Thickness(0, 0, 8, 0) };
        var cancel = new Button { Content = Loc.T("Abbrechen", "Cancel"), MinWidth = 120, MinHeight = 44, IsDefault = true, IsCancel = true };
        confirm.Click += (_, _) => window.DialogResult = true;
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(20, 8, 20, 16) };
        buttons.Children.Add(confirm);
        buttons.Children.Add(cancel);
        var root = new DockPanel();
        DockPanel.SetDock(buttons, Dock.Bottom);
        root.Children.Add(buttons);
        root.Children.Add(new ScrollViewer { Content = list, VerticalScrollBarVisibility = ScrollBarVisibility.Auto });
        window.Content = root;
        window.Loaded += (_, _) => cancel.Focus();
        // The device left or the server stopped: the question is void, the window goes (on its own thread).
        using var closeWhenCancelled = cancelled.Register(() => window.Dispatcher.BeginInvoke(() => { if (window.IsVisible) window.Close(); }));
        var allowed = window.ShowDialog();
        return cancelled.IsCancellationRequested ? null : Result(allowed, control.IsChecked == true, layout.SelectedIndex, choices);
    }

    /// <summary>Shortened, then hidden characters shown as [U+XXXX].</summary>
    private static string Safe(string? text)
    {
        text ??= "";
        return LaunchConfirmation.Visible(text.Length > TextLimit ? text[..TextLimit] + "…" : text);
    }
}
