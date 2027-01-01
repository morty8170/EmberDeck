using System.Text;

namespace EmberDeck.Agents;

/// <summary>
/// What was said in a session, for "agents.session": the person's tasks and the agent's answers, oldest first, at most the
/// last <see cref="MaxEntries"/> and <see cref="MaxCharacters"/>. The answer that is being written is not in it: it is the
/// session's "output" until its turn ends. Kept in memory only, never written to disk or into the log.
/// </summary>
internal sealed class Conversation
{
    public const int MaxEntries = 40, MaxCharacters = 60_000;
    private sealed record Entry(string Who, string Text, DateTimeOffset? At);
    private readonly LinkedList<Entry> _entries = [];
    private readonly StringBuilder _writing = new();
    private int _characters;
    /// <summary>There was more than is kept or could be read.</summary>
    public bool More { get; set; }

    public void You(string text, DateTimeOffset? at) => Add("you", text, at);
    public void Agent(string text, DateTimeOffset? at) => Add("agent", text, at);

    /// <summary>A part of the answer that is being written.</summary>
    public void Write(string text)
    {
        if (_writing.Length > 0) _writing.Append("\n\n");
        _writing.Append(text);
        if (_writing.Length <= MaxCharacters) return;
        _writing.Remove(0, _writing.Length - MaxCharacters);
        More = true;
    }
    /// <summary>The turn is over: its answer belongs to the conversation.</summary>
    public void Finish(DateTimeOffset at)
    {
        var answer = _writing.ToString();
        _writing.Clear();
        Agent(answer, at);
    }

    private void Add(string who, string text, DateTimeOffset? at)
    {
        text = text.Trim();
        if (text.Length == 0) return;
        if (text.Length > MaxCharacters) { text = End(text, MaxCharacters); More = true; }
        _entries.AddLast(new Entry(who, text, at)); _characters += text.Length;
        while (_entries.Count > MaxEntries || _characters > MaxCharacters)
        {
            _characters -= _entries.First!.Value.Text.Length;
            _entries.RemoveFirst(); More = true;
        }
    }
    /// <summary>The last characters of a text, never beginning with half of one (an emoji has two).</summary>
    private static string End(string text, int length) => text[^length..] is var end && char.IsLowSurrogate(end[0]) ? end[1..] : text[^length..];

    public object Answer() => new { turns = _entries.Select(entry => new { who = entry.Who, text = entry.Text, at = entry.At }).ToArray(), more = More };
}
