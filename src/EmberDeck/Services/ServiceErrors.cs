using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Authentication;

namespace EmberDeck.Services;

/// <summary>
/// One readable reason for a failed request of an integration (weather, feeds, markets, GitHub, Home Assistant): time-out,
/// address not found (DNS), connection refused (port), certificate not trusted (TLS), refused key, rate limit, server
/// error or an unreadable answer. The texts are German host texts; the interface translates them through its host
/// catalog (src/ui/src/locales/en-host.ts), where "{service}" and "{code}" are the variable parts. Raw framework messages
/// (often English, sometimes with addresses) never reach the person.
/// </summary>
public static class ServiceErrors
{
    /// <param name="service">Name in the sentence, e.g. "GitHub", "Home Assistant", "Open-Meteo" or "Der Feed".</param>
    public static string Describe(Exception error, string service)
    {
        if (error is InvalidDataException own) return own.Message;
        // Our own texts thrown as HttpRequestException (no framework cause) are kept, e.g. "Feed nicht gefunden (404).".
        if (Chain(error).OfType<HttpRequestException>().LastOrDefault(h => h.InnerException == null && h.HttpRequestError == HttpRequestError.Unknown && h.StatusCode == null) is { } ours
            && ours.Message.Length is > 0 and < 200 && !ours.Message.Contains("://", StringComparison.Ordinal) && !ours.Message.StartsWith("Response status code", StringComparison.Ordinal))
            return ours.Message;
        if (Chain(error).Any(e => e is AuthenticationException) || Chain(error).OfType<HttpRequestException>().Any(h => h.HttpRequestError == HttpRequestError.SecureConnectionError))
            return $"{service}: Zertifikat nicht vertraut. Windows vertraut dem HTTPS-Zertifikat des Servers nicht.";
        var socket = Chain(error).OfType<SocketException>().FirstOrDefault();
        if (socket?.SocketErrorCode is SocketError.HostNotFound or SocketError.NoData or SocketError.TryAgain
            || Chain(error).OfType<HttpRequestException>().Any(h => h.HttpRequestError == HttpRequestError.NameResolutionError))
            return $"{service}: Adresse nicht gefunden. Internetverbindung und Adresse prüfen.";
        if (socket?.SocketErrorCode == SocketError.ConnectionRefused)
            return $"{service}: Verbindung verweigert. Läuft der Dienst, und stimmt der Port?";
        if (error is TimeoutException || (error is OperationCanceledException && socket == null) || socket?.SocketErrorCode == SocketError.TimedOut)
            return $"Zeitüberschreitung: {service} antwortet nicht.";
        if (Chain(error).OfType<HttpRequestException>().FirstOrDefault(h => h.StatusCode != null)?.StatusCode is { } status)
            return Status(status, service);
        if (error is System.Text.Json.JsonException or System.Xml.XmlException) return $"Antwort von {service} ist nicht lesbar.";
        if (error is IOException) return $"Verbindung zu {service} unterbrochen.";
        return $"{service} ist nicht erreichbar.";
    }

    /// <summary>The reason for an HTTP status that is not success.</summary>
    public static string Status(HttpStatusCode status, string service) => status switch
    {
        HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => $"{service} lehnt den Schlüssel ab.",
        HttpStatusCode.TooManyRequests => $"{service} begrenzt gerade die Anfragen. Später erneut versuchen.",
        >= HttpStatusCode.InternalServerError => $"{service} hat gerade ein Problem (Fehler {(int)status}).",
        _ => $"{service} antwortet mit Fehler {(int)status}.",
    };

    private static IEnumerable<Exception> Chain(Exception error)
    {
        for (Exception? e = error; e != null; e = e.InnerException) yield return e;
        if (error is AggregateException aggregate) foreach (var inner in aggregate.InnerExceptions) foreach (var e in Chain(inner)) yield return e;
    }
}
