using System.Globalization;
using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>What the headers of a piece are worth (<see cref="RemoteUploadKey.Check"/>). Nothing but <see cref="Good"/>
/// lets a body be read.</summary>
public enum RemotePieceCheck
{
    /// <summary>Not signed with this upload's key in this session (answer "mac").</summary>
    Refused,
    /// <summary>The session ended, also in the middle of a request (answer "session"; the device goes on with its next one).</summary>
    SessionEnded,
    Good,
}

/// <summary>
/// What the headers of one piece say: its place in the file (X-ED-Offset), the number of this request (X-ED-Try, higher for
/// each request of an upload, so copied headers are worth nothing) and the SHA-256 of its bytes (X-ED-Sum). The MAC covers
/// exactly these three, so the host knows whether a request is genuine before it reads a byte of the body.
/// </summary>
public sealed record RemotePieceHead
{
    private RemotePieceHead(long offset, int number, string sum) => (Offset, Try, Sum) = (offset, number, sum);

    public long Offset { get; }
    public int Try { get; }
    /// <summary>SHA-256 of the piece as base64url.</summary>
    public string Sum { get; }

    /// <summary>The three headers as a device sent them; null for anything that is not exactly their spelling. Never throws.</summary>
    public static RemotePieceHead? Read(string? offset, string? number, string? sum) =>
        Number(offset) is { } place && ValidOffset(place) && Number(number) is >= 1 and <= int.MaxValue and { } count && RemoteCrypto.TryFromB64Url(sum, 32, out _)
            ? new(place, (int)count, sum!) : null;

    /// <summary>The head of a piece whose bytes are there (the device's side; tests and vectors).</summary>
    /// <exception cref="ArgumentOutOfRangeException">No such piece can exist.</exception>
    public static RemotePieceHead Of(long offset, int number, ReadOnlySpan<byte> piece)
    {
        if (!ValidOffset(offset)) throw new ArgumentOutOfRangeException(nameof(offset));
        ArgumentOutOfRangeException.ThrowIfLessThan(number, 1);
        if (!ValidLength(piece.Length)) throw new ArgumentOutOfRangeException(nameof(piece));
        return new(offset, number, RemoteCrypto.B64Url(SHA256.HashData(piece)));
    }

    /// <summary>Whether a received body is the signed one.</summary>
    public bool Holds(ReadOnlySpan<byte> body) => ValidLength(body.Length) && RemoteCrypto.B64Url(SHA256.HashData(body)) == Sum;

    /// <summary>Decimal digits without sign, spaces or leading zeros; null for the rest.</summary>
    private static long? Number(string? text) =>
        long.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var value) && value.ToString(CultureInfo.InvariantCulture) == text ? value : null;

    private static bool ValidOffset(long offset) => offset is >= 0 and < RemoteUploadKey.MaxFileSize && offset % RemoteUploadKey.PieceSize == 0;
    private static bool ValidLength(int length) => length is > 0 and <= RemoteUploadKey.PieceSize;
}

/// <summary>
/// The key of one file upload in one signed-in session of a phone or tablet: <c>Hmac(Ks, "upload", id)</c>, worked out on
/// both sides and never sent. It signs the headers of each piece (<see cref="PieceMac"/>, X-ED-Mac), so whoever reads an
/// upload id in the Wi-Fi can neither add nor change a byte nor keep the host busy with a body, and it proves to the device
/// that the PC has the whole file (<see cref="SavedProof"/>). The phone page and the Android app do the same; the shared
/// vectors are tests/EmberDeck.Tests/Fixtures/upload-vectors.json. Thread-safe. Nothing from here is ever logged.
/// </summary>
public sealed class RemoteUploadKey : IDisposable
{
    /// <summary>Bytes of a piece; only the last one of a file may be shorter.</summary>
    public const int PieceSize = 256 * 1024;
    /// <summary>The largest file (4 GB).</summary>
    public const long MaxFileSize = 4L * 1024 * 1024 * 1024;
    /// <summary>Bytes of an upload id (128 bits, 22 characters).</summary>
    public const int IdBytes = 16;

    private readonly object _gate = new();
    private byte[]? _key;

    private RemoteUploadKey(byte[] key) => _key = key;

    /// <summary>The key of <paramref name="upload"/> for the session that signs with <paramref name="sign"/>
    /// (RemoteSession.Sign); null when that session has ended or cannot sign.</summary>
    /// <exception cref="ArgumentException">Not an upload id.</exception>
    public static RemoteUploadKey? From(Func<string[], string?>? sign, string upload)
    {
        if (!RemoteCrypto.TryFromB64Url(upload, IdBytes, out _)) throw new ArgumentException("Not an upload id.", nameof(upload));
        return sign?.Invoke(["upload", upload]) is { } key ? new RemoteUploadKey(RemoteCrypto.FromB64Url(key)) : null;
    }

    /// <summary>The MAC of a piece's headers (the device's side; the host only checks).</summary>
    /// <exception cref="ObjectDisposedException">The key was wiped.</exception>
    public string PieceMac(RemotePieceHead head)
    {
        ArgumentNullException.ThrowIfNull(head);
        return SignPiece(head) ?? throw new ObjectDisposedException(nameof(RemoteUploadKey));
    }

    /// <summary>Whether <paramref name="mac"/>, as a device sent it, belongs to exactly these headers. Never throws for
    /// anything a device can send or for a session that ends meanwhile. The body is checked on its own afterwards
    /// (<see cref="RemotePieceHead.Holds"/>).</summary>
    public RemotePieceCheck Check(string? mac, RemotePieceHead head)
    {
        ArgumentNullException.ThrowIfNull(head);
        if (SignPiece(head) is not { } expected) return RemotePieceCheck.SessionEnded;
        return RemoteCrypto.TryFromB64Url(mac, 32, out var received) && RemoteCrypto.SameMac(RemoteCrypto.FromB64Url(expected), received)
            ? RemotePieceCheck.Good : RemotePieceCheck.Refused;
    }

    /// <summary>What tells the device that the PC has the whole file: over its SHA-256 (base64url) and the name it got. Null
    /// when the session ended meanwhile: the file is there, and the device asks again with its next session.</summary>
    /// <exception cref="ArgumentException">Not a SHA-256, or no name.</exception>
    public string? SavedProof(string sha256, string name)
    {
        if (!RemoteCrypto.TryFromB64Url(sha256, 32, out _)) throw new ArgumentException("Not a SHA-256.", nameof(sha256));
        ArgumentException.ThrowIfNullOrEmpty(name);
        return Sign("saved", sha256, name);
    }

    /// <summary>Wipes the key (the session ended, the upload is over).</summary>
    public void Dispose()
    {
        lock (_gate)
        {
            if (_key != null) CryptographicOperations.ZeroMemory(_key);
            _key = null;
        }
    }

    private string? SignPiece(RemotePieceHead head) =>
        Sign("piece", head.Offset.ToString(CultureInfo.InvariantCulture), head.Try.ToString(CultureInfo.InvariantCulture), head.Sum);

    private string? Sign(params string[] parts)
    {
        lock (_gate) return _key == null ? null : RemoteCrypto.B64Url(RemoteCrypto.Hmac(_key, parts));
    }
}
