using System.Net;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Report;

namespace EmberDeck.Tests;

/// <summary>The "Handy &amp; Tablet" section of "Problem melden" (RemoteDiagnostics, ReportText): an allowlist of states
/// and counts. No address, adapter, device name, serial number, key, pairing code, layout name or folder reaches it.</summary>
public sealed class RemoteDiagnosticsTests
{
    // Artificial values only; the addresses are built at run time, so the source holds no address literal.
    private static readonly string Lan = new IPAddress([10, 0, 0, 23]).ToString();
    private static readonly string WirelessAdb = new IPAddress([192, 168, 0, 24]) + ":5555";
    private const string DeviceName = "Testgerät CanaryPhone";
    private const string Adapter = "CanaryAdapter Ethernet";
    private const string InterfaceId = "{canary-interface-id}";
    private const string Serial = "CANARYSERIAL0042";
    private const string Code = "482913";
    private const string Secret = "CanaryQrSecret7Q";
    private const string LayoutName = "CanaryLayout Küche";
    private const string DeviceId = "dev-CANARYCANARYCANARY01";

    private static string[] Canaries => [Lan, WirelessAdb, DeviceName, Adapter, InterfaceId, Serial, Code, Secret, LayoutName, DeviceId];

    private static void NoCanary(string text)
    {
        var leaked = Canaries.Where(c => text.Contains(c, StringComparison.OrdinalIgnoreCase)).ToArray();
        Assert.True(leaked.Length == 0, "leaked: " + string.Join(", ", leaked));
    }

    private static RemoteDeviceInfo Device(string suffix, string tier, bool connected, bool secure) => new(
        DeviceId + suffix, DeviceName + suffix, "phone", tier, ["system", "media"], false, false, "layout-" + LayoutName, new Viewport(390, 844, 3),
        connected, secure, DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch);

    private static RemoteStatus Status() => new(
        "both", true, true, Lan, 47823, InterfaceId, null, "ok", "private", false, true,
        new RemotePairingInfo($"http://{Lan}:47823/#pair={Secret}", Code, DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch),
        [Device("1", "view", true, false), Device("2", "control", true, true), Device("3", "launch", false, false)],
        [new RemoteInterfaceInfo(InterfaceId, Adapter, Lan)],
        DateTimeOffset.UnixEpoch,
        new RemoteUsbInfo(true, true, null, "ok", "chosen",
            [new UsbDevice(Serial, "device"), new UsbDevice(Serial + "B", "unauthorized"), new UsbDevice(WirelessAdb, "wireless")], true));

    private static JsonObject Profile() => new()
    {
        ["deviceLayouts"] = new JsonArray(
            new JsonObject { ["id"] = "layout-" + LayoutName, ["name"] = LayoutName, ["form"] = "phone", ["mode"] = "auto", ["hidden"] = new JsonArray() },
            new JsonObject { ["id"] = "b", ["name"] = LayoutName + " 2", ["form"] = "tablet", ["mode"] = "custom", ["hidden"] = new JsonArray() },
            new JsonObject { ["id"] = "c", ["name"] = LayoutName + " 3", ["form"] = "phone", ["mode"] = "custom", ["hidden"] = new JsonArray() }),
    };

