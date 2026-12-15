namespace EmberDeck.Services.Remote;

// The EmberDeck app on Android phones over the USB cable (Android app plan, lane L2): "remote.app.install", "open",
// "remove" and "autoUpdate" (commands.ts), the app's state per cable device (UsbDevice.App, AndroidAppState) and pairing
// through the app (via "app", RemotePairVia.App). Empty until lane L2 fills it; the host registers none of these commands
// before then.
public sealed partial class RemoteController
{
}
