using System.Runtime.InteropServices;
using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;

namespace EmberDeck.Services;

/// <summary>An active output or microphone.</summary>
internal sealed record AudioEndpoint(string Id, string Name, DataFlow Flow, float Volume, bool Mute);
/// <summary>An audio session of a program on an output. <paramref name="Running"/>: a stream runs (which can be silent).</summary>
internal sealed record AudioSessionView(string Id, string Output, int Pid, bool System, bool Running, float Volume, bool Mute);
/// <param name="Usual">The default device per direction.</param>
/// <param name="Calls">The default device for calls per direction.</param>
internal sealed record AudioPicture(IReadOnlyList<AudioEndpoint> Devices, IReadOnlyList<AudioSessionView> Sessions, IReadOnlyDictionary<DataFlow, string?> Usual, IReadOnlyDictionary<DataFlow, string?> Calls);
/// <summary>New volume and mute of a session; null leaves the value.</summary>
internal readonly record struct AudioChange(string Output, string Session, float? Volume, bool? Mute);

/// <summary>Windows' devices, sessions and volumes, so that everything above it can be tested without a real one.</summary>
internal interface IAudioWindows
{
    /// <summary>Every active device and the sessions of every active output.</summary>
    AudioPicture Read();
    string? Default(DataFlow flow, Role role);
    /// <summary>The direction of an active device, or null.</summary>
    DataFlow? FlowOf(string id);
    void SetDevice(string id, float? volume, bool? mute);
    void SetDefault(string id, Role role);
    /// <summary>Goes once through the sessions of these outputs and sets what <paramref name="decide"/> answers for them. An
    /// output that is gone and a session that ends meanwhile are left out.</summary>
    void Change(IReadOnlyCollection<string> outputs, Func<IReadOnlyList<AudioSessionView>, IEnumerable<AudioChange>> decide);
}

/// <summary>Core Audio through NAudio; the default device through the interface behind the Windows sound settings.</summary>
internal sealed class CoreAudio : IAudioWindows
{
    private static readonly DataFlow[] Flows = [DataFlow.Render, DataFlow.Capture];

    public AudioPicture Read()
    {
        using var enumerator = new MMDeviceEnumerator();
        var devices = new List<AudioEndpoint>(); var sessions = new List<AudioSessionView>();
        foreach (var flow in Flows)
            foreach (var device in enumerator.EnumerateAudioEndPoints(flow, DeviceState.Active))
                using (device)
                {
                    var id = device.ID;
                    devices.Add(new AudioEndpoint(id, device.FriendlyName, flow, device.AudioEndpointVolume.MasterVolumeLevelScalar, device.AudioEndpointVolume.Mute));
                    // Apps can be routed to another output (Windows app volume settings): their sessions are listed too.
                    if (flow != DataFlow.Render) continue;
                    var list = device.AudioSessionManager.Sessions;
                    for (var i = 0; i < list.Count; i++)
                    {
                        // A program that ends during the read loses only its own entry, not the whole audio state.
                        try { using var session = list[i]; if (View(session, id) is { } view) sessions.Add(view); }
                        catch (Exception ex) when (AudioService.SessionGone(ex)) { /* see above: only this entry is missing */ }
                    }
                }
        Dictionary<DataFlow, string?> Defaults(Role role) => Flows.ToDictionary(flow => flow, flow => Default(enumerator, flow, role));
        return new AudioPicture(devices, sessions, Defaults(Role.Multimedia), Defaults(Role.Communications));
    }

    /// <summary>The session as it is now, or null for one whose last stream is closed (Windows still lists it for a while).</summary>
    private static AudioSessionView? View(AudioSessionControl session, string output)
    {
        var state = session.State;
        if (state == AudioSessionState.AudioSessionStateExpired) return null;
        var pid = (int)session.GetProcessID;
        return new AudioSessionView(session.GetSessionInstanceIdentifier, output, pid, pid == 0 || session.IsSystemSoundsSession, state == AudioSessionState.AudioSessionStateActive,
            session.SimpleAudioVolume.Volume, session.SimpleAudioVolume.Mute);
    }

    public string? Default(DataFlow flow, Role role)
    {
        using var enumerator = new MMDeviceEnumerator();
        return Default(enumerator, flow, role);
    }
    private static string? Default(MMDeviceEnumerator enumerator, DataFlow flow, Role role)
    {
        try { using var device = enumerator.GetDefaultAudioEndpoint(flow, role); return device.ID; }
        catch (COMException) { return null; /* no device of this kind */ }
    }

