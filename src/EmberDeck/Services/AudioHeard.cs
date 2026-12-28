namespace EmberDeck.Services;

/// <summary>
/// Which programs a person hears, for the mixer's "Nur Wichtiges": made a sound just now or a few minutes ago, or is in a
/// call. A running stream is no sign of that (launchers and browsers keep silent ones open for hours), a level is. Fed
/// by <see cref="AudioListening"/>; pure, with its own clock. Remembered per program, not per session: the next song,
/// another tab or another output is no new start. Nothing is recorded or stored: a level becomes "sound or not" and is
/// forgotten at once, and after a restart there is no memory. Thread-safe.
/// </summary>
/// <param name="clock">Time that only runs forwards (not the PC's clock, which can be set).</param>
internal sealed class AudioHeard(Func<TimeSpan> clock)
{
    /// <summary>Start values for a trial. A program is heard after sound in <see cref="Seconds"/> different seconds
    /// <see cref="Within"/> this time, so a single ping never counts; then "now" for <see cref="NowFor"/> after its last
    /// sound and "recent" until <see cref="HeardFor"/>. A microphone in use for <see cref="CallAfter"/> is a call.</summary>
    internal static readonly TimeSpan HeardFor = TimeSpan.FromMinutes(5), NowFor = TimeSpan.FromSeconds(30), Within = TimeSpan.FromSeconds(20), CallAfter = TimeSpan.FromSeconds(10);
    internal const int Seconds = 4;
    /// <summary>-60 dB.</summary>
    private const float Threshold = 0.001f;
    /// <summary>Below this a volume is shown as 0 %.</summary>
    internal const float Zero = 0.005f;

    /// <summary>A playback session with a running stream.</summary>
    internal readonly record struct Stream(string Program, string Output, string Session);
    /// <summary>"now", "recent" or null; whether the program uses a microphone in a call; its session heard last.</summary>
    internal readonly record struct Sound(string? Heard, bool Mic, string? Lead);

    private sealed class Memory
    {
        /// <summary>Different seconds with sound, until the program counts as heard.</summary>
        public readonly List<long> Sounds = [];
        /// <summary>The last sound (or moment in a call) of a program that counts as heard.</summary>
        public TimeSpan? Last;
        public TimeSpan? MicrophoneSince;
        public IReadOnlyList<Stream> Playing = [];
        /// <summary>The person silenced it in EmberDeck: its processes then, and when. Null: not, or no longer.</summary>
        public (IReadOnlyCollection<int> Processes, TimeSpan At)? Silenced;
        public string? Lead;
        public Sound Told;
    }

    private readonly Lock _gate = new();
    private readonly Dictionary<string, Memory> _programs = new(StringComparer.Ordinal);

    /// <summary>Whether a person hears it: a level above -60 dB of a session that is neither muted nor at 0 % (Windows does
    /// not say whether it takes the level before or after those).</summary>
    public static bool Audible(float peak, float volume, bool mute) => peak > Threshold && !mute && volume >= Zero;

    /// <summary>All playback sessions with a running stream now, and the programs with a running microphone session.</summary>
    public void Streams(IReadOnlyCollection<Stream> playing, IReadOnlyCollection<string> microphones)
    {
        lock (_gate)
        {
            var now = clock();
            var byProgram = playing.GroupBy(s => s.Program, StringComparer.Ordinal).ToDictionary(g => g.Key, g => (IReadOnlyList<Stream>)[.. g], StringComparer.Ordinal);
            // The session heard last counts for another program from now on (it was taken for a part of the launcher that
            // started it, and is the game): what was heard goes with it, or the silent launcher would stay for minutes.
            foreach (var (program, streams) in byProgram)
                if (_programs.FirstOrDefault(p => p.Key != program && streams.Any(s => s.Session == p.Value.Lead)) is { Key: { } other, Value: { } memory })
                {
                    _programs.Remove(other); _programs[program] = memory;
                    memory.Told = default;
                }
            foreach (var program in byProgram.Keys.Concat(microphones)) _ = Of(program);
            foreach (var (program, memory) in _programs)
            {
                // A call that ends here was heard until this moment.
                if (Call(memory, now)) memory.Last = now;
                memory.MicrophoneSince = microphones.Contains(program) ? memory.MicrophoneSince ?? now : null;
                memory.Playing = byProgram.GetValueOrDefault(program) ?? [];
            }
        }
    }

