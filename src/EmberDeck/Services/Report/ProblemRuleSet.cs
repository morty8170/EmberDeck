using static EmberDeck.Services.Report.ReportFacts;

namespace EmberDeck.Services.Report;

/// <summary>A text in both interface languages; a finding takes the one of the current language (Loc.T).</summary>
internal sealed record RuleText(string De, string En)
{
    public string Local => Loc.T(De, En);
}

/// <summary>The confidence of a rule: "sure" (the facts prove the cause), "likely" (the facts fit and it is the usual
/// cause), "possible" (worth a look, may be unrelated).</summary>
internal static class Certainty
{
    public const string Sure = "sure", Likely = "likely", Possible = "possible";
    public static readonly string[] All = [Sure, Likely, Possible];
}

/// <summary>
/// One known cause as data. <paramref name="Areas"/> are the "Problem melden" areas it belongs to (ReportCategories);
/// a <paramref name="General"/> rule applies in every area (Smart App Control, crashes). <paramref name="When"/> looks at
/// the facts and must not throw on missing fields (ProblemRules catches it anyway and then skips the rule). The fix names
/// one concrete step with the literal control; <paramref name="Action"/> opens a settings section (ids of the settings
/// dialog) or a guide below docs/, or is "Dienst starten" (ProblemRuleSet.StartService), <paramref name="Docs"/> is an existing guide and heading. <paramref name="Since"/> is
/// the version in which the limitation became known, where that is clear.
/// </summary>
internal sealed record ProblemRule(
    string Id, string[] Areas, bool General, string Confidence, Func<JsonObject, bool> When,
    RuleText Title, RuleText Explanation, RuleText Fix, FindingAction? Action = null, string? Docs = null, string? Since = null);

/// <summary>
/// The known causes of "Problem melden", taken from BUGS.md, docs/troubleshooting.md and the code that produces the
/// states. Facts (see ProblemRules) are the diagnostic report, "context" (crashes, browser failures, hangs, the
/// measurement), "checks" (CategoryChecks) and "user". Rules are honest about their certainty and stay quiet when a
/// fact is missing.
/// </summary>
internal static class ProblemRuleSet
{
    /// <summary>Section ids of the settings dialog (src/ui/src/dialogs/SettingsDialog.tsx) a fix may open.</summary>
    public static readonly string[] SettingsSections =
        ["themes", "appearance", "background", "layouts", "pages", "navigation", "shortcuts", "display", "hotkeys", "automation",
         "integrations", "agents", "ha", "weather", "notifications", "security", "help", "report"];

    private const string Start = ReportCategories.Start, Display = ReportCategories.Display, Widget = ReportCategories.Widget,
        SmartHome = ReportCategories.SmartHome, Agents = ReportCategories.Agents, Media = ReportCategories.Media,
        Sensors = ReportCategories.Sensors, Update = ReportCategories.Update, Performance = ReportCategories.Performance,
        Other = ReportCategories.Other;

    private static FindingAction Settings(string section) => new("settings", section);
    private static FindingAction Guide(string path) => new("docs", path);
    /// <summary>"Dienst starten" (sensor.startService, CpuSensorControl): the only action that is no place to open.</summary>
    internal static readonly FindingAction StartService = new("sensorService", "start");

    // Guides and headings the rules point to (checked against docs/ by the tests).
    private const string Troubleshooting = "docs/troubleshooting.md";
    private const string DocsStart = Troubleshooting + "#emberdeck-does-not-start";
    private const string DocsScreen = Troubleshooting + "#the-second-screen-is-not-used-or-not-found";
    private const string DocsTouch = Troubleshooting + "#touching-the-panel-controls-the-wrong-screen";
    private const string DocsNoData = Troubleshooting + "#a-widget-shows-no-data";
    private const string DocsCpu = Troubleshooting + "#cpu-temperature-or-fps-are-missing";
    private const string DocsHa = Troubleshooting + "#home-assistant-is-not-reachable";
    private const string DocsToken = Troubleshooting + "#a-token-key-or-secret-is-rejected";
    private const string DocsUpdate = Troubleshooting + "#updating-does-not-work";
    private const string DocsOnline = Troubleshooting + "#online-services-github-feeds-markets-steam-friends-spotify";
    private const string DocsDiscordFix = Troubleshooting + "#discord-is-not-connected";
    private const string DocsReport = Troubleshooting + "#reporting-a-problem";
    private const string DocsSac = "docs/windows-security.md#smart-app-control";
    private const string DocsProtections = "docs/windows-security.md#which-protection-does-what";
    private const string DocsSystem = "docs/getting-started.md#what-you-need";
    private const string DocsSensors = "docs/integrations.md#hardware-sensors";
    private const string DocsAgents = "docs/integrations.md#ai-coding-agents-codex-and-claude-code";
    private const string DocsDiscord = "docs/integrations.md#discord";
    private const string DocsGitHub = "docs/integrations.md#github";

    /* ---------------- fact helpers ---------------- */

