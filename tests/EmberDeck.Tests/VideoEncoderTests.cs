using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Tests;

/// <summary>The thread around the encoder, with a scripted one that is asynchronous as those of graphics cards are.</summary>
public sealed class VideoEncoderTests
{
    private static readonly EncodedSize Size = new(320, 180, 10, 1_000_000);
    private const long Step = 1_000_000;

    private sealed class Bench : IDisposable
    {
        private readonly IDisposable _media = MfApi.TryStart()!;
        public readonly D3D11.Device Device; public readonly D3D11.Context Context;
        public readonly ConcurrentQueue<(long Time, bool Key, int Length)> Made = new();
        public readonly ConcurrentQueue<Exception> Failures = new();
        public readonly VideoEncoder Encoder;
        public Bench(ScriptedEncoder script, EncodedBytes? made = null, Action<Exception>? failed = null, IDisposable? owner = null)
        {
            (Device, Context) = D3D11.CreateDevice(null, video: false);
            Encoder = new VideoEncoder(script.AsTransform(), owner, Device, Size, made ?? ((bytes, time, key) => Made.Enqueue((time, key, bytes.Length))), failed ?? Failures.Enqueue);
        }
        /// <summary>Sends a new picture as the pacer does; false after two seconds.</summary>
        public bool Send(long time)
        {
            var until = Environment.TickCount64 + 2000;
            while (Environment.TickCount64 < until && Failures.IsEmpty)
            {
                if (Encoder.FreeTexture() is { } texture && Encoder.TrySend(texture, time, 20)) return true;
                Thread.Sleep(1);
            }
            return false;
        }
        public void Dispose() { Encoder.Dispose(); Context.Dispose(); Device.Dispose(); _media.Dispose(); }
    }
    private static bool Wait(Func<bool> what) => SpinWait.SpinUntil(what, 5000);

    [MediaFoundationFact]
    public void Every_picture_comes_out_in_order_with_a_key_frame_each_second()
    {
        var script = new ScriptedEncoder(Size.Fps);
        using var bench = new Bench(script);
        Assert.Null(bench.Encoder.Type);
        for (var i = 0; i < 35; i++) Assert.True(bench.Send(i * Step), $"{i}");
        Assert.True(bench.Encoder.Stop());
        Assert.Equal(Enumerable.Range(0, 35).Select(i => (i * Step, i % 10 == 0)), bench.Made.Select(m => (m.Time, m.Key)));
        Assert.All(bench.Made, m => Assert.True(m.Length > 0));
        Assert.True(script is { Drained: true, ShutDown: true });
        Assert.Empty(bench.Failures);
        // Still there after the end: a clip may wait ten minutes to be written.
        Assert.NotEmpty(bench.Encoder.Type!.GetBytes(MfApi.Keys.SequenceHeader)!);
        Assert.Equal(((320, 180), (10, 1), 1u, 2u), (bench.Encoder.Type.GetPair(MfApi.Keys.FrameSize)!.Value, bench.Encoder.Type.GetPair(MfApi.Keys.FrameRate)!.Value,
            bench.Encoder.Type.GetUInt32(MfApi.Keys.YuvMatrix), bench.Encoder.Type.GetUInt32(MfApi.Keys.NominalRange)));
        Assert.False(bench.Encoder.TrySend(bench.Device.CreateTexture(new(320, 180, Dxgi.Format.Nv12, D3D11.Bind.RenderTarget)), 99 * Step));
        Assert.Null(bench.Encoder.FreeTexture());
    }

    [MediaFoundationFact]
    public void At_most_four_pictures_are_with_the_encoder_and_the_last_one_can_be_sent_again()
    {
        using var bench = new Bench(new ScriptedEncoder(Size.Fps) { KeepsPictures = true, Credits = 20 });
        var sent = new List<D3D11.Texture2D>();
        for (var i = 0; i < VideoEncoder.Textures; i++)
        {
            var texture = bench.Encoder.FreeTexture();
            Assert.NotNull(texture);
            Assert.DoesNotContain(texture, sent);
            Assert.True(bench.Encoder.TrySend(texture, i * Step));
            sent.Add(texture);
        }
        Assert.Null(bench.Encoder.FreeTexture());
        Assert.True(bench.Encoder.TrySend(sent[^1], 10 * Step)); // nothing new on the screen: the same picture again
        Assert.Null(bench.Encoder.FreeTexture());
    }

