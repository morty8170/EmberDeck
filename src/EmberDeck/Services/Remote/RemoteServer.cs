using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.AspNetCore.Server.Kestrel.Transport.Sockets;
using Microsoft.AspNetCore.WebSockets;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace EmberDeck.Services.Remote;

/// <summary>Outcome of starting the local server. The server itself reports <see cref="Ok"/>, <see cref="PortInUse"/> and
/// <see cref="PortReserved"/> (a range Windows keeps for itself, e.g. Hyper-V); <see cref="NoFirewallRule"/> and
/// <see cref="NotPrivate"/> belong to the host's checks before it starts the server.</summary>
public enum RemoteStartResult { Ok, PortInUse, PortReserved, NoFirewallRule, NotPrivate }

/// <summary>A right pairing proof that waits for the person at the PC (the host asks with RemotePairPrompt on its UI
/// thread). <paramref name="Name"/> is the name exactly as the device sent it (the prompt makes hidden characters
/// visible); <paramref name="Via"/> "qr" or "code"; <paramref name="Form"/> "phone", "tablet" or "desktop" from the
/// device's hello; <paramref name="Cancelled"/> fires when the device left or the server stops (the prompt may close).</summary>
public sealed record PairRequest(string Name, string Compare, string Via, string Form, CancellationToken Cancelled);

/// <summary>The PC's answer to a <see cref="PairRequest"/>: the rights the new device gets (tier, data areas and each
/// right of its own; the dialog preselects the device defaults) and the layout choice (null = a new automatic layout). No
/// answer (null) declines.</summary>
public sealed record PairDecision(RemoteDefaults Grants, string? LayoutChoice);

/// <summary>
/// The local server for phones and tablets (E4–E6, E9, E12; protocol v1): Kestrel on one private LAN address
/// (<see cref="StartAsync"/>) and, for the USB mode, beside it on 127.0.0.1 of the same port
/// (<see cref="StartLoopbackAsync"/>, no firewall rule needed; adb reverse brings the phone's 127.0.0.1 there), and for the
/// optional remote access over a private VPN on the PC's tailnet address of the same port (<see cref="StartVpnAsync"/>,
/// only an address of the tailnet ranges, never a wildcard). Each listener runs and stops on its own; sessions over
/// loopback are secure (<c>ready.secure</c>, RemoteSession.Secure), those over the LAN or the VPN never (plain HTTP; on the
/// VPN the tunnel encrypts it). Plain HTTP/1.1, set up without the ASP.NET host (no configuration files, environment
/// variables or logging of addresses). Endpoints: <c>GET /</c> (remote.html), the build files, manifest and icons of
/// <see cref="RemoteStatic"/>, <c>GET /m/&lt;cap&gt;/&lt;art&gt;/&lt;key&gt;</c> (pictures of a live session, see
/// <see cref="RemotePictures"/>), <c>GET /ws</c> (the WebSocket) and the HTTP fallback <c>POST /api/*</c> for Safari's
/// stuck WebSockets (RemoteServer.Http.cs; its sessions belong to their listener like the WebSocket's); everything else
/// 404, other methods 405 without any CORS header.
/// <para>Every request first passes the Host check (exactly the bound address and port, on loopback 127.0.0.1 and [::1],
/// never "localhost" (ruling R44), on the VPN listener also the MagicDNS name the person set: missing 400, other 421,
/// against DNS rebinding), then Sec-Fetch-Site and Origin when the browser sends them
/// (403; another site only for a real top-level navigation to "/", <see cref="RemoteSecurity.IsAllowedFetch"/>, so the
/// page Android opens through adb or a camera QR code loads; a 403 to a document navigation gets the fixed help page of
/// <see cref="RemoteForbiddenPage"/>, everything else stays empty); the WebSocket and /api/* also need the exact
/// Origin and, when sent, Sec-Fetch-Site "same-origin". One other page passes at the VPN listener's WebSocket: this
/// server's page at home (<see cref="RemoteSecurity.IsHomeOrigin"/>), which keeps its address on the road; it may sign in
/// there with its device's key, never pair or hand over. Browsers send Sec-Fetch-* only to secure origins (127.0.0.1,
/// HTTPS), so over WLAN-HTTP the Host and Origin checks carry the protection. The security headers
/// (<see cref="RemoteSecurity.Headers"/>) go on every answer the server writes, with the checked Host or, before it
/// passed, the server's own address; there is no Server header.</para>
/// <para>Limits (for both listeners together): 16 WebSockets, of them at most 8 not signed in yet (32 further HTTP
/// connections per listener, short keep-alive),
/// 4 sessions per device, request line ≤ 2 KB, headers ≤ 8 KB, request head within 5 s, frames ≤ 64 KB (else close
/// 1009), sign-in or pairing within 5 s (else close 4408; before that only the challenge goes out), ≤ 20 commands per
/// second and session (more are dropped, lasting load closes 4429), no permessage-deflate, exclusive use of the port.</para>
/// <para>Each command is checked (MAC and seq, <see cref="RemoteAuth.VerifyCommand(JsonNode?)"/>), then runs on the UI
/// thread (<c>runOnUi</c>, the same queue as the hub's removals) after the device's rights were read again from the
/// device list: a removed device is closed with bye "revoked" and 4403, changed rights close the session (the device
/// signs in again with the new ones), a session that is closing runs nothing. Logs hold the area, the error's type and
/// codes only – never an address, host, origin, device name, code or nonce. Refusals carry a fixed code
/// (<see cref="RemoteRefusalCodes"/>): counted (<see cref="Refusals"/>), announced (<see cref="Refused"/>) and logged at
/// most once a minute per code, with the route class and the listener only.</para>
/// </summary>
public sealed partial class RemoteServer : IAsyncDisposable
{
    /// <summary>WebSocket connections (signed in, signing in or pairing) and HTTP sessions together at most.</summary>
    public const int MaxConnections = 16;
    /// <summary>Of those, connections not signed in yet (signing in or pairing) at most, so strangers in the network
    /// cannot take every place from the paired devices.</summary>
    public const int MaxUnsignedConnections = 8;
    /// <summary>Sessions of one device at most: a page tries its two ways beside each other (at home and on the road), and
    /// each may still have a dead one before it that has not timed out yet.</summary>
    public const int MaxSessionsPerDevice = 4;
    /// <summary>Plain HTTP connections at most (page, build files, pictures), beside the WebSockets.</summary>
    public const int MaxHttpConnections = 32;
    /// <summary>Largest frame (text) a device may send.</summary>
    public const int MaxMessage = 64 * 1024;
    /// <summary>Largest request headers together; the request line has its own, smaller <see cref="RequestLineLimit"/>.</summary>
    public const int HeaderLimit = 8 * 1024;
    /// <summary>Largest request line (the longest real one, a picture path, is about 1.1 KB).</summary>
    public const int RequestLineLimit = 2 * 1024;
    public static readonly TimeSpan HeaderTimeout = TimeSpan.FromSeconds(5);
    /// <summary>Commands per second and session; a burst of <see cref="CommandBurst"/> (a page start asks for its data at
    /// once) passes.</summary>
    public const int CommandsPerSecond = 20, CommandBurst = 40;
    /// <summary>Frames of any kind per second; more is never a real device and closes with 4429.</summary>
    internal const int FramesPerSecond = 50, FrameBurst = 100;
    /// <summary>Dropped commands within <see cref="DropWindow"/> that count as lasting load (close 4429).</summary>
    internal const int DropsToClose = 40;
    internal static readonly TimeSpan DropWindow = TimeSpan.FromSeconds(5);
    /// <summary>Commands of one session running at the same time at most (above the burst, so a page start always fits);
    /// more are dropped like over the rate.</summary>
    internal const int MaxCommandsInFlight = 64;
    /// <summary>Frames a connection may send before it signed in (hello, auth or pair, a ping).</summary>
    internal const int FramesBeforeSignIn = 8;
    /// <summary>The person at the PC has this long to answer a pairing (then it is declined, close 4409).</summary>
    public static readonly TimeSpan PairConfirmTimeout = TimeSpan.FromMinutes(2);
    /// <summary>WebSocket ping from the server, and the time a pong may take: a dead link ends within about 30 s.</summary>
    public static readonly TimeSpan KeepAlive = TimeSpan.FromSeconds(15);
    /// <summary>A close waits this long to send its frame and then for the device's answer before it returns (the session
    /// waits RemoteSession.SocketCloseWait at most); a device that has not answered after <see cref="CloseGrace"/> is
    /// cut off.</summary>
    internal static readonly TimeSpan CloseSend = TimeSpan.FromMilliseconds(200), CloseAnswer = TimeSpan.FromMilliseconds(150), CloseGrace = TimeSpan.FromSeconds(1);

    private const string Area = "remote-server";
    private static readonly JsonDocumentOptions FrameJson = new() { MaxDepth = 16 };
    private static readonly JsonDocumentOptions ArgsJson = new() { MaxDepth = 32 };
    private static readonly UTF8Encoding StrictUtf8 = new(false, true);

