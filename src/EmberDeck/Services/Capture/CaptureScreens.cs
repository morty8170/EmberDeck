using System.Globalization;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Capture;

/// <summary>A connected screen with its name on the card. <paramref name="Number"/>: as Windows counts (<c>\\.\DISPLAY2</c> is 2).</summary>
internal sealed record PlacedScreen(MonitorInfo Monitor, CapturePlace Place, int Number);

/// <summary>Which screen is which: names by place instead of numbers nobody knows, what "the main screen" means, and which screen
/// a key stands for. A missing screen is said, never replaced by another one. Pure.</summary>
internal static partial class CaptureScreens
{
    /// <summary>Every connected screen in the order of the card: by place, numbers rising, EmberDeck's own last.</summary>
    /// <param name="deckId">The screen the deck is visible on right now, else null.</param>
    public static IReadOnlyList<PlacedScreen> Places(IReadOnlyList<MonitorInfo> monitors, string? deckId)
    {
        var deck = monitors.Count > 1 ? monitors.FirstOrDefault(m => m.Id == deckId) : null;
        var own = monitors.Where(m => m != deck).ToArray();
        var named = own.Length switch
        {
            0 => [],
            1 => Name(own, CapturePlace.Only),
            2 => Beside(own[0], own[1])
                ? Name(ByX(own), CapturePlace.Left, CapturePlace.Right)
                : Name(ByY(own), CapturePlace.Top, CapturePlace.Bottom),
            3 when Row(ByX(own)) => Name(ByX(own), CapturePlace.Left, CapturePlace.Middle, CapturePlace.Right),
            3 when Column(ByY(own)) => Name(ByY(own), CapturePlace.Top, CapturePlace.Middle, CapturePlace.Bottom),
            _ => Name([.. own.OrderBy(Number)], [.. own.Select(_ => CapturePlace.Number)]),
        };
        return deck == null ? named : [.. named, new PlacedScreen(deck, CapturePlace.Deck, Number(deck))];
    }

    /// <summary>What "screen:main" takes: Windows' main screen, or the largest other one while EmberDeck is shown there.</summary>
    public static MonitorInfo? MainScreen(IReadOnlyList<MonitorInfo> monitors, string? deckId)
    {
        var main = monitors.FirstOrDefault(m => m.Primary);
        if (main != null && (main.Id != deckId || monitors.Count == 1)) return main;
        return monitors.Where(m => m.Id != deckId).OrderByDescending(m => (long)m.Width * m.Height).ThenBy(Number).FirstOrDefault() ?? monitors.FirstOrDefault();
    }

    /// <summary>The saved keys whose screen is connected. A screen on another port is found again by its model
    /// (<see cref="MonitorService.Resolve"/>), unless it could just as well be another one: it has a key of its own, or two keys
    /// would fit.</summary>
    public static IReadOnlyDictionary<string, MonitorInfo> Connected(IReadOnlyDictionary<string, SavedScreen> saved, IReadOnlyList<MonitorInfo> monitors)
    {
        var found = new Dictionary<string, MonitorInfo>(StringComparer.Ordinal);
        foreach (var (key, screen) in saved)
            if (monitors.FirstOrDefault(m => m.Id == screen.Monitor) is { } exact) found[key] = exact;
        var moved = saved.Where(s => !found.ContainsKey(s.Key)).Select(s => (s.Key, Screen: MonitorService.Resolve(s.Value.Monitor, monitors)))
            .Where(s => s.Screen != null && !found.ContainsValue(s.Screen)).GroupBy(s => s.Screen!.Id).Where(same => same.Count() == 1).Select(same => same.Single()).ToArray();
        foreach (var (key, screen) in moved) found[key] = screen!;
        return found;
    }

    /// <summary>The screen of a card's key ("screen:main", "screen:&lt;16 hex&gt;"); null when it is missing or the key is none of a screen.</summary>
    public static MonitorInfo? Of(string? key, IReadOnlyList<MonitorInfo> monitors, string? deckId, IReadOnlyDictionary<string, SavedScreen> saved) =>
        key == "screen:main" ? MainScreen(monitors, deckId)
        : key?.StartsWith("screen:", StringComparison.Ordinal) == true ? Connected(saved, monitors).GetValueOrDefault(key["screen:".Length..]) : null;

