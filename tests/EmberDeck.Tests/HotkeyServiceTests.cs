using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Two groups of keys: those of the profile come and go with it, those of captures belong to this PC (capture.json). Windows is
/// a list here; no key of this PC is taken.</summary>
public sealed class HotkeyServiceTests
{
    private readonly Dictionary<int, (int Modifiers, int Key)> _windows = [];
    private readonly HashSet<int> _taken = []; // by other programs
    private readonly HotkeyService _keys;
    public HotkeyServiceTests() => _keys = new HotkeyService((id, modifiers, key) => !_taken.Contains(key) && !_windows.ContainsValue((modifiers, key)) && _windows.TryAdd(id, (modifiers, key)), id => _windows.Remove(id));

    [Fact]
    public void The_key_for_a_screenshot_survives_every_change_of_the_profile()
    {
        Assert.Equal(("ok", null), _keys.SetCapture("Ctrl+Alt+F9", null));
        Assert.Equal(new Dictionary<string, string> { ["dnd"] = "ok", ["lock"] = "ok" }, _keys.Set(JsonNode.Parse("""{ "dnd": "Ctrl+Alt+D", "lock": "Ctrl+Alt+L" }""")));
        Assert.Equal(3, _windows.Count);
        _keys.Set(null);
        Assert.Single(_windows);
        Assert.Equal(HotkeyService.CapturePress.Shot, _keys.CaptureAction(HotkeyService.CaptureShotId));
        Assert.Null(_keys.Action(HotkeyService.CaptureShotId)); // never told to the interface as one of the profile's
        Assert.Null(_keys.CaptureAction(1));
        _keys.Clear();
        Assert.Single(_windows);
        _keys.ClearCapture();
        Assert.Empty(_windows);
        Assert.Null(_keys.CaptureAction(HotkeyService.CaptureShotId));
    }

    [Fact]
    public void Another_one_takes_its_place_and_none_gives_it_back()
    {
        _keys.SetCapture("Ctrl+Alt+F9", "Ctrl+Alt+F10");
        Assert.Equal(HotkeyService.CapturePress.Clip, _keys.CaptureAction(HotkeyService.CaptureClipId));
        Assert.Equal(("ok", null), _keys.SetCapture("Ctrl+Alt+F8", null));
        Assert.Equal((0x77 /* F8 */, 1), (Assert.Single(_windows).Value.Key, _windows.Count));
        Assert.Equal((null, null), _keys.SetCapture(null, null));
        Assert.Empty(_windows);
    }

    [Fact]
    public void Windows_says_what_became_of_it()
    {
        _taken.Add(0x78); // F9
        Assert.Equal(("belegt", "ungültig"), _keys.SetCapture("Ctrl+Alt+F9", "Hello"));
        Assert.Null(_keys.CaptureAction(HotkeyService.CaptureShotId));
        // Many keys of a profile never reach the two of captures.
        var many = new JsonObject(Enumerable.Range(0, 70).Select(i => KeyValuePair.Create<string, JsonNode?>("a" + i, $"Ctrl+{(char)('A' + i % 26)}")));
        _keys.Set(many);
        Assert.DoesNotContain(HotkeyService.CaptureShotId, _windows.Keys);
    }
}
