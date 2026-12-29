using System.Globalization;
using System.Reflection;
using System.Runtime.ExceptionServices;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Documents;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Steps;
using Color = System.Windows.Media.Color;
using Drawing = System.Drawing;
using Size = System.Windows.Size;

namespace EmberDeck.Tests;

/// <summary>
/// The questions the host asks in windows of its own – before a phone is paired (RemotePairPrompt), before something from a
/// profile starts (LaunchConfirmation) – on every kind of screen and in every theme: never larger than the screen they open
/// on, the answers always in sight, everything else reachable with a finger, the wheel and the keyboard, no word cut off,
/// and every text readable whatever colours the interface names. The windows are laid out without being shown (one that is
/// shown for real: RemotePairPromptTests). They read the host's language, which these tests switch, so nothing runs beside
/// them.
/// Set EMBERDECK_DIALOG_PICTURES to a folder to get a picture of every one as well.
/// </summary>
[Collection("Desktop windows")]
public sealed class NativeDialogTests
{
    /// <summary>What the title bar and the borders take of a window (Windows 11 at 100 %, generously).</summary>
    private const double FrameWidth = 16, FrameHeight = 39;

    /// <summary>Work areas in device-independent pixels: small panels beside the PC, lying and standing, usual monitors, and
    /// what strong scaling leaves of them.</summary>
    private static readonly Size[] Rooms =
    [
        new(1540, 720), new(1920, 720), new(1920, 480), new(1280, 480), new(1280, 720), new(1024, 600), new(800, 480), new(800, 432),
        new(480, 800), new(600, 1024), new(1080, 1920), new(480, 1920), new(1920, 1032), new(1536, 816), new(960, 492), new(3440, 1392),
    ];

    /// <summary>The colours the interface names in some of its themes (page, text, secondary text, accent).</summary>
    private static readonly (string Name, string Page, string Ink, string Muted, string Accent)[] Looks =
    [
        ("ember", "#201f2a", "#fff8f1", "#ccc6d0", "#ffb47a"), ("xmas", "#1c362c", "#fff8f1", "#cfdcd4", "#f2c469"),
        ("light", "#fbf6ec", "#241e27", "#5c5348", "#166039"), ("flat", "#100f10", "#fff8f1", "#b6c0d0", "#ffb47a"),
    ];

    /// <summary>As many layouts as the question offers, and the same with a name nobody would expect.</summary>
    private static readonly RemotePairPrompt.LayoutOption[] Many =
        [.. new[] { "Küche", "Nachttisch", "Sofa", "Büro", "Unterwegs", "Werkstatt", "Gästezimmer", "Musik" }.Select((name, i) => new RemotePairPrompt.LayoutOption("layout-" + i, name))];
    private static readonly RemotePairPrompt.LayoutOption[] LongName =
        [.. Many.Select((layout, i) => i == 2 ? layout with { Name = "Ein ziemlich langer Name für ein Layout im Wohnzimmer" } : layout)];

    private static NativeDialog.Palette Palette(string page, string ink, string muted, string accent) => NativeDialog.From(Hex(page), Hex(ink), Hex(muted), Hex(accent));
    private static Color Hex(string text) => (Color)ColorConverter.ConvertFromString(text);
    private static Color Of(Brush brush) => ((SolidColorBrush)brush).Color;

