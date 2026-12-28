using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The notifications of phones on the PC: only in memory, cleaned, limited in number and age, a phone's own list
/// replaces what it sent before, and while Windows is locked nothing but app names and counts comes out.</summary>
public sealed class PhoneInboxTests : IDisposable
{
    private readonly ManualTime _clock = new();
    private readonly List<Action> _posted = [];
    private SessionPresence _presence = SessionPresence.Unlocked;
    private readonly SessionLock _session;
    private readonly PhoneInbox _inbox;
    private int _changes;

    public PhoneInboxTests()
    {
        _session = new SessionLock(() => _presence, watch: false);
        _inbox = new PhoneInbox(_session, _clock, _posted.Add);
        _inbox.Changed += () => _changes++;
    }

    public void Dispose()
    {
        _inbox.Dispose();
        _session.Dispose();
    }

    private PhoneItem Item(string key, string title = "Familie", string? text = "Essen um sieben?", int age = 0, bool quiet = false, string app = "Chat", string kind = "message") =>
        new(key, app, kind, title, text, _clock.GetUtcNow() - TimeSpan.FromSeconds(age), quiet);

    /// <summary>Runs what the inbox posted; whether the interface heard of a change.</summary>
    private bool Told()
    {
        var before = _changes;
        var posted = _posted.ToArray();
        _posted.Clear();
        foreach (var run in posted) run();
        return _changes > before;
    }

    private JsonArray Items() => _inbox.View()["items"]!.AsArray();
    private static string Text(JsonNode? item, string field) => item![field]!.GetValue<string>();
    private static long Alert(JsonNode? item) => item!["alert"]!.GetValue<long>();
    private string[] Titles() => [.. Items().Select(i => Text(i, "title"))];
    private JsonNode Titled(string title) => Items().Single(i => Text(i, "title") == title)!;

    [Fact]
    public void A_notice_is_shown_with_its_fields_and_nothing_else()
    {
        _inbox.Put("a", [Item("k1", age: 240)]);
        Assert.True(Told());
        var view = _inbox.View();
        Assert.Equal(["count", "items", "locked"], view.Select(p => p.Key).Order());
        Assert.False(view["locked"]!.GetValue<bool>());
        Assert.Equal(1, view["count"]!.GetValue<int>());
        var item = Items().Single()!.AsObject();
        Assert.Equal(["alert", "app", "at", "id", "kind", "read", "text", "title"], item.Select(p => p.Key).Order());
        Assert.Equal(("Chat", "message", "Familie", "Essen um sieben?"), (Text(item, "app"), Text(item, "kind"), Text(item, "title"), Text(item, "text")));
        Assert.Equal(_clock.GetUtcNow().AddMinutes(-4), item["at"]!.GetValue<DateTimeOffset>());
        Assert.False(item["read"]!.GetValue<bool>());
        // The id is made here and says nothing about the phone or its own name for the notification.
        Assert.StartsWith("phone:", Text(item, "id"), StringComparison.Ordinal);
        Assert.DoesNotContain("k1", Text(item, "id"), StringComparison.Ordinal);
    }

    [Fact]
    public void Newest_first_and_the_same_key_replaces()
    {
        _inbox.Put("a", [Item("old", "Alt", age: 60), Item("new", "Neu")]);
        Assert.Equal(["Neu", "Alt"], Titles());
        var id = Text(Titled("Alt"), "id");
        _clock.Advance(TimeSpan.FromSeconds(1));
        _inbox.Put("a", [Item("old", "Alt", "Doch um acht")]);
        Assert.Equal(["Alt", "Neu"], Titles());
        Assert.Equal("Doch um acht", Text(Titled("Alt"), "text"));
        Assert.Equal(id, Text(Titled("Alt"), "id"));
        // The later of two equal ones counts.
        _inbox.Put("a", [Item("old", "Eins"), Item("old", "Zwei")]);
        Assert.Equal(["Zwei", "Neu"], Titles());
    }

