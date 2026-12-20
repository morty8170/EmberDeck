using System.Buffers.Binary;
using System.Text;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The top programs of the hardware detail views (0.34): the system's process list read safely, processor shares
/// from two readings, processes of a program added up, names only; graphics load and video memory from the "GPU Engine"
/// and "GPU Process Memory" counter instances.</summary>
public sealed class ProcessSamplerTests
{
    /* ---------------- the system's list (SYSTEM_PROCESS_INFORMATION, x64) ---------------- */

    private const long Base = 0x1000_0000;

    /// <summary>A list as NtQuerySystemInformation writes it: entries one after the other, each name's characters behind
    /// the entries, its address inside the same buffer.</summary>
    private static byte[] List(params (int Pid, long Created, long User, long Kernel, long Private, string? Name)[] entries)
    {
        var entrySize = ProcessSampler.EntrySize;
        var names = entries.Select(e => e.Name == null ? [] : Encoding.Unicode.GetBytes(e.Name)).ToArray();
        var buffer = new byte[entries.Length * entrySize + names.Sum(n => n.Length) + 16];
        var nameAt = entries.Length * entrySize;
        for (var i = 0; i < entries.Length; i++)
        {
            var entry = buffer.AsSpan(i * entrySize, entrySize);
            BinaryPrimitives.WriteUInt32LittleEndian(entry, i == entries.Length - 1 ? 0u : (uint)entrySize);
            BinaryPrimitives.WriteInt64LittleEndian(entry[ProcessSampler.OffsetWorkingSetPrivate..], entries[i].Private);
            BinaryPrimitives.WriteInt64LittleEndian(entry[ProcessSampler.OffsetCreateTime..], entries[i].Created);
            BinaryPrimitives.WriteInt64LittleEndian(entry[ProcessSampler.OffsetUserTime..], entries[i].User);
            BinaryPrimitives.WriteInt64LittleEndian(entry[ProcessSampler.OffsetKernelTime..], entries[i].Kernel);
            BinaryPrimitives.WriteInt64LittleEndian(entry[ProcessSampler.OffsetProcessId..], entries[i].Pid);
            if (names[i].Length > 0)
            {
                BinaryPrimitives.WriteUInt16LittleEndian(entry[ProcessSampler.OffsetNameLength..], (ushort)names[i].Length);
                BinaryPrimitives.WriteInt64LittleEndian(entry[ProcessSampler.OffsetNameBuffer..], Base + nameAt);
                names[i].CopyTo(buffer, nameAt);
                nameAt += names[i].Length;
            }
        }
        return buffer;
    }

    [Fact]
    public void Reads_the_system_list_by_name_only_and_skips_the_idle_process()
    {
        var buffer = List((0, 0, 0, 0, 0, null), (4, 1, 10, 20, 100, "System"), (1234, 7, 1_000, 2_000, 50_000_000, "Editor.exe"));
        var raws = ProcessSampler.Parse(buffer, Base);
        Assert.Equal(2, raws.Count);
        Assert.Equal(new ProcessSampler.Raw(1234, 7, 3_000, 50_000_000, "Editor"), raws[1]);
        Assert.Equal("System", raws[0].Name);
    }

