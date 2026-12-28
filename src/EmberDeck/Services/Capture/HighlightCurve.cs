using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture;

/// <summary>What becomes of lights that are brighter than white when an HDR picture turns into a normal one. Up to the knee
/// nothing changes; above it the steps get smaller and smaller until the brightest value is white. Goes by the brightest channel:
/// all three get the same factor, so a colour stays that colour. <see cref="FrameConverter"/> has the same formula as a shader.</summary>
/// <param name="most">The brightest value that is told apart, 1 = normal white. Kept between 2 and 12.</param>
internal sealed class HighlightCurve(double most)
{
    /// <summary>From here on, 1 = white. The one number to change if clips from an HDR screen look wrong.</summary>
    public const double Knee = .75;
    private const double Rest = 1 - Knee;

    public double Most { get; } = most > 2 ? Math.Min(most, 12) : 2; // also for "not a number"
    private double Top => (Most - Knee) / Rest;

    /// <param name="nits">The brightest value of the screen; 0 when it does not say.</param>
    /// <param name="white">Normal white, 1 = 80 nits.</param>
    public static HighlightCurve ForScreen(double nits, double white) => new(nits / (white * 80));

    /// <summary>0 to 1 for any brightness.</summary>
    public double At(double x)
    {
        if (!(x > Knee)) return Math.Max(x, 0);
        var t = (Math.Min(x, Most) - Knee) / Rest;
        return Knee + Rest * t * (1 + t / (Top * Top)) / (1 + t);
    }

    /// <summary>Linear light as the byte of a normal picture. Cut at black and white.</summary>
    public static byte Srgb(double linear)
    {
        var c = Math.Clamp(linear, 0, 1);
        return (byte)Math.Round((c <= .0031308 ? c * 12.92 : 1.055 * Math.Pow(c, 1 / 2.4) - .055) * 255);
    }
}

/// <summary>A picture of an HDR screen as a normal one. Pure, by tables: every possible value of a channel is worked out once.</summary>
internal static class HdrPicture
{
    /// <summary>Brighter than this counts as a light; a little above 1, because white is never met exactly.</summary>
    private const double Light = 1.02;

    /// <summary>Red, green, blue, unused as half floats in scRGB (1 = 80 nits). If less than a thousandth of the picture is
    /// brighter than white, that is cut off and text and white stay exact; otherwise the curve up to the picture's brightest value.</summary>
    /// <param name="white">Normal white of the screen, 1 = 80 nits.</param>
    public static CapturedPicture ToSrgb(byte[] halves, int width, int height, double white)
    {
        if (!double.IsFinite(white) || white <= 0) throw new ArgumentOutOfRangeException(nameof(white), white, "White has a brightness.");
        if (width <= 0 || height <= 0 || halves.LongLength != (long)width * height * 8) throw new ArgumentException("The pixels do not match the size.", nameof(halves));

        // Brightness by the 16 bits of a half float: never below black, no "not a number", endless is the largest there is.
        var linear = new float[65536];
        for (var i = 0; i < linear.Length; i++)
        {
            var value = (float)BitConverter.UInt16BitsToHalf((ushort)i);
            linear[i] = value > 0 ? (float)(Math.Min(value, 65504) / white) : 0;
        }
        var row = width * 4;
        long lights = 0; var brightest = 0f;
        var gate = new object();
        Parallel.For(0, height, () => (Lights: 0L, Most: 0f), (y, _, so) =>
        {
            var from = MemoryMarshal.Cast<byte, ushort>(halves.AsSpan(y * row * 2, row * 2));
            for (var x = 0; x < from.Length; x += 4)
            {
                var most = Math.Max(linear[from[x]], Math.Max(linear[from[x + 1]], linear[from[x + 2]]));
                if (most > Light) { so.Lights++; if (most > so.Most) so.Most = most; }
            }
            return so;
        }, so => { lock (gate) { lights += so.Lights; brightest = Math.Max(brightest, so.Most); } });

        var pixels = new byte[(long)row * height];
        if (lights * 1000 < (long)width * height)
        {
            var bytes = Array.ConvertAll(linear, value => HighlightCurve.Srgb(value));
            Parallel.For(0, height, y =>
            {
                var from = MemoryMarshal.Cast<byte, ushort>(halves.AsSpan(y * row * 2, row * 2));
                var to = pixels.AsSpan(y * row, row);
                for (var x = 0; x < to.Length; x += 4) { to[x] = bytes[from[x + 2]]; to[x + 1] = bytes[from[x + 1]]; to[x + 2] = bytes[from[x]]; to[x + 3] = 255; }
            });
            return new CapturedPicture(width, height, pixels);
        }
        var curve = new HighlightCurve(brightest);
        var factor = Array.ConvertAll(linear, value => value > 0 ? (float)(curve.At(value) / value) : 1f);
        const int fine = 65535;
        var srgb = new byte[fine + 1];
        for (var i = 0; i < srgb.Length; i++) srgb[i] = HighlightCurve.Srgb((double)i / fine);
        Parallel.For(0, height, y =>
        {
            var from = MemoryMarshal.Cast<byte, ushort>(halves.AsSpan(y * row * 2, row * 2));
            var to = pixels.AsSpan(y * row, row);
            for (var x = 0; x < to.Length; x += 4)
            {
                float r = linear[from[x]], g = linear[from[x + 1]], b = linear[from[x + 2]];
                // The bits of the brightest channel lead to the factor.
                var by = factor[r >= g && r >= b ? from[x] : g >= b ? from[x + 1] : from[x + 2]] * fine;
                to[x] = srgb[Math.Min((int)(b * by + .5f), fine)]; to[x + 1] = srgb[Math.Min((int)(g * by + .5f), fine)]; to[x + 2] = srgb[Math.Min((int)(r * by + .5f), fine)]; to[x + 3] = 255;
            }
        });
        return new CapturedPicture(width, height, pixels);
    }
}