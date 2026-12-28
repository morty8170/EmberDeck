using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>What counts as "heard" (AudioHeard), with its own clock: no sound is played, read or recorded here.</summary>
public sealed class AudioHeardTests
{
    private TimeSpan _now = TimeSpan.FromHours(3);
    private readonly AudioHeard _heard;
    public AudioHeardTests() => _heard = new AudioHeard(() => _now);

    private static AudioHeard.Stream On(string program, string output = "out", string? session = null) => new(program, output, session ?? program + "@" + output);
    private void Wait(double seconds) => _now += TimeSpan.FromSeconds(seconds);
    private void Streams(params AudioHeard.Stream[] playing) => _heard.Streams(playing, []);

    /// <summary>Four readings a second over <paramref name="seconds"/>; the sound lasts <paramref name="length"/> and comes
    /// every <paramref name="every"/> seconds, first after <paramref name="phase"/>. The seconds from the first sound until
    /// the program counts as heard, or null.</summary>
    private double? Listen(string program, double length, double every, double seconds, double phase = 0, int times = int.MaxValue)
    {
        var start = _now;
        for (var i = 0; i < seconds * 4; i++)
        {
            var at = (_now - start).TotalSeconds - phase;
            var on = at >= 0 && Math.Floor(at / every) < times && at % every < length;
            _heard.Reading(program, program + "@out", on);
            if (_heard.State(program).Heard != null) return at;
            Wait(0.25);
        }
        return null;
    }

    [Fact]
    public void Music_is_heard_after_four_to_five_seconds()
    {
        Streams(On("music"));
        Assert.InRange(Listen("music", 1, 1, 10)!.Value, 3, 5);
        Assert.Equal("now", _heard.State("music").Heard);
        Assert.Null(_heard.State("other").Heard);
    }