    /// <summary>The screen for clips: the chosen one, else the game's, else the main one. Never EmberDeck's own unless it is the
    /// only one. Null: missing.</summary>
    /// <param name="clipScreen">"auto" or 16 hex.</param>
    public static MonitorInfo? ForClips(string clipScreen, string? gameMonitorId, IReadOnlyList<MonitorInfo> monitors, string? deckId, IReadOnlyDictionary<string, SavedScreen> saved)
    {
        bool Allowed(MonitorInfo screen) => screen.Id != deckId || monitors.Count == 1;
        if (clipScreen != "auto") return Connected(saved, monitors).GetValueOrDefault(clipScreen) is { } chosen && Allowed(chosen) ? chosen : null;
        return monitors.FirstOrDefault(m => m.Id == gameMonitorId && Allowed(m)) ?? MainScreen(monitors, deckId);
    }

    /// <summary>The connected screens as the interface gets them.</summary>
    public static IReadOnlyList<CaptureScreen> View(IReadOnlyList<MonitorInfo> monitors, string? deckId, IReadOnlyDictionary<string, SavedScreen> saved)
    {
        var main = MainScreen(monitors, deckId);
        var keys = Connected(saved, monitors).DistinctBy(s => s.Value.Id).ToDictionary(s => s.Value.Id, s => s.Key, StringComparer.Ordinal);
        return [.. Places(monitors, deckId).Select(p => new CaptureScreen(p.Monitor.Id, p.Place, p.Number, keys.GetValueOrDefault(p.Monitor.Id), p.Monitor == main))];
    }

    /// <summary>The saved keys whose screen is not connected.</summary>
    public static IReadOnlyList<string> Missing(IReadOnlyList<MonitorInfo> monitors, IReadOnlyDictionary<string, SavedScreen> saved)
    {
        var connected = Connected(saved, monitors);
        return [.. saved.Keys.Where(key => !connected.ContainsKey(key)).Order(StringComparer.Ordinal)];
    }

    private static PlacedScreen[] Name(MonitorInfo[] screens, params CapturePlace[] places) => [.. screens.Select((m, i) => new PlacedScreen(m, places[i], Number(m)))];
    private static int Number(MonitorInfo screen) => int.TryParse(Digits().Match(screen.DeviceName).Value, NumberStyles.None, CultureInfo.InvariantCulture, out var number) ? number : 0;
    [GeneratedRegex(@"[0-9]{1,9}\z", RegexOptions.CultureInvariant)] private static partial Regex Digits();

    private static double X(MonitorInfo m) => m.X + m.Width / 2d;
    private static double Y(MonitorInfo m) => m.Y + m.Height / 2d;
    private static MonitorInfo[] ByX(MonitorInfo[] screens) => [.. screens.OrderBy(X).ThenBy(Y).ThenBy(Number)];
    private static MonitorInfo[] ByY(MonitorInfo[] screens) => [.. screens.OrderBy(Y).ThenBy(X).ThenBy(Number)];
    /// <summary>The distance of two centres, measured in their mean width and their mean height.</summary>
    private static (double X, double Y) Apart(MonitorInfo a, MonitorInfo b) => (Math.Abs(X(a) - X(b)) * 2 / Math.Max(1, a.Width + b.Width), Math.Abs(Y(a) - Y(b)) * 2 / Math.Max(1, a.Height + b.Height));
    private static bool Beside(MonitorInfo a, MonitorInfo b) => Apart(a, b) is var d && d.X >= d.Y;
    private static bool Row(MonitorInfo[] sorted) => sorted.Zip(sorted.Skip(1)).All(pair => Beside(pair.First, pair.Second) && Apart(pair.First, pair.Second).X >= .5);
    private static bool Column(MonitorInfo[] sorted) => sorted.Zip(sorted.Skip(1)).All(pair => !Beside(pair.First, pair.Second) && Apart(pair.First, pair.Second).Y >= .5);
}