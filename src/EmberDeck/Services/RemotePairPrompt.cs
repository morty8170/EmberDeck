using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;
using System.Windows.Input;
using System.Windows.Shapes;
using EmberDeck.Services.Remote;
using Binding = System.Windows.Data.Binding;
using Button = System.Windows.Controls.Button;
using CheckBox = System.Windows.Controls.CheckBox;
using Control = System.Windows.Controls.Control;
using Cursors = System.Windows.Input.Cursors;
using HorizontalAlignment = System.Windows.HorizontalAlignment;
using RadioButton = System.Windows.Controls.RadioButton;
using ShapePath = System.Windows.Shapes.Path;
using Size = System.Windows.Size;

namespace EmberDeck.Services;

/// <summary>
/// The host's own question before a phone or tablet is paired (E8, SR-09): a native window like
/// <see cref="LaunchConfirmation"/>, never the web interface, so a page cannot answer it. It shows the name the device
/// sent (control, direction and invisible characters as [U+XXXX]), its kind, how it was paired and the comparison code
/// that must match the device's screen. The person ticks what the device may do – every right in the order of the rights
/// model, and "Alle Datenbereiche", preselected from the device defaults (Android app plan, Task 5.2; after the update
/// everything) – and chooses the layout (a new one like the PC, or an existing one). Ticking a right of its own ticks
/// "Bedienen" with it; unticking "Bedienen" unticks them. "Abbrechen" (Cancel) is the default button and has the focus;
/// Enter on a box ticks it instead of answering. In the look of the theme on screen (<see cref="NativeDialog"/>): the
/// comparison code large on a calm card, the rights as boxes, layouts as choice cards, "Zulassen" (Allow) on the accent;
/// a Windows contrast theme keeps its own colours. It never takes more room than the screen it opens on: beside each other
/// on a wide one, so everything is in sight at once on a low panel too, below each other on a narrow one, and what still
/// does not fit scrolls above the buttons.
/// </summary>
public static class RemotePairPrompt
{
    /// <summary>An existing device layout to offer ("wie &lt;Name&gt;").</summary>
    public sealed record LayoutOption(string Id, string Name);

    /// <summary>One line of the question.</summary>
    public sealed record Line(string Label, string Value);

    /// <summary>One box of "Was darf dieses Gerät?": its token (<see cref="RemoteDefaults.SetupTokens"/>, the installer's
    /// words), its name, what it covers and, for "KI-Freigaben", a short note about Wi-Fi.</summary>
    public sealed record Right(string Token, string Label, string Detail, string? Hint = null);

    private const int TextLimit = 80;

    /// <summary>The rights that need "Bedienen" (ticking one ticks it).</summary>
    private static readonly string[] NeedControl = ["haScripts", "launch", "pcActions", "pcControl", "discord", "approvals", "files"];

