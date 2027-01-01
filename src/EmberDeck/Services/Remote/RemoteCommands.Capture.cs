using EmberDeck.Services.Capture;

namespace EmberDeck.Services.Remote;

// Captures from a phone or tablet, part of "PC-Steuerung" (the entries stand in RemoteCommands.PcControl.cs). A device taps a key of
// a capture card on its own dashboard, and only one that card has saved. The file stays on the PC, the clipboard as it is; back goes
// whether it worked. It may switch the last seconds off, and on again once the person at the PC has said yes to them; before that it can only
// bring up the question there. Everything else about captures stays at the PC: when seconds are kept, an area, settings, folders, the list
// and what one does with it.
public sealed partial class RemoteCommandTable
{
    internal const string TooManyCaptures = "Dieses Gerät hat gerade sehr viel aufgenommen. Später geht es weiter.", CapturesTooFast = "Höchstens eine Aufnahme pro Sekunde.";
    private CaptureAllowance? _captures;
    private CaptureAllowance Captures => _captures ??= new CaptureAllowance(() => Clock());

    /// <summary>Whether this device has the clip key of the Gaming page: with the right, and while it can open the page.</summary>
    internal static bool HasGamingClip(RemoteDevice device, JsonNode? profile) =>
        Enum.IsDefined(device.Tier) && device.Tier >= RemoteTier.Control && HasGrant(device, Grant.PcControl) && RemoteDashboard.Widgets(profile, device.LayoutId).Any(IsGamingPage);
    private static bool IsGamingPage(JsonObject widget) => Text(widget["id"]) == RemoteDashboard.GamingCapture;
    /// <summary>The key of the Gaming page did something with the last seconds: the PC has to keep some for it (<see cref="RemoteHostHooks.ClipKeyUsed"/>).</summary>
    private JsonObject Used(Call c, JsonObject widget, JsonObject answer)
    {
        if (Flag(answer["ok"]) == true && IsGamingPage(widget)) _hooks.ClipKeyUsed?.Invoke(c.Caller.Device);
        return answer;
    }

    /// <summary>"capture.read": how the keys of this card stand now. As with HDR, looking needs the right as well.</summary>
    private JsonNode CaptureRead(Call c)
    {
        if (!Permits(c.Caller, RemoteTier.Control, RemoteScopes.None, Grant.PcControl)) throw RemoteRefused.NotGranted();
        var keys = CaptureForDevices.Keys(Config(Offering(c, "capture", null)));
        var state = (_hooks.Captures ?? throw RemoteRefused.PcOnly())();
        return CaptureForDevices.Read(state, keys, RemoteFieldPolicy.Granted(c.Caller.Scopes, RemoteScopes.Games), _hooks.SessionLocked(), Clock().ToUnixTimeMilliseconds());
    }

    /// <summary>"capture.shot": the screen of one of this card's keys.</summary>
    private Task<JsonNode?> CaptureShot(Call c)
    {
        var key = Arg.Str(c.Args, "key");
        if (!key.StartsWith("screen:", StringComparison.Ordinal)) throw Arg.Invalid("key");
        return CaptureNow(c, key, "screenshot");
    }

    /// <summary>"capture.clip": the seconds of one of this card's keys.</summary>
    private Task<JsonNode?> CaptureClip(Call c) => CaptureNow(c, "clip:" + Arg.Int(c.Args, "seconds", 0).ToString(System.Globalization.CultureInfo.InvariantCulture), "clip");

    /// <summary>"capture.replay": the last seconds off, on again, or the question at the PC, from a card with a key for them. On and asking count
    /// like a clip; off never has to wait, and does nothing where they are off already.</summary>
    private async Task<JsonNode?> CaptureClips(Call c)
    {
        var mode = Arg.Str(c.Args, "mode");
        if (mode is not ("off" or "last" or "ask")) throw Arg.Invalid("mode");
        var card = Offering(c, "capture", null);
        if (!CaptureForDevices.Keys(Config(card)).Any(key => key.StartsWith("clip:", StringComparison.Ordinal))) throw RemoteRefused.NotGranted();
        if (_hooks.Clips is not { } change || _hooks.Captures is not { } state) throw RemoteRefused.PcOnly();
        if (_hooks.SessionLocked()) throw RemoteRefused.Locked();
        if (mode == "off" && Text(state()["replay"]?["mode"]) == "off") return CaptureForDevices.Yes();
        if (mode != "off" && Captures.Take(c.Caller.Device.Id, 0, 1) is { } no) return CaptureForDevices.No(no);
        return await Changing(c, mode switch { "off" => "clips off", "last" => "clips on", _ => "clips ask" }, null, async () => await change(mode, c.Caller.Device) is var answer && mode != "off" ? Used(c, card, answer) : answer);
    }

    private async Task<JsonNode?> CaptureNow(Call c, string key, string word)
    {
        var card = Offering(c, "capture", null);
        if (!CaptureForDevices.Keys(Config(card)).Contains(key)) throw RemoteRefused.NotGranted();
        var capture = _hooks.Capture ?? throw RemoteRefused.PcOnly();
        if (_hooks.SessionLocked()) throw RemoteRefused.Locked();
        var (device, clip) = (c.Caller.Device.Id, key.StartsWith("clip:", StringComparison.Ordinal));
        // Before anything is written into the log: a page that runs wild must not fill that either.
        if (Captures.Take(device, clip ? 0 : 1, clip ? 1 : 0) is { } no) return CaptureForDevices.No(no);
        var answer = await Changing(c, word, null, async () => await capture(key) is var taken && clip ? Used(c, card, taken) : taken);
        // What was not taken at all is no capture; one that waits at the PC or is still being written is.
        if (Text(answer?["error"]) is "tooFast" or "notReady" or "failed") Captures.GiveBack(device, clip);
        return answer;
    }

    /// <summary>A saved entry of a device that captures counts like the keys of its card, before anything of it runs.</summary>
    private void CaptureSteps(Call c, Steps.StepEntry entry)
    {
        var captures = entry.Steps.Where(s => s.Kind == "capture").ToList();
        var clips = captures.Count(s => s.Target == "replay");
        if (captures.Count > 0 && Captures.Take(c.Caller.Device.Id, captures.Count - clips, clips) is { } no)
            throw new RemoteRefused(no == "tooFast" ? CapturesTooFast : TooManyCaptures);
    }
}
