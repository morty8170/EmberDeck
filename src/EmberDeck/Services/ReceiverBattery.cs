namespace EmberDeck.Services;

/// <summary>
/// Battery of a few wireless keyboards (BY receivers) and Flydigi controllers. They tell Windows nothing, so EmberDeck has
/// to send a query, an output report. Neither maker documents it; the report layouts are described by the community
/// projects named below, which use exactly these reports to read the state. Guard rails:
/// - only the listed USB ids, and only the collection with the right usage and report lengths; everything else is never
///   opened;
/// - only the battery query is sent (0x4A, GET_INFO), never a mode switch or a setting;
/// - not at all while Windows has a value for this device (<see cref="BatteryQuery.Windows"/>) or "Akkustand von
///   Funkempfängern abfragen" is off, otherwise seldom (<see cref="ReceiverSchedule"/>);
/// - one entry per receiver, and a receiver that fails does not hold up the others.
/// </summary>
internal sealed class ReceiverBatteryProvider(bool gamepad, IHidAccess? hid = null, Func<DateTimeOffset>? now = null) : ICommandBatteryProvider
{
    private readonly IHidAccess _hid = hid ?? HidDevices.Access;
    private readonly ReceiverSchedule _schedule = new(now ?? (() => DateTimeOffset.UtcNow));
    private readonly Dictionary<string, BatteryDevice> _last = [];
    // The collection of a receiver that answered: only this one is asked from then on.
    private readonly Dictionary<string, string> _answering = [];
    public string Name => gamepad ? "Flydigi" : "BY 2.4 GHz";
    // Exclude ambiguous IDs (e.g. FB40 is also used by unrelated mice).
    internal static bool KeyboardReceiver(ushort vendor, ushort product) =>
        (vendor, product) is (0x3554, 0xFA09 or 0xFA08) or (0x41E4, 0x2001 or 0x2004);
    internal static bool KeyboardInterface(ushort vendor, ushort product, ushort page, ushort usage, int input, int output) =>
        KeyboardReceiver(vendor, product) && page is (0xFF02 or 0xFF04) && usage == 2 && input == 20 && output == 20;

    // The Windows controller alias does not identify a model. Only use documented USB IDs.
    // Protocol reference: SDL/src/joystick/hidapi/SDL_hidapi_flydigi.c (V2 GET_INFO).
    internal static string? ControllerName(ushort vendor, ushort product) => (vendor, product) switch
    {
        (0x37D7, 0x2401) => "Flydigi Vader 5 Pro",
        (0x37D7, 0x2501) => "Flydigi Apex 5",
        (0x37D7, 0x2502) => "Flydigi Apex 6",
        _ => null
    };

    internal static bool ControllerInterface(ushort vendor, ushort product, ushort page, ushort usage, int input, int output) =>
        ControllerName(vendor, product) != null && page == 0xFFA0 && usage == 1 && input == 33 && output == 33;

    internal static byte[] ControllerRequest(ushort product)
    {
        var request = new byte[33];
        request[0] = product == 0x2501 ? (byte)3 : (byte)0;
        request[1] = 0x5A;
        request[2] = 0xA5;
        request[3] = 1;
        request[4] = 2;
        return request;
    }

    internal static BatteryDevice? DecodeController(string key, ushort product, ReadOnlySpan<byte> report)
    {
        if (report.Length != 33 || report[0] is not (0 or 4) || report[1] != 0x5A || report[2] != 0xA5 ||
            report[3] != 1 || report[5] != 0) return null;
        int maximum = (product, report[6]) switch
        {
            (0x2401, 130) or (0x2501, 128 or 129 or 133 or 134 or 135) => 5,
            (0x2502, 149 or 150 or 152) => 10,
            _ => 0
        };
        int mode = report[12] >> 4, step = report[12] & 15;
        if (maximum == 0 || mode > 2 || step > maximum) return null;
        var name = ControllerName(0x37D7, product)!;
        if (product == 0x2502 && report[6] != 149) name += " Pro";
        // Charging or full: it hangs on a cable or its dock.
        return new(key, name, "controller", mode == 0 ? "wireless" : "usb", mode == 2 ? 100 : step * 100 / maximum, mode == 1, true, "Flydigi", Approximate: true);
    }

    // BY receiver, shared by several keyboard brands. No brand guesses. A charging placeholder
    // must not be used as a percentage. Protocol reference: deepan-alve/womier-l65-linux, 0x4A.
    internal static byte[] KeyboardRequest()
    {
        var request = new byte[20];
        request[0] = 0x13;
        request[1] = 0x4A;
        request[19] = 0x5D;
        return request;
    }

