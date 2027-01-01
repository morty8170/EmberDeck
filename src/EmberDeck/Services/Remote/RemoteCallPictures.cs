namespace EmberDeck.Services.Remote;

/// <summary>
/// The pictures of a Discord call for a phone or tablet: its people, the own one and the server's logo. They are part of the
/// state, which goes out again whole with every change of the call (somebody mutes), also over a slow line on the road: about
/// 1 Mbit/s has all of it through in some eight seconds, before the connection counts as gone (15 s). One of these per state.
/// </summary>
internal sealed class RemoteCallPictures
{
    /// <summary>Characters of one face, of all faces of a call, and of the own picture while it moves. A face of 256 pixels as WebP has
    /// about 15,000 to 25,000.</summary>
    internal const int Each = 80_000, Room = 500_000, Moving = 500_000;
    /// <summary>The largest own picture looked at (DiscordConnection.MostMoving as base64).</summary>
    private const int Source = 2_100_000;
    private int _room = Room;

    /// <summary>A person's picture as it is; null: none, no embedded picture, or no more room. The device shows initials then.</summary>
    public string? Person(string? picture)
    {
        if (RemoteProjection.DataImage(picture, Math.Min(Each, _room)) is not { } image) return null;
        _room -= image.Length;
        return image;
    }

    /// <summary>The own picture: as it moves, or its first picture where that is too heavy for a device.</summary>
    public string? Own(string? picture) =>
        RemoteProjection.DataImage(picture, Source) is not { } image ? null : image.Length <= Moving ? image : Kept(ref _still, image, RemoteServerIcons.First);

    /// <summary>The server's logo, as small as in its list (<see cref="RemoteServerIcons"/>).</summary>
    public static string? Logo(string? picture) => picture == null ? null : Kept(ref _logo, picture, one => RemoteServerIcons.ForDevice([one])[0]);

    // The last one each, for every device and every push: the same picture is worked on once.
    private static Tuple<string, string?>? _still, _logo;
    private static string? Kept(ref Tuple<string, string?>? last, string source, Func<string, string?> make)
    {
        if (Volatile.Read(ref last) is { } known && known.Item1 == source) return known.Item2;
        var made = make(source);
        Volatile.Write(ref last, Tuple.Create(source, made));
        return made;
    }
}
