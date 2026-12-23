using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace EmberDeck.Services;

/// <summary>
/// Battery of wireless Razer mice through the 90-byte feature reports of Razer's device protocol. Razer documents no
/// battery interface; the report layout follows public protocol descriptions (facts only, no code taken over).
/// Guard rails:
/// - only products on <see cref="Models"/> are ever asked; every other Razer device stays untouched;
/// - only the two query commands "battery level" (class 0x07, id 0x80) and "charging" (0x07, 0x84) are sent, never a
///   command that changes a setting;
/// - the collection is opened without read or write access (feature reports need none), so the mouse input that
///   Windows holds is never touched;
/// - a level counts only when two readings in a row agree;
/// - asked seldom, and left alone for 15 minutes after three failed rounds (<see cref="ReceiverSchedule"/>); not asked at
///   all while Windows has a value for the mouse;
/// - all HID calls run on one dedicated thread with a hard time limit, so a hanging driver cannot hold the read.
/// Not tried with real devices (no test hardware); see BUGS.md.
/// </summary>
internal sealed class RazerBatteryProvider : ICommandBatteryProvider
{
    public string Name => "Razer";
    internal const ushort Vendor = 0x1532;
    internal const int ReportLength = 91; // report id 0 + 90 bytes

    /// <summary>Wireless mice with their transaction id (it differs between product generations). Wired and wireless ids
    /// of one mouse share a name, so a mouse on its charging cable stays one entry.</summary>
    internal static readonly IReadOnlyDictionary<ushort, (string Name, byte Transaction)> Models = new Dictionary<ushort, (string, byte)>
    {
        [0x0072] = ("Razer Mamba Wireless", 0x3F), [0x0073] = ("Razer Mamba Wireless", 0x3F),
        [0x007A] = ("Razer Viper Ultimate", 0x3F), [0x007B] = ("Razer Viper Ultimate", 0x3F),
        [0x007C] = ("Razer DeathAdder V2 Pro", 0x3F), [0x007D] = ("Razer DeathAdder V2 Pro", 0x3F),
        [0x0083] = ("Razer Basilisk X HyperSpeed", 0x1F),
        [0x0086] = ("Razer Basilisk Ultimate", 0x1F), [0x0088] = ("Razer Basilisk Ultimate", 0x1F),
        [0x008F] = ("Razer Naga Pro", 0x1F), [0x0090] = ("Razer Naga Pro", 0x1F),
        [0x00A5] = ("Razer Viper V2 Pro", 0x1F), [0x00A6] = ("Razer Viper V2 Pro", 0x1F),
        [0x00AA] = ("Razer Basilisk V3 Pro", 0x1F), [0x00AB] = ("Razer Basilisk V3 Pro", 0x1F),
        [0x00B6] = ("Razer DeathAdder V3 Pro", 0x1F), [0x00B7] = ("Razer DeathAdder V3 Pro", 0x1F),
    };

    private readonly IRazerHid _hid;
    private readonly TimeSpan _limit;
    private readonly ReceiverSchedule _schedule;
    private readonly Dictionary<string, BatteryDevice> _last = [];

    public RazerBatteryProvider() : this(new RazerHid(), TimeSpan.FromSeconds(4), () => DateTimeOffset.UtcNow) { }
    internal RazerBatteryProvider(IRazerHid hid, TimeSpan limit, Func<DateTimeOffset> now) { _hid = hid; _limit = limit; _schedule = new(now); }

