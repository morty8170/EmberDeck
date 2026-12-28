namespace EmberDeck.Tests;

/// <summary><see cref="MediaFoundationFactAttribute"/> with several sets of values.</summary>
public sealed class MediaFoundationTheoryAttribute : TheoryAttribute
{
    public MediaFoundationTheoryAttribute() => Skip = new MediaFoundationFactAttribute().Skip;
}

/// <summary>A test of the clip engine on the graphics card and an unused sound output of this PC. It captures only a window it made
/// itself, outside of every screen, and hears only its own very quiet tone. Runs on request: EMBERDECK_CAPTURE_TESTS=1. A switch of its
/// own, because <see cref="DeviceFactAttribute"/> also allows tests that change the default output.</summary>
public sealed class CaptureDeviceFactAttribute : FactAttribute
{
    public const string Variable = "EMBERDECK_CAPTURE_TESTS";
    /// <param name="minutes">Runs that take long want the value "long".</param>
    public CaptureDeviceFactAttribute(bool minutes = false)
    {
        var asked = Environment.GetEnvironmentVariable(Variable);
        if (asked != "long" && (minutes || asked != "1")) Skip = $"Uses this PC's graphics card; runs only with {Variable}={(minutes ? "long" : "1")}.";
    }
}