    private static string? Known(string? state) => state is null or CategoryChecks.Unknown ? null : state;
    private static string? Check(JsonObject f, string path) => Known(Str(f, "checks." + path));
    private static IEnumerable<JsonObject> Parts(JsonObject f) => Objects(f, "security.components");
    /// <summary>A part of EmberDeck that Windows proved blocked, for a cause.</summary>
    private static bool Blocked(JsonObject f, Func<string?, bool> cause) => Parts(f).Any(p => Text(p["state"]) == "blocked" && cause(Text(p["cause"])));
    /// <summary>A part Windows blocks or may block (blocked or suspected), whatever the cause.</summary>
    private static bool Held(JsonObject f, string part) => Parts(f).Any(p => Text(p["id"]) == part && Text(p["state"]) is "blocked" or "suspected");
    private static string? Ha(JsonObject f) => Check(f, "integrations.ha") ?? Known(CategoryChecks.HaState(Str(f, "integrations.homeAssistant")));
    private static string? CpuIssue(JsonObject f) => Check(f, "sensors.cpuIssue") ?? (Str(f, "sensors.cpuTemperature") is { } hint ? CategoryChecks.CpuIssue(hint) : null);
    private static string? CpuService(JsonObject f) => Check(f, "sensors.cpuService") ?? (IsNot(f, "app.cpuSensorService") ? "absent" : null);
    private static string? Codex(JsonObject f) => Check(f, "integrations.codex") ?? Known(CategoryChecks.CodexState(Str(f, "integrations.codex")));
    private static string? Claude(JsonObject f) => Check(f, "integrations.claude") ?? Known(CategoryChecks.ClaudeState(Str(f, "integrations.claude.status")));
    private static bool AgentsOff(JsonObject f) => Is(f, "checks.integrations.agentsOff");
    private static string? WebView(JsonObject f) => Check(f, "webview.state") ?? (Str(f, "webview") is { } version ? Known(CategoryChecks.WebViewState(version).State) : null);
    private static int? WindowsBuild(JsonObject f) => int.TryParse(Str(f, "system.build")?.Split('.')[0], out var build) ? build : null;
    private static bool GraphicsFault(JsonObject f) => Str(f, "context.crash.faultModuleClass")?.StartsWith("graphics-", StringComparison.Ordinal) == true;
    private static bool ScalesDiffer(JsonObject f) => Is(f, "checks.display.scalesDiffer")
        || Objects(f, "monitors").Select(m => Number(m["scale"])).OfType<double>().Select(s => Math.Round(s, 2)).Distinct().Count() > 1;
    /// <summary>Log areas other rules already explain; a repeated error there is not reported twice.</summary>
    private static readonly HashSet<string> ExplainedLogAreas = ["spotify-pause", "home-assistant", "update-check", "update-attempt"];
    // DiscordConnection's own states as the diagnostic report keeps them (DiagnosticReport.DiscordMessages).
    internal const string DiscordAppMissing = "Discord-Anwendung in den Einstellungen unter Integrationen hinterlegen.";
    internal const string DiscordClosed = "Die lokale Discord-Verbindung ist momentan nicht erreichbar.";
    internal static readonly HashSet<string> DiscordRefused =
    [
        "Discord hat die Anwendung abgelehnt. Client-ID und Secret in den Einstellungen prüfen.", "Discord meldet keinen gültigen Zugang.",
        "Client Secret der Discord-Anwendung fehlt. In den Einstellungen unter Integrationen ergänzen.", "Client Secret fehlt oder ist ungültig.",
    ];
    private static bool DiscordShown(JsonObject f) => Widgets(f, "discord") > 0 || Dock(f, "discord");

    /* ---------------- the rules ---------------- */