    [Fact]
    public async Task Diagnostics_remote_section_has_no_ip_or_names()
    {
        var facts = RemoteDiagnostics.From(Status(), Profile());
        var json = facts.ToJsonString();
        NoCanary(json);
        Assert.DoesNotContain("47823", json, StringComparison.Ordinal);
        Assert.Equal("both", facts["usage"]!.GetValue<string>());
        Assert.True(facts["enabled"]!.GetValue<bool>());
        Assert.Equal("lan+loopback", facts["bindKind"]!.GetValue<string>());
        Assert.True(facts["listening"]!.GetValue<bool>());
        Assert.Null(facts["reason"]);
        Assert.Equal("ok", facts["firewallRule"]!.GetValue<string>());
        Assert.Equal("private", facts["networkCategory"]!.GetValue<string>());
        Assert.True(facts["addressChanged"]!.GetValue<bool>());
        Assert.Equal("ok", facts["usb"]!["adb"]!.GetValue<string>());
        Assert.Equal(1, facts["usb"]!["devices"]!["device"]!.GetValue<int>());
        Assert.Equal(1, facts["usb"]!["devices"]!["unauthorized"]!.GetValue<int>());
        Assert.Equal(1, facts["usb"]!["devices"]!["wireless"]!.GetValue<int>());
        Assert.Equal(0, facts["usb"]!["devices"]!["offline"]!.GetValue<int>());
        Assert.Equal(1, facts["devices"]!["control"]!.GetValue<int>());
        Assert.Equal(2, facts["connected"]!["total"]!.GetValue<int>());
        Assert.Equal(1, facts["connected"]!["secure"]!.GetValue<int>());
        Assert.Equal(1, facts["connected"]!["insecure"]!.GetValue<int>());
        Assert.Equal(1, facts["layouts"]!["auto"]!.GetValue<int>());
        Assert.Equal(2, facts["layouts"]!["custom"]!.GetValue<int>());

        // The whole report, with the redactor switched off: only the allowlist stands between the status and the text.
        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts));
        var lines = report.Text.Split('\n');
        NoCanary(report.Text);
        var section = Array.IndexOf(lines, "== Handy & Tablet ==");
        Assert.True(section > Array.IndexOf(lines, "== Systemfakten =="), "section after the system facts");
        Assert.Contains("Nutzung: both | an: ja | Bindung: lan+loopback | lauscht: ja | Grund: -", lines);
        Assert.Contains("Firewall-Regel: ok | Netzwerk: private | Adresse gewechselt: ja", lines);
        Assert.Contains("USB: an ja, lauscht ja, Grund -, adb ok (chosen), Weiterleitung ja", lines);
        Assert.Contains("USB-Geräte: device 1, unauthorized 1, offline 0, wireless 1", lines);
        Assert.Contains("Geräte: 3 (view 1, control 1, launch 1)", lines);
        Assert.Contains("Verbunden: 2 (sicher 1, unsicher 1)", lines);
        Assert.Contains("Geräte-Layouts: automatisch 1, eigen 2", lines);

        var english = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts), english: true);
        Assert.Contains("== Phone & tablet ==", english.Text, StringComparison.Ordinal);
        Assert.Contains("Usage: both | on: yes | Binding: lan+loopback | listening: yes | Reason: -", english.Text, StringComparison.Ordinal);
        Assert.Contains("Connected: 2 (secure 1, insecure 1)", english.Text, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Every_place_adb_can_come_from_is_a_known_word_never_other()
    {
        // The USB assistant's sources (EmberDeck's own download, an installation) are reported as they are.
        foreach (var source in Enum.GetValues<AdbSource>())
        {
            var text = AdbBridge.SourceText(source);
            var status = Status() with { Usb = Status().Usb! with { Source = text } };
            var facts = RemoteDiagnostics.From(status, Profile());
            Assert.Equal(text, facts["usb"]!["source"]!.GetValue<string>());
            var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts));
            Assert.Contains($"adb ok ({text})", report.Text, StringComparison.Ordinal);
        }
    }

    [Fact]
    public async Task Remote_report_lines_write_only_known_values()
    {
        // Values outside the allowlist that reached the facts some other way become "?" (text) or are counted (numbers).
        var facts = new JsonObject
        {
            ["usage"] = Lan, ["enabled"] = true, ["bindKind"] = DeviceName, ["listening"] = false, ["reason"] = Adapter,
            ["firewallRule"] = Serial, ["networkCategory"] = Code, ["addressChanged"] = false, ["address"] = Lan, ["deviceName"] = DeviceName,
            ["usb"] = new JsonObject { ["enabled"] = true, ["listening"] = false, ["reason"] = Secret, ["adb"] = Serial, ["source"] = InterfaceId, ["reverse"] = false, ["serial"] = Serial,
                ["devices"] = new JsonObject { ["device"] = 1, [Serial] = 4 } },
            ["devices"] = new JsonObject { ["total"] = 1, ["view"] = 1, ["control"] = 0, ["launch"] = 0, [DeviceName] = 1 },
            ["connected"] = new JsonObject { ["total"] = 0, ["secure"] = 0, ["insecure"] = 0 },
            ["layouts"] = new JsonObject { ["auto"] = 0, ["custom"] = 0, [LayoutName] = 3 },
        };
        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts));
        NoCanary(report.Text);
        Assert.Contains("Nutzung: ? | an: ja | Bindung: ? | lauscht: nein | Grund: ?", report.Text, StringComparison.Ordinal);
        Assert.Contains("USB: an ja, lauscht nein, Grund ?, adb ? (?), Weiterleitung nein", report.Text, StringComparison.Ordinal);

        // No remote facts at all (the status could not be read): named instead of failing.
        var missing = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, ReportCanaries.Sources());
        Assert.Contains("Handy & Tablet: nicht ermittelbar: remote", missing.Text, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_status_that_cannot_be_read_leaves_only_that_section_not_available()
    {
        // Whatever reading the status throws (a locked device list, an adapter that went away, a bug): the section says so
        // by the type, nothing of the exception's text, and the rest of the report is written as usual.
        foreach (var failure in new Exception[] { new InvalidOperationException(DeviceName), new IOException(Lan), new NullReferenceException(), new System.ComponentModel.Win32Exception(5) })
        {
            var facts = RemoteDiagnostics.Collect(() => throw failure, Profile());
            Assert.Equal("error:" + failure.GetType().Name, Assert.Single(facts).Value!.GetValue<string>());
            NoCanary(facts.ToJsonString());
        }
        Assert.Throws<OutOfMemoryException>(() => RemoteDiagnostics.Collect(() => throw new OutOfMemoryException(), null));
        Assert.Equal("both", RemoteDiagnostics.Collect(Status, Profile())["usage"]!.GetValue<string>());

        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(RemoteDiagnostics.Collect(() => throw new IOException(Lan), null)));
        NoCanary(report.Text);
        Assert.Contains("Handy & Tablet: nicht ermittelbar: error:IOException", report.Text, StringComparison.Ordinal);
        Assert.Contains("== Technische Details ==", report.Text, StringComparison.Ordinal);
        Assert.Contains("WebView2: 131.0.2903.112", report.Text, StringComparison.Ordinal);
        // The host reads the section through Collect, never with a catch of its own that could let a failure through.
        Assert.Contains("RemoteDiagnostics.Collect(RemoteStatusNow, profile)", Repository.Read("src/EmberDeck/MainWindow.Report.cs"), StringComparison.Ordinal);
    }

    [Fact]
    public void An_unknown_reason_or_state_is_reported_as_other()
    {
        var status = Status() with { Reason = "something " + Lan, Firewall = Adapter, Category = DeviceName, Usage = Serial, Listening = false, Usb = null };
        var facts = RemoteDiagnostics.From(status, null);
        NoCanary(facts.ToJsonString());
        Assert.Equal("other", facts["reason"]!.GetValue<string>());
        Assert.Equal("other", facts["firewallRule"]!.GetValue<string>());
        Assert.Equal("other", facts["networkCategory"]!.GetValue<string>());
        Assert.Equal("other", facts["usage"]!.GetValue<string>());
        Assert.Equal("none", facts["bindKind"]!.GetValue<string>());
        Assert.Equal(0, facts["layouts"]!["auto"]!.GetValue<int>());
        Assert.False(facts["usb"]!["enabled"]!.GetValue<bool>());
    }

    [Fact]
    public void Refusals_are_reported_as_codes_counts_and_times_only()
    {
        Assert.Null(RemoteDiagnostics.From(Status(), Profile())["refusals"]);
        var at = new DateTimeOffset(2026, 12, 14, 13, 30, 15, 789, TimeSpan.FromHours(1));
        var counts = RemoteRefusalCodes.All.ToDictionary(c => c, _ => 0L);
        counts[RemoteRefusalCodes.FetchSite] = 3;
        counts[RemoteRefusalCodes.HostMismatch] = 2;
        counts[Lan] = 9;
        var snapshot = new RemoteRefusalSnapshot(counts, new RemoteRefusal(RemoteRefusalCodes.FetchSite, RemoteRouteClasses.Doc, true, at), at, null);
        var refusals = RemoteDiagnostics.From(Status(), Profile(), snapshot)["refusals"]!;
        NoCanary(refusals.ToJsonString());
        Assert.Equal(5, refusals["total"]!.GetValue<long>());
        Assert.Equal(3, refusals["counts"]!["fetch-site"]!.GetValue<long>());
        Assert.Equal(RemoteRefusalCodes.All.Count, refusals["counts"]!.AsObject().Count);
        Assert.Equal("fetch-site", refusals["last"]!["code"]!.GetValue<string>());
        Assert.Equal("doc", refusals["last"]!["route"]!.GetValue<string>());
        Assert.Equal("loopback", refusals["last"]!["listener"]!.GetValue<string>());
        Assert.Equal("2026-12-14T12:30:15Z", refusals["last"]!["at"]!.GetValue<string>());
        Assert.Equal("2026-12-14T12:30:15Z", refusals["documentServed"]!["loopback"]!.GetValue<string>());
        Assert.Null(refusals["documentServed"]!["lan"]);

        // A code or route that reached the snapshot some other way becomes "other".
        var odd = new RemoteRefusalSnapshot(counts, new RemoteRefusal(DeviceName, Adapter, false, at), null, null);
        var last = RemoteDiagnostics.Collect(Status, Profile(), () => odd)["refusals"]!["last"]!;
        NoCanary(last.ToJsonString());
        Assert.Equal("other", last["code"]!.GetValue<string>());
        Assert.Equal("other", last["route"]!.GetValue<string>());
        Assert.Equal("lan", last["listener"]!.GetValue<string>());
    }

    private static ReportSources WithRemote(JsonObject remote)
    {
        var sources = ReportCanaries.Sources();
        var inner = sources.Base;
        return new ReportSources
        {
            Base = (lines, since) => { var facts = inner(lines, since); facts["remote"] = remote.DeepClone(); return facts; },
            LogLines = sources.LogLines, Crash = sources.Crash, BrowserFailures = sources.BrowserFailures, Hangs = sources.Hangs, Perf = sources.Perf,
            Checks = sources.Checks, Rules = sources.Rules, HostBreadcrumbs = sources.HostBreadcrumbs, Install = sources.Install,
        };
    }
}
