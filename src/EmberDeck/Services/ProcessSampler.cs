using System.Buffers.Binary;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>One program in a top list: its name (the program file's name without ".exe", never a path, command line or
/// window title), how many of its processes run, processor share in % of the whole processor, private working set in
/// bytes, and graphics load in % and dedicated video memory in bytes where Windows reports them.</summary>
public sealed record ProgramUse(string Name, int Count, double? Cpu, long Memory, double? Gpu = null, long? Vram = null);

/// <summary>The top programs of one reading ("processes" in the state). <paramref name="Warming"/>: the first reading
/// after opening, which has no time to compare against yet (no processor shares). <paramref name="GpuError"/>: why the
/// graphics list is empty; <paramref name="Error"/>: why every list is (German host texts).</summary>
public sealed record ProcessTop(long At, ProgramUse[] Cpu, ProgramUse[] Memory, ProgramUse[] Gpu, bool Warming, string? GpuError, string? Error = null);

/// <summary>
/// The programs that use the processor, the memory and the graphics card most, only while a hardware detail view is open
/// (demand "processes"; <see cref="Reset"/> once it closes). One call of NtQuerySystemInformation lists every process with
/// its processor time and private working set (what the Task Manager shows as memory), without opening a process and
/// without administrator rights; the processor share comes from the difference of two readings. Processes of the same
/// program are added up. Graphics load and video memory per process come from Windows' performance counters
/// (<see cref="GpuProcessCounters"/>). Nothing is kept beyond the last reading, nothing is written anywhere.
/// </summary>
public sealed class ProcessSampler : IDisposable
{
    /// <summary>A process as the system lists it: id, creation time, processor time (user and kernel, 100 ns units),
    /// private working set in bytes and the program file's name.</summary>
    internal readonly record struct Raw(int Pid, long Created, long CpuTime, long PrivateWorkingSet, string Name);

    public const int TopCount = 5;
    private readonly Lock _gate = new();
    private Dictionary<(int Pid, long Created), long> _before = [];
    private long _beforeAt;
    private byte[]? _buffer;
    private readonly GpuProcessCounters _gpu = new();

    /// <summary>One reading. The first after <see cref="Reset"/> has no processor shares yet (Warming).</summary>
    public ProcessTop Sample()
    {
        lock (_gate)
        {
            var raws = Enumerate();
            var at = Stopwatch.GetTimestamp();
            Dictionary<int, double>? cpu = null;
            if (_beforeAt != 0) cpu = CpuPercent(_before, raws, Stopwatch.GetElapsedTime(_beforeAt, at).TotalSeconds, Environment.ProcessorCount);
            _before = raws.GroupBy(r => (r.Pid, r.Created)).ToDictionary(g => g.Key, g => g.First().CpuTime);
            _beforeAt = at;
            var gpu = _gpu.Read();
            return Top(raws, cpu, gpu.Gpu, gpu.Vram, gpu.Error, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        }
    }

    /// <summary>The detail views are closed: forget the last reading and close the performance counters.</summary>
    public void Reset()
    {
        lock (_gate)
        {
            _before = [];
            _beforeAt = 0;
            _buffer = null;
            _gpu.Close();
        }
    }

    public void Dispose() => Reset();

    /// <summary>The top lists of one reading: programs by processor share (only those with a share above 0), by private
    /// working set and by graphics load (then video memory), <see cref="TopCount"/> each.</summary>
    internal static ProcessTop Top(IReadOnlyList<Raw> raws, IReadOnlyDictionary<int, double>? cpu, IReadOnlyDictionary<int, double>? gpu,
        IReadOnlyDictionary<int, long>? vram, string? gpuError, long at)
    {
        var programs = raws.Where(r => r.Pid != 0).GroupBy(r => r.Name, StringComparer.OrdinalIgnoreCase).Select(g =>
        {
            double? share = cpu == null ? null : Math.Min(100, g.Sum(r => cpu.TryGetValue(r.Pid, out var v) ? v : 0));
            double? load = gpu == null ? null : g.Any(r => gpu.ContainsKey(r.Pid)) ? Math.Min(100, g.Sum(r => gpu.TryGetValue(r.Pid, out var v) ? v : 0)) : null;
            long? memory = vram == null ? null : g.Any(r => vram.ContainsKey(r.Pid)) ? g.Sum(r => vram.TryGetValue(r.Pid, out var v) ? v : 0) : null;
            return new ProgramUse(g.First().Name, g.Count(), share is { } s ? Math.Round(s, 1) : null, g.Sum(r => r.PrivateWorkingSet), load is { } l ? Math.Round(l, 1) : null, memory);
        }).ToList();
        var byCpu = cpu == null ? [] : programs.Where(p => p.Cpu > 0).OrderByDescending(p => p.Cpu).ThenBy(p => p.Name, StringComparer.Ordinal).Take(TopCount).ToArray();
        var byMemory = programs.OrderByDescending(p => p.Memory).ThenBy(p => p.Name, StringComparer.Ordinal).Take(TopCount).ToArray();
        var byGpu = programs.Where(p => p.Gpu > 0 || p.Vram > 0).OrderByDescending(p => p.Gpu ?? 0).ThenByDescending(p => p.Vram ?? 0).ThenBy(p => p.Name, StringComparer.Ordinal).Take(TopCount).ToArray();
        return new ProcessTop(at, byCpu, byMemory, byGpu, cpu == null, gpuError);
    }

    /// <summary>Processor share per process id in % of the whole processor (all logical processors), from the processor
    /// time a process used since the last reading. A process without a last reading (new, or its id reused: the creation
    /// time differs) has none yet.</summary>
    internal static Dictionary<int, double> CpuPercent(IReadOnlyDictionary<(int Pid, long Created), long> before, IEnumerable<Raw> now, double seconds, int processors)
    {
        var shares = new Dictionary<int, double>();
        if (seconds <= 0 || processors <= 0) return shares;
        var capacity = seconds * 10_000_000d * processors;
        foreach (var raw in now)
            if (before.TryGetValue((raw.Pid, raw.Created), out var earlier) && raw.CpuTime >= earlier)
                shares[raw.Pid] = Math.Clamp((raw.CpuTime - earlier) / capacity * 100, 0, 100);
        return shares;
    }

    /// <summary>The name a program shows: the file name without ".exe" and without control characters, at most 64
    /// characters; null for none (the idle process has no name).</summary>
    internal static string? CleanName(string image)
    {
        var name = image.Replace('/', '\\');
        name = name[(name.LastIndexOf('\\') + 1)..];
        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name[..^4];
        name = new string(name.Where(c => !char.IsControl(c)).ToArray()).Trim();
        if (name.Length == 0) return null;
        return name.Length > 64 ? name[..64] : name;
    }

    /* ---------------- the system's process list (x64 layout of SYSTEM_PROCESS_INFORMATION) ---------------- */

    private const int SystemProcessInformation = 5;
    private const int StatusInfoLengthMismatch = unchecked((int)0xC0000004);
    internal const int OffsetWorkingSetPrivate = 0x08, OffsetCreateTime = 0x20, OffsetUserTime = 0x28, OffsetKernelTime = 0x30,
        OffsetNameLength = 0x38, OffsetNameBuffer = 0x40, OffsetProcessId = 0x50, EntrySize = 0x100;

    private List<Raw> Enumerate()
    {
        _buffer ??= GC.AllocateUninitializedArray<byte>(512 * 1024, pinned: true);
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var address = Marshal.UnsafeAddrOfPinnedArrayElement(_buffer, 0);
            var status = NtQuerySystemInformation(SystemProcessInformation, address, _buffer.Length, out var needed);
            if (status == StatusInfoLengthMismatch)
            {
                // Grows a little beyond what is needed now: processes start between the two calls.
                _buffer = GC.AllocateUninitializedArray<byte>(Math.Max(needed, _buffer.Length) + 64 * 1024, pinned: true);
                continue;
            }
            if (status != 0) throw new InvalidOperationException($"NtQuerySystemInformation: 0x{status:X8}");
            return Parse(_buffer.AsSpan(0, Math.Min(needed > 0 ? needed : _buffer.Length, _buffer.Length)), address.ToInt64());
        }
        throw new InvalidOperationException("NtQuerySystemInformation: list keeps growing");
    }

    /// <summary>Reads the entries of a SYSTEM_PROCESS_INFORMATION list (x64) that starts at <paramref name="baseAddress"/>
    /// in memory; a name's characters are found through their address inside the same buffer. An entry or name outside
    /// the buffer ends the list (never read beyond it).</summary>
    internal static List<Raw> Parse(ReadOnlySpan<byte> buffer, long baseAddress)
    {
        var list = new List<Raw>(400);
        var offset = 0;
        while (offset >= 0 && offset + EntrySize <= buffer.Length)
        {
            var entry = buffer[offset..];
            var next = BinaryPrimitives.ReadUInt32LittleEndian(entry);
            var pid = (int)BinaryPrimitives.ReadInt64LittleEndian(entry[OffsetProcessId..]);
            var created = BinaryPrimitives.ReadInt64LittleEndian(entry[OffsetCreateTime..]);
            var cpu = BinaryPrimitives.ReadInt64LittleEndian(entry[OffsetUserTime..]) + BinaryPrimitives.ReadInt64LittleEndian(entry[OffsetKernelTime..]);
            var privateSet = BinaryPrimitives.ReadInt64LittleEndian(entry[OffsetWorkingSetPrivate..]);
            var nameBytes = BinaryPrimitives.ReadUInt16LittleEndian(entry[OffsetNameLength..]);
            var namePointer = BinaryPrimitives.ReadInt64LittleEndian(entry[OffsetNameBuffer..]);
            string? name = null;
            var at = namePointer - baseAddress;
            if (nameBytes > 0 && namePointer != 0 && at >= 0 && at + nameBytes <= buffer.Length && nameBytes % 2 == 0)
                name = CleanName(MemoryMarshal.Cast<byte, char>(buffer.Slice((int)at, nameBytes)).ToString());
            if (pid != 0 && name != null) list.Add(new Raw(pid, created, Math.Max(0, cpu), Math.Max(0, privateSet), name));
            if (next == 0) break;
            offset += (int)next;
        }
        return list;
    }

    [DllImport("ntdll.dll")]
    private static extern int NtQuerySystemInformation(int infoClass, IntPtr buffer, int length, out int returnLength);
}
