using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Parsers and safety rules of the newer widgets and integrations (no network, no devices needed).</summary>
public sealed class FeedTests
{
    private static FeedParsed Parse(string xml) => FeedService.Parse(Encoding.UTF8.GetBytes(xml), new Uri("https://example.com/feed"));

    [Fact]
    public void Rss2ItemsBecomePlainTextWithSafeLinks()
    {
        var feed = Parse("""
            <?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Demo &amp; News</title>
            <item><title>Erste &lt;b&gt;Meldung&lt;/b&gt;</title><link>/artikel/1</link><guid>a1</guid><pubDate>Tue, 09 Dec 2026 10:00:00 GMT</pubDate>
              <description><![CDATA[<p>Text mit <script>alert(1)</script><b>HTML</b> &amp; Bild <img src="https://img.example.com/a.jpg"></p>]]></description></item>
            <item><title>Böse</title><link>javascript:alert(1)</link><description>x</description><media:thumbnail url="https://img.example.com/t.jpg"/></item>
            </channel></rss>
            """);
        Assert.Equal("Demo & News", feed.Title);
        Assert.Equal(2, feed.Items.Count);
        var first = feed.Items[0];
        Assert.Equal("Erste Meldung", first.Title);
        Assert.Equal("https://example.com/artikel/1", first.Link);
        Assert.Equal("Text mit HTML & Bild", first.Summary);
        Assert.Equal("https://img.example.com/a.jpg", first.ImageUrl);
        Assert.Equal(new DateTimeOffset(2026, 12, 9, 10, 0, 0, TimeSpan.Zero).ToUnixTimeMilliseconds(), first.Published);
        Assert.Null(feed.Items[1].Link);
        Assert.Equal("https://img.example.com/t.jpg", feed.Items[1].ImageUrl);
    }

    [Fact]
    public void AtomAndRdfAreRead()
    {
        var atom = Parse("""<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title><entry><id>x</id><title>Eintrag</title><link rel="alternate" href="https://example.com/e"/><updated>2026-12-01T08:00:00Z</updated><summary>Kurz</summary></entry></feed>""");
        Assert.Equal("Eintrag", atom.Items.Single().Title);
        Assert.Equal("https://example.com/e", atom.Items.Single().Link);
        var rdf = Parse("""<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/"><channel><title>RDF</title></channel><item><title>Alt</title><link>https://example.com/r</link></item></rdf:RDF>""");
        Assert.Equal("RDF", rdf.Title);
        Assert.Equal("Alt", rdf.Items.Single().Title);
    }

    [Fact]
    public void ExternalEntitiesAreNeverResolved()
    {
        var secret = Path.Combine(Path.GetTempPath(), "emberdeck-xxe-" + Guid.NewGuid().ToString("N") + ".txt");
        File.WriteAllText(secret, "GEHEIM");
        try
        {
            var xml = $"""<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY xxe SYSTEM "file:///{secret.Replace('\\', '/')}">]><rss version="2.0"><channel><title>&xxe;</title><item><title>&xxe;</title></item></channel></rss>""";
            // Either the document is refused or the entity stays unexpanded; the file content never appears.
            try { var feed = Parse(xml); Assert.DoesNotContain("GEHEIM", feed.Title + string.Join("", feed.Items.Select(i => i.Title))); }
            catch (System.Xml.XmlException) { }
        }
        finally { File.Delete(secret); }
    }

    [Theory]
    [InlineData("Mon, 01 Dec 2026 12:00:00 +0100", 11)]
    [InlineData("Mon, 01 Dec 2026 12:00:00 CET", 11)]
    [InlineData("2026-12-01T12:00:00Z", 12)]
    public void DatesInFeedFormats(string value, int utcHour) => Assert.Equal(utcHour, FeedService.Date(value)!.Value.UtcDateTime.Hour);

    [Fact]
    public void LinksOtherThanWebPagesAreDropped()
    {
        Assert.Null(FeedService.Absolute("file:///C:/Windows/win.ini", null));
        Assert.Null(FeedService.Absolute("https://user:pw@example.com/", null));
        Assert.Equal("https://example.com/a", FeedService.Absolute("a", new Uri("https://example.com/feed")));
    }
}

public sealed class GitHubTests
{
    [Fact]
    public void LinkHeaderGivesTheCount()
    {
        Assert.Equal(37, GitHubService.LastPage("<https://api.github.com/repositories/1/pulls?state=open&per_page=1&page=2>; rel=\"next\", <https://api.github.com/repositories/1/pulls?state=open&per_page=1&page=37>; rel=\"last\""));
        Assert.Null(GitHubService.LastPage(null));
    }

    [Theory]
    [InlineData("morty8170/EmberDeck", true)]
    [InlineData("a/b.c-d_e", true)]
    [InlineData("../etc", false)]
    [InlineData("owner/repo/extra", false)]
    [InlineData("owner/repo.git", false)]
    [InlineData("-owner/repo", false)]
    public void RepositoryNames(string repo, bool valid) => Assert.Equal(valid, GitHubService.ValidRepo(repo));

