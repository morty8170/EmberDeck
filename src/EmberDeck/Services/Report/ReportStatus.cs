using System.Text.RegularExpressions;

namespace EmberDeck.Services.Report;

/// <summary>The host's status texts for an English report. The facts keep them German, because the interface compares and
/// translates them itself (src/ui/src/locales/en-host.ts); hostTexts.test.ts keeps both wordings the same.</summary>
internal static partial class ReportStatus
{
    /// <summary>German to English; {code} stands for the number of an HTTP error.</summary>
    private static readonly Dictionary<string, string> English = new(
    [
        // Home Assistant, Codex and Claude Code
        new("Verbunden", "Connected"),
        new("Nicht verbunden", "Not connected"),
        new("Nicht eingerichtet", "Not set up"),
        new("Verbinde …", "Connecting …"),
        new("Bereit (pausiert)", "Ready (paused)"),
        new("Lokale Hooks eingerichtet", "Local hooks set up"),
        new("CLI angemeldet", "CLI signed in"),
        new("Nicht installiert", "Not installed"),
        new("Wird installiert", "Being installed"),
        new("Nicht angemeldet", "Not signed in"),
        new("Ohne ChatGPT-Anmeldung", "Not signed in to ChatGPT"),
        new("Anmeldung läuft", "Signing in"),
        new("Startet nicht", "Does not start"),
        // Why Home Assistant is not connected (HomeAssistantService, ServiceErrors)
        new("Token ungültig – bitte in den Einstellungen neu eintragen.", "Token invalid – please enter it again in the settings."),
        new("Einstellungen beschädigt – bitte in den Einstellungen neu einrichten.", "Settings damaged – please set it up again in the settings."),
        new("Home-Assistant-Zugangstoken fehlt.", "The Home Assistant access token is missing."),
        new("Home-Assistant-Anmeldung fehlgeschlagen.", "Home Assistant sign-in failed."),
        new("Home-Assistant-Abonnement abgelehnt.", "Home Assistant refused the subscription."),
        new("Home-Assistant-Nachricht ist zu groß.", "The Home Assistant message is too large."),
        new("Home Assistant: Das Zertifikat hat sich geändert. Den neuen Fingerabdruck in den Einstellungen prüfen und bestätigen.", "Home Assistant: the certificate has changed. Check and confirm the new fingerprint in the settings."),
        new("Home Assistant: Zertifikat nicht vertraut. Windows vertraut dem HTTPS-Zertifikat des Servers nicht.", "Home Assistant: certificate not trusted. Windows does not trust the server's HTTPS certificate."),
        new("Home Assistant: Adresse nicht gefunden. Internetverbindung und Adresse prüfen.", "Home Assistant: address not found. Check the internet connection and the address."),
        new("Home Assistant: Verbindung verweigert. Läuft der Dienst, und stimmt der Port?", "Home Assistant: connection refused. Is the service running, and is the port right?"),
        new("Zeitüberschreitung: Home Assistant antwortet nicht.", "Timeout: Home Assistant does not answer."),
        new("Home Assistant lehnt den Schlüssel ab.", "Home Assistant refuses the key."),
        new("Home Assistant begrenzt gerade die Anfragen. Später erneut versuchen.", "Home Assistant is limiting requests right now. Try again later."),
        new("Home Assistant hat gerade ein Problem (Fehler {code}).", "Home Assistant has a problem right now (error {code})."),
        new("Home Assistant antwortet mit Fehler {code}.", "Home Assistant answers with error {code}."),
        new("Antwort von Home Assistant ist nicht lesbar.", "The answer from Home Assistant cannot be read."),
        new("Verbindung zu Home Assistant unterbrochen.", "Connection to Home Assistant lost."),
        new("Home Assistant ist nicht erreichbar.", "Home Assistant is not reachable."),
        // Discord (DiagnosticReport.DiscordMessages)
        new("Discord wird geprüft.", "Checking Discord."),
        new("Die lokale Discord-Verbindung ist momentan nicht erreichbar.", "The local Discord connection is not reachable right now."),
        new("Discord meldet keinen Audiozustand.", "Discord reports no audio state."),
        new("Unbekannte Discord-Aktion.", "Unknown Discord action."),
        new("Ungültige Discord-ID.", "Invalid Discord ID."),
        new("Discord-Anwendung in den Einstellungen unter Integrationen hinterlegen.", "Save a Discord application in the settings under Integrations."),
        new("Client Secret der Discord-Anwendung fehlt. In den Einstellungen unter Integrationen ergänzen.", "The client secret of the Discord application is missing. Add it in the settings under Integrations."),
        new("Discord hat die Anwendung abgelehnt. Client-ID und Secret in den Einstellungen prüfen.", "Discord refused the application. Check the client ID and secret in the settings."),
        new("Discord meldet keinen gültigen Zugang.", "Discord reports no valid access."),
        new("Discord hat die Aktion abgelehnt.", "Discord refused the action."),
        new("Ungültiger Discord-Datenrahmen.", "Invalid Discord data frame."),
        new("Client Secret fehlt oder ist ungültig.", "The client secret is missing or invalid."),
        // CPU temperature (CpuSensorAccess; texts with quotes or more than 120 characters never reach the report)
        new("Der CPU-Sensordienst liefert noch keinen Messwert.", "The CPU sensor service has no reading yet."),
        new("Der letzte Wert des CPU-Sensordienstes ist veraltet.", "The last value of the CPU sensor service is out of date."),
        new("Der veröffentlichte Wert des CPU-Sensordienstes ist nicht lesbar.", "The published value of the CPU sensor service cannot be read."),
        new("Die CPU-Temperatur misst der EmberDeck-Dienst bei Intel-Prozessoren und AMD Ryzen (ab Zen).", "The EmberDeck service measures the CPU temperature on Intel processors and AMD Ryzen (Zen and later)."),
        new("Der CPU-Sensordienst läuft. Der Treiber liefert noch keine gültige Package-Temperatur.", "The CPU sensor service is running. The driver delivers no valid package temperature yet."),
        new("Der CPU-Sensordienst meldet einen Lesefehler des Treibers (Einzelheiten im Diagnosebericht).", "The CPU sensor service reports a read error of the driver (details in the diagnostic report)."),
        // Sensors, audio and media
        new("Die Sensoren antworten nicht.", "The sensors are not responding."),
        new("Einige Hardware-Sensoren sind nicht zugänglich. Windows-Messwerte bleiben verfügbar.", "Some hardware sensors are not accessible. The readings from Windows stay available."),
        new("Windows-Audio ist nicht verfügbar.", "Windows audio is not available."),
        new("Windows-Mediensteuerung ist nicht verfügbar.", "Windows media control is not available."),
        new("Die Windows-Mediensteuerung antwortet gerade nicht.", "Windows media control is not answering right now."),
    ], StringComparer.Ordinal);

    /// <summary>The same status in English; a text without an entry stays as it is.</summary>
    internal static string InEnglish(string text)
    {
        var code = ErrorCode().Match(text).Value;
        var known = code.Length > 0 ? text.Replace(code, "{code}", StringComparison.Ordinal) : text;
        return English.TryGetValue(known, out var english) ? english.Replace("{code}", code, StringComparison.Ordinal) : text;
    }

    [GeneratedRegex(@"(?<=Fehler )\d{3}", RegexOptions.CultureInvariant)]
    private static partial Regex ErrorCode();
}
