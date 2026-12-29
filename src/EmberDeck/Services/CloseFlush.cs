namespace EmberDeck.Services;

/// <summary>
/// Closing the window waits briefly for the interface to save what it still holds back (a note typed a moment ago, a
/// setting changed just now; the interface saves 0.45 s after the last change, notes after 0.7 s). The host sends the
/// event "flush", the interface saves and answers with "profile.flushed"; the window closes on the answer or after
/// <see cref="Wait"/> at the latest. Every way of closing goes through Window.Closing: the quit button, the tray icon,
/// an update or the uninstaller (polite WM_CLOSE) and Alt+F4.
/// </summary>
/// <param name="time">The timer of <see cref="Wait"/> (tests bring their own).</param>
public sealed class CloseFlush(TimeProvider? time = null)
{
    public static readonly TimeSpan Wait = TimeSpan.FromSeconds(1.5);
    private TaskCompletionSource? _pending;
    private bool _done;

    /// <summary>Called from Closing. True: cancel this close; <paramref name="wait"/> is set for the first request (send
    /// "flush", await it, then close again) and null while one is already running. False: close now (already asked,
    /// or <paramref name="canAsk"/> is false because there is no interface to ask).</summary>
    public bool Begin(bool canAsk, out Task? wait)
    {
        wait = null;
        if (_done || !canAsk) return false;
        if (_pending != null) return true;
        _pending = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        wait = Finish(_pending.Task);
        return true;
    }

    /// <summary>The interface has saved ("profile.flushed").</summary>
    public void Answered() => _pending?.TrySetResult();

    private async Task Finish(Task answered)
    {
        await Task.WhenAny(answered, Task.Delay(Wait, time ?? TimeProvider.System));
        _done = true;
    }
}