    [Fact]
    public void The_pairing_question_fits_every_screen_in_both_languages()
    {
        var problems = new List<string>();
        var looks = Looks.Select(l => (l.Name, Colors: Palette(l.Page, l.Ink, l.Muted, l.Accent))).ToArray();
        InBothLanguages(language =>
        {
            for (var i = 0; i < Rooms.Length; i++)
                foreach (var layouts in new[] { [], Many[..1], Many[..3], Many, LongName })
                {
                    var room = Rooms[i];
                    var (theme, colors) = looks[(i + layouts.Length) % looks.Length];
                    var page = $"pair-{room.Width:0}x{room.Height:0}-{(layouts == LongName ? "long" : layouts.Length)}-{language}-{theme}";
                    var dialog = RemotePairPrompt.Build("Demo-Pixel im Wohnzimmer", "480903", RemotePairVia.App, "phone", RemoteDefaults.Everything, layouts, owner: null, colors, room: room);
                    try
                    {
                        problems.AddRange(Check(page, dialog.Window, dialog.Scroll, dialog.Allow, dialog.Cancel, room).Select(p => page + ": " + p));
                        // A panel as low as 720 px shows the whole question at once when it is wide enough: nothing to look for.
                        if (layouts != LongName && room.Width >= 1280 && room.Height >= 720 && dialog.Scroll.ScrollableHeight > 0.5)
                            problems.Add($"{page}: {dialog.Scroll.ScrollableHeight:0} px to scroll on a screen with room for everything");
                        // The layouts stand beside each other, equally wide: over the whole width never in more than two rows.
                        var root = (FrameworkElement)dialog.Window.Content;
                        var places = dialog.Layouts.Select(card => card.TransformToAncestor(root).TransformBounds(new Rect(card.RenderSize))).ToList();
                        var inRows = places.GroupBy(place => Math.Round(place.Top)).Count();
                        if (inRows > (room.Width >= 1280 ? 2 : room.Width >= 640 ? 3 : 5)) problems.Add($"{page}: the layouts take {inRows} rows");
                        if (layouts.Length > 0 && inRows == places.Count) problems.Add($"{page}: the layouts stand below each other");
                        if (places.Max(place => place.Width) - places.Min(place => place.Width) > 1) problems.Add($"{page}: the layouts are not equally wide");
                    }
                    finally { dialog.Window.Close(); }
                }
        });
        Assert.True(problems.Count == 0, $"{problems.Count} problems:\n" + string.Join("\n", problems.Take(60)));
    }

    [Fact]
    public void The_question_before_a_start_fits_every_screen_too()
    {
        // The longest it can get: a chain whose steps carry long paths, one with a character that hides.
        var steps = new JsonArray();
        for (var i = 0; i < 12; i++)
            steps.Add(new JsonObject
            {
                ["type"] = "app", ["target"] = @"C:\Program Files\A rather long company folder name\Another folder\tool" + (i == 11 ? "\u202E" : "") + ".exe",
                ["arguments"] = "--profile \"Evening\" --output C:\\Data\\Export", ["workingDirectory"] = @"C:\Program Files\A rather long company folder name",
            });
        var rows = LaunchConfirmation.Rows(new JsonObject { ["label"] = "Abend", ["steps"] = steps });
        // The person's own switch (with the box), a file, both, and a game (no reason of its own).
        var foreign = Step.Parse(JsonNode.Parse("""{"type":"url","target":"https://example.com/"}"""));
        StepQuestion?[] reasons = [new(true, [], false), new(false, [foreign], true), new(true, [foreign], false), null];
        var few = LaunchConfirmation.GameRows("Lantern Woods", @"D:\Games\Lantern Woods\lantern.exe");
        var problems = new List<string>();
        InBothLanguages(language =>
        {
            for (var i = 0; i < Rooms.Length; i++)
                foreach (var shown in new[] { rows, few })
                {
                    var room = Rooms[i];
                    var look = Looks[i % Looks.Length];
                    var why = shown == few ? null : reasons[(i / 2) % 3];
                    var page = $"start-{room.Width:0}x{room.Height:0}-{shown.Count}-{language}-{look.Name}";
                    var dialog = LaunchConfirmation.Build(Loc.T("Aktion ausführen?", "Run action?"), shown, owner: null, Palette(look.Page, look.Ink, look.Muted, look.Accent), room, why);
                    try
                    {
                        // Paths have no place to break between words: they wrap anywhere, so only the other texts are asked for whole words.
                        problems.AddRange(Check(page, dialog.Window, dialog.Scroll, dialog.Run, dialog.Cancel, room).Select(p => page + ": " + p));
                        if (shown == few && room.Height >= 720 && dialog.Scroll.ScrollableHeight > 0.5) problems.Add($"{page}: {dialog.Scroll.ScrollableHeight:0} px to scroll");
                        Assert.Equal(why is { EveryTime: true }, dialog.Stop != null);
                        if (dialog.Stop is { } stop)
                        {
                            // Empty, a finger's size, wholly in sight and beside or above the answers, never under them.
                            Assert.False(stop.IsChecked);
                            var root = (FrameworkElement)dialog.Window.Content;
                            Rect Place(FrameworkElement part) => part.TransformToAncestor(root).TransformBounds(new Rect(part.RenderSize));
                            // Side by side they may touch.
                            bool Covers(Rect one, Rect other) { one.Intersect(other); return !one.IsEmpty && one.Width > 1 && one.Height > 1; }
                            if (!new Rect(root.RenderSize).Contains(Place(stop)) || stop.ActualHeight < 44) problems.Add($"{page}: the box stands at {Place(stop)}");
                            if (Covers(Place(stop), Place(dialog.Run)) || Covers(Place(stop), Place(dialog.Cancel))) problems.Add($"{page}: the box covers an answer");
                        }
                        Assert.True(dialog.Cancel.IsDefault && dialog.Cancel.IsCancel);
                        Assert.False(dialog.Run.IsDefault || dialog.Run.IsCancel);
                    }
                    finally { dialog.Window.Close(); }
                }
        });
        Assert.True(problems.Count == 0, $"{problems.Count} problems:\n" + string.Join("\n", problems.Take(60)));

        // What disguises a path still stands out, in every theme on the same ground.
        Sta(() =>
        {
            var dialog = LaunchConfirmation.Build("Test", rows, owner: null, NativeDialog.Ember, new Size(1920, 1032));
            var marked = Logical(dialog.Window).OfType<Run>().Where(run => run.Text == "[U+202E]").ToList();
            dialog.Window.Close();
            Assert.All(marked, run => Assert.Equal((Colors.Gold, Colors.Black), (Of(run.Background), Of(run.Foreground))));
            Assert.NotEmpty(marked);
        });
    }

