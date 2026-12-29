using System.Buffers.Binary;
using System.Globalization;
using System.Text;

namespace EmberDeck.Services.Ancs;

// The bytes of the Apple Notification Center Service, from Apple's specification. No Bluetooth, no state, no log.

internal enum AncsEventKind : byte { Added = 0, Modified = 1, Removed = 2 }

[Flags]
internal enum AncsFlags : byte
{
    None = 0,
    Silent = 1,
    Important = 2,
    /// <summary>It was there before somebody subscribed.</summary>
    PreExisting = 4,
    PositiveAction = 8,
    NegativeAction = 16,
}

/// <summary>That a notification came, changed or went. <paramref name="Uid"/> is a handle of this one connection: after a new
/// one the same number may mean another notification.</summary>
internal readonly record struct AncsEvent(AncsEventKind Kind, AncsFlags Flags, byte Category, uint Uid)
{
    /// <summary>A packet of 8 bytes; null for another length or a kind this version does not know.</summary>
    public static AncsEvent? Read(byte[] packet) =>
        packet is { Length: 8 } && packet[0] <= (byte)AncsEventKind.Removed
            ? new AncsEvent((AncsEventKind)packet[0], (AncsFlags)packet[1], packet[2], BinaryPrimitives.ReadUInt32LittleEndian(packet.AsSpan(4)))
            : null;
}

internal static class AncsCategory
{
    /// <summary>The phone is ringing.</summary>
    public const byte IncomingCall = 1;

    /// <summary>The word the card has a line symbol for (NotifyMessage.Kinds).</summary>
    public static string Kind(byte category) => category switch
    {
        2 or 3 => "missed", // missed call, voicemail
        4 => "social",
        5 => "calendar",
        6 => "mail",
        _ => "other",
    };
}

/// <summary>One request, with what its answer must look like: an answer has no length and no end mark, so only who knows the
/// question can tell when it is complete and whether it is his at all.</summary>
internal sealed class AncsRequest
{
    /// <summary>Attributes of a notification.</summary>
    public const byte AppId = 0, Title = 1, Subtitle = 2, Message = 3, Date = 5;
    /// <summary>The one attribute of an app.</summary>
    public const byte DisplayName = 0;
    /// <summary>The service's error code for a notification it does not have (any more) and an app it does not know.</summary>
    public const byte Unknown = 0xA2;
    /// <summary>Bytes asked for at most: far more than the inbox keeps, because the word that tells a one-time code may stand at
    /// the end. A push message holds 4,096 bytes; the phone sends only as much as there is.</summary>
    private const ushort TitleBytes = 240, MessageBytes = 4096;
    /// <summary>What an attribute that is asked for without a limit may have; longer is not an answer.</summary>
    private const ushort PlainBytes = 256;

    private readonly Dictionary<byte, ushort> _expected;
    private readonly byte[] _order;
    private readonly HashSet<byte> _limited;

    private AncsRequest(byte[] header, params (byte Id, ushort? Most)[] attributes)
    {
        Header = header;
        _expected = attributes.ToDictionary(a => a.Id, a => a.Most ?? PlainBytes);
        _order = [.. attributes.Select(a => a.Id)];
        _limited = [.. attributes.Where(a => a.Most != null).Select(a => a.Id)];
        var command = new List<byte>(header);
        foreach (var (id, most) in attributes)
        {
            command.Add(id);
            // Only title, subtitle and text take a length; one behind another attribute shifts the whole answer.
            if (most is { } limit) command.AddRange([(byte)limit, (byte)(limit >> 8)]);
        }
        Command = [.. command];
    }

    /// <summary>What is written to the phone.</summary>
    public byte[] Command { get; }
    /// <summary>How the answer begins.</summary>
    public byte[] Header { get; }
    /// <summary>The attributes the answer must have, each with its largest length in bytes.</summary>
    public IReadOnlyDictionary<byte, ushort> Expected => _expected;
    /// <summary>The same in the order they are asked for.</summary>
    public IReadOnlyList<byte> Order => _order;

    /// <summary>Whether a value of this length was probably cut by the phone; it may stop before a character of four bytes.</summary>
    public bool Cuts(byte attribute, int length) => _limited.Contains(attribute) && length > _expected[attribute] - 4;

    /// <summary>Which app a notification is of. Nothing it says.</summary>
    public static AncsRequest ForApp(uint uid) => new(Notification(uid), (AppId, null));
    /// <summary>What it says. In an order no other program has a reason to choose, see <see cref="AncsAnswer"/>.</summary>
    public static AncsRequest ForText(uint uid) => new(Notification(uid), (Message, MessageBytes), (Date, null), (Subtitle, TitleBytes), (Title, TitleBytes));
    public static AncsRequest ForDate(uint uid) => new(Notification(uid), (Date, null));

    /// <summary>The name of an app.</summary>
    public static AncsRequest ForName(string appId)
    {
        ArgumentException.ThrowIfNullOrEmpty(appId);
        if (appId.Contains('\0', StringComparison.Ordinal)) throw new ArgumentException("An app identifier has no NUL.", nameof(appId));
        return new([1, .. Encoding.UTF8.GetBytes(appId), 0], (DisplayName, null));
    }

    private static byte[] Notification(uint uid)
    {
        var header = new byte[5];
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(1), uid);
        return header;
    }
}

