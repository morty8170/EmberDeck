namespace EmberDeck.Services.Ancs;

/// <summary>
/// One connection to the iPhone, from the subscriptions until it is lost. Events only say that something came, changed or
/// went; what it is has to be asked for, one request at a time (more than one at once gets lost). Asked in steps, so nothing
/// is fetched that nobody may see: first which app, then its name, and only for an app the person chose the texts.
/// <para>Rules: a ringing phone is not shown; what was there before the connection, what is silent on the iPhone and a later
/// change raise no banner; one-time codes and authenticator apps are never shown; what the iPhone takes away goes here too,
/// also while its text is still on the way. The iPhone is only read: no action is ever sent to it.</para>
/// <para>A request without an answer is repeated once; three in a row mean that the connection is dead although nobody said
/// so. A silent one is asked something harmless now and then. Nothing from the phone is logged.</para>
/// </summary>
internal sealed class AncsSession(IAncsLink link, AncsShown shown, IAncsApps apps, TimeProvider clock)
{
    private static readonly TimeSpan AnswerTime = TimeSpan.FromSeconds(5), WriteTime = TimeSpan.FromSeconds(10);
    /// <summary>After this long without another old one the iPhone has listed what it has.</summary>
    private static readonly TimeSpan ListTime = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan SilenceTime = TimeSpan.FromMinutes(5);
    private const int MaxUnanswered = 3;
    /// <summary>Notifications of one connection kept in mind; the inbox shows far fewer.</summary>
    private const int MaxKnown = 256, MaxNames = 256;
    /// <summary>Its name is asked for to see whether the connection lives; every iPhone has it, and it tells nothing.</summary>
    private const string EveryIPhoneHas = "com.apple.Preferences";

    private enum Outcome { Answered, Refused, None }

    private sealed class Known(uint uid)
    {
        public readonly uint Uid = uid;
        public byte Category;
        public bool Quiet, Existing, Waiting, Shown, Placed;
        /// <summary>Counts the events: an answer to an older one is not shown.</summary>
        public int Version;
        public long Order;
        public DateTimeOffset Came;
        public string? AppId, Key;
        public AncsRule? Rule;
    }

    private sealed record Open(AncsAnswer Answer, TaskCompletionSource<bool> Done);

    private readonly object _gate = new();
    private readonly Dictionary<uint, Known> _known = [];
    private readonly Dictionary<string, string?> _names = new(StringComparer.Ordinal);
    private TaskCompletionSource _signal = New();
    private Open? _open;
    private long _order, _heard, _listing;
    private int _unanswered;
    private bool _lost, _listed;

    internal int NamesHeld => _names.Count;

    private static TaskCompletionSource New() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>Subscribes and works until the connection is lost (<see cref="AncsLinkResult.Unreachable"/>) or did not come
    /// about.</summary>
    /// <param name="ready">Called once both subscriptions stand: from now on notifications come.</param>
    public async Task<AncsLinkResult> RunAsync(Action ready, CancellationToken stop)
    {
        link.NotificationArrived += OnNotification;
        link.DataArrived += OnData;
        link.Lost += Lose;
        try
        {
            shown.Begin();
            // The answers first: events come the moment the other stream is subscribed, and the first answers would be lost.
            foreach (var stream in new[] { AncsStream.Data, AncsStream.Notifications })
                if (await link.SubscribeAsync(stream, stop).WaitAsync(stop).ConfigureAwait(false) is var result and not AncsLinkResult.Ok) return result;
            lock (_gate) _heard = _listing = clock.GetTimestamp();
            ready();
            await WorkAsync(stop).ConfigureAwait(false);
            return AncsLinkResult.Unreachable;
        }
        finally
        {
            link.NotificationArrived -= OnNotification;
            link.DataArrived -= OnData;
            link.Lost -= Lose;
        }
    }

    /// <summary>The PC woke up: see at once whether the connection still lives.</summary>
    public void Probe() { lock (_gate) { _heard = clock.GetTimestamp() - (long)(SilenceTime.TotalSeconds * clock.TimestampFrequency) - 1; _signal.TrySetResult(); } }

