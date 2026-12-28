using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using NAudio.Wave;

namespace EmberDeck.Tests;

/// <summary>Connected phones and tablets: each session gets its own projected state stream and profile, PC-only events
/// never reach it, a slow device is closed instead of holding anything up, and a session that ends gives back only its
/// own leases.</summary>
public sealed class RemoteHubTests : IDisposable
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(3);
    private const string PathCanary = @"C:\Users\<user>\App\x.exe";

    private readonly DemandService _demand = new();
    private readonly List<Capture> _captures = [];
    private readonly AudioSpectrum _spectrum;
    private readonly NetworkService _network = new();
    private readonly HaInterest _ha = new();
    private JsonNode? _profile;
    private readonly RemoteHub _hub;

    public RemoteHubTests()
    {
        _spectrum = new AudioSpectrum(() => "speakers", () => { var c = new Capture(); lock (_captures) _captures.Add(c); return c; });
        _hub = new RemoteHub(_demand, _spectrum, _network, _ha, () => _profile);
    }

    public void Dispose() => _spectrum.Dispose();

    /* ---------------- helpers ---------------- */

    private static RemoteDevice Device(string id = "dev-AAAAAAAAAAAAAAAAAAAA", RemoteScopes scopes = RemoteScopes.Default, string? layout = null) =>
        new(id, "Testgerät", "phone", RemoteTier.View, scopes, false, layout, new Viewport(390, 844, 3), Enumerable.Repeat((byte)0x42, 32).ToArray(), T0, T0);

    /// <summary>The socket side of a session: records every frame and the close, in order. Optionally a send never finishes
    /// (a device that does not read), the first send waits for <paramref name="hold"/>, or the close never finishes (a peer
    /// that does not answer the close handshake).</summary>
    private sealed class Link(bool hang = false, Task? hold = null, bool closeHangs = false)
    {
        private readonly List<string> _log = [];
        private int _held;
        public Func<string, CancellationToken, Task> Send => async (text, cancel) =>
        {
            lock (_log) _log.Add(text);
            if (hold != null && Interlocked.Exchange(ref _held, 1) == 0) await hold.WaitAsync(cancel);
            else if (hang) await Task.Delay(Timeout.Infinite, cancel);
        };
        public Func<int, Task> Close => code =>
        {
            lock (_log) _log.Add("close:" + code);
            return closeHangs ? new TaskCompletionSource().Task : Task.CompletedTask;
        };
        public List<string> Log { get { lock (_log) return [.. _log]; } }
        public List<JsonObject> Frames => Log.Where(l => l.StartsWith('{')).Select(l => JsonNode.Parse(l)!.AsObject()).ToList();
        public List<JsonObject> Events(string name) => Frames.Where(f => f["event"]?.GetValue<string>() == name).ToList();
    }

    private RemoteSession Connect(Link link, RemoteDevice? device = null, string? id = null)
    {
        var session = new RemoteSession(id ?? "s" + Guid.NewGuid().ToString("N")[..8], device ?? Device(), link.Send, link.Close);
        _hub.Add(session);
        return session;
    }

    private static async Task Eventually(Func<bool> condition, string what)
    {
        var watch = Stopwatch.StartNew();
        while (!condition())
        {
            if (watch.Elapsed > Patience) Assert.Fail("Timed out waiting for: " + what);
            await Task.Delay(5);
        }
    }

    /// <summary>A frame every device gets (an update: its snapshot or a delta): once it arrived, everything sent before it
    /// has arrived as well (frames keep their order).</summary>
    private async Task Marker(params Link[] links)
    {
        var key = "m" + Guid.NewGuid().ToString("N")[..8];
        _hub.PublishState(new JsonObject { ["time"] = key });
        foreach (var link in links)
            await Eventually(() => link.Frames.Any(f => f["event"]?.GetValue<string>() is "snapshot" or "delta" && f["data"]?["time"]?.GetValue<string>() == key), "marker frame");
    }

    private static JsonObject Profile() => JsonNode.Parse("""
        {
          "version": 1,
          "layouts": { "standard": [ { "id": "p1", "name": "Start", "widgets": [
            { "id": "w1", "kind": "notes", "x": 0, "y": 0, "w": 4, "h": 3, "config": { "notes": [ { "id": "n1", "title": "Notiz", "text": "NOTE-CANARY", "updated": "2026-12-13" } ], "title": "Notizen" } },
            { "id": "w2", "kind": "clock", "x": 4, "y": 0, "w": 4, "h": 3, "config": { "showSeconds": true } } ] } ] },
          "deviceLayouts": [
            { "id": "a", "name": "Handy", "form": "phone", "mode": "auto", "hidden": ["w1"] },
            { "id": "b", "name": "Tablet", "form": "tablet", "mode": "auto", "hidden": [] } ],
          "shortcuts": [ { "id": "s1", "label": "Editor", "type": "app", "icon": "https://icons.emberdeck.local/editor.png", "target": "C:\\Users\\<user>\\App\\x.exe" } ],
          "settings": { "hotkeys": { "toggle": "Ctrl+Alt+E" }, "uiScale": 1.25, "accent": "#ff7a18" }
        }
        """)!.AsObject();

    private static JsonObject State(string title = "Song") => new()
    {
        ["time"] = "2026-12-13T12:00:00Z",
        ["media"] = new JsonObject { ["available"] = true, ["title"] = title, ["cover"] = "https://cover.emberdeck.local/abc", ["file"] = PathCanary },
        ["audio"] = new JsonObject { ["devices"] = new JsonArray(new JsonObject { ["id"] = "{0.0.0.00000000}.{device-1}", ["name"] = "Lautsprecher", ["volume"] = 0.5 }) },
        ["activity"] = new JsonObject { ["foreground"] = "WINDOW-CANARY" },
        ["monitors"] = new JsonArray(new JsonObject { ["id"] = "m1" }),
    };

    /* ---------------- profile (Review Focus 4) ---------------- */

    [Fact]
    public async Task Pc_profile_change_reaches_session_projected()
    {
        var phoneLink = new Link();
        var tabletLink = new Link();
        var phone = Connect(phoneLink, Device("dev-AAAAAAAAAAAAAAAAAAAA", layout: "a"));
        var tablet = Connect(tabletLink, Device("dev-BBBBBBBBBBBBBBBBBBBB", RemoteScopes.Default | RemoteScopes.Notes, layout: "b"));

        _hub.PublishProfile(Profile());
        await Eventually(() => phoneLink.Events("profile").Count == 1 && tabletLink.Events("profile").Count == 1, "profile pushes");

        var data = phoneLink.Events("profile")[0]["data"]!;
        Assert.Equal("a", data["layout"]!.GetValue<string>());
        var profile = data["profile"]!;
        // Only the device's own layout, its pictures through the session's capability path, nothing PC-only.
        Assert.Equal("a", Assert.Single(profile["deviceLayouts"]!.AsArray())!["id"]!.GetValue<string>());
        Assert.Equal($"/m/{phone.ImageCap}/icons/editor.png", profile["shortcuts"]![0]!["icon"]!.GetValue<string>());
        Assert.Null(profile["shortcuts"]![0]!["target"]);
        Assert.Null(profile["settings"]!["hotkeys"]);
        Assert.Equal(1, profile["settings"]!["uiScale"]!.GetValue<int>());
        var raw = phoneLink.Log.Single(l => l.Contains("\"profile\""));
        Assert.DoesNotContain("NOTE-CANARY", raw);          // the phone has no Notes data area
        Assert.DoesNotContain("<user>", raw);
        Assert.DoesNotContain("\\u003Cuser\\u003E", raw);

        // The tablet gets its own projection: its layout, its notes, its capability.
        var tabletData = tabletLink.Events("profile")[0]["data"]!;
        Assert.Equal("b", tabletData["layout"]!.GetValue<string>());
        Assert.Contains("NOTE-CANARY", tabletLink.Log.Single(l => l.Contains("\"profile\"")));
        Assert.Equal($"/m/{tablet.ImageCap}/icons/editor.png", tabletData["profile"]!["shortcuts"]![0]!["icon"]!.GetValue<string>());
        Assert.NotEqual(phone.ImageCap, tablet.ImageCap);

        // A change on the PC arrives at once; a change a device does not see (a dropped setting) sends nothing.
        var changed = Profile();
        changed["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["showSeconds"] = false;
        _hub.PublishProfile(changed);
        await Eventually(() => phoneLink.Events("profile").Count == 2, "second profile push");
        Assert.False(phoneLink.Events("profile")[1]["data"]!["profile"]!["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["showSeconds"]!.GetValue<bool>());
        var hotkeysOnly = changed.DeepClone();
        hotkeysOnly["settings"]!["hotkeys"]!["toggle"] = "Ctrl+Alt+F";
        _hub.PublishProfile(hotkeysOnly);
        await Marker(phoneLink);
        Assert.Equal(2, phoneLink.Events("profile").Count);
    }

    [Fact]
    public async Task Reassign_pushes_new_layout()
    {
        _profile = Profile();
        var link = new Link();
        var otherLink = new Link();
        var session = Connect(link, Device("dev-AAAAAAAAAAAAAAAAAAAA", layout: "a"));
        var other = Connect(otherLink, Device("dev-BBBBBBBBBBBBBBBBBBBB", layout: "a"));

        Assert.Equal(1, _hub.Reassign("dev-AAAAAAAAAAAAAAAAAAAA", "b", null));
        Assert.Equal("b", session.LayoutId);
        Assert.Equal("a", other.LayoutId);
        await Eventually(() => link.Events("profile").Count == 1, "profile with the new layout");
        var data = link.Events("profile")[0]["data"]!;
        Assert.Equal("b", data["layout"]!.GetValue<string>());
        Assert.Equal("b", Assert.Single(data["profile"]!["deviceLayouts"]!.AsArray())!["id"]!.GetValue<string>());

        // No layout any more: the profile without device layouts, layout null.
        _hub.Reassign("dev-AAAAAAAAAAAAAAAAAAAA", null, null);
        await Eventually(() => link.Events("profile").Count == 2, "profile without a layout");
        var none = link.Events("profile")[1]["data"]!;
        Assert.Null(none["layout"]);
        Assert.Null(none["profile"]!["deviceLayouts"]);

        await Marker(link, otherLink);
        Assert.Empty(otherLink.Events("profile"));
        Assert.Equal(0, _hub.Reassign("dev-unknown-AAAAAAAAAAA", "b", null));
    }

    /* ---------------- state ---------------- */

    [Fact]
    public async Task State_and_pushes_are_projected_per_session()
    {
        var mediaLink = new Link();
        var bareLink = new Link();
        var media = Connect(mediaLink);
        Connect(bareLink, Device("dev-BBBBBBBBBBBBBBBBBBBB", RemoteScopes.System));

        _hub.PublishState(State());
        _hub.PublishState(State("Next"));
        _hub.PublishPatch(new JsonObject { ["media"] = new JsonObject { ["available"] = true, ["title"] = "Pushed" }, ["oledActive"] = true });
        await Eventually(() => mediaLink.Events("patch").Count == 1, "patch");

        var snapshot = Assert.Single(mediaLink.Events("snapshot"))["data"]!;
        Assert.Equal("Song", snapshot["media"]!["title"]!.GetValue<string>());
        Assert.Equal($"/m/{media.ImageCap}/cover/abc", snapshot["media"]!["cover"]!.GetValue<string>());
        // Audio ids become this session's handles; PC-only keys never leave.
        var handle = snapshot["audio"]!["devices"]![0]!["id"]!.GetValue<string>();
        Assert.True(media.Handles.TryResolve(RemoteHandles.AudioDevice, handle, out var real));
        Assert.Equal("{0.0.0.00000000}.{device-1}", real);
        Assert.Null(snapshot["activity"]);
        Assert.Null(snapshot["monitors"]);
        Assert.Null(snapshot["media"]!["file"]);
        // Later updates only with the changed keys.
        var delta = Assert.Single(mediaLink.Events("delta"))["data"]!.AsObject();
        Assert.Equal(["media"], delta.Select(p => p.Key));
        Assert.Equal("Pushed", mediaLink.Events("patch")[0]["data"]!["media"]!["title"]!.GetValue<string>());
        Assert.Null(mediaLink.Events("patch")[0]["data"]!["oledActive"]);

        // A device without the Media data area gets neither media nor audio, and no patch with nothing in it.
        await Eventually(() => bareLink.Events("delta").Count == 1, "bare device delta");
        var bare = Assert.Single(bareLink.Events("snapshot"))["data"]!.AsObject();
        Assert.Equal(["time"], bare.Select(p => p.Key));
        await Marker(bareLink);
        Assert.Empty(bareLink.Events("patch"));
    }

    [Fact]
    public async Task Patch_waits_for_the_first_snapshot()
    {
        var link = new Link();
        Connect(link);
        // Before its first snapshot a device gets no patch: the next update carries the pushed value anyway.
        _hub.PublishPatch(new JsonObject { ["time"] = "early" });
        _hub.PublishState(new JsonObject { ["time"] = "state" });
        _hub.PublishPatch(new JsonObject { ["time"] = "pushed" });
        await Eventually(() => link.Events("patch").Count == 1, "patch after the snapshot");
        Assert.Equal(["snapshot", "patch"], link.Frames.Select(f => f["event"]!.GetValue<string>()));
        Assert.Equal("state", link.Events("snapshot")[0]["data"]!["time"]!.GetValue<string>());
        Assert.Equal("pushed", link.Events("patch")[0]["data"]!["time"]!.GetValue<string>());
    }

    [Fact]
    public async Task Hotkey_not_sent_to_remote()
    {
        var link = new Link();
        var session = Connect(link);
        foreach (var name in new[] { "hotkey", "flush", "monitors", "requests", "notifications", "discordText", "snapshot", "remote", "remote.open" })
            _hub.PublishEvent(name, new JsonObject { ["action"] = "toggle" });
        // The spectrum only while the device holds the spectrum lease.
        _hub.PublishEvent("spectrum", new float[] { 0.5f });
        await Marker(link);
        Assert.Equal(["snapshot"], link.Frames.Select(f => f["event"]?.GetValue<string>()));

        _spectrum.Set(Holders.Remote(session.SessionId), true);
        _hub.PublishEvent("spectrum", new float[] { 0.25f });
        await Eventually(() => link.Events("spectrum").Count == 1, "spectrum with lease");
        Assert.Equal(0.25, link.Events("spectrum")[0]["data"]![0]!.GetValue<double>(), 3);

        // The host feeds devices only through the hub's state stream, profile and allowlisted events.
        var host = Repository.ReadMainWindow();
        var passed = Regex.Matches(host, @"_remoteHub\.PublishEvent\(""([A-Za-z.]+)""").Select(m => m.Groups[1].Value).Distinct().ToList();
        Assert.Equal(["spectrum"], passed);
        Assert.Equal(["spectrum"], RemoteHub.ForwardedEvents.Order());
        Assert.DoesNotMatch(@"_remoteHub\.PublishEvent\((?!"")", host);
    }

    [Fact]
    public void Host_fans_out_its_state_and_profile_saves()
    {
        var host = Repository.ReadMainWindow();
        // Every update and push of the host's publisher, and every saved profile.
        Assert.Matches(@"_publisher = new\(\(name, data\) => \{ Emit\(name, data\); FanOut\(name, data\); \}\)", host);
        Assert.Contains("_remoteHub.PublishState(_publisher.Snapshot)", host);
        Assert.Contains("_remoteHub.PublishPatch(", host);
        var save = Regex.Match(host, @"private object\? SaveProfile\(JsonNode node\) \{[^\n]*").Value;
        Assert.Contains("_remoteHub.PublishProfile(_profile)", save);
    }

    /* ---------------- leases (Review Focus 3) ---------------- */

    [Fact]
    public async Task Session_close_releases_its_leases_only()
    {
        var aLink = new Link();
        var bLink = new Link();
        var a = Connect(aLink, id: "sessionA");
        var b = Connect(bLink, Device("dev-BBBBBBBBBBBBBBBBBBBB"), id: "sessionB");
        string panel = Holders.Panel, holderA = Holders.Remote(a.SessionId), holderB = Holders.Remote(b.SessionId);

        _demand.Set(panel, "storage", true);
        _demand.Set(holderA, "storage", true);
        _demand.Set(holderA, "batteries", true);
        _demand.Set(holderB, "sensors", true);
        _spectrum.Set(panel, true);
        _spectrum.Set(holderA, true);
        _spectrum.Set(holderB, true);
        _network.Ping(holderA, true);
        _ha.Set(panel, ["light.hall"]);
        _ha.Set(holderA, ["light.kitchen"]);
        _ha.Set(holderB, ["switch.fan"]);

        a.Close(RemoteSession.Normal);
        Assert.Equal(RemoteSession.Normal, await a.Closed.WaitAsync(Patience));
        Assert.Equal(1, _hub.Count);

        Assert.True(_demand.Active("storage"));               // the panel still shows it
        Assert.False(_demand.Active("batteries"));            // only A did
        Assert.True(_demand.Active("sensors"));               // B's lease stays
        Assert.False(_spectrum.Leased(holderA));
        Assert.True(_spectrum.Leased(holderB));
        Assert.True(_spectrum.Leased(panel));
        Assert.False(_captures[0].Stopped);
        Assert.False(_network.Wanted(DateTimeOffset.UtcNow)); // only A asked for the ping
        Assert.Equal(["light.hall", "switch.fan"], _ha.Union()!.Order());

        // The same when the server drops a session whose socket is gone.
        Assert.True(_hub.Remove(b));
        Assert.True(b.IsClosed);                              // its commands are refused from now on
        Assert.True(((IRemoteCaller)b).Gone);                 // and one that still waits for its turn does not happen (HDR)
        Assert.False(_hub.Remove(b));
        Assert.False(_demand.Active("sensors"));
        Assert.False(_spectrum.Leased(holderB));
        Assert.Equal(["light.hall"], _ha.Union()!.Order());
        Assert.True(_demand.Active("storage"));
        Assert.Equal(0, _hub.Count);
        Assert.Equal(RemoteSession.Normal, await b.Closed.WaitAsync(Patience));
    }

    /* ---------------- closing ---------------- */

    /// <summary>A revoke closes even a session stuck in its send. By design within about a second (the close grace plus the
    /// socket's close wait); measured with room for a busy machine (finding A3-5: the measured 1 s left 100 ms).</summary>
    [Fact]
    public async Task Revoke_closes_within_about_a_second()
    {
        Assert.True(RemoteSession.CloseGrace + RemoteSession.SocketCloseWait <= TimeSpan.FromSeconds(1));
        var bound = TimeSpan.FromSeconds(3);
        var link = new Link();
        var stuckLink = new Link(hang: true);
        var otherLink = new Link();
        var session = Connect(link);
        var stuck = Connect(stuckLink);
        var other = Connect(otherLink, Device("dev-BBBBBBBBBBBBBBBBBBBB"));
        _hub.PublishState(new JsonObject { ["time"] = "x" });   // the stuck device hangs in this send
        await Eventually(() => stuckLink.Log.Count == 1, "stuck device in its send");

        var watch = Stopwatch.StartNew();
        Assert.Equal(2, _hub.Revoke("dev-AAAAAAAAAAAAAAAAAAAA"));
        Assert.Equal(RemoteCloseCodes.Revoked, await session.Closed.WaitAsync(bound));
        Assert.Equal(RemoteCloseCodes.Revoked, await stuck.Closed.WaitAsync(bound));
        Assert.True(watch.Elapsed < bound, $"closed after {watch.Elapsed}");

        Assert.Equal("""{"t":"bye","reason":"revoked"}""", link.Log[^2]);
        Assert.Equal("close:4403", link.Log[^1]);
        Assert.Equal("close:4403", stuckLink.Log[^1]);
        await Eventually(() => _hub.Count == 1, "revoked sessions removed");
        Assert.False(other.IsClosed);
        Assert.DoesNotContain(otherLink.Log, l => l.Contains("bye"));
    }

    [Fact]
    public async Task Revoke_of_a_backlogged_device_still_says_bye()
    {
        var hold = new TaskCompletionSource();
        var link = new Link(hold: hold.Task);
        var session = Connect(link);
        _spectrum.Set(Holders.Remote(session.SessionId), true);
        // One frame in the send, a full queue behind it (not over the limit yet).
        _hub.PublishEvent("spectrum", new float[] { -1 });
        await Eventually(() => link.Log.Count == 1, "first frame in its send");
        for (var i = 0; i < RemoteSession.QueueLimit; i++) _hub.PublishEvent("spectrum", new float[] { i });
        Assert.False(session.IsClosed);

        _hub.Revoke("dev-AAAAAAAAAAAAAAAAAAAA");
        // Nothing slips in between the bye and the close.
        _hub.PublishState(new JsonObject { ["time"] = "late" });
        session.SendEvent("spectrum", new float[] { 9 });
        hold.SetResult();

        // The backlog is dropped: the device hears why (revoked, not "too slow") and gets 4403.
        Assert.Equal(RemoteCloseCodes.Revoked, await session.Closed.WaitAsync(Patience));
        Assert.Equal(3, link.Log.Count);
        Assert.Contains("\"spectrum\"", link.Log[0]);
        Assert.Equal("""{"t":"bye","reason":"revoked"}""", link.Log[1]);
        Assert.Equal("close:4403", link.Log[2]);
    }

    [Fact]
    public async Task Close_that_never_completes_still_ends_the_session()
    {
        var link = new Link(closeHangs: true);
        var session = Connect(link, id: "sessionC");
        var holder = Holders.Remote(session.SessionId);
        _ha.Set(holder, ["light.kitchen"]);
        _demand.Set(holder, "batteries", true);

        // The moment the session itself ends (OnEnded runs in its pump), not when this test's thread gets to run again:
        // on a busy machine (parallel test classes, a second suite beside) that resume can come much later.
        var ended = new TaskCompletionSource<TimeSpan>(TaskCreationOptions.RunContinuationsAsynchronously);
        var watch = Stopwatch.StartNew();
        session.OnEnded(_ => ended.TrySetResult(watch.Elapsed));
        _hub.Revoke("dev-AAAAAAAAAAAAAAAAAAAA");
        // The peer never answers the close handshake: the session ends anyway, within about a second (the bye went out
        // at once, so only the socket's own wait remains).
        Assert.Equal(RemoteCloseCodes.Revoked, await session.Closed.WaitAsync(TimeSpan.FromSeconds(10)));
        var after = await ended.Task;
        Assert.True(after < TimeSpan.FromSeconds(1), $"ended after {after}");
        Assert.Equal("close:4403", link.Log[^1]);
        Assert.Equal(0, _hub.Count);
        Assert.Empty(_hub.Sessions);
        Assert.False(_hub.TryFindByCap(session.ImageCap, out _));
        Assert.Null(_ha.Union());
        Assert.False(_demand.Active("batteries"));
    }

    [Fact]
    public async Task A_bye_that_went_out_closes_the_socket_without_waiting_for_the_grace()
    {
        // The socket's close follows the bye in the same step of the session's pump: the bye's send finishes at once and
        // nothing is awaited before the close. Both moments are taken inside that one step, so the gap between them does
        // not depend on the thread pool (a busy pool only delays when the step starts); only Windows pausing that one
        // thread for a quarter of a second could stretch it. Before, the pump waited with an empty queue until the grace
        // (RemoteSession.CloseGrace, 500 ms after the revoke) ran out, so the close came about half a second later.
        long byeSentAt = 0, closedAt = 0;
        var closed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var session = new RemoteSession("sessionG", Device(),
            (frame, _) => { if (frame.Contains("\"bye\"", StringComparison.Ordinal)) byeSentAt = Stopwatch.GetTimestamp(); return Task.CompletedTask; },
            _ => { closedAt = Stopwatch.GetTimestamp(); closed.TrySetResult(); return Task.CompletedTask; });
        _hub.Add(session);
        _hub.Revoke("dev-AAAAAAAAAAAAAAAAAAAA");
        await closed.Task.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.NotEqual(0, byeSentAt);
        var gap = Stopwatch.GetElapsedTime(byeSentAt, closedAt);
        Assert.True(gap < RemoteSession.CloseGrace / 2, $"the close came {gap} after the bye");
        Assert.Equal(RemoteCloseCodes.Revoked, await session.Closed.WaitAsync(TimeSpan.FromSeconds(10)));
    }

    [Fact]
    public async Task Closing_sessions_are_not_listed_or_found_by_cap()
    {
        var stuckLink = new Link(hang: true);
        var stuck = Connect(stuckLink);
        var live = Connect(new Link(), Device("dev-BBBBBBBBBBBBBBBBBBBB"));
        _hub.PublishState(new JsonObject { ["time"] = "x" });   // the stuck device hangs in this send
        await Eventually(() => stuckLink.Log.Count == 1, "stuck device in its send");
        Assert.True(_hub.TryFindByCap(stuck.ImageCap, out var found));
        Assert.Same(stuck, found);

        // Closing (still waiting out its grace): its capability is dead, it is no longer listed or counted.
        stuck.Close(RemoteSession.Normal);
        Assert.False(_hub.TryFindByCap(stuck.ImageCap, out _));
        Assert.Equal([live], _hub.Sessions);
        Assert.Equal([live.SessionId], _hub.Status().Select(s => s.SessionId));
        Assert.Equal(1, _hub.Count);
        Assert.True(_hub.TryFindByCap(live.ImageCap, out var other));
        Assert.Same(live, other);
        Assert.False(_hub.TryFindByCap("", out _));
        Assert.False(_hub.TryFindByCap(null, out _));
        Assert.False(_hub.TryFindByCap("not-a-capability-AAAAA", out _));
        Assert.Equal(RemoteSession.Normal, await stuck.Closed.WaitAsync(Patience));
    }

    [Fact]
    public async Task Self_ended_session_is_removed_through_the_ui_queue()
    {
        var queued = new List<Action>();
        var hub = new RemoteHub(_demand, _spectrum, _network, _ha, () => null, action => { lock (queued) queued.Add(action); });
        var link = new Link();
        var session = new RemoteSession("sessionQ", Device(), link.Send, link.Close);
        hub.Add(session);
        _ha.Set(Holders.Remote(session.SessionId), ["light.kitchen"]);

        session.Close(RemoteSession.Normal);
        await session.Closed.WaitAsync(Patience);
        Assert.Equal(0, hub.Count);
        // Released behind the commands already queued on the UI thread, not from the socket's thread.
        Assert.NotNull(_ha.Union());
        Action[] pending;
        lock (queued) pending = [.. queued];
        foreach (var action in pending) action();
        Assert.Null(_ha.Union());
    }

    [Fact]
    public async Task Stop_sends_bye_before_close()
    {
        var phoneLink = new Link();
        var tabletLink = new Link();
        Connect(phoneLink);
        Connect(tabletLink, Device("dev-BBBBBBBBBBBBBBBBBBBB"));
        var changes = 0;
        _hub.Changed += () => Interlocked.Increment(ref changes);

        await _hub.StopAll("update").WaitAsync(Patience);

        foreach (var link in new[] { phoneLink, tabletLink })
            Assert.Equal(["""{"t":"bye","reason":"update"}""", "close:4503"], link.Log);
        Assert.Equal(0, _hub.Count);
        Assert.True(changes >= 2);
        await Assert.ThrowsAsync<ArgumentException>(() => _hub.StopAll("revoked"));

        // A device asleep in a send still gets closed, without holding up the end.
        var stuckLink = new Link(hang: true);
        var stuck = Connect(stuckLink);
        _hub.PublishState(new JsonObject { ["time"] = "x" });
        await Eventually(() => stuckLink.Log.Count == 1, "stuck device in its send");
        var watch = Stopwatch.StartNew();
        await _hub.StopAll("stopped").WaitAsync(Patience);
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(2), $"stopped after {watch.Elapsed}");
        Assert.Equal(RemoteCloseCodes.Shutdown, await stuck.Closed);
        Assert.Equal("close:4503", stuckLink.Log[^1]);
    }

    [Fact]
    public async Task Stop_of_one_listener_leaves_the_others()
    {
        // The USB mode's listener stops; the devices on the LAN listener stay connected.
        var usbLink = new Link();
        var lanLink = new Link();
        var usb = Connect(usbLink);
        var lan = Connect(lanLink, Device("dev-BBBBBBBBBBBBBBBBBBBB"));
        await _hub.StopAll("stopped", session => session == usb).WaitAsync(Patience);
        Assert.Equal(["""{"t":"bye","reason":"stopped"}""", "close:4503"], usbLink.Log);
        Assert.Empty(lanLink.Log);
        Assert.Equal([lan], _hub.Sessions);
    }

    [Fact]
    public async Task Slow_session_is_closed_not_blocking()
    {
        var slowLink = new Link(hang: true);
        var fastLink = new Link();
        var slow = Connect(slowLink);
        var fast = Connect(fastLink, Device("dev-BBBBBBBBBBBBBBBBBBBB"));
        // Only the slow device asked for the spectrum (about 20 frames a second).
        _spectrum.Set(Holders.Remote(slow.SessionId), true);

        var watch = Stopwatch.StartNew();
        for (var i = 0; i < RemoteSession.QueueLimit + 50; i++) _hub.PublishEvent("spectrum", new float[] { i });
        // Not blocked by the hanging send (that one never returns); room for a busy machine (finding A3-5).
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(3), $"publishing took {watch.Elapsed}");

        Assert.Equal(RemoteSession.TooSlow, await slow.Closed.WaitAsync(Patience));
        Assert.Equal("close:1008", slowLink.Log[^1]);
        await Eventually(() => _hub.Count == 1, "slow session removed");
        Assert.False(_spectrum.Leased(Holders.Remote(slow.SessionId)));
        // The other device goes on as before.
        await Marker(fastLink);
        Assert.False(fast.IsClosed);
    }

    /* ---------------- visibility, identify, status ---------------- */

    [Fact]
    public async Task AnyVisible_follows_vis_frames()
    {
        var phone = Connect(new Link());
        var tablet = Connect(new Link(), Device("dev-BBBBBBBBBBBBBBBBBBBB"));
        var changes = 0;
        _hub.Changed += () => Interlocked.Increment(ref changes);
        Assert.False(_hub.AnyVisible);
        Assert.Equal(2, _hub.Count);

        Assert.True(phone.HandleControl(JsonNode.Parse("""{"t":"vis","visible":true,"w":430,"h":932}""")!.AsObject()));
        Assert.True(_hub.AnyVisible);
        Assert.True(phone.Visible);
        Assert.Equal(new Viewport(430, 932, 3), phone.Viewport);
        Assert.Equal(1, changes);
        // The same frame again changes nothing.
        phone.HandleControl(JsonNode.Parse("""{"t":"vis","visible":true,"w":430,"h":932}""")!.AsObject());
        Assert.Equal(1, changes);

        tablet.HandleControl(JsonNode.Parse("""{"t":"vis","visible":true,"w":820,"h":1180}""")!.AsObject());
        phone.HandleControl(JsonNode.Parse("""{"t":"vis","visible":false,"w":430,"h":932}""")!.AsObject());
        Assert.True(_hub.AnyVisible);
        tablet.HandleControl(JsonNode.Parse("""{"t":"vis","visible":false,"w":0,"h":-5}""")!.AsObject());
        Assert.False(_hub.AnyVisible);
        Assert.Equal(new Viewport(820, 1180, 3), tablet.Viewport); // a nonsense size is ignored
        // So is one no phone or tablet has: too large, too small (a keyboard over the page), one side only.
        foreach (var size in new[] { "\"w\":16000,\"h\":16000", "\"w\":820,\"h\":4097", "\"w\":820,\"h\":120", "\"w\":600", "\"w\":820.5,\"h\":1180" })
            tablet.HandleControl(JsonNode.Parse($$"""{"t":"vis","visible":false,{{size}}}""")!.AsObject());
        Assert.Equal(new Viewport(820, 1180, 3), tablet.Viewport);
        // A frame without a clear visibility changes nothing.
        tablet.HandleControl(JsonNode.Parse("""{"t":"vis","visible":"yes"}""")!.AsObject());
        Assert.False(_hub.AnyVisible);

        // A visible device that goes away no longer counts.
        tablet.HandleControl(JsonNode.Parse("""{"t":"vis","visible":true,"w":820,"h":1180}""")!.AsObject());
        Assert.True(_hub.AnyVisible);
        tablet.Close(RemoteSession.Normal);
        await tablet.Closed.WaitAsync(Patience);
        Assert.False(_hub.AnyVisible);
        Assert.Equal(1, _hub.Count);
        Assert.False(phone.HandleControl(JsonNode.Parse("""{"t":"auth"}""")!.AsObject()));
    }

    [Fact]
    public void A_vis_frame_brings_the_screen_for_each_way_the_device_is_held()
    {
        var phone = Connect(new Link());
        var learned = new List<Viewport?>();
        _hub.ScreenLearned += session => learned.Add(session.Viewport);
        void Vis(int w, int h, string? screen) =>
            phone.HandleControl(JsonNode.Parse($$"""{"t":"vis","visible":true,"w":{{w}},"h":{{h}}{{(screen == null ? "" : ",\"screen\":" + screen)}}}""")!.AsObject());
        const string upright = """{"w":390,"h":844,"top":47,"right":0,"bottom":34,"left":0,"bars":false}""", turned = """{"w":390,"h":844,"top":0,"right":47,"bottom":21,"left":47,"bars":false}""";
        var screen = new DeviceScreen(390, 844, false) { Portrait = new(390, 844, 47, 0, 34, 0) };

        Vis(390, 844, upright);
        Assert.Equal(new Viewport(390, 844, 3) { Screen = screen }, phone.Viewport);
        Vis(390, 844, upright);
        Vis(844, 390, turned);
        screen = screen with { Landscape = new(844, 390, 0, 47, 21, 47) };
        Assert.Equal(new Viewport(844, 390, 3) { Screen = screen }, phone.Viewport);
        // Two apps side by side, and a frame with nonsense: the size follows, the screen stays.
        Vis(410, 390, null);
        Vis(420, 390, """{"w":390,"h":844,"top":999,"right":0,"bottom":0,"left":0,"bars":false}""");
        Assert.Equal(new Viewport(420, 390, 3) { Screen = screen }, phone.Viewport);
        // Told once for each thing learned, not for every frame.
        Assert.Equal(2, learned.Count);
        Assert.Equal(screen, learned[1]!.Screen);

        // A device that keeps claiming another screen is shown, but not written down for ever.
        for (var i = 0; i < 3 * RemoteSession.MaxScreens; i++) Vis(390, 844, $$"""{"w":390,"h":{{844 + i % 2}},"top":47,"right":0,"bottom":34,"left":0,"bars":false}""");
        Assert.Equal(RemoteSession.MaxScreens, learned.Count);
        Assert.Equal(845, phone.Viewport!.Screen!.H);
    }

    [Fact]
    public async Task Ping_is_answered_and_identify_reaches_only_that_device()
    {
        var phoneLink = new Link();
        var tabletLink = new Link();
        var phone = Connect(phoneLink);
        Connect(tabletLink, Device("dev-BBBBBBBBBBBBBBBBBBBB") with { Name = "Tablet Küche" });

        Assert.True(phone.HandleControl(JsonNode.Parse("""{"t":"ping"}""")!.AsObject()));
        Assert.True(_hub.Identify("dev-BBBBBBBBBBBBBBBBBBBB"));
        Assert.False(_hub.Identify("dev-unknown-AAAAAAAAAAA"));
        await Eventually(() => phoneLink.Log.Contains("""{"t":"pong"}""") && tabletLink.Log.Count == 1, "pong and identify");
        var identify = JsonNode.Parse(tabletLink.Log[0])!;
        Assert.Equal("identify", identify["t"]!.GetValue<string>());
        Assert.Equal("Tablet Küche", identify["name"]!.GetValue<string>());
        await Marker(phoneLink);
        Assert.DoesNotContain(phoneLink.Log, l => l.Contains("identify"));
    }

    [Fact]
    public void Status_never_carries_the_device_key()
    {
        var device = Device(layout: "a");
        var session = Connect(new Link(), device);
        session.HandleControl(JsonNode.Parse("""{"t":"vis","visible":true,"w":390,"h":844}""")!.AsObject());

        var status = Assert.Single(_hub.Status());
        Assert.Equal(device.Id, status.DeviceId);
        Assert.Equal("Testgerät", status.Name);
        Assert.True(status.Visible);
        Assert.Equal("a", status.LayoutId);
        var json = JsonSerializer.Serialize(_hub.Status(), JsonOptions.Default);
        Assert.DoesNotContain(RemoteCrypto.B64Url(device.Key), json);
        Assert.DoesNotContain(Convert.ToBase64String(device.Key), json);
        Assert.DoesNotContain("\"key\"", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(session.ImageCap, json);
    }

    [Fact]
    public async Task Session_is_a_remote_caller_with_its_own_capability()
    {
        var device = Device() with { Tier = RemoteTier.Control };
        var link = new Link();
        var session = new RemoteSession("abc", device, link.Send, link.Close, new Viewport(390, 844, 3), secure: true);
        IRemoteCaller caller = session;
        Assert.Equal("abc", caller.SessionId);
        Assert.Equal(RemoteTier.Control, caller.Tier);
        Assert.Equal(RemoteScopes.Default, caller.Scopes);
        Assert.True(caller.Secure);
        Assert.Same(session.Handles, caller.Handles);
        Assert.Matches("^[A-Za-z0-9_-]{22,}$", session.ImageCap);
        Assert.Equal("/m/" + session.ImageCap, session.ImageBase);
        Assert.NotEqual(session.ImageCap, new RemoteSession("abd", device, link.Send, link.Close).ImageCap);

        // Answers to commands share the queue with the events, in order.
        session.Respond("1", new { ok = true }, null);
        session.Respond("2", null, "Nur am PC möglich.");
        await Eventually(() => link.Log.Count == 2, "answers");
        Assert.Equal("""{"id":"1","result":{"ok":true},"error":null}""", link.Log[0]);
        Assert.Equal("2", JsonNode.Parse(link.Log[1])!["id"]!.GetValue<string>());

        // After a close nothing more goes out.
        session.Close(RemoteSession.Normal);
        await session.Closed.WaitAsync(Patience);
        session.Respond("3", true, null);
        session.SendEvent("patch", new JsonObject());
        Assert.Equal(["close:1000"], link.Log.Skip(2));
    }

    private sealed class Capture : IWaveIn
    {
        public WaveFormat WaveFormat { get; set; } = WaveFormat.CreateIeeeFloatWaveFormat(48000, 2);
        public bool Stopped, Disposed;
        public event EventHandler<WaveInEventArgs>? DataAvailable { add { } remove { } }
        public event EventHandler<StoppedEventArgs>? RecordingStopped { add { } remove { } }
        public void StartRecording() { }
        public void StopRecording() => Stopped = true;
        public void Dispose() => Disposed = true;
    }
}
