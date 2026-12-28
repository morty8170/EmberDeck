using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>The kept seconds in memory. Times are in units of 100 ns; a "second" of pictures here is ten of them, the first a key frame.</summary>
public sealed class ReplayRingTests
{
    private const long Second = 10_000_000, Step = Second / 10;
    private static byte[] Bytes(int index, int length) { var bytes = new byte[length]; Array.Fill(bytes, (byte)index); BitConverter.TryWriteBytes(bytes, index); return bytes; }
    private static void Fill(ReplayRing ring, int from, int to, int length = 100) { for (var i = from; i < to; i++) ring.Add(Bytes(i, length), i * Step, i % 10 == 0); }
    private static byte[] Read(RingItem item) { byte[] all = []; item.Read(0, (bytes, _) => all = bytes.ToArray()); return all; }
    private static int[] Numbers(RingCut cut) => cut.Items.Select(i => BitConverter.ToInt32(Read(i))).ToArray();

    [Fact]
    public void Keeps_the_seconds_and_at_most_two_more()
    {
        using var ring = new ReplayRing(5, pictures: true);
        for (var i = 0; i < 300; i++)
        {
            ring.Add(Bytes(i, 100), i * Step, i % 10 == 0);
            var kept = ring.LastAt!.Value - ring.FirstAt!.Value;
            Assert.True(kept <= 7 * Second, $"{i}: {kept}");
            if (i >= 60) Assert.True(kept >= 6 * Second, $"{i}: {kept}");
            Assert.Equal(0, ring.FirstAt % Second); // always starts at a key frame
        }
    }

    [Fact]
    public void Starts_with_a_key_frame_only()
    {
        using var ring = new ReplayRing(5, pictures: true);
        ring.Add([1], 0, key: false);
        Assert.Null(ring.FirstAt); Assert.Null(ring.LastAt);
        ring.Add([2], Step, key: true);
        Assert.Equal((Step, Step), (ring.FirstAt, ring.LastAt));
    }

    [Theory]
    [InlineData(45, 98, 40, 98)]    // the last key frame before the start
    [InlineData(50, 98, 50, 98)]    // exactly on one
    [InlineData(49, 60, 40, 60)]    // the last picture is the one of the tap, later ones are left out
    [InlineData(-900, 99, 30, 99)]  // more than there is: everything
    public void A_cut_starts_at_the_key_frame_before_and_ends_at_the_tap(int from, int to, int first, int last)
    {
        using var ring = new ReplayRing(5, pictures: true);
        Fill(ring, 0, 100);
        using var cut = ring.Take(from * Step, to * Step);
        Assert.Equal(Enumerable.Range(first, last - first + 1), Numbers(cut));
        Assert.True(cut.Items[0].Key);
        Assert.Equal(first * Step, cut.Items[0].Time);
    }

    [Fact]
    public void An_empty_ring_gives_an_empty_cut()
    {
        using var ring = new ReplayRing(5, pictures: true);
        using var cut = ring.Take(0, 100);
        Assert.Empty(cut.Items);
    }

    [Fact]
    public void A_cut_stays_whole_while_the_ring_moves_on_and_after_it_is_gone()
    {
        var ring = new ReplayRing(2, pictures: true);
        Fill(ring, 0, 35, 5000);
        using var cut = ring.Take(10 * Step, 34 * Step);
        Fill(ring, 35, 400, 5000);
        Assert.True(ring.FirstAt > 34 * Step);
        ring.Dispose();
        Assert.Equal(Enumerable.Range(10, 25), Numbers(cut));
        Assert.All(cut.Items, item => Assert.Equal(Bytes(BitConverter.ToInt32(Read(item)), 5000), Read(item)));
        var item = cut.Items[0];
        cut.Dispose(); cut.Dispose();
        Assert.Throws<ObjectDisposedException>(() => Read(item)); // really freed, and no crash
    }

    [Fact]
    public void Memory_is_given_back_and_little_is_wasted()
    {
        var ring = new ReplayRing(5, pictures: true);
        Fill(ring, 0, 600, 30_000); // 300 kB a second: a second fills no whole number of pieces
        var used = 70 * 30_000L;
        Assert.InRange(ring.Allocated, 60 * 30_000L, used + used / 10 + 2 * ReplayRing.PicturePiece);
        var cut = ring.Take(0, long.MaxValue);
        ring.Dispose();
        Assert.True(ring.Allocated > 0); // the cut still holds it
        cut.Dispose();
        Assert.Equal(0, ring.Allocated);
    }

