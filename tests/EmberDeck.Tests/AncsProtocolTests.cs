using System.Text;
using EmberDeck.Services.Ancs;

namespace EmberDeck.Tests;

/// <summary>The bytes of Apple's notification service: exact requests, answers cut anywhere, answers meant for somebody else,
/// and noise. Written from the specification; invented texts only.</summary>
public sealed class AncsProtocolTests
{
    private static byte[] Hex(string hex) => Convert.FromHexString(hex.Replace(" ", "", StringComparison.Ordinal));

    [Fact]
    public void An_event_is_read_and_its_number_goes_back_as_the_same_bytes()
    {
        Assert.Equal(new AncsEvent(AncsEventKind.Added, AncsFlags.None, 4, 1), AncsEvent.Read(Hex("00 00 04 01 01000000")));
        var changed = AncsEvent.Read(Hex("01 1D 06 02 EFBEADDE"));
        Assert.Equal(new AncsEvent(AncsEventKind.Modified, AncsFlags.Silent | AncsFlags.PreExisting | AncsFlags.PositiveAction | AncsFlags.NegativeAction, 6, 0xDEADBEEF), changed);
        Assert.Equal(Hex("00 EFBEADDE 00"), AncsRequest.ForApp(changed!.Value.Uid).Command);
        Assert.Equal(AncsEventKind.Removed, AncsEvent.Read(Hex("02 00 00 00 00000000"))!.Value.Kind);
        // Reserved kinds and packets of another length say nothing.
        foreach (var other in new[] { "03 00 04 01 01000000", "FF 00 04 01 01000000", "00 00 04 01 010000", "", "00 00 04 01 0100000000" }) Assert.Null(AncsEvent.Read(Hex(other)));
    }

    [Fact]
    public void Requests_carry_a_length_for_title_subtitle_and_text_only()
    {
        // One length too many shifts the whole answer.
        Assert.Equal(Hex("00 01000000 00"), AncsRequest.ForApp(1).Command);
        Assert.Equal(Hex("00 01000000 01 F000 02 F000 03 8403 05"), AncsRequest.ForText(1).Command);
        Assert.Equal(Hex("00 01000000 05"), AncsRequest.ForDate(1).Command);
        Assert.Equal([1, .. "com.example.app"u8, 0, 0], AncsRequest.ForName("com.example.app").Command);
        // A name that would end the text early, or none, cannot be asked for.
        Assert.Throws<ArgumentException>(() => AncsRequest.ForName("com.example\0app"));
        Assert.Throws<ArgumentException>(() => AncsRequest.ForName(""));
    }

    private static readonly (byte Id, string Text)[] Full = [(1, "Familie"), (2, ""), (3, "Grüße 👋 um sieben?"), (5, "20261228T170000")];

    private static byte[] Answer(uint uid, params (byte Id, string Text)[] attributes)
    {
        var bytes = new List<byte> { 0, (byte)uid, (byte)(uid >> 8), (byte)(uid >> 16), (byte)(uid >> 24) };
        foreach (var (id, text) in attributes)
        {
            var value = Encoding.UTF8.GetBytes(text);
            bytes.AddRange([id, (byte)value.Length, (byte)(value.Length >> 8), .. value]);
        }
        return [.. bytes];
    }

    private static void IsFull(AncsAnswer answer)
    {
        Assert.True(answer.Complete);
        foreach (var (id, text) in Full) Assert.Equal(text, answer[id]);
        Assert.Null(answer[0]);
    }

    [Fact]
    public void An_answer_may_be_cut_at_every_byte()
    {
        var whole = Answer(7, Full);
        for (var cut = 1; cut < whole.Length; cut++)
        {
            var answer = new AncsAnswer(AncsRequest.ForText(7));
            Assert.False(answer.Feed(whole[..cut]), $"cut at {cut}");
            Assert.True(answer.Feed(whole[cut..]), $"cut at {cut}");
            IsFull(answer);
        }
        for (var size = 1; size <= whole.Length; size++)
        {
            var answer = new AncsAnswer(AncsRequest.ForText(7));
            foreach (var piece in whole.Chunk(size)) answer.Feed(piece);
            IsFull(answer);
        }
    }

    [Fact]
    public void The_order_of_the_parts_is_free_and_every_part_must_be_there()
    {
        var answer = new AncsAnswer(AncsRequest.ForText(7));
        Assert.True(answer.Feed(Answer(7, [.. Full.Reverse()])));
        IsFull(answer);
        Assert.False(new AncsAnswer(AncsRequest.ForText(7)).Feed(Answer(7, Full[..3])));
    }

