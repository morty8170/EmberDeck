namespace EmberDeck.Services.Report;

/// <summary>The last host events in memory (a ring of <see cref="Capacity"/> entries), written out only into a report or
/// next to a serious error (Log.Error with area fatal, ui or task). Nothing goes to disk on its own. Area and key are
/// own constant identifiers, the value a short token (state name, count, version); anything else is refused, so no
/// title, path, name or message from outside can ever end up here. One Add costs a lock and an array write.</summary>
internal static class Breadcrumbs
{
    public const int Capacity = 300;
    // A struct ring: Add allocates nothing (area, key and the usual values are string constants).
    private readonly record struct Entry(long Ticks, string Area, string Key, string? Value);
    private static readonly Entry[] Ring = new Entry[Capacity];
    private static readonly object Gate = new();
    private static int _next, _count;
    /// <summary>The clock (UTC ticks); tests set a fixed one.</summary>
    internal static Func<long> Clock { get; set; } = () => DateTime.UtcNow.Ticks;

    /// <summary>Remembers one event. Area and key: own identifiers (^[a-z0-9][a-z0-9.-]{0,39}$, otherwise the event is
    /// ignored); value: a short token (^[A-Za-z0-9._-]{0,40}$, otherwise it is dropped and only area and key stay).</summary>
    public static void Add(string area, string key, string? value = null)
    {
        if (!IsIdentifier(area) || !IsIdentifier(key)) return;
        if (value != null && !IsToken(value)) value = null;
        if (value is { Length: 0 }) value = null;
        var ticks = Clock();
        lock (Gate)
        {
            Ring[_next] = new Entry(ticks, area, key, value);
            _next = (_next + 1) % Capacity;
            if (_count < Capacity) _count++;
        }
    }

    /// <summary>The kept events, oldest first.</summary>
    public static IReadOnlyList<Breadcrumb> Snapshot() => Last(Capacity);

    /// <summary>The newest <paramref name="max"/> events, oldest first.</summary>
    internal static IReadOnlyList<Breadcrumb> Last(int max)
    {
        lock (Gate)
        {
            var take = Math.Min(Math.Max(max, 0), _count);
            var list = new Breadcrumb[take];
            var start = (_next - take + Capacity) % Capacity;
            for (var i = 0; i < take; i++)
            {
                var e = Ring[(start + i) % Capacity];
                list[i] = new Breadcrumb(new DateTimeOffset(e.Ticks, TimeSpan.Zero), e.Area, e.Key, e.Value);
            }
            return list;
        }
    }

    /// <summary>The newest events as one compact text for a log line next to a serious error: "-12s display.monitors=2"
    /// per event (seconds before <paramref name="now"/>), separated by "; ". Only own identifiers and tokens.</summary>
    internal static string Compact(int max, DateTimeOffset now) =>
        string.Join("; ", Last(max).Select(b =>
            $"-{Math.Max(0, (long)(now - b.At).TotalSeconds).ToString(System.Globalization.CultureInfo.InvariantCulture)}s {b.Area}.{b.Key}" + (b.Value == null ? "" : "=" + b.Value)));

    /// <summary>Forgets everything (tests).</summary>
    internal static void Clear() { lock (Gate) { Array.Clear(Ring); _next = 0; _count = 0; } }

    /// <summary>^[a-z0-9][a-z0-9.\-]{0,39}$ without a regular expression (Add is called on hot paths).</summary>
    internal static bool IsIdentifier(string? text)
    {
        if (text is not { Length: > 0 and <= 40 }) return false;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            var ok = c is (>= 'a' and <= 'z') or (>= '0' and <= '9') || (i > 0 && c is '.' or '-');
            if (!ok) return false;
        }
        return true;
    }

    /// <summary>^[A-Za-z0-9._\-]{0,40}$ without a regular expression.</summary>
    internal static bool IsToken(string? text)
    {
        if (text is not { Length: <= 40 }) return false;
        foreach (var c in text)
            if (c is not ((>= 'a' and <= 'z') or (>= 'A' and <= 'Z') or (>= '0' and <= '9') or '.' or '_' or '-')) return false;
        return true;
    }
}
