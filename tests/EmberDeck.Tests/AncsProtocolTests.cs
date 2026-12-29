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
        // 4,096 bytes of text: as much as a push message can hold, so its end is hardly ever missing.
        // In an order no other program has a reason to choose: what comes in another one is hardly the answer to this.
        Assert.Equal(Hex("00 01000000 03 0010 05 02 F000 01 F000"), AncsRequest.ForText(1).Command);
        Assert.Equal(Hex("00 01000000 05"), AncsRequest.ForDate(1).Command);
        Assert.Equal([1, .. "com.example.app"u8, 0, 0], AncsRequest.ForName("com.example.app").Command);
        // A name that would end the text early, or none, cannot be asked for.
        Assert.Throws<ArgumentException>(() => AncsRequest.ForName("com.example\0app"));
        Assert.Throws<ArgumentException>(() => AncsRequest.ForName(""));
    }

    private static readonly (byte Id, string Text)[] Full = [(3, "Grüße 👋 um sieben?"), (5, "20261228T170000"), (2, ""), (1, "Familie")];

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

    /// <summary>In another order, or with characters no text should have, it may be somebody else's or hold a piece of it. The same
    /// once more, byte for byte, is the phone's own.</summary>
    [Fact]
    public void An_answer_in_doubt_counts_when_it_comes_a_second_time()
    {
        foreach (var odd in new[] { Answer(7, [.. Full.Reverse()]), Answer(7, (3, "Hallo \u0001 Welt"), (5, ""), (2, ""), (1, "\u0000")) })
            foreach (var size in new[] { 1, 20, 185 })
            {
                var first = new AncsAnswer(AncsRequest.ForText(7));
                foreach (var piece in odd.Chunk(size)) first.Feed(piece);
                Assert.False(first.Complete);
                Assert.Equal(odd, first.Doubtful);
                var second = new AncsAnswer(AncsRequest.ForText(7), first.Doubtful);
                foreach (var piece in odd.Chunk(size)) second.Feed(piece);
                Assert.True(second.Complete);
                Assert.Null(second.Doubtful);
                // Another one in doubt proves nothing; a clean one needs no proof.
                var other = new AncsAnswer(AncsRequest.ForText(7), first.Doubtful);
                Assert.True(other.Feed(Answer(7, (3, "Hallo \u0002"), (5, ""), (2, ""), (1, ""))));
                Assert.False(other.Complete);
                var clean = new AncsAnswer(AncsRequest.ForText(7), first.Doubtful);
                Assert.True(clean.Feed(Answer(7, Full)));
                IsFull(clean);
            }
        // Every part must be there.
        var missing = new AncsAnswer(AncsRequest.ForText(7));
        Assert.False(missing.Feed(Answer(7, Full[..3])));
        Assert.Null(missing.Doubtful);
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
    }

    [Fact]
    public void Another_answer_between_my_pieces_is_never_taken_for_mine()
    {
        var mine = Answer(7, Full);
        var others = new[]
        {
            Answer(8, (1, "GEHEIM 99887"), (2, ""), (3, "GEHEIM 99887 GEHEIM 99887 GEHEIM 99887"), (5, "20261228T170000")), Answer(0x01020304, (3, "GEHEIM")), Answer(8, (0, "com.example.geheim")),
            [1, .. "com.example.geheim"u8, 0, 0, 6, 0, .. "GEHEIM"u8],
        };
        // Wherever mine is interrupted, whether a piece of it got lost there or not, and in pieces of any size.
        foreach (var other in others)
            for (var cut = 5; cut < mine.Length; cut++)
                foreach (var lost in new[] { 0, 1, 20, other.Length })
                    foreach (var size in new[] { 20, 185 })
                    {
                        var answer = new AncsAnswer(AncsRequest.ForText(7));
                        answer.Feed(mine[..cut]);
                        foreach (var piece in other.Chunk(size)) answer.Feed(piece);
                        if (cut + lost < mine.Length) answer.Feed(mine[(cut + lost)..]);
                        if (answer.Complete) Assert.DoesNotContain("geheim", string.Join('|', answer[1], answer[2], answer[3], answer[5]), StringComparison.OrdinalIgnoreCase);
                        else
                        {
                            // Asked again, the whole answer counts, whatever was held before.
                            var again = answer.Doubtful == null ? answer : new AncsAnswer(AncsRequest.ForText(7), answer.Doubtful);
                            Assert.True(again.Feed(mine), $"cut at {cut}");
                            IsFull(again);
                        }
                    }
    }

    [Fact]
    public void It_is_known_when_the_end_of_a_text_may_be_missing()
    {
        static bool Cut(string title, string message)
        {
            var answer = new AncsAnswer(AncsRequest.ForText(7));
            Assert.True(answer.Feed(Answer(7, (3, message), (5, "20261228T170000"), (2, ""), (1, title))));
            return answer.Cut;
        }
        Assert.False(Cut("Familie", "Essen um sieben?"));
        Assert.False(Cut("Familie", new string('b', 4092)));
        // A phone that cuts before a character of four bytes leaves up to three free.
        Assert.True(Cut("Familie", new string('b', 4093)));
        Assert.True(Cut("Familie", new string('b', 4096)));
        Assert.True(Cut(new string('a', 240), ""));
        // Only those three are cut by the phone.
        var date = new AncsAnswer(AncsRequest.ForApp(7));
        Assert.True(date.Feed(Answer(7, (0, new string('a', 200)))));
        Assert.False(date.Cut);
    }

    [Fact]
    public void A_part_longer_than_asked_for_is_not_mine()
    {
        var answer = new AncsAnswer(AncsRequest.ForText(7));
        Assert.False(answer.Feed(Answer(7, (3, ""), (5, ""), (2, ""), (1, new string('a', 241)))));
        Assert.True(answer.Feed(Answer(7, (3, new string('b', 4096)), (5, "20261228T170000"), (2, ""), (1, new string('a', 240)))));
        Assert.True(answer.Complete);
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
                Assert.True(answer.Held < 12_000);
            }
        }
    }

    [Fact]
    public void A_text_cut_inside_a_character_is_still_a_text()
    {
        var bytes = Answer(7, (3, "👋"), (5, ""), (2, ""), (1, "Familie"));
        // The phone cut the emoji after two of its four bytes.
        byte[] cut = [.. bytes[..6], 2, 0, .. bytes[8..10], .. bytes[12..]];
        var answer = new AncsAnswer(AncsRequest.ForText(7));
        Assert.True(answer.Feed(cut));
        Assert.True(answer.Complete);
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
