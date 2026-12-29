using System.Diagnostics;

namespace EmberDeck.Tests;

/// <summary>
/// How long a test waits for something that must come before it calls it hung. No measurement: the wait ends as soon as it is
/// there, and only a real hang uses the time up. So it is far above what a busy PC needs (GitHub's machine, a second suite
/// beside this one, a thread pool whose few threads are taken); limits of one to five seconds failed there although the app
/// was right. A test about a time limit of the app steps the time itself (<see cref="SteppedTime"/>).
/// </summary>
internal static class Hang
{
    public static readonly TimeSpan Limit = TimeSpan.FromSeconds(60);

    public static async Task Until(Func<bool> condition, string what = "condition")
    {
        var watch = Stopwatch.StartNew();
        while (!condition())
        {
            if (watch.Elapsed > Limit) Assert.Fail("Timed out waiting for: " + what);
            await Task.Delay(10);
        }
    }
}