    [Fact]
    public void The_question_says_why_it_asks_and_what_to_do()
    {
        var foreign = Step.Parse(JsonNode.Parse("""{"type":"url","target":"https://example.com/"}"""));
        var seen = new Dictionary<string, (string Text, bool Box)>();
        InBothLanguages(language =>
        {
            foreach (var (name, why) in new (string, StepQuestion?)[] { ("switch", new(true, [], false)), ("file", new(false, [foreign], true)), ("part", new(false, [foreign], false)), ("both", new(true, [foreign], true)), ("game", null) })
            {
                var dialog = LaunchConfirmation.Build("Test", [], owner: null, NativeDialog.Ember, new Size(1920, 1032), why);
                seen[name + " " + language] = (string.Join(" | ", Logical(dialog.Window).OfType<TextBlock>().Select(t => t.Text).Where(t => t.Length > 0)), dialog.Stop != null);
                dialog.Window.Close();
            }
        });
        // The mark behind the switch can also be an import from before 0.36: the sentence is true for both, and both are worth a look.
        const string check = "Bitte prüfe, was gleich passiert. Im Zweifel: Abbrechen.", checkEn = "Please check what is about to happen. If in doubt, cancel.";
        Assert.Equal(("EmberDeck fragt hier jedes Mal. | " + check + " | Nicht mehr fragen", true), seen["switch de"]);
        Assert.Equal(("EmberDeck asks here every time. | " + checkEn + " | Don't ask again", true), seen["switch en"]);
        Assert.Equal(("Kommt aus einer Datei. EmberDeck fragt nur beim ersten Mal. | " + check, false), seen["file de"]);
        Assert.Equal(("Came from a file. EmberDeck asks only the first time. | " + checkEn, false), seen["file en"]);
        Assert.Equal(("Ein Teil kommt aus einer Datei. EmberDeck fragt nur beim ersten Mal. | " + check, false), seen["part de"]);
        Assert.Equal(("Came from a file. EmberDeck asks here every time. | " + checkEn + " | Don't ask again", true), seen["both en"]);
        Assert.Equal((check, false), seen["game de"]);
    }