    [MediaFoundationFact]
    public void A_picture_the_encoder_has_let_go_is_free_again_but_never_the_last_one()
    {
        using var bench = new Bench(new ScriptedEncoder(Size.Fps));
        D3D11.Texture2D? last = null;
        var views = new List<D3D11.RenderTargetView>();
        for (var i = 0; i < 12; i++)
        {
            D3D11.Texture2D? free = null;
            Assert.True(Wait(() => (free = bench.Encoder.FreeTexture()) != null), $"{i}");
            Assert.NotSame(last, free);
            // Views that a converter keeps are no sign that the encoder holds it.
            views.Add(bench.Device.CreateRenderTargetView(free!, Dxgi.Format.R8));
            Assert.True(bench.Encoder.TrySend(free!, i * Step, 1000));
            last = free;
        }
        // Asking without sending goes round the others.
        Assert.True(Wait(() => bench.Made.Count >= 0 && bench.Encoder.FreeTexture() != null));
        for (var i = 0; i < 3 * VideoEncoder.Textures; i++) Assert.NotSame(last, bench.Encoder.FreeTexture());
        foreach (var view in views) view.Dispose();
    }

    [MediaFoundationFact]
    public void A_busy_encoder_costs_a_tick_and_no_waiting()
    {
        using var bench = new Bench(new ScriptedEncoder(Size.Fps) { Hangs = true, Credits = 1 });
        Assert.True(bench.Encoder.TrySend(bench.Encoder.FreeTexture()!, 0, 1000));
        var before = Environment.TickCount64;
        Assert.False(bench.Encoder.TrySend(bench.Encoder.FreeTexture()!, Step));
        Assert.True(Environment.TickCount64 - before < 200);
        // It does not answer any more: the end comes all the same.
        before = Environment.TickCount64;
        Assert.False(bench.Encoder.Stop());
        Assert.True(Environment.TickCount64 - before < 3000);
    }

