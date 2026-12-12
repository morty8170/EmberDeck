using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;

namespace EmberDeck.Services;

/// <summary>
/// Listens to Windows for audio changes instead of asking every 2 seconds: devices (added, removed, enabled, new
/// default), endpoint volume and mute, and the app sessions of every active output (new session, volume, mute,
/// playing or not, ended). It only reports that something changed; <see cref="AudioService"/> reads the state then.
/// Session notifications need a multithreaded apartment, so everything here runs on thread-pool threads. When any
/// part cannot be subscribed, <see cref="Complete"/> is false and the poll keeps reading every time as before.
/// </summary>
internal sealed class AudioWatcher : IDisposable
{
    private readonly Action<bool> _changed;
    private readonly Lock _gate = new();
    private MMDeviceEnumerator? _enumerator;
    private MMDeviceNotificationClient? _client;
    private readonly List<MMDevice> _devices = [];
    private readonly List<AudioSessionControl> _sessions = [];
    private readonly SessionEvents _events;
    private bool _disposed;

    /// <param name="changed">Called on a Windows audio thread with <c>true</c> when devices or sessions came or went
    /// (the subscriptions have to be renewed) and <c>false</c> for volume, mute or playing changes. Must not block.</param>
    public AudioWatcher(Action<bool> changed) { _changed = changed; _events = new(changed); }

    /// <summary>Every part is subscribed: changes arrive as notifications.</summary>
    public bool Complete { get; private set; }

    /// <summary>Subscribes everything (again). Runs on the calling thread, which must be a thread-pool (MTA) thread and
    /// never a notification callback.</summary>
    public void Renew()
    {
        lock (_gate)
        {
            if (_disposed) return;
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
                        if (flow != DataFlow.Render) continue;
                        var manager = device.AudioSessionManager;
                        manager.OnSessionCreated += (_, _) => _changed(true);
                        var list = manager.Sessions;
                        for (var i = 0; i < list.Count; i++)
                        {
                            var session = list[i];
                            _sessions.Add(session);
                            session.RegisterEventClient(_events);
                        }
                    }
                Complete = true;
            }
            catch (Exception ex) when (ex is System.Runtime.InteropServices.COMException or InvalidOperationException or ArgumentException or UnauthorizedAccessException)
            {
                // Half a subscription would leave parts silent: drop it, the poll reads every time instead.
                ReleaseLocked(keepClient: true);
                Log.Error("audio-watch", ex);
            }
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

    public void Dispose() { lock (_gate) { _disposed = true; ReleaseLocked(keepClient: false); } }

    /// <summary>One handler for every session: volume, mute and playing state are changes, an ended session also
    /// renews the subscriptions.</summary>
    private sealed class SessionEvents(Action<bool> changed) : IAudioSessionEventsHandler
    {
        public void OnVolumeChanged(float volume, bool isMuted) => changed(false);
        public void OnDisplayNameChanged(string displayName) { }
        public void OnIconPathChanged(string iconPath) { }
        public void OnChannelVolumeChanged(uint channelCount, IntPtr newVolumes, uint channelIndex) { }
        public void OnGroupingParamChanged(ref Guid groupingId) { }
        public void OnStateChanged(AudioSessionState state) => changed(state == AudioSessionState.AudioSessionStateExpired);
        public void OnSessionDisconnected(AudioSessionDisconnectReason disconnectReason) => changed(true);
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
