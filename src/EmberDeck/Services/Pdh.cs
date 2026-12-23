using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>Windows' performance counters through PDH, by their English names (any Windows language), without administrator
/// rights. Failures are InvalidOperationExceptions with the PDH status.</summary>
internal static class Pdh
{
    internal const uint FmtDouble = 0x00000200, FmtLarge = 0x00000400, FmtNoCap100 = 0x00008000;
    internal const uint NoData = 0x800007D5;
    private const uint MoreData = 0x800007D2, CStatusValidData = 0, CStatusNewData = 1;
    /// <summary>PDH_FMT_COUNTERVALUE_ITEM_W on x64: the name's pointer, then status (4 bytes, 4 padding) and the value.</summary>
    private const int ItemSize = 24;

    internal static IntPtr Open() { Check(PdhOpenQueryW(null, IntPtr.Zero, out var query), "PdhOpenQuery"); return query; }
    internal static IntPtr Add(IntPtr query, string path) { Check(PdhAddEnglishCounterW(query, path, IntPtr.Zero, out var counter), path); return counter; }
    internal static uint Collect(IntPtr query) => PdhCollectQueryData(query);
    internal static void Close(IntPtr query) { if (query != IntPtr.Zero) _ = PdhCloseQuery(query); }

    private static void Check(uint status, string what)
    {
        if (status != 0) throw new InvalidOperationException($"{what}: 0x{status:X8}");
    }

    /// <summary>Every instance of a counter with its value (instances Windows marks as not valid yet are left out).</summary>
    internal static List<(string Instance, double Value)> Items(IntPtr counter, uint format)
    {
        var list = new List<(string, double)>();
        uint size = 0;
        var status = PdhGetFormattedCounterArrayW(counter, format, ref size, out _, IntPtr.Zero);
        if (status == NoData || size == 0) return list;
        if (status != MoreData) throw new InvalidOperationException($"PdhGetFormattedCounterArray: 0x{status:X8}");
        var buffer = Marshal.AllocHGlobal((int)size);
        try
        {
            status = PdhGetFormattedCounterArrayW(counter, format, ref size, out var count, buffer);
            if (status == NoData) return list;
            if (status != 0) throw new InvalidOperationException($"PdhGetFormattedCounterArray: 0x{status:X8}");
            for (var i = 0; i < count; i++)
            {
                var item = buffer + i * ItemSize;
                var name = Marshal.PtrToStringUni(Marshal.ReadIntPtr(item));
                var cstatus = (uint)Marshal.ReadInt32(item, 8);
                if (name == null || (cstatus != CStatusValidData && cstatus != CStatusNewData)) continue;
                var value = (format & FmtLarge) != 0 ? Marshal.ReadInt64(item, 16) : BitConverter.Int64BitsToDouble(Marshal.ReadInt64(item, 16));
                list.Add((name, value));
            }
        }
        finally { Marshal.FreeHGlobal(buffer); }
        return list;
    }

    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] private static extern uint PdhOpenQueryW(string? dataSource, IntPtr userData, out IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] private static extern uint PdhAddEnglishCounterW(IntPtr query, string path, IntPtr userData, out IntPtr counter);
    [DllImport("pdh.dll")] private static extern uint PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] private static extern uint PdhGetFormattedCounterArrayW(IntPtr counter, uint format, ref uint bufferSize, out uint itemCount, IntPtr buffer);
    [DllImport("pdh.dll")] private static extern uint PdhCloseQuery(IntPtr query);
}
