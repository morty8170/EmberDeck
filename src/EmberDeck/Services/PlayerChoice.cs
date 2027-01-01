namespace EmberDeck.Services;

/// <summary>Which of several open players the deck shows and controls. Windows puts the one first that was started or touched last, so a
/// stream in the browser took the place of the music that went on beside it. Here music that plays comes first, then whatever else
/// plays; while nothing plays, the last one stays. The person's own pick goes before all of it.</summary>
internal sealed class PlayerChoice
{
    /// <summary>An open player. <paramref name="Music"/>: a program for music (<see cref="MusicService.PlaysMusic"/>).</summary>
    internal readonly record struct Player(string Id, bool Playing, bool Music);

    /// <summary>How long a player that stopped keeps its place beside another one that plays: between two tracks some are silent for a
    /// moment, and nobody wants the card to change there and back.</summary>
    internal static readonly TimeSpan Silence = TimeSpan.FromSeconds(3);

    private readonly Lock _gate = new();
    private string? _picked, _shown;
    /// <summary>The picked player has played since it was picked.</summary>
    private bool _heard;
    /// <summary>When the shown player was last seen playing.</summary>
    private DateTimeOffset _played = DateTimeOffset.MinValue;

    public string? Shown { get { lock (_gate) return _shown; } }
    public bool Picked { get { lock (_gate) return _picked != null; } }

    /// <summary>The person's own pick, or null: chosen automatically again. It lasts until that player closes, or until it has played and
    /// stopped while another one plays; picked while it is silent, it waits for the person to start it.</summary>
    public void Pick(string? id)
    {
        lock (_gate)
        {
            _picked = id;
            _heard = false;
            if (id != null) Show(id, false, DateTimeOffset.MinValue);
        }
    }

    /// <summary>The player to show now. <paramref name="current"/>: the one Windows puts first; it decides between players alike.</summary>
    public string? Next(IReadOnlyCollection<Player> players, string? current, DateTimeOffset now)
    {
        lock (_gate)
        {
            if (players.All(p => p.Id != _shown)) _shown = null;
            var plays = _shown != null && players.Any(p => p.Id == _shown && p.Playing);
            if (plays) _played = now;
            var holds = _shown != null && now - _played < Silence;
            if (_picked != null)
            {
                _heard |= plays;
                if (_shown == null || (_heard && !holds && players.Any(p => p.Playing && p.Id != _picked))) _picked = null;
                else return _picked;
            }
            bool Plays(Player p) => p.Playing || (holds && p.Id == _shown);
            var next = Best(players.Where(p => p.Music && Plays(p))) ?? Best(players.Where(Plays)) ?? _shown ?? Best(players);
            if (next != _shown) Show(next, players.Any(p => p.Id == next && p.Playing), now);
            return next;

            string? Best(IEnumerable<Player> alike)
            {
                var ids = alike.Select(p => p.Id).ToList();
                return ids.Count == 0 ? null : current != null && ids.Contains(current) ? current : _shown != null && ids.Contains(_shown) ? _shown : ids[0];
            }
        }
    }

    private void Show(string? id, bool playing, DateTimeOffset now) => (_shown, _played) = (id, playing ? now : DateTimeOffset.MinValue);
}
