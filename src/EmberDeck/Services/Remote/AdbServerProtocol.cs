using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The one adb call that does not run adb.exe: the reverse rule bound to the phone's own loopback (H-I1, ruling R44).
/// The plain rule "adb reverse tcp:&lt;port&gt; tcp:&lt;port&gt;" makes adbd listen on every address of the phone (newer adbd:
/// <c>[::]</c>), so while the cable is in, devices in the phone's Wi-Fi would reach the PC's loopback listener. adbd takes
/// "tcp:localhost:&lt;port&gt;" as the phone side and then listens on 127.0.0.1 only, but adb's own client refuses any host
/// there ("Invalid source port"). So this request goes straight to the adb server's protocol on 127.0.0.1:5037 – the server
/// EmberDeck's pinned adb just talked to in the same round ("devices -l"); ADB_* variables are never read, as
/// <see cref="AdbLocator"/> scrubs them for adb.exe. The bridge asks for it as the adb call
/// <c>-s &lt;serial&gt; reverse tcp:localhost:&lt;port&gt; tcp:&lt;port&gt;</c> (<see cref="TryLoopbackReverse"/>), and the answer comes
/// back like adb's: exit code 0, <see cref="DeviceRefused"/> with the device's own "error: …" text, or
/// <see cref="ServerFailed"/> for anything the server or the connection did (review FX3 I-2: only the device's refusal
/// says the phone cannot listen on its loopback alone).
/// <para>Protocol: a request is its length as four hex digits plus the text; the server answers "OKAY", or "FAIL" with a
/// length and a message. "host:transport:&lt;serial&gt;" selects the device, then the service opens on it; the device answers
/// with its own "OKAY" (newer adbd add the port as a length-prefixed text) or "FAIL" plus message, and closes. Nothing
/// of it is logged (serials).</para>
/// </summary>
internal static partial class AdbServerProtocol
{
    /// <summary>The adb server's fixed port (adb.exe runs with a scrubbed environment, so it never uses another).</summary>
    internal const int ServerPort = 5037;
    /// <summary>A message or reply longer than this is no adb answer.</summary>
    private const int MaxText = 4096;

    /// <summary>The phone side of EmberDeck's loopback rule.</summary>
    internal static string LoopbackSpec(int port) => "tcp:localhost:" + port.ToString(CultureInfo.InvariantCulture);

    /// <summary>The service adbd gets for it: "reverse:forward:tcp:localhost:&lt;port&gt;;tcp:&lt;port&gt;" (phone side first).</summary>
    internal static string LoopbackService(int port) =>
        "reverse:forward:" + LoopbackSpec(port) + ";tcp:" + port.ToString(CultureInfo.InvariantCulture);

    /// <summary>Exactly the call <c>-s &lt;serial&gt; reverse tcp:localhost:&lt;port&gt; tcp:&lt;port&gt;</c> with a serial as adb lists
    /// it (<see cref="AdbBridge.ValidSerial"/>) and the same valid port on both sides; nothing else.</summary>
    internal static bool TryLoopbackReverse(IReadOnlyList<string> args, out string serial, out int port)
    {
        serial = "";
        port = 0;
        if (args.Count != 5 || args[0] != "-s" || args[2] != "reverse" || !AdbBridge.ValidSerial(args[1])) return false;
        var phone = LoopbackPattern().Match(args[3]);
        if (!phone.Success || !int.TryParse(phone.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var p)
            || !RemoteConfig.ValidPort(p) || args[4] != "tcp:" + p.ToString(CultureInfo.InvariantCulture)) return false;
        (serial, port) = (args[1], p);
        return true;
    }

    [GeneratedRegex(@"^tcp:localhost:([1-9][0-9]{0,4})\z")]
    private static partial Regex LoopbackPattern();

    /// <summary>Exit code of the device's own refusal (its "FAIL" to the reverse service): the only answer that says
    /// something about the phone's adbd.</summary>
    internal const int DeviceRefused = 1;
    /// <summary>Exit code of everything else that kept the rule from being set: the server's "FAIL" (device not found,
    /// "closed" while adbd restarts), a server that cannot be reached, or one that answers out of protocol or breaks off
    /// before the device answered. Nothing about the phone: the bridge tries the loopback rule again later.</summary>
    internal const int ServerFailed = 2;