    [Fact]
    public void An_app_name_is_read_behind_the_app_it_was_asked_for()
    {
        byte[] whole = [1, .. "com.example.app"u8, 0, 0, 4, 0, .. "Demo"u8];
        for (var cut = 1; cut < whole.Length; cut++)
        {
            var answer = new AncsAnswer(AncsRequest.ForName("com.example.app"));
            answer.Feed(whole[..cut]);
            Assert.True(answer.Feed(whole[cut..]));
            Assert.Equal("Demo", answer[AncsRequest.DisplayName]);
        }
        byte[] other = [1, .. "com.example.apple"u8, 0, 0, 4, 0, .. "Demo"u8];
        Assert.False(new AncsAnswer(AncsRequest.ForName("com.example.app")).Feed(other));
    }

    [Fact]
    public void Answers_somebody_else_asked_for_are_skipped()
    {
        var mine = Answer(7, Full);
        foreach (var other in new[]
        {
            Answer(8, (1, "Fremd"), (2, "Fremd"), (3, "Fremd"), (5, "Fremd")), Answer(7, (0, "com.example.app")), Answer(7, (1, "x"), (1, "x")), [1, .. "com.example.app"u8, 0, 0, 1, 0, 65], [2, 7, 0, 0, 0], [0], [],
        })
        {
            // Before mine, whole or in pieces.
            var answer = new AncsAnswer(AncsRequest.ForText(7));
            foreach (var piece in other.Chunk(20)) answer.Feed(piece);
            foreach (var piece in mine.Chunk(20)) answer.Feed(piece);
            IsFull(answer);
        }
        // Between my pieces, when it cannot be a part of mine.
        var between = new AncsAnswer(AncsRequest.ForText(7));
        // Cut right behind the title: another answer's start is no attribute I asked for.
        between.Feed(mine[..15]);
        between.Feed(Answer(8, (0, "com.example.app")));
        between.Feed(mine[15..]);
        IsFull(between);
    }

    [Fact]
    public void A_part_longer_than_asked_for_is_not_mine()
    {
        var answer = new AncsAnswer(AncsRequest.ForText(7));
        Assert.False(answer.Feed(Answer(7, (1, new string('a', 241)), (2, ""), (3, ""), (5, ""))));
        Assert.True(answer.Feed(Answer(7, (1, new string('a', 240)), (2, ""), (3, new string('b', 900)), (5, "20261228T170000"))));
    }

    [Fact]
    public void Noise_never_throws_never_completes_and_never_piles_up()
    {
        var random = new Random(36);
        for (var round = 0; round < 400; round++)
        {
            var answer = new AncsAnswer(round % 2 == 0 ? AncsRequest.ForText(7) : AncsRequest.ForName("com.example.app"));
            for (var i = 0; i < 50; i++)
            {
                var noise = new byte[random.Next(0, 185)];
                random.NextBytes(noise);
                // Often with my own beginning.
                if (i % 3 == 0 && noise.Length > 5) (noise[0], noise[1], noise[2], noise[3], noise[4]) = (0, 7, 0, 0, 0);
                answer.Feed(noise);
                Assert.True(answer.Held < 3000);
            }
        }
    }

    [Fact]
    public void A_text_cut_inside_a_character_is_still_a_text()
    {
        var bytes = Answer(7, (1, "Familie"), (2, ""), (3, "👋"), (5, ""));
        // The phone cut the emoji after two of its four bytes.
        byte[] cut = [.. bytes[..19], 2, 0, .. bytes[21..23], 5, 0, 0];
        var answer = new AncsAnswer(AncsRequest.ForText(7));
        Assert.True(answer.Feed(cut));
        Assert.DoesNotContain(answer[3]!, char.IsSurrogate);
    }

    [Theory]
    [InlineData("20261228T170509", "2026-12-28T17:05:09+01:00")]
    [InlineData("20260701T000000", "2026-07-01T00:00:00+02:00")]
    // The hour that does not exist, and texts that are no date.
    [InlineData("20260329T023000", null)]
    [InlineData("20261328T170509", null)]
    [InlineData("2026-12-28", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void The_phones_date_has_no_zone_and_counts_as_the_pcs(string? sent, string? time)
    {
        var berlin = TimeZoneInfo.FindSystemTimeZoneById("Europe/Berlin");
        Assert.Equal(time == null ? null : DateTimeOffset.Parse(time, System.Globalization.CultureInfo.InvariantCulture), AncsDate.Read(sent, berlin));
    }

    [Fact]
    public void Categories_become_the_words_the_card_has_symbols_for() =>
        Assert.Equal(["other", "other", "missed", "missed", "social", "calendar", "mail", "other", "other", "other", "other", "other", "other", "other"],
            Enumerable.Range(0, 14).Select(c => AncsCategory.Kind((byte)c)));
}