    [Fact]
    public void The_box_stands_beside_the_answers_wherever_there_is_room()
    {
        // 800 x 480 at 140 %: 539 px for the window. A line of its own there costs a fifth of what can be seen of the entry.
        var problems = new List<string>();
        InBothLanguages(language =>
        {
            foreach (var (room, beside) in new[] { (new Size(800 / 1.4, 480 / 1.4), true), (new Size(800, 480), true), (new Size(1540, 720), true), (new Size(400, 800), false) })
            {
                var dialog = LaunchConfirmation.Build("Test", [], owner: null, NativeDialog.Ember, room, new StepQuestion(true, [], false));
                try
                {
                    Check($"box-{room.Width:0}-{language}", dialog.Window, dialog.Scroll, dialog.Run, dialog.Cancel, room);
                    var root = (FrameworkElement)dialog.Window.Content;
                    double Middle(FrameworkElement part) => part.TransformToAncestor(root).TransformBounds(new Rect(part.RenderSize)) is var place ? place.Top + place.Height / 2 : 0;
                    if (Math.Abs(Middle(dialog.Stop!) - Middle(dialog.Run)) < 4 != beside) problems.Add($"{room.Width:0} {language}: the box at {Middle(dialog.Stop!):0}, the answers at {Middle(dialog.Run):0}");
                }
                finally { dialog.Window.Close(); }
            }
        });
        Assert.Empty(problems);
    }

    [Fact]
    public void Only_what_hides_or_pretends_stands_out_in_a_text()
    {
        Sta(() =>
        {
            // An "ü" is no warning in a text, and neither is a word of another alphabet; a Cyrillic letter inside "example" is.
            foreach (var (typed, expected) in new[]
            {
                ("Schöne Grüße – „bis später“ \U0001F600", ""), ("Schöne\u200B Grüße", "[U+200B]"), ("https://ex\u0430mple.com öffnen", "\u0430"),
                ("\u041F\u0440\u0438\u0432\u0435\u0442, \u0395\u03BB\u03BB\u03AC\u03B4\u03B1", ""), ("p\u043Ewer\u0455hell", "\u043E|\u0455"), ("\uFF45xample", "\uFF45"),
            })
            {
                var rows = LaunchConfirmation.Rows(new JsonObject { ["type"] = "text", ["target"] = typed });
                var dialog = LaunchConfirmation.Build("Test", rows, owner: null, NativeDialog.Ember, new Size(1920, 1032));
                var marked = Logical(dialog.Window).OfType<Run>().Where(run => run.Background != null).Select(run => run.Text).Distinct().ToList();
                dialog.Window.Close();
                Assert.Equal((typed, expected), (typed, string.Join("|", marked)));
            }
        });
    }

