using System.ComponentModel;
using System.Runtime.InteropServices;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;
using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;

namespace EmberDeck.Tests;

/// <summary>A window with a moving pattern and a number a program can read, 60 times a second. It lies outside of every
/// screen and behind all other windows, takes no focus and has no button in the taskbar.</summary>
internal sealed class PatternWindow : IDisposable
{
    public const int Cell = 40, Bits = 20, At = 40;
    private readonly Thread _thread;
    private readonly ManualResetEventSlim _shown = new();
    private volatile bool _stop;
    /// <summary>When each number was painted.</summary>
    public readonly List<long> Painted = new(40_000);
    public nint Handle { get; private set; }
    public uint ThreadId { get; private set; }
    public int Width { get; }
    public int Height { get; }

    public PatternWindow(int width, int height)
    {
        (Width, Height) = (width, height);
        _thread = new Thread(() => { try { Run(); } catch (Exception ex) { Failure = ex; } }) { IsBackground = true, Name = "test window", Priority = ThreadPriority.AboveNormal };
        _thread.Start();
        Assert.True(_shown.Wait(5000), Failure?.ToString());
    }
    public Exception? Failure;

    private void Run()
    {
        ThreadId = GetCurrentThreadId();
        Handle = CreateWindowExW(0x08080080 /* WS_EX_NOACTIVATE | WS_EX_LAYERED | WS_EX_TOOLWINDOW */, "Static", "EmberDeck test", 0x80000000 /* WS_POPUP */, -30000, -30000, Width, Height, 0, 0, 0, 0);
        if (Handle == 0) throw new Win32Exception();
        SetWindowPos(Handle, 1 /* HWND_BOTTOM */, 0, 0, 0, 0, 0x53 /* SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_SHOWWINDOW */);
        // Coloured tiles, twice as high as the window: moving them is only another line to start from.
        var tiles = new uint[Width * Height * 2];
        for (var y = 0; y < Height * 2; y++)
            for (var x = 0; x < Width; x++)
            {
                var tile = (uint)((x / 24 * 7919 + y % Height / 24 * 104729) * 2654435761u >> 8);
                tiles[y * Width + x] = 0x303030 + (tile & 0x7F7F7F);
            }
        nint window = GetDC(Handle), memory = CreateCompatibleDC(window), bitmap = CreateCompatibleBitmap(window, Width, Height);
        SelectObject(memory, bitmap);
        var all = new Header { Size = 40, Width = Width, Height = -Height * 2, Planes = 1, BitCount = 32 };
        var strip = new Header { Size = 40, Width = Bits * Cell, Height = -2 * Cell, Planes = 1, BitCount = 32 };
        var cells = new uint[Bits * Cell * 2 * Cell];
        using var timer = new SynchApi.PreciseTimer();
        var start = SynchApi.Now;
        for (var n = 0; !_stop; n++)
        {
            while (PeekMessageW(out var message, 0, 0, 0, 1)) DispatchMessageW(in message);
            timer.WaitUntil(start + n * TimeSpan.TicksPerSecond / 60);
            var line = n * 3 % Height;
            SetDIBitsToDevice(memory, 0, 0, Width, Height, 0, Height * 2 - Height - line, 0, Height * 2, tiles, in all, 0);
            for (var row = 0; row < 2; row++)
                for (var bit = 0; bit < Bits; bit++)
                {
                    var on = (n >> bit & 1) != row; // below, everything the other way round
                    for (var y = 0; y < Cell; y++) cells.AsSpan((row * Cell + y) * Bits * Cell + bit * Cell, Cell).Fill(on ? 0xFFFFFFu : 0);
                }
            SetDIBitsToDevice(memory, At, At, Bits * Cell, 2 * Cell, 0, 0, 0, 2 * Cell, cells, in strip, 0);
            lock (Painted) Painted.Add(SynchApi.Now);
            GdiFlush();
            // GDI would paint only what lies on a screen; a layered window takes the whole picture.
            if (!UpdateLayeredWindow(Handle, 0, 0, new Pair { A = Width, B = Height }, memory, default, 0, 0, 4 /* ULW_OPAQUE */)) throw new Win32Exception();
            _shown.Set();
        }
        DeleteDC(memory); DeleteObject(bitmap); _ = ReleaseDC(Handle, window);
        DestroyWindow(Handle);
    }
    public long PaintedAt(int number) { lock (Painted) return Painted[number]; }

