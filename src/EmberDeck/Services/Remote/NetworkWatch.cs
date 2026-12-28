using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;

namespace EmberDeck.Services.Remote;

/// <summary>The Windows network profile of a connection: only <see cref="Private"/> lets the server bind (E6).</summary>
public enum NetworkCategory { Unknown, Public, Private, Domain }

/// <summary>What the remote controller needs to know about the network (<see cref="NetworkWatch"/>; tests use a fake).</summary>
public interface INetworkWatch
{
    /// <summary>The Windows network profile of the connection that holds <paramref name="local"/>; Unknown when Windows
    /// does not say.</summary>
    NetworkCategory CategoryFor(IPAddress local);

    /// <summary>Private LAN addresses of real adapters (Ethernet, WLAN), IPv4 first; never VPN, tunnel, loopback or
    /// virtual adapters (Hyper-V, WSL, Docker …).</summary>
    IReadOnlyList<(string Id, string Name, IPAddress Address)> LanAddresses();

    /// <summary>While watching: an address came or went or a network profile changed (settled, on any thread).</summary>
    event Action? Changed;

    /// <summary>Watching on or off; off costs nothing (no events, no checks).</summary>
    void Watch(bool on);

    /// <summary>The Tailscale adapter of the optional remote access ("Fernzugriff"): whether one is there and up, and its
    /// tailnet addresses (RemoteSecurity.IsTailnetAddress), IPv4 first. Read from Windows' adapter list only – never from
    /// Tailscale itself. A fake without it has none.</summary>
    TailnetInfo Tailnet() => TailnetInfo.None;
}

/// <summary>The Tailscale adapter as the remote access needs it (<see cref="INetworkWatch.Tailnet"/>): one is listed
/// (<paramref name="AdapterFound"/>), one is up (<paramref name="AdapterUp"/>), and the tailnet addresses of the adapters
/// that are up, IPv4 first.</summary>
public sealed record TailnetInfo(bool AdapterFound, bool AdapterUp, IReadOnlyList<(string Id, string Name, IPAddress Address)> Addresses)
{
    public static TailnetInfo None { get; } = new(false, false, []);
}

/// <summary>
/// The PC's network as the phone and tablet display needs it (E6): its private LAN addresses on real adapters, the
/// Windows network profile of each (Network List Manager, COM <c>INetworkListManager</c>: the connection of the adapter,
/// then its network's category) and a <see cref="Changed"/> signal while watching. Windows reports address changes
/// itself (<see cref="NetworkChange.NetworkAddressChanged"/>); a changed profile ("Öffentlich" ↔ "Privat") does not come
/// with an address change, so addresses and profiles are compared every <see cref="Check"/> as well. A burst of changes
/// (an adapter coming back) is settled into one signal after <see cref="Settle"/>, at the latest <see cref="SettleAtMost"/>
/// after the first one, so the controller stops a server within about three seconds of a change (E6: at most five). The
/// address list is kept and read again with every change (the status asks for it often). Reading needs no admin rights.
/// Nothing here is logged but error types (no address, no adapter name).
/// </summary>
public sealed class NetworkWatch : INetworkWatch, IDisposable
{
    public static readonly TimeSpan Settle = TimeSpan.FromSeconds(1);
    /// <summary>A stream of changes (an adapter flapping) still gives a signal this long after its first change.</summary>
    public static readonly TimeSpan SettleAtMost = TimeSpan.FromSeconds(1.5);
    public static readonly TimeSpan Check = TimeSpan.FromSeconds(2);
    /// <summary>While not watching, a kept address list is read again after this long.</summary>
    private static readonly TimeSpan KeepUnwatched = TimeSpan.FromSeconds(10);

    /// <summary>Adapter names and descriptions of VPN, tunnel and virtual adapters (case-insensitive parts). A guest's
    /// own adapter in a virtual machine ("Microsoft Hyper-V Network Adapter") is the real one there and stays.</summary>
    private static readonly string[] VirtualMarks =
    [
        "Hyper-V Virtual", "vEthernet", "WSL", "Docker", "VirtualBox", "VMware", "Parallels", "Virtual Adapter", "Virtual Miniport",
        "TAP-Windows", "Wintun", "WireGuard", "Tailscale", "ZeroTier", "OpenVPN", "VPN", "Tunnel", "Loopback", "Npcap",
    ];

