using System.Text.Json.Serialization;

namespace EmberDeck.Agents;

/// <summary>A stretch of time in which one task of an agent worked or waited for the person. <paramref name="To"/> is null
/// while it goes on; <paramref name="End"/> stands on the last stretch of a turn only (done, failed, stopped, lost).</summary>
public sealed record ActivitySpan(string Agent, string State, DateTimeOffset From, DateTimeOffset? To,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? End, string Session);

/// <summary>"agents.activity": the stretches by their beginning, oldest first. One that has run for longer begins before
/// <paramref name="Since"/>, from when on EmberDeck knows about them (two hours ago, or its own start).</summary>
public sealed record ActivityAnswer(DateTimeOffset Since, ActivitySpan[] Spans);

/// <summary>
/// When Codex and Claude Code worked, waited for the person, finished, failed or were stopped: the last two hours, at most
/// <see cref="MaxSpans"/> stretches, in memory only and never written anywhere (no file, no log, no report). It knows a task
/// by its session id alone, never by a title, a folder or a text. Fed with every change of the adapters
/// (<see cref="CodexAdapter.Note"/>, <see cref="ClaudeAdapter.Note"/>), so it says exactly what the KI-Center says; a watched
/// session is only as well known as Claude's hooks tell. Thread-safe; its lock is taken last and calls nobody.
/// </summary>
public sealed class AgentActivity(Func<DateTimeOffset>? clock = null)
{
    public const string Codex = "codex", Claude = "claude";
    public const string Working = "working", Waiting = "waiting";
    public const string Done = "done", Failed = "failed", Stopped = "stopped", Lost = "lost";
    public static readonly TimeSpan Kept = TimeSpan.FromHours(2);
    public const int MaxSpans = 300;
    /// <summary>What is shorter than this and has no end nobody could see: it does not cut a stretch in two.</summary>
    internal static readonly TimeSpan Blink = TimeSpan.FromSeconds(1);
    /// <summary>A clock set back by more than this starts the record over (the old times would lie in the future).</summary>
    private static readonly TimeSpan SetBack = TimeSpan.FromMinutes(1);

    /// <summary>A task as an adapter knows it now: working, waiting or neither (null), and then how its turn ended.</summary>
    /// <param name="At">When its turn ended, if that is not now: nobody heard of the task since.</param>
    internal readonly record struct Seen(string Session, string? State, string? End, DateTimeOffset? At = null);

    private sealed class Span(string agent, string session, string state, DateTimeOffset from)
    {
        public string Agent => agent;
        public string Session => session;
        public string State => state;
        public DateTimeOffset From { get; set; } = from;
        public DateTimeOffset? To { get; set; }
        public string? End { get; set; }
    }

    private readonly Lock _gate = new();
    /// <summary>By their beginning.</summary>
    private readonly List<Span> _spans = [];
    private readonly Dictionary<(string Agent, string Session), Span> _open = [];
    private DateTimeOffset _since = clock?.Invoke() ?? DateTimeOffset.UtcNow, _last;
    private long _version;

    /// <summary>Counts the changes: the state carries it, so whoever shows the record reads it again only then.</summary>
    public long Version => Interlocked.Read(ref _version);

    /// <summary>All tasks of an agent as they are now. One that is not among them any more was taken off the list.</summary>
    internal void See(string agent, IEnumerable<Seen> tasks)
    {
        lock (_gate)
        {
            var now = Now();
            var changed = false;
            var gone = _open.Keys.Where(key => key.Agent == agent).ToHashSet();
            foreach (var task in tasks)
            {
                gone.Remove((agent, task.Session));
                var open = _open.GetValueOrDefault((agent, task.Session));
                if (open?.State == task.State) continue;
                if (open != null) Close(open, task.At is { } at && at < now ? at < open.From ? open.From : at : now, task.State == null ? task.End ?? Stopped : null);
                if (task.State != null) Open(agent, task.Session, task.State, now);
                changed = true;
            }
            foreach (var key in gone) { Close(_open[key], now, Stopped); changed = true; }
            if (!changed) return;
            Trim(now);
            Interlocked.Increment(ref _version);
        }
    }