    private readonly RemoteHub _hub;
    private readonly RemoteCommandTable _commands;
    private readonly RemoteDeviceStore _devices;
    private readonly Func<Func<Task>, Task> _runOnUi;
    private readonly RemoteStatic _files;
    private readonly RemotePictures _pictures;
    private readonly Func<PairRequest, Task<PairDecision?>>? _confirm;
    private readonly SemaphoreSlim _lifecycle = new(1, 1);
    private readonly object _sessionGate = new();
    // The LAN listener (StartAsync), the USB mode's loopback listener (StartLoopbackAsync) and the remote access's VPN
    // listener (StartVpnAsync), each on its own.
    private volatile Running? _running, _loopback, _vpn;
    private int _sockets, _unsigned;

    /// <param name="hub">The connected sessions (shared with the host, which publishes to it).</param>
    /// <param name="commands">What a device may run.</param>
    /// <param name="devices">The one device list of this data folder (MainWindow's).</param>
    /// <param name="runOnUi">Runs a step on the host's UI thread, in order, and completes when it is done
    /// (MainWindow: Dispatcher.InvokeAsync). Commands and hub removals go through it.</param>
    /// <param name="files">The phone page (<see cref="RemoteStatic.Load()"/>).</param>
    /// <param name="pictures">The picture stores.</param>
    /// <param name="confirm">Asks the person at the PC about a pairing (null: every pairing is declined).</param>
    public RemoteServer(RemoteHub hub, RemoteCommandTable commands, RemoteDeviceStore devices, Func<Func<Task>, Task> runOnUi,
        RemoteStatic files, RemotePictures pictures, Func<PairRequest, Task<PairDecision?>>? confirm = null)
    {
        _hub = hub ?? throw new ArgumentNullException(nameof(hub));
        _commands = commands ?? throw new ArgumentNullException(nameof(commands));
        _devices = devices ?? throw new ArgumentNullException(nameof(devices));
        _runOnUi = runOnUi ?? throw new ArgumentNullException(nameof(runOnUi));
        _files = files ?? throw new ArgumentNullException(nameof(files));
        _pictures = pictures ?? throw new ArgumentNullException(nameof(pictures));
        _confirm = confirm;
        FindDevice = devices.Find;
    }

    /// <summary>The listener of <see cref="StartAsync"/> accepts connections.</summary>
    public bool Listening => _running != null;

    /// <summary>The address and port the listener of <see cref="StartAsync"/> listens on (the real port when 0 was asked
    /// for); null while stopped.</summary>
    public RemoteBinding? Binding => _running?.Binding;

    /// <summary>The USB mode's 127.0.0.1 listener (<see cref="StartLoopbackAsync"/>); null while stopped.</summary>
    public RemoteBinding? LoopbackBinding => _loopback?.Binding;

    /// <summary>The remote access's VPN listener (<see cref="StartVpnAsync"/>); null while stopped.</summary>
    public RemoteBinding? VpnBinding => _vpn?.Binding;

    /// <summary>The pairing window of this server (opened on the PC with Start, used by the devices' pair frames). Kept
    /// across restarts, so a lock after wrong proofs holds.</summary>
    public RemotePairing Pairing { get; } = new();

    /// <summary>The one-time handover of a paired browser page to the remote access's VPN address (RemoteHandover).</summary>
    public RemoteHandover Handover { get; } = new();