    public static readonly ProblemRule[] All =
    [
        // ---- Windows and the system ----
        new("SYS-SAC", [Start, Update, Sensors], true, Certainty.Sure,
            f => Blocked(f, cause => cause == "smartAppControl"),
            new("Smart App Control blockiert Teile von EmberDeck", "Smart App Control blocks parts of EmberDeck"),
            new("Windows lässt unsignierte EmberDeck-Dateien nicht starten (Fehler 4551), zum Beispiel einen Neustart, den CPU-Sensordienst oder Updates. Ein schon offenes Fenster läuft weiter.",
                "Windows does not let unsigned EmberDeck files start (error 4551), for example a restart, the CPU sensor service or updates. A window that is already open keeps working."),
            new("Unter Einstellungen → Sicherheit & Kompatibilität nachsehen, welche Teile betroffen sind; „Windows-Sicherheit öffnen“ führt zur Einstellung. Ob du Smart App Control änderst, entscheidest du.",
                "Open Settings → Security & compatibility to see which parts are affected; “Open Windows Security” leads to the setting. Whether you change Smart App Control is your decision."),
            Settings("security"), DocsSac),

        new("SYS-POLICY", [Start, Update, Sensors], true, Certainty.Sure,
            f => Blocked(f, cause => cause is "appControl" or "appLocker"),
            new("Eine Windows-Richtlinie blockiert Teile von EmberDeck", "A Windows policy blocks parts of EmberDeck"),
            new("App Control oder AppLocker lässt einzelne EmberDeck-Dateien nicht starten. Solche Richtlinien setzt meist eine Organisation (Arbeits- oder Schul-PC).",
                "App Control or AppLocker does not let some EmberDeck files start. Such policies are usually set by an organisation (work or school PC)."),
            new("Unter Einstellungen → Sicherheit & Kompatibilität die betroffenen Teile ansehen und für eine Ausnahme die IT-Abteilung fragen.",
                "Look at the affected parts under Settings → Security & compatibility and ask your IT department for an exception."),
            Settings("security"), DocsProtections),

        new("SYS-SAC-RISK", [Start, Update], false, Certainty.Possible,
            f => Str(f, "security.smartAppControl.state") is "on" or "evaluation" && Str(f, "security.signature.state") is "notSigned" or "untrusted"
                 && !Parts(f).Any(p => Text(p["state"]) == "blocked"),
            new("Smart App Control kann EmberDeck blockieren", "Smart App Control may block EmberDeck"),
            new("Smart App Control ist an oder in der Auswertung, und diese Kopie ist nicht signiert. Eine Blockade ist bisher nicht belegt, aber ein Neustart, Updates und der CPU-Sensordienst können betroffen sein.",
                "Smart App Control is on or evaluating, and this copy is not signed. No block is proven so far, but a restart, updates and the CPU sensor service can be affected."),
            new("Unter Einstellungen → Sicherheit & Kompatibilität „Erneut prüfen“ wählen; die Seite zeigt nur belegte Blockaden als bestätigt.",
                "Choose “Check again” under Settings → Security & compatibility; the page shows only proven blocks as confirmed."),
            Settings("security"), DocsSac),

        new("SYS-ARM", [Start], true, Certainty.Sure,
            f => Str(f, "system.osArchitecture") == "Arm64",
            new("Windows auf ARM wird nicht unterstützt", "Windows on ARM is not supported"),
            new("EmberDeck ist nur für x64 gebaut. Unter der Emulation lädt der Treiber für die CPU-Temperatur nicht, der Rest ist ungetestet.",
                "EmberDeck is built for x64 only. Under emulation the CPU temperature driver cannot load, and the rest is untested."),
            new("EmberDeck auf einem PC mit x64-Prozessor (Intel oder AMD) nutzen; Fehler auf ARM können derzeit nicht behoben werden.",
                "Use EmberDeck on a PC with an x64 processor (Intel or AMD); problems on ARM cannot be fixed at the moment."),
            Guide(DocsSystem), DocsSystem),

        new("WV-OLD", [Start, Display, Widget, Performance], false, Certainty.Possible,
            f => WebView(f) == "old",
            new("Sehr alte WebView2-Laufzeit", "Very old WebView2 runtime"),
            new("Die Oberfläche läuft in Microsofts WebView2, und diese Version ist über zwei Jahre alt. Normalerweise aktualisiert sie sich mit Microsoft Edge von selbst, auf manchen verwalteten PCs nicht.",
                "The interface runs in Microsoft's WebView2, and this version is more than two years old. It normally updates itself with Microsoft Edge, but not on some managed PCs."),
            new("Windows Update ausführen oder die Microsoft Edge WebView2 Runtime von Microsofts Seite neu installieren und EmberDeck neu starten.",
                "Run Windows Update or reinstall the Microsoft Edge WebView2 Runtime from Microsoft's page, then restart EmberDeck."),
            Guide(DocsStart), DocsStart),

        new("DISK-LOW", [Start, Performance], true, Certainty.Likely,
            f => Is(f, "checks.system.dataDriveLow"),
            new("Kaum Platz auf dem Datenlaufwerk", "Hardly any space on the data drive"),
            new("Auf dem Laufwerk mit EmberDecks Datenordner ist weniger als 1 GB frei. Profil, Sicherungen und Protokoll lassen sich dann womöglich nicht speichern.",
                "Less than 1 GB is free on the drive with EmberDeck's data folder. Profile, backups and the log may then not be saved."),
            new("Auf diesem Laufwerk Platz schaffen, zum Beispiel unter Windows-Einstellungen → System → Speicher.",
                "Free up space on this drive, for example under Windows Settings → System → Storage.")),

        // ---- Crashes, hangs, the log ----
        new("CRASH-POWER", [Start, Other], true, Certainty.Sure,
            f => Is(f, "context.crash.powerLoss"),
            new("Windows ist unerwartet ausgegangen", "Windows shut down unexpectedly"),
            new("Windows selbst wurde unerwartet beendet (Stromausfall, Reset oder hartes Ausschalten). Das war nicht EmberDeck.",
                "Windows itself ended unexpectedly (power cut, reset or hard switch-off). That was not EmberDeck."),
            new("War es ein Stromausfall oder bewusstes Ausschalten, ist nichts zu tun. Passiert es öfter ohne Grund, liegt die Ursache bei Windows, Treibern oder der Stromversorgung.",
                "If it was a power cut or a deliberate switch-off, there is nothing to do. If it happens often without a reason, the cause lies with Windows, drivers or the power supply.")),

        new("GPU-CRASH", [Display, Performance, Start], true, Certainty.Likely,
            f => (Num(f, "context.processFailures.gpu") ?? 0) >= 1 || GraphicsFault(f),
            new("Grafikprozess abgestürzt", "Graphics process crashed"),
            new("Der Grafikprozess der Oberfläche (WebView2) oder ein Modul des Grafiktreibers ist abgestürzt. Häufigste Ursache ist der Grafiktreiber.",
                "The interface's graphics process (WebView2) or a module of the graphics driver crashed. The most common cause is the graphics driver."),
            new("Den Grafiktreiber von der Seite des Herstellers (AMD, NVIDIA oder Intel) aktualisieren und den PC neu starten.",
                "Update the graphics driver from the maker's website (AMD, NVIDIA or Intel) and restart the PC.")),

        new("CRASH-LAST", [Start, Other], true, Certainty.Likely,
            f => (Num(f, "context.crash.appCrashes") ?? 0) + (Num(f, "context.crash.runtimeErrors") ?? 0) >= 1 && !Is(f, "context.crash.powerLoss") && !GraphicsFault(f),
            new("EmberDeck ist abgestürzt", "EmberDeck crashed"),
            new("Windows hat kürzlich einen Absturz von EmberDeck oder seiner Oberfläche aufgezeichnet. Der Bericht enthält Fehlerart, Code und betroffenes Modul, keine Inhalte.",
                "Windows recently recorded a crash of EmberDeck or its interface. The report holds the kind of error, its code and the module, no contents."),
            new("Auf die neueste Version aktualisieren und diesen Bericht senden, am besten mit den Schritten davor.",
                "Update to the latest version and send this report, ideally with the steps that led to it."),
            Guide(DocsReport), DocsReport),

        new("HANG-UI", [Performance], true, Certainty.Likely,
            f => (Num(f, "context.hangs.count") ?? 0) >= 1,
            new("Oberfläche hat zeitweise nicht reagiert", "The interface stopped responding at times"),
            new("In dieser Sitzung hat die Oberfläche mindestens einmal fünf Sekunden oder länger nicht reagiert. Der Bericht enthält Anzahl und längste Dauer.",
                "In this session the interface did not respond for five seconds or longer at least once. The report holds the count and the longest duration."),
            new("Diesen Bericht senden und dazuschreiben, was gerade lief (Widget, Ansicht, Spiel). Kommt es wieder vor, EmberDeck neu starten.",
                "Send this report and add what was going on (widget, view, game). If it keeps happening, restart EmberDeck."),
            Guide(DocsReport), DocsReport),

        new("ERR-REPEAT", [Other, Performance], true, Certainty.Possible,
            f => RecentLog(f, area => !ExplainedLogAreas.Contains(area), TimeSpan.FromHours(24), 50).Any(),
            new("Ein Fehler wiederholt sich oft", "An error repeats often"),
            new("Das Protokoll zeigt denselben Fehler in den letzten 24 Stunden sehr oft. Bereich, Art und Anzahl stehen im Bericht, ohne Inhalte.",
                "The log shows the same error very often in the last 24 hours. Area, kind and count are in the report, without contents."),
            new("EmberDeck über sein Symbol im Infobereich beenden und neu starten. Kommt der Fehler wieder, diesen Bericht senden.",
                "Quit EmberDeck from its icon in the notification area and start it again. If the error comes back, send this report."),
            Guide(DocsReport), DocsReport),

        new("PERF-MOTION", [Performance], false, Certainty.Possible,
            f => Num(f, "context.perf.cpuPercent") >= 10 && IsNot(f, "profile.reducedMotion"),
            new("Bewegte Darstellung kostet Leistung", "Motion costs performance"),
            new("EmberDeck brauchte beim Messen ein Zehntel der gesamten CPU oder mehr, und bewegte Themes und Hintergründe sind an.",
                "EmberDeck used a tenth of the whole CPU or more during the measurement, and moving themes and backgrounds are on."),
            new("Unter Einstellungen → Darstellung „Bewegung reduzieren“ einschalten und prüfen, ob es besser wird.",
                "Turn on “Reduce motion” under Settings → Appearance and check whether it gets better."),
            Settings("appearance")),

        // ---- Screens and touch ----
        new("DSP-MISSING", [Display, Start], false, Certainty.Sure,
            f => Check(f, "display.assigned") == "missing",
            new("Gewählter Bildschirm nicht gefunden", "Chosen screen not found"),
            new("Der in den Einstellungen gewählte Bildschirm ist gerade nicht angeschlossen oder nicht erweitert. EmberDeck wartet dann im Infobereich neben der Uhr.",
                "The screen chosen in the settings is not connected right now or not extended. EmberDeck then waits in the notification area next to the clock."),
            new("Das Panel anschließen und in Windows unter Einstellungen → System → Anzeige „Diese Anzeigen erweitern“ wählen, oder unter Einstellungen → Anzeige & Geräte einen anderen Bildschirm wählen.",
                "Connect the panel and choose “Extend these displays” in Windows Settings → System → Display, or choose another screen under Settings → Display & devices."),
            Settings("display"), DocsScreen),

        new("TOUCH-MAP", [Display], false, Certainty.Likely,
            f => Check(f, "display.touch") == "elsewhere",
            new("Touch landet auf einem anderen Bildschirm", "Touch lands on another screen"),
            new("Windows ordnet den Touch einem anderen Bildschirm zu als dem, auf dem EmberDeck läuft. Antippen auf dem Panel wirkt dann dort.",
                "Windows assigns the touch to another screen than the one EmberDeck runs on. Taps on the panel then act there."),
            new("Einstellungen → Hilfe & Info → „Touch dem Bildschirm zuordnen“ wählen, den Bildschirm mit dem Text antippen und auf den anderen Bildschirmen Enter drücken.",
                "Choose Settings → Help & info → “Assign touch to the screen”, touch the screen that shows the text and press Enter on the other screens."),
            Settings("help"), DocsTouch),

        new("DSP-SCALE", [Display], false, Certainty.Possible,
            ScalesDiffer,
            new("Bildschirme mit unterschiedlicher Skalierung", "Screens with different scaling"),
            new("Die Bildschirme haben unterschiedliche Windows-Skalierung. EmberDeck richtet sich danach neu aus, das ist aber nur auf wenigen Kombinationen geprüft; ein abgeschnittenes oder verschobenes Deck kann daher kommen.",
                "The screens use different Windows scaling. EmberDeck adjusts itself to it, but this was only checked on a few combinations; a cut-off or shifted deck can come from it."),
            new("Auf die neueste Version aktualisieren. Bleibt das Deck abgeschnitten, beiden Bildschirmen in Windows unter Einstellungen → System → Anzeige → Skalierung denselben Wert geben und diesen Bericht senden.",
                "Update to the latest version. If the deck stays cut off, give both screens the same value in Windows Settings → System → Display → Scale and send this report."),
            Guide(DocsScreen), DocsScreen),

        // ---- Sensors ----
        new("SENS-AMD-RANGE", [Sensors, Widget], false, Certainty.Sure,
            f => CpuIssue(f) == "implausible",
            new("CPU-Sensor meldet einen unmöglichen Wert", "CPU sensor reports an impossible value"),
            new("Der CPU-Sensordienst liefert einen Wert, den kein laufender Prozessor haben kann (unter 1 °C oder über 125 °C, gesehen als 0 °C bei AMD Ryzen). EmberDeck zeigt die Temperatur deshalb nicht an.",
                "The CPU sensor service delivers a value no running processor can have (below 1 °C or above 125 °C, seen as 0 °C on AMD Ryzen). EmberDeck therefore shows no temperature."),
            new("Diesen Bericht senden und das Prozessormodell dazuschreiben; die AMD-Auslesung ist neu und noch nicht auf echten AMD-Prozessoren geprüft.",
                "Send this report and add your processor model; the AMD reading is new and not yet checked on real AMD processors."),
            Guide(DocsCpu), DocsCpu),

        new("SENS-AMD-OLD", [Sensors, Widget], false, Certainty.Sure,
            f => CpuIssue(f) == "unsupported" && Str(f, "system.cpuMaker") == "AMD",
            new("Älterer AMD-Prozessor: keine CPU-Temperatur", "Older AMD processor: no CPU temperature"),
            new("Der EmberDeck-Dienst liest die CPU-Temperatur bei Intel und bei AMD ab Zen (Ryzen, Threadripper, EPYC). Ältere AMD-Prozessoren werden nicht gelesen.",
                "The EmberDeck service reads the CPU temperature on Intel and on AMD from Zen (Ryzen, Threadripper, EPYC). Older AMD processors are not read."),
            new("Nichts zu tun: Die übrigen Sensoren (Auslastung, Grafikkarte, Arbeitsspeicher) funktionieren weiter.",
                "Nothing to do: the other sensors (load, graphics card, memory) keep working."),
            Guide(DocsCpu), DocsCpu),

        new("SENS-PAWNIO", [Sensors, Widget], false, Certainty.Sure,
            f => CpuIssue(f) == "pawnio",
            new("Treiber PawnIO fehlt", "PawnIO driver is missing"),
            new("Der CPU-Sensordienst braucht den Treiber PawnIO, um die CPU-Temperatur zu lesen, und er ist nicht installiert.",
                "The CPU sensor service needs the PawnIO driver to read the CPU temperature, and it is not installed."),
            new("Das Setup erneut ausführen (für alle Benutzer) und „Treiber für die CPU-Temperatur mitinstallieren“ eingeschaltet lassen.",
                "Run the setup again (for all users) and leave “Also install the driver for the CPU temperature” switched on."),
            Guide(DocsCpu), DocsCpu),

        new("SENS-CPU-SERVICE", [Sensors, Widget], false, Certainty.Likely,
            f => CpuIssue(f) is "noSample" or "stale" or "unreadable" or "serviceMissing" && CpuService(f) == "absent" && !IsNot(f, "checks.sensors.cpuSupported"),
            new("CPU-Sensordienst ist nicht installiert", "CPU sensor service is not installed"),
            new("Die CPU-Temperatur liest der EmberDeck-Dienst, den nur die Installation für alle Benutzer einrichtet. Bei „Nur für mich“ bleibt sie leer.",
                "The CPU temperature is read by the EmberDeck service, which only the installation for all users sets up. With “Just for me” it stays empty."),
            new("EmberDeck deinstallieren (deine Daten bleiben) und das Setup für alle Benutzer ausführen.",
                "Uninstall EmberDeck (your data stays) and run the setup for all users."),
            Guide(DocsCpu), DocsCpu),

        new("SENS-CPU-STOPPED", [Sensors, Widget], false, Certainty.Likely,
            f => (CpuIssue(f) == "serviceStopped" || CpuIssue(f) is "noSample" or "stale" && CpuService(f) == "stopped") && !Held(f, "cpuSensor"),
            new("CPU-Sensordienst läuft nicht", "CPU sensor service is not running"),
            new("Der EmberDeck-Dienst für die CPU-Temperatur ist installiert, aber gestoppt (zum Beispiel nach einem Update); deshalb fehlt der Wert.",
                "The EmberDeck service for the CPU temperature is installed but stopped (for example after an update), so the value is missing."),
            new("„Dienst starten“ wählen und die Windows-Abfrage bestätigen. Startet er nicht, das Setup erneut ausführen; es repariert die Installation, deine Daten bleiben.",
                "Choose “Start service” and confirm the Windows prompt. If it does not start, run the setup again; it repairs the installation and your data stays."),
            StartService, DocsCpu),

        new("SENS-DRIVE-ADMIN", [Sensors, Widget], false, Certainty.Possible,
            f => Widgets(f, "storage") > 0 && IsNot(f, "checks.system.admin") && WindowsBuild(f) < 22000,
            new("SATA-Laufwerke ohne Temperatur unter Windows 10", "SATA drives without a temperature on Windows 10"),
            new("Windows 10 gibt die Temperatur von SATA-Laufwerken nur Programmen mit Administratorrechten. NVMe-Laufwerke und alle anderen Angaben kommen auch so.",
                "Windows 10 gives the temperature of SATA drives only to programs with administrator rights. NVMe drives and everything else work anyway."),
            new("Unter Windows 11 erscheint die Temperatur von selbst. Unter Windows 10 nur bei Bedarf: EmberDeck mit Rechtsklick → „Als Administrator ausführen“ starten.",
                "On Windows 11 the temperature appears by itself. On Windows 10 only if you need it: start EmberDeck with right-click → “Run as administrator”."),
            Guide(DocsSensors), DocsSensors),

        // ---- Home Assistant ----
        new("HA-TOKEN", [SmartHome, Widget], false, Certainty.Sure,
            f => Ha(f) is "tokenInvalid" or "authFailed" or "tokenMissing",
            new("Home Assistant lehnt den Token ab", "Home Assistant refuses the token"),
            new("Der gespeicherte Zugangstoken fehlt, ist ungültig oder gehört zu einem anderen Benutzer. Nach einer Ablehnung versucht EmberDeck es nicht weiter, weil Home Assistant sonst diesen PC sperren kann.",
                "The saved access token is missing, invalid or belongs to another user. After a refusal EmberDeck stops trying, because Home Assistant could otherwise block this PC."),
            new("In Home Assistant unter Profil → Sicherheit einen neuen langlebigen Zugangstoken erstellen, unter Einstellungen → Home Assistant eintragen und „Verbindung speichern“ wählen.",
                "In Home Assistant create a new long-lived access token under Profile → Security, enter it under Settings → Home Assistant and choose “Save connection”."),
            Settings("ha"), DocsToken),

        new("HA-CERT", [SmartHome, Widget], false, Certainty.Sure,
            f => Ha(f) is "certificateUntrusted" or "certificateChanged",
            new("Zertifikat von Home Assistant nicht bestätigt", "Home Assistant's certificate is not confirmed"),
            new("Windows vertraut dem HTTPS-Zertifikat von Home Assistant nicht (zum Beispiel selbst signiert), oder es hat sich seit deiner Bestätigung geändert.",
                "Windows does not trust Home Assistant's HTTPS certificate (for example self-signed), or it changed since you confirmed it."),
            new("Unter Einstellungen → Home Assistant „Zertifikat prüfen“ wählen, den Fingerabdruck mit dem im Browser vergleichen und nur bei Übereinstimmung „Diesem Zertifikat vertrauen“ wählen.",
                "Under Settings → Home Assistant choose “Check certificate”, compare the fingerprint with the one your browser shows and choose “Trust this certificate” only if it matches."),
            Settings("ha"), DocsHa),

        new("HA-CONFIG", [SmartHome, Widget], false, Certainty.Sure,
            f => Ha(f) == "configBroken",
            new("Home-Assistant-Einstellungen beschädigt", "Home Assistant settings damaged"),
            new("Die gespeicherten Home-Assistant-Einstellungen ließen sich nicht lesen, zum Beispiel nach einem Stromausfall. EmberDeck hat sie als home-assistant.json.broken im Datenordner aufbewahrt.",
                "The saved Home Assistant settings could not be read, for example after a power cut. EmberDeck kept them as home-assistant.json.broken in the data folder."),
            new("Adresse und Token unter Einstellungen → Home Assistant neu eintragen und „Verbindung speichern“ wählen.",
                "Enter address and token again under Settings → Home Assistant and choose “Save connection”."),
            Settings("ha"), DocsHa),

        new("HA-SUBSCRIBE", [SmartHome, Widget], false, Certainty.Likely,
            f => Ha(f) == "subscriptionRefused",
            new("Home Assistant nimmt die Live-Aktualisierung nicht an", "Home Assistant does not accept the live updates"),
            new("EmberDeck meldet sich an, aber Home Assistant lehnt das Abonnement der Zustände ab; dann verbindet sich EmberDeck immer wieder neu und Schalter zeigen zwischendurch „nicht verbunden“. Bis Version 0.26.0 lag das an EmberDeck selbst.",
                "EmberDeck signs in, but Home Assistant refuses the subscription to the states; EmberDeck then keeps connecting again and switches show “not connected” in between. Up to version 0.26.0 this was EmberDeck's own fault."),
            new("EmberDeck auf die neueste Version aktualisieren (Einstellungen → Hilfe & Info → Updates). Bleibt es danach, den Bericht im Discord-Forum teilen: das Protokoll nennt Home Assistants Fehlercode.",
                "Update EmberDeck to the latest version (Settings → Help & info → Updates). If it stays, share the report in the Discord forum: the log names Home Assistant's error code."),
            Settings("help"), DocsHa),

        new("HA-UNREACHABLE", [SmartHome, Widget], false, Certainty.Sure,
            f => Ha(f) is { } state && CategoryChecks.HaUnreachable.Contains(state),
            new("Home Assistant ist nicht erreichbar", "Home Assistant is not reachable"),
            new("EmberDeck erreicht Home Assistant unter der gespeicherten Adresse nicht: Adresse, Port, Netzwerk oder Home Assistant selbst.",
                "EmberDeck cannot reach Home Assistant at the saved address: address, port, network or Home Assistant itself."),
            new("Die Adresse aus Einstellungen → Home Assistant im Browser dieses PCs öffnen. Klappt das nicht, die Adresse mit Port prüfen (zum Beispiel http://homeassistant.local:8123) oder die IP-Adresse eintragen.",
                "Open the address from Settings → Home Assistant in a browser on this PC. If that fails, check the address including the port (for example http://homeassistant.local:8123) or use the IP address."),
            Settings("ha"), DocsHa),

        // ---- AI agents ----
        new("AI-OFF", [Agents], false, Certainty.Sure,
            AgentsOff,
            new("KI-Agenten in dieser Kopie abgeschaltet", "AI agents switched off in this copy"),
            new("EmberDeck wurde mit dem Startparameter --no-agents gestartet; Codex und Claude Code werden dann nie verbunden.",
                "EmberDeck was started with the start parameter --no-agents; Codex and Claude Code are then never connected."),
            new("EmberDeck ohne --no-agents starten, zum Beispiel über das Startmenü.",
                "Start EmberDeck without --no-agents, for example from the Start menu."),
            Guide(DocsAgents), DocsAgents),

        new("AI-CLAUDE-LOGIN", [Agents], false, Certainty.Likely,
            f => Is(f, "integrations.claude.installed") && Claude(f) == "signedOut" && !AgentsOff(f),
            new("Claude Code CLI nicht angemeldet", "Claude Code CLI not signed in"),
            new("Die Kommandozeile von Claude Code ist installiert, aber nicht angemeldet. Die Claude-Desktop-App teilt ihre Anmeldung nicht mit der CLI.",
                "The Claude Code command line is installed but not signed in. The Claude desktop app does not share its sign-in with the CLI."),
            new("Einstellungen → KI-Agenten öffnen und dort bei Claude Code anmelden.",
                "Open Settings → AI agents and sign in to Claude Code there."),
            Settings("agents"), DocsAgents),

        new("AI-CLAUDE-CLI", [Agents], false, Certainty.Possible,
            f => IsNot(f, "integrations.claude.installed") && !AgentsOff(f),
            new("Claude Code CLI nicht gefunden", "Claude Code CLI not found"),
            new("EmberDeck findet die Kommandozeile von Claude Code nicht. Ohne sie bleiben Claude-Sitzungen, Freigaben und Limits leer; die Claude-Desktop-App allein reicht nicht.",
                "EmberDeck does not find the Claude Code command line. Without it, Claude sessions, approvals and limits stay empty; the Claude desktop app alone is not enough."),
            new("Wenn du Claude Code nutzt: Einstellungen → KI-Agenten öffnen, dort lässt es sich installieren und anmelden.",
                "If you use Claude Code: open Settings → AI agents, where you can install it and sign in."),
            Settings("agents"), DocsAgents),

        new("AI-CODEX-CLI", [Agents], false, Certainty.Possible,
            f => Check(f, "integrations.codexCli") == "missing" && Codex(f) is not ("connected" or "paused") && !AgentsOff(f),
            new("Codex CLI nicht gefunden", "Codex CLI not found"),
            new("EmberDeck findet die Codex-Kommandozeile weder im PATH noch dort, wo der offizielle Installer, npm oder die Paketverwaltung von Windows sie ablegt; Codex bleibt dann „Nicht installiert“.",
                "EmberDeck finds the Codex command line neither on the PATH nor where the official installer, npm or Windows' package manager puts it; Codex then stays “Not installed”."),
            new("Wenn du Codex nutzt: Einstellungen → KI-Agenten öffnen, dort lässt es sich installieren und mit deinem ChatGPT-Konto anmelden.",
                "If you use Codex: open Settings → AI agents, where you can install it and sign in with your ChatGPT account."),
            Settings("agents"), DocsAgents),

        new("AI-CODEX-LOGIN", [Agents], false, Certainty.Likely,
            f => Codex(f) is "signedOut" or "otherAccount" && !AgentsOff(f),
            new("Codex nicht mit ChatGPT angemeldet", "Codex not signed in with ChatGPT"),
            new("Codex ist installiert, aber nicht mit einem ChatGPT-Konto angemeldet. EmberDeck startet Aufgaben nur mit dieser Anmeldung, nie über eine API-Abrechnung.",
                "Codex is installed but not signed in with a ChatGPT account. EmberDeck starts tasks only with that sign-in, never with API billing."),
            new("Einstellungen → KI-Agenten öffnen und dort bei Codex mit ChatGPT anmelden.",
                "Open Settings → AI agents and sign in to Codex with ChatGPT there."),
            Settings("agents"), DocsAgents),

        // ---- Media and online services ----
        new("SPOT-PAUSE", [Media, Widget], false, Certainty.Likely,
            f => (Check(f, "integrations.spotifyPause") == "recent" || RecentLog(f, area => area == "spotify-pause", TimeSpan.FromHours(24)).Any())
                 && Check(f, "integrations.spotify") != "off",
            new("Spotify hat eine Pause verlangt", "Spotify asked for a break"),
            new("Spotify begrenzt, wie oft eine App im Entwicklungsmodus Teile der Bibliothek lesen darf (Lieblingssongs, zuletzt gehört, das Herz), und sperrt sie dann manchmal für Stunden. Wiedergabe, Warteschlange, Playlists und Geräte laufen weiter.",
                "Spotify limits how often an app in development mode may read parts of the library (liked songs, recently played, the heart) and then sometimes blocks them for hours. Playback, the queue, playlists and devices keep working."),
            new("Abwarten: Die Bibliothek zeigt, bis wann die Pause dauert, und EmberDeck fragt danach von selbst wieder. Früheres Nachfragen verlängert sie nur.",
                "Wait: the library shows until when the break lasts, and EmberDeck asks again by itself afterwards. Asking earlier only makes it longer."),
            Guide(DocsOnline), DocsOnline),

        new("MEDIA-ERROR", [Media, Widget], false, Certainty.Likely,
            f => Str(f, "media.error") is { Length: > 0 },
            new("Windows-Mediensteuerung antwortet nicht", "Windows media control does not respond"),
            new("Die Mediensteuerung von Windows hat mehrmals nicht oder zu spät geantwortet. Das passiert, wenn ein Player hängt.",
                "Windows media control did not answer, or too late, several times. This happens when a player hangs."),
            new("Den Player (zum Beispiel Spotify) schließen und wieder öffnen.",
                "Close the player (for example Spotify) and open it again.")),

        new("MEDIA-NONE", [Media], false, Certainty.Possible,
            f => IsNot(f, "media.available") && Str(f, "media.error") is null,
            new("Kein Player meldet sich bei Windows", "No player reports to Windows"),
            new("Die Mediensteuerung zeigt nur Player, die sich bei Windows melden (die meisten Musik-Apps und Browser). Gerade meldet sich keiner.",
                "Media control only shows players that report to Windows (most music apps and browsers). None does right now."),
            new("Die Wiedergabe im Player einmal starten. Erscheint er dann nicht, unterstützt er die Windows-Mediensteuerung nicht.",
                "Start playback in the player once. If it still does not appear, it does not support Windows media controls."),
            Guide(DocsNoData), DocsNoData),

        new("DC-APP", [Widget, Media], false, Certainty.Likely,
            f => DiscordShown(f) && !Is(f, "integrations.discord.ready")
                 && (IsNot(f, "checks.integrations.discordApp") || Str(f, "integrations.discord.message") == DiscordAppMissing),
            new("Discord braucht eine eigene Anwendung", "Discord needs your own application"),
            new("Discord öffnet seine lokale Schnittstelle nur für eigene oder freigegebene Anwendungen. Ohne eigene Discord-Anwendung zeigt EmberDeck keinen Sprachkanal, keine Stummschaltung und keine Teilnehmer.",
                "Discord opens its local interface only to own or approved applications. Without your own Discord application EmberDeck shows no voice channel, mute state or participants."),
            new("Im Discord Developer Portal mit demselben Konto eine Anwendung anlegen und Client-ID und Client Secret unter Einstellungen → Integrationen → Discord-Anwendung eintragen.",
                "Create an application in the Discord Developer Portal with the same account and enter its Client ID and Client Secret under Settings → Integrations → Discord application."),
            Settings("integrations"), DocsDiscord),

        new("DC-REJECTED", [Widget, Media], false, Certainty.Sure,
            f => Str(f, "integrations.discord.message") is { } message && DiscordRefused.Contains(message) && !Is(f, "integrations.discord.ready"),
            new("Discord lehnt die Anwendung ab", "Discord refuses the application"),
            new("Client-ID oder Client Secret der eigenen Discord-Anwendung fehlen oder stimmen nicht, oder Discord hat die Anwendung gesperrt.",
                "The Client ID or Client Secret of your Discord application is missing or wrong, or Discord suspended the application."),
            new("Unter Einstellungen → Integrationen → Discord-Anwendung die Client-ID und ein neu erzeugtes Client Secret eintragen; die Anwendung muss zu dem Konto gehören, das in Discord angemeldet ist.",
                "Enter the Client ID and a newly reset Client Secret under Settings → Integrations → Discord application; the application must belong to the account signed in to Discord."),
            Settings("integrations"), DocsDiscordFix),

        new("DC-OFFLINE", [Widget, Media], false, Certainty.Likely,
            f => DiscordShown(f) && Str(f, "integrations.discord.message") == DiscordClosed && !Is(f, "integrations.discord.ready"),
            new("Discord-App nicht erreichbar", "Discord app not reachable"),
            new("EmberDeck findet die Discord-Desktop-App auf diesem PC nicht; sie ist geschlossen oder startet gerade.",
                "EmberDeck does not find the Discord desktop app on this PC; it is closed or still starting."),
            new("Die Discord-Desktop-App starten und angemeldet lassen; EmberDeck verbindet sich innerhalb von 30 Sekunden von selbst.",
                "Start the Discord desktop app and stay signed in; EmberDeck connects by itself within 30 seconds."),
            Guide(DocsDiscord), DocsDiscord),

        new("GH-LIMIT", [Widget], false, Certainty.Possible,
            f => Widgets(f, "github") > 0 && IsNot(f, "checks.integrations.githubToken") && (Num(f, "checks.integrations.githubRemaining") is not { } left || left <= 5),
            new("GitHub ohne Token: 60 Anfragen pro Stunde", "GitHub without a token: 60 requests per hour"),
            new("Ohne Token erlaubt GitHub 60 Anfragen pro Stunde für die ganze Internetverbindung. Mehrere Repositorys mit kurzen Abständen erreichen das Limit; das Widget zeigt dann die letzten Werte.",
                "Without a token GitHub allows 60 requests per hour for the whole internet connection. Several repositories with short intervals reach the limit; the widget then shows the last values."),
            new("Einen längeren Abstand oder weniger Repositorys wählen, oder unter Einstellungen → Integrationen → GitHub-Token einen Token speichern (5.000 Anfragen pro Stunde).",
                "Choose a longer interval or fewer repositories, or save a token under Settings → Integrations → GitHub token (5,000 requests per hour)."),
            Settings("integrations"), DocsGitHub),

        // ---- Updates ----
        new("UPD-HALF", [Update, Start], false, Certainty.Sure,
            f => Is(f, "checks.update.failedAttempt"),
            new("Ein Update ist nicht angekommen", "An update did not arrive"),
            new("Ein Update auf eine neuere Version wurde gestartet, aber nicht fertig installiert. Diese Version läuft weiter, deine Daten sind unberührt.",
                "An update to a newer version was started but not finished. This version keeps running and your data is untouched."),
            new("Unter Einstellungen → Hilfe & Info → Updates „Jetzt aktualisieren“ wählen; das nutzt den aufbewahrten Installer. Alternativ das Setup erneut ausführen.",
                "Choose “Update now” under Settings → Help & info → Updates; it uses the kept installer. Or run the setup again."),
            Settings("help"), DocsUpdate),

        new("UPD-COPY", [Update], false, Certainty.Sure,
            f => Is(f, "app.portable") || Is(f, "app.isolated"),
            new("Diese Kopie aktualisiert sich nicht selbst", "This copy does not update itself"),
            new("Portable Kopien und Kopien mit eigenem Datenordner (--data-dir) zeigen neue Versionen nur an.",
                "Portable copies and copies with their own data folder (--data-dir) only show new versions."),
            new("Die neue Version von der Release-Seite laden und von Hand ersetzen, oder EmberDeck mit dem Setup installieren.",
                "Download the new version from the releases page and replace it by hand, or install EmberDeck with the setup."),
            Guide(DocsUpdate), DocsUpdate),

        new("UPD-CHECK", [Update], false, Certainty.Likely,
            f => Check(f, "update.error") is "checkFailed" or "rateLimit",
            new("Update-Prüfung fehlgeschlagen", "Update check failed"),
            new("EmberDeck konnte GitHub nicht nach neuen Versionen fragen: keine Verbindung, oder GitHub begrenzt gerade die Anfragen.",
                "EmberDeck could not ask GitHub for new versions: no connection, or GitHub is limiting requests right now."),
            new("Die Internetverbindung prüfen (Firewalls müssen api.github.com, github.com und objects.githubusercontent.com erlauben) und später unter Einstellungen → Hilfe & Info → Updates „Jetzt suchen“ wählen.",
                "Check the internet connection (firewalls must allow api.github.com, github.com and objects.githubusercontent.com) and later choose “Check now” under Settings → Help & info → Updates."),
            Settings("help"), DocsUpdate),
    ];
}
