namespace EmberDeck.Services.Remote;

/// <summary>What the PC shows about a connected phone or tablet (settings, "Handy &amp; Tablet", tray). Never the device
/// key, the picture capability or the handles.</summary>
public sealed record RemoteSessionStatus(
    string SessionId,
    string DeviceId,
    string Name,
    string Form,
    RemoteTier Tier,
    bool Visible,
    Viewport? Viewport,
    string? LayoutId,
    DateTimeOffset ConnectedAt);

/// <summary>
/// One signed-in phone or tablet (protocol v1): what it may see and do (<see cref="IRemoteCaller"/>), its own state stream
/// (<see cref="Publisher"/>, fed with the projection for its data areas and handles, so two devices never share a
/// handle or a picture address), its picture capability and its outgoing frames. Frames go out in order through a queue
/// of at most <see cref="QueueLimit"/>; a device that does not take them (asleep, a link the socket has not noticed as
/// dead yet) is closed with <see cref="TooSlow"/> instead of holding up the host or the other devices. The socket stays
/// with the server, which passes how to send a text frame and how to close. Thread-safe, except <see cref="Publisher"/>
/// and the profile push, which the host uses on its UI thread only (like its own publisher). No WPF.
/// </summary>
public sealed class RemoteSession : IRemoteCaller
{
    /// <summary>Frames waiting at most; one more closes the session with <see cref="TooSlow"/>.</summary>
    public const int QueueLimit = 256;
    /// <summary>Close code of a full queue: the device does not take its frames (standard code "policy violation"); the
    /// device connects again and starts with a full update.</summary>
    public const int TooSlow = 1008;
    /// <summary>Close code of a normal end (the server dropped the session).</summary>
    public const int Normal = 1000;
    /// <summary>Close code after a failed send (standard code "internal error").</summary>
    public const int Failed = 1011;
    /// <summary>A close waits this long for frames still queued (a bye); then it closes anyway.</summary>
    public static readonly TimeSpan CloseGrace = TimeSpan.FromMilliseconds(500);
    /// <summary>The socket's close gets this long (a peer that never answers the handshake, a full TCP buffer); then the
    /// session ends anyway (leases, capability and hub entry go), so a close never takes more than about a second.</summary>
    public static readonly TimeSpan SocketCloseWait = TimeSpan.FromMilliseconds(400);

    private readonly Func<string, CancellationToken, Task> _send;
    private readonly Func<int, Task> _close;
    private readonly object _gate = new();
    private readonly Queue<string> _queue = new();
    private readonly SemaphoreSlim _signal = new(0);
    // Never disposed: a close may still arm its grace timer while the pump ends.
    private readonly CancellationTokenSource _cancel;
    private readonly TimeProvider _time;
    private readonly TaskCompletionSource<int> _closed = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int? _closeCode;
    private bool _ended;
    private Action<RemoteSession>? _onEnded;
    private volatile RemoteDevice _device;
    private volatile Viewport? _viewport;
    private volatile bool _visible;
    // UI thread only: the profile this device has, as sent (so an unchanged projection is not sent again).
    private string? _profileSent;

    /// <param name="id">The session id (lease holder <c>Holders.Remote(id)</c>).</param>
    /// <param name="device">The signed-in device as the store had it.</param>
    /// <param name="send">Sends one text frame on the socket; the token is cancelled when the session must close now.</param>
    /// <param name="close">Closes the socket with the code; called once, after the last frame.</param>
    /// <param name="viewport">The size the device reported in hello.</param>
    /// <param name="secure">Loopback (USB mode) or, later, TLS.</param>
    /// <param name="time">The timers of <see cref="CloseGrace"/> and <see cref="SocketCloseWait"/> (tests bring their own).</param>
    public RemoteSession(string id, RemoteDevice device, Func<string, CancellationToken, Task> send, Func<int, Task> close, Viewport? viewport = null, bool secure = false, TimeProvider? time = null)
    {
        ArgumentException.ThrowIfNullOrEmpty(id);
        ArgumentNullException.ThrowIfNull(device);
        ArgumentNullException.ThrowIfNull(send);
        ArgumentNullException.ThrowIfNull(close);
        _time = time ?? TimeProvider.System;
        _cancel = new CancellationTokenSource(Timeout.InfiniteTimeSpan, _time);
        SessionId = id;
        _device = device;
        _send = send;
        _close = close;
        _viewport = Viewport.Known(viewport, device.LastViewport);
        Secure = secure;
        ImageCap = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        Publisher = new StatePublisher(SendEvent);
        _ = Task.Run(PumpAsync);
    }