    [Fact]
    public void TemplatesAreRead()
    {
        var form = GitHubService.TemplateMeta("name: Bug report\ndescription: \"Something is broken\"\ntitle: \"[Bug] \"\nlabels: [bug, triage]\nbody:\n  - type: input\n", markdown: false);
        Assert.Equal("Bug report", form.Name);
        Assert.Equal("Something is broken", form.About);
        Assert.Equal("[Bug] ", form.Title);
        Assert.Equal(new[] { "bug", "triage" }, form.Labels);
        var md = GitHubService.TemplateMeta("---\nname: Feature\nabout: An idea\nlabels: enhancement\n---\n## Problem\n", markdown: true);
        Assert.Equal("Feature", md.Name);
        Assert.Equal("## Problem", md.Body);
    }

    [Fact]
    public void IssueAddressIsPrefilledAndEscaped()
    {
        var url = GitHubService.IssueUrl("morty8170/EmberDeck", "Fehler & mehr", "Zeile 1\nZeile 2", "bug_report.yml", ["bug"], new Dictionary<string, string> { ["version"] = "0.23.0", ["title"] = "nein", ["Bad Key"] = "x" });
        Assert.StartsWith("https://github.com/morty8170/EmberDeck/issues/new?", url);
        Assert.Contains("title=Fehler%20%26%20mehr", url);
        Assert.Contains("template=bug_report.yml", url);
        Assert.Contains("version=0.23.0", url);
        Assert.DoesNotContain("Bad", url);
        Assert.Single(url.Split("title=").Skip(1));
        Assert.Throws<InvalidDataException>(() => GitHubService.IssueUrl("x/y", new string('a', 300), new string('b', 9000), null, null, Enumerable.Range(0, 12).ToDictionary(i => "f" + i, _ => new string('c', 3000))));
        Assert.Throws<InvalidDataException>(() => GitHubService.IssueUrl("../evil", "t", "", null, null));
    }
}

public sealed class BatteryTests
{
    [Fact]
    public void VaderAndItsWindowsXboxAliasAreOneControllerWithTheReceiverReading()
    {
        Assert.Equal("Flydigi Vader 5 Pro", ReceiverBatteryProvider.ControllerName(0x37D7, 0x2401));
        Assert.Null(ReceiverBatteryProvider.ControllerName(0x045E, 0x028E));
        var windows = new BatteryDevice("pad:1", "Flydigi Vader 5 Pro", "controller", "usb", 100, false, true, "Windows.Gaming.Input", true);
        var native = windows with { Id = "flydigi:1", Level = 60, Charging = true, Source = "Flydigi" };
        Assert.Equal(native with { Id = windows.Id }, Assert.Single(PeripheralBatteryService.Merge([windows, native])));
        Assert.Equal(windows, Assert.Single(PeripheralBatteryService.Merge([windows, native with { Connected = false }])));
        var xbox = windows with { Name = "Xbox 360", Id = "pad:2" };
        Assert.Equal(2, PeripheralBatteryService.Merge([windows, xbox, native]).Count);
    }

    [Fact]
    public void FlydigiOnlyReadsVaderStatusOnItsVendorCollection()
    {
        Assert.True(ReceiverBatteryProvider.ControllerInterface(0x37D7, 0x2401, 0xFFA0, 1, 33, 33));
        Assert.False(ReceiverBatteryProvider.ControllerInterface(0x37D7, 0x2401, 0xFFEE, 0, 64, 64));
        Assert.False(ReceiverBatteryProvider.ControllerInterface(0x37D7, 0x25FF, 0xFFA0, 1, 33, 33));
        Assert.False(ReceiverBatteryProvider.ControllerInterface(0x37D7, 0x2401, 0xFFA0, 1, 32, 32));
        byte[] expected = new byte[33];
        new byte[] { 0, 0x5A, 0xA5, 1, 2, 0 }.CopyTo(expected, 0);
        Assert.Equal(expected, ReceiverBatteryProvider.ControllerRequest(0x2401));
    }

    [Fact]
    public void VaderBatteryHasFiveStepsAndRejectsOtherModelsAndCommands()
    {
        var frame = new byte[33];
        frame[1] = 0x5A; frame[2] = 0xA5; frame[3] = 1; frame[6] = 130; frame[12] = 5;
        BatteryDevice? Read() => ReceiverBatteryProvider.DecodeController("gamepad", 0x2401, frame);
        Assert.True(Read() is { Level: 100, Type: "controller", Charging: false, Approximate: true });
        frame[12] = 0x13;
        Assert.True(Read() is { Level: 60, Charging: true });
        frame[12] = 0x20;
        Assert.True(Read() is { Level: 100, Charging: false });
        frame[12] = 6;
        Assert.Null(Read());
        frame[12] = 0x31;
        Assert.Null(Read());
        frame[12] = 5;
        frame[6] = 135;
        Assert.Null(Read());
        frame[6] = 130;
        frame[3] = 7;
        Assert.Null(Read());
        Assert.Null(ReceiverBatteryProvider.DecodeController("gamepad", 0x2401, frame.AsSpan(0, 12)));
    }

