using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;

namespace EmberDeck.Services;

/// <summary>The subscriptions to Windows; the tests have their own.</summary>
internal interface IAudioWatch : IDisposable
{
    /// <summary>Every part is subscribed: changes arrive as notifications.</summary>
    bool Complete { get; }
    /// <summary>Subscribes everything (again).</summary>
    void Renew();
}

/// <summary>
/// Listens to Windows for audio changes instead of asking every 2 seconds: devices (added, removed, enabled, new
/// default), endpoint volume and mute, and the app sessions of every active output (new session, volume, mute,
/// playing or not, ended). It only reports that something changed; <see cref="AudioService"/> reads the state then.
/// The sessions it keeps open are also what <see cref="AudioListening"/> takes its levels from, together with the
/// sessions of the microphones: of those only the state is read (is it in use), never a level or a sound, and no stream
/// is opened. Session notifications need a multithreaded apartment, so everything here runs on thread-pool threads. When any
/// part cannot be subscribed, <see cref="Complete"/> is false: the poll keeps reading every time as before, no levels are
/// read, and <see cref="AudioService"/> tries again every 30 s.
/// </summary>
internal sealed class AudioWatcher : IAudioWatch
{
    private readonly Action<bool> _changed;
    private readonly Lock _gate = new();
    private MMDeviceEnumerator? _enumerator;
    private MMDeviceNotificationClient? _client;
    private readonly List<MMDevice> _devices = [];
    private readonly List<Kept> _sessions = [];
    private readonly AudioListening _listening;
    private readonly Func<int, bool, string?> _program;
    private bool _disposed;

    /// <param name="changed">Called on a Windows audio thread with <c>true</c> when devices or sessions came or went
    /// (the subscriptions have to be renewed) and <c>false</c> for volume, mute or playing changes. Must not block.</param>
    /// <param name="listening">Takes the sessions after every renewal.</param>
    /// <param name="program">The key of a session's program by process number and "system sounds" (AudioService.KeyOf); null
    /// when nobody listens to it.</param>
    public AudioWatcher(Action<bool> changed, AudioListening listening, Func<int, bool, string?> program) { _changed = changed; _listening = listening; _program = program; }

    /// <summary>Every part is subscribed: changes arrive as notifications.</summary>
    public bool Complete { get; private set; }

    /// <summary>Subscribes everything (again). Runs on the calling thread, which must be a thread-pool (MTA) thread and
    /// never a notification callback.</summary>
    public void Renew()
    {
        lock (_gate)
        {
            if (_disposed) return;
            // First no reading touches the sessions any more, then they go.
            _listening.Release();
            ReleaseLocked(keepClient: true);
            try
            {
                if (_enumerator == null)
                {
                    _enumerator = new MMDeviceEnumerator();
                    _client = _enumerator.CreateNotificationClient(useSynchronizationContext: false);
                    _client.DeviceAdded += (_, _) => _changed(true);
                    _client.DeviceRemoved += (_, _) => _changed(true);
                    _client.DeviceStateChanged += (_, _) => _changed(true);
                    _client.DefaultDeviceChanged += (_, _) => _changed(true);
                }
                foreach (var flow in new[] { DataFlow.Render, DataFlow.Capture })
                    foreach (var device in _enumerator.EnumerateAudioEndPoints(flow, DeviceState.Active))
                    {
                        _devices.Add(device);
                        device.AudioEndpointVolume.OnVolumeNotification += _ => _changed(false);
                        if (flow == DataFlow.Render) KeepSessions(device, microphone: false);
                        // Without them only the sign of a call is missing, not the whole watch.
                        else try { KeepSessions(device, microphone: true); } catch (Exception ex) when (AudioService.SessionGone(ex)) { Log.Swallow("audio-watch-microphone", ex); }
                    }
                Complete = true;
                _listening.Keep([.. _sessions.Where(s => s.Program.Length > 0)]);
            }
            catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or InvalidOperationException or ArgumentException or UnauthorizedAccessException)
            {
                // Half a subscription would leave parts silent: drop it, the poll reads every time instead.
                ReleaseLocked(keepClient: true);
                _listening.Lost();
                Log.Error("audio-watch", ex);
            }
        }
    }

    private void KeepSessions(MMDevice device, bool microphone)
    {
        var manager = device.AudioSessionManager;
        manager.OnSessionCreated += (_, _) => _changed(true);
        var list = manager.Sessions;
        for (var i = 0; i < list.Count; i++)
        {
            var kept = new Kept(list[i], device.ID, microphone, _changed, _listening.RunningChanged);
            _sessions.Add(kept);
            kept.Start(_program);
        }
    }

    private void ReleaseLocked(bool keepClient)
    {
        Complete = false;
        foreach (var session in _sessions) Quietly(session.Dispose);
        _sessions.Clear();
        foreach (var device in _devices) Quietly(device.Dispose);
        _devices.Clear();
        if (keepClient) return;
        if (_client != null) Quietly(_client.Dispose);
        if (_enumerator != null) Quietly(_enumerator.Dispose);
        _client = null; _enumerator = null;
    }

    private static void Quietly(Action release)
    {
        try { release(); }
        catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or InvalidOperationException or ObjectDisposedException) { /* a device or session that vanished cannot be released again */ }
    }

    public void Dispose() { lock (_gate) { _disposed = true; _listening.Release(); ReleaseLocked(keepClient: false); } }

    /// <summary>One session kept open, with its notifications: volume, mute and playing state are changes, an ended session
    /// also renews the subscriptions. Of a microphone's session only "in use or not" counts.</summary>
    private sealed class Kept(AudioSessionControl session, string output, bool microphone, Action<bool> changed, Action runningChanged) : IListenSession, IAudioSessionEventsHandler, IDisposable
    {
        private volatile bool _running;
        private AudioMeterInformation? _meter;
        public string Id { get; private set; } = "";
        public string Program { get; private set; } = "";
        public string Output => output;
        public bool Microphone => microphone;
        public bool Running => _running;

        public void Start(Func<int, bool, string?> program)
        {
            // Subscribed first: a change after this read arrives as a notification.
            session.RegisterEventClient(this);
            try
            {
                Id = session.GetSessionInstanceIdentifier;
                var pid = (int)session.GetProcessID;
                Program = program(pid, pid == 0 || session.IsSystemSoundsSession) ?? "";
                _running = session.State == AudioSessionState.AudioSessionStateActive;
            }
            catch (Exception ex) when (AudioService.SessionGone(ex)) { /* it ended just now: nobody listens to it */ }
        }

        public bool? Audible()
        {
            try
            {
                var peak = (_meter ??= session.AudioMeterInformation).MasterPeakValue;
                // Silent: volume and mute need no look.
                return AudioHeard.Audible(peak, 1, false) && AudioHeard.Audible(peak, session.SimpleAudioVolume.Volume, session.SimpleAudioVolume.Mute);
            }
            catch (NotSupportedException) { return null; /* this session has no level */ }
            catch (Exception ex) when (AudioService.SessionGone(ex)) { return false; /* it ended just now */ }
        }

        public void OnVolumeChanged(float volume, bool isMuted) { if (!microphone) changed(false); }
        public void OnDisplayNameChanged(string displayName) { }
        public void OnIconPathChanged(string iconPath) { }
        public void OnChannelVolumeChanged(uint channelCount, IntPtr newVolumes, uint channelIndex) { }
        public void OnGroupingParamChanged(ref Guid groupingId) { }
        public void OnStateChanged(AudioSessionState state)
        {
            _running = state == AudioSessionState.AudioSessionStateActive;
            runningChanged();
            if (!microphone) changed(state == AudioSessionState.AudioSessionStateExpired);
        }
        public void OnSessionDisconnected(AudioSessionDisconnectReason disconnectReason) { _running = false; runningChanged(); changed(true); }
        public void Dispose() => session.Dispose();
    }
}

