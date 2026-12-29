using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using EmberDeck.Services.Capture.Interop;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;
using WinRT;
using Format = EmberDeck.Services.Capture.Interop.Dxgi.Format;

namespace EmberDeck.Tests;

/// <summary>A test that needs Media Foundation. Windows "N" editions and some servers come without it.</summary>
public sealed class MediaFoundationFactAttribute : FactAttribute
{
    private static readonly bool Here = Try();
    private static bool Try() { using var media = MfApi.TryStart(); return media != null; }
    public MediaFoundationFactAttribute() { if (!Here) Skip = "This Windows has no Media Foundation (Media Feature Pack, or the feature of Windows Server)."; }
}

/// <summary>A test that needs Windows' screen capture. A Windows Server without a desktop comes without it, and GitHub's says it has it
/// but refuses the test's window (0x80070057). EmberDeck is no program for a server.</summary>
public sealed class ScreenCaptureFactAttribute : FactAttribute
{
    public ScreenCaptureFactAttribute() { if (IsOS(29 /* OS_ANYSERVER */) || !GraphicsCaptureSession.IsSupported()) Skip = "This Windows captures no window of a test (Windows Server)."; }
    [DllImport("shlwapi.dll", EntryPoint = "#437")] private static extern bool IsOS(int os);
}

/// <summary>Every COM table against Windows' own software parts: the renderer WARP, the software H.264 encoder, the AAC encoder,
/// the MP4 writer and reader. No screen is captured, no graphics card is needed.</summary>
public sealed class CaptureInteropTests
{
    private static (D3D11.Device Device, D3D11.Context Context) Warp() => D3D11.CreateDevice(null, video: false);
    private static byte[] Noise(int length) { var bytes = new byte[length]; new Random(36).NextBytes(bytes); return bytes; }
    private static D3D11.TextureDescription Staging(int width, int height, Format format) => new(width, height, format, D3D11.Bind.None, D3D11.Usage.Staging, D3D11.Cpu.Read);

    // ---- the rules of the folder ----

    [Fact]
    public void Unsafe_code_and_calls_into_Windows_for_captures_stay_in_the_Interop_folder()
    {
        var host = Path.Combine(Repository.Root, "src", "EmberDeck");
        var files = Directory.EnumerateFiles(host, "*.cs", SearchOption.AllDirectories).Select(f => Path.GetRelativePath(host, f).Replace('\\', '/')).Where(f => !f.StartsWith("bin/") && !f.StartsWith("obj/")).ToArray();
        string Code(string file) => CatchScanner.Mask(File.ReadAllText(Path.Combine(host, file)));
        const string interop = "Services/Capture/Interop/";
        var inside = files.Where(f => f.StartsWith(interop)).ToArray();
        Assert.True(inside.Length >= 8);
        Assert.DoesNotContain(files.Except(inside), f => Regex.IsMatch(Code(f), @"\bunsafe\b|\bdelegate\s*\*"));
        // The switch that allows it is set for the program only.
        Assert.Equal(["src/EmberDeck/EmberDeck.csproj"], Directory.EnumerateFiles(Repository.Root, "*.csproj", SearchOption.AllDirectories).Concat(Directory.EnumerateFiles(Repository.Root, "*.props"))
            .Where(f => File.ReadAllText(f).Contains("AllowUnsafeBlocks")).Select(f => Path.GetRelativePath(Repository.Root, f).Replace('\\', '/')));
        // A DLL of Windows is looked up in System32 only, never beside the program or in the working directory.
        foreach (var file in inside)
            Assert.All(File.ReadAllLines(Path.Combine(host, file)).Where(line => line.Contains("[DllImport(")), line => Assert.Contains(".dll\", ExactSpelling = true", line));
        foreach (var file in inside)
            Assert.All(File.ReadAllLines(Path.Combine(host, file)).Where(line => line.Contains("[DllImport(")), line => Assert.Contains("DefaultDllImportSearchPaths(DllImportSearchPath.System32)]", line));
    }

    // ---- unknwn.h ----

    [Fact]
    public void An_object_that_was_disposed_is_refused_instead_of_crashing()
    {
        var (device, context) = Warp();
        using (context)
        {
            device.Dispose();
            Assert.Throws<ObjectDisposedException>(() => device.RemovedReason());
            Assert.Throws<ObjectDisposedException>(() => device.As<Dxgi.Device>());
        }
        Assert.Throws<ObjectDisposedException>(() => context.Flush());
    }

    [Fact]
    public void Another_interface_is_a_reference_of_its_own_and_a_missing_one_is_null()
    {
        var (device, context) = Warp();
        using (device) using (context)
        {
            using var texture = device.CreateTexture(new(4, 4, Format.Bgra8, D3D11.Bind.ShaderResource));
            var before = texture.References();
            using (var again = texture.As<D3D11.Texture2D>()) Assert.Equal(before + 1, again!.References());
            Assert.Equal(before, texture.References());
            Assert.Null(texture.As<D3D11.Device>());
        }
    }

