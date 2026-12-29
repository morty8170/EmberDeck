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
/// host fills itself (what happens, program with its full path, the complete arguments, start folder) instead of the raw JSON whose wording and field order a shared profile decides. The profile's
/// label appears only small and, like every other word a stranger can choose, marked as "from the profile". Control, direction (bidi) and invisible characters stay
/// visible as [U+XXXX], and characters outside ASCII in programs, arguments and folders are highlighted, so a path
/// cannot pretend to be another one. "Abbrechen" (Cancel) is the default button.
/// </summary>
public static class LaunchConfirmation
{
    /// <summary>One line of the question. <paramref name="Exact"/>: a path or arguments (monospace, highlighted
    /// non-ASCII); <paramref name="Small"/>: text from the profile, shown small; <paramref name="Words"/>: an exact running text,
    /// in which only what hides or pretends is highlighted (an "ü" is no warning there).</summary>
    public sealed record Row(string Label, string Value, bool Exact = true, bool Small = false, bool Words = false);

    private const int LabelLimit = 80;

    /// <summary>The rows for a shortcut action or an action chain (each step with its own rows).
    /// <paramref name="nameOf"/> gives the name behind an id (kind, id; StepNames): an audio profile, a screen, a channel.
    /// <paramref name="device"/>: for a phone or tablet, over a connection others in the Wi-Fi may read (threat model T22): no
    /// typed text and no id of this PC, only its name or that it is not known. <paramref name="fromFile"/>: the steps (from 0) to name
    /// as the ones that came from a file, where others did not.</summary>
    public static IReadOnlyList<Row> Rows(JsonNode action, Func<string, string, string?>? nameOf = null, bool device = false, Func<int, bool>? fromFile = null)
    {
        var rows = new List<Row>();
        if (action["steps"] is JsonArray steps)
        {
            rows.Add(new Row(What, steps.Count == 1 ? Loc.T("Ein Schritt", "One step") : Loc.T($"{steps.Count} Schritte nacheinander", $"{steps.Count} steps in a row"), Exact: false));
            AddLabel(rows, action);
            var number = 0;
            foreach (var step in steps)
            {
                if (step == null) continue;
                var mark = fromFile?.Invoke(number) == true ? Loc.T(" (aus der Datei)", " (from the file)") : "";
                number++;
                // What it does stands under the step itself, everything else under the step and its own label.
                var at = Loc.T($"Schritt {number}", $"Step {number}");
                var first = true;
                foreach (var row in StepRows(step, nameOf, device))
                {
                    rows.Add(row with { Label = first ? at + mark : at + " · " + row.Label });
                    first = false;
                }
            }
        }
        else { rows.AddRange(StepRows(action, nameOf, device)); AddLabel(rows, action); }
        return rows;
    }

    /// <summary>The rows of a parsed entry: only what will run (<see cref="Steps.Step.Json"/>), nothing else the profile holds.</summary>
    internal static IReadOnlyList<Row> Rows(Steps.StepEntry entry, Func<string, string, string?>? nameOf = null, Steps.StepQuestion? why = null)
    {
        var steps = entry.Steps.Select(s => s.Json()).ToList();
        var action = entry.Chain ? new JsonObject { ["steps"] = new JsonArray([.. steps]) } : steps[0];
        action["label"] = entry.Label;
        return Rows(action, nameOf, fromFile: why?.Marks(entry));
    }
    private static string What => Loc.T("Was", "What");