    /// <summary>The person's choice changed: what is there is looked at again under its new rule, quietly.</summary>
    public void Again()
    {
        lock (_gate)
        {
            foreach (var known in _known.Values.Where(k => k.Rule is { } rule && k.AppId is { } app && apps.RuleFor(app) != rule))
            {
                known.Quiet |= !known.Waiting;
                known.Waiting = true;
                known.Version++;
            }
            _signal.TrySetResult();
        }
    }

    /* ---------------- what comes from the phone (any thread) ---------------- */

    private void OnNotification(byte[] packet)
    {
        if (AncsEvent.Read(packet) is not { } e) return;
        lock (_gate)
        {
            _heard = clock.GetTimestamp();
            if (e.Kind == AncsEventKind.Removed)
            {
                if (_known.TryGetValue(e.Uid, out var gone)) Forget(gone);
                return;
            }
            // It rings now and is over in a moment; answering or declining is not done from here.
            if (e.Category == AncsCategory.IncomingCall) return;
            if (!_known.TryGetValue(e.Uid, out var known))
            {
                _known[e.Uid] = known = new Known(e.Uid)
                {
                    Came = clock.GetUtcNow(),
                    Existing = e.Flags.HasFlag(AncsFlags.PreExisting),
                    Quiet = e.Kind == AncsEventKind.Modified || (e.Flags & (AncsFlags.PreExisting | AncsFlags.Silent)) != 0,
                };
                if (known.Existing) _listing = _heard;
            }
            else if (known.Shown) known.Quiet = true;
            known.Category = e.Category;
            known.Waiting = true;
            known.Version++;
            known.Order = ++_order;
            if (_known.Count > MaxKnown) Forget(_known.Values.MinBy(k => k.Order)!);
            _signal.TrySetResult();
        }
    }

    private void OnData(byte[] piece)
    {
        lock (_gate) if (_open is { } open && open.Answer.Feed(piece)) open.Done.TrySetResult(true);
    }

    private void Lose()
    {
        lock (_gate)
        {
            _lost = true;
            _open?.Done.TrySetResult(false);
            _signal.TrySetResult();
        }
    }

    /* ---------------- the work, one thing after the other ---------------- */

    private async Task WorkAsync(CancellationToken stop)
    {
        while (true)
        {
            stop.ThrowIfCancellationRequested();
            Known? next;
            int version;
            Task signal;
            TimeSpan rest;
            bool listed;
            lock (_gate)
            {
                if (_lost) return;
                if (_signal.Task.IsCompleted) _signal = New();
                signal = _signal.Task;
                // What rings now comes before a long list of old ones.
                next = _known.Values.Where(k => k.Waiting).OrderBy(k => k.Quiet).ThenByDescending(k => k.Order).FirstOrDefault();
                version = next?.Version ?? 0;
                if (next != null) next.Waiting = false;
                rest = SilenceTime - clock.GetElapsedTime(_heard);
                var listing = ListTime - clock.GetElapsedTime(_listing);
                listed = next == null && !_listed && listing <= TimeSpan.Zero;
                if (listed) _listed = true;
                else if (!_listed && listing < rest && rest > TimeSpan.Zero) rest = listing;
            }
            if (next != null) await FetchAsync(next, version, stop).ConfigureAwait(false);
            else if (listed) shown.Listed();
            else if (rest <= TimeSpan.Zero) await AskAsync(AncsRequest.ForName(EveryIPhoneHas), stop).ConfigureAwait(false);
            else
                try { await signal.WaitAsync(rest, clock, stop).ConfigureAwait(false); }
                catch (TimeoutException) { /* time to look again */ }
        }
    }

