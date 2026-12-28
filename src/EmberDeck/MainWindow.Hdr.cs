using EmberDeck.Services;

namespace EmberDeck;

// HDR of the screens (HdrService): the switch behind the command "display.hdr" and the state key "hdr". It is read only
// while something shows it (demand topic "hdr") and pushed at once when a switch starts and ends.
public partial class MainWindow
{
    private readonly HdrService _hdr = new(WindowsDisplayColor.ForScreens(MaySwitchHdr()));

    // Debug builds never switch a real screen by themselves: a test host clicks through every card, and HDR makes the
    // person's screens dark. "--hdr-switch" allows it for a trial by hand.
#if DEBUG
    private static bool MaySwitchHdr() => Environment.GetCommandLineArgs().Contains("--hdr-switch");
#else
    private static bool MaySwitchHdr() => true;
#endif

    /// <summary>Wires the service (constructor). Sleep and quitting reach it in PowerChanged and Closed.</summary>
    private void InitHdr() => _hdr.Changed += () => Dispatcher.BeginInvoke(PushHdr);

    private void PushHdr()
    {
        if (!_closed && _demand.Active("hdr") && HdrOfMonitors() is { } screens) Patch(new JsonObject { ["hdr"] = screens });
    }

    /// <summary>The regular update's part (CollectOnDemandAsync). Windows that does not answer keeps the last states, and three
    /// times in a row makes them unknown.</summary>
    private async Task CollectHdrAsync(JsonObject state)
    {
        if (!_demand.Active("hdr")) return;
        await BoundedAsync("hdr", _hdr.ReadAsync(), new DisplayColors([]));
        if ((Stale("hdr") ? HdrScreens.View(_lastMonitors, DeckScreenId(), HdrScreens.Unreadable) : HdrOfMonitors()) is { } screens) state["hdr"] = screens;
    }

    private JsonArray? HdrOfMonitors() => HdrScreens.View(_lastMonitors, DeckScreenId(), _hdr.State);

    /// <summary>For a phone or tablet (RemoteHostHooks.Hdr) and its picture on the PC: read now, whether or not a card shows here.</summary>
    private Task<JsonArray> HdrForDeviceAsync() => HdrScreens.ReadAsync(_hdr, _lastMonitors, DeckScreenId(), TimeSpan.FromSeconds(4));

    /// <summary>The screen the deck is visible on right now (<see cref="MonitorInfo.Id"/>), or null while it is hidden.</summary>
    private string? DeckScreenId()
    {
        if (!IsVisible || WindowState == System.Windows.WindowState.Minimized) return null;
        var name = Try("screen", () => System.Windows.Forms.Screen.FromHandle(new System.Windows.Interop.WindowInteropHelper(this).Handle).DeviceName, null);
        return _lastMonitors.FirstOrDefault(m => m.DeviceName == name)?.Id;
    }

    /// <summary>"display.hdr" <c>{ id, on }</c>: exactly this monitor, on or off; the answer is what was read afterwards.</summary>
    private async Task<object> SetHdrAsync(JsonNode args) => (await _hdr.SetAsync(Arg.Str(args, "id"), Arg.Bool(args, "on"))).ToJson();
}
