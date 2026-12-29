using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The paired phones and tablets of this Windows user: remote-devices.bin in the data folder, encrypted with DPAPI for the
/// current user like ha-token.bin (SR-11), never in the profile, an export, a backup or the diagnosis. Every change is
/// written first and only then takes effect in memory, so a failed write changes nothing (a revocation is never lost,
/// SR-13). A device unused for 90 days is forgotten by <see cref="ExpireInactive"/>. Records handed out carry their own
/// copy of the key.
/// <para><b>Single owner:</b> exactly one instance may exist per data folder (the host creates it once; the local
/// server and the host window share it). Two instances over the same file would overwrite each other's changes.
/// Thread-safe within that one instance.</para>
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
    /// <summary>Replaced as a whole, and only after the new list was written (<see cref="Commit"/>).</summary>
    private List<RemoteDevice> _devices;
    /// <summary>The file exists but could not be read for a passing reason (locked by another program, access): every
    /// use tries again, and nothing is written over the unread file until it was read.</summary>
    private bool _unreadable;
    /// <summary>Behind <see cref="GrantsVersion"/>; only ever raised, and written with the list.</summary>
    private int _grantsVersion;
    /// <summary>A write changed a right or took a device away, and <see cref="RightsChanged"/> has not told it yet.</summary>
    private bool _untold;

    /// <summary>A device is gone or its rights are others than before, by whatever way: its settings, the one-time raise, 90 days
    /// without a sign-in. What belongs to a right goes with it (files under way, a phone's notifications). Raised once the
    /// list is written and outside the lock, so whoever listens may read the list. Any thread.</summary>
    public event Action? RightsChanged;

    /// <summary>remote-devices.bin in this copy's data folder.</summary>
    public RemoteDeviceStore() : this(AppPaths.FilePath(FileName)) { }

    /// <summary>A store over <paramref name="path"/>. A file that cannot be decrypted or parsed (another Windows user or PC,
    /// damage) is moved aside as remote-devices.bin.broken and the store starts without devices (they are paired again).
    /// A file that cannot be opened right now is read again on the next use.</summary>
    public RemoteDeviceStore(string path)
    {
        _path = path;
        (_devices, _unreadable, _grantsVersion) = Read(path);
    }

    /// <summary>
    /// Which version of the device rights this list has reached ("grantsVersion" in the file, RemoteConfig.CurrentGrantsVersion):
    /// a third witness beside remote.json and remote-grants.json, so losing both never makes a step give a device back what
    /// the person switched off (T34). Kept with the list and not read from its fields: a sign-in while a step is pending
    /// writes the new fields too, and must not count as the step. A list without the number is one of 0.31 to 0.35 when it
    /// knows "pcControl" (2), else an older one (1). No list: the current version, there is nothing to change.
    /// </summary>
    /// <exception cref="InvalidOperationException">The file cannot be read right now (German message).</exception>
    public int GrantsVersion
    {
        get
        {
            lock (_gate)
            {
                EnsureReadable();
                return _grantsVersion;
            }
        }
    }

    /// <summary>remote.json or remote-grants.json say that the devices are at <paramref name="version"/> already (an older
    /// EmberDeck in between dropped the number from the list): the next write of the list says so again. Writes nothing
    /// itself, never lowers, and works while the file cannot be read.</summary>
    public void KnowGrantsVersion(int version)
    {
        lock (_gate) _grantsVersion = Math.Max(_grantsVersion, version);
    }

    /// <exception cref="InvalidOperationException">The file cannot be read right now (German message).</exception>
    public IReadOnlyList<RemoteDevice> All
    {
        get
        {
            lock (_gate)
            {
                EnsureReadable();
                return [.. _devices.Select(Copy)];
            }
        }
    }

    /// <summary>How many devices there are, or of how many <paramref name="match"/> is true. Asked in place, so no copy of a key is
    /// made for it.</summary>
    /// <exception cref="InvalidOperationException">The file cannot be read right now (German message).</exception>
    public int Count(Func<RemoteDevice, bool>? match = null)
    {
        lock (_gate)
        {
            EnsureReadable();
            return match == null ? _devices.Count : _devices.Count(match);
        }
    }

    /// <exception cref="InvalidOperationException">The file cannot be read right now (German message).</exception>
    public RemoteDevice? Find(string id)
    {
        lock (_gate)
        {
            EnsureReadable();
            return _devices.Find(d => string.Equals(d.Id, id, StringComparison.Ordinal)) is { } device ? Copy(device) : null;
        }
    }

    /// <summary>Stores a newly paired device (only after the host's confirmation, RemotePairing.Confirm). The name is
    /// cleaned; the key is copied.</summary>
    public void Add(RemoteDevice device)
    {
        var clean = Checked(device);
        lock (_gate)
        {
            EnsureReadable();
            if (_devices.Exists(d => d.Id == clean.Id)) throw new ArgumentException("Device id already exists.", nameof(device));
            // German like every host message the interface shows; English in src/ui/src/locales/en-host.ts.
            if (_devices.Count >= MaxDevices) throw new InvalidOperationException("Es sind schon 32 Geräte gekoppelt. Entferne zuerst ein Gerät.");
            Commit([.. _devices, clean]);
        }
    }

    /// <summary>Replaces the device with the same id (name, rights, data areas, layout …); false when it is not paired
    /// (any more).</summary>
    public bool Update(RemoteDevice device)
    {
        var clean = Checked(device);
        lock (_gate)
        {
            EnsureReadable();
            var index = _devices.FindIndex(d => d.Id == clean.Id);
            if (index < 0) return false;
            var next = _devices.ToList();
            next[index] = clean;
            Commit(next);
        }
        TellRights();
        return true;
    }

    /// <summary>Forgets a device: it can no longer sign in (its key is gone). A failed write throws and keeps the device,
    /// so the caller can report it and try again.</summary>
    public bool Remove(string id)
    {
        lock (_gate)
        {
            EnsureReadable();
            var next = _devices.Where(d => d.Id != id).ToList();
            if (next.Count == _devices.Count) return false;
            Commit(next);
        }
        TellRights();
        return true;
    }

    /// <summary>Forgets every device and deletes the file (also one that could not be read).</summary>
    public void RemoveAll()
    {
        lock (_gate)
        {
            // A list that could not be read held devices nobody here knows of.
            _untold |= _unreadable;
            Commit([]);
            _unreadable = false;
        }
        TellRights();
    }

    /// <summary>A device signed in: last seen now and the size it reported (for "size like the device"; an
    /// unusable one and a missing platform keep what was known, <see cref="Viewport.Known"/>). What it last
    /// said it runs as (<see cref="RemoteDevice.LastClient"/>) stays as it is.</summary>
    public void Touch(string id, DateTimeOffset now, Viewport? viewport = null) => Touch(id, now, viewport, keepClient: true, client: null);

    /// <summary>As <see cref="Touch(string, DateTimeOffset, Viewport?)"/>, and what the device said it runs as in its hello
    /// (<paramref name="client"/>, cleaned by <see cref="CleanClient"/>; null: a browser, which said nothing). For display
    /// and diagnosis only, never for a decision about rights.</summary>
    public void Touch(string id, DateTimeOffset now, Viewport? viewport, string? client) => Touch(id, now, viewport, keepClient: false, client);

    private void Touch(string id, DateTimeOffset now, Viewport? viewport, bool keepClient, string? client)
    {
        lock (_gate)
        {
            EnsureReadable();
            var index = _devices.FindIndex(d => d.Id == id);
            if (index < 0) return;
            var next = _devices.ToList();
            next[index] = next[index] with
            {
                LastSeen = now,
                LastViewport = Viewport.Known(viewport, next[index].LastViewport),
                LastClient = keepClient ? next[index].LastClient : CleanClient(client),
            };
            Commit(next);
        }
    }

    /// <summary>The EmberDeck app on this device got this Wi-Fi address of the PC over the cable
    /// (<see cref="RemoteDevice.AppLan"/>; "" for none). Only this field changes, so a change of the device's rights made
    /// meanwhile is never written back over. False when the device is not paired (any more).</summary>
    public bool SetAppLan(string id, string lan)
    {
        lock (_gate)
        {
            EnsureReadable();
            var index = _devices.FindIndex(d => d.Id == id);
            if (index < 0) return false;
            var clean = CleanAppLan(lan);
            if (_devices[index].AppLan == clean) return true;
            var next = _devices.ToList();
            next[index] = next[index] with { AppLan = clean };
            Commit(next);
            return true;
        }
    }

    /// <summary>A connected device showed its screen another way than known (turned, opened, <see cref="Viewport.Screen"/>):
    /// kept, so the preview knows both ways from then on. Only this field changes, and nothing is written when it is known
    /// already. False when the device is not paired (any more).</summary>
    public bool SetScreen(string id, Viewport? reported)
    {
        lock (_gate)
        {
            EnsureReadable();
            var index = _devices.FindIndex(d => d.Id == id);
            if (index < 0) return false;
            var before = _devices[index].LastViewport;
            if (Viewport.Usable(reported) is not { Screen: not null } now) return true;
            var known = (before ?? now) with { Screen = DeviceScreen.Known(now.Screen, before?.Screen) };
            if (known == before) return true;
            var next = _devices.ToList();
            next[index] = next[index] with { LastViewport = known };
            Commit(next);
            return true;
        }
    }

    /// <summary>"" or a private Wi-Fi address in EmberDeck's own form (<see cref="AndroidApp.ValidLan"/>); anything else
    /// is not known (null).</summary>
    private static string? CleanAppLan(string? lan) => lan is "" || (lan != null && AndroidApp.ValidLan(lan)) ? lan : null;

    /// <summary>Changes every paired device at once (one write: all or none), e.g. the one-time raise of the rights (F2).
    /// <paramref name="change"/> may not change a device's id; each result is cleaned like <see cref="Update"/>. Returns how
    /// many devices' rights changed (<see cref="SameRights"/>); nothing is written when none did.</summary>
    /// <param name="change">What each device becomes.</param>
    /// <param name="grantsVersion">The <see cref="GrantsVersion"/> the list has afterwards, in the same write; 0: as before.</param>
    /// <exception cref="InvalidOperationException">The file cannot be read right now (German message).</exception>
    public int ChangeAll(Func<RemoteDevice, RemoteDevice> change, int grantsVersion = 0)
    {
        ArgumentNullException.ThrowIfNull(change);
        var changed = 0;
        lock (_gate)
        {
            EnsureReadable();
            var next = new List<RemoteDevice>(_devices.Count);
            foreach (var device in _devices)
            {
                var clean = Checked(change(Copy(device)));
                if (clean.Id != device.Id) throw new ArgumentException("A change may not touch the device id.", nameof(change));
                if (!SameRights(clean, device)) changed++;
                next.Add(clean);
            }
            var reached = Math.Max(_grantsVersion, grantsVersion);
            if (changed > 0) Commit(next, reached);
            _grantsVersion = reached;
        }
        TellRights();
        return changed;
    }

    /// <summary>What a device said it runs as, fit to keep and show: only letters, digits, space, ".", "·" and "-", at most
    /// 40 characters; nothing left → null.</summary>
    public static string? CleanClient(string? text)
    {
        if (string.IsNullOrEmpty(text)) return null;
        var kept = new StringBuilder(ClientLimit);
        foreach (var c in text)
        {
            if (kept.Length >= ClientLimit) break;
            if (char.IsAsciiLetterOrDigit(c) || c is ' ' or '.' or '·' or '-') kept.Append(c);
        }
        var cleaned = kept.ToString().Trim();
        return cleaned.Length > 0 ? cleaned : null;
    }

    private const int ClientLimit = 40;

    /// <summary>Removes devices not seen for more than 90 days; the number removed.</summary>
    public int ExpireInactive(DateTimeOffset now)
    {
        int removed;
        lock (_gate)
        {
            EnsureReadable();
            var next = _devices.Where(d => now - d.LastSeen <= Inactivity).ToList();
            removed = _devices.Count - next.Count;
            if (removed > 0) Commit(next);
        }
        TellRights();
        return removed;
    }

    /// <summary>Writes <paramref name="next"/>, then makes it the current list. Called under the lock; whoever may take a right or
    /// a device away with it calls <see cref="TellRights"/> after the lock.</summary>
    private void Commit(List<RemoteDevice> next) => Commit(next, _grantsVersion);

    private void Commit(List<RemoteDevice> next, int grantsVersion)
    {
        Write(next, grantsVersion);
        _untold |= _devices.Exists(before => next.Find(d => d.Id == before.Id) is not { } now || !SameRights(now, before));
        _devices = next;
    }

    /// <summary>Raises <see cref="RightsChanged"/>, if a write gave a reason. Outside the lock.</summary>
    private void TellRights()
    {
        lock (_gate)
        {
            if (!_untold) return;
            _untold = false;
        }
        try { RightsChanged?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-devices", ex); }
    }

    /// <summary>Reads the file again if an earlier read failed for a passing reason; throws while it still fails, so an
    /// unread file is never answered as "no devices" or written over. Called under the lock.</summary>
    private void EnsureReadable()
    {
        if (!_unreadable) return;
        var (devices, unreadable, grantsVersion) = Read(_path);
        if (unreadable) throw new InvalidOperationException("Die Liste der gekoppelten Geräte ist gerade nicht lesbar. Bitte versuche es gleich noch einmal.");
        _devices = devices;
        _grantsVersion = Math.Max(_grantsVersion, grantsVersion);
        _unreadable = false;
    }

    private static RemoteDevice Copy(RemoteDevice device) => device with { Key = (byte[])device.Key.Clone() };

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
        // An all-zero key is a wiped one (a pending pairing answered twice), never a derived key.
        if (!device.Key.AsSpan().ContainsAnyExcept((byte)0)) throw new ArgumentException("A wiped device key cannot be stored.", nameof(device));
        if (device.Form is not ("phone" or "tablet")) throw new ArgumentException("Form is phone or tablet.", nameof(device));
        if (!Enum.IsDefined(device.Tier)) throw new ArgumentException("Unknown tier.", nameof(device));
        return device with
        {
            Name = CleanName(device.Name, DefaultName(device.Form)),
            Scopes = device.Scopes & KnownScopes,
            HaScripts = GrantsApply(device.Tier) && device.HaScripts,
            PcActions = GrantsApply(device.Tier) && device.PcActions,
            PcControl = GrantsApply(device.Tier) && device.PcControl,
            DiscordControl = GrantsApply(device.Tier) && device.DiscordControl,
            AgentApprovals = GrantsApply(device.Tier) && device.AgentApprovals,
            Files = GrantsApply(device.Tier) && device.Files,
            PhoneNotices = GrantsApply(device.Tier) && device.PhoneNotices,
            LayoutId = ValidLayoutId(device.LayoutId),
            InterfaceDesign = RemoteDevice.DesignOrNull(device.InterfaceDesign),
            PreferredOrientation = RemoteDevice.OrientationOrNull(device.PreferredOrientation),
            LastViewport = Viewport.Usable(device.LastViewport),
            LastClient = CleanClient(device.LastClient),
            AppLan = CleanAppLan(device.AppLan),
            Key = (byte[])device.Key.Clone(),
        };
    }

    /// <summary>The grants of their own (Home Assistant scripts, "PC-Aktionen", "PC-Steuerung", "Discord bedienen",
    /// "KI-Freigaben", "Dateien an den PC senden", "Mitteilungen dieses Handys zeigen") count only from "Bedienen" on; under "Nur ansehen" they are stored off, so they never come back by
    /// themselves with a later "Bedienen".</summary>
    public static bool GrantsApply(RemoteTier tier) => tier >= RemoteTier.Control;

    /// <summary>Whether two records of a device grant exactly the same: tier, data areas and every right of its own. Every
    /// check whether a live session still holds the stored rights (RemoteServer before each command,
    /// RemoteController.SetDevice) goes through here, so a new right is never forgotten in one of them;
    /// RemoteDefaultsTests flips every flag of <see cref="RemoteDevice"/> to keep this list whole.</summary>
    public static bool SameRights(RemoteDevice a, RemoteDevice b)
    {
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        return a.Tier == b.Tier && a.Scopes == b.Scopes && a.HaScripts == b.HaScripts && a.PcActions == b.PcActions
            && a.PcControl == b.PcControl && a.DiscordControl == b.DiscordControl && a.AgentApprovals == b.AgentApprovals
            && a.Files == b.Files && a.PhoneNotices == b.PhoneNotices;
    }

    /// <summary>Whether <paramref name="device"/>, as its session knew it, is still paired with exactly these rights. A list
    /// that cannot be read allows nothing.</summary>
    public bool Holds(RemoteDevice device)
    {
        ArgumentNullException.ThrowIfNull(device);
        try { return Find(device.Id) is { } stored && SameRights(stored, device); }
        catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException) { return false; }
    }

    /// <summary>The name of a device that sent none.</summary>
    public static string DefaultName(string form) => form == "tablet" ? "Tablet" : Loc.T("Handy", "Phone");

    private static string? ValidLayoutId(string? id) =>
        id is { Length: > 0 and <= 64 } && id.All(c => c is > ' ' and <= '~') ? id : null;

    private static string TierText(RemoteTier tier) => tier switch { RemoteTier.Control => "control", RemoteTier.Launch => "launch", _ => "view" };
    private static RemoteTier? ParseTier(string? text) => text switch { "view" => RemoteTier.View, "control" => RemoteTier.Control, "launch" => RemoteTier.Launch, _ => null };

    /// <summary>Writes <paramref name="devices"/> completely or not at all (called under the lock). No devices → no file.</summary>
    private void Write(List<RemoteDevice> devices, int grantsVersion)
    {
        if (devices.Count == 0)
        {
            if (File.Exists(_path)) File.Delete(_path);
            return;
        }
        var list = new JsonArray();
        foreach (var d in devices)
            list.Add(new JsonObject
            {
                ["id"] = d.Id,
                ["name"] = d.Name,
                ["form"] = d.Form,
                ["tier"] = TierText(d.Tier),
                ["scopes"] = (int)d.Scopes,
                ["haScripts"] = d.HaScripts,
                ["pcActions"] = d.PcActions,
                ["pcControl"] = d.PcControl,
                ["discordControl"] = d.DiscordControl,
                ["agentApprovals"] = d.AgentApprovals,
                ["files"] = d.Files,
                ["phoneNotices"] = d.PhoneNotices,
                ["layoutId"] = d.LayoutId,
                ["interfaceDesign"] = d.InterfaceDesign,
                ["preferredOrientation"] = d.PreferredOrientation,
                ["lastViewport"] = d.LastViewport is { } v ? new JsonObject { ["w"] = v.W, ["h"] = v.H, ["dpr"] = v.Dpr, ["platform"] = v.Platform, ["screen"] = v.Screen?.ToJson() } : null,
                ["lastClient"] = d.LastClient,
                ["appLan"] = d.AppLan,
                ["key"] = RemoteCrypto.B64Url(d.Key),
                ["pairedAt"] = d.PairedAt,
                ["lastSeen"] = d.LastSeen,
            });
        var plain = Encoding.UTF8.GetBytes(new JsonObject { ["version"] = 1, ["grantsVersion"] = grantsVersion, ["devices"] = list }.ToJsonString());
        try { AtomicFile.WriteAllBytes(_path, ProtectedData.Protect(plain, Entropy, DataProtectionScope.CurrentUser)); }
        finally { CryptographicOperations.ZeroMemory(plain); }
    }

    /// <summary>
    /// Reads the file. Missing → no devices. Cannot be opened right now (sharing violation, access) → no devices and
    /// <c>Unreadable</c>, the file stays as it is. Cannot be decrypted or parsed (another user or PC, damage, too large) →
    /// moved aside as "&lt;file&gt;.broken" and no devices; if it cannot be moved, it counts as unreadable (tried again
    /// later, never written over). Only the error's type and code are logged, never a name, id or key.
    /// <c>GrantsVersion</c>: see <see cref="GrantsVersion"/>; 1 while unreadable (the next read raises it).
    /// </summary>
    private static (List<RemoteDevice> Devices, bool Unreadable, int GrantsVersion) Read(string path)
    {
        byte[] blob;
        try
        {
            if (!File.Exists(path)) return ([], false, RemoteConfig.CurrentGrantsVersion);
            blob = new FileInfo(path).Length > FileLimit ? [] : File.ReadAllBytes(path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Log.Error("remote-devices", ex);
            return ([], true, 1);
        }
        try
        {
            if (blob.Length == 0) throw new InvalidDataException();
            var plain = ProtectedData.Unprotect(blob, Entropy, DataProtectionScope.CurrentUser);
            try
            {
                if (JsonNode.Parse(plain, documentOptions: new() { MaxDepth = 8 }) is not JsonObject root
                    || root["version"] is not JsonValue version || !version.TryGetValue<int>(out var number) || number != 1
                    || root["devices"] is not JsonArray list) throw new InvalidDataException();
                var devices = new List<RemoteDevice>();
                foreach (var entry in list)
                    if (devices.Count < MaxDevices && entry is JsonObject item && Parse(item) is { } device && !devices.Exists(d => d.Id == device.Id))
                        devices.Add(device);
                var grants = root["grantsVersion"] is JsonValue grantsValue && grantsValue.TryGetValue<int>(out var said) && said >= 1 ? said
                    : list.Any(entry => entry is JsonObject item && item.ContainsKey("pcControl")) ? 2 : 1;
                return (devices, false, grants);
            }
            finally { CryptographicOperations.ZeroMemory(plain); }
        }
        catch (Exception ex) when (ex is CryptographicException or JsonException or InvalidDataException)
        {
            Log.Error("remote-devices-broken", ex);
            try
            {
                File.Move(path, path + ".broken", true);
                return ([], false, RemoteConfig.CurrentGrantsVersion);
            }
            catch (Exception move) when (move is IOException or UnauthorizedAccessException)
            {
                Log.Error("remote-devices-broken", move);
                return ([], true, 1);
            }
        }
    }

    /// <summary>One stored device, or null when an entry is not usable (it is then left out, the others stay).</summary>
    private static RemoteDevice? Parse(JsonObject item)
    {
        string? Text(string key) => item[key] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
        var id = Text("id");
        var form = Text("form");
        if (!ValidId(id) || form is not ("phone" or "tablet") || ParseTier(Text("tier")) is not { } tier
            || !RemoteCrypto.TryFromB64Url(Text("key"), KeyBytes, out var key) || !key.AsSpan().ContainsAnyExcept((byte)0)
            || item["scopes"] is not JsonValue scopesValue || !scopesValue.TryGetValue<int>(out var scopes)
            || item["pairedAt"] is not JsonValue pairedValue || !pairedValue.TryGetValue<DateTimeOffset>(out var pairedAt)
            || item["lastSeen"] is not JsonValue seenValue || !seenValue.TryGetValue<DateTimeOffset>(out var lastSeen)) return null;
        Viewport? viewport = null;
        if (item["lastViewport"] is JsonObject v && v["w"] is JsonValue w && w.TryGetValue<int>(out var width) && v["h"] is JsonValue h
            && h.TryGetValue<int>(out var height) && v["dpr"] is JsonValue r && r.TryGetValue<double>(out var dpr))
            viewport = Viewport.Usable(new Viewport(width, height, dpr)
            {
                Platform = v["platform"] is JsonValue p && p.TryGetValue<string>(out var platform) ? platform : null,
                Screen = DeviceScreen.Parse(v["screen"]),
            });
        // Only a real true, and only from "Bedienen" on (GrantsApply). A file written before "PC-Aktionen" existed has no
        // such field: off, as for a new device (R42).
        bool Granted(string field) => GrantsApply(tier) && item[field] is JsonValue grant && grant.TryGetValue<bool>(out var allowed) && allowed;
        return new RemoteDevice(id!, CleanName(Text("name"), DefaultName(form)), form, tier, (RemoteScopes)scopes & KnownScopes, Granted("haScripts"),
            ValidLayoutId(Text("layoutId")), viewport, key, pairedAt, lastSeen)
        {
            PcActions = Granted("pcActions"), PcControl = Granted("pcControl"), DiscordControl = Granted("discordControl"), AgentApprovals = Granted("agentApprovals"),
            Files = Granted("files"), PhoneNotices = Granted("phoneNotices"),
            InterfaceDesign = RemoteDevice.DesignOrNull(Text("interfaceDesign")),
            PreferredOrientation = RemoteDevice.OrientationOrNull(Text("preferredOrientation")),
            LastClient = CleanClient(Text("lastClient")),
            AppLan = CleanAppLan(Text("appLan")),
        };
    }
}
