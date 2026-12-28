using System.Globalization;
using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The key of one file upload in one signed-in session of a phone or tablet: <c>Hmac(Ks, "upload", id)</c>, worked out on
/// both sides and never sent. It signs each piece (<see cref="PieceMac"/>, the header X-ED-Mac), so whoever reads an upload
/// id in the Wi-Fi can neither add nor change a byte, and it proves to the device that the PC has the whole file
/// (<see cref="SavedProof"/>). The phone page and the Android app do the same; the shared vectors are
/// tests/EmberDeck.Tests/Fixtures/upload-vectors.json. Thread-safe. Nothing from here is ever logged.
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

    /// <summary>The MAC of the piece that starts at <paramref name="offset"/> of the file.</summary>
    /// <exception cref="ArgumentOutOfRangeException">No piece starts there or has this length.</exception>
    public string PieceMac(long offset, ReadOnlySpan<byte> piece)
    {
        if (!ValidOffset(offset)) throw new ArgumentOutOfRangeException(nameof(offset));
        if (!ValidLength(piece.Length)) throw new ArgumentOutOfRangeException(nameof(piece));
        return Sign("piece", offset.ToString(CultureInfo.InvariantCulture), RemoteCrypto.B64Url(SHA256.HashData(piece)));
    }

    /// <summary>Whether <paramref name="mac"/>, as a device sent it, belongs to exactly these bytes at this place. False, never
    /// an exception, for whatever a device can send.</summary>
    /// <exception cref="ObjectDisposedException">The key was wiped.</exception>
    public bool IsPieceMac(string? mac, long offset, ReadOnlySpan<byte> piece)
    {
        lock (_gate) ObjectDisposedException.ThrowIf(_key == null, this);
        return RemoteCrypto.TryFromB64Url(mac, 32, out var received) && ValidOffset(offset) && ValidLength(piece.Length)
            && RemoteCrypto.SameMac(RemoteCrypto.FromB64Url(PieceMac(offset, piece)), received);
    }

    /// <summary>What tells the device that the PC has the whole file: over its SHA-256 (base64url) and the name it got.</summary>
    /// <exception cref="ArgumentException">Not a SHA-256, or no name.</exception>
    public string SavedProof(string sha256, string name)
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

    private static bool ValidOffset(long offset) => offset is >= 0 and < MaxFileSize && offset % PieceSize == 0;
    private static bool ValidLength(int length) => length is > 0 and <= PieceSize;

    private string Sign(params string[] parts)
    {
        lock (_gate)
        {
            ObjectDisposedException.ThrowIf(_key == null, this);
            return RemoteCrypto.B64Url(RemoteCrypto.Hmac(_key, parts));
        }
    }
}
