using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>"Min/Max-Temperatur zeigen": the host keeps the lowest and highest value of every temperature since start or
/// the last reset, and sends them only for temperatures.</summary>
public sealed class SensorRangeTests
{
    private static SensorReading Temp(string id, double? value) => new(id, "CPU Package", "Intel CPU", "Temperature", "°C", value);
    private static SensorReading Load(double value) => new("windows/cpu/load", "CPU gesamt", "Windows", "Load", "%", value);

    [Fact]
    public void TemperaturesGetTheirLowestAndHighestValueSinceStart()
    {
        var range = new SensorRange();
        range.Apply([Temp("/intelcpu/0/temperature/0", 52), Load(10)]);
        range.Apply([Temp("/intelcpu/0/temperature/0", 81), Load(95)]);
        var now = range.Apply([Temp("/intelcpu/0/temperature/0", 47), Load(3)]);

        Assert.Equal((47d, 81d), (now[0].Min!.Value, now[0].Max!.Value));
        Assert.Equal(47, now[0].Value);
        // Other kinds stay as they are: no range for loads, clocks, fans …
        Assert.Null(now[1].Min);
        Assert.Null(now[1].Max);
    }

    [Fact]
    public void AMissingValueKeepsTheRangeAndASensorWithoutAnyValueHasNone()
    {
        var range = new SensorRange();
        range.Apply([Temp("a", 60), Temp("b", null)]);
        var now = range.Apply([Temp("a", null), Temp("b", double.NaN)]);
        Assert.Equal((60d, 60d), (now[0].Min!.Value, now[0].Max!.Value));
        Assert.Null(now[1].Min);
    }

    [Fact]
    public void ResetStartsOverWithTheNextValues()
    {
        var range = new SensorRange();
        range.Apply([Temp("a", 90)]);
        range.Reset();
        var now = range.Apply([Temp("a", 55)]);
        Assert.Equal((55d, 55d), (now[0].Min!.Value, now[0].Max!.Value));
    }

    [Fact]
    public void TheStateCarriesMinAndMaxOnlyWhereThereIsARange()
    {
        var range = new SensorRange();
        var json = JsonOptions.Node(range.Apply([Temp("a", 40), Load(5)])).AsArray();
        Assert.Equal(40, json[0]!["min"]!.GetValue<double>());
        Assert.Equal(40, json[0]!["max"]!.GetValue<double>());
        Assert.False(json[1]!.AsObject().ContainsKey("min"));
        Assert.False(json[1]!.AsObject().ContainsKey("max"));
    }

    [Fact]
    public void APhoneWithTheSystemAreaGetsTheRangeWithTheSensors()
    {
        var state = new JsonObject { ["sensors"] = JsonOptions.Node(new SensorRange().Apply([Temp("/intelcpu/0/temperature/0", 63)])) };
        var all = Enum.GetValues<RemoteScopes>().Aggregate((a, b) => a | b);
        var sensor = RemoteProjection.Snapshot(state, all, new RemoteHandles(), "/m/CAP")["sensors"]![0]!;
        Assert.Equal(63, sensor["min"]!.GetValue<double>());
        Assert.Equal(63, sensor["max"]!.GetValue<double>());
        Assert.False(RemoteProjection.Snapshot(state, RemoteScopes.Media, new RemoteHandles(), "/m/CAP").ContainsKey("sensors"));
    }
}
