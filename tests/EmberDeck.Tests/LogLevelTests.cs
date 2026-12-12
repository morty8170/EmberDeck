using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>Log levels, a session id on every line, repeats counted instead of written, a start line, a summarised log
/// in the diagnostic report and the CPU sensor service's last failure.</summary>
[Collection("AppPaths")]
public sealed class LogLevelTests
{
    private static JsonObject[] Lines(string area) => File.Exists(Path.Combine(AppPaths.Root, "emberdeck.log"))
        ? File.ReadAllLines(Path.Combine(AppPaths.Root, "emberdeck.log")).Where(l => l.Contains($"\"area\":\"{area}\"", StringComparison.Ordinal)).Select(l => JsonNode.Parse(l)!.AsObject()).ToArray()
        : [];

    [Fact]
    public void Repeats_are_counted_and_written_once_after_ten_minutes()
    {
        var area = "repeat-" + Guid.NewGuid().ToString("N")[..8];
        var now = DateTimeOffset.UtcNow;
        for (var i = 0; i < 4; i++) Log.Write("E", area, new IOException(), null, now.AddSeconds(i));
        Assert.Single(Lines(area));
        Log.Write("E", area, new IOException(), null, now.AddMinutes(11));
        var lines = Lines(area);
        Assert.Equal(2, lines.Length);
        Assert.Equal(3, lines[1]["repeated"]!.GetValue<int>());
        Assert.Null(lines[0]["repeated"]);
        // Another detail is another problem.
        Log.Write("E", area, new IOException(), "other", now.AddMinutes(11));
        Assert.Equal(3, Lines(area).Length);
    }

    [Fact]
    public void Lines_carry_level_and_session()
    {
        var area = "levels-" + Guid.NewGuid().ToString("N")[..8];
        Log.Warn(area, new TimeoutException());
        Log.Info(area, "note");
        var lines = Lines(area);
        Assert.Equal("W", lines[0]["lvl"]!.GetValue<string>());
        Assert.Equal("I", lines[1]["lvl"]!.GetValue<string>());
        Assert.Null(lines[1]["type"]);
        Assert.All(lines, l => Assert.Equal(Log.Session, l["sid"]!.GetValue<string>()));
        Assert.Matches("^[0-9A-F]{4}$", Log.Session);
        Assert.Matches(@"^\d+\.\d+\.\d+\S* (portable|own-folder|per-user|all-users|unknown) win\d+$", App.StartLine());
    }

    [Fact]
    public void The_report_summarises_the_log()
    {
        var lines = new[]
        {
            """{"time":"2026-12-01T10:00:00Z","lvl":"E","area":"poll-fail-audio","type":"COMException","code":-1}""",
            """{"time":"2026-12-01T10:20:00Z","lvl":"E","area":"poll-fail-audio","type":"COMException","code":-1,"repeated":5}""",
            """{"time":"2026-12-01T11:00:00Z","lvl":"I","area":"start","detail":"0.26.0 all-users win26300"}""",
            "not json",
        };
        var summary = DiagnosticReport.SummarizeLog(lines);
        var audio = summary["groups"]!.AsArray().Single(g => g!["area"]!.GetValue<string>() == "poll-fail-audio")!;
        Assert.Equal(7, audio["count"]!.GetValue<int>());
        Assert.Equal("2026-12-01T10:00:00Z", audio["first"]!.GetValue<string>());
        Assert.Equal("2026-12-01T10:20:00Z", audio["last"]!.GetValue<string>());
        Assert.Equal("start", summary["recent"]!.AsArray().Last()!["area"]!.GetValue<string>());
        Assert.DoesNotContain("detail", summary.ToJsonString());
    }

    [Fact]
    public void The_sensor_service_failure_round_trips_without_extra_text()
    {
        var text = CpuSample.DescribeError("IOException", unchecked((int)0x80070005), 1_700_000_000);
        Assert.Equal("IOException 0x80070005 1700000000", text);
        Assert.Equal(("IOException", "0x80070005", 1_700_000_000L), CpuSample.ParseError(text));
        Assert.Null(CpuSample.ParseError("something else entirely"));
        Assert.Null(CpuSample.ParseError(null));
    }
}
