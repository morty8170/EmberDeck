using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Battery queries to receivers against fake HID devices (no real device is opened): nothing is sent without an
/// exact match or while switched off, Windows' own values come first, queries are rare, a failing device stands alone.</summary>
public sealed class BatteryReceiverTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.BatteryReceiverTests." + Guid.NewGuid().ToString("N"));
    public BatteryReceiverTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } }

    private const string BoxA = "11111111-2222-3333-4444-555555555555", BoxB = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    private static readonly HidCollection Keyboard = new("kb-1", 0x3554, 0xFA09, 0xFF02, 2, 20, 20, Container: BoxA);
    private static readonly HidCollection Pad = new("pad-1", 0x37D7, 0x2401, 0xFFA0, 1, 33, 33, Container: BoxB);
    private static readonly HidCollection Mouse = new("mouse-1", 0x046D, 0xC547, 0xFF00, 2, 20, 20, Name: "Receiver", Container: BoxA);

    private sealed class FakeHid(params HidCollection[] collections) : IHidAccess
    {
        public List<HidCollection> Collections = [.. collections];
        public readonly List<string> Opened = [];
        public readonly List<(string Path, byte[] Report)> Written = [];
        /// <summary>The answer to a report; null = silence.</summary>
        public Func<HidCollection, byte[], byte[]?> Answer = (_, _) => null;
        public Func<HidCollection, Exception?> OpenError = _ => null;
        public Action? OnWrite;
        public IReadOnlyList<HidCollection> List(params ushort[] vendors) => [.. Collections.Where(c => vendors.Contains(c.Vendor))];
        public IHidChannel? Open(HidCollection collection)
        {
            Opened.Add(collection.Path);
            return OpenError(collection) is { } error ? throw error : new Channel(this, collection);
        }
        private sealed class Channel(FakeHid owner, HidCollection collection) : IHidChannel
        {
            private byte[]? _answer;
            public Task WriteAsync(byte[] report, CancellationToken token) { owner.Written.Add((collection.Path, report)); owner.OnWrite?.Invoke(); _answer = owner.Answer(collection, report); return Task.CompletedTask; }
            public Task<int> ReadAsync(byte[] buffer, CancellationToken token)
            {
                // Silence ends the way a time limit does, without waiting for it.
                if (_answer == null) throw new OperationCanceledException();
                var answer = _answer; _answer = null;
                answer.CopyTo(buffer, 0);
                return Task.FromResult(answer.Length);
            }
            public void Dispose() { }
        }
    }

    private static byte[] KeyboardAnswer(byte level)
    {
        var frame = new byte[20];
        frame[0] = 0x13; frame[1] = 0x4A; frame[5] = level; frame[6] = 1;
        frame[19] = (byte)(0x13 + 0x4A + level + 1);
        return frame;
    }
    private static byte[] PadAnswer(byte step)
    {
        var frame = new byte[33];
        frame[1] = 0x5A; frame[2] = 0xA5; frame[3] = 1; frame[6] = 130; frame[12] = step;
        return frame;
    }
    private static byte[]? AnswerAll(HidCollection collection, byte[] request) => collection.Vendor switch
    {
        0x3554 => KeyboardAnswer(70),
        0x37D7 => PadAnswer(3),
        _ => null,
    };
    private static BatteryQuery Query(bool shown = true, params BatteryDevice[] known) => new(shown, known);

    [Fact]
    public async Task NothingIsOpenedOrSentWithoutAnExactMatch()
    {
        var hid = new FakeHid(
            Keyboard with { Product = 0xFB40 }, // an id other makers' mice use as well
            Keyboard with { Vendor = 0x41E4 }, // the other vendor's product
            Keyboard with { UsagePage = 0xFF01 }, Keyboard with { Usage = 1 }, Keyboard with { UsagePage = 1, Usage = 6 },
            Keyboard with { Input = 32 }, Keyboard with { Output = 32 },
            Pad with { Product = 0x25FF }, Pad with { UsagePage = 0xFFEE }, Pad with { Usage = 0 }, Pad with { Input = 64 }, Pad with { Output = 32 },
            Mouse with { UsagePage = 1 }, Mouse with { Usage = 1 }, Mouse with { Output = 7 })
        { Answer = AnswerAll };
        foreach (var provider in new ICommandBatteryProvider[] { new ReceiverBatteryProvider(false, hid), new ReceiverBatteryProvider(true, hid), new LogitechHidppProvider(hid) })
            Assert.Empty(await provider.ReadAsync(Query(), [], CancellationToken.None));
        Assert.Empty(hid.Opened);
        Assert.Empty(hid.Written);
    }

    [Fact]
    public async Task OnlyTheDocumentedBatteryQueriesAreSent()
    {
        var hid = new FakeHid(Keyboard, Pad) { Answer = AnswerAll };
        Assert.Equal(70, Assert.Single(await new ReceiverBatteryProvider(false, hid).ReadAsync(Query(), [], CancellationToken.None)).Level);
        Assert.True(Assert.Single(await new ReceiverBatteryProvider(true, hid).ReadAsync(Query(), [], CancellationToken.None)) is { Level: 60, Approximate: true, Connection: "wireless" });
        Assert.Equal([("kb-1", Convert.ToHexString(ReceiverBatteryProvider.KeyboardRequest())), ("pad-1", Convert.ToHexString(ReceiverBatteryProvider.ControllerRequest(0x2401)))],
            hid.Written.Select(w => (w.Path, Convert.ToHexString(w.Report))));

        // Logitech: only questions to the root, battery and name features, each with EmberDeck's software id.
        var logitech = new FakeHid(Mouse) { Answer = Hidpp20 };
        var mouse = Assert.Single(await new LogitechHidppProvider(logitech).ReadAsync(Query(), [], CancellationToken.None));
        Assert.Equal(("Receiver", 55, "receiver"), (mouse.Name, mouse.Level, mouse.Connection));
        Assert.All(logitech.Written, w => Assert.True(w.Report[0] == 0x11 && (w.Report[3] & 0x0F) == 0x0B && w.Report[2] is 0 or 4 && w.Report[3] >> 4 is 0 or 1));
    }

    /// <summary>A mouse in slot 1 of a receiver: battery feature 0x1004 at index 4, no name feature, 55 %.</summary>
    private static byte[]? Hidpp20(HidCollection collection, byte[] request)
    {
        if (request[1] != 1) return null;
        var answer = new byte[20];
        request.AsSpan(0, 4).CopyTo(answer);
        if (request[2] == 0) answer[4] = (byte)(request[4] == 0x10 && request[5] == 0x04 ? 4 : 0);
        else if (request[3] >> 4 == 0) answer[5] = 2; // capabilities: a real percentage
        else answer[4] = 55;
        return answer;
    }

    [Fact]
    public async Task SwitchedOffNoCommandIsSentAndWindowsValuesStay()
    {
        var hid = new FakeHid(Keyboard, Pad, Mouse) { Answer = AnswerAll };
        var razer = new FakeRazer(new RazerHidDevice("razer", 0x00A6));
        var windows = new BatteryDevice("bt:x", "Headset", "headset", "bluetooth", 40, null, true, "Bluetooth");
        using var service = new PeripheralBatteryService([new Passive(windows), new ReceiverBatteryProvider(false, hid), new ReceiverBatteryProvider(true, hid), new LogitechHidppProvider(hid),
            new RazerBatteryProvider(razer, TimeSpan.FromSeconds(5), () => DateTimeOffset.UtcNow)]);
        // As the host applies the saved profile.
        service.ApplyProfile(JsonNode.Parse("""{"settings":{"batteryReceivers":false}}"""));
        Assert.False(service.AskReceivers);
        await service.RefreshAsync();
        Assert.Equal(windows, Assert.Single(service.Devices));
        Assert.Empty(hid.Opened);
        Assert.Empty(hid.Written);
        Assert.Equal(0, razer.Sent);
        Assert.False(service.Due(TimeSpan.FromMinutes(1)));
        service.ApplyProfile(JsonNode.Parse("""{"settings":{}}"""));
        Assert.True(service.AskReceivers);
        Assert.True(service.Due(TimeSpan.FromMinutes(1))); // the switch works at once
        await service.RefreshAsync();
        Assert.NotEmpty(hid.Written);
        Assert.True(razer.Sent > 0);
        Assert.Equal(3, service.Devices.Count);
        var sent = hid.Written.Count + razer.Sent;
        service.AskReceivers = false;
        await service.RefreshAsync();
        Assert.Single(service.Devices);
        Assert.Equal(sent, hid.Written.Count + razer.Sent);
        foreach (var odd in new[] { "null", "{}", """{"settings":{"batteryReceivers":"x"}}""" }) { service.ApplyProfile(JsonNode.Parse(odd)); Assert.True(service.AskReceivers); }
    }

    [Fact]
    public void TheHostAppliesTheSwitchAtTheStartAndWithEverySave()
    {
        Assert.Contains("ApplyBatterySettings();", Repository.Read("src/EmberDeck/MainWindow.xaml.cs"));
        Assert.Contains("ApplyBatterySettings();", Repository.Read("src/EmberDeck/MainWindow.Commands.cs").Split('\n').Single(l => l.Contains("object? SaveProfile(")));
        Assert.Contains("ApplyBatterySettings() => _batteries.ApplyProfile(_profile);", Repository.Read("src/EmberDeck/MainWindow.Integrations.cs"));
    }

    private sealed class FakeRazer(params RazerHidDevice[] devices) : IRazerHid
    {
        public int Sent;
        public Action? OnSent;
        public IReadOnlyList<RazerHidDevice> Devices() => devices;
        public byte[]? Exchange(string path, byte[] request) { Interlocked.Increment(ref Sent); OnSent?.Invoke(); return null; }
    }

    [Fact]
    public async Task SwitchingOffEndsARunningRoundBeforeTheNextCommand()
    {
        var hid = new FakeHid(Mouse) { Answer = Hidpp20 };
        var razer = new FakeRazer(new RazerHidDevice("razer", 0x00A6), new RazerHidDevice("razer-2", 0x00B7));
        var windows = new BatteryDevice("bt:x", "Headset", "headset", "bluetooth", 40, null, true, "Bluetooth");
        foreach (ICommandBatteryProvider provider in new ICommandBatteryProvider[] { new LogitechHidppProvider(hid), new RazerBatteryProvider(razer, TimeSpan.FromSeconds(5), () => DateTimeOffset.UtcNow) })
        {
            using var service = new PeripheralBatteryService([new Passive(windows), provider]);
            hid.OnWrite = razer.OnSent = () => service.AskReceivers = false; // while the first command is on its way
            var state = JsonOptions.Node(await service.RefreshAsync());
            Assert.Equal(windows, Assert.Single(service.Devices));
            Assert.Null(state["error"]);
            Assert.Empty(state["failedProviders"]!.AsArray()); // ended on purpose, no fault
            Assert.True(service.Due(TimeSpan.FromMinutes(1)));
        }
        Assert.Single(hid.Written);
        Assert.Equal(1, razer.Sent);
    }

    private sealed class Passive(params BatteryDevice[] devices) : IBatteryProvider
    {
        public string Name => "passive";
        public Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token) => Task.FromResult<IReadOnlyList<BatteryDevice>>(devices);
    }

    [Fact]
    public async Task ADeviceWindowsHasAValueForIsNotAsked()
    {
        var hid = new FakeHid(Keyboard, Pad) { Answer = AnswerAll };
        var windows = new BatteryDevice("container:" + BoxA, "Keyboard", "keyboard", "usb", 80, null, true, "Windows");
        var pad = new BatteryDevice("pad:1", "Flydigi Vader 5 Pro", "controller", "usb", 70, false, true, "Windows.Gaming.Input", true);
        Task Read(ICommandBatteryProvider provider, params BatteryDevice[] known) => provider.ReadAsync(Query(true, known), [], CancellationToken.None);
        await Read(new ReceiverBatteryProvider(false, hid), windows);
        await Read(new ReceiverBatteryProvider(true, hid), pad);
        Assert.Empty(hid.Written);
        // A saved value of a device that is not connected, another device's value and the generic "full" pad say nothing.
        await Read(new ReceiverBatteryProvider(false, hid), windows with { Connected = false }, windows with { Id = "container:" + BoxB }, windows with { Level = null });
        await Read(new ReceiverBatteryProvider(true, hid), pad with { Level = 100 });
        Assert.Equal(["kb-1", "pad-1"], hid.Written.Select(w => w.Path));
        // A Logitech device connected directly is covered; behind a receiver the value could belong to another device.
        hid.Written.Clear();
        hid.Collections = [Mouse with { Product = 0xB034 }];
        await Read(new LogitechHidppProvider(hid), windows);
        Assert.Empty(hid.Written);
        hid.Collections = [Mouse];
        await Read(new LogitechHidppProvider(hid), windows);
        Assert.NotEmpty(hid.Written);
    }

    [Theory]
    [InlineData("hidpp:b034:255", true)]
    [InlineData("hidpp:b034:255", false)]
    [InlineData("razer:00a6", true)]
    [InlineData("razer:00a6", false)]
    public async Task ADeviceKeepsItsIdWhicheverSourceAnswers(string id, bool ask)
    {
        // The value Windows has, the same device asked by EmberDeck, and Windows again: one entry, one id, one warning.
        var direct = Mouse with { Product = 0xB034, Name = "Maker Mouse" };
        var hid = new FakeHid(direct) { Answer = (c, r) => { if (r[1] != 0xFF) return null; var slot = (byte[])r.Clone(); slot[1] = 1; var a = Hidpp20(c, slot); if (a != null) a[1] = 0xFF; return a; } };
        var razer = new FakeRazer(new RazerHidDevice("razer", 0x00A6, BoxA)); // silent when asked
        var windows = new BatteryDevice("container:" + BoxA, "Windows Mouse", "mouse", "usb", 12, null, true, "Windows");
        var passive = new Switchable { Devices = [windows] };
        ICommandBatteryProvider maker = id.StartsWith("hidpp", StringComparison.Ordinal) ? new LogitechHidppProvider(hid) : new RazerBatteryProvider(razer, TimeSpan.FromSeconds(5), () => DateTimeOffset.UtcNow);
        using var service = new PeripheralBatteryService([passive, maker]) { AskReceivers = ask };
        var notifications = new NotificationCenter(_directory);
        var profile = JsonNode.Parse("""{"layouts":{"start":[{"widgets":[{"kind":"batteries","config":{"batteryNotify":true,"batteryWarn":60}}]}]}}""");
        for (var round = 0; round < 4; round++)
        {
            passive.Devices = round % 2 == 0 ? [windows] : [];
            await service.RefreshAsync();
            service.CheckWarnings(profile, notifications);
            if (round % 2 == 0) Assert.Equal((id, 12), (Assert.Single(service.Devices).Id, service.Devices[0].Level));
            else Assert.All(service.Devices, d => Assert.Equal(id, d.Id));
            if (round == 0) Assert.Equal(0, hid.Written.Count + razer.Sent); // Windows knew it: nothing sent
        }
        Assert.Single(notifications.Read());
        if (!ask) Assert.Equal(0, hid.Written.Count + razer.Sent);
        else Assert.True(hid.Written.Count + razer.Sent > 0);
    }
    private sealed class Switchable : IBatteryProvider
    {
        public BatteryDevice[] Devices = [];
        public string Name => "passive";
        public Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token) => Task.FromResult<IReadOnlyList<BatteryDevice>>(Devices);
    }

    [Fact]
    public async Task ABluetoothDeviceKeepsTheIdItAlwaysHad()
    {
        // Windows' battery node of a Bluetooth device has always had the first id; only newer container values take the maker's.
        var hid = new FakeHid(Mouse with { Product = 0xB034 });
        var node = BluetoothBatteryProvider.ContainerBattery("{" + BoxA + "}", "Mouse", new Dictionary<string, object> { ["System.Devices.Connected"] = true }, new(50, "Mouse", true, null))!;
        using var service = new PeripheralBatteryService([new Passive(node), new LogitechHidppProvider(hid)]);
        await service.RefreshAsync();
        Assert.Equal("bt:" + BoxA, Assert.Single(service.Devices).Id);
        Assert.Empty(hid.Written);
        Assert.DoesNotContain("eplaces", JsonOptions.Node(node).ToJsonString());
        Assert.DoesNotContain("eepsId", JsonOptions.Node(node).ToJsonString());
    }

    // ---- 1: awake again
    [Fact]
    public async Task WakingUpEndsAPauseButNeverAsksMoreThanOnceAMinute()
    {
        var now = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var hid = new FakeHid(Pad);
        var provider = new ReceiverBatteryProvider(true, hid, () => now);
        async Task<int> After(double minutes, bool woken = false, bool shown = true)
        {
            now = now.AddMinutes(minutes);
            var before = hid.Written.Count;
            await provider.ReadAsync(Query(shown) with { Woken = woken }, [], CancellationToken.None);
            return hid.Written.Count - before;
        }
        for (var i = 0; i < 3; i++) Assert.Equal(1, await After(1));
        Assert.Equal(0, await After(1)); // paused
        Assert.Equal(1, await After(1, woken: true));
        Assert.Equal(0, await After(0.3, woken: true)); // however often somebody comes back
        Assert.Equal(0, await After(0.3, woken: true));
        Assert.Equal(1, await After(0.4));
        // For warnings only: one extra round, then the slow pace again.
        Assert.Equal(1, await After(1, woken: true, shown: false));
        Assert.Equal(0, await After(5, shown: false));
        // One that answers is not asked sooner by it.
        hid.Answer = AnswerAll;
        Assert.Equal(1, await After(30));
        Assert.Equal(0, await After(2, woken: true));
    }

    [Fact]
    public async Task TheFirstInputAfterAnIdleTimeAndOpeningACardWakeTheReceivers()
    {
        var seen = new List<bool>();
        using var service = new PeripheralBatteryService([new Watching(q => seen.Add(q.Woken))]);
        async Task<bool> Round() { await service.RefreshAsync(); return seen[^1]; }
        service.Input(100); service.Input(3);
        Assert.False(await Round()); // a short pause
        service.Input(118); service.Input(130); service.Input(140);
        Assert.False(await Round()); // still away
        service.Input(2);
        Assert.True(await Round());
        Assert.False(await Round()); // once
        service.Wake();
        Assert.True(await Round());
        // The host: a card opens, the PC wakes up, every update hands on the time since the last input.
        var poll = Repository.Read("src/EmberDeck/MainWindow.Poll.cs");
        Assert.Contains("if (first && topic == \"batteries\") _batteries.Wake();", poll);
        Assert.Contains("_batteries.Input(idleSeconds);", poll);
        var window = Repository.Read("src/EmberDeck/MainWindow.Window.cs");
        Assert.Contains("_batteries.Wake();", window[window.IndexOf("async Task ResumeAsync()", StringComparison.Ordinal)..window.IndexOf("_cursorGuard.Reinstall();\n        try", StringComparison.Ordinal)].ReplaceLineEndings("\n"));
        Assert.True(JsonOptions.Node(ActivityService.Read())["idleSeconds"]!.AsValue().TryGetValue<long>(out _));
    }
    private sealed class Watching(Action<BatteryQuery> saw) : ICommandBatteryProvider
    {
        public string Name => "watching";
        public Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token) => throw new NotSupportedException();
        public Task<IReadOnlyList<BatteryDevice>> ReadAsync(BatteryQuery query, List<UnsupportedDevice> unsupported, CancellationToken token) { saw(query); return Task.FromResult<IReadOnlyList<BatteryDevice>>([]); }
    }

    [Fact]
    public async Task ASleepingKeyboardBehindTheSameReceiverIsAskedAgainSoonerWithoutTheMouse()
    {
        var now = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var awake = true;
        var hid = new FakeHid(Mouse) { Answer = (c, r) => r[1] == 2 && awake ? Slot2(c, r) : Hidpp20(c, r) };
        static byte[]? Slot2(HidCollection c, byte[] r) { var one = (byte[])r.Clone(); one[1] = 1; var a = Hidpp20(c, one); if (a != null) a[1] = 2; return a; }
        var provider = new LogitechHidppProvider(hid, () => now);
        async Task<(string Connected, byte[] Slots)> After(double minutes, bool woken = false)
        {
            now = now.AddMinutes(minutes);
            hid.Written.Clear();
            var devices = await provider.ReadAsync(Query() with { Woken = woken }, [], CancellationToken.None);
            return (string.Join(" ", devices.Select(d => d.Connected ? "on" : "off")), [.. hid.Written.Select(w => w.Report[1]).Distinct()]);
        }
        Assert.Equal("on on", (await After(0)).Connected);
        awake = false;
        Assert.Equal("on off", (await After(5)).Connected); // the regular round
        var retry = await After(1);
        Assert.Equal("on off", retry.Connected);
        Assert.Equal([(byte)2], retry.Slots); // only the keyboard, not the mouse and not the empty slots
        awake = true;
        retry = await After(1);
        Assert.Equal("on on", retry.Connected);
        Assert.Equal([(byte)2], retry.Slots);
        Assert.Empty((await After(1)).Slots);
        // Asleep for good: a pause for it as well, ended by somebody coming back.
        awake = false;
        await After(3);
        await After(1); await After(1);
        Assert.Empty((await After(1)).Slots);
        awake = true;
        retry = await After(1, woken: true);
        Assert.Equal(("on on", (byte)2), (retry.Connected, Assert.Single(retry.Slots)));
    }

    [Fact]
    public async Task ReceiversAreAskedSeldomPauseAfterFailuresAndStartOverWhenPluggedIn()
    {
        var now = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var hid = new FakeHid(Pad) { Answer = AnswerAll };
        var provider = new ReceiverBatteryProvider(true, hid, () => now);
        async Task<(int Sent, BatteryDevice? Device)> After(double minutes, bool shown = true)
        {
            now = now.AddMinutes(minutes);
            var before = hid.Written.Count;
            var device = (await provider.ReadAsync(Query(shown), [], CancellationToken.None)).SingleOrDefault();
            return (hid.Written.Count - before, device);
        }
        Assert.Equal(1, (await After(0)).Sent); // first seen: at once
        for (var i = 0; i < 4; i++) Assert.True(await After(1) is { Sent: 0, Device: { Level: 60, Connected: true } }); // the last value stays
        Assert.Equal(1, (await After(1)).Sent); // every five minutes on screen
        Assert.Equal(0, (await After(20, shown: false)).Sent);
        Assert.Equal(1, (await After(10, shown: false)).Sent); // every thirty for warnings

        hid.Answer = (_, _) => null;
        Assert.True(await After(5) is { Sent: 1, Device: { Level: 60, Connected: false, Charging: null } });
        Assert.Equal(1, (await After(1)).Sent);
        Assert.Equal(1, (await After(1)).Sent); // three times silent: a pause
        for (var i = 0; i < 14; i++) Assert.Equal(0, (await After(1)).Sent);
        Assert.Equal(1, (await After(1)).Sent);
        Assert.Equal(0, (await After(1)).Sent); // still silent: paused again after one query

        hid.Collections = [];
        Assert.Null((await After(1)).Device);
        hid.Collections = [Pad];
        hid.Answer = AnswerAll;
        Assert.True(await After(1) is { Sent: 1, Device.Connected: true });
    }

    [Fact]
    public async Task ADozingKeyboardGetsASecondQueryAndNeverMore()
    {
        var hid = new FakeHid(Keyboard);
        var unsupported = new List<UnsupportedDevice>();
        Assert.Empty(await new ReceiverBatteryProvider(false, hid).ReadAsync(Query(), unsupported, CancellationToken.None));
        Assert.Equal(2, hid.Written.Count);
        Assert.Equal("2.4 GHz", Assert.Single(unsupported).Name);
    }

    [Fact]
    public async Task OneReceiverWithTwoCollectionsIsOneEntryAndTwoReceiversAreTwo()
    {
        var second = Keyboard with { Path = "kb-2", UsagePage = 0xFF04 };
        var now = DateTimeOffset.UtcNow;
        var hid = new FakeHid(Keyboard, second) { Answer = (c, _) => c.Path == "kb-2" ? KeyboardAnswer(70) : null };
        var provider = new ReceiverBatteryProvider(false, hid, () => now);
        Assert.Single(await provider.ReadAsync(Query(), [], CancellationToken.None));
        Assert.Equal(["kb-1", "kb-2"], hid.Written.Select(w => w.Path));
        now = now.AddMinutes(5);
        Assert.Single(await provider.ReadAsync(Query(), [], CancellationToken.None));
        Assert.Equal(["kb-1", "kb-2", "kb-2"], hid.Written.Select(w => w.Path)); // only the one that answers

        var two = new FakeHid(Keyboard, Keyboard with { Path = "kb-3", Container = BoxB }) { Answer = AnswerAll };
        Assert.Equal(2, (await new ReceiverBatteryProvider(false, two).ReadAsync(Query(), [], CancellationToken.None)).Count);
    }

    [Fact]
    public async Task AFailingReceiverDoesNotHoldUpTheOthers()
    {
        foreach (var error in new Exception[] { new UnauthorizedAccessException(), new IOException(), new InvalidOperationException(), new ObjectDisposedException("x") })
        {
            var hid = new FakeHid(Keyboard, Keyboard with { Path = "kb-3", Container = BoxB })
            { Answer = (_, r) => KeyboardAnswer(30), OpenError = c => c.Path == "kb-1" ? error : null };
            var unsupported = new List<UnsupportedDevice>();
            Assert.Equal(30, Assert.Single(await new ReceiverBatteryProvider(false, hid).ReadAsync(Query(), unsupported, CancellationToken.None)).Level);
            Assert.Single(unsupported);
            var mice = new FakeHid(Mouse, Mouse with { Path = "mouse-2" }) { Answer = Hidpp20, OpenError = c => c.Path == "mouse-1" ? error : null };
            Assert.Equal(55, Assert.Single(await new LogitechHidppProvider(mice).ReadAsync(Query(), [], CancellationToken.None)).Level);
        }
    }

    [Fact]
    public async Task ThePhysicalDeviceBehindACollectionIsTheOneWindowsNames()
    {
        // The same id Windows' own device query names, so a value listed there is recognised as this device's.
        foreach (var path in HidDevices.Paths())
        {
            var windows = await Windows.Devices.Enumeration.DeviceInformation.CreateFromIdAsync(path, ["System.Devices.ContainerId"]);
            var expected = windows.Properties.GetValueOrDefault("System.Devices.ContainerId") is Guid id && id != Guid.Empty && id != HidDevices.PcContainer ? id.ToString("D") : null;
            Assert.Equal(expected, HidDevices.Container(path));
        }
        // And the id the Windows source gives its entry is the one a query is compared with.
        var box = Guid.NewGuid();
        var properties = new Dictionary<string, object> { ["System.Devices.Connected"] = true, ["System.Devices.BatteryLife"] = (byte)70, ["System.Devices.DiscoveryMethod"] = new[] { "USB" } };
        var entry = BluetoothBatteryProvider.ContainerBattery(box.ToString("B"), "Mouse", properties, null)!;
        Assert.Same(entry, Query(true, entry).Windows(box.ToString("D")));
        Assert.Null(Query(true, entry).Windows(Guid.NewGuid().ToString("D")));
        Assert.Null(HidDevices.Container(@"\\?\hid#vid_0000&pid_0000#none"));
    }

    [Fact]
    public void AControllerInDisguiseIsOneEntryWithItsReceiversReading()
    {
        var alias = new BatteryDevice("pad:1", "Xbox 360 Controller", "controller", "usb", 100, false, true, "Windows.Gaming.Input") { Disguised = true };
        var native = new BatteryDevice("flydigi:1", "Flydigi Vader 5 Pro", "controller", "wireless", 40, false, true, "Flydigi", true);
        var merged = Assert.Single(PeripheralBatteryService.Merge([alias, native]));
        Assert.Equal(("pad:1", "Flydigi Vader 5 Pro", 40), (merged.Id, merged.Name, merged.Level));
        // A real pad of its own stays.
        Assert.Equal(2, PeripheralBatteryService.Merge([alias with { Disguised = false }, native]).Count);
        Assert.DoesNotContain("isguised", JsonOptions.Node(alias).ToJsonString());
    }

    /// <summary>"Meldung bei niedrigem Akku" and the warning level of a drive count for a card on a phone or tablet as well: the PC warns, wherever
    /// the card stands.</summary>
    [Fact]
    public async Task ACardThatStandsOnlyOnADeviceWarnsAsOneOnThePc()
    {
        using var service = new PeripheralBatteryService([new Passive(new BatteryDevice("bt:1", "Headset", "headset", "bluetooth", 15, false, true, "Bluetooth"))]);
        await service.RefreshAsync();
        static JsonNode Profile(string mode, string kind, string config) => JsonNode.Parse($$$"""
            {"layouts":{"standard":[{"widgets":[{"kind":"clock","config":{}}]}]},"deviceLayouts":[{"id":"a","mode":"{{{mode}}}","pages":[{"widgets":[{"kind":"{{{kind}}}","config": {{{config}}} }]}]}]}
            """)!;
        var (own, notifications) = (Profile("custom", "batteries", """{"batteryNotify":true}"""), new NotificationCenter(_directory));
        Assert.True(service.NotifyWanted(own));
        service.CheckWarnings(own, notifications);
        Assert.Single(notifications.Read());
        Assert.Equal(80d, Assert.Single(StorageService.Widgets(Profile("custom", "storage", """{"storageWarn":80}"""), "storage"))["config"]!["storageWarn"]!.GetValue<double>());
        // Pages left over in a layout that shows the PC's are not in use, and an odd profile has no cards.
        Assert.False(service.NotifyWanted(Profile("auto", "batteries", """{"batteryNotify":true}""")));
        Assert.Empty(StorageService.Widgets(JsonNode.Parse("""{"deviceLayouts":[null,3,{"mode":"custom"},{"mode":"custom","pages":[null]}]}"""), "batteries"));
    }

    [Fact]
    public async Task AWarningSaysWhenTheValueIsOnlyApproximate()
    {
        var exact = new BatteryDevice("bt:1", "Headset", "headset", "bluetooth", 15, false, true, "Bluetooth");
        using var service = new PeripheralBatteryService([new Passive(exact, exact with { Id = "pad:1", Name = "Pad", Type = "controller", Level = 20, Approximate = true })]);
        await service.RefreshAsync();
        var notifications = new NotificationCenter(_directory);
        service.CheckWarnings(JsonNode.Parse("""{"layouts":{"start":[{"widgets":[{"kind":"batteries","config":{"batteryNotify":true}}]}]}}"""), notifications);
        var texts = JsonOptions.Node(notifications.Read()).AsArray().Select(n => n!["message"]!.GetValue<string>()).Order();
        Assert.Equal(["Noch 15 %. Bald aufladen.", "Noch ca. 20 %. Bald aufladen."], texts);
    }
}