    [Fact]
    public void An_error_names_the_method_and_keeps_its_code()
    {
        var error = Assert.Throws<COMException>(() => ComBase.Check(MfApi.InvalidMediaType, "IMFTransform::SetOutputType"));
        Assert.Equal((MfApi.InvalidMediaType, "IMFTransform::SetOutputType: 0xC00D36B4"), (error.HResult, error.Message));
        ComBase.Check(1, "S_FALSE is no error");
    }

    [Fact]
    public void Memory_outside_the_heap_has_its_bounds()
    {
        using var block = new NativeBlock(16);
        block.Write(4, [1, 2, 3]);
        var read = new byte[3];
        block.Read(4, 3, read, static (bytes, to) => bytes.CopyTo(to));
        Assert.Equal([1, 2, 3], read);
        block.Write(16, []);
        foreach (var (at, length) in new[] { (14, 3), (-1, 1), (17, 0), (int.MaxValue, 2) })
        {
            Assert.Throws<ArgumentOutOfRangeException>(() => block.Write(at, new byte[length]));
            Assert.Throws<ArgumentOutOfRangeException>(() => block.Read(at, length, 0, static (_, _) => { }));
        }
        Assert.Throws<ArgumentOutOfRangeException>(() => new NativeBlock(0));
        block.Dispose();
        Assert.Throws<ObjectDisposedException>(() => block.Write(0, [1]));
        Assert.Throws<ObjectDisposedException>(() => block.Read(0, 1, 0, static (_, _) => { }));
    }

    // ---- dxgi.h, dxgi1_6.h ----

    [Fact]
    public void Dxgi_describes_the_software_renderer_and_every_card_and_screen()
    {
        var (device, context) = Warp();
        using (device) using (context)
        {
            using var dxgi = device.As<Dxgi.Device>()!;
            using var adapter = dxgi.Adapter();
            var card = adapter.Describe();
            Assert.Equal((0x1414u, 0x8Cu, true), (card.Vendor, card.Device, card.Software)); // Microsoft Basic Render Driver
            Assert.NotEmpty(card.Name);
            Assert.Matches(@"^\d+\.\d+\.\d+\.\d+$", adapter.DriverVersion()!);
            Assert.Null(adapter.OutputAt(0));
        }
        using var factory = Dxgi.CreateFactory();
        var cards = new List<Dxgi.Card>();
        for (uint i = 0; factory.AdapterAt(i) is { } next; i++)
            using (next)
            {
                cards.Add(next.Describe());
                for (uint o = 0; next.OutputAt(o) is { } output; o++)
                    using (output)
                    {
                        using var six = output.As<Dxgi16.Output6>();
                        if (six == null) continue;
                        var screen = six.Describe();
                        Assert.StartsWith(@"\\.\DISPLAY", screen.DeviceName);
                        Assert.True(screen is { Monitor: not 0, Width: > 0, Height: > 0, Rotation: >= 0 and <= 4, BitsPerColor: >= 0 and <= 16 } && float.IsFinite(screen.MaxLuminance), screen.ToString());
                    }
            }
        Assert.NotEmpty(cards);
        Assert.Equal(cards.Count, cards.Select(c => c.Luid).Distinct().Count());
        Assert.Null(factory.AdapterAt(1000));
    }

    // ---- d3d11.h, d3d11_4.h, d3dcompiler.h ----

    [Theory]
    [InlineData("Bgra8", 7, 5, 4)] [InlineData("R8", 33, 3, 1)] [InlineData("Rgba16Float", 5, 4, 8)] [InlineData("R32Float", 3, 3, 4)] [InlineData("Rg8", 9, 2, 2)]
    public void A_texture_comes_back_as_it_went_in(string name, int width, int height, int bytesPerPixel)
    {
        var format = Enum.Parse<Format>(name);
        var pixels = Noise(width * height * bytesPerPixel);
        var (device, context) = Warp();
        using (device) using (context)
        {
            using var texture = device.CreateTexture(new(width, height, format, D3D11.Bind.ShaderResource), pixels, width * bytesPerPixel);
            using var staging = device.CreateTexture(Staging(width, height, format));
            context.Copy(staging, texture);
            Assert.Equal(pixels, context.Read(staging));
            Assert.Equal(new D3D11.TextureDescription(width, height, format, D3D11.Bind.ShaderResource), texture.Describe());
            Assert.Equal(0, device.RemovedReason());
        }
    }

    [Fact]
    public void A_part_of_a_texture_can_be_copied()
    {
        var pixels = Noise(8 * 6 * 4);
        var (device, context) = Warp();
        using (device) using (context)
        {
            using var texture = device.CreateTexture(new(8, 6, Format.Bgra8, D3D11.Bind.ShaderResource), pixels, 32);
            using var staging = device.CreateTexture(Staging(3, 2, Format.Bgra8));
            context.CopyPart(staging, texture, 4, 3, 3, 2);
            Assert.Equal(pixels[(3 * 32 + 16)..(3 * 32 + 28)].Concat(pixels[(4 * 32 + 16)..(4 * 32 + 28)]), context.Read(staging));
        }
    }

