namespace EmberDeck.Services.Capture;

/// <summary>When a new state goes out to the interface: at once, because a tap wants its picture now, but never more than four
/// times within a second. What comes in between goes out together as soon as there is room again. Any thread.</summary>
/// <param name="send">Sends the state as it is at that moment. Called without a lock.</param>
internal sealed class CapturePace(Action send, TimeProvider clock) : IDisposable
{
    public const int Most = 4;
    public static readonly TimeSpan Within = TimeSpan.FromSeconds(1);
    private readonly object _gate = new();
    /// <summary>When the last ones went out, by the clock that never jumps.</summary>
    private readonly Queue<long> _sent = new();
    private ITimer? _timer;
    private bool _waits, _ended;

    public void Signal()
    {
        lock (_gate)
        {
            if (_waits || _ended) return;
            var now = clock.GetTimestamp();
            while (_sent.Count > 0 && clock.GetElapsedTime(_sent.Peek(), now) >= Within) _sent.Dequeue();
            if (_sent.Count >= Most)
            {
                _waits = true;
                _timer?.Dispose();
                _timer = clock.CreateTimer(_ => Late(), null, Within - clock.GetElapsedTime(_sent.Peek(), now), Timeout.InfiniteTimeSpan);
                return;
            }
            _sent.Enqueue(now);
        }
        send();
    }

    private void Late()
    {
        lock (_gate) _waits = false;
        Signal(); // looks again: a timer may be a moment early
    }

    public void Dispose()
    {
        lock (_gate) { _ended = true; _timer?.Dispose(); _timer = null; }
    }
}
