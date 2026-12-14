using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shapes;
using Binding = System.Windows.Data.Binding;
using Brush = System.Windows.Media.Brush;
using Button = System.Windows.Controls.Button;
using ButtonBase = System.Windows.Controls.Primitives.ButtonBase;
using Color = System.Windows.Media.Color;
using Control = System.Windows.Controls.Control;
using Cursors = System.Windows.Input.Cursors;
using FontFamily = System.Windows.Media.FontFamily;
using GroupBox = System.Windows.Controls.GroupBox;
using HorizontalAlignment = System.Windows.HorizontalAlignment;
using RadioButton = System.Windows.Controls.RadioButton;
using ScrollBar = System.Windows.Controls.Primitives.ScrollBar;
using SystemColors = System.Windows.SystemColors;

namespace EmberDeck.Services;

/// <summary>
/// The look of the host's own dialogs (RemotePairPrompt): EmberDeck's dark surface instead of the light Windows default.
/// The window has the dashboard's background #100e11 and the dark DWM title bar (NativeFrame.Dark); information sits on
/// calm cards (no glass: that belongs to the interface's functional layer only); a choice is a card with a dot like the
/// interface's choice lists (panels.css), the main action uses the accent #ffb47a with its ink #21160d. All sizes are
/// device-independent, so Windows' scaling applies; keyboard focus shows as a ring in the accent colour. While a Windows
/// contrast theme is on, the dialog keeps Windows' own colours and title bar instead (<see cref="Contrast"/>).
/// </summary>
public static class NativeDialog
{
    /// <summary>The colours of a dialog: surfaces, edges, text, the accent with its ink, and whether the title bar is
    /// made dark.</summary>
    public sealed record Palette(Brush Page, Brush Card, Brush CardEdge, Brush Choice, Brush ChoiceEdge, Brush ChoiceHover,
        Brush ChoiceChosen, Brush Dot, Brush Body, Brush Muted, Brush Numerals, Brush Accent, Brush AccentInk, Brush AccentHover,
        Brush AccentPressed, Brush Quiet, Brush QuietEdge, Brush QuietHover, Brush QuietPressed, bool DarkTitleBar);

    /// <summary>The interface's tokens (src/ui/src/styles: base.css, panels.css, shell.css, glass.css; DESIGN_SYSTEM.md):
    /// page #100e11 (also the title bar, NativeFrame.CaptionColor), a choice on --surface #242025 with the edge #51464e and,
    /// chosen, the accent 18 % over it; main text #f3f5fa, secondary text --muted #b6c0d0, large numerals #fff5ee.</summary>
    public static readonly Palette Ember = new(
        Page: Solid(0x10, 0x0e, 0x11), Card: Solid(0x1b, 0x18, 0x1c), CardEdge: Solid(0x34, 0x2e, 0x35),
        Choice: Solid(0x24, 0x20, 0x25), ChoiceEdge: Solid(0x51, 0x46, 0x4e), ChoiceHover: Solid(0x2e, 0x29, 0x2f),
        ChoiceChosen: Solid(0x4b, 0x3b, 0x34), Dot: Solid(0x7d, 0x6f, 0x78),
        Body: Solid(0xf3, 0xf5, 0xfa), Muted: Solid(0xb6, 0xc0, 0xd0), Numerals: Solid(0xff, 0xf5, 0xee),
        Accent: Solid(0xff, 0xb4, 0x7a), AccentInk: Solid(0x21, 0x16, 0x0d), AccentHover: Solid(0xff, 0xc2, 0x84), AccentPressed: Solid(0xff, 0xcf, 0x8c),
        Quiet: Solid(0x1a, 0x18, 0x1b), QuietEdge: Solid(0x3d, 0x39, 0x3f), QuietHover: Solid(0x2a, 0x27, 0x2c), QuietPressed: Solid(0x35, 0x32, 0x38),
        DarkTitleBar: true);

    /// <summary>Windows' contrast colours: window and window text everywhere, the highlight for the chosen card, the main
    /// action and the focus; the title bar stays as the contrast theme draws it.</summary>
    public static Palette Contrast => new(
        Page: SystemColors.WindowBrush, Card: SystemColors.WindowBrush, CardEdge: SystemColors.WindowTextBrush,
        Choice: SystemColors.WindowBrush, ChoiceEdge: SystemColors.WindowTextBrush, ChoiceHover: SystemColors.WindowBrush,
        ChoiceChosen: SystemColors.WindowBrush, Dot: SystemColors.WindowTextBrush,
        Body: SystemColors.WindowTextBrush, Muted: SystemColors.WindowTextBrush, Numerals: SystemColors.WindowTextBrush,
        Accent: SystemColors.HighlightBrush, AccentInk: SystemColors.HighlightTextBrush, AccentHover: SystemColors.HighlightBrush, AccentPressed: SystemColors.HighlightBrush,
        Quiet: SystemColors.WindowBrush, QuietEdge: SystemColors.WindowTextBrush, QuietHover: SystemColors.WindowBrush, QuietPressed: SystemColors.WindowBrush,
        DarkTitleBar: false);

