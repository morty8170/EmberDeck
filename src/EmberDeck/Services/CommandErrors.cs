namespace EmberDeck.Services;

/// <summary>
/// The text the interface shows when a command fails. EmberDeck's own messages (thrown in this program, German host
/// texts with an English entry in en-host.ts) pass as they are; raw texts from Windows or .NET (English, sometimes with
/// paths) become a short sentence by kind of error, otherwise a neutral sentence with the command and the error code.
/// </summary>
public static class CommandErrors
{
    public static string Describe(Exception error, string command)
    {
        // Names the step and holds the text of its reason already (also of a start Windows blocked).
        if (error is Steps.StepFailedException) return error.Message;
        if (AppControl.Blocked(error)) return AppControl.Describe(error);
        if (error is StartCancelledException || Own(error)) return error.Message;
        if (error is Capture.CaptureException capture) return Describe(capture.Error);
        return error switch
        {
            UnauthorizedAccessException => "Windows verweigert den Zugriff auf die Datei oder den Ordner.",
            FileNotFoundException or DirectoryNotFoundException => "Datei oder Ordner wurde nicht gefunden.",
            IOException => "Die Datei ist gerade gesperrt oder nicht lesbar.",
            JsonException => "Die gespeicherten Daten sind beschädigt.",
            TimeoutException or TaskCanceledException => "Zeitüberschreitung: Windows oder der Dienst antwortet nicht.",
            System.ComponentModel.Win32Exception win32 => $"Windows hat die Aktion abgelehnt (Code {win32.NativeErrorCode}).",
            _ => $"Das hat nicht geklappt ({command}, Code 0x{error.HResult:X8}).",
        };
    }

    /// <summary>A capture somebody wanted to open, copy or delete.</summary>
    private static string Describe(Capture.CaptureError error) => error switch
    {
        Capture.CaptureError.Gone or Capture.CaptureError.NoScreen => "Die Aufnahme ist gerade nicht erreichbar.",
        Capture.CaptureError.Refused => "Windows lässt das gerade nicht zu.",
        Capture.CaptureError.Full => "Das Laufwerk ist voll.",
        _ => "Das hat nicht geklappt.",
    };

    /// <summary>For an error with a text of EmberDeck that nobody throws here because it is handed on (a waiting call, the end of a
    /// run): without this <see cref="Describe"/> would take it for one of .NET, because the library throws it first.</summary>
    public static T Thrown<T>(T error) where T : Exception
    {
        try { throw error; }
        catch (T) { return error; }
    }

    /// <summary>Thrown by EmberDeck itself with one of its own texts (not by Windows or a library).</summary>
    private static bool Own(Exception error) =>
        error is InvalidDataException or InvalidOperationException or System.Net.Http.HttpRequestException or NotSupportedException or ArgumentException
        && error.TargetSite?.DeclaringType?.Assembly == typeof(CommandErrors).Assembly
        && !string.IsNullOrWhiteSpace(error.Message);
}