    /// <summary>Sets the loopback rule for <paramref name="serial"/> through the adb server on 127.0.0.1:<paramref name="server"/>
    /// (tests: a fake server). Exit code 0 once the device said "OKAY" (what follows - the optional port - may be cut off,
    /// the rule stands), <see cref="DeviceRefused"/> with the device's message, else <see cref="ServerFailed"/> with
    /// "error: adb server …"; cancellation passes.</summary>
    internal static async Task<AdbRun> ReverseLoopbackAsync(string serial, int port, int server, CancellationToken cancel)
    {
        NetworkStream stream;
        TcpClient? client = null;
        try
        {
            client = new TcpClient(AddressFamily.InterNetwork) { NoDelay = true };
            await client.ConnectAsync(IPAddress.Loopback, server, cancel).ConfigureAwait(false);
            stream = client.GetStream();
            await SendAsync(stream, "host:transport:" + serial, cancel).ConfigureAwait(false);
            if (await StatusAsync(stream, cancel).ConfigureAwait(false) is { } noDevice) return Failed(ServerFailed, "adb server: " + noDevice);
            await SendAsync(stream, LoopbackService(port), cancel).ConfigureAwait(false);
            if (await StatusAsync(stream, cancel).ConfigureAwait(false) is { } notOpened) return Failed(ServerFailed, "adb server: " + notOpened);
            // The device's own answer (adbd's reverse service).
            if (await StatusAsync(stream, cancel).ConfigureAwait(false) is { } refused) return Failed(DeviceRefused, refused);
        }
        catch (OperationCanceledException) when (cancel.IsCancellationRequested) { client?.Dispose(); throw; }
        catch (Exception ex) when (ex is SocketException or IOException or InvalidDataException or OperationCanceledException or ObjectDisposedException)
        {
            client?.Dispose();
            return Failed(ServerFailed, "adb server not reachable (" + ex.GetType().Name + ")");
        }
        using (client)
        {
            // The device said OKAY: the rule stands, whatever happens to the rest of its answer.
            string rest;
            try { rest = await RestAsync(stream, cancel).ConfigureAwait(false); }
            catch (Exception ex) when (ex is SocketException or IOException or ObjectDisposedException
                || (ex is OperationCanceledException && !cancel.IsCancellationRequested)) { rest = ""; }
            return new AdbRun(0, rest, "");
        }
    }

    private static AdbRun Failed(int code, string message) => new(code, "", "error: " + message + "\n");

    /// <summary>A request: four hex digits of length, then the text (ASCII: serials and specs only).</summary>
    private static async Task SendAsync(Stream stream, string text, CancellationToken cancel)
    {
        if (text.Length > 0xFFFF) throw new InvalidDataException("request too long");
        var bytes = Encoding.ASCII.GetBytes(text.Length.ToString("x4", CultureInfo.InvariantCulture) + text);
        await stream.WriteAsync(bytes, cancel).ConfigureAwait(false);
        await stream.FlushAsync(cancel).ConfigureAwait(false);
    }

    /// <summary>"OKAY" → null; "FAIL" → its message (or "failed" when it has none); anything else (or the end of the
    /// stream) is no adb answer.</summary>
    private static async Task<string?> StatusAsync(Stream stream, CancellationToken cancel)
    {
        var status = Encoding.ASCII.GetString(await ReadAsync(stream, 4, cancel).ConfigureAwait(false));
        if (status == "OKAY") return null;
        if (status != "FAIL") throw new InvalidDataException("not an adb status");
        var message = await TextAsync(stream, cancel).ConfigureAwait(false);
        return message.Length > 0 ? message : "failed";
    }

    /// <summary>A length-prefixed text (four hex digits, then the bytes).</summary>
    private static async Task<string> TextAsync(Stream stream, CancellationToken cancel)
    {
        var hex = Encoding.ASCII.GetString(await ReadAsync(stream, 4, cancel).ConfigureAwait(false));
        if (!int.TryParse(hex, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var length) || length > MaxText)
            throw new InvalidDataException("bad length");
        return Encoding.UTF8.GetString(await ReadAsync(stream, length, cancel).ConfigureAwait(false));
    }

    /// <summary>What the device sends after its "OKAY" (newer adbd: the port as a length-prefixed text) up to the end of the
    /// stream, as text; empty when there is nothing readable.</summary>
    private static async Task<string> RestAsync(Stream stream, CancellationToken cancel)
    {
        var buffer = new byte[MaxText];
        var total = 0;
        int read;
        while (total < buffer.Length && (read = await stream.ReadAsync(buffer.AsMemory(total), cancel).ConfigureAwait(false)) > 0) total += read;
        var text = Encoding.ASCII.GetString(buffer, 0, total);
        return text.Length > 4 && int.TryParse(text[..4], NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var length) && length == text.Length - 4
            ? text[4..] + "\n" : "";
    }

    private static async Task<byte[]> ReadAsync(Stream stream, int count, CancellationToken cancel)
    {
        var buffer = new byte[count];
        await stream.ReadExactlyAsync(buffer, cancel).ConfigureAwait(false); // EndOfStreamException is an IOException
        return buffer;
    }
}