/// <summary>
/// When the audio state was last read and whether Windows reported a change since. The poll reads audio only when
/// something changed, nothing is watched, or the last read is older than <see cref="SafetyNet"/>.
/// </summary>
internal sealed class AudioFreshness(Func<DateTimeOffset>? clock = null)
{
    public static readonly TimeSpan SafetyNet = TimeSpan.FromSeconds(30);
    private readonly Func<DateTimeOffset> _now = clock ?? (() => DateTimeOffset.UtcNow);
    private readonly Lock _gate = new();
    private DateTimeOffset _changedAt = DateTimeOffset.MinValue, _readAt = DateTimeOffset.MinValue;
    private bool _read, _watching;

    public DateTimeOffset Now => _now();
    /// <summary>Changes arrive as notifications (otherwise every poll reads).</summary>
    public bool Watching { get { lock (_gate) return _watching; } set { lock (_gate) _watching = value; } }
    public void Changed() { lock (_gate) _changedAt = _now(); }
    /// <summary>A change came in after the last read started (a read that started at the same moment may have missed it).</summary>
    public bool Unread { get { lock (_gate) return _changedAt >= _readAt; } }
    /// <summary>The poll has to read: never read, not watching, an unread change, or the safety net is due.</summary>
    public bool Due { get { lock (_gate) return !_read || !_watching || _changedAt >= _readAt || _now() - _readAt >= SafetyNet; } }
    /// <summary>A read that started at <paramref name="startedAt"/> succeeded.</summary>
    public void Read(DateTimeOffset startedAt) { lock (_gate) { _read = true; if (startedAt > _readAt) _readAt = startedAt; } }
}

/// <summary>Calls <c>fire</c> once things are quiet for <c>quiet</c> (a volume drag in Windows sends dozens of
/// notifications), at the latest after <c>longest</c> of steady changes. Runs <c>fire</c> on a thread-pool thread.</summary>
internal sealed class Debounce : IDisposable
{
    private readonly Lock _gate = new();
    private readonly TimeSpan _quiet, _longest;
    private readonly Action _fire;
    private readonly System.Threading.Timer _timer;
    private DateTimeOffset? _first;
    private bool _disposed;

    public Debounce(TimeSpan quiet, TimeSpan longest, Action fire)
    {
        _quiet = quiet; _longest = longest; _fire = fire;
        _timer = new System.Threading.Timer(_ => Elapsed(), null, Timeout.Infinite, Timeout.Infinite);
    }

    public void Poke()
    {
        lock (_gate)
        {
            if (_disposed) return;
            var now = DateTimeOffset.UtcNow;
            _first ??= now;
            var wait = now - _first.Value >= _longest - _quiet ? TimeSpan.Zero : _quiet;
            _timer.Change(wait, Timeout.InfiniteTimeSpan);
        }
    }

    private void Elapsed()
    {
        lock (_gate) { if (_disposed) return; _first = null; }
        try { _fire(); }
        catch (Exception ex) { Log.Error("audio-debounce", ex); }
    }

    public void Dispose() { lock (_gate) { _disposed = true; _timer.Dispose(); } }
}
