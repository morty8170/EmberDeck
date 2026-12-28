using EmberDeck.Services.Capture.Interop;
using Format = EmberDeck.Services.Capture.Interop.Dxgi.Format;

namespace EmberDeck.Services.Capture;

/// <summary>From a captured picture to what the encoder takes, on the graphics card: size, black bars, HDR to normal colours,
/// NV12 in BT.709 limited range. For one thread at a time per device (it takes <see cref="CaptureDevice.Gate"/>).</summary>
internal sealed class FrameConverter : IDisposable
{
    // The curve is HighlightCurve.At; FrameConverterTests compares both.
    private const string Shader = """
        cbuffer K : register(b0) { float2 part; float2 last; float2 bar; float white; float most; };
        Texture2D<float4> src : register(t0); SamplerState smp : register(s0);
        struct V { float4 p : SV_Position; float2 uv : TEXCOORD0; };
        V vs(uint i : SV_VertexID) { V o; float2 t = float2((i << 1) & 2, i & 2); o.p = float4(t * float2(2, -2) + float2(-1, 1), 0, 1); o.uv = t; return o; }
        float3 srgb(float3 c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(abs(c), 1 / 2.4) - 0.055; }
        float curve(float x) {
          if (x <= 0.75) return x;
          float top = (most - 0.75) / 0.25, t = (min(x, most) - 0.75) / 0.25;
          return 0.75 + 0.25 * t * (1 + t / (top * top)) / (1 + t);
        }
        float3 colour(float2 t) {
          float2 uv = (t - bar) / (1 - 2 * bar);
          if (any(uv < 0) || any(uv > 1)) return 0;
          float3 c = src.SampleLevel(smp, min(uv * part, last), 0).rgb;
          if (white > 0) {
            c = max(c / white, 0);
            if (most > 0) { float m = max(c.r, max(c.g, c.b)); if (m > 0.75) c *= curve(m) / m; }
            c = srgb(saturate(c));
          }
          return c;
        }
        float luma(float3 c) { return dot(c, float3(0.2126, 0.7152, 0.0722)); }
        float psY(V i) : SV_Target { return (16 + 219 * luma(colour(i.uv))) / 255; }
        float2 psUV(V i) : SV_Target { float3 c = colour(i.uv); float y = luma(c); return (128 + 224 * float2((c.b - y) / 1.8556, (c.r - y) / 1.5748)) / 255; }
        """;
    private static readonly Lazy<(byte[] Vertex, byte[] Brightness, byte[] Colour)> Code =
        new(() => (D3DCompiler.Compile(Shader, "vs", "vs_5_0"), D3DCompiler.Compile(Shader, "psY", "ps_5_0"), D3DCompiler.Compile(Shader, "psUV", "ps_5_0")));

    private readonly record struct Constants(float PartX, float PartY, float LastX, float LastY, float BarX, float BarY, float White, float Most);

    private readonly CaptureDevice _on;
    private readonly D3D11.VertexShader _vertex;
    private readonly D3D11.PixelShader _brightness, _colour;
    private readonly D3D11.ConstantBuffer _constants;
    private readonly D3D11.SamplerState _sampler;

    public FrameConverter(CaptureDevice on)
    {
        _on = on;
        _vertex = on.Device.CreateVertexShader(Code.Value.Vertex);
        _brightness = on.Device.CreatePixelShader(Code.Value.Brightness);
        _colour = on.Device.CreatePixelShader(Code.Value.Colour);
        _constants = on.Device.CreateConstantBuffer(32);
        _sampler = on.Device.CreateLinearSampler();
    }

    /// <summary>What a picture is drawn into. Whoever made the texture asks <see cref="D3D11.Texture2D.References"/> before it is used
    /// again; the two views of this count as well.</summary>
    internal sealed class Target : IDisposable
    {
        private readonly bool _own;
        public D3D11.Texture2D Texture { get; }
        public int Width { get; }
        public int Height { get; }
        internal readonly D3D11.RenderTargetView Brightness, Colour;
        /// <param name="own">The texture goes with this.</param>
        internal Target(D3D11.Device device, D3D11.Texture2D texture, bool own)
        {
            var size = texture.Describe();
            (Texture, _own, Width, Height) = (texture, own, (int)size.Width, (int)size.Height);
            Brightness = device.CreateRenderTargetView(texture, Format.R8);
            Colour = device.CreateRenderTargetView(texture, Format.Rg8);
        }
        public void Dispose() { Colour.Dispose(); Brightness.Dispose(); if (_own) Texture.Dispose(); }
    }

    /// <param name="encoder">The texture goes to an encoder of this card.</param>
    public Target CreateTarget(int width, int height, bool encoder = false)
    {
        if (width <= 0 || height <= 0 || width % 2 != 0 || height % 2 != 0) throw new ArgumentException($"NV12 has even sizes, not {width} x {height}.");
        return new Target(_on.Device, _on.Device.CreateTexture(new(width, height, Format.Nv12, D3D11.Bind.RenderTarget | (encoder ? D3D11.Bind.VideoEncoder : D3D11.Bind.None))), own: true);
    }

    /// <summary>Around a texture of somebody else: <see cref="VideoEncoder"/> takes only its own (<see cref="VideoEncoder.FreeTexture"/>).
    /// Made once for each of them and kept as long as the encoder; the texture stays when this goes.</summary>
    public Target Around(D3D11.Texture2D texture) => new(_on.Device, texture, own: false);

    /// <summary>The upper left <paramref name="width"/> x <paramref name="height"/> of the texture, whole and in its own shape.</summary>
    /// <param name="white">Half floats of an HDR screen: how bright its white is, 1 = 80 nits. 0: a normal picture.</param>
    /// <param name="curve">Null: what is brighter than white is cut off.</param>
    public void Convert(D3D11.Texture2D source, int width, int height, Target into, double white = 0, HighlightCurve? curve = null)
    {
        var size = source.Describe();
        if (width <= 0 || height <= 0 || width > size.Width || height > size.Height) throw new ArgumentException("The picture does not lie in the texture.", nameof(source));
        // How much of the target the picture fills. Up to two pixels are only the rounding to even sizes: no hairline for that.
        double fit = Math.Min((double)into.Width / width, (double)into.Height / height), restX = into.Width - width * fit, restY = into.Height - height * fit;
        var values = new Constants((float)width / size.Width, (float)height / size.Height, (width - .5f) / size.Width, (height - .5f) / size.Height,
            restX > 2.001 ? (float)(restX / 2 / into.Width) : 0, restY > 2.001 ? (float)(restY / 2 / into.Height) : 0, (float)white, (float)(curve?.Most ?? 0));
        using var view = _on.Device.CreateShaderResourceView(source);
        lock (_on.Gate)
        {
            var context = _on.Context;
            context.Update(_constants, values);
            context.SetTriangles(); context.SetVertexShader(_vertex); context.SetPixelTexture(view); context.SetPixelConstants(_constants); context.SetPixelSampler(_sampler);
            context.SetPixelShader(_brightness); context.SetTarget(into.Brightness); context.SetViewport(into.Width, into.Height); context.Draw(3);
            context.SetPixelShader(_colour); context.SetTarget(into.Colour); context.SetViewport(into.Width / 2, into.Height / 2); context.Draw(3);
            context.SetTarget(null); context.SetPixelTexture(null); // the encoder and the capture want them back
        }
    }

    public void Dispose() { _sampler.Dispose(); _constants.Dispose(); _colour.Dispose(); _brightness.Dispose(); _vertex.Dispose(); }
}