    private static readonly Guid NetworkListManagerClass = new("DCB00C01-570F-4A9B-8D69-199FDBA5723B");

    private readonly object _gate = new();
    private ITimer? _check;
    /// <summary>The changes on their way to a report; one per time of watching, so whatever still runs for an earlier one
    /// finds that it is over.
    /// <para>It is also the lock for one reading at a time: a check that began before a change must not come after the report
    /// of it and take the older state for another change. A reading of an earlier watch therefore never holds up the next
    /// one, which would have nothing to compare with until its second check.</para></summary>
    private Debounce? _settle;
    /// <summary>The network as last read, for the checks to compare; null before the first reading of this watch.</summary>
    private string? _seen;
    /// <summary><see cref="_seen"/> after a reading that failed: unlike every network, so the next check has it reported.</summary>
    private const string Unread = "unread";
    private bool _watching;
    private IReadOnlyList<(string Id, string Name, IPAddress Address)>? _addresses;
    private TailnetInfo? _tailnet;
    private long _addressesAt;
    /// <summary>The readings of the adapters in the order they began, and the one that is kept.</summary>
    private long _readings, _keptReading;
    private static int _comFailureLogged;
    /// <summary>Tests: stand-ins for the adapters with their profiles and for Windows' address-change event.</summary>
    private readonly Func<string>? _fingerprint;
    private readonly Action<Action?>? _addressChanges;
    private readonly TimeProvider _time = TimeProvider.System;
    private readonly Func<IEnumerable<Adapter>> _adapters = Adapters;

    public NetworkWatch() { }

    /// <summary>Tests: <paramref name="fingerprint"/> stands for the adapters and their profiles as the checks compare them;
    /// <paramref name="addressChanges"/> for <see cref="NetworkChange.NetworkAddressChanged"/> (it gets the handler when
    /// watching starts and null when it ends); <paramref name="adapters"/> for the adapters as Windows lists them.</summary>
    internal NetworkWatch(Func<string> fingerprint, Action<Action?> addressChanges, TimeProvider? time = null, Func<IEnumerable<Adapter>>? adapters = null)
    {
        _time = time ?? TimeProvider.System;
        _adapters = adapters ?? Adapters;
        _fingerprint = fingerprint;
        _addressChanges = addressChanges;
    }

    public event Action? Changed;

    /* ---------------- addresses ---------------- */

    /// <summary>One adapter as Windows lists it (pure input of <see cref="Filter"/>).</summary>
    internal sealed record Adapter(string Id, string Name, string Description, NetworkInterfaceType Type, OperationalStatus Status, IReadOnlyList<IPAddress> Addresses);

    /// <summary>The kept list while watching (read again with every change), otherwise at most <see cref="KeepUnwatched"/>
    /// old.</summary>
    public IReadOnlyList<(string Id, string Name, IPAddress Address)> LanAddresses()
    {
        lock (_gate)
            if (_addresses is { } kept && StillGoodLocked()) return kept;
        return ReadAddresses();
    }

    /// <summary>The Tailscale adapter, kept and read again like <see cref="LanAddresses"/> (one reading of the adapters
    /// fills both).</summary>
    public TailnetInfo Tailnet()
    {
        lock (_gate)
            if (_tailnet is { } kept && _addresses != null && StillGoodLocked()) return kept;
        ReadAddresses();
        lock (_gate) return _tailnet ?? TailnetInfo.None;
    }

    private bool StillGoodLocked() => _watching || _time.GetElapsedTime(_addressesAt) < KeepUnwatched;

