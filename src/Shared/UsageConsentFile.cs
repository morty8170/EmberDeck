using System;
using System.Globalization;
using System.IO;
using System.Text;

namespace EmberDeck.Services;

/// <summary>
/// One decision about the anonymous usage numbers ("Anonyme Nutzungszahlen", docs/PRIVACY.md): agreed, declined or not
/// decided yet. Kept in the file "usage-consent" of the data folder (<see cref="UsageConsentFile"/>), never in the profile.
/// </summary>
public sealed class UsageConsentRecord
{
    public const string Granted = "granted", Denied = "denied", Unknown = "unknown";

    /// <summary><see cref="Granted"/>, <see cref="Denied"/> or <see cref="Unknown"/>.</summary>
    public string Choice { get; set; } = Unknown;
    /// <summary>Version of the consent text the choice was made on (<see cref="UsageConsentFile.TextVersion"/>); 0 while unknown.</summary>
    public int Text { get; set; }
    /// <summary>When the choice was made (UTC); null while unknown.</summary>
    public DateTime? At { get; set; }
    /// <summary>Where it was made: "setup", "prompt", "settings" or "legacy-off" (switched off in 0.32.0).</summary>
    public string Source { get; set; } = "";
    /// <summary>The EmberDeck version that showed the question (proof of what was shown, with <see cref="Text"/>); may be empty.</summary>
    public string App { get; set; } = "";
    /// <summary>The installation counted automatically before the opt-in (0.32.0): the in-app question says so.</summary>
    public bool PreviouslyOn { get; set; }
}

/// <summary>
/// The file "usage-consent" in EmberDeck's data folder: the person's decision about the anonymous usage numbers. Written
/// by the setup's last page (a new installation) and by the app (its one-time question, the settings, the migration from
/// 0.32.0). The app's host is the only place that acts on it: it sends nothing unless the file holds a valid "granted".
/// <para>Plain "key=value" lines (UTF-8, no BOM), so the setup on .NET Framework 4.8 and the app read it the same way
/// without a JSON library:</para>
/// <code>
/// schema=1
/// choice=granted
/// text=1
/// at=2026-12-18T10:00:00Z
/// source=setup
/// </code>
/// <para>A file that cannot be read is "damaged": the host then sends nothing and does not ask by itself (it never
/// guesses a decision). Shared source: compiled into the app, the setup and the tests, so no newer library APIs.</para>
/// </summary>
public static class UsageConsentFile
{
    public const string FileName = "usage-consent";
    /// <summary>The random installation ID; exists only while there is a valid "granted".</summary>
    public const string IdFileName = "usage-id";
    /// <summary>0.32.0 kept "switched off on this PC" in this file; the migration turns it into "denied".</summary>
    public const string LegacyOffFileName = "usage-off";

    /// <summary>The version of the consent text shown now (installer, in-app question, settings). Raise it only when what
    /// is sent or kept changes in a way that needs a new "yes": an older "granted" then counts as not decided.</summary>
    public const int TextVersion = 1;
    /// <summary>The oldest text version whose "granted" still counts.</summary>
    public const int RequiredTextVersion = 1;
    private const int MaxBytes = 4096;

    public enum ReadResult { Missing, Ok, Damaged }

    /// <summary>Reads the file. Missing: no file. Damaged: a file that is too large, unreadable or not in this format.</summary>
    public static ReadResult TryRead(string path, out UsageConsentRecord record)
    {
        record = new UsageConsentRecord();
        try
        {
            var info = new FileInfo(path);
            if (!info.Exists) return ReadResult.Missing;
            if (info.Length > MaxBytes) return ReadResult.Damaged;
            return TryParse(File.ReadAllText(path, Encoding.UTF8), out record) ? ReadResult.Ok : ReadResult.Damaged;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException or NotSupportedException or ArgumentException)
        {
            return File.Exists(path) ? ReadResult.Damaged : ReadResult.Missing;
        }
    }

