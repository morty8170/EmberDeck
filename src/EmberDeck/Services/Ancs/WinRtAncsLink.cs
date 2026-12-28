using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.GenericAttributeProfile;
using Windows.Devices.Enumeration;
using Windows.Devices.Radios;
using Windows.Storage.Streams;

namespace EmberDeck.Services.Ancs;

/// <summary>
/// The real connection to an iPhone's notification service, through Windows' Bluetooth. <b>Experimental and off:</b> nothing in
/// EmberDeck makes one yet, and no test ever does; it has been compiled, not tried. That waits for the trial with a real
/// iPhone (ruling R21).
/// <para>It uses only an iPhone the person paired in Windows' own settings and chose here: it does not look for devices around
/// the PC, does not make the PC visible and does not pair. Windows waits for the iPhone by itself
/// (<see cref="GattSession.MaintainConnection"/>); an iPhone changes its address, so the first time takes up to a minute.</para>
/// <para>The service is opened shared, because another program (Windows' own link to the phone) may read it too, and the
/// subscriptions are not taken back at the end: they belong to the pairing, not to this program, and taking them back could
/// silence the other one.</para>
/// </summary>
internal sealed class WinRtAncsLink(string deviceId) : IAncsLink
{
    private static readonly Guid Service = new("7905F431-B5CE-4E99-A40F-4B1E122D00D0");
    private static readonly Guid NotificationSource = new("9FBF120D-6301-42D9-8C58-25E699A21DBD");
    private static readonly Guid ControlPoint = new("69D1D8F3-45E1-49A8-9821-9BBDFDAAD9D9");
    private static readonly Guid DataSource = new("22EAC6E9-24D6-4BB5-BE44-B36ACE7C7BFB");
    /// <summary>How long one try waits for the iPhone to come near.</summary>
    private static readonly TimeSpan Near = TimeSpan.FromSeconds(60);

    private BluetoothLEDevice? _device;
    private GattSession? _session;
    private GattDeviceService? _service;
    private GattCharacteristic? _notifications, _control, _data;
    private int _disposed;

    public event Action<byte[]>? NotificationArrived;
    public event Action<byte[]>? DataArrived;
    public event Action? Lost;

    /// <summary>The Low Energy devices paired with Windows, for the choice in the settings: from Windows' own list, nothing is
    /// searched for. Id and name are personal: they never go into the profile, a log or a report.</summary>
    public static async Task<IReadOnlyList<(string Id, string Name)>> PairedAsync(CancellationToken stop)
    {
        var devices = await DeviceInformation.FindAllAsync(BluetoothLEDevice.GetDeviceSelectorFromPairingState(true)).AsTask(stop).ConfigureAwait(false);
        return [.. devices.Select(d => (d.Id, d.Name))];
    }

    public async Task<AncsLinkResult> OpenAsync(CancellationToken stop)
    {
        try { return await Guarded(() => FindAsync(stop)).ConfigureAwait(false); }
        // Disposed while Windows was still at it: what came late is let go of too, or the radio stays busy.
        finally { if (Volatile.Read(ref _disposed) == 1) Release(); }
    }

    private async Task<AncsLinkResult> FindAsync(CancellationToken stop)
    {
        var adapter = await BluetoothAdapter.GetDefaultAsync().AsTask(stop).ConfigureAwait(false);
        if (adapter is not { IsLowEnergySupported: true, IsCentralRoleSupported: true }) return AncsLinkResult.NoBluetooth;
        if (await adapter.GetRadioAsync().AsTask(stop).ConfigureAwait(false) is { State: not RadioState.On }) return AncsLinkResult.RadioOff;
        _device = await BluetoothLEDevice.FromIdAsync(deviceId).AsTask(stop).ConfigureAwait(false);
        if (_device is not { DeviceInformation.Pairing.IsPaired: true }) return AncsLinkResult.NotPaired;

        _session = await GattSession.FromDeviceIdAsync(_device.BluetoothDeviceId).AsTask(stop).ConfigureAwait(false);
        if (_session == null) return AncsLinkResult.Failed;
        var near = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        void Came(GattSession session, GattSessionStatusChangedEventArgs e) { if (e.Status == GattSessionStatus.Active) near.TrySetResult(); }
        _session.SessionStatusChanged += Came;
        try
        {
            _session.MaintainConnection = true;
            if (_session.SessionStatus != GattSessionStatus.Active) await near.Task.WaitAsync(Near, stop).ConfigureAwait(false);
        }
        catch (TimeoutException) { return AncsLinkResult.Unreachable; }
        finally { _session.SessionStatusChanged -= Came; }

        // Never from Windows' cache: an empty list from before the pairing would stay there.
        var services = await _device.GetGattServicesForUuidAsync(Service, BluetoothCacheMode.Uncached).AsTask(stop).ConfigureAwait(false);
        if (services.Status != GattCommunicationStatus.Success) return Of(services.Status);
        foreach (var extra in services.Services.Skip(1)) extra.Dispose();
        _service = services.Services.FirstOrDefault();
        if (_service == null) return AncsLinkResult.NotShared;
        if (await _service.OpenAsync(GattSharingMode.SharedReadAndWrite).AsTask(stop).ConfigureAwait(false) is not (GattOpenStatus.Success or GattOpenStatus.AlreadyOpened)) return AncsLinkResult.Failed;
        foreach (var id in new[] { NotificationSource, ControlPoint, DataSource })
        {
            var found = await _service.GetCharacteristicsForUuidAsync(id, BluetoothCacheMode.Uncached).AsTask(stop).ConfigureAwait(false);
            if (found.Status != GattCommunicationStatus.Success) return Of(found.Status);
            if (found.Characteristics.Count == 0) return AncsLinkResult.NotShared;
            var characteristic = found.Characteristics[0];
            // Only with the key of the pairing: a radio that poses as this iPhone does not have it, and could invent notifications.
            characteristic.ProtectionLevel = GattProtectionLevel.EncryptionRequired;
            if (id == NotificationSource) _notifications = characteristic;
            else if (id == ControlPoint) _control = characteristic;
            else _data = characteristic;
        }
        _notifications!.ValueChanged += OnNotification;
        _data!.ValueChanged += OnData;
        _session.SessionStatusChanged += OnStatus;
        _device.GattServicesChanged += OnServices;
        // It may have gone between the first look and the handler.
        return _session.SessionStatus == GattSessionStatus.Active ? AncsLinkResult.Ok : AncsLinkResult.Unreachable;
    }

