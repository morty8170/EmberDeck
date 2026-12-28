namespace EmberDeck.Services;

// Whether a game can start, for the step "game" of a shortcut: known before the first step runs.
public sealed partial class GameService
{
    /// <summary>Throws what <see cref="LaunchAsync"/> would throw before it starts anything: not in the library, nothing to
    /// start, and, with <paramref name="withoutQuestions"/>, a game that would ask on the PC first. Starts and asks nothing.</summary>
    public async Task RequireStartableAsync(string id, Func<Exception>? withoutQuestions = null)
    {
        var (game, _, guessed) = await Task.Run(() => LaunchTarget(id));
        if (withoutQuestions != null && (guessed || _confirmManual.Contains(game.Id))) throw withoutQuestions();
    }

    /// <summary>The game's title for the question before it starts, from the library as it was read last (the check above has just
    /// done so); null when it is not there.</summary>
    public string? Title(string id) => Array.Find(_games, game => game.Id == id)?.Title;
}