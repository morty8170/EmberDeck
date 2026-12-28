using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>What the PC makes of requests to POST /api/app/notify, without HTTP: whether one is new (epoch and number), the
/// right, the order of the checks, rates, and what happens to a phone's notices when its right or the phone itself goes.
/// The rules are contract-notify.md, sections 4 to 6, 9, 10 and 14.</summary>
public sealed class RemoteNoticesTests : IDisposable
{
    private const string A = "dev-AAAAAAAAAAAAAAAAAAAA", B = "dev-BBBBBBBBBBBBBBBBBBBB";
    private static readonly byte[] KeyA = NotifyVectors.Run(1, 32), KeyB = NotifyVectors.Run(33, 32);

    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-notices-" + Guid.NewGuid().ToString("N"));
    private readonly ManualTime _clock = new();
    private readonly SessionLock _session = new(() => SessionPresence.Unlocked, watch: false);
    private readonly PhoneInbox _inbox;
    private readonly RemoteDeviceStore _devices;
    private readonly RemoteNotices _notices;

    public RemoteNoticesTests()
    {
        Directory.CreateDirectory(_dir);
        _inbox = new PhoneInbox(_session, _clock, _ => { });
        _devices = new RemoteDeviceStore(Path.Combine(_dir, RemoteDeviceStore.FileName));
        Pair(A, KeyA);
        Pair(B, KeyB);
        // A stored right that exists today stands in for "Mitteilungen dieses Handys zeigen" (the base lane adds that one).
        _notices = new RemoteNotices(_devices, _inbox, device => device.PcControl, _clock);
    }