    [Fact]
    public void A_picture_larger_than_a_piece_fits()
    {
        using var ring = new ReplayRing(5, pictures: true);
        ring.Add(Bytes(7, ReplayRing.PicturePiece * 3 + 1), 0);
        ring.Add(Bytes(8, 10), 1, key: false);
        using var cut = ring.Take(0, 1);
        Assert.Equal(Bytes(7, ReplayRing.PicturePiece * 3 + 1), Read(cut.Items[0]));
        Assert.Equal(Bytes(8, 10), Read(cut.Items[1]));
    }

    [Fact]
    public void Fewer_seconds_trim_at_once_and_hold_from_then_on()
    {
        using var ring = new ReplayRing(20, pictures: true);
        Fill(ring, 0, 200);
        ring.Trim(5);
        Assert.InRange(ring.LastAt!.Value - ring.FirstAt!.Value, 6 * Second, 7 * Second);
        Fill(ring, 200, 300);
        Assert.InRange(ring.LastAt!.Value - ring.FirstAt!.Value, 6 * Second, 7 * Second);
    }

    [Fact]
    public void Sound_is_kept_in_seconds_and_reaches_back_behind_every_picture()
    {
        using var ring = new ReplayRing(5, pictures: false);
        for (var i = 0; i < 1000; i++) ring.Add(Bytes(i, 500), i * 213_333L);
        Assert.InRange(ring.LastAt!.Value - ring.FirstAt!.Value, 7 * Second, 8 * Second + 213_333);
        using var cut = ring.Take(ring.LastAt.Value - 5 * Second, ring.LastAt.Value);
        Assert.True(cut.Items[0].Time <= ring.LastAt.Value - 5 * Second);
        Assert.Equal(999, Numbers(cut)[^1]);
    }

    [Fact]
    public void Pictures_in_a_wrong_order_are_an_error_instead_of_a_broken_file()
    {
        using var ring = new ReplayRing(5, pictures: true);
        ring.Add([1], 10);
        Assert.Throws<InvalidOperationException>(() => ring.Add([2], 10, false));
        Assert.Throws<InvalidOperationException>(() => ring.Add([2], 9, false));
        ring.Add([3], 11, false);
    }

    [Fact]
    public void Nothing_is_kept_after_it_was_dropped()
    {
        var ring = new ReplayRing(5, pictures: true);
        Fill(ring, 0, 30);
        ring.Dispose(); ring.Dispose();
        Assert.Equal(0, ring.Allocated);
        ring.Add([1], 100 * Step); // the encoder may deliver one more
        Assert.Null(ring.LastAt); Assert.Equal(0, ring.Allocated);
        using var cut = ring.Take(0, long.MaxValue);
        Assert.Empty(cut.Items);
    }

    [Theory]
    [InlineData(0)] [InlineData(-1)]
    public void Zero_seconds_are_a_mistake_and_not_for_ever(int seconds)
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => new ReplayRing(seconds, pictures: true));
        using var ring = new ReplayRing(5, pictures: true);
        Assert.Throws<ArgumentOutOfRangeException>(() => ring.Trim(seconds));
    }

    [Fact]
    public async Task Cuts_and_the_encoder_work_at_the_same_time()
    {
        using var ring = new ReplayRing(3, pictures: true);
        Fill(ring, 0, 40, 3000);
        var writing = Task.Run(() => Fill(ring, 40, 6000, 3000));
        var cuts = 0;
        while (!writing.IsCompleted || cuts < 5)
        {
            var last = ring.LastAt!.Value;
            using var cut = ring.Take(last - 3 * Second, last);
            var numbers = Numbers(cut);
            // This writer has no clock: while this thread is held up, all that was asked for may have become too old.
            if (numbers.Length == 0) { Assert.True(ring.FirstAt > last, "an empty cut although the ring still reaches back so far"); continue; }
            Assert.Equal(Enumerable.Range(numbers[0], numbers.Length), numbers);
            Assert.Equal((0, last / Step), (numbers[0] % 10, numbers[^1]));
            cuts++;
        }
        await writing;
    }
}
