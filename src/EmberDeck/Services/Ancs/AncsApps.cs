namespace EmberDeck.Services.Ancs;

/// <summary>What the person allows for one app of the iPhone. The iPhone itself knows only "all or nothing" for a PC.</summary>
public enum AncsRule
{
    /// <summary>Nothing of it, and its texts are never asked for.</summary>
    Never,
    /// <summary>That something came; its texts are never asked for.</summary>
    NameOnly,
    WithText,
}

/// <summary>An app the iPhone sent something of, for the choice in the settings.</summary>
public sealed record AncsApp(string Id, string Name, AncsRule Rule);

/// <summary>The person's choice of apps.</summary>
public interface IAncsApps
{
    /// <summary>A rule changed (not: an app was seen).</summary>
    event Action? Changed;
    /// <summary>The rule for an app; <see cref="AncsRule.Never"/> for one nobody chose.</summary>
    AncsRule RuleFor(string appId);
    /// <summary>The iPhone sent something of this app: it can be offered in the settings.</summary>
    void Seen(string appId, string? name);
}

/// <summary>
/// The choice in memory: every app starts with "never", and apps turn up by themselves when the iPhone sends something of them
/// (it has no list to ask for). Which apps somebody uses says something about them: nothing of this goes into the profile, a
/// log or a report. Thread-safe.
/// </summary>
public sealed class AncsApps : IAncsApps
{
    /// <summary>Apps remembered at most; chosen ones stay.</summary>
    public const int MaxSeen = 200;
    private const int NameLimit = 60;

    private readonly object _gate = new();
    private readonly Dictionary<string, (string Name, AncsRule Rule, long Order)> _apps = new(StringComparer.Ordinal);
    private long _order;

    public event Action? Changed;

    public AncsRule RuleFor(string appId) { lock (_gate) return _apps.TryGetValue(appId, out var app) ? app.Rule : AncsRule.Never; }

    public void Seen(string appId, string? name)
    {
        ArgumentException.ThrowIfNullOrEmpty(appId);
        lock (_gate)
        {
            var known = _apps.TryGetValue(appId, out var app);
            _apps[appId] = (PhoneText.Clean(name, NameLimit) ?? (known ? app.Name : PhoneText.Clean(appId, NameLimit) ?? "App"), known ? app.Rule : AncsRule.Never, ++_order);
            if (_apps.Count > MaxSeen && _apps.Where(a => a.Value.Rule == AncsRule.Never).OrderBy(a => a.Value.Order).Select(a => a.Key).FirstOrDefault() is { } oldest) _apps.Remove(oldest);
        }
    }

    /// <summary>The person chooses.</summary>
    public void Set(string appId, AncsRule rule)
    {
        ArgumentException.ThrowIfNullOrEmpty(appId);
        if (!Enum.IsDefined(rule)) throw new ArgumentOutOfRangeException(nameof(rule));
        lock (_gate)
        {
            var known = _apps.TryGetValue(appId, out var app);
            if ((known ? app.Rule : AncsRule.Never) == rule) return;
            _apps[appId] = (known ? app.Name : PhoneText.Clean(appId, NameLimit) ?? "App", rule, ++_order);
        }
        Changed?.Invoke();
    }

    /// <summary>The apps seen or chosen so far, by name.</summary>
    public IReadOnlyList<AncsApp> List()
    {
        lock (_gate) return [.. _apps.Select(a => new AncsApp(a.Key, a.Value.Name, a.Value.Rule)).OrderBy(a => a.Name, StringComparer.CurrentCultureIgnoreCase).ThenBy(a => a.Id, StringComparer.Ordinal)];
    }
}
