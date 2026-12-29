using System.Text.Json.Serialization;

namespace EmberDeck.Services.Capture;

// What the interface and the host say to each other about captures (src/ui/src/capture/captureTypes.ts is the other side).
// Every enum travels as its name in camelCase ("noEncoder"); a word this version does not know is refused, never guessed.

/// <summary>Where a screen stands, seen from the others: for the drawings. <see cref="Number"/>: four or more, or none beside another.</summary>
[JsonConverter(typeof(CaptureWord<CapturePlace>))] internal enum CapturePlace { Only, Left, Middle, Right, Top, Bottom, Number }

/// <summary>When the last seconds are kept ready.</summary>
[JsonConverter(typeof(CaptureWord<CaptureMode>))] internal enum CaptureMode { Off, Games, Always }

[JsonConverter(typeof(CaptureWord<CaptureQuality>))] internal enum CaptureQuality { Small, Normal, Full }

/// <summary>Whether this PC can do it, and if not, why.</summary>
[JsonConverter(typeof(CaptureWord<CaptureAbility>))] internal enum CaptureAbility { Ok, Unchecked, Windows11, NoEncoder, MediaPack, RemoteSession, TestCopy }

[JsonConverter(typeof(CaptureWord<CaptureError>))] internal enum CaptureError { Full, Gone, Refused, NoScreen, NoPicture, Locked, TooFast, NotReady, Failed }

[JsonConverter(typeof(CaptureWord<ReplayState>))] internal enum ReplayState { Off, Waiting, Starting, Running, Held, Paused, Failed }

[JsonConverter(typeof(CaptureWord<ReplayReason>))] internal enum ReplayReason { Locked, ScreensOff, Battery, NoScreen, NoPicture, Busy, Driver, Crashed, Failed }

/// <summary><see cref="Area"/> only says what is going on; what it makes is a <see cref="Shot"/>.</summary>
[JsonConverter(typeof(CaptureWord<CaptureKind>))] internal enum CaptureKind { Shot, Clip, Area }

/// <summary>Who asked. A capture asked for by a device never touches the PC's clipboard.</summary>
internal enum CaptureOrigin { Card, Key, Step, Device }

/// <summary>A capture that did not work, as one of the words the interface has a sentence for. Holds no path, title or name,
/// so it may go to the log.</summary>
internal sealed class CaptureException(CaptureError error, Exception? inner = null) : Exception("capture: " + CaptureWords.Word(error), inner)
{
    public CaptureError Error { get; } = error;
}

internal sealed class CaptureWord<T>() : JsonStringEnumConverter<T>(JsonNamingPolicy.CamelCase, allowIntegerValues: false) where T : struct, Enum;

/// <summary>The words of the enums above for places that write no whole object (capture.json, log codes, the trail).</summary>
internal static class CaptureWords
{
    public static string Word<T>(T value) where T : struct, Enum => JsonNamingPolicy.CamelCase.ConvertName(value.ToString());

    /// <summary>The value of exactly this word; null for every other text.</summary>
    public static T? Read<T>(string? word) where T : struct, Enum
    {
        foreach (var value in Enum.GetValues<T>()) if (Word(value) == word) return value;
        return null;
    }
}

/* ---------------- the state key "capture" ---------------- */

/// <param name="Id">32 hex, random.</param>
/// <param name="At">Milliseconds since 1970.</param>
/// <param name="Bin">The drive has a recycle bin.</param>
/// <param name="Away">The drive is missing right now.</param>
internal sealed record CaptureItem(string Id, CaptureKind Kind, long At, int Width, int Height, long Bytes,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Seconds,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Black,
    bool Bin,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Away);

/// <param name="Monitor"><see cref="MonitorInfo.Id"/>; never leaves the PC.</param>
/// <param name="Key">16 hex, or null while no card has chosen this screen.</param>
/// <param name="Main">What "screen:main" takes.</param>
/// <param name="Primary">Windows' main screen, always and only that one.</param>
/// <param name="Deck">EmberDeck fills it right now.</param>
internal sealed record CaptureScreen(string Monitor, CapturePlace Place, int Number, string? Key, bool Main,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Primary = false,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Deck = false);

/// <param name="Since">Running: when the oldest kept second was recorded (ms since 1970).</param>
/// <param name="Held">Held: how many seconds are still there.</param>
/// <param name="Holds">Seconds that are kept when full; 0: nothing needs clips.</param>
/// <param name="Memory">MB, as shown (<see cref="CaptureSizes.ShownMemory"/>).</param>
internal sealed record CaptureReplay(CaptureMode Mode, bool Asked, ReplayState State,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ReplayReason? Reason,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] long? Since,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Held,
    int Holds,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] CapturePlace? Place,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Number,
    int Memory);

internal sealed record CaptureBusy(CaptureKind Kind, string Key, long At,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Id = null);

internal sealed record CaptureResult(string Key, long At,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Id = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Copied = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Seconds = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] CaptureError? Error = null);

internal sealed record CaptureWaiting(CaptureKind Kind, string Key, long Until, CaptureError Error,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] int More);

/// <param name="Shots">Only ok, remoteSession or testCopy.</param>
/// <param name="Missing">Known keys whose screen is not connected.</param>
/// <param name="Game">A game is in front.</param>
/// <param name="Last">The newest since the last start or unlock.</param>
/// <param name="Since">The last start of EmberDeck, lock, unlock or change of user (ms since 1970): what is older never lies open on a
/// card, also not beside the newest one.</param>
internal sealed record CaptureState(CaptureAbility Shots, CaptureAbility Clips, IReadOnlyList<CaptureScreen> Screens, IReadOnlyList<string> Missing,
    CaptureReplay Replay, bool Game, CaptureBusy? Busy, CaptureResult? Result, CaptureWaiting? Waiting, CaptureItem? Last, long Since, int Count);

/* ---------------- the settings ---------------- */

/// <param name="Label">"Bilder › EmberDeck", own: "D: › Clips". Never a whole path.</param>
/// <param name="Cloud">Below a OneDrive folder.</param>
internal sealed record CaptureFolder(string Label, bool Own, bool Cloud, bool Ok);

internal sealed record CaptureHotkeys(string? Shot, string? Clip);

/// <summary>What Windows said about each shortcut: "ok", "belegt", "ungültig"; missing without one.</summary>
internal sealed record CaptureHotkeyStatus(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Shot = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Clip = null);

/// <param name="ClipScreen">"auto" or 16 hex.</param>
/// <param name="Used">The quality after the memory limit.</param>
/// <param name="Seconds">What is kept; 30 without a clip key.</param>
/// <param name="Megabytes">A clip of 30 s per quality ("small", "normal", "full"), as shown.</param>
/// <param name="ClipLength">How many seconds the keyboard shortcut for clips saves; null: everything that is kept.</param>
internal sealed record CaptureSettings(CaptureMode Mode, string ClipScreen, CaptureQuality Quality, CaptureQuality Used, bool Sound, bool Copy,
    int Seconds, IReadOnlyDictionary<string, int> Megabytes, int Memory, CaptureFolder ShotFolder, CaptureFolder ClipFolder, CaptureHotkeys Hotkeys, CaptureHotkeyStatus HotkeyStatus, int? ClipLength);