    /// <summary>The pictures for the owner, drawn off-screen; only with EMBERDECK_DIALOG_PICTURES.</summary>
    [Fact]
    public void Pictures_of_the_question_in_its_typical_cases()
    {
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("EMBERDECK_DIALOG_PICTURES"))) return;
        static StepEntry Entry(string json) => StepEntry.Parse(JsonNode.Parse(json));
        var one = Entry("""{"label":"Sicherung","type":"script","target":"C:\\Tools\\backup.ps1"}""");
        var five = Entry("""{"label":"Feierabend","type":"app","target":"","steps":[{"type":"media","target":"toggle"},{"type":"discord","target":"join","value":"123456789012345678"},{"type":"text","target":"Bis morgen!\n"},{"type":"wait","target":"time","value":2},{"type":"power","target":"shutdown"}]}""");
        var path = Entry("""{"label":"Musik","type":"app","target":"C:\\Program Files\\A rather long company folder name\\Another folder\\tool\u202Efdp.exe","arguments":"--profile \"Evening\" --output C:\\Data\\Export\\2026 --quiet","workingDirectory":"C:\\Data"}""");
        var light = Entry("""{"label":"Licht","type":"ha","target":"light.desk","value":"toggle"}""");
        var words = Entry("""{"label":"Gruß","type":"text","target":"Schöne Grüße, bis später!\n"}""");
        string? Name(string kind, string id) => kind switch { "discord" => "Lounge (Demo-Server)", "ha" => "Schreibtischlampe", _ => null };
        InBothLanguages(language =>
        {
            foreach (var (name, entry, why) in new[]
            {
                ("schalter", one, new StepQuestion(true, [], false)), ("fremd", one, new StepQuestion(false, one.Steps, true)), ("fuenf-schritte", five, new StepQuestion(false, five.Steps, true)),
                ("fuenf-schritte-schalter", five, new StepQuestion(true, [], false)), ("langer-pfad", path, new StepQuestion(false, path.Steps, true)), ("teil", five, new StepQuestion(false, [five.Steps[4]], false)),
                ("windows", Entry("""{"label":"Ton","type":"system","target":"audio"}"""), new StepQuestion(true, [], false)), ("licht", light, new StepQuestion(false, light.Steps, true)), ("text", words, new StepQuestion(true, [], false)),
            })
                foreach (var look in Looks.Where(l => l.Name is "ember" or "light"))
                    foreach (var (size, room) in new[] { ("1540x720", new Size(1540, 720)), ("1540x720-140", new Size(1540 / 1.4, 720 / 1.4)), ("480x800", new Size(480, 800)), ("800x480-140", new Size(800 / 1.4, 480 / 1.4)) })
                    {
                        var title = entry.Steps.Count > 1 ? Loc.T("Mehrere Schritte ausführen?", "Run several steps?") : Loc.T("Aktion ausführen?", "Run action?");
                        var dialog = LaunchConfirmation.Build(title, LaunchConfirmation.Rows(entry, Name, why), owner: null, Palette(look.Page, look.Ink, look.Muted, look.Accent), room, why);
                        try { Assert.Empty(Check($"frage-{name}-{size}-{language}-{look.Name}", dialog.Window, dialog.Scroll, dialog.Run, dialog.Cancel, room)); }
                        finally { dialog.Window.Close(); }
                    }
        });
    }

    [Theory]
    [InlineData(100, 100, 500, 400, 100, 100)] // inside: stays
    [InlineData(1500, 900, 500, 400, 1420, 680)] // out at the lower right
    [InlineData(-900, -50, 500, 400, 0, 0)] // out at the upper left
    [InlineData(300, 200, 2500, 1300, 0, 0)] // larger than the screen: its title bar can be reached
    public void A_window_that_reaches_out_moves_back_onto_its_screen(int x, int y, int width, int height, int left, int top)
    {
        // A panel below the main monitor.
        var area = new Drawing.Rectangle(887, 1440, 1920, 1080);
        Assert.Equal((887 + left, 1440 + top), NativeFrame.Inside(area, new Drawing.Rectangle(887 + x, 1440 + y, width, height)));
    }

    [Fact]
    public void Every_text_stays_readable_whatever_colours_the_interface_names()
    {
        // The themes' own, the worst a page could send (text in the colour of its ground, everything the same grey) and many
        // more: the question guards rights, so no colour may hide a word of it.
        var random = new Random(20261223);
        Color Any() => Color.FromRgb((byte)random.Next(256), (byte)random.Next(256), (byte)random.Next(256));
        var cases = Looks.Select(l => (Hex(l.Page), Hex(l.Ink), Hex(l.Muted), Hex(l.Accent))).ToList();
        foreach (var same in new[] { "#000000", "#ffffff", "#767676", "#777777", "#ff0000", "#0000ff" }) cases.Add((Hex(same), Hex(same), Hex(same), Hex(same)));
        for (var i = 0; i < 4000; i++) cases.Add((Any(), Any(), Any(), Any()));
        foreach (var (page, ink, muted, accent) in cases)
        {
            var colors = NativeDialog.From(page, ink, muted, accent);
            var about = $"page {page}, ink {ink}, muted {muted}, accent {accent}";
            void AtLeast(double least, Brush front, params Brush[] grounds)
            {
                foreach (var ground in grounds)
                    if (NativeDialog.Ratio(Of(front), Of(ground)) is var ratio && ratio < least - 0.001) Assert.Fail($"{Of(front)} on {Of(ground)} has only {ratio:0.00}:1 ({about})");
            }
            Assert.Equal(page, Of(colors.Page));
            AtLeast(4.5, colors.Body, colors.Page, colors.Card, colors.Choice, colors.ChoiceHover, colors.ChoiceChosen, colors.Quiet, colors.QuietHover, colors.QuietPressed);
            AtLeast(4.5, colors.Numerals, colors.Card);
            AtLeast(4.5, colors.Muted, colors.Page, colors.Card, colors.Choice, colors.ChoiceHover, colors.ChoiceChosen);
            AtLeast(4.5, colors.AccentInk, colors.Accent, colors.AccentHover, colors.AccentPressed);
            AtLeast(3, colors.Accent, colors.Page, colors.Choice, colors.ChoiceChosen);
            AtLeast(3, colors.Dot, colors.Choice, colors.ChoiceHover);
            AtLeast(3, colors.Bar, colors.Page);
        }
        // A usual theme is taken as it is: nothing repaired that needed no repair.
        var xmas = Looks.Single(l => l.Name == "xmas");
        var taken = Palette(xmas.Page, xmas.Ink, xmas.Muted, xmas.Accent);
        Assert.Equal((Hex(xmas.Page), Hex(xmas.Ink), Hex(xmas.Muted), Hex(xmas.Accent)), (Of(taken.Page), Of(taken.Body), Of(taken.Muted), Of(taken.Accent)));
        Assert.True(taken.OwnTitleBar && taken.DarkTitleBar);
        var light = Looks.Single(l => l.Name == "light");
        Assert.False(Palette(light.Page, light.Ink, light.Muted, light.Accent).DarkTitleBar);
        // EmberDeck's own look, shown before the interface has named one, keeps the same rule.
        Assert.True(NativeDialog.Ratio(Of(NativeDialog.Ember.Muted), Of(NativeDialog.Ember.ChoiceChosen)) >= 4.5);
    }

    [Fact]
    public void The_interface_names_the_look_and_anything_but_colours_changes_nothing()
    {
        var field = typeof(NativeDialog).GetField("_theme", BindingFlags.Static | BindingFlags.NonPublic)!;
        var before = field.GetValue(null);
        try
        {
            field.SetValue(null, null);
            if (!SystemParameters.HighContrast) Assert.Same(NativeDialog.Ember, NativeDialog.Current);
            Assert.True(NativeDialog.Follow(JsonNode.Parse("""{"page":"#1c362c","ink":"#fff8f1","muted":"#CFDCD4","accent":"#f2c469"}""")!));
            var named = (NativeDialog.Palette)field.GetValue(null)!;
            Assert.Equal((Hex("#1c362c"), Hex("#f2c469")), (Of(named.Page), Of(named.Accent)));
            if (!SystemParameters.HighContrast) Assert.Same(named, NativeDialog.Current);
            foreach (var wrong in new[]
            {
                """{"page":"#1c362c","ink":"#fff8f1","muted":"#cfdcd4"}""", """{"page":"1c362c0","ink":"#fff8f1","muted":"#cfdcd4","accent":"#f2c469"}""",
                """{"page":"#1c362c80","ink":"#fff8f1","muted":"#cfdcd4","accent":"#f2c469"}""", """{"page":"# 1c36c","ink":"#fff8f1","muted":"#cfdcd4","accent":"#f2c469"}""",
                """{"page":"#-1c362","ink":"#fff8f1","muted":"#cfdcd4","accent":"#f2c469"}""", """{"page":"red","ink":"#fff8f1","muted":"#cfdcd4","accent":"#f2c469"}""",
                """{"page":7,"ink":"#fff8f1","muted":"#cfdcd4","accent":"#f2c469"}""", """[]""",
            })
                Assert.Throws<InvalidDataException>(() => NativeDialog.Follow(JsonNode.Parse(wrong)!));
            Assert.Same(named, field.GetValue(null));
        }
        finally { field.SetValue(null, before); }
    }

    // ---- measuring ----

    private static IEnumerable<string> Check(string page, Window window, ScrollViewer scroll, Button allow, Button cancel, Size room)
    {
        var problems = new List<string>();
        if (window.Width > room.Width || window.MaxHeight > room.Height) problems.Add($"may become {window.Width} × {window.MaxHeight}");
        // As WPF does it for a window as high as its content: measured with the most it may take, then given what it asked for.
        var root = (FrameworkElement)window.Content;
        var most = new Size(window.Width - FrameWidth, window.MaxHeight - FrameHeight);
        root.Measure(most);
        var given = new Size(most.Width, Math.Min(most.Height, root.DesiredSize.Height));
        root.Arrange(new Rect(given));
        root.UpdateLayout();
        Picture(page, root, given, window.Background);

        // The two answers: wholly in sight, touch-sized, equally large, also before anything was scrolled.
        foreach (var button in new[] { allow, cancel })
        {
            var place = button.TransformToAncestor(root).TransformBounds(new Rect(button.RenderSize));
            if (!new Rect(given).Contains(place)) problems.Add($"\"{button.Content}\" stands at {place} of {given}");
            if (place.Height < 44) problems.Add($"\"{button.Content}\" is only {place.Height} high");
        }
        if (Math.Abs(allow.ActualWidth - cancel.ActualWidth) > 1) problems.Add($"the answers are {allow.ActualWidth} and {cancel.ActualWidth} wide");

        // What does not fit scrolls, with a finger too, and the bar says so.
        if (scroll.ViewportHeight < 120) problems.Add($"only {scroll.ViewportHeight:0} px of the content are in sight");
        if (scroll.PanningMode != PanningMode.VerticalOnly) problems.Add("cannot be scrolled with a finger");
        if (scroll.ScrollableHeight > 0.5 && scroll.ComputedVerticalScrollBarVisibility != Visibility.Visible) problems.Add("scrolls without a bar");
        if (scroll.ScrollableWidth > 0.5) problems.Add($"{scroll.ScrollableWidth:0} px reach out at the side");
        var content = (FrameworkElement)scroll.Content;
        scroll.ScrollToEnd();
        root.UpdateLayout();
        var end = content.TransformToAncestor(scroll).TransformBounds(new Rect(content.RenderSize)).Bottom;
        if (end > scroll.ViewportHeight + 1) problems.Add($"the end cannot be reached ({end:0} of {scroll.ViewportHeight:0})");
        if (scroll.ScrollableHeight > 0.5) Picture(page + "-end", root, given, window.Background);

        foreach (var element in Visual(root).OfType<FrameworkElement>())
        {
            var clip = element is ScrollContentPresenter ? null : LayoutInformation.GetLayoutClip(element);
            if (clip != null && (clip.Bounds.Width < element.RenderSize.Width - 1 || clip.Bounds.Height < element.RenderSize.Height - 1)) problems.Add($"{element.GetType().Name} is cut off");
            if (element is not TextBlock text) continue;
            var words = new TextRange(text.ContentStart, text.ContentEnd).Text;
            if (text.FontSize < 12) problems.Add($"\"{words}\" is only {text.FontSize} px");
            if (text.FontFamily.Source.StartsWith("Consolas", StringComparison.Ordinal)) continue;
            foreach (var word in Regex.Split(words, @"\s+|(?<=[-–/])").Where(word => word.Length * text.FontSize > text.ActualWidth))
            {
                var width = new FormattedText(word, CultureInfo.InvariantCulture, FlowDirection.LeftToRight, new Typeface(text.FontFamily, text.FontStyle, text.FontWeight, text.FontStretch), text.FontSize, Brushes.Black, 1).Width;
                if (width > text.ActualWidth + 0.5) problems.Add($"the word \"{word}\" is broken ({width:0} in {text.ActualWidth:0})");
            }
        }
        return problems;
    }

    private static IEnumerable<DependencyObject> Visual(DependencyObject parent)
    {
        yield return parent;
        if (parent is ScrollBar) yield break;
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(parent); i++)
            foreach (var below in Visual(VisualTreeHelper.GetChild(parent, i))) yield return below;
    }

    private static IEnumerable<object> Logical(object root)
    {
        yield return root;
        if (root is TextBlock text) foreach (var inline in text.Inlines) yield return inline;
        if (root is not DependencyObject parent) yield break;
        foreach (var child in LogicalTreeHelper.GetChildren(parent))
            foreach (var below in Logical(child)) yield return below;
    }

    private static void Picture(string name, FrameworkElement root, Size size, Brush ground)
    {
        var folder = Environment.GetEnvironmentVariable("EMBERDECK_DIALOG_PICTURES");
        if (string.IsNullOrEmpty(folder)) return;
        Directory.CreateDirectory(folder);
        var bitmap = new RenderTargetBitmap((int)Math.Ceiling(size.Width), (int)Math.Ceiling(size.Height), 96, 96, PixelFormats.Pbgra32);
        var back = new DrawingVisual();
        using (var drawing = back.RenderOpen()) drawing.DrawRectangle(ground, null, new Rect(size));
        bitmap.Render(back);
        bitmap.Render(root);
        var png = new PngBitmapEncoder { Frames = { BitmapFrame.Create(bitmap) } };
        using var file = File.Create(Path.Combine(folder, name + ".png"));
        png.Save(file);
    }

    /// <summary>Every row of the table, with every kind of value, on the PC and on a device, in both languages, and with nothing known of
    /// what it names. A new kind of value that has no words yet falls into the branch for percentages and fails here ("Wert:
    /// screen:main %").</summary>
    [Fact]
    public void No_raw_value_reaches_the_question()
    {
        // A pause alone is no shortcut.
        var steps = JsonNode.Parse(Repository.Read("tests/step-cases.json"))!["valid"]!.AsArray().Select(step => StepEntry.Parse((string)step!["type"]! == "wait"
            ? new JsonObject { ["steps"] = new JsonArray(step.DeepClone(), step.DeepClone()) } : step)).ToList();
        // The three Windows tiles have no case there: they are no steps.
        steps.AddRange(StepTable.Rows.Where(row => row.Kind == "system").Select(row => StepEntry.Parse(new JsonObject { ["type"] = row.Kind, ["target"] = row.Target })));
        var all = steps.SelectMany(entry => entry.Steps).ToList();
        Assert.Equal(StepTable.Rows.Select(row => row.Kind).Distinct().Order(), all.Select(step => step.Kind).Distinct().Order());
        Assert.Equal(StepTable.Rows.Select(row => row.Value).Distinct().Order(), all.Where(step => step.Word != null || step.Number != null || step.Row.Value == StepValue.None).Select(step => step.Row.Value).Distinct().Order());
        InBothLanguages(language =>
        {
            foreach (var entry in steps)
                foreach (var device in new[] { false, true })
                {
                    var action = entry.Chain ? new JsonObject { ["steps"] = new JsonArray([.. entry.Steps.Select(step => (JsonNode)step.Json())]) } : entry.Steps[0].Json();
                    foreach (var row in LaunchConfirmation.Rows(action, null, device))
                    {
                        // Letter by letter on purpose: a path, an address, keys, a task, and on the PC an id without a name, marked as
                        // such (threat model T2). And the table's own names ("Windows: Bluetooth").
                        if (row.Exact || entry.Steps.Any(step => step.Row.Name == row.Value)) continue;
                        Assert.False(Regex.IsMatch(row.Value, @":|[0-9a-fA-F]{8}|(?<![0-9]\s?)%"), $"{language}, device {device}, {entry.Steps[0].Json().ToJsonString()}: {row.Label} = {row.Value}");
                    }
                }
        });
    }

    private static void InBothLanguages(Action<string> body) => Sta(() =>
    {
        var english = Loc.English;
        void Speak(string language) => Loc.Apply(new JsonObject { ["settings"] = new JsonObject { ["language"] = language } });
        try { foreach (var language in new[] { "de", "en" }) { Speak(language); body(language); } }
        finally { Speak(english ? "en" : "de"); }
    });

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
        if (failure != null) ExceptionDispatchInfo.Capture(failure).Throw();
    }
}
