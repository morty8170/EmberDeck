using System.Diagnostics;

namespace EmberDeck.Services;

/// <summary>
/// One list of running processes per update, shared by the activity reader and game detection (before, each
/// enumerated every process on its own, every 2 and 3 seconds). Image path and start time of a process never change,
/// so game detection opens only processes it has not seen yet (<see cref="ImageCache"/>).
/// </summary>
internal static class ProcessList
{
    internal sealed record Entry(int Pid, string Name);

    /// <summary>Shorter than the 2-second update, so every update sees a fresh list, but reads within one update share it.</summary>
    internal static readonly TimeSpan MaxAge = TimeSpan.FromSeconds(1.5);
    private static readonly object Gate = new();
    private static Entry[] _last = [];
    private static DateTimeOffset _at;

    public static Entry[] Current() => Current(Enumerate, DateTimeOffset.UtcNow);

    /// <summary>A list at most <paramref name="maxAge"/> old: the activity reader takes the one game detection read in
    /// the last seconds instead of enumerating every process again.</summary>
    public static Entry[] Recent(TimeSpan maxAge) => Current(Enumerate, DateTimeOffset.UtcNow, maxAge);

    internal static Entry[] Current(Func<Entry[]> enumerate, DateTimeOffset now, TimeSpan? maxAge = null)
    {
        lock (Gate)
        {
            if (_at != default && now >= _at && now - _at < (maxAge ?? MaxAge)) return _last;
            _last = enumerate();
            _at = now;
            return _last;
        }
    }

    /// <summary>Forgets the shared list (tests).</summary>
    internal static void Reset() { lock (Gate) { _last = []; _at = default; } }

    private static Entry[] Enumerate()
    {
        var list = new List<Entry>();
        foreach (var process in Process.GetProcesses())
            using (process)
            {
                // A process that ended during the enumeration has no name any more.
                try { list.Add(new Entry(process.Id, process.ProcessName)); }
                catch (InvalidOperationException) { }
            }
        return [.. list];
    }
}

/// <summary>Image path and start time per process id. A known id with the same name is the same process (the list is
/// read every few seconds and ids that disappear are forgotten at once), so only new processes are opened. A process
/// that cannot be opened (protected, other user) is remembered as such and not opened again.</summary>
internal sealed class ImageCache(Func<int, (string? Path, long Created)> open)
{
    private readonly Dictionary<int, (string Name, string? Path, long Created)> _known = [];

    public (string? Path, long Created) Get(int pid, string name)
    {
        if (_known.TryGetValue(pid, out var known) && known.Name == name) return (known.Path, known.Created);
        var (path, created) = open(pid);
        _known[pid] = (name, path, created);
        return (path, created);
    }

    /// <summary>Drops every process id that is not in <paramref name="alive"/> (it may be reused by a new process).</summary>
    public void Keep(IReadOnlyCollection<int> alive)
    {
        var set = alive as HashSet<int> ?? [.. alive];
        foreach (var pid in _known.Keys.Where(pid => !set.Contains(pid)).ToArray()) _known.Remove(pid);
    }

    internal int Count => _known.Count;
}
