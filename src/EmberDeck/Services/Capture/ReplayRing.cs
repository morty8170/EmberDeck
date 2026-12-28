using System.Buffers;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Services.Capture;

/// <summary>One encoded picture or piece of sound in memory outside the .NET heap. Readable as long as the cut it came from
/// is not disposed; afterwards reading throws.</summary>
/// <param name="Time">Performance counter in units of 100 ns.</param>
/// <param name="Key">A picture that needs none before it.</param>
internal readonly record struct RingItem(NativeBlock Memory, int Offset, int Length, long Time, bool Key)
{
    /// <summary>Hands out the bytes. The span must not be kept.</summary>
    public void Read<TState>(TState state, ReadOnlySpanAction<byte, TState> use) => Memory.Read(Offset, Length, state, use);
}

/// <summary>The last seconds, encoded, in memory only: a chain of blocks of one second, for pictures each with its key frame
/// first. One thread adds; cutting, trimming and dropping are safe from every other one, and none of them holds the lock for
/// longer than it takes to swap references: the encoder would stall.</summary>
/// <param name="pictures">False: sound, where every piece can be the first.</param>
internal sealed class ReplayRing(int seconds, bool pictures) : IDisposable
{
    /// <summary>Memory is taken in pieces of this size. Neighbouring seconds share one, so hardly any of it is wasted.</summary>
    public const int PicturePiece = 256 * 1024, SoundPiece = 32 * 1024;
    /// <summary>Kept beyond the seconds asked for: a clip starts at the key frame before them, up to a second earlier. The sound has
    /// to reach back behind that, also when it is a little ahead of the pictures.</summary>
    private readonly int _spare = pictures ? 1 : 2;
    private readonly int _pieceSize = pictures ? PicturePiece : SoundPiece;

    private readonly Lock _gate = new();
    private readonly List<Block> _blocks = [];
    private readonly Counter _allocated = new();
    private int _seconds = Positive(seconds);
    private static int Positive(int seconds) { ArgumentOutOfRangeException.ThrowIfNegativeOrZero(seconds); return seconds; }
    private Piece? _piece;
    private int _used;
    private bool _disposed;

    /// <summary>The oldest and the newest item; null while there is none.</summary>
    public long? FirstAt { get { lock (_gate) return _blocks.Count > 0 ? _blocks[0].Items[0].Time : null; } }
    public long? LastAt { get { lock (_gate) return _blocks.Count > 0 ? _blocks[^1].Items[^1].Time : null; } }
    /// <summary>Bytes of memory in use, also by cuts that are still being written.</summary>
    public long Allocated => _allocated.Value;

    /// <summary>Copies one item in. Pictures before the first key frame are left out, and so is everything after
    /// <see cref="Dispose"/>.</summary>
    /// <exception cref="InvalidOperationException">The time does not go up: a file made of that could not be played.</exception>
    public void Add(ReadOnlySpan<byte> bytes, long time, bool key = true)
    {
        ArgumentOutOfRangeException.ThrowIfZero(bytes.Length);
        Piece? piece;
        int at;
        lock (_gate)
        {
            if (_disposed || (_blocks.Count == 0 && pictures && !key)) return;
            if (_blocks.Count > 0 && time <= _blocks[^1].Items[^1].Time) throw new InvalidOperationException("The encoder delivers in a wrong order.");
            (piece, at) = _piece != null && _used + bytes.Length <= _piece.Memory.Length ? (_piece, _used) : (null, 0);
            piece?.Hold();
        }
        piece ??= new Piece(Math.Max(bytes.Length, _pieceSize), _allocated);
        try
        {
            piece.Memory.Write(at, bytes); // only this thread writes, and nobody reads behind what was handed out
            lock (_gate)
            {
                if (_disposed) return;
                if (_piece != piece) { _piece?.Release(); _piece = piece; piece.Hold(); }
                _used = at + bytes.Length;
                if (_blocks.Count == 0 || (pictures ? key : time - _blocks[^1].Items[0].Time >= TimeSpan.TicksPerSecond)) _blocks.Add(new Block());
                _blocks[^1].Add(new RingItem(piece.Memory, at, bytes.Length, time, key), piece);
                DropOld();
            }
        }
        finally { piece.Release(); }
    }

