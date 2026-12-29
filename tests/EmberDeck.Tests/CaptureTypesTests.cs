using System.Text.Json;
using EmberDeck.Services;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>What a capture looks like on its way to the interface (src/ui/src/capture/captureTypes.ts).</summary>
public sealed class CaptureTypesTests
{
    private static string Json(object value) => JsonSerializer.Serialize(value, value.GetType(), JsonOptions.Default);

    [Fact]
    public void Words_travel_in_camel_case()
    {
        Assert.Equal(["ok", "unchecked", "windows11", "noEncoder", "mediaPack", "remoteSession", "testCopy"], Enum.GetValues<CaptureAbility>().Select(CaptureWords.Word));
        Assert.Equal(["full", "gone", "refused", "noScreen", "noPicture", "locked", "tooFast", "notReady", "failed"], Enum.GetValues<CaptureError>().Select(CaptureWords.Word));
        Assert.Equal(["locked", "screensOff", "battery", "noScreen", "noPicture", "busy", "driver", "crashed", "failed"], Enum.GetValues<ReplayReason>().Select(CaptureWords.Word));
        Assert.Equal(["only", "left", "middle", "right", "top", "bottom", "number"], Enum.GetValues<CapturePlace>().Select(CaptureWords.Word));
        Assert.Equal(["off", "waiting", "starting", "running", "held", "paused", "failed"], Enum.GetValues<ReplayState>().Select(CaptureWords.Word));
        Assert.Equal("\"noEncoder\"", Json(CaptureAbility.NoEncoder));
    }

    [Theory]
    [InlineData("games", true)] [InlineData("Games", false)] [InlineData("1", false)] [InlineData("", false)] [InlineData(null, false)] [InlineData("later", false)]
    public void Only_the_exact_word_is_read(string? word, bool known) => Assert.Equal(known ? CaptureMode.Games : null, CaptureWords.Read<CaptureMode>(word));

    [Fact]
    public void Numbers_are_no_words() => Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<CaptureMode>("2", JsonOptions.Default));

    [Fact]
    public void What_is_optional_is_left_out_and_what_may_be_null_is_said()
    {
        var item = new CaptureItem("0123456789abcdef0123456789abcdef", CaptureKind.Shot, 5, 2, 1, 9, null, false, true, false);
        Assert.Equal("""{"id":"0123456789abcdef0123456789abcdef","kind":"shot","at":5,"width":2,"height":1,"bytes":9,"bin":true}""", Json(item));
        Assert.Equal("""{"id":"x","kind":"clip","at":5,"width":2,"height":1,"bytes":9,"seconds":30.5,"black":true,"bin":false,"away":true}""",
            Json(new CaptureItem("x", CaptureKind.Clip, 5, 2, 1, 9, 30.5, true, false, true)));
        Assert.Equal("""{"monitor":"m","place":"left","number":2,"key":null,"main":false}""", Json(new CaptureScreen("m", CapturePlace.Left, 2, null, false)));
        Assert.Equal("""{"monitor":"m","place":"right","number":1,"key":"k","main":true,"primary":true,"deck":true}""", Json(new CaptureScreen("m", CapturePlace.Right, 1, "k", true, true, true)));
        Assert.Equal("""{"key":"area","at":7,"error":"tooFast"}""", Json(new CaptureResult("area", 7, Error: CaptureError.TooFast)));
        var state = JsonOptions.Node(new CaptureState(CaptureAbility.Ok, CaptureAbility.Unchecked, [], [],
            new CaptureReplay(CaptureMode.Off, false, ReplayState.Off, null, null, null, 30, null, null, 200), false, null, null, null, null, 7, 0));
        Assert.Equal(["mode", "asked", "state", "holds", "memory"], state["replay"]!.AsObject().Select(p => p.Key));
        Assert.Equal(["shots", "clips", "screens", "missing", "replay", "game", "busy", "result", "waiting", "last", "since", "count"], state.AsObject().Select(p => p.Key));
        Assert.Equal("{}", Json(new CaptureHotkeyStatus()));
    }

    [Fact]
    public void A_failure_says_only_its_word()
    {
        var error = new CaptureException(CaptureError.Refused, new IOException(@"D:\Clips\name.mp4"));
        Assert.Equal(CaptureError.Refused, error.Error);
        Assert.Equal("capture: refused", error.Message);
    }

    [Fact]
    public void A_picture_has_exactly_its_pixels()
    {
        Assert.Equal(8, new CapturedPicture(2, 3, new byte[24]).Stride);
        Assert.Throws<ArgumentException>(() => new CapturedPicture(2, 3, new byte[23]));
        Assert.Throws<ArgumentOutOfRangeException>(() => new CapturedPicture(0, 3, []));
        // 65536 × 65536 × 4 is 0 in 32 bits.
        Assert.Throws<ArgumentException>(() => new CapturedPicture(65536, 65536, []));
    }
}
