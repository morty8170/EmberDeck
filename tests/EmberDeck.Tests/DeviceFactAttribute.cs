using Xunit;

namespace EmberDeck.Tests;

/// <summary>
/// A test that changes real Windows device settings of the person running it (e.g. the default audio device for all
/// roles). It only runs on request: set EMBERDECK_DEVICE_TESTS=1. Otherwise every `dotnet test` and the security audit
/// would quietly reset the communications device on a developer PC.
/// </summary>
public sealed class DeviceFactAttribute : FactAttribute
{
    public const string Variable = "EMBERDECK_DEVICE_TESTS";

    public DeviceFactAttribute()
    {
        if (Environment.GetEnvironmentVariable(Variable) != "1")
            Skip = $"Changes the real default audio device of this PC; runs only with {Variable}=1.";
    }
}
