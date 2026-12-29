using System.Buffers.Binary;
using System.Text;
using EmberDeck.Services.Ancs;

namespace EmberDeck.Tests;

/// <summary>
/// An iPhone that exists only in a test: the server side of the Apple Notification Center Service, written from the
/// specification alone and without EmberDeck's own protocol code. It keeps notifications, numbers them anew for every
/// connection, reports what is there when somebody subscribes, answers requests in pieces of <see cref="PieceSize"/> bytes,
/// and can be as awkward as a real one: silent, refusing, talking to another program at the same time, gone.
/// </summary>
internal sealed class FakeIPhone
{
    public sealed record Note(string App, string Title, string Message, string Subtitle = "", string Date = "20261228T170000", byte Category = 4, byte Flags = 0);

    private readonly object _gate = new();
    private readonly Dictionary<uint, Note> _notes = [];
    private uint _nextUid = 0x0A00;
    private FakeAncsLink? _link;

    public Dictionary<string, string> Names { get; } = new() { ["com.example.chat"] = "Chat", ["com.example.mail"] = "Mail", ["com.example.bank"] = "Bank" };
    /// <summary>Largest piece of an answer (a Bluetooth packet carries 20 bytes at least).</summary>
    public int PieceSize { get; set; } = 20;
    public AncsLinkResult Opens { get; set; } = AncsLinkResult.Ok;
    public AncsLinkResult Subscribes { get; set; } = AncsLinkResult.Ok;
    /// <summary>Requests taken without an answer, from now on.</summary>
    public int Mute { get; set; }
    /// <summary>The answer comes only after the write has returned, instead of before.</summary>
    public bool AnswersLater { get; set; }
    /// <summary>Pieces of another program's answer: sent before each answer, and between its pieces.</summary>
    public List<byte[]> Before { get; } = [];
    public byte[][] Between { get; set; } = [];
    /// <summary>The error code for a request, null: it is answered as usual.</summary>
    public Func<byte[], byte?>? Refuses { get; set; }
    /// <summary>The answers come at this pace by this clock, one after the other, when the write has long returned.</summary>
    public (TimeProvider Clock, int BytesPerSecond)? Pace { get; set; }
    private Task _sending = Task.CompletedTask;
    /// <summary>Called with every request before it is answered.</summary>
    public Action<byte[]>? OnRequest { get; set; }
    /// <summary>Called with every request when its answer is made up already but not on its way yet.</summary>
    public Action<byte[]>? OnAnswer { get; set; }
    public Exception? Throws { get; set; }
    /// <summary>Opening never returns, whatever is asked of it, as a call into Windows can.</summary>
    public bool Hangs { get; set; }

    public List<string> Log { get; } = [];
    public List<byte[]> Requests { get; } = [];
    public int Links { get; private set; }
    public int Open { get; private set; }

    public IAncsLink Connect()
    {
        lock (_gate)
        {
            Links++;
            Open++;
            // Numbers hold for one connection only.
            var notes = _notes.Values.ToArray();
            _notes.Clear();
            foreach (var note in notes) _notes[_nextUid += 7] = note;
            return _link = new FakeAncsLink(this);
        }
    }

    /// <summary>A notification arrives (event "added"); its number.</summary>
    public uint Add(Note note, bool tell = true)
    {
        uint uid;
        FakeAncsLink? link;
        lock (_gate) { uid = _nextUid += 7; _notes[uid] = note; link = _link; }
        if (tell) link?.Tell(Event(0, note, uid));
        return uid;
    }

    public void Change(uint uid, Note note)
    {
        FakeAncsLink? link;
        lock (_gate) { _notes[uid] = note; link = _link; }
        link?.Tell(Event(1, note, uid));
    }

    public void Remove(uint uid, bool tell = true)
    {
        FakeAncsLink? link;
        Note? note;
        lock (_gate) { if (!_notes.Remove(uid, out note)) return; link = _link; }
        if (tell) link?.Tell(Event(2, note, uid));
    }

    public void RemoveQuietly(string title)
    {
        lock (_gate) foreach (var uid in _notes.Where(n => n.Value.Title == title).Select(n => n.Key).ToArray()) _notes.Remove(uid);
    }

    /// <summary>Out of reach: the link hears it.</summary>
    public void WalkAway() { FakeAncsLink? link; lock (_gate) { link = _link; _link = null; } link?.Lose(); }

    public void Raw(byte[] packet) { FakeAncsLink? link; lock (_gate) link = _link; link?.Tell(packet); }

    private static byte[] Event(byte kind, Note note, uint uid, byte extra = 0)
    {
        var packet = new byte[8];
        (packet[0], packet[1], packet[2], packet[3]) = (kind, (byte)(note.Flags | extra), note.Category, 1);
        BinaryPrimitives.WriteUInt32LittleEndian(packet.AsSpan(4), uid);
        return packet;
    }

