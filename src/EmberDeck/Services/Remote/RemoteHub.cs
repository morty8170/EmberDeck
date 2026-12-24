using System.Collections.Frozen;
using System.Diagnostics.CodeAnalysis;
using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The connected phones and tablets and what goes out to them. The host hands over its state stream (every update and
/// push of its own <see cref="StatePublisher"/>), saved profiles and its other events; each session gets them projected
/// for its data areas, handles and picture capability through its own publisher, so a device sees a snapshot, deltas and
/// patches like the panel, but only what it may see. Of the host's other events only <see cref="ForwardedEvents"/> reach
/// a device: "hotkey", "flush", "monitors", "requests", "notifications", "discordText" and the like stay on the PC. The
/// device-only event "profile" is sent by the sessions themselves, never through the host's Emit. A session that ends
/// (closed, revoked, stopped, its socket gone) gives back its leases, and only its own.
/// Publishing (<see cref="PublishState"/>, <see cref="PublishPatch"/>, <see cref="PublishEvent"/>,
/// <see cref="PublishProfile"/>, <see cref="Reassign"/>) and <see cref="Remove"/> run on the host's UI thread, in the
/// same queue as the remote commands; the queries, adding and closing are thread-safe. No WPF.
/// </summary>
public sealed class RemoteHub
{
    /// <summary>Host events besides the state stream that may reach a device (commands.ts Events): only the visualizer
    /// bands, and only to a device that holds the spectrum lease. Everything else stays on the PC.</summary>
    internal static readonly FrozenSet<string> ForwardedEvents = new[] { "spectrum" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Reasons of <see cref="StopAll"/> (bye frame of protocol v1; "revoked" belongs to <see cref="Revoke"/>).</summary>
    public static readonly FrozenSet<string> StopReasons = new[] { "update", "stopped" }.ToFrozenSet(StringComparer.Ordinal);

    private readonly object _gate = new();
    // Every session until it was removed, closing ones included; the queries only show the live ones.
    private readonly List<RemoteSession> _sessions = [];
    private readonly DemandService _demand;
    private readonly AudioSpectrum _spectrum;
    private readonly NetworkService _network;
    private readonly HaInterest _haInterest;
    private readonly Func<JsonNode?> _savedProfile;
    private readonly Action<Action>? _post;

    /// <param name="savedProfile">The saved profile (for a new layout assignment).</param>
    /// <param name="post">Runs an action on the host's UI thread, after what is already queued there (the remote commands):
    /// a session that ended by itself is removed this way, so a command queued before its end cannot take a lease after
    /// the release. Null: at once (tests).</param>
    public RemoteHub(DemandService demand, AudioSpectrum spectrum, NetworkService network, HaInterest haInterest, Func<JsonNode?> savedProfile, Action<Action>? post = null)
    {
        _demand = demand ?? throw new ArgumentNullException(nameof(demand));
        _spectrum = spectrum ?? throw new ArgumentNullException(nameof(spectrum));
        _network = network ?? throw new ArgumentNullException(nameof(network));
        _haInterest = haInterest ?? throw new ArgumentNullException(nameof(haInterest));
        _savedProfile = savedProfile ?? throw new ArgumentNullException(nameof(savedProfile));
        _post = post;
    }

    /// <summary>A session came or went, or a device's visibility or size changed. Raised on any thread.</summary>
    public event Action? Changed;

    /// <summary>A signed-in device reported its start ("diag", <see cref="RemoteSession.PhoneReported"/>; the controller
    /// keeps it). Raised on the thread that read the frame.</summary>
    public event Action<RemotePhoneReport>? PhoneReported;

    private void OnPhoneReported(RemotePhoneReport report) => PhoneReported?.Invoke(report);

    /// <summary>A signed-in device showed its screen another way than known (<see cref="RemoteSession.ScreenLearned"/>; the
    /// controller keeps it). Raised on the thread that read the frame.</summary>
    public event Action<RemoteSession>? ScreenLearned;

    private void OnScreenLearned(RemoteSession session) => ScreenLearned?.Invoke(session);

    /// <summary>Connected sessions (closing ones do not count).</summary>
    public int Count => Live().Length;

    /// <summary>Some device shows the dashboard right now (keeps the 2-second update, E14).</summary>
    public bool AnyVisible => Live().Any(s => s.Visible);

    /// <summary>The connected sessions (a copy, without closing ones).</summary>
    public IReadOnlyList<RemoteSession> Sessions => Live();

    /// <summary>What the PC may show about the connected devices; never a key, capability or handle.</summary>
    public IReadOnlyList<RemoteSessionStatus> Status() => [.. Live().Select(s =>
    {
        var device = s.Device;
        return new RemoteSessionStatus(s.SessionId, device.Id, device.Name, device.Form, device.Tier, s.Visible, s.Viewport, device.LayoutId, s.ConnectedAt);
    })];

    /// <summary>The live session whose picture capability is <paramref name="cap"/> (the server's /m/ route). Compared in
    /// constant time against every session; a closing session's capability is dead already.</summary>
    public bool TryFindByCap(string? cap, [NotNullWhen(true)] out RemoteSession? session)
    {
        session = null;
        if (string.IsNullOrEmpty(cap)) return false;
        var wanted = Encoding.UTF8.GetBytes(cap);
        foreach (var candidate in Live())
            if (CryptographicOperations.FixedTimeEquals(wanted, Encoding.UTF8.GetBytes(candidate.ImageCap)) && session == null) session = candidate;
        return session != null;
    }

    /* ---------------- sessions ---------------- */

    /// <summary>A signed-in session joins. Its first update arrives as a full "snapshot" with the host's next update.</summary>
    public void Add(RemoteSession session)
    {
        ArgumentNullException.ThrowIfNull(session);
        lock (_gate)
        {
            if (_sessions.Contains(session)) return;
            _sessions.Add(session);
        }
        session.Changed += OnSessionChanged;
        session.PhoneReported += OnPhoneReported;
        session.ScreenLearned += OnScreenLearned;
        // The Home Assistant entities of its dashboard, worked out on the UI thread (the saved profile lives there); a
        // publish that comes first works them out itself.
        if (_post != null) _post(() => OwnHaEntities(session, _savedProfile()));
        else OwnHaEntities(session, _savedProfile());
        Changed?.Invoke();
        // Ends by itself (full queue, revoked, stopped, socket gone): forget it then, behind the commands already queued.
        session.OnEnded(s =>
        {
            if (_post != null) _post(() => Remove(s));
            else Remove(s);
        });
    }

    /// <summary>Forgets the session (its socket is gone, or it ended): it is closed first (from then on its commands are
    /// refused, see <see cref="RemoteSession.IsClosed"/>), then its leases end. The server calls this on the UI thread, in
    /// the same queue as the commands (Dispatcher), so no queued command of the session runs after the release. False when
    /// it was not here (any more).</summary>
    public bool Remove(RemoteSession session)
    {
        ArgumentNullException.ThrowIfNull(session);
        session.Close(RemoteSession.Normal);
        bool removed;
        lock (_gate) removed = _sessions.Remove(session);
        if (!removed) return false;
        session.Changed -= OnSessionChanged;
        session.PhoneReported -= OnPhoneReported;
        session.ScreenLearned -= OnScreenLearned;
        ReleaseLeases(session.SessionId);
        Changed?.Invoke();
        return true;
    }

    /// <summary>EmberDeck ends (UI thread, before its services are disposed): every session gets <c>bye</c> "stopped" and
    /// the close 4503 (unless it is closing already – the first close counts), and is forgotten with its leases now, so a
    /// removal that arrives later finds nothing to release. So also on the ways out that skip the server's own stop
    /// (Windows signing out, the uninstaller, no interface) a device learns that EmberDeck stopped.</summary>
    public void RemoveAll()
    {
        RemoteSession[] all;
        lock (_gate) all = [.. _sessions];
        foreach (var session in all)
        {
            session.End(Bye("stopped"), RemoteCloseCodes.Shutdown);
            Remove(session);
        }
    }

    /// <summary>Ends every lease of the session (demand topics, audio spectrum, ping, Home Assistant interest) at once; the
    /// leases of the panel and of other devices stay. A service that is already gone (EmberDeck ending) holds nothing.</summary>
    internal void ReleaseLeases(string sessionId)
    {
        var holder = Holders.Remote(sessionId);
        Release(() => _demand.Release(holder));
        Release(() => _spectrum.Release(holder));
        Release(() => _network.Release(holder));
        Release(() => _haInterest.Release(holder));
    }

    private static void Release(Action release)
    {
        try { release(); }
        catch (ObjectDisposedException) { /* the service ended with EmberDeck: no lease left to end */ }
    }

    private void OnSessionChanged() => Changed?.Invoke();

    /// <summary>The sessions that are not closing (a copy).</summary>
    private RemoteSession[] Live()
    {
        lock (_gate) return [.. _sessions.Where(s => !s.IsClosed)];
    }

    private IEnumerable<RemoteSession> OfDevice(string deviceId) => Live().Where(s => s.Device.Id == deviceId);

    /* ---------------- what goes out (UI thread) ---------------- */

    /// <summary>The host's full state after an update: each device gets its projection ("snapshot" first, then "delta"
    /// with the changed keys), and with the right to it the EmberDeck update it may confirm (<see cref="RemoteUpdateOffer"/>; no
    /// push carries that, the next update is seconds away). The host's publisher has already merged pushes newer than the update
    /// into it.</summary>
    public void PublishState(JsonObject state)
    {
        ArgumentNullException.ThrowIfNull(state);
        var profile = _savedProfile();
        var update = RemoteUpdateOffer.Of(state, profile);
        foreach (var session in Live())
            Deliver(session, () =>
            {
                if (session.HaEntities == null) OwnHaEntities(session, profile);
                session.Publisher.Publish(RemoteUpdateOffer.AddTo(session.ProjectState(state), update, session), session.Publisher.Generation, []);
            });
    }

    /// <summary>The host sends the Home Assistant controls every display watches; a device gets those its own dashboard
    /// shows (and the calendars), as in its "init": RemoteDashboard.HaShown of its layout (built widgets' values too), kept
    /// on the session for its projection. UI thread.</summary>
    private static void OwnHaEntities(RemoteSession session, JsonNode? profile) =>
        session.SetHaEntities(RemoteDashboard.HaShown(profile, session.LayoutId));

    /// <summary>Keys the host pushed between two updates: each device gets what it may see of them ("patch"), nothing when
    /// that is nothing or unchanged, and nothing before its first snapshot (the host's next update carries the pushed
    /// value anyway).</summary>
    public void PublishPatch(JsonObject patch)
    {
        ArgumentNullException.ThrowIfNull(patch);
        foreach (var session in Live())
            Deliver(session, () =>
            {
                if (!session.Publisher.FullSent) return;
                var projected = session.ProjectPatch(patch);
                if (projected.Count > 0) session.Publisher.Patch(projected);
            });
    }

    /// <summary>Another host event: only <see cref="ForwardedEvents"/> go out, and the visualizer bands only to a device
    /// that asked for them (its spectrum lease, renewed while shown). Every other event stays on the PC.</summary>
    public void PublishEvent(string name, object? data)
    {
        if (!ForwardedEvents.Contains(name)) return;
        foreach (var session in Live())
            if (_spectrum.Leased(Holders.Remote(session.SessionId))) Deliver(session, () => session.SendEvent(name, data));
    }

    /// <summary>The profile was saved on the PC: each device gets it projected, with its own layout ("profile"), unless
    /// nothing it sees changed. A device never writes the profile.</summary>
    public void PublishProfile(JsonNode? profile)
    {
        if (profile is not JsonObject) return;
        foreach (var session in Live())
            Deliver(session, () =>
            {
                // The dashboard may show other entities now; the next update carries their controls.
                OwnHaEntities(session, profile);
                session.PushProfile(profile);
            });
    }

    /// <summary>The PC changed the device layout or design. Its sessions receive the new profile immediately. The number of sessions reached.</summary>
    public int Reassign(string deviceId, string? layoutId, string? interfaceDesign)
    {
        var profile = _savedProfile();
        var reached = 0;
        foreach (var session in OfDevice(deviceId))
        {
            session.Assign(layoutId, interfaceDesign);
            reached++;
            OwnHaEntities(session, profile);
            if (profile is JsonObject) Deliver(session, () => session.PushProfile(profile));
        }
        return reached;
    }

    /// <summary>One device must never break the host's update or another device: a failure closes only that session.</summary>
    private static void Deliver(RemoteSession session, Action send)
    {
        if (session.IsClosed) return;
        try { send(); }
        catch (Exception ex)
        {
            Log.Info("remote-hub", "deliver: " + ex.GetType().Name);
            session.Close(RemoteSession.Failed);
        }
    }

    /* ---------------- control ---------------- */

    /// <summary>The device shows its name large for a few seconds ("Identifizieren"). False when it is not connected.</summary>
    public bool Identify(string deviceId)
    {
        var any = false;
        foreach (var session in OfDevice(deviceId))
        {
            session.SendControl(new JsonObject { ["t"] = "identify", ["name"] = session.Device.Name });
            any = true;
        }
        return any;
    }

    /// <summary>The device was removed on the PC: its sessions get <c>bye</c> "revoked" and are closed with 4403 within
    /// a second, whatever they still had queued (a device that does not read is closed after
    /// <see cref="RemoteSession.CloseGrace"/>). The number of sessions closed.</summary>
    public int Revoke(string deviceId)
    {
        var sessions = OfDevice(deviceId).ToList();
        foreach (var session in sessions) session.End(Bye("revoked"), RemoteCloseCodes.Revoked);
        return sessions.Count;
    }

    /// <summary>A listener of the server stops (EmberDeck ends, an update, the network became public, the user switched it
    /// off): every session of it (<paramref name="only"/>; null: every session) gets <c>bye</c> with
    /// <paramref name="reason"/> ("update" or "stopped") before the close with 4503, whatever it still had queued; the
    /// others stay. Completes when those are closed, at the latest shortly after <see cref="RemoteSession.CloseGrace"/>.</summary>
    public async Task StopAll(string reason, Func<RemoteSession, bool>? only = null)
    {
        if (!StopReasons.Contains(reason)) throw new ArgumentException("Unknown stop reason.", nameof(reason));
        var sessions = only == null ? Live() : [.. Live().Where(only)];
        foreach (var session in sessions) session.End(Bye(reason), RemoteCloseCodes.Shutdown);
        try { await Task.WhenAll(sessions.Select(s => s.Closed)).WaitAsync(RemoteSession.CloseGrace + TimeSpan.FromSeconds(1)).ConfigureAwait(false); }
        catch (TimeoutException) { Log.Info("remote-hub", "stop: a socket did not close in time"); }
    }

    private static JsonObject Bye(string reason) => new() { ["t"] = "bye", ["reason"] = reason };
}
