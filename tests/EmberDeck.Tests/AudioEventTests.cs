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
    public async Task ManyNotificationsInARowBecomeOnePush()
    {
        // The notifications arrive back to back (no waits between them: on a busy test runner even a 10 ms wait can last
        // longer than the quiet time and rightly become a second push). Then one push, and no second one afterwards.
        var fired = 0;
        using var debounce = new Debounce(TimeSpan.FromMilliseconds(300), TimeSpan.FromSeconds(5), () => Interlocked.Increment(ref fired));
        for (var i = 0; i < 5; i++) debounce.Poke();
        var waited = System.Diagnostics.Stopwatch.StartNew();
        while (Volatile.Read(ref fired) == 0 && waited.Elapsed < TimeSpan.FromSeconds(10)) await Task.Delay(20);
        await Task.Delay(800);
        Assert.Equal(1, Volatile.Read(ref fired));
    }

    private sealed class FakeWatch(int failures) : IAudioWatch
    {
        public int Renewals;
        public bool Complete { get; private set; }
        public void Renew() => Complete = ++Renewals > failures;
        public void Dispose() { }
    }

    /// <summary>Windows' audio service is not up yet, or it was restarted (a driver, a headset program): nothing tells when it is
    /// back, and until then every running stream would count as heard.</summary>
    [Fact]
    public async Task WithoutTheAudioServiceTheWatcherIsTriedAgainEveryHalfMinuteUntilItWorks()
    {
        var time = new ManualTime(); var watch = new FakeWatch(failures: 2);
        using var audio = new AudioService(new FakeAudio(), new FakeProcesses().Programs(), time);
        async Task Until(Func<bool> done) { for (var i = 0; i < 400 && !done(); i++) await Task.Delay(25); Assert.True(done(), $"{watch.Renewals} renewals, {time.Waiting} waiting"); }
        audio.Watch(watch);
        await Until(() => watch.Renewals == 1 && time.Waiting == 1);
        time.Advance(TimeSpan.FromSeconds(29)); Assert.Equal(1, time.Waiting);
        time.Advance(TimeSpan.FromSeconds(1)); await Until(() => watch.Renewals == 2 && time.Waiting == 1);
        Assert.False(audio.Freshness.Watching);
        time.Advance(TimeSpan.FromSeconds(30)); await Until(() => watch.Renewals == 3 && audio.Freshness.Watching);
        Assert.Equal(0, time.Waiting);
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