    [Fact]
    public void Gone_ones_leave_and_a_whole_list_takes_the_rest_of_its_own_phone_only()
    {
        _inbox.Put("a", [Item("k1", "A1"), Item("k2", "A2"), Item("k3", "A3")]);
        _inbox.Put("b", [Item("k1", "B1")]);
        _inbox.Put("a", [], gone: ["k2", "never"]);
        Assert.Equal(["A1", "A3", "B1"], Titles().Order());
        _inbox.Put("a", [Item("k3", "A3")], all: true);
        Assert.Equal(["A3", "B1"], Titles().Order());
        _inbox.Put("a", [], all: true);
        Assert.Equal(["B1"], Titles());
        // Gone first, then the list, as the contract orders it.
        _inbox.Put("b", [Item("k1", "B1 neu")], gone: ["k1"]);
        Assert.Equal(["B1 neu"], Titles());
    }

    [Fact]
    public void Texts_are_cleaned_and_cut_whatever_the_phone_sent()
    {
        _inbox.Put("a", [new("k", "\u202E" + new string('A', 50), "<b>", new string('t', 200) + "\n", "x\r\ny" + new string('z', 400), _clock.GetUtcNow(), false)]);
        var item = Items().Single();
        Assert.Equal(new string('A', 39) + "…", Text(item, "app"));
        Assert.Equal(80, Text(item, "title").Length);
        Assert.StartsWith("x y", Text(item, "text"), StringComparison.Ordinal);
        Assert.Equal(300, Text(item, "text").Length);
        // Only the words a symbol exists for.
        Assert.Equal("other", Text(item, "kind"));
        _inbox.Put("a", [new("k", "\u200B", "mail", "\u200B", " ", _clock.GetUtcNow(), false)]);
        item = Items().Single();
        Assert.Equal(("App", "mail"), (Text(item, "app"), Text(item, "kind")));
        Assert.Null(item!["title"]);
        Assert.Null(item["text"]);
    }

    [Fact]
    public void At_most_32_of_one_phone_the_oldest_go()
    {
        _inbox.Put("b", [Item("other", "B", age: 900)]);
        _inbox.Put("a", [.. Enumerable.Range(0, 40).Select(i => Item("k" + i, "A" + i, age: i))]);
        Assert.Equal(33, Items().Count);
        Assert.Contains("A31", Titles());
        Assert.DoesNotContain("A32", Titles());
        Assert.Contains("B", Titles());
    }

    [Fact]
    public void A_day_after_its_time_a_notice_is_gone_by_itself()
    {
        _inbox.Put("a", [Item("old", "Alt", age: 23 * 3600), Item("new", "Neu")]);
        Told();
        _clock.Advance(TimeSpan.FromMinutes(59));
        Assert.Equal(2, Items().Count);
        Assert.False(Told());
        // Nobody asks and nothing arrives: the inbox lets go by itself and says so.
        _clock.Advance(TimeSpan.FromMinutes(2));
        Assert.True(Told());
        Assert.Equal(["Neu"], Titles());
        _clock.Advance(TimeSpan.FromDays(1));
        Assert.True(Told());
        Assert.Empty(Items());
        // An empty inbox has no timer left.
        Assert.Equal(0, _clock.Waiting);
        // One that is a day old already does not appear.
        _inbox.Put("a", [Item("late", age: 86_400)]);
        Assert.Empty(Items());
        Assert.False(Told());
    }

    [Fact]
    public void A_clock_set_back_keeps_nothing_longer_and_a_time_ahead_counts_as_now()
    {
        _inbox.Put("a", [Item("k")]);
        _clock.SetClock(_clock.GetUtcNow().AddDays(-30));
        _clock.Advance(TimeSpan.FromHours(25));
        Assert.Empty(Items());
        _inbox.Put("a", [Item("ahead", age: -3600)]);
        Assert.Equal(_clock.GetUtcNow(), Items().Single()!["at"]!.GetValue<DateTimeOffset>());
    }

