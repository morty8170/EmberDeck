using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Which sessions one tap on mute and unmute reaches (AudioMutes), on invented sessions.</summary>
public sealed class AudioMutesTests
{
    private readonly AudioMutes _mutes = new();
    private static AudioSessionView On(string id, string output, bool running, bool mute = false) => new(id, output, 1, false, running, 1, mute);
    private string[] Unmute(params AudioSessionView[] sessions) => [.. _mutes.Unmute("chat", sessions, () => ["game", "calls"])];

    [Fact]
    public void A_session_opened_after_the_mute_becomes_audible_too()
    {
        _mutes.Mute("chat", [On("old", "calls", true), On("idle", "game", false)]);
        Assert.Equal(["new", "idle"], Unmute(On("new", "calls", true, true), On("idle", "game", false, true)));
    }

    [Fact]
    public void What_was_muted_before_stays_muted()
    {
        _mutes.Mute("chat", [On("a", "calls", true), On("b", "stream", true, true)]);
        Assert.Equal(["a"], Unmute(On("a", "calls", true, true), On("b", "stream", true, true)));
        // Also with every further step of the same drag.
        Assert.Equal(["a"], Unmute(On("a", "calls", true), On("b", "stream", true, true)));
    }

    [Fact]
    public void A_second_mute_does_not_take_the_first_for_somebody_elses()
    {
        _mutes.Mute("chat", [On("a", "calls", true), On("b", "game", false)]);
        _mutes.Mute("chat", [On("a", "calls", true, true), On("b", "game", false, true)]);
        Assert.Equal(["a", "b"], Unmute(On("a", "calls", true, true), On("b", "game", false, true)));
    }

    [Fact]
    public void Where_only_the_muted_output_runs_it_becomes_audible_after_all()
    {
        _mutes.Mute("chat", [On("a", "calls", true), On("b", "stream", true, true)]);
        Assert.Equal(["b", "a"], Unmute(On("a", "calls", false, true), On("b", "stream", true, true)));
    }

    [Fact]
    public void After_a_restart_of_emberdeck_what_runs_becomes_audible()
    {
        Assert.Equal(["a"], Unmute(On("a", "calls", true, true), On("b", "game", false, true)));
    }

    [Fact]
    public void Nothing_runs_and_nothing_is_remembered()
    {
        Assert.Equal(["b"], Unmute(On("a", "stream", false, true), On("b", "game", false, true)));
        Assert.Equal(["a", "c"], Unmute(On("a", "stream", false, true), On("c", "monitor", false, true)));
    }

    [Fact]
    public void An_output_somebody_unmuted_meanwhile_is_no_longer_muted_before()
    {
        _mutes.Mute("chat", [On("a", "calls", true), On("b", "stream", true, true)]);
        Unmute(On("a", "calls", true, true), On("b", "stream", true)); // seen audible
        _mutes.Mute("chat", [On("a", "calls", true), On("b", "stream", true)]);
        Assert.Equal(["a", "b"], Unmute(On("a", "calls", true, true), On("b", "stream", true, true)));
    }

    [Fact]
    public void Programs_do_not_share_their_memory()
    {
        _mutes.Mute("music", [On("m", "game", true, true)]);
        Assert.Equal(["a"], Unmute(On("a", "game", true, true)));
    }
}
