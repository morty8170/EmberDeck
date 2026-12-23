using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace EmberDeck.Services;

/// <summary>
/// Battery of Logitech devices through their HID++ 2.0 protocol: LIGHTSPEED, Unifying and Bolt receivers (paired devices
/// 1–6) and devices on a cable or Bluetooth (index 0xFF). EmberDeck only asks the battery and name features (0x1004
/// unified battery, 0x1000 battery status, 0x1001 battery voltage, 0x1F20 headset ADC, 0x0005 name and type) on the vendor collection that
/// Logitech's own software uses as well. The questions are output reports, but none of them changes a setting. Requests carry their own software id, so answers to
/// other programs are ignored. A device that sleeps does not answer and keeps its last known value, marked as not connected.
/// Asked seldom (<see cref="ReceiverSchedule"/>), and not at all while Windows has a value for a directly connected device.
/// </summary>
internal sealed class LogitechHidppProvider(IHidAccess? hid = null, Func<DateTimeOffset>? now = null) : ICommandBatteryProvider
{
    private readonly IHidAccess _hid = hid ?? HidDevices.Access;
    private readonly ReceiverSchedule _schedule = new(now ?? (() => DateTimeOffset.UtcNow));
    // Per receiver (HID path) the devices of its slots, and a pace of its own for a slot that fell silent while others answer.
    private readonly Dictionary<string, SortedDictionary<byte, BatteryDevice>> _found = [];
    private readonly ReceiverSchedule _slots = new(now ?? (() => DateTimeOffset.UtcNow));
    private static string Slot(string path, byte index) => path + "#" + index;
    public string Name => "Logitech HID++";
    internal const ushort Vendor = 0x046D;
    private readonly Dictionary<string, BatteryDevice> _last = [];
    private readonly Dictionary<string, (byte Battery, ushort Feature, byte Name, string Title, string Type)> _features = [];

    internal static bool HidppLong(HidCollection c) =>
        c.Vendor == Vendor && c.Output == 20 && ((c.UsagePage == 0xFF00 && c.Usage == 0x0002) || (c.UsagePage == 0xFF43 && c.Usage == 0x0202));
    /// <summary>Logitech's receivers have the product ids C5xx. Several devices can be behind one, so a value Windows has
    /// for the receiver would not say which of them it belongs to.</summary>
    private static bool Receiver(HidCollection c) => (c.Product & 0xFF00) == 0xC500;

