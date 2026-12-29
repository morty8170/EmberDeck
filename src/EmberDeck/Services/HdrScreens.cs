using EmberDeck.Services.Capture;

namespace EmberDeck.Services;

/// <summary>The screens of the HDR card: what <see cref="HdrService"/> says about each, with its number (its name,
/// <see cref="ScreenNumbers"/>), where it stands and which one is Windows' main one. For the state key "hdr" and, read
/// afresh, for a phone or tablet ("display.list"). Pure but for the read.</summary>
internal static class HdrScreens
{
    /// <summary><c>[{ id, state, reason?, busy?, place, number, main?, deck? }]</c>, the numbers rising; null before the first read.</summary>
    /// <param name="deckId">The screen the deck takes (<see cref="DeckScope.TakenScreen"/>), else null.</param>
    /// <param name="states"><see cref="HdrService.State"/>, or <see cref="HdrService.Unreadable"/>.</param>
    public static JsonArray? View(IReadOnlyList<MonitorInfo> monitors, string? deckId, Func<IEnumerable<string>, JsonArray?> states)
    {
        var places = CaptureScreens.Places(monitors);
        if (states(places.Select(p => p.Monitor.Id)) is not { } screens) return null;
        foreach (var (at, screen) in places.Zip(screens))
        {
            screen!["place"] = CaptureWords.Word(at.Place);
            screen["number"] = at.Number;
            if (at.Monitor.Primary) screen["main"] = true;
            if (monitors.Count > 1 && at.Monitor.Id == deckId) screen["deck"] = true;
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

/// <summary>The screens the HDR card stands on. A screen is dark while its HDR is switched, some only once Windows says that it
/// is done, and Windows may leave a dark one out of its list: the card would lose the switch that was just tapped, name the
/// others anew, and the next tap would hit another screen. So the list, and which screen is EmberDeck's own, stay what they
/// were when the switch began, and for a few more looks only a list with all of them counts. UI thread only.</summary>
internal sealed class HdrDesk
{
    /// <summary>So many looks after a switch (one every 2 s) a missing screen is dark, not gone.</summary>
    internal const int Settling = 4;
    private int _calm, _looks;
    public IReadOnlyList<MonitorInfo> Monitors { get; private set; } = [];
    /// <summary>The screen the deck takes, else null.</summary>
    public string? DeckId { get; private set; }

    /// <summary>A look at the connected monitors.</summary>
    /// <param name="before"><see cref="HdrService.Calm"/> from before the look and, as <paramref name="after"/>, from after it:
    /// null or two different ones mean that a switch disturbed it.</param>
    public void Seen(IReadOnlyList<MonitorInfo> monitors, string? deckId, int? before, int? after)
    {
        if (before is not { } calm || before != after) return;
        if (calm != _calm) (_calm, _looks) = (calm, 0);
        // (0: nothing was switched yet.)
        if (calm > 0 && _looks++ < Settling && (deckId != DeckId || Monitors.Any(old => monitors.All(m => m.Id != old.Id)))) return;
        Monitors = monitors; DeckId = deckId;
    }
}
