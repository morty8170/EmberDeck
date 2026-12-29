using System.Buffers.Binary;
using System.ComponentModel;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;

namespace EmberDeck.Services.Remote;

/// <summary>Who listens on the port EmberDeck wants (commands.ts: RemoteStatus.portHolder): another EmberDeck, or a program by the
/// name a person knows it by (null: a part of Windows, or Windows does not say). For the PC's own settings alone: the name is
/// another program's, so no log and no report gets it.</summary>
public sealed record RemotePortHolder(bool EmberDeck, string? Name);

/// <summary>The TCP ports of this PC, as far as the local server needs them (tests use a fake).</summary>
public interface IRemotePorts
{
    /// <summary>Why a listener could not have <paramref name="port"/> at <paramref name="address"/> right now
    /// (<see cref="RemoteReasons.PortInUse"/>, <see cref="RemoteReasons.PortReserved"/>); null: it could.</summary>
    string? Taken(IPAddress address, int port);
    /// <summary>A port Windows gives right now.</summary>
    int Given();
    /// <summary>Who listens on the port, EmberDeck's own process left out; null: nobody, or Windows does not say.</summary>
    RemotePortHolder? Holder(int port);
}

/// <summary>
/// Looks at a port by taking it for a moment exactly as the server does (RemoteServer.ListenAsync: this one address, not
/// shared) and giving it back. It never listens: nothing can connect, and Windows' firewall has nothing to ask. Windows' own
/// reserved ranges (Hyper-V, WSL) refuse it the same way, so a free port is one EmberDeck really gets.
/// </summary>
public sealed class RemotePorts : IRemotePorts
{
    public string? Taken(IPAddress address, int port)
    {
        ArgumentNullException.ThrowIfNull(address);
        try
        {
            using var socket = Bound(address, port);
            return null;
        }
        // Anything else (the address went away just now) is no matter of the port: the start itself says it.
        catch (SocketException ex)
        {
            return ex.SocketErrorCode switch
            {
                SocketError.AddressAlreadyInUse => RemoteReasons.PortInUse,
                SocketError.AccessDenied => RemoteReasons.PortReserved,
                _ => null,
            };
        }
    }

    public int Given()
    {
        using var socket = Bound(IPAddress.Loopback, 0);
        return ((IPEndPoint)socket.LocalEndPoint!).Port;
    }

    private static Socket Bound(IPAddress address, int port)
    {
        var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp);
        try
        {
            socket.ExclusiveAddressUse = true;
            socket.Bind(new IPEndPoint(address, port));
            return socket;
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }

    public RemotePortHolder? Holder(int port) => Holder(port, Environment.ProcessId);

    /// <param name="own">The process that never counts.</param>
    internal RemotePortHolder? Holder(int port, int own)
    {
        try
        {
            var programs = AudioPrograms.ForWindows();
            RemotePortHolder? found = null;
            foreach (var pid in Listeners(port).Where(pid => pid != own).Distinct())
            {
                // 4 is Windows itself (http.sys), which passes a port on to its services.
                var program = pid > 4 ? programs.Of(pid) : null;
                if (string.Equals(program?.Name, DeckScope.ProcessName, StringComparison.OrdinalIgnoreCase)) return new(true, null);
                found ??= new(false, program is { Windows: false } ? program.Title : null);
            }
            return found;
        }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or DllNotFoundException or EntryPointNotFoundException)
        {
            Log.Swallow("remote-port", ex);
            return null;
        }
    }

    /// <summary>The processes that listen on a port, at any address (GetExtendedTcpTable, no admin rights).</summary>
    private static IEnumerable<int> Listeners(int port) =>
        // MIB_TCPROW_OWNER_PID and MIB_TCP6ROW_OWNER_PID: where the port and the process number stand in a row.
        Rows(AddressFamily.InterNetwork, size: 24, portAt: 8, pidAt: 20, port).Concat(Rows(AddressFamily.InterNetworkV6, size: 56, portAt: 20, pidAt: 52, port));

    private static List<int> Rows(AddressFamily family, int size, int portAt, int pidAt, int port)
    {
        // The table may grow between the question for its size and the one for itself.
        for (int tries = 0, length = 0; tries < 5; tries++)
        {
            var table = new byte[length];
            var result = GetExtendedTcpTable(table, ref length, false, (int)family, ListenersWithProcess, 0);
            if (result == TooSmall) continue;
            if (result != 0) throw new Win32Exception(result);
            var found = new List<int>();
            for (int i = 0, count = BinaryPrimitives.ReadInt32LittleEndian(table); i < count; i++)
            {
                var row = table.AsSpan(4 + i * size, size);
                if (BinaryPrimitives.ReadUInt16BigEndian(row[portAt..]) == port) found.Add(BinaryPrimitives.ReadInt32LittleEndian(row[pidAt..]));
            }
            return found;
        }
        return [];
    }

    private const int ListenersWithProcess = 3, TooSmall = 122;
    [DllImport("iphlpapi.dll")] private static extern int GetExtendedTcpTable([Out] byte[] table, ref int size, bool sorted, int family, int kind, int reserved);
}