    public Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token) => ReadAsync(new(true, [], Force: true), unsupported, token);
    public async Task<IReadOnlyList<BatteryDevice>> ReadAsync(BatteryQuery query, List<UnsupportedDevice> unsupported, CancellationToken token)
    {
        var result = new List<BatteryDevice>();
        var collections = _hid.List(Vendor).Where(HidppLong).ToList();
        _schedule.Present(collections.Select(c => c.Path).ToHashSet());
        _slots.Present(collections.SelectMany(c => new byte[] { 0xFF, 1, 2, 3, 4, 5, 6 }.Select(i => Slot(c.Path, i))).ToHashSet());
        if (query.Woken) { _schedule.Wake(); _slots.Wake(); }
        var adopted = new HashSet<string>();
        foreach (var collection in collections)
        {
            token.ThrowIfCancellationRequested();
            if (!Receiver(collection) && query.Windows(collection.Container) is { } windows)
            {
                _found.Remove(collection.Path);
                // One device can have several such collections.
                if (BatteryQuery.Adopt(windows, $"hidpp:{collection.Product:x4}:255") is { } own && adopted.Add(windows.Id)) result.Add(own);
                continue;
            }
            if (!query.Ask) continue;
            if (_schedule.Due(collection.Path, query))
            {
                var found = new SortedDictionary<byte, BatteryDevice>();
                await AskAsync(collection, null, found, token);
                if (found.Values.Any(d => d.Connected)) _schedule.Answered(collection.Path); else _schedule.Silent(collection.Path);
                _found[collection.Path] = found;
                Note(collection.Path, found, found.Keys);
            }
            // The mouse answers, the keyboard on the same receiver sleeps: only the keyboard is asked again sooner.
            else if (_found.TryGetValue(collection.Path, out var found) && found.Values.Any(d => d.Connected)
                && found.Where(s => !s.Value.Connected && _slots.Due(Slot(collection.Path, s.Key), query)).Select(s => s.Key).ToList() is { Count: > 0 } silent)
            {
                await AskAsync(collection, silent, found, token);
                Note(collection.Path, found, silent);
            }
            if (_found.TryGetValue(collection.Path, out var known) && known.Count > 0) result.AddRange(known.Values);
            else unsupported.Add(new(collection.Name ?? $"Logitech {collection.Product:X4}", "Antwortet nicht über HID++ (schläft, ausgeschaltet oder eigenes Protokoll)."));
        }
        return result;
    }

    private void Note(string path, SortedDictionary<byte, BatteryDevice> found, IEnumerable<byte> asked)
    {
        foreach (var index in asked.ToList())
            if (found[index].Connected) _slots.Answered(Slot(path, index)); else _slots.Silent(Slot(path, index));
    }

    /// <summary>Asks these slots of a receiver (null: looks through all of them) and puts what they say into <paramref name="found"/>.</summary>
    private async Task AskAsync(HidCollection collection, IReadOnlyList<byte>? slots, SortedDictionary<byte, BatteryDevice> found, CancellationToken token)
    {
        try
        {
            using var channel = _hid.Open(collection);
            var device = channel == null ? null : new HidDevice(channel, collection);
            if (slots == null) await ReadSlotsAsync(ReadAsync, token);
            else foreach (var index in slots) await ReadAsync(index);

            async Task<BatteryDevice?> ReadAsync(byte index)
            {
                var key = $"{collection.Product:x4}:{index}";
                var featureKey = FeatureKey(collection.Path, key);
                BatteryDevice? reading = null;
                try { if (device != null) reading = await ReadDeviceAsync(device, index, key, featureKey, token); }
                // Unplugged while asked, held by another program, refused by Windows: this device only.
                catch (Exception ex) when (ex is not OutOfMemoryException && !token.IsCancellationRequested) { Log.Warn("battery-hidpp", ex); device = null; }
                if (reading != null) _last[featureKey] = reading;
                else if (_last.TryGetValue(featureKey, out var old)) reading = old with { Connected = false };
                if (reading != null) found[index] = reading;
                return reading;
            }
        }
        catch (Exception ex) when (ex is not OutOfMemoryException && !token.IsCancellationRequested) { Log.Warn("battery-hidpp", ex); }
    }

    /// <summary>Some receivers answer the root request themselves but have no battery. Only a battery response
    /// identifies a direct device. Do not stop at empty slots: an unpaired or sleeping device can precede a live one.</summary>
    internal static async Task<List<BatteryDevice>> ReadSlotsAsync(Func<byte, Task<BatteryDevice?>> read, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        if (await read(0xFF) is { } direct) return [direct];
        var paired = new List<BatteryDevice>();
        for (byte slot = 1; slot <= 6; slot++)
        {
            token.ThrowIfCancellationRequested();
            if (await read(slot) is { } device) paired.Add(device);
        }
        return paired;
    }

    /// <summary>Feature indices belong to the device in that receiver slot on that receiver (HID path): a device swapped
    /// into the same slot, or a second receiver of the same type, does not reuse them.</summary>
    internal static string FeatureKey(string path, string key) => key + "@" + PeripheralBatteryService.StableId(path.ToLowerInvariant());

    private async Task<BatteryDevice?> ReadDeviceAsync(HidDevice device, byte index, string key, string featureKey, CancellationToken token)
    {
        if (!_features.TryGetValue(featureKey, out var known))
        {
            byte battery = 0; ushort feature = 0;
            foreach (var id in new ushort[] { 0x1004, 0x1000, 0x1001, 0x1F20 })
            {
                var found = await device.RootFeatureAsync(index, id, token);
                if (found == null) return null; // nothing paired here / asleep
                if (found.Value != 0) { battery = found.Value; feature = id; break; }
            }
            if (feature == 0) return null;
            var nameIndex = await device.RootFeatureAsync(index, 0x0005, token) ?? 0;
            var (title, type) = nameIndex != 0 ? await NameAsync(device, index, nameIndex, token) : (null, "other");
            title ??= device.Product ?? "Logitech";
            if (type == "other") type = PeripheralBatteryService.TypeFromText(title);
            known = (battery, feature, nameIndex, title, type);
            _features[featureKey] = known;
        }
        var level = await BatteryAsync(device, index, known.Battery, known.Feature, token);
        // No answer: asleep or another device now; the features are asked again next time.
        if (level == null) { _features.Remove(featureKey); return null; }
        return new($"hidpp:{key}", known.Title, known.Type, index == 0xFF ? "usb" : "receiver", level.Value.Level, level.Value.Charging, true, Name, level.Value.Approximate);
    }

    private static async Task<(string? Name, string Type)> NameAsync(HidDevice device, byte index, byte feature, CancellationToken token)
    {
        var count = await device.CallAsync(index, feature, 0, [], token);
        if (count == null || count[0] is 0 or > 64) return (null, "other");
        var chars = new List<byte>();
        while (chars.Count < count[0])
        {
            var part = await device.CallAsync(index, feature, 1, [(byte)chars.Count], token);
            if (part == null) break;
            chars.AddRange(part.TakeWhile(b => b != 0).Take(count[0] - chars.Count));
            if (part[0] == 0) break;
        }
        var typeAnswer = await device.CallAsync(index, feature, 2, [], token);
        var type = typeAnswer?[0] switch { 0 or 2 => "keyboard", 3 or 4 or 5 => "mouse", 8 => "headset", 10 or 11 or 12 or 17 => "controller", 14 => "speaker", _ => "other" };
        var name = System.Text.Encoding.UTF8.GetString(chars.ToArray()).Trim();
        return (name.Length == 0 ? null : name, type);
    }

    /// <summary>Reads the battery with the feature the device has.</summary>
    internal static async Task<(int Level, bool? Charging, bool Approximate)?> BatteryAsync(HidDevice device, byte index, byte feature, ushort id, CancellationToken token)
    {
        switch (id)
        {
            case 0x1004:
                {
                    var caps = await device.CallAsync(index, feature, 0, [], token);
                    var status = await device.CallAsync(index, feature, 1, [], token);
                    return status == null ? null : UnifiedBattery(status, caps);
                }
            case 0x1000:
                {
                    var status = await device.CallAsync(index, feature, 0, [], token);
                    if (status == null || status[0] > 100) return null;
                    // 0 discharging, 1 recharging, 2 almost full, 3 charged, 4 slow recharge.
                    return (status[0], status[2] is 1 or 2 or 4 ? true : status[2] is 0 or 3 ? false : null, false);
                }
            case 0x1001:
            case 0x1F20:
                {
                    var status = await device.CallAsync(index, feature, 0, [], token);
                    return status == null ? null : id == 0x1F20 ? AdcBattery(status) : VoltageBattery(status);
                }
            default: return null;
        }
    }

    /// <summary>0x1004 GetStatus: [0] state of charge %, [1] level flags, [2] charging state; capabilities [1] bit 1 tells
    /// whether the percentage is real. Without it only the level steps are known.</summary>
    internal static (int Level, bool? Charging, bool Approximate)? UnifiedBattery(byte[] status, byte[]? caps)
    {
        var percent = caps == null || (caps[1] & 0x02) != 0;
        bool? charging = status[2] switch { 1 or 2 => true, 0 or 3 => false, _ => null };
        if (percent && status[0] is > 0 and <= 100) return (status[0], charging, false);
        var level = status[1] switch { var f when (f & 0x08) != 0 => 100, var f when (f & 0x04) != 0 => 60, var f when (f & 0x02) != 0 => 25, var f when (f & 0x01) != 0 => 5, _ => -1 };
        return level < 0 ? null : (level, charging, true);
    }

    /// <summary>HID++ 0x1F20 GetADCMeasurement (e.g. Logitech gaming headsets): big-endian mV, then
    /// 1 discharging, 3 charging, 7 full. Only a voltage estimate is available. The flags differ from 0x1001.</summary>
    internal static (int Level, bool? Charging, bool Approximate)? AdcBattery(byte[] status)
    {
        if (status.Length < 3 || status[2] is not (1 or 3 or 7) || VoltageBattery(status) is not { } reading) return null;
        return (status[2] == 7 ? 100 : reading.Level, status[2] == 3, true);
    }

    /// <summary>0x1001 GetBatteryInfo: [0..1] voltage in mV, [2] flags (bit 7 = external power). The level is estimated
    /// from a lithium-ion discharge curve and marked as approximate.</summary>
    internal static (int Level, bool? Charging, bool Approximate)? VoltageBattery(byte[] status)
    {
        var millivolts = (status[0] << 8) | status[1];
        if (millivolts is < 3000 or > 4500) return null;
        int[] curve = [4186, 4067, 3989, 3922, 3859, 3811, 3778, 3751, 3726, 3698, 3672, 3646, 3620, 3591, 3557, 3511, 3449, 3395, 3329, 3216];
        var level = 100;
        for (var i = 0; i < curve.Length; i++) if (millivolts < curve[i]) level = 100 - (i + 1) * 5;
        return (Math.Clamp(level, 0, 100), (status[2] & 0x80) != 0, true);
    }
}

