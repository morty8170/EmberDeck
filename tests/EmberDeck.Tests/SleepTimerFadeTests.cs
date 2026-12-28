using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>What the sleep timer fades out, on invented devices and sessions. The timer never reaches its end here, so no
/// player on this PC is paused.</summary>
public sealed class SleepTimerFadeTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "emberdeck-sleep-" + Guid.NewGuid().ToString("N"));
    private readonly FakeAudio _windows = new();
    private readonly FakeProcesses _processes = new();
    private readonly ManualTime _time = new();
    private readonly AudioService _audio;
    private DateTimeOffset _now = new(2026, 12, 28, 23, 0, 0, TimeSpan.Zero);

    public SleepTimerFadeTests()
    {
        Directory.CreateDirectory(_folder);
        _windows.Device("game", active: true); _windows.Device("calls", talk: true); _windows.Device("media"); _windows.Device("headset");
        _processes.Add(10, "music"); _processes.Add(11, "chat"); _processes.Add(12, "relay"); _processes.Add(13, "quiet"); _processes.Add(14, "drift"); _processes.Add(15, "Sonar");
        _processes.Add(16, "sounds", @"C:\Windows\System32\sounds.exe");
        _windows.Session("music", "media", 10, running: true, volume: 0.8f);
        _windows.Session("chat", "calls", 11, running: true, volume: 0.8f);
        _windows.Session("relay", "headset", 12, running: true, volume: 0.8f);
        _windows.Session("quiet", "media", 13, running: true, volume: 0.8f);
        _windows.Session("drift", "game", 14, running: true, volume: 0.8f);
        _windows.Session("tool", "headset", 15, running: true, volume: 0.8f);
        _windows.Session("windows", "media", 16, running: true, volume: 0.8f);
        _windows.Session("idle", "media", 10, volume: 0.8f);
        _windows.Session("system", "game", 0, running: true, volume: 0.8f, system: true);
        _audio = new AudioService(_windows, _processes.Programs(), _time);
    }
    public void Dispose() { _audio.Dispose(); Directory.Delete(_folder, true); }

    private sealed class Kept(string program, string output, bool sound, bool microphone = false) : IListenSession
    {
        public string Id => program;
        public string Program => program;
        public string Output => output;
        public bool Microphone => microphone;
        public bool Running => true;
        public bool? Audible() => sound;
    }
    private void Listen()
    {
        _audio.Listening.Keep([new Kept("music", "media", true), new Kept("chat", "calls", true), new Kept("relay", "headset", true), new Kept("quiet", "media", false), new Kept("drift", "game", true),
            new Kept("sonar", "headset", true), new Kept("sounds", "media", true), new Kept("chat", "mic", false, microphone: true), new Kept("relay", "mic", false, microphone: true)]);
        _time.Advance(TimeSpan.FromSeconds(12));
    }
    /// <summary>One tick of the timer; its own clock may be in the middle of one, then again.</summary>
    private async Task Fade(SleepTimerService sleep)
    {
        for (var i = 0; i < 200 && Volume("drift") == 0.8f; i++) { await sleep.TickAsync(); await Task.Delay(5); }
    }
    private string VolumesFile => Path.Combine(_folder, "sleep-volumes.json");
    private float Volume(string id) => _windows.Of(id).Volume;

    [Fact]
    public async Task Music_on_another_output_fades_a_call_and_a_program_that_passes_sound_on_do_not()
    {
        Listen();
        using var sleep = new SleepTimerService(new MediaService(), _audio, () => _now, VolumesFile);
        await sleep.StartAsync("time", 10, 60);
        _now = _now.AddSeconds(10 * 60 - 30);
        await Fade(sleep);
        Assert.InRange(Volume("music"), 0.2f, 0.3f);
        Assert.InRange(Volume("drift"), 0.2f, 0.3f); // the default output, as before
        foreach (var other in new[] { "chat", "relay", "quiet", "tool", "windows", "idle", "system" }) Assert.Equal(0.8f, Volume(other));
        Assert.True(File.Exists(VolumesFile));
        sleep.Cancel();
        Assert.Equal(0.8f, Volume("music")); Assert.Equal(0.8f, Volume("drift"));
        Assert.False(File.Exists(VolumesFile));
    }

    [Fact]
    public async Task Without_levels_only_the_default_output_fades()
    {
        using var sleep = new SleepTimerService(new MediaService(), _audio, () => _now, VolumesFile);
        await sleep.StartAsync("time", 10, 60);
        _now = _now.AddSeconds(10 * 60 - 30);
        await Fade(sleep);
        Assert.InRange(Volume("drift"), 0.2f, 0.3f);
        Assert.Equal(0.8f, Volume("music"));
        sleep.Cancel();
    }

    [Fact]
    public void Volumes_left_by_a_crash_go_back_to_their_output_also_from_the_file_of_an_older_version()
    {
        SleepTimerService.SaveVolumes(VolumesFile, [new SleepVolume("media", "music", 0.7f), new SleepVolume("gone", "music", 0.1f)]);
        using (new SleepTimerService(new MediaService(), _audio, () => _now, VolumesFile)) Assert.Equal(0.7f, Volume("music"));
        Assert.False(File.Exists(VolumesFile));
        // Before 0.36: only the session, always on the default output.
        File.WriteAllText(VolumesFile, """{"drift":0.6,"music":0.2}""");
        using (new SleepTimerService(new MediaService(), _audio, () => _now, VolumesFile)) Assert.Equal((0.6f, 0.7f), (Volume("drift"), Volume("music")));
        Assert.False(File.Exists(VolumesFile));
        File.WriteAllText(VolumesFile, """[{"x":1},7]""");
        Assert.Null(SleepTimerService.LoadVolumes(VolumesFile));
    }
}
