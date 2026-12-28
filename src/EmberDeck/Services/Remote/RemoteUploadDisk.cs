using System.Buffers.Binary;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace EmberDeck.Services.Remote;

/// <summary>What Windows says about a folder: <paramref name="Path"/> where it really lies (short names, letters for folders
/// and links above it resolved), <paramref name="Link"/> whether the folder itself is a link or another reparse point,
/// <paramref name="KeepsMarks"/> whether its drive can keep the mark of the web, <paramref name="Volume"/> which drive it is
/// (to add up what is still to come there).</summary>
internal sealed record RemoteFolderFacts(string Path, bool Link, bool KeepsMarks, string Volume);

/// <summary>What receiving files needs of Windows' file system. Callers refuse network paths before (opening one logs in to
/// that host). Blocks on the drive: never on the interface's thread.</summary>
internal static class RemoteUploadDisk
{
    private const string Stream = ":Zone.Identifier";
    /// <summary>Zone 3 is the internet, for Windows the strictest zone that is not blocked. The second section is
    /// EmberDeck's own, so it finds again what came from a phone; Windows reads only the first.</summary>
    private const string MarkText = "[ZoneTransfer]\r\nZoneId=3\r\n[EmberDeck]\r\nFrom=device\r\n";

    /// <summary>The facts about a folder, or null when there is no such folder or it cannot be opened.</summary>
    public static RemoteFolderFacts? Look(string folder)
    {
        using var handle = Open(folder, followLink: false);
        if (handle.IsInvalid || !GetFileInformationByHandle(handle, out var info) || (info.Attributes & (uint)FileAttributes.Directory) == 0) return null;
        var link = (info.Attributes & (uint)FileAttributes.ReparsePoint) != 0;
        if (Final(handle) is not { } path || !GetVolumeInformationByHandle(handle, null, 0, out var serial, out _, out var flags, null, 0)) return null;
        return new(path, link, (flags & NamedStreams) != 0, serial.ToString("X8", System.Globalization.CultureInfo.InvariantCulture));
    }

    /// <summary>Where a path really leads, links at its end included; null when it leads nowhere.</summary>
    public static string? Real(string folder)
    {
        using var handle = Open(folder, followLink: true);
        return handle.IsInvalid ? null : Final(handle);
    }

    /// <summary>Bytes this user may still write in the folder; null when Windows does not say.</summary>
    public static long? Free(string folder) => GetDiskFreeSpaceEx(folder, out var free, out _, out _) ? (long)Math.Min(free, long.MaxValue) : null;

    /// <summary>A new file that is EmberDeck's alone until it is closed: nobody else can open, change or delete it, also not
    /// between its last byte and its name (<see cref="Rename"/>). A scanner that took it in between and deleted it would leave
    /// an empty file, or none, under a "done".</summary>
    /// <exception cref="IOException">It exists already, or Windows does not make it.</exception>
    public static FileStream Create(string file)
    {
        var handle = CreateFile(Exact(file), Write | Delete, FileShare.None, IntPtr.Zero, FileMode.CreateNew, Overlapped | Sequential, IntPtr.Zero);
        if (handle.IsInvalid) throw Failed(handle);
        try { return new FileStream(handle, FileAccess.Write, 0, isAsync: true); }
        catch { handle.Dispose(); throw; }
    }

    /// <summary>Gives a file from <see cref="Create"/> its name while it stays open. Never over another file.</summary>
    /// <exception cref="IOException">Something of that name is there, or another program is in the way.</exception>
    public static void Rename(FileStream file, string path)
    {
        // FILE_RENAME_INFO: do not replace, no folder handle, length of the name in bytes, the name.
        var name = Encoding.Unicode.GetBytes(Exact(path));
        var length = 2 * IntPtr.Size;
        var info = new byte[length + 4 + name.Length + 2];
        BinaryPrimitives.WriteInt32LittleEndian(info.AsSpan(length), name.Length);
        name.CopyTo(info, length + 4);
        if (!SetFileInformationByHandle(file.SafeFileHandle, 3, info, (uint)info.Length)) throw Failed();
    }

