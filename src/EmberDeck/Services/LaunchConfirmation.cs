using System.Globalization;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;
using Brushes = System.Windows.Media.Brushes;
using Button = System.Windows.Controls.Button;
using FontFamily = System.Windows.Media.FontFamily;
using Size = System.Windows.Size;

namespace EmberDeck.Services;

/// <summary>The person said no to the host's question before a start: nothing was started. An answer, not a failure: the
/// interface shows the text without offering a report (startCancelled.ts), and nothing goes into the log.</summary>
public sealed class StartCancelledException(string message) : OperationCanceledException(message);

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
    /// <paramref name="nameOf"/> gives the name behind an id (kind, id; StepNames): an audio profile, a screen, a channel.
    /// <paramref name="device"/>: for a phone or tablet, over a connection others in the Wi-Fi may read (threat model T22): no
    /// typed text and no id of this PC, only its name or that it is not known.</summary>
    public static IReadOnlyList<Row> Rows(JsonNode action, Func<string, string, string?>? nameOf = null, bool device = false)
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
                foreach (var row in StepRows(step, nameOf, device)) rows.Add(row with { Label = Loc.T($"Schritt {number}", $"Step {number}") + " · " + row.Label });
            }
        }
        else { rows.AddRange(StepRows(action, nameOf, device)); AddLabel(rows, action); }
        // One mark for both: set on everything imported, and by the person for a shortcut of their own.
        if (action["confirm"] is JsonValue asks && asks.TryGetValue<bool>(out var marked) && marked)
            rows.Add(new Row(Loc.T("Fragt jedes Mal", "Asks every time"), Loc.T("Importiert oder von dir so eingestellt", "Imported, or set that way by you"), Exact: false));
        return rows;
    }

    /// <summary>The rows of a parsed entry: only what will run (<see cref="Steps.Step.Json"/>), nothing else the profile holds.</summary>
    internal static IReadOnlyList<Row> Rows(Steps.StepEntry entry, Func<string, string, string?>? nameOf = null)
    {
        var steps = entry.Steps.Select(s => s.Json()).ToList();
        var action = entry.Chain ? new JsonObject { ["steps"] = new JsonArray([.. steps]) } : steps[0];
        action["label"] = entry.Label;
        if (entry.Confirm) action["confirm"] = true;
        return Rows(action, nameOf);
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

    private static IEnumerable<Row> StepRows(JsonNode step, Func<string, string, string?>? nameOf, bool device)
    {
        var type = Text(step, "type");
        var target = Text(step, "target");
        // What an id is shown as: its name, else on the PC the id itself (Exact: letter by letter).
        (string Text, bool Exact) Id(string kind, string id) => nameOf?.Invoke(kind, id) is { } name ? (Shorten(name), false) : device ? (Loc.T("Name nicht bekannt", "Name not known"), false) : (id, true);
        var known = Steps.StepTable.Find(type, target);
        yield return new Row(Loc.T("Art", "Kind"), type switch
        {
            "app" => Loc.T("Programm starten", "Start a program"),
            "script" => Loc.T("Skript ausführen", "Run a script"),
            "hotkey" => Loc.T("Tastenkürzel senden", "Send a key combination"),
            "url" => Loc.T("Webseite öffnen", "Open a web page"),
            "folder" => Loc.T("Ordner öffnen", "Open a folder"),
            "system" => Loc.T("Windows-Seite öffnen", "Open a Windows page"),
            "audio" => Loc.T("Audioprofil anwenden", "Apply an audio profile"),
            _ when known != null => known.Name,
            _ => Loc.T("Unbekannt", "Unknown") + " (" + Visible(Shorten(type)) + ")",
        }, Exact: false);
        if (type == "audio")
        {
            // The profile's name instead of its id; the name comes from the profile, like a label.
            yield return new Row(Loc.T("Audioprofil (vom Profil)", "Audio profile (from the profile)"), Visible(Id(type, target).Text), Exact: false);
            yield break;
        }
        // One of a kind's fixed targets is said by its name already (a Windows tile keeps its page as before).
        if (known?.Target is null || type == "system")
        {
            var (shown, exact) = type == "text" ? device ? (Typed(target), false) : (Keys(target), true) : Steps.StepNames.Readable(type) ? (Visible(target), true)
                : Id(type, target) is var id ? (Visible(id.Text), id.Exact) : default;
            yield return new Row(type switch
            {
                "url" => Loc.T("Adresse", "Address"),
                "folder" or "claude" or "codex" => Loc.T("Ordner", "Folder"),
                "file" => Loc.T("Datei", "File"),
                "hotkey" => Loc.T("Tasten", "Keys"),
                "text" => "Text",
                "ha" => Loc.T("Entität", "Entity"),
                "app" or "script" or "system" or "package" or "focus" => Loc.T("Programm", "Program"),
                _ => known is null ? Loc.T("Programm", "Program") : Loc.T("Ziel", "Target"),
            }, shown, exact);
        }
        if (known != null && ValueText(step["value"]) is { Length: > 0 } value)
            yield return new Row(Loc.T("Wert", "Value"), Visible(known.Value == Steps.StepValue.Channel ? Id(type, value).Text : ValueWithUnit(known.Value, value)), Exact: false);
        if (Text(step, "arguments") is { Length: > 0 } arguments) yield return new Row(type is "claude" or "codex" ? Loc.T("Aufgabe", "Task") : Loc.T("Argumente", "Arguments"), Visible(arguments));
        if (Text(step, "workingDirectory") is { Length: > 0 } folder) yield return new Row(Loc.T("Startordner", "Start folder"), Visible(folder));
    }

    /// <summary>A text that is typed: a line break presses Enter, which runs a line in a terminal, so it is named as the key.</summary>
    private static string Keys(string text) => string.Join("[Enter]", text.Split('\n').Select(line => string.Join("[Tab]", line.Split('\t').Select(Visible))));

    /// <summary>How much of a text is typed, without the text: it can be a password.</summary>
    private static string Typed(string text)
    {
        var enter = text.Count(c => c == '\n');
        return Loc.T($"{text.Length - enter} Zeichen, {enter}-mal Enter", $"{text.Length - enter} characters, Enter {enter} times");
    }

    private static string ValueText(JsonNode? value) => value is JsonValue v ? v.TryGetValue<string>(out var text) ? text : v.ToJsonString() : "";
    private static string ValueWithUnit(Steps.StepValue kind, string value) => (kind, value) switch
    {
        (_, "on") => Loc.T("an", "on"),
        (_, "off") => Loc.T("aus", "off"),
        (_, "toggle") => Loc.T("umschalten", "switch over"),
        (Steps.StepValue.Percent or Steps.StepValue.Change or Steps.StepValue.Home, _) => value + " %",
        (Steps.StepValue.Seconds, _) => value + " s",
        (Steps.StepValue.TimerMinutes or Steps.StepValue.SleepMinutes, _) => value + " min",
        _ => value,
    };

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

    /// <summary>Asks; true only for "Ausführen" (Run). Runs on the UI thread. <paramref name="remembered"/>: a yes is kept
    /// for exactly this content, and the question says so.</summary>
    public static bool Ask(string title, IReadOnlyList<Row> rows, bool remembered = false)
    {
        var owner = Application.Current?.MainWindow is { IsVisible: true } main ? main : null;
        return Build(title, rows, owner, remembered: remembered).Window.ShowDialog() == true;
    }

    /// <summary>The built question: the window, its two answers and what scrolls above them.</summary>
    internal sealed record Dialog(Window Window, Button Run, Button Cancel, ScrollViewer Scroll);

    /// <summary>Builds the question without showing it, in the look of the theme on screen and never larger than the screen
    /// it opens on (<see cref="NativeDialog"/>); a long chain scrolls above the buttons.</summary>
    internal static Dialog Build(string title, IReadOnlyList<Row> rows, Window? owner, NativeDialog.Palette? colors = null, Size? room = null, bool remembered = false)
    {
        colors ??= NativeDialog.Current;
        var window = NativeDialog.Create(title, 640, owner, showInTaskbar: false, colors, room ?? NativeDialog.Room(owner));
        var list = new StackPanel { Margin = new Thickness(24, 18, 24, 18) };
        var intro = NativeDialog.Words(Loc.T("Bitte prüfe, was gestartet wird. Nur ausführen, wenn du Programm und Argumente kennst.", "Please check what will be started. Only run it if you know the program and its arguments."), 15, colors.Body);
        intro.Margin = new Thickness(0, 0, 0, 14);
        list.Children.Add(intro);
        var facts = new StackPanel();
        foreach (var row in rows)
        {
            var label = NativeDialog.Words(row.Label, 13, colors.Muted);
            label.Margin = new Thickness(0, facts.Children.Count == 0 ? 0 : 10, 0, 1);
            facts.Children.Add(label);
            var value = NativeDialog.Words("", row.Small ? 13 : 15, colors.Body);
            if (row.Exact)
            {
                value.FontFamily = new FontFamily("Consolas, Courier New");
                foreach (var run in Runs(row.Value)) value.Inlines.Add(run);
            }
            else value.Text = row.Value;
            facts.Children.Add(value);
        }
        list.Children.Add(NativeDialog.InfoCard(facts, colors));
        if (remembered)
        {
            var once = NativeDialog.Words(Loc.T("EmberDeck fragt dafür nur einmal. Änderst du etwas daran, fragt es wieder.", "EmberDeck asks for this only once. If you change anything about it, it asks again."), 13, colors.Muted);
            once.Margin = new Thickness(0, 12, 0, 0);
            list.Children.Add(once);
        }
        var confirm = NativeDialog.ActionButton(Loc.T("Ausführen", "Run"), primary: true, colors);
        var cancel = NativeDialog.ActionButton(Loc.T("Abbrechen", "Cancel"), primary: false, colors);
        cancel.IsDefault = true;
        cancel.IsCancel = true;
        confirm.Click += (_, _) => window.DialogResult = true;
        return new Dialog(window, confirm, cancel, NativeDialog.Fill(window, list, colors, confirm, cancel));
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
