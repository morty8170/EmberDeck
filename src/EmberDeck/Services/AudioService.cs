using NAudio.CoreAudioApi;
using System.Diagnostics;

namespace EmberDeck.Services;

public sealed class AudioService
{
    public JsonNode Read()
    {
        using var enumerator = new MMDeviceEnumerator();
        string? active = null;
        try { using var current = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia); active = current.ID; } catch (System.Runtime.InteropServices.COMException) { }
        string? microphone = null;
        try { using var capture = enumerator.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Multimedia); microphone = capture.ID; }
        catch (System.Runtime.InteropServices.COMException) { }
        var devices = new List<object>(); var sessions = new List<object>();
        foreach (var flow in new[] { DataFlow.Render, DataFlow.Capture })
            foreach (var device in enumerator.EnumerateAudioEndPoints(flow, DeviceState.Active))
                using (device)
                {
                    devices.Add(new { id = device.ID, name = device.FriendlyName, flow = flow.ToString(), volume = device.AudioEndpointVolume.MasterVolumeLevelScalar, mute = device.AudioEndpointVolume.Mute, active = device.ID == (flow == DataFlow.Render ? active : microphone) });
                    if (device.ID != active) continue;
                    var list = device.AudioSessionManager.Sessions;
                    for (var i = 0; i < list.Count; i++)
                    {
                        using var session = list[i];
                        var pid = session.GetProcessID;
                        var name = session.DisplayName;
                        try { if (pid != 0) { using var process = Process.GetProcessById((int)pid); name = process.ProcessName; } else name = "Systemklänge"; } catch (ArgumentException) { continue; }
                        sessions.Add(new { id = session.GetSessionInstanceIdentifier, deviceId = device.ID, name, pid, volume = session.SimpleAudioVolume.Volume, mute = session.SimpleAudioVolume.Mute, playing = session.State == NAudio.CoreAudioApi.Interfaces.AudioSessionState.AudioSessionStateActive });
                    }
                }
        return JsonOptions.Node(new { devices, sessions, outputSelection = "in-app" });
    }

    /// <summary>
    /// Makes an active endpoint the Windows default for all roles (console, multimedia, communications).
    /// Uses IPolicyConfig, the interface behind the Windows sound settings; there is no public API for this.
    /// </summary>
    public void SetDefault(string deviceId)
    {
        using (var enumerator = new MMDeviceEnumerator())
        {
            var known = false;
            foreach (var flow in new[] { DataFlow.Render, DataFlow.Capture })
                foreach (var device in enumerator.EnumerateAudioEndPoints(flow, DeviceState.Active))
                    using (device) known |= device.ID == deviceId;
            if (!known) throw new InvalidOperationException("Audiogerät ist nicht aktiv oder nicht vorhanden.");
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
    public List<(string Id, float Volume)> PlayingSessions()
    {
        var result = new List<(string, float)>();
        try
        {
            using var enumerator = new MMDeviceEnumerator();
            using var device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            var list = device.AudioSessionManager.Sessions;
            for (var i = 0; i < list.Count; i++)
            {
                using var session = list[i];
                if (session.GetProcessID == 0 || session.State != NAudio.CoreAudioApi.Interfaces.AudioSessionState.AudioSessionStateActive) continue;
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
