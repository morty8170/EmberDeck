using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>
/// Global hotkeys (RegisterHotKey on EmberDeck's window). The interface owns the bindings and what each action does;
/// this class only registers them and reports which combination Windows refused because another program holds it.
/// </summary>
public sealed class HotkeyService
{
    private readonly Func<int, int, int, bool> _register;
    private readonly Action<int> _unregister;
    public HotkeyService(Func<IntPtr> window) : this((id, modifiers, key) => RegisterHotKey(window(), id, modifiers, key), id => UnregisterHotKey(window(), id)) { }
    /// <param name="register">Takes a key from Windows (number, modifiers, key); false: another program holds it.</param>
    internal HotkeyService(Func<int, int, int, bool> register, Action<int> unregister) => (_register, _unregister) = (register, unregister);

    private const int ModAlt = 1, ModCtrl = 2, ModShift = 4, ModWin = 8, ModNoRepeat = 0x4000;
    public const int WmHotkey = 0x0312;
    private readonly Dictionary<int, string> _registered = [];

    /// <summary>Replaces all bindings. Returns per action "ok", "belegt" (taken by another program) or "ungültig".</summary>
    public Dictionary<string, string> Set(JsonNode? bindings)
    {
        Clear();
        var result = new Dictionary<string, string>();
        if (bindings is not JsonObject map) return result;
        var id = 1;
        foreach (var (action, value) in map)
        {
            if (action.Length > 40 || value?.GetValueKind() != System.Text.Json.JsonValueKind.String) continue;
            if (!TryParse(value.GetValue<string>(), out var modifiers, out var key)) { result[action] = "ungültig"; continue; }
            if (_register(id, modifiers | ModNoRepeat, key)) { _registered[id] = action; result[action] = "ok"; }
            else result[action] = "belegt";
            id++;
            if (id > 64) break;
        }
        return result;
    }

    public string? Action(IntPtr wParam) => _registered.GetValueOrDefault(wParam.ToInt32());

    public void Clear()
    {
        foreach (var id in _registered.Keys) _unregister(id);
        _registered.Clear();
    }

    // The keys of captures belong to this PC and not to a profile (capture.json): numbers of their own, which Set and Clear leave alone.
    internal const int CaptureShotId = 65, CaptureClipId = 66;
    internal enum CapturePress { Shot, Clip }
    private readonly HashSet<int> _capture = [];

    /// <summary>Takes the keys of captures from Windows instead of those before. Per key "ok", "belegt", "ungültig", or null without one.</summary>
    internal (string? Shot, string? Clip) SetCapture(string? shot, string? clip)
    {
        ClearCapture();
        string? Take(int id, string? text)
        {
            if (text == null) return null;
            if (!TryParse(text, out var modifiers, out var key)) return "ungültig";
            return _register(id, modifiers | ModNoRepeat, key) && _capture.Add(id) ? "ok" : "belegt";
        }
        return (Take(CaptureShotId, shot), Take(CaptureClipId, clip));
    }
    internal void ClearCapture() { foreach (var id in _capture) _unregister(id); _capture.Clear(); }
    /// <summary>Which key of captures was pressed; null: none of them.</summary>
    internal CapturePress? CaptureAction(IntPtr wParam) => !_capture.Contains(wParam.ToInt32()) ? null : wParam.ToInt32() == CaptureShotId ? CapturePress.Shot : CapturePress.Clip;

    /// <summary>"Ctrl+Alt+M", "Win+Shift+F5", "F13": modifiers plus one key (letter, digit, F1–F24, Space, arrows, Pause, Insert …).</summary>
    public static bool TryParse(string text, out int modifiers, out int key)
    {
        modifiers = 0; key = 0;
        var parts = text.Split('+', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length is < 1 or > 5) return false;
        foreach (var part in parts[..^1])
            modifiers |= part.ToLowerInvariant() switch { "ctrl" => ModCtrl, "alt" => ModAlt, "shift" => ModShift, "win" => ModWin, _ => -1 };
        if (modifiers < 0) return false;
        var name = parts[^1];
        key = name.Length == 1 && char.IsAsciiLetterOrDigit(name[0]) ? char.ToUpperInvariant(name[0])
            : name.Length is >= 2 and <= 3 && name[0] is 'F' or 'f' && int.TryParse(name[1..], out var f) && f is >= 1 and <= 24 ? 0x6F + f
            : name.ToLowerInvariant() switch
            {
                "space" => 0x20, "left" => 0x25, "up" => 0x26, "right" => 0x27, "down" => 0x28, "pause" => 0x13, "insert" => 0x2D,
                "delete" => 0x2E, "home" => 0x24, "end" => 0x23, "pageup" => 0x21, "pagedown" => 0x22, "scrolllock" => 0x91, _ => 0,
            };
        // Plain letters or digits without a modifier would block normal typing; F13–F24 and Pause may stand alone.
        return key != 0 && (modifiers != 0 || key is >= 0x7C and <= 0x87 or 0x13 or 0x91);
    }

    [DllImport("user32.dll", SetLastError = true)] [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool RegisterHotKey(IntPtr window, int id, int modifiers, int key);
    [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool UnregisterHotKey(IntPtr window, int id);
}
