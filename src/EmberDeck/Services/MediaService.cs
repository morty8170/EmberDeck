using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;

namespace EmberDeck.Services;

public sealed class MediaService(CoverStore? covers = null)
{
    /// <summary>Longest wait for one answer of the Windows media control. A player that hangs (seen with Spotify) must
    /// not stop the 2-second update or the play buttons: the read fails visibly and the next one starts afresh.</summary>
    internal static readonly TimeSpan AnswerTimeout = TimeSpan.FromSeconds(3);
    private readonly CoverStore _covers = covers ?? new CoverStore();
    private GlobalSystemMediaTransportControlsSessionManager? _manager;
    private GlobalSystemMediaTransportControlsSession? _observed;
    private string? _coverKey, _cover;
    private DateTimeOffset _coverAttempt, _coverSince, _statusChanged;
    private bool _lastPlaying;
    private string? _statusKey;
    /// <summary>Raised when Windows reports a playback, track or timeline change (any thread).</summary>
    public event Action? Changed;

    /// <summary>One answer of the Windows media control with a time limit; after a timeout the session manager is set
    /// up again on the next read (a stuck one keeps not answering).</summary>
    private async Task<T> AnswerAsync<T>(IAsyncOperation<T> operation)
    {
        try { return await operation.AsTask().WaitAsync(AnswerTimeout); }
        catch (TimeoutException)
        {
            try { operation.Cancel(); } catch (Exception ex) when (ex is InvalidOperationException or System.Runtime.InteropServices.COMException) { /* finished or gone meanwhile: nothing to cancel; the time-out below is reported */ }
            Reset();
            throw new TimeoutException("Die Windows-Mediensteuerung antwortet gerade nicht.");
        }
    }

    private void Reset()
    {
        if (_observed != null)
        {
            _observed.PlaybackInfoChanged -= OnSessionChanged;
            _observed.MediaPropertiesChanged -= OnSessionChanged;
            _observed.TimelinePropertiesChanged -= OnSessionChanged;
        }
        if (_manager != null) _manager.CurrentSessionChanged -= OnCurrentSessionChanged;
        _observed = null; _manager = null;
    }