    /// <summary>The boxes in the order of the rights model (dialog, device settings, installer and setup use the same
    /// words): "Bedienen", "Home-Assistant-Skripte und Szenen", "Programme und Shortcuts starten", "PC-Aktionen",
    /// "PC-Steuerung", "Discord bedienen", "KI-Freigaben", "Dateien an den PC senden", then "Alle Datenbereiche". "Mitteilungen
    /// dieses Handys zeigen" is not asked here: a switch of its own in the device's settings, off for every new device.</summary>
    public static IReadOnlyList<Right> Rights =>
    [
        new("control", Loc.T("Bedienen", "Control"), Loc.T("Musik, Lautstärke, Audiogerät, Sleep-Timer, Smart Home, Aufgaben und Notizen", "Music, volume, audio device, sleep timer, smart home, tasks and notes")),
        new("haScripts", Loc.T("Home-Assistant-Skripte und Szenen", "Home Assistant scripts and scenes"), Loc.T("Skripte und Szenen aus den Smart-Home-Kacheln", "Scripts and scenes from the smart home tiles")),
        new("launch", Loc.T("Programme und Shortcuts starten", "Start programs and shortcuts"),
            Loc.T("Alle Shortcut-Arten, eigene Widgets, Spiele, Musik-Apps, Steam", "Every kind of shortcut, custom widgets, games, music apps, Steam")),
        new("pcActions", Loc.T("PC-Aktionen", "PC actions"),
            Loc.T("Sperren, Energie sparen, Abmelden, Neustart, Herunterfahren, EmberDeck aktualisieren", "Lock, displays off, sleep, hibernate, sign out, restart, shut down, update EmberDeck")),
        new("pcControl", Loc.T("PC-Steuerung", "PC controls"),
            Loc.T("Helligkeit, „Nicht stören“, Energiesparplan, OLED-Schutz, Küchentimer, Fensterwechsler, HDR, Aufnahme",
                "Brightness, “Do not disturb”, power plan, OLED protection, kitchen timer, window switcher, HDR, capture")),
        new("discord", Loc.T("Discord bedienen", "Control Discord"), Loc.T("Mikrofon, Ton, Server und Sprachkanäle ansehen, beitreten oder verlassen", "Microphone, sound, browse servers and voice channels, join or leave")),
        new("approvals", Loc.T("KI-Freigaben", "AI approvals"), Loc.T("Anfragen von Claude Code und Codex annehmen oder ablehnen", "Allow or deny requests from Claude Code and Codex"),
            Loc.T("Im WLAN gehen Befehle und Pfade der Anfragen unverschlüsselt übers Netz.", "Over Wi‑Fi the commands and paths of the requests travel unencrypted.")),
        new("files", Loc.T("Dateien an den PC senden", "Send files to the PC"),
            Loc.T("Fotos und andere Dateien in einen eigenen Ordner", "Photos and other files into a folder of their own")),
        new("data", Loc.T("Alle Datenbereiche", "All data areas"),
            Loc.T("Auch Kalender, Notizen, Fotos, Meldungen, Discord, Steam-Freunde, Fenster", "Also calendar, notes, photos, notifications, Discord, Steam friends, windows")),
    ];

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
            RemotePairVia.Qr => Loc.T("QR-Code", "QR code"),
            RemotePairVia.Code => Loc.T("Manueller Code", "Manual code"),
            RemotePairVia.Cable => Loc.T("USB-Kabel (von EmberDeck am Handy geöffnet)", "USB cable (opened on the phone by EmberDeck)"),
            RemotePairVia.App => Loc.T("EmberDeck-App (USB-Kabel)", "EmberDeck app (USB cable)"),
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

    /// <summary>The layout choices: first a new layout that follows the PC's pages (Id null), then each existing layout by
    /// name. Choosing one shares it: the device uses that very layout, and changes to it show on every device it is assigned
    /// to. The first is named as in the device's settings: "Wie am PC", or "Standardseiten" when the PC itself shows no
    /// dashboard (<paramref name="pcShows"/> false, usage "devices").</summary>
    public static IReadOnlyList<(string? Id, string Label)> LayoutChoices(IReadOnlyList<LayoutOption>? layouts, bool pcShows = true) =>
    [
        (null, pcShows ? Loc.T("Wie am PC", "Same as the PC") : Loc.T("Standardseiten", "Default pages")),
        .. (layouts ?? []).Select(l => ((string?)l.Id, Loc.T($"Layout „{Safe(l.Name)}“", $"Layout “{Safe(l.Name)}”"))),
    ];

    /// <summary>The boxes ticked for <paramref name="defaults"/>: "Bedienen" from that tier on, "Programme und Shortcuts
    /// starten" for the tier, each right of its own, "Alle Datenbereiche" when every area is shared.</summary>
    public static IReadOnlySet<string> Ticked(RemoteDefaults defaults)
    {
        ArgumentNullException.ThrowIfNull(defaults);
        var d = defaults.Normalized();
        var ticked = new HashSet<string>(StringComparer.Ordinal);
        if (d.Tier >= RemoteTier.Control) ticked.Add("control");
        if (d.Tier == RemoteTier.Launch) ticked.Add("launch");
        if (d.HaScripts) ticked.Add("haScripts");
        if (d.PcActions) ticked.Add("pcActions");
        if (d.PcControl) ticked.Add("pcControl");
        if (d.DiscordControl) ticked.Add("discord");
        if (d.AgentApprovals) ticked.Add("approvals");
        if (d.Files) ticked.Add("files");
        if (d.Scopes == RemoteScopes.All) ticked.Add("data");
        return ticked;
    }

