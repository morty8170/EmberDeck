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

    /// <summary>Marks a file as coming from outside, as a browser does with a download.</summary>
    /// <exception cref="IOException">The drive does not keep it.</exception>
    public static void Mark(string file) => File.WriteAllText(file + Stream, MarkText, Encoding.ASCII);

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

    private static SafeFileHandle Open(string folder, bool followLink) =>
        CreateFile(folder, ReadAttributes, FileShare.ReadWrite | FileShare.Delete, IntPtr.Zero, FileMode.Open, BackupSemantics | (followLink ? 0 : OpenReparsePoint), IntPtr.Zero);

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
    [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetFileInformationByHandle(SafeFileHandle file, out FileInformation information);
    [DllImport("kernel32.dll", EntryPoint = "GetFinalPathNameByHandleW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern uint GetFinalPathNameByHandle(SafeFileHandle file, [Out] char[] path, uint size, uint flags);
    [DllImport("kernel32.dll", EntryPoint = "GetVolumeInformationByHandleW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetVolumeInformationByHandle(SafeFileHandle file, char[]? name, uint nameSize, out uint serial, out uint component, out uint flags, char[]? system, uint systemSize);
    [DllImport("kernel32.dll", EntryPoint = "GetDiskFreeSpaceExW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)] private static extern bool GetDiskFreeSpaceEx(string folder, out ulong free, out ulong total, out ulong totalFree);
}
