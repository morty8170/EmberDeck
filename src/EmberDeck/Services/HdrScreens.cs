using EmberDeck.Services.Capture;

namespace EmberDeck.Services;

/// <summary>The screens of the HDR card: what <see cref="HdrService"/> says about each, with where it stands (the names of the
/// capture card, <see cref="CaptureScreens"/>), its number and which one is the main one. For the state key "hdr" and, read
/// afresh, for a phone or tablet ("display.list"). Pure but for the read.</summary>
internal static class HdrScreens
{
    /// <summary><c>[{ id, state, reason?, busy?, place, number, main? }]</c> in the order the screens stand in, EmberDeck's own
    /// last; null before the first read.</summary>
    /// <param name="deckId">The screen the deck is visible on right now, else null.</param>
    /// <param name="states"><see cref="HdrService.State"/>, or <see cref="HdrService.Unreadable"/>.</param>
    public static JsonArray? View(IReadOnlyList<MonitorInfo> monitors, string? deckId, Func<IEnumerable<string>, JsonArray?> states)
    {
        var places = CaptureScreens.Places(monitors, deckId);
        if (states(places.Select(p => p.Monitor.Id)) is not { } screens) return null;
        var main = CaptureScreens.MainScreen(monitors, deckId);
        foreach (var (at, screen) in places.Zip(screens))
        {
            screen!["place"] = CaptureWords.Word(at.Place);
            screen["number"] = at.Number;
            if (at.Monitor == main) screen["main"] = true;
        }
        return screens;
    }

    /// <summary>Asks Windows now and at most <paramref name="limit"/> long; without an answer every screen that could be
    /// switched is unknown.</summary>
    public static async Task<JsonArray> ReadAsync(HdrService hdr, IReadOnlyList<MonitorInfo> monitors, string? deckId, TimeSpan limit)
    {
        try
        {
            await hdr.ReadAsync().WaitAsync(limit);
            if (View(monitors, deckId, hdr.State) is { } screens) return screens;
        }
        catch (TimeoutException) { /* said below */ }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("hdr", ex); }
        return View(monitors, deckId, hdr.Unreadable)!;
    }
}

/// <summary>The screens the HDR card stands on. A screen is dark while its HDR is switched and Windows may leave it out of its
/// list then: the card would lose the switch that was just tapped, name the others anew, and the next tap would hit another
/// screen. So the list and EmberDeck's own screen stay what they were when the switch began, until a list was read that no
/// switch disturbed. One that Windows never comes back from holds nothing. UI thread only.</summary>
internal sealed class HdrDesk(HdrService hdr)
{
    private IReadOnlyList<MonitorInfo> _monitors = [];
    private string? _deckId;
    private int? _calm;

    /// <summary>The connected monitors as just read.</summary>
    /// <param name="calm"><see cref="HdrService.Calm"/> from before the read.</param>
    public void Seen(IReadOnlyList<MonitorInfo> monitors, int? calm)
    {
        if (calm == null || calm != hdr.Calm) return;
        _monitors = monitors; _calm = calm;
    }

    /// <param name="deck">The screen the deck is visible on right now, else null; asked only while no list is held.</param>
    public (IReadOnlyList<MonitorInfo> Monitors, string? DeckId) Now(Func<string?> deck)
    {
        if (_calm != null && _calm == hdr.Calm) _deckId = deck();
        return (_monitors, _deckId);
    }
}