    /// <summary>The boxes after <paramref name="token"/> was ticked (<paramref name="on"/>) or unticked: a right of its own
    /// brings "Bedienen" with it; "Bedienen" unticked takes every right of its own with it ("Nur ansehen"); "Alle
    /// Datenbereiche" stands on its own.</summary>
    public static IReadOnlySet<string> Toggle(IReadOnlySet<string> ticked, string token, bool on)
    {
        var next = new HashSet<string>(ticked, StringComparer.Ordinal);
        if (on)
        {
            next.Add(token);
            if (NeedControl.Contains(token)) next.Add("control");
        }
        else
        {
            next.Remove(token);
            if (token == "control") next.ExceptWith(NeedControl);
        }
        return next;
    }

    /// <summary>The answer: null unless "Zulassen" (Allow) was chosen; the rights of the ticked boxes (none ticked: "Nur
    /// ansehen"), with every data area for "Alle Datenbereiche" and otherwise the areas of <paramref name="defaults"/>
    /// (the usual ones when those were all of them), normalized; a box that is no right is ignored; a layout id only from
    /// the offered choices (anything else = a new layout, the first choice).</summary>
    public static (RemoteDefaults Grants, string? LayoutChoice)? Result(bool? allowed, IReadOnlySet<string> ticked, RemoteDefaults defaults, int layoutIndex,
        IReadOnlyList<(string? Id, string Label)> choices)
    {
        ArgumentNullException.ThrowIfNull(ticked);
        ArgumentNullException.ThrowIfNull(defaults);
        if (allowed != true) return null;
        var known = ticked.Where(t => Rights.Any(r => r.Token == t) && t != "data").Append("view");
        var grants = RemoteDefaults.FromSetupTokens(string.Join(",", known)) ?? RemoteDefaults.Conservative;
        var scopes = ticked.Contains("data") ? RemoteScopes.All : defaults.Scopes == RemoteScopes.All ? RemoteScopes.Default : defaults.Scopes;
        return ((grants with { Scopes = scopes }).Normalized(), layoutIndex >= 0 && layoutIndex < choices.Count ? choices[layoutIndex].Id : null);
    }

    /// <summary>Asks on the UI thread, preselected with <paramref name="defaults"/>; null for "Abbrechen", closing the
    /// window or <paramref name="cancelled"/> (the device left, the server stopped, the time ran out: the window closes by
    /// itself).</summary>
    /// <param name="via">"qr", "code", "cable" or "app" (<see cref="RemotePairVia"/>).</param>
    /// <param name="form">"phone" or "tablet" (from the device's hello).</param>
    /// <param name="defaults">The device defaults (remote.json "deviceDefaults").</param>
    /// <param name="layouts">Existing device layouts of the profile to offer.</param>
    /// <param name="pcShows">The PC shows the dashboard too (every usage but "devices"): names the first layout choice.</param>
    public static (RemoteDefaults Grants, string? LayoutChoice)? Ask(string name, string compare, string via, string form, RemoteDefaults defaults,
        IReadOnlyList<LayoutOption>? layouts = null, CancellationToken cancelled = default, bool pcShows = true) =>
        Ask(name, compare, via, form, defaults, layouts, cancelled, static _ => { }, pcShows);

    /// <summary>As above; <paramref name="prepare"/> sees the built question just before it is shown (the tests place it
    /// off screen and answer it).</summary>
    internal static (RemoteDefaults Grants, string? LayoutChoice)? Ask(string name, string compare, string via, string form, RemoteDefaults defaults,
        IReadOnlyList<LayoutOption>? layouts, CancellationToken cancelled, Action<Dialog> prepare, bool pcShows = true)
    {
        if (cancelled.IsCancellationRequested) return null;
        var owner = Application.Current?.MainWindow is { IsVisible: true } main ? main : null;
        var dialog = Build(name, compare, via, form, defaults, layouts, owner, pcShows: pcShows);
        var window = dialog.Window;
        prepare(dialog);
        // The device left or the server stopped: the question is void, the window goes (on its own thread).
        using var closeWhenCancelled = cancelled.Register(() => window.Dispatcher.BeginInvoke(() => { if (window.IsVisible) window.Close(); }));
        var allowed = window.ShowDialog();
        return cancelled.IsCancellationRequested ? null : Result(allowed, dialog.TickedNow, dialog.Defaults, dialog.LayoutIndex, dialog.Choices);
    }

