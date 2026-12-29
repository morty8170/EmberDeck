using System.Collections.Concurrent;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Services.Capture;

/// <summary>Sound as it was played: 16-bit stereo at <see cref="SoundTrack.Rate"/>. The span must not be kept.</summary>
/// <param name="time">When its first sample was played (performance counter in units of 100 ns); null when Windows does not know.</param>
/// <param name="silent">The bytes mean nothing, it is silence.</param>
internal delegate void SoundPacket(ReadOnlySpan<byte> pcm, long? time, bool silent);

/// <summary>An output that is being listened to. Disposing ends that; nothing is called afterwards for long.</summary>
internal interface ISoundSource : IDisposable;

/// <summary>The PC's sound outputs.</summary>
internal interface ISoundOutputs
{
    /// <summary>The one Windows plays on right now; null when there is none.</summary>
    string? Current();
    /// <param name="packet">Called on a thread of the output. Must return at once.</param>
    /// <param name="ended">The output is gone, with the reason if there is one.</param>
    ISoundSource Open(string id, SoundPacket packet, Action<Exception?> ended);
}

/// <summary>The sound of the kept seconds: what the PC plays, put onto the clock of the pictures, silence where nothing plays,
/// encoded into a ring of its own. No output, one in exclusive use or a new one never stop it: there is silence until it goes on.</summary>
/// <remarks>Two threads. One puts the sound together, encodes it and answers taps; it never touches an output. Opening and closing
/// one can take seconds (a headset that connects) or hang, so that happens on the other, which nobody waits for.</remarks>
internal sealed class ReplayAudio : IDisposable
{
    /// <summary>Windows hands a packet over a little after it was played. Without one for so long, silence follows.</summary>
    private const long Behind = 200 * TimeSpan.TicksPerMillisecond;
    /// <summary>The same while something plays, and at a tap: then the next packet is on its way, only the PC gives nobody a turn (a game).
    /// Silence in its place would be the end of the clip, so a tap rather waits half a second longer.</summary>
    private const long Playing = 600 * TimeSpan.TicksPerMillisecond;
    /// <summary>At a tap while nothing plays: how long sound from before it may still arrive.</summary>
    private const long Late = 60 * TimeSpan.TicksPerMillisecond;
    /// <summary>About ten seconds. More piles up only when this program is held up for so long; the gap becomes silence.</summary>
    private const int MostWaiting = 1000;

    private readonly ISoundOutputs _outputs;
    private readonly Action _lost;
    private readonly long _retry;
    private readonly Func<long> _now;
    private readonly AacEncoder _encoder;
    private readonly SoundTrack _track;
    private readonly AutoResetEvent _wake = new(false), _look = new(false);
    private readonly ManualResetEventSlim _finished = new();
    private readonly ConcurrentQueue<(byte[] Pcm, long? Time, bool Silent)> _packets = new();
    private readonly Lock _gate = new();
    private readonly List<(long Until, TaskCompletionSource Done)> _taps = [];
    private volatile bool _changed, _stop, _open;
    private bool _over;
    /// <summary>Counts the opened outputs; what an old one still sends is left out.</summary>
    private volatile int _number;
    private volatile int _endedNumber;
    /// <summary>When the last packet came.</summary>
    private long _heard = long.MinValue / 2;
    private int _saidLost;
    // Only for the thread of the outputs.
    private ISoundSource? _source;
    /// <summary>The output that was tried last, open or not.</summary>
    private string? _tried;
    private long _openedAt, _nextTry;

    /// <summary>Begins at once. Media Foundation has to be started.</summary>
    /// <param name="start">The time of the first sample. Pictures start then as well.</param>
    /// <param name="lost">There is only silence from now on. Said once until there was sound for a while; for the log, a clip works all
    /// the same.</param>
    /// <param name="retry">The pause before an output is tried again that could not be opened or did not last even that long.</param>
    /// <param name="clock">What time it is, on the clock of the pictures; a test holds its own.</param>
    public ReplayAudio(ReplayRing ring, ISoundOutputs outputs, long start, Action lost, TimeSpan? retry = null, Func<long>? clock = null)
    {
        (_outputs, _lost, _retry, _now) = (outputs, lost, (retry ?? TimeSpan.FromSeconds(3)).Ticks, clock ?? (() => SynchApi.Now));
        _encoder = new AacEncoder(start, ring.Add);
        _track = new SoundTrack(start, _encoder.Write);
        Begin(Run, "EmberDeck replay audio", ThreadPriority.AboveNormal);
        Begin(Listen, "EmberDeck replay outputs", ThreadPriority.Normal);
    }
    private static void Begin(ThreadStart what, string name, ThreadPriority priority)
    {
        var thread = new Thread(what) { IsBackground = true, Name = name, Priority = priority };
        thread.SetApartmentState(ApartmentState.MTA);
        thread.Start();
    }

    /// <summary>The thread that puts the sound together has ended.</summary>
    internal bool Ended => _finished.IsSet;

    /// <summary>What the file needs to know about the sound; also after <see cref="Dispose"/>.</summary>
    public MfObjects.MediaType Type => _encoder.Type;

    /// <summary>Windows may play on another output now. Cheap when it does not.</summary>
    public void DeviceChanged() { _changed = true; _look.Set(); }

