namespace EmberDeck.Services;

/// <summary>
/// Names of whoever asks the host for data (demand topics, audio spectrum, ping, Home Assistant interest). Every lease
/// belongs to one holder, so one holder letting go never ends what another still shows.
/// </summary>
public static class Holders
{
    /// <summary>The WebView of the PC panel.</summary>
    public const string Panel = "panel";
    /// <summary>The live preview of a phone or tablet in "Handy &amp; Tablet".</summary>
    public const string Preview = "preview";
    /// <summary>A phone or tablet session.</summary>
    public static string Remote(string sessionId) => "remote:" + sessionId;

    /// <summary>The holder a lease request from the PC's own interface names ("holder"): none is the panel, "preview" the
    /// live preview's frame (the panel forwards its requests). Anything else is refused, never taken as the
    /// panel: a wrong holder must not replace or end the panel's leases, and a phone's ("remote:…") cannot be claimed
    /// through the WebView bridge.</summary>
    public static string FromInterface(string? requested) => requested switch
    {
        null => Panel,
        Preview => Preview,
        _ => throw Arg.Invalid("holder"),
    };
}
