using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The paired phones and tablets of this Windows user: remote-devices.bin in the data folder, encrypted with DPAPI for the
/// current user like ha-token.bin (SR-11), never in the profile, an export, a backup or the diagnosis. Every change is
/// written through at once (removing a device is a revocation, SR-13). A device unused for 90 days is forgotten by
/// <see cref="ExpireInactive"/>. Thread-safe: the local server and the host window use the same store.
/// </summary>
public sealed class RemoteDeviceStore
{
    public const string FileName = "remote-devices.bin";
    /// <summary>A device not seen for longer than this is removed (SR-13).</summary>
    public static readonly TimeSpan Inactivity = TimeSpan.FromDays(90);
    /// <summary>The device key: 256 bits (E9).</summary>
    public const int KeyBytes = 32;
    /// <summary>Paired devices at most (A8 allows 16 connections; room for paused devices).</summary>
    public const int MaxDevices = 32;
    /// <summary>Longest stored device name, in characters.</summary>
    public const int NameLimit = 40;
    private const int FileLimit = 1_000_000;

    /// <summary>Extra DPAPI input, so the blob is only good for this file (another DPAPI file of the same user, such as
    /// ha-token.bin, cannot be put in its place).</summary>
    internal static byte[] Entropy => "EmberDeck remote-devices v1"u8.ToArray();

    private static readonly RemoteScopes KnownScopes = Enum.GetValues<RemoteScopes>().Aggregate(RemoteScopes.None, (all, scope) => all | scope);

    private readonly object _gate = new();
    private readonly string _path;
    private readonly List<RemoteDevice> _devices;

    /// <summary>remote-devices.bin in this copy's data folder.</summary>
    public RemoteDeviceStore() : this(AppPaths.FilePath(FileName)) { }

    /// <summary>A store over <paramref name="path"/>. A file that cannot be decrypted or read (another Windows user or PC,
    /// damage) starts without devices; they are paired again, and the next change replaces the file.</summary>
    public RemoteDeviceStore(string path)
    {
        _path = path;
        _devices = Read(path);
    }

    public IReadOnlyList<RemoteDevice> All { get { lock (_gate) return [.. _devices]; } }

    public RemoteDevice? Find(string id)
    {
        lock (_gate) return _devices.Find(d => string.Equals(d.Id, id, StringComparison.Ordinal));
    }

    /// <summary>Stores a newly paired device (only after the host's confirmation, RemotePairing.Confirm). The name is
    /// cleaned; the key is copied.</summary>
    public void Add(RemoteDevice device)
    {
        var clean = Checked(device);
        lock (_gate)
        {
            if (_devices.Exists(d => d.Id == clean.Id)) throw new ArgumentException("Device id already exists.", nameof(device));
            // German like every host message the interface shows; English in src/ui/src/locales/en-host.ts.
            if (_devices.Count >= MaxDevices) throw new InvalidOperationException("Es sind schon 32 Geräte gekoppelt. Entferne zuerst ein Gerät.");
            _devices.Add(clean);
            Save();
        }
    }

    /// <summary>Replaces the device with the same id (name, rights, data areas, layout …); false when it is not paired
    /// (any more).</summary>
    public bool Update(RemoteDevice device)
    {
        var clean = Checked(device);
        lock (_gate)
        {
            var index = _devices.FindIndex(d => d.Id == clean.Id);
            if (index < 0) return false;
            _devices[index] = clean;
            Save();
            return true;
        }
    }

    /// <summary>Forgets a device: it can no longer sign in (its key is gone).</summary>
    public bool Remove(string id)
    {
        lock (_gate)
        {
            if (_devices.RemoveAll(d => d.Id == id) == 0) return false;
            Save();
            return true;
        }
    }

    /// <summary>Forgets every device and deletes the file.</summary>
    public void RemoveAll()
    {
        lock (_gate)
        {
            _devices.Clear();
            Save();
        }
    }

    /// <summary>A device signed in: last seen now, and the size it reported (for "size like the device").</summary>
    public void Touch(string id, DateTimeOffset now, Viewport? viewport = null)
    {
        lock (_gate)
        {
            var index = _devices.FindIndex(d => d.Id == id);
            if (index < 0) return;
            _devices[index] = _devices[index] with { LastSeen = now, LastViewport = ValidViewport(viewport) ?? _devices[index].LastViewport };
            Save();
        }
    }

