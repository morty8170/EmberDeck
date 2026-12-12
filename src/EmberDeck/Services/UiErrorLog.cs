using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>Marks interface (JavaScript) errors in the log; carries no message of its own.</summary>
public sealed class InterfaceError : Exception
{
    public InterfaceError() { }
    public InterfaceError(string message) : base(message) { }
    public InterfaceError(string message, Exception inner) : base(message, inner) { }
}

/// <summary>
/// Command "ui.error": errors of the interface (a widget that failed to draw, an uncaught error) are written to the
/// normal log with area "ui-…". Only a short, cleaned description: paths and addresses other than the interface's own
/// are replaced, at most ten entries a minute.
/// </summary>
public sealed partial class UiErrorLog(Func<DateTime>? clock = null)
{
    private const int Limit = 10;
    private readonly Func<DateTime> _clock = clock ?? (() => DateTime.UtcNow);
    private readonly Queue<DateTime> _recent = new();
    private readonly object _gate = new();
    private static readonly string[] Kinds = ["render", "error", "promise", "listener"];

    /// <summary>Writes one entry; false when the limit is reached.</summary>
    public bool Record(JsonNode? args)
    {
        lock (_gate)
        {
            var now = _clock();
            while (_recent.Count > 0 && now - _recent.Peek() > TimeSpan.FromMinutes(1)) _recent.Dequeue();
            if (_recent.Count >= Limit) return false;
            _recent.Enqueue(now);
        }
        var kind = Text(args, "kind");
        if (!Kinds.Contains(kind)) kind = "error";
        Log.Error("ui-" + kind, new InterfaceError(), Describe(Text(args, "message"), Text(args, "stack"), Text(args, "component")));
        return true;
    }

    /// <summary>Message and the first place it happened, without paths, foreign addresses or line breaks.</summary>
    internal static string Describe(string message, string stack, string component)
    {
        var where = FirstFrame().Match(stack) is { Success: true } frame ? frame.Value : component;
        return Clean($"{message} @ {where}");
    }

    internal static string Clean(string text)
    {
        text = ForeignUrl().Replace(text, "<url>");
        text = DrivePath().Replace(text, "<path>");
        text = Whitespace().Replace(text, " ").Trim();
        return text.Length > 120 ? text[..120] : text;
    }

    private static string Text(JsonNode? args, string key)
    {
        try { var value = args?[key]?.GetValue<string>() ?? ""; return value.Length > 400 ? value[..400] : value; }
        catch (InvalidOperationException) { return ""; }
    }

    [GeneratedRegex(@"(?<![\w/])[A-Za-z]:[\\/](?!/)[^\s'""()|]*|\\\\[^\s'""()|]+")] private static partial Regex DrivePath();
    [GeneratedRegex(@"\b(?:https?|file)://(?!emberdeck\.local/)[^\s'""()|]+", RegexOptions.IgnoreCase)] private static partial Regex ForeignUrl();
    [GeneratedRegex(@"\s+")] private static partial Regex Whitespace();
    [GeneratedRegex(@"[\w$.<>]+ \(https://emberdeck\.local/[^\s)]+\)|https://emberdeck\.local/[^\s)|]+")] private static partial Regex FirstFrame();
}
