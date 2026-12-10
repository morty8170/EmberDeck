using Windows.Media.Control;
using Windows.Storage.Streams;

namespace EmberDeck.Services;

public sealed class MediaService
{
    private GlobalSystemMediaTransportControlsSessionManager? _manager;
    private GlobalSystemMediaTransportControlsSession? _observed;
    private string? _coverKey, _cover;
    private DateTimeOffset _coverAttempt, _coverSince, _statusChanged;
    private bool _lastPlaying;
    private string? _statusKey;
    /// <summary>Raised when Windows reports a playback, track or timeline change (any thread).</summary>
    public event Action? Changed;

    private async Task<GlobalSystemMediaTransportControlsSessionManager> ManagerAsync()
    {
        if (_manager != null) return _manager;
        _manager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
        _manager.CurrentSessionChanged += (_, _) => { Observe(); Changed?.Invoke(); };
        Observe();
        return _manager;
    }

    // Follow the current session so play/pause and track changes are pushed instead of polled.
    private void Observe()
    {
        var session = _manager?.GetCurrentSession();
        if (ReferenceEquals(session, _observed)) return;
        if (_observed != null)
        {
            _observed.PlaybackInfoChanged -= OnSessionChanged;
            _observed.MediaPropertiesChanged -= OnSessionChanged;
            _observed.TimelinePropertiesChanged -= OnSessionChanged;
        }
        _observed = session;
        if (session == null) return;
        session.PlaybackInfoChanged += OnSessionChanged;
        session.MediaPropertiesChanged += OnSessionChanged;
        session.TimelinePropertiesChanged += OnSessionChanged;
    }
    private void OnSessionChanged<T>(GlobalSystemMediaTransportControlsSession sender, T args) => Changed?.Invoke();

