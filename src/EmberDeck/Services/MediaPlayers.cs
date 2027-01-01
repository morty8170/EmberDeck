using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using Windows.Foundation;
using Windows.Media.Control;

namespace EmberDeck.Services;

// What every open player plays ("media.players"), for a page that offers them side by side. The state has the shown player in full
// and only the ids and names of the others: asking each of them for its title and picture is a question to that program, and one
// that hangs would hold up the 2-second update. So this is read only when the interface asks, beside that update: every player
// has a second of its own, one that does not answer stays without a title, and the connection of the shown one is left alone.
public sealed partial class MediaService
{
    internal static readonly TimeSpan PlayerTimeout = TimeSpan.FromSeconds(1), CoverAgain = TimeSpan.FromSeconds(5);
    private const int MaxPlayers = 8;

    /// <summary>The cover of a player's track, or that it had none when it was looked for.</summary>
    internal sealed record PlayerCover(string Track, string? Cover, DateTimeOffset At);
    private readonly ConcurrentDictionary<string, PlayerCover> _playerCovers = new(StringComparer.Ordinal);

    /// <summary>A track's cover is read once; a player that has none (yet) is asked again after a while.</summary>
    internal static bool CoverDue(PlayerCover? known, string track, DateTimeOffset now) =>
        known == null || known.Track != track || (known.Cover == null && now - known.At >= CoverAgain);

    /// <summary>"media.players": the players Windows knows, in the order of the state's "sessions": id, name of a known app (""),
    /// title and artist (null: it does not say), the address of its cover and whether it plays.</summary>
    public async Task<JsonNode> PlayersAsync()
    {
        var sessions = (await ManagerAsync()).GetSessions().Take(MaxPlayers).ToList();
        foreach (var closed in _playerCovers.Keys.Except(sessions.Select(s => s.SourceAppUserModelId)).ToList()) _playerCovers.TryRemove(closed, out _);
        var players = await Task.WhenAll(sessions.Select(PlayerAsync));
        // Few covers are kept: those on the screen stay, the shown player's last of all.
        foreach (var player in _playerCovers.Values) _covers.Touch(player.Cover);
        _covers.Touch(_cover);
        return new JsonObject { ["players"] = new JsonArray([.. players]) };
    }

    private async Task<JsonNode> PlayerAsync(GlobalSystemMediaTransportControlsSession session)
    {
        var source = session.SourceAppUserModelId;
        var player = new JsonObject { ["source"] = source, ["name"] = MusicService.AppName(source) ?? "", ["title"] = null, ["artist"] = null, ["cover"] = null, ["playing"] = false };
        try
        {
            player["playing"] = session.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
            var properties = await WithinAsync(session.TryGetMediaPropertiesAsync());
            (player["title"], player["artist"]) = (Said(properties.Title), Said(properties.Artist));
            var (track, now) = (properties.Title + "|" + properties.Artist, DateTimeOffset.UtcNow);
            if (CoverDue(_playerCovers.GetValueOrDefault(source), track, now))
            {
                _playerCovers[source] = new(track, null, now);
                if (properties.Thumbnail is { } picture) _playerCovers[source] = new(track, await CoverAsync(picture, new Quiet()), now);
            }
            player["cover"] = _playerCovers.GetValueOrDefault(source)?.Cover;
        }
        // It hangs, or was closed a moment ago: what is known so far.
        catch (Exception ex) when (ex is TimeoutException or OperationCanceledException or InvalidOperationException or COMException or IOException or UnauthorizedAccessException or ArgumentException) { Log.Swallow("media-players", ex); }
        return player;
        static JsonNode? Said(string? text) => string.IsNullOrWhiteSpace(text) ? null : text;
    }

    private static async Task<T> WithinAsync<T>(IAsyncOperation<T> operation)
    {
        try { return await operation.AsTask().WaitAsync(PlayerTimeout); }
        catch (TimeoutException)
        {
            try { operation.Cancel(); } catch (Exception ex) when (ex is InvalidOperationException or COMException) { /* finished or gone meanwhile */ }
            throw;
        }
    }

    /// <summary>How long a cover may take to arrive: with the shown player's time limit, or as one of the others.</summary>
    private interface IWait { Task<T> For<T>(IAsyncOperation<T> operation); }
    private sealed class Shown(MediaService media) : IWait { public Task<T> For<T>(IAsyncOperation<T> operation) => media.AnswerAsync(operation); }
    private sealed class Quiet : IWait { public Task<T> For<T>(IAsyncOperation<T> operation) => WithinAsync(operation); }
}
