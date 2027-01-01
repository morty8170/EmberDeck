namespace EmberDeck.Services;

/// <summary>
/// The pictures a game's own launcher names for it: upright ones for the cover, wide ones for the page behind it. Epic's launcher keeps their
/// addresses in its own files (<see cref="EpicCatalog"/>). They come from those files, so they are not trusted: only https and only Epic's two
/// picture servers are ever asked, a redirect is not followed, and what arrives is decoded and written anew like every other picture.
/// </summary>
public sealed record OfficialArt(IReadOnlyList<string> Covers, IReadOnlyList<string> Wide)
{
    internal static readonly string[] Hosts = ["cdn1.epicgames.com", "cdn2.unrealengine.com"];

    /// <summary>So many addresses of a game are tried at most; the launcher names up to four.</summary>
    internal const int Most = 6;

    /// <summary>The address if it may be asked, else null.</summary>
    internal static Uri? Address(string? text) =>
        text is { Length: > 0 and <= 2048 } && Uri.TryCreate(text, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && uri.UserInfo.Length == 0
            && Hosts.Contains(uri.IdnHost, StringComparer.OrdinalIgnoreCase) ? uri : null;

    /// <summary>What to ask for one after the other: each picture in the wanted width (the originals have 3 to 4 MB, the servers scale them
    /// down in their proportions), then as it is, should a server ever stop scaling.</summary>
    internal static IEnumerable<Uri> Candidates(IEnumerable<string> addresses, int width)
    {
        foreach (var uri in addresses.Select(Address).OfType<Uri>().Distinct().Take(Most))
        {
            yield return new UriBuilder(uri) { Query = $"w={width}&resize=1", Fragment = "" }.Uri;
            yield return uri;
        }
    }

    /// <summary>This one's pictures, then the other's; null when there is none at all.</summary>
    internal static OfficialArt? Joined(OfficialArt? first, OfficialArt? second) =>
        first == null || second == null ? first ?? second : new([.. first.Covers, .. second.Covers], [.. first.Wide, .. second.Wide]);
}
