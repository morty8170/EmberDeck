using System.Runtime.InteropServices;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Tests;

/// <summary>From pictures and sound through encoder, ring and writer into a file, and back out decoded completely. Everything
/// runs on Windows' software parts.</summary>
public sealed class Mp4WriterTests : IDisposable
{
    private const int Fps = 30;
    private static readonly EncodedSize Size = new(320, 180, Fps, 1_500_000);
    private const long Second = TimeSpan.TicksPerSecond, Start = 7_000_000_123;
    private readonly string _folder = Directory.CreateTempSubdirectory("emberdeck-clip-").FullName;
    private readonly IDisposable? _media = MfApi.TryStart();
    public void Dispose() { _media?.Dispose(); Directory.Delete(_folder, true); }
    private string Part(string name = "clip") => Path.Combine(_folder, name + ".part.mp4");
    private static long Tick(int i) => Start + i * Second / Fps;
    private static byte Grey(int i) => (byte)(40 + i % 50 * 3);

    private sealed record Kept(ReplayRing Pictures, MfObjects.MediaType PictureType, ReplayRing Sound, MfObjects.MediaType SoundType, IDisposable Rest) : IDisposable
    { public void Dispose() { Pictures.Dispose(); Sound.Dispose(); Rest.Dispose(); } }
    private sealed class Several(params IDisposable[] all) : IDisposable { public void Dispose() { foreach (var one in all) one.Dispose(); } }

    /// <summary>Grey pictures, one step brighter each time, and a tone that begins exactly with second 1 of the sound.</summary>
    /// <param name="busy">Pictures full of noise: a file as large as that of a game.</param>
    private static Kept Record(int pictures, long soundStart, double soundSeconds, int keep = 60, bool busy = false)
    {
        var (device, context) = D3D11.CreateDevice(null, video: false);
        var ring = new ReplayRing(keep, pictures: true);
        Exception? failure = null;
        var encoder = new VideoEncoder(new ScriptedEncoder(Fps).AsTransform(), null, device, Size, ring.Add, ex => failure = ex);
        for (var i = 0; i < pictures; i++)
        {
            var nv12 = new byte[Size.Width * Size.Height * 3 / 2];
            nv12.AsSpan(0, Size.Width * Size.Height).Fill(Grey(i)); nv12.AsSpan(Size.Width * Size.Height).Fill(128);
            if (busy) new Random(i).NextBytes(nv12.AsSpan(0, Size.Width * Size.Height));
            using var source = device.CreateTexture(new(Size.Width, Size.Height, Dxgi.Format.Nv12, D3D11.Bind.ShaderResource), nv12, Size.Width);
            D3D11.Texture2D? free = null;
            Assert.True(SpinWait.SpinUntil(() => (free = encoder.FreeTexture()) != null, 5000));
            context.Copy(free!, source);
            Assert.True(encoder.TrySend(free!, Tick(i), 5000), failure?.ToString());
        }
        Assert.True(encoder.Stop());
        Assert.Null(failure);

        var heard = new ReplayRing(keep, pictures: false);
        var aac = new AacEncoder(soundStart, heard.Add);
        var pcm = new short[(int)(soundSeconds * 48000) * 2];
        for (var i = 48000; i < pcm.Length / 2; i++) pcm[i * 2] = pcm[i * 2 + 1] = (short)(8000 * Math.Sin(2 * Math.PI * 1000 * i / 48000));
        aac.Write(MemoryMarshal.AsBytes(pcm.AsSpan()));
        return new(ring, encoder.Type!, heard, aac.Type, new Several(encoder, aac, context, device));
    }
    private static ClipReader.Clip Decode(string file) => ClipReader.Read(file, (nv12, stride) => [nv12[stride * 20 + 50]]);
    private static int Onset(ClipReader.Clip clip) => Array.FindIndex(clip.Sound, v => Math.Abs((int)v) > 800);

