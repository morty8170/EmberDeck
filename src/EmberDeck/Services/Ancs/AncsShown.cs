using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services.Ancs;

/// <summary>
/// What of the iPhone lies in the <see cref="PhoneInbox"/>, over all connections. The iPhone numbers its notifications anew
/// for each one, so a notice is recognised by a hash of what it says and when: after a new connection the same one keeps its
/// place (also as read or deleted), and what the iPhone does not list any more goes. Holds no text. It also keeps the
/// person's choice: whatever lies there under more than an app may show now goes at once, connected or not.
/// </summary>
internal sealed class AncsShown(PhoneInbox inbox, IAncsApps apps)
{
    private const string Phone = "iphone";

    private readonly object _gate = new();
    private readonly byte[] _hashKey = RandomNumberGenerator.GetBytes(32);
    private readonly Dictionary<string, (string AppId, AncsRule Rule, string Print)> _notices = new(StringComparer.Ordinal);
    private readonly HashSet<string> _before = new(StringComparer.Ordinal);

    /// <summary>A new connection: everything there is of the one before until the iPhone names it again.</summary>
    public void Begin()
    {
        lock (_gate)
        {
            _before.Clear();
            _before.UnionWith(_notices.Keys);
        }
    }

    /// <summary>The iPhone has listed what it has: what it did not name is gone there.</summary>
    public void Listed()
    {
        lock (_gate)
        {
            foreach (var key in _before) _notices.Remove(key);
            if (_before.Count > 0) inbox.Put(Phone, [], [.. _before]);
            _before.Clear();
        }
    }

    /// <summary>The hash of a notice; only this run of EmberDeck can make it.</summary>
    public string Print(params string?[] parts) =>
        Convert.ToBase64String(HMACSHA256.HashData(_hashKey, Encoding.UTF8.GetBytes(string.Join('\0', parts))));

    /// <summary>The inbox's key for a notice of this connection that has none yet: the one it had before, or a new one.</summary>
    public string KeyFor(string print)
    {
        lock (_gate)
        {
            var key = _before.FirstOrDefault(k => _notices[k].Print == print);
            if (key == null) return Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
            _before.Remove(key);
            return key;
        }
    }

    /// <summary>Shows a notice that was fetched under <paramref name="rule"/>, unless the person has changed that rule
    /// meanwhile. Rule and inbox under one lock: a choice taken back never comes too late.</summary>
    public void Put(PhoneItem item, string appId, AncsRule rule, string print)
    {
        lock (_gate)
        {
            if (apps.RuleFor(appId) != rule) return;
            _notices[item.Key] = (appId, rule, print);
            inbox.Put(Phone, [item]);
        }
    }

    public void Remove(string key)
    {
        lock (_gate)
        {
            _before.Remove(key);
            if (_notices.Remove(key)) inbox.Put(Phone, [], [key]);
        }
    }

    /// <summary>The person's choice changed.</summary>
    public void Check()
    {
        lock (_gate)
            foreach (var key in _notices.Where(n => apps.RuleFor(n.Value.AppId) < n.Value.Rule).Select(n => n.Key).ToArray()) Remove(key);
    }

    /// <summary>Sharing ends.</summary>
    public void Clear()
    {
        lock (_gate)
        {
            _before.Clear();
            _notices.Clear();
            inbox.Drop(Phone);
        }
    }
}