    /// <summary>EmberDeck closes: nobody can say what becomes of the tasks that run now.</summary>
    public void End()
    {
        lock (_gate)
        {
            if (_open.Count == 0) return;
            var now = Now();
            foreach (var open in _open.Values.ToArray()) Close(open, now, Lost);
            Interlocked.Increment(ref _version);
        }
    }

    /// <summary>"agents.activity".</summary>
    public ActivityAnswer Read()
    {
        lock (_gate)
        {
            var now = Now();
            Trim(now);
            var since = now - Kept;
            return new(since > _since ? since : _since, [.. _spans.Select(s => new ActivitySpan(s.Agent, s.State, s.From, s.To, s.End, s.Session))]);
        }
    }

    private void Open(string agent, string session, string state, DateTimeOffset now)
    {
        // The same as just before, after a blink of something else: it went on.
        if (_spans.FindLast(s => s.Agent == agent && s.Session == session) is { End: null, To: { } to } before && before.State == state && now - to < Blink)
        {
            before.To = null;
            _open[(agent, session)] = before;
            return;
        }
        var span = new Span(agent, session, state, now);
        _spans.Add(span);
        _open[(agent, session)] = span;
    }

    private void Close(Span span, DateTimeOffset now, string? end)
    {
        _open.Remove((span.Agent, span.Session));
        if (end == null && now - span.From < Blink) { _spans.Remove(span); return; }
        (span.To, span.End) = (now, end);
    }

    private void Trim(DateTimeOffset now)
    {
        _spans.RemoveAll(s => s.To is { } to && now - to > Kept);
        for (var i = 0; _spans.Count > MaxSpans && i < _spans.Count;)
            if (_spans[i].To == null) i++; else _spans.RemoveAt(i);
    }

    /// <summary>The time now, never before the last one. A clock that was set back a good while starts the record over: what
    /// runs begins now.</summary>
    private DateTimeOffset Now()
    {
        var now = clock?.Invoke() ?? DateTimeOffset.UtcNow;
        if (_last - now > SetBack)
        {
            _spans.RemoveAll(s => s.To != null);
            foreach (var span in _spans) span.From = now;
            _since = now;
        }
        else if (now < _last) return _last;
        return _last = now;
    }
}

public sealed partial class CodexAdapter
{
    /// <summary>The tasks EmberDeck started, as they are now, for <paramref name="activity"/>.</summary>
    internal void Note(AgentActivity activity)
    {
        // Looked at and handed over in one go: two changes at the same time never arrive in the wrong order.
        lock (_stateGate)
            activity.See(AgentActivity.Codex, [.. _sessions.Where(pair => _owned.Contains(pair.Key)).Select(pair => Text(pair.Value["status"]) switch
            {
                "starting" or "running" => new AgentActivity.Seen(pair.Key, AgentActivity.Working, null),
                "waiting" => new(pair.Key, AgentActivity.Waiting, null),
                "completed" => new(pair.Key, null, AgentActivity.Done),
                "error" or "failed" => new(pair.Key, null, AgentActivity.Failed),
                "disconnected" => new(pair.Key, null, AgentActivity.Lost),
                _ => new(pair.Key, null, AgentActivity.Stopped),
            })]);
    }
}

public sealed partial class ClaudeAdapter
{
    /// <summary>EmberDeck's own tasks and the watched sessions, as they are now, for <paramref name="activity"/>.</summary>
    internal void Note(AgentActivity activity)
    {
        lock (_gate)
            activity.See(AgentActivity.Claude, [.. _telemetry.Sessions.Select(pair => ClaudeTelemetry.Text(pair.Value["status"]) switch
            {
                // Esc: Claude tells no end of the answer.
                "running" or "waiting" when _telemetry.AtPrompt(pair.Key) => new AgentActivity.Seen(pair.Key, null, AgentActivity.Stopped),
                // A terminal that opens does not work yet: it tells its first task itself.
                "starting" when !Yes(pair.Value["headless"]) => new(pair.Key, null, AgentActivity.Stopped),
                "starting" or "running" => new(pair.Key, AgentActivity.Working, null),
                "waiting" => new(pair.Key, AgentActivity.Waiting, null),
                "completed" => new(pair.Key, null, AgentActivity.Done, _telemetry.GaveUpFrom(pair.Key)),
                "error" => new(pair.Key, null, AgentActivity.Failed),
                _ => new(pair.Key, null, AgentActivity.Stopped),
            })]);
    }
}
