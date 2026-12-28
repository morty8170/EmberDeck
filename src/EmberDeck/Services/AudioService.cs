using NAudio.CoreAudioApi;
using System.Diagnostics;

namespace EmberDeck.Services;

public sealed class AudioService : IDisposable
{
    private readonly Func<JsonNode> _read;
    private readonly Lock _cacheGate = new();
    private JsonNode? _cached;
    private AudioWatcher? _watcher;
    private Debounce? _debounce;
    private volatile bool _renew;

    public AudioService() { _read = ReadWindows; Freshness = new(); }
    /// <summary>For tests: another source of the audio state and another clock.</summary>
    internal AudioService(Func<JsonNode> read, Func<DateTimeOffset> clock) { _read = read; Freshness = new(clock); }
    internal AudioFreshness Freshness { get; }

    /// <summary>Raised on a thread-pool thread about 100 ms after Windows reported audio changes that no read covered
    /// yet (a volume key, another default device, an app that starts playing).</summary>
    public event Action? Changed;

    /// <summary>Starts listening to Windows for audio changes (on a thread-pool thread). Until that works, and whenever
    /// a part cannot be subscribed, <see cref="Current"/> reads every time as before.</summary>
    public void Watch()
    {
        if (_watcher != null) return;
        _debounce = new Debounce(TimeSpan.FromMilliseconds(100), TimeSpan.FromMilliseconds(500), Settle);
        _watcher = new AudioWatcher(structural => { if (structural) _renew = true; Freshness.Changed(); _debounce?.Poke(); });
        _renew = true; _debounce.Poke();
    }
    private void Settle()
    {
        if (_watcher is not { } watcher) return;
        if (_renew)
        {
            _renew = false; watcher.Renew(); Freshness.Watching = watcher.Complete;
            // Something may have changed while the subscriptions were renewed.
            Freshness.Changed();
        }
        if (Freshness.Unread) Changed?.Invoke();
    }

    /// <summary>The audio state for the regular update: read again only when Windows reported a change, when nothing
    /// is watched, or at the latest every 30 s (safety net); otherwise the last state.</summary>
    public JsonNode Current()
    {
        lock (_cacheGate) if (_cached != null && !Freshness.Due) return _cached.DeepClone();
        return Read();
    }
    /// <summary>Reads the audio state now (after an action and for pushed changes).</summary>
    public JsonNode Read()
    {
        var started = Freshness.Now;
        var node = _read();
        Freshness.Read(started);
        lock (_cacheGate) _cached = node.DeepClone();
        return node;
    }

    /// <summary>Devices of both directions and the app sessions of every active output. The microphone of the
    /// communications role (Discord, Teams) can differ from the default one; it is marked so mute covers both.</summary>
    private static JsonNode ReadWindows()
    {
        using var enumerator = new MMDeviceEnumerator();
        var active = DefaultId(enumerator, DataFlow.Render, Role.Multimedia);
        var microphone = DefaultId(enumerator, DataFlow.Capture, Role.Multimedia);
        var talk = DefaultId(enumerator, DataFlow.Capture, Role.Communications);
        var devices = new List<object>(); var sessions = new List<object>();
        foreach (var flow in new[] { DataFlow.Render, DataFlow.Capture })
            foreach (var device in enumerator.EnumerateAudioEndPoints(flow, DeviceState.Active))
                using (device)
                {
                    devices.Add(new { id = device.ID, name = device.FriendlyName, flow = flow.ToString(), volume = device.AudioEndpointVolume.MasterVolumeLevelScalar, mute = device.AudioEndpointVolume.Mute, active = device.ID == (flow == DataFlow.Render ? active : microphone), communications = flow == DataFlow.Capture && device.ID == talk });
                    // Apps can be routed to another output (Windows app volume settings): their sessions are listed too.
                    if (flow != DataFlow.Render) continue;
                    var list = device.AudioSessionManager.Sessions;
                    for (var i = 0; i < list.Count; i++)
                    {
                        // A program that ends during the read loses only its own entry, not the whole audio state.
                        try
                        {
                            using var session = list[i];
                            var pid = session.GetProcessID;
                            if (!InMixer(pid)) continue;
                            var name = session.DisplayName;
                            if (pid != 0) { using var process = Process.GetProcessById((int)pid); name = process.ProcessName; } else name = "Systemklänge";
                            sessions.Add(new { id = session.GetSessionInstanceIdentifier, deviceId = device.ID, name, pid, volume = session.SimpleAudioVolume.Volume, mute = session.SimpleAudioVolume.Mute, playing = session.State == NAudio.CoreAudioApi.Interfaces.AudioSessionState.AudioSessionStateActive });
                        }
                        catch (Exception ex) when (SessionGone(ex)) { /* see above: only this entry is missing */ }
                    }
                }
        return JsonOptions.Node(new { devices, sessions, outputSelection = "in-app" });
    }
    /// <summary>Which sessions the mixer lists: all but EmberDeck's own. While clips are kept ready it listens to the output, and Windows
    /// counts that as a program that plays.</summary>
    internal static bool InMixer(uint processId) => processId != (uint)Environment.ProcessId;
    /// <summary>Which sessions are music for the sleep timer: programs that play, but not Windows' own sounds and not EmberDeck.</summary>
    internal static bool IsMusic(uint processId, NAudio.CoreAudioApi.Interfaces.AudioSessionState state) =>
        processId != 0 && InMixer(processId) && state == NAudio.CoreAudioApi.Interfaces.AudioSessionState.AudioSessionStateActive;
    /// <summary>Errors of a session whose program ended or whose stream went away while it was read.</summary>
    internal static bool SessionGone(Exception ex) => ex is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception or System.Runtime.InteropServices.COMException;
    private static string? DefaultId(MMDeviceEnumerator enumerator, DataFlow flow, Role role)
    {
        try { using var device = enumerator.GetDefaultAudioEndpoint(flow, role); return device.ID; }
        catch (System.Runtime.InteropServices.COMException) { return null; }
    }

