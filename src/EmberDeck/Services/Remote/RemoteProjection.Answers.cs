namespace EmberDeck.Services.Remote;

// Answers of the commands a device may run (RemoteCommands). Kept apart from the state and profile projection, with
// the same last line.
public static partial class RemoteProjection
{
    /// <summary>A command's answer as a device may get it: a copy (never the host's own object) on which the same last
    /// line runs as on the profile and the state – addresses of the dashboard's own picture hosts become the session's
    /// path (or go when the device lacks their data area), file addresses go. Which fields an answer keeps is up to the
    /// command (RemoteCommands); this only makes sure no PC address slips through.</summary>
    /// <param name="imageBase">The session's picture path, e.g. "/m/&lt;cap&gt;" (no trailing slash).</param>
    public static JsonNode? Answer(JsonNode? answer, RemoteScopes scopes, RemoteHandles handles, string imageBase)
    {
        var ctx = Context(scopes, handles, imageBase, null);
        switch (answer)
        {
            case null: return null;
            case JsonValue value when value.TryGetValue<string>(out var text):
                return Clean(text, ctx) is { } kept ? JsonValue.Create(kept) : null;
            default:
                var copy = answer.DeepClone();
                Scrub(copy, ctx);
                return copy;
        }
    }
}