    /// <summary>The brightness of the cells in a decoded picture, for <see cref="Number"/>.</summary>
    public byte[] Look(byte[] nv12, int stride, double scale)
    {
        var seen = new byte[Bits * 2];
        for (var row = 0; row < 2; row++) for (var bit = 0; bit < Bits; bit++)
            seen[row * Bits + bit] = nv12[(int)((At + (row + .5) * Cell) * scale) * stride + (int)((At + (bit + .5) * Cell) * scale)];
        return seen;
    }
    /// <summary>The number in it; null when it cannot be read without doubt.</summary>
    public static int? Number(byte[] seen)
    {
        var number = 0;
        for (var bit = 0; bit < Bits; bit++)
        {
            if (seen[bit] > 128 == seen[Bits + bit] > 128) return null;
            if (seen[bit] > 128) number |= 1 << bit;
        }
        return number;
    }
    public void Dispose() { _stop = true; _thread.Join(3000); _shown.Dispose(); }

    [StructLayout(LayoutKind.Sequential)] private struct Pair { public int A, B; }
    [StructLayout(LayoutKind.Sequential)] private struct Header { public uint Size; public int Width, Height; public ushort Planes, BitCount; public uint Compression, SizeImage; public int X, Y; public uint Used, Important; }
    [StructLayout(LayoutKind.Sequential)] private struct Message { public nint Window; public uint Type; public nint W, L; public uint Time; public int X, Y; public uint More; }
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern nint CreateWindowExW(uint more, string type, string name, uint style, int x, int y, int width, int height, nint parent, nint menu, nint instance, nint state);
    [DllImport("user32.dll")] private static extern int DestroyWindow(nint window);
    [DllImport("user32.dll")] private static extern int SetWindowPos(nint window, nint after, int x, int y, int width, int height, uint how);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool PeekMessageW(out Message message, nint window, uint first, uint last, uint remove);
    [DllImport("user32.dll")] private static extern nint DispatchMessageW(in Message message);
    [DllImport("user32.dll")] private static extern nint GetDC(nint window);
    [DllImport("user32.dll")] private static extern int ReleaseDC(nint window, nint context);
    [DllImport("gdi32.dll")] private static extern nint CreateCompatibleDC(nint context);
    [DllImport("gdi32.dll")] private static extern nint CreateCompatibleBitmap(nint context, int width, int height);
    [DllImport("gdi32.dll")] private static extern nint SelectObject(nint context, nint item);
    [DllImport("gdi32.dll")] private static extern int DeleteDC(nint context);
    [DllImport("gdi32.dll")] private static extern int DeleteObject(nint item);
    [DllImport("gdi32.dll")] private static extern int GdiFlush();
    [DllImport("user32.dll", SetLastError = true)] [return: MarshalAs(UnmanagedType.Bool)] private static extern bool UpdateLayeredWindow(nint window, nint screen, nint at, in Pair size, nint from, in Pair start, uint key, nint blend, uint how);
    [DllImport("gdi32.dll")] private static extern int SetDIBitsToDevice(nint to, int x, int y, int width, int height, int fromX, int fromY, int firstLine, int lines, uint[] bits, in Header header, uint colours);
}

/// <summary>A tone of 0.1 s every second, at -52 dB, on an output that Windows does not play on and that nobody else uses.</summary>
internal sealed class QuietTone : IDisposable
{
    private readonly Thread _thread;
    private volatile bool _stop;
    public readonly List<long> Beeps = [];
    public Exception? Failure;
    public uint ThreadId;

