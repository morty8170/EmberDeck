namespace EmberDeck.Services;

/// <summary>Why connecting Spotify (or using the connection) failed, as far as Spotify's answers tell.</summary>
public enum SpotifyProblemKind
{
    /// <summary>The Client ID is not 32 hex characters; found before any browser opens.</summary>
    ClientIdFormat,
    /// <summary>Spotify does not know the redirect address for this app ("redirect_uri: Not matching configuration").</summary>
    RedirectUri,
    /// <summary>Spotify does not know the Client ID ("INVALID_CLIENT: Invalid client").</summary>
    ClientUnknown,
    /// <summary>The account is not listed under "User Management" of an app in development mode.</summary>
    NotAllowedUser,
    /// <summary>Spotify refuses the app because its owner has no Premium.</summary>
    OwnerNoPremium,
    /// <summary>The person declined in Spotify's window.</summary>
    Denied,
    /// <summary>The sign-in was not finished in time.</summary>
    Timeout,
    /// <summary>Another program holds the port the sign-in answer returns to.</summary>
    PortBusy,
    /// <summary>Spotify asks for a pause (HTTP 429).</summary>
    RateLimited,
    Unknown,
}

/// <summary>
/// Recognises the cause of a failed Spotify connection from Spotify's own answers: the token endpoint (JSON with
/// "error" and "error_description"), the Web API (JSON with "error": { "status", "message" }) and, for the optional
/// pre-flight, the answer of the authorize page.
/// </summary>
public static class SpotifyProblem
{
    /// <summary>A Spotify Client ID: exactly 32 hexadecimal characters.</summary>
    public static bool ValidClientId(string? id) => id is { Length: 32 } && id.All(char.IsAsciiHexDigit);

    /// <param name="status">HTTP status of the answer (0 when there is none, e.g. an error in the redirect).</param>
    /// <param name="errorJson">The answer body, usually JSON; anything else is read as plain text.</param>
    /// <param name="stage"><c>authorize</c>, <c>token</c>, <c>profile</c> or <c>player</c>.</param>
    public static SpotifyProblemKind Classify(int status, string? errorJson, string? stage)
    {
        if (status == 429) return SpotifyProblemKind.RateLimited;
        var (code, text) = Read(errorJson);
        var all = (code + " " + text).ToLowerInvariant();
        switch (stage)
        {
            case "authorize":
            case "token":
                if (code == "access_denied") return SpotifyProblemKind.Denied;
                if (code == "invalid_client") return all.Contains("redirect") ? SpotifyProblemKind.RedirectUri : SpotifyProblemKind.ClientUnknown;
                if (code == "invalid_grant" && all.Contains("redirect")) return SpotifyProblemKind.RedirectUri;
                if (code == "invalid_request" && all.Contains("redirect_uri")) return SpotifyProblemKind.RedirectUri;
                if (all.Contains("not matching configuration") || all.Contains("invalid redirect uri")) return SpotifyProblemKind.RedirectUri;
                return SpotifyProblemKind.Unknown;
            case "profile":
            case "player":
                if (status != 403) return SpotifyProblemKind.Unknown;
                // Spotify's wording: "Check settings on developer.spotify.com/dashboard, the user may not be registered."
                // (older: "User not registered in the Developer Dashboard").
                if (all.Contains("registered") || all.Contains("developer.spotify.com/dashboard")) return SpotifyProblemKind.NotAllowedUser;
                if (all.Contains("premium") && all.Contains("owner")) return SpotifyProblemKind.OwnerNoPremium;
                return SpotifyProblemKind.Unknown;
            default:
                return SpotifyProblemKind.Unknown;
        }
    }

