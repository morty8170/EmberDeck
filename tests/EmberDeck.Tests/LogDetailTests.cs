using System.Runtime.CompilerServices;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>Log lines say where an error came from and which command failed, without paths or values; a push that
/// arrives during an update is not overwritten by the older value the update read.</summary>
public sealed class LogDetailTests
{
    [MethodImpl(MethodImplOptions.NoInlining)]
    private static void Thrower() => throw new InvalidOperationException("hidden value D:\\data");
    [MethodImpl(MethodImplOptions.NoInlining)]
    private static async Task ThrowerAsync() { await Task.Yield(); throw new IOException("x"); }

    [Fact]
    public async Task The_origin_names_type_and_method_only()
    {
        var error = Record.Exception(Thrower)!;
        var at = Log.Origin(error);
        Assert.NotNull(at);
        Assert.StartsWith("LogDetailTests.Thrower", at);
        Assert.DoesNotContain("\\", at);
        Assert.DoesNotContain("hidden", at);
        Assert.DoesNotContain(":line", at);
        var asyncError = await Record.ExceptionAsync(ThrowerAsync);
        Assert.StartsWith("LogDetailTests.ThrowerAsync", Log.Origin(asyncError!));
        // Never thrown: no origin, and the line is still written.
        Assert.Null(Log.Origin(new InvalidOperationException()));
    }

    [Fact]
    public void Only_command_shaped_names_reach_the_log()
    {
        Assert.Equal("games.cover", BridgeDispatcher.CommandName("games.cover", new IOException()));
        Assert.Equal("unbekannt", BridgeDispatcher.CommandName("games.cover", new InvalidOperationException("Unbekannte EmberDeck-Aktion.")));
        Assert.Equal("unbekannt", BridgeDispatcher.CommandName("D:\\data\\file.txt", new IOException()));
        Assert.Equal("unbekannt", BridgeDispatcher.CommandName("hello world", new IOException()));
        Assert.Equal("unbekannt", BridgeDispatcher.CommandName(null, new IOException()));
    }

    [Fact]
    public void A_push_during_an_update_wins_over_the_value_the_update_read()
    {
        var snapshot = new System.Text.Json.Nodes.JsonObject { ["media"] = "new track", ["audio"] = "pushed before" };
        var state = new System.Text.Json.Nodes.JsonObject { ["media"] = "old track", ["audio"] = "read now", ["sensors"] = 1 };
        var patchedAt = new Dictionary<string, long> { ["media"] = 6, ["audio"] = 4 };
        StatePublisher.KeepNewerPatches(state, snapshot, patchedAt, since: 5);
        Assert.Equal("new track", state["media"]!.GetValue<string>());
        Assert.Equal("read now", state["audio"]!.GetValue<string>());
        Assert.Equal(1, state["sensors"]!.GetValue<int>());
    }
}