    /// <summary>The palette to use now: Windows' while a contrast theme is on, otherwise EmberDeck's.</summary>
    public static Palette Current => SystemParameters.HighContrast ? Contrast : Ember;

    public static readonly FontFamily Font = new("Segoe UI");

    private static SolidColorBrush Solid(byte r, byte g, byte b)
    {
        var brush = new SolidColorBrush(Color.FromRgb(r, g, b));
        brush.Freeze();
        return brush;
    }

    /// <summary>A dialog window: centred on <paramref name="owner"/> (or the screen without one), above other windows, not
    /// resizable, as high as its content (at most 90 % of the work area); with <see cref="Palette.DarkTitleBar"/> the title
    /// bar turns dark once the window handle exists.</summary>
    public static Window Create(string title, double width, Window? owner, bool showInTaskbar, Palette colors)
    {
        var window = new Window
        {
            Title = title, Width = width, SizeToContent = SizeToContent.Height,
            MaxHeight = SystemParameters.WorkArea.Height * 0.9,
            WindowStartupLocation = owner != null ? WindowStartupLocation.CenterOwner : WindowStartupLocation.CenterScreen,
            Owner = owner, Topmost = true, ResizeMode = ResizeMode.NoResize, ShowInTaskbar = showInTaskbar,
            Background = colors.Page, Foreground = colors.Body, FontFamily = Font, FontSize = 14,
            UseLayoutRounding = true, SnapsToDevicePixels = true,
        };
        if (colors.DarkTitleBar) window.SourceInitialized += (_, _) => NativeFrame.Dark(new WindowInteropHelper(window).Handle);
        // A scroll bar (only when the content is taller than the screen allows) on the page's track.
        window.Resources[typeof(ScrollBar)] = new Style(typeof(ScrollBar))
        {
            Setters = { new Setter(Control.BackgroundProperty, colors.Page), new Setter(Control.BorderBrushProperty, colors.Page) },
        };
        return window;
    }

    /// <summary>A text in the dialog's type scale (never below 12 px), wrapping.</summary>
    public static TextBlock Words(string text, double size, Brush brush, FontWeight? weight = null) => new()
    {
        Text = text, FontSize = Math.Max(12, size), Foreground = brush, FontWeight = weight ?? FontWeights.Normal,
        TextWrapping = TextWrapping.Wrap,
    };

    /// <summary>A calm card for information (nothing to press on it).</summary>
    public static Border InfoCard(UIElement content, Palette colors) => new()
    {
        Background = colors.Card, BorderBrush = colors.CardEdge, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(18),
        Padding = new Thickness(20, 16, 20, 16), Child = content,
    };

    /// <summary>A named group of choices (a screen reader announces its name when the focus enters it).</summary>
    public static GroupBox Section(string header, UIElement content, Palette colors)
    {
        var stack = new FrameworkElementFactory(typeof(StackPanel));
        var top = new FrameworkElementFactory(typeof(ContentPresenter));
        top.SetValue(ContentPresenter.ContentSourceProperty, "Header");
        top.SetValue(FrameworkElement.MarginProperty, new Thickness(0, 0, 0, 8));
        stack.AppendChild(top);
        stack.AppendChild(new FrameworkElementFactory(typeof(ContentPresenter)));
        var section = new GroupBox
        {
            Header = Words(header, 13, colors.Muted, FontWeights.SemiBold), Content = content,
            Template = new ControlTemplate(typeof(GroupBox)) { VisualTree = stack },
        };
        AutomationProperties.SetName(section, header);
        return section;
    }

