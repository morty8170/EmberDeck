using System.Security.Cryptography;
using System.Text;
using EmberDeck.Services.Remote;

namespace EmberDeck.Services;

/// <summary>One notification on its way into the <see cref="PhoneInbox"/>. <paramref name="Key"/> is what its phone calls it
/// (never shown), <paramref name="Time"/> when it came there, <paramref name="Quiet"/>: list it, no banner. Says nothing of
/// itself when written as text, so none of it slips into a log.</summary>
public sealed record PhoneItem(string Key, string App, string Kind, string? Title, string? Text, DateTimeOffset Time, bool Quiet)
{
    public override string ToString() => nameof(PhoneItem);
}

/// <summary>
/// The notifications of phones, for the card "Vom Handy" (ruling R20, THREAT_MODEL T46), shared by both ways they come: the
/// Android app (RemoteNotices) and the iPhone over Bluetooth (Services/Ancs).
/// <para><b>Memory only.</b> This class has no path, no serializer and no log line with anything of a notice, and it is not
/// part of <see cref="NotificationCenter"/>, which writes its entries to disk. What comes out (<see cref="View"/>) is for the
/// panel alone: the state key "phone" never goes to a device. PhoneNoticePrivacyTests searches the data folder, log, report
/// and every device's stream for it.</para>
/// <para>While Windows is locked, or its state cannot be read, <see cref="View"/> gives app names and counts only. The inbox
/// asks the session itself, so no caller can forget to.</para>
/// <para>Thread-safe. <see cref="Changed"/> is raised later on another thread and once for many changes, so a caller may hold
/// a lock of its own while it changes the inbox.</para>
/// </summary>
public sealed class PhoneInbox : IDisposable
{
    /// <summary>Notices kept of one phone; the oldest go first.</summary>
    public const int MaxPerPhone = RemoteNotifyCrypto.MaxNotices;
    /// <summary>A notice leaves this long after its time.</summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(RemoteNotifyCrypto.MaxAgeSeconds);
    /// <summary>How often old ones are looked for while there are any (a timer does not count the PC's sleep).</summary>
    private static readonly TimeSpan Look = TimeSpan.FromMinutes(15);
    /// <summary>The same notice sent again with a time this close is the same: nothing changed.</summary>
    private static readonly TimeSpan SameTime = TimeSpan.FromMinutes(1);
    private const string Nameless = "App";
    /// <summary>Deleted ones, and ones the limit pushed out, remembered per phone at most; the oldest are forgotten first.</summary>
    private const int MaxRemembered = 256;

    private sealed record Entry(string Id, string App, string Kind, string? Title, string? Text, DateTimeOffset Time, long Arrived, long Order, long Alert, bool Read);

    private sealed class Phone
    {
        public Dictionary<string, Entry> Entries { get; } = new(StringComparer.Ordinal);
        /// <summary>Deleted on the deck while the phone still has them: key to a keyed hash of what they said.</summary>
        public Dictionary<string, (string Said, long Order)> Deleted { get; } = new(StringComparer.Ordinal);
        /// <summary>Pushed out by the limit, the same way: whoever deletes all means these too.</summary>
        public Dictionary<string, (string Said, long Order)> Pushed { get; } = new(StringComparer.Ordinal);
    }

    private readonly object _gate = new();
    private readonly Dictionary<string, Phone> _phones = new(StringComparer.Ordinal);
    private readonly byte[] _hashKey = RandomNumberGenerator.GetBytes(32);
    private readonly SessionLock _session;
    private readonly TimeProvider _clock;
    private readonly Action<Action> _post;
    private readonly ITimer _timer;
    private long _order, _alerts;
    private int _told;
    private bool _closed;

