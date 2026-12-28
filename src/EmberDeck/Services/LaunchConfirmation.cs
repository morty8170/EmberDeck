using System.Globalization;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;
using Brushes = System.Windows.Media.Brushes;
using Button = System.Windows.Controls.Button;
using CheckBox = System.Windows.Controls.CheckBox;
using FontFamily = System.Windows.Media.FontFamily;
using Size = System.Windows.Size;

namespace EmberDeck.Services;

/// <summary>The person said no to the host's question before a start: nothing was started. An answer, not a failure: the
/// interface shows the text without offering a report (startCancelled.ts), and nothing goes into the log.</summary>
public sealed class StartCancelledException(string message) : OperationCanceledException(message);

/// <summary>
/// The host's own question before an action, chain or imported game starts something: one the person wants to be asked about
/// every time, or one that came from somebody else's file, once. It says which, and shows fixed fields that the
/// host fills itself (kind, program with its full path, the complete arguments, start folder) instead of the raw JSON whose wording and field order a shared profile decides. The profile's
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
        return rows;
    }

    /// <summary>The rows of a parsed entry: only what will run (<see cref="Steps.Step.Json"/>), nothing else the profile holds.</summary>
    internal static IReadOnlyList<Row> Rows(Steps.StepEntry entry, Func<string, string, string?>? nameOf = null)
    {
        var steps = entry.Steps.Select(s => s.Json()).ToList();
        var action = entry.Chain ? new JsonObject { ["steps"] = new JsonArray([.. steps]) } : steps[0];
        action["label"] = entry.Label;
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
        // What an id is shown as: its name, else on the PC the id itself (Exact: letter by letter). A name out of the profile can
        // come from the same file as the step, so it is marked as such.
        (string Text, bool Exact, bool Named) Id(string kind, string id) => nameOf?.Invoke(kind, id) is { } name ? (Shorten(name), false, true) : device ? (Loc.T("Name nicht bekannt", "Name not known"), false, false) : (id, true, false);
        string Label(string german, string english, bool fromProfile) => fromProfile ? Loc.T(german + " (vom Profil)", english + " (from the profile)") : Loc.T(german, english);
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
            var (shown, exact, named) = type == "text" ? device ? (Typed(target), false, false) : (Keys(target), true, false) : Steps.StepNames.Readable(type) ? (Visible(target), true, false)
                : Id(type, target) is var id ? (Visible(id.Text), id.Exact, id.Named && Steps.StepNames.FromProfile(type, target)) : default;
            yield return new Row(type switch
            {
                "url" => Loc.T("Adresse", "Address"),
                "folder" or "claude" or "codex" => Loc.T("Ordner", "Folder"),
                "file" => Loc.T("Datei", "File"),
                "hotkey" => Loc.T("Tasten", "Keys"),
                "text" => "Text",
                "ha" => Loc.T("Entität", "Entity"),
                "app" or "script" or "system" or "package" or "focus" => Loc.T("Programm", "Program"),
                "theme" => Label("Theme", "Theme", named),
                "game" => Label("Spiel", "Game", named),
                _ => known is null ? Loc.T("Programm", "Program") : Loc.T("Ziel", "Target"),
            }, shown, exact);
        }
        if (known != null && ValueText(step["value"]) is { Length: > 0 } value)
        {
            if (known.Value == Steps.StepValue.Channel)
            {
                var channel = Id(type, value);
                if (channel.Named || device) yield return new Row(Label("Kanal", "Channel", channel.Named), Visible(channel.Text), Exact: false);
                // Only the number says for sure which channel it is; it stays on the PC (threat model T22).
                if (!device) yield return new Row(Loc.T("Kanalnummer", "Channel number"), Visible(value));
            }
            else if (known.Value == Steps.StepValue.DeviceName) yield return new Row(Label("Gerätename", "Device name", true), Visible(Shorten(value)), Exact: false);
            else yield return new Row(Loc.T("Wert", "Value"), Visible(ValueWithUnit(known.Value, value)), Exact: false);
        }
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

    /// <summary>Asks about a game from an imported profile; true only for "Ausführen" (Run). Runs on the UI thread.</summary>
    public static bool Ask(string title, IReadOnlyList<Row> rows) => Build(title, rows, Owner).Window.ShowDialog() == true;

    /// <summary>Asks about a shortcut and says why.</summary>
    internal static Steps.StepAnswer Ask(string title, IReadOnlyList<Row> rows, Steps.StepQuestion why)
    {
        var dialog = Build(title, rows, Owner, why: why);
        return new(dialog.Window.ShowDialog() == true, dialog.Stop?.IsChecked == true);
    }

    private static Window? Owner => Application.Current?.MainWindow is { IsVisible: true } main ? main : null;

    /// <summary>Why it asks, in one or two short sentences (as DeviceAsk.tsx on a phone or tablet).</summary>
    internal static string Why(Steps.StepQuestion why)
    {
        var every = Loc.T("Du hast eingestellt, dass dieser Shortcut jedes Mal fragt.", "You chose that this shortcut asks every time.");
        if (why.Foreign.Count == 0) return every;
        var from = why.Whole ? Loc.T("Kommt aus einer Datei.", "Came from a file.") : Loc.T("Ein Teil kommt aus einer Datei.", "Part of it came from a file.");
        return from + " " + (why.EveryTime ? every : Loc.T("EmberDeck fragt nur beim ersten Mal.", "EmberDeck asks only the first time."));
    }

    /// <summary>The built question: the window, its two answers, what scrolls above them, and the box "Nicht mehr fragen" where the
    /// person's own switch is on.</summary>
    internal sealed record Dialog(Window Window, Button Run, Button Cancel, ScrollViewer Scroll, CheckBox? Stop);

    /// <summary>Builds the question without showing it, in the look of the theme on screen and never larger than the screen
    /// it opens on (<see cref="NativeDialog"/>); a long chain scrolls above the buttons.</summary>
    internal static Dialog Build(string title, IReadOnlyList<Row> rows, Window? owner, NativeDialog.Palette? colors = null, Size? room = null, Steps.StepQuestion? why = null)
    {
        colors ??= NativeDialog.Current;
        var window = NativeDialog.Create(title, 640, owner, showInTaskbar: false, colors, room ?? NativeDialog.Room(owner));
        var list = new StackPanel { Margin = new Thickness(24, 18, 24, 18) };
        void Say(string text, double below)
        {
            var words = NativeDialog.Words(text, 15, colors.Body);
            words.Margin = new Thickness(0, 0, 0, below);
            list.Children.Add(words);
        }
        // The person's own needs no warning.
        var stranger = why is not { Foreign.Count: 0 };
        if (why != null) Say(Why(why), stranger ? 6 : 14);
        if (stranger) Say(Loc.T("Bitte prüfe, was gestartet wird. Nur ausführen, wenn du Programm und Argumente kennst.", "Please check what will be started. Only run it if you know the program and its arguments."), 14);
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
        // Below what scrolls, beside the answers: always in sight.
        var stop = why is { EveryTime: true } ? NativeDialog.CheckLine(Loc.T("Nicht mehr fragen", "Don't ask again"), colors) : null;
        var confirm = NativeDialog.ActionButton(Loc.T("Ausführen", "Run"), primary: true, colors);
        var cancel = NativeDialog.ActionButton(Loc.T("Abbrechen", "Cancel"), primary: false, colors);
        cancel.IsDefault = true;
        cancel.IsCancel = true;
        confirm.Click += (_, _) => window.DialogResult = true;
        return new Dialog(window, confirm, cancel, NativeDialog.Fill(window, list, colors, stop, [confirm, cancel]), stop);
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