    internal static BatteryDevice? DecodeKeyboard(string key, ReadOnlySpan<byte> reply)
    {
        if (reply.Length != 20 || reply[0] != 0x13 || (reply[1] & 0x7F) != 0x4A) return null;
        int sum = 0;
        foreach (byte value in reply[..19]) sum += value;
        if ((sum & 255) != reply[19] || reply[5] is 0 or > 100 || reply[6] is not (1 or 0x10)) return null;
        bool charging = reply[6] == 0x10;
        return new(key, "2.4 GHz", "keyboard", "receiver", charging ? null : reply[5], charging, true, "BY 2.4 GHz");
    }

    public Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token) => ReadAsync(new(true, [], Force: true), unsupported, token);
    public async Task<IReadOnlyList<BatteryDevice>> ReadAsync(BatteryQuery query, List<UnsupportedDevice> unsupported, CancellationToken token)
    {
        var devices = new List<BatteryDevice>();
        var receivers = (gamepad ? _hid.List(0x37D7) : _hid.List(0x3554, 0x41E4))
            .Where(c => gamepad ? ControllerInterface(c.Vendor, c.Product, c.UsagePage, c.Usage, c.Input, c.Output)
                : KeyboardInterface(c.Vendor, c.Product, c.UsagePage, c.Usage, c.Input, c.Output))
            .GroupBy(c => c.Container ?? c.Path, StringComparer.OrdinalIgnoreCase).ToList();
        _schedule.Present(receivers.Select(g => g.Key).ToHashSet());
        if (query.Woken) _schedule.Wake();
        foreach (var receiver in receivers)
        {
            token.ThrowIfCancellationRequested();
            var collections = receiver.OrderBy(c => c.Path, StringComparer.OrdinalIgnoreCase).ToList();
            var model = gamepad ? ControllerName(collections[0].Vendor, collections[0].Product)! : "2.4 GHz";
            var id = (gamepad ? "flydigi:" : "by:") + PeripheralBatteryService.StableId(collections[0].Path.ToLowerInvariant());
            if (query.Windows(collections[0].Container, gamepad ? model : null) is { } windows)
            {
                _last.Remove(receiver.Key);
                if (BatteryQuery.Adopt(windows, id) is { } own) devices.Add(own);
                continue;
            }
            if (!query.Ask) continue;
            if (_schedule.Due(receiver.Key, query))
            {
                if (await AskAsync(receiver.Key, id, collections, token) is { } reading) { _schedule.Answered(receiver.Key); _last[receiver.Key] = reading; }
                else
                {
                    _schedule.Silent(receiver.Key);
                    if (_last.TryGetValue(receiver.Key, out var before)) _last[receiver.Key] = before with { Connected = false, Charging = null };
                }
            }
            if (_last.TryGetValue(receiver.Key, out var known)) devices.Add(known);
            else unsupported.Add(new(model, "Antwortet nicht (schläft, ausgeschaltet oder nicht verbunden)."));
        }
        return devices;
    }

    /// <summary>One round: a controller gets one query. A keyboard gets a second one, because the first can wake it; where
    /// it is not known yet which of two collections answers, the second query goes to the other one.</summary>
    private async Task<BatteryDevice?> AskAsync(string receiver, string id, List<HidCollection> collections, CancellationToken token)
    {
        if (_answering.TryGetValue(receiver, out var path) && collections.Find(c => c.Path == path) is { } known) collections = [known];
        for (var attempt = 0; attempt < (gamepad ? 1 : 2); attempt++)
        {
            var collection = collections[attempt % collections.Count];
            try
            {
                using var channel = _hid.Open(collection);
                if (channel == null || await QueryAsync(channel, collection, id, token) is not { } reading) continue;
                _answering[receiver] = collection.Path;
                return reading;
            }
            // Unplugged while asked, held by another program, refused by Windows: this receiver only.
            catch (Exception ex) when (ex is not OutOfMemoryException && !token.IsCancellationRequested) { Log.Warn("battery-receiver", ex); }
        }
        return null;
    }

    private async Task<BatteryDevice?> QueryAsync(IHidChannel channel, HidCollection collection, string id, CancellationToken token)
    {
        token.ThrowIfCancellationRequested(); // switched off meanwhile: nothing more is sent
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(token);
        limit.CancelAfter(TimeSpan.FromMilliseconds(gamepad ? 750 : 1350));
        try
        {
            await channel.WriteAsync(gamepad ? ControllerRequest(collection.Product) : KeyboardRequest(), limit.Token);
            var buffer = new byte[collection.Input];
            while (true)
            {
                var length = await channel.ReadAsync(buffer, limit.Token);
                if (length == 0) return null;
                if ((gamepad ? DecodeController(id, collection.Product, buffer.AsSpan(0, length)) : DecodeKeyboard(id, buffer.AsSpan(0, length))) is { } battery) return battery;
            }
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested) { return null; } // A sleeping device is silent.
    }
}