    [MediaFoundationFact]
    public void A_cut_is_written_and_decoded_completely_with_the_sound_in_its_place()
    {
        using var kept = Record(135, Start, 4.5);
        using var pictures = kept.Pictures.Take(Tick(40), Tick(120)); // starts at the key frame 30
        using var sound = kept.Sound.Take(pictures.Items[0].Time, Tick(120));
        Mp4Writer.Write(Part(), kept.PictureType, pictures.Items, Fps, kept.SoundType, sound.Items, default);
        var clip = Decode(Part());
        Assert.Equal((320, 180, 91, true), (clip.Width, clip.Height, clip.Pictures.Count, clip.HasSound));
        for (var i = 0; i < 91; i++)
        {
            Assert.InRange(clip.Pictures[i].Time, i * Second / Fps - 3000, i * Second / Fps + 3000);
            Assert.InRange(clip.Pictures[i].Seen[0], Grey(i + 30) - 3, Grey(i + 30) + 3);
        }
        // The first piece of sound lies at or after the first picture and keeps its distance.
        Assert.InRange(clip.SoundAt, 0, Second * 1024 / 48000 + 3000);
        Assert.InRange(clip.Sound.Length / 48000.0 + clip.SoundAt / (double)Second, 2.95, 3.06);
        // The tone runs from the start of this cut on: it began when the first picture was taken.
        Assert.InRange(Onset(clip), 0, 1100);
    }

    [MediaFoundationFact]
    public void Sound_begins_in_the_file_when_it_began_in_reality()
    {
        // The sound starts 0.41 s before the pictures, so the tone begins 0.59 s after the first one.
        using var kept = Record(60, Start - Second * 41 / 100, 2.4);
        using var pictures = kept.Pictures.Take(0, long.MaxValue);
        using var sound = kept.Sound.Take(pictures.Items[0].Time, long.MaxValue);
        Mp4Writer.Write(Part(), kept.PictureType, pictures.Items, Fps, kept.SoundType, sound.Items, default);
        var clip = Decode(Part());
        Assert.InRange(clip.SoundAt / (double)Second + Onset(clip) / 48000.0, 0.59 - 0.004, 0.59 + 0.004);
        // What was heard before the first picture is not in the file.
        Assert.InRange(clip.Sound.Length / 48000.0, 1.8, 2.4 - 0.41);
        // And when there is nothing else, there is no empty sound track either.
        Mp4Writer.Write(Part("early"), kept.PictureType, pictures.Items, Fps, kept.SoundType, [.. sound.Items.Where(s => s.Time < pictures.Items[0].Time)], default);
        Assert.Equal((60, false), (Decode(Part("early")).Pictures.Count, Decode(Part("early")).HasSound));
    }