    public string SessionId { get; }
    public RemoteDevice Device => _device;
    public RemoteTier Tier => _device.Tier;
    public RemoteScopes Scopes => _device.Scopes;
    /// <summary>The device layout assigned to the device (profile.deviceLayouts), null when none.</summary>
    public string? LayoutId => _device.LayoutId;
    public RemoteHandles Handles { get; } = new();
    public bool Secure { get; }
    /// <summary>The listener the session came through (<see cref="RemoteListeners"/>: "loopback", "lan" or the remote
    /// access's "vpn"), for the phone's start reports and for ending what the device started once that way is switched off
    /// (RemoteController.StaysOn); by default from <see cref="Secure"/>.</summary>
    public string Listener
    {
        get => _listener ?? (Secure ? RemoteListeners.Loopback : RemoteListeners.Lan);
        init => _listener = RemoteListeners.All.Contains(value) ? value : null;
    }
    private readonly string? _listener;
    /// <summary>Signs a frame of the host with this session's key (RemoteAuth.Sign), for the remote access's "vpn" frame;
    /// null: frames of this session cannot be signed (tests), so none goes out.</summary>
    public Func<string[], string?>? Sign { get; init; }
    /// <summary>The session signed in with the device's VPN key (a page handed over to the VPN address,
    /// RemoteHandover): its own handover then works with that key.</summary>
    public bool VpnKey { get; init; }
    /// <summary>Its socket came from this server's page at home over the VPN listener (<c>fromHome</c>): commands work there,
    /// /api/* does not, so no file is sent on this way (RemoteUploads, answer "road").</summary>
    public bool FromHome { get; init; }
    /// <summary>The page is in front on the device (last vis frame).</summary>
    public bool Visible => _visible;
    /// <summary>The device's CSS viewport (hello, then vis frames).</summary>
    public Viewport? Viewport => _viewport;
    public DateTimeOffset ConnectedAt { get; } = DateTimeOffset.UtcNow;
    /// <summary>This session's own state stream: "snapshot", then "delta", and "patch" in between (UI thread only).</summary>
    public StatePublisher Publisher { get; }
    /// <summary>Random picture capability (128 bits, base64url) for /m/&lt;cap&gt;/&lt;art&gt;/&lt;key&gt;; dies with the
    /// session. Sent once in the ready frame.</summary>
    public string ImageCap { get; }
    /// <summary>The picture path of this session's projection.</summary>
    public string ImageBase => "/m/" + ImageCap;
    /// <summary>Completes with the close code once the socket was closed.</summary>
    public Task<int> Closed => _closed.Task;
    /// <summary>A close was asked for or has happened: nothing more goes out, and the server and the command table refuse
    /// every further command of this session (a command must not take a lease after the session gave its leases back).</summary>
    public bool IsClosed { get { lock (_gate) return _closeCode != null; } }
    /// <inheritdoc/>
    public bool Gone => IsClosed;
    /// <summary>Visibility or size changed (raised on the thread that read the vis frame).</summary>
    public event Action? Changed;

    /* ---------------- projection ---------------- */

    private static readonly IReadOnlySet<string> NoEntities = new HashSet<string>();
    private volatile IReadOnlySet<string>? _haEntities;

    /// <summary>The Home Assistant entities on this device's dashboard (RemoteDashboard.HaEntities of its layout, worked out
    /// by the hub on the UI thread: when the session joins, when the PC saves the profile, when the layout changes).
    /// "haControls" keeps only these and the calendars; none until the hub worked them out.</summary>
    public IReadOnlySet<string>? HaEntities => _haEntities;

    internal void SetHaEntities(IReadOnlySet<string> entities) => _haEntities = entities ?? throw new ArgumentNullException(nameof(entities));

    /// <summary>The host's state as this device may see it.</summary>
    public JsonObject ProjectState(JsonObject state) => RemoteProjection.Snapshot(state, Scopes, Handles, ImageBase, _haEntities ?? NoEntities);

    /// <summary>A push as this device may see it (empty: send nothing).</summary>
    public JsonObject ProjectPatch(JsonObject patch) => RemoteProjection.Patch(patch, Scopes, Handles, ImageBase, _haEntities ?? NoEntities);

    /// <summary>The saved profile as this device may see it, with only its own device layout.</summary>
    public JsonObject ProjectProfile(JsonNode profile)
    {
        var device = Device;
        return RemoteProjection.Profile(profile, device.Scopes, Handles, ImageBase, device.LayoutId, device.InterfaceDesign);
    }

