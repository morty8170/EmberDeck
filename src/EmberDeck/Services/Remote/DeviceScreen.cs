namespace EmberDeck.Services.Remote;

/// <summary>The page of a phone or tablet held one way, in CSS pixels: its size and the edges it keeps free (the camera's
/// cut-out, round corners, the home bar; CSS env(safe-area-inset-*)).</summary>
public sealed record ScreenSide(int W, int H, int Top, int Right, int Bottom, int Left)
{
    /// <summary>The widest free edge that counts; the preview takes the same (previewInsets.ts).</summary>
    public const int MaxInset = 200;

    /// <summary>Within the limits, and the free edges leave at least half of the page.</summary>
    internal bool Usable =>
        W is >= Viewport.MinSide and <= Viewport.MaxSide && H is >= Viewport.MinSide and <= Viewport.MaxSide
        && Top is >= 0 and <= MaxInset && Right is >= 0 and <= MaxInset && Bottom is >= 0 and <= MaxInset && Left is >= 0 and <= MaxInset
        && (Top + Bottom) * 2 <= H && (Left + Right) * 2 <= W;

    /// <summary>The page of this size with the free edges <paramref name="edges"/> names, or null when one is missing or no
    /// whole number.</summary>
    internal static ScreenSide? Read(JsonObject edges, int w, int h) =>
        Number(edges["top"]) is { } top && Number(edges["right"]) is { } right && Number(edges["bottom"]) is { } bottom && Number(edges["left"]) is { } left
            ? new ScreenSide(w, h, top, right, bottom, left) : null;

    internal JsonObject ToJson() => new() { ["w"] = W, ["h"] = H, ["top"] = Top, ["right"] = Right, ["bottom"] = Bottom, ["left"] = Left };
    internal static ScreenSide? Parse(JsonNode? stored) =>
        stored is JsonObject side && Number(side["w"]) is { } w && Number(side["h"]) is { } h ? Read(side, w, h) : null;

    private static int? Number(JsonNode? node) => node is JsonValue value && value.TryGetValue<int>(out var number) ? number : null;
}

/// <summary>
/// The screen of a phone or tablet as its page reports it with its size (hello and "vis" frames, remote/screenReport.ts), so
/// the preview on the PC is drawn like the device (preview/deviceScreen.ts): the whole screen upright in CSS pixels
/// (<paramref name="W"/> never more than <paramref name="H"/>), whether the page stands between a browser's bars, and the
/// page for each way the device has been held. Numbers only – no model, no browser – and only for the preview, never for a
/// decision about rights. A frame and the stored file go through the same limits (<see cref="Usable"/>).
/// </summary>
public sealed record DeviceScreen(int W, int H, bool Bars)
{
    public ScreenSide? Portrait { get; init; }
    public ScreenSide? Landscape { get; init; }

    /// <summary>The screen a frame reports next to the page's size, or null: none said, or nothing a phone or tablet can
    /// have.</summary>
    internal static DeviceScreen? Read(JsonNode? reported, int pageW, int pageH)
    {
        if (reported is not JsonObject screen || Viewport.Side(screen["w"]) is not { } a || Viewport.Side(screen["h"]) is not { } b
            || screen["bars"] is not JsonValue flag || !flag.TryGetValue<bool>(out var bars)
            || ScreenSide.Read(screen, pageW, pageH) is not { } side) return null;
        var whole = new DeviceScreen(Math.Min(a, b), Math.Max(a, b), bars);
        return Usable(pageW > pageH ? whole with { Landscape = side } : whole with { Portrait = side });
    }

    /// <summary><paramref name="screen"/> with the sides that can be this screen's; null when none is left.</summary>
    internal static DeviceScreen? Usable(DeviceScreen? screen)
    {
        if (screen is not { W: >= Viewport.MinSide, H: <= Viewport.MaxSide } || screen.W > screen.H) return null;
        var kept = screen with { Portrait = screen.Fitting(screen.Portrait, landscape: false), Landscape = screen.Fitting(screen.Landscape, landscape: true) };
        return kept.Portrait == null && kept.Landscape == null ? null : kept;
    }

    /// <summary>What is known after a report: the way the device is held now, and the other way from before while it is the
    /// same screen in the same kind of page. A foldable phone opened or closed, another display size or the home screen
    /// instead of the browser starts again.</summary>
    internal static DeviceScreen? Known(DeviceScreen? reported, DeviceScreen? before)
    {
        if (reported == null) return before;
        if (before == null || (before.W, before.H, before.Bars) != (reported.W, reported.H, reported.Bars)) return reported;
        return before with { Portrait = reported.Portrait ?? before.Portrait, Landscape = reported.Landscape ?? before.Landscape };
    }

    /// <summary>A page across the whole screen as wide as it (one laid out for a computer is wider and shown smaller) and as
    /// high as a browser's bars leave it, held the way <paramref name="landscape"/> says; else null.</summary>
    private ScreenSide? Fitting(ScreenSide? side, bool landscape)
    {
        if (side is not { Usable: true } || side.W > side.H != landscape) return null;
        var (across, along) = landscape ? (H, W) : (W, H);
        var scale = (double)side.W / across;
        return scale is >= .8 and <= 4.5 && side.H / (along * scale) is >= .5 and <= 1.25 ? side : null;
    }

    internal JsonObject ToJson() => new() { ["w"] = W, ["h"] = H, ["bars"] = Bars, ["portrait"] = Portrait?.ToJson(), ["landscape"] = Landscape?.ToJson() };
    internal static DeviceScreen? Parse(JsonNode? stored) =>
        stored is JsonObject screen && Viewport.Side(screen["w"]) is { } w && Viewport.Side(screen["h"]) is { } h
        && screen["bars"] is JsonValue flag && flag.TryGetValue<bool>(out var bars)
            ? Usable(new DeviceScreen(w, h, bars) { Portrait = ScreenSide.Parse(screen["portrait"]), Landscape = ScreenSide.Parse(screen["landscape"]) }) : null;
}
