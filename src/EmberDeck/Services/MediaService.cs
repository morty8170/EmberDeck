using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;

namespace EmberDeck.Services;

public sealed partial class MediaService(CoverStore? covers = null)
{
    /// <summary>Longest wait for one answer of the Windows media control. A player that hangs (seen with Spotify) must
    /// not stop the 2-second update or the play buttons: the read fails visibly and the next one starts afresh.</summary>
    internal static readonly TimeSpan AnswerTimeout = TimeSpan.FromSeconds(3);
    private readonly CoverStore _covers = covers ?? new CoverStore();
    private GlobalSystemMediaTransportControlsSessionManager? _manager;
    private GlobalSystemMediaTransportControlsSession? _observed;
    private string? _observedId;
    private string? _coverKey, _cover;
    private DateTimeOffset _coverAttempt, _coverSince;
    /// <summary>The open players as last shown, by app id, and which of them was shown last (UI thread).</summary>
    private readonly Dictionary<string, Look> _looks = new(StringComparer.Ordinal);
    private string? _shown;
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
        _observed = null; _observedId = null; _manager = null;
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

    // ---------- Chosen player: with several players music that plays comes first, unless the person picks another one ----------
    private readonly PlayerChoice _choice = new();
    private GlobalSystemMediaTransportControlsSession? Selected(GlobalSystemMediaTransportControlsSessionManager manager)
    {
        var (sessions, current) = (manager.GetSessions(), manager.GetCurrentSession());
        var players = sessions.Select(AsPlayer).ToList();
        var chosen = _choice.Next(players, current?.SourceAppUserModelId, DateTimeOffset.UtcNow);
        if (chosen == null || chosen == current?.SourceAppUserModelId) return current;
        // (A program may have several: the one that plays.)
        var at = Math.Max(players.FindIndex(p => p.Id == chosen && p.Playing), players.FindIndex(p => p.Id == chosen));
        return at < 0 ? current : sessions[at];
    }
    private static PlayerChoice.Player AsPlayer(GlobalSystemMediaTransportControlsSession session)
    {
        var source = session.SourceAppUserModelId;
        try
        {
            var playback = session.GetPlaybackInfo();
            return new(source, playback.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing, MusicService.PlaysMusic(source, playback.PlaybackType == Windows.Media.MediaPlaybackType.Video));
        }
        // Closed a moment ago: it plays nothing.
        catch (Exception ex) when (ex is InvalidOperationException or System.Runtime.InteropServices.COMException) { Log.Swallow("media-player-state", ex); return new(source, false, false); }
    }
    /// <summary>Picks the player to show and control (null: chosen automatically again).</summary>
    public async Task<bool> PreferAsync(string? source)
    {
        var manager = await ManagerAsync();
        if (string.IsNullOrEmpty(source)) _choice.Pick(null);
        else if (manager.GetSessions().Any(s => s.SourceAppUserModelId == source)) _choice.Pick(source);
        else throw new InvalidOperationException("Diese Wiedergabe läuft nicht mehr.");
        Observe(); Changed?.Invoke();
        return true;
    }