    [Theory]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(6)]
    public void A_short_sound_that_keeps_coming_is_heard_within_twenty_seconds_whenever_it_starts(int every)
    {
        for (var phase = 0.0; phase < every; phase += 0.05)
        {
            var program = "p" + phase;
            Streams(On(program));
            Assert.True(Listen(program, 0.5, every, 30, phase) <= 20, $"every {every} s, start {phase}");
        }
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public void One_ping_is_never_heard(int length)
    {
        for (var phase = 0.0; phase < 1; phase += 0.05)
        {
            var program = "p" + phase;
            Streams(On(program));
            Assert.Null(Listen(program, length, 60, 40, phase, times: 1));
        }
    }

    [Fact]
    public void Sounds_every_eight_seconds_count_only_when_they_touch_four_different_seconds()
    {
        Streams(On("a"), On("b"));
        Assert.Null(Listen("a", 0.5, 8, 60));
        Assert.NotNull(Listen("b", 0.5, 8, 60, 0.75));
    }

    /// <summary>Heard, and the last sound is this moment.</summary>
    private void MakeHeard(string program, string output = "out")
    {
        for (var i = 0; i < 4; i++) { if (i > 0) Wait(1); _heard.Reading(program, program + "@" + output, true); }
    }

    [Fact]
    public void Heard_now_for_thirty_seconds_recently_for_five_minutes_then_nothing()
    {
        Streams(On("music"));
        MakeHeard("music");
        Wait(29); Assert.Equal("now", _heard.State("music").Heard);
        Wait(2); Assert.Equal("recent", _heard.State("music").Heard);
        Wait(5 * 60 - 31); Assert.Equal("recent", _heard.State("music").Heard);
        Wait(1); Assert.Null(_heard.State("music").Heard);
        // Forgotten: one more ping does not bring it back.
        _heard.Reading("music", "music@out", true);
        Assert.Null(_heard.State("music").Heard);
    }

    [Fact]
    public void Once_heard_one_second_with_sound_is_enough()
    {
        Streams(On("music"));
        MakeHeard("music");
        Wait(200);
        _heard.Reading("music", "music@out", true);
        Assert.Equal("now", _heard.State("music").Heard);
    }

    [Fact]
    public void The_next_song_in_another_session_on_another_output_is_no_new_start()
    {
        Streams(On("music"));
        MakeHeard("music");
        Streams();
        Wait(120);
        Assert.Equal("recent", _heard.State("music").Heard);
        Streams(On("music", "headset", "next"));
        _heard.Reading("music", "next", true);
        Assert.Equal("now", _heard.State("music").Heard);
    }

    private void Call(string program, bool playing = true) => _heard.Streams(playing ? [On(program)] : [], [program]);

    [Fact]
    public void A_running_microphone_makes_a_call_after_ten_seconds()
    {
        Call("chat");
        Wait(9); Assert.Equal((null, false), Of("chat"));
        Wait(2); Assert.Equal(("now", true), Of("chat"));
        // Nobody speaks for ten minutes: still a call.
        Wait(600); Assert.Equal(("now", true), Of("chat"));
        // The call ends: heard until this moment.
        Streams(On("chat"));
        Assert.Equal(("now", false), Of("chat"));
        Wait(31); Assert.Equal(("recent", false), Of("chat"));
        Wait(270); Assert.Equal((null, false), Of("chat"));
    }

    private (string?, bool) Of(string program) { var s = _heard.State(program); return (s.Heard, s.Mic); }

    [Fact]
    public void A_break_of_the_microphone_starts_the_ten_seconds_anew()
    {
        Call("chat"); Wait(8);
        Streams(On("chat")); Call("chat"); Wait(8);
        Assert.Equal((null, false), Of("chat"));
        Wait(3); Assert.Equal(("now", true), Of("chat"));
    }

    [Fact]
    public void A_microphone_without_a_playing_stream_is_no_call()
    {
        Call("recorder", playing: false);
        Wait(60); Assert.Equal((null, false), Of("recorder"));
    }

    [Fact]
    public void Silenced_here_stays_until_it_is_audible_again_opened_or_ended_whatever_its_stream_does()
    {
        Streams(On("browser"), On("music"), On("video"));
        MakeHeard("browser"); MakeHeard("music"); MakeHeard("video");
        foreach (var program in new[] { "browser", "music", "video" }) _heard.Silenced(program, [1]);
        Wait(3600);
        Assert.Equal("recent", _heard.State("browser").Heard);
        Assert.Equal("recent", _heard.State("music").Heard);
        // Audible again: from here on the usual times count.
        _heard.Reading("music", "music@out", true);
        Assert.Equal("now", _heard.State("music").Heard);
        Wait(301); Assert.Null(_heard.State("music").Heard);
        // The stream stops, for a moment or for hours, and another one begins.
        Streams(); Wait(3600); Assert.Equal("recent", _heard.State("browser").Heard);
        Streams(On("browser")); Wait(3600); Assert.Equal("recent", _heard.State("browser").Heard);
        Assert.Null(_heard.NextChange); // time alone changes nothing
        // Opened: like something that was heard a moment ago. Ended: nothing is left to unmute.
        _heard.Opened("browser"); Assert.Equal("recent", _heard.State("browser").Heard);
        Wait(269); Assert.Equal("recent", _heard.State("browser").Heard);
        Wait(2); Assert.Null(_heard.State("browser").Heard);
        _heard.Ended("video"); Assert.Null(_heard.State("video").Heard);
    }

    [Fact]
    public void Silencing_what_was_not_heard_gives_no_place_and_a_look_from_before_ends_none()
    {
        Streams(On("quiet"));
        _heard.Silenced("quiet", [1]);
        Assert.Null(_heard.State("quiet").Heard);
        MakeHeard("quiet");
        Streams(); // paused, and still on the card
        var before = _heard.Now; Wait(1);
        _heard.Silenced("quiet", [1]);
        Wait(301);
        Assert.Equal("recent", _heard.State("quiet").Heard);
        // A reading that began before the mute does not know of it yet.
        Assert.Empty(_heard.SilencedBefore(before));
        Assert.Equal("quiet", Assert.Single(_heard.SilencedBefore(_heard.Now)).Program);
    }

    [Fact]
    public void The_lead_moves_only_when_the_leading_session_does_not_run()
    {
        Streams(On("chat", "a"), On("chat", "b"));
        Assert.Null(_heard.State("chat").Lead);
        _heard.Reading("chat", "chat@a", true);
        _heard.Reading("chat", "chat@b", true);
        Assert.Equal("chat@a", _heard.State("chat").Lead);
        // Its stream stops: the number must not jump, so the mark stays until another session is audible.
        Streams(On("chat", "b"));
        Assert.Equal("chat@a", _heard.State("chat").Lead);
        _heard.Reading("chat", "chat@b", true);
        Assert.Equal("chat@b", _heard.State("chat").Lead);
    }

    /// <summary>A game that bears the name of the launcher that started it counts as a part of it until it is known as a game.</summary>
    [Fact]
    public void What_was_heard_goes_with_the_session_when_it_turns_out_to_be_another_programs()
    {
        Streams(On("launcher", "out", "web"), On("launcher", "out", "game"));
        for (var i = 0; i < 4; i++) { if (i > 0) Wait(1); _heard.Reading("launcher", "game", true); }
        Assert.True(_heard.Moved());
        Streams(On("launcher", "out", "web"), On("game", "out", "game"));
        Assert.Equal((null, null), (_heard.State("launcher").Heard, _heard.State("launcher").Lead));
        Assert.Equal(("now", "game"), (_heard.State("game").Heard, _heard.State("game").Lead));
        Assert.True(_heard.Moved());
        Wait(31); Assert.Equal("recent", _heard.State("game").Heard);

        // What the launcher itself was heard with stays its own.
        Streams(On("shop", "out", "video"), On("shop", "out", "play"));
        for (var i = 0; i < 4; i++) { Wait(1); _heard.Reading("shop", "video", true); }
        Streams(On("shop", "out", "video"), On("play", "out", "play"));
        Assert.Equal(("now", null), (_heard.State("shop").Heard, _heard.State("play").Heard));
    }

    [Fact]
    public void It_knows_when_something_changes_by_time_alone()
    {
        Assert.Null(_heard.NextChange);
        Streams(On("music"));
        Assert.Null(_heard.NextChange);
        MakeHeard("music");
        foreach (var expected in new[] { "recent", null })
        {
            var wait = _heard.NextChange!.Value;
            Assert.InRange(wait.TotalSeconds, 0.001, 271);
            var before = _heard.State("music").Heard;
            _now += wait - TimeSpan.FromMilliseconds(2);
            Assert.Equal(before, _heard.State("music").Heard);
            Wait(0.002);
            Assert.Equal(expected, _heard.State("music").Heard);
        }
        Assert.Null(_heard.NextChange);
        Call("chat"); Wait(4);
        Assert.InRange(_heard.NextChange!.Value.TotalSeconds, 5.9, 6.1);
        Wait(7);
        Assert.Null(_heard.NextChange); // a call has no end by time
    }

    [Fact]
    public void It_reports_each_change_once()
    {
        Streams(On("music"));
        Assert.False(_heard.Moved());
        _heard.Reading("music", "music@out", true);
        Assert.True(_heard.Moved());   // the lead
        Assert.False(_heard.Moved());
        MakeHeard("music");
        Assert.True(_heard.Moved());   // heard now
        for (var i = 0; i < 100; i++) { Wait(0.25); _heard.Reading("music", "music@out", true); Assert.False(_heard.Moved()); }
        Wait(31); Assert.True(_heard.Moved());
        Wait(300); Assert.True(_heard.Moved());
        Assert.False(_heard.Moved());
    }
}