    [Fact]
    public void What_Windows_would_ignore_or_read_past_the_end_is_refused()
    {
        var (device, context) = Warp();
        using (device) using (context)
        {
            Assert.Throws<ArgumentException>(() => device.CreateTexture(new(4, 4, Format.Bgra8, D3D11.Bind.ShaderResource), new byte[63], 16));
            Assert.Throws<ArgumentException>(() => device.CreateTexture(new(4, 4, Format.Bgra8, D3D11.Bind.ShaderResource), new byte[64], 15));
            using var small = device.CreateTexture(Staging(4, 4, Format.Bgra8));
            using var large = device.CreateTexture(new(8, 4, Format.Bgra8, D3D11.Bind.ShaderResource));
            using var other = device.CreateTexture(new(4, 4, Format.Rgba8, D3D11.Bind.ShaderResource));
            Assert.Throws<ArgumentException>(() => context.Copy(small, large));
            Assert.Throws<ArgumentException>(() => context.Copy(small, other));
            foreach (var (x, y, w, h) in new[] { (5, 0, 4, 4), (-1, 0, 1, 1), (0, 0, 0, 1), (0, 1, 1, 4), (0, 0, 5, 1), (int.MaxValue, 0, 1, 1) })
                Assert.Throws<ArgumentException>(() => context.CopyPart(small, large, x, y, w, h));
            Assert.Throws<ArgumentException>(() => context.Read(large));
            using var constants = device.CreateConstantBuffer(16);
            Assert.Throws<ArgumentException>(() => context.Update(constants, 1L));
            Assert.Throws<ArgumentOutOfRangeException>(() => device.CreateConstantBuffer(20));
        }
    }

    private const string Shader = """
        cbuffer K : register(b0) { float4 factor; };
        Texture2D<float4> src : register(t0); SamplerState smp : register(s0);
        struct V { float4 p : SV_Position; float2 uv : TEXCOORD0; };
        V vs(uint i : SV_VertexID) { V o; float2 t = float2((i << 1) & 2, i & 2); o.p = float4(t * float2(2, -2) + float2(-1, 1), 0, 1); o.uv = t; return o; }
        float4 ps(V i) : SV_Target { return src.SampleLevel(smp, i.uv, 0) * factor; }
        """;

    [Fact]
    public void A_shader_draws_with_texture_constants_and_sampler()
    {
        var (device, context) = Warp();
        using (device) using (context)
        {
            // Left half (200, 100, 40, 255) as blue, green, red, alpha, right half black.
            var pixels = Enumerable.Range(0, 8 * 8).SelectMany(i => i % 8 < 4 ? new byte[] { 200, 100, 40, 255 } : [0, 0, 0, 255]).ToArray();
            using var source = device.CreateTexture(new(8, 8, Format.Bgra8, D3D11.Bind.ShaderResource), pixels, 32);
            using var target = device.CreateTexture(new(16, 4, Format.Bgra8, D3D11.Bind.RenderTarget));
            using var staging = device.CreateTexture(Staging(16, 4, Format.Bgra8));
            using var view = device.CreateShaderResourceView(source);
            using var into = device.CreateRenderTargetView(target, Format.Bgra8);
            using var vertex = device.CreateVertexShader(D3DCompiler.Compile(Shader, "vs", "vs_5_0"));
            using var pixel = device.CreatePixelShader(D3DCompiler.Compile(Shader, "ps", "ps_5_0"));
            using var constants = device.CreateConstantBuffer(16);
            using var sampler = device.CreateLinearSampler();
            context.Update(constants, (Red: 1f, Green: .5f, Blue: .25f, Alpha: 1f));
            context.SetTriangles(); context.SetVertexShader(vertex); context.SetPixelShader(pixel);
            context.SetPixelTexture(view); context.SetPixelConstants(constants); context.SetPixelSampler(sampler);
            context.SetTarget(into); context.SetViewport(16, 4);
            context.Draw(3);
            context.Copy(staging, target);
            var drawn = context.Read(staging);
            Assert.Equal([50, 50, 40, 255], drawn[..4]);
            Assert.Equal([0, 0, 0, 255], drawn[60..64]);
            Assert.Equal(drawn[..64], drawn[192..]);

            // Let go of everything: the next call draws nothing.
            context.Clear();
            using var other = device.CreateTexture(new(16, 4, Format.Bgra8, D3D11.Bind.RenderTarget), new byte[256], 64);
            context.Draw(3); context.Flush(); context.Copy(staging, other);
            Assert.All(context.Read(staging), b => Assert.Equal(0, b));
        }
    }

