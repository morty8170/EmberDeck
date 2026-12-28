using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>What the PC makes of the message inside an opened request of POST /api/app/notify: taken, or refused as a whole
/// ("bad"). The cases are shared with the Android app (part "messages" of the vectors).</summary>
public sealed class RemoteNotifyMessageTests
{
    private static readonly string Id = RemoteCrypto.B64Url(NotifyVectors.Run(0, 16));

    private static NotifyMessage? Read(string plain) => NotifyMessage.Read(Encoding.UTF8.GetBytes(plain));

    private static string Notice(string rest) => $$"""{"id":"{{Id}}",{{rest}}}""";
    private static string List(params string[] notices) => $$"""{"list":[{{string.Join(',', notices)}}]}""";

    [Fact]
    public void Every_message_of_the_vectors_is_taken_or_refused_as_they_say()
    {
        var messages = NotifyVectors.Load()["messages"]!.AsArray();
        Assert.Equal([NotifyCodes.Bad, NotifyCodes.Ok], messages.Select(m => m!["code"]!.GetValue<string>()).Distinct().Order());
        foreach (var vector in messages)
            Assert.True((Read(vector!["plain"]!.GetValue<string>()) == null ? NotifyCodes.Bad : NotifyCodes.Ok) == vector["code"]!.GetValue<string>(), vector["what"]!.GetValue<string>());
    }

    [Fact]
    public void Every_request_of_the_vectors_carries_a_message_that_is_taken()
    {
        foreach (var request in NotifyVectors.Load()["requests"]!.AsArray())
            Assert.True(Read(request!["plain"]!.GetValue<string>()) != null, request["name"]!.GetValue<string>());
    }

    [Fact]
    public void A_message_is_read_field_by_field()
    {
        var other = RemoteCrypto.B64Url(NotifyVectors.Run(1, 16));
        var notice = Notice("\"app\":\"Chat\",\"kind\":\"message\",\"title\":\"Familie\",\"text\":\"Grüße 👋\",\"age\":4,\"quiet\":true");
        var change = Read($$"""{"list":[{{notice}}],"gone":["{{other}}"]}""");
        Assert.NotNull(change);
        Assert.False(change.All);
        Assert.Equal(new NotifyNotice(Id, "Chat", "message", "Familie", "Grüße 👋", 4, true), Assert.Single(change.List));
        Assert.Equal([other], change.Gone);

        // An unknown kind is "other"; an empty text and null are no text.
        var bare = Read($$"""{"all":true,"list":[{{Notice("\"app\":\"Mail\",\"kind\":\"newer\",\"title\":\"\",\"text\":null,\"age\":0")}}]}""");
        Assert.NotNull(bare);
        Assert.True(bare.All);
        Assert.Equal(new NotifyNotice(Id, "Mail", "other", null, null, 0, false), Assert.Single(bare.List));
        Assert.Empty(bare.Gone);
    }

    [Theory]
    [InlineData("-5", 0)]
    [InlineData("86400", 86_400)]
    [InlineData("86401", 86_400)]
    [InlineData("9007199254740991", 86_400)]
    public void An_age_outside_the_day_is_moved_to_its_edge(string age, int seconds)
    {
        var message = Read(List(Notice("\"app\":\"Chat\",\"kind\":\"message\",\"age\":" + age)));
        Assert.NotNull(message);
        Assert.Equal(seconds, Assert.Single(message.List).AgeSeconds);
    }

    [Fact]
    public void As_many_as_the_limits_say_are_taken_and_one_more_is_not()
    {
        static string Gone(int count) => $$"""{"gone":[{{string.Join(',', Enumerable.Range(0, count).Select(i => $"\"{RemoteCrypto.B64Url(NotifyVectors.Run(i, 16))}\""))}}]}""";
        static string Notices(int count) => List([.. Enumerable.Repeat(Notice("\"app\":\"Chat\",\"kind\":\"message\",\"age\":1"), count)]);
        Assert.Equal(32, Read(Notices(32))?.List.Count);
        Assert.Null(Read(Notices(33)));
        Assert.Equal(64, Read(Gone(64))?.Gone.Count);
        Assert.Null(Read(Gone(65)));
    }

    [Fact]
    public void Bytes_that_are_no_text_are_refused()
    {
        Assert.NotNull(Read("""{"x":"a"}"""));
        Assert.Null(NotifyMessage.Read([]));
        Assert.Null(NotifyMessage.Read([.. "{\"x\":\""u8, 0xFF, .. "\"}"u8]));
    }

    [Fact]
    public void A_field_nobody_knows_may_be_nested_but_not_without_end()
    {
        static string Nested(int depth) => $$"""{"x":{{new string('[', depth - 1)}}{{new string(']', depth - 1)}}}""";
        Assert.NotNull(Read(Nested(16)));
        Assert.Null(Read(Nested(17)));
    }

    [Fact]
    public void Nothing_of_a_message_shows_when_it_is_written_as_text() =>
        Assert.Equal("NotifyMessage NotifyNotice", $"{new NotifyMessage(false, [], [])} {new NotifyNotice(Id, "Chat", "message", "Familie", "Essen", 4, false)}");
}