    [Theory]
    [InlineData(0x2501, 128, 4, 80, 3)]
    [InlineData(0x2501, 135, 2, 40, 3)]
    [InlineData(0x2502, 149, 8, 80, 0)]
    [InlineData(0x2502, 150, 5, 50, 0)]
    public void ControllerFamilyMatchesHardwareAndModelBeforeInterpretingSteps(ushort pid, byte model, byte step, int percent, byte report)
    {
        Assert.True(ReceiverBatteryProvider.ControllerInterface(0x37D7, pid, 0xFFA0, 1, 33, 33));
        Assert.Equal(report, ReceiverBatteryProvider.ControllerRequest(pid)[0]);
        var frame = new byte[33];
        frame[0] = 4; frame[1] = 0x5A; frame[2] = 0xA5; frame[3] = 1; frame[6] = model; frame[12] = step;
        var battery = ReceiverBatteryProvider.DecodeController("gamepad", pid, frame);
        Assert.Equal(percent, battery?.Level);
        Assert.Null(ReceiverBatteryProvider.DecodeController("gamepad", 0x2401, frame));
    }

    [Fact]
    public void KeyboardBatteryReadsOnlyTheDocumentedReceiverCollection()
    {
        Assert.True(ReceiverBatteryProvider.KeyboardInterface(0x3554, 0xFA09, 0xFF02, 2, 20, 20));
        Assert.True(ReceiverBatteryProvider.KeyboardInterface(0x3554, 0xFA08, 0xFF04, 2, 20, 20));
        Assert.True(ReceiverBatteryProvider.KeyboardInterface(0x41E4, 0x2001, 0xFF02, 2, 20, 20));
        Assert.True(ReceiverBatteryProvider.KeyboardInterface(0x41E4, 0x2004, 0xFF04, 2, 20, 20));
        Assert.False(ReceiverBatteryProvider.KeyboardInterface(0x3554, 0xFA09, 1, 6, 20, 20));
        Assert.False(ReceiverBatteryProvider.KeyboardInterface(0x3554, 0xFA09, 0xFF02, 2, 20, 32));
        Assert.False(ReceiverBatteryProvider.KeyboardInterface(0x3554, 0xFB40, 0xFF02, 2, 20, 20));
        Assert.False(ReceiverBatteryProvider.KeyboardInterface(0x046D, 0xFA09, 0xFF02, 2, 20, 20));
        Assert.Equal("134A00000000000000000000000000000000005D", Convert.ToHexString(ReceiverBatteryProvider.KeyboardRequest()));
    }

    [Fact]
    public void KeyboardBatteryIgnoresUnrelatedDamagedAndChargingPlaceholderValues()
    {
        static BatteryDevice? Parse(byte command, byte level, byte state, bool corrupt = false)
        {
            byte[] frame = new byte[20];
            frame[0] = 0x13; frame[1] = command; frame[5] = level; frame[6] = state;
            frame[19] = (byte)((19 + command + level + state + (corrupt ? 1 : 0)) % 256);
            return ReceiverBatteryProvider.DecodeKeyboard("key", frame);
        }
        Assert.True(Parse(0xCA, 74, 1) is { Level: 74, Type: "keyboard", Charging: false, Connected: true });
        Assert.True(Parse(0x4A, 50, 16) is { Level: null, Charging: true });
        Assert.Null(Parse(0x0A, 85, 1));
        Assert.Null(Parse(0x4A, 85, 1, true));
        Assert.Null(Parse(0x4A, 101, 1));
        Assert.Null(Parse(0x4A, 0, 1));
        Assert.Null(Parse(0x4A, 85, 7));
        Assert.Null(ReceiverBatteryProvider.DecodeKeyboard("key", [0x13, 0x4A]));
    }

    [Fact]
    public void UnifiedBatteryUsesThePercentWhenTheDeviceHasIt()
    {
        var status = new byte[16]; status[0] = 64; status[1] = 0x04; status[2] = 1;
        var caps = new byte[16]; caps[1] = 0x02;
        Assert.Equal((64, (bool?)true, false), LogitechHidppProvider.UnifiedBattery(status, caps)!.Value);
        caps[1] = 0;
        // Without a real percentage only the level steps are known: "good" is shown as about 60 %.
        Assert.Equal((60, (bool?)true, true), LogitechHidppProvider.UnifiedBattery(status, caps)!.Value);
    }

