using EmberDeck.Services.Remote;

namespace EmberDeck;

// Tasks, ticks, notes and Discord favourites from phones and tablets: the host's commands "lists.add", "lists.tick",
// "notes.add" and the action "favorite" of "discord.action" (only a device's command table calls them, with an entry it
// built itself: RemoteCommands.Entries.cs, .Discord.cs). The interface writes the entry into its profile and saves it;
// SaveProfile tells the ones that wait.
public partial class MainWindow
{
    private DeviceEntries? _deviceEntries;

    private async Task<object> WriteDeviceEntryAsync(JsonNode args) =>
        await (_deviceEntries ??= new DeviceEntries(entry => Emit("device.entry", entry), () => _profile)).WriteAsync(args);
}