    // Follow the shown session so play/pause and track changes are pushed instead of polled.
    private void Observe() => Observe(_manager is { } manager ? Selected(manager) : null);
    private void Observe(GlobalSystemMediaTransportControlsSession? session)
    {
        if (ReferenceEquals(session, _observed)) return;
        if (_observed != null)
        {
            _observed.PlaybackInfoChanged -= OnSessionChanged;
            _observed.MediaPropertiesChanged -= OnSessionChanged;
            _observed.TimelinePropertiesChanged -= OnSessionChanged;
        }
        _observed = session; _observedId = session?.SourceAppUserModelId;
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
        // Another one may have its turn without Windows reporting anything: the music goes on, or has been silent for a while.
        if (session?.SourceAppUserModelId != _observedId) Observe(session);
        // (A player that is opened again starts afresh.)
        if (session == null) { _looks.Clear(); _shown = null; return JsonOptions.Node(new { available = false }); }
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
            if (properties.Thumbnail != null) _cover = await CoverAsync(properties.Thumbnail, new Shown(this));
        }
        var playing = playback.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
        // Players update the timeline only every few seconds. positionAt lets the UI advance the
        // position smoothly from the moment the player last reported it.
        // Some players keep the pre-pause timestamp after resuming; never extrapolate across a pause.
        var (source, seen) = (session.SourceAppUserModelId, DateTimeOffset.UtcNow);
        var look = _looks[source] = Look.At(_looks.TryGetValue(source, out var before) ? before : null, _shown == source, properties.Title + properties.Artist, playing, seen);
        _shown = source;
        foreach (var closed in _looks.Keys.Except(sessions.Select(s => s.SourceAppUserModelId)).ToList()) _looks.Remove(closed);
        var positionAt = PositionAt(timeline.LastUpdatedTime, look.Since, seen);
        return JsonOptions.Node(new { available = true, source = session.SourceAppUserModelId, appName = MusicService.AppName(session.SourceAppUserModelId), title = properties.Title, artist = properties.Artist, album = properties.AlbumTitle, cover = _cover, playing, position = timeline.Position.TotalSeconds, positionAt, duration = timeline.EndTime.TotalSeconds, shuffle = playback.IsShuffleActive, repeat = playback.AutoRepeatMode?.ToString(), controls = new { play = controls.IsPlayPauseToggleEnabled, next = controls.IsNextEnabled, previous = controls.IsPreviousEnabled, seek = controls.IsPlaybackPositionEnabled, shuffle = controls.IsShuffleEnabled, repeat = controls.IsRepeatEnabled }, sessions = sessions.Select(x => x.SourceAppUserModelId).ToArray(), sessionNames = sessions.Select(x => MusicService.AppName(x.SourceAppUserModelId) ?? "").ToArray(), chosen = _choice.Picked });
    }
    /// <summary>A track's picture into the cover store, or null when it is none EmberDeck shows.</summary>
    private async Task<string?> CoverAsync(IRandomAccessStreamReference picture, IWait wait)
    {
        using var stream = await wait.For(picture.OpenReadAsync());
        if (!(stream.Size is > 0 and < 3_000_000 && stream.ContentType is "image/png" or "image/jpeg" or "image/webp")) return null;
        using var reader = new DataReader(stream.GetInputStreamAt(0)); await wait.For(reader.LoadAsync((uint)stream.Size));
        var bytes = new byte[stream.Size]; reader.ReadBytes(bytes);
        // Only the address goes to the dashboard; the picture itself is served once by the cover store.
        return _covers.Add(bytes, stream.ContentType);
    }
    /// <summary>What a player was seen doing: its title, whether it played, since when at the earliest, and when it was seen last.</summary>
    internal readonly record struct Look(string Track, bool Playing, DateTimeOffset Since, DateTimeOffset Last)
    {
        /// <param name="shown">It was the player shown until now.</param>
        public static Look At(Look? before, bool shown, string track, bool playing, DateTimeOffset now) => before switch
        {
            // Never seen: it may be playing for long, so nothing limits its own time.
            null => new(track, playing, DateTimeOffset.MinValue, now),
            { } same when same.Track == track && same.Playing == playing => same with { Last = now },
            // It changed just now, or, while another player was shown, some time after it was seen last.
            { } other => new(track, playing, shown ? now : other.Last, now),
        };
    }
    /// <summary>When the reported position was true: the player's own time, unless it is missing or in the future, and
    /// never before the last play/pause change (some players keep the pre-pause time after resuming; <see cref="Look"/>).</summary>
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
    /// <summary>Whether a command is for the player it would reach. The interface names the one shown when it was tapped: until the
    /// new state arrives after a change of players, a pause or a jump for the one before would hit the next. Shortcuts, steps and pages
    /// of an older version name none and mean the one shown.</summary>
    internal static bool Meant(JsonNode args, string shown) => Arg.OptStr(args, "source") is not { Length: > 0 } source || source == shown;
    public async Task<bool> ControlAsync(JsonNode args)
    {
        var manager = await ManagerAsync();
        // (A tap on the player that is shown reaches it, even if another one is just about to take its place.)
        var tapped = Arg.OptStr(args, "source") is { Length: > 0 } source && source == _choice.Shown ? manager.GetSessions().FirstOrDefault(s => s.SourceAppUserModelId == source) : null;
        var session = tapped ?? Selected(manager) ?? throw new InvalidOperationException("Keine Mediensitzung aktiv.");
        if (!Meant(args, session.SourceAppUserModelId)) return false;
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