    /// <summary>A button: <paramref name="primary"/> on the accent (the main action), otherwise quiet with an edge.</summary>
    public static Button ActionButton(string text, bool primary, Palette colors)
    {
        var face = new FrameworkElementFactory(typeof(Border), "face");
        face.SetValue(Border.CornerRadiusProperty, new CornerRadius(14));
        face.SetValue(Border.BorderThicknessProperty, new Thickness(1));
        face.SetValue(Border.BackgroundProperty, primary ? colors.Accent : colors.Quiet);
        face.SetValue(Border.BorderBrushProperty, primary ? colors.Accent : colors.QuietEdge);
        face.SetBinding(Border.PaddingProperty, new Binding { RelativeSource = RelativeSource.TemplatedParent, Path = new PropertyPath(Control.PaddingProperty) });
        var content = new FrameworkElementFactory(typeof(ContentPresenter));
        content.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
        content.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
        content.SetValue(ContentPresenter.RecognizesAccessKeyProperty, true);
        face.AppendChild(content);
        var template = new ControlTemplate(typeof(Button)) { VisualTree = face };
        template.Triggers.Add(When(UIElement.IsMouseOverProperty, true, ("face", Border.BackgroundProperty, primary ? colors.AccentHover : colors.QuietHover)));
        // Pressed lights up instead of shrinking (reduced motion is the default, DESIGN_SYSTEM.md).
        template.Triggers.Add(When(ButtonBase.IsPressedProperty, true, ("face", Border.BackgroundProperty, primary ? colors.AccentPressed : colors.QuietPressed)));
        template.Triggers.Add(When(UIElement.IsEnabledProperty, false, ("face", UIElement.OpacityProperty, 0.4)));
        return new Button
        {
            Content = text, Template = template, FocusVisualStyle = FocusRing(14, colors), Cursor = Cursors.Hand,
            Foreground = primary ? colors.AccentInk : colors.Body, FontSize = 15, FontWeight = FontWeights.SemiBold,
            MinWidth = 132, MinHeight = 48, Padding = new Thickness(20, 10, 20, 10),
        };
    }

    /// <summary>A choice as a card with a dot: <paramref name="title"/> (its accessible name) and an optional
    /// <paramref name="detail"/> underneath (its help text).</summary>
    public static RadioButton ChoiceCard(string title, string? detail, string group, Palette colors)
    {
        var text = new StackPanel();
        text.Children.Add(Words(title, 15, colors.Body, detail != null ? FontWeights.SemiBold : FontWeights.Normal));
        if (detail != null)
        {
            var below = Words(detail, 13, colors.Muted);
            below.Margin = new Thickness(0, 3, 0, 0);
            text.Children.Add(below);
        }
        var card = new RadioButton
        {
            Content = text, GroupName = group, Template = ChoiceTemplate(colors), FocusVisualStyle = FocusRing(14, colors), Cursor = Cursors.Hand,
            MinHeight = 48, Padding = new Thickness(14, 11, 14, 11),
            HorizontalContentAlignment = HorizontalAlignment.Stretch, VerticalContentAlignment = VerticalAlignment.Center,
        };
        AutomationProperties.SetName(card, title);
        if (detail != null) AutomationProperties.SetHelpText(card, detail);
        return card;
    }

    private static ControlTemplate ChoiceTemplate(Palette colors)
    {
        var card = new FrameworkElementFactory(typeof(Border), "card");
        card.SetValue(Border.CornerRadiusProperty, new CornerRadius(14));
        card.SetValue(Border.BorderThicknessProperty, new Thickness(1));
        card.SetValue(Border.BackgroundProperty, colors.Choice);
        card.SetValue(Border.BorderBrushProperty, colors.ChoiceEdge);
        card.SetBinding(Border.PaddingProperty, new Binding { RelativeSource = RelativeSource.TemplatedParent, Path = new PropertyPath(Control.PaddingProperty) });
        var row = new FrameworkElementFactory(typeof(DockPanel));
        var dot = new FrameworkElementFactory(typeof(Grid));
        dot.SetValue(FrameworkElement.WidthProperty, 22.0);
        dot.SetValue(FrameworkElement.HeightProperty, 22.0);
        dot.SetValue(FrameworkElement.MarginProperty, new Thickness(0, 0, 12, 0));
        dot.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
        var ring = new FrameworkElementFactory(typeof(Ellipse), "ring");
        ring.SetValue(Shape.StrokeProperty, colors.Dot);
        ring.SetValue(Shape.StrokeThicknessProperty, 2.0);
        var mark = new FrameworkElementFactory(typeof(Ellipse), "mark");
        mark.SetValue(FrameworkElement.WidthProperty, 10.0);
        mark.SetValue(FrameworkElement.HeightProperty, 10.0);
        mark.SetValue(Shape.FillProperty, colors.Accent);
        mark.SetValue(UIElement.VisibilityProperty, Visibility.Collapsed);
        dot.AppendChild(ring);
        dot.AppendChild(mark);
        var content = new FrameworkElementFactory(typeof(ContentPresenter));
        content.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
        row.AppendChild(dot);
        row.AppendChild(content);
        card.AppendChild(row);
        var template = new ControlTemplate(typeof(RadioButton)) { VisualTree = card };
        template.Triggers.Add(When(UIElement.IsMouseOverProperty, true, ("card", Border.BackgroundProperty, colors.ChoiceHover)));
        template.Triggers.Add(When(ToggleButton.IsCheckedProperty, true,
            ("card", Border.BackgroundProperty, colors.ChoiceChosen), ("card", Border.BorderBrushProperty, colors.Accent),
            ("ring", Shape.StrokeProperty, colors.Accent), ("mark", UIElement.VisibilityProperty, Visibility.Visible)));
        template.Triggers.Add(When(UIElement.IsEnabledProperty, false, ("card", UIElement.OpacityProperty, 0.4)));
        return template;
    }