    /// <summary>
    /// Makes an active endpoint the Windows default for all roles (console, multimedia, communications).
    /// Uses IPolicyConfig, the interface behind the Windows sound settings; there is no public API for this. Because
    /// the interface is undocumented, the result is read back: a call that did nothing is reported, not hidden.
    /// </summary>
    public void SetDefault(string deviceId)
    {
        DataFlow? flowOf = null;
        using (var enumerator = new MMDeviceEnumerator())
        {
            foreach (var flow in new[] { DataFlow.Render, DataFlow.Capture })
                foreach (var device in enumerator.EnumerateAudioEndPoints(flow, DeviceState.Active))
                    using (device) if (device.ID == deviceId) flowOf = flow;
            if (flowOf == null) throw new InvalidOperationException("Audiogerät ist nicht aktiv oder nicht vorhanden.");
        }
        var policy = (IPolicyConfig)new PolicyConfigClient();
        try
        {
            for (var role = 0; role <= 2; role++)
            {
                var result = policy.SetDefaultEndpoint(deviceId, role);
                if (result != 0) throw new InvalidOperationException($"Windows hat das Audiogerät abgelehnt (0x{result:X8}).");
            }
        }
        finally { System.Runtime.InteropServices.Marshal.ReleaseComObject(policy); }
        using var check = new MMDeviceEnumerator();
        VerifyDefault(deviceId, role => DefaultId(check, flowOf.Value, role));
    }

    /// <summary>Checks that Windows reports <paramref name="deviceId"/> as the default for every role, a few times
    /// shortly one after another; otherwise logs which roles stayed different and throws.</summary>
    internal static void VerifyDefault(string deviceId, Func<Role, string?> current, int attempts = 5, Action? wait = null)
    {
        for (var attempt = 1; ; attempt++)
        {
            var missing = new[] { Role.Console, Role.Multimedia, Role.Communications }.Where(role => current(role) != deviceId).ToList();
            if (missing.Count == 0) return;
            if (attempt >= attempts)
            {
                Log.Error("audio-default", new InvalidOperationException("Default endpoint not applied"), "roles: " + string.Join(",", missing));
                throw new InvalidOperationException("Windows hat das Audiogerät nicht übernommen.");
            }
            (wait ?? (() => Thread.Sleep(50)))();
        }
    }

    public void Dispose()
    {
        _debounce?.Dispose();
        if (_watcher is not { } watcher) return;
        _watcher = null;
        // Release the subscriptions on a thread-pool thread (where they were made); do not hold up closing for long.
        try { Task.Run(watcher.Dispose).Wait(TimeSpan.FromSeconds(2)); }
        catch (AggregateException ex) { Log.Error("audio-watch", ex); }
    }