    /// <summary>Outputs that are free for a test: not the default one of any role, and nothing plays there.</summary>
    public static List<string> FreeOutputs()
    {
        using var enumerator = new MMDeviceEnumerator();
        var used = new HashSet<string>();
        foreach (var role in Enum.GetValues<Role>()) try { using var device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, role); used.Add(device.ID); } catch (COMException) { /* none for this role */ }
        var free = new List<string>();
        foreach (var device in enumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active)) using (device) if (!used.Contains(device.ID) && !OthersPlay(device)) free.Add(device.ID);
        return free;
    }
    private static bool OthersPlay(MMDevice device)
    {
        var sessions = device.AudioSessionManager.Sessions;
        for (var i = 0; i < sessions.Count; i++) using (var one = sessions[i]) if (one.State == AudioSessionState.AudioSessionStateActive && one.GetProcessID != Environment.ProcessId) return true;
        return false;
    }
    /// <summary>Whether somebody else plays there now; then the recording is thrown away.</summary>
    public static bool OthersPlay(string id) { using var enumerator = new MMDeviceEnumerator(); using var device = enumerator.GetDevice(id); return OthersPlay(device); }

    public QuietTone(string id)
    {
        _thread = new Thread(() => { try { Run(id); } catch (Exception ex) { Failure = ex; } }) { IsBackground = true, Name = "test tone", Priority = ThreadPriority.Highest };
        _thread.SetApartmentState(ApartmentState.MTA);
        _thread.Start();
    }
    private void Run(string id)
    {
        ThreadId = GetCurrentThreadId();
        using var enumerator = new MMDeviceEnumerator();
        using var device = enumerator.GetDevice(id);
        using var client = device.CreateAudioClient();
        var format = client.MixFormat;
        int rate = format.SampleRate, channels = format.Channels;
        Assert.Equal(32, format.BitsPerSample);
        client.Initialize(AudioClientShareMode.Shared, AudioClientStreamFlags.None, 1_000_000, 0, format, Guid.Empty);
        var render = client.AudioRenderClient;
        var clock = client.AudioClockClient;
        var size = client.BufferSize;
        long written = 0;
        client.Start();
        while (!_stop)
        {
            var free = size - client.CurrentPadding;
            if (free > 0)
            {
                var samples = new float[free * channels];
                for (var i = 0; i < free; i++)
                {
                    long at = written + i, phase = at % rate;
                    var value = at >= rate && phase < rate / 10 ? 0.0025f * (float)Math.Sin(2 * Math.PI * 1000 * phase / rate) : 0;
                    for (var c = 0; c < Math.Min(2, channels); c++) samples[i * channels + c] = value;
                }
                Marshal.Copy(samples, 0, render.GetBuffer(free), samples.Length);
                render.ReleaseBuffer(free, AudioClientBufferFlags.None);
                written += free;
            }
            clock.GetPosition(out var position, out var when);
            var played = (double)position / clock.Frequency * rate;
            lock (Beeps)
            {
                var next = (Beeps.Count + 1L) * rate;
                if (when != 0 && next - played < rate * 0.05) Beeps.Add((long)when + (long)((next - played) * TimeSpan.TicksPerSecond / rate));
            }
            Thread.Sleep(4);
        }
        client.Stop();
    }
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    public void Dispose() { _stop = true; _thread.Join(3000); }
}

/// <summary>Windows' real outputs, but the test says which one counts.</summary>
internal sealed class ChosenOutput(string? id) : ISoundOutputs
{
    private readonly SoundOutputs _real = new();
    public volatile string? Id = id;
    public volatile int Opened;
    public string? Current() => Id;
    public ISoundSource Open(string id, SoundPacket packet, Action<Exception?> ended) { Opened++; return _real.Open(id, packet, ended); }
}