    /// <summary>Reads the adapters now and keeps the list (and the Tailscale adapter), unless a reading that began later
    /// has already been kept: its list is the newer one.</summary>
    private IReadOnlyList<(string Id, string Name, IPAddress Address)> ReadAddresses()
    {
        IReadOnlyList<(string Id, string Name, IPAddress Address)> found;
        TailnetInfo tailnet;
        long reading;
        lock (_gate) reading = ++_readings;
        try
        {
            var adapters = _adapters().ToList();
            found = Filter(adapters);
            tailnet = TailnetFilter(adapters);
        }
        catch (NetworkInformationException ex) { Log.Info("network-watch", "adapters: " + ex.GetType().Name); found = []; tailnet = TailnetInfo.None; }
        lock (_gate)
            if (reading > _keptReading) { _keptReading = reading; _addresses = found; _tailnet = tailnet; _addressesAt = _time.GetTimestamp(); }
        return found;
    }

    /// <summary>The adapter names and descriptions that mark Tailscale's own adapter (case-insensitive part).</summary>
    private const string TailscaleMark = "Tailscale";

    /// <summary>Tailscale's adapter: its name or description names Tailscale (a renamed adapter keeps the driver's
    /// description). Never the trust on its own: only together with an address of the tailnet ranges.</summary>
    internal static bool IsTailscale(Adapter adapter) =>
        adapter.Type != NetworkInterfaceType.Loopback
        && (adapter.Name.Contains(TailscaleMark, StringComparison.OrdinalIgnoreCase) || adapter.Description.Contains(TailscaleMark, StringComparison.OrdinalIgnoreCase));

    /// <summary>The remote access's view of the adapters (pure): a Tailscale adapter listed, one up, and the tailnet
    /// addresses (<see cref="RemoteSecurity.IsTailnetAddress"/>) of the Tailscale adapters that are up, IPv4 before IPv6. An
    /// address of those ranges on any other adapter (a carrier's CGNAT, another VPN) never counts; the LAN list
    /// (<see cref="Filter"/>) stays as it is.</summary>
    internal static TailnetInfo TailnetFilter(IEnumerable<Adapter> adapters)
    {
        var tailscale = adapters.Where(IsTailscale).ToList();
        var up = tailscale.Where(a => a.Status == OperationalStatus.Up).ToList();
        var found = up.SelectMany(a => a.Addresses.Where(RemoteSecurity.IsTailnetAddress).Select(address => (a.Id, a.Name, Address: address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address)));
        return new TailnetInfo(tailscale.Count > 0, up.Count > 0, [.. found.OrderBy(a => a.Address.AddressFamily == AddressFamily.InterNetwork ? 0 : 1)]);
    }

    private static IEnumerable<Adapter> Adapters() => NetworkInterface.GetAllNetworkInterfaces().Select(n => new Adapter(
        n.Id, n.Name, n.Description, n.NetworkInterfaceType, n.OperationalStatus,
        [.. n.GetIPProperties().UnicastAddresses.Select(u => u.Address)]));

    /// <summary>The bindable addresses (<see cref="RemoteSecurity.IsLanBindable"/>) of adapters that are up and neither
    /// loopback, tunnel, dial-up nor VPN or virtual; IPv4 before IPv6 (ULA), adapters in Windows' order.</summary>
    internal static IReadOnlyList<(string Id, string Name, IPAddress Address)> Filter(IEnumerable<Adapter> adapters)
    {
        var found = new List<(string Id, string Name, IPAddress Address)>();
        foreach (var adapter in adapters)
        {
            if (adapter.Status != OperationalStatus.Up || Virtual(adapter)) continue;
            foreach (var address in adapter.Addresses.Where(RemoteSecurity.IsLanBindable))
                found.Add((adapter.Id, adapter.Name, address));
        }
        return [.. found.OrderBy(a => a.Address.AddressFamily == AddressFamily.InterNetwork ? 0 : 1)];
    }

    internal static bool Virtual(Adapter adapter) =>
        adapter.Type is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel or NetworkInterfaceType.Ppp
        || VirtualMarks.Any(mark => adapter.Name.Contains(mark, StringComparison.OrdinalIgnoreCase) || adapter.Description.Contains(mark, StringComparison.OrdinalIgnoreCase));

    /* ---------------- network profile ---------------- */

    public NetworkCategory CategoryFor(IPAddress local)
    {
        ArgumentNullException.ThrowIfNull(local);
        if (AdapterOf(local) is not { } adapter) return NetworkCategory.Unknown;
        return ReadCategories().TryGetValue(adapter, out var category) ? category : NetworkCategory.Unknown;
    }

