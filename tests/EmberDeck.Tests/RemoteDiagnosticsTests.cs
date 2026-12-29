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
        Assert.Contains("Geräte-Layouts: wie am PC 1, eigene Anordnung 2", lines);

        var english = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts), english: true);
        Assert.Contains("== Phone & tablet ==", english.Text, StringComparison.Ordinal);
        Assert.Contains("Usage: both | on: yes | Binding: lan+loopback | listening: yes | Reason: -", english.Text, StringComparison.Ordinal);
        Assert.Contains("Connected: 2 (secure 1, insecure 1)", english.Text, StringComparison.Ordinal);
        Assert.Contains("Device layouts: same as the PC 1, own arrangement 2", english.Text, StringComparison.Ordinal);

        // With phones and tablets only the PC shows no dashboard: the same pages are the default pages there.
        var devices = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(RemoteDiagnostics.From(Status() with { Usage = "devices" }, Profile())));
        Assert.Contains("Geräte-Layouts: Standardseiten 1, eigene Anordnung 2", devices.Text, StringComparison.Ordinal);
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
        // It hands over the server's refusals too (review finding M3), read lazily inside Collect.
        Assert.Contains("RemoteDiagnostics.Collect(RemoteStatusNow, profile, () => _remoteServer.Refusals)", Repository.Read("src/EmberDeck/MainWindow.Report.cs"), StringComparison.Ordinal);
        Assert.Contains("_remote = new RemoteController(_remoteServer,", Repository.Read("src/EmberDeck/MainWindow.Remote.cs"), StringComparison.Ordinal);
    }

    // Documentation address (TEST-NET-1), a host and a device name with a person's name in it; built at run time.
    private static readonly string DocAddress = new IPAddress([192, 0, 2, 10]).ToString();
    private const string Host = "example.local";
    private const string Galaxy = "Galaxy von CanaryUser";
    private const string HostWord = "DESKTOP-CANARY7";
    private const string Fragment = "#pair=CanaryFragmentKey";

    private static string[] MoreCanaries => [DocAddress, Host, Galaxy, HostWord, Fragment, "CanaryFragmentKey", "CanaryUser"];

    private static void NoCanaryAtAll(string text)
    {
        NoCanary(text);
        var leaked = MoreCanaries.Where(c => text.Contains(c, StringComparison.OrdinalIgnoreCase)).ToArray();
        Assert.True(leaked.Length == 0, "leaked: " + string.Join(", ", leaked));
    }

    /// <summary>A status with the diagnosis the controller builds: refusals, an opening over the cable, checks (one with a
    /// host-like parameter value that passes the contract's pattern) and phone reports of two devices.</summary>
    private static RemoteStatus DiagnosedStatus()
    {
        var now = ReportCanaries.Now;
        var counts = RemoteRefusalCodes.All.ToDictionary(c => c, _ => 0L);
        counts[RemoteRefusalCodes.Origin] = 4;
        counts[RemoteRefusalCodes.Busy] = 1;
        var refusals = new RemoteRefusalsView(counts, 5, new RemoteRefusalLastView(RemoteRefusalCodes.Origin, RemoteRouteClasses.Doc, "lan", now.AddMinutes(-5)),
            new RemoteDocumentServedView(now.AddSeconds(-30), null));
        RemoteDiagnosticCheck[] checks =
        [
            RemoteDiagnosticCheck.Of(RemoteCheckIds.NetworkProfile, RemoteCheckStates.Fail, RemoteCheckCodes.ProfilePublic, (RemoteCheckParams.Category, "public")),
            RemoteDiagnosticCheck.Of(RemoteCheckIds.AdapterVirtual, RemoteCheckStates.Warn, RemoteCheckCodes.AdapterVirtual, (RemoteCheckParams.AdapterKind, HostWord)),
            RemoteDiagnosticCheck.Of(RemoteCheckIds.PhoneReached, RemoteCheckStates.Fail, RemoteCheckCodes.PageRefused,
                (RemoteCheckParams.Refusal, RemoteRefusalCodes.Origin), (RemoteCheckParams.Route, RemoteRouteClasses.Doc), (RemoteCheckParams.Count, "4")),
            RemoteDiagnosticCheck.Of(RemoteCheckIds.SelfReachLan, RemoteCheckStates.Running, RemoteCheckCodes.NotRun),
        ];
        RemotePhoneReport[] phone =
        [
            new(DeviceId + "1", "E-INIT-TIMEOUT", RemotePhoneStages.Init, "lan", now.AddSeconds(-40)),
            new(DeviceId + "2", null, RemotePhoneStages.Ready, "loopback", now.AddMinutes(-3)),
            new(DeviceId + "1", "E-LOAD-FAILED", RemotePhoneStages.Load, "lan", now.AddHours(-2)),
        ];
        var status = Status();
        return status with
        {
            Devices = [.. status.Devices, Device("1", "view", true, true) with { Name = Galaxy }],
            Pairing = status.Pairing! with { Url = $"http://{Host}:47823/{Fragment}" },
            Usb = status.Usb! with { Opened = new RemoteUsbOpened(DocAddress + ":5555", true, RemoteUsbOpenStates.Refused, RemoteRefusalCodes.FetchSite) },
            Diagnostics = new RemoteDiagnosticsView(checks, false, now.AddMinutes(-2), refusals, phone),
        };
    }

    [Fact]
    public async Task Report_shows_refusals_opening_checks_and_phone_reports_as_codes_and_ages()
    {
        var facts = RemoteDiagnostics.From(DiagnosedStatus(), Profile());
        NoCanaryAtAll(facts.ToJsonString());
        Assert.Equal(5, facts["refusals"]!["total"]!.GetValue<long>());
        Assert.Equal("refused", facts["usb"]!["opened"]!["state"]!.GetValue<string>());
        Assert.Equal("other", facts["diagnosis"]!["checks"]![1]!["params"]!["adapterKind"]!.GetValue<string>());
        Assert.Equal(1, facts["diagnosis"]!["phone"]![2]!["device"]!.GetValue<int>());

        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts));
        NoCanaryAtAll(report.Text);
        var lines = report.Text.Split('\n');
        Assert.Contains("USB-Öffnung: refused | Android ja | Code fetch-site", lines);
        Assert.Contains("Abweisungen: 5 (origin 4, busy 1)", lines);
        Assert.Contains("Letzte Abweisung: origin | Route doc | Listener lan | vor 5 min", lines);
        Assert.Contains("Seite ausgeliefert: loopback vor 30 s, lan -", lines);
        Assert.Contains("Diagnose: läuft nein | letzter Lauf vor 2 min | Prüfungen 4", lines);
        Assert.Contains("Prüfung network-profile: fail (profile-public; category=public)", lines);
        Assert.Contains("Prüfung adapter-virtual: warn (adapter-virtual; adapterKind=other)", lines);
        Assert.Contains("Prüfung phone-reached: fail (page-refused; refusal=origin, route=doc, count=4)", lines);
        Assert.Contains("Prüfung self-reach-lan: running (not-run)", lines);
        Assert.Contains("Handy-Meldungen: 3", lines);
        Assert.Contains("Handy-Meldung Gerät 1: E-INIT-TIMEOUT | Stufe init | Listener lan | vor 40 s", lines);
        Assert.Contains("Handy-Meldung Gerät 2: - | Stufe ready | Listener loopback | vor 3 min", lines);
        Assert.Contains("Handy-Meldung Gerät 1: E-LOAD-FAILED | Stufe load | Listener lan | vor 2 h", lines);

        var english = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts), english: true);
        NoCanaryAtAll(english.Text);
        Assert.Contains("Refusals: 5 (origin 4, busy 1)", english.Text, StringComparison.Ordinal);
        Assert.Contains("Last refusal: origin | Route doc | Listener lan | 5 min ago", english.Text, StringComparison.Ordinal);
        Assert.Contains("USB opening: refused | Android yes | Code fetch-site", english.Text, StringComparison.Ordinal);
        Assert.Contains("Check phone-reached: fail (page-refused; refusal=origin, route=doc, count=4)", english.Text, StringComparison.Ordinal);
        Assert.Contains("Phone report device 2: - | stage ready | Listener loopback | 3 min ago", english.Text, StringComparison.Ordinal);

        // With this PC's redactor the new lines stay: none of them looks personal.
        var redacted = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportCanaries.Redactor(), WithRemote(facts));
        Assert.Contains("Handy-Meldung Gerät 1: E-INIT-TIMEOUT | Stufe init | Listener lan | vor 40 s", redacted.Text, StringComparison.Ordinal);
        Assert.Contains("Abweisungen: 5 (origin 4, busy 1)", redacted.Text, StringComparison.Ordinal);
    }

    [Fact]
    public void The_servers_refusals_win_over_the_status_and_none_leaves_them_out()
    {
        var at = ReportCanaries.Now;
        var counts = RemoteRefusalCodes.All.ToDictionary(c => c, _ => 0L);
        counts[RemoteRefusalCodes.Rate] = 7;
        var snapshot = new RemoteRefusalSnapshot(counts, new RemoteRefusal(RemoteRefusalCodes.Rate, RemoteRouteClasses.Ws, true, at), null, at);
        Assert.Equal(7, RemoteDiagnostics.From(DiagnosedStatus(), null, snapshot)["refusals"]!["total"]!.GetValue<long>());
        Assert.Equal(5, RemoteDiagnostics.From(DiagnosedStatus(), null)["refusals"]!["total"]!.GetValue<long>());
        var plain = RemoteDiagnostics.From(Status(), null);
        Assert.Null(plain["refusals"]);
        Assert.Null(plain["diagnosis"]);
        Assert.Null(plain["usb"]!["opened"]);
    }

    [Fact]
    public async Task New_remote_lines_write_only_known_values()
    {
        // Facts that reached the report some other way, with addresses, hosts, names and fragments in every new field.
        var facts = RemoteDiagnostics.From(Status(), Profile());
        facts["usb"]!["opened"] = new JsonObject { ["state"] = Host, ["ok"] = true, ["code"] = DocAddress, ["serial"] = Serial };
        facts["refusals"] = new JsonObject
        {
            ["total"] = 2, ["counts"] = new JsonObject { ["auth"] = 2, [Host] = 9 },
            ["last"] = new JsonObject { ["code"] = Fragment, ["route"] = "/" + Host, ["listener"] = DocAddress, ["at"] = "x", ["host"] = Host },
            ["documentServed"] = new JsonObject { ["loopback"] = Galaxy, ["lan"] = null },
        };
        facts["diagnosis"] = new JsonObject
        {
            ["running"] = true, ["lastRun"] = null, ["adapter"] = Adapter,
            ["checks"] = new JsonArray(new JsonObject
            {
                ["id"] = Host, ["state"] = Galaxy, ["code"] = DocAddress,
                ["params"] = new JsonObject { ["category"] = Host, ["count"] = DocAddress, ["listener"] = Fragment, ["name"] = Galaxy },
            }),
            ["phone"] = new JsonArray(new JsonObject { ["device"] = Galaxy, ["deviceId"] = DeviceId, ["name"] = Galaxy, ["code"] = Host, ["stage"] = DocAddress, ["listener"] = Fragment }),
        };
        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts));
        NoCanaryAtAll(report.Text);
        var lines = report.Text.Split('\n');
        Assert.Contains("USB-Öffnung: ? | Android ja | Code ?", lines);
        Assert.Contains("Abweisungen: 2 (auth 2)", lines);
        Assert.Contains("Letzte Abweisung: ? | Route ? | Listener ? | -", lines);
        Assert.Contains("Seite ausgeliefert: loopback -, lan -", lines);
        Assert.Contains("Prüfung ?: ? (?; category=other, listener=other, count=other)", lines);
        Assert.Contains("Handy-Meldung Gerät ?: ? | Stufe ? | Listener ? | -", lines);
    }

    [Fact]
    public async Task ReportListsAppCodesOnly()
    {
        // The EmberDeck app (Android app plan, lane L2): its state, its versions (app and WebView major) and its codes –
        // never the serial, the model or the device's name.
        var status = Status() with
        {
            Devices = [Device("1", "view", true, true) with { LastClient = "app 1.0.0 · WebView 124" }, Device("2", "control", false, false)],
            Usb = Status().Usb! with
            {
                Devices =
                [
                    new UsbDevice(Serial, "device", "Canary Model X", true, new AndroidAppState(AndroidAppStates.Failed, 2, 3, AndroidAppCodes.InstallRestricted) { InstalledName = "1.0.2", ShippedName = "1.0.3" }),
                    new UsbDevice(Serial + "C", "device", "Canary Model Y", true, new AndroidAppState(AndroidAppStates.Current, 3, 3, null) { InstalledName = "1.0.3", ShippedName = "1.0.3" }),
                    new UsbDevice(WirelessAdb, "wireless"),
                ],
            },
            Diagnostics = new RemoteDiagnosticsView(
                [RemoteDiagnosticCheck.Of(RemoteCheckIds.AppInstall, RemoteCheckStates.Fail, RemoteCheckCodes.AppInstallFailed, (RemoteCheckParams.AppCode, AndroidAppCodes.InstallRestricted))],
                false, ReportCanaries.Now.AddMinutes(-1), RemoteRefusalsView.From(null),
                [new RemotePhoneReport(DeviceId + "1", AndroidAppCodes.WebViewOld, RemotePhoneStages.Boot, "loopback", ReportCanaries.Now.AddSeconds(-20))]),
        };
        var facts = RemoteDiagnostics.From(status, Profile());
        var json = facts.ToJsonString();
        NoCanary(json);
        Assert.DoesNotContain("Canary Model", json, StringComparison.Ordinal);
        var apps = facts["usb"]!["apps"]!.AsArray();
        Assert.Equal(2, apps.Count);
        Assert.Equal("failed", apps[0]!["state"]!.GetValue<string>());
        Assert.Equal(AndroidAppCodes.InstallRestricted, apps[0]!["code"]!.GetValue<string>());
        Assert.Equal((2, 3, "1.0.2", "1.0.3"), (apps[0]!["installed"]!.GetValue<int>(), apps[0]!["shipped"]!.GetValue<int>(), apps[0]!["installedName"]!.GetValue<string>(), apps[0]!["shippedName"]!.GetValue<string>()));
        var clients = facts["devices"]!["apps"]!.AsArray();
        Assert.Equal(("1.0.0", "124"), (Assert.Single(clients)!["version"]!.GetValue<string>(), clients[0]!["webview"]!.GetValue<string>()));
        Assert.Equal(["code", "installed", "installedName", "shipped", "shippedName", "state"], apps[0]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));

        var report = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts));
        NoCanary(report.Text);
        Assert.DoesNotContain("Canary Model", report.Text, StringComparison.Ordinal);
        var lines = report.Text.Split('\n');
        Assert.Contains("EmberDeck-App am Kabel 1: failed | installiert 2 (1.0.2) | mitgeliefert 3 (1.0.3) | Code E-APP-INSTALL-RESTRICTED", lines);
        Assert.Contains("EmberDeck-App am Kabel 2: current | installiert 3 (1.0.3) | mitgeliefert 3 (1.0.3) | Code -", lines);
        Assert.Contains("EmberDeck-App gekoppelt: app 1.0.0, WebView 124", lines);
        Assert.Contains("Prüfung app-install: fail (app-install-failed; appCode=E-APP-INSTALL-RESTRICTED)", lines);
        Assert.Contains("Handy-Meldung Gerät 1: E-APP-WEBVIEW-OLD | Stufe boot | Listener loopback | vor 20 s", lines);
        var english = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts), english: true);
        Assert.Contains("EmberDeck app on the cable 1: failed | installed 2 (1.0.2) | shipped 3 (1.0.3) | Code E-APP-INSTALL-RESTRICTED", english.Text, StringComparison.Ordinal);

        // Anything else that reached these fields becomes "?" or "-": no name, address or serial gets through.
        facts["usb"]!["apps"] = new JsonArray(new JsonObject
        {
            ["state"] = Serial, ["installed"] = DeviceName, ["shipped"] = 3, ["installedName"] = Lan, ["shippedName"] = "1.0 " + Serial, ["code"] = Adapter, ["serial"] = Serial,
        });
        facts["devices"]!["apps"] = new JsonArray(new JsonObject { ["version"] = DeviceName, ["webview"] = Lan, ["name"] = DeviceName });
        var odd = await ReportCanaries.BuildAsync(ReportCanaries.Request(), ReportRedactor.None, WithRemote(facts));
        NoCanary(odd.Text);
        Assert.Contains("EmberDeck-App am Kabel 1: ? | installiert - (?) | mitgeliefert 3 (?) | Code ?", odd.Text.Split('\n'));
        Assert.Contains("EmberDeck-App gekoppelt: app ?, WebView ?", odd.Text.Split('\n'));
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
            Limit = sources.Limit, LogLines = sources.LogLines, Crash = sources.Crash, BrowserFailures = sources.BrowserFailures, Hangs = sources.Hangs, Perf = sources.Perf,
            Checks = sources.Checks, Rules = sources.Rules, HostBreadcrumbs = sources.HostBreadcrumbs, Install = sources.Install,
        };
    }
}