/// <summary>
/// Puts the answer to one request together. It comes in pieces without a header, and other programs may ask the same phone at
/// the same time and get their answers on the same stream. They may ask for apps the person did not choose here, or for less of
/// a text, so nothing of theirs may get in: whatever does not continue this answer ends what is held, and only its beginning
/// starts it anew (asked again, if need be). What is held never grows beyond the largest answer possible.
/// <para>An answer that fits by its beginning, its parts and their lengths is in doubt when its parts come in another order than
/// asked for (somebody else's question about the same notification), or when a text holds such low bytes as answers begin with
/// (a piece of somebody else's in a gap). Some texts do hold them. So an answer in doubt counts when the same question brings
/// the same one again, byte for byte.</para>
/// </summary>
/// <param name="before">The answer in doubt the same question brought just before.</param>
internal sealed class AncsAnswer(AncsRequest request, byte[]? before = null)
{
    private readonly Pieces _sure = new(request, strict: true), _any = new(request, strict: false);
    private Pieces? _taken;

    public bool Complete => _taken != null;
    /// <summary>The bytes of a whole answer that is in doubt.</summary>
    public byte[]? Doubtful { get; private set; }
    /// <summary>The text of an attribute once <see cref="Complete"/>; null when it was not asked for.</summary>
    public string? this[byte attribute] => _taken?.Values.GetValueOrDefault(attribute);
    /// <summary>Title, subtitle or text came as long as was asked for: its end is probably missing.</summary>
    public bool Cut => _taken is { Cut: true };
    internal int Held => _sure.Held + _any.Held;

    /// <summary>The next piece from the phone; true once there is nothing more to wait for: <see cref="Complete"/> or
    /// <see cref="Doubtful"/>.</summary>
    public bool Feed(byte[] piece)
    {
        if (Complete || Doubtful != null) return true;
        if (piece.Length == 0) return false;
        if (_sure.Feed(piece) != null) _taken = _sure;
        else if (_any.Feed(piece) is { } whole)
        {
            if (before != null && whole.AsSpan().SequenceEqual(before)) _taken = _any;
            else Doubtful = whole;
        }
        return Complete || Doubtful != null;
    }

    private sealed class Pieces(AncsRequest request, bool strict)
    {
        private enum Fit { Foreign, More, Whole }

        /// <summary>Bytes below this are commands, attributes and the upper halves of numbers and lengths (a tab is 9).</summary>
        private const byte FirstText = 8;

        private byte[] _held = [];
        public Dictionary<byte, string> Values { get; } = [];
        public bool Cut { get; private set; }
        public int Held => _held.Length;

        /// <summary>The whole answer once its last piece is there.</summary>
        public byte[]? Feed(byte[] piece)
        {
            byte[] all = [.. _held, .. piece];
            var fit = Read(all);
            // It does not continue what is here. Somebody else's answer came between, or what is here was somebody else's: what
            // follows cannot be told apart any more.
            if (fit == Fit.Foreign && _held.Length > 0) fit = Read(all = piece);
            _held = fit == Fit.More ? all : [];
            return fit == Fit.Whole ? all : null;
        }

        private Fit Read(ReadOnlySpan<byte> bytes)
        {
            var header = request.Header.AsSpan();
            var common = Math.Min(header.Length, bytes.Length);
            if (!bytes[..common].SequenceEqual(header[..common])) return Fit.Foreign;
            Values.Clear();
            Cut = false;
            var at = header.Length;
            while (Values.Count < request.Expected.Count)
            {
                if (at >= bytes.Length) return Fit.More;
                var id = bytes[at];
                if (!request.Expected.TryGetValue(id, out var most) || Values.ContainsKey(id) || (strict && id != request.Order[Values.Count])) return Fit.Foreign;
                if (at + 3 > bytes.Length) return Fit.More;
                var length = BinaryPrimitives.ReadUInt16LittleEndian(bytes[(at + 1)..]);
                if (length > most) return Fit.Foreign;
                at += 3;
                if (strict && bytes.Slice(at, Math.Min(length, bytes.Length - at)).IndexOfAnyInRange((byte)0, (byte)(FirstText - 1)) >= 0) return Fit.Foreign;
                if (at + length > bytes.Length) return Fit.More;
                // The phone cuts at a byte: a broken last character becomes U+FFFD, which the inbox drops.
                Values[id] = Encoding.UTF8.GetString(bytes.Slice(at, length));
                Cut |= request.Cuts(id, length);
                at += length;
            }
            return at == bytes.Length ? Fit.Whole : Fit.Foreign;
        }
    }
}
/// <summary>The date of a notification: <c>yyyyMMdd'T'HHmmss</c> without a zone.</summary>
internal static class AncsDate
{
    /// <summary>Read as a time in <paramref name="zone"/> (phone and PC are in one place); null when it is none.</summary>
    public static DateTimeOffset? Read(string? text, TimeZoneInfo zone)
    {
        if (!DateTime.TryParseExact(text, "yyyyMMdd'T'HHmmss", CultureInfo.InvariantCulture, DateTimeStyles.None, out var local) || zone.IsInvalidTime(local)) return null;
        // The first and last hours of the calendar do not fit every zone.
        try { return new DateTimeOffset(local, zone.GetUtcOffset(local)); }
        catch (ArgumentOutOfRangeException) { return null; }
    }
}