    /// <summary>Finds out what one notification is, as far as the person allows, and shows it.</summary>
    private async Task FetchAsync(Known known, int version, CancellationToken stop)
    {
        if (known.AppId is not { } app)
        {
            var (outcome, answer) = await AskAsync(AncsRequest.ForApp(known.Uid), stop).ConfigureAwait(false);
            app = answer?[AncsRequest.AppId] ?? "";
            // Refused: it is gone already. No answer: the next event or connection brings it again.
            if (outcome == Outcome.Refused || (outcome == Outcome.Answered && (app.Length == 0 || app.Contains('\0', StringComparison.Ordinal)))) Drop(known);
            if (outcome != Outcome.Answered || app.Length == 0 || app.Contains('\0', StringComparison.Ordinal)) return;
            known.AppId = app;
        }
        if (!_names.TryGetValue(app, out var name))
        {
            var (outcome, answer) = await AskAsync(AncsRequest.ForName(app), stop).ConfigureAwait(false);
            if (outcome == Outcome.None) return;
            // No iPhone has this many apps that speak up; one that invents them does not fill the memory.
            if (_names.Count >= MaxNames) _names.Clear();
            _names[app] = name = answer?[AncsRequest.DisplayName];
        }
        if (OneTimeCode.App(app, name)) { Hide(known); return; }
        apps.Seen(app, name);
        var rule = apps.RuleFor(app);
        lock (_gate) known.Rule = rule;
        if (rule == AncsRule.Never) { Hide(known); return; }

        var (got, text) = await AskAsync(rule == AncsRule.WithText ? AncsRequest.ForText(known.Uid) : AncsRequest.ForDate(known.Uid), stop).ConfigureAwait(false);
        if (got == Outcome.Refused) Drop(known);
        if (got != Outcome.Answered || text == null) return;
        string? title = text[AncsRequest.Title], subtitle = text[AncsRequest.Subtitle], message = text[AncsRequest.Message], date = text[AncsRequest.Date];
        if (OneTimeCode.In(title, subtitle, message)) { Hide(known); return; }
        lock (_gate)
        {
            // Gone, or changed again, while it was on the way.
            if (!_known.TryGetValue(known.Uid, out var now) || now != known || known.Version != version) return;
            if (!known.Placed)
            {
                if (known.Existing && AncsDate.Read(date, clock.LocalTimeZone) is { } at) known.Came = at;
                known.Placed = true;
            }
            var print = shown.Print(app, date, title, subtitle, message);
            known.Key ??= shown.KeyFor(print);
            known.Shown = true;
            shown.Put(new PhoneItem(known.Key, name ?? "", AncsCategory.Kind(known.Category), title, Joined(subtitle, message), known.Came, known.Quiet), app, rule, print);
        }
    }

    private static string? Joined(string? subtitle, string? message) =>
        string.IsNullOrWhiteSpace(subtitle) ? message : string.IsNullOrWhiteSpace(message) ? subtitle : subtitle + " · " + message;

    /// <summary>Takes a notification off the deck; the iPhone still has it. Inside or outside the lock.</summary>
    private void Hide(Known known) { lock (_gate) if (known.Key is { } key) shown.Remove(key); }

    /// <summary>The iPhone does not have it any more. Inside the lock.</summary>
    private void Forget(Known known)
    {
        _known.Remove(known.Uid);
        Hide(known);
    }

    private void Drop(Known known) { lock (_gate) if (_known.TryGetValue(known.Uid, out var now) && now == known) Forget(known); }

    /// <summary>One request and its answer. The answer may come before the write has returned.</summary>
    private async Task<(Outcome Outcome, AncsAnswer? Answer)> AskAsync(AncsRequest request, CancellationToken stop)
    {
        for (var tries = 0; tries < 2; tries++)
        {
            var open = new Open(new AncsAnswer(request), new(TaskCreationOptions.RunContinuationsAsynchronously));
            lock (_gate)
            {
                if (_lost) return (Outcome.None, null);
                _open = open;
            }
            try
            {
                var write = await link.WriteAsync(request.Command, stop).WaitAsync(WriteTime, clock, stop).ConfigureAwait(false);
                if (!write.Arrived) { Lose(); return (Outcome.None, null); }
                if (write.Error != null) { Heard(); return (Outcome.Refused, null); }
                if (!await open.Done.Task.WaitAsync(AnswerTime, clock, stop).ConfigureAwait(false)) return (Outcome.None, null);
                Heard();
                return (Outcome.Answered, open.Answer);
            }
            catch (TimeoutException) { if (++_unanswered >= MaxUnanswered) Lose(); }
            finally { lock (_gate) _open = null; }
        }
        return (Outcome.None, null);
    }

    private void Heard() { lock (_gate) { _unanswered = 0; _heard = clock.GetTimestamp(); } }
}