/// <summary>The smallest recorder that works: the parts of the engine as ReplayRecorder will put them together, on the test window
/// instead of a screen. Only what is written down for the comparison (<see cref="Source"/>, the counters) belongs to the test.</summary>
internal sealed class TestReplay : IDisposable
{
    private readonly IDisposable _media = MfApi.TryStart()!;
    private readonly CaptureDevice _on;
    private readonly WgcSource _source;
    private readonly FrameConverter _converter;
    /// <summary>One for each of the encoder's textures.</summary>
    private readonly Dictionary<D3D11.Texture2D, FrameConverter.Target> _targets = [];
    private readonly Thread _pacer;
    private volatile bool _stop;
    public readonly EncodedSize Size;
    public readonly ReplayRing Pictures, Sound;
    public readonly VideoEncoder Encoder;
    public readonly ReplayAudio? Audio;
    public volatile Exception? Failure;
    /// <summary><c>Late</c> is a part of <c>Skipped</c>: the thread woke up too late although the tick before had ended in time, so the
    /// PC was busy.</summary>
    public int Ticks, Skipped, Late, Lost, Drawn, NoTexture;
    /// <summary>Ticks whose work took longer than a tick, in ms: fetching the picture, the notes of this test, the converter, the encoder.</summary>
    public readonly System.Collections.Concurrent.ConcurrentQueue<(double Fetch, double Notes, double Convert, double Send)> Slow = new();
    private long _noted, _converted;
    public string Slowest => $"{Slow.Count} ticks took too long" + (Slow.IsEmpty ? "" : ", on average " + FormattableString.Invariant($"fetch {Slow.Average(s => s.Fetch):0.0}, notes of the test {Slow.Average(s => s.Notes):0.0}, converter {Slow.Average(s => s.Convert):0.0}, encoder {Slow.Average(s => s.Send):0.0} ms"));
    public readonly long Start;
    /// <summary>For the tick of each new picture: when Windows showed it on the screen.</summary>
    public readonly System.Collections.Concurrent.ConcurrentDictionary<long, long> Shown = new();
    /// <summary>For the tick of each new picture: the cells as they were captured, before anything of ours touched them.</summary>
    public readonly System.Collections.Concurrent.ConcurrentDictionary<long, bool[]> Source = new();
    private readonly (D3D11.Texture2D Upper, D3D11.Texture2D Lower, long At)[] _notes;
    private int _note;
    /// <summary>Copies one line through both rows of cells; read a few pictures later, so nobody waits for the card.</summary>
    private void Note(D3D11.Texture2D source, long at)
    {
        ref var note = ref _notes[_note++ % _notes.Length];
        Keep(note);
        const int width = PatternWindow.Bits * PatternWindow.Cell, middle = PatternWindow.At + PatternWindow.Cell / 2;
        lock (_on.Gate) { _on.Context.CopyPart(note.Upper, source, PatternWindow.At, middle, width, 1); _on.Context.CopyPart(note.Lower, source, PatternWindow.At, middle + PatternWindow.Cell, width, 1); }
        note.At = at;
    }
    private void Keep((D3D11.Texture2D Upper, D3D11.Texture2D Lower, long At) note)
    {
        if (note.At == 0) return;
        byte[] upper, lower;
        lock (_on.Gate) (upper, lower) = (_on.Context.Read(note.Upper), _on.Context.Read(note.Lower));
        bool Lit(byte[] line, int bit) => line[(bit * PatternWindow.Cell + PatternWindow.Cell / 2) * 4 + 1] > 128;
        Source[note.At] = [.. Enumerable.Range(0, PatternWindow.Bits).Select(b => Lit(upper, b)), .. Enumerable.Range(0, PatternWindow.Bits).Select(b => Lit(lower, b))];
    }
    /// <summary>What a tick waits for an encoder that is a little behind.</summary>
    private readonly int _wait;