    /// <summary>Done when the ring holds the sound up to this time, with silence where none came: about a tenth of a second later, because the
    /// encoder looks ahead. While something plays it waits for that sound, on a busy PC up to 600 ms after the last packet. At a tap, before
    /// the cut.</summary>
    public Task CompleteAsync(long until)
    {
        var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_gate)
        {
            if (_over) return Task.CompletedTask;
            _taps.Add((until + AacEncoder.HeldBack, done));
        }
        _wake.Set();
        return done.Task;
    }

    private void Run()
    {
        try
        {
            while (!_stop)
            {
                bool tapped;
                lock (_gate) tapped = _taps.Count > 0;
                _wake.WaitOne(tapped ? 5 : 50);
                if (_stop) break;
                // In this order: whatever came up to now lies in the queue and is taken before silence is written. The other way round it would be
                // lost whenever this thread gets no turn in between.
                var now = _now();
                var plays = _open && now - Volatile.Read(ref _heard) < Playing;
                while (_packets.TryDequeue(out var packet)) _track.Packet(packet.Pcm, packet.Time, packet.Silent);
                _track.SilenceUntil(now - (plays ? Playing : Behind));
                Answer(now, plays);
            }
        }
        catch (Exception ex) { Log.Error("capture-sound", ex); Lost(); } // the pictures go on
        finally
        {
            _stop = true; // also after a failure: nobody needs the output any more
            lock (_gate) { _over = true; foreach (var (_, done) in _taps) done.TrySetResult(); _taps.Clear(); }
            _encoder.Dispose();
            _finished.Set();
            _look.Set();
        }
    }

    private void Answer(long now, bool plays)
    {
        lock (_gate)
            for (var i = _taps.Count - 1; i >= 0; i--)
            {
                var (until, done) = _taps[i];
                if (_track.At < until && (plays || now < until + (_open ? Late : 0))) continue;
                _track.SilenceUntil(until);
                _taps.RemoveAt(i);
                done.TrySetResult();
            }
    }

    /// <summary>The thread of the outputs: keeps the one open that Windows plays on.</summary>
    private void Listen()
    {
        while (!_stop)
        {
            try { Follow(); }
            catch (Exception ex) { Log.Error("capture-sound-outputs", ex); _nextTry = _now() + _retry; }
            if (_stop) break;
            _look.WaitOne(_source != null ? Timeout.Infinite : (int)Math.Max(1, (_nextTry - _now()) / TimeSpan.TicksPerMillisecond + 1));
        }
        Close(); // Windows' recorder takes a quarter of a second when nothing plays
    }
    private void Follow()
    {
        if (_source != null && _endedNumber == _number)
        {
            // One that ends as soon as it is open would otherwise be opened again and again without a pause.
            var lasted = Lasted;
            Close();
            _nextTry = lasted ? 0 : _now() + _retry;
            if (!lasted) Lost();
        }
        if (_changed)
        {
            _changed = false;
            // Our own tries are reported as changes, too: only another output is a reason to try at once.
            if (Current() != _tried) { Close(); _nextTry = 0; }
        }
        if (_source != null || _now() < _nextTry) return;
        _tried = Current();
        if (_tried != null && Open(_tried)) return;
        _nextTry = _now() + _retry;
        Lost();
    }
    private bool Lasted => _now() - _openedAt >= _retry;
    private void Lost()
    {
        if (Interlocked.Exchange(ref _saidLost, 1) != 0) return;
        try { _lost(); }
        catch (Exception ex) { Log.Error("capture-sound-lost", ex); } // whoever listens must not end the silence, or EmberDeck
    }

    // Whatever an audio driver throws means the same: no output right now.
    private string? Current()
    {
        try { return _outputs.Current(); }
        catch (Exception ex) { if (_saidLost == 0) Log.Swallow("capture-sound-current", ex); return null; }
    }
    private bool Open(string id)
    {
        var number = ++_number;
        try
        {
            _source = _outputs.Open(id, (pcm, time, silent) =>
            {
                if (_stop || pcm.Length == 0 || number != _number || _packets.Count > MostWaiting) return;
                _packets.Enqueue((silent ? new byte[pcm.Length] : pcm.ToArray(), time, silent));
                Volatile.Write(ref _heard, _now());
                _wake.Set();
            }, ex =>
            {
                if (number != _number) return; // closed by us
                if (ex != null) Log.Swallow("capture-sound-ended", ex);
                _endedNumber = number;
                _look.Set();
            });
            _openedAt = _now();
            _open = true;
            return true;
        }
        catch (Exception ex)
        {
            if (_saidLost == 0) Log.Swallow("capture-sound-open", ex);
            return false;
        }
    }
    private void Close()
    {
        if (_source is not { } source) return;
        if (Lasted) Interlocked.Exchange(ref _saidLost, 0); // there was sound: the next loss is a new one
        (_source, _open) = (null, false);
        _number++; // from here on nothing of it counts
        try { source.Dispose(); }
        catch (Exception ex) { Log.Swallow("capture-sound-close", ex); } // it was gone already
    }

    /// <summary>Ends it: afterwards nothing is taken or written any more, and the output is closed a moment later, or whenever it
    /// answers again. What is in the ring stays there.</summary>
    public void Dispose()
    {
        _stop = true;
        _wake.Set(); _look.Set();
        _finished.Wait(TimeSpan.FromSeconds(2));
    }
}
