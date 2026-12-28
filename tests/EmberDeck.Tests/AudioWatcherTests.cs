using EmberDeck.Services;
using NAudio.CoreAudioApi.Interfaces;

namespace EmberDeck.Tests;

/// <summary>What the watcher makes of Windows' notifications about one session, as far as nothing real is needed: the session is
/// invented, the way from there to "a person hears it" is the real one.</summary>
public sealed class AudioWatcherTests : IDisposable
{
    private sealed class Session(int pid = 11) : IWatchedSession
    {
        public string Id => "s"; public int Pid => pid; public bool System => false;
        public bool Running { get; set; }
        public float Peak { get; set; } = 0.4f;
        public float Volume { get; set; } = 1;
        public bool Mute { get; set; }
        public IAudioSessionEventsHandler? Events;
        public void Subscribe(IAudioSessionEventsHandler events) => Events = events;
        public void Dispose() { }
    }

    private readonly ManualTime _time = new();
    private readonly AudioHeard _heard;
    private readonly AudioListening _listening;
    /// <summary>What Windows reported: true for sessions that came or went.</summary>
    private readonly List<bool> _changes = [];

    public AudioWatcherTests()
    {
        var start = _time.GetTimestamp();
        _heard = new AudioHeard(() => _time.GetElapsedTime(start));
        _listening = new AudioListening(_heard, _time, () => { });
    }
    public void Dispose() => _listening.Dispose();

    private void Watch(Session session, bool microphone = false)
    {
        var kept = new AudioWatcher.Kept(session, "out", microphone, _changes.Add, _listening.RunningChanged);
        kept.Start((_, _) => "music");
        _listening.Keep([kept]);
    }
    private string? Heard(double seconds) { _time.Advance(TimeSpan.FromSeconds(seconds)); return _heard.State("music").Heard; }

    [Fact]
    public void A_stream_that_starts_is_listened_to_and_one_that_stops_is_not()
    {
        var session = new Session(); Watch(session);
        Assert.Null(Heard(10));
        Assert.Equal(0, _time.Waiting);
        session.Events!.OnStateChanged(AudioSessionState.AudioSessionStateActive);
        Assert.Equal("now", Heard(6));
        session.Events.OnStateChanged(AudioSessionState.AudioSessionStateInactive);
        Assert.Equal("recent", Heard(40));
        Assert.Equal([false, false], _changes);
        session.Events.OnStateChanged(AudioSessionState.AudioSessionStateExpired);
        Assert.Equal([false, false, true], _changes);
    }

    [Fact]
    public void A_session_whose_device_is_unplugged_is_over()
    {
        var session = new Session { Running = true }; Watch(session);
        Assert.Equal("now", Heard(6));
        session.Events!.OnSessionDisconnected(AudioSessionDisconnectReason.DisconnectReasonDeviceRemoval);
        Assert.Equal("recent", Heard(40));
        Assert.Equal([true], _changes);
    }

    [Fact]
    public void A_muted_program_and_one_at_zero_are_not_heard_whatever_their_level_says()
    {
        var session = new Session { Running = true, Mute = true }; Watch(session);
        Assert.Null(Heard(30));
        (session.Mute, session.Volume) = (false, 0);
        Assert.Null(Heard(30));
        session.Volume = 0.2f;
        Assert.Equal("now", Heard(6));
    }

    [Fact]
    public void Of_a_microphone_only_its_use_counts()
    {
        var session = new Session(); Watch(session, microphone: true);
        session.Events!.OnStateChanged(AudioSessionState.AudioSessionStateActive);
        session.Events.OnVolumeChanged(0.5f, false);
        Assert.Null(Heard(30));
        Assert.Empty(_changes);
    }
}