    public DataFlow? FlowOf(string id)
    {
        using var enumerator = new MMDeviceEnumerator();
        DataFlow? found = null;
        foreach (var flow in Flows)
            foreach (var device in enumerator.EnumerateAudioEndPoints(flow, DeviceState.Active))
                using (device) if (device.ID == id) found = flow;
        return found;
    }

    public void SetDevice(string id, float? volume, bool? mute)
    {
        using var enumerator = new MMDeviceEnumerator(); using var device = enumerator.GetDevice(id);
        if (volume is { } level) device.AudioEndpointVolume.MasterVolumeLevelScalar = level;
        if (mute is { } silent) device.AudioEndpointVolume.Mute = silent;
    }

    public void Change(IReadOnlyCollection<string> outputs, Func<IReadOnlyList<AudioSessionView>, IEnumerable<AudioChange>> decide)
    {
        using var enumerator = new MMDeviceEnumerator();
        var opened = new List<IDisposable>();
        try
        {
            var found = new Dictionary<(string Output, string Session), AudioSessionControl>();
            var views = new List<AudioSessionView>();
            foreach (var output in outputs)
            {
                MMDevice device;
                try { device = enumerator.GetDevice(output); opened.Add(device); }
                catch (Exception ex) when (AudioService.SessionGone(ex)) { continue; /* unplugged: its sessions are gone as well */ }
                try
                {
                    var list = device.AudioSessionManager.Sessions;
                    for (var i = 0; i < list.Count; i++)
                    {
                        try
                        {
                            var session = list[i];
                            opened.Add(session);
                            if (View(session, output) is { } view && found.TryAdd((output, view.Id), session)) views.Add(view);
                        }
                        catch (Exception ex) when (AudioService.SessionGone(ex)) { /* it ended just now: nothing to set */ }
                    }
                }
                catch (Exception ex) when (AudioService.SessionGone(ex)) { /* the output went away in the middle: the others go on */ }
            }
            foreach (var change in decide(views))
                try
                {
                    if (!found.TryGetValue((change.Output, change.Session), out var session)) continue;
                    if (change.Volume is { } volume) session.SimpleAudioVolume.Volume = Math.Clamp(volume, 0, 1);
                    if (change.Mute is { } mute) session.SimpleAudioVolume.Mute = mute;
                }
                catch (Exception ex) when (AudioService.SessionGone(ex)) { /* it ended just now: the others go on */ }
        }
        // Sessions before their devices.
        finally { opened.Reverse(); foreach (var one in opened) one.Dispose(); }
    }

    /// <summary>Uses IPolicyConfig, the interface behind the Windows sound settings; there is no public API for this.</summary>
    public void SetDefault(string id, Role role)
    {
        var policy = (IPolicyConfig)new PolicyConfigClient();
        try
        {
            var result = policy.SetDefaultEndpoint(id, (int)role);
            if (result != 0) throw new InvalidOperationException($"Windows hat das Audiogerät abgelehnt (0x{result:X8}).");
        }
        finally { Marshal.ReleaseComObject(policy); }
    }

    [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")]
    private class PolicyConfigClient { }

    // Vtable order matters: the unused slots before SetDefaultEndpoint must stay in place.
    [ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPolicyConfig
    {
        [PreserveSig] int GetMixFormat(IntPtr a, IntPtr b);
        [PreserveSig] int GetDeviceFormat(IntPtr a, int b, IntPtr c);
        [PreserveSig] int ResetDeviceFormat(IntPtr a);
        [PreserveSig] int SetDeviceFormat(IntPtr a, IntPtr b, IntPtr c);
        [PreserveSig] int GetProcessingPeriod(IntPtr a, int b, IntPtr c, IntPtr d);
        [PreserveSig] int SetProcessingPeriod(IntPtr a, IntPtr b);
        [PreserveSig] int GetShareMode(IntPtr a, IntPtr b);
        [PreserveSig] int SetShareMode(IntPtr a, IntPtr b);
        [PreserveSig] int GetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
        [PreserveSig] int SetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string deviceId, int role);
        [PreserveSig] int SetEndpointVisibility([MarshalAs(UnmanagedType.LPWStr)] string deviceId, int visible);
    }
}