    /// <summary>Removes devices not seen for more than 90 days; the number removed.</summary>
    public int ExpireInactive(DateTimeOffset now)
    {
        lock (_gate)
        {
            var removed = _devices.RemoveAll(d => now - d.LastSeen > Inactivity);
            if (removed > 0) Save();
            return removed;
        }
    }

    /// <summary>Device ids: 8–64 characters of the base64url alphabet (new ones are 128 random bits).</summary>
    public static bool ValidId(string? id) =>
        id is { Length: >= 8 and <= 64 } && id.All(c => c is (>= 'A' and <= 'Z') or (>= 'a' and <= 'z') or (>= '0' and <= '9') or '-' or '_');

    /// <summary>
    /// A device name fit to show and keep: control, direction (bidi), invisible and private-use characters removed,
    /// other spaces made plain, runs of spaces joined, at most <see cref="NameLimit"/> characters (never splitting a
    /// character). Empty → <paramref name="fallback"/>.
    /// </summary>
    public static string CleanName(string? name, string fallback)
    {
        if (string.IsNullOrEmpty(name)) return fallback;
        var text = new StringBuilder(Math.Min(name.Length, 256));
        foreach (var rune in name.EnumerateRunes())
        {
            if (text.Length >= 256) break;
            if (Rune.GetUnicodeCategory(rune) is UnicodeCategory.Control or UnicodeCategory.Format or UnicodeCategory.PrivateUse
                    or UnicodeCategory.OtherNotAssigned or UnicodeCategory.Surrogate
                || rune.Value is 0x115F or 0x1160 or 0x3164 or 0xFFA0 or 0x2800 or 0x180E or 0xFFFD) continue;
            if (Rune.IsWhiteSpace(rune) || Rune.GetUnicodeCategory(rune) is UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator)
            {
                if (text.Length > 0 && text[^1] != ' ') text.Append(' ');
                continue;
            }
            text.Append(rune.ToString());
        }
        var cleaned = text.ToString().Trim();
        if (cleaned.Length > NameLimit)
        {
            var cut = new StringBuilder();
            var elements = StringInfo.GetTextElementEnumerator(cleaned);
            while (elements.MoveNext() && cut.Length + elements.GetTextElement().Length <= NameLimit) cut.Append(elements.GetTextElement());
            cleaned = cut.ToString().TrimEnd();
        }
        return cleaned.Length > 0 ? cleaned : fallback;
    }

    private static RemoteDevice Checked(RemoteDevice device)
    {
        ArgumentNullException.ThrowIfNull(device);
        if (!ValidId(device.Id)) throw new ArgumentException("Invalid device id.", nameof(device));
        if (device.Key is not { Length: KeyBytes }) throw new ArgumentException("A device key has 32 bytes.", nameof(device));
        if (device.Form is not ("phone" or "tablet")) throw new ArgumentException("Form is phone or tablet.", nameof(device));
        if (!Enum.IsDefined(device.Tier)) throw new ArgumentException("Unknown tier.", nameof(device));
        return device with
        {
            Name = CleanName(device.Name, DefaultName(device.Form)),
            Scopes = device.Scopes & KnownScopes,
            LayoutId = ValidLayoutId(device.LayoutId),
            LastViewport = ValidViewport(device.LastViewport),
            Key = (byte[])device.Key.Clone(),
        };
    }

    /// <summary>The name of a device that sent none.</summary>
    public static string DefaultName(string form) => form == "tablet" ? "Tablet" : Loc.T("Handy", "Phone");

    private static string? ValidLayoutId(string? id) =>
        id is { Length: > 0 and <= 64 } && id.All(c => c is > ' ' and <= '~') ? id : null;

    private static Viewport? ValidViewport(Viewport? viewport) =>
        viewport is { W: > 0 and <= 10_000, H: > 0 and <= 10_000 } && double.IsFinite(viewport.Dpr) && viewport.Dpr is > 0 and <= 10 ? viewport : null;

    private static string TierText(RemoteTier tier) => tier switch { RemoteTier.Control => "control", RemoteTier.Launch => "launch", _ => "view" };
    private static RemoteTier? ParseTier(string? text) => text switch { "view" => RemoteTier.View, "control" => RemoteTier.Control, "launch" => RemoteTier.Launch, _ => null };