    /// <summary>The answer to a request, or the error code: built byte by byte as Apple describes it.</summary>
    private (byte[]? Answer, byte? Error) AnswerTo(byte[] request)
    {
        using var answer = new MemoryStream();
        if (request[0] == 0)
        {
            var uid = BinaryPrimitives.ReadUInt32LittleEndian(request.AsSpan(1));
            Note? note;
            lock (_gate) if (!_notes.TryGetValue(uid, out note)) return (null, 0xA2);
            answer.Write(request.AsSpan(0, 5));
            for (var at = 5; at < request.Length;)
            {
                var id = request[at++];
                var most = int.MaxValue;
                if (id is 1 or 2 or 3) { most = BinaryPrimitives.ReadUInt16LittleEndian(request.AsSpan(at)); at += 2; }
                Attribute(answer, id, id switch { 0 => note.App, 1 => note.Title, 2 => note.Subtitle, 3 => note.Message, 5 => note.Date, _ => throw new InvalidOperationException("attribute " + id) }, most);
            }
            return (answer.ToArray(), null);
        }
        if (request[0] != 1) return (null, 0xA0);
        var end = Array.IndexOf(request, (byte)0, 1);
        var app = Encoding.UTF8.GetString(request, 1, end - 1);
        Assert.Equal([0], request[(end + 1)..]);
        if (!Names.TryGetValue(app, out var name)) return (null, 0xA2);
        answer.Write(request.AsSpan(0, end + 1));
        Attribute(answer, 0, name, int.MaxValue);
        return (answer.ToArray(), null);
    }

    private static void Attribute(MemoryStream to, byte id, string text, int most)
    {
        // Cut at the byte, as the phone does: also through a character.
        var bytes = Encoding.UTF8.GetBytes(text);
        if (bytes.Length > most) bytes = bytes[..most];
        to.WriteByte(id);
        to.WriteByte((byte)bytes.Length);
        to.WriteByte((byte)(bytes.Length >> 8));
        to.Write(bytes);
    }

    private sealed class FakeAncsLink(FakeIPhone phone) : IAncsLink
    {
        private int _writing;
        private bool _data, _notifications, _gone, _disposed;

        public event Action<byte[]>? NotificationArrived;
        public event Action<byte[]>? DataArrived;
        public event Action? Lost;

        public void Tell(byte[] packet) { if (_notifications && !_gone) NotificationArrived?.Invoke(packet); }
        public void Lose() { _gone = true; Lost?.Invoke(); }

        public Task<AncsLinkResult> OpenAsync(CancellationToken stop)
        {
            phone.Note_("open");
            if (phone.Throws is { } error) throw error;
            if (phone.Hangs) return new TaskCompletionSource<AncsLinkResult>().Task;
            return Task.FromResult(phone.Opens);
        }

        public Task<AncsLinkResult> SubscribeAsync(AncsStream stream, CancellationToken stop)
        {
            phone.Note_("subscribe " + stream);
            if (phone.Subscribes != AncsLinkResult.Ok) return Task.FromResult(phone.Subscribes);
            if (stream == AncsStream.Data) _data = true;
            else
            {
                _notifications = true;
                // Everything that is there is reported at once, before the call returns.
                KeyValuePair<uint, Note>[] there;
                lock (phone._gate) there = [.. phone._notes];
                foreach (var (uid, note) in there) Tell(Event(0, note, uid, extra: 4));
            }
            return Task.FromResult(AncsLinkResult.Ok);
        }

        public async Task<AncsWrite> WriteAsync(byte[] command, CancellationToken stop)
        {
            // Two requests at once get lost on a real phone: here they fail the test.
            Assert.Equal(1, Interlocked.Increment(ref _writing));
            try
            {
                Assert.True(_data, "a request before the answers were subscribed");
                Assert.False(_disposed);
                lock (phone._gate) phone.Requests.Add(command);
                phone.OnRequest?.Invoke(command);
                if (_gone) return new AncsWrite(false);
                if (phone.Refuses?.Invoke(command) is { } code) return new AncsWrite(true, code);
                if (phone.Mute > 0) { phone.Mute--; return new AncsWrite(true); }
                var (answer, error) = phone.AnswerTo(command);
                if (error != null) return new AncsWrite(true, error);
                phone.OnAnswer?.Invoke(command);
                if (phone.Pace is { } pace) lock (phone._gate) phone._sending = SendAsync(phone._sending, answer!, pace.Clock, pace.BytesPerSecond);
                else if (phone.AnswersLater) _ = Task.Run(async () => { await Task.Delay(5, CancellationToken.None); Send(answer!); }, CancellationToken.None);
                else { await Task.Yield(); Send(answer!); }
                return new AncsWrite(true);
            }
            finally { Interlocked.Decrement(ref _writing); }
        }

        private async Task SendAsync(Task before, byte[] answer, TimeProvider clock, int pace)
        {
            await before;
            foreach (var piece in answer.Chunk(phone.PieceSize))
            {
                await Task.Delay(TimeSpan.FromSeconds(piece.Length / (double)pace), clock);
                if (_gone) return;
                DataArrived?.Invoke(piece);
            }
        }

        private void Send(byte[] answer)
        {
            foreach (var piece in phone.Before) DataArrived?.Invoke(piece);
            foreach (var piece in answer.Chunk(phone.PieceSize))
            {
                DataArrived?.Invoke(piece);
                foreach (var other in phone.Between) DataArrived?.Invoke(other);
            }
        }

        public ValueTask DisposeAsync()
        {
            if (_disposed) return ValueTask.CompletedTask;
            _disposed = _gone = true;
            lock (phone._gate) { phone.Open--; if (phone._link == this) phone._link = null; }
            phone.Note_("dispose");
            return ValueTask.CompletedTask;
        }
    }

    private void Note_(string line) { lock (_gate) Log.Add(line); }
    public string[] Lines() { lock (_gate) return [.. Log]; }
    public byte[][] Asked() { lock (_gate) return [.. Requests]; }
}