    /// <summary>The way of a captured picture as a recorder goes it: the converter draws into the encoder's own textures.</summary>
    [MediaFoundationFact]
    public void A_captured_picture_keeps_its_colours_through_converter_encoder_and_file()
    {
        (byte R, byte G, byte B)[] colours = [(255, 255, 255), (200, 30, 30), (30, 160, 60), (40, 60, 200)];
        using var on = CaptureDevice.Software();
        using var converter = new FrameConverter(on);
        using var ring = new ReplayRing(60, pictures: true);
        Exception? failure = null;
        using var encoder = new VideoEncoder(new ScriptedEncoder(Fps).AsTransform(), null, on.Device, Size, ring.Add, ex => failure = ex);
        var targets = new Dictionary<D3D11.Texture2D, FrameConverter.Target>();
        const int pictures = 40;
        var renewed = false;
        for (var i = 0; i < pictures; i++)
        {
            // Twice as large as the clip, one colour beside the other, one place further every ten pictures.
            var pixels = new byte[640 * 360 * 4];
            for (var at = 0; at < pixels.Length; at += 4) { var (r, g, b) = colours[(at / 4 % 640 / 160 + i / 10) % 4]; (pixels[at], pixels[at + 1], pixels[at + 2], pixels[at + 3]) = (b, g, r, 255); }
            using var captured = on.Device.CreateTexture(new(640, 360, Dxgi.Format.Bgra8, D3D11.Bind.ShaderResource), pixels, 640 * 4);
            D3D11.Texture2D? free = null;
            Assert.True(SpinWait.SpinUntil(() => (free = encoder.FreeTexture()) != null, 5000), $"{i}: every texture is taken");
            // The encoder's texture stays when what was around it goes.
            if (i >= 20 && !renewed && targets.Remove(free!, out var old)) { old.Dispose(); renewed = true; }
            if (!targets.TryGetValue(free!, out var target)) targets[free!] = target = converter.Around(free!);
            converter.Convert(captured, 640, 360, target);
            Assert.True(encoder.TrySend(free!, Tick(i), 5000), failure?.ToString());
        }
        Assert.True(renewed);
        Assert.InRange(targets.Count, 2, VideoEncoder.Textures); // they go round although their views are kept
        Assert.True(encoder.Stop());
        foreach (var target in targets.Values) target.Dispose();
        Assert.Null(failure);

        using var cut = ring.Take(0, long.MaxValue);
        Mp4Writer.Write(Part(), encoder.Type!, cut.Items, Fps, null, [], default);
        // The middle of each colour: brightness, blue, red.
        var clip = ClipReader.Read(Part(), (nv12, stride) =>
        {
            var rows = nv12.Length / stride * 2 / 3;
            return [.. Enumerable.Range(0, 4).SelectMany(c => new[] { nv12[90 * stride + c * 80 + 40], nv12[(rows + 45) * stride + c * 80 + 40], nv12[(rows + 45) * stride + c * 80 + 41] })];
        });
        Assert.Equal((320, 180, pictures), (clip.Width, clip.Height, clip.Pictures.Count));
        for (var i = 0; i < pictures; i++)
            for (var c = 0; c < 4; c++)
            {
                var (r, g, b) = colours[(c + i / 10) % 4];
                double luma = .2126 * r + .7152 * g + .0722 * b;
                double[] expected = [16 + 219 * luma / 255, 128 + 224 * (b - luma) / 1.8556 / 255, 128 + 224 * (r - luma) / 1.5748 / 255];
                for (var part = 0; part < 3; part++) Assert.True(Math.Abs(expected[part] - clip.Pictures[i].Seen[c * 3 + part]) <= 6, $"picture {i}, colour {c}, part {part}: {expected[part]:0} became {clip.Pictures[i].Seen[c * 3 + part]}");
            }
    }

    /// <summary>Windows' writer waits for sound that belongs to a picture. When there is none it has to be told, or it waits for ever.</summary>
    [MediaFoundationFact]
    public void Missing_sound_never_stops_the_writer()
    {
        using var kept = Record(900, Start, 31, busy: true);
        using var pictures = kept.Pictures.Take(0, long.MaxValue);
        using var sound = kept.Sound.Take(0, long.MaxValue);
        // Which second of sound is there: it ends 3 s early, 20 s early, right after the start, has a hole, begins late.
        foreach (var (name, there, seconds) in new (string, Func<double, bool>, double)[] { ("3 s", t => t < 27, 27), ("20 s", t => t < 10, 10), ("start", t => t < .3, .3), ("hole", t => t is < 5 or > 25, 10), ("late", t => t > 12, 18) })
        {
            RingItem[] some = [.. sound.Items.Where(s => there((s.Time - Start) / (double)Second))];
            Exception? failure = null;
            var writer = new Thread(() => { try { Mp4Writer.Write(Part(name), kept.PictureType, pictures.Items, Fps, kept.SoundType, some, default); } catch (Exception ex) { failure = ex; } }) { IsBackground = true };
            writer.Start();
            // Waiting for ever is what is meant, not slow: beside a game and the other tests a clip takes many seconds.
            Assert.True(writer.Join(60_000), $"{name}: the writer hangs");
            Assert.Null(failure);
            var clip = Decode(Part(name));
            Assert.Equal(900, clip.Pictures.Count);
            Assert.InRange(clip.Pictures[^1].Time, 899 * Second / Fps - 3000, 899 * Second / Fps + 3000);
            Assert.InRange(clip.Sound.Length / 48000.0, seconds - .1, seconds + .1);
            // What is there stays in its place.
            Assert.InRange(clip.SoundAt, some[0].Time - Start - 3000, some[0].Time - Start + 3000);
        }
    }

