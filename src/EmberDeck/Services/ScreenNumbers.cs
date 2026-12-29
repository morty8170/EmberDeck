using System.Globalization;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>
/// The number of a screen as Windows itself shows it ("Identifizieren" in Einstellungen › System › Anzeige), and the name that comes from it.
/// Windows has no call that says it. Its settings count the active paths of the display configuration in the order Windows gives them, the first
/// one is 1; PowerToys, Microsoft's own tool, reads the number of its PowerDisplay the same way (its design document, "Monitor Number"). The number
/// in <c>\\.\DISPLAYn</c> is another one: it names an output of a graphics card. It is only used as long as Windows has never given all the paths.
/// <para>The one place that counts screens. A number holds for the moment: a screen that is switched off changes the others', as in Windows'
/// settings. So it is shown and never saved; what is kept is <see cref="MonitorInfo.Id"/>.</para>
/// </summary>
internal static partial class ScreenNumbers
{
    private const int Tries = 5;
    private static readonly DisplayConfig Real = new();
    /// <summary>The numbers of the last whole answer, by <see cref="MonitorInfo.Id"/>.</summary>
    private static readonly Dictionary<string, int> Last = new(StringComparer.Ordinal);

    /// <summary>What a screen is called everywhere, in both languages (src/ui/src/screens/screenNames.ts); without a number only "Monitor".</summary>
    public static string Name(int number) => number > 0 ? "Monitor " + number.ToString(CultureInfo.InvariantCulture) : "Monitor";

    /// <summary>The screens with Windows' numbers. An answer without one of them (a screen that is dark for a moment) changes nothing: those that are
    /// known keep theirs, or "Monitor 1" would be another screen for a look. Without any earlier answer all of them have the number of their
    /// name: beside each other the two kinds of numbers could say the same one twice. Any thread.</summary>
    /// <param name="windows">Tests: invented paths, and <paramref name="last"/> what is remembered of them.</param>
    public static MonitorInfo[] With(IReadOnlyList<MonitorInfo> screens, IDisplayConfig? windows = null, Dictionary<string, int>? last = null)
    {
        var numbers = Read(windows ?? Real);
        last ??= windows == null ? Last : [];
        lock (last)
        {
            if (screens.All(screen => numbers.ContainsKey(screen.DeviceName)))
            {
                last.Clear();
                foreach (var screen in screens) last[screen.Id] = numbers[screen.DeviceName];
            }
            else if (!screens.Any(screen => last.ContainsKey(screen.Id))) return [.. screens];
            // One that has just come and that no answer has named yet: the first number that is free.
            var free = 0;
            int Free() { do free++; while (last.ContainsValue(free)); return free; }
            return [.. screens.Select(screen => screen with { Number = last.TryGetValue(screen.Id, out var number) ? number : Free() })];
        }
    }

    /// <summary>By device name. Two screens with the same picture are two paths, and the picture has the number of the first.</summary>
    private static Dictionary<string, int> Read(IDisplayConfig windows)
    {
        var numbers = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var error = windows.Paths(out var paths);
        for (var tries = 1; error == Win32Code.InsufficientBuffer && tries < Tries; tries++) error = windows.Paths(out paths);
        if (error != Win32Code.Success) return numbers;
        for (var i = 0; i < paths.Length; i++)
            if (windows.SourceName(paths[i].Source, out var name) == Win32Code.Success && name.Length > 0) numbers.TryAdd(name, i + 1);
        return numbers;
    }

    /// <summary>The number in a device name; 0: none.</summary>
    public static int Of(string deviceName) => int.TryParse(Digits().Match(deviceName).Value, NumberStyles.None, CultureInfo.InvariantCulture, out var number) ? number : 0;
    [GeneratedRegex(@"[0-9]{1,9}\z", RegexOptions.CultureInvariant)] private static partial Regex Digits();
}