    [Fact]
    public void VoltageIsMappedToAnApproximateLevel()
    {
        var full = LogitechHidppProvider.VoltageBattery([0x10, 0x68, 0x80]); // 4200 mV, external power
        Assert.Equal(100, full!.Value.Level);
        Assert.True(full.Value.Charging);
        Assert.True(full.Value.Approximate);
        Assert.InRange(LogitechHidppProvider.VoltageBattery([0x0E, 0x6A, 0x00])!.Value.Level, 40, 60); // 3690 mV
        Assert.Null(LogitechHidppProvider.VoltageBattery([0x00, 0x10, 0x00]));
    }

    [Fact]
    public void HidppErrorsAreMatchedToTheRequest()
    {
        Assert.True(Hidpp.IsError([0x11, 0x01, 0xFF, 0x05, 0x1B, 0x02, 0, 0], 0x05, 0x1B));
        Assert.True(Hidpp.IsError([0x10, 0x01, 0x8F, 0x00, 0x0B, 0x09, 0], 0x00, 0x0B));
        Assert.False(Hidpp.IsError([0x11, 0x01, 0x05, 0x1B, 0x40, 0, 0, 0], 0x05, 0x1B));
    }

    [Fact]
    public async Task ReceiverChecksLaterSlotsEvenWhenTheFirstTwoAreEmpty()
    {
        var seen = new List<byte>();
        var mouse = new BatteryDevice("hidpp:c547:6", "Mouse", "mouse", "receiver", 44, false, true, "Logitech HID++");
        var result = await LogitechHidppProvider.ReadSlotsAsync(slot =>
        {
            seen.Add(slot);
            return Task.FromResult(slot == 6 ? mouse : null);
        }, CancellationToken.None);
        Assert.Equal(mouse, Assert.Single(result));
        Assert.Equal(new byte[] { 0xFF, 1, 2, 3, 4, 5, 6 }, seen);
        seen.Clear();
        var direct = await LogitechHidppProvider.ReadSlotsAsync(slot =>
        {
            seen.Add(slot);
            return Task.FromResult<BatteryDevice?>(mouse);
        }, CancellationToken.None);
        Assert.Equal(mouse, Assert.Single(direct));
        Assert.Equal((byte)0xFF, Assert.Single(seen));
        Assert.True(Hidpp.MatchesIndex(0xFF, 0));
        Assert.False(Hidpp.MatchesIndex(1, 0));
        Assert.False(Hidpp.MatchesIndex(2, 1));
    }

    [Fact]
    public void HeadsetAdcUsesItsOwnPowerFlagsAndNeverInventsAReadingForAnInvalidReport()
    {
        var onBattery = LogitechHidppProvider.AdcBattery([0x0E, 0x6A, 1])!.Value;
        Assert.True(onBattery.Approximate);
        Assert.False(onBattery.Charging);
        Assert.InRange(onBattery.Level, 40, 60);
        Assert.True(LogitechHidppProvider.AdcBattery([0x0E, 0x6A, 3])!.Value.Charging);
        Assert.Equal(100, LogitechHidppProvider.AdcBattery([0x0F, 0xBE, 7])!.Value.Level);
        Assert.Null(LogitechHidppProvider.AdcBattery([0x0E, 0x6A, 0x0F]));
        Assert.Null(LogitechHidppProvider.AdcBattery([0, 0, 1]));
        Assert.Null(LogitechHidppProvider.AdcBattery([0x0E]));
    }

    [Fact]
    public void WindowsDevicePropertiesSupplyARealBatteryWithoutABluetoothNode()
    {
        var properties = new Dictionary<string, object>
        {
            ["System.Devices.Connected"] = true,
            ["System.Devices.BatteryLife"] = (byte)0,
            ["System.Devices.ChargingState"] = (byte)1,
            ["System.Devices.CategoryIds"] = new[] { "Audio.Headset" },
            ["System.Devices.DiscoveryMethod"] = new[] { "Bluetooth" },
        };
        var device = BluetoothBatteryProvider.ContainerBattery("{abc}", " Audio ", properties, null);
        Assert.Equal(new BatteryDevice("bt:abc", "Audio", "headset", "bluetooth", 0, true, true, "Bluetooth"), device);
        properties["System.Devices.BatteryLife"] = (byte)255;
        Assert.Null(BluetoothBatteryProvider.ContainerBattery("{abc}", "Audio", properties, null));
        properties["System.Devices.BatteryLife"] = (byte)80;
        properties["System.Devices.ChargingState"] = (byte)255;
        properties["System.Devices.DiscoveryMethod"] = new[] { "USB" };
        Assert.Equal(new BatteryDevice("container:abc", "Audio", "headset", "usb", 80, null, true, "Windows"),
            BluetoothBatteryProvider.ContainerBattery("{abc}", "Audio", properties, null));
        properties["System.Devices.LocalMachine"] = true;
        Assert.Null(BluetoothBatteryProvider.ContainerBattery("{abc}", "PC", properties, null));
    }

