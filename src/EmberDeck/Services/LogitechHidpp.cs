using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace EmberDeck.Services;

/// <summary>
/// Battery of Logitech devices through their HID++ 2.0 protocol: LIGHTSPEED, Unifying and Bolt receivers (paired devices
/// 1–6) and devices on a cable or Bluetooth (index 0xFF). EmberDeck only asks the battery and name features (0x1004
/// unified battery, 0x1000 battery status, 0x1001 battery voltage, 0x0005 name and type) on the vendor collection that
/// Logitech's own software uses as well; it never writes settings. Requests carry their own software id, so answers to
/// other programs are ignored. A device that sleeps does not answer and keeps its last known value, marked as not connected.
/// </summary>
public sealed class LogitechHidppProvider : IBatteryProvider, IDisposable
{
    public string Name => "Logitech HID++";
    internal const ushort Vendor = 0x046D;
    private const byte LongReport = 0x11, SoftwareId = 0x0B;
    private readonly Dictionary<string, BatteryDevice> _last = [];
    private readonly Dictionary<string, (byte Battery, ushort Feature, byte Name, string Title, string Type)> _features = [];

    public async Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token)
    {
        var result = new List<BatteryDevice>();
        foreach (var path in HidDevices.Paths())
        {
            token.ThrowIfCancellationRequested();
            using var device = HidDevices.Open(path, Vendor);
            if (device == null || device.VendorId != Vendor || !device.IsHidppLong) continue;
            var answered = false;
            var indices = new List<byte> { 0xFF };
            // Receivers address their paired devices as 1–6; a device on a cable or Bluetooth answers as 0xFF.
            if (await device.RootFeatureAsync(0xFF, 0x0000, token) == null) indices = [1, 2, 3, 4, 5, 6];
            foreach (var index in indices)
            {
                var key = $"{device.ProductId:x4}:{index}";
                var reading = await ReadDeviceAsync(device, index, key, FeatureKey(path, key), token);
                if (reading != null) { answered = true; result.Add(reading); _last[key] = reading; }
                else if (_last.TryGetValue(key, out var old)) result.Add(old with { Connected = false });
                if (indices.Count > 1 && reading == null && index > 1 && !_last.Keys.Any(k => k.StartsWith($"{device.ProductId:x4}:", StringComparison.Ordinal))) break;
            }
            if (!answered && !result.Any(r => r.Id.StartsWith($"hidpp:{device.ProductId:x4}", StringComparison.Ordinal)))
                unsupported.Add(new(device.Product ?? $"Logitech {device.ProductId:X4}", "Antwortet nicht über HID++ (schläft, ausgeschaltet oder eigenes Protokoll)."));
        }
        foreach (var name in HidDevices.OtherWirelessProducts()) unsupported.Add(new(name, "Herstellereigenes Protokoll, Akkustand nicht lesbar."));
        return result;
    }

    /// <summary>Feature indices belong to the device in that receiver slot on that receiver (HID path): a device swapped
    /// into the same slot, or a second receiver of the same type, does not reuse them.</summary>
    internal static string FeatureKey(string path, string key) => key + "@" + PeripheralBatteryService.StableId(path.ToLowerInvariant());

    private async Task<BatteryDevice?> ReadDeviceAsync(HidDevice device, byte index, string key, string featureKey, CancellationToken token)
    {
        if (!_features.TryGetValue(featureKey, out var known))
        {
            byte battery = 0; ushort feature = 0;
            foreach (var id in new ushort[] { 0x1004, 0x1000, 0x1001 })
            {
                var found = await device.RootFeatureAsync(index, id, token);
                if (found == null) return null; // nothing paired here / asleep
                if (found.Value != 0) { battery = found.Value; feature = id; break; }
            }
            if (feature == 0) return null;
            var nameIndex = await device.RootFeatureAsync(index, 0x0005, token) ?? 0;
            var (title, type) = nameIndex != 0 ? await NameAsync(device, index, nameIndex, token) : (null, "other");
            known = (battery, feature, nameIndex, title ?? device.Product ?? "Logitech", type);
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
            default:
                {
                    var status = await device.CallAsync(index, feature, 0, [], token);
                    return status == null ? null : VoltageBattery(status);
                }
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

    public void Dispose() { }
}

/// <summary>One opened HID collection (shared read/write, overlapped) with HID++ request/answer helpers.</summary>
public sealed class HidDevice : IDisposable
{
    private readonly SafeFileHandle _handle;
    private readonly FileStream _stream;
    public ushort VendorId { get; }
    public ushort ProductId { get; }
    public string? Product { get; }
    public bool IsHidppLong { get; }
    private readonly int _inputLength, _outputLength;

    internal HidDevice(SafeFileHandle handle, ushort vendor, ushort product, string? name, ushort usagePage, ushort usage, int input, int output)
    {
        _handle = handle; VendorId = vendor; ProductId = product; Product = name; _inputLength = input; _outputLength = output;
        IsHidppLong = output == 20 && ((usagePage == 0xFF00 && usage == 0x0002) || (usagePage == 0xFF43 && usage == 0x0202));
        _stream = new FileStream(handle, FileAccess.ReadWrite, 1, isAsync: true);
    }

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
        var request = new byte[_outputLength];
        request[0] = 0x11; request[1] = index; request[2] = feature; request[3] = (byte)((function << 4) | 0x0B);
        Array.Copy(parameters, 0, request, 4, Math.Min(parameters.Length, 16));
        using var wait = CancellationTokenSource.CreateLinkedTokenSource(token);
        wait.CancelAfter(TimeSpan.FromMilliseconds(250));
        try
        {
            await _stream.WriteAsync(request, wait.Token);
            var buffer = new byte[Math.Max(_inputLength, 20)];
            while (true)
            {
                var read = await _stream.ReadAsync(buffer.AsMemory(0, _inputLength), wait.Token);
                if (read < 7 || buffer[1] != index) continue;
                if (Hidpp.IsError(buffer, feature, request[3])) return null;
                if (buffer[0] == 0x11 && buffer[2] == feature && buffer[3] == request[3]) return buffer[4..20];
            }
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested) { return null; }
        catch (IOException) { return null; }
    }

    public void Dispose() { _stream.Dispose(); _handle.Dispose(); }
}