/// <summary>Wireless gear of other makers whose battery EmberDeck cannot read: only listed by name, never asked.</summary>
internal sealed class OtherWirelessProvider : IBatteryProvider
{
    public string Name => "HID";
    public Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token)
    {
        foreach (var name in HidDevices.OtherWirelessProducts()) unsupported.Add(new(name, "Herstellereigenes Protokoll, Akkustand nicht lesbar."));
        return Task.FromResult<IReadOnlyList<BatteryDevice>>([]);
    }
}

/// <summary>HID++ requests and answers on one opened collection.</summary>
internal sealed class HidDevice(IHidChannel channel, HidCollection collection)
{
    public string? Product => collection.Name;

    /// <summary>Root feature 0x0000 GetFeature: the index of <paramref name="feature"/> on that device (0 = the device
    /// does not have it), or null when nothing answers there.</summary>
    public async Task<byte?> RootFeatureAsync(byte index, ushort feature, CancellationToken token)
    {
        var answer = await CallAsync(index, 0x00, 0, [(byte)(feature >> 8), (byte)feature], token);
        return answer?[0];
    }

    /// <summary>Sends one HID++ 2.0 long request and waits up to 250 ms for its answer (matched by device index,
    /// feature index, function and EmberDeck's software id). Errors and silence give null.</summary>
    public async Task<byte[]?> CallAsync(byte index, byte feature, int function, byte[] parameters, CancellationToken token)
    {
        token.ThrowIfCancellationRequested(); // switched off meanwhile: nothing more is sent
        var request = new byte[collection.Output];
        request[0] = 0x11; request[1] = index; request[2] = feature; request[3] = (byte)((function << 4) | 0x0B);
        Array.Copy(parameters, 0, request, 4, Math.Min(parameters.Length, 16));
        using var wait = CancellationTokenSource.CreateLinkedTokenSource(token);
        wait.CancelAfter(TimeSpan.FromMilliseconds(250));
        try
        {
            await channel.WriteAsync(request, wait.Token);
            var buffer = new byte[Math.Max(collection.Input, 20)];
            while (true)
            {
                var read = await channel.ReadAsync(buffer, wait.Token);
                if (read == 0) return null;
                if (read < 7 || !Hidpp.MatchesIndex(index, buffer[1])) continue;
                if (Hidpp.IsError(buffer, feature, request[3])) return null;
                if (read >= 20 && buffer[0] == 0x11 && buffer[2] == feature && buffer[3] == request[3]) return buffer[4..20];
            }
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested) { return null; }
        catch (IOException) { return null; }
    }
}