    [Theory]
    [InlineData("Input.Mouse", "mouse")]
    [InlineData("Input.Keyboard", "keyboard")]
    [InlineData("Audio.Headphones", "headset")]
    [InlineData("Input.Gamepad", "controller")]
    public void WindowsNodeCanReportWithoutABluetoothPropertyOrManufacturerMatch(string category, string expected)
    {
        var properties = new Dictionary<string, object>
        {
            ["System.Devices.BatteryLife"] = (byte)51, ["System.Devices.ChargingState"] = (byte)1
        };
        var node = BluetoothBatteryProvider.ReadNode(properties, "Unknown brand");
        var container = new Dictionary<string, object>
        {
            ["System.Devices.Connected"] = true, ["System.Devices.CategoryIds"] = new[] { category },
            ["System.Devices.DiscoveryMethod"] = new[] { "USB" },
        };
        var battery = BluetoothBatteryProvider.ContainerBattery("{peripheral}", null, container, node);
        Assert.Equal(new BatteryDevice("container:peripheral", "Unknown brand", expected, "usb", 51, true, true, "Windows"), battery);
        container["System.Devices.Connected"] = false;
        Assert.True(BluetoothBatteryProvider.ContainerBattery("{peripheral}", null, container, node) is { Connected: false, Charging: null });
    }

    [Fact]
    public void WindowsNodeRejectsSentinelsAndFallsBackToAValidBluetoothProperty()
    {
        var props = new Dictionary<string, object> { ["System.Devices.BatteryLife"] = (byte)255 };
        Assert.Null(BluetoothBatteryProvider.ReadNode(props, "USB"));
        props[BluetoothBatteryProvider.BatteryKey] = (byte)0;
        Assert.True(BluetoothBatteryProvider.ReadNode(props, "Bluetooth") is { Bluetooth: true, Level: 0 });
        props["System.Devices.LocalMachine"] = true;
        Assert.Null(BluetoothBatteryProvider.ReadNode(props, "PC"));
    }

    [Fact]
    public void BluetoothNodeKeepsItsIdAndDoesNotTriggerLiveAlertsWithoutConnectionMetadata()
    {
        var cached = BluetoothBatteryProvider.ContainerBattery("{abc}", null, null, new(2, "Headset", true, null));
        Assert.Equal(new BatteryDevice("bt:abc", "Headset", "headset", "bluetooth", 2, null, false, "Bluetooth") { KeepsId = true }, cached);
        var properties = new Dictionary<string, object> { ["System.Devices.Connected"] = true, ["System.Devices.BatteryLife"] = (byte)90 };
        var live = BluetoothBatteryProvider.ContainerBattery("{abc}", "Headset", properties, new(2, "", true, null));
        Assert.Equal(cached! with { Level = 90, Connected = true }, live);
    }

    [Fact]
    public void ADisconnectedOrEstimatedValueCannotHideALiveExactReading()
    {
        var hid = new BatteryDevice("hidpp:a:1", "Headset", "headset", "receiver", 3, true, false, "Logitech HID++");
        var bt = new BatteryDevice("bt:a", "Headset", "headset", "bluetooth", 81, null, true, "Bluetooth");
        Assert.Equal(bt, Assert.Single(PeripheralBatteryService.Merge([hid, bt])));
        var estimate = hid with { Connected = true, Approximate = true };
        Assert.Equal(bt with { Charging = true }, Assert.Single(PeripheralBatteryService.Merge([estimate, bt])));
        Assert.Equal(estimate with { Id = bt.Id }, Assert.Single(PeripheralBatteryService.Merge([estimate, bt with { Connected = false }])));
        var windows = bt with { Source = "Windows", Id = "container:a", Connection = "usb" };
        Assert.Equal(windows with { Id = hid.Id }, Assert.Single(PeripheralBatteryService.Merge([windows, hid])));
    }

    [Fact]
    public void DevicesFromTwoSourcesAreMergedOnce()
    {
        var merged = PeripheralBatteryService.Merge([
            new BatteryDevice("bt:1", "Xbox Wireless Controller", "controller", "bluetooth", 80, null, true, "Bluetooth"),
            new BatteryDevice("pad:1", "Xbox Wireless Controller", "controller", "wireless", 78, true, true, "Windows.Gaming.Input"),
            new BatteryDevice("hidpp:c547:1", "G502 X", "mouse", "receiver", 15, false, true, "Logitech HID++"),
        ]);
        Assert.Equal(2, merged.Count);
        Assert.Equal("G502 X", merged[0].Name); // the lowest battery first
        Assert.True(merged.Single(d => d.Type == "controller").Charging);
        Assert.Equal("bt:1", merged.Single(d => d.Type == "controller").Id); // the stable Bluetooth id survives
    }