    /// <summary>Marks a file as coming from outside, as a browser does with a download.</summary>
    /// <exception cref="IOException">The drive does not keep it, or there is no such file.</exception>
    public static void Mark(string file)
    {
        // Writing to a stream of a file makes the file as well, an empty one.
        if (!File.Exists(file)) throw new FileNotFoundException();
        // Shared with everybody: EmberDeck itself holds the file, ready to rename it (Create), and Windows looks at all of its streams.
        using var stream = new FileStream(file + Stream, FileMode.Create, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete);
        stream.Write(Encoding.ASCII.GetBytes(MarkText));
    }

    /// <summary>Whether the file carries the mark EmberDeck gives (<see cref="Mark"/>), not just any mark.</summary>
    public static bool Marked(string file)
    {
        try
        {
            using var stream = new FileStream(file + Stream, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            if (stream.Length != MarkText.Length) return false;
            using var reader = new StreamReader(stream, Encoding.ASCII);
            return reader.ReadToEnd() == MarkText;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or NotSupportedException) { return false; }
    }

    private static string? Final(SafeFileHandle handle)
    {
        var text = new char[33_000];
        var length = GetFinalPathNameByHandle(handle, text, (uint)text.Length, 0);
        if (length == 0 || length >= text.Length) return null;
        var path = new string(text, 0, (int)length);
        // "\\?\C:\…"; a network folder ("\\?\UNC\…") and a drive without a letter are no place for this.
        return path.StartsWith(@"\\?\", StringComparison.Ordinal) && path.Length >= 7 && char.IsAsciiLetter(path[4]) && path[5] == ':' ? path[4..] : null;
    }

    /// <summary>A real path as it stands, of any length.</summary>
    private static string Exact(string path) => @"\\?\" + path;

    private static IOException Failed(SafeFileHandle? handle = null)
    {
        var code = Marshal.GetLastPInvokeError();
        handle?.Dispose();
        return new("Windows error " + code.ToString(System.Globalization.CultureInfo.InvariantCulture), unchecked((int)0x80070000) | code);
    }

    private static SafeFileHandle Open(string folder, bool followLink) =>
        CreateFile(folder, ReadAttributes, FileShare.ReadWrite | FileShare.Delete, IntPtr.Zero, FileMode.Open, BackupSemantics | (followLink ? 0 : OpenReparsePoint), IntPtr.Zero);

    private const uint Write = 0x40000000, Delete = 0x00010000, Overlapped = 0x40000000, Sequential = 0x08000000;
    private const uint ReadAttributes = 0x80, BackupSemantics = 0x02000000, OpenReparsePoint = 0x00200000, NamedStreams = 0x00040000;

    [StructLayout(LayoutKind.Sequential)]
    private struct FileInformation
    {
        public uint Attributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME Created, Accessed, Written;
        public uint Serial, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
    }

    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFile(string name, uint access, FileShare share, IntPtr security, FileMode mode, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)] private static extern bool SetFileInformationByHandle(SafeFileHandle file, int kind, byte[] information, uint size);
    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetFileInformationByHandle(SafeFileHandle file, out FileInformation information);
    [DllImport("kernel32.dll", EntryPoint = "GetFinalPathNameByHandleW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern uint GetFinalPathNameByHandle(SafeFileHandle file, [Out] char[] path, uint size, uint flags);
    [DllImport("kernel32.dll", EntryPoint = "GetVolumeInformationByHandleW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetVolumeInformationByHandle(SafeFileHandle file, char[]? name, uint nameSize, out uint serial, out uint component, out uint flags, char[]? system, uint systemSize);
    [DllImport("kernel32.dll", EntryPoint = "GetDiskFreeSpaceExW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetDiskFreeSpaceEx(string folder, out ulong free, out ulong total, out ulong totalFree);
}