    private async Task<GlobalSystemMediaTransportControlsSessionManager> ManagerAsync()
    {
        if (_manager != null) return _manager;
        var manager = await AnswerAsync(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
        _manager = manager;
        manager.CurrentSessionChanged += OnCurrentSessionChanged;
        Observe();
        return manager;
    }
    private void OnCurrentSessionChanged(GlobalSystemMediaTransportControlsSessionManager sender, CurrentSessionChangedEventArgs args) { Observe(); Changed?.Invoke(); }

    // ---------- Chosen player: with several players the person can pick which one the deck shows and controls ----------
    private volatile string? _preferred;
    /// <summary>The app id of the session to show: the one the person picked while it still exists, otherwise the one
    /// Windows puts first. A picked player that closed is forgotten, so the choice lasts for that player's session.</summary>
    internal static string? Choose(string? preferred, IReadOnlyCollection<string> sessions, string? current) =>
        preferred != null && sessions.Contains(preferred) ? preferred : current;
    private GlobalSystemMediaTransportControlsSession? Selected(GlobalSystemMediaTransportControlsSessionManager manager)
    {
        var current = manager.GetCurrentSession();
        if (_preferred == null) return current;
        var sessions = manager.GetSessions();
        var chosen = Choose(_preferred, sessions.Select(s => s.SourceAppUserModelId).ToArray(), current?.SourceAppUserModelId);
        if (chosen != _preferred) _preferred = null;
        return sessions.FirstOrDefault(s => s.SourceAppUserModelId == chosen) ?? current;
    }
    /// <summary>Picks the player to show and control (null: back to Windows' choice).</summary>
    public async Task<bool> PreferAsync(string? source)
    {
        var manager = await ManagerAsync();
        if (string.IsNullOrEmpty(source)) _preferred = null;
        else if (manager.GetSessions().Any(s => s.SourceAppUserModelId == source)) _preferred = source;
        else throw new InvalidOperationException("Diese Wiedergabe läuft nicht mehr.");
        Observe(); Changed?.Invoke();
        return true;
    }

    // Follow the shown session so play/pause and track changes are pushed instead of polled.
    private void Observe()
    {
        var session = _manager is { } manager ? Selected(manager) : null;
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
        var session = Selected(manager);
        if (session == null) return JsonOptions.Node(new { available = false });
        var properties = await AnswerAsync(session.TryGetMediaPropertiesAsync());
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
                using var stream = await AnswerAsync(properties.Thumbnail.OpenReadAsync());
                if (stream.Size is > 0 and < 3_000_000 && stream.ContentType is "image/png" or "image/jpeg" or "image/webp")
                {
                    using var reader = new DataReader(stream.GetInputStreamAt(0)); await AnswerAsync(reader.LoadAsync((uint)stream.Size));
                    var bytes = new byte[stream.Size]; reader.ReadBytes(bytes);
                    // Only the address goes to the dashboard; the picture itself is served once by the cover store.
                    _cover = _covers.Add(bytes, stream.ContentType);
                }
            }
        }
        var playing = playback.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
        // Players update the timeline only every few seconds. positionAt lets the UI advance the
        // position smoothly from the moment the player last reported it.
        // Some players keep the pre-pause timestamp after resuming; never extrapolate across a pause.
        if (playing != _lastPlaying || key != _statusKey) { _lastPlaying = playing; _statusKey = key; _statusChanged = DateTimeOffset.UtcNow; }
        var positionAt = PositionAt(timeline.LastUpdatedTime, _statusChanged, DateTimeOffset.UtcNow);
        return JsonOptions.Node(new { available = true, source = session.SourceAppUserModelId, appName = MusicService.AppName(session.SourceAppUserModelId), title = properties.Title, artist = properties.Artist, album = properties.AlbumTitle, cover = _cover, playing, position = timeline.Position.TotalSeconds, positionAt, duration = timeline.EndTime.TotalSeconds, shuffle = playback.IsShuffleActive, repeat = playback.AutoRepeatMode?.ToString(), controls = new { play = controls.IsPlayPauseToggleEnabled, next = controls.IsNextEnabled, previous = controls.IsPreviousEnabled, seek = controls.IsPlaybackPositionEnabled, shuffle = controls.IsShuffleEnabled, repeat = controls.IsRepeatEnabled }, sessions = sessions.Select(x => x.SourceAppUserModelId).ToArray(), chosen = _preferred != null });
    }
    /// <summary>When the reported position was true: the player's own time, unless it is missing or in the future, and
    /// never before the last play/pause change (some players keep the pre-pause time after resuming).</summary>
    internal static long PositionAt(DateTimeOffset reported, DateTimeOffset statusChanged, DateTimeOffset now)
    {
        if (reported.Year <= 2000 || reported > now.AddSeconds(5)) reported = now;
        return (reported < statusChanged ? statusChanged : reported).ToUnixTimeMilliseconds();
    }
    /// <summary>Starts playback in the session whose app id contains <paramref name="sourceMatch"/> (null: the current session).</summary>
    public async Task<bool> PlayAsync(string? sourceMatch)
    {
        var manager = await ManagerAsync();
        var session = sourceMatch == null ? Selected(manager)
            : manager.GetSessions().FirstOrDefault(s => s.SourceAppUserModelId.Contains(sourceMatch, StringComparison.OrdinalIgnoreCase));
        return session != null && await AnswerAsync(session.TryPlayAsync());
    }
    /// <summary>Pauses every session that is playing right now (sleep timer); returns how many accepted.</summary>
    public async Task<int> PauseAllAsync()
    {
        var count = 0;
        foreach (var session in (await ManagerAsync()).GetSessions())
            try
            {
                if (session.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing && await AnswerAsync(session.TryPauseAsync())) count++;
            }
            catch (Exception ex) when (ex is InvalidOperationException or System.Runtime.InteropServices.COMException or TimeoutException) { Log.Error("media-pause", ex); }
        return count;
    }
    /// <summary>The current track for the sleep timer: a key that changes with the track, whether it plays, and the
    /// seconds left in it (null when the player reports no timeline).</summary>
    public async Task<(string? Key, bool Playing, double? Left)> TrackAsync()
    {
        var session = Selected(await ManagerAsync());
        if (session == null) return (null, false, null);
        var properties = await AnswerAsync(session.TryGetMediaPropertiesAsync());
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
        var session = Selected(manager) ?? throw new InvalidOperationException("Keine Mediensitzung aktiv.");
        return args["action"]?.GetValue<string>() switch
        {
            "toggle" => await AnswerAsync(session.TryTogglePlayPauseAsync()),
            "next" => await AnswerAsync(session.TrySkipNextAsync()),
            "previous" => await AnswerAsync(session.TrySkipPreviousAsync()),
            "seek" => await AnswerAsync(session.TryChangePlaybackPositionAsync(TimeSpan.FromSeconds(Math.Clamp(args["position"]!.GetValue<double>(), 0, session.GetTimelineProperties().EndTime.TotalSeconds)).Ticks)),
            "shuffle" => await AnswerAsync(session.TryChangeShuffleActiveAsync(!(session.GetPlaybackInfo().IsShuffleActive ?? false))),
            "repeat" => await AnswerAsync(session.TryChangeAutoRepeatModeAsync(session.GetPlaybackInfo().AutoRepeatMode == Windows.Media.MediaPlaybackAutoRepeatMode.List ? Windows.Media.MediaPlaybackAutoRepeatMode.None : Windows.Media.MediaPlaybackAutoRepeatMode.List)),
            _ => throw new InvalidOperationException("Unbekannte Medienaktion.")
        };
    }
}