    [Fact]
    public void Never_reads_outside_the_buffer()
    {
        var buffer = List((1234, 7, 1, 2, 3, "Editor.exe"), (99, 1, 1, 1, 1, "Other.exe"));
        // A name whose address points behind the buffer, and an entry that says the next one is far away.
        BinaryPrimitives.WriteInt64LittleEndian(buffer.AsSpan(ProcessSampler.OffsetNameBuffer), Base + buffer.Length + 100);
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(ProcessSampler.EntrySize), 1_000_000);
        var raws = ProcessSampler.Parse(buffer, Base);
        Assert.Equal(new[] { "Other" }, raws.Select(r => r.Name));
        Assert.Empty(ProcessSampler.Parse(buffer.AsSpan(0, 10), Base));
    }

    [Theory]
    [InlineData(@"C:\Programme\Editor\Editor.EXE", "Editor")]
    [InlineData("tool.exe", "tool")]
    [InlineData("Registry", "Registry")]
    [InlineData("bad\u0007name.exe", "badname")]
    [InlineData("", null)]
    [InlineData(".exe", null)]
    public void A_program_shows_its_file_name_without_path_or_extension(string image, string? expected) =>
        Assert.Equal(expected, ProcessSampler.CleanName(image));

    [Fact]
    public void A_long_name_is_cut()
    {
        Assert.Equal(64, ProcessSampler.CleanName(new string('a', 200) + ".exe")!.Length);
    }

    [Fact]
    public void Processor_share_is_the_time_used_since_the_last_reading_of_the_whole_processor()
    {
        var before = new Dictionary<(int, long), long> { [(10, 1)] = 1_000_000, [(20, 1)] = 0, [(30, 5)] = 0, [(40, 1)] = 9_000_000 };
        var now = new[]
        {
            new ProcessSampler.Raw(10, 1, 6_000_000, 0, "a"),   // 0.5 s of a 1 s reading on 2 processors: 25 %
            new ProcessSampler.Raw(20, 1, 20_000_000, 0, "b"),  // more than the whole processor (rounding): at most 100 %
            new ProcessSampler.Raw(30, 6, 5_000_000, 0, "c"),   // the id was reused by a new process: no share yet
            new ProcessSampler.Raw(40, 1, 1_000_000, 0, "d"),   // less than before (impossible): no share
            new ProcessSampler.Raw(50, 1, 5_000_000, 0, "e"),   // new: no share yet
        };
        var shares = ProcessSampler.CpuPercent(before, now, 1.0, 2);
        Assert.Equal(25, shares[10], 6);
        Assert.Equal(100, shares[20]);
        Assert.False(shares.ContainsKey(30));
        Assert.False(shares.ContainsKey(40));
        Assert.False(shares.ContainsKey(50));
        Assert.Empty(ProcessSampler.CpuPercent(before, now, 0, 2));
    }

    [Fact]
    public void Processes_of_one_program_are_added_up_and_each_list_keeps_five()
    {
        var raws = Enumerable.Range(1, 8).Select(i => new ProcessSampler.Raw(i, 1, 0, i * 1_000_000L, $"Program{i}"))
            .Append(new ProcessSampler.Raw(100, 1, 0, 3_000_000, "browser")).Append(new ProcessSampler.Raw(101, 1, 0, 4_000_000, "Browser"))
            .ToList();
        var cpu = new Dictionary<int, double> { [1] = 0, [2] = 12.5, [100] = 30, [101] = 10 };
        var gpu = new Dictionary<int, double> { [3] = 40 };
        var vram = new Dictionary<int, long> { [3] = 2_000_000_000, [4] = 500_000_000 };
        var top = ProcessSampler.Top(raws, cpu, gpu, vram, null, 42);
        Assert.False(top.Warming);
        Assert.Equal(42, top.At);
        // Processor: only programs with a share, the browser's two processes as one.
        Assert.Equal(new[] { "browser", "Program2" }, top.Cpu.Select(p => p.Name));
        Assert.Equal((40d, 2), (top.Cpu[0].Cpu!.Value, top.Cpu[0].Count));
        // Memory: the five largest private working sets.
        Assert.Equal(5, top.Memory.Length);
        Assert.Equal(("Program8", 8_000_000L), (top.Memory[0].Name, top.Memory[0].Memory));
        Assert.Equal(7_000_000, top.Memory.Single(p => p.Name == "browser").Memory);
        // Graphics: load first, then video memory.
        Assert.Equal(new[] { "Program3", "Program4" }, top.Gpu.Select(p => p.Name));
        Assert.Equal((40d, 2_000_000_000L), (top.Gpu[0].Gpu!.Value, top.Gpu[0].Vram!.Value));
        Assert.Null(top.Gpu[1].Gpu);
    }

    [Fact]
    public void The_first_reading_has_no_processor_shares_yet()
    {
        var top = ProcessSampler.Top([new ProcessSampler.Raw(5, 1, 100, 200, "x")], null, null, null, GpuProcessCounters.Unavailable, 1);
        Assert.True(top.Warming);
        Assert.Empty(top.Cpu);
        Assert.Single(top.Memory);
        Assert.Empty(top.Gpu);
        Assert.Equal(GpuProcessCounters.Unavailable, top.GpuError);
    }

    [Fact]
    public void Reads_this_PC_without_administrator_rights()
    {
        using var sampler = new ProcessSampler();
        var first = sampler.Sample();
        Assert.True(first.Warming);
        Assert.NotEmpty(first.Memory);
        Thread.Sleep(50);
        var second = sampler.Sample();
        Assert.False(second.Warming);
        Assert.All(second.Memory.Concat(second.Cpu), p => Assert.DoesNotContain('\\', p.Name));
        sampler.Reset();
        Assert.True(sampler.Sample().Warming);
    }

    /* ---------------- graphics counters ---------------- */

    [Fact]
    public void Reads_the_counter_instance_names()
    {
        Assert.True(GpuProcessCounters.TryParse("pid_1234_luid_0x00000000_0x0000D1A5_phys_0_eng_3_engtype_VideoDecode", out var engine));
        Assert.Equal((1234, "0x00000000_0x0000d1a5", 0, (int?)3, "VideoDecode"), (engine.Pid, engine.Adapter, engine.Physical, engine.Engine, engine.EngineType));
        Assert.True(GpuProcessCounters.TryParse("pid_88_luid_0x00000000_0x00012345_phys_1", out var memory));
        Assert.Equal((88, (int?)null, 1), (memory.Pid, memory.Engine, memory.Physical));
        Assert.False(GpuProcessCounters.TryParse("_Total", out _));
        Assert.False(GpuProcessCounters.TryParse("pid_x_luid_0x0_0x0_phys_0", out _));
    }

    [Fact]
    public void Graphics_load_is_the_busiest_engine_of_a_process()
    {
        var load = GpuProcessCounters.Utilization([
            ("pid_10_luid_0x0_0x1_phys_0_eng_0_engtype_3D", 30),
            ("pid_10_luid_0x0_0x1_phys_0_eng_1_engtype_Copy", 5),
            ("pid_10_luid_0x0_0x1_phys_0_eng_0_engtype_3D", 15),     // a second instance of the same engine adds up
            ("pid_10_luid_0x0_0x2_phys_0_eng_0_engtype_3D", 20),     // another adapter
            ("pid_20_luid_0x0_0x1_phys_0_eng_0_engtype_3D", 140),    // more than an engine can be: 100 %
            ("pid_30_luid_0x0_0x1_phys_0_eng_0_engtype_3D", 0),      // idle: not listed
            ("pid_40_luid_0x0_0x1_phys_0", 12),                      // no engine: not a load
            ("garbage", 50),
        ]);
        Assert.Equal(45, load[10]);
        Assert.Equal(100, load[20]);
        Assert.Equal(new[] { 10, 20 }, load.Keys.Order());
        var memory = GpuProcessCounters.Dedicated([
            ("pid_10_luid_0x0_0x1_phys_0", 1_000), ("pid_10_luid_0x0_0x2_phys_0", 500), ("pid_20_luid_0x0_0x1_phys_0_eng_0_engtype_3D", 999),
        ]);
        Assert.Equal(1_500, memory[10]);
        Assert.False(memory.ContainsKey(20));
    }
}