    [Fact]
    public void EqualDevicesFromOneSourceStaySeparate()
    {
        var merged = PeripheralBatteryService.Merge([
            new BatteryDevice("pad:a", "Xbox Wireless Controller", "controller", "wireless", 80, false, true, "Windows.Gaming.Input"),
            new BatteryDevice("pad:b", "Xbox Wireless Controller", "controller", "wireless", 15, false, true, "Windows.Gaming.Input"),
            new BatteryDevice("hidpp:a:1", "MX Master 3", "mouse", "receiver", 50, false, true, "Logitech HID++"),
            new BatteryDevice("hidpp:b:1", "MX Master", "mouse", "receiver", 90, false, true, "Logitech HID++"),
        ]);
        Assert.Equal(4, merged.Count);
        Assert.Equal(15, merged.Single(d => d.Id == "pad:b").Level); // the low controller is not swallowed (no warning lost)
        Assert.Equal(["Xbox Wireless Controller", "Xbox Wireless Controller (2)"], merged.Where(d => d.Type == "controller").Select(d => d.Name).Order());
        // Two equal controllers reported by Bluetooth and Windows.Gaming.Input: each one takes one twin only.
        var both = PeripheralBatteryService.Merge([
            new BatteryDevice("pad:a", "Xbox Wireless Controller", "controller", "wireless", 80, false, true, "Windows.Gaming.Input"),
            new BatteryDevice("pad:b", "Xbox Wireless Controller", "controller", "wireless", 15, false, true, "Windows.Gaming.Input"),
            new BatteryDevice("bt:1", "Xbox Wireless Controller", "controller", "bluetooth", 80, null, true, "Bluetooth"),
            new BatteryDevice("bt:2", "Xbox Wireless Controller", "controller", "bluetooth", 15, null, true, "Bluetooth"),
        ]);
        Assert.Equal(["bt:1", "bt:2"], both.Select(d => d.Id).Order());
    }

    [Fact]
    public void ControllerIdsStayTheSameAcrossStarts()
    {
        // SHA-256 of the id, not the per-process randomised string hash.
        Assert.Equal("2cf24dba", PeripheralBatteryService.StableId("hello"));
        Assert.Equal(PeripheralBatteryService.StableId("{0000-1111}"), PeripheralBatteryService.StableId("{0000-1111}"));
    }

    private sealed class FakeProvider(string name, Func<IReadOnlyList<BatteryDevice>> read) : IBatteryProvider
    {
        public string Name => name;
        public Task<IReadOnlyList<BatteryDevice>> ReadAsync(List<UnsupportedDevice> unsupported, CancellationToken token) => Task.FromResult(read());
    }

