using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class CustomizationTests
{
    [Theory]
    [InlineData("Ctrl+Alt+M", 3, 'M')]
    [InlineData("Win+Shift+F5", 12, 0x74)]
    [InlineData("F13", 0, 0x7C)]
    [InlineData("Ctrl+Space", 2, 0x20)]
    [InlineData("Alt+Right", 1, 0x27)]
    public void HotkeysParseModifiersAndKeys(string text, int modifiers, int key)
    {
        Assert.True(HotkeyService.TryParse(text, out var m, out var k));
        Assert.Equal(modifiers, m);
        Assert.Equal(key, k);
    }

    [Theory]
    [InlineData("M")]            // a plain letter would block typing
    [InlineData("Ctrl+Hyper+M")] // unknown modifier
    [InlineData("Ctrl+F25")]
    [InlineData("")]
    public void HotkeysRejectCombinationsThatWouldBreakTypingOrDoNotExist(string text) =>
        Assert.False(HotkeyService.TryParse(text, out _, out _));

    [Fact]
    public void UnknownPowerActionsAreRefused() =>
        Assert.Equal("Unbekannte PC-Aktion.", Assert.Throws<InvalidOperationException>(() => PowerService.Check("format-c", [])).Message);
}
