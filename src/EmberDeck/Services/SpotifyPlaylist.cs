using System.Net;
using System.Net.Http;

namespace EmberDeck.Services;

/// <summary>Error answers of the Spotify Web API that keep their status (in <see cref="Exception.Data"/>), so a caller
/// can tell "not allowed" (403) and "not there" (404) from other failures. The message is what the person reads; the
/// exception stays an <see cref="InvalidDataException"/> like every other Spotify message.</summary>
internal static class SpotifyRefused
{
    private const string Key = "spotify-status";
    public static InvalidDataException Create(HttpStatusCode status, string message)
    {
        var error = new InvalidDataException(message);
        error.Data[Key] = (int)status;
        return error;
    }
    public static HttpStatusCode? StatusOf(Exception error) => error.Data[Key] is int status ? (HttpStatusCode)status : null;
}

/// <summary>
/// The songs of one playlist for the Spotify panel and playback from a song inside it. Since February 2026 Spotify gives
/// own apps in development mode the content only of playlists the person owns or collaborates on; other playlists (and
/// Spotify's editorial ones, 404) answer without content. That case is a hint, not an error: the playlist can still be
/// played as a whole. The songs are read only when the playlist is opened, in pages of 100 up to <see cref="MaxPlaylistItems"/>,
/// kept for a minute like the other lists, and a refusal is remembered for <see cref="DeniedFor"/>, so the allowance
/// Spotify gives own apps is not spent asking again.
/// </summary>
public sealed partial class SpotifyService
{
    internal const int MaxPlaylistItems = 200;
    internal const int PlaylistPage = 100;
    internal static readonly TimeSpan DeniedFor = TimeSpan.FromMinutes(30);
    internal const string PlaylistDenied = "Spotify gibt die Titel dieser Playlist für eigene Apps nicht frei. Die Playlist lässt sich als Ganzes abspielen.";
    private readonly Dictionary<string, DateTimeOffset> _deniedPlaylists = [];
    private readonly Dictionary<string, int> _playlistTotals = [];

    /// <summary>The id of a playlist URI ("spotify:playlist:" plus letters and digits), or null.</summary>
    internal static string? PlaylistId(string? uri) => uri is { Length: > 17 and <= 120 } && uri.StartsWith("spotify:playlist:", StringComparison.Ordinal)
        && uri[17..].All(char.IsAsciiLetterOrDigit) ? uri[17..] : null;

    /// <summary>A song or episode URI that may be played or used as a position.</summary>
    internal static bool PlayableItem(string? uri) => uri is { Length: <= 120 }
        && (uri.StartsWith("spotify:track:", StringComparison.Ordinal) || uri.StartsWith("spotify:episode:", StringComparison.Ordinal))
        && uri.All(c => char.IsAsciiLetterOrDigit(c) || c == ':');

    /// <summary>The body of "play" for a song tapped in an opened playlist: the playlist as context, starting at that song.</summary>
    internal static object ContextPlay(string? context, string? uri)
    {
        if (PlaylistId(context) == null || !PlayableItem(uri)) throw new InvalidDataException("Unbekannter Spotify-Eintrag.");
        return new { context_uri = context, offset = new { uri } };
    }

    /// <summary>Reads the entries of a playlist page by page (local files and unplayable entries left out) and the total
    /// Spotify reports. An answer without an item list (only the playlist's details) counts as a refusal.</summary>
    internal static async Task<(List<JsonNode> Items, int Total)> LoadPlaylistAsync(string id, Func<string, Task<JsonNode?>> get)
    {
        var items = new List<JsonNode>();
        var total = 0;
        for (var offset = 0; offset < MaxPlaylistItems && items.Count < MaxPlaylistItems; offset += PlaylistPage)
        {
            var page = await get($"playlists/{id}/items?limit={PlaylistPage}&offset={offset}&additional_types=track,episode");
            if (page?["items"] is not JsonArray entries) throw SpotifyRefused.Create(HttpStatusCode.Forbidden, PlaylistDenied);
            total = page["total"] is JsonValue t && t.TryGetValue<int>(out var n) ? n : Math.Max(total, offset + entries.Count);
            foreach (var entry in entries)
            {
                if (entry?["is_local"] is JsonValue local && local.TryGetValue<bool>(out var isLocal) && isLocal) continue;
                // Since 2026 the song is in "item"; "track" is the older name.
                var item = entry?["item"] ?? entry?["track"];
                if (item?["uri"] is JsonValue u && u.TryGetValue<string>(out var uri) && PlayableItem(uri)) items.Add(item);
                if (items.Count >= MaxPlaylistItems) break;
            }
            if (entries.Count < PlaylistPage || page["next"] is null) break;
        }
        return (items, total);
    }

    private async Task<object> PlaylistAsync(string? uri)
    {
        var id = PlaylistId(uri) ?? throw new InvalidDataException("Unbekannter Spotify-Eintrag.");
        lock (_deniedPlaylists)
            if (_deniedPlaylists.TryGetValue(id, out var until) && until > DateTimeOffset.UtcNow) return Denied();
        try
        {
            var node = JsonOptions.Node(await _lists.GetAsync("playlist:" + id, async () =>
            {
                var (entries, total) = await LoadPlaylistAsync(id, path => CallAsync(HttpMethod.Get, path));
                lock (_playlistTotals) { if (_playlistTotals.Count > 200) _playlistTotals.Clear(); _playlistTotals[id] = total; }
                return await TracksAsync(entries);
            })).AsObject();
            lock (_playlistTotals)
                if (_playlistTotals.TryGetValue(id, out var total)) { node["total"] = total; node["limited"] = total > MaxPlaylistItems; }
            return node;
        }
        catch (InvalidDataException ex) when (SpotifyRefused.StatusOf(ex) is HttpStatusCode.Forbidden or HttpStatusCode.NotFound)
        {
            lock (_deniedPlaylists) { if (_deniedPlaylists.Count > 200) _deniedPlaylists.Clear(); _deniedPlaylists[id] = DateTimeOffset.UtcNow + DeniedFor; }
            return Denied();
        }
        static object Denied() => new { items = Array.Empty<object>(), denied = PlaylistDenied };
    }

    /// <summary>Songs with their covers; covers load a few at a time (they come from Spotify's picture servers, not the API).</summary>
    private async Task<List<object?>> TracksAsync(List<JsonNode> items)
    {
        using var gate = new SemaphoreSlim(6);
        var tracks = await Task.WhenAll(items.Select(async item =>
        {
            await gate.WaitAsync();
            try { return Track(item, await CoverAsync(item)); }
            finally { gate.Release(); }
        }));
        return [.. tracks];
    }
}