    /// <summary>The built question and the parts its answer is read from: the boxes (in <see cref="Rights"/> order, each
    /// with its token as Tag), the layout cards and their choices, the defaults it was preselected with.</summary>
    internal sealed record Dialog(Window Window, Button Allow, Button Cancel, IReadOnlyList<CheckBox> Rights, IReadOnlyList<RadioButton> Layouts,
        IReadOnlyList<(string? Id, string Label)> Choices, RemoteDefaults Defaults, ScrollViewer Scroll)
    {
        /// <summary>The box of <paramref name="token"/>.</summary>
        public CheckBox Right(string token) => Rights.Single(box => (string)box.Tag == token);

        /// <summary>The tokens of the ticked boxes.</summary>
        public IReadOnlySet<string> TickedNow => Rights.Where(box => box.IsChecked == true).Select(box => (string)box.Tag).ToHashSet(StringComparer.Ordinal);

        /// <summary>The chosen layout card (-1: none).</summary>
        public int LayoutIndex => Layouts.ToList().FindIndex(card => card.IsChecked == true);

        /// <summary>What the question answers now with <paramref name="allowed"/> (true: "Zulassen").</summary>
        public (RemoteDefaults Grants, string? LayoutChoice)? Answer(bool? allowed) => Result(allowed, TickedNow, Defaults, LayoutIndex, Choices);
    }

    /// <summary>The widths of the question: everything beside each other (the boxes in three columns, so all nine are in sight on
    /// a panel 720 px high), below each other, and from where on the boxes then stand in two columns.</summary>
    private const double Wide = 1260, Normal = 760, TwoColumns = 640;

