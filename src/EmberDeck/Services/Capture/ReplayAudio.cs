using System.Collections.Concurrent;
using System.Runtime.InteropServices;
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
/// <remarks>Opening an output can take long, so everything happens on one thread that nobody waits for.</remarks>
internal sealed class ReplayAudio : IDisposable
{
    /// <summary>Windows hands a packet over a little after it was played. Without one for so long, silence follows.</summary>
    private const long Behind = 200 * TimeSpan.TicksPerMillisecond;
    /// <summary>At a tap: how long sound from before it may still arrive.</summary>
    private const long Late = 60 * TimeSpan.TicksPerMillisecond;
    /// <summary>About ten seconds. More piles up only when opening an output hangs; the gap becomes silence.</summary>
    private const int MostWaiting = 1000;

    private readonly ISoundOutputs _outputs;
    private readonly Action _lost;
    private readonly long _retry;
    private readonly AacEncoder _encoder;
    private readonly SoundTrack _track;
    private readonly Thread _thread;
    private readonly AutoResetEvent _wake = new(false);
    private readonly ManualResetEventSlim _finished = new();
    private readonly ConcurrentQueue<(byte[] Pcm, long? Time, bool Silent)> _packets = new();
    private readonly Lock _gate = new();
    private readonly List<(long Until, TaskCompletionSource Done)> _taps = [];
    private volatile bool _changed, _stop;
    private bool _over;
    /// <summary>Counts the opened outputs; what an old one still sends is left out.</summary>
    private volatile int _number;
    private volatile int _endedNumber;
    private ISoundSource? _source;
    private string? _id;
    private long _nextTry;
    private bool _saidLost;

    /// <summary>Begins at once. Media Foundation has to be started.</summary>
    /// <param name="start">The time of the first sample. Pictures start then as well.</param>
    /// <param name="lost">There is only silence from now on. Said once until sound is back; for the log, a clip works all the same.</param>
    public ReplayAudio(ReplayRing ring, ISoundOutputs outputs, long start, Action lost, TimeSpan? retry = null)
    {
        (_outputs, _lost, _retry) = (outputs, lost, (retry ?? TimeSpan.FromSeconds(3)).Ticks);
        _encoder = new AacEncoder(start, ring.Add);
        _track = new SoundTrack(start, _encoder.Write);
        _thread = new Thread(Run) { IsBackground = true, Name = "EmberDeck replay audio", Priority = ThreadPriority.AboveNormal };
        _thread.SetApartmentState(ApartmentState.MTA);
        _thread.Start();
    }

    /// <summary>What the file needs to know about the sound; also after <see cref="Dispose"/>.</summary>
    public MfObjects.MediaType Type => _encoder.Type;

    /// <summary>Windows may play on another output now. Cheap when it does not.</summary>
    public void DeviceChanged() { _changed = true; Wake(); }

    /// <summary>Done when the ring holds the sound up to this time, with silence where none came: about a tenth of a second later,
    /// because the encoder looks ahead. At a tap, before the cut.</summary>
    public Task CompleteAsync(long until)
    {
        var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_gate)
        {
            if (_over) return Task.CompletedTask;
            _taps.Add((until + AacEncoder.HeldBack, done));
        }
        Wake();
        return done.Task;
    }
    private void Wake() => _wake.Set();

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
                Follow();
                while (_packets.TryDequeue(out var packet)) _track.Packet(packet.Pcm, packet.Time, packet.Silent);
                var now = SynchApi.Now;
                _track.SilenceUntil(now - Behind);
                Answer(now);
            }
        }
        catch (Exception ex) { Log.Error("capture-sound", ex); _lost(); } // the pictures go on
        finally
        {
            _number++; // nothing that still arrives counts
            lock (_gate) { _over = true; foreach (var (_, done) in _taps) done.TrySetResult(); _taps.Clear(); }
            _encoder.Dispose();
            _finished.Set();
            Close(); // last: Windows' recorder takes a quarter of a second when nothing plays
        }
    }

    private void Answer(long now)
    {
        lock (_gate)
            for (var i = _taps.Count - 1; i >= 0; i--)
            {
                var (until, done) = _taps[i];
                if (_track.At < until && now < until + (_source == null ? 0 : Late)) continue;
                _track.SilenceUntil(until);
                _taps.RemoveAt(i);
                done.TrySetResult();
            }
    }

    /// <summary>Keeps the output open that Windows plays on.</summary>
    private void Follow()
    {
        if (_source != null && _endedNumber == _number) { Close(); _nextTry = 0; }
        if (_changed)
        {
            _changed = false;
            _nextTry = 0;
            if (_source != null && Current() != _id) Close();
        }
        if (_source != null || SynchApi.Now < _nextTry) return;
        var id = Current();
        if (id != null && Open(id)) { _saidLost = false; return; }
        _nextTry = SynchApi.Now + _retry;
        if (_saidLost) return;
        _saidLost = true;
        _lost();
    }
    private string? Current()
    {
        try { return _outputs.Current(); }
        catch (Exception ex) when (AudioService.SessionGone(ex)) { return null; }
    }
    private bool Open(string id)
    {
        var number = ++_number;
        try
        {
            _source = _outputs.Open(id, (pcm, time, silent) =>
            {
                if (pcm.Length == 0 || number != _number || _packets.Count > MostWaiting) return;
                _packets.Enqueue((silent ? new byte[pcm.Length] : pcm.ToArray(), time, silent));
                Wake();
            }, ex =>
            {
                if (number != _number) return; // closed by us
                if (ex != null) Log.Swallow("capture-sound-ended", ex);
                _endedNumber = number;
                Wake();
            });
            _id = id;
            return true;
        }
        catch (Exception ex) when (AudioService.SessionGone(ex) || ex is NotSupportedException or UnauthorizedAccessException)
        {
            if (!_saidLost) Log.Swallow("capture-sound-open", ex);
            return false;
        }
    }
    private void Close()
    {
        var source = _source;
        (_source, _id) = (null, null);
        _number++; // from here on nothing of it counts
        try { source?.Dispose(); }
        catch (Exception ex) { Log.Swallow("capture-sound-close", ex); } // it was gone already; also the last thing the thread does, so nothing may escape
    }

    /// <summary>Ends it: afterwards nothing is taken or written any more, and the output is closed a moment later. What is in the ring
    /// stays there. An output that hangs costs two seconds; the thread then ends with it.</summary>
    public void Dispose()
    {
        if (_stop) return;
        _stop = true;
        Wake();
        _finished.Wait(TimeSpan.FromSeconds(2));
    }
}