    [Fact]
    public void A_banner_only_for_what_is_new_or_changed_and_not_quiet()
    {
        _inbox.Put("a", [Item("loud", "Laut"), Item("quiet", "Leise", quiet: true)]);
        var first = Alert(Titled("Laut"));
        Assert.True(first > 0);
        Assert.Equal(0, Alert(Titled("Leise")));
        // The same again, as in a whole list: no second banner, and the interface hears nothing.
        Told();
        _clock.Advance(TimeSpan.FromSeconds(2));
        _inbox.Put("a", [Item("loud", "Laut", age: 2), Item("quiet", "Leise", age: 2, quiet: true)], all: true);
        Assert.Equal(first, Alert(Titled("Laut")));
        Assert.False(Told());
        // Another text: a new number, higher than any before.
        _inbox.Put("a", [Item("loud", "Laut", "Doch um acht")]);
        var second = Alert(Titled("Laut"));
        Assert.True(second > first);
        // Another symbol only is no reason.
        Told();
        _inbox.Put("a", [Item("loud", "Laut", "Doch um acht", kind: "social")]);
        Assert.Equal(second, Alert(Titled("Laut")));
        Assert.True(Told());
        // Changed quietly: the banner of before does not come back with the new text.
        _inbox.Put("a", [Item("loud", "Laut", "Leise geändert", quiet: true)]);
        Assert.Equal(0, Alert(Titled("Laut")));
    }

    [Fact]
    public void Deleted_on_the_deck_stays_away_until_its_text_changes()
    {
        _inbox.Put("a", [Item("k1", "Eins"), Item("k2", "Zwei")]);
        var id = Text(Titled("Eins"), "id");
        Told();
        _inbox.Delete(id);
        Assert.True(Told());
        Assert.Equal(["Zwei"], Titles());
        // The phone still has it and names it in its next whole list.
        _inbox.Put("a", [Item("k1", "Eins"), Item("k2", "Zwei")], all: true);
        Assert.Equal(["Zwei"], Titles());
        Assert.False(Told());
        _inbox.Put("a", [Item("k1", "Eins", "Etwas Neues")]);
        Assert.Contains("Eins", Titles());
        // All at once; gone on the phone means that the next one with this name is new.
        _inbox.Delete(null);
        Assert.Empty(Items());
        _inbox.Put("a", [], gone: ["k2"]);
        _inbox.Put("a", [Item("k2", "Zwei")]);
        Assert.Equal(["Zwei"], Titles());
        // An id nobody knows changes nothing.
        Told();
        _inbox.Delete("phone:unknown");
        Assert.False(Told());
    }

    [Fact]
    public void Deleting_all_also_covers_what_the_limit_had_pushed_out()
    {
        var all = Enumerable.Range(0, 40).Select(i => Item("k" + i, "A" + i, age: i)).ToArray();
        _inbox.Put("a", all);
        Assert.Equal(PhoneInbox.MaxPerPhone, Items().Count);
        _inbox.Delete(null);
        // The phone names everything it still has, as after a new connection.
        _inbox.Put("a", all, all: true);
        Assert.Empty(Items());
        // One of them says something new, one is really new, and one was gone and came again.
        _inbox.Put("a", [Item("k35", "A35", "Doch um acht"), Item("k99", "Neu")]);
        Assert.Equal(["A35", "Neu"], Titles().Order());
        _inbox.Put("a", [Item("k36", "A36")], gone: ["k36"]);
        Assert.Contains("A36", Titles());
    }

    [Fact]
    public void What_the_limit_pushed_out_comes_back_when_there_is_room_and_nobody_deleted_all()
    {
        var all = Enumerable.Range(0, 33).Select(i => Item("k" + i, "A" + i, age: i)).ToArray();
        _inbox.Put("a", all);
        Assert.DoesNotContain("A32", Titles());
        _inbox.Delete(Text(Titled("A0"), "id"));
        _inbox.Put("a", all, all: true);
        Assert.Contains("A32", Titles());
        Assert.DoesNotContain("A0", Titles());
    }

    [Fact]
    public void Deleted_ones_are_remembered_up_to_a_limit_and_the_oldest_are_forgotten_first()
    {
        // 300 come and are deleted one after the other; the phone never says that one is gone.
        for (var i = 0; i < 300; i++)
        {
            _inbox.Put("a", [Item("k" + i, "A" + i)]);
            _inbox.Delete(null);
        }
        foreach (var i in new[] { 299, 200, 44 }) _inbox.Put("a", [Item("k" + i, "A" + i)]);
        Assert.Empty(Items());
        _inbox.Put("a", [Item("k43", "A43")]);
        Assert.Equal(["A43"], Titles());
    }