    /// <summary>Sends "profile" (the projected profile and the id of the layout in it) unless the device has exactly that
    /// already. UI thread only. True when it went out.</summary>
    internal bool PushProfile(JsonNode profile)
    {
        var projected = ProjectProfile(profile);
        var layout = (projected["deviceLayouts"] as JsonArray)?.FirstOrDefault()?["id"] is JsonValue id && id.TryGetValue<string>(out var text) ? text : null;
        var data = new JsonObject { ["profile"] = projected, ["layout"] = layout };
        var json = data.ToJsonString();
        if (json == _profileSent) return false;
        _profileSent = json;
        SendEvent("profile", data);
        return true;
    }

    /// <summary>The PC assigned a different layout or design.</summary>
    internal void Assign(string? layoutId, string? interfaceDesign)
    {
        lock (_gate) _device = _device with { LayoutId = layoutId, InterfaceDesign = interfaceDesign };
    }

    /* ---------------- frames ---------------- */

    /// <summary>An event <c>{"event","data"}</c>, serialised now (the data may change after this call).</summary>
    public void SendEvent(string name, object? data) => Enqueue(JsonSerializer.Serialize(new { @event = name, data }, JsonOptions.Default));

    /// <summary>The answer to a command <c>{"id","result","error"}</c>.</summary>
    public void Respond(string? id, object? result, string? error) => Enqueue(JsonSerializer.Serialize(new { id, result, error }, JsonOptions.Default));

    /// <summary>A control frame <c>{"t":…}</c> (ready, identify, bye, pong).</summary>
    public void SendControl(JsonObject frame) => Enqueue(frame.ToJsonString());

    /// <summary>Control frames from the device this session answers itself: "vis" (visibility, size and screen), "ping" (answered
    /// with "pong") and "diag" (the phone's start report, <see cref="PhoneReported"/>). False for every other frame
    /// (commands go to the command table).</summary>
    public bool HandleControl(JsonObject frame)
    {
        ArgumentNullException.ThrowIfNull(frame);
        switch (Text(frame["t"]))
        {
            case "vis": ApplyVisibility(frame); return true;
            case "ping": SendControl(new JsonObject { ["t"] = "pong" }); return true;
            case RemotePhoneReport.FrameType: ApplyReport(frame); return true;
            default: return false;
        }
    }

    /* ---------------- phone reports ---------------- */

    /// <summary>"diag" frames a session passes on at most (a failed start kept on the phone plus its steps); later ones
    /// are ignored, so a device (or whoever took over its session id, T29) cannot flood the PC's list or log.</summary>
    public const int MaxPhoneReports = 8;
    private int _reports;
    private bool _reportsCapped;

    /// <summary>This signed-in device reported its start (RemotePhoneReport.TryRead: only fixed codes and stages, always
    /// this session's device). Raised on the thread that read the frame, at most <see cref="MaxPhoneReports"/> times.</summary>
    public event Action<RemotePhoneReport>? PhoneReported;

    /// <summary>The clock of the reports (tests).</summary>
    internal Func<DateTimeOffset> Now { get; set; } = () => DateTimeOffset.UtcNow;

    private void ApplyReport(JsonObject frame)
    {
        var report = RemotePhoneReport.TryRead(frame, _device.Id, Listener, Now());
        if (report == null) return;
        lock (_gate)
        {
            if (_closeCode != null) return;
            if (_reports >= MaxPhoneReports)
            {
                // Logged once per session (fixed words only, no device, no code).
                if (_reportsCapped) return;
                _reportsCapped = true;
                report = null;
            }
            else _reports++;
        }
        if (report == null) { Log.Info("remote-session", "diag: limit reached, further reports ignored"); return; }
        try { PhoneReported?.Invoke(report); }
        catch (Exception ex) { Log.Info("remote-session", "diag: " + ex.GetType().Name); }
    }

    /// <summary>Screens a session passes on at most to be kept (<see cref="ScreenLearned"/>): turning the device, opening a
    /// foldable phone. Later ones still show in the preview, but are not written.</summary>
    public const int MaxScreens = 16;
    private int _screens;

    /// <summary>The device showed its screen another way than known (<see cref="Viewport"/>.Screen): the PC keeps it with the
    /// pairing. Raised on the thread that read the frame, at most <see cref="MaxScreens"/> times.</summary>
    public event Action<RemoteSession>? ScreenLearned;

    private void ApplyVisibility(JsonObject frame)
    {
        if (frame["visible"] is not JsonValue value || !value.TryGetValue<bool>(out var visible)) return;
        bool changed, learned;
        lock (_gate)
        {
            var viewport = _viewport;
            if (Viewport.Side(frame["w"]) is { } w && Viewport.Side(frame["h"]) is { } h)
                viewport = Viewport.Known(new Viewport(w, h, viewport?.Dpr ?? 1) { Screen = DeviceScreen.Read(frame["screen"], w, h) }, viewport);
            changed = visible != _visible || viewport != _viewport;
            learned = viewport?.Screen != _viewport?.Screen && _screens < MaxScreens;
            if (learned) _screens++;
            _visible = visible;
            _viewport = viewport;
        }
        if (learned) ScreenLearned?.Invoke(this);
        if (changed) Changed?.Invoke();
    }

