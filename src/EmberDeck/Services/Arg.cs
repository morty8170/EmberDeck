namespace EmberDeck.Services;

/// <summary>
/// Reads the arguments of a command from the interface. A required field that is missing, or any field of the wrong type,
/// is an invalid request: <see cref="InvalidDataException"/> with "Ungültige Anfrage: &lt;field&gt;", which reaches the
/// interface as it is (English in en-host.ts) instead of a raw .NET text such as "Object reference not set to an instance
/// of an object". An optional field that is missing or null gives its fallback. A value counts as it stands in JSON, so a number
/// the host itself put into the arguments is as good as one from the interface.
/// </summary>
public static class Arg
{
    public static InvalidDataException Invalid(string field) => new("Ungültige Anfrage: " + field);

    /// <summary>Required text.</summary>
    public static string Str(JsonNode args, string field) => Text(args, field) ?? throw Invalid(field);
    /// <summary>Optional text with a fallback.</summary>
    public static string Str(JsonNode args, string field, string fallback) => Text(args, field) ?? fallback;
    /// <summary>Optional text; null when missing.</summary>
    public static string? OptStr(JsonNode args, string field) => Text(args, field);
    /// <summary>Required yes/no.</summary>
    public static bool Bool(JsonNode args, string field) => Value<bool>(args, field) ?? throw Invalid(field);
    /// <summary>Optional yes/no; missing is no.</summary>
    public static bool Flag(JsonNode args, string field) => Value<bool>(args, field) == true;
    /// <summary>Optional whole number with a fallback.</summary>
    public static int Int(JsonNode args, string field, int fallback) => Value<int>(args, field) ?? fallback;
    /// <summary>Optional number with a fallback.</summary>
    public static double Number(JsonNode args, string field, double fallback) => Value<double>(args, field) ?? fallback;
    /// <summary>Optional number; null when missing.</summary>
    public static double? OptNumber(JsonNode args, string field) => Value<double>(args, field);
    /// <summary>Optional non-negative whole number with a fallback.</summary>
    public static uint UInt(JsonNode args, string field, uint fallback) => Value<uint>(args, field) ?? fallback;
    /// <summary>Optional non-negative whole number; null when missing.</summary>
    public static uint? OptUInt(JsonNode args, string field) => Value<uint>(args, field);
    /// <summary>Required JSON value of any kind (an object such as a profile).</summary>
    public static JsonNode Node(JsonNode args, string field) => Field(args, field) ?? throw Invalid(field);

    private static JsonNode? Field(JsonNode args, string field) => args is JsonObject fields ? fields[field] : throw Invalid(field);
    private static string? Text(JsonNode args, string field) => Field(args, field) switch
    {
        null => null,
        JsonValue value when value.TryGetValue<string>(out var text) => text,
        _ => throw Invalid(field),
    };
    private static T? Value<T>(JsonNode args, string field) where T : struct => Field(args, field) switch
    {
        null => null,
        JsonValue value when value.TryGetValue<T>(out var result) || Plain(value).TryGetValue(out result) => result,
        _ => throw Invalid(field),
    };
    /// <summary>A number built in C# keeps its .NET type, and TryGetValue then gives it out as exactly that one: a float is no
    /// double, and neither is an int. Read back from its JSON it converts like any other.</summary>
    private static JsonValue Plain(JsonValue value) =>
        value.GetValueKind() == System.Text.Json.JsonValueKind.Number ? JsonNode.Parse(value.ToJsonString())!.AsValue() : value;
}