    public Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token) => ReadAsync(new(true, [], Force: true), unsupported, token);
    public async Task<IReadOnlyList<BatteryDevice>> ReadAsync(BatteryQuery query, List<UnsupportedDevice> unsupported, CancellationToken token)
    {
        // One dedicated thread for all synchronous HID calls; if it does not finish in time it is abandoned (it holds no
        // lock), and the service skips this provider while it still runs.
        var work = Task.Factory.StartNew(() => ReadAll(query, token), token, TaskCreationOptions.LongRunning, TaskScheduler.Default);
        var (devices, silent) = await work.WaitAsync(_limit, token);
        foreach (var name in silent) unsupported.Add(new(name, "Antwortet nicht (schläft, ausgeschaltet oder nicht verbunden)."));
        return devices;
    }

    private (List<BatteryDevice> Devices, List<string> Silent) ReadAll(BatteryQuery query, CancellationToken token)
    {
        var result = new List<BatteryDevice>();
        var silent = new List<string>();
        var groups = _hid.Devices().Where(d => Models.ContainsKey(d.ProductId)).GroupBy(d => d.ProductId).ToList();
        _schedule.Present(groups.Select(g => $"razer:{g.Key:x4}").ToHashSet());
        if (query.Woken) _schedule.Wake();
        foreach (var group in groups)
        {
            token.ThrowIfCancellationRequested();
            var (name, transaction) = Models[group.Key];
            var key = $"razer:{group.Key:x4}";
            if (group.Select(d => query.Windows(d.Container)).FirstOrDefault(w => w != null) is { } windows)
            {
                _last.Remove(key);
                if (BatteryQuery.Adopt(windows, key, name) is { } own) result.Add(own);
                continue;
            }
            if (!query.Ask) continue;
            if (_schedule.Due(key, query))
            {
                BatteryDevice? reading = null;
                foreach (var device in group)
                {
                    if (ReadLevel(device.Path, transaction, token) is not { } level) continue;
                    var charging = Query(device.Path, transaction, 0x84, token) is { } c ? c == 1 : (bool?)null;
                    reading = new(key, name, "mouse", "wireless", level, charging, true, Name);
                    break;
                }
                if (reading != null) { _schedule.Answered(key); _last[key] = reading; }
                else
                {
                    _schedule.Silent(key);
                    if (_last.TryGetValue(key, out var old)) _last[key] = old with { Connected = false };
                }
            }
            if (_last.TryGetValue(key, out var known)) result.Add(known);
            else silent.Add(name);
        }
        // Wired and wireless ids of the same mouse: one entry, the one with a value first.
        return ([.. result.GroupBy(d => d.Name).Select(g => g.OrderByDescending(d => d.Connected).First())], silent.Distinct().ToList());
    }

    /// <summary>Battery level in percent, only when two readings in a row agree.</summary>
    private int? ReadLevel(string path, byte transaction, CancellationToken token)
    {
        var first = Query(path, transaction, 0x80, token);
        if (first == null) return null;
        var second = Query(path, transaction, 0x80, token);
        return second == first ? Percent(first.Value) : null;
    }

    private byte? Query(string path, byte transaction, byte command, CancellationToken token)
    {
        token.ThrowIfCancellationRequested(); // switched off meanwhile: nothing more is sent
        var answer = _hid.Exchange(path, Request(transaction, command));
        return answer == null ? null : Value(answer, transaction, command);
    }

    /// <summary>The 91-byte feature report (report id 0) for a query of class 0x07: status 0 (new), the transaction id,
    /// data size 2, class, command and the XOR checksum of bytes 2..87 of the report.</summary>
    internal static byte[] Request(byte transaction, byte command)
    {
        var buffer = new byte[ReportLength];
        var report = buffer.AsSpan(1);
        report[1] = transaction; report[5] = 0x02; report[6] = 0x07; report[7] = command;
        report[88] = Checksum(report);
        return buffer;
    }

    internal static byte Checksum(ReadOnlySpan<byte> report)
    {
        byte crc = 0;
        for (var i = 2; i < 88; i++) crc ^= report[i];
        return crc;
    }

    /// <summary>The value byte of a successful answer to exactly this request (status 2, same transaction, class, command and
    /// a valid checksum); null otherwise (busy, failed, not supported, another program's answer).</summary>
    internal static byte? Value(byte[] answer, byte transaction, byte command)
    {
        if (answer.Length != ReportLength) return null;
        var report = answer.AsSpan(1);
        if (report[0] != 0x02 || report[1] != transaction || report[6] != 0x07 || report[7] != command || report[88] != Checksum(report)) return null;
        return report[9];
    }

    /// <summary>The device reports 0-255.</summary>
    internal static int Percent(byte raw) => (int)Math.Round(raw * 100 / 255.0);
}

/// <summary>Razer control collections and the feature report exchange (separate for tests).</summary>
internal interface IRazerHid
{
    IReadOnlyList<RazerHidDevice> Devices();
    byte[]? Exchange(string path, byte[] request);
}

internal sealed record RazerHidDevice(string Path, ushort ProductId, string? Container = null);

/// <summary>Collections of allowlisted Razer products with a 91-byte feature report, opened without access rights.</summary>
internal sealed class RazerHid : IRazerHid
{
    public IReadOnlyList<RazerHidDevice> Devices()
    {
        var list = new List<RazerHidDevice>();
        foreach (var path in HidDevices.Paths())
            if (HidDevices.Probe(path, RazerBatteryProvider.Vendor) is { } probe && probe.Feature == RazerBatteryProvider.ReportLength
                && RazerBatteryProvider.Models.ContainsKey(probe.Product))
                list.Add(new(path, probe.Product, HidDevices.Container(path)));
        return list;
    }

    public byte[]? Exchange(string path, byte[] request)
    {
        using SafeFileHandle handle = CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); // no read/write access
        if (handle.IsInvalid || !HidD_SetFeature(handle, request, request.Length)) return null;
        // The device needs a moment to prepare the answer.
        Thread.Sleep(60);
        var answer = new byte[RazerBatteryProvider.ReportLength];
        return HidD_GetFeature(handle, answer, answer.Length) ? answer : null;
    }

    [DllImport("hid.dll", SetLastError = true)] private static extern bool HidD_SetFeature(SafeFileHandle handle, byte[] buffer, int length);
    [DllImport("hid.dll", SetLastError = true)] private static extern bool HidD_GetFeature(SafeFileHandle handle, byte[] buffer, int length);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
}