    private static string? Text(JsonNode? node) => node is JsonValue v && v.TryGetValue<string>(out var text) ? text : null;

    private void Enqueue(string frame)
    {
        bool full;
        lock (_gate)
        {
            if (_closeCode != null) return;
            full = _queue.Count >= QueueLimit;
            if (!full) _queue.Enqueue(frame);
        }
        if (full) Abort(TooSlow);
        else _signal.Release();
    }

    /* ---------------- closing ---------------- */

    /// <summary>Closes the session: frames already queued (a bye) still go out, for at most <see cref="CloseGrace"/>; then
    /// the socket is closed with <paramref name="code"/>. Later frames are dropped. Only the first close counts.</summary>
    public void Close(int code)
    {
        lock (_gate)
        {
            if (_closeCode != null) return;
            _closeCode = code;
            _cancel.CancelAfter(CloseGrace);
        }
        _signal.Release();
    }

    /// <summary>Ends the session with a last word (<c>bye</c>) in one step: frames still waiting are dropped, the bye goes
    /// out next (whatever the queue held, so a backlog never turns a revoke or stop into <see cref="TooSlow"/>), nothing
    /// can slip in after it, and the socket is closed with <paramref name="code"/> after it went out or after
    /// <see cref="CloseGrace"/>. Thread-safe; only the first close counts.</summary>
    public void End(JsonObject bye, int code)
    {
        ArgumentNullException.ThrowIfNull(bye);
        var frame = bye.ToJsonString();
        lock (_gate)
        {
            if (_closeCode != null) return;
            _queue.Clear();
            _queue.Enqueue(frame);
            _closeCode = code;
            _cancel.CancelAfter(CloseGrace);
        }
        _signal.Release();
    }

    /// <summary>Closes at once: the queue is dropped and a send in progress is cancelled.</summary>
    private void Abort(int code)
    {
        lock (_gate)
        {
            if (_closeCode != null) return;
            _closeCode = code;
            _queue.Clear();
        }
        _signal.Release();
        // Not on the caller's thread (the host's UI thread): cancelling may run the send's continuation inline.
        _ = Task.Run(() => _cancel.Cancel());
    }

    /// <summary>Called once the session has ended (after the socket was closed, before <see cref="Closed"/> completes);
    /// at once when it has ended already.</summary>
    internal void OnEnded(Action<RemoteSession> callback)
    {
        lock (_gate)
        {
            if (!_ended) { _onEnded += callback; return; }
        }
        callback(this);
    }

    private async Task PumpAsync()
    {
        try
        {
            while (true)
            {
                // Closing and nothing left to send (the bye went out): close now, not only when the grace runs out.
                lock (_gate) { if (_closeCode != null && _queue.Count == 0) break; }
                await _signal.WaitAsync(_cancel.Token).ConfigureAwait(false);
                string frame;
                lock (_gate)
                {
                    if (_queue.Count == 0)
                    {
                        if (_closeCode != null) break;
                        continue;
                    }
                    frame = _queue.Dequeue();
                }
                await _send(frame, _cancel.Token).ConfigureAwait(false);
            }
        }
        catch (OperationCanceledException) { /* closed at once (full queue) or the grace of a close ran out */ }
        // Whatever the socket throws, the session must still end; only the type is logged (no address, no frame).
        catch (Exception ex) { Log.Info("remote-session", "send: " + ex.GetType().Name); }

        int code;
        lock (_gate)
        {
            _closeCode ??= Failed;
            code = _closeCode.Value;
            _queue.Clear();
        }
        // The close gets no token (the server's delegate): it is waited for a short time only, so the session always ends.
        try { await _close(code).WaitAsync(SocketCloseWait, _time).ConfigureAwait(false); }
        catch (TimeoutException) { Log.Info("remote-session", "close: no answer in time"); }
        catch (Exception ex) { Log.Info("remote-session", "close: " + ex.GetType().Name); }

        Action<RemoteSession>? ended;
        lock (_gate)
        {
            _ended = true;
            ended = _onEnded;
            _onEnded = null;
        }
        try { ended?.Invoke(this); }
        catch (Exception ex) { Log.Info("remote-session", "ended: " + ex.GetType().Name); }
        _closed.TrySetResult(code);
    }
}
