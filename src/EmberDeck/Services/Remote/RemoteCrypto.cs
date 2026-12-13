using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The cryptographic building blocks of the phone and tablet display (protocol v1, the same in
/// src/ui/src/remote/protocol.ts; fixed test vector src/ui/src/remote/protocol-vector-v1.json). Every MAC is HMAC-SHA256
/// over the UTF-8 bytes of its parts joined with a single LF; keys, nonces and MACs travel as base64url without padding.
/// No values from here are ever logged.
/// </summary>
public static class RemoteCrypto
{
    /// <summary>Crockford base32: digits and letters without I, L, O and U.</summary>
    private const string Crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

    /// <summary>Bytes of the manual pairing code: 80 bits, typed as XXXX-XXXX-XXXX-XXXX.</summary>
    public const int ManualCodeBytes = 10;

    /// <summary>HMAC-SHA256 of <paramref name="parts"/> joined with "\n" and encoded as UTF-8.</summary>
    public static byte[] Hmac(byte[] key, params string[] parts)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(parts);
        return HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(string.Join('\n', parts)));
    }

    /// <summary><paramref name="count"/> bytes from the operating system's cryptographic random number generator.</summary>
    public static byte[] Random(int count)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(count, 1);
        return RandomNumberGenerator.GetBytes(count);
    }

    /// <summary>The manual pairing code for 10 random bytes: Crockford base32 (most significant bit first), 16
    /// characters in groups of four, for example "60RK-4CSM-6MV3-EE1S".</summary>
    public static string Base32Code(byte[] bytes)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        if (bytes.Length != ManualCodeBytes) throw new ArgumentException("A manual code has exactly 10 bytes.", nameof(bytes));
        var text = new StringBuilder(19);
        int buffer = 0, bits = 0, written = 0;
        foreach (var b in bytes)
        {
            buffer = (buffer << 8) | b;
            bits += 8;
            while (bits >= 5)
            {
                bits -= 5;
                if (written > 0 && written % 4 == 0) text.Append('-');
                text.Append(Crockford[(buffer >> bits) & 31]);
                written++;
            }
            buffer &= (1 << bits) - 1;
        }
        return text.ToString();
    }

    /// <summary>The six-digit code both screens show while a pairing waits for the host's confirmation: the first four
    /// bytes of Hmac(secret, "cmp", nonceS, nonceC) as a big-endian number, modulo 1,000,000.</summary>
    public static string CompareCode(byte[] secret, string nonceS, string nonceC)
    {
        var mac = Hmac(secret, "cmp", nonceS, nonceC);
        var number = BinaryPrimitives.ReadUInt32BigEndian(mac) % 1_000_000;
        return number.ToString("D6", System.Globalization.CultureInfo.InvariantCulture);
    }

    /// <summary>Base64url (RFC 4648 §5) without padding.</summary>
    public static string B64Url(byte[] bytes)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    /// <summary>Reads base64url without padding, strictly: only the alphabet A–Z a–z 0–9 - _, no padding or white space,
    /// and no stray bits in the last character, so every value has exactly one spelling. Empty text is refused.</summary>
    public static bool TryFromB64Url(string? text, out byte[] bytes)
    {
        bytes = [];
        if (string.IsNullOrEmpty(text) || text.Length % 4 == 1 || text.Length > 1_000_000) return false;
        foreach (var c in text)
            if (c is not ((>= 'A' and <= 'Z') or (>= 'a' and <= 'z') or (>= '0' and <= '9') or '-' or '_')) return false;
        var padded = text.Replace('-', '+').Replace('_', '/') + new string('=', (4 - text.Length % 4) % 4);
        byte[] decoded;
        try { decoded = Convert.FromBase64String(padded); }
        catch (FormatException) { return false; }
        if (!string.Equals(B64Url(decoded), text, StringComparison.Ordinal)) return false;
        bytes = decoded;
        return true;
    }

    /// <summary>Like <see cref="TryFromB64Url"/>, but throws <see cref="FormatException"/> for text that is not
    /// canonical base64url.</summary>
    public static byte[] FromB64Url(string text) =>
        TryFromB64Url(text, out var bytes) ? bytes : throw new FormatException("Not canonical base64url.");

    /// <summary>Base64url text of exactly <paramref name="length"/> bytes (a nonce, key or MAC), else false.</summary>
    public static bool TryFromB64Url(string? text, int length, out byte[] bytes) =>
        TryFromB64Url(text, out bytes) && bytes.Length == length;

    /// <summary>Compares a received MAC with the expected one in constant time.</summary>
    public static bool SameMac(byte[] expected, byte[] received) =>
        expected.Length == received.Length && CryptographicOperations.FixedTimeEquals(expected, received);
}