    [MediaFoundationTheory]
    [InlineData(true)] [InlineData(false)]
    public void A_driver_that_never_comes_back_does_not_hold_up_the_end(bool inPicture)
    {
        using var never = new ManualResetEventSlim();
        var script = new ScriptedEncoder(Size.Fps) { StuckInPicture = inPicture ? never : null, StuckInEnd = inPicture ? null : never };
        using var bench = new Bench(script);
        var pacer = new Thread(() => bench.Send(0));
        pacer.Start();
        try
        {
            Assert.True(Wait(() => inPicture ? script.IsStuck : !pacer.IsAlive));
            var before = Environment.TickCount64;
            // On threads of their own: on a busy PC the thread pool begins too late, and the time here is that of the encoder.
            var stop = Task.Factory.StartNew(bench.Encoder.Stop, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
            Assert.True(stop.Wait(4000), "Stop hangs with the driver");
            Assert.False(stop.Result);
            Assert.InRange(Environment.TickCount64 - before, 0, 3000);
            Assert.False(bench.Encoder.Stop()); // asked again it does not wait again
            Assert.False(bench.Encoder.TrySend(bench.Device.CreateTexture(new(320, 180, Dxgi.Format.Nv12, D3D11.Bind.RenderTarget)), Step));
            var ask = Task.Factory.StartNew(bench.Encoder.FreeTexture, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
            Assert.True(ask.Wait(2000), "FreeTexture hangs with the driver");
            Assert.Null(ask.Result);
        }
        finally { never.Set(); }
        Assert.True(pacer.Join(5000));
        Assert.True(Wait(() => script.ShutDown)); // when the driver wakes up after all, everything is let go
    }

    [MediaFoundationFact]
    public void A_tick_in_the_moment_of_the_end_does_not_hang_with_the_driver()
    {
        for (var round = 0; round < 10; round++)
        {
            using var never = new ManualResetEventSlim();
            var script = new ScriptedEncoder(Size.Fps) { StuckInEnd = never };
            using var bench = new Bench(script);
            Assert.True(bench.Send(0));
            var pacer = new Thread(() => { while (bench.Encoder.FreeTexture() != null) { } }) { IsBackground = true };
            pacer.Start();
            // Not from the thread pool: on a busy PC that begins too late, and the tick has nothing to end for.
            var stop = Task.Factory.StartNew(bench.Encoder.Stop, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
            try
            {
                Assert.True(Wait(() => script.IsStuck), $"round {round}: the end never came to the driver");
                Assert.True(pacer.Join(1000), $"round {round}: the tick hangs until the driver answers"); // sooner than Stop gives up
            }
            finally { never.Set(); }
            Assert.True(stop.Wait(5000));
        }
    }

    [MediaFoundationFact]
    public void Whoever_is_told_about_a_failure_cannot_end_EmberDeck()
    {
        var told = 0;
        using var bench = new Bench(new ScriptedEncoder(Size.Fps) { Breaks = true }, failed: _ => { told++; throw new DivideByZeroException(); });
        Assert.False(bench.Encoder.TrySend(bench.Encoder.FreeTexture()!, 0, 1000));
        Assert.Equal(1, told);
        Assert.False(bench.Encoder.Stop());
    }

    private sealed class Sulky : IDisposable { public void Dispose() => throw new DivideByZeroException(); }
    [MediaFoundationFact]
    public void A_mistake_while_letting_go_cannot_end_EmberDeck()
    {
        using var bench = new Bench(new ScriptedEncoder(Size.Fps), owner: new Sulky());
        Assert.True(bench.Send(0));
        Assert.False(bench.Encoder.Stop());
    }

    // ---- the self-test ----

    private static BenchResult Judge(ScriptedEncoder script)
    {
        using var media = MfApi.TryStart()!;
        return new EncoderBench().Try(() => D3D11.CreateDevice(null, video: false), (device, made, failed) => new VideoEncoder(script.AsTransform(), null, device, Size, made, failed), Size, default);
    }

    [MediaFoundationFact]
    public void The_self_test_finds_an_encoder_that_no_ring_would_take()
    {
        Assert.Equal(BenchResult.Unusable, Judge(new ScriptedEncoder(Size.Fps) { Backwards = true }));
        Assert.Equal(BenchResult.Unusable, Judge(new ScriptedEncoder(Size.Fps) { NoEvents = true }));
        // Software: whether it is good or costly depends on this PC, but it does what it should.
        Assert.Contains(Judge(new ScriptedEncoder(Size.Fps)), new[] { BenchResult.Good, BenchResult.Slow, BenchResult.Costly });
        Assert.Equal(BenchResult.Refused, Judge(new ScriptedEncoder(Size.Fps) { RefusesSize = true }));
        Assert.Equal(BenchResult.Unavailable, Judge(new ScriptedEncoder(Size.Fps) { FailsAt = 3 }));
    }

    [MediaFoundationFact]
    public void A_refused_picture_costs_a_tick_and_never_the_next_ones()
    {
        using var bench = new Bench(new ScriptedEncoder(Size.Fps) { Moody = true });
        for (var i = 0; i < 40; i++) Assert.True(bench.Send(i * Step), $"{i}");
        Assert.True(bench.Encoder.Stop());
        Assert.Equal(40, bench.Made.Count);
    }

    [MediaFoundationFact]
    public void A_driver_that_goes_away_is_reported_once_and_ends_nothing_else()
    {
        using var bench = new Bench(new ScriptedEncoder(Size.Fps) { FailsAt = 3 });
        for (var i = 0; i < 4; i++) bench.Send(i * Step);
        Assert.True(Wait(() => !bench.Failures.IsEmpty));
        Assert.Equal(Dxgi.DeviceRemoved, Assert.IsType<COMException>(Assert.Single(bench.Failures)).HResult);
        Assert.False(bench.Send(9 * Step));
        Assert.False(bench.Encoder.Stop());
        Assert.Single(bench.Failures);
    }

    [MediaFoundationFact]
    public void An_encoder_without_key_frames_would_fill_the_memory_and_is_stopped()
    {
        using var bench = new Bench(new ScriptedEncoder(1000) { OneKeyFrame = true });
        for (var i = 0; i < 60 && bench.Send(i * Step); i++) { }
        Assert.True(Wait(() => !bench.Failures.IsEmpty));
        Assert.InRange(bench.Made.Count, 2 * Size.Fps, 4 * Size.Fps);
    }

    [MediaFoundationFact]
    public void A_mistake_behind_the_encoder_is_reported_too()
    {
        using var bench = new Bench(new ScriptedEncoder(Size.Fps), (_, _, _) => throw new DivideByZeroException());
        for (var i = 0; i < 60 && bench.Send(i * Step); i++) { } // Windows' encoder delivers only after a few
        Assert.True(Wait(() => !bench.Failures.IsEmpty));
        Assert.IsType<DivideByZeroException>(Assert.Single(bench.Failures));
    }

    [MediaFoundationFact]
    public void A_refused_size_says_so_and_leaves_nothing_behind()
    {
        var script = new ScriptedEncoder(Size.Fps) { RefusesSize = true };
        using var media = MfApi.TryStart()!;
        Assert.Equal(MfApi.InvalidMediaType, Assert.Throws<COMException>(() => new Bench(script)).HResult);
        Assert.True(script.ShutDown);
    }
}