    public Task<AncsLinkResult> SubscribeAsync(AncsStream stream, CancellationToken stop) => Guarded(async () =>
    {
        if ((stream == AncsStream.Data ? _data : _notifications) is not { } characteristic) return AncsLinkResult.Failed;
        var written = await characteristic.WriteClientCharacteristicConfigurationDescriptorWithResultAsync(GattClientCharacteristicConfigurationDescriptorValue.Notify).AsTask(stop).ConfigureAwait(false);
        return Of(written.Status);
    });

    public async Task<AncsWrite> WriteAsync(byte[] command, CancellationToken stop)
    {
        if (_control is not { } control) return new AncsWrite(false);
        try
        {
            var written = await control.WriteValueWithResultAsync(command.AsBuffer(), GattWriteOption.WriteWithResponse).AsTask(stop).ConfigureAwait(false);
            return written.Status switch
            {
                GattCommunicationStatus.Success => new AncsWrite(true),
                GattCommunicationStatus.ProtocolError => new AncsWrite(true, written.ProtocolError ?? 0),
                _ => new AncsWrite(false),
            };
        }
        catch (Exception ex) when (Expected(ex)) { return new AncsWrite(false); }
    }

    public ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref _disposed, 1) == 0) Release();
        return ValueTask.CompletedTask;
    }

    private void Release()
    {
        // Each step on its own: one that fails must not keep the others from letting go of the radio.
        Quietly(() => { if (_notifications != null) _notifications.ValueChanged -= OnNotification; });
        Quietly(() => { if (_data != null) _data.ValueChanged -= OnData; });
        Quietly(() => { if (_device != null) _device.GattServicesChanged -= OnServices; });
        Quietly(() => { if (_session != null) { _session.SessionStatusChanged -= OnStatus; _session.MaintainConnection = false; } });
        Quietly(() => _service?.Dispose());
        Quietly(() => _session?.Dispose());
        Quietly(() => _device?.Dispose());
    }

    private void OnNotification(GattCharacteristic sender, GattValueChangedEventArgs e) => NotificationArrived?.Invoke(Bytes(e.CharacteristicValue));
    private void OnData(GattCharacteristic sender, GattValueChangedEventArgs e) => DataArrived?.Invoke(Bytes(e.CharacteristicValue));
    private void OnStatus(GattSession session, GattSessionStatusChangedEventArgs e) { if (e.Status != GattSessionStatus.Active) Lost?.Invoke(); }
    /// <summary>The iPhone changed what it offers; the notification service may have gone or come.</summary>
    private void OnServices(BluetoothLEDevice device, object e) => Lost?.Invoke();

    private static byte[] Bytes(IBuffer? value) => value == null ? [] : value.ToArray();

    /// <summary>Refused or not permitted means that the iPhone does not share, not that it is away.</summary>
    private static AncsLinkResult Of(GattCommunicationStatus status) => status switch
    {
        GattCommunicationStatus.Success => AncsLinkResult.Ok,
        GattCommunicationStatus.Unreachable => AncsLinkResult.Unreachable,
        _ => AncsLinkResult.NotShared,
    };

    private static async Task<AncsLinkResult> Guarded(Func<Task<AncsLinkResult>> step)
    {
        try { return await step().ConfigureAwait(false); }
        catch (Exception ex) when (Expected(ex))
        {
            Log.Warn("ancs-link", ex);
            return AncsLinkResult.Failed;
        }
    }

    private static void Quietly(Action step)
    {
        try { step(); }
        catch (Exception ex) when (Expected(ex)) { Log.Swallow("ancs-link", ex); }
    }

    /// <summary>What Windows' Bluetooth throws when a device goes away in the middle of something.</summary>
    private static bool Expected(Exception ex) => ex is COMException or ObjectDisposedException or UnauthorizedAccessException or InvalidOperationException or ArgumentException;
}
