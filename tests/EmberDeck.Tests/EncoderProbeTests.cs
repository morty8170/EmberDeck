using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Tests;

/// <summary>Which encoder at which size, what of that is remembered, and what a crash in a driver leaves behind.</summary>
public sealed class EncoderProbeTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("emberdeck-probe-").FullName;
    public void Dispose() => Directory.Delete(_folder, true);
    private string File_ => Path.Combine(_folder, "capture.json");
    private string Marker => Path.Combine(_folder, "capture.starting");
    private CaptureConfig Config() => new(File_);

    private sealed class Bench(params string[] cards) : IEncoderBench
    {
        public Func<string, EncodedSize, BenchResult> Says = (_, _) => BenchResult.Good;
        public readonly List<string> Asked = [];
        public string? Screen;
        public bool Missing;
        public IReadOnlyList<EncoderCandidate>? Find(string? screen) { Screen = screen; return Missing ? null : [.. cards.Select((c, i) => new EncoderCandidate(i + 1, Guid.Empty, c))]; }
        public BenchResult Try(EncoderCandidate encoder, EncodedSize size, CancellationToken cancel) { Asked.Add($"{encoder.Name} {size.Width}x{size.Height}@{size.Fps}"); return Says(encoder.Name, size); }
    }
    private ProbeAnswer Ask(Bench bench, CaptureQuality quality = CaptureQuality.Full, int width = 3440, int height = 1440, CaptureConfig? config = null) =>
        new EncoderProbe(config ?? Config(), new StartMarker(Marker), bench).Ask(width, height, quality, @"\\.\DISPLAY1");

    [Fact]
    public void The_first_card_that_passes_is_taken_and_remembered()
    {
        var bench = new Bench("A", "B");
        var answer = Ask(bench);
        Assert.Equal((CaptureAbility.Ok, "A", CaptureQuality.Full, 3440), (answer.Ability, answer.Choice!.Encoder.Name, answer.Choice.Quality, answer.Choice.Size.Width));
        Assert.Equal(["A 3440x1440@60"], bench.Asked);
        Assert.Equal(@"\\.\DISPLAY1", bench.Screen);
        Assert.Equal(new EncoderCheck("A", "3440x1440@60", true), Config().Current.Encoder);
        // The next start asks nobody.
        var again = new Bench("A", "B");
        Assert.Equal(answer, Ask(again));
        Assert.Empty(again.Asked);
    }

    [Fact]
    public void A_refused_size_goes_down_first_and_then_to_the_next_card()
    {
        var bench = new Bench("A", "B") { Says = (card, size) => card == "B" && size.Width < 3000 ? BenchResult.Good : BenchResult.Refused };
        var answer = Ask(bench);
        Assert.Equal(["A 3440x1440@60", "A 2580x1080@60", "A 1720x720@30", "B 3440x1440@60", "B 2580x1080@60"], bench.Asked);
        Assert.Equal(("B", CaptureQuality.Normal), (answer.Choice!.Encoder.Name, answer.Choice.Quality));
        var again = new Bench("A", "B");
        Assert.Equal(answer, Ask(again));
        Assert.Empty(again.Asked);
    }

    [Fact]
    public void Two_qualities_with_the_same_size_are_tried_once()
    {
        var bench = new Bench("A") { Says = (_, _) => BenchResult.Refused };
        Ask(bench, CaptureQuality.Full, 1540, 720);
        Assert.Equal(["A 1540x720@60", "A 1540x720@30"], bench.Asked);
    }

    [Theory]
    [InlineData("other driver", "Full")] [InlineData("A", "Normal")]
    public void Another_card_driver_or_size_is_tried_again(string card, string quality)
    {
        Ask(new Bench("A"));
        var bench = new Bench(card);
        Ask(bench, Enum.Parse<CaptureQuality>(quality));
        Assert.Single(bench.Asked);
    }

    [Fact]
    public void A_new_first_card_is_asked_although_the_old_one_was_fine()
    {
        Ask(new Bench("A"));
        var bench = new Bench("C", "A");
        Assert.Equal("C", Ask(bench).Choice!.Encoder.Name);
    }

    [Theory]
    [InlineData("Refused")] [InlineData("Costly")]
    public void No_encoder_is_remembered_when_it_is_certain(string said)
    {
        var bench = new Bench("A") { Says = (_, _) => Enum.Parse<BenchResult>(said) };
        Assert.Equal(new ProbeAnswer(CaptureAbility.NoEncoder, null), Ask(bench));
        Assert.False(Config().Current.Encoder!.Ok);
        var again = new Bench("A");
        Assert.Equal(CaptureAbility.NoEncoder, Ask(again).Ability);
        Assert.Empty(again.Asked);
        Assert.Equal(CaptureAbility.Ok, Ask(new Bench("A with a new driver")).Ability);
    }

    [Fact]
    public void Too_slow_right_now_is_tried_twice_and_not_held_against_the_card_for_ever()
    {
        var slow = new Bench("A") { Says = (_, _) => BenchResult.Slow };
        Assert.Equal(CaptureAbility.NoEncoder, Ask(slow).Ability);
        Assert.Equal(2, slow.Asked.Count(a => a == "A 3440x1440@60"));
        Assert.Null(Config().Current.Encoder);
        var tries = 0;
        Assert.Equal(CaptureQuality.Full, Ask(new Bench("A") { Says = (_, _) => ++tries == 1 ? BenchResult.Slow : BenchResult.Good }).Choice!.Quality);
    }

    [Fact]
    public void What_a_busy_moment_gave_is_used_now_but_never_kept()
    {
        // A game runs: only the small size passes.
        var busy = new Bench("A") { Says = (_, size) => size.Fps == 60 ? BenchResult.Slow : BenchResult.Good };
        Assert.Equal(CaptureQuality.Small, Ask(busy, CaptureQuality.Normal).Choice!.Quality);
        Assert.Equal(CaptureQuality.Normal, Ask(new Bench("A"), CaptureQuality.Normal).Choice!.Quality);
        File.Delete(File_);
        // Or the first card is busy and the second one helps out.
        Assert.Equal("B", Ask(new Bench("A", "B") { Says = (card, _) => card == "A" ? BenchResult.Slow : BenchResult.Good }).Choice!.Encoder.Name);
        Assert.Equal("A", Ask(new Bench("A", "B")).Choice!.Encoder.Name);
    }

    [Fact]
    public void An_encoder_that_cannot_make_clips_is_passed_over_for_good()
    {
        var bench = new Bench("A", "B") { Says = (card, _) => card == "A" ? BenchResult.Unusable : BenchResult.Good };
        var answer = Ask(bench);
        Assert.Equal(["A 3440x1440@60", "B 3440x1440@60"], bench.Asked); // another size changes nothing about it
        var again = new Bench("A", "B");
        Assert.Equal(answer, Ask(again));
        Assert.Empty(again.Asked);
        Assert.Equal(CaptureAbility.NoEncoder, Ask(new Bench("C") { Says = (_, _) => BenchResult.Unusable }).Ability);
        Assert.False(Config().Current.Encoder!.Ok);
    }

    [Fact]
    public void A_card_that_is_taken_by_others_says_nothing_about_this_PC()
    {
        Assert.Equal(new ProbeAnswer(CaptureAbility.Unchecked, null), Ask(new Bench("A") { Says = (_, _) => BenchResult.Unavailable }));
        Assert.Null(Config().Current.Encoder);
        // The second card helps out, but the first is asked again next time.
        Assert.Equal("B", Ask(new Bench("A", "B") { Says = (card, _) => card == "A" ? BenchResult.Unavailable : BenchResult.Good }).Choice!.Encoder.Name);
        Assert.Null(Config().Current.Encoder);
    }

    [Fact]
    public void Without_a_card_or_without_Media_Foundation()
    {
        Assert.Equal(CaptureAbility.NoEncoder, Ask(new Bench()).Ability);
        Assert.Equal(CaptureAbility.MediaPack, Ask(new Bench { Missing = true }).Ability);
        Assert.Null(Config().Current.Encoder); // the pack can be installed, a card be put in
    }

    [Fact]
    public void The_marker_stands_during_the_try_only()
    {
        var bench = new Bench("A") { Says = (_, _) => { Assert.True(File.Exists(Marker)); return BenchResult.Good; } };
        Ask(bench);
        Assert.Single(bench.Asked);
        Assert.False(File.Exists(Marker));
        Assert.Throws<DivideByZeroException>(() => Ask(new Bench("B") { Says = (_, _) => throw new DivideByZeroException() }));
        Assert.False(File.Exists(Marker)); // an orderly end, too
    }

    [Fact]
    public void The_fine_clock_for_the_try_can_be_asked_for_and_given_back()
    {
        using var one = TimeApi.Fine();
        Assert.NotNull(one);
        using (var two = TimeApi.Fine()) two!.Dispose(); // twice is once
    }

    // ---- the marker ----

    [Fact]
    public void A_marker_found_at_the_start_switches_clips_off_until_the_person_tries_again()
    {
        var before = Config();
        before.Update(c => c.With(CaptureMode.Always));
        _ = new StartMarker(Marker).Begin(); // and EmberDeck is gone
        var config = Config();
        Assert.True(new StartMarker(Marker).Recover(config));
        Assert.True(config.Current.Crashed);
        Assert.False(File.Exists(Marker));
        Assert.True(Config().Current.Crashed); // over every restart
        Assert.False(new StartMarker(Marker).Recover(Config()));
        Assert.True(Config().Current.Crashed);
        config.Update(c => c.With(CaptureMode.Always));
        Assert.False(Config().Current.Crashed);
    }

    [Fact]
    public void Without_a_marker_nothing_changes()
    {
        var config = Config();
        Assert.False(new StartMarker(Marker).Recover(config));
        Assert.False(config.Current.Crashed);
        Assert.False(File.Exists(File_));
    }

    [Fact]
    public void The_marker_stays_when_the_crash_could_not_be_noted()
    {
        var config = Config();
        config.Update(c => c with { Copy = false });
        _ = new StartMarker(Marker).Begin();
        using (new FileStream(File_, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            Assert.True(new StartMarker(Marker).Recover(config));
            Assert.True(config.Current.Crashed); // for this run
        }
        Assert.True(File.Exists(Marker)); // for the next
    }

    [Fact]
    public void Two_starts_at_once_keep_the_marker_until_both_are_through()
    {
        var marker = new StartMarker(Marker);
        var one = marker.Begin();
        var two = marker.Begin();
        one.Dispose(); one.Dispose();
        Assert.True(File.Exists(Marker));
        two.Dispose();
        Assert.False(File.Exists(Marker));
    }

    [Fact]
    public void Without_a_marker_nothing_starts()
    {
        var bench = new Bench("A");
        // EmberDeck is closed while one is still on its way: that is no crash, and nothing begins any more.
        var closed = new StartMarker(Marker);
        var last = closed.Begin();
        Assert.True(File.Exists(Marker));
        closed.Close();
        Assert.False(File.Exists(Marker));
        Assert.Equal(CaptureError.Failed, Assert.Throws<CaptureException>(() => closed.Begin()).Error);
        last.Dispose();
        Assert.False(File.Exists(Marker));
        var lost = new StartMarker(Path.Combine(_folder, "missing", "capture.starting"));
        Assert.Equal(CaptureError.Failed, Assert.Throws<CaptureException>(() => new EncoderProbe(Config(), lost, bench).Ask(1920, 1080, CaptureQuality.Normal, null)).Error);
        Assert.Empty(bench.Asked);
    }
}
