using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Ancs;
using static EmberDeck.Tests.FakeIPhone;

namespace EmberDeck.Tests;

/// <summary>The iPhone's notifications from the first look for the phone to the inbox, with a phone that exists only here and a
/// clock that moves only when told: order of the subscriptions, one request at a time, what is asked for and what never is,
/// silence, a lost link, a new connection, and the person's choice of apps. No Bluetooth anywhere.</summary>
public sealed class AncsServiceTests : IAsyncDisposable
{
    private readonly ManualTime _clock = new();
    private readonly SessionLock _session = new(() => SessionPresence.Unlocked, watch: false);
    private readonly PhoneInbox _inbox;
    private readonly AncsApps _apps = new();
    private readonly FakeIPhone _phone = new();
    private readonly AncsService _service;

    public AncsServiceTests()
    {
        _inbox = new PhoneInbox(_session, _clock, _ => { });
        _service = new AncsService(_phone.Connect, _inbox, _apps, _clock);
        _apps.Set("com.example.chat", AncsRule.WithText);
    }

    public async ValueTask DisposeAsync()
    {
        await _service.DisposeAsync();
        _inbox.Dispose();
        _session.Dispose();
    }

    private static async Task Until(Func<bool> condition, string what)
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        while (!condition())
        {
            if (watch.Elapsed > TimeSpan.FromSeconds(20)) Assert.Fail("Timed out waiting for: " + what);
            await Task.Delay(2);
        }
    }

    /// <summary>Moves the clock in steps until the condition holds; never more than <paramref name="most"/>.</summary>
    private async Task<TimeSpan> After(Func<bool> condition, string what, TimeSpan? step = null, TimeSpan? most = null)
    {
        var by = step ?? TimeSpan.FromSeconds(1);
        var passed = TimeSpan.Zero;
        var watch = System.Diagnostics.Stopwatch.StartNew();
        while (true)
        {
            // Time for the work the last step set off: it is done when somebody waits for the clock again (the inbox does while
            // it holds something).
            for (var i = 0; i < 50; i++)
            {
                if (condition()) return passed;
                // At least a moment: also a request that is being answered right now waits for the clock.
                if (i > 1 && _clock.Waiting > (Items().Count > 0 ? 1 : 0)) break;
                await Task.Delay(1);
            }
            if (passed > (most ?? TimeSpan.FromHours(1)) || watch.Elapsed > TimeSpan.FromSeconds(30)) Assert.Fail("Did not happen: " + what);
            _clock.Advance(by);
            passed += by;
        }
    }

    private async Task Ready()
    {
        _service.Start();
        await Until(() => _service.State == AncsState.Ready, "ready");
    }

    private JsonArray Items() => _inbox.View()["items"]!.AsArray();
    private string[] Titles() => [.. Items().Select(i => i!["title"]?.GetValue<string>() ?? "-").Order(StringComparer.Ordinal)];
    private JsonNode Titled(string title) => Items().Single(i => i!["title"]?.GetValue<string>() == title)!;
    private Task Shows(params string[] titles) => Until(() => Titles().SequenceEqual(titles.Order(StringComparer.Ordinal)), string.Join(",", titles));
    private static long Alert(JsonNode item) => item["alert"]!.GetValue<long>();
    private static Note Chat(string title, string message = "Essen um sieben?", byte flags = 0, byte category = 4, string subtitle = "", string date = "20261228T170000") =>
        new("com.example.chat", title, message, subtitle, date, category, flags);

    /// <summary>The attributes asked of any notification so far.</summary>
    private byte[] AttributesAsked() => [.. _phone.Asked().Where(r => r[0] == 0).Select(r => r[5]).Distinct().Order()];

    /// <summary>A request for what a notification says; its text is the first thing it names.</summary>
    private static bool AsksText(byte[] request) => request[0] == 0 && request[5] == 3;

    /* ---------------- the start ---------------- */

    [Fact]
    public async Task Nothing_happens_until_somebody_starts_it()
    {
        _phone.Add(Chat("Da"));
        _clock.Advance(TimeSpan.FromHours(1));
        await Task.Delay(30);
        Assert.Equal(0, _phone.Links);
        Assert.Equal(AncsState.Off, _service.State);
        Assert.Equal(0, _clock.Waiting);
    }

    [Fact]
    public async Task Answers_are_subscribed_before_the_events_which_come_at_once()
    {
        _phone.Add(Chat("Da"));
        await Ready();
        await Shows("Da");
        Assert.Equal(["open", "subscribe Data", "subscribe Notifications"], _phone.Lines());
        // Starting twice makes no second connection.
        _service.Start();
        await Task.Delay(20);
        Assert.Equal(1, _phone.Links);
    }

    [Theory]
    [InlineData(AncsLinkResult.NoBluetooth, AncsState.NoBluetooth)]
    [InlineData(AncsLinkResult.RadioOff, AncsState.RadioOff)]
    [InlineData(AncsLinkResult.NotPaired, AncsState.NotPaired)]
    [InlineData(AncsLinkResult.NotShared, AncsState.NotShared)]
    [InlineData(AncsLinkResult.Unreachable, AncsState.Looking)]
    [InlineData(AncsLinkResult.Failed, AncsState.Failed)]
    public async Task Each_reason_why_it_does_not_work_has_its_own_state_and_it_goes_on_by_itself(AncsLinkResult result, AncsState state)
    {
        _phone.Opens = result;
        _service.Start();
        await Until(() => _phone.Links == 1 && _phone.Open == 0 && _service.State == state, state.ToString());
        _phone.Opens = AncsLinkResult.Ok;
        await After(() => _service.State == AncsState.Ready, "ready again");
        Assert.Equal(1, _phone.Open);
    }

    [Fact]
    public async Task An_iphone_that_does_not_share_is_connected_but_never_ready()
    {
        _phone.Subscribes = AncsLinkResult.NotShared;
        var states = new List<AncsState>();
        _service.Changed += () => { lock (states) states.Add(_service.State); };
        _service.Start();
        await Until(() => _service.State == AncsState.NotShared, "not shared");
        lock (states) Assert.DoesNotContain(AncsState.Ready, states);
        Assert.Equal(0, _phone.Open);
    }

    [Fact]
    public async Task The_pauses_between_tries_grow_and_stay_at_a_minute()
    {
        _phone.Opens = AncsLinkResult.Unreachable;
        _service.Start();
        await Until(() => _phone.Links == 1, "first");
        var pauses = new List<double>();
        for (var links = 1; links < 8; links++) pauses.Add((await After(() => _phone.Links > links, "try " + links)).TotalSeconds);
        Assert.Equal([1, 2, 5, 15, 30, 60, 60], pauses);
    }

    [Fact]
    public async Task After_standby_it_looks_at_once()
    {
        _phone.Opens = AncsLinkResult.Unreachable;
        _service.Start();
        await After(() => _phone.Links == 6, "six tries");
        _phone.Opens = AncsLinkResult.Ok;
        await Until(() => _clock.Waiting > 0, "the pause");
        _service.Wake();
        await Until(() => _service.State == AncsState.Ready, "ready without waiting");
    }

    [Fact]
    public async Task A_link_that_throws_is_only_a_failed_try()
    {
        _phone.Throws = new InvalidOperationException("Geheimer Text im Fehler");
        _service.Start();
        await Until(() => _service.State == AncsState.Failed, "failed");
        _phone.Throws = null;
        await After(() => _service.State == AncsState.Ready, "ready");
    }

    /* ---------------- what arrives ---------------- */

    [Theory]
    [InlineData(20, false)]
    [InlineData(20, true)]
    [InlineData(1, false)]
    [InlineData(182, true)]
    public async Task A_notification_arrives_with_name_title_text_and_kind(int piece, bool later)
    {
        (_phone.PieceSize, _phone.AnswersLater) = (piece, later);
        await Ready();
        _phone.Add(Chat("Familie", "Grüße 👋\num sieben?", subtitle: "Oma"));
        await Shows("Familie");
        var item = Items().Single()!;
        Assert.Equal(("Chat", "social", "Oma · Grüße 👋 um sieben?"), (item["app"]!.GetValue<string>(), item["kind"]!.GetValue<string>(), item["text"]!.GetValue<string>()));
        Assert.Equal(_clock.GetUtcNow(), item["at"]!.GetValue<DateTimeOffset>());
        Assert.True(Alert(item) > 0);
    }

    [Fact]
    public async Task What_was_there_already_is_listed_with_the_phones_time_and_without_a_banner()
    {
        _phone.Add(Chat("Vorhin", date: "20261228T150000"));
        _phone.Add(Chat("Ohne Zeit", date: "?"));
        await Ready();
        await Shows("Ohne Zeit", "Vorhin");
        Assert.Equal(new DateTimeOffset(2026, 12, 28, 15, 0, 0, TimeSpan.Zero), Titled("Vorhin")["at"]!.GetValue<DateTimeOffset>());
        Assert.Equal(_clock.GetUtcNow(), Titled("Ohne Zeit")["at"]!.GetValue<DateTimeOffset>());
        Assert.All(Items(), i => Assert.Equal(0, Alert(i!)));
    }

    [Fact]
    public async Task Quiet_on_the_phone_is_quiet_here_and_a_change_raises_no_second_banner()
    {
        await Ready();
        _phone.Add(Chat("Leise", flags: 1));
        var uid = _phone.Add(Chat("Laut"));
        await Shows("Laut", "Leise");
        Assert.Equal(0, Alert(Titled("Leise")));
        Assert.True(Alert(Titled("Laut")) > 0);
        var id = Titled("Laut")["id"]!.GetValue<string>();
        _phone.Change(uid, Chat("Geändert"));
        await Shows("Geändert", "Leise");
        Assert.Equal(0, Alert(Titled("Geändert")));
        Assert.Equal(id, Titled("Geändert")["id"]!.GetValue<string>());
    }

    [Fact]
    public async Task Removed_on_the_phone_disappears_here_also_while_its_text_is_still_being_fetched()
    {
        await Ready();
        var uid = _phone.Add(Chat("Weg"));
        await Shows("Weg");
        _phone.Remove(uid);
        await Shows();
        // Dismissed at the very moment its text is asked for: the answer still comes.
        uint racing = 0;
        _phone.OnRequest = request =>
        {
            if (!AsksText(request)) return;
            _phone.OnRequest = null;
            _phone.Raw([2, 0, 4, 0, (byte)racing, (byte)(racing >> 8), (byte)(racing >> 16), (byte)(racing >> 24)]);
        };
        racing = _phone.Add(Chat("Schnell weg"), tell: false);
        _phone.Raw([0, 0, 4, 1, (byte)racing, (byte)(racing >> 8), (byte)(racing >> 16), (byte)(racing >> 24)]);
        _phone.Add(Chat("Danach"));
        await Shows("Danach");
    }

    [Fact]
    public async Task Changed_while_its_text_is_being_fetched_shows_the_newer_text_and_keeps_its_banner()
    {
        await Ready();
        uint uid = 0;
        var texts = 0;
        var between = Array.Empty<string>();
        _phone.OnAnswer = request =>
        {
            if (!AsksText(request)) return;
            // The first answer still says "Alt"; when the second is on its way, "Alt" must not have been shown.
            if (++texts == 1) _phone.Change(uid, Chat("Neuer"));
            else between = Titles();
        };
        uid = _phone.Add(Chat("Alt"), tell: false);
        _phone.Raw([0, 0, 4, 1, (byte)uid, (byte)(uid >> 8), 0, 0]);
        await Shows("Neuer");
        Assert.Equal(2, texts);
        Assert.Empty(between);
        Assert.True(Alert(Titled("Neuer")) > 0);
    }

    [Fact]
    public async Task A_notification_gone_before_it_was_asked_for_is_skipped()
    {
        await Ready();
        // The phone refuses (0xA2) what it does not have any more.
        _phone.Raw([0, 0, 4, 1, 9, 9, 9, 9]);
        _phone.Add(Chat("Danach"));
        await Shows("Danach");
        Assert.Equal(AncsState.Ready, _service.State);
    }

    [Fact]
    public async Task A_ringing_phone_is_not_shown_and_not_even_asked_about()
    {
        await Ready();
        _phone.Add(Chat("Anna ruft an", category: 1));
        _phone.Add(Chat("Verpasst", category: 2));
        await Shows("Verpasst");
        Assert.Equal("missed", Titled("Verpasst")["kind"]!.GetValue<string>());
        Assert.Equal(2, _phone.Asked().Count(r => r[0] == 0));
    }

    [Fact]
    public async Task Another_program_asking_the_same_phone_does_not_disturb()
    {
        _phone.Before.AddRange([[0, 1, 2, 3, 4, 0, 40, 0, 99, 111, 109], [.. "irgendein anderer Text"u8], [0]]);
        await Ready();
        for (var i = 0; i < 5; i++) _phone.Add(Chat("Nr " + i));
        await Shows("Nr 0", "Nr 1", "Nr 2", "Nr 3", "Nr 4");
    }

    [Fact]
    public async Task Another_program_in_the_middle_of_my_answers_puts_nothing_of_its_own_on_the_deck()
    {
        await Ready();
        _phone.Between = [[0, 1, 2, 3, 4, 3, 40, 0, .. "GEHEIM 99887"u8], [.. "GEHEIM 99887 GEHEIM"u8]];
        _phone.Add(Chat("Familie", new string('x', 60)));
        await After(() => _phone.Asked().Length > 4, "asked again");
        Assert.DoesNotContain("GEHEIM", _inbox.View().ToJsonString(), StringComparison.Ordinal);
        // The other one is done: mine comes by itself.
        _phone.Between = [];
        await After(() => Titles().SequenceEqual(["Familie"]), "shown afterwards", most: TimeSpan.FromMinutes(10));
        Assert.Equal(new string('x', 60), Items().Single()!["text"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_flood_is_worked_off_one_by_one_and_only_the_newest_stay()
    {
        for (var i = 0; i < 300; i++) _phone.Add(Chat("Alt " + i, date: "20261228T100000"));
        await Ready();
        // What rings now comes before the long list of old ones.
        _phone.Add(Chat("Neu"));
        await Until(() => Titles().Contains("Neu"), "the new one");
        await Until(() => Items().Count == PhoneInbox.MaxPerPhone, "full");
        Assert.Contains("Neu", Titles());
    }

    /* ---------------- the person's choice ---------------- */

    [Fact]
    public async Task An_app_nobody_chose_is_only_named_in_the_choice_and_its_texts_are_never_asked_for()
    {
        await Ready();
        _phone.Add(new Note("com.example.mail", "Rechnung", "Anbei"));
        await Until(() => _apps.List().Any(a => a.Name == "Mail"), "named");
        Assert.Contains(new AncsApp("com.example.mail", "Mail", AncsRule.Never), _apps.List());
        await Task.Delay(30);
        Assert.Empty(Items());
        // Only which app it is: neither title nor text ever crossed the air.
        Assert.Equal([0], AttributesAsked());
    }

    [Fact]
    public async Task Name_only_never_asks_for_a_text()
    {
        _apps.Set("com.example.chat", AncsRule.NameOnly);
        await Ready();
        _phone.Add(Chat("Familie"));
        await Until(() => Items().Count == 1, "shown");
        var item = Items().Single()!;
        Assert.Equal("Chat", item["app"]!.GetValue<string>());
        Assert.Null(item["title"]);
        Assert.Null(item["text"]);
        Assert.Equal([0, 5], AttributesAsked());
    }

    [Fact]
    public async Task Choosing_an_app_brings_what_is_there_and_taking_it_back_removes_it_at_once()
    {
        await Ready();
        _phone.Add(new Note("com.example.mail", "Rechnung", "Anbei"));
        _phone.Add(Chat("Familie"));
        await Shows("Familie");
        await Until(() => _apps.List().Count == 2, "both named");
        _apps.Set("com.example.mail", AncsRule.WithText);
        await Shows("Familie", "Rechnung");
        // It is no news: no banner for what lay there before.
        Assert.Equal(0, Alert(Titled("Rechnung")));
        _apps.Set("com.example.chat", AncsRule.NameOnly);
        // At once, before anything is asked again: no text of it is left.
        Assert.DoesNotContain("Familie", _inbox.View().ToJsonString(), StringComparison.Ordinal);
        await Until(() => Items().Count == 2, "back as a name only");
        _apps.Set("com.example.mail", AncsRule.Never);
        Assert.DoesNotContain("Rechnung", _inbox.View().ToJsonString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Taking_an_app_back_also_works_while_the_phone_is_away()
    {
        await Ready();
        _phone.Add(Chat("Familie"));
        await Shows("Familie");
        _phone.Opens = AncsLinkResult.Unreachable;
        _phone.WalkAway();
        await Until(() => _service.State == AncsState.Looking, "away");
        // Still there to read.
        Assert.Equal(["Familie"], Titles());
        _apps.Set("com.example.chat", AncsRule.Never);
        Assert.Empty(Items());
    }

    [Fact]
    public async Task Codes_and_authenticator_apps_are_never_shown()
    {
        _phone.Names["com.example.authenticator"] = "Example Authenticator";
        _apps.Set("com.example.authenticator", AncsRule.WithText);
        await Ready();
        _phone.Add(Chat("Bank", "Dein Code: 123456"));
        _phone.Add(new Note("com.example.authenticator", "Anmeldung", "Bitte bestätigen"));
        var uid = _phone.Add(Chat("Harmlos"));
        await Shows("Harmlos");
        // Not even offered in the choice.
        _phone.Names["com.example.vault"] = "Passwort-Tresor";
        _phone.Add(new Note("com.example.vault", "Neu", "Bitte bestätigen"));
        _phone.Add(Chat("Danach"));
        await Shows("Danach", "Harmlos");
        Assert.DoesNotContain(_apps.List(), a => a.Id == "com.example.vault");
        // One that turns into a code goes.
        _phone.Change(uid, Chat("Harmlos", "123456 ist dein Bestätigungscode"));
        await Shows("Danach");
    }

    [Fact]
    public async Task A_code_whose_telling_word_stands_far_behind_or_beyond_what_is_asked_for_is_not_shown()
    {
        await Ready();
        _phone.PieceSize = 185;
        _phone.Add(Chat("Weit", "482913 " + new string('x', 900) + " ist dein Einmalkennwort"));
        _phone.Add(Chat("Zu weit", "482913 " + new string('x', 5000) + " ist dein Einmalkennwort"));
        _phone.Add(Chat("Lang", new string('x', 5000)));
        await Until(() => Titles().Contains("Lang"), "the long one without digits");
        _phone.Add(Chat("Danach"));
        await Shows("Danach", "Lang");
    }

    /// <summary>A choice that changes in the middle of something.</summary>
    private sealed class MovingApps : IAncsApps
    {
        public event Action? Changed;
        public volatile AncsRule Rule = AncsRule.WithText;
        /// <summary>Runs once when a rule was read and is on its way to the caller.</summary>
        public Action? Reading;
        public AncsRule RuleFor(string appId)
        {
            var rule = Rule;
            Interlocked.Exchange(ref Reading, null)?.Invoke();
            return appId == "com.example.mail" ? AncsRule.WithText : rule;
        }
        public void Seen(string appId, string? name) { }
        public void Raise() => Changed?.Invoke();
    }

    [Fact]
    public async Task A_choice_taken_back_while_the_text_is_on_its_way_counts()
    {
        var apps = new MovingApps();
        await using var service = new AncsService(_phone.Connect, _inbox, apps, _clock);
        service.Start();
        await Until(() => service.State == AncsState.Ready, "ready");
        // Changed already, but nobody has been told yet.
        _phone.OnAnswer = request => { if (AsksText(request)) { _phone.OnAnswer = null; apps.Rule = AncsRule.Never; } };
        _phone.Add(Chat("Familie"));
        await Until(() => apps.Rule == AncsRule.Never, "its text is on the way");
        _phone.Add(new Note("com.example.mail", "Danach", "Anbei"));
        await Shows("Danach");
    }

    [Fact]
    public async Task An_app_chosen_at_the_very_moment_its_rule_is_read_is_not_missed()
    {
        var apps = new MovingApps { Rule = AncsRule.Never };
        await using var service = new AncsService(_phone.Connect, _inbox, apps, _clock);
        service.Start();
        await Until(() => service.State == AncsState.Ready, "ready");
        apps.Reading = () =>
        {
            apps.Rule = AncsRule.WithText;
            // The settings tell of it on a thread of their own, and are given every chance to be first.
            Task.Run(apps.Raise).Wait(TimeSpan.FromMilliseconds(300));
        };
        _phone.Add(Chat("Familie"));
        await Shows("Familie");
    }

    [Fact]
    public async Task A_phone_with_endless_notifications_is_remembered_up_to_a_limit()
    {
        _phone.PieceSize = 512;
        await Ready();
        for (var i = 0; i < 300; i++) _phone.Add(new Note("com.example.mail", "Nr " + i, "Anbei"));
        await Until(() => _phone.Asked().Count(r => r[0] == 0 && r[5] == 0) >= 256 && _apps.List().Any(a => a.Name == "Mail"), "looked at");
        await Until(() => _clock.Waiting > 0, "at rest");
        _apps.Set("com.example.mail", AncsRule.WithText);
        await Until(() => _phone.Asked().Count(AsksText) >= 256, "all that are remembered");
        await Task.Delay(100);
        Assert.Equal(256, _phone.Asked().Count(AsksText));
    }

    [Fact]
    public async Task Deleting_all_of_many_stays_so_after_a_new_connection()
    {
        await Ready();
        for (var i = 0; i < 40; i++)
        {
            var title = "Nr " + i;
            _phone.Add(Chat(title));
            await Until(() => Titles().Contains(title), title);
        }
        Assert.Equal(PhoneInbox.MaxPerPhone, Items().Count);
        _inbox.Delete(null);
        Assert.Empty(Items());
        _phone.WalkAway();
        await After(() => _phone.Links == 2 && _service.State == AncsState.Ready, "again");
        await Until(() => _phone.Asked().Count(AsksText) == 80, "all listed again");
        _phone.Add(Chat("Neu"));
        await Shows("Neu");
    }

    [Fact]
    public async Task An_app_without_a_name_is_shown_as_app()
    {
        _phone.Names.Remove("com.example.chat");
        await Ready();
        _phone.Add(Chat("Familie"));
        await Shows("Familie");
        Assert.Equal("App", Items().Single()!["app"]!.GetValue<string>());
    }

    [Fact]
    public async Task The_name_of_an_app_is_asked_for_once()
    {
        await Ready();
        for (var i = 0; i < 4; i++) _phone.Add(Chat("Nr " + i));
        await Shows("Nr 0", "Nr 1", "Nr 2", "Nr 3");
        Assert.Single(_phone.Asked(), r => r[0] == 1);
    }

    /* ---------------- silence, loss, another connection ---------------- */

    [Fact]
    public async Task One_lost_answer_is_asked_for_again()
    {
        await Ready();
        _phone.Mute = 1;
        _phone.Add(Chat("Familie"));
        await Until(() => _phone.Asked().Length == 1, "asked");
        await After(() => Titles().SequenceEqual(["Familie"]), "second try", most: TimeSpan.FromSeconds(10));
        Assert.Equal(1, _phone.Links);
    }

    [Fact]
    public async Task A_notification_whose_request_stays_without_an_answer_twice_is_not_lost()
    {
        await Ready();
        _phone.Mute = 2;
        _phone.Add(Chat("Verloren"));
        await Until(() => _phone.Asked().Length == 1, "asked");
        await After(() => Titles().SequenceEqual(["Verloren"]), "asked for once more", most: TimeSpan.FromSeconds(30));
        Assert.Equal(1, _phone.Links);
        Assert.True(Alert(Titled("Verloren")) > 0);
    }

    [Fact]
    public async Task Single_lost_answers_with_good_ones_in_between_are_no_dead_connection()
    {
        await Ready();
        for (var i = 0; i < 5; i++)
        {
            var asked = _phone.Asked().Length;
            _phone.Mute = 1;
            _phone.Add(Chat("Nr " + i));
            await Until(() => _phone.Asked().Length > asked, "asked");
            await After(() => Titles().Contains("Nr " + i), "second try", most: TimeSpan.FromSeconds(10));
        }
        Assert.Equal(1, _phone.Links);
    }

    [Fact]
    public async Task One_notification_that_is_never_answered_holds_up_nothing_and_is_asked_for_now_and_then()
    {
        await Ready();
        uint odd = 0;
        // The phone takes the request and says nothing, for this one only.
        _phone.OnRequest = request => { if (request[0] == 0 && BitConverter.ToUInt32(request, 1) == Volatile.Read(ref odd)) _phone.Mute = 1; };
        var uid = _phone.Add(Chat("Stumm"), tell: false);
        Volatile.Write(ref odd, uid);
        _phone.Raw([0, 0, 4, 1, (byte)uid, (byte)(uid >> 8), 0, 0]);
        await Until(() => _phone.Asked().Length == 1, "asked");
        // A silent one would stand behind it; now it comes first, right after the two tries of the odd one.
        _phone.Add(Chat("Danach", flags: 1));
        Assert.InRange(await After(() => Titles().SequenceEqual(["Danach"]), "the next one"), TimeSpan.Zero, TimeSpan.FromSeconds(15));
        Assert.True(await After(() => _phone.Asked().Length > 25, "a long time", step: TimeSpan.FromSeconds(20), most: TimeSpan.FromHours(3)) > TimeSpan.FromMinutes(15));
        // The connection is fine: it is not thrown away for one odd notification.
        Assert.Equal(1, _phone.Links);
        // And when the phone has thought better of it, it comes.
        Volatile.Write(ref odd, 0);
        await After(() => Titles().SequenceEqual(["Danach", "Stumm"]), "at last", step: TimeSpan.FromSeconds(10), most: TimeSpan.FromMinutes(6));
    }

    [Fact]
    public async Task Three_requests_without_an_answer_start_the_connection_anew()
    {
        await Ready();
        _phone.Mute = 3;
        _phone.Add(Chat("Eins"));
        _phone.Add(Chat("Zwei"));
        await Until(() => _phone.Asked().Length == 1, "asked");
        await After(() => Titles().SequenceEqual(["Eins", "Zwei"]), "over a new connection");
        Assert.Equal(2, _phone.Links);
        Assert.Equal(1, _phone.Open);
    }

    [Fact]
    public async Task A_silent_link_is_asked_now_and_then_and_a_dead_one_is_found_out()
    {
        await Ready();
        await After(() => _phone.Asked().Length > 0, "a question", step: TimeSpan.FromSeconds(10));
        // A question that shows nothing of anybody: the name of an app every iPhone has.
        Assert.Equal(1, _phone.Asked()[0][0]);
        Assert.Equal(1, _phone.Links);
        _phone.Mute = int.MaxValue;
        await After(() => _phone.Links == 2, "found out", step: TimeSpan.FromSeconds(5), most: TimeSpan.FromMinutes(10));
    }

    [Fact]
    public async Task After_a_new_connection_nothing_is_there_twice_and_what_is_gone_goes()
    {
        await Ready();
        _phone.Add(Chat("Bleibt", date: "20261228T170501"));
        _phone.Add(Chat("Gelesen am Handy", date: "20261228T170502"));
        _phone.Add(Chat("Hier gelöscht", date: "20261228T170503"));
        await Shows("Bleibt", "Gelesen am Handy", "Hier gelöscht");
        var id = Titled("Bleibt")["id"]!.GetValue<string>();
        _inbox.Delete(Titled("Hier gelöscht")["id"]!.GetValue<string>());
        _inbox.MarkRead();
        _phone.RemoveQuietly("Gelesen am Handy");
        _phone.WalkAway();
        await After(() => _phone.Links == 2 && _service.State == AncsState.Ready, "again");
        // Until the phone has listed what it has, the old ones stay readable; then they are put right.
        await After(() => Titles().SequenceEqual(["Bleibt"]), "put right");
        Assert.Equal(id, Titled("Bleibt")["id"]!.GetValue<string>());
        Assert.True(Titled("Bleibt")["read"]!.GetValue<bool>());
        _phone.Add(Chat("Neu"));
        await Shows("Bleibt", "Neu");
        Assert.True(Alert(Titled("Neu")) > 0);
    }

    [Fact]
    public async Task After_a_new_connection_a_lost_answer_does_not_take_a_notice_off_the_deck()
    {
        await Ready();
        _phone.Add(Chat("Bleibt"));
        await Shows("Bleibt");
        var id = Titled("Bleibt")["id"]!.GetValue<string>();
        _phone.WalkAway();
        _phone.Mute = 2;
        await After(() => { Assert.Equal(["Bleibt"], Titles()); return _phone.Links == 2 && _phone.Asked().Count(AsksText) == 2; }, "listed again", most: TimeSpan.FromMinutes(2));
        await After(() => { Assert.Equal(["Bleibt"], Titles()); return _clock.GetUtcNow().Minute >= 8; }, "long after", step: TimeSpan.FromSeconds(5), most: TimeSpan.FromMinutes(5));
        Assert.Equal(id, Titled("Bleibt")["id"]!.GetValue<string>());
    }

    /// <summary>The iPhone has not named them yet, so nobody knows that they are gone.</summary>
    [Fact]
    public async Task After_a_new_connection_notifications_without_an_answer_keep_their_place_read_and_deleted()
    {
        await Ready();
        _phone.Add(Chat("Bleibt", date: "20261228T170501"));
        _phone.Add(Chat("Hier gelöscht", date: "20261228T170502"));
        await Shows("Bleibt", "Hier gelöscht");
        _inbox.MarkRead();
        _inbox.Delete(Titled("Hier gelöscht")["id"]!.GetValue<string>());
        var id = Titled("Bleibt")["id"]!.GetValue<string>();
        _phone.WalkAway();
        // About notifications the phone says nothing for a while; what every iPhone answers it does answer.
        _phone.OnRequest = request => { if (request[0] == 0) _phone.Mute = 1; };
        await After(() => _phone.Links == 2 && _phone.Asked().Count(r => r[0] == 0) > 12, "asked in vain", most: TimeSpan.FromMinutes(5));
        for (var i = 0; i < 24; i++) { _clock.Advance(TimeSpan.FromSeconds(5)); await Task.Delay(5); Assert.Equal(["Bleibt"], Titles()); }
        _phone.OnRequest = null;
        var asked = _phone.Asked().Length;
        await After(() => _phone.Asked().Length > asked + 5, "answered at last", step: TimeSpan.FromSeconds(10), most: TimeSpan.FromMinutes(12));
        await After(() => _clock.Waiting > 1, "at rest");
        Assert.Equal(["Bleibt"], Titles());
        Assert.Equal((id, true), (Titled("Bleibt")["id"]!.GetValue<string>(), Titled("Bleibt")["read"]!.GetValue<bool>()));
        Assert.Equal(2, _phone.Links);
    }

    /// <summary>A long text over a slow link: what counts is that pieces come, not when the last one does.</summary>
    [Theory]
    [InlineData(700)]
    [InlineData(400)]
    [InlineData(200)]
    public async Task A_slow_link_brings_a_long_text_all_the_same(int bytesPerSecond)
    {
        _phone.PieceSize = 100;
        _phone.Pace = (_clock, bytesPerSecond);
        _phone.Add(Chat("Kurz", flags: 1));
        _phone.Add(Chat("Lang", new string('x', 4000)));
        await Ready();
        await After(() => Titles().SequenceEqual(["Kurz", "Lang"]), "both", step: TimeSpan.FromMilliseconds(250), most: TimeSpan.FromMinutes(3));
        Assert.Equal(1, _phone.Links);
    }

    /// <summary>One that is too slow even for that holds up nothing and does not cost the connection.</summary>
    [Fact]
    public async Task What_takes_too_long_keeps_nothing_else_away()
    {
        _phone.PieceSize = 50;
        _phone.Pace = (_clock, 100);
        _phone.Add(Chat("Kurz", flags: 1));
        _phone.Add(Chat("Lang", new string('x', 4000)));
        await Ready();
        await After(() => Titles().SequenceEqual(["Kurz"]), "the short one", step: TimeSpan.FromMilliseconds(500), most: TimeSpan.FromMinutes(5));
        var until = _clock.GetUtcNow() + TimeSpan.FromMinutes(3);
        await After(() => _clock.GetUtcNow() > until, "a while", step: TimeSpan.FromSeconds(3), most: TimeSpan.FromMinutes(4));
        Assert.Equal((1, "Kurz"), (_phone.Links, string.Join(",", Titles())));
    }

    /// <summary>Only the service's own code for an unknown notification means that it is gone.</summary>
    [Theory]
    [InlineData(0x0F, AncsState.NotShared)]
    [InlineData(0x05, AncsState.NotShared)]
    [InlineData(0xA0, AncsState.Failed)]
    public async Task An_iphone_that_refuses_everything_is_not_called_ready(byte code, AncsState state)
    {
        _phone.Refuses = _ => code;
        _phone.Add(Chat("Da"));
        _service.Start();
        await Until(() => _service.State == state, state.ToString());
        Assert.Empty(Items());
        // It goes on trying, with pauses, and as soon as the phone talks nothing is lost.
        await After(() => _phone.Links > 3, "tried again", most: TimeSpan.FromMinutes(2));
        _phone.Refuses = null;
        await After(() => Titles().SequenceEqual(["Da"]), "shown", most: TimeSpan.FromMinutes(3));
    }

    [Fact]
    public async Task One_notification_refused_with_a_strange_code_is_not_forgotten()
    {
        await Ready();
        _phone.Refuses = request => AsksText(request) ? (byte)0x0E : null;
        _phone.Add(Chat("Familie"));
        await After(() => _phone.Asked().Count(AsksText) >= 3, "asked three times");
        Assert.Empty(Items());
        _phone.Refuses = null;
        await After(() => Titles().SequenceEqual(["Familie"]), "later", step: TimeSpan.FromSeconds(10), most: TimeSpan.FromMinutes(6));
        Assert.Equal(1, _phone.Links);
    }

    /// <summary>Some program writes such characters into its texts. They look like the beginning of somebody else's answer; the same
    /// answer once more shows that they are not.</summary>
    [Theory]
    [InlineData("Hallo \u0001 Welt", "Hallo Welt")]
    [InlineData("\u0000\u0002\u0000\u0007x", "x")]
    public async Task A_text_with_control_characters_is_shown_without_waiting(string message, string shown)
    {
        await Ready();
        _phone.Add(Chat("Familie", message));
        await Shows("Familie");
        Assert.Equal(shown, Items().Single()!["text"]!.GetValue<string>());
        Assert.Equal(2, _phone.Asked().Count(AsksText));
    }

    [Fact]
    public async Task A_stream_of_new_ones_without_an_answer_keeps_no_good_one_away()
    {
        await Ready();
        var odd = new HashSet<uint>();
        _phone.OnRequest = request => { lock (odd) if (request[0] == 0 && odd.Contains(BitConverter.ToUInt32(request, 1))) _phone.Mute = 1; };
        void Odd(int i)
        {
            var uid = _phone.Add(Chat("Stumm " + i), tell: false);
            lock (odd) odd.Add(uid);
            _phone.Raw([0, 0, 4, 1, (byte)uid, (byte)(uid >> 8), 0, 0]);
        }
        Odd(0);
        await Until(() => _phone.Asked().Length == 1, "asked");
        _phone.Add(Chat("Gut", flags: 1));
        for (var i = 1; i < 12 && !Titles().Contains("Gut"); i++)
        {
            Odd(i);
            Odd(100 + i);
            for (var s = 0; s < 8; s++) { _clock.Advance(TimeSpan.FromSeconds(1)); await Task.Delay(8); }
        }
        Assert.Equal(["Gut"], Titles());
    }

    /// <summary>Another program asks for the same notification, but only for the front of its text. Taken for mine, the word that
    /// tells a code would be missing.</summary>
    [Fact]
    public async Task Another_programs_shorter_answer_about_the_same_notification_is_not_mine()
    {
        await Ready();
        const string text = "482913 ist für dich, bitte gib das niemandem weiter: dein Einmalkennwort";
        uint uid = 0;
        _phone.OnAnswer = request =>
        {
            if (!AsksText(request)) return;
            _phone.OnAnswer = null;
            // It asked once, so it gets one answer.
            _phone.OnRequest = _ => { _phone.OnRequest = null; _phone.Before.Clear(); };
            var message = Encoding.UTF8.GetBytes(text)[..50];
            _phone.Before.Add([0, .. BitConverter.GetBytes(Volatile.Read(ref uid)), 1, 4, 0, .. "Bank"u8, 2, 0, 0, 3, 50, 0, .. message, 5, 15, 0, .. "20261228T170000"u8]);
        };
        uid = _phone.Add(Chat("Bank", text), tell: false);
        _phone.Raw([0, 0, 4, 1, (byte)uid, (byte)(uid >> 8), 0, 0]);
        _phone.Add(Chat("Danach", flags: 1));
        await Shows("Danach");
        await Task.Delay(30);
        Assert.Equal(["Danach"], Titles());
    }

    [Fact]
    public async Task A_number_of_the_connection_before_means_nothing_in_the_next()
    {
        await Ready();
        var old = _phone.Add(Chat("Bleibt"));
        await Shows("Bleibt");
        _phone.WalkAway();
        await After(() => _phone.Links == 2 && _service.State == AncsState.Ready, "again");
        await After(() => _phone.Asked().Count(AsksText) == 2, "listed again");
        _phone.Raw([2, 0, 4, 0, (byte)old, (byte)(old >> 8), 0, 0]);
        await Task.Delay(30);
        Assert.Equal(["Bleibt"], Titles());
    }

    [Fact]
    public async Task A_link_that_drops_again_and_again_is_not_hammered()
    {
        await Ready();
        for (var links = 1; links < 5; links++)
        {
            _phone.WalkAway();
            var pause = await After(() => _phone.Links > links && _service.State == AncsState.Ready, "again");
            Assert.True(pause >= TimeSpan.FromSeconds(new[] { 1, 2, 5, 15 }[links - 1]), $"{links}: {pause}");
        }
        // One that held for a while starts from the beginning.
        _clock.Advance(TimeSpan.FromMinutes(1));
        await Task.Delay(20);
        _phone.WalkAway();
        Assert.True(await After(() => _phone.Links == 6, "again") <= TimeSpan.FromSeconds(2));
    }

    /* ---------------- the end ---------------- */

    [Fact]
    public async Task Stopping_takes_everything_away_and_can_be_undone()
    {
        await Ready();
        _phone.Add(Chat("Familie"));
        await Shows("Familie");
        _inbox.Put("android:x", [new PhoneItem("k", "Chat", "message", "Vom anderen Handy", null, _clock.GetUtcNow(), false)]);
        await _service.StopAsync();
        Assert.Equal(AncsState.Off, _service.State);
        Assert.Equal(0, _phone.Open);
        Assert.Equal(["Vom anderen Handy"], Titles());
        var links = _phone.Links;
        _phone.Add(Chat("Danach"));
        _clock.Advance(TimeSpan.FromHours(1));
        await Task.Delay(30);
        Assert.Equal(links, _phone.Links);
        Assert.Equal(["Vom anderen Handy"], Titles());
        await _service.StopAsync();
        await Ready();
        await Shows("Danach", "Familie", "Vom anderen Handy");
    }

    [Fact]
    public async Task Stopping_does_not_wait_for_a_phone_that_does_not_answer()
    {
        await Ready();
        _phone.Mute = int.MaxValue;
        _phone.Add(Chat("Familie"));
        await Until(() => _phone.Asked().Length > 0, "asked");
        await _service.StopAsync().WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal(0, _phone.Open);
    }

    [Fact]
    public async Task Stopping_does_not_wait_for_a_call_into_windows_that_never_returns()
    {
        _phone.Hangs = true;
        _service.Start();
        await Until(() => _phone.Links == 1, "opening");
        await _service.StopAsync().WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal((0, AncsState.Off), (_phone.Open, _service.State));
    }

    [Fact]
    public async Task A_phone_that_invents_apps_does_not_fill_the_memory()
    {
        _phone.PieceSize = 512;
        await Ready();
        for (var i = 0; i < 300; i++) _phone.Names["com.example.i" + i] = "I" + i;
        for (var i = 0; i < 300; i++)
        {
            var uid = _phone.Add(new Note("com.example.i" + i, "T", "M"));
            var asked = i + 1;
            await Until(() => _phone.Asked().Count(r => r[0] == 1) >= asked, "name " + i);
            _phone.Remove(uid);
        }
        Assert.InRange(_service.NamesHeld, 1, 256);
        Assert.True(_apps.List().Count <= AncsApps.MaxSeen);
    }

    /* ---------------- the choice by itself ---------------- */

    [Fact]
    public void The_choice_starts_with_never_and_knows_what_it_has_seen()
    {
        var apps = new AncsApps();
        var changes = 0;
        apps.Changed += () => changes++;
        Assert.Equal(AncsRule.Never, apps.RuleFor("com.example.new"));
        apps.Seen("com.example.new", "Neu\u202E\n");
        apps.Seen("com.example.a", null);
        Assert.Equal([new AncsApp("com.example.a", "com.example.a", AncsRule.Never), new AncsApp("com.example.new", "Neu", AncsRule.Never)], apps.List());
        // Seeing an app changes nothing of the choice.
        Assert.Equal(0, changes);
        apps.Set("com.example.new", AncsRule.WithText);
        apps.Set("com.example.new", AncsRule.WithText);
        Assert.Equal(1, changes);
        Assert.Equal(AncsRule.WithText, apps.RuleFor("com.example.new"));
        Assert.Throws<ArgumentOutOfRangeException>(() => apps.Set("com.example.new", (AncsRule)7));
        // Hundreds of apps: chosen ones never fall out of the list.
        for (var i = 0; i < 400; i++) apps.Seen("com.example.n" + i, "N" + i);
        Assert.Equal(AncsApps.MaxSeen, apps.List().Count);
        Assert.Contains(apps.List(), a => a.Id == "com.example.new");
    }

    /* ---------------- the real link stays off ---------------- */

    [Fact]
    public void The_real_link_is_named_nowhere_but_in_its_own_file_and_only_that_file_knows_bluetooth()
    {
        var host = Path.Combine(Repository.Root, "src", "EmberDeck");
        var own = "WinRtAncsLink.cs";
        foreach (var file in Directory.EnumerateFiles(host, "*.cs", SearchOption.AllDirectories).Where(f => !f.Contains(@"\obj\", StringComparison.Ordinal) && Path.GetFileName(f) != own))
        {
            var text = File.ReadAllText(file);
            // Nobody makes one: "experimental" and off until the trial with a real iPhone.
            Assert.False(text.Contains("new WinRtAncsLink", StringComparison.Ordinal), file);
            if (file.Contains(@"\Ancs\", StringComparison.Ordinal)) Assert.False(text.Contains("Windows.Devices", StringComparison.Ordinal), file);
        }
        var link = File.ReadAllText(Path.Combine(host, "Services", "Ancs", own));
        // It neither looks for devices around the PC nor makes the PC visible, and never pairs.
        foreach (var never in new[] { "Advertisement", "DeviceWatcher", "GattServiceProvider", "PairAsync", "FromBluetoothAddress" }) Assert.DoesNotContain(never, link, StringComparison.Ordinal);
        // Only over an encrypted connection: a radio that poses as the iPhone does not have the pairing's key.
        Assert.Contains("characteristic.ProtectionLevel = GattProtectionLevel.EncryptionRequired;", link, StringComparison.Ordinal);
        // Unsubscribing could silence another program that reads the same phone.
        Assert.DoesNotContain("DescriptorValue.None", link, StringComparison.Ordinal);
        foreach (var test in Directory.EnumerateFiles(Path.Combine(Repository.Root, "tests", "EmberDeck.Tests"), "*.cs").Where(f => Path.GetFileName(f) != "AncsServiceTests.cs"))
            Assert.False(File.ReadAllText(test).Contains("WinRtAncsLink", StringComparison.Ordinal), test);
    }
}