    [MediaFoundationFact]
    public void It_can_be_written_again_and_without_sound()
    {
        using var kept = Record(40, Start, 1.5);
        using var pictures = kept.Pictures.Take(0, long.MaxValue);
        Mp4Writer.Write(Part("a"), kept.PictureType, pictures.Items, Fps, null, [], default);
        Mp4Writer.Write(Part("b"), kept.PictureType, pictures.Items, Fps, null, [], default);
        foreach (var name in new[] { "a", "b" })
        {
            var clip = Decode(Part(name));
            Assert.Equal((40, false), (clip.Pictures.Count, clip.HasSound));
        }
        // Sound was wanted, but there is none for these pictures: the clip works all the same.
        using var late = kept.Sound.Take(Tick(0), Tick(0));
        Mp4Writer.Write(Part("c"), kept.PictureType, pictures.Items, Fps, kept.SoundType, [], default);
        Assert.Equal((40, false), (Decode(Part("c")).Pictures.Count, Decode(Part("c")).HasSound));
    }

    [MediaFoundationFact]
    public void A_file_that_exists_and_is_empty_is_filled_as_CaptureFiles_makes_it()
    {
        using var kept = Record(10, Start, 1.1);
        using var pictures = kept.Pictures.Take(0, long.MaxValue);
        var files = new CaptureFiles(_ => long.MaxValue, _ => _folder, () => []);
        var target = files.Reserve(CaptureKind.Clip, _folder, null, new DateTime(2026, 12, 28, 21, 14, 5), 1000);
        Mp4Writer.Write(target.PartPath, kept.PictureType, pictures.Items, Fps, null, [], default);
        Assert.Equal(10, Decode(files.Finish(target)).Pictures.Count);
    }

    [MediaFoundationFact]
    public void A_failure_has_a_word_and_leaves_the_file_free()
    {
        using var kept = Record(10, Start, 1.1);
        using var pictures = kept.Pictures.Take(0, long.MaxValue);
        void Write(string path, CancellationToken cancel = default) => Mp4Writer.Write(path, kept.PictureType, pictures.Items, Fps, null, [], cancel);
        Assert.Equal(CaptureError.Gone, Assert.Throws<CaptureException>(() => Write(Path.Combine(_folder, "missing", "a.part.mp4"))).Error);
        File.WriteAllText(Part("held"), "");
        using (new FileStream(Part("held"), FileMode.Open, FileAccess.ReadWrite, FileShare.None))
            Assert.Throws<CaptureException>(() => Write(Part("held")));
        using var stopped = new CancellationTokenSource();
        stopped.Cancel();
        Assert.Throws<OperationCanceledException>(() => Write(Part("held"), stopped.Token));
        File.Delete(Part("held"));
        Assert.Equal(CaptureError.NotReady, Assert.Throws<CaptureException>(() => Mp4Writer.Write(Part(), kept.PictureType, [], Fps, null, [], default)).Error);
    }

    [MediaFoundationFact]
    public void A_clip_that_waits_can_be_written_after_everything_else_is_gone()
    {
        RingCut pictures, sound;
        MfObjects.MediaType pictureType, soundType;
        using (var media = MfApi.TryStart()!)
        {
            var kept = Record(40, Start, 1.5);
            pictures = kept.Pictures.Take(0, long.MaxValue); sound = kept.Sound.Take(Start, long.MaxValue);
            pictureType = kept.PictureType.As<MfObjects.MediaType>()!; soundType = kept.SoundType.As<MfObjects.MediaType>()!;
            kept.Dispose();
        }
        _media!.Dispose();
        using (pictures) using (sound) using (pictureType) using (soundType) Mp4Writer.Write(Part(), pictureType, pictures.Items, Fps, soundType, sound.Items, default);
        using var again = MfApi.TryStart()!;
        Assert.Equal((40, true), (Decode(Part()).Pictures.Count, Decode(Part()).HasSound));
    }
}