    [Fact]
    public void Both_planes_of_a_video_texture_can_be_drawn_into()
    {
        const string code = """
            float4 vs(uint i : SV_VertexID) : SV_Position { return float4(float2((i << 1) & 2, i & 2) * float2(2, -2) + float2(-1, 1), 0, 1); }
            float y() : SV_Target { return 16 / 255.0; }
            float2 uv() : SV_Target { return float2(90, 240) / 255.0; }
            """;
        var (device, context) = Warp();
        using (device) using (context)
        {
            using var target = device.CreateTexture(new(8, 4, Format.Nv12, D3D11.Bind.RenderTarget));
            using var staging = device.CreateTexture(Staging(8, 4, Format.Nv12));
            using var vertex = device.CreateVertexShader(D3DCompiler.Compile(code, "vs", "vs_5_0"));
            context.SetTriangles(); context.SetVertexShader(vertex);
            foreach (var (entry, format, width, height) in new[] { ("y", Format.R8, 8, 4), ("uv", Format.Rg8, 4, 2) })
            {
                using var view = device.CreateRenderTargetView(target, format);
                using var pixel = device.CreatePixelShader(D3DCompiler.Compile(code, entry, "ps_5_0"));
                context.SetPixelShader(pixel); context.SetTarget(view); context.SetViewport(width, height); context.Draw(3);
            }
            context.Copy(staging, target);
            var bytes = context.Read(staging);
            Assert.Equal(48, bytes.Length);
            Assert.All(bytes[..32], b => Assert.Equal(16, b));
            Assert.Equal(Enumerable.Range(0, 16).Select(i => (byte)(i % 2 == 0 ? 90 : 240)), bytes[32..]);
        }
    }

    [Fact]
    public void A_shader_with_a_mistake_says_which()
    {
        var error = Assert.Throws<InvalidOperationException>(() => D3DCompiler.Compile("float4 ps() : SV_Target { return nothing; }", "ps", "ps_5_0"));
        Assert.Contains("nothing", error.Message);
    }

    [Fact]
    public void A_device_can_be_protected_for_several_threads()
    {
        var (device, context) = Warp();
        using (device) using (context)
        {
            using var threads = device.As<D3D114.Multithread>()!;
            Assert.False(threads.Protected);
            threads.Protect();
            Assert.True(threads.Protected);
        }
    }

    // ---- windows.graphics.directx.direct3d11.interop.h, windows.graphics.capture.interop.h, windows.graphics.capture.h ----