    /// <summary>
    /// What the authorize page says without a session, for the check before the browser opens. Only an explicit error
    /// text counts. A redirect to the sign-in page says nothing: measured on 2026-12-15, Spotify answers an unknown
    /// Client ID, a wrong redirect address and a correct one alike with HTTP 303 to /login and checks the address only
    /// after the person signed in. So that case, no connection and anything unclear give <c>null</c> (carry on as usual).
    /// </summary>
    public static SpotifyProblemKind? ClassifyPreflight(int status, string? location, string? body)
    {
        if (status is >= 300 and < 400) return null;
        var text = body ?? "";
        if (Has(text, "Not matching configuration") || Has(text, "Invalid redirect URI")) return SpotifyProblemKind.RedirectUri;
        if (Has(text, "Invalid client")) return SpotifyProblemKind.ClientUnknown;
        return null;
    }

    /// <summary>The name the interface gets (camelCase of the kind).</summary>
    public static string Name(SpotifyProblemKind kind) { var n = kind.ToString(); return char.ToLowerInvariant(n[0]) + n[1..]; }

    /// <summary>The sentence for the person (German, like the other messages of the service).</summary>
    public static string Message(SpotifyProblemKind kind) => kind switch
    {
        SpotifyProblemKind.ClientIdFormat => Loc.T("Die Client-ID hat 32 Zeichen (0–9, a–f). Bitte aus dem Spotify-Entwicklerbereich neu kopieren.",
            "The client ID has 32 characters (0-9, a-f). Please copy it again from the Spotify developer dashboard."),
        SpotifyProblemKind.RedirectUri => Loc.T($"Spotify kennt die Weiterleitungsadresse nicht. In der Spotify-App mit dieser Client-ID genau {SpotifyService.RedirectUri} eintragen, „Add“ und unten „Save“ klicken.",
            $"Spotify does not know the redirect address. In the Spotify app with this client ID, enter exactly {SpotifyService.RedirectUri}, click \"Add\" and then \"Save\" at the bottom."),
        SpotifyProblemKind.ClientUnknown => Loc.T("Spotify kennt diese Client-ID nicht. Die Client-ID der App im Spotify-Entwicklerbereich prüfen.",
            "Spotify does not know this client ID. Check the app's client ID in the Spotify developer dashboard."),
        SpotifyProblemKind.NotAllowedUser => Loc.T("Dieses Spotify-Konto ist für die App nicht freigegeben. Im Spotify-Entwicklerbereich unter „User Management“ eintragen.",
            "This Spotify account is not allowed for the app. Add it under \"User Management\" in the Spotify developer dashboard."),
        SpotifyProblemKind.OwnerNoPremium => Loc.T("Spotify lehnt die App ab: Ihr Besitzer braucht Spotify Premium.", "Spotify rejects the app: its owner needs Spotify Premium."),
        SpotifyProblemKind.Denied => Loc.T("Anmeldung bei Spotify abgelehnt.", "Sign-in with Spotify was declined."),
        SpotifyProblemKind.Timeout => Loc.T("Die Spotify-Anmeldung wurde nicht rechtzeitig abgeschlossen.", "The Spotify sign-in was not finished in time."),
        SpotifyProblemKind.PortBusy => Loc.T($"Port {SpotifyService.CallbackPort} ist belegt. Ein anderes Programm nutzt ihn gerade.", $"Port {SpotifyService.CallbackPort} is in use. Another program is using it."),
        SpotifyProblemKind.RateLimited => Loc.T("Spotify bittet um eine kurze Pause.", "Spotify asks for a short pause."),
        _ => Loc.T("Spotify hat keinen Zugang ausgestellt. Client-ID und Weiterleitungsadresse der App prüfen.", "Spotify did not issue access. Check the app's client ID and redirect address."),
    };

    private static bool Has(string text, string part) => text.Contains(part, StringComparison.OrdinalIgnoreCase);

    /// <summary>"error" and its text from either shape; plain text counts as the text.</summary>
    private static (string Code, string Text) Read(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return ("", "");
        try
        {
            var node = JsonNode.Parse(json);
            var error = node?["error"];
            if (error is JsonValue value && value.TryGetValue<string>(out var code))
                return (code, node?["error_description"]?.ToString() ?? "");
            if (error is JsonObject)
                return ("", error["message"]?.ToString() ?? "");
            return ("", "");
        }
        catch (JsonException) { return ("", json.Length > 400 ? json[..400] : json); }
    }
}
