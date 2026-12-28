using System.Globalization;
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
using Brushes = System.Windows.Media.Brushes;
using Button = System.Windows.Controls.Button;
using ButtonBase = System.Windows.Controls.Primitives.ButtonBase;
using CheckBox = System.Windows.Controls.CheckBox;
using Color = System.Windows.Media.Color;
using Colors = System.Windows.Media.Colors;
using Control = System.Windows.Controls.Control;
using Cursors = System.Windows.Input.Cursors;
using FontFamily = System.Windows.Media.FontFamily;
using GroupBox = System.Windows.Controls.GroupBox;
using HorizontalAlignment = System.Windows.HorizontalAlignment;
using Orientation = System.Windows.Controls.Orientation;
using RadioButton = System.Windows.Controls.RadioButton;
using Screen = System.Windows.Forms.Screen;
using ScrollBar = System.Windows.Controls.Primitives.ScrollBar;
using Size = System.Windows.Size;
using SystemColors = System.Windows.SystemColors;

namespace EmberDeck.Services;

/// <summary>
/// The look of the host's own dialogs (RemotePairPrompt, LaunchConfirmation): they follow the theme on screen. The
/// interface names its colours (command "window.look", <see cref="Follow"/>); until then, and for what it does not name,
/// EmberDeck's dark surface (<see cref="Ember"/>). Whatever arrives, the host keeps every text readable itself
/// (<see cref="From"/>): these questions guard rights and program starts, so no colour may hide a word of them.
/// Information sits on calm cards (no glass: that belongs to the interface's functional layer only); a choice is a card
/// with a dot like the interface's choice lists (panels.css), the main action uses the accent with its ink. A dialog
/// takes no more room than the screen it opens on has (<see cref="Room"/>): the content scrolls, the buttons stay
/// (<see cref="Fill"/>). All sizes are device-independent, so Windows' scaling applies; keyboard focus shows as a ring in
/// the accent colour. While a Windows contrast theme is on, the dialog keeps Windows' own colours and title bar instead
/// (<see cref="Contrast"/>).
/// </summary>
public static class NativeDialog
{
    /// <summary>The colours of a dialog: surfaces, edges, text, the accent with its ink, the scroll bar, whether the title
    /// bar takes them too and whether it is a dark one.</summary>
    public sealed record Palette(SolidColorBrush Page, Brush Card, Brush CardEdge, Brush Choice, SolidColorBrush ChoiceEdge, Brush ChoiceHover,
        Brush ChoiceChosen, Brush Dot, SolidColorBrush Body, Brush Muted, Brush Numerals, Brush Accent, Brush AccentInk, Brush AccentHover,
        Brush AccentPressed, Brush Quiet, Brush QuietEdge, Brush QuietHover, Brush QuietPressed, Brush Bar, bool OwnTitleBar, bool DarkTitleBar);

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
        Bar: Solid(0x7d, 0x6f, 0x78), OwnTitleBar: true, DarkTitleBar: true);

    /// <summary>Windows' contrast colours: window and window text everywhere, the highlight for the chosen card, the main
    /// action and the focus; the title bar stays as the contrast theme draws it.</summary>
    public static Palette Contrast => new(
        Page: SystemColors.WindowBrush, Card: SystemColors.WindowBrush, CardEdge: SystemColors.WindowTextBrush,
        Choice: SystemColors.WindowBrush, ChoiceEdge: SystemColors.WindowTextBrush, ChoiceHover: SystemColors.WindowBrush,
        ChoiceChosen: SystemColors.WindowBrush, Dot: SystemColors.WindowTextBrush,
        Body: SystemColors.WindowTextBrush, Muted: SystemColors.WindowTextBrush, Numerals: SystemColors.WindowTextBrush,
        Accent: SystemColors.HighlightBrush, AccentInk: SystemColors.HighlightTextBrush, AccentHover: SystemColors.HighlightBrush, AccentPressed: SystemColors.HighlightBrush,
        Quiet: SystemColors.WindowBrush, QuietEdge: SystemColors.WindowTextBrush, QuietHover: SystemColors.WindowBrush, QuietPressed: SystemColors.WindowBrush,
        Bar: SystemColors.WindowTextBrush, OwnTitleBar: false, DarkTitleBar: false);

    private static volatile Palette? _theme;

    /// <summary>The palette to use now: Windows' while a contrast theme is on, otherwise the one of the theme on screen, and
    /// EmberDeck's own as long as the interface has not named it.</summary>
    public static Palette Current => SystemParameters.HighContrast ? Contrast : _theme ?? Ember;

    /// <summary>The command "window.look": the interface names the colours of the theme on screen (nativeLook.ts) whenever
    /// they change – the ground of its own dialogs, main and secondary text, the accent, each as #rrggbb. Anything else is
    /// an invalid request and changes nothing.</summary>
    public static bool Follow(JsonNode args)
    {
        _theme = From(Hex(args, "page"), Hex(args, "ink"), Hex(args, "muted"), Hex(args, "accent"));
        return true;
    }

    private static Color Hex(JsonNode args, string field)
    {
        var text = Arg.Str(args, field);
        return text.Length == 7 && text[0] == '#' && uint.TryParse(text.AsSpan(1), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var rgb)
            ? Color.FromRgb((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb) : throw Arg.Invalid(field);
    }

    /// <summary>The palette of a theme from its four colours, mixed like the interface's own dialogs (dashboard.css,
    /// panels.css): cards and choices a step from the ground towards the text, a chosen card towards the accent. The colours
    /// come from the web interface, so nothing here trusts them: every text keeps at least 4.5:1 on every surface it can
    /// stand on, marks and edges that carry a meaning at least 3:1, whatever was named.</summary>
    public static Palette From(Color page, Color ink, Color muted, Color accent)
    {
        // Text that could not be read well on this ground becomes black or white: one of them always reaches 4.5:1.
        if (Ratio(ink, page) < 7 && Best(page) is var best && Ratio(best, page) > Ratio(ink, page)) ink = best;
        // A surface stays the ground itself where the step would cost the text its contrast.
        Color On(Color ground, Color over, double amount) => Mix(ground, over, amount) is var mixed && Ratio(ink, mixed) >= 4.5 ? mixed : page;
        Color card = On(page, ink, .04), choice = On(page, ink, .07), hover = On(choice, accent, .14), chosen = On(page, accent, .15), pressed = On(page, ink, .16);
        Color[] grounds = [page, card, choice, hover, chosen];
        muted = Readable(muted, ink, 4.5, grounds);
        accent = Readable(accent, ink, 3, grounds);
        var accentInk = Color.FromRgb(0x21, 0x16, 0x0d);
        if (Ratio(accentInk, accent) < 4.5) accentInk = Best(accent);
        // Under the pointer the accent moves away from its ink, so the word on it only gets clearer.
        var away = Light(accentInk) < Light(accent) ? Colors.White : Colors.Black;
        var mark = Readable(Mix(page, ink, .42), ink, 3, grounds);
        return new Palette(
            Page: Solid(page), Card: Solid(card), CardEdge: Solid(Mix(page, ink, .14)),
            Choice: Solid(choice), ChoiceEdge: Solid(Mix(page, ink, .22)), ChoiceHover: Solid(hover), ChoiceChosen: Solid(chosen), Dot: Solid(mark),
            Body: Solid(ink), Muted: Solid(muted), Numerals: Solid(ink),
            Accent: Solid(accent), AccentInk: Solid(accentInk), AccentHover: Solid(Mix(accent, away, .16)), AccentPressed: Solid(Mix(accent, away, .3)),
            Quiet: Solid(choice), QuietEdge: Solid(Mix(page, ink, .22)), QuietHover: Solid(hover), QuietPressed: Solid(pressed),
            Bar: Solid(mark), OwnTitleBar: true, DarkTitleBar: Light(page) < .18);
    }

    /// <summary>The colour, moved towards <paramref name="ink"/> until it stands out from every ground.</summary>
    private static Color Readable(Color color, Color ink, double least, Color[] grounds)
    {
        for (var step = 0; step < 10; step++)
            if (Mix(color, ink, step / 10d) is var mixed && grounds.All(ground => Ratio(mixed, ground) >= least)) return mixed;
        return ink;
    }

    /// <summary>Black or white, whichever reads better on this ground.</summary>
    private static Color Best(Color ground) => Ratio(Colors.White, ground) >= Ratio(Colors.Black, ground) ? Colors.White : Colors.Black;

    /// <summary>color-mix(in srgb, <paramref name="ground"/>, <paramref name="over"/> <paramref name="amount"/>).</summary>
    private static Color Mix(Color ground, Color over, double amount)
    {
        byte Part(byte from, byte to) => (byte)Math.Round(from + (to - from) * amount);
        return Color.FromRgb(Part(ground.R, over.R), Part(ground.G, over.G), Part(ground.B, over.B));
    }

    /// <summary>The contrast of two colours after WCAG 2 (1 to 21), as in the interface (color.ts).</summary>
    internal static double Ratio(Color a, Color b) => (Math.Max(Light(a), Light(b)) + .05) / (Math.Min(Light(a), Light(b)) + .05);
    private static double Light(Color color)
    {
        static double Linear(byte part) => part / 255d is var c && c <= .04045 ? c / 12.92 : Math.Pow((c + .055) / 1.055, 2.4);
        return .2126 * Linear(color.R) + .7152 * Linear(color.G) + .0722 * Linear(color.B);
    }

    public static readonly FontFamily Font = new("Segoe UI");

    private static SolidColorBrush Solid(byte r, byte g, byte b) => Solid(Color.FromRgb(r, g, b));
    private static SolidColorBrush Solid(Color color)
    {
        var brush = new SolidColorBrush(color);
        brush.Freeze();
        return brush;
    }

    /// <summary>What a dialog leaves free of its screen, on every side.</summary>
    private const double Around = 8;

    /// <summary>The room for a dialog in device-independent pixels: the work area of the screen it opens on. That is its
    /// owner's – the small screen beside the PC, not the main one –, or without an owner the one with the mouse, as WPF
    /// centres such a window.</summary>
    public static Size Room(Window? owner)
    {
        var area = ScreenOf(owner).WorkingArea;
        var scale = MonitorService.ScaleOf(area.X + area.Width / 2, area.Y + area.Height / 2);
        return new Size(area.Width / scale, area.Height / scale);
    }

    private static Screen ScreenOf(Window? owner) => owner != null && new WindowInteropHelper(owner).Handle is var handle && handle != IntPtr.Zero
        ? Screen.FromHandle(handle) : Screen.FromPoint(System.Windows.Forms.Cursor.Position);

    /// <summary>A dialog window: centred on <paramref name="owner"/> (or the screen without one), above other windows, not
    /// resizable, as high as its content but never larger than <paramref name="room"/>; with <see cref="Palette.OwnTitleBar"/>
    /// the title bar takes the dialog's colours once the window handle exists.</summary>
    public static Window Create(string title, double width, Window? owner, bool showInTaskbar, Palette colors, Size room)
    {
        var window = new Window
        {
            Title = title, SizeToContent = SizeToContent.Height,
            WindowStartupLocation = owner != null ? WindowStartupLocation.CenterOwner : WindowStartupLocation.CenterScreen,
            Owner = owner, Topmost = true, ResizeMode = ResizeMode.NoResize, ShowInTaskbar = showInTaskbar,
            Background = colors.Page, Foreground = colors.Body, FontFamily = Font, FontSize = 14,
            UseLayoutRounding = true, SnapsToDevicePixels = true,
        };
        void Limit(Size to)
        {
            window.MaxWidth = Math.Max(320, to.Width - 2 * Around);
            window.MaxHeight = Math.Max(240, to.Height - 2 * Around);
            window.Width = Math.Min(width, window.MaxWidth);
        }
        Limit(room);
        window.SourceInitialized += (_, _) =>
        {
            var handle = new WindowInteropHelper(window).Handle;
            if (colors.OwnTitleBar) NativeFrame.Caption(handle, colors.DarkTitleBar, ColorRef(colors.Page), ColorRef(colors.Body), ColorRef(colors.ChoiceEdge));
            // WPF has placed the window by now, but with the size it had on the screen it was made on. Centred again with the
            // size it has here, whose scaling may be another one, before it shows.
            if (window.WindowStartupLocation == WindowStartupLocation.Manual) return;
            var over = owner is { WindowState: not WindowState.Minimized } ? new WindowInteropHelper(owner).Handle : IntPtr.Zero;
            NativeFrame.Center(handle, over, (owner != null ? ScreenOf(owner) : Screen.FromHandle(handle)).WorkingArea);
        };
        // Carried to a screen with another scaling: as large as that one allows.
        window.DpiChanged += (_, _) => { if (window.WindowStartupLocation != WindowStartupLocation.Manual) Limit(Room(window)); };
        window.ContentRendered += (_, _) =>
        {
            if (window.WindowStartupLocation != WindowStartupLocation.Manual) NativeFrame.KeepOn(new WindowInteropHelper(window).Handle, ScreenOf(window).WorkingArea);
        };
        return window;
    }

    private static int ColorRef(SolidColorBrush brush) => WindowFrame.ColorRef(brush.Color.R, brush.Color.G, brush.Color.B);

    /// <summary>Fills a dialog. On a screen too low for <paramref name="content"/> it scrolls – with a finger anywhere on it,
    /// the wheel, Page up and Page down from every place, or the slim bar at its side –, while the buttons below always stay
    /// in sight. The last button gets the focus.</summary>
    public static ScrollViewer Fill(Window window, FrameworkElement content, Palette colors, params Button[] buttons) => Fill(window, content, colors, null, buttons);

    /// <param name="beside">Stands on the left of the answers, or above them where both do not fit into one line; always in sight, too.</param>
    public static ScrollViewer Fill(Window window, FrameworkElement content, Palette colors, FrameworkElement? beside, Button[] buttons)
    {
        var scroll = new ScrollViewer
        {
            Content = content, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, PanningMode = PanningMode.VerticalOnly,
            Focusable = false, IsTabStop = false,
            // Not empty: the finger and the wheel also count between the cards.
            Background = Brushes.Transparent,
        };
        scroll.Resources[typeof(ScrollBar)] = SlimBar(colors);
        // A tap counts at once instead of waiting for a long press, and at the end of the content the window stays where it is.
        Stylus.SetIsPressAndHoldEnabled(scroll, false);
        scroll.ManipulationBoundaryFeedback += (_, e) => e.Handled = true;
        window.PreviewKeyDown += (_, e) =>
        {
            if (Keyboard.Modifiers != ModifierKeys.None || e.Key is not (Key.PageUp or Key.PageDown)) return;
            if (e.Key == Key.PageUp) scroll.PageUp(); else scroll.PageDown();
            e.Handled = true;
        };
        window.MouseWheel += (_, e) => scroll.ScrollToVerticalOffset(scroll.VerticalOffset - e.Delta);

        var row = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right };
        foreach (var button in buttons)
        {
            button.Margin = new Thickness(row.Children.Count == 0 ? 0 : 10, 0, 0, 0);
            row.Children.Add(button);
        }
        var footer = new Border { BorderBrush = colors.CardEdge, BorderThickness = new Thickness(0, 1, 0, 0), Padding = new Thickness(24, 12, 24, 14), Child = row };
        if (beside != null)
        {
            var line = new BesideOrAbove();
            footer.Child = line;
            line.Children.Add(beside);
            line.Children.Add(row);
        }
        // The content first (Tab goes through it, then to the buttons), the buttons always visible below it.
        var root = new Grid();
        root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        root.Children.Add(scroll);
        Grid.SetRow(footer, 1);
        root.Children.Add(footer);
        window.Content = root;
        window.Loaded += (_, _) => buttons[^1].Focus();
        return scroll;
    }

    /// <summary>Two parts in one line, the first on the left and the second on the right, or below each other where the line is too
    /// short for the words in it.</summary>
    private sealed class BesideOrAbove : System.Windows.Controls.Panel
    {
        private const double Gap = 10;
        private bool _beside;
        protected override Size MeasureOverride(Size room)
        {
            foreach (UIElement part in InternalChildren) part.Measure(new Size(double.PositiveInfinity, room.Height));
            Size first = InternalChildren[0].DesiredSize, second = InternalChildren[1].DesiredSize;
            _beside = first.Width + Gap + second.Width <= room.Width;
            if (_beside) return new Size(first.Width + Gap + second.Width, Math.Max(first.Height, second.Height));
            foreach (UIElement part in InternalChildren) part.Measure(room);
            return new Size(Math.Max(InternalChildren[0].DesiredSize.Width, InternalChildren[1].DesiredSize.Width), InternalChildren[0].DesiredSize.Height + InternalChildren[1].DesiredSize.Height);
        }
        protected override Size ArrangeOverride(Size room)
        {
            UIElement first = InternalChildren[0], second = InternalChildren[1];
            if (_beside)
            {
                first.Arrange(new Rect(0, 0, first.DesiredSize.Width, room.Height));
                second.Arrange(new Rect(Math.Max(0, room.Width - second.DesiredSize.Width), 0, second.DesiredSize.Width, room.Height));
            }
            else
            {
                first.Arrange(new Rect(0, 0, room.Width, first.DesiredSize.Height));
                second.Arrange(new Rect(0, first.DesiredSize.Height, room.Width, second.DesiredSize.Height));
            }
            return room;
        }
    }

    /// <summary>A slim scroll bar in the dialog's colours instead of Windows' light one: only the thumb shows; a click
    /// beside it goes a page on.</summary>
    private static Style SlimBar(Palette colors)
    {
        var track = new FrameworkElementFactory(typeof(SlimTrack), "PART_Track");
        var ground = new FrameworkElementFactory(typeof(Border));
        ground.SetValue(Border.BackgroundProperty, Brushes.Transparent);
        ground.AppendChild(track);
        return new Style(typeof(ScrollBar))
        {
            Setters =
            {
                new Setter(FrameworkElement.WidthProperty, 14.0), new Setter(FrameworkElement.MinWidthProperty, 14.0),
                new Setter(Control.ForegroundProperty, colors.Bar),
                new Setter(Control.TemplateProperty, new ControlTemplate(typeof(ScrollBar)) { VisualTree = ground }),
            },
        };
    }

    /// <summary>The moving parts of <see cref="SlimBar"/>; the thumb is drawn in the bar's foreground.</summary>
    public sealed class SlimTrack : Track
    {
        public SlimTrack()
        {
            IsDirectionReversed = true;
            var line = new FrameworkElementFactory(typeof(Border));
            line.SetValue(FrameworkElement.WidthProperty, 6.0);
            line.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            line.SetValue(Border.CornerRadiusProperty, new CornerRadius(3));
            line.SetBinding(Border.BackgroundProperty, new Binding { RelativeSource = new RelativeSource(RelativeSourceMode.FindAncestor, typeof(ScrollBar), 1), Path = new PropertyPath(Control.ForegroundProperty) });
            Thumb = new Thumb { Template = new ControlTemplate(typeof(Thumb)) { VisualTree = Empty(line) } };
            DecreaseRepeatButton = Page(ScrollBar.PageUpCommand);
            IncreaseRepeatButton = Page(ScrollBar.PageDownCommand);
        }
        private static RepeatButton Page(RoutedCommand command) =>
            new() { Command = command, Focusable = false, IsTabStop = false, Template = new ControlTemplate(typeof(RepeatButton)) { VisualTree = Empty() } };
        /// <summary>Nothing to see, but there for the pointer.</summary>
        private static FrameworkElementFactory Empty(FrameworkElementFactory? inside = null)
        {
            var ground = new FrameworkElementFactory(typeof(Border));
            ground.SetValue(Border.BackgroundProperty, Brushes.Transparent);
            if (inside != null) ground.AppendChild(inside);
            return ground;
        }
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

    /// <summary>A named group of choices (a screen reader announces its name when the focus enters it, and
    /// <paramref name="about"/>, a sentence on the choice that stands behind its title, as the help text).</summary>
    public static GroupBox Section(string header, UIElement content, Palette colors, string? about = null)
    {
        var title = Words(header, 13, colors.Muted, FontWeights.SemiBold);
        if (about != null) title.Inlines.Add(new System.Windows.Documents.Run("   " + about) { FontWeight = FontWeights.Normal });
        var stack = new FrameworkElementFactory(typeof(StackPanel));
        var top = new FrameworkElementFactory(typeof(ContentPresenter));
        top.SetValue(ContentPresenter.ContentSourceProperty, "Header");
        top.SetValue(FrameworkElement.MarginProperty, new Thickness(0, 0, 0, 8));
        stack.AppendChild(top);
        stack.AppendChild(new FrameworkElementFactory(typeof(ContentPresenter)));
        var section = new GroupBox
        {
            Header = title, Content = content,
            Template = new ControlTemplate(typeof(GroupBox)) { VisualTree = stack },
        };
        AutomationProperties.SetName(section, header);
        if (about != null) AutomationProperties.SetHelpText(section, about);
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

    /// <summary>A box to tick on a line of its own, without a card: a small choice beside the answers. A finger's size.</summary>
    public static CheckBox CheckLine(string text, Palette colors)
    {
        var line = new FrameworkElementFactory(typeof(DockPanel));
        line.SetValue(System.Windows.Controls.Panel.BackgroundProperty, Brushes.Transparent); // the gap between box and words counts, too
        var square = new FrameworkElementFactory(typeof(Border), "box");
        square.SetValue(FrameworkElement.WidthProperty, 22.0);
        square.SetValue(FrameworkElement.HeightProperty, 22.0);
        square.SetValue(FrameworkElement.MarginProperty, new Thickness(0, 0, 10, 0));
        square.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
        square.SetValue(Border.CornerRadiusProperty, new CornerRadius(6));
        square.SetValue(Border.BorderThicknessProperty, new Thickness(2));
        square.SetValue(Border.BorderBrushProperty, colors.Dot);
        square.SetValue(Border.BackgroundProperty, colors.Choice);
        var mark = new FrameworkElementFactory(typeof(System.Windows.Shapes.Path), "mark");
        mark.SetValue(System.Windows.Shapes.Path.DataProperty, Geometry.Parse("M 3.5,9 L 7.5,13 L 14.5,5"));
        mark.SetValue(Shape.StrokeProperty, colors.AccentInk);
        mark.SetValue(Shape.StrokeThicknessProperty, 2.4);
        mark.SetValue(Shape.StrokeStartLineCapProperty, PenLineCap.Round);
        mark.SetValue(Shape.StrokeEndLineCapProperty, PenLineCap.Round);
        mark.SetValue(UIElement.VisibilityProperty, Visibility.Collapsed);
        square.AppendChild(mark);
        var words = new FrameworkElementFactory(typeof(ContentPresenter));
        words.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
        line.AppendChild(square);
        line.AppendChild(words);
        var template = new ControlTemplate(typeof(CheckBox)) { VisualTree = line };
        template.Triggers.Add(When(UIElement.IsMouseOverProperty, true, ("box", Border.BorderBrushProperty, colors.Accent)));
        template.Triggers.Add(When(ToggleButton.IsCheckedProperty, true, ("box", Border.BackgroundProperty, colors.Accent),
            ("box", Border.BorderBrushProperty, colors.Accent), ("mark", UIElement.VisibilityProperty, Visibility.Visible)));
        var box = new CheckBox
        {
            Content = Words(text, 15, colors.Body), Template = template, FocusVisualStyle = FocusRing(6, colors), Cursor = Cursors.Hand,
            MinHeight = 48, HorizontalAlignment = HorizontalAlignment.Left,
        };
        AutomationProperties.SetName(box, text);
        return box;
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
