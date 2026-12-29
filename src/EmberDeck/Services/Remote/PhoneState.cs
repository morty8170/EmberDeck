namespace EmberDeck.Services.Remote;

/// <summary>
/// What the card "Vom Handy" gets from the host: the state keys "phone" (the notifications, <see cref="PhoneInbox.View"/>) and
/// "files" (what arrived, <see cref="RemoteFilesView"/>). Both are for the PC's own interface alone. No device ever gets one
/// (RemoteFieldPolicy, the never-list), and a problem report is made from a copy without them (<see cref="Without"/>).
/// </summary>
internal static class PhoneState
{
    public const string Notices = "phone", Files = "files";

    /// <summary>Whether anything can come at all (<see cref="Way"/>): no phone or tablet is paired; "Handy &amp; Tablet" is switched
    /// off; none of the paired ones may send it; one may.</summary>
    public const string None = "none", Off = "off", Denied = "denied", Ready = "ready";
    /// <summary>Only for the notifications (<see cref="NoticesWay"/>): none of the paired ones runs the EmberDeck app for Android, and
    /// nothing else can send them. A right for it would not be found there.</summary>
    public const string NoApp = "app";

    /// <param name="on">Phones and tablets may connect (UsageMode.ServerWanted).</param>
    /// <param name="may">The device's right to send this.</param>
    public static string Way(bool on, RemoteDeviceStore devices, Func<RemoteDevice, bool> may)
    {
        ArgumentNullException.ThrowIfNull(devices);
        try { return devices.Count() == 0 ? None : !on ? Off : devices.Count(may) > 0 ? Ready : Denied; }
        // The list is held by another program for a moment: nothing is claimed to be missing.
        catch (InvalidOperationException) { return Ready; }
    }

    /// <summary>The same for the notifications.</summary>
    public static string NoticesWay(bool on, RemoteDeviceStore devices)
    {
        var way = Way(on, devices, device => device.PhoneNotices);
        return way == Denied && Way(on, devices, HasApp) == Denied ? NoApp : way;
    }

    /// <summary>It said it runs as the app (as isAppClient in src/ui/src/devices).</summary>
    private static bool HasApp(RemoteDevice device) =>
        device.LastClient is { } client && client.StartsWith("app", StringComparison.OrdinalIgnoreCase) && (client.Length == 3 || !char.IsLetterOrDigit(client[3]) && client[3] != '_');

    /// <summary>The state key "phone".</summary>
    public static JsonObject Of(PhoneInbox inbox, string way)
    {
        ArgumentNullException.ThrowIfNull(inbox);
        var view = inbox.View();
        view["way"] = way;
        return view;
    }

    /// <summary>What the card's settings say of the folder: <c>{ path, standard, state, refused }</c>. <paramref name="refused"/>: why the
    /// folder the person just picked does not work; the one before stays then. The path is for the PC's own settings alone.</summary>
    public static JsonObject Folder(RemoteUploadFolder folder, RemoteFolderState? refused = null)
    {
        ArgumentNullException.ThrowIfNull(folder);
        return new()
        {
            ["path"] = folder.Current, ["standard"] = folder.IsStandard, ["state"] = RemoteFilesView.Word(folder.Now()),
            ["refused"] = refused is { } state and not RemoteFolderState.Fine ? RemoteFilesView.Word(state) : null,
        };
    }

    /// <summary>A copy of the state without what came from a phone, for whoever writes the state down.</summary>
    public static JsonObject Without(JsonObject state)
    {
        ArgumentNullException.ThrowIfNull(state);
        var copy = new JsonObject();
        foreach (var (key, value) in state)
            if (key is not (Notices or Files)) copy[key] = value?.DeepClone();
        return copy;
    }
}
