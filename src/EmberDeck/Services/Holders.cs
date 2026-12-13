namespace EmberDeck.Services;

/// <summary>
/// Names of whoever asks the host for data (demand topics, audio spectrum, ping, Home Assistant interest). Every lease
/// belongs to one holder, so one holder letting go never ends what another still shows.
/// </summary>
public static class Holders
{
    /// <summary>The WebView of the PC panel.</summary>
    public const string Panel = "panel";
    /// <summary>The live preview of a remote display in the settings.</summary>
    public const string Preview = "preview";
    /// <summary>A phone or tablet session.</summary>
    public static string Remote(string sessionId) => "remote:" + sessionId;

    /// <summary>The holder a lease request from the PC's own interface names ("holder"): the device center's preview
    /// frame, whose requests the panel forwards with "preview", or else the panel. A phone never speaks through the
    /// WebView bridge, so a "remote:…" holder cannot be claimed from there.</summary>
    public static string FromInterface(string? requested) => requested == Preview ? Preview : Panel;
}
