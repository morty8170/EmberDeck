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

    /// <param name="on">Phones and tablets may connect (UsageMode.ServerWanted).</param>
    /// <param name="may">The device's right to send this.</param>
    public static string Way(bool on, RemoteDeviceStore devices, Func<RemoteDevice, bool> may)
    {
        ArgumentNullException.ThrowIfNull(devices);
        try { return devices.Count() == 0 ? None : !on ? Off : devices.Count(may) > 0 ? Ready : Denied; }
        // The list is held by another program for a moment: nothing is claimed to be missing.
        catch (InvalidOperationException) { return Ready; }
    }

    /// <summary>The state key "phone".</summary>
    public static JsonObject Of(PhoneInbox inbox, string way)
    {
        ArgumentNullException.ThrowIfNull(inbox);
        var view = inbox.View();
        view["way"] = way;
        return view;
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