    [Fact]
    public async Task AHangingBatteryProviderDoesNotHoldTheRead()
    {
        // It hangs until the test lets it go, so a read that waited for it would never come back.
        using var release = new ManualResetEventSlim();
        var hanging = new FakeProvider("hanging", () => { release.Wait(); return []; }); // blocks synchronously, like a driver call
        var good = new FakeProvider("good", () => [new BatteryDevice("bt:x", "Headset", "headset", "bluetooth", 40, null, true, "Bluetooth")]);
        var time = new SteppedTime();
        using var service = new PeripheralBatteryService([hanging, good], time: time);
        // Once the good one has answered, the time runs out for the other: with a short real limit a busy PC cut off both.
        var running = (System.Collections.IDictionary)typeof(PeripheralBatteryService).GetField("_running", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!.GetValue(service)!;
        try
        {
            var read = Task.Run(() => service.RefreshAsync());
            await Hang.Until(() => time.Running == 2 && running.Count == 2 && ((Task)running[good]!).IsCompleted, "the good one's answer");
            Assert.False(read.IsCompleted);
            time.Advance(TimeSpan.FromSeconds(12));
            await read.WaitAsync(Hang.Limit);
            Assert.Equal("bt:x", Assert.Single(service.Devices).Id);
            // A second read does not start the still hanging provider again and is not blocked either.
            await Task.Run(() => service.RefreshAsync()).WaitAsync(Hang.Limit);
            Assert.Equal("bt:x", Assert.Single(service.Devices).Id);
        }
        finally { release.Set(); }
    }

    [Theory]
    [InlineData("Logitech MX Master", "other")]
    [InlineData("Gaming Mouse", "mouse")]
    [InlineData("Sony WH-1000XM4 Headphones", "headset")]
    [InlineData("DualSense Wireless Controller", "controller")]
    public void TypesFromNames(string name, string type) => Assert.Equal(type, PeripheralBatteryService.TypeFromText(name));

    [Fact]
    public void TypesFromWindowsCategories() => Assert.Equal("keyboard", BluetoothBatteryProvider.Type(["Input.Keyboard"], "Device"));
}

public sealed class PhotoTests
{
    [Fact]
    public void OnlyPicturesOfAChosenFolderAreServed()
    {
        var folder = Path.Combine(Path.GetTempPath(), "emberdeck-photos-" + Guid.NewGuid().ToString("N"));
        var registry = Path.Combine(folder, "registry", "photos.json");
        Directory.CreateDirectory(Path.Combine(folder, "pics", "sub"));
        File.WriteAllBytes(Path.Combine(folder, "pics", "a.jpg"), [1, 2, 3]);
        File.WriteAllBytes(Path.Combine(folder, "pics", "sub", "b.png"), [1, 2, 3]);
        File.WriteAllText(Path.Combine(folder, "secret.txt"), "x");
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(registry)!);
            File.WriteAllText(registry, JsonSerializer.Serialize(new Dictionary<string, PhotoService.Source> { ["0123456789abcdef"] = new(Path.Combine(folder, "pics"), null, "pics", DateTimeOffset.UtcNow) }, JsonOptions.Default));
            var photos = new PhotoService(registry);
            Assert.NotNull(photos.Resolve(PhotoService.Url("0123456789abcdef", "a.jpg")));
            Assert.NotNull(photos.Resolve(PhotoService.Url("0123456789abcdef", "sub/b.png")));
            Assert.Null(photos.Resolve("https://photos.emberdeck.local/0123456789abcdef/..%2Fsecret.txt"));
            Assert.Null(photos.Resolve("https://photos.emberdeck.local/0123456789abcdef/../secret.txt"));
            Assert.Null(photos.Resolve("https://photos.emberdeck.local/ffffffffffffffff/a.jpg"));
            Assert.Null(photos.Resolve("https://evil.example/0123456789abcdef/a.jpg"));
            Assert.Null(photos.Resolve(PhotoService.Url("0123456789abcdef", "missing.jpg")));
            // Two or more dots inside a name are normal names; only a whole ".." segment (also ".. " or %5C) is refused.
            File.WriteAllBytes(Path.Combine(folder, "pics", "Urlaub...2024.png"), [1, 2, 3]);
            Directory.CreateDirectory(Path.Combine(folder, "pics", "Fotos..alt"));
            File.WriteAllBytes(Path.Combine(folder, "pics", "Fotos..alt", "IMG..001.jpg"), [1, 2, 3]);
            Assert.NotNull(photos.Resolve(PhotoService.Url("0123456789abcdef", "Urlaub...2024.png")));
            Assert.NotNull(photos.Resolve(PhotoService.Url("0123456789abcdef", "Fotos..alt/IMG..001.jpg")));
            Assert.Null(photos.Resolve("https://photos.emberdeck.local/0123456789abcdef/sub/..%5C..%5Csecret.txt"));
            Assert.Null(photos.Resolve("https://photos.emberdeck.local/0123456789abcdef/..%20/secret.txt"));
            // Listing: pictures in name order; a vanished folder reports found = false.
            var list = JsonOptions.Node(photos.List("0123456789abcdef"));
            Assert.True(list["found"]!.GetValue<bool>());
            Assert.Equal(4, list["items"]!.AsArray().Count);
            // A folder that is there but holds only formats the frame cannot show says so (not "moved").
            File.Delete(Path.Combine(folder, "pics", "a.jpg")); File.Delete(Path.Combine(folder, "pics", "sub", "b.png"));
            File.Delete(Path.Combine(folder, "pics", "Urlaub...2024.png")); File.Delete(Path.Combine(folder, "pics", "Fotos..alt", "IMG..001.jpg"));
            File.WriteAllBytes(Path.Combine(folder, "pics", "c.HEIC"), [1]); File.WriteAllBytes(Path.Combine(folder, "pics", "sub", "d.tif"), [1]);
            var unsupported = JsonOptions.Node(photos.List("0123456789abcdef"));
            Assert.False(unsupported["found"]!.GetValue<bool>());
            Assert.True(unsupported["exists"]!.GetValue<bool>());
            Assert.Equal(2, unsupported["unsupported"]!.GetValue<int>());
            Directory.Delete(Path.Combine(folder, "pics"), true);
            var gone = JsonOptions.Node(photos.List("0123456789abcdef"));
            Assert.False(gone["found"]!.GetValue<bool>());
            Assert.False(gone["exists"]!.GetValue<bool>());
            // Sources no saved profile uses are forgotten (after the grace period).
            photos.Prune(new ProfileReferences(Path.Combine(folder, "empty")).Collect("{}")!);
            Assert.NotNull(JsonNode.Parse(File.ReadAllText(registry))!["0123456789abcdef"]);
        }
        finally { Directory.Delete(folder, true); }
    }
}

public sealed class MiscFeatureTests
{
    [Fact]
    public void DemandEndsWithoutRenewal()
    {
        var now = DateTimeOffset.UtcNow;
        var demand = new DemandService(() => now);
        Assert.False(demand.Active("storage"));
        demand.Set(Holders.Panel, "storage", true);
        Assert.True(demand.Active("storage"));
        now = now.AddSeconds(26);
        Assert.False(demand.Active("storage"));
        Assert.Throws<InvalidDataException>(() => demand.Set(Holders.Panel, "everything", true));
    }