    /// <param name="session">Whether Windows is locked; its changes raise <see cref="Changed"/>.</param>
    /// <param name="clock">The clock (tests).</param>
    /// <param name="post">Runs the raising of <see cref="Changed"/> later (tests); default the thread pool.</param>
    public PhoneInbox(SessionLock session, TimeProvider? clock = null, Action<Action>? post = null)
    {
        _session = session ?? throw new ArgumentNullException(nameof(session));
        _clock = clock ?? TimeProvider.System;
        _post = post ?? (run => ThreadPool.UnsafeQueueUserWorkItem(_ => run(), null));
        _timer = _clock.CreateTimer(_ => { lock (_gate) { if (Expire()) Tell(); else Settle(); } }, null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
        _session.Changed += Tell;
    }

    /// <summary>What <see cref="View"/> gives may be different now. Any thread.</summary>
    public event Action? Changed;

    /// <summary>What a phone says: first <paramref name="gone"/> (or, with <paramref name="all"/>, everything of it that is not
    /// in <paramref name="list"/>) leaves, then the list goes in; the same key replaces, the later of two equal ones counts.
    /// A notice deleted on the deck stays away until its text changes.</summary>
    /// <param name="phone">The phone, by any name of its own ("android:…", "iphone"); never shown.</param>
    public void Put(string phone, IReadOnlyList<PhoneItem> list, IReadOnlyCollection<string>? gone = null, bool all = false)
    {
        ArgumentException.ThrowIfNullOrEmpty(phone);
        ArgumentNullException.ThrowIfNull(list);
        // Asked outside the lock (a call into Windows).
        var locked = Locked();
        lock (_gate)
        {
            if (_closed) return;
            var changed = Expire();
            if (!_phones.TryGetValue(phone, out var held)) _phones[phone] = held = new Phone();
            if (all)
            {
                var named = list.Select(i => i.Key).ToHashSet(StringComparer.Ordinal);
                gone = [.. held.Entries.Keys.Concat(held.Deleted.Keys).Concat(held.Pushed.Keys).Where(key => !named.Contains(key))];
            }
            foreach (var key in gone ?? [])
            {
                changed |= held.Entries.Remove(key);
                held.Deleted.Remove(key);
                held.Pushed.Remove(key);
            }
            foreach (var item in list) changed |= Take(held, item, locked);
            foreach (var (old, entry) in held.Entries.OrderByDescending(e => e.Value.Time).ThenByDescending(e => e.Value.Order).Skip(MaxPerPhone).ToArray())
            {
                held.Entries.Remove(old);
                Remember(held.Pushed, old, Said(entry));
            }
            Settle();
            if (changed) Tell();
        }
    }

    /// <summary>One notice of a phone (inside the lock); whether anything a person could see changed.</summary>
    private bool Take(Phone held, PhoneItem item, bool locked)
    {
        var now = _clock.GetUtcNow();
        var time = item.Time > now ? now : item.Time;
        if (now - time >= Lifetime) return held.Entries.Remove(item.Key);
        var app = PhoneText.Clean(item.App, RemoteNotifyCrypto.AppLimit) ?? Nameless;
        var title = PhoneText.Clean(item.Title, RemoteNotifyCrypto.TitleLimit);
        var text = PhoneText.Clean(item.Text, RemoteNotifyCrypto.TextLimit);
        var kind = NotifyMessage.Kinds.Contains(item.Kind) ? item.Kind : NotifyMessage.OtherKind;
        if (held.Deleted.TryGetValue(item.Key, out var said))
        {
            if (said.Said == Said(app, title, text)) return false;
            held.Deleted.Remove(item.Key);
        }
        held.Pushed.Remove(item.Key);
        held.Entries.TryGetValue(item.Key, out var before);
        var sameText = before != null && before.Title == title && before.Text == text;
        if (sameText && before!.App == app && before.Kind == kind && (before.Time - time).Duration() < SameTime) return false;
        var alert = sameText ? before!.Alert : item.Quiet || locked ? 0 : ++_alerts;
        held.Entries[item.Key] = new Entry(before?.Id ?? "phone:" + RemoteCrypto.B64Url(RandomNumberGenerator.GetBytes(12)), app, kind, title, text, time,
            _clock.GetTimestamp(), ++_order, alert, sameText && before!.Read);
        return true;
    }

    /// <summary>Forgets a phone: its right was switched off, it was removed, sharing ended.</summary>
    public void Drop(string phone)
    {
        lock (_gate)
        {
            if (!_phones.Remove(phone, out var held)) return;
            Settle();
            if (held.Entries.Count > 0) Tell();
        }
    }

    /// <summary>The person deletes one notice on the deck, or all (null; also those of a phone that no longer fitted here). The
    /// phone keeps its own.</summary>
    public void Delete(string? id)
    {
        lock (_gate)
        {
            var changed = false;
            foreach (var held in _phones.Values)
            {
                if (id == null)
                {
                    foreach (var (key, pushed) in held.Pushed.OrderBy(p => p.Value.Order)) Remember(held.Deleted, key, pushed.Said);
                    held.Pushed.Clear();
                }
                foreach (var (key, entry) in held.Entries.Where(e => id == null || e.Value.Id == id).ToArray())
                {
                    held.Entries.Remove(key);
                    Remember(held.Deleted, key, Said(entry));
                    changed = true;
                }
            }
            Settle();
            if (changed) Tell();
        }
    }

    /// <summary>The person has seen them.</summary>
    public void MarkRead()
    {
        lock (_gate)
        {
            var changed = false;
            foreach (var held in _phones.Values)
                foreach (var (key, entry) in held.Entries.Where(e => !e.Value.Read).ToArray()) { held.Entries[key] = entry with { Read = true }; changed = true; }
            if (changed) Tell();
        }
    }

    /// <summary>
    /// What the panel may show right now, newest first:
    /// <c>{ locked: false, count, items: [{ id, app, kind, title, text, at, read, alert }] }</c>; <c>title</c> and <c>text</c>
    /// may be null. <c>alert</c> is 0 for one that raises no banner, else a number that grows with every banner-worthy
    /// change: the interface shows a banner for one above the highest it has seen, and takes the first view it gets as
    /// seen. While Windows is locked: <c>{ locked: true, count, apps: [{ app, count }] }</c>. For the panel only.
    /// </summary>
    public JsonObject View()
    {
        var locked = Locked();
        lock (_gate)
        {
            if (Expire()) Tell();
            var entries = _phones.Values.SelectMany(p => p.Entries.Values).OrderByDescending(e => e.Time).ThenByDescending(e => e.Order).ToArray();
            var view = new JsonObject { ["locked"] = locked, ["count"] = entries.Length };
            if (locked)
                view["apps"] = new JsonArray([.. entries.GroupBy(e => e.App, StringComparer.Ordinal).Select(g => (JsonNode)new JsonObject { ["app"] = g.Key, ["count"] = g.Count() })]);
            else
                view["items"] = new JsonArray([.. entries.Select(e => (JsonNode)new JsonObject
                {
                    ["id"] = e.Id, ["app"] = e.App, ["kind"] = e.Kind, ["title"] = e.Title, ["text"] = e.Text, ["at"] = e.Time, ["read"] = e.Read, ["alert"] = e.Alert,
                })]);
            return view;
        }
    }

    /// <summary>EmberDeck ends: everything is forgotten and nothing gets in any more.</summary>
    public void Dispose()
    {
        _session.Changed -= Tell;
        lock (_gate)
        {
            _closed = true;
            _phones.Clear();
        }
        _timer.Dispose();
    }

    /// <summary>Locked, away, or not known.</summary>
    private bool Locked()
    {
        try { return _session.IsLocked; }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("phone-inbox", ex); return true; }
    }