    private static Trigger When(DependencyProperty property, object value, params (string Target, DependencyProperty Property, object Value)[] sets)
    {
        var trigger = new Trigger { Property = property, Value = value };
        foreach (var (target, set, to) in sets) trigger.Setters.Add(new Setter(set, to, target));
        return trigger;
    }

    /// <summary>The keyboard focus as a 2 px ring in the accent colour, 3 px outside the element (like :focus-visible in
    /// the interface); only for keyboard focus, as Windows shows focus rectangles.</summary>
    private static Style FocusRing(double radius, Palette colors)
    {
        var ring = new FrameworkElementFactory(typeof(Border));
        ring.SetValue(Border.BorderBrushProperty, colors.Accent);
        ring.SetValue(Border.BorderThicknessProperty, new Thickness(2));
        ring.SetValue(Border.CornerRadiusProperty, new CornerRadius(radius + 5));
        ring.SetValue(FrameworkElement.MarginProperty, new Thickness(-5));
        ring.SetValue(UIElement.SnapsToDevicePixelsProperty, true);
        var style = new Style();
        style.Setters.Add(new Setter(Control.TemplateProperty, new ControlTemplate { VisualTree = ring }));
        style.Seal();
        return style;
    }

    /// <summary>
    /// Makes <paramref name="cards"/> one radio group for the keyboard, as in the interface (radioGroup.ts): a single Tab
    /// stop (the chosen card), the arrow keys move to the next or previous card, Home and End to the first and last, Space
    /// and Enter choose the focused card. <paramref name="careful"/> (a choice with consequences, such as a device's rights):
    /// the arrows only move the focus and stop at the ends; otherwise they choose too and go round.
    /// </summary>
    public static void RadioGroup(IReadOnlyList<RadioButton> cards, bool careful)
    {
        void Stops()
        {
            var chosen = Math.Max(0, cards.ToList().FindIndex(card => card.IsChecked == true));
            for (var i = 0; i < cards.Count; i++) cards[i].IsTabStop = i == chosen;
        }
        for (var i = 0; i < cards.Count; i++)
        {
            var index = i;
            cards[i].Checked += (_, _) => Stops();
            cards[i].PreviewKeyDown += (_, e) =>
            {
                if (e.Key == Key.Enter && Keyboard.Modifiers == ModifierKeys.None)
                {
                    // Enter chooses the card; it does not reach the dialog's default button.
                    cards[index].IsChecked = true;
                    e.Handled = true;
                    return;
                }
                if (RadioStep(e.Key, Keyboard.Modifiers, index, cards.Count, careful) is not { } next) return;
                e.Handled = true;
                cards[next].Focus();
                if (!careful) cards[next].IsChecked = true;
            };
        }
        Stops();
    }

    /// <summary>Where a key moves in a group of <paramref name="count"/> cards from <paramref name="current"/>; null when
    /// the key is not for the group (also with Shift, Ctrl or Alt).</summary>
    public static int? RadioStep(Key key, ModifierKeys modifiers, int current, int count, bool careful)
    {
        if (modifiers != ModifierKeys.None || count <= 0) return null;
        if (key == Key.Home) return 0;
        if (key == Key.End) return count - 1;
        int? step = key switch { Key.Right or Key.Down => 1, Key.Left or Key.Up => -1, _ => null };
        if (step is not { } move) return null;
        if (current < 0 || current >= count) return 0;
        return careful ? Math.Clamp(current + move, 0, count - 1) : (current + move + count) % count;
    }
}
