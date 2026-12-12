using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>What EmberDeck says when its interface cannot start (own message window, so German and English via Loc.T).</summary>
public static class StartupProblem
{
    /// <summary>Microsoft's official WebView2 page (Evergreen runtime download).</summary>
    public const string WebView2Page = "https://developer.microsoft.com/microsoft-edge/webview2/";

    /// <summary>
    /// The text for a failed start. The missing WebView2 runtime (Setup lets people skip it) gets a plain explanation and
    /// the offer to open Microsoft's download page (<paramref name="offerDownload"/>); anything else keeps the technical
    /// message, which is also in the log.
    /// </summary>
    public static string Message(Exception error, out bool offerDownload)
    {
        offerDownload = error is WebView2RuntimeNotFoundException || error.InnerException is WebView2RuntimeNotFoundException;
        if (!offerDownload) return error.Message;
        return Loc.T(
            "EmberDeck braucht die Microsoft Edge WebView2 Runtime, um seine Oberfläche anzuzeigen. Sie fehlt auf diesem PC.\n\nSoll die offizielle Download-Seite von Microsoft geöffnet werden? Dort „Evergreen Bootstrapper“ laden und ausführen, danach EmberDeck neu starten. Alternativ das EmberDeck-Setup erneut starten und WebView2 dort installieren lassen.",
            "EmberDeck needs the Microsoft Edge WebView2 Runtime to show its interface. It is missing on this PC.\n\nOpen Microsoft's official download page? Download and run the “Evergreen Bootstrapper” there, then start EmberDeck again. Or run the EmberDeck setup again and let it install WebView2.");
    }
}