    [System.Runtime.InteropServices.ComImport, System.Runtime.InteropServices.Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")]
    private class PolicyConfigClient { }

    // Vtable order matters: the unused slots before SetDefaultEndpoint must stay in place.
    [System.Runtime.InteropServices.ComImport, System.Runtime.InteropServices.Guid("f8679f50-850a-41cf-9c72-430f290290c8"),
     System.Runtime.InteropServices.InterfaceType(System.Runtime.InteropServices.ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPolicyConfig
    {
        [System.Runtime.InteropServices.PreserveSig] int GetMixFormat(IntPtr a, IntPtr b);
        [System.Runtime.InteropServices.PreserveSig] int GetDeviceFormat(IntPtr a, int b, IntPtr c);
        [System.Runtime.InteropServices.PreserveSig] int ResetDeviceFormat(IntPtr a);
        [System.Runtime.InteropServices.PreserveSig] int SetDeviceFormat(IntPtr a, IntPtr b, IntPtr c);
        [System.Runtime.InteropServices.PreserveSig] int GetProcessingPeriod(IntPtr a, int b, IntPtr c, IntPtr d);
        [System.Runtime.InteropServices.PreserveSig] int SetProcessingPeriod(IntPtr a, IntPtr b);
        [System.Runtime.InteropServices.PreserveSig] int GetShareMode(IntPtr a, IntPtr b);
        [System.Runtime.InteropServices.PreserveSig] int SetShareMode(IntPtr a, IntPtr b);
        [System.Runtime.InteropServices.PreserveSig] int GetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
        [System.Runtime.InteropServices.PreserveSig] int SetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
        [System.Runtime.InteropServices.PreserveSig] int SetDefaultEndpoint([System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.LPWStr)] string deviceId, int role);
        [System.Runtime.InteropServices.PreserveSig] int SetEndpointVisibility([System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.LPWStr)] string deviceId, int visible);
    }
    /// <summary>Volumes of the app sessions that are playing on the default output (no system sounds), for the sleep
    /// timer's fade-out; empty when Windows reports none.</summary>
    public List<(string Id, float Volume)> PlayingSessions() => PlayingSessions(e => e.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia));
    /// <summary>For the tests: on another output.</summary>
    internal static List<(string Id, float Volume)> PlayingSessions(Func<MMDeviceEnumerator, MMDevice> on)
    {
        var result = new List<(string, float)>();
        try
        {
            using var enumerator = new MMDeviceEnumerator();
            using var device = on(enumerator);
            var list = device.AudioSessionManager.Sessions;
            for (var i = 0; i < list.Count; i++)
            {
                using var session = list[i];
                if (!IsMusic(session.GetProcessID, session.State)) continue;
                result.Add((session.GetSessionInstanceIdentifier, session.SimpleAudioVolume.Volume));
            }
        }
        catch (System.Runtime.InteropServices.COMException ex) { Log.Error("audio-sessions", ex); }
        return result;
    }
    /// <summary>Sets session volumes by id on the default output; sessions that ended meanwhile are skipped.</summary>
    public void SetSessionVolumes(IReadOnlyDictionary<string, float> volumes)
    {
        try
        {
            using var enumerator = new MMDeviceEnumerator();
            using var device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            var list = device.AudioSessionManager.Sessions;
            for (var i = 0; i < list.Count; i++)
            {
                using var session = list[i];
                if (volumes.TryGetValue(session.GetSessionInstanceIdentifier, out var volume)) session.SimpleAudioVolume.Volume = Math.Clamp(volume, 0, 1);
            }
        }
        catch (System.Runtime.InteropServices.COMException ex) { Log.Error("audio-sessions", ex); }
    }
    /// <summary>Applies a saved audio profile (see <see cref="AudioProfile"/>) and reports skipped and refused steps.</summary>
    public object ApplyProfile(JsonNode profile)
    {
        var result = ApplyProfileResult(profile);
        return new { applied = result.Applied, missing = result.Missing, idle = result.Idle, failed = result.Failed };
    }
    /// <summary>The same with the result as it is, for the chain step "Audioprofil" of a shortcut (LauncherService).</summary>
    internal AudioProfile.Result ApplyProfileResult(JsonNode profile) => AudioProfile.Apply(profile, Read, SetDefault, Set);
    public void Set(JsonNode args)
    {
        using var enumerator = new MMDeviceEnumerator(); using var device = enumerator.GetDevice(args["deviceId"]!.GetValue<string>());
        var volume = args["volume"]?.GetValue<float>(); var mute = args["mute"]?.GetValue<bool>();
        if (volume is not null && (!float.IsFinite(volume.Value) || volume < 0 || volume > 1)) throw new ArgumentOutOfRangeException(nameof(args), "Lautstärke muss zwischen 0 und 1 liegen.");
        if (args["sessionId"]?.GetValue<string>() is string sessionId)
        {
            var sessions = device.AudioSessionManager.Sessions;
            for (var i = 0; i < sessions.Count; i++)
            {
                using var session = sessions[i];
                if (session.GetSessionInstanceIdentifier != sessionId) continue;
                if (volume.HasValue) session.SimpleAudioVolume.Volume = volume.Value;
                if (mute.HasValue) session.SimpleAudioVolume.Mute = mute.Value;
                return;
            }
            throw new InvalidOperationException("Audiositzung ist nicht mehr aktiv.");
        }
        if (volume.HasValue) device.AudioEndpointVolume.MasterVolumeLevelScalar = volume.Value;
        if (mute.HasValue) device.AudioEndpointVolume.Mute = mute.Value;
    }
}
