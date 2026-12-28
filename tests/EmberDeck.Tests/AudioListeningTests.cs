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
    public void Before_the_first_sessions_are_known_nothing_is_heard_instead_of_everything()
    {
        _listening.Begin();
        Assert.True(_listening.Reads);
        Pass(60);
        Assert.Equal((0, 0), (_changes, _time.Waiting));
    }

    /// <summary>A microphone session whose look can be held in the middle.</summary>
    private sealed class HeldMicrophone : IListenSession
    {
        public readonly ManualResetEventSlim Looked = new(), Go = new();
        private int _looks;
        public volatile bool Uses = true;
        public string Id => "mic"; public string Program => "chat"; public string Output => "mic"; public bool Microphone => true;
        public bool Running
        {
            get
            {
                var uses = Uses;
                if (Interlocked.Increment(ref _looks) == Held) { Looked.Set(); Go.Wait(TimeSpan.FromSeconds(30)); }
                return uses;
            }
        }
        public int Held = int.MaxValue;
        public int Looks => _looks;
        public bool? Audible() => null;
    }

    /// <summary>Windows notifies on several threads. A look from before the call ended must not be told after it.</summary>
    [Fact]
    public async Task An_older_look_at_the_streams_never_comes_after_a_newer_one()
    {
        var chat = new Session("chat") { Running = true }; var microphone = new HeldMicrophone();
        _listening.Keep([chat, microphone]);
        // Each look asks twice, first for the streams, then for the microphones: it is held in the second.
        microphone.Held = microphone.Looks + 2;
        var older = Task.Run(_listening.RunningChanged);
        Assert.True(microphone.Looked.Wait(TimeSpan.FromSeconds(30)));
        microphone.Uses = false;
        var newer = Task.Run(_listening.RunningChanged);
        await Task.WhenAny(newer, Task.Delay(300)); // it waits for the older one, or is done
        microphone.Go.Set();
        await Task.WhenAll(older, newer);
        Pass(12);
        Assert.False(_heard.State("chat").Mic);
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