    public TestReplay(PatternWindow window, EncoderChoice choice, int seconds, ISoundOutputs? outputs, int wait = 8)
    {
        Size = choice.Size; _wait = wait;
        _on = CaptureDevice.On(choice.Encoder.Card, video: true);
        _converter = new(_on);
        D3D11.Texture2D Line() => _on.Device.CreateTexture(new(PatternWindow.Bits * PatternWindow.Cell, 1, Dxgi.Format.Bgra8, D3D11.Bind.None, D3D11.Usage.Staging, D3D11.Cpu.Read));
        _notes = [.. Enumerable.Range(0, 5).Select(_ => (Line(), Line(), 0L))];
        Pictures = new(seconds, pictures: true); Sound = new(seconds, pictures: false);
        Encoder = VideoEncoder.Open(choice.Encoder, _on.Device, Size, Pictures.Add, ex => Failure = ex);
        _source = WgcSource.OfWindow(_on, window.Handle, new(Interval: TimeSpan.FromMilliseconds(8)));
        Start = SynchApi.Now + 200_000;
        if (outputs != null) Audio = new ReplayAudio(Sound, outputs, Start, () => Lost++);
        _pacer = new Thread(Pace) { IsBackground = true, Name = "test pacer", Priority = ThreadPriority.AboveNormal };
        _pacer.Start();
    }
    private void Pace()
    {
        try
        {
            using var timer = new SynchApi.PreciseTimer();
            WgcFrame? shown = null;
            D3D11.Texture2D? last = null;
            long ended = 0;
            for (long n = 0; !_stop; n++)
            {
                var at = Start + n * TimeSpan.TicksPerSecond / Size.Fps;
                timer.WaitUntil(at);
                var late = (SynchApi.Now - at) * Size.Fps / TimeSpan.TicksPerSecond;
                if (late > 0) { Skipped += (int)late; if (ended <= at) Late += (int)late; n += late; at = Start + n * TimeSpan.TicksPerSecond / Size.Fps; }
                if (_source.Broken is { } broken) throw broken;
                var began = SynchApi.Now;
                var next = _source.Next(at);
                var fetched = _noted = _converted = SynchApi.Now;
                if (next is { } frame)
                {
                    // The card may still read a picture that was just drawn: it goes back when the next one is there.
                    if (Encoder.FreeTexture() is { } into) { shown?.Dispose(); shown = frame; Draw(frame, into, at); last = into; Drawn++; Shown[at] = frame.At; }
                    else { frame.Dispose(); NoTexture++; }
                }
                if (last == null) continue;
                Ticks++;
                var drawn = SynchApi.Now;
                if (!Encoder.TrySend(last, at, _wait)) Skipped++;
                ended = SynchApi.Now;
                if (ended - began > TimeSpan.TicksPerSecond / Size.Fps) Slow.Enqueue(((fetched - began) / 1e4, (_noted - fetched) / 1e4, (_converted - _noted) / 1e4, (ended - drawn) / 1e4));
            }
            foreach (var note in _notes) Keep(note);
            shown?.Dispose();
        }
        catch (Exception ex) { Failure = ex; }
    }
    private void Draw(WgcFrame frame, D3D11.Texture2D into, long at)
    {
        Note(frame.Texture, at);
        _noted = SynchApi.Now;
        if (!_targets.TryGetValue(into, out var target)) _targets[into] = target = _converter.Around(into);
        _converter.Convert(frame.Texture, frame.Width, frame.Height, target);
        _converted = SynchApi.Now;
    }

    public sealed record Saved(long Zero, int Pictures, double Milliseconds, double Waited, long Bytes);
    /// <summary>The way from the tap to the finished file, as ReplayRecorder will go it.</summary>
    public async Task<Saved> SaveAsync(string file, int seconds)
    {
        var tap = SynchApi.Now;
        var sound = Audio?.CompleteAsync(tap) ?? Task.CompletedTask;
        while (Pictures.LastAt < tap - TimeSpan.TicksPerSecond / Size.Fps && SynchApi.Now - tap < 2_500_000) await Task.Delay(1);
        await sound;
        var waited = (SynchApi.Now - tap) / 1e4;
        using var pictures = Pictures.Take(tap - seconds * TimeSpan.TicksPerSecond, tap);
        using var heard = Sound.Take(pictures.Items[0].Time, tap);
        await Task.Run(() => Mp4Writer.Write(file, Encoder.Type!, pictures.Items, Size.Fps, Audio?.Type, heard.Items, default));
        return new(pictures.Items[0].Time, pictures.Items.Count, (SynchApi.Now - tap) / 1e4, waited, new FileInfo(file).Length);
    }

    /// <summary>Milliseconds from the first word to the last thing released.</summary>
    public double Milliseconds;
    public bool Clean;
    public void Dispose()
    {
        if (_stop) return;
        var before = SynchApi.Now;
        _stop = true;
        _pacer.Join(2000);
        _source.Dispose();
        Audio?.Dispose();
        Clean = Encoder.Stop();
        foreach (var target in _targets.Values) target.Dispose();
        Encoder.Dispose(); Pictures.Dispose(); Sound.Dispose();
        _converter.Dispose();
        foreach (var note in _notes) { note.Upper.Dispose(); note.Lower.Dispose(); }
        _on.Context.Clear(); _on.Context.Flush(); _on.Dispose(); _media.Dispose();
        Milliseconds = (SynchApi.Now - before) / 1e4;
    }
}
