using System.Globalization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Report;

/// <summary>
/// The id a report carries in its first lines, its file name and its last line ("ED-261213-K7QF"): the day it was made
/// and four random characters without the look-alikes 0/O and 1/I, so it can be read out or typed from a screenshot.
/// New for every report and never derived from the PC (no hardware ids, no hashes of names): two reports of one PC
/// cannot be linked through it.
/// </summary>
internal static partial class ReportId
{
    public const string Alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

    public static string New(DateTimeOffset now)
    {
        Span<char> tail = stackalloc char[4];
        for (var i = 0; i < tail.Length; i++) tail[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
        return "ED-" + now.ToString("yyMMdd", CultureInfo.InvariantCulture) + "-" + new string(tail);
    }

    public static bool Valid(string? id) => id != null && Pattern().IsMatch(id);

    [GeneratedRegex(@"^ED-[0-9]{6}-[2-9A-HJ-NP-Z]{4}$", RegexOptions.CultureInvariant)]
    private static partial Regex Pattern();
}
