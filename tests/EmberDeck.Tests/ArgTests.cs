using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>Command arguments: a missing required field or a field of the wrong type is "Ungültige Anfrage: &lt;field&gt;"
/// (a text the interface shows and translates) instead of a raw .NET message; optional fields fall back.</summary>
public sealed class ArgTests
{
    private static JsonNode A(string json) => JsonNode.Parse(json)!;
    private static void Invalid(string field, Action read)
    {
        var error = Assert.Throws<InvalidDataException>(read);
        Assert.Equal("Ungültige Anfrage: " + field, error.Message);
        // EmberDeck's own text: it reaches the interface as it is.
        Assert.Equal("Ungültige Anfrage: " + field, CommandErrors.Describe(error, "test.command"));
    }

    [Fact]
    public void Text_is_required_or_falls_back_and_must_be_text()
    {
        Assert.Equal("a1", Arg.Str(A("""{"id":"a1"}"""), "id"));
        Invalid("id", () => Arg.Str(A("{}"), "id"));
        Invalid("id", () => Arg.Str(A("""{"id":null}"""), "id"));
        Invalid("id", () => Arg.Str(A("""{"id":7}"""), "id"));
        Assert.Equal("image", Arg.Str(A("{}"), "kind", "image"));
        Assert.Equal("image", Arg.Str(A("""{"kind":null}"""), "kind", "image"));
        Assert.Equal("video", Arg.Str(A("""{"kind":"video"}"""), "kind", "image"));
        Invalid("kind", () => Arg.Str(A("""{"kind":["video"]}"""), "kind", "image"));
        Assert.Null(Arg.OptStr(A("{}"), "query"));
        Invalid("query", () => Arg.OptStr(A("""{"query":false}"""), "query"));
    }

    [Fact]
    public void Yes_no_values_and_numbers_accept_what_json_values_accept()
    {
        Assert.True(Arg.Bool(A("""{"enabled":true}"""), "enabled"));
        Assert.False(Arg.Bool(A("""{"enabled":false}"""), "enabled"));
        Invalid("enabled", () => Arg.Bool(A("{}"), "enabled"));
        Invalid("enabled", () => Arg.Bool(A("""{"enabled":"true"}"""), "enabled"));
        Assert.False(Arg.Flag(A("{}"), "needed"));
        Assert.True(Arg.Flag(A("""{"needed":true}"""), "needed"));
        Invalid("needed", () => Arg.Flag(A("""{"needed":1}"""), "needed"));

        Assert.Equal(7, Arg.Int(A("{}"), "days", 7));
        Assert.Equal(3, Arg.Int(A("""{"days":3}"""), "days", 7));
        Invalid("days", () => Arg.Int(A("""{"days":1.5}"""), "days", 7));
        Assert.Equal(12.5, Arg.Number(A("""{"minutes":12.5}"""), "minutes", 0));
        Assert.Equal(0, Arg.Number(A("{}"), "minutes", 0));
        Assert.Null(Arg.OptNumber(A("{}"), "reserveBottom"));
        Assert.Equal(0x4Fu, Arg.UInt(A("{}"), "key", 0x4F));
        Assert.Equal(80u, Arg.OptUInt(A("""{"value":80}"""), "value"));
        Assert.Null(Arg.OptUInt(A("""{"value":null}"""), "value"));
        Invalid("value", () => Arg.OptUInt(A("""{"value":-1}"""), "value"));
    }

    [Fact]
    public void Objects_are_required_where_a_command_needs_one()
    {
        var args = A("""{"profile":{"version":1}}""");
        Assert.Same(args["profile"], Arg.Node(args, "profile"));
        Invalid("profile", () => Arg.Node(A("{}"), "profile"));
        // Arguments that are not an object at all.
        Invalid("id", () => Arg.Str(A("[1,2]"), "id"));
        Invalid("id", () => Arg.Str(A("\"text\""), "id"));
    }
}
