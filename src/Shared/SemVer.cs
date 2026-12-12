using System;
using System.Globalization;

namespace EmberDeck.Services;

/// <summary>
/// Version order after Semantic Versioning 2.0 for the app (update check) and the setup (update, repair or older
/// version): the core X.Y.Z counts numerically, a pre-release ("-beta.2") comes before the release of the same core,
/// pre-release identifiers compare numerically or by character, and build metadata ("+abc") does not count.
/// Shared source: compiled into the app and the .NET Framework setup, so no newer library APIs.
/// </summary>
internal static class SemVer
{
    /// <summary>Negative, zero or positive as <paramref name="a"/> is older, equal or newer than <paramref name="b"/>;
    /// null when one of them is not a version (only X.Y.Z with optional pre-release and build metadata, optional "v").</summary>
    internal static int? Compare(string? a, string? b)
    {
        if (!TryParse(a, out var x) || !TryParse(b, out var y)) return null;
        for (var i = 0; i < 3; i++)
            if (x.Core[i] != y.Core[i]) return x.Core[i].CompareTo(y.Core[i]);
        // Same core: the release is newer than any of its pre-releases.
        if (x.Pre.Length == 0 || y.Pre.Length == 0) return x.Pre.Length == y.Pre.Length ? 0 : x.Pre.Length == 0 ? 1 : -1;
        for (var i = 0; i < Math.Min(x.Pre.Length, y.Pre.Length); i++)
        {
            var order = Identifier(x.Pre[i], y.Pre[i]);
            if (order != 0) return order;
        }
        return x.Pre.Length.CompareTo(y.Pre.Length);
    }

    /// <summary>True for a stable release (no pre-release part).</summary>
    internal static bool IsStable(string? version) => TryParse(version, out var parsed) && parsed.Pre.Length == 0;

    private readonly struct Parsed
    {
        public Parsed(long[] core, string[] pre) { Core = core; Pre = pre; }
        public long[] Core { get; }
        public string[] Pre { get; }
    }

    private static bool TryParse(string? text, out Parsed parsed)
    {
        parsed = default;
        if (string.IsNullOrWhiteSpace(text) || text!.Length > 128) return false;
        var value = text.Trim();
        if (value.StartsWith("v", StringComparison.OrdinalIgnoreCase)) value = value.Substring(1);
        var plus = value.IndexOf('+');
        if (plus >= 0) value = value.Substring(0, plus);
        var dash = value.IndexOf('-');
        var core = dash < 0 ? value : value.Substring(0, dash);
        var pre = dash < 0 ? Array.Empty<string>() : value.Substring(dash + 1).Split('.');
        var parts = core.Split('.');
        if (parts.Length != 3) return false;
        var numbers = new long[3];
        for (var i = 0; i < 3; i++)
            if (!Numeric(parts[i]) || !long.TryParse(parts[i], NumberStyles.None, CultureInfo.InvariantCulture, out numbers[i])) return false;
        foreach (var identifier in pre)
        {
            if (identifier.Length == 0) return false;
            foreach (var ch in identifier) if (!(ch is >= '0' and <= '9' or >= 'a' and <= 'z' or >= 'A' and <= 'Z' or '-')) return false;
        }
        parsed = new Parsed(numbers, pre);
        return true;
    }

    private static bool Numeric(string text)
    {
        if (text.Length is 0 or > 9) return false;
        foreach (var ch in text) if (ch is < '0' or > '9') return false;
        return true;
    }

    /// <summary>Numeric identifiers compare as numbers and come before alphanumeric ones; others compare by character.</summary>
    private static int Identifier(string a, string b)
    {
        var aNumber = Numeric(a); var bNumber = Numeric(b);
        if (aNumber && bNumber) return long.Parse(a, CultureInfo.InvariantCulture).CompareTo(long.Parse(b, CultureInfo.InvariantCulture));
        if (aNumber) return -1;
        if (bNumber) return 1;
        return Math.Sign(string.CompareOrdinal(a, b));
    }
}