    [DllImport("d3d11.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int CreateDirect3D11SurfaceFromDXGISurface(nint surface, out nint wrapped);
    [DllImport("user32.dll", ExactSpelling = true, CharSet = CharSet.Unicode)] private static extern nint CreateWindowExW(uint more, string type, string name, uint style, int x, int y, int width, int height, nint parent, nint menu, nint instance, nint state);
    [DllImport("user32.dll", ExactSpelling = true)] private static extern int DestroyWindow(nint window);

    [Fact]
    public void A_captured_picture_leads_back_to_its_texture()
    {
        var pixels = Noise(4 * 4 * 4);
        var (device, context) = Warp();
        using (device) using (context)
        {
            using (var wrapped = Direct3D11Interop.Wrap(device)) wrapped.Trim();
            using var texture = device.CreateTexture(new(4, 4, Format.Bgra8, D3D11.Bind.ShaderResource), pixels, 16);
            var raw = texture.AddedReference();
            Marshal.ThrowExceptionForHR(Marshal.QueryInterface(raw, new Guid("cafcb56c-6ac3-4889-bf47-9e23bbd260ec") /* IDXGISurface */, out var dxgi));
            Marshal.ThrowExceptionForHR(CreateDirect3D11SurfaceFromDXGISurface(dxgi, out var made));
            using var surface = MarshalInterface<IDirect3DSurface>.FromAbi(made);
            Marshal.Release(raw); Marshal.Release(dxgi); Marshal.Release(made);
            using var back = Direct3D11Interop.TextureOf(surface);
            using var staging = device.CreateTexture(Staging(4, 4, Format.Bgra8));
            context.Copy(staging, back);
            Assert.Equal(pixels, context.Read(staging));
        }
    }

    [Fact]
    public void A_lost_handle_captures_nothing()
    {
        // Windows takes monitor 0 for all screens together.
        Assert.Throws<ArgumentException>(() => GraphicsCapture.ForMonitor(0));
        Assert.Throws<ArgumentException>(() => GraphicsCapture.ForWindow(0));
    }

    [ScreenCaptureFact]
    public void A_window_of_the_test_can_be_named_for_capture_and_the_border_switched_off()
    {
        // Windows names only visible ones. It lies far outside every screen, and no picture of it is taken.
        var window = CreateWindowExW(0x08000080 /* WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW */, "Static", "EmberDeck test", 0x90000000 /* WS_POPUP | WS_VISIBLE */, -32000, -32000, 320, 200, 0, 0, 0, 0);
        Assert.NotEqual(0, window);
        try
        {
            var item = GraphicsCapture.ForWindow(window);
            Assert.True(item.Size is { Width: >= 0, Height: >= 0 });
            Assert.Throws<COMException>(() => GraphicsCapture.ForMonitor(window)); // a window is no screen
            var (device, context) = Warp();
            using (device) using (context)
            {
                using var wrapped = Direct3D11Interop.Wrap(device);
                using var pool = Direct3D11CaptureFramePool.CreateFreeThreaded(wrapped, DirectXPixelFormat.B8G8R8A8UIntNormalized, 2, new() { Width = 320, Height = 200 });
                using var session = pool.CreateCaptureSession(item); // StartCapture is never called
                if (GraphicsCapture.Border(session) is { } border)
                {
                    Assert.True(border);
                    Assert.True(GraphicsCapture.TrySetBorder(session, false));
                    Assert.False(GraphicsCapture.Border(session));
                }
                else Assert.False(GraphicsCapture.TrySetBorder(session, false)); // Windows 10
                if (GraphicsCapture.Interval(session) != null)
                {
                    Assert.True(GraphicsCapture.TrySetInterval(session, TimeSpan.FromMilliseconds(8)));
                    Assert.Equal(TimeSpan.FromMilliseconds(8), GraphicsCapture.Interval(session));
                }
                else Assert.False(GraphicsCapture.TrySetInterval(session, TimeSpan.FromMilliseconds(8))); // before Windows 11 24H2
            }
        }
        finally { _ = DestroyWindow(window); }
    }

    // ---- winuser.h, wingdi.h ----

    [Fact]
    public void Windows_says_which_screens_are_in_use_and_how_bright_white_is()
    {
        foreach (var path in WinUser.DisplayPaths())
        {
            Assert.StartsWith(@"\\.\DISPLAY", path.DeviceName);
            Assert.True(WinUser.WhiteLevel(path) is null or (>= 1 and <= 100), path.ToString());
        }
        Assert.Null(WinUser.WhiteLevel(new("", 0, 0)));
    }

    [Fact]
    public void A_window_is_on_its_screen_or_on_none()
    {
        Assert.Null(WinUser.ScreenOf(0));
        foreach (var screen in System.Windows.Forms.Screen.AllScreens)
        {
            // Never shown. A quarter of it hangs over the edge.
            var window = CreateWindowExW(0x08000080, "Static", "EmberDeck test", 0x80000000 /* WS_POPUP */, screen.Bounds.Left + 5, screen.Bounds.Bottom - 30, 40, 40, 0, 0, 0, 0);
            Assert.Equal(screen.DeviceName, WinUser.ScreenOf(window));
            _ = DestroyWindow(window);
            Assert.Null(WinUser.ScreenOf(window));
        }
        var outside = CreateWindowExW(0x08000080, "Static", "EmberDeck test", 0x80000000, -30000, -30000, 40, 40, 0, 0, 0, 0);
        Assert.Null(WinUser.ScreenOf(outside));
        _ = DestroyWindow(outside);
    }

    [Fact]
    public void Gdi_copies_from_picture_to_picture_with_a_whole_fourth_byte()
    {
        var pixels = Noise(6 * 4 * 4);
        using var from = new WinGdi.Bitmap(6, 4);
        using var to = new WinGdi.Bitmap(3, 2);
        from.Fill(pixels);
        to.Copy(from, 2, 1);
        var expected = new[] { 1, 2 }.SelectMany(y => new[] { 2, 3, 4 }.SelectMany(x => pixels[((y * 6 + x) * 4)..((y * 6 + x) * 4 + 3)].Append((byte)255)));
        Assert.Equal(expected, to.ToArray());
        Assert.Throws<ArgumentException>(() => from.Fill(new byte[5]));
        from.Dispose(); from.Dispose();
        Assert.Throws<ObjectDisposedException>(() => to.Copy(from, 0, 0));
        Assert.Throws<ObjectDisposedException>(from.ToArray);
    }

    // ---- synchapi.h, shlobj_core.h ----

    [Fact]
    public void The_timer_never_ends_early_and_never_waits_for_a_wrong_time()
    {
        using var timer = new SynchApi.PreciseTimer();
        for (var i = 1; i <= 3; i++)
        {
            var at = SynchApi.Now + i * 50_000; // 5, 10, 15 ms
            Assert.True(timer.WaitUntil(at));
            Assert.True(SynchApi.Now >= at);
        }
        Assert.True(timer.WaitUntil(0));
        Assert.False(timer.WaitUntil(long.MaxValue)); // comes back after a second
    }

    [Fact]
    public void Windows_knows_its_own_folders()
    {
        Assert.Null(ShlObj.KnownFolder(new Guid("00000000-0000-0000-0000-000000000001")));
        Assert.True(Path.IsPathFullyQualified(ShlObj.KnownFolder(new Guid("f38bf404-1d43-42f2-9305-67de0b28fc23") /* Windows */)!));
        foreach (var folder in new[] { ShlObj.Pictures, ShlObj.Videos }) Assert.True(ShlObj.KnownFolder(folder) is not { } path || Path.IsPathFullyQualified(path));
    }

    // ---- mfapi.h, mfobjects.h, mftransform.h, mfreadwrite.h, mfidl.h, strmif.h ----

    [MediaFoundationFact]
    public void Attributes_keep_every_kind_of_value()
    {
        using var media = MfApi.TryStart()!;
        using var it = MfApi.CreateAttributes();
        Guid a = Guid.NewGuid(), b = Guid.NewGuid(), c = Guid.NewGuid(), d = Guid.NewGuid();
        Assert.Null(it.GetUInt32(a)); Assert.Null(it.GetUInt64(a)); Assert.Null(it.GetPair(a)); Assert.Null(it.GetGuid(a)); Assert.Null(it.GetBytes(a)); Assert.Null(it.GetString(a));
        it.Set(a, 4_000_000_000u); it.Set(b, ulong.MaxValue - 1); it.Set(c, d); it.Set(d, [1, 2, 3]);
        Assert.Equal(4_000_000_000u, it.GetUInt32(a)); Assert.Equal(ulong.MaxValue - 1, it.GetUInt64(b)); Assert.Equal(d, it.GetGuid(c)); Assert.Equal([1, 2, 3], it.GetBytes(d));
        it.SetPair(b, 3440, 1440);
        Assert.Equal((3440, 1440), it.GetPair(b));
        Assert.Throws<COMException>(() => it.GetUInt64(a)); // another kind of value is an error, not "missing"
    }

    [MediaFoundationFact]
    public void Samples_carry_time_length_and_bytes()
    {
        using var media = MfApi.TryStart()!;
        using var sample = MfApi.CreateSample();
        sample.Time = 123_456_789_012; sample.Duration = 166_667;
        Assert.Equal((123_456_789_012, 166_667, false), (sample.Time, sample.Duration, sample.KeyFrame));
        sample.KeyFrame = true;
        Assert.True(sample.KeyFrame);
        foreach (var part in new byte[][] { [1, 2, 3], [4, 5] })
        {
            using var buffer = MfApi.CreateBuffer(8);
            Assert.Equal((0, 8), (buffer.Length, buffer.Capacity));
            buffer.Write(part);
            Assert.Equal(part.Length, buffer.Length);
            sample.Add(buffer);
        }
        using var all = sample.Joined();
        Assert.Equal([1, 2, 3, 4, 5], all.ToArray());
        using var small = MfApi.CreateBuffer(2);
        Assert.Throws<ArgumentException>(() => small.Write([1, 2, 3]));
        small.Write([7]); // unlocked again after the mistake
        Assert.Equal([7], small.ToArray());
    }

    [MediaFoundationFact]
    public void A_texture_and_its_device_can_be_handed_to_an_encoder()
    {
        using var media = MfApi.TryStart()!;
        var (device, context) = Warp();
        using (device) using (context)
        {
            using var threads = device.As<D3D114.Multithread>()!;
            threads.Protect();
            using var manager = MfApi.CreateDeviceManager(device);
            using var texture = device.CreateTexture(new(64, 32, Format.Nv12, D3D11.Bind.RenderTarget));
            var free = texture.References();
            using (var buffer = MfApi.CreateSurfaceBuffer(texture))
            {
                Assert.Equal(64 * 32 * 3 / 2, buffer.Length);
                Assert.True(texture.References() > free); // held, so it must not be drawn into
            }
            Assert.Equal(free, texture.References());
        }
    }

    [DllImport("mf.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreateMediaSession(nint configuration, out nint session);
    [DllImport("mf.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreatePresentationClock(out nint clock);

    [MediaFoundationFact]
    public void Events_come_in_their_order_and_a_missing_one_is_null()
    {
        using var media = MfApi.TryStart()!;
        Marshal.ThrowExceptionForHR(MFCreateMediaSession(0, out var session));
        using var events = ComObject.Own<MfObjects.EventGenerator>(session); // a session is one
        Assert.Null(events.Next(wait: false));
        events.Queue(MfObjects.EventType.NeedInput); events.Queue(MfObjects.EventType.DrainComplete, MfApi.Shutdown);
        using (var first = events.Next()!) Assert.Equal((MfObjects.EventType.NeedInput, 0), (first.Type, first.Status));
        using (var second = events.Next()!) Assert.Equal((MfObjects.EventType.DrainComplete, MfApi.Shutdown), (second.Type, second.Status));
        Assert.Null(events.Next(wait: false));
    }

    [MediaFoundationFact]
    public void Shutdown_is_understood_by_an_object_that_has_it()
    {
        using var media = MfApi.TryStart()!;
        Marshal.ThrowExceptionForHR(MFCreatePresentationClock(out var clock));
        using var ending = ComObject.Own<Plain>(clock).As<MfIdl.Shutdown>()!;
        ending.Run();
    }
    private sealed class Plain : ComObject;

    private static MfObjects.MediaType Pictures(Guid kind, int width, int height, uint rate)
    {
        var type = MfApi.CreateMediaType();
        type.Set(MfApi.Keys.MajorType, MfApi.Major.Video); type.Set(MfApi.Keys.Subtype, kind);
        type.SetPair(MfApi.Keys.FrameSize, width, height); type.SetPair(MfApi.Keys.FrameRate, 30, 1); type.SetPair(MfApi.Keys.PixelAspect, 1, 1); type.Set(MfApi.Keys.Interlace, 2u);
        if (rate > 0) type.Set(MfApi.Keys.BitRate, rate);
        return type;
    }
    private static MfObjects.MediaType Sound(bool aac)
    {
        var type = MfApi.CreateMediaType();
        type.Set(MfApi.Keys.MajorType, MfApi.Major.Audio); type.Set(MfApi.Keys.Subtype, aac ? MfApi.Subtypes.Aac : MfApi.Subtypes.Pcm);
        type.Set(MfApi.Keys.SamplesPerSecond, 48000u); type.Set(MfApi.Keys.Channels, 2u); type.Set(MfApi.Keys.BitsPerSample, 16u);
        if (aac) { type.Set(MfApi.Keys.BytesPerSecond, 24000u); type.Set(MfApi.Keys.AacPayload, 0u); type.Set(MfApi.Keys.AacProfileLevel, 0x29u); }
        else { type.Set(MfApi.Keys.BlockAlignment, 4u); type.Set(MfApi.Keys.BytesPerSecond, 192000u); }
        return type;
    }
    private static MfObjects.Sample Of(byte[] bytes, long time, long duration, bool key = false)
    {
        using var buffer = MfApi.CreateBuffer(bytes.Length);
        buffer.Write(bytes);
        var sample = MfApi.CreateSample();
        sample.Add(buffer); sample.Time = time; sample.Duration = duration;
        if (key) sample.KeyFrame = true;
        return sample;
    }
    private sealed record Encoded(byte[] Bytes, long Time, long Duration, bool Key);

    /// <summary>Everything an encoder has ready, into samples of our own.</summary>
    private static MfTransform.Output Drain(MfTransform.Transform encoder, List<Encoded> into)
    {
        while (true)
        {
            var room = encoder.DescribeOutput();
            Assert.False(room.ProvidesSamples);
            using var sample = MfApi.CreateSample();
            using (var buffer = MfApi.CreateBuffer(Math.Max(room.Size, 1 << 16))) sample.Add(buffer);
            var said = encoder.Take(sample, out var made);
            Assert.Null(made);
            if (said != MfTransform.Output.Sample) return said;
            using var bytes = sample.Joined();
            into.Add(new(bytes.ToArray(), sample.Time, sample.Duration, sample.KeyFrame));
        }
    }

    [MediaFoundationFact]
    public void Pictures_and_sound_are_encoded_written_read_and_decoded()
    {
        const int width = 320, height = 180, count = 45;
        using var media = MfApi.TryStart()!;

        // Pictures: grey, one step brighter each time.
        var found = MfApi.FindVideoEncoders(null);
        Assert.NotEmpty(found);
        Assert.NotEmpty(found[0].GetString(MfApi.Keys.FriendlyName)!);
        Assert.NotNull(found[0].GetGuid(MfApi.Keys.TransformClsid));
        using var video = found[0].Load();
        using (var api = video.As<Strmif.CodecApi>()!)
        {
            Assert.True(api.TrySet(Strmif.RateControl, Strmif.PeakConstrained));
            Assert.True(api.TrySet(Strmif.MeanBitRate, 1_000_000u));
            Assert.True(api.TrySet(Strmif.KeyFrameDistance, 15u));
            Assert.True(api.TrySet(Strmif.BetweenFrames, 0u)); // otherwise the pictures come out in another order
            Assert.False(api.TrySet(Guid.NewGuid(), true));
        }
        using (video.GetAttributes()) { }
        using (var wrong = Pictures(MfApi.Subtypes.Nv12, width, height, 0))
            Assert.Equal(MfApi.InvalidMediaType, Assert.Throws<COMException>(() => video.SetOutputType(wrong)).HResult);
        using (var type = Pictures(MfApi.Subtypes.H264, width, height, 1_000_000)) { type.Set(MfApi.Keys.Profile, 77u); video.SetOutputType(type); }
        using (var type = Pictures(MfApi.Subtypes.Nv12, width, height, 0)) video.SetInputType(type);
        using (var offered = video.GetOfferedOutputType()) Assert.Equal(MfApi.Subtypes.H264, offered.GetGuid(MfApi.Keys.Subtype));
        video.Send(MfTransform.Message.BeginStreaming); video.Send(MfTransform.Message.StartOfStream);
        var pictures = new List<Encoded>();
        for (var i = 0; i < count; i++)
        {
            var nv12 = new byte[width * height * 3 / 2];
            nv12.AsSpan(0, width * height).Fill((byte)(40 + i * 4)); nv12.AsSpan(width * height).Fill(128);
            using var sample = Of(nv12, i * 333_333L, 333_333);
            while (!video.TryPut(sample)) Assert.Equal(MfTransform.Output.NeedMoreInput, Drain(video, pictures));
            Drain(video, pictures);
        }
        video.Send(MfTransform.Message.EndOfStream); video.Send(MfTransform.Message.Drain);
        Assert.Equal(MfTransform.Output.NeedMoreInput, Drain(video, pictures));
        Assert.Equal(count, pictures.Count);
        Assert.Equal([0, 15, 30], pictures.Select((p, i) => (p.Key, i)).Where(p => p.Key).Select(p => p.i));

        // Sound: a tone of one and a half seconds.
        using var audio = MfTransform.CreateAacEncoder();
        using (var type = Sound(aac: false)) audio.SetInputType(type);
        using (var type = Sound(aac: true)) audio.SetOutputType(type);
        audio.Send(MfTransform.Message.BeginStreaming); audio.Send(MfTransform.Message.StartOfStream);
        var tone = new List<Encoded>();
        for (var block = 0; block < 70; block++)
        {
            var pcm = new byte[4096];
            var wave = MemoryMarshal.Cast<byte, short>(pcm.AsSpan());
            for (var i = 0; i < 1024; i++) wave[i * 2] = wave[i * 2 + 1] = (short)(8000 * Math.Sin(2 * Math.PI * 1000 * (block * 1024 + i) / 48000));
            using var sample = Of(pcm, block * 1024L * 10_000_000 / 48000, 213_333);
            Assert.True(audio.TryPut(sample));
            Assert.Equal(MfTransform.Output.NeedMoreInput, Drain(audio, tone));
        }
        Assert.InRange(tone.Count, 60, 72);

        // Into a file, as they are.
        var file = Path.Combine(Path.GetTempPath(), $"emberdeck-interop-{Guid.NewGuid():N}.part.mp4");
        try
        {
            using (var writer = MfReadWrite.CreateWriter(file))
            {
                using var videoType = video.GetOutputType();
                Assert.NotEmpty(videoType.GetBytes(MfApi.Keys.SequenceHeader)!);
                using var audioType = audio.GetOutputType();
                uint first = writer.AddStream(videoType), second = writer.AddStream(audioType);
                writer.Begin();
                foreach (var (stream, item) in pictures.Select(p => (first, p)).Concat(tone.Select(t => (second, t))).OrderBy(s => s.Item2.Time))
                    using (var sample = Of(item.Bytes, item.Time, item.Duration, item.Key)) writer.Write(stream, sample);
                writer.Finish();
            }

            // And back, decoded completely.
            using (var with = MfApi.CreateAttributes())
            {
                with.Set(MfApi.Keys.ReaderVideoProcessing, 0u);
                using var reader = MfReadWrite.CreateReader(file, with);
                using (var stored = reader.GetFileType(MfReadWrite.SourceReader.Video)) Assert.Equal((MfApi.Subtypes.H264, (width, height)), (stored.GetGuid(MfApi.Keys.Subtype), stored.GetPair(MfApi.Keys.FrameSize)));
                using (var type = MfApi.CreateMediaType()) { type.Set(MfApi.Keys.MajorType, MfApi.Major.Video); type.Set(MfApi.Keys.Subtype, MfApi.Subtypes.Nv12); reader.SetOutputType(MfReadWrite.SourceReader.Video, type); }
                using (var now = reader.GetOutputType(MfReadWrite.SourceReader.Video)) Assert.Equal(MfApi.Subtypes.Nv12, now.GetGuid(MfApi.Keys.Subtype));
                var seen = new List<(long Time, byte Grey)>();
                while (reader.Read(MfReadWrite.SourceReader.Video) is { } sample)
                    using (sample) using (var bytes = sample.Joined()) seen.Add((sample.Time, bytes.ToArray()[width * 20 + 50]));
                Assert.Equal(count, seen.Count);
                Assert.All(seen.Select((s, i) => (s, i)), p => Assert.True(Math.Abs(p.s.Grey - (40 + p.i * 4)) <= 3 && Math.Abs(p.s.Time - p.i * 333_333L) < 10_000, $"{p.i}: {p.s}"));

                using (var type = MfApi.CreateMediaType()) { type.Set(MfApi.Keys.MajorType, MfApi.Major.Audio); type.Set(MfApi.Keys.Subtype, MfApi.Subtypes.Pcm); reader.SetOutputType(MfReadWrite.SourceReader.Audio, type); }
                long heard = 0; var loudest = 0;
                while (reader.Read(MfReadWrite.SourceReader.Audio) is { } sample)
                    using (sample) using (var bytes = sample.Joined()) { heard += bytes.Length / 4; loudest = Math.Max(loudest, MemoryMarshal.Cast<byte, short>(bytes.ToArray()).ToArray().Max(s => Math.Abs((int)s))); }
                Assert.InRange(heard, 60 * 1024, 74 * 1024);
                Assert.InRange(loudest, 7000, 9500);
            }
        }
        finally { File.Delete(file); foreach (var one in found) { one.Shutdown(); one.Dispose(); } }
    }

    [MediaFoundationFact]
    public void Asking_for_the_encoders_of_a_card_that_does_not_exist_gives_none()
    {
        using var media = MfApi.TryStart()!;
        Assert.Empty(MfApi.FindVideoEncoders(0x7FFF_FFFF_0000_0001));
    }
}