    /// <summary>One look at the level of a running session.</summary>
    public void Reading(string program, string session, bool audible)
    {
        if (!audible) return;
        lock (_gate)
        {
            var now = clock();
            var memory = Of(program);
            var heard = Heard(memory, now) != null;
            memory.Silenced = null;
            if (memory.Lead != session && !memory.Playing.Any(s => s.Session == memory.Lead)) memory.Lead = session;
            if (heard) { memory.Last = now; return; }
            var second = (long)Math.Floor(now.TotalSeconds);
            if (memory.Sounds.Count == 0 || memory.Sounds[^1] != second) memory.Sounds.Add(second);
            memory.Sounds.RemoveAll(s => s <= second - (long)Within.TotalSeconds);
            if (memory.Sounds.Count < Seconds) return;
            memory.Sounds.Clear();
            memory.Last = now;
        }
    }

    /// <summary>The time of this clock, for <see cref="SilencedBefore"/>.</summary>
    public TimeSpan Now => clock();

    /// <summary>The person muted the program in EmberDeck or pulled it to 0 %. It stays "recent" until it is audible,
    /// <see cref="Opened"/> or <see cref="Ended"/>, whatever its streams do (the next video, another output): who muted it on
    /// the card finds it there to unmute it. Only a program that was heard gets this right.</summary>
    public void Silenced(string program, IReadOnlyCollection<int> processes)
    {
        lock (_gate)
            if (_programs.TryGetValue(program, out var memory) && Heard(memory, clock()) != null) memory.Silenced = (processes, clock());
    }
    /// <summary>No longer silenced, although nothing sounds yet: from here on like something that was heard a moment ago.</summary>
    public void Opened(string program)
    {
        lock (_gate)
        {
            if (!_programs.TryGetValue(program, out var memory) || memory.Silenced == null) return;
            var last = clock() - NowFor - TimeSpan.FromMilliseconds(1);
            memory.Silenced = null;
            if (memory.Last < last) memory.Last = last;
        }
    }
    /// <summary>The silenced program goes on in these processes.</summary>
    public void RunsIn(string program, IReadOnlyCollection<int> processes)
    {
        lock (_gate) if (_programs.TryGetValue(program, out var memory) && memory.Silenced is { } silenced) memory.Silenced = (processes, silenced.At);
    }
    /// <summary>The silenced program was closed: started again, it does not come back by itself.</summary>
    public void Ended(string program) { lock (_gate) if (_programs.TryGetValue(program, out var memory)) memory.Silenced = null; }
    /// <summary>The programs silenced before <paramref name="seen"/>; a look at Windows from that moment says nothing about
    /// the ones silenced since.</summary>
    public IReadOnlyList<(string Program, IReadOnlyCollection<int> Processes)> SilencedBefore(TimeSpan seen)
    {
        lock (_gate) return [.. _programs.Where(p => p.Value.Silenced?.At <= seen).Select(p => (p.Key, p.Value.Silenced!.Value.Processes))];
    }

    public Sound State(string program)
    {
        lock (_gate) return _programs.TryGetValue(program, out var memory) ? StateOf(memory, clock()) : default;
    }

    /// <summary>Time until the state of a program changes although nothing happens (now, recently, not any more; a call after
    /// its first seconds), or null.</summary>
    public TimeSpan? NextChange
    {
        get
        {
            lock (_gate)
            {
                var now = clock();
                // "At most 30 s ago" still holds at 30 s: the change is just after it.
                var moments = _programs.Values.SelectMany(m => new[]
                {
                    Call(m, now) ? null : m.Last + NowFor + TimeSpan.FromMilliseconds(1),
                    Call(m, now) || m.Silenced != null ? null : m.Last + HeardFor + TimeSpan.FromMilliseconds(1),
                    m.Playing.Count > 0 ? m.MicrophoneSince + CallAfter : null,
                }).Where(at => at > now).ToList();
                return moments.Count == 0 ? null : moments.Min()! - now;
            }
        }
    }

    /// <summary>Whether any program's state differs from the last time this was asked.</summary>
    public bool Moved()
    {
        lock (_gate)
        {
            var now = clock();
            var moved = false;
            foreach (var (program, memory) in _programs.ToArray())
            {
                var state = StateOf(memory, now);
                if (state != memory.Told) { memory.Told = state; moved = true; }
                // Never heard and nothing runs: forgotten. One with a leading session stays (its volume must not jump).
                if (state == default && memory.Playing.Count == 0 && memory.MicrophoneSince == null) _programs.Remove(program);
            }
            return moved;
        }
    }

    private Memory Of(string program)
    {
        if (!_programs.TryGetValue(program, out var memory)) _programs[program] = memory = new Memory();
        return memory;
    }
    private static bool Call(Memory memory, TimeSpan now) => memory.Playing.Count > 0 && memory.MicrophoneSince is { } since && now - since >= CallAfter;
    private static string? Heard(Memory memory, TimeSpan now) =>
        Call(memory, now) || now - memory.Last <= NowFor ? "now" : now - memory.Last <= HeardFor || memory.Silenced != null ? "recent" : null;
    private static Sound StateOf(Memory memory, TimeSpan now) => new(Heard(memory, now), Call(memory, now), memory.Lead);
}
