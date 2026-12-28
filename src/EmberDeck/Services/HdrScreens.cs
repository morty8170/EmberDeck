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
    /// <param name="states"><see cref="HdrService.State"/>, or <see cref="Unreadable"/>.</param>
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

    /// <summary>Nobody knows: never the last state, and never "off".</summary>
    public static JsonArray Unreadable(IEnumerable<string> ids) => new([.. ids.Select(id => (JsonNode)new HdrScreen(id, HdrState.Unknown).ToJson())]);

    /// <summary>Asks Windows now and at most <paramref name="limit"/> long; without an answer every screen is unknown.</summary>
    public static async Task<JsonArray> ReadAsync(HdrService hdr, IReadOnlyList<MonitorInfo> monitors, string? deckId, TimeSpan limit)
    {
        try
        {
            await hdr.ReadAsync().WaitAsync(limit);
            if (View(monitors, deckId, hdr.State) is { } screens) return screens;
        }
        catch (TimeoutException) { /* said below */ }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("hdr", ex); }
        return View(monitors, deckId, Unreadable)!;
    }
}
