using System.Globalization;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;
using Brushes = System.Windows.Media.Brushes;
using Button = System.Windows.Controls.Button;
using FontFamily = System.Windows.Media.FontFamily;
using HorizontalAlignment = System.Windows.HorizontalAlignment;
using Orientation = System.Windows.Controls.Orientation;
using SystemColors = System.Windows.SystemColors;

namespace EmberDeck.Services;

/// <summary>
/// The host's own question before an action, chain or imported game starts something. It shows fixed fields that the
/// host fills itself (kind, program with its full path, the complete arguments, start folder, whether it came from an
/// imported profile) instead of the raw JSON whose wording and field order a shared profile decides. The profile's
/// label appears only small and marked as "from the profile". Control, direction (bidi) and invisible characters stay
/// visible as [U+XXXX], and characters outside ASCII in programs, arguments and folders are highlighted, so a path
/// cannot pretend to be another one. "Abbrechen" (Cancel) is the default button.
/// </summary>
public static class LaunchConfirmation
{
    /// <summary>One line of the question. <paramref name="Exact"/>: a path or arguments (monospace, highlighted
    /// non-ASCII); <paramref name="Small"/>: text from the profile, shown small.</summary>
    public sealed record Row(string Label, string Value, bool Exact = true, bool Small = false);

    private const int LabelLimit = 80;

    /// <summary>The rows for a shortcut action or an action chain (each step with its own rows).
    /// <paramref name="audioProfile"/> names the audio profile of an "audio" step by its id.</summary>
    public static IReadOnlyList<Row> Rows(JsonNode action, Func<string, string?>? audioProfile = null)
    {
        var rows = new List<Row>();
        if (action["steps"] is JsonArray steps)
        {
            rows.Add(new Row(Loc.T("Art", "Kind"), Loc.T($"Aktionskette mit {steps.Count} Schritten", $"Action chain with {steps.Count} steps"), Exact: false));
            AddLabel(rows, action);
            var number = 0;
            foreach (var step in steps)
            {
                if (step == null) continue;
                number++;
                foreach (var row in StepRows(step, audioProfile)) rows.Add(row with { Label = Loc.T($"Schritt {number}", $"Step {number}") + " · " + row.Label });
            }
        }
        else { rows.AddRange(StepRows(action, audioProfile)); AddLabel(rows, action); }
        if (action["confirm"] is JsonValue imported && imported.TryGetValue<bool>(out var marked) && marked)
            rows.Add(new Row(Loc.T("Herkunft", "Origin"), Loc.T("Aus einem importierten Profil (noch nicht bestätigt)", "From an imported profile (not confirmed yet)"), Exact: false));
        return rows;
    }

    /// <summary>The rows for a game added by hand that came with an imported profile.</summary>
    public static IReadOnlyList<Row> GameRows(string title, string path) =>
    [
        new(Loc.T("Art", "Kind"), Loc.T("Spiel (von Hand hinzugefügt)", "Game (added by hand)"), Exact: false),
        new(Loc.T("Programm", "Program"), Visible(path)),
        new(Loc.T("Startordner", "Start folder"), Visible(Path.GetDirectoryName(path) ?? "")),
        new(Loc.T("Titel (vom Profil)", "Title (from the profile)"), Visible(Shorten(title)), Exact: false, Small: true),
        new(Loc.T("Herkunft", "Origin"), Loc.T("Aus einem importierten Profil (noch nicht bestätigt)", "From an imported profile (not confirmed yet)"), Exact: false),
    ];

    private static IEnumerable<Row> StepRows(JsonNode step, Func<string, string?>? audioProfile)
    {
        var type = Text(step, "type");
        yield return new Row(Loc.T("Art", "Kind"), type switch
        {
            "app" => Loc.T("Programm starten", "Start a program"),
            "script" => Loc.T("Skript ausführen", "Run a script"),
            "hotkey" => Loc.T("Tastenkürzel senden", "Send a key combination"),
            "url" => Loc.T("Webseite öffnen", "Open a web page"),
            "folder" => Loc.T("Ordner öffnen", "Open a folder"),
            "system" => Loc.T("Windows-Seite öffnen", "Open a Windows page"),
            "audio" => Loc.T("Audioprofil anwenden", "Apply an audio profile"),
            _ => Loc.T("Unbekannt", "Unknown") + " (" + Visible(Shorten(type)) + ")",
        }, Exact: false);
        var target = Text(step, "target");
        if (type == "audio")
        {
            // The profile's name instead of its id; the name comes from the profile, like a label.
            yield return new Row(Loc.T("Audioprofil (vom Profil)", "Audio profile (from the profile)"), Visible(Shorten(audioProfile?.Invoke(target) ?? target)), Exact: false);
            yield break;
        }
        yield return new Row(type switch { "url" => Loc.T("Adresse", "Address"), "folder" => Loc.T("Ordner", "Folder"), "hotkey" => Loc.T("Tasten", "Keys"), _ => Loc.T("Programm", "Program") }, Visible(target));
        if (Text(step, "arguments") is { Length: > 0 } arguments) yield return new Row(Loc.T("Argumente", "Arguments"), Visible(arguments));
        if (Text(step, "workingDirectory") is { Length: > 0 } folder) yield return new Row(Loc.T("Startordner", "Start folder"), Visible(folder));
    }

    private static void AddLabel(List<Row> rows, JsonNode action)
    {
        if (Text(action, "label") is { Length: > 0 } label)
            rows.Add(new Row(Loc.T("Beschriftung (vom Profil)", "Label (from the profile)"), Visible(Shorten(label)), Exact: false, Small: true));
    }

