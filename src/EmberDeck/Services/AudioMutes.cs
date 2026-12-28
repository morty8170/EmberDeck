namespace EmberDeck.Services;

/// <summary>
/// Mute and unmute of a program with several sessions. Remembers, by program and output and only in memory, where
/// EmberDeck muted it and where it was muted before (another tool, on purpose), so one tap brings back what the first
/// one took and nothing else. Not by session: every new stream has a new id and inherits the mute from Windows.
/// </summary>
internal sealed class AudioMutes
{
    private readonly Lock _gate = new();
    /// <summary>True: the program was muted on this output before EmberDeck muted it. False: EmberDeck did it.</summary>
    private readonly Dictionary<(string Program, string Output), bool> _before = [];

    /// <summary>EmberDeck is about to mute these sessions of the program.</summary>
    public void Mute(string program, IReadOnlyList<AudioSessionView> sessions)
    {
        lock (_gate)
            foreach (var output in sessions.GroupBy(s => s.Output))
            {
                var muted = output.All(s => s.Mute);
                // Muted by EmberDeck already: a second tap does not make it somebody else's.
                if (muted && _before.TryGetValue((program, output.Key), out var before) && !before) continue;
                _before[(program, output.Key)] = muted;
            }
    }

    /// <summary>The sessions an unmute reaches: those with a running stream, except where the program was muted before (if
    /// that leaves none, all running ones), and the idle ones EmberDeck muted. Does nothing run and is nothing remembered:
    /// those on the usual outputs, else all.</summary>
    public IReadOnlyList<string> Unmute(string program, IReadOnlyList<AudioSessionView> sessions, Func<IReadOnlyList<string>> usual)
    {
        lock (_gate)
        {
            // Somebody opened it there meanwhile: no longer muted on purpose.
            foreach (var output in sessions.GroupBy(s => s.Output).Where(o => o.Any(s => !s.Mute)))
                if (_before.GetValueOrDefault((program, output.Key))) _before.Remove((program, output.Key));
            var running = sessions.Where(s => s.Running).ToList();
            var wanted = running.Where(s => !_before.GetValueOrDefault((program, s.Output))).ToList();
            var idle = sessions.Where(s => !s.Running && _before.TryGetValue((program, s.Output), out var before) && !before).ToList();
            foreach (var key in _before.Where(m => m.Key.Program == program && !m.Value).Select(m => m.Key).ToList()) _before.Remove(key);
            if (running.Count > 0) return [.. (wanted.Count > 0 ? wanted : running).Concat(idle).Select(s => s.Id)];
            if (idle.Count > 0) return [.. idle.Select(s => s.Id)];
            var outputs = usual();
            var there = sessions.Where(s => outputs.Contains(s.Output)).ToList();
            return [.. (there.Count > 0 ? there : sessions).Select(s => s.Id)];
        }
    }
}