    /// <summary>Another number of seconds from now on; what is too old for it goes at once.</summary>
    public void Trim(int seconds) { lock (_gate) { _seconds = Positive(seconds); DropOld(); } }

    private void DropOld()
    {
        if (_blocks.Count == 0) return;
        var newest = _blocks[^1].Items[^1].Time;
        var old = 0;
        while (old + 1 < _blocks.Count && newest - _blocks[old + 1].Items[0].Time >= (_seconds + _spare) * TimeSpan.TicksPerSecond) old++;
        for (var i = 0; i < old; i++) _blocks[i].Release();
        _blocks.RemoveRange(0, old);
    }

    /// <summary>References to everything from the block that covers <paramref name="from"/> (or the oldest) up to
    /// <paramref name="to"/>. The ring goes on meanwhile. Empty when there is nothing.</summary>
    public RingCut Take(long from, long to)
    {
        lock (_gate)
        {
            var first = Math.Max(0, _blocks.FindLastIndex(b => b.Items[0].Time <= from));
            var blocks = _blocks.Skip(first).Where(b => b.Items[0].Time <= to).ToArray();
            foreach (var block in blocks) block.Hold();
            // Only the newest block still grows: its items are copied, those of the others can be read later.
            var newest = blocks.Length > 0 && blocks[^1] == _blocks[^1] ? blocks[^1].Items.ToArray() : null;
            return new RingCut(blocks, newest, to);
        }
    }

    /// <summary>Drops everything at once. A cut that was taken before stays whole.</summary>
    public void Dispose()
    {
        Block[] blocks;
        Piece? piece;
        lock (_gate)
        {
            _disposed = true;
            blocks = [.. _blocks]; _blocks.Clear();
            (piece, _piece) = (_piece, null);
        }
        foreach (var block in blocks) block.Release();
        piece?.Release();
    }

    internal sealed class Counter { private long _value; public long Value => Interlocked.Read(ref _value); public void Add(long by) => Interlocked.Add(ref _value, by); }

    /// <summary>Memory that several blocks share; freed with the last of them.</summary>
    internal sealed class Piece
    {
        private readonly Counter _allocated;
        private int _held = 1;
        public NativeBlock Memory { get; }
        public Piece(int length, Counter allocated) { Memory = new NativeBlock(length); _allocated = allocated; allocated.Add(length); }
        public void Hold() => Interlocked.Increment(ref _held);
        public void Release() { if (Interlocked.Decrement(ref _held) == 0) { Memory.Dispose(); _allocated.Add(-Memory.Length); } }
    }

    internal sealed class Block
    {
        private readonly List<Piece> _pieces = [];
        private int _held = 1;
        public List<RingItem> Items { get; } = new(64);
        public void Add(RingItem item, Piece piece)
        {
            if (_pieces.Count == 0 || _pieces[^1] != piece) { piece.Hold(); _pieces.Add(piece); }
            Items.Add(item);
        }
        public void Hold() => Interlocked.Increment(ref _held);
        public void Release() { if (Interlocked.Decrement(ref _held) == 0) foreach (var piece in _pieces) piece.Release(); }
    }
}

/// <summary>A part of a <see cref="ReplayRing"/> that stays in memory until this is disposed, whatever the ring does.</summary>
internal sealed class RingCut : IDisposable
{
    private ReplayRing.Block[] _blocks;
    /// <summary>In the order of their times; pictures start with a key frame.</summary>
    public IReadOnlyList<RingItem> Items { get; }

    internal RingCut(ReplayRing.Block[] blocks, RingItem[]? newest, long to)
    {
        _blocks = blocks;
        Items = [.. blocks.SelectMany((b, i) => i == blocks.Length - 1 && newest != null ? newest : (IEnumerable<RingItem>)b.Items).Where(item => item.Time <= to)];
    }
    public void Dispose() { foreach (var block in Interlocked.Exchange(ref _blocks, [])) block.Release(); }
}
