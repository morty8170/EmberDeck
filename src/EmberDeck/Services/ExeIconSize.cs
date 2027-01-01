using System.Buffers.Binary;
using System.Reflection.PortableExecutable;

namespace EmberDeck.Services;

/// <summary>
/// How large the symbol of a program is, read from its file as plain data: nothing of it runs, and Windows does not load it. Every position
/// and size in the file is only a number somebody wrote, so each is checked against the file before anything is read there.
/// </summary>
internal static class ExeIconSize
{
    private const int IconGroup = 14; // RT_GROUP_ICON
    private const uint Folder = 0x8000_0000;

    /// <summary>The largest edge of the program's first group of icons, or 0: it has none, or the file is damaged.</summary>
    internal static int Edge(string path)
    {
        try
        {
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return Edge(file);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { return 0; }
    }

    internal static int Edge(Stream file)
    {
        try
        {
            var headers = new PEHeaders(file);
            if (headers.PEHeader?.ResourceTableDirectory is not { Size: > 0 } table || !headers.TryGetDirectoryOffset(table, out var root)) return 0;
            // The tree of the resources: the kind, then the first name, then the first language, which leads to the place of the data.
            if (Entry(file, root, 0, IconGroup) is not { } kind || (kind & Folder) == 0) return 0;
            if (Entry(file, root, kind & ~Folder, null) is not { } name || (name & Folder) == 0) return 0;
            if (Entry(file, root, name & ~Folder, null) is not { } place || (place & Folder) != 0 || Read(file, root + (long)place, 16) is not { } data) return 0;
            int at = BinaryPrimitives.ReadInt32LittleEndian(data), section = headers.GetContainingSectionIndex(at);
            if (section < 0) return 0;
            var size = (int)Math.Min(BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan(4)), 6u + 14 * 64);
            var offset = (long)at - headers.SectionHeaders[section].VirtualAddress + headers.SectionHeaders[section].PointerToRawData;
            return Read(file, offset, size) is { } group ? Largest(group) : 0;
        }
        catch (Exception ex) when (ex is BadImageFormatException or IOException or ArgumentException or OverflowException) { return 0; }
    }

    /// <summary>The largest edge in a group of icons (6 bytes, then 14 per picture whose first is its width, 0 for 256); 0 for anything else.</summary>
    internal static int Largest(ReadOnlySpan<byte> group)
    {
        if (group.Length < 6 || group[0] != 0 || group[1] != 0 || group[2] != 1 || group[3] != 0) return 0;
        var edge = 0;
        for (int i = 0, count = group[4] | group[5] << 8; i < count && 6 + 14 * (i + 1) <= group.Length; i++) edge = Math.Max(edge, group[6 + 14 * i] is 0 ? 256 : group[6 + 14 * i]);
        return edge;
    }

    /// <summary>Where the entry with this number leads to (without a number: the first entry), or null.</summary>
    private static uint? Entry(Stream file, long root, uint folder, uint? number)
    {
        if (Read(file, root + folder, 16) is not { } head) return null;
        var count = BinaryPrimitives.ReadUInt16LittleEndian(head.AsSpan(12)) + BinaryPrimitives.ReadUInt16LittleEndian(head.AsSpan(14));
        if (count == 0 || Read(file, root + folder + 16, 8 * (number == null ? 1 : count)) is not { } entries) return null;
        for (var i = 0; i < entries.Length; i += 8)
            if (number == null || BinaryPrimitives.ReadUInt32LittleEndian(entries.AsSpan(i)) == number) return BinaryPrimitives.ReadUInt32LittleEndian(entries.AsSpan(i + 4));
        return null;
    }

    /// <summary>So many bytes from there, or null where the file does not have them.</summary>
    private static byte[]? Read(Stream file, long from, int length)
    {
        if (from < 0 || length < 0 || from > file.Length - length) return null;
        var bytes = new byte[length];
        file.Position = from;
        file.ReadExactly(bytes);
        return bytes;
    }
}