    private static string Text(JsonNode node, string key) => node[key] is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";
    private static string Shorten(string text) => text.Length > LabelLimit ? text[..LabelLimit] + "…" : text;

    /// <summary>Characters that cannot be judged by looking: control and format characters (bidi overrides, zero-width
    /// joiners), line breaks inside a value, private-use, unassigned and lone surrogate code points, fillers that render
    /// as nothing and spaces other than the normal one. They are shown as [U+XXXX].</summary>
    public static string Visible(string text)
    {
        var result = new StringBuilder(text.Length);
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (char.IsHighSurrogate(c) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]))
            {
                var pair = text.Substring(i, 2);
                if (CharUnicodeInfo.GetUnicodeCategory(pair, 0) is UnicodeCategory.Format or UnicodeCategory.PrivateUse or UnicodeCategory.OtherNotAssigned)
                    result.Append(CultureInfo.InvariantCulture, $"[U+{char.ConvertToUtf32(c, text[i + 1]):X4}]");
                else result.Append(pair);
                i++;
                continue;
            }
            result.Append(Hidden(c) ? string.Create(CultureInfo.InvariantCulture, $"[U+{(int)c:X4}]") : c.ToString());
        }
        return result.ToString();
    }

    private static bool Hidden(char c) =>
        CharUnicodeInfo.GetUnicodeCategory(c) is UnicodeCategory.Control or UnicodeCategory.Format or UnicodeCategory.LineSeparator
            or UnicodeCategory.ParagraphSeparator or UnicodeCategory.PrivateUse or UnicodeCategory.Surrogate or UnicodeCategory.OtherNotAssigned
        || (char.IsWhiteSpace(c) && c != ' ')
        || c is 'ᅟ' or 'ᅠ' or 'ㅤ' or 'ﾠ' or '⠀' or '᠎';

    /// <summary>Asks; true only for "Ausführen" (Run). Runs on the UI thread.</summary>
    public static bool Ask(string title, IReadOnlyList<Row> rows)
    {
        var owner = Application.Current?.MainWindow is { IsVisible: true } main ? main : null;
        var window = new Window
        {
            Title = title, Width = 640, SizeToContent = SizeToContent.Height, MaxHeight = SystemParameters.WorkArea.Height * 0.8,
            WindowStartupLocation = owner != null ? WindowStartupLocation.CenterOwner : WindowStartupLocation.CenterScreen,
            Owner = owner, Topmost = true, ResizeMode = ResizeMode.NoResize, ShowInTaskbar = false,
            Background = SystemColors.WindowBrush,
        };
        var list = new StackPanel { Margin = new Thickness(20, 16, 20, 8) };
        list.Children.Add(new TextBlock
        {
            Text = Loc.T("Bitte prüfe, was gestartet wird. Nur ausführen, wenn du Programm und Argumente kennst.", "Please check what will be started. Only run it if you know the program and its arguments."),
            TextWrapping = TextWrapping.Wrap, FontSize = 14, Margin = new Thickness(0, 0, 0, 12),
        });
        foreach (var row in rows)
        {
            list.Children.Add(new TextBlock { Text = row.Label, FontSize = 12, Foreground = SystemColors.GrayTextBrush, Margin = new Thickness(0, 6, 0, 2) });
            var value = new TextBlock { TextWrapping = TextWrapping.Wrap, FontSize = row.Small ? 12 : 14 };
            if (row.Exact)
            {
                value.FontFamily = new FontFamily("Consolas, Courier New");
                foreach (var run in Runs(row.Value)) value.Inlines.Add(run);
            }
            else value.Text = row.Value;
            list.Children.Add(value);
        }
        var confirm = new Button { Content = Loc.T("Ausführen", "Run"), MinWidth = 120, MinHeight = 44, Margin = new Thickness(0, 0, 8, 0) };
        var cancel = new Button { Content = Loc.T("Abbrechen", "Cancel"), MinWidth = 120, MinHeight = 44, IsDefault = true, IsCancel = true };
        confirm.Click += (_, _) => window.DialogResult = true;
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(20, 8, 20, 16) };
        buttons.Children.Add(confirm); buttons.Children.Add(cancel);
        var layout = new DockPanel();
        DockPanel.SetDock(buttons, Dock.Bottom);
        layout.Children.Add(buttons);
        layout.Children.Add(new ScrollViewer { Content = list, VerticalScrollBarVisibility = ScrollBarVisibility.Auto });
        window.Content = layout;
        window.Loaded += (_, _) => cancel.Focus();
        return window.ShowDialog() == true;
    }

    /// <summary>The value with every character outside printable ASCII (and every [U+XXXX] marker) highlighted.</summary>
    private static IEnumerable<Run> Runs(string value)
    {
        var plain = new StringBuilder();
        for (var i = 0; i < value.Length; i++)
        {
            var marker = value[i] == '[' && i + 2 < value.Length && value[i + 1] == 'U' && value[i + 2] == '+' ? value.IndexOf(']', i) : -1;
            var special = marker > 0 ? value[i..(marker + 1)] : value[i] is < ' ' or > '~' ? value[i].ToString() : null;
            if (special == null) { plain.Append(value[i]); continue; }
            if (plain.Length > 0) { yield return new Run(plain.ToString()); plain.Clear(); }
            yield return new Run(special) { Background = Brushes.Gold, Foreground = Brushes.Black, FontWeight = FontWeights.Bold };
            if (marker > 0) i = marker;
        }
        if (plain.Length > 0) yield return new Run(plain.ToString());
    }
}
