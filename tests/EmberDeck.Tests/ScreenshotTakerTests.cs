using System.Runtime.InteropServices;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Tests;

/// <summary>Which way a screenshot takes, and what happens when one does not work (capture-design 12.7). No screen is captured.</summary>
public sealed class ScreenshotTakerTests
{
    private static readonly MonitorInfo Screen = new(@"\\?\DISPLAY#ABC1234#5&1#{x}", @"\\.\DISPLAY1", true, 0, 0, 4, 2);
    private static readonly CapturedPicture FromCapture = new(1, 1, [1, 1, 1, 255]), FromCopy = new(1, 1, [2, 2, 2, 255]);
    private static DisplayColorInfo Colours(bool hdr, double? white = 1) => new(new Dxgi16.Screen(@"\\.\DISPLAY1", 77, 0, 0, 4, 2, 1, 8, hdr, 1000), 5, white);

    private static async Task<(CapturedPicture? Picture, CaptureError? Error, string Ways)> Take(bool hdr, bool borderless, Func<CapturedPicture> capture, Func<CapturedPicture> copy, DisplayColorInfo? colours = null, bool missing = false)
    {
        var ways = "";
        var taker = new ScreenshotTaker((_, _) => { ways += "capture "; return capture(); }, (_, _) => { ways += "copy "; return copy(); }, _ => missing ? null : colours ?? Colours(hdr), borderless);
        try { return (await taker.TakeAsync(Screen, default), null, ways); }
        catch (CaptureException ex) { return (null, ex.Error, ways); }
    }
    private static CapturedPicture Fails() => throw new COMException("driver", unchecked((int)0x887A0005));

    [Fact]
    public async Task Windows_11_captures_and_copies_only_when_that_fails()
    {
        Assert.Equal((FromCapture, null, "capture "), await Take(false, true, () => FromCapture, () => FromCopy));
        Assert.Equal((FromCopy, null, "capture copy "), await Take(false, true, Fails, () => FromCopy));
        Assert.Equal((FromCopy, null, "capture copy "), await Take(false, true, () => throw new CaptureException(CaptureError.NoPicture), () => FromCopy));
        Assert.Equal((null, CaptureError.Failed, "capture copy "), await Take(false, true, Fails, Fails));
    }

    [Fact]
    public async Task Windows_10_copies_first_because_a_capture_would_flash_a_border()
    {
        Assert.Equal((FromCopy, null, "copy "), await Take(false, false, () => FromCapture, () => FromCopy));
        Assert.Equal((FromCapture, null, "copy capture "), await Take(false, false, () => FromCapture, Fails));
        Assert.Equal((FromCapture, null, "capture "), await Take(true, false, () => FromCapture, () => FromCopy));
    }

    [Fact]
    public async Task An_hdr_screen_never_gives_wrong_colours_without_a_word()
    {
        Assert.Equal((null, CaptureError.Failed, "capture "), await Take(true, true, Fails, () => FromCopy));
        Assert.Equal((null, CaptureError.Failed, "capture "), await Take(true, false, Fails, () => FromCopy));
        // Windows does not say how bright white is: the picture would be too bright or too dark.
        Assert.Equal((null, CaptureError.Failed, ""), await Take(true, true, () => FromCapture, () => FromCopy, Colours(true, null)));
        Assert.Equal((FromCapture, null, "capture "), await Take(false, true, () => FromCapture, () => FromCopy, Colours(false, null)));
    }

    [Fact]
    public async Task A_screen_that_is_gone_is_said_and_not_replaced()
    {
        Assert.Equal((null, CaptureError.NoScreen, ""), await Take(false, true, () => FromCapture, () => FromCopy, missing: true));
        Assert.Equal((null, CaptureError.NoScreen, "capture "), await Take(false, true, () => throw new CaptureException(CaptureError.NoScreen), () => FromCopy));
    }

    [Fact]
    public async Task A_driver_that_hangs_ends_as_a_failure()
    {
        using var never = new ManualResetEventSlim();
        var taker = new ScreenshotTaker((_, _) => { never.Wait(); return FromCapture; }, (_, _) => FromCopy, _ => Colours(false), true, TimeSpan.FromMilliseconds(50));
        Assert.Equal(CaptureError.Failed, (await Assert.ThrowsAsync<CaptureException>(() => taker.TakeAsync(Screen, default))).Error);
        never.Set();
    }

    [Fact]
    public async Task A_driver_that_keeps_hanging_keeps_no_more_than_two_threads()
    {
        using var never = new ManualResetEventSlim();
        var inside = 0;
        var taker = new ScreenshotTaker((_, _) => { Interlocked.Increment(ref inside); never.Wait(); Interlocked.Decrement(ref inside); return FromCapture; }, (_, _) => FromCopy, _ => Colours(false), true, TimeSpan.FromMilliseconds(30));
        for (var i = 0; i < 20; i++) Assert.Equal(CaptureError.Failed, (await Assert.ThrowsAsync<CaptureException>(() => taker.TakeAsync(Screen, default))).Error);
        Assert.InRange(Volatile.Read(ref inside), 1, 2);
        // As soon as the driver answers again, screenshots work again.
        never.Set();
        for (var until = DateTime.UtcNow.AddSeconds(10); ; await Task.Delay(10))
            try { Assert.Same(FromCapture, await taker.TakeAsync(Screen, default)); break; }
            catch (CaptureException) when (DateTime.UtcNow < until) { /* one of the two is still on its way out */ }
    }

    [Fact]
    public async Task Cancelling_is_no_failure()
    {
        var taker = new ScreenshotTaker((_, cancel) => { cancel.ThrowIfCancellationRequested(); return FromCapture; }, (_, _) => FromCopy, _ => Colours(false), true);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => taker.TakeAsync(Screen, new CancellationToken(true)));
    }

    // ---- which picture is taken from those that arrived ----

    private sealed class Item : IDisposable { public bool Gone; public void Dispose() => Gone = true; }

    [Fact]
    public void The_latest_picture_not_after_the_tick_is_taken_and_later_ones_wait()
    {
        var queue = new FrameQueue<Item>(2);
        Item a = new(), b = new(), c = new(), d = new();
        queue.Add(a, 100); queue.Add(b, 200);
        Assert.Null(queue.Take(99));
        Assert.Same(a, queue.Take(150));
        Assert.Null(queue.Take(150));
        queue.Add(c, 300);
        Assert.Same(c, queue.Take(1000));
        Assert.True(b.Gone); Assert.False(a.Gone); Assert.False(c.Gone); // taken ones belong to whoever took them
        queue.Add(a, 400); queue.Add(b, 500); queue.Add(d, 600);
        Assert.True(a.Gone); // only two wait
        queue.Clear();
        Assert.True(d.Gone);
        Assert.Null(queue.Take(long.MaxValue));
    }

    // ---- what Windows says about a screen (only read) ----

    [Fact]
    public void Every_screen_in_use_is_described_and_an_unknown_one_is_null()
    {
        Assert.Null(DisplayColorInfo.Read(@"\\.\DISPLAY99"));
        Assert.Null(DisplayColorInfo.Read(""));
        foreach (var monitor in MonitorService.Read())
        {
            if (DisplayColorInfo.Read(monitor.DeviceName) is not { } found) continue; // a session without a graphics card
            Assert.Equal(monitor.DeviceName, found.Screen.DeviceName);
            Assert.NotEqual(0, found.Screen.Monitor);
            Assert.True(found.White is null or (>= 1 and <= 100));
        }
    }
}