    /// <summary>The adapter (Windows interface GUID) that holds <paramref name="local"/>.</summary>
    private static Guid? AdapterOf(IPAddress local)
    {
        try
        {
            foreach (var n in NetworkInterface.GetAllNetworkInterfaces())
                if (n.GetIPProperties().UnicastAddresses.Any(u => u.Address.Equals(local)) && Guid.TryParse(n.Id, out var id)) return id;
        }
        catch (NetworkInformationException ex) { Log.Info("network-watch", "adapters: " + ex.GetType().Name); }
        return null;
    }

    /// <summary>NLM_NETWORK_CATEGORY: 0 public, 1 private, 2 domain authenticated.</summary>
    internal static NetworkCategory Map(int category) => category switch
    {
        0 => NetworkCategory.Public,
        1 => NetworkCategory.Private,
        2 => NetworkCategory.Domain,
        _ => NetworkCategory.Unknown,
    };

    /// <summary>The category of every connection Windows knows, by adapter. Empty when the Network List Manager cannot be
    /// read (then every address counts as Unknown: the server does not bind).</summary>
    private static Dictionary<Guid, NetworkCategory> ReadCategories()
    {
        var categories = new Dictionary<Guid, NetworkCategory>();
        object? manager = null;
        IEnumNetworkConnections? connections = null;
        try
        {
            var type = Type.GetTypeFromCLSID(NetworkListManagerClass, throwOnError: true)!;
            manager = Activator.CreateInstance(type);
            connections = ((INetworkListManager)manager!).GetNetworkConnections();
            while (connections.Next(1, out var connection, out var fetched) == 0 && fetched == 1 && connection != null)
            {
                INetwork? network = null;
                try
                {
                    network = connection.GetNetwork();
                    categories[connection.GetAdapterId()] = Map(network.GetCategory());
                }
                catch (COMException ex) { LogComFailure(ex); }
                finally { Release(network); Release(connection); }
            }
        }
        catch (Exception ex) when (ex is COMException or InvalidCastException or TypeLoadException or UnauthorizedAccessException) { LogComFailure(ex); }
        finally { Release(connections); Release(manager); }
        return categories;
    }

    private static void LogComFailure(Exception ex)
    {
        // Once per run: the check runs every two seconds while watching.
        if (Interlocked.Exchange(ref _comFailureLogged, 1) == 0) Log.Info("network-watch", "nlm: " + ex.GetType().Name + " " + ex.HResult.ToString("X8", System.Globalization.CultureInfo.InvariantCulture));
    }

    private static void Release(object? com)
    {
        if (com != null && Marshal.IsComObject(com)) Marshal.ReleaseComObject(com);
    }

    /* ---------------- watching ---------------- */

    public void Watch(bool on)
    {
        Debounce? settle = null;
        lock (_gate)
        {
            if (on == _watching) return;
            _watching = on;
            if (on)
            {
                _seen = null;
                // A list kept while not watching (up to 10 s old) may be from before a change: the next ask reads anew.
                _addresses = null;
                if (_addressChanges != null) _addressChanges(AddressChanged);
                else NetworkChange.NetworkAddressChanged += OnAddressChanged;
                settle = _settle = new Debounce(Settle, SettleAtMost, () => Report(settle!), _time);
                _check = _time.CreateTimer(_ => Compare(settle), null, Check, Check);
            }
            else
            {
                if (_addressChanges != null) _addressChanges(null);
                else NetworkChange.NetworkAddressChanged -= OnAddressChanged;
                _check?.Dispose(); _settle?.Dispose();
                _check = null;
                _settle = null;
                _seen = null;
            }
        }
        // What the checks compare with is read before this returns, not when a thread is free: whoever switched the watch on
        // reads the network next, and every change after that must be found.
        if (settle != null) Compare(settle);
    }

    private void OnAddressChanged(object? sender, EventArgs e) => AddressChanged();

    private void AddressChanged()
    {
        lock (_gate)
        {
            _addresses = null; // read again on the next ask
            _settle?.Poke();
        }
    }

