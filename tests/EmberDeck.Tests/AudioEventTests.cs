using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace EmberDeck.Tests;

/// <summary>
/// Audio without touching the real devices: the state source, the clock, the default device and the loopback capture
/// are fakes. Nothing here reads, sets or mutes a Windows audio device (the subscriptions themselves need real
/// hardware and are checked by hand).
/// </summary>
public sealed class AudioEventTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 12, 20, 0, 0, TimeSpan.Zero);

    [Fact]
    public void WithNotificationsTheRegularUpdateReadsOnlyAfterChangesOrEveryThirtySeconds()
    {
        var now = Start; var reads = 0;
        using var audio = new AudioService(() => { reads++; return new JsonObject { ["reads"] = reads }; }, () => now);
        audio.Freshness.Watching = true;
        Assert.Equal(1, audio.Current()["reads"]!.GetValue<int>());       // first time: read
        now += TimeSpan.FromSeconds(2);
        Assert.Equal(1, audio.Current()["reads"]!.GetValue<int>());       // nothing reported: the last state
        Assert.Equal(1, reads);
        audio.Freshness.Changed();                                          // Windows: volume key pressed
        now += TimeSpan.FromSeconds(2);
        Assert.Equal(2, audio.Current()["reads"]!.GetValue<int>());
        now += TimeSpan.FromSeconds(29);
        audio.Current();
        Assert.Equal(2, reads);
        now += TimeSpan.FromSeconds(1);                                     // safety net
        audio.Current();
        Assert.Equal(3, reads);
        // The cached state can go into several snapshots (a JSON node has only one parent).
        var a = new JsonObject { ["audio"] = audio.Current() }; var b = new JsonObject { ["audio"] = audio.Current() };
        Assert.Equal(a.ToJsonString(), b.ToJsonString());
    }

    [Fact]
    public void WithoutWorkingNotificationsEveryUpdateReads()
    {
        var now = Start; var reads = 0;
        using var audio = new AudioService(() => { reads++; return new JsonObject(); }, () => now);
        audio.Current(); audio.Current(); audio.Current();
        Assert.Equal(3, reads);
    }

    [Fact]
    public void AChangeDuringAReadIsNotTakenAsSeen()
    {
        var now = Start;
        var fresh = new AudioFreshness(() => now) { Watching = true };
        Assert.True(fresh.Due);
        var started = fresh.Now;
        fresh.Changed();                     // arrives while the read runs (same moment)
        fresh.Read(started);
        Assert.True(fresh.Unread);
        Assert.True(fresh.Due);
        now += TimeSpan.FromMilliseconds(5);
        fresh.Read(fresh.Now);
        Assert.False(fresh.Unread);
        Assert.False(fresh.Due);
    }

    [Fact]
    public void ManyNotificationsInARowBecomeOnePush()
    {
        // On a clock of its own: however busy the PC is, the notifications come close together. More in DebounceTests.
        var fired = 0;
        var time = new HeldTime();
        using var debounce = new Debounce(TimeSpan.FromMilliseconds(300), TimeSpan.FromSeconds(5), () => fired++, time);
        for (var i = 0; i < 5; i++) { debounce.Poke(); time.Pass(TimeSpan.FromMilliseconds(10)); }
        Assert.Equal(0, fired);
        time.Pass(TimeSpan.FromSeconds(20));
        Assert.Equal(1, fired);
    }

    /// <summary>Subscriptions that fail the next <see cref="Failures"/> times; when they were renewed, in seconds.</summary>
    private sealed class FakeWatch(ManualTime time, int failures = 0) : IAudioWatch
    {
        private readonly long _start = time.GetTimestamp();
        public readonly List<double> Renewals = [];
        public int Failures = failures;
        /// <summary>Gets the (no) sessions once they are subscribed, as from the real watcher.</summary>
        public AudioListening? Listening;
        public bool Complete { get; private set; }
        public void Renew() { Renewals.Add(Math.Round(time.GetElapsedTime(_start).TotalSeconds, 1)); Complete = Failures == 0; if (Complete) Listening?.Keep([]); else Failures--; }
        public void Dispose() { }
    }
    private static void Pass(ManualTime time, double seconds) => time.Advance(TimeSpan.FromSeconds(seconds));

    /// <summary>Windows' audio service is not up yet, or it was restarted (a driver, a headset program): nothing tells when it is
    /// back. It mostly is within seconds.</summary>
    [Fact]
    public void WithoutTheAudioServiceTheWatcherIsTriedAgainAfterOneTwoAndFiveSecondsThenEveryHalfMinute()
    {
        var time = new ManualTime(); var watch = new FakeWatch(time, failures: 6);
        using var audio = new AudioService(new FakeAudio(), new FakeProcesses().Programs(), time);
        watch.Listening = audio.Listening;
        audio.Watch(watch);
        Pass(time, 90);
        Assert.False(audio.Freshness.Watching);
        Assert.Equal([0.1, 1.2, 3.3, 8.4, 38.5, 68.6], watch.Renewals);
        Pass(time, 9);
        Assert.Equal(98.7, watch.Renewals[^1]);
        Assert.True(audio.Freshness.Watching);
        Assert.Equal(0, time.Waiting);
        // Nothing more is tried while it works. The next time it begins with one second again, and what is known stays.
        Pass(time, 900.9);
        Assert.Equal(7, watch.Renewals.Count);
        watch.Failures = 1; audio.WindowsChanged(structural: true);
        Pass(time, 0.5);
        Assert.False(audio.Freshness.Watching);
        Assert.NotNull(audio.Read()["levels"]);
        Pass(time, 1);
        Assert.Equal([1000.0, 1001.1], watch.Renewals[7..]);
        Assert.True(audio.Freshness.Watching);
    }

    /// <summary>One failed renewal must not bring every silent open stream onto the card, nor make what was just heard vanish.</summary>
    [Theory]
    [InlineData(1, true)]
    [InlineData(3, true)]
    [InlineData(4, false)]
    public void WhatIsKnownAboutTheLevelsStaysWhileTheAudioServiceRestarts(int failures, bool stays)
    {
        var time = new ManualTime(); var watch = new FakeWatch(time, failures);
        using var audio = new AudioService(new FakeAudio(), new FakeProcesses().Programs(), time);
        // From the first answer on: until somebody knows better, nothing is heard.
        audio.Watch(watch);
        Assert.True(audio.Read()["levels"]!.GetValue<bool>());
        var levels = true;
        for (var i = 0; i < 40; i++) { Pass(time, 0.25); levels &= audio.Read()["levels"] != null; }
        Assert.Equal(stays, levels);
    }

    [Fact]
    public void OnlySessionsAndDevicesThatCameOrWentAndAnotherGameRenewTheSubscriptions()
    {
        var time = new ManualTime(); var watch = new FakeWatch(time); var changes = 0;
        using var audio = new AudioService(new FakeAudio(), new FakeProcesses().Programs(), time);
        audio.Changed += () => { changes++; audio.Read(); };
        audio.Watch(watch); Pass(time, 1);
        Assert.Equal((1, 1), (watch.Renewals.Count, changes));
        audio.WindowsChanged(structural: false); Pass(time, 1);
        Assert.Equal((1, 2), (watch.Renewals.Count, changes));
        audio.WindowsChanged(structural: true); Pass(time, 1);
        Assert.Equal((2, 3), (watch.Renewals.Count, changes));
        // A part of the game may count for another program from now on: its sessions are asked again whose they are.
        audio.SetGame("Skyline Drift", [12]); Pass(time, 1);
        Assert.Equal((3, 4), (watch.Renewals.Count, changes));
        audio.SetGame("Skyline Drift", [12]); Pass(time, 1);
        Assert.Equal((3, 4), (watch.Renewals.Count, changes));
    }

    /// <summary>Every step of a drag is one command, and the last one is where the finger was lifted: they must not overtake
    /// each other. AudioCommandTests has the order itself; here: everything that changes audio goes that way.</summary>
    [Fact]
    public void EveryChangeOfTheWindowsAudioGoesThroughTheOneOrder()
    {
        var window = Repository.ReadMainWindow();
        foreach (var change in new[] { "Set(", "SetDefault(", "ApplyProfile(", "ApplyProfileResult(" })
        {
            var lines = window.Split('\n').Where(line => line.Contains("_audio." + change, StringComparison.Ordinal)).ToList();
            Assert.NotEmpty(lines);
            Assert.All(lines, line => Assert.Contains("AudioWorkAsync(() =>", line));
        }
        Assert.Contains("AudioWorkAsync<T>(Func<T> work) { var result = await _audio.RunAsync(work);", window);
    }
    [Fact]
    public void AProgramEndingDuringTheReadOnlyDropsItsSession()
    {
        Assert.True(AudioService.SessionGone(new ArgumentException("no such process")));
        Assert.True(AudioService.SessionGone(new InvalidOperationException("process has exited")));
        Assert.True(AudioService.SessionGone(new System.ComponentModel.Win32Exception(5)));
        Assert.True(AudioService.SessionGone(new COMException("AUDCLNT_E_DEVICE_INVALIDATED", unchecked((int)0x88890004))));
        Assert.False(AudioService.SessionGone(new NullReferenceException()));
    }

    [Fact]
    public void ADefaultDeviceWindowsDidNotTakeIsReported()
    {
        const string wanted = "{0.0.0.00000000}.{headset}";
        AudioService.VerifyDefault(wanted, _ => wanted);
        // Applied with a short delay: accepted.
        var calls = 0;
        AudioService.VerifyDefault(wanted, _ => ++calls > 3 ? wanted : "{0.0.0.00000000}.{speakers}", wait: () => { });
        // The communications role stayed on the old device: an honest error instead of a silent success.
        var waits = 0;
        var error = Assert.Throws<InvalidOperationException>(() =>
            AudioService.VerifyDefault(wanted, role => role == Role.Communications ? "{0.0.0.00000000}.{speakers}" : wanted, wait: () => waits++));
        Assert.Equal("Windows hat das Audiogerät nicht übernommen.", error.Message);
        Assert.Equal(4, waits);
    }

    [Fact]
    public void TheSpectrumFollowsANewDefaultOutput()
    {
        var device = "speakers";
        var opened = new List<FakeCapture>();
        using var spectrum = new AudioSpectrum(() => device, () => { var c = new FakeCapture(); opened.Add(c); return c; });
        spectrum.Set(Holders.Panel, true);
        spectrum.Set(Holders.Panel, true);            // lease renewed, same device: same capture
        Assert.Single(opened);
        device = "headset";                           // default switched in Windows or in EmberDeck
        spectrum.Set(Holders.Panel, true);
        Assert.Equal(2, opened.Count);
        Assert.True(opened[0].Stopped && opened[0].Disposed);
        Assert.True(opened[1].Recording && !opened[1].Stopped);
        spectrum.Set(Holders.Panel, false);
        Assert.True(opened[1].Stopped && opened[1].Disposed);
    }

    private sealed class FakeCapture : IWaveIn
    {
        public WaveFormat WaveFormat { get; set; } = WaveFormat.CreateIeeeFloatWaveFormat(48000, 2);
        public bool Recording, Stopped, Disposed;
        public event EventHandler<WaveInEventArgs>? DataAvailable;
        public event EventHandler<StoppedEventArgs>? RecordingStopped;
        public void StartRecording() => Recording = true;
        public void StopRecording() => Stopped = true;
        public void Dispose() => Disposed = true;
        public void Raise() { DataAvailable?.Invoke(this, new WaveInEventArgs([], 0)); RecordingStopped?.Invoke(this, new StoppedEventArgs()); }
    }
}