    /// <summary>The rows for a game added by hand that came with an imported profile.</summary>
    public static IReadOnlyList<Row> GameRows(string title, string path) =>
    [
        new(What, Loc.T("Spiel (von Hand hinzugefügt)", "Game (added by hand)"), Exact: false),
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
        // come from the same file as the step, and an id nobody knows can be any sentence, so both are marked as such.
        (string Text, bool Exact, bool Named) Id(string kind, string id) => nameOf?.Invoke(kind, id) is { } name ? (Shorten(name), false, true) : device ? (Loc.T("Name nicht bekannt", "Name not known"), false, false) : (id, true, false);
        // A screen without a name here is said in words: its id tells nobody anything, and a file could have any text there.
        string OnScreen(string kind, string id) => nameOf?.Invoke(kind, id) is { } name ? Visible(Shorten(name)) : id == "screen:main" ? Loc.T("Hauptbildschirm", "Main screen") : Loc.T("Ein Bildschirm, den es hier nicht gibt", "A screen that does not exist here");
        string Label(string label, bool fromProfile) => fromProfile ? label + Loc.T(" (vom Profil)", " (from the profile)") : label;
        var known = Steps.StepTable.Find(type, target);
        yield return new Row(What, type switch
        {
            "app" => Loc.T("Programm starten", "Start a program"),
            "script" => Loc.T("Skript ausführen", "Run a script"),
            "hotkey" => Loc.T("Tastenkürzel senden", "Send a key combination"),
            "url" => Loc.T("Webseite öffnen", "Open a web page"),
            "folder" => Loc.T("Ordner öffnen", "Open a folder"),
            "system" when target == "discord" => Loc.T("Discord öffnen", "Open Discord"),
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
        if (type == "system")
        {
            if (target != "discord") yield return new Row(Loc.T("Seite", "Page"), target switch { "audio" => "Sound", "display" => Loc.T("Anzeige", "Display"), _ => Visible(target) }, Exact: false);
            yield break;
        }
        // One of a kind's fixed targets is said by its name already.
        if (known?.Target is null)
        {
            var (shown, exact, chosen) = type switch
            {
                "text" => device ? (Typed(target), false, false) : (Keys(target), true, false),
                // Its own widgets name it to the device, too.
                "ha" => nameOf?.Invoke(type, target) is { } name && name != target ? ($"{Visible(Shorten(name))} ({Visible(target)})", false, false) : (Visible(target), true, false),
                _ when Steps.StepNames.Readable(type) => (Visible(target), true, Steps.StepNames.FreeWords(type)),
                _ when Steps.StepNames.IsScreen(type) => (OnScreen(type, target), false, false),
                _ => Id(type, target) is var id ? (Visible(id.Text), id.Exact, id.Named ? Steps.StepNames.FromProfile(type, target) : id.Exact && Steps.StepNames.FreeWords(type)) : default,
            };
            yield return new Row(Label(type switch
            {
                "url" => Loc.T("Adresse", "Address"),
                "folder" or "claude" or "codex" => Loc.T("Ordner", "Folder"),
                "file" => Loc.T("Datei", "File"),
                "hotkey" => Loc.T("Tasten", "Keys"),
                "text" => "Text",
                "ha" => target.StartsWith("script.", StringComparison.Ordinal) ? Loc.T("Skript", "Script") : target.StartsWith("scene.", StringComparison.Ordinal) ? Loc.T("Szene", "Scene") : Loc.T("Gerät", "Device"),
                "app" or "script" or "package" or "focus" => Loc.T("Programm", "Program"),
                "theme" => "Theme",
                "hdr" or "brightness" or "oled" => Loc.T("Bildschirm", "Screen"),
                "game" => Loc.T("Spiel", "Game"),
                _ => known is null ? Loc.T("Programm", "Program") : Loc.T("Ziel", "Target"),
            }, chosen), shown, exact, Words: type == "text");
        }
        if (known != null && ValueText(step["value"]) is { Length: > 0 } value)
        {
            if (known.Value == Steps.StepValue.Channel)
            {
                var channel = Id(type, value);
                if (channel.Named || device) yield return new Row(Label(Loc.T("Kanal", "Channel"), channel.Named), Visible(channel.Text), Exact: false);
                // Only the number says for sure which channel it is; it stays on the PC (threat model T22).
                if (!device) yield return new Row(Loc.T("Kanalnummer", "Channel number"), Visible(value));
            }
            else if (known.Value == Steps.StepValue.Screen) yield return new Row(Loc.T("Bildschirm", "Screen"), OnScreen(type, value), Exact: false);
            else if (known.Value == Steps.StepValue.DeviceName) yield return new Row(Label(Loc.T("Gerätename", "Device name"), true), Visible(Shorten(value)), Exact: false);
            else if (Words(target, value) is { } happens) yield return new Row(value == "terminal" ? Loc.T("Wo", "Where") : Loc.T("Was passiert", "What happens"), happens, Exact: false);
            else if (Duration(known.Value, value) is { } time) yield return new Row(Loc.T("Dauer", "Duration"), time, Exact: false);
            else yield return new Row(Loc.T("Wert", "Value"), Visible(value) + " %", Exact: false);
        }
        if (Text(step, "arguments") is { Length: > 0 } arguments) yield return new Row(type is "claude" or "codex" ? Loc.T("Aufgabe", "Task") : Loc.T("Argumente", "Arguments"), Visible(arguments), Words: type is "claude" or "codex");
        if (Text(step, "workingDirectory") is { Length: > 0 } folder) yield return new Row(Loc.T("Startordner", "Start folder"), Visible(folder));
    }

    /// <summary>A text that is typed: a line break presses Enter, which runs a line in a terminal, so it is named as the key.</summary>
    private static string Keys(string text) => string.Join("[Enter]", text.Split('\n').Select(line => string.Join("[Tab]", line.Split('\t').Select(Visible))));

    /// <summary>How much of a text is typed, without the text: it can be a password.</summary>
    private static string Typed(string text)
    {
        int enter = text.Count(c => c == '\n'), typed = text.Length - enter;
        return Loc.T($"{typed} Zeichen, " + (enter == 0 ? "ohne Enter" : $"{enter}-mal Enter"),
            (typed == 1 ? "1 character, " : $"{typed} characters, ") + (enter == 0 ? "no Enter" : enter == 1 ? "Enter once" : $"Enter {enter} times"));
    }

    private static string ValueText(JsonNode? value) => value is JsonValue v ? v.TryGetValue<string>(out var text) ? text : v.ToJsonString() : "";
    /// <summary>The words a value can be, or null for a number.</summary>
    private static string? Words(string target, string value) => value switch
    {
        // Scripts and scenes can only be started.
        "on" when Steps.Step.HaValue(target) == Steps.Step.HaLevel.OnlyOn => Loc.T("starten", "start"),
        "on" => Loc.T("einschalten", "turn on"),
        "off" => Loc.T("ausschalten", "turn off"),
        "toggle" => Loc.T("an- oder ausschalten", "turn on or off"),
        "terminal" => Loc.T("im Terminal", "in the terminal"),
        _ => null,
    };
    private static string? Duration(Steps.StepValue kind, string value)
    {
        if (kind is not (Steps.StepValue.Seconds or Steps.StepValue.ClipSeconds or Steps.StepValue.TimerMinutes or Steps.StepValue.SleepMinutes) || !double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var time)) return null;
        var number = time.ToString("0.##", CultureInfo.InvariantCulture).Replace(".", Loc.T(",", "."), StringComparison.Ordinal);
        return (kind is Steps.StepValue.Seconds or Steps.StepValue.ClipSeconds, time == 1) switch
        {
            (true, true) => Loc.T("1 Sekunde", "1 second"),
            (true, false) => Loc.T($"{number} Sekunden", $"{number} seconds"),
            (false, true) => Loc.T("1 Minute", "1 minute"),
            (false, false) => Loc.T($"{number} Minuten", $"{number} minutes"),
        };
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

    /// <summary>Asks about a game from an imported profile; true only for "Ausführen" (Run). Runs on the UI thread.</summary>
    public static bool Ask(string title, IReadOnlyList<Row> rows) => Build(title, rows, Owner).Window.ShowDialog() == true;

    /// <summary>Asks about a shortcut and says why.</summary>
    internal static Steps.StepAnswer Ask(string title, IReadOnlyList<Row> rows, Steps.StepQuestion why)
    {
        var dialog = Build(title, rows, Owner, why: why);
        return new(dialog.Window.ShowDialog() == true, dialog.Stop?.IsChecked == true);
    }

    private static Window? Owner => Application.Current?.MainWindow is { IsVisible: true } main ? main : null;

    /// <summary>Why it asks, in one or two short sentences (as DeviceAsk.tsx on a phone or tablet). "Every time" can be the person's
    /// switch or an import from before 0.36, and nobody can tell them apart: the sentence is true for both.</summary>
    internal static string Why(Steps.StepQuestion why)
    {
        var every = Loc.T("EmberDeck fragt hier jedes Mal.", "EmberDeck asks here every time.");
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
        if (why != null) Say(Why(why), 6);
        Say(Loc.T("Bitte prüfe, was gleich passiert. Im Zweifel: Abbrechen.", "Please check what is about to happen. If in doubt, cancel."), 14);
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
                foreach (var run in Runs(row.Value, row.Words)) value.Inlines.Add(run);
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

    /// <summary>The value with every [U+XXXX] marker and every character outside printable ASCII highlighted; of those, in a running
    /// text only a letter that pretends to be another one.</summary>
    private static IEnumerable<Run> Runs(string value, bool words)
    {
        var plain = new StringBuilder();
        for (int i = 0, length; i < value.Length; i += length)
        {
            var marker = value[i] == '[' && i + 2 < value.Length && value[i + 1] == 'U' && value[i + 2] == '+' ? value.IndexOf(']', i) : -1;
            length = marker > 0 ? marker + 1 - i : char.IsSurrogatePair(value, i) ? 2 : 1;
            var stands = marker > 0 || (value[i] is < ' ' or > '~' && (!words || Pretends(value, i)));
            if (!stands) { plain.Append(value, i, length); continue; }
            if (plain.Length > 0) { yield return new Run(plain.ToString()); plain.Clear(); }
            yield return new Run(value.Substring(i, length)) { Background = Brushes.Gold, Foreground = Brushes.Black, FontWeight = FontWeights.Bold };
        }
        if (plain.Length > 0) yield return new Run(plain.ToString());
    }

    /// <summary>Whether this letter is of another alphabet than the Latin word it stands in: with a Cyrillic letter "example" is
    /// another address, and nobody can see it.</summary>
    private static bool Pretends(string text, int at)
    {
        bool Letter(int i) => char.IsLetter(text, i > 0 && char.IsSurrogatePair(text, i - 1) ? i - 1 : i);
        bool Latin(int i) => Letter(i) && text[i] is <= '\u024F' or (>= '\u1E00' and <= '\u1EFF');
        if (!Letter(at) || Latin(at)) return false;
        for (var i = at - 1; i >= 0 && Letter(i); i--) if (Latin(i)) return true;
        for (var i = at + 1; i < text.Length && (Letter(i) || char.IsLowSurrogate(text[i])); i++) if (Latin(i)) return true;
        return false;
    }
}