    /// <summary>Writes the list (called under the lock). No devices → no file.</summary>
    private void Save()
    {
        if (_devices.Count == 0)
        {
            if (File.Exists(_path)) File.Delete(_path);
            return;
        }
        var list = new JsonArray();
        foreach (var d in _devices)
            list.Add(new JsonObject
            {
                ["id"] = d.Id,
                ["name"] = d.Name,
                ["form"] = d.Form,
                ["tier"] = TierText(d.Tier),
                ["scopes"] = (int)d.Scopes,
                ["haScripts"] = d.HaScripts,
                ["layoutId"] = d.LayoutId,
                ["lastViewport"] = d.LastViewport is { } v ? new JsonObject { ["w"] = v.W, ["h"] = v.H, ["dpr"] = v.Dpr } : null,
                ["key"] = RemoteCrypto.B64Url(d.Key),
                ["pairedAt"] = d.PairedAt,
                ["lastSeen"] = d.LastSeen,
            });
        var plain = Encoding.UTF8.GetBytes(new JsonObject { ["version"] = 1, ["devices"] = list }.ToJsonString());
        try { AtomicFile.WriteAllBytes(_path, ProtectedData.Protect(plain, Entropy, DataProtectionScope.CurrentUser)); }
        finally { CryptographicOperations.ZeroMemory(plain); }
    }

    private static List<RemoteDevice> Read(string path)
    {
        var devices = new List<RemoteDevice>();
        try
        {
            if (!File.Exists(path)) return devices;
            if (new FileInfo(path).Length > FileLimit) throw new InvalidDataException();
            var plain = ProtectedData.Unprotect(File.ReadAllBytes(path), Entropy, DataProtectionScope.CurrentUser);
            try
            {
                if (JsonNode.Parse(plain, documentOptions: new() { MaxDepth = 8 }) is not JsonObject root
                    || root["version"] is not JsonValue version || !version.TryGetValue<int>(out var number) || number != 1
                    || root["devices"] is not JsonArray list) throw new InvalidDataException();
                foreach (var entry in list)
                    if (devices.Count < MaxDevices && entry is JsonObject item && Parse(item) is { } device && !devices.Exists(d => d.Id == device.Id))
                        devices.Add(device);
            }
            finally { CryptographicOperations.ZeroMemory(plain); }
        }
        catch (Exception ex) when (ex is CryptographicException or JsonException or InvalidDataException or IOException or UnauthorizedAccessException)
        {
            // Only the error's type and code: never a name, id or key.
            Log.Error("remote-devices", ex);
            devices.Clear();
        }
        return devices;
    }

    /// <summary>One stored device, or null when an entry is not usable (it is then left out, the others stay).</summary>
    private static RemoteDevice? Parse(JsonObject item)
    {
        string? Text(string key) => item[key] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
        var id = Text("id");
        var form = Text("form");
        if (!ValidId(id) || form is not ("phone" or "tablet") || ParseTier(Text("tier")) is not { } tier
            || !RemoteCrypto.TryFromB64Url(Text("key"), KeyBytes, out var key)
            || item["scopes"] is not JsonValue scopesValue || !scopesValue.TryGetValue<int>(out var scopes)
            || item["pairedAt"] is not JsonValue pairedValue || !pairedValue.TryGetValue<DateTimeOffset>(out var pairedAt)
            || item["lastSeen"] is not JsonValue seenValue || !seenValue.TryGetValue<DateTimeOffset>(out var lastSeen)) return null;
        Viewport? viewport = null;
        if (item["lastViewport"] is JsonObject v && v["w"] is JsonValue w && w.TryGetValue<int>(out var width) && v["h"] is JsonValue h
            && h.TryGetValue<int>(out var height) && v["dpr"] is JsonValue r && r.TryGetValue<double>(out var dpr))
            viewport = ValidViewport(new Viewport(width, height, dpr));
        var haScripts = item["haScripts"] is JsonValue ha && ha.TryGetValue<bool>(out var allowed) && allowed;
        return new RemoteDevice(id!, CleanName(Text("name"), DefaultName(form)), form, tier, (RemoteScopes)scopes & KnownScopes, haScripts,
            ValidLayoutId(Text("layoutId")), viewport, key, pairedAt, lastSeen);
    }
}
