using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>d3d11.h: the graphics card's work on pictures.</summary>
internal static unsafe class D3D11
{
    /// <summary>D3D11_USAGE.</summary>
    public enum Usage : uint { Default = 0, Immutable = 1, Dynamic = 2, Staging = 3 }
    /// <summary>D3D11_BIND_FLAG.</summary>
    [Flags] public enum Bind : uint { None = 0, ConstantBuffer = 4, ShaderResource = 8, RenderTarget = 0x20, VideoEncoder = 0x400 }
    /// <summary>D3D11_CPU_ACCESS_FLAG.</summary>
    [Flags] public enum Cpu : uint { None = 0, Write = 0x10000, Read = 0x20000 }

    /// <summary>D3D11_TEXTURE2D_DESC. The constructor makes one plain picture (one level, one layer, no multisampling).</summary>
    [StructLayout(LayoutKind.Sequential)]
    public struct TextureDescription(int width, int height, Dxgi.Format format, Bind bind, Usage usage = Usage.Default, Cpu cpu = Cpu.None)
    {
        public uint Width = (uint)width, Height = (uint)height, MipLevels = 1, ArraySize = 1;
        public Dxgi.Format Format = format;
        public uint SampleCount = 1, SampleQuality = 0;
        public Usage Usage = usage;
        public Bind Bind = bind;
        public Cpu Cpu = cpu;
        public uint Misc = 0;
    }

    /// <summary>D3D11CreateDevice with feature level 11.0. <paramref name="card"/> null: Windows' own software renderer (WARP).</summary>
    /// <param name="video">Also for the card's video part (D3D11_CREATE_DEVICE_VIDEO_SUPPORT).</param>
    public static (Device Device, Context Context) CreateDevice(Dxgi.Adapter? card, bool video)
    {
        using var on = ComObject.Hold(card);
        var level = 0xB000;
        nint device = 0, context = 0;
        ComBase.Check(D3D11CreateDevice(on.This, card == null ? 5 : 0 /* D3D_DRIVER_TYPE_WARP, _UNKNOWN */, 0, 0x20 /* BGRA */ | (video ? 0x800u : 0), &level, 1, 7, &device, null, &context), "D3D11CreateDevice");
        return (ComObject.Own<Device>(device), ComObject.Own<Context>(context));
    }

    /// <summary>ID3D11Device. Its Create methods may be called from any thread.</summary>
    public sealed class Device : ComObject, IComType
    {
        public static Guid Iid { get; } = new("db6f6ddb-ac77-4e88-8253-819df9bbf140");