    [Fact]
    public async Task SleepTimerCountsPausesAndExtends()
    {
        var now = new DateTimeOffset(2026, 12, 10, 22, 0, 0, TimeSpan.Zero);
        using var sleep = new SleepTimerService(new MediaService(), new AudioService(), () => now);
        await sleep.StartAsync("time", 30, 60);
        now = now.AddMinutes(10);
        Assert.Equal(1200d, sleep.Current.Left(now), 1);
        sleep.Pause();
        now = now.AddMinutes(5);
        Assert.Equal(1200d, sleep.Current.Left(now), 1);
        sleep.Resume();
        sleep.Extend(10);
        Assert.Equal(1800d, sleep.Current.Left(now), 1);
        Assert.Throws<InvalidDataException>(() => sleep.StartAsync("time", 0, 0).GetAwaiter().GetResult());
        sleep.Cancel();
        Assert.False(sleep.Current.Active);
    }

    [Fact]
    public async Task SleepTimerTicksNeverOverlap()
    {
        // A slow media query must not let the next 500 ms tick run beside the current one.
        var now = new DateTimeOffset(2026, 12, 10, 22, 0, 0, TimeSpan.Zero);
        using var sleep = new SleepTimerService(new MediaService(), new AudioService(), () => now);
        await sleep.StartAsync("time", 30, 0);
        var release = new TaskCompletionSource();
        var inside = 0;
        sleep.BeforeTick = async () => { if (release.Task.IsCompleted) return; Interlocked.Increment(ref inside); await release.Task; };
        var first = sleep.TickAsync();
        var second = sleep.TickAsync();
        Assert.True(second.IsCompleted);
        release.SetResult();
        await Task.WhenAll(first, second);
        Assert.Equal(1, inside);
        sleep.Cancel();
    }

    [Fact]
    public void SteamIdIsReadFromTheClientFile()
    {
        const string vdf = "\"users\"\n{\n\t\"76561190000000001\"\n\t{\n\t\t\"AccountName\"\t\t\"a\"\n\t\t\"MostRecent\"\t\t\"0\"\n\t}\n\t\"76561190000000002\"\n\t{\n\t\t\"AccountName\"\t\t\"b\"\n\t\t\"MostRecent\"\t\t\"1\"\n\t}\n}";
        Assert.Equal("76561190000000002", SteamService.MostRecent(vdf));
        Assert.True(SteamService.ValidId("76561190000000002"));
        Assert.False(SteamService.ValidId("1234"));
        Assert.Throws<InvalidDataException>(() => SteamService.Open("profile", "1;calc"));
    }

    [Fact]
    public void MarketNumbersAndCharts()
    {
        Assert.Equal(1.5, MarketService.Number(JsonValue.Create("1.5")));
        Assert.Equal(2, MarketService.Number(JsonValue.Create(2.0)));
        Assert.Null(MarketService.Number(JsonValue.Create("abc")));
        Assert.Equal(60, MarketService.Downsample(Enumerable.Range(0, 168).Select(i => (double)i).ToArray(), 60).Length);
    }

    [Fact]
    public void PowerPlansAreListedWithTheActiveOne()
    {
        var plans = PowerPlanService.Enumerate();
        Assert.NotEmpty(plans);
        Assert.Contains(PowerPlanService.Active()!.Value, plans);
        Assert.Throws<InvalidOperationException>(() => PowerPlanService.Set(Guid.NewGuid().ToString()));
        Assert.Equal(["Ausbalanciert", "Ultimative Leistung", "Ultimative Leistung (2)", "ultimative leistung (3)"],
            PowerPlanService.Distinct(["Ausbalanciert", "Ultimative Leistung", "Ultimative Leistung", "ultimative leistung"]));
    }

    [Fact]
    public void DiscordTextChannelsAreFiltered()
    {
        var node = JsonNode.Parse("""{"channels":[{"id":"1","name":"general","type":0},{"id":"2","name":"Voice","type":2},{"id":"3","name":"news","type":5}]}""");
        var channels = DiscordConnection.TextChannels(node)["channels"]!.AsArray();
        Assert.Equal(new[] { "general", "news" }, channels.Select(c => c!["name"]!.GetValue<string>()).ToArray());
    }

    [Fact]
    public void OnlyRealDiscordWindowsCanBeMoved()
    {
        // Values as Discord shows them: a click-through, topmost overlay window over the whole screen, the app window
        // (also when minimised it is visible) and an owned helper window.
        Assert.False(DiscordService.IsAppWindow(true, IntPtr.Zero, 0x2800A8));
        Assert.True(DiscordService.IsAppWindow(true, IntPtr.Zero, 0x200100));
        Assert.False(DiscordService.IsAppWindow(true, new IntPtr(67010), 0x0));
        Assert.False(DiscordService.IsAppWindow(false, IntPtr.Zero, 0x0));
        Assert.True(DiscordService.IsDiscord("DiscordCanary"));
        Assert.False(DiscordService.IsDiscord("discord-helper"));
    }
}