    /// <summary>Takes away what is too old, by the clock or by the time that really passed (somebody may set the clock back).
    /// Inside the lock.</summary>
    private bool Expire()
    {
        var now = _clock.GetUtcNow();
        var changed = false;
        foreach (var held in _phones.Values)
            foreach (var key in held.Entries.Where(e => now - e.Value.Time >= Lifetime || _clock.GetElapsedTime(e.Value.Arrived) >= Lifetime).Select(e => e.Key).ToArray())
                changed |= held.Entries.Remove(key);
        if (changed) Settle();
        return changed;
    }

    /// <summary>Sets the timer to the next one that gets too old, or none. Inside the lock.</summary>
    private void Settle()
    {
        if (_closed) return;
        var now = _clock.GetUtcNow();
        var next = _phones.Values.SelectMany(p => p.Entries.Values).Select(e => Lifetime - (now - e.Time)).DefaultIfEmpty(Timeout.InfiniteTimeSpan).Min();
        _timer.Change(next == Timeout.InfiniteTimeSpan ? next : next < TimeSpan.Zero ? TimeSpan.Zero : next < Look ? next : Look, Timeout.InfiniteTimeSpan);
    }

    private void Remember(Dictionary<string, (string Said, long Order)> notes, string key, string said)
    {
        notes[key] = (said, ++_order);
        if (notes.Count > MaxRemembered) notes.Remove(notes.MinBy(n => n.Value.Order).Key);
    }

    private string Said(Entry entry) => Said(entry.App, entry.Title, entry.Text);

    /// <summary>What a notice that is not here any more said, as a hash only this run of EmberDeck can make: its text is not kept.</summary>
    private string Said(string app, string? title, string? text) =>
        Convert.ToBase64String(HMACSHA256.HashData(_hashKey, Encoding.UTF8.GetBytes(app + "\n" + title + "\n" + text)));

    /// <summary>Raises <see cref="Changed"/> later, once for all changes until then.</summary>
    private void Tell()
    {
        if (Interlocked.Exchange(ref _told, 1) == 1) return;
        _post(() =>
        {
            Interlocked.Exchange(ref _told, 0);
            // The log gets the error's type and place only, never its message.
            try { Changed?.Invoke(); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("phone-inbox", ex); }
        });
    }
}