        /// <summary>CreateBuffer: a constant buffer. D3D wants a multiple of 16 bytes.</summary>
        public ConstantBuffer CreateConstantBuffer(int bytes)
        {
            if (bytes <= 0 || bytes % 16 != 0) throw new ArgumentOutOfRangeException(nameof(bytes), bytes, "A constant buffer has a multiple of 16 bytes.");
            using var me = Hold(this);
            var d = stackalloc uint[6] { (uint)bytes, (uint)Usage.Default, (uint)Bind.ConstantBuffer, 0, 0, 0 }; // D3D11_BUFFER_DESC
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, uint*, void*, nint*, int>)me[3])(me.This, d, null, &pointer), "ID3D11Device::CreateBuffer");
            var buffer = Own<ConstantBuffer>(pointer);
            buffer.Bytes = bytes;
            return buffer;
        }

        /// <summary>CreateTexture2D, without content or with the first content: <paramref name="pitch"/> bytes per row.</summary>
        public Texture2D CreateTexture(in TextureDescription description, ReadOnlySpan<byte> content = default, int pitch = 0)
        {
            if (!content.IsEmpty && (pitch < RowBytes(description.Format, description.Width) || content.Length < (long)pitch * Rows(description.Format, description.Height)))
                throw new ArgumentException("Too few bytes for a texture of this size.", nameof(content));
            using var me = Hold(this);
            nint pointer = 0;
            fixed (TextureDescription* d = &description) fixed (byte* bytes = content)
            {
                var first = new SubresourceData { Memory = (nint)bytes, Pitch = (uint)pitch };
                ComBase.Check(((delegate* unmanaged<nint, TextureDescription*, SubresourceData*, nint*, int>)me[5])(me.This, d, bytes == null ? null : &first, &pointer), "ID3D11Device::CreateTexture2D");
            }
            return Own<Texture2D>(pointer);
        }

        /// <summary>CreateShaderResourceView of the whole texture in its own format.</summary>
        public ShaderResourceView CreateShaderResourceView(Texture2D texture)
        {
            using var me = Hold(this);
            using var on = Hold(texture);
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, nint, void*, nint*, int>)me[7])(me.This, on.This, null, &pointer), "ID3D11Device::CreateShaderResourceView");
            return Own<ShaderResourceView>(pointer);
        }

        /// <summary>CreateRenderTargetView. For NV12 the format chooses the plane: <see cref="Dxgi.Format.R8"/> brightness,
        /// <see cref="Dxgi.Format.Rg8"/> colour (half as wide and high).</summary>
        public RenderTargetView CreateRenderTargetView(Texture2D texture, Dxgi.Format format)
        {
            using var me = Hold(this);
            using var on = Hold(texture);
            var d = stackalloc uint[5] { (uint)format, 4 /* D3D11_RTV_DIMENSION_TEXTURE2D */, 0, 0, 0 }; // D3D11_RENDER_TARGET_VIEW_DESC
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, nint, uint*, nint*, int>)me[9])(me.This, on.This, d, &pointer), "ID3D11Device::CreateRenderTargetView");
            return Own<RenderTargetView>(pointer);
        }

        /// <summary>CreateVertexShader from compiled code (<see cref="D3DCompiler.Compile"/>, "vs_5_0").</summary>
        public VertexShader CreateVertexShader(ReadOnlySpan<byte> code) => CreateShader<VertexShader>(12, code, "ID3D11Device::CreateVertexShader");
        /// <summary>CreatePixelShader from compiled code ("ps_5_0").</summary>
        public PixelShader CreatePixelShader(ReadOnlySpan<byte> code) => CreateShader<PixelShader>(15, code, "ID3D11Device::CreatePixelShader");
        private T CreateShader<T>(int method, ReadOnlySpan<byte> code, string name) where T : ComObject, new()
        {
            using var me = Hold(this);
            nint pointer = 0;
            fixed (byte* bytes = code) ComBase.Check(((delegate* unmanaged<nint, byte*, nuint, nint, nint*, int>)me[method])(me.This, bytes, (nuint)code.Length, 0, &pointer), name);
            return Own<T>(pointer);
        }

        /// <summary>CreateSamplerState: smooth scaling, the edge pixel goes on outside.</summary>
        public SamplerState CreateLinearSampler()
        {
            using var me = Hold(this);
            var d = stackalloc uint[13]; // D3D11_SAMPLER_DESC
            new Span<uint>(d, 13).Clear();
            d[0] = 0x15; // D3D11_FILTER_MIN_MAG_MIP_LINEAR
            d[1] = d[2] = d[3] = 3; // D3D11_TEXTURE_ADDRESS_CLAMP
            d[5] = 1; d[6] = 1; // MaxAnisotropy, D3D11_COMPARISON_NEVER
            ((float*)d)[12] = float.MaxValue; // MaxLOD
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, uint*, nint*, int>)me[23])(me.This, d, &pointer), "ID3D11Device::CreateSamplerState");
            return Own<SamplerState>(pointer);
        }

        /// <summary>GetDeviceRemovedReason: 0 while the device works, else why the driver took it away.</summary>
        public int RemovedReason() { using var me = Hold(this); return ((delegate* unmanaged<nint, int>)me[39])(me.This); }
    }

    /// <summary>ID3D11DeviceContext, the immediate one. Several threads may use it only after
    /// <see cref="D3D114.Multithread.Protect"/>, and a sequence of calls that belongs together still needs a lock of its own.</summary>
    public sealed class Context : ComObject, IComType
    {
        public static Guid Iid { get; } = new("c0bfa96c-e089-44fb-8eaf-26f8796190da");

        /// <summary>VSSetShader.</summary>
        public void SetVertexShader(VertexShader? shader) => SetShader(11, shader);
        /// <summary>PSSetShader.</summary>
        public void SetPixelShader(PixelShader? shader) => SetShader(9, shader);
        private void SetShader(int method, ComObject? shader)
        {
            using var me = Hold(this);
            using var with = Hold(shader);
            ((delegate* unmanaged<nint, nint, nint, uint, void>)me[method])(me.This, with.This, 0, 0);
        }
        /// <summary>PSSetShaderResources, slot 0. Null before the texture is drawn into.</summary>
        public void SetPixelTexture(ShaderResourceView? view) => SetFirst(8, view);
        /// <summary>PSSetConstantBuffers, slot 0.</summary>
        public void SetPixelConstants(ConstantBuffer? buffer) => SetFirst(16, buffer);
        /// <summary>PSSetSamplers, slot 0.</summary>
        public void SetPixelSampler(SamplerState? sampler) => SetFirst(10, sampler);
        private void SetFirst(int method, ComObject? item)
        {
            using var me = Hold(this);
            using var with = Hold(item);
            var pointer = with.This;
            ((delegate* unmanaged<nint, uint, uint, nint*, void>)me[method])(me.This, 0, 1, &pointer);
        }
        /// <summary>IASetPrimitiveTopology: a list of triangles.</summary>
        public void SetTriangles() { using var me = Hold(this); ((delegate* unmanaged<nint, int, void>)me[24])(me.This, 4); }
        /// <summary>OMSetRenderTargets, one or none.</summary>
        public void SetTarget(RenderTargetView? view)
        {
            using var me = Hold(this);
            using var with = Hold(view);
            var pointer = with.This;
            ((delegate* unmanaged<nint, uint, nint*, nint, void>)me[33])(me.This, 1, &pointer, 0);
        }
        /// <summary>RSSetViewports: the whole target.</summary>
        public void SetViewport(int width, int height)
        {
            using var me = Hold(this);
            var area = stackalloc float[6] { 0, 0, width, height, 0, 1 }; // D3D11_VIEWPORT
            ((delegate* unmanaged<nint, uint, float*, void>)me[44])(me.This, 1, area);
        }
        /// <summary>Draw.</summary>
        public void Draw(int vertices) { using var me = Hold(this); ((delegate* unmanaged<nint, uint, uint, void>)me[13])(me.This, (uint)vertices, 0); }

        /// <summary>UpdateSubresource of a whole constant buffer.</summary>
        public void Update<T>(ConstantBuffer buffer, in T values) where T : unmanaged
        {
            // The card reads as many bytes as the buffer has.
            if (sizeof(T) != buffer.Bytes) throw new ArgumentException($"The buffer has {buffer.Bytes} bytes, the values have {sizeof(T)}.", nameof(values));
            using var me = Hold(this);
            using var on = Hold(buffer);
            fixed (T* from = &values) ((delegate* unmanaged<nint, nint, uint, void*, void*, uint, uint, void>)me[48])(me.This, on.This, 0, null, from, 0, 0);
        }
        /// <summary>CopyResource: both textures have the same size and format. A mistake is ignored by Windows, so it is checked here.</summary>
        public void Copy(Texture2D to, Texture2D from)
        {
            TextureDescription a = to.Describe(), b = from.Describe();
            if ((a.Width, a.Height, a.Format, a.MipLevels, a.ArraySize) != (b.Width, b.Height, b.Format, b.MipLevels, b.ArraySize)) throw new ArgumentException("Only equal textures can be copied.", nameof(from));
            using var me = Hold(this);
            using var into = Hold(to);
            using var of = Hold(from);
            ((delegate* unmanaged<nint, nint, nint, void>)me[47])(me.This, into.This, of.This);
        }
        /// <summary>CopySubresourceRegion: a part of a texture to the upper left corner of another one.</summary>
        public void CopyPart(Texture2D to, Texture2D from, int x, int y, int width, int height)
        {
            TextureDescription a = to.Describe(), b = from.Describe();
            if (a.Format != b.Format || x < 0 || y < 0 || width <= 0 || height <= 0 || (long)x + width > b.Width || (long)y + height > b.Height || width > a.Width || height > a.Height)
                throw new ArgumentException("The part does not lie in both textures.", nameof(from));
            using var me = Hold(this);
            using var into = Hold(to);
            using var of = Hold(from);
            var box = stackalloc uint[6] { (uint)x, (uint)y, 0, (uint)(x + width), (uint)(y + height), 1 }; // D3D11_BOX
            ((delegate* unmanaged<nint, nint, uint, uint, uint, uint, nint, uint, uint*, void>)me[46])(me.This, into.This, 0, 0, 0, 0, of.This, 0, box);
        }
        /// <summary>Map and Unmap: a staging texture as bytes, rows without gaps. Waits until the card is done.</summary>
        public byte[] Read(Texture2D staging)
        {
            var d = staging.Describe();
            if (d.Usage != Usage.Staging || !d.Cpu.HasFlag(Cpu.Read)) throw new ArgumentException("Only a staging texture can be read.", nameof(staging));
            int row = RowBytes(d.Format, d.Width), rows = Rows(d.Format, d.Height);
            var bytes = new byte[(long)row * rows];
            using var me = Hold(this);
            using var on = Hold(staging);
            SubresourceData mapped = default;
            ComBase.Check(((delegate* unmanaged<nint, nint, uint, int, uint, SubresourceData*, int>)me[14])(me.This, on.This, 0, 1 /* D3D11_MAP_READ */, 0, &mapped), "ID3D11DeviceContext::Map");
            try
            {
                for (var y = 0; y < rows; y++) new ReadOnlySpan<byte>((byte*)mapped.Memory + (long)y * mapped.Pitch, row).CopyTo(bytes.AsSpan(y * row, row));
            }
            finally { ((delegate* unmanaged<nint, nint, uint, void>)me[15])(me.This, on.This, 0); }
            return bytes;
        }
        /// <summary>ClearState: lets go of everything that was set.</summary>
        public void Clear() { using var me = Hold(this); ((delegate* unmanaged<nint, void>)me[110])(me.This); }
        /// <summary>Flush: hands the work to the card now; released textures are really freed only then.</summary>
        public void Flush() { using var me = Hold(this); ((delegate* unmanaged<nint, void>)me[111])(me.This); }
    }

    /// <summary>ID3D11Texture2D.</summary>
    public sealed class Texture2D : ComObject, IComType
    {
        public static Guid Iid { get; } = new("6f15aaf2-d208-4e89-9ab4-489535d34f9c");
        /// <summary>GetDesc.</summary>
        public TextureDescription Describe()
        {
            using var me = Hold(this);
            TextureDescription d;
            ((delegate* unmanaged<nint, TextureDescription*, void>)me[10])(me.This, &d);
            return d;
        }
        /// <summary>How many references exist, for "does the encoder still hold this one?": compare with the count right after
        /// the texture was made.</summary>
        public int References() { using var me = Hold(this); Marshal.AddRef(me.This); return Marshal.Release(me.This); }
    }
    public sealed class ConstantBuffer : ComObject { public int Bytes { get; internal set; } }
    public sealed class ShaderResourceView : ComObject;
    public sealed class RenderTargetView : ComObject;
    public sealed class VertexShader : ComObject;
    public sealed class PixelShader : ComObject;
    public sealed class SamplerState : ComObject;

    private static int RowBytes(Dxgi.Format format, uint width) => checked((int)width * format switch
    {
        Dxgi.Format.R8 or Dxgi.Format.Nv12 => 1, Dxgi.Format.Rg8 => 2, Dxgi.Format.Bgra8 or Dxgi.Format.Rgba8 or Dxgi.Format.R32Float => 4, Dxgi.Format.Rgba16Float => 8,
        _ => throw new ArgumentOutOfRangeException(nameof(format), format, "The size of this format is not known here."),
    });
    /// <summary>NV12 has the colours below the brightness, half as many rows.</summary>
    private static int Rows(Dxgi.Format format, uint height) => checked((int)height + (format == Dxgi.Format.Nv12 ? (int)height / 2 : 0));

    /// <summary>D3D11_SUBRESOURCE_DATA and D3D11_MAPPED_SUBRESOURCE, which look the same.</summary>
    [StructLayout(LayoutKind.Sequential)] private struct SubresourceData { public nint Memory; public uint Pitch, DepthPitch; }

    [DllImport("d3d11.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern int D3D11CreateDevice(nint adapter, int type, nint software, uint flags, int* levels, uint levelCount, uint sdk, nint* device, int* level, nint* context);
}

/// <summary>d3d11_4.h.</summary>
internal static unsafe class D3D114
{
    /// <summary>ID3D11Multithread, asked from a <see cref="D3D11.Device"/> or its context.</summary>
    public sealed class Multithread : ComObject, IComType
    {
        public static Guid Iid { get; } = new("9b7e4e00-342c-4106-a19f-4f2704f689f0");
        /// <summary>SetMultithreadProtected(TRUE). Needed as soon as capture, encoder and pacer share a device.</summary>
        public void Protect() { using var me = Hold(this); _ = ((delegate* unmanaged<nint, int, int>)me[5])(me.This, 1); }
        /// <summary>GetMultithreadProtected.</summary>
        public bool Protected { get { using var me = Hold(this); return ((delegate* unmanaged<nint, int>)me[6])(me.This) != 0; } }
    }
}

/// <summary>d3dcompiler.h.</summary>
internal static unsafe class D3DCompiler
{
    /// <summary>D3DCompile with the compiler of Windows (System32), so no binary file lies in the repository.</summary>
    /// <param name="target">"vs_5_0" or "ps_5_0".</param>
    public static byte[] Compile(string source, string entry, string target)
    {
        var text = System.Text.Encoding.ASCII.GetBytes(source);
        nint code = 0, messages = 0;
        int result;
        fixed (byte* p = text) result = D3DCompile(p, (nuint)text.Length, null, 0, 0, entry, target, 1 << 15 /* D3DCOMPILE_OPTIMIZATION_LEVEL3 */, 0, &code, &messages);
        using var said = messages == 0 ? null : ComObject.Own<Blob>(messages);
        if (result < 0) throw new InvalidOperationException($"Shader {entry}: {(said == null ? $"0x{result:X8}" : System.Text.Encoding.ASCII.GetString(said.ToArray()).TrimEnd('\0', '\n'))}");
        using var blob = ComObject.Own<Blob>(code);
        return blob.ToArray();
    }

    /// <summary>d3dcommon.h, ID3D10Blob.</summary>
    private sealed class Blob : ComObject
    {
        /// <summary>GetBufferPointer, GetBufferSize.</summary>
        public byte[] ToArray()
        {
            using var me = Hold(this);
            var bytes = ((delegate* unmanaged<nint, void*>)me[3])(me.This);
            return new ReadOnlySpan<byte>(bytes, checked((int)((delegate* unmanaged<nint, nuint>)me[4])(me.This))).ToArray();
        }
    }

    [DllImport("d3dcompiler_47.dll", ExactSpelling = true, BestFitMapping = false, ThrowOnUnmappableChar = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern int D3DCompile(byte* source, nuint length, [MarshalAs(UnmanagedType.LPStr)] string? name, nint defines, nint include,
        [MarshalAs(UnmanagedType.LPStr)] string entry, [MarshalAs(UnmanagedType.LPStr)] string target, uint flags, uint effectFlags, nint* code, nint* messages);
}