internal static class Hidpp
{
    // Direct Bluetooth devices can reply as index 0x00 to a query addressed to 0xFF. Receiver slots remain exact.
    internal static bool MatchesIndex(byte request, byte reply) => request == reply || (request == 0xFF && reply == 0);

    /// <summary>HID++ 1.0 error [0x10, idx, 0x8F, sub-id, address, code] or 2.0 error [0x11, idx, 0xFF, feature, fn|sw, code]
    /// for our request.</summary>
    internal static bool IsError(byte[] report, byte feature, byte functionAndSoftware) =>
        (report[2] == 0x8F || report[2] == 0xFF) && report[3] == feature && report[4] == functionAndSoftware;
}

/// <summary>HID device enumeration through SetupAPI and the HID class driver (no administrator rights; keyboards and
/// mice themselves stay with Windows, only vendor collections can be opened).</summary>
internal static class HidDevices
{
    /// <summary>Vendors whose wireless gear speaks its own protocol (listed as "not readable" when they look wireless).</summary>
    private static readonly Dictionary<ushort, string> OtherVendors = new()
    {
        [0x1532] = "Razer", [0x1B1C] = "Corsair", [0x1038] = "SteelSeries", [0x0951] = "HyperX", [0x03F0] = "HyperX", [0x1E7D] = "ROCCAT",
        [0x0B05] = "ASUS", [0x10F5] = "Turtle Beach", [0x2F96] = "Turtle Beach", [0x3554] = "Wireless", [0x373B] = "Wireless", [0x25A7] = "Wireless",
    };