    [Fact]
    public void Read_ones_stay_read_until_their_text_changes()
    {
        _inbox.Put("a", [Item("k1")]);
        _inbox.MarkRead();
        Assert.True(Told());
        Assert.True(Items().Single()!["read"]!.GetValue<bool>());
        _inbox.MarkRead();
        Assert.False(Told());
        _inbox.Put("a", [Item("k1", age: 90)]);
        Assert.True(Items().Single()!["read"]!.GetValue<bool>());
        _inbox.Put("a", [Item("k1", text: "Doch um acht")]);
        Assert.False(Items().Single()!["read"]!.GetValue<bool>());
    }

    [Theory]
    [InlineData(SessionPresence.LockedHere)]
    [InlineData(SessionPresence.Away)]
    public void While_Windows_is_locked_only_app_names_and_counts_come_out(SessionPresence presence)
    {
        _inbox.Put("a", [Item("k1"), Item("k2", "Anna", "Bin da"), Item("k3", "Rechnung", "Anbei", age: 60, app: "Mail", kind: "mail")]);
        Told();
        _presence = presence;
        _session.Switched();
        // The lock itself tells the interface to ask again.
        Assert.True(Told());
        Assert.Equal("""{"locked":true,"count":3,"apps":[{"app":"Chat","count":2},{"app":"Mail","count":1}]}""", _inbox.View().ToJsonString());
        // What comes meanwhile raises no banner afterwards.
        _inbox.Put("a", [Item("k4", "Nachts")]);
        Assert.Equal(4, _inbox.View()["count"]!.GetValue<int>());
        _presence = SessionPresence.Unlocked;
        _session.Switched();
        Assert.True(Told());
        Assert.Equal(0, Alert(Titled("Nachts")));
    }

    [Fact]
    public void A_lock_state_that_cannot_be_read_counts_as_locked()
    {
        using var session = new SessionLock(() => throw new InvalidOperationException("Familie"), watch: false);
        using var inbox = new PhoneInbox(session, _clock, _posted.Add);
        inbox.Put("a", [Item("k1")]);
        Assert.True(inbox.View()["locked"]!.GetValue<bool>());
        Assert.DoesNotContain("Familie", inbox.View().ToJsonString(), StringComparison.Ordinal);
    }

    [Fact]
    public void One_phone_can_be_dropped_and_the_end_drops_all()
    {
        _inbox.Put("a", [Item("k1", "A")]);
        _inbox.Put("b", [Item("k1", "B")]);
        _inbox.Delete(null);
        _inbox.Put("a", [Item("k2", "A2")]);
        _inbox.Put("b", [Item("k2", "B2")]);
        _inbox.Drop("a");
        Assert.Equal(["B2"], Titles());
        // Dropped means forgotten: also what was deleted here.
        _inbox.Put("a", [Item("k1", "A")]);
        Assert.Contains("A", Titles());
        Told();
        _inbox.Drop("never");
        Assert.False(Told());
        _inbox.Dispose();
        Assert.Empty(Items());
        Assert.Equal(0, _clock.Waiting);
        // Nothing gets in any more: a request that is still being worked on when EmberDeck ends.
        _inbox.Put("a", [Item("k1", "A")]);
        Assert.Empty(Items());
    }

    [Fact]
    public void The_interface_hears_once_of_many_changes()
    {
        for (var i = 0; i < 20; i++) _inbox.Put("a", [Item("k" + i)]);
        Assert.Single(_posted);
        Assert.True(Told());
        Assert.Equal(1, _changes);
        _inbox.Put("a", [Item("again")]);
        Assert.Single(_posted);
    }

    [Fact]
    public void Nothing_of_a_notice_shows_when_it_is_written_as_text() => Assert.Equal("PhoneItem", Item("k1").ToString());
}