    /// <summary>Addresses and their profiles now (read anew), as one text to compare.</summary>
    private string Fingerprint()
    {
        if (_fingerprint != null) return _fingerprint();
        var categories = ReadCategories();
        var lan = string.Join(";", ReadAddresses().Select(a =>
            a.Id + "|" + a.Address + "|" + (Guid.TryParse(a.Id, out var id) && categories.TryGetValue(id, out var c) ? c : NetworkCategory.Unknown)));
        // The remote access's VPN listener follows the Tailscale adapter's addresses the same way.
        TailnetInfo tailnet;
        lock (_gate) tailnet = _tailnet ?? TailnetInfo.None;
        return lan + "#" + string.Join(";", tailnet.Addresses.Select(a => a.Id + "|" + a.Address));
    }

    private void Compare(Debounce settle)
    {
        if (!Monitor.TryEnter(settle)) return; // the last check still runs, or a report reads
        try
        {
            var now = Fingerprint();
            lock (_gate)
            {
                if (_settle != settle) return;
                if (_seen != null && _seen != now) settle.Poke();
                _seen = now;
            }
        }
        catch (Exception ex)
        {
            Log.Info("network-watch", "check: " + ex.GetType().Name);
            lock (_gate) if (_settle == settle) _seen ??= Unread;
        }
        finally { Monitor.Exit(settle); }
    }

    /// <summary>The changes have settled: reads the network once more, so the checks compare with what is reported, and
    /// tells it.</summary>
    private void Report(Debounce settle)
    {
        try
        {
            lock (settle)
            {
                // A check that was reading until now may have signalled the change this report is about; it is read below.
                settle.Clear();
                lock (_gate)
                {
                    if (_settle != settle) return;
                    _seen = Unread; // stays when the reading fails: the change is still to be told
                }
                var now = Fingerprint();
                lock (_gate)
                {
                    if (_settle != settle) return;
                    _seen = now;
                }
            }
            Changed?.Invoke();
        }
        catch (Exception ex) { Log.Info("network-watch", "changed: " + ex.GetType().Name); }
    }

    public void Dispose() => Watch(false);

    /* ---------------- Network List Manager (netlistmgr.h), only the slots used ---------------- */

    [ComImport, Guid("DCB00000-570F-4A9B-8D69-199FDBA5723B"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface INetworkListManager
    {
        [return: MarshalAs(UnmanagedType.Interface)] object GetNetworks(int flags);
        [return: MarshalAs(UnmanagedType.Interface)] object GetNetwork(Guid networkId);
        IEnumNetworkConnections GetNetworkConnections();
    }

    [ComImport, Guid("DCB00006-570F-4A9B-8D69-199FDBA5723B"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface IEnumNetworkConnections
    {
        [return: MarshalAs(UnmanagedType.Interface)] object NewEnum();
        [PreserveSig] int Next(uint count, out INetworkConnection? connection, out uint fetched);
    }

    [ComImport, Guid("DCB00005-570F-4A9B-8D69-199FDBA5723B"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface INetworkConnection
    {
        INetwork GetNetwork();
        [return: MarshalAs(UnmanagedType.VariantBool)] bool IsConnectedToInternet();
        [return: MarshalAs(UnmanagedType.VariantBool)] bool IsConnected();
        int GetConnectivity();
        Guid GetConnectionId();
        Guid GetAdapterId();
    }

    [ComImport, Guid("DCB00002-570F-4A9B-8D69-199FDBA5723B"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface INetwork
    {
        [return: MarshalAs(UnmanagedType.BStr)] string GetName();
        void SetName([MarshalAs(UnmanagedType.BStr)] string name);
        [return: MarshalAs(UnmanagedType.BStr)] string GetDescription();
        void SetDescription([MarshalAs(UnmanagedType.BStr)] string description);
        Guid GetNetworkId();
        int GetDomainType();
        IEnumNetworkConnections GetNetworkConnections();
        void GetTimeCreatedAndConnected(out uint lowCreated, out uint highCreated, out uint lowConnected, out uint highConnected);
        [return: MarshalAs(UnmanagedType.VariantBool)] bool IsConnectedToInternet();
        [return: MarshalAs(UnmanagedType.VariantBool)] bool IsConnected();
        int GetConnectivity();
        int GetCategory();
    }
}