    public static List<string> Paths()
    {
        HidD_GetHidGuid(out var guid);
        var list = new List<string>();
        var set = SetupDiGetClassDevs(ref guid, IntPtr.Zero, IntPtr.Zero, 0x12); // DIGCF_PRESENT | DIGCF_DEVICEINTERFACE
        if (set == new IntPtr(-1)) return list;
        try
        {
            var data = new DeviceInterfaceData { Size = Marshal.SizeOf<DeviceInterfaceData>() };
            for (uint i = 0; i < 512 && SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref guid, i, ref data); i++)
            {
                SetupDiGetDeviceInterfaceDetail(set, ref data, IntPtr.Zero, 0, out var required, IntPtr.Zero);
                if (required is <= 0 or > 4096) continue;
                var detail = Marshal.AllocHGlobal(required);
                try
                {
                    Marshal.WriteInt32(detail, IntPtr.Size == 8 ? 8 : 6);
                    if (SetupDiGetDeviceInterfaceDetail(set, ref data, detail, required, out _, IntPtr.Zero) && Marshal.PtrToStringUni(detail + 4) is { } path) list.Add(path);
                }
                finally { Marshal.FreeHGlobal(detail); }
            }
        }
        finally { SetupDiDestroyDeviceInfoList(set); }
        return list;
    }

    /// <summary>The real devices of this PC (<see cref="IHidAccess"/>).</summary>
    internal static readonly IHidAccess Access = new WindowsHid();
    private sealed class WindowsHid : IHidAccess
    {
        public IReadOnlyList<HidCollection> List(params ushort[] vendors) =>
            Paths().Select(path => Probe(path, vendors)).OfType<HidCollection>().Select(c => c with { Container = Container(c.Path) }).ToList();

        public IHidChannel? Open(HidCollection wanted)
        {
            var handle = CreateFile(wanted.Path, 0xC0000000, 3, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero); // read/write, share read/write, open existing, overlapped
            // Looked at again on the opened handle: another device can sit at this path by now.
            if (handle.IsInvalid || Read(handle, wanted.Path, [wanted.Vendor]) is not { } found || found with { Name = wanted.Name, Container = wanted.Container } != wanted) { handle.Dispose(); return null; }
            try { return new Channel(handle, wanted.Input); }
            catch (Exception ex) when (ex is IOException or ArgumentException or UnauthorizedAccessException) { handle.Dispose(); return null; }
        }
    }
    private sealed class Channel(SafeFileHandle handle, int input) : IHidChannel
    {
        private readonly FileStream _stream = new(handle, FileAccess.ReadWrite, 1, isAsync: true);
        public Task WriteAsync(byte[] report, CancellationToken token) => _stream.WriteAsync(report, token).AsTask();
        public Task<int> ReadAsync(byte[] buffer, CancellationToken token) => _stream.ReadAsync(buffer.AsMemory(0, Math.Min(input, buffer.Length)), token).AsTask();
        public void Dispose() { _stream.Dispose(); handle.Dispose(); }
    }

    /// <summary>A HID collection of one of these vendors, read on a handle without access rights (no I/O is possible on it).
    /// Null for other vendors and when the collection cannot be read.</summary>
    public static HidCollection? Probe(string path, params ushort[] vendors)
    {
        using var handle = CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
        return handle.IsInvalid ? null : Read(handle, path, vendors);
    }

    private static HidCollection? Read(SafeFileHandle handle, string path, ushort[] vendors)
    {
        var attributes = new Attributes { Size = Marshal.SizeOf<Attributes>() };
        if (!HidD_GetAttributes(handle, ref attributes) || !vendors.Contains(attributes.VendorID) || !HidD_GetPreparsedData(handle, out var data)) return null;
        try
        {
            return HidP_GetCaps(data, out var caps) == 0x00110000 ? new(path, attributes.VendorID, attributes.ProductID, caps.UsagePage, caps.Usage,
                caps.InputReportByteLength, caps.OutputReportByteLength, caps.FeatureReportByteLength, ProductString(handle)) : null;
        }
        finally { HidD_FreePreparsedData(data); }
    }

    internal static readonly Guid PcContainer = new("00000000-0000-0000-ffff-ffffffffffff");
    /// <summary>Windows' id of the physical device behind a HID path (device container), the same one its own battery values
    /// are listed under; null when Windows does not say.</summary>
    internal static string? Container(string path)
    {
        var instanceKey = new PropertyKey { Category = new("78c34fc8-104a-4aca-9ea4-524d52996e57"), Id = 256 }; // DEVPKEY_Device_InstanceId
        var containerKey = new PropertyKey { Category = new("8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c"), Id = 2 }; // DEVPKEY_Device_ContainerId
        var text = new byte[1024];
        var size = (uint)text.Length;
        if (CM_Get_Device_Interface_PropertyW(path, ref instanceKey, out _, text, ref size, 0) != 0) return null;
        var instance = System.Text.Encoding.Unicode.GetString(text, 0, (int)size).TrimEnd('\0');
        if (CM_Locate_DevNodeW(out var node, instance, 0) != 0) return null;
        var id = new byte[16];
        size = 16;
        if (CM_Get_DevNode_PropertyW(node, ref containerKey, out _, id, ref size, 0) != 0 || size != 16) return null;
        var container = new Guid(id);
        // The empty id and the PC's own container stand for no single device.
        return container == Guid.Empty || container == PcContainer ? null : container.ToString("D");
    }

    /// <summary>Names of wireless-looking devices of other gaming vendors, read without opening them for I/O. Razer
    /// products on the battery allowlist are left out; <see cref="RazerBatteryProvider"/> reports them.</summary>
    public static IEnumerable<string> OtherWirelessProducts()
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var path in Paths())
        {
            using var handle = CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); // no access: attributes and strings only
            if (handle.IsInvalid) continue;
            var attributes = new Attributes { Size = Marshal.SizeOf<Attributes>() };
            if (!HidD_GetAttributes(handle, ref attributes) || !OtherVendors.TryGetValue(attributes.VendorID, out var vendor)) continue;
            if (attributes.VendorID == RazerBatteryProvider.Vendor && RazerBatteryProvider.Models.ContainsKey(attributes.ProductID)) continue;
            if (ReceiverBatteryProvider.KeyboardReceiver(attributes.VendorID, attributes.ProductID)) continue;
            var product = ProductString(handle);
            if (product == null || !System.Text.RegularExpressions.Regex.IsMatch(product, "wireless|receiver|dongle|2\\.4|hyperspeed|slipstream|lightspeed", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) continue;
            names.Add(product.StartsWith(vendor, StringComparison.OrdinalIgnoreCase) || vendor == "Wireless" ? product : vendor + " " + product);
        }
        return names;
    }

    private static string? ProductString(SafeFileHandle handle)
    {
        var buffer = new byte[256];
        if (!HidD_GetProductString(handle, buffer, buffer.Length)) return null;
        var text = System.Text.Encoding.Unicode.GetString(buffer).TrimEnd('\0').Trim();
        return text.Length == 0 ? null : text.Length > 80 ? text[..80] : text;
    }

    [StructLayout(LayoutKind.Sequential)] private struct DeviceInterfaceData { public int Size; public Guid ClassGuid; public int Flags; public IntPtr Reserved; }
    [StructLayout(LayoutKind.Sequential)] private struct Attributes { public int Size; public ushort VendorID, ProductID, VersionNumber; }
    [StructLayout(LayoutKind.Sequential)]
    private struct Caps
    {
        public ushort Usage, UsagePage, InputReportByteLength, OutputReportByteLength, FeatureReportByteLength;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 17)] public ushort[] Reserved;
        public ushort NumberLinkCollectionNodes, NumberInputButtonCaps, NumberInputValueCaps, NumberInputDataIndices, NumberOutputButtonCaps, NumberOutputValueCaps,
            NumberOutputDataIndices, NumberFeatureButtonCaps, NumberFeatureValueCaps, NumberFeatureDataIndices;
    }
    [DllImport("hid.dll")] private static extern void HidD_GetHidGuid(out Guid guid);
    [DllImport("hid.dll", SetLastError = true)] private static extern bool HidD_GetAttributes(SafeFileHandle handle, ref Attributes attributes);
    [DllImport("hid.dll", SetLastError = true)] private static extern bool HidD_GetPreparsedData(SafeFileHandle handle, out IntPtr data);
    [DllImport("hid.dll")] private static extern bool HidD_FreePreparsedData(IntPtr data);
    [DllImport("hid.dll")] private static extern int HidP_GetCaps(IntPtr data, out Caps caps);
    [DllImport("hid.dll", SetLastError = true)] private static extern bool HidD_GetProductString(SafeFileHandle handle, byte[] buffer, int length);
    [DllImport("setupapi.dll", SetLastError = true)] private static extern IntPtr SetupDiGetClassDevs(ref Guid guid, IntPtr enumerator, IntPtr parent, uint flags);
    [DllImport("setupapi.dll", SetLastError = true)] private static extern bool SetupDiEnumDeviceInterfaces(IntPtr set, IntPtr info, ref Guid guid, uint index, ref DeviceInterfaceData data);
    [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr set, ref DeviceInterfaceData data, IntPtr detail, int size, out int required, IntPtr info);
    [DllImport("setupapi.dll")] private static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);
    [StructLayout(LayoutKind.Sequential)] private struct PropertyKey { public Guid Category; public uint Id; }
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] private static extern uint CM_Get_Device_Interface_PropertyW(string path, ref PropertyKey key, out uint type, [Out] byte[] buffer, ref uint size, uint flags);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] private static extern uint CM_Locate_DevNodeW(out uint node, string instance, uint flags);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] private static extern uint CM_Get_DevNode_PropertyW(uint node, ref PropertyKey key, out uint type, [Out] byte[] buffer, ref uint size, uint flags);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
}