    /// <summary>The remote access's address for a signed-in session, signed with its key:
    /// <c>{"t":"vpn","origin","named","mac":Hmac(Ks,"vpn",origin,named)}</c> (origin <c>http://&lt;tailnet address&gt;:&lt;port&gt;</c>,
    /// named the same with the MagicDNS name the person set; both null once the remote access is off; the page checks the
    /// MAC, protocol.ts vpnMac). Sent after ready while the VPN listener runs and whenever it starts, so an already paired
    /// device learns the way on the road without a new pairing; "off" goes out when the person switches it off and, after
    /// ready, to a device that keeps the way (<see cref="VpnWanted"/>). Never to a connection that has not signed in; besides,
    /// only the security rules of the start page at home name the address (<see cref="StartPage"/>). Null when the session
    /// cannot sign frames.</summary>
    internal JsonObject? VpnFrame(RemoteSession session)
    {
        ArgumentNullException.ThrowIfNull(session);
        var vpn = VpnBinding;
        string? origin = null, named = null;
        if (vpn != null)
        {
            var port = vpn.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);
            var host = vpn.Address.AddressFamily == AddressFamily.InterNetworkV6 ? "[" + vpn.Address + "]" : vpn.Address.ToString();
            origin = "http://" + host + ":" + port;
            named = vpn.DnsName is { } name ? "http://" + name + ":" + port : null;
        }
        if (session.Sign?.Invoke(["vpn", origin ?? "", named ?? ""]) is not { } mac) return null;
        return new JsonObject { ["t"] = "vpn", ["origin"] = origin, ["named"] = named, ["mac"] = mac };
    }

    private volatile bool _vpnWanted;

    /// <summary>The person has the remote access switched on (the controller says so before any listener starts). While it is
    /// on, a listener that does not run – Tailscale reconnects, the PC woke up or just started, EmberDeck ends – takes the
    /// way on the road from no device: the phone may be out of the house before it runs again. They hear "off" only when it
    /// is switched off.</summary>
    public bool VpnWanted
    {
        get => _vpnWanted;
        set
        {
            if (_vpnWanted == value) return;
            _vpnWanted = value;
            // A running listener says it when it stops (StopVpnAsync).
            if (!value && VpnBinding == null) PushVpn();
        }
    }

    /// <summary>Whether a session that just signed in hears the remote access's address: while the VPN listener runs every
    /// one; once it is switched off those that keep the way (<paramref name="keeps"/>: the EmberDeck app, a page at home
    /// that said so), so they drop it.</summary>
    private bool SaysVpn(bool keeps) => VpnBinding != null || (keeps && !VpnWanted);

    /// <summary>Tells every signed-in session the remote access's address as it is now (<see cref="VpnFrame"/>).</summary>
    private void PushVpn()
    {
        foreach (var session in _hub.Sessions)
            if (VpnFrame(session) is { } frame) session.SendControl(frame);
    }

    /// <summary>A device signed in (its id). Raised through <c>runOnUi</c>.</summary>
    public event Action<string>? SessionOpened;

    /// <summary>Time a new connection has to sign in or pair (tests shorten or lengthen it).</summary>
    internal TimeSpan SignInTimeout { get; set; } = RemoteAuth.SignInTimeout;

    /// <summary>The clock and timers of <see cref="SignInTimeout"/> and <see cref="HttpStreamGrace"/> (tests bring their own).</summary>
    internal TimeProvider Time { get; set; } = TimeProvider.System;

    /// <summary>Reads a device from the device list before each command (tests: a list that cannot be read).</summary>
    internal Func<string, RemoteDevice?> FindDevice { get; set; }

    /// <summary>The addresses the LAN listener may bind (<see cref="RemoteSecurity.IsLanBindable"/>). Tests only let
    /// 127.0.0.1 count as such a LAN address, to run the LAN listener (sessions not secure) on a PC without one.</summary>
    internal Func<IPAddress, bool> LanBindable { get; set; } = RemoteSecurity.IsLanBindable;

    /// <summary>The addresses the VPN listener may bind (<see cref="RemoteSecurity.IsTailnetAddress"/>). Tests only let
    /// 127.0.0.1 count as such an address, to run the VPN listener on a PC without a tailnet.</summary>
    internal Func<IPAddress, bool> VpnBindable { get; set; } = RemoteSecurity.IsTailnetAddress;

    /* ---------------- start and stop ---------------- */

    /// <summary>One run of the listener. <see cref="Binding"/> is set as soon as the port is bound, before Kestrel
    /// listens. <see cref="Stop"/> is never disposed (connections may still look at it).</summary>
    private sealed class Running
    {
        private volatile RemoteBinding? _binding;
        public KestrelServer? Server { get; set; }
        public ServiceProvider Services { get; } = new ServiceCollection().BuildServiceProvider();
        public RemoteBinding? Binding { get => _binding; set => _binding = value; }
        public CancellationTokenSource Stop { get; } = new();
        public ConcurrentDictionary<Connection, byte> Connections { get; } = new();
        /// <summary>The sessions signed in through this listener, over the WebSocket or HTTP (they end with it).</summary>
        public ConcurrentDictionary<RemoteSession, byte> Sessions { get; } = new();
        public HttpState Http { get; } = new();

        public void Dispose()
        {
            Server?.Dispose();
            Services.Dispose();
        }
    }

    /// <summary>The LAN listener: binds to <paramref name="binding"/> and starts listening. Only a private LAN address
    /// (never a wildcard, loopback, public or link-local address; the USB mode's 127.0.0.1 is
    /// <see cref="StartLoopbackAsync"/>). Port 0 picks a free port (tests).</summary>
    /// <exception cref="ArgumentException">Not a bindable address or port, or a loopback binding.</exception>
    /// <exception cref="InvalidOperationException">The server runs already.</exception>
    public async Task<RemoteStartResult> StartAsync(RemoteBinding binding)
    {
        ArgumentNullException.ThrowIfNull(binding);
        // Its sessions are never secure: a loopback binding here would be the USB listener in the wrong place.
        if (binding.Loopback) throw new ArgumentException("The LAN listener never binds loopback; the USB mode uses StartLoopbackAsync.", nameof(binding));
        if (binding.Vpn) throw new ArgumentException("The LAN listener never binds the VPN address; the remote access uses StartVpnAsync.", nameof(binding));
        var address = Bindable(binding);
        await _lifecycle.WaitAsync().ConfigureAwait(false);
        try
        {
            // German like every host message the interface shows; English in src/ui/src/locales/en-host.ts.
            if (_running != null) throw new InvalidOperationException("Der lokale Server läuft schon.");
            var (result, running) = await ListenAsync(binding, address).ConfigureAwait(false);
            _running = running;
            return result;
        }
        finally { _lifecycle.Release(); }
    }

    /// <summary>The USB mode: a second listener on 127.0.0.1 with <paramref name="port"/> (the LAN listener's port; 0
    /// picks a free one in tests), beside the LAN listener or alone. No firewall rule is involved; only programs on this PC
    /// and, through adb reverse, the phone on the cable reach it. Its sessions are secure.</summary>
    /// <exception cref="ArgumentException">Not a valid port.</exception>
    /// <exception cref="InvalidOperationException">The loopback listener runs already.</exception>
    public async Task<RemoteStartResult> StartLoopbackAsync(int port)
    {
        var binding = new RemoteBinding(IPAddress.Loopback, port, true);
        var address = Bindable(binding);
        await _lifecycle.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_loopback != null) throw new InvalidOperationException("Der lokale Server läuft schon.");
            var (result, running) = await ListenAsync(binding, address).ConfigureAwait(false);
            _loopback = running;
            return result;
        }
        finally { _lifecycle.Release(); }
    }

    /// <summary>The remote access: a third listener on the PC's tailnet address (<paramref name="binding"/> with
    /// <see cref="RemoteBinding.Vpn"/>; an address of <see cref="RemoteSecurity.IsTailnetAddress"/> only, its port the LAN
    /// listener's; 0 picks a free one in tests), beside the others or alone. The controller starts it only on the Tailscale
    /// adapter and with the VPN firewall rule in place. Its sessions are not secure (plain HTTP inside the VPN tunnel).</summary>
    /// <exception cref="ArgumentException">Not a VPN binding, not a tailnet address, a MagicDNS name that is not one, or not a
    /// valid port.</exception>
    /// <exception cref="InvalidOperationException">The VPN listener runs already.</exception>
    public async Task<RemoteStartResult> StartVpnAsync(RemoteBinding binding)
    {
        ArgumentNullException.ThrowIfNull(binding);
        if (!binding.Vpn || binding.Loopback) throw new ArgumentException("The VPN listener binds a VPN binding only.", nameof(binding));
        var address = Bindable(binding);
        await _lifecycle.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_vpn != null) throw new InvalidOperationException("Der lokale Server läuft schon.");
            var (result, running) = await ListenAsync(binding, address).ConfigureAwait(false);
            _vpn = running;
            // The devices signed in now learn the way on the road at once (the app and a browser page keep it
            // and take it when they lose the PC at home).
            if (running != null) PushVpn();
            return result;
        }
        finally { _lifecycle.Release(); }
    }

    /// <summary>The address to bind for <paramref name="binding"/>; throws for anything but a private LAN address or, with
    /// <c>Loopback</c>, 127.0.0.1, or, with <c>Vpn</c>, a tailnet address (with a valid MagicDNS name or none), and for a
    /// port outside 1024–65535 (0 picks a free port).</summary>
    private IPAddress Bindable(RemoteBinding binding)
    {
        ArgumentNullException.ThrowIfNull(binding);
        var address = binding.Address.IsIPv4MappedToIPv6 ? binding.Address.MapToIPv4() : binding.Address;
        var fine = binding.Loopback ? !binding.Vpn && address.Equals(IPAddress.Loopback)
            : binding.Vpn ? VpnBindable(address) && (binding.DnsName is null || RemoteSecurity.NormalizeTailnetName(binding.DnsName) == binding.DnsName)
            : binding.DnsName is null && LanBindable(address);
        if (!fine)
            throw new ArgumentException("The remote server binds to a private LAN address, for USB 127.0.0.1, or for the remote access a tailnet address only.", nameof(binding));
        if (binding.Port != 0 && !RemoteConfig.ValidPort(binding.Port)) throw new ArgumentException("Invalid port.", nameof(binding));
        return address;
    }

    /// <summary>One listener on <paramref name="address"/>: the running listener, or null with the reason it did not
    /// start. Inside the lifecycle lock.</summary>
    private async Task<(RemoteStartResult Result, Running? Running)> ListenAsync(RemoteBinding binding, IPAddress address)
    {
        var running = new Running();
        SocketError? bindError = null;
        var transport = new SocketTransportFactory(Options.Create(new SocketTransportOptions
        {
            // No port sharing: another program cannot bind the same address and port beside or over EmberDeck.
            CreateBoundListenSocket = endpoint =>
            {
                var socket = new Socket(endpoint.AddressFamily, SocketType.Stream, ProtocolType.Tcp);
                try
                {
                    socket.ExclusiveAddressUse = true;
                    if (endpoint.AddressFamily == AddressFamily.InterNetworkV6) socket.DualMode = false;
                    socket.Bind(endpoint);
                    running.Binding = binding with { Address = address, Port = ((IPEndPoint)socket.LocalEndPoint!).Port };
                    return socket;
                }
                catch (SocketException ex)
                {
                    bindError = ex.SocketErrorCode;
                    socket.Dispose();
                    throw;
                }
            },
        }), NullLoggerFactory.Instance);
        var options = new KestrelServerOptions
        {
            AddServerHeader = false,
            AllowSynchronousIO = false,
            ApplicationServices = running.Services,
        };
        options.Limits.MaxConcurrentConnections = MaxHttpConnections;
        // Kestrel's own count as a second line behind the server's (SocketAsync), which answers 503 first.
        options.Limits.MaxConcurrentUpgradedConnections = MaxConnections;
        options.Limits.MaxRequestHeadersTotalSize = HeaderLimit;
        options.Limits.MaxRequestLineSize = RequestLineLimit;
        options.Limits.MaxRequestHeaderCount = 64;
        options.Limits.RequestHeadersTimeout = HeaderTimeout;
        options.Limits.KeepAliveTimeout = TimeSpan.FromSeconds(10);
        options.Limits.MaxRequestBodySize = 0;
        options.Listen(new IPEndPoint(address, binding.Port), listen => listen.Protocols = HttpProtocols.Http1);

        var kestrel = running.Server = new KestrelServer(Options.Create(options), transport, NullLoggerFactory.Instance);
        var sockets = new WebSocketMiddleware(context => HandleAsync(context, running), Options.Create(new WebSocketOptions { KeepAliveInterval = KeepAlive }),
            NullLoggerFactory.Instance);
        try
        {
            await kestrel.StartAsync(new Application(sockets.Invoke), CancellationToken.None).ConfigureAwait(false);
        }
        catch (Exception) when (bindError is SocketError.AddressAlreadyInUse or SocketError.AccessDenied)
        {
            Log.Info(Area, "bind: " + bindError);
            running.Dispose();
            return (bindError == SocketError.AccessDenied ? RemoteStartResult.PortReserved : RemoteStartResult.PortInUse, null);
        }
        catch
        {
            running.Dispose();
            throw;
        }
        Log.Info(Area, "started" + (binding.Loopback ? " (loopback)" : binding.Vpn ? " (vpn)" : ""));
        return (RemoteStartResult.Ok, running);
    }

    /// <summary>Stops the listener of <see cref="StartAsync"/>: its sessions get <c>{"t":"bye","reason":…}</c> ("update"
    /// for an update, otherwise "stopped" – the reasons protocol v1 knows) and are closed with 4503, its connections still
    /// signing in or pairing are closed with 4503, then it is released; the pairing window closes when no listener is
    /// left. The loopback listener runs on. Safe to call when stopped.</summary>
    /// <param name="reason">"update", "stopped" or a host reason such as "publicProfile" (sent as "stopped").</param>
    public async Task StopAsync(string reason)
    {
        await _lifecycle.WaitAsync().ConfigureAwait(false);
        try
        {
            var running = _running;
            _running = null;
            await StopListenerAsync(running, reason).ConfigureAwait(false);
        }
        finally { _lifecycle.Release(); }
    }

    /// <summary>The USB mode's devices get <c>{"t":"bye","reason":…}</c> and are closed with 4503 while the loopback listener
    /// keeps its port: adb's rules are removed next, and only then <see cref="StopLoopbackAsync"/> releases the port (no
    /// rule ever points at a port another program could take). Safe to call when stopped.</summary>
    public async Task ByeLoopbackAsync(string reason)
    {
        await _lifecycle.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_loopback is not { } running) return;
            await _hub.StopAll(reason == "update" ? "update" : "stopped", running.Sessions.ContainsKey).ConfigureAwait(false);
        }
        finally { _lifecycle.Release(); }
    }

    /// <summary>Stops the USB mode's loopback listener like <see cref="StopAsync"/> stops the LAN listener (which runs on).</summary>
    public async Task StopLoopbackAsync(string reason)
    {
        await _lifecycle.WaitAsync().ConfigureAwait(false);
        try
        {
            var running = _loopback;
            _loopback = null;
            await StopListenerAsync(running, reason).ConfigureAwait(false);
        }
        finally { _lifecycle.Release(); }
    }

    /// <summary>Stops the remote access's VPN listener like <see cref="StopAsync"/> stops the LAN listener (the others run
    /// on).</summary>
    public async Task StopVpnAsync(string reason)
    {
        await _lifecycle.WaitAsync().ConfigureAwait(false);
        try
        {
            var running = _vpn;
            _vpn = null;
            await StopListenerAsync(running, reason).ConfigureAwait(false);
            if (running != null)
            {
                // No handover into a listener that is gone; the devices still signed in drop the way on the road when it was
                // switched off.
                Handover.Clear();
                if (!VpnWanted) PushVpn();
            }
        }
        finally { _lifecycle.Release(); }
    }

    /// <summary>One listener's stop, inside the lifecycle lock (the field is cleared already).</summary>
    private async Task StopListenerAsync(Running? running, string reason)
    {
        if (running == null) return;
        if (_running == null && _loopback == null && _vpn == null) Pairing.Cancel();
        // Under the session gate: a sign-in either joined this listener's sessions before (ended below) or sees the stop.
        lock (_sessionGate) running.Stop.Cancel();
        await _hub.StopAll(reason == "update" ? "update" : "stopped", running.Sessions.ContainsKey).ConfigureAwait(false);
        using (var patience = new CancellationTokenSource(TimeSpan.FromSeconds(2)))
        {
            try { await running.Server!.StopAsync(patience.Token).ConfigureAwait(false); }
            catch (OperationCanceledException) { Log.Info(Area, "stop: connections aborted"); }
        }
        foreach (var connection in running.Connections.Keys) connection.Abort();
        running.Dispose();
        Log.Info(Area, "stopped" + (running.Binding?.Loopback == true ? " (loopback)" : running.Binding?.Vpn == true ? " (vpn)" : ""));
    }

    public async ValueTask DisposeAsync()
    {
        await StopLoopbackAsync("stopped").ConfigureAwait(false);
        await StopVpnAsync("stopped").ConfigureAwait(false);
        await StopAsync("stopped").ConfigureAwait(false);
    }

    /// <summary>Kestrel's request loop without the ASP.NET host.</summary>
    private sealed class Application(RequestDelegate run) : IHttpApplication<HttpContext>
    {
        public HttpContext CreateContext(IFeatureCollection contextFeatures) => new DefaultHttpContext(contextFeatures);
        public Task ProcessRequestAsync(HttpContext context) => run(context);
        public void DisposeContext(HttpContext context, Exception? exception) { }
    }

    /* ---------------- HTTP ---------------- */

    /// <summary>The server's own Host value ("address:port"), used for the headers of answers before the Host passed.</summary>
    private static string OwnHost(RemoteBinding binding) =>
        (binding.Address.AddressFamily == AddressFamily.InterNetworkV6 ? $"[{binding.Address}]" : binding.Address.ToString())
        + ":" + binding.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>One request; a failure that was not answered yet becomes a 500 with the security headers (only its type
    /// is logged). Then the rest of a body that no handler read – every refusal answers before the body – is read and
    /// dropped within the limits (<see cref="FinishBodyAsync"/>), so the answer arrives whole and the connection stays
    /// usable.</summary>
    private async Task HandleAsync(HttpContext context, Running running)
    {
        try { await ServeAsync(context, running).ConfigureAwait(false); }
        catch (Exception ex) when (ex is not OperationCanceledException || !context.RequestAborted.IsCancellationRequested)
        {
            Log.Info(Area, "request: " + ex.GetType().Name);
            var response = context.Response;
            if (response.HasStarted || running.Binding is not { } binding) { context.Abort(); return; }
            response.Clear();
            foreach (var (name, value) in RemoteSecurity.Headers(OwnHost(binding))) response.Headers[name] = value;
            Status(response, StatusCodes.Status500InternalServerError);
        }
        await FinishBodyAsync(context).ConfigureAwait(false);
    }

    private async Task ServeAsync(HttpContext context, Running running)
    {
        var request = context.Request;
        var response = context.Response;
        // Set when the port was bound, before Kestrel listens: never missing for a request.
        if (running.Binding is not { } binding) { context.Abort(); return; }
        var hosts = request.Headers.Host;
        var host = hosts.Count == 1 ? hosts[0] : null;
        var hostAllowed = host != null && RemoteSecurity.IsAllowedHost(host, binding);
        // Only the start page names the way on the road (its own rules decide what the page may do); no other answer does.
        foreach (var (name, value) in RemoteSecurity.Headers(hostAllowed ? host! : OwnHost(binding), hostAllowed && StartPage(context) ? RoadOf(binding) : null, RoadPicture(context, binding))) response.Headers[name] = value;
        // The request target exactly as sent (Kestrel's Path is decoded and normalised): never decoded here.
        var raw = context.Features.Get<IHttpRequestFeature>()?.RawTarget ?? "";
        var query = raw.IndexOf('?');
        var path = query < 0 ? raw : raw[..query];
        var route = RemoteRouteClasses.Of(path);
        if (string.IsNullOrEmpty(host)) { Refuse(context, StatusCodes.Status400BadRequest, RemoteRefusalCodes.HostMissing, route, binding); return; }
        if (!hostAllowed)
        {
            // A document navigation gets the same fixed help page as a 403 (only the code, nothing of the request); the
            // rest, also a script's request after DNS rebinding (Sec-Fetch-Dest: empty), stays empty.
            if (WantsPage(request, path)) await PageAsync(context, StatusCodes.Status421MisdirectedRequest, RemoteRefusalCodes.HostMismatch, route, binding).ConfigureAwait(false);
            else Refuse(context, StatusCodes.Status421MisdirectedRequest, RemoteRefusalCodes.HostMismatch, route, binding);
            return;
        }

        // Sent by browsers only to secure origins: checked when present, never required. Another site passes only with a
        // real top-level navigation to "/" (RemoteSecurity.IsAllowedFetch, THREAT_MODEL T21), the same on both listeners.
        var site = request.Headers["Sec-Fetch-Site"];
        if (!RemoteSecurity.IsAllowedFetch(site, request.Headers["Sec-Fetch-Mode"], request.Headers["Sec-Fetch-Dest"], request.Method, raw))
        {
            await ForbiddenAsync(context, RemoteRefusalCodes.FetchSite, route, path, binding).ConfigureAwait(false);
            return;
        }
        var origins = request.Headers.Origin;
        // On the road this server's page at home keeps its address and signs in here (httpTransport.ts createDeviceTransport).
        if (binding.Vpn && path == "/ws" && origins.Count == 1 && site.Count == 0 && RemoteSecurity.IsHomeOrigin(origins[0], Binding?.Port ?? binding.Port, LanBindable)
            && HttpMethods.IsGet(request.Method) && context.WebSockets.IsWebSocketRequest)
        {
            await SocketAsync(context, running, binding, fromHome: true).ConfigureAwait(false);
            return;
        }
        if (origins.Count > 1 || (origins.Count == 1 && !RemoteSecurity.IsAllowedOrigin(origins[0], host!)))
        {
            await ForbiddenAsync(context, RemoteRefusalCodes.Origin, route, path, binding).ConfigureAwait(false);
            return;
        }

        if (path.StartsWith("/api/", StringComparison.Ordinal))
        {
            await ApiAsync(context, running, binding, path).ConfigureAwait(false);
            return;
        }

        var get = HttpMethods.IsGet(request.Method);
        if (!get && !HttpMethods.IsHead(request.Method))
        {
            response.Headers.Allow = "GET, HEAD";
            Status(response, StatusCodes.Status405MethodNotAllowed);
            return;
        }
        if (!path.StartsWith('/')) { Status(response, StatusCodes.Status404NotFound); return; }

        if (path == "/ws")
        {
            if (!get || !context.WebSockets.IsWebSocketRequest) { Status(response, StatusCodes.Status400BadRequest); return; }
            // A WebSocket always carries Origin; it must be exactly this page. Sec-Fetch-Site, when sent, must be
            // same-origin (not "none": a socket is never a navigation).
            if (origins.Count != 1 || (site.Count == 1 && site[0] != "same-origin"))
            {
                Refuse(context, StatusCodes.Status403Forbidden, RemoteRefusalCodes.WsOrigin, route, binding);
                return;
            }
            await SocketAsync(context, running, binding).ConfigureAwait(false);
            return;
        }
        if (path.StartsWith("/m/", StringComparison.Ordinal))
        {
            await PictureAsync(context, path, get).ConfigureAwait(false);
            return;
        }
        if (!_files.TryGet(path, out var file)) { Status(response, StatusCodes.Status404NotFound); return; }
        response.ContentType = file.ContentType;
        response.Headers.CacheControl = file.Immutable ? RemoteStatic.ImmutableCache : !binding.Vpn && !binding.Loopback && RemoteStatic.IsStartFile(path) ? RemoteStatic.StartCache : "no-store";
        var (body, encoding) = file.For(request.Headers.AcceptEncoding);
        if (file.Compressible) response.Headers.Vary = "Accept-Encoding";
        if (encoding != null) response.Headers.ContentEncoding = encoding;
        response.ContentLength = body.Length;
        if (get) await response.Body.WriteAsync(body, context.RequestAborted).ConfigureAwait(false);
        if (get && route == RemoteRouteClasses.Doc) NoteDocument(RemoteListeners.Of(binding), RemotePairSteps.Of(raw));
    }

    /// <summary>The VPN listener as the pages of <paramref name="binding"/>'s listener may use it on the road: only the LAN
    /// listener's pages do; the others stay with their own server.</summary>
    private RemoteBinding? RoadOf(RemoteBinding binding) => binding.Vpn || binding.Loopback ? null : VpnBinding;

    /// <summary>The document of the phone's page is asked for.</summary>
    private static bool StartPage(HttpContext context) =>
        context.Features.Get<IHttpRequestFeature>()?.RawTarget is { } raw && (raw == "/" || raw.StartsWith("/?", StringComparison.Ordinal));

    /// <summary>A picture the VPN listener serves: the page at home shows it on the road (RemoteSecurity.Headers).</summary>
    private static bool RoadPicture(HttpContext context, RemoteBinding binding) =>
        binding.Vpn && context.Features.Get<IHttpRequestFeature>()?.RawTarget.StartsWith("/m/", StringComparison.Ordinal) == true;

    private static void Status(HttpResponse response, int status)
    {
        response.StatusCode = status;
        response.ContentLength = 0;
    }

    /// <summary>A refusal without a body: the status, counted and (throttled) logged under <paramref name="code"/>.</summary>
    private void Refuse(HttpContext context, int status, string code, string route, RemoteBinding binding)
    {
        Status(context.Response, status);
        NoteRefusal(code, route, binding);
    }

    /// <summary>A 403 of the Sec-Fetch-Site or Origin check: for a document navigation (<see cref="WantsPage"/>) the fixed
    /// help page with the reason code (<see cref="RemoteForbiddenPage"/>), otherwise empty. The security headers are set
    /// already; nothing of the request goes into the answer.</summary>
    private async Task ForbiddenAsync(HttpContext context, string code, string route, string path, RemoteBinding binding)
    {
        if (!WantsPage(context.Request, path)) { Refuse(context, StatusCodes.Status403Forbidden, code, route, binding); return; }
        await PageAsync(context, StatusCodes.Status403Forbidden, code, route, binding).ConfigureAwait(false);
    }

    /// <summary>A refusal with the fixed help page (<see cref="RemoteForbiddenPage"/>: the status and the reason code only),
    /// counted and logged like <see cref="Refuse"/>. The security headers are set already.</summary>
    private async Task PageAsync(HttpContext context, int status, string code, string route, RemoteBinding binding)
    {
        NoteRefusal(code, route, binding);
        var response = context.Response;
        var page = RemoteForbiddenPage.For(code, status);
        response.StatusCode = status;
        response.ContentType = "text/html; charset=utf-8";
        response.ContentLength = page.Length;
        await response.Body.WriteAsync(page, context.RequestAborted).ConfigureAwait(false);
    }

    /// <summary>A GET that shows its answer as a page: <c>Sec-Fetch-Dest: document</c> exactly once, or no Sec-Fetch-Dest
    /// and an Accept with text/html; never for /api/*, /ws or /m/ (HEAD gets no body anyway).</summary>
    private static bool WantsPage(HttpRequest request, string path)
    {
        if (!HttpMethods.IsGet(request.Method) || path == "/ws" || path.StartsWith("/api/", StringComparison.Ordinal) || path.StartsWith("/m/", StringComparison.Ordinal))
            return false;
        var dest = request.Headers["Sec-Fetch-Dest"];
        if (dest.Count > 0) return dest.Count == 1 && dest[0] == "document";
        return request.Headers.Accept.Any(a => a != null && a.Contains("text/html", StringComparison.OrdinalIgnoreCase));
    }

    /* ---------------- refusals ---------------- */

    /// <summary>The refusals' count and throttled log (tests set its clock and catch its lines).</summary>
    internal RemoteRefusalLog RefusalLog { get; } = new();

    /// <summary>What the server refused so far (counts per <see cref="RemoteRefusalCodes"/> code, the last refusal) and
    /// when each listener last served the page. Holds no address, host, origin, header or path.</summary>
    public RemoteRefusalSnapshot Refusals => RefusalLog.Snapshot();

    /// <summary>A request or connection was refused (code, route class, listener, time). Raised on the request's thread
    /// for every refusal, not throttled: a handler must be quick, thread-safe and hand over to the UI thread itself; a
    /// failing handler is logged by its type.</summary>
    public event Action<RemoteRefusal>? Refused;

    /// <summary>The page ("/") went out with 200 to a GET on a listener (the browser reached the server). Raised on the
    /// request's thread, like <see cref="Refused"/>.</summary>
    public event Action<RemoteDocumentServed>? DocumentServed;

    /// <summary>Counts, logs (throttled) and announces a refusal. Only fixed words.</summary>
    internal void NoteRefusal(string code, string route, bool loopback) => NoteRefusal(code, route, loopback ? RemoteListeners.Loopback : RemoteListeners.Lan);

    /// <summary>A refusal on the listener of <paramref name="binding"/> ("loopback", "lan" or "vpn").</summary>
    internal void NoteRefusal(string code, string route, RemoteBinding binding) => NoteRefusal(code, route, RemoteListeners.Of(binding));

    private void NoteRefusal(string code, string route, string listener)
    {
        var refusal = RefusalLog.Record(code, route, listener);
        try { Refused?.Invoke(refusal); }
        catch (Exception ex) { Log.Info(Area, "refused handler: " + ex.GetType().Name); }
    }

    private void NoteDocument(string listener, string? step)
    {
        var served = RefusalLog.Served(listener) with { Step = step };
        try { DocumentServed?.Invoke(served); }
        catch (Exception ex) { Log.Info(Area, "document handler: " + ex.GetType().Name); }
    }

    /// <summary>/m/&lt;cap&gt;/&lt;art&gt;/&lt;key&gt;: only for the capability of a live session, only an art the
    /// session's data areas allow; the key goes to <see cref="RemotePictures"/> still encoded.</summary>
    private async Task PictureAsync(HttpContext context, string path, bool get)
    {
        var response = context.Response;
        var parts = path["/m/".Length..].Split('/', 3);
        if (parts.Length != 3 || !RemoteCrypto.TryFromB64Url(parts[0], 16, out _) || !RemoteFieldPolicy.ImageHosts.TryGetValue(parts[1], out var needed)
            || !_hub.TryFindByCap(parts[0], out var session) || !RemoteFieldPolicy.Granted(session.Scopes, needed))
        {
            Status(response, StatusCodes.Status404NotFound);
            return;
        }
        var picture = _pictures.TryRead(parts[1], parts[2]);
        if (picture == null || session.IsClosed) { Status(response, StatusCodes.Status404NotFound); return; }
        response.ContentType = picture.ContentType;
        if (picture.Bytes is { } bytes)
        {
            response.ContentLength = bytes.Length;
            if (get) await response.Body.WriteAsync(bytes, context.RequestAborted).ConfigureAwait(false);
            return;
        }
        try
        {
            await using var stream = new FileStream(picture.FilePath!, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 81920, useAsync: true);
            if (stream.Length is <= 0 or > RemotePictures.FileLimit) { Status(response, StatusCodes.Status404NotFound); return; }
            response.ContentLength = stream.Length;
            if (get) await stream.CopyToAsync(response.Body, context.RequestAborted).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException && !response.HasStarted)
        {
            Log.Swallow(Area, ex);
            Status(response, StatusCodes.Status404NotFound);
        }
    }

    /* ---------------- WebSocket ---------------- */

    /// <param name="fromHome">The socket comes from this server's page at home (its origin is not this listener's): such a page
    /// only signs in here.</param>
    private async Task SocketAsync(HttpContext context, Running running, RemoteBinding binding, bool fromHome = false)
    {
        var placed = Interlocked.Increment(ref _sockets) <= MaxConnections;
        var unsigned = new UnsignedPlace(this);
        try
        {
            if (!placed || !unsigned.Taken)
            {
                Busy(context.Response);
                NoteRefusal(RemoteRefusalCodes.Busy, RemoteRouteClasses.Ws, binding);
                return;
            }
            WebSocket socket;
            try
            {
                socket = await context.WebSockets.AcceptWebSocketAsync(new WebSocketAcceptContext
                {
                    DangerousEnableCompression = false,
                    KeepAliveInterval = KeepAlive,
                    KeepAliveTimeout = KeepAlive,
                }).ConfigureAwait(false);
            }
            catch (Exception ex) when (ex is IOException or InvalidOperationException or WebSocketException or OperationCanceledException)
            {
                // InvalidOperationException: Kestrel's own count of upgraded connections is full.
                Log.Info(Area, "accept: " + ex.GetType().Name);
                if (!context.Response.HasStarted) Busy(context.Response);
                NoteRefusal(RemoteRefusalCodes.Busy, RemoteRouteClasses.Ws, binding);
                return;
            }
            // A page the browser kept asks for no document any more: its connection says that the phone gets through.
            if (!binding.Loopback) RefusalLog.Served(RemoteListeners.Of(binding));
            using (socket)
            {
                var connection = new Connection(this, running, binding, socket, unsigned, context.Connection.RemoteIpAddress, fromHome);
                running.Connections.TryAdd(connection, 0);
                try { await connection.RunAsync().ConfigureAwait(false); }
                finally { running.Connections.TryRemove(connection, out _); }
            }
        }
        finally
        {
            unsigned.Release();
            Interlocked.Decrement(ref _sockets);
        }
    }

    /// <summary>A place among the <see cref="MaxUnsignedConnections"/>, given back once (when the device signed in or
    /// the connection ended).</summary>
    private sealed class UnsignedPlace
    {
        private readonly RemoteServer _server;
        private int _released;

        public UnsignedPlace(RemoteServer server)
        {
            _server = server;
            Taken = Interlocked.Increment(ref server._unsigned) <= MaxUnsignedConnections;
        }

        public bool Taken { get; }

        public void Release()
        {
            if (Interlocked.Exchange(ref _released, 1) == 0) Interlocked.Decrement(ref _server._unsigned);
        }
    }

    private static void Busy(HttpResponse response)
    {
        response.Headers.RetryAfter = "5";
        Status(response, StatusCodes.Status503ServiceUnavailable);
    }

    /// <summary>A step for the UI thread whose end nobody waits for; its failure is logged by type.</summary>
    private void Post(Action action, string what)
    {
        try
        {
            _ = _runOnUi(() => { action(); return Task.CompletedTask; })
                .ContinueWith(t => Log.Info(Area, what + ": " + t.Exception!.GetBaseException().GetType().Name), CancellationToken.None,
                    TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
        }
        catch (Exception ex) { Log.Info(Area, what + ": " + ex.GetType().Name); }
    }

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    private enum FrameKind { Text, Closed, TooBig, Binary, BadText }

    private readonly record struct Frame(FrameKind Kind, string? Text = null);

    /// <summary>Share of the rate limits' refill (tests: 0, so exactly the burst passes).</summary>
    internal double RateRefill { get; set; } = 1;

    /// <summary>Allows <c>perSecond</c> on average and bursts up to <c>burst</c> (not thread-safe: one reader thread, or
    /// under the caller's lock).</summary>
    private sealed class RateGate(double perSecond, double burst)
    {
        private readonly double _burst = burst;
        private double _tokens = burst;
        private long _last = Stopwatch.GetTimestamp();

        public bool TryTake()
        {
            var now = Stopwatch.GetTimestamp();
            _tokens = Math.Min(_burst, _tokens + (now - _last) * perSecond / Stopwatch.Frequency);
            _last = now;
            if (_tokens < 1) return false;
            _tokens -= 1;
            return true;
        }
    }

    /// <summary>What becomes of a command whose MAC and seq passed.</summary>
    private enum CommandAdmission { Run, Drop, DropAndClose }

    /// <summary>The command limits of one session, the same on the WebSocket and over HTTP: <see cref="CommandsPerSecond"/>
    /// with bursts of <see cref="CommandBurst"/>, at most <see cref="MaxCommandsInFlight"/> running, and
    /// <see cref="DropsToClose"/> dropped within <see cref="DropWindow"/> count as lasting load (close 4429, done by the
    /// caller). Thread-safe (HTTP requests run in parallel).</summary>
    private sealed class CommandGate(double refill)
    {
        private readonly object _gate = new();
        private readonly RateGate _rate = new(CommandsPerSecond * refill, CommandBurst);
        private readonly Stopwatch _window = Stopwatch.StartNew();
        private int _drops, _running;

        public CommandAdmission TryStart()
        {
            lock (_gate)
            {
                if (_rate.TryTake() && _running < MaxCommandsInFlight)
                {
                    _running++;
                    return CommandAdmission.Run;
                }
                if (_window.Elapsed > DropWindow) { _window.Restart(); _drops = 0; }
                return ++_drops >= DropsToClose ? CommandAdmission.DropAndClose : CommandAdmission.Drop;
            }
        }

        public void Done()
        {
            lock (_gate) _running--;
        }
    }

    /// <summary>One command on the UI thread, for a WebSocket and an HTTP session alike: nothing for a closing session;
    /// the device's rights read again from the device list; the answer reduced by the command table.</summary>
    private async Task RunCommandAsync(RemoteSession session, string? id, string method, string a)
    {
        try
        {
            Task? files = null;
            await _runOnUi(async () =>
            {
                if (session.IsClosed) return;
                RemoteDevice? stored;
                try { stored = FindDevice(session.Device.Id); }
                catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException)
                {
                    // Not readable right now: close without the revoke code, the device signs in again.
                    Log.Info(Area, "rights: " + ex.GetType().Name);
                    session.Close(RemoteSession.Failed);
                    return;
                }
                if (stored == null)
                {
                    session.End(new JsonObject { ["t"] = "bye", ["reason"] = "revoked" }, RemoteCloseCodes.Revoked);
                    return;
                }
                if (!RemoteDeviceStore.SameRights(stored, session.Device))
                {
                    // Never with the old rights: the device signs in again and gets the new ones.
                    session.Close(RemoteSession.Normal);
                    return;
                }
                if (stored.LayoutId != session.LayoutId || stored.InterfaceDesign != session.Device.InterfaceDesign)
                    _hub.Reassign(stored.Id, stored.LayoutId, stored.InterfaceDesign);

                // The remote access's one-time handover: a nonce for this device only, only while the VPN listener runs
                // (every paired device may ask: it moves the same device to the VPN address, with no right of its own).
                if (method == RemoteHandover.StartMethod)
                {
                    var nonce = VpnBinding == null ? null : Handover.Issue(stored.Id, session.VpnKey, DateTimeOffset.UtcNow);
                    if (nonce == null) { session.Respond(id, null, RemoteRefused.NotGranted().Message); return; }
                    Log.Info(Area, "handover offered");
                    session.Respond(id, new JsonObject { ["nonce"] = nonce, ["seconds"] = (int)RemoteHandover.Lifetime.TotalSeconds }, null);
                    return;
                }

                // Photos and files for the PC (RemoteServer.Upload.cs): allowed here, done elsewhere, awaited below.
                if (Uploads is { } uploads && RemoteUploads.Handles(method))
                {
                    if (uploads.Allows(stored)) files = FilesAsync(uploads, session, id, method, a);
                    else session.Respond(id, null, RemoteRefused.NotGranted().Message);
                    return;
                }

                var name = RemoteCommandTable.Names.Contains(method, StringComparer.Ordinal) ? method : "unbekannt";
                try
                {
                    JsonNode? args;
                    try { args = JsonNode.Parse(a, documentOptions: ArgsJson); }
                    catch (JsonException) { throw Arg.Invalid("args"); }
                    var result = await _commands.RunAsync(session, method, args);
                    session.Respond(id, result, null);
                }
                catch (Exception ex)
                {
                    if (!RemoteRefused.IsAnswer(ex))
                    {
                        Log.Error("remote-command", ex, name);
                        AppControl.Record(AppControl.FeatureOf(name), ex);
                    }
                    session.Respond(id, null, CommandErrors.Describe(ex, name));
                }
            }).ConfigureAwait(false);
            if (files != null) await files.ConfigureAwait(false);
        }
        catch (Exception ex) { Log.Info(Area, "command: " + ex.GetType().Name); }
    }

    /// <summary>One WebSocket: challenge, sign-in or pairing, then the session's frames. <c>source</c>: the connection's
    /// remote address, only for the pairing's count of wrong proofs (never logged or shown).</summary>
    private sealed class Connection(RemoteServer server, Running running, RemoteBinding binding, WebSocket socket, UnsignedPlace unsigned, IPAddress? source, bool fromHome)
    {
        private readonly byte[] _buffer = new byte[MaxMessage + 1];
        // On the VPN listener a handed-over page signs in with the device's VPN key too (RemoteHandover); the page at home
        // holds the device's own.
        private readonly RemoteAuth _auth = new() { AcceptVpnKey = binding.Vpn && !fromHome };
        private readonly TaskCompletionSource _readerDone = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private volatile Task? _closing;
        private Viewport? _viewport;
        private string _form = "phone";
        // What the hello said about the EmberDeck app (display only, RemoteServer.ReadClient).
        private string? _client;
        // The page keeps an address for on the road (RemoteServer.KeepsRoad).
        private bool _road;
        private bool _hello;

        public void Abort()
        {
            try { socket.Abort(); }
            catch (Exception ex) when (ex is ObjectDisposedException or InvalidOperationException) { /* gone already */ }
        }

        public async Task RunAsync()
        {
            try
            {
                await SendAsync(RemoteAuth.ChallengeFrame(_auth.NewChallenge())).ConfigureAwait(false);
                if (await SignInAsync().ConfigureAwait(false) is { } device) await SessionAsync(device).ConfigureAwait(false);
            }
            catch (Exception ex) when (ex is WebSocketException or IOException or OperationCanceledException or ObjectDisposedException)
            {
                // The link went away; nothing to answer.
            }
            finally
            {
                _readerDone.TrySetResult();
                _auth.SignOut();
                await EndAsync().ConfigureAwait(false);
            }
        }

        /* ---------- frames ---------- */

        /// <summary>The next whole frame, at most <see cref="MaxMessage"/> bytes of strict UTF-8 text.</summary>
        private async Task<Frame> ReceiveAsync()
        {
            var count = 0;
            while (true)
            {
                if (count >= _buffer.Length) return new Frame(FrameKind.TooBig);
                var result = await socket.ReceiveAsync(_buffer.AsMemory(count), CancellationToken.None).ConfigureAwait(false);
                if (result.MessageType == WebSocketMessageType.Close) return new Frame(FrameKind.Closed);
                if (result.MessageType == WebSocketMessageType.Binary) return new Frame(FrameKind.Binary);
                count += result.Count;
                if (count > MaxMessage) return new Frame(FrameKind.TooBig);
                if (result.EndOfMessage) break;
            }
            try { return new Frame(FrameKind.Text, StrictUtf8.GetString(_buffer, 0, count)); }
            catch (DecoderFallbackException) { return new Frame(FrameKind.BadText); }
        }

        /// <summary>A frame before the session exists (challenge, pairWait, paired).</summary>
        private async Task SendAsync(JsonObject frame)
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            await socket.SendAsync(Encoding.UTF8.GetBytes(frame.ToJsonString()), WebSocketMessageType.Text, true, timeout.Token).ConfigureAwait(false);
        }

        /// <summary>Closes with <paramref name="code"/>: the close frame, then a short wait for the device's answer (read by
        /// <paramref name="reader"/>, or read here when no reader runs). Returns after at most <see cref="CloseSend"/> plus
        /// <see cref="CloseAnswer"/>. A device that answered has every frame and the link ends normally; one that did not
        /// is aborted after <see cref="CloseGrace"/> (<see cref="_closing"/>). An abort right away would drop the bye and
        /// the close frame from a device that is merely slow to read (Windows discards unread data on a reset).</summary>
        private async Task CloseAsync(int code, Task? reader)
        {
            try
            {
                if (socket.State is WebSocketState.Open or WebSocketState.CloseReceived)
                {
                    using var timeout = new CancellationTokenSource(CloseSend);
                    await socket.CloseOutputAsync((WebSocketCloseStatus)code, null, timeout.Token).ConfigureAwait(false);
                }
            }
            catch (Exception ex) when (ex is WebSocketException or IOException or OperationCanceledException or ObjectDisposedException)
            {
                Abort();
                return;
            }
            if (socket.State is WebSocketState.Closed or WebSocketState.Aborted) return;
            var finished = FinishCloseAsync(reader ?? DrainAsync());
            _closing = finished;
            await Task.WhenAny(finished, Task.Delay(CloseAnswer)).ConfigureAwait(false);
        }

        /// <summary>The rest of a close: the device's answer or, after <see cref="CloseGrace"/>, the abort.</summary>
        private async Task FinishCloseAsync(Task reader)
        {
            await Task.WhenAny(reader, Task.Delay(CloseGrace)).ConfigureAwait(false);
            if (socket.State != WebSocketState.Closed) Abort();
        }

        /// <summary>Ends the link at the end of the connection: a close still in progress finishes first (answer or
        /// abort); a link closed by both sides ends normally, anything else is cut.</summary>
        private async Task EndAsync()
        {
            if (_closing is { } closing) await closing.ConfigureAwait(false);
            if (socket.State != WebSocketState.Closed) Abort();
        }

        /// <summary>Reads until the device's close frame (after ours), dropping whatever comes before it.</summary>
        private async Task DrainAsync()
        {
            try
            {
                while ((await ReceiveAsync().ConfigureAwait(false)).Kind != FrameKind.Closed) { }
            }
            catch (Exception ex) when (ex is WebSocketException or IOException or OperationCanceledException or ObjectDisposedException) { /* gone */ }
        }

        private static JsonObject? Parse(string text, JsonDocumentOptions options)
        {
            try { return JsonNode.Parse(text, documentOptions: options) as JsonObject; }
            catch (JsonException) { return null; }
        }

        /// <summary>The close code for a frame that is not usable text; null for a text frame.</summary>
        private static int? BadFrame(Frame frame) => frame.Kind switch
        {
            FrameKind.TooBig => RemoteCloseCodes.TooBig,
            FrameKind.Binary => (int)WebSocketCloseStatus.InvalidMessageType,
            FrameKind.BadText => (int)WebSocketCloseStatus.InvalidPayloadData,
            _ => null,
        };

        /* ---------- sign-in ---------- */

        /// <summary>hello, then auth (the signed-in device is returned) or pair (handled here, null), within the sign-in
        /// time. Nothing but the challenge has gone out before.</summary>
        private async Task<RemoteDevice?> SignInAsync()
        {
            var started = server.Time.GetTimestamp();
            var frames = 0;
            var pending = ReceiveAsync();
            while (true)
            {
                // The frame count bounds the loop; the time counts from the challenge.
                var left = server.SignInTimeout - server.Time.GetElapsedTime(started);
                var arrived = pending.IsCompleted
                    || (left > TimeSpan.Zero && await Task.WhenAny(pending, Task.Delay(left, server.Time, running.Stop.Token)).ConfigureAwait(false) == pending);
                if (!arrived)
                {
                    await CloseAsync(running.Stop.IsCancellationRequested ? RemoteCloseCodes.Shutdown : RemoteCloseCodes.SignInTimeout, pending).ConfigureAwait(false);
                    return null;
                }
                var frame = await pending.ConfigureAwait(false);
                if (frame.Kind == FrameKind.Closed) { await CloseAsync(RemoteSession.Normal, null).ConfigureAwait(false); return null; }
                if (BadFrame(frame) is { } bad) { await CloseAsync(bad, null).ConfigureAwait(false); return null; }
                if (++frames > FramesBeforeSignIn || Parse(frame.Text!, FrameJson) is not { } json)
                {
                    await CloseAsync(RemoteCloseCodes.AuthFailed, null).ConfigureAwait(false);
                    return null;
                }
                switch (Text(json["t"]))
                {
                    case "hello":
                        Hello(json);
                        break;
                    case "auth":
                        return await AuthAsync(json).ConfigureAwait(false);
                    case "pair" or "handover" when fromHome:
                        // Both belong to a page of this listener; from the page at home there is only the sign-in.
                        server.NoteRefusal(RemoteRefusalCodes.Auth, RemoteRouteClasses.Ws, binding);
                        await CloseAsync(RemoteCloseCodes.AuthFailed, null).ConfigureAwait(false);
                        return null;
                    case "pair":
                        await PairAsync(json).ConfigureAwait(false);
                        return null;
                    case "handover":
                        await HandoverAsync(json).ConfigureAwait(false);
                        return null;
                }
                pending = ReceiveAsync();
            }
        }

        /// <summary>The size and kind the device reported (first hello only).</summary>
        private void Hello(JsonObject hello)
        {
            if (_hello) return;
            _hello = true;
            (_viewport, _form) = ReadHello(hello);
            _client = ReadClient(hello);
            _road = KeepsRoad(hello);
        }

        private async Task<RemoteDevice?> AuthAsync(JsonObject frame)
        {
            AuthResult result;
            try { result = _auth.Authenticate(frame, server._devices, DateTimeOffset.UtcNow, _viewport, _client); }
            catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException or CryptographicException)
            {
                // The device list cannot be read or written right now: no revoke code, the device tries again.
                Log.Info(Area, "sign-in: " + ex.GetType().Name);
                await CloseAsync(RemoteSession.Failed, null).ConfigureAwait(false);
                return null;
            }
            switch (result)
            {
                case AuthResult.Ok when _auth.Device is { } device:
                    return server.RememberClient(device, _client);
                case AuthResult.Revoked:
                    server.NoteRefusal(RemoteRefusalCodes.Revoked, RemoteRouteClasses.Ws, binding);
                    await CloseAsync(RemoteCloseCodes.Revoked, null).ConfigureAwait(false);
                    return null;
                default:
                    server.NoteRefusal(RemoteRefusalCodes.Auth, RemoteRouteClasses.Ws, binding);
                    await CloseAsync(RemoteCloseCodes.AuthFailed, null).ConfigureAwait(false);
                    return null;
            }
        }

        /* ---------- pairing ---------- */

        private async Task PairAsync(JsonObject frame)
        {
            var nonceS = _auth.TakeChallenge();
            if (nonceS == null) { await CloseAsync(RemoteCloseCodes.AuthFailed, null).ConfigureAwait(false); return; }
            // The cable's one-time secret counts only on the loopback listener (the phone on the cable, through adb reverse).
            // Wrong proofs count per source address (a guessing tailnet peer locks out only itself, THREAT_MODEL T38).
            var result = server.Pairing.TryVerify(nonceS, frame, DateTimeOffset.UtcNow, out var pending, binding.Loopback, source);
            if (result != PairResult.Ok || pending == null)
            {
                await CloseAsync(result switch
                {
                    PairResult.Closed => RemoteCloseCodes.PairingClosed,
                    PairResult.Locked => RemoteCloseCodes.TooManyAttempts,
                    _ => RemoteCloseCodes.AuthFailed,
                }, null).ConfigureAwait(false);
                return;
            }

            var gone = CancellationTokenSource.CreateLinkedTokenSource(running.Stop.Token);
            Task? watcher = null;
            try
            {
                (RemoteDefaults, string?)? answer = null;
                try
                {
                    await SendAsync(new JsonObject { ["t"] = "pairWait", ["compare"] = pending.Compare }).ConfigureAwait(false);
                    watcher = WatchAsync(gone);
                    if (server._confirm is { } confirm)
                    {
                        try
                        {
                            var decision = await confirm(new PairRequest(pending.Name, pending.Compare, pending.Via, _form, gone.Token))
                                .WaitAsync(PairConfirmTimeout, gone.Token).ConfigureAwait(false);
                            if (decision != null && !gone.IsCancellationRequested) answer = (decision.Grants, decision.LayoutChoice);
                        }
                        catch (Exception ex) when (ex is TimeoutException or OperationCanceledException) { /* declined */ }
                        catch (Exception ex) { Log.Info(Area, "pair confirm: " + ex.GetType().Name); }
                    }
                }
                catch
                {
                    // The key of the pending pairing is wiped; nothing is stored.
                    server.Pairing.Confirm(pending, null, _form, _viewport, server._devices, DateTimeOffset.UtcNow);
                    throw;
                }

                RemoteDevice? device;
                try { device = server.Pairing.Confirm(pending, answer, _form, _viewport, server._devices, DateTimeOffset.UtcNow); }
                catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException or CryptographicException or ArgumentException)
                {
                    Log.Info(Area, "pair store: " + ex.GetType().Name);
                    await CloseAsync(RemoteSession.Failed, watcher).ConfigureAwait(false);
                    return;
                }
                if (device == null)
                {
                    await CloseAsync(running.Stop.IsCancellationRequested ? RemoteCloseCodes.Shutdown : RemoteCloseCodes.PairingClosed, watcher).ConfigureAwait(false);
                    return;
                }
                Log.Info(Area, "paired");
                await SendAsync(new JsonObject { ["t"] = "paired", ["device"] = device.Id }).ConfigureAwait(false);
                await CloseAsync(RemoteCloseCodes.Paired, watcher).ConfigureAwait(false);
            }
            finally
            {
                // The socket is closed or cut here, so the watcher ends; only then the token source goes, which the PC's
                // prompt may still be listening to.
                await EndAsync().ConfigureAwait(false);
                if (watcher != null) await watcher.ConfigureAwait(false);
                gone.Dispose();
            }
        }

        /* ---------- handover (remote access) ---------- */

        /// <summary>A paired browser page redeems its handover on the VPN address (RemoteHandover): only on the VPN listener;
        /// the answer carries the device's VPN key for this page, then the close 4000 lets it sign in with it. Logged with
        /// fixed words only.</summary>
        private async Task HandoverAsync(JsonObject frame)
        {
            var nonceS = _auth.TakeChallenge();
            if (nonceS == null) { await CloseAsync(RemoteCloseCodes.AuthFailed, null).ConfigureAwait(false); return; }
            if (!binding.Vpn)
            {
                Log.Info(Area, "handover refused: listener");
                server.NoteRefusal(RemoteRefusalCodes.Auth, RemoteRouteClasses.Ws, binding);
                await CloseAsync(RemoteCloseCodes.AuthFailed, null).ConfigureAwait(false);
                return;
            }
            HandoverResult result;
            JsonObject? answer;
            try { result = server.Handover.Redeem(nonceS, frame, server._devices, DateTimeOffset.UtcNow, out answer); }
            catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException or CryptographicException)
            {
                Log.Info(Area, "handover: " + ex.GetType().Name);
                await CloseAsync(RemoteSession.Failed, null).ConfigureAwait(false);
                return;
            }
            if (result != HandoverResult.Ok || answer == null)
            {
                Log.Info(Area, "handover refused: " + result.ToString().ToLowerInvariant());
                server.NoteRefusal(result == HandoverResult.Revoked ? RemoteRefusalCodes.Revoked : result == HandoverResult.Locked ? RemoteRefusalCodes.Rate : RemoteRefusalCodes.Auth,
                    RemoteRouteClasses.Ws, binding);
                await CloseAsync(result switch
                {
                    HandoverResult.Revoked => RemoteCloseCodes.Revoked,
                    HandoverResult.Locked => RemoteCloseCodes.TooManyAttempts,
                    _ => RemoteCloseCodes.AuthFailed,
                }, null).ConfigureAwait(false);
                return;
            }
            Log.Info(Area, "handover");
            await SendAsync(answer).ConfigureAwait(false);
            await CloseAsync(RemoteCloseCodes.Paired, null).ConfigureAwait(false);
        }

        /// <summary>Reads (and ignores) frames while the PC decides; the device leaving cancels <paramref name="gone"/>.</summary>
        private async Task WatchAsync(CancellationTokenSource gone)
        {
            try
            {
                for (var frames = 0; frames < FramesBeforeSignIn * 4; frames++)
                    if ((await ReceiveAsync().ConfigureAwait(false)).Kind != FrameKind.Text) break;
            }
            catch (Exception ex) when (ex is WebSocketException or IOException or OperationCanceledException or ObjectDisposedException) { /* gone */ }
            finally
            {
                try { gone.Cancel(); }
                catch (ObjectDisposedException) { /* the pairing ended already */ }
            }
        }

        /* ---------- session ---------- */

        private async Task SessionAsync(RemoteDevice device)
        {
            RemoteSession? admitted = null;
            var stopping = false;
            // Read before the gate: it asks the controller's settings (review M5).
            var appShipped = server.AppShippedNow();
            lock (server._sessionGate)
            {
                // A stop cancels under this gate: a session either joins its listener before (and the stop ends it) or not at all.
                if (running.Stop.IsCancellationRequested) stopping = true;
                else if (server._hub.Sessions.Count(s => s.Device.Id == device.Id) < MaxSessionsPerDevice)
                {
                    admitted = new RemoteSession(RemoteCrypto.B64Url(RemoteCrypto.Random(12)), device, SessionSendAsync, SessionCloseAsync, _viewport,
                        secure: binding.Loopback) { Listener = RemoteListeners.Of(binding), Sign = _auth.Sign, VpnKey = _auth.VpnKeyUsed, FromHome = fromHome };
                    // Ready goes first: whatever the hub publishes comes after it. The remote access's address follows, signed.
                    admitted.SendControl(server.ReadyFrame(device, admitted, appShipped, _auth.ReadyMac));
                    if (server.SaysVpn(_client != null || _road) && server.VpnFrame(admitted) is { } vpn) admitted.SendControl(vpn);
                    running.Sessions.TryAdd(admitted, 0);
                    server._hub.Add(admitted);
                }
            }
            if (admitted is not { } session)
            {
                if (!stopping) server.NoteRefusal(RemoteRefusalCodes.Rate, RemoteRouteClasses.Ws, binding);
                await CloseAsync(stopping ? RemoteCloseCodes.Shutdown : RemoteCloseCodes.TooManyAttempts, null).ConfigureAwait(false);
                return;
            }
            unsigned.Release();
            var deviceId = device.Id;
            server.Post(() => server.SessionOpened?.Invoke(deviceId), "opened");

            var frames = new RateGate(FramesPerSecond * server.RateRefill, FrameBurst);
            var commands = new CommandGate(server.RateRefill);
            try
            {
                while (true)
                {
                    var frame = await ReceiveAsync().ConfigureAwait(false);
                    if (frame.Kind == FrameKind.Closed) break;
                    // Once closing, frames are only read until the device answers the close.
                    if (session.IsClosed) continue;
                    if (BadFrame(frame) is { } bad) { session.Close(bad); continue; }
                    if (!frames.TryTake())
                    {
                        server.NoteRefusal(RemoteRefusalCodes.Rate, RemoteRouteClasses.Ws, binding);
                        session.Close(RemoteCloseCodes.TooManyAttempts);
                        continue;
                    }
                    if (Parse(frame.Text!, FrameJson) is not { } json) { session.Close((int)WebSocketCloseStatus.InvalidPayloadData); continue; }
                    if (json.ContainsKey("t")) { session.HandleControl(json); continue; }

                    switch (_auth.VerifyCommand(json))
                    {
                        case CommandCheck.Repeated: continue;
                        case CommandCheck.Ok: break;
                        default:
                            server.NoteRefusal(RemoteRefusalCodes.Mac, RemoteRouteClasses.Ws, binding);
                            session.Close((int)WebSocketCloseStatus.PolicyViolation);
                            continue;
                    }
                    switch (commands.TryStart())
                    {
                        case CommandAdmission.Drop: continue;
                        case CommandAdmission.DropAndClose:
                            server.NoteRefusal(RemoteRefusalCodes.Rate, RemoteRouteClasses.Ws, binding);
                            session.Close(RemoteCloseCodes.TooManyAttempts);
                            continue;
                    }
                    var id = Text(json["id"]) is { Length: <= 64 } given ? given : null;
                    _ = server.RunCommandAsync(session, id, Text(json["method"])!, Text(json["a"])!).ContinueWith(_ => commands.Done(),
                        CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
                }
            }
            catch (Exception ex) when (ex is WebSocketException or IOException or OperationCanceledException or ObjectDisposedException)
            {
                // The link went away.
            }
            finally
            {
                session.Close(RemoteSession.Normal);
                _readerDone.TrySetResult();
                running.Sessions.TryRemove(session, out _);
                // Only on the UI thread, behind the commands already queued there (no lease after the release).
                server.Post(() => server._hub.Remove(session), "remove");
                await WaitClosedAsync(session).ConfigureAwait(false);
            }
        }

        private static async Task WaitClosedAsync(RemoteSession session)
        {
            try { await session.Closed.WaitAsync(TimeSpan.FromSeconds(2)).ConfigureAwait(false); }
            catch (TimeoutException) { Log.Info(Area, "session: close took too long"); }
        }

        private Task SessionSendAsync(string text, CancellationToken cancel) =>
            socket.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(text)), WebSocketMessageType.Text, true, cancel);

        /// <summary>The session's close: the close frame, a short wait for the device's answer, then abort – it never
        /// takes longer than RemoteSession.SocketCloseWait.</summary>
        private Task SessionCloseAsync(int code) => CloseAsync(code, _readerDone.Task);
    }
}
