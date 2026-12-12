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
    /// <summary>What a start needs before any window is built: the interface files, a writable data folder and the
    /// WebView2 runtime (<paramref name="webViewVersion"/> returns its version, or throws when it is missing). Null when
    /// all is there, otherwise the text to show (<paramref name="offerDownload"/>: WebView2 is the missing part).</summary>
    public static string? Check(string baseDirectory, string dataRoot, Func<string?> webViewVersion, out bool offerDownload)
    {
        offerDownload = false;
        var repair = Loc.T("Bitte das EmberDeck-Setup erneut ausführen (es repariert die Installation, deine Daten bleiben).",
            "Please run the EmberDeck setup again (it repairs the installation, your data stays).");
        if (!File.Exists(Path.Combine(baseDirectory, "wwwroot", "index.html")))
            return Loc.T("Die Oberfläche von EmberDeck fehlt (wwwroot\\index.html), etwa nach einer unvollständigen Installation oder weil ein Virenscanner sie entfernt hat. ",
                "EmberDeck's interface is missing (wwwroot\\index.html), for example after an incomplete installation or because an antivirus removed it. ") + repair;
        try
        {
            // The probe goes into the canonical data folder; Path.Join never lets a second part replace that folder.
            var root = Directory.CreateDirectory(Path.GetFullPath(dataRoot)).FullName;
            var probe = Path.Join(root, ".write-test-" + Environment.ProcessId);
            File.WriteAllText(probe, "");
            File.Delete(probe);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException or NotSupportedException or ArgumentException)
        {
            return Loc.T($"EmberDeck kann in seinem Datenordner nicht schreiben ({dataRoot}). Rechte des Ordners prüfen; eine portable Kopie braucht einen beschreibbaren Ordner.",
                $"EmberDeck cannot write to its data folder ({dataRoot}). Check the folder's permissions; a portable copy needs a folder it can write to.");
        }
        string? version;
        try { version = webViewVersion(); }
        catch (Exception ex) when (ex is WebView2RuntimeNotFoundException or DllNotFoundException or FileNotFoundException) { version = null; }
        if (string.IsNullOrEmpty(version)) return Message(new WebView2RuntimeNotFoundException(), out offerDownload);
        return null;
    }

    /// <summary>The main page did not load (navigation failed): shown once, with the way to repair it.</summary>
    public static string PageFailed(string status) => Loc.T(
        $"Die Oberfläche von EmberDeck konnte nicht geladen werden ({status}). Bitte das EmberDeck-Setup erneut ausführen (es repariert die Installation, deine Daten bleiben).",
        $"EmberDeck's interface could not be loaded ({status}). Please run the EmberDeck setup again (it repairs the installation, your data stays).");

    public static string Message(Exception error, out bool offerDownload)
    {
        offerDownload = error is WebView2RuntimeNotFoundException || error.InnerException is WebView2RuntimeNotFoundException;
        if (!offerDownload) return error.Message;
        return Loc.T(
            "EmberDeck braucht die Microsoft Edge WebView2 Runtime, um seine Oberfläche anzuzeigen. Sie fehlt auf diesem PC.\n\nSoll die offizielle Download-Seite von Microsoft geöffnet werden? Dort „Evergreen Bootstrapper“ laden und ausführen, danach EmberDeck neu starten. Alternativ das EmberDeck-Setup erneut starten und WebView2 dort installieren lassen.",
            "EmberDeck needs the Microsoft Edge WebView2 Runtime to show its interface. It is missing on this PC.\n\nOpen Microsoft's official download page? Download and run the “Evergreen Bootstrapper” there, then start EmberDeck again. Or run the EmberDeck setup again and let it install WebView2.");
    }
}
