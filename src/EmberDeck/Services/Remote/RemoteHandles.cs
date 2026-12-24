using System.Diagnostics.CodeAnalysis;
using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>
/// Opaque stand-ins for Windows ids in what a phone or tablet sees (E11). Audio endpoint ids, audio session ids (which
/// carry the program's full path), battery and power plan ids, Discord ids and the parts of a sensor id that name a
/// device (a device path, a drive letter; RemoteProjection keeps the rest of a sensor id's structure) never leave the PC;
/// the device gets a random handle per (kind, id) instead and sends it back with a command, which the host resolves here. One instance per
/// session: two devices get different handles for the same id, and a handle of one session means nothing in another.
/// Handles are random (not derived from the id), so nothing can be learned from them. Thread-safe: the projection runs on
/// the UI thread, commands on the server's.
/// </summary>
public sealed class RemoteHandles
{
    /// <summary>Kinds of ids. A handle only resolves for the kind it was made for (a device handle is no session).</summary>
    public const string AudioDevice = "audio.device", AudioSession = "audio.session", Sensor = "sensor", Battery = "battery",
        PowerPlan = "powerplan", DiscordUser = "discord.user", DiscordChannel = "discord.channel", DiscordGuild = "discord.guild", MediaSource = "media.source";

    /// <summary>At most this many ids are remembered; beyond it the least recently used quarter is forgotten (audio
    /// sessions get a new id with every program start, so the table would otherwise grow for as long as a session lives).
    /// Every update hands out the handles of what is current again, so only gone ids are forgotten.</summary>
    internal const int Capacity = 4096;

    private sealed class Entry(string handle) { public string Handle { get; } = handle; public long Used; }
    private readonly object _gate = new();
    private readonly Dictionary<(string Kind, string Id), Entry> _byId = [];
    private readonly Dictionary<string, (string Kind, string Id)> _byHandle = new(StringComparer.Ordinal);
    private long _clock;

    /// <summary>The handle of <paramref name="realId"/>: the same one for as long as this session remembers the id.</summary>
    public string Handle(string kind, string realId)
    {
        ArgumentException.ThrowIfNullOrEmpty(kind);
        ArgumentNullException.ThrowIfNull(realId);
        lock (_gate)
        {
            if (_byId.TryGetValue((kind, realId), out var known)) { known.Used = ++_clock; return known.Handle; }
            if (_byId.Count >= Capacity) Trim();
            string handle;
            do handle = "h" + Base64Url(RandomNumberGenerator.GetBytes(12)); while (_byHandle.ContainsKey(handle));
            _byId[(kind, realId)] = new Entry(handle) { Used = ++_clock };
            _byHandle[handle] = (kind, realId);
            return handle;
        }
    }

    /// <summary>The real id behind a handle this session handed out for <paramref name="kind"/>; false for anything else
    /// (a real id, a handle of another kind or session, a forgotten one).</summary>
    public bool TryResolve(string kind, string handle, [NotNullWhen(true)] out string? realId)
    {
        realId = null;
        if (string.IsNullOrEmpty(kind) || string.IsNullOrEmpty(handle)) return false;
        lock (_gate)
        {
            if (!_byHandle.TryGetValue(handle, out var entry) || entry.Kind != kind) return false;
            realId = entry.Id;
            return true;
        }
    }

    internal int Count { get { lock (_gate) return _byId.Count; } }

    private void Trim()
    {
        foreach (var (key, entry) in _byId.OrderBy(e => e.Value.Used).Take(Capacity / 4).ToList())
        {
            _byId.Remove(key);
            _byHandle.Remove(entry.Handle);
        }
    }

    private static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
