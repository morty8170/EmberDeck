using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using EmberDeck.Services;

namespace EmberDeck.Agents;

/// <summary>
/// When the notices about Claude and Codex are over. Every other source keeps its notices until the person removes them.
/// What an event tells goes at once (ClaudeTelemetry, ClaudeAdapter, CodexAdapter): a question once it is answered, the end
/// of an answer with the session's next round, a reached limit with a lower value. This class does what only the clock and
/// the reader tell: at the start, once a minute (<see cref="Tick"/>) and when the list was read and closed
/// (<see cref="ListClosed"/>). It only takes entries off lists; it never answers a request.
/// <para>Ids: "claude:&lt;hash of the session&gt;:ask|end|note:…", "claude:account:limit:&lt;window&gt;:&lt;reset in Unix
/// seconds&gt;", "codex:&lt;thread&gt;:&lt;turn&gt;" (the end of a task) and "codex:&lt;thread&gt;:unsupported:…".</para>
/// </summary>
internal sealed class AgentNotices
{
    internal const string LimitPrefix = "claude:account:limit:";
    /// <summary>The longest a notice stays that nobody read, and a question nobody answered.</summary>
    internal static readonly TimeSpan Longest = TimeSpan.FromHours(24);
    /// <summary>How often the clock is asked at most.</summary>
    internal static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);
    private readonly NotificationCenter _notifications;
    private readonly RequestBroker _requests;
    private readonly Func<DateTimeOffset> _now;
    /// <summary>The notices of the last run (by id: a clock that is set back makes none of today's one of them).</summary>
    private readonly HashSet<string> _before;
    private DateTimeOffset _last;

    /// <summary>The start of EmberDeck: what is over leaves the lists before the interface reads them (requests: the
    /// broker's own start), also what was read before.</summary>
    /// <param name="now">The clock (tests).</param>
    public AgentNotices(NotificationCenter notifications, RequestBroker requests, Func<DateTimeOffset>? now = null)
    {
        _notifications = notifications; _requests = requests; _now = now ?? (() => DateTimeOffset.UtcNow);
        _last = _now();
        _before = [.. notifications.Read().Select(notice => notice.Id)];
        Sweep(read: true);
    }

    /// <summary>From the regular update: looks at the clock at most once a minute. Nothing over: nothing is written.</summary>
    public void Tick()
    {
        var now = _now();
        if ((now - _last).Duration() < Interval) return;
        _last = now;
        _requests.Sweep();
        Sweep(read: false);
    }

    /// <summary>The list "Meldungen" was closed: what was read in it goes now, so nothing leaves it while somebody reads.</summary>
    public void ListClosed() => Sweep(read: true);

    /// <summary>"Jetzt entfernen": the requests with an unclear outcome go, and with them the notices of their questions
    /// (not of a session that asks again meanwhile).</summary>
    public void DismissUnclear()
    {
        var questions = _requests.DismissStale().Where(request => !_requests.HasOpen(request.SessionId)).Select(request => Session(request.SessionId) + "ask:").ToArray();
        _notifications.Expire(notice => questions.Any(question => notice.Id.StartsWith(question, StringComparison.Ordinal)));
    }

    private void Sweep(bool read)
    {
        var now = _now();
        _notifications.Expire(notice => notice.Source is "Claude Code" or "Codex"
            && (Over(notice, now) || (read && notice.Read && KindOf(notice) == Kind.Message)));
    }

    /// <summary>A question stays until it is answered and a limit until its reset, read or not; a message (the end of an
    /// answer, an error, a declined request) only until it is read.</summary>
    private enum Kind { Question, Limit, Message }

    private static Kind KindOf(DeckNotification notice)
    {
        if (notice.Id.StartsWith(LimitPrefix, StringComparison.Ordinal)) return Kind.Limit;
        if (notice.Id.StartsWith("claude:", StringComparison.Ordinal) && notice.Id.Split(':') is [_, _, var kind, ..]) return kind == "ask" ? Kind.Question : Kind.Message;
        // Until 0.34 the id was a single hash: only the title tells what it was.
        return notice.Title switch
        {
            "Claude wartet auf Freigabe" or "Claude hat eine Rückfrage" or "Claude wartet auf dich" => Kind.Question,
            "5-Stunden-Limit erreicht" or "Wochenlimit erreicht" => Kind.Limit,
            _ => Kind.Message,
        };
    }

    private bool Over(DeckNotification notice, DateTimeOffset now)
    {
        // (Duration: a clock that was set back never keeps an entry for good.)
        var age = (now - notice.Time).Duration();
        return KindOf(notice) switch
        {
            Kind.Limit when Reset(notice.Id) is { } reset => now.ToUnixTimeSeconds() >= reset,
            Kind.Limit when notice.Title.StartsWith('5') => age >= TimeSpan.FromHours(5),
            // From before this start: whether Claude still waits is as unclear as the request it belonged to.
            Kind.Question when _before.Contains(notice.Id) => age >= RequestBroker.UnclearFor,
            _ => age >= Longest,
        };
    }

    private static long? Reset(string id) =>
        long.TryParse(id[(id.LastIndexOf(':') + 1)..], NumberStyles.None, CultureInfo.InvariantCulture, out var reset) ? reset : null;

    internal static string Hash(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..16];
    /// <summary>The start of the ids of a Claude session's notices (never the session id itself).</summary>
    internal static string Session(string id) => "claude:" + Hash(id) + ":";
    internal static Func<DeckNotification, bool> With(string prefix) => notice => notice.Id.StartsWith(prefix, StringComparison.Ordinal);
    /// <summary>The ends of a Codex thread's tasks, without its declined requests.</summary>
    internal static Func<DeckNotification, bool> CodexEnds(string thread) => notice =>
        notice.Id.StartsWith("codex:" + thread + ":", StringComparison.Ordinal) && !notice.Id.StartsWith("codex:" + thread + ":unsupported:", StringComparison.Ordinal);
}