    public void Dispose()
    {
        _inbox.Dispose();
        _session.Dispose();
        try { Directory.Delete(_dir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    private void Pair(string id, byte[] key, DateTimeOffset? seen = null) =>
        _devices.Add(new RemoteDevice(id, "Demo-Pixel", "phone", RemoteTier.Control, RemoteScopes.Default, false, null, null, key, _clock.GetUtcNow(), seen ?? _clock.GetUtcNow()) { PcControl = true });

    private void Right(bool on, bool tell = true)
    {
        Assert.True(_devices.Update(_devices.Find(A)! with { PcControl = on }));
        if (tell) _notices.Sync();
    }

    /// <summary>A phone that keeps the contract's numbers.</summary>
    private sealed class Phone(RemoteNotices pc, string id, byte[] key)
    {
        public string Epoch = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        public long Next = 1;

        public JsonObject Sealed(string plain) => NotifyPhone.Request(key, id, Epoch, Next++, RemoteCrypto.Random(12), plain);

        /// <summary>The PC's answer to a request, opened; null when there was none to believe.</summary>
        public JsonObject? Deliver(JsonObject request)
        {
            if (pc.Handle((JsonObject)request.DeepClone()).Answer is not { } answer) return null;
            var text = NotifyPhone.Open(key, request, answer);
            Assert.NotNull(text);
            var body = JsonNode.Parse(text)!.AsObject();
            var epoch = body["epoch"]!.GetValue<string>();
            var next = body["next"]!.GetValue<long>();
            Next = epoch == Epoch ? Math.Max(Next, next) : next;
            Epoch = epoch;
            return body;
        }

        public string? Send(string plain) => Deliver(Sealed(plain))?["code"]!.GetValue<string>();

        /// <summary>"hello", then the whole list, as the contract starts.</summary>
        public Phone Greeted()
        {
            Assert.Equal(NotifyCodes.Again, Send("{}"));
            return this;
        }
    }

    private Phone PhoneA() => new(_notices, A, KeyA);
    private Phone PhoneB() => new(_notices, B, KeyB);

    private static string Id(int n) => RemoteCrypto.B64Url(NotifyVectors.Run(n, 16));
    private static string Notice(int n, string title, int age = 0, bool quiet = false) =>
        $$"""{"id":"{{Id(n)}}","app":"Chat","kind":"message","title":"{{title}}","text":"Text","age":{{age}},"quiet":{{(quiet ? "true" : "false")}}}""";
    private static string All(params string[] notices) => $$"""{"all":true,"list":[{{string.Join(',', notices)}}]}""";
    private static string Some(params string[] notices) => $$"""{"list":[{{string.Join(',', notices)}}]}""";

    private string[] Shown() => [.. _inbox.View()["items"]!.AsArray().Select(i => i!["title"]!.GetValue<string>()).Order(StringComparer.Ordinal)];

    /* ---------------- fresh or repeated ---------------- */

    [Fact]
    public void Hello_hears_again_with_this_runs_epoch_and_then_the_whole_list_is_taken()
    {
        var phone = PhoneA();
        var made = phone.Epoch;
        var hello = phone.Deliver(phone.Sealed("{}"))!;
        Assert.Equal(["code", "epoch", "next"], hello.Select(p => p.Key));
        Assert.Equal((NotifyCodes.Again, 1L), (hello["code"]!.GetValue<string>(), hello["next"]!.GetValue<long>()));
        Assert.NotEqual(made, phone.Epoch);
        var ok = phone.Deliver(phone.Sealed(All(Notice(1, "Eins", age: 60), Notice(2, "Zwei"))))!;
        Assert.Equal((NotifyCodes.Ok, 2L), (ok["code"]!.GetValue<string>(), ok["next"]!.GetValue<long>()));
        Assert.Equal(["Eins", "Zwei"], Shown());
        // Shown time = arrival minus age; the phone's clock is never asked.
        Assert.Equal(_clock.GetUtcNow().AddMinutes(-1), _inbox.View()["items"]![1]!["at"]!.GetValue<DateTimeOffset>());
        Assert.Equal(NotifyCodes.Ok, phone.Send($$"""{"list":[{{Notice(3, "Drei", quiet: true)}}],"gone":["{{Id(1)}}"]}"""));
        Assert.Equal(["Drei", "Zwei"], Shown());
        Assert.Equal(0, _inbox.View()["items"]!.AsArray().Single(i => i!["title"]!.GetValue<string>() == "Drei")!["alert"]!.GetValue<long>());
        Assert.Equal(NotifyCodes.Ok, phone.Send(All()));
        Assert.Empty(Shown());
    }

    [Fact]
    public void A_recorded_request_is_worth_nothing_a_second_time()
    {
        var phone = PhoneA().Greeted();
        var first = phone.Sealed(All(Notice(1, "Eins")));
        Assert.Equal(NotifyCodes.Ok, phone.Deliver(first)!["code"]!.GetValue<string>());
        Assert.Equal(NotifyCodes.Ok, phone.Send(All()));
        for (var i = 0; i < 30; i++) Assert.Equal(NotifyCodes.Again, phone.Deliver(first)!["code"]!.GetValue<string>());
        Assert.Empty(Shown());
        // And it never costs the phone its own rate.
        Assert.Equal(NotifyCodes.Ok, phone.Send(All(Notice(2, "Zwei"))));
    }

    [Fact]
    public void A_number_may_jump_but_never_go_back()
    {
        var phone = PhoneA().Greeted();
        // A listener starts with the phone's clock in milliseconds (contract 4).
        phone.Next = 1_798_000_000_000;
        Assert.Equal(NotifyCodes.Ok, phone.Send(All(Notice(1, "Eins"))));
        Assert.Equal(NotifyCodes.Ok, phone.Send(Some(Notice(2, "Zwei"))));
        phone.Next = 5;
        Assert.Equal(NotifyCodes.Again, phone.Send(All()));
        Assert.Equal(1_798_000_000_002, phone.Next);
        Assert.Equal(["Eins", "Zwei"], Shown());
    }

    [Fact]
    public void The_last_number_there_is_starts_a_new_epoch_and_keeps_the_notices()
    {
        var phone = PhoneA().Greeted();
        var epoch = phone.Epoch;
        phone.Next = 9_007_199_254_740_991;
        var answer = phone.Deliver(phone.Sealed(All(Notice(1, "Eins"))))!;
        Assert.Equal((NotifyCodes.Ok, 1L), (answer["code"]!.GetValue<string>(), answer["next"]!.GetValue<long>()));
        Assert.NotEqual(epoch, phone.Epoch);
        Assert.Equal(["Eins"], Shown());
        phone.Next = 1;
        Assert.Equal(NotifyCodes.Ok, phone.Send(Some(Notice(2, "Zwei"))));
    }

    /* ---------------- who ---------------- */

    [Fact]
    public void What_does_not_open_changes_nothing_and_gets_no_answer()
    {
        var phone = PhoneA().Greeted();
        var changed = phone.Sealed(All(Notice(1, "Eins")));
        changed["seq"] = 4_000L;
        Assert.Equal((null, RemoteRefusalCodes.Mac), Handled(changed));
        var stranger = NotifyPhone.Request(KeyA, "dev-CCCCCCCCCCCCCCCCCCCC", phone.Epoch, 1, RemoteCrypto.Random(12), "{}");
        Assert.Equal((null, RemoteRefusalCodes.Revoked), Handled(stranger));
        // Another paired phone's key does not open it either.
        Assert.Equal((null, RemoteRefusalCodes.Mac), Handled(NotifyPhone.Request(KeyB, A, phone.Epoch, 1, RemoteCrypto.Random(12), "{}")));
        Assert.Equal((null, null), Handled(new JsonObject { ["v"] = 1 }));
        Assert.Empty(Shown());
        // The number of the changed one is not used up.
        phone.Next = 1;
        Assert.Equal(NotifyCodes.Ok, phone.Send(All(Notice(1, "Eins"))));

        (JsonObject?, string?) Handled(JsonObject body)
        {
            var reply = _notices.Handle(body);
            return (reply.Answer, reply.Refusal);
        }
    }

    [Fact]
    public void Two_phones_do_not_touch_each_others_notices()
    {
        var one = PhoneA().Greeted();
        var two = PhoneB().Greeted();
        Assert.NotEqual(one.Epoch, two.Epoch);
        one.Send(All(Notice(1, "A1")));
        two.Send(All(Notice(1, "B1")));
        Assert.Equal(["A1", "B1"], Shown());
        two.Send(All());
        Assert.Equal(["A1"], Shown());
        two.Send(All(Notice(1, "B1")));
        Right(false);
        Assert.Equal(["B1"], Shown());
    }

    [Fact]
    public void A_removed_phone_is_a_stranger_and_its_notices_are_gone()
    {
        var phone = PhoneA().Greeted();
        phone.Send(All(Notice(1, "Eins")));
        Assert.True(_devices.Remove(A));
        _notices.Sync();
        Assert.Empty(Shown());
        Assert.Null(phone.Send("{}"));
        _devices.RemoveAll();
        _notices.Sync();
        Assert.Null(PhoneB().Send("{}"));
    }

    [Fact]
    public void A_phone_unused_for_90_days_is_forgotten_with_its_notices()
    {
        _devices.Remove(A);
        Pair(A, KeyA, _clock.GetUtcNow().AddDays(-89.9));
        var phone = PhoneA().Greeted();
        Assert.Equal(NotifyCodes.Ok, phone.Send(All(Notice(1, "Eins"))));
        _clock.Advance(TimeSpan.FromHours(3));
        Assert.Equal(["Eins"], Shown());
        // Its notices never counted as a sign-in. Nobody has to tell the desk: the request itself finds out.
        Assert.Null(phone.Send("{}"));
        Assert.Empty(Shown());
        Assert.Null(_devices.Find(A));
    }

    /* ---------------- the right ---------------- */

    [Fact]
    public void Without_the_right_every_request_hears_off_also_the_empty_one_under_an_unknown_epoch()
    {
        Right(false);
        var phone = PhoneA();
        Assert.Equal(NotifyCodes.Off, phone.Send("{}"));
        Assert.Equal(NotifyCodes.Off, phone.Send("{}"));
        Assert.Equal(NotifyCodes.Off, phone.Send(All(Notice(1, "Eins"))));
        // Off comes before "bad": without the right nobody learns more.
        Assert.Equal(NotifyCodes.Off, phone.Send("[]"));
        Assert.Empty(Shown());
        // And before the rate.
        for (var i = 0; i < 30; i++) Assert.Equal(NotifyCodes.Off, phone.Send("{}"));
        Right(true);
        Assert.NotEqual(NotifyCodes.Off, phone.Send("{}"));
    }

    [Fact]
    public void Off_and_on_again_in_between_the_next_change_hears_again_and_the_whole_list_brings_everything_back()
    {
        // Contract 14, host 1.
        var phone = PhoneA().Greeted();
        phone.Send(All(Notice(1, "Eins"), Notice(2, "Zwei")));
        var before = phone.Epoch;
        Right(false);
        Assert.Empty(Shown());
        Right(true);
        Assert.Equal(NotifyCodes.Again, phone.Send(Some(Notice(3, "Drei"))));
        Assert.NotEqual(before, phone.Epoch);
        Assert.Empty(Shown());
        Assert.Equal(NotifyCodes.Ok, phone.Send(All(Notice(1, "Eins"), Notice(2, "Zwei"), Notice(3, "Drei"))));
        Assert.Equal(["Drei", "Eins", "Zwei"], Shown());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void A_request_held_back_before_the_right_went_is_not_taken_after_it_came_back(bool letThroughWhileOff)
    {
        // Contract 14, host 2.
        var phone = PhoneA().Greeted();
        phone.Send(All());
        var held = phone.Sealed(Some(Notice(1, "Alt")));
        Right(false);
        if (letThroughWhileOff) Assert.Equal(NotifyCodes.Off, phone.Deliver(held)!["code"]!.GetValue<string>());
        Right(true);
        Assert.Equal(NotifyCodes.Again, phone.Deliver(held)!["code"]!.GetValue<string>());
        Assert.Empty(Shown());
    }

    [Fact]
    public void A_request_made_while_the_right_is_off_is_used_up_by_it()
    {
        Right(false);
        var phone = PhoneA();
        phone.Send("{}");
        var content = phone.Sealed(All(Notice(1, "Eins")));
        Assert.Equal(NotifyCodes.Off, phone.Deliver(content)!["code"]!.GetValue<string>());
        // Even if nobody told the desk of the switch.
        Right(true, tell: false);
        Assert.Equal(NotifyCodes.Again, phone.Deliver(content)!["code"]!.GetValue<string>());
        Assert.Empty(Shown());
    }

    [Fact]
    public void A_switch_nobody_told_the_desk_about_is_seen_by_the_next_request()
    {
        var phone = PhoneA().Greeted();
        phone.Send(All(Notice(1, "Eins")));
        var before = phone.Epoch;
        Right(false, tell: false);
        Assert.Equal(NotifyCodes.Off, phone.Send("{}"));
        Assert.Empty(Shown());
        Assert.NotEqual(before, phone.Epoch);
    }

    [Fact]
    public async Task A_request_in_progress_while_the_right_goes_leaves_nothing_behind()
    {
        // Contract 14, host 3: whichever comes first, the inbox is empty when both are done.
        for (var i = 0; i < 300; i++)
        {
            Right(true);
            var notices = new RemoteNotices(_devices, _inbox, device => device.PcControl, _clock);
            var phone = new Phone(notices, A, KeyA).Greeted();
            var request = phone.Sealed(All(Notice(1, "Eins")));
            using var start = new Barrier(2);
            var sending = Task.Run(() => { start.SignalAndWait(); notices.Handle(request); });
            var switching = Task.Run(() => { start.SignalAndWait(); _devices.Update(_devices.Find(A)! with { PcControl = false }); notices.Sync(); });
            await Task.WhenAll(sending, switching);
            Assert.Empty(Shown());
        }
    }

    [Fact]
    public async Task The_switch_waits_for_the_request_that_already_read_the_right()
    {
        // The same, not left to luck: the right goes at the very moment the request has read it.
        Task? switching = null;
        RemoteNotices? notices = null;
        notices = new RemoteNotices(_devices, _inbox, device =>
        {
            if (switching != null || !device.PcControl) return device.PcControl;
            _devices.Update(_devices.Find(A)! with { PcControl = false });
            switching = Task.Run(() => notices!.Sync());
            Thread.Sleep(50);
            Assert.False(switching.IsCompleted);
            return true;
        }, _clock);
        new Phone(notices, A, KeyA).Send(All(Notice(1, "Eins")));
        await switching!.WaitAsync(TimeSpan.FromSeconds(20));
        Assert.Empty(Shown());
    }

    /* ---------------- order, rate, content ---------------- */

    [Fact]
    public void Ten_at_once_then_one_a_second_and_a_slow_one_is_used_up()
    {
        var phone = PhoneA().Greeted();
        for (var i = 0; i < 10; i++) Assert.Equal(NotifyCodes.Ok, phone.Send("{}"));
        var slow = phone.Sealed(All(Notice(1, "Eins")));
        var answer = phone.Deliver(slow)!;
        Assert.Equal((NotifyCodes.Slow, 10), (answer["code"]!.GetValue<string>(), answer["wait"]!.GetValue<int>()));
        Assert.Equal(12, answer["next"]!.GetValue<long>());
        Assert.Empty(Shown());
        // Too many comes before what is in it.
        Assert.Equal(NotifyCodes.Slow, phone.Send("[]"));
        // The other phone has a rate of its own.
        Assert.Equal(NotifyCodes.Ok, PhoneB().Greeted().Send(All()));
        _clock.Advance(TimeSpan.FromSeconds(1));
        Assert.Equal(NotifyCodes.Again, phone.Deliver(slow)!["code"]!.GetValue<string>());
        Assert.Equal(NotifyCodes.Ok, phone.Send("{}"));
        Assert.Equal(NotifyCodes.Slow, phone.Send("{}"));
        _clock.Advance(TimeSpan.FromSeconds(10));
        for (var i = 0; i < 10; i++) Assert.Equal(NotifyCodes.Ok, phone.Send("{}"));
        // A clock that somebody set back takes nothing away.
        _clock.SetClock(_clock.GetUtcNow().AddDays(-1));
        _clock.Advance(TimeSpan.FromSeconds(1));
        Assert.Equal(NotifyCodes.Ok, phone.Send("{}"));
    }

    [Fact]
    public void A_message_that_breaks_the_contract_hears_bad_in_a_sealed_answer_and_its_number_is_used()
    {
        // Contract 14, host 6.
        var phone = PhoneA().Greeted();
        phone.Send(All(Notice(1, "Eins")));
        var bad = phone.Sealed($$"""{"list":[{"id":"{{Id(2)}}","app":"Chat","kind":"message","age":1,"text":"\ud800"}]}""");
        Assert.Equal((NotifyCodes.Bad, 3L), Of(phone.Deliver(bad)!));
        Assert.Equal((NotifyCodes.Again, 3L), Of(phone.Deliver(bad)!));
        Assert.Equal(["Eins"], Shown());

        static (string, long) Of(JsonObject answer) => (answer["code"]!.GetValue<string>(), answer["next"]!.GetValue<long>());
    }

    [Fact]
    public void Every_message_of_the_vectors_gets_the_word_they_name()
    {
        var phone = PhoneA().Greeted();
        foreach (var message in NotifyVectors.Load()["messages"]!.AsArray())
        {
            _clock.Advance(TimeSpan.FromSeconds(1));
            Assert.Equal((message!["what"]!.GetValue<string>(), message["code"]!.GetValue<string>()), (message["what"]!.GetValue<string>(), phone.Send(message["plain"]!.GetValue<string>())));
        }
    }

    [Fact]
    public void Every_request_of_the_vectors_that_must_be_refused_gets_no_answer()
    {
        _devices.Add(new RemoteDevice(NotifyVectors.Device, "Demo", "phone", RemoteTier.Control, RemoteScopes.None, false, null, null, NotifyVectors.DeviceKey, _clock.GetUtcNow(), _clock.GetUtcNow()) { PcControl = true });
        var vectors = NotifyVectors.Load();
        foreach (var request in vectors["refusedRequests"]!.AsArray())
            Assert.True(_notices.Handle((JsonObject)request!["body"]!.DeepClone()).Answer == null, request["what"]!.GetValue<string>());
        foreach (var request in vectors["requests"]!.AsArray())
            Assert.True(_notices.Handle((JsonObject)request!["body"]!.DeepClone()).Answer != null, request["name"]!.GetValue<string>());
    }

    [Fact]
    public void A_device_list_that_cannot_be_read_shows_nothing_and_says_so_to_the_caller()
    {
        var phone = PhoneA().Greeted();
        phone.Send(All(Notice(1, "Eins")));
        var path = Path.Combine(_dir, "locked.bin");
        File.WriteAllBytes(path, [1]);
        using var hold = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None);
        var unreadable = new RemoteNotices(new RemoteDeviceStore(path), _inbox, _ => true, _clock);
        Assert.Throws<InvalidOperationException>(() => unreadable.Handle(phone.Sealed("{}")));
        unreadable.Sync();
    }

    [Fact]
    public void A_list_that_cannot_be_read_when_the_desk_looks_again_counts_as_no_right()
    {
        var right = true;
        var notices = new RemoteNotices(_devices, _inbox, _ => right ? true : throw new InvalidOperationException("Familie"), _clock);
        var phone = new Phone(notices, A, KeyA).Greeted();
        phone.Send(All(Notice(1, "Eins")));
        Assert.Equal(["Eins"], Shown());
        right = false;
        notices.Sync();
        Assert.Empty(Shown());
    }
}
