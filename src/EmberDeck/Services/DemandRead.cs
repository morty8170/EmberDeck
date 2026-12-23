namespace EmberDeck.Services;

/// <summary>One read at a time for data that is only collected while something shows it. A read that takes longer than an
/// update keeps running and is shared; its result is taken once. A result that finished after the view was closed belongs
/// to that earlier showing: the next showing starts a new read instead of opening with old values.</summary>
internal sealed class DemandRead<T>
{
    private Task<T>? _task;

    /// <summary>The view opens: a read that is still running is shared, a finished one from before is dropped.</summary>
    public void Open(Func<Task<T>> start) { if (_task is not { IsCompleted: false }) _task = start(); }

    /// <summary>The running or finished read nobody has taken yet, or a new one.</summary>
    public Task<T> Current(Func<Task<T>> start) => _task ??= start();

    /// <summary>The update is done with <paramref name="task"/>: once finished, the next one starts a new read.</summary>
    public void Taken(Task<T> task) { if (task.IsCompleted && ReferenceEquals(_task, task)) _task = null; }

    public bool Is(Task<T>? task) => task != null && ReferenceEquals(_task, task);
}