    public async Task<JsonNode> ReadAsync()
    {
        var manager = await ManagerAsync();
        var sessions = manager.GetSessions();
        var session = manager.GetCurrentSession();
        if (session == null) return JsonOptions.Node(new { available = false });
        var properties = await session.TryGetMediaPropertiesAsync();
        var playback = session.GetPlaybackInfo(); var timeline = session.GetTimelineProperties(); var controls = playback.Controls;
        var key = session.SourceAppUserModelId + properties.Title + properties.Artist;
        // Players (Spotify in particular) send title and artist first and the cover a moment later. Without a cover the
        // next read tries again after a second during the first 30 s of a track (MediaPropertiesChanged also pushes a
        // read as soon as the cover arrives), later only every 15 s.
        var now = DateTimeOffset.UtcNow;
        if (_coverKey != key) _coverSince = now;
        if (_coverKey != key || (_cover == null && now - _coverAttempt > (now - _coverSince < TimeSpan.FromSeconds(30) ? TimeSpan.FromSeconds(1) : TimeSpan.FromSeconds(15))))
        {
            _coverKey = key; _cover = null; _coverAttempt = now;
            if (properties.Thumbnail != null)
            {
                using var stream = await properties.Thumbnail.OpenReadAsync();
                if (stream.Size is > 0 and < 3_000_000 && stream.ContentType is "image/png" or "image/jpeg" or "image/webp")
                {
                    using var reader = new DataReader(stream.GetInputStreamAt(0)); await reader.LoadAsync((uint)stream.Size);
                    var bytes = new byte[stream.Size]; reader.ReadBytes(bytes); _cover = $"data:{stream.ContentType};base64,{Convert.ToBase64String(bytes)}";
                }
            }
        }
        var playing = playback.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
        // Players update the timeline only every few seconds. positionAt lets the UI advance the
        // position smoothly from the moment the player last reported it.
        // Some players keep the pre-pause timestamp after resuming; never extrapolate across a pause.
        if (playing != _lastPlaying || key != _statusKey) { _lastPlaying = playing; _statusKey = key; _statusChanged = DateTimeOffset.UtcNow; }
        var reported = timeline.LastUpdatedTime;
        if (reported.Year <= 2000 || reported > DateTimeOffset.UtcNow.AddSeconds(5)) reported = DateTimeOffset.UtcNow;
        var positionAt = (reported < _statusChanged ? _statusChanged : reported).ToUnixTimeMilliseconds();
        return JsonOptions.Node(new { available = true, source = session.SourceAppUserModelId, title = properties.Title, artist = properties.Artist, album = properties.AlbumTitle, cover = _cover, playing, position = timeline.Position.TotalSeconds, positionAt, duration = timeline.EndTime.TotalSeconds, shuffle = playback.IsShuffleActive, repeat = playback.AutoRepeatMode?.ToString(), controls = new { play = controls.IsPlayPauseToggleEnabled, next = controls.IsNextEnabled, previous = controls.IsPreviousEnabled, seek = controls.IsPlaybackPositionEnabled, shuffle = controls.IsShuffleEnabled, repeat = controls.IsRepeatEnabled }, sessions = sessions.Select(x => x.SourceAppUserModelId).ToArray() });
    }
    /// <summary>Starts playback in the session whose app id contains <paramref name="sourceMatch"/> (null: the current session).</summary>
    public async Task<bool> PlayAsync(string? sourceMatch)
    {
        var manager = await ManagerAsync();
        var session = sourceMatch == null ? manager.GetCurrentSession()
            : manager.GetSessions().FirstOrDefault(s => s.SourceAppUserModelId.Contains(sourceMatch, StringComparison.OrdinalIgnoreCase));
        return session != null && await session.TryPlayAsync();
    }
    /// <summary>Pauses every session that is playing right now (sleep timer); returns how many accepted.</summary>
    public async Task<int> PauseAllAsync()
    {
        var count = 0;
        foreach (var session in (await ManagerAsync()).GetSessions())
            try
            {
                if (session.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing && await session.TryPauseAsync()) count++;
            }
            catch (Exception ex) when (ex is InvalidOperationException or System.Runtime.InteropServices.COMException) { Log.Error("media-pause", ex); }
        return count;
    }
    /// <summary>The current track for the sleep timer: a key that changes with the track, whether it plays, and the
    /// seconds left in it (null when the player reports no timeline).</summary>
    public async Task<(string? Key, bool Playing, double? Left)> TrackAsync()
    {
        var session = (await ManagerAsync()).GetCurrentSession();
        if (session == null) return (null, false, null);
        var properties = await session.TryGetMediaPropertiesAsync();
        var playing = session.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
        var timeline = session.GetTimelineProperties();
        double? left = null;
        if (timeline.EndTime > TimeSpan.Zero)
        {
            var reported = timeline.LastUpdatedTime;
            var elapsed = playing && reported.Year > 2000 && reported <= DateTimeOffset.UtcNow ? (DateTimeOffset.UtcNow - reported).TotalSeconds : 0;
            left = Math.Max(0, (timeline.EndTime - timeline.Position).TotalSeconds - elapsed);
        }
        return (session.SourceAppUserModelId + "|" + properties.Title + "|" + properties.Artist, playing, left);
    }
    public async Task<bool> HasSessionAsync(string sourceMatch) =>
        (await ManagerAsync()).GetSessions().Any(s => s.SourceAppUserModelId.Contains(sourceMatch, StringComparison.OrdinalIgnoreCase));
    public async Task<bool> ControlAsync(JsonNode args)
    {
        var manager = await ManagerAsync();
        var session = manager.GetCurrentSession() ?? throw new InvalidOperationException("Keine Mediensitzung aktiv.");
        return args["action"]?.GetValue<string>() switch
        {
            "toggle" => await session.TryTogglePlayPauseAsync(),
            "next" => await session.TrySkipNextAsync(),
            "previous" => await session.TrySkipPreviousAsync(),
            "seek" => await session.TryChangePlaybackPositionAsync(TimeSpan.FromSeconds(Math.Clamp(args["position"]!.GetValue<double>(), 0, session.GetTimelineProperties().EndTime.TotalSeconds)).Ticks),
            "shuffle" => await session.TryChangeShuffleActiveAsync(!(session.GetPlaybackInfo().IsShuffleActive ?? false)),
            "repeat" => await session.TryChangeAutoRepeatModeAsync(session.GetPlaybackInfo().AutoRepeatMode == Windows.Media.MediaPlaybackAutoRepeatMode.List ? Windows.Media.MediaPlaybackAutoRepeatMode.None : Windows.Media.MediaPlaybackAutoRepeatMode.List),
            _ => throw new InvalidOperationException("Unbekannte Medienaktion.")
        };
    }
}