internal static class Hidpp
{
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

    /// <summary>Opens a HID collection for reading and writing. With <paramref name="vendor"/>, the vendor is checked first
    /// on a handle without access rights, so devices of other vendors are never opened for I/O.</summary>
    public static HidDevice? Open(string path, ushort? vendor = null)
    {
        if (vendor != null)
        {
            using var probe = CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); // no access: attributes only
            var found = new Attributes { Size = Marshal.SizeOf<Attributes>() };
            if (probe.IsInvalid || !HidD_GetAttributes(probe, ref found) || found.VendorID != vendor) return null;
        }
        var handle = CreateFile(path, 0xC0000000, 3, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero); // read/write, share read/write, open existing, overlapped
        if (handle.IsInvalid) { handle.Dispose(); return null; }
        try
        {
            var attributes = new Attributes { Size = Marshal.SizeOf<Attributes>() };
            if (!HidD_GetAttributes(handle, ref attributes) || !HidD_GetPreparsedData(handle, out var data)) { handle.Dispose(); return null; }
            Caps caps;
            try { if (HidP_GetCaps(data, out caps) != 0x00110000) { handle.Dispose(); return null; } }
            finally { HidD_FreePreparsedData(data); }
            if (caps.OutputReportByteLength == 0 || caps.InputReportByteLength == 0) { handle.Dispose(); return null; }
            return new HidDevice(handle, attributes.VendorID, attributes.ProductID, ProductString(handle), caps.UsagePage, caps.Usage, caps.InputReportByteLength, caps.OutputReportByteLength);
        }
        catch (Exception ex) when (ex is IOException or ArgumentException or UnauthorizedAccessException) { handle.Dispose(); return null; }
    }

    /// <summary>Vendor, product, feature report length and name of a HID collection, read on a handle without access rights
    /// (no I/O is possible on it). Null when the collection cannot be read.</summary>
    public static (ushort Vendor, ushort Product, int FeatureLength, string? Name)? Probe(string path)
    {
        using var handle = CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
        if (handle.IsInvalid) return null;
        var attributes = new Attributes { Size = Marshal.SizeOf<Attributes>() };
        if (!HidD_GetAttributes(handle, ref attributes) || !HidD_GetPreparsedData(handle, out var data)) return null;
        try { return HidP_GetCaps(data, out var caps) == 0x00110000 ? (attributes.VendorID, attributes.ProductID, caps.FeatureReportByteLength, ProductString(handle)) : null; }
        finally { HidD_FreePreparsedData(data); }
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
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
}