    /// <summary>Builds the question without showing it: a short headline, the comparison code and the device's facts on
    /// one card, "Was darf dieses Gerät?" as boxes in three or two columns (preselected from <paramref name="defaults"/>) with the
    /// note about Wi-Fi, the layouts as choice cards, then "Zulassen" and "Abbrechen" (default and cancel button, focused
    /// when the window opens). <paramref name="colors"/>: the theme's, or Windows' while a contrast theme is on.
    /// <paramref name="room"/>: the work area of the screen it opens on (<see cref="NativeDialog.Room"/>).</summary>
    internal static Dialog Build(string name, string compare, string via, string form, RemoteDefaults defaults, IReadOnlyList<LayoutOption>? layouts, Window? owner,
        NativeDialog.Palette? colors = null, bool pcShows = true, Size? room = null)
    {
        ArgumentNullException.ThrowIfNull(defaults);
        colors ??= NativeDialog.Current;
        var place = room ?? NativeDialog.Room(owner);
        var wide = place.Width >= Wide + 20;
        var window = NativeDialog.Create(Loc.T("Gerät koppeln?", "Pair this device?"), wide ? Wide : Normal, owner, showInTaskbar: owner == null, colors, place);
        var headline = NativeDialog.Words(Loc.T("Ein Gerät möchte EmberDeck anzeigen", "A device wants to show EmberDeck"), 20, colors.Body, FontWeights.SemiBold);
        var intro = NativeDialog.Words(Loc.T("Lass es nur zu, wenn es dein Gerät ist und dort derselbe Vergleichscode steht.",
            "Only allow it if it is your device and it shows the same comparison code."), 14, colors.Muted);
        intro.Margin = new Thickness(0, 4, 0, 16);

        // Rights: one box each in the order of the rights model (row by row, as Tab goes): three columns beside the code, two
        // below it, one on a narrow screen.
        var boxes = Rights.Select(right => CheckCard(right, colors)).ToList();
        var grid = Beside(boxes, wide ? 3 : place.Width >= TwoColumns ? 2 : 1);
        var ticked = Ticked(defaults);
        var syncing = false;
        void Show(IReadOnlySet<string> next)
        {
            syncing = true;
            try { foreach (var box in boxes) box.IsChecked = next.Contains((string)box.Tag); }
            finally { syncing = false; }
        }
        Show(ticked);
        foreach (var box in boxes)
        {
            box.Checked += (_, _) => { if (!syncing) Show(Toggle(Now(), (string)box.Tag, true)); };
            box.Unchecked += (_, _) => { if (!syncing) Show(Toggle(Now(), (string)box.Tag, false)); };
            // Enter ticks the box; it never reaches the dialog's default button ("Abbrechen").
            box.PreviewKeyDown += (_, e) =>
            {
                if (e.Key != Key.Enter || Keyboard.Modifiers != ModifierKeys.None) return;
                box.IsChecked = box.IsChecked != true;
                e.Handled = true;
            };
        }
        IReadOnlySet<string> Now() => boxes.Where(b => b.IsChecked == true).Select(b => (string)b.Tag).ToHashSet(StringComparer.Ordinal);
        var wifi = NativeDialog.Words(Loc.T("Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.",
            "Unencrypted over Wi-Fi – only on your own home network. Safest over the USB cable with the EmberDeck app."), 13, colors.Muted);
        wifi.Margin = new Thickness(0, 10, 0, 0);

        // Layout: a new one like the PC (chosen) or an existing one, one card each beside each other: with the whole width up
        // to five in a row and never more than two rows, otherwise three (two) in a row.
        var choices = LayoutChoices(layouts, pcShows);
        var across = wide ? choices.Count > 5 ? (choices.Count + 1) / 2 : choices.Count : Math.Min(place.Width >= TwoColumns ? 3 : 2, choices.Count);
        var cards = choices.Select(choice => NativeDialog.ChoiceCard(choice.Label, null, "layout", colors)).ToList();
        cards[0].IsChecked = true;
        NativeDialog.RadioGroup(cards, careful: false);
        var shared = choices.Count > 1 ? Loc.T("Ein vorhandenes Layout wird geteilt: Änderungen daran zeigen sich auf jedem Gerät, das es nutzt.",
            "An existing layout is shared: changes to it show on every device that uses it.") : null;
        var layout = NativeDialog.Section("Layout", Beside(cards, across), colors, shared);

        // Who asks on the left, what it may do on the right and, as soon as there is something to choose, the layouts below
        // over the whole width; without that width one below the other.
        var who = new StackPanel();
        who.Children.Add(headline);
        who.Children.Add(intro);
        who.Children.Add(Facts(Lines(name, compare, via, form), colors, upright: wide));
        var may = new StackPanel();
        may.Children.Add(grid);
        var rights = NativeDialog.Section(Loc.T("Was darf dieses Gerät?", "What may this device do?"), may, colors);
        FrameworkElement content;
        if (wide)
        {
            var sides = new Grid { Margin = new Thickness(24, 16, 24, 16) };
            sides.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(358) });
            sides.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(28) });
            sides.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            sides.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            sides.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            sides.Children.Add(who);
            Grid.SetColumn(rights, 2);
            sides.Children.Add(rights);
            if (choices.Count > 1)
            {
                who.Children.Add(wifi);
                layout.Margin = new Thickness(0, 14, 0, 0);
                Grid.SetRow(layout, 1);
                Grid.SetColumnSpan(layout, 3);
                sides.Children.Add(layout);
            }
            else
            {
                may.Children.Add(wifi);
                layout.Margin = new Thickness(0, 20, 0, 0);
                who.Children.Add(layout);
            }
            content = sides;
        }
        else
        {
            may.Children.Add(wifi);
            who.Margin = new Thickness(24, 20, 24, 22);
            rights.Margin = layout.Margin = new Thickness(0, 20, 0, 0);
            who.Children.Add(rights);
            who.Children.Add(layout);
            content = who;
        }

        var confirm = NativeDialog.ActionButton(Loc.T("Zulassen", "Allow"), primary: true, colors);
        var cancel = NativeDialog.ActionButton(Loc.T("Abbrechen", "Cancel"), primary: false, colors);
        cancel.IsDefault = true;
        cancel.IsCancel = true;
        confirm.Click += (_, _) => window.DialogResult = true;
        var scroll = NativeDialog.Fill(window, content, colors, confirm, cancel);
        return new Dialog(window, confirm, cancel, boxes, cards, choices, defaults.Normalized(), scroll);
    }

    /// <summary>Cards of equal weight beside each other, all equally wide and, in a row, equally high; read row by row, as
    /// Tab goes.</summary>
    private static Grid Beside(IReadOnlyList<Control> cards, int columns)
    {
        var grid = new Grid();
        for (var column = 0; column < columns; column++)
        {
            if (column > 0) grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(10) });
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        }
        for (var i = 0; i < cards.Count; i++)
        {
            if (i % columns == 0) grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            cards[i].Margin = new Thickness(0, i < columns ? 0 : 8, 0, 0);
            Grid.SetRow(cards[i], i / columns);
            Grid.SetColumn(cards[i], i % columns * 2);
            grid.Children.Add(cards[i]);
        }
        return grid;
    }

    /// <summary>A right as a box on a card: its name (the accessible name) and what it covers underneath (the help text);
    /// at least 48 px high; ticked, the card and the box take the accent.</summary>
    private static CheckBox CheckCard(Right right, NativeDialog.Palette colors)
    {
        var text = new StackPanel();
        text.Children.Add(NativeDialog.Words(right.Label, 15, colors.Body, FontWeights.SemiBold));
        var below = NativeDialog.Words(right.Detail, 13, colors.Muted);
        below.Margin = new Thickness(0, 3, 0, 0);
        text.Children.Add(below);
        if (right.Hint is { } hint)
        {
            var note = NativeDialog.Words(hint, 12, colors.Muted);
            note.Margin = new Thickness(0, 6, 0, 0);
            note.FontStyle = FontStyles.Italic;
            text.Children.Add(note);
        }
        var box = new CheckBox
        {
            Content = text, Tag = right.Token, Template = CheckTemplate(colors), FocusVisualStyle = FocusRing(colors), Cursor = Cursors.Hand,
            MinHeight = 48, Padding = new Thickness(14, 9, 14, 9),
            HorizontalContentAlignment = HorizontalAlignment.Stretch, VerticalContentAlignment = VerticalAlignment.Top,
        };
        AutomationProperties.SetName(box, right.Label);
        AutomationProperties.SetHelpText(box, right.Hint is { } said ? right.Detail + ". " + said : right.Detail);
        return box;
    }

    private static ControlTemplate CheckTemplate(NativeDialog.Palette colors)
    {
        var card = new FrameworkElementFactory(typeof(Border), "card");
        card.SetValue(Border.CornerRadiusProperty, new CornerRadius(14));
        card.SetValue(Border.BorderThicknessProperty, new Thickness(1));
        card.SetValue(Border.BackgroundProperty, colors.Choice);
        card.SetValue(Border.BorderBrushProperty, colors.ChoiceEdge);
        card.SetBinding(Border.PaddingProperty, new Binding { RelativeSource = RelativeSource.TemplatedParent, Path = new PropertyPath(Control.PaddingProperty) });
        var row = new FrameworkElementFactory(typeof(DockPanel));
        var square = new FrameworkElementFactory(typeof(Border), "box");
        square.SetValue(FrameworkElement.WidthProperty, 22.0);
        square.SetValue(FrameworkElement.HeightProperty, 22.0);
        square.SetValue(FrameworkElement.MarginProperty, new Thickness(0, 1, 12, 0));
        square.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Top);
        square.SetValue(Border.CornerRadiusProperty, new CornerRadius(6));
        square.SetValue(Border.BorderThicknessProperty, new Thickness(2));
        square.SetValue(Border.BorderBrushProperty, colors.Dot);
        square.SetValue(Border.BackgroundProperty, colors.Choice);
        var mark = new FrameworkElementFactory(typeof(ShapePath), "mark");
        mark.SetValue(ShapePath.DataProperty, System.Windows.Media.Geometry.Parse("M 3.5,9 L 7.5,13 L 14.5,5"));
        mark.SetValue(Shape.StrokeProperty, colors.AccentInk);
        mark.SetValue(Shape.StrokeThicknessProperty, 2.4);
        mark.SetValue(Shape.StrokeStartLineCapProperty, System.Windows.Media.PenLineCap.Round);
        mark.SetValue(Shape.StrokeEndLineCapProperty, System.Windows.Media.PenLineCap.Round);
        mark.SetValue(UIElement.VisibilityProperty, Visibility.Collapsed);
        square.AppendChild(mark);
        // Top-aligned, so the box stays beside the name when the other card of the row is taller.
        var content = new FrameworkElementFactory(typeof(ContentPresenter));
        content.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Top);
        row.AppendChild(square);
        row.AppendChild(content);
        card.AppendChild(row);
        var template = new ControlTemplate(typeof(CheckBox)) { VisualTree = card };
        template.Triggers.Add(When(UIElement.IsMouseOverProperty, true, ("card", Border.BackgroundProperty, colors.ChoiceHover)));
        template.Triggers.Add(When(ToggleButton.IsCheckedProperty, true,
            ("card", Border.BackgroundProperty, colors.ChoiceChosen), ("card", Border.BorderBrushProperty, colors.Accent),
            ("box", Border.BackgroundProperty, colors.Accent), ("box", Border.BorderBrushProperty, colors.Accent),
            ("mark", UIElement.VisibilityProperty, Visibility.Visible)));
        template.Triggers.Add(When(UIElement.IsEnabledProperty, false, ("card", UIElement.OpacityProperty, 0.4)));
        return template;
    }

    private static Trigger When(DependencyProperty property, object value, params (string Target, DependencyProperty Property, object Value)[] sets)
    {
        var trigger = new Trigger { Property = property, Value = value };
        foreach (var (target, set, to) in sets) trigger.Setters.Add(new Setter(set, to, target));
        return trigger;
    }

    /// <summary>The keyboard focus as a 2 px ring in the accent colour around the card (as NativeDialog's cards).</summary>
    private static Style FocusRing(NativeDialog.Palette colors)
    {
        var ring = new FrameworkElementFactory(typeof(Border));
        ring.SetValue(Border.BorderBrushProperty, colors.Accent);
        ring.SetValue(Border.BorderThicknessProperty, new Thickness(2));
        ring.SetValue(Border.CornerRadiusProperty, new CornerRadius(19));
        ring.SetValue(FrameworkElement.MarginProperty, new Thickness(-5));
        ring.SetValue(UIElement.SnapsToDevicePixelsProperty, true);
        var style = new Style();
        style.Setters.Add(new Setter(Control.TemplateProperty, new ControlTemplate { VisualTree = ring }));
        style.Seal();
        return style;
    }

    /// <summary>The comparison code large on the left (<paramref name="upright"/>: on top), the device's name, kind and way
    /// of pairing on the right (below it), on one calm card. Each value carries its label as its accessible name.</summary>
    private static Border Facts(IReadOnlyList<Line> lines, NativeDialog.Palette colors, bool upright)
    {
        var codeLabel = Loc.T("Vergleichscode", "Comparison code");
        var code = lines.Single(line => line.Label == codeLabel);
        var grid = new Grid();
        if (upright) for (var row = 0; row < 3; row++) grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        else
        {
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto, MaxWidth = 240 });
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        }
        void Put(UIElement part, int at) { if (upright) Grid.SetRow(part, at); else Grid.SetColumn(part, at); grid.Children.Add(part); }

        var left = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
        left.Children.Add(NativeDialog.Words(code.Label, 13, colors.Muted));
        var digits = NativeDialog.Words(code.Value, 44, colors.Numerals, FontWeights.SemiBold);
        System.Windows.Documents.Typography.SetNumeralAlignment(digits, FontNumeralAlignment.Tabular);
        AutomationProperties.SetName(digits, code.Label + ": " + code.Value);
        left.Children.Add(digits);
        Put(left, 0);
        Put(upright ? new Border { Height = 1, Background = colors.CardEdge, Margin = new Thickness(0, 10, 0, 12) }
            : new Border { Width = 1, Background = colors.CardEdge, Margin = new Thickness(20, 0, 20, 0) }, 1);

        var right = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
        foreach (var line in lines.Where(line => line.Label != codeLabel))
        {
            right.Children.Add(NativeDialog.Words(line.Label, 13, colors.Muted));
            var value = NativeDialog.Words(line.Value, 15, colors.Body);
            value.Margin = new Thickness(0, 1, 0, right.Children.Count < 5 ? 10 : 0);
            AutomationProperties.SetName(value, line.Label + ": " + line.Value);
            right.Children.Add(value);
        }
        Put(right, 2);
        return NativeDialog.InfoCard(grid, colors);
    }

    /// <summary>Shortened, then hidden characters shown as [U+XXXX].</summary>
    private static string Safe(string? text)
    {
        text ??= "";
        return LaunchConfirmation.Visible(text.Length > TextLimit ? text[..TextLimit] + "…" : text);
    }
}
