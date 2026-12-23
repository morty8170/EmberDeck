using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>A slow or failing part of the regular update gives its fallback instead of stopping the update, is logged
/// (W for a time-out, E for an error), counts as old after three misses in a row and is fine again after one success.</summary>
[Collection("AppPaths")]
public sealed class PollGuardTests
{
    [Fact]
    public void DriveSizesAreShownBeforeTheSlowDetails()
    {
        JsonNode? preview = null;
        // The callback ends the read, so no slow Windows query runs in this test.
        Assert.Throws<OperationCanceledException>(() => new StorageService().Read([], shown => { preview = JsonOptions.Node(shown); throw new OperationCanceledException(); }));
        Assert.True(preview!["loading"]!.GetValue<bool>());
        Assert.NotEmpty(preview["drives"]!.AsArray());
    }

    [Fact]
    public async Task ADriveReadFromAnEarlierShowingIsNotTheFirstResultOfTheNextOne()
    {
        var reads = new List<TaskCompletionSource<int>>();
        Task<int> Start() { reads.Add(new()); return reads[^1].Task; }
        var read = new DemandRead<int>();
        read.Open(Start);
        var first = read.Current(Start);
        Assert.Single(reads); // the update shares the read the opening started
        read.Taken(first); // took too long: still running, nothing taken
        Assert.Same(first, read.Current(Start));
        // The view closes, then the read finishes: nobody has taken it.
        reads[0].SetResult(1);
        read.Open(Start);
        Assert.Equal(2, reads.Count);
        Assert.False(read.Is(first));
        reads[1].SetResult(2);
        var second = read.Current(Start);
        Assert.Equal(2, await second);
        read.Taken(second);
        Assert.NotSame(second, read.Current(Start));
        Assert.Equal(3, reads.Count);
        // Opened again while a read still runs: shared, never two at once.
        read.Open(Start);
        Assert.Equal(3, reads.Count);
    }

    private static JsonObject[] Lines(string area) => File.Exists(AppPaths.FilePath("emberdeck.log"))
        ? File.ReadAllLines(AppPaths.FilePath("emberdeck.log")).Where(l => l.Contains($"\"area\":\"{area}\"", StringComparison.Ordinal)).Select(l => JsonNode.Parse(l)!.AsObject()).ToArray()
        : [];
    private static string Part() => "test" + Guid.NewGuid().ToString("N")[..8];

    [Fact]
    public async Task A_part_in_time_gives_its_value()
    {
        var guard = new PollGuard(TimeSpan.FromSeconds(5));
        Assert.Equal(5, await guard.BoundedAsync("quick", Task.FromResult(5), 0));
        Assert.False(guard.Stale("quick"));
        Assert.Equal(TimeSpan.FromSeconds(8), PollGuard.PartLimit);
    }

    [Fact]
    public async Task A_hanging_part_gives_the_fallback_counts_as_old_after_three_misses_and_its_run_is_reused()
    {
        var guard = new PollGuard(TimeSpan.FromMilliseconds(30));
        var part = Part();
        var hanging = new TaskCompletionSource<int>();
        Assert.Equal(-1, await guard.BoundedAsync(part, hanging.Task, -1));
        Assert.Equal(-1, await guard.BoundedAsync(part, hanging.Task, -1));
        Assert.False(guard.Stale(part));
        Assert.Equal(-1, await guard.BoundedAsync(part, hanging.Task, -1));
        Assert.True(guard.Stale(part));
        // The same run finishes later: the next update takes its value and the part is current again.
        hanging.SetResult(7);
        Assert.Equal(7, await guard.BoundedAsync(part, hanging.Task, -1));
        Assert.False(guard.Stale(part));
        // Logged as a warning, once (repeats within 10 minutes are counted, not written).
        var lines = Lines("poll-slow-" + part);
        Assert.Single(lines);
        Assert.Equal("W", lines[0]["lvl"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_part_that_throws_gives_the_fallback_and_is_logged_as_an_error()
    {
        var guard = new PollGuard(TimeSpan.FromSeconds(5));
        var part = Part();
        Assert.Equal("last", await guard.BoundedAsync(part, Task.FromException<string>(new IOException("device gone")), "last"));
        var lines = Lines("poll-fail-" + part);
        Assert.Single(lines);
        Assert.Equal("E", lines[0]["lvl"]!.GetValue<string>());
        Assert.Equal("IOException", lines[0]["type"]!.GetValue<string>());
    }

    [Fact]
    public void Quick_parts_never_end_the_update_but_out_of_memory_is_not_hidden()
    {
        var part = Part();
        Assert.Equal("fallback", PollGuard.Try<string>(part, () => throw new InvalidOperationException("broken"), "fallback"));
        PollGuard.Try(part + "-action", () => throw new InvalidOperationException("broken"));
        Assert.Single(Lines("poll-fail-" + part));
        Assert.Single(Lines("poll-fail-" + part + "-action"));
        Assert.Throws<OutOfMemoryException>(() => PollGuard.Try<int>(part, () => throw new OutOfMemoryException(), 0));
    }
}
