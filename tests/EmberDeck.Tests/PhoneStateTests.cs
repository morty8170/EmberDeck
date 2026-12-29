using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The card "Vom Handy" in the host: whether anything can come at all, what the interface gets, what never leaves with
/// a report, and that the window connects all of it.</summary>
public sealed class PhoneStateTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("emberdeck-phone-state-").FullName;
    private string File_ => Path.Combine(_dir, RemoteDeviceStore.FileName);
    public void Dispose() => Directory.Delete(_dir, true);

    private static RemoteDevice Device(string id, bool files = false, bool notices = false) =>
        new(id, "Demo-Pixel", "phone", RemoteTier.Control, RemoteScopes.None, false, null, null, [.. Enumerable.Repeat((byte)7, 32)], DateTimeOffset.UtcNow, DateTimeOffset.UtcNow)
        { Files = files, PhoneNotices = notices };

    [Fact]
    public void Whether_something_can_come_at_all()
    {
        var store = new RemoteDeviceStore(File_);
        string Files(bool on = true) => PhoneState.Way(on, store, d => d.Files);
        string Notices(bool on = true) => PhoneState.Way(on, store, d => d.PhoneNotices);
        Assert.Equal(("none", "none"), (Files(), Notices(on: false)));
        store.Add(Device("dev-AAAAAAAAAAAAAAAAAAAA"));
        Assert.Equal(("denied", "denied", "off"), (Files(), Notices(), Files(on: false)));
        store.Add(Device("dev-BBBBBBBBBBBBBBBBBBBB", files: true));
        Assert.Equal(("ready", "denied", "off"), (Files(), Notices(), Files(on: false)));
        store.Update(Device("dev-AAAAAAAAAAAAAAAAAAAA", notices: true));
        Assert.Equal("ready", Notices());
        // Another program holds the list for a moment: nothing is claimed to be missing.
        RemoteDeviceStore held;
        using (new FileStream(File_, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            held = new RemoteDeviceStore(File_);
            Assert.Equal("ready", PhoneState.Way(true, held, d => d.Files));
        }
        Assert.Equal(2, held.Count());
    }

    /// <summary>A page in a browser, the one on an iPhone included, cannot send any: a right for it is nowhere to be found then.</summary>
    [Fact]
    public void Without_the_app_for_android_on_any_device_that_is_said_instead_of_a_missing_right()
    {
        var store = new RemoteDeviceStore(File_);
        string Way(bool on = true) => PhoneState.NoticesWay(on, store);
        Assert.Equal("none", Way());
        store.Add(Device("dev-AAAAAAAAAAAAAAAAAAAA", files: true));
        Assert.Equal(("app", "off"), (Way(), Way(on: false)));
        store.Add(Device("dev-BBBBBBBBBBBBBBBBBBBB") with { LastClient = "applesauce 1" });
        Assert.Equal("app", Way());
        store.Add(Device("dev-CCCCCCCCCCCCCCCCCCCC") with { LastClient = "app 1.2.0 · WebView 140" });
        Assert.Equal("denied", Way());
        store.Update(Device("dev-CCCCCCCCCCCCCCCCCCCC", notices: true));
        Assert.Equal("ready", Way());
    }

    [Fact]
    public void The_notifications_come_with_the_way_and_locked_without_a_text()
    {
        var presence = SessionPresence.Unlocked;
        using var session = new SessionLock(() => presence, watch: false);
        using var inbox = new PhoneInbox(session);
        inbox.Put("a", [new("k", "Chat", "message", "Familie", "Essen um sieben?", DateTimeOffset.UtcNow, false)]);
        var state = PhoneState.Of(inbox, PhoneState.Ready);
        Assert.Equal(["count", "items", "locked", "way"], state.Select(p => p.Key).Order());
        Assert.Contains("Essen um sieben?", state.ToJsonString(), StringComparison.Ordinal);
        presence = SessionPresence.LockedHere;
        state = PhoneState.Of(inbox, PhoneState.Ready);
        Assert.Equal(["apps", "count", "locked", "way"], state.Select(p => p.Key).Order());
        Assert.DoesNotContain("Familie", state.ToJsonString(), StringComparison.Ordinal);
        Assert.DoesNotContain("Essen", state.ToJsonString(), StringComparison.Ordinal);
    }

    /// <summary>A report reads the state for its facts; whoever wrote to the person is no fact of the PC.</summary>
    [Fact]
    public void A_report_is_made_from_a_copy_without_what_came_from_the_phone()
    {
        var state = JsonNode.Parse("""{"time":"t","phone":{"items":[{"title":"Familie"}]},"files":{"list":[{"name":"Vertrag.pdf"}]},"game":null,"update":{"status":"current"}}""")!.AsObject();
        var copy = PhoneState.Without(state);
        Assert.Equal("""{"time":"t","game":null,"update":{"status":"current"}}""", copy.ToJsonString());
        copy["update"]!["status"] = "changed";
        Assert.Equal("current", (string)state["update"]!["status"]!);
        Assert.True(state.ContainsKey("phone") && state.ContainsKey("files"));
        var report = Repository.Read("src/EmberDeck/MainWindow.Report.cs");
        Assert.Contains("var snapshot = PhoneState.Without(_publisher.Snapshot);", report, StringComparison.Ordinal);
        Assert.Single(Regex.Matches(report, @"_publisher\."));
    }

    /// <summary>The card's settings show where files go, and why a folder the person picked does not work. The one before stays.</summary>
    [Fact]
    public void The_settings_say_where_files_go_and_why_another_folder_does_not_work()
    {
        var standard = Path.Combine(_dir, "Downloads", "EmberDeck");
        Directory.CreateDirectory(Path.GetDirectoryName(standard)!);
        var own = Directory.CreateDirectory(Path.Combine(_dir, "Fotos")).FullName;
        var folder = new RemoteUploadFolder(Path.Combine(_dir, RemoteUploadFolder.FileName), () => standard, () => new([], []));
        static (string?, bool, string?, string?) Read(JsonObject state) => ((string?)state["path"], (bool)state["standard"]!, (string?)state["state"], (string?)state["refused"]);
        Assert.Equal((standard, true, "fine", null), Read(PhoneState.Folder(folder)));
        // Asking makes no folder.
        Assert.False(Directory.Exists(standard));
        Assert.Equal((own, false, "fine", null), Read(PhoneState.Folder(folder, folder.Choose(own))));
        File.WriteAllText(Path.Combine(_dir, "los.bat"), "x");
        Assert.Equal((own, false, "fine", "programs"), Read(PhoneState.Folder(folder, folder.Choose(_dir))));
        Directory.Delete(own);
        Assert.Equal((own, false, "missing", null), Read(PhoneState.Folder(folder)));
        Assert.Equal((standard, true, "fine", null), Read(PhoneState.Folder(folder, folder.Choose(null))));
    }

    /// <summary>What the panel may ask, and that no device may.</summary>
    [Fact]
    public void The_commands_are_the_panels_alone_and_open_only_the_folder_the_host_knows()
    {
        var bridge = Repository.Read("src/EmberDeck/MainWindow.Bridge.cs");
        Assert.Equal(["phone.delete", "phone.folder", "phone.read"], Regex.Matches(bridge, "\"(phone\\.[a-zA-Z.]+)\"").Select(m => m.Groups[1].Value).Order(StringComparer.Ordinal));
        Assert.DoesNotContain(RemoteCommandTable.Names, name => name.StartsWith("phone.", StringComparison.Ordinal));
        var phone = Repository.Read("src/EmberDeck/MainWindow.Phone.cs");
        Assert.Contains("if (await Task.Run(() => _remoteFolder.Open(out _)) is { } folder) LauncherService.ShowFolder(folder.Path);", phone, StringComparison.Ordinal);
        Assert.Single(Regex.Matches(phone, "ShowFolder"));
        Assert.DoesNotContain("Process.Start", phone, StringComparison.Ordinal);
        Assert.Contains("_filePictures.Attach(core);", Repository.Read("src/EmberDeck/MainWindow.WebView.cs"), StringComparison.Ordinal);
    }

    /// <summary>The window cannot be built in a test; each of these lines was a need of the parts it connects.</summary>
    [Fact]
    public void The_window_connects_the_inbox_the_desk_and_the_files()
    {
        var phone = Repository.Read("src/EmberDeck/MainWindow.Phone.cs").Replace("\r\n", "\n");
        // One inbox and one desk for the whole program; the desk asks the device's own switch, and the one for all, each time.
        Assert.Contains("_phoneInbox = new(_sessionLock);", phone, StringComparison.Ordinal);
        Assert.Contains("_phoneNotices = new(_remoteDevices, _phoneInbox, device => device.PhoneNotices && PhonesOn);", phone, StringComparison.Ordinal);
        // A right or a device that goes takes its notifications and its unfinished files with it, whoever took it away.
        Assert.Contains("_remoteDevices.RightsChanged += _phoneNotices.Sync;", phone, StringComparison.Ordinal);
        Assert.Contains("_phoneInbox.Changed += PushPhone;", phone, StringComparison.Ordinal);
        // The card's lease on the files: on and off, and off again when it ran out by itself.
        Assert.Matches(@"_filesView\.Changed \+= PushFiles;", phone);
        var poll = Repository.Read("src/EmberDeck/MainWindow.Poll.cs");
        Assert.Contains("if (topic == \"files\") _filesView.Want(_demand.Active(\"files\"));", poll, StringComparison.Ordinal);
        Assert.Contains("CollectPhone(Part, carried);", poll, StringComparison.Ordinal);
        Assert.Contains("if (!_demand.Active(\"files\")) _filesView.Want(false);", phone, StringComparison.Ordinal);

        var remote = Repository.Read("src/EmberDeck/MainWindow.Remote.cs").Replace("\r\n", "\n");
        Assert.Contains("Notices = _phoneNotices,", remote, StringComparison.Ordinal);
        Assert.Matches(@"InitRemoteFiles\(\);\n\s*InitPhone\(\);\n\s*_remoteServer = CreateRemoteServer\(\);", remote);
        // A phone was paired, "Handy & Tablet" switched off: the empty card says something else then, and what a phone sent
        // before it was switched off goes.
        Assert.Matches(@"private void RemoteChanged\(\)\n    \{\n        if \(_closed\) return;\n        PhonesChanged\(\);", remote);
        Assert.Matches(@"private void PhonesChanged\(\)[\s\S]*_phoneNotices\.Sync\(\);[\s\S]*PushPhone\(\);\n\s*PushFiles\(\);", phone);
        // The inbox listens to the lock, so it goes first.
        Assert.Matches(@"_phoneInbox\.Dispose\(\);[\s\S]*_sessionLock\.Dispose\(\);", remote[remote.IndexOf("private void EndRemote()", StringComparison.Ordinal)..]);
        // The iPhone's way is not connected: no scan, no Bluetooth, nothing to see (R21).
        foreach (var file in Directory.EnumerateFiles(Path.Combine(Repository.Root, "src", "EmberDeck"), "MainWindow.*.cs")) Assert.DoesNotContain("Ancs", File.ReadAllText(file), StringComparison.Ordinal);
    }
}