    /// <summary>Parses the text of the file; false when it is not a complete, known record.</summary>
    public static bool TryParse(string text, out UsageConsentRecord record)
    {
        record = new UsageConsentRecord();
        if (text == null) return false;
        string? schema = null, choice = null, textVersion = null, at = null, source = null, previous = null, app = null;
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.Trim().TrimStart('﻿');
            if (line.Length == 0 || line[0] == '#') continue;
            var eq = line.IndexOf('=');
            if (eq <= 0) return false;
            var key = line.Substring(0, eq).Trim();
            var value = line.Substring(eq + 1).Trim();
            switch (key)
            {
                case "schema": schema = value; break;
                case "choice": choice = value; break;
                case "text": textVersion = value; break;
                case "at": at = value; break;
                case "source": source = value; break;
                case "previous": previous = value; break;
                case "app": app = value; break;
                default: break; // a later version may add keys
            }
        }
        if (schema != "1") return false;
        if (choice is not (UsageConsentRecord.Granted or UsageConsentRecord.Denied or UsageConsentRecord.Unknown)) return false;
        record.Choice = choice;
        record.PreviouslyOn = previous == "on";
        record.Source = ValidSource(source) ? source! : "";
        record.App = ValidVersion(app) ? app! : "";
        if (choice == UsageConsentRecord.Unknown) return true;
        // A decision names its text version and its time; without them it is not a decision anyone can show.
        if (!int.TryParse(textVersion, NumberStyles.None, CultureInfo.InvariantCulture, out var version) || version < 1 || version > 1000) return false;
        if (!DateTime.TryParseExact(at, "yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var when)) return false;
        if (record.Source.Length == 0) return false;
        record.Text = version;
        record.At = DateTime.SpecifyKind(when, DateTimeKind.Utc);
        return true;
    }

    private static bool ValidSource(string? source)
    {
        if (string.IsNullOrEmpty(source) || source!.Length > 24) return false;
        foreach (var c in source) if (!(c is >= 'a' and <= 'z' || c == '-')) return false;
        return true;
    }

    private static bool ValidVersion(string? version)
    {
        if (string.IsNullOrEmpty(version) || version!.Length > 32) return false;
        foreach (var c in version) if (!(c is >= '0' and <= '9' || c is >= 'a' and <= 'z' || c is '.' or '-' or '+')) return false;
        return true;
    }

    /// <summary>The file's text for a record.</summary>
    public static string Format(UsageConsentRecord record)
    {
        var text = new StringBuilder();
        text.Append("schema=1\n");
        text.Append("choice=").Append(record.Choice).Append('\n');
        if (record.Choice != UsageConsentRecord.Unknown)
        {
            text.Append("text=").Append(record.Text.ToString(CultureInfo.InvariantCulture)).Append('\n');
            text.Append("at=").Append((record.At ?? DateTime.UtcNow).ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture)).Append('\n');
        }
        if (record.Source.Length > 0) text.Append("source=").Append(record.Source).Append('\n');
        if (ValidVersion(record.App)) text.Append("app=").Append(record.App).Append('\n');
        if (record.PreviouslyOn) text.Append("previous=on\n");
        return text.ToString();
    }

    /// <summary>Writes the file in one step (a temporary file next to it, then replaced), so a crash never leaves half a
    /// decision behind. Creates the folder when needed.</summary>
    public static void Write(string path, UsageConsentRecord record)
    {
        var directory = Path.GetDirectoryName(path);
        if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
        var temp = path + ".tmp";
        File.WriteAllText(temp, Format(record), new UTF8Encoding(false));
        if (File.Exists(path)) File.Replace(temp, path, null);
        else File.Move(temp, path);
    }

    /// <summary>A new decision on the current text, made now in EmberDeck <paramref name="app"/> (the version that showed
    /// the question; kept with the text version as proof of what the person saw).</summary>
    public static UsageConsentRecord Decision(bool granted, string source, DateTime nowUtc, string app = "") => new()
    {
        Choice = granted ? UsageConsentRecord.Granted : UsageConsentRecord.Denied,
        Text = TextVersion,
        At = DateTime.SpecifyKind(nowUtc, DateTimeKind.Utc).AddTicks(-(nowUtc.Ticks % TimeSpan.TicksPerSecond)),
        Source = source,
        App = ValidVersion(app) ? app : "",
    };

    /// <summary>A "granted" on a text that still counts.</summary>
    public static bool IsValidGrant(UsageConsentRecord record) => record.Choice == UsageConsentRecord.Granted && record.Text >= RequiredTextVersion;

    /// <summary>
    /// The setup's question "is there a decision already?" for a data folder: a valid "granted", any "denied", or the
    /// 0.32.0 marker "usage-off" (switched off on purpose). Not decided, missing or damaged: no decision, so the setup asks.
    /// </summary>
    public static bool HasDecision(string dataDirectory)
    {
        try
        {
            if (File.Exists(Path.Combine(dataDirectory, LegacyOffFileName))) return true;
            if (TryRead(Path.Combine(dataDirectory, FileName), out var record) != ReadResult.Ok) return false;
            return IsValidGrant(record) || record.Choice == UsageConsentRecord.Denied;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { return false; }
    }
}
