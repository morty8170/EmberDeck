using System.Collections.Frozen;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The connected phones and tablets and what goes out to them. The host hands over its state stream (every update and
/// push of its own <see cref="StatePublisher"/>), saved profiles and its other events; each session gets them projected
/// for its data areas, handles and picture capability through its own publisher, so a device sees a snapshot, deltas and
/// patches like the panel, but only what it may see. Of the host's other events only <see cref="ForwardedEvents"/> reach
/// a device: "hotkey", "flush", "monitors", "requests", "notifications", "discordText" and the like stay on the PC. The
/// device-only event "profile" goes from here straight to the sessions, never through the host's Emit. A session that ends
/// (closed, revoked, stopped, its socket gone) gives back its leases at once, and only its own.
/// Publishing (<see cref="PublishState"/>, <see cref="PublishPatch"/>, <see cref="PublishEvent"/>,
/// <see cref="PublishProfile"/>, <see cref="Reassign"/>) runs on the host's UI thread, like its publisher; adding,
/// removing, closing and the queries are thread-safe. No WPF.
/// </summary>
public sealed class RemoteHub
{
    /// <summary>Host events besides the state stream that may reach a device (commands.ts Events): only the visualizer
    /// bands, and only to a device that holds the spectrum lease. Everything else stays on the PC.</summary>
    internal static readonly FrozenSet<string> ForwardedEvents = new[] { "spectrum" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Reasons of <see cref="StopAll"/> (bye frame of protocol v1; "revoked" belongs to <see cref="Revoke"/>).</summary>
    public static readonly FrozenSet<string> StopReasons = new[] { "update", "stopped" }.ToFrozenSet(StringComparer.Ordinal);

    private readonly object _gate = new();
    private readonly List<RemoteSession> _sessions = [];
    private readonly DemandService _demand;
    private readonly AudioSpectrum _spectrum;
    private readonly NetworkService _network;
    private readonly HaInterest _haInterest;
    private readonly Func<JsonNode?> _savedProfile;

    /// <param name="savedProfile">The saved profile (for a new layout assignment).</param>
    public RemoteHub(DemandService demand, AudioSpectrum spectrum, NetworkService network, HaInterest haInterest, Func<JsonNode?> savedProfile)
    {
        _demand = demand ?? throw new ArgumentNullException(nameof(demand));
        _spectrum = spectrum ?? throw new ArgumentNullException(nameof(spectrum));
        _network = network ?? throw new ArgumentNullException(nameof(network));
        _haInterest = haInterest ?? throw new ArgumentNullException(nameof(haInterest));
        _savedProfile = savedProfile ?? throw new ArgumentNullException(nameof(savedProfile));
    }

    /// <summary>A session came or went, or a device's visibility or size changed. Raised on any thread.</summary>
    public event Action? Changed;

    /// <summary>Connected sessions.</summary>
    public int Count { get { lock (_gate) return _sessions.Count; } }

    /// <summary>Some device shows the dashboard right now (keeps the 2-second update, E14).</summary>
    public bool AnyVisible => Live().Any(s => s.Visible && !s.IsClosed);

    /// <summary>The connected sessions (a copy).</summary>
    public IReadOnlyList<RemoteSession> Sessions => Live();

    /// <summary>What the PC may show about the connected devices; never a key, capability or handle.</summary>
    public IReadOnlyList<RemoteSessionStatus> Status() => [.. Live().Select(s =>
    {
        var device = s.Device;
        return new RemoteSessionStatus(s.SessionId, device.Id, device.Name, device.Form, device.Tier, s.Visible, s.Viewport, device.LayoutId, s.ConnectedAt);
    })];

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
        Changed?.Invoke();
        // Ends by itself (full queue, revoked, stopped): forget it then. At once when it has ended already.
        session.OnEnded(s => Remove(s));
    }

    /// <summary>Forgets the session (its socket is gone, or it ended): its leases end at once and it is closed if it is
    /// not already. False when it was not here (any more).</summary>
    public bool Remove(RemoteSession session)
    {
        ArgumentNullException.ThrowIfNull(session);
        bool removed;
        lock (_gate) removed = _sessions.Remove(session);
        if (removed)
        {
            session.Changed -= OnSessionChanged;
            ReleaseLeases(session.SessionId);
        }
        session.Close(RemoteSession.Normal);
        if (removed) Changed?.Invoke();
        return removed;
    }

    /// <summary>Ends every lease of the session (demand topics, audio spectrum, ping, Home Assistant interest) at once; the
    /// leases of the panel and of other devices stay.</summary>
    internal void ReleaseLeases(string sessionId)
    {
        var holder = Holders.Remote(sessionId);
        _demand.Release(holder);
        _spectrum.Release(holder);
        _network.Release(holder);
        _haInterest.Release(holder);
    }

    private void OnSessionChanged() => Changed?.Invoke();

    private RemoteSession[] Live() { lock (_gate) return [.. _sessions]; }

    private IEnumerable<RemoteSession> OfDevice(string deviceId) => Live().Where(s => s.Device.Id == deviceId && !s.IsClosed);

    /* ---------------- what goes out (UI thread) ---------------- */

    /// <summary>The host's full state after an update: each device gets its projection ("snapshot" first, then "delta"
    /// with the changed keys). The host's publisher has already merged pushes newer than the update into it.</summary>
    public void PublishState(JsonObject state)
    {
        ArgumentNullException.ThrowIfNull(state);
        foreach (var session in Live())
            Deliver(session, () => session.Publisher.Publish(session.ProjectState(state), session.Publisher.Generation, []));
    }

    /// <summary>Keys the host pushed between two updates: each device gets what it may see of them ("patch"), nothing when
    /// that is nothing or unchanged.</summary>
    public void PublishPatch(JsonObject patch)
    {
        ArgumentNullException.ThrowIfNull(patch);
        foreach (var session in Live())
            Deliver(session, () =>
            {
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
        foreach (var session in Live()) Deliver(session, () => session.PushProfile(profile));
    }

    /// <summary>The PC assigned another device layout (or none) to a device: its sessions switch and get the profile with
    /// that layout at once. The number of sessions reached.</summary>
    public int Reassign(string deviceId, string? layoutId)
    {
        var profile = _savedProfile();
        var reached = 0;
        foreach (var session in OfDevice(deviceId))
        {
            session.Assign(layoutId);
            reached++;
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
    /// a second (a device that does not read is closed after <see cref="RemoteSession.CloseGrace"/>). The number of
    /// sessions closed.</summary>
    public int Revoke(string deviceId)
    {
        var sessions = OfDevice(deviceId).ToList();
        foreach (var session in sessions) End(session, "revoked", RemoteCloseCodes.Revoked);
        return sessions.Count;
    }

    /// <summary>The server stops (EmberDeck ends, an update, the network became public, the user switched it off): every
    /// session gets <c>bye</c> with <paramref name="reason"/> ("update" or "stopped") before the close with 4503. Completes
    /// when all are closed, at the latest shortly after <see cref="RemoteSession.CloseGrace"/>.</summary>
    public async Task StopAll(string reason)
    {
        if (!StopReasons.Contains(reason)) throw new ArgumentException("Unknown stop reason.", nameof(reason));
        var sessions = Live();
        foreach (var session in sessions) End(session, reason, RemoteCloseCodes.Shutdown);
        try { await Task.WhenAll(sessions.Select(s => s.Closed)).WaitAsync(RemoteSession.CloseGrace + TimeSpan.FromSeconds(1)).ConfigureAwait(false); }
        catch (TimeoutException) { Log.Info("remote-hub", "stop: a socket did not close in time"); }
    }

    private static void End(RemoteSession session, string reason, int code)
    {
        session.SendControl(new JsonObject { ["t"] = "bye", ["reason"] = reason });
        session.Close(code);
    }
}
