using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>When levels are read and when nothing runs (AudioListening), with a clock of its own and invented sessions.</summary>
public sealed class AudioListeningTests : IDisposable
{
    private sealed class Session(string program, string output = "out", bool microphone = false) : IListenSession
    {
        public string Id { get; } = program + "@" + output;
        public string Program => program;
        public string Output => output;
        public bool Microphone => microphone;
        public bool Running { get; set; }
        public bool? Sound = false;
        public int Readings;
        public bool? Audible() { Readings++; return Sound; }
    }

    private readonly ManualTime _time = new();
    private readonly AudioHeard _heard;
    private readonly AudioListening _listening;
    private int _changes;

    public AudioListeningTests()
    {
        var start = _time.GetTimestamp();
        _heard = new AudioHeard(() => _time.GetElapsedTime(start));
        _listening = new AudioListening(_heard, _time, () => _changes++);
    }
    public void Dispose() => _listening.Dispose();
    private void Pass(double seconds) => _time.Advance(TimeSpan.FromSeconds(seconds));

    [Fact]
    public void Levels_are_read_four_times_a_second_while_a_stream_runs_and_never_otherwise()
    {
        var music = new Session("music");
        var quiet = new Session("quiet");
        _listening.Keep([music, quiet]);
        Assert.True(_listening.Reads);
        Pass(60);
        Assert.Equal(0, music.Readings);
        Assert.Equal(0, _time.Waiting);
        music.Running = true; _listening.RunningChanged();
        Pass(10);
        Assert.InRange(music.Readings, 39, 41);
        Assert.Equal(0, quiet.Readings);
        music.Running = false; _listening.RunningChanged();
        Pass(1);
        var readings = music.Readings;
        Pass(3600);
        Assert.Equal(readings, music.Readings);
        Assert.Equal(0, _time.Waiting);
    }

    [Fact]
    public void Many_events_do_not_push_the_next_reading_away()
    {
        var music = new Session("music") { Running = true };
        _listening.Keep([music]);
        for (var i = 0; i < 100; i++) { Pass(0.1); _listening.RunningChanged(); }
        Assert.InRange(music.Readings, 30, 41);
    }

    [Fact]
    public void Music_reports_its_changes_and_silence_reports_later_without_any_stream()
    {
        var music = new Session("music") { Running = true, Sound = true };
        _listening.Keep([music]);
        Pass(5);
        Assert.Equal("now", _heard.State("music").Heard);
        var changes = _changes;
        Pass(120);
        Assert.Equal(changes, _changes); // nothing new while it plays on
        music.Running = false; _listening.RunningChanged();
        Pass(29); Assert.Equal(changes, _changes);
        Pass(2); Assert.Equal(changes + 1, _changes);
        Assert.Equal("recent", _heard.State("music").Heard);
        Pass(280); Assert.Equal(changes + 2, _changes);
        Assert.Null(_heard.State("music").Heard);
        Assert.Equal(0, _time.Waiting);
    }

    [Fact]
    public void A_microphone_is_only_looked_at_never_listened_to()
    {
        var chat = new Session("chat") { Running = true };
        var microphone = new Session("chat", "mic", microphone: true) { Running = true, Sound = true };
        _listening.Keep([chat, microphone]);
        Pass(11);
        Assert.Equal(("now", true), (_heard.State("chat").Heard, _heard.State("chat").Mic));
        Assert.Equal(0, microphone.Readings);
        Assert.Equal(1, _changes);
        // Only the microphone: nothing to read.
        chat.Running = false; _listening.RunningChanged();
        Pass(1);
        var readings = chat.Readings;
        Pass(10);
        Assert.Equal(readings, chat.Readings);
    }

    [Fact]
    public void Renewing_the_subscriptions_neither_ends_a_call_nor_takes_the_levels_away()
    {
        Session Chat() => new("chat") { Running = true };
        Session Mic() => new("chat", "mic", microphone: true) { Running = true };
        _listening.Keep([Chat(), Mic()]);
        Pass(8);
        _listening.Release();
        _listening.RunningChanged(); // an event in the middle of it
        Assert.True(_listening.Reads);
        Pass(1);
        _listening.Keep([Chat(), Mic()]);
        Pass(1.5);
        Assert.Equal("now", _heard.State("chat").Heard);
    }

    [Fact]
    public void After_a_release_the_old_sessions_are_never_touched_again()
    {
        var music = new Session("music") { Running = true };
        _listening.Keep([music]);
        _listening.Release();
        Pass(10);
        Assert.Equal(0, music.Readings);
    }

    [Fact]
    public void Without_a_complete_watcher_there_are_no_levels()
    {
        Assert.False(_listening.Reads);
        var music = new Session("music") { Running = true, Sound = true };
        _listening.Keep([music]);
        Pass(5);
        var changes = _changes;
        _listening.Lost();
        Assert.False(_listening.Reads);
        Pass(10);
        Assert.InRange(music.Readings, 1, 20);
        Assert.InRange(_changes, changes, changes + 1);
    }

    [Fact]
    public void Sessions_that_have_no_level_at_all_take_the_mark_away()
    {
        var music = new Session("music") { Running = true, Sound = null };
        _listening.Keep([music]);
        Pass(1);
        Assert.False(_listening.Reads);
        Assert.Equal(1, _changes);
        // One that can be read is enough.
        music.Sound = false; Pass(1);
        Assert.True(_listening.Reads);
        Assert.Equal(2, _changes);
    }

    [Theory]
    [InlineData(0.5f, 1f, false, true)]
    [InlineData(0.002f, 1f, false, true)]
    [InlineData(0.001f, 1f, false, false)]
    [InlineData(0f, 1f, false, false)]
    // Muted or at 0 %: nobody hears it, whichever way Windows takes the level.
    [InlineData(0.5f, 1f, true, false)]
    [InlineData(0.5f, 0f, false, false)]
    public void Audible_is_above_minus_sixty_decibels_and_not_silenced(float peak, float volume, bool mute, bool audible) =>
        Assert.Equal(audible, AudioHeard.Audible(peak, volume, mute));
}
