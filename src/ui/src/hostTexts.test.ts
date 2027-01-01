// Host texts stay German because the interface compares them (see Loc.cs); their English lives in en-host.ts, keyed
// by the exact German sentence. This keeps both sides in step: every message the host puts into an exception (which
// reaches the interface as a toast or an error state) needs an English entry, so a reworded German sentence cannot
// silently fall back to German in the English interface.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage, t } from "./i18n";
import { en } from "./locales/en";
import { enHost } from "./locales/en-host";
import { displaySlotName } from "./slotNames";
import { catalogPairs, csharpPairs, csharpTexts, germanWords, read } from "./test/shownTexts";

const host = join(__dirname, "../../EmberDeck");
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return e.name === "bin" || e.name === "obj" ? [] : sources(join(dir, e.name));
    return e.name.endsWith(".cs") ? [join(dir, e.name)] : [];
  });
}
const thrown = /new (?:InvalidOperationException|InvalidDataException|UnauthorizedAccessException|ArgumentException|IOException|TimeoutException|HttpRequestException|NotSupportedException|RemoteRefused)\(\s*"((?:[^"\\]|\\.)*)"\s*\)/g;
// Internal texts that never reach the interface (log only, or before the window exists).
const internal = new Set([
  "discord-ipc pipe of another account",
  "Spotify 429",
  "WebView2", // log entry "webview-gave-up"; the user sees a Loc.T message box
  "auth_invalid", // log entry; the user sees the notice "Token ungültig"
  "Provider did not answer within the time limit.", // log entry of a hanging battery provider
  "Default endpoint not applied", // log entry "audio-default"; the user sees "Windows hat das Audiogerät nicht übernommen."
  "WebView2-Umgebungsvariable entfernt", // log entry "webview-environment" (release builds clear WEBVIEW2_* overrides)
  "System proxy", // log entry "safe-http" when a system proxy is in use
  "FPS-Messung nach dem Standby neu gestartet.", // log entry "resume-fps"
  "Das eingestellte Display ist nicht angeschlossen; EmberDeck bleibt geschlossen.",
  // AdbServerProtocol: caught at once, the adb call comes back as "adb server not reachable" (never shown as such).
  "request too long",
  "not an adb status",
  "bad length",
  // ProcessSampler: the regular update logs it ("poll-fail-processes"); the detail views show "Die Programmliste ist
  // gerade nicht lesbar." instead.
  "NtQuerySystemInformation: list keeps growing",
  // Services/Capture: every failure in there comes out as a CaptureException with a word of its own (CaptureError).
  "Not a PNG.",
  "The picture is too large.",
  "The file is too large.",
  "This Windows has no IDXGIAdapter1.",
  "The device has no IDXGIDevice.",
  "The file cannot be read any further.",
  // The same for clips: Mp4Writer makes a CaptureException of the first one, the others go to the log or to the recorder,
  // which tells only a word (ReplayNews).
  "No Media Foundation.",
  "The sound encoder takes nothing.",
  "The encoder delivers in a wrong order.",
  "The encoder has no events.",
  "The encoder changed its format.",
  "The encoder makes no key frames.",
]);

describe("host texts", () => {
  const texts = sources(host).flatMap((file) => [...readFileSync(file, "utf8").matchAll(thrown)].map((m) => JSON.parse(`"${m[1]}"`) as string));
  it("finds the host's exception messages", () => {
    expect(texts.length).toBeGreaterThan(100);
  });
  it("has an English entry for every message an exception can show", () => {
    expect([...new Set(texts)].filter((text) => !internal.has(text) && !(text in enHost))).toEqual([]);
  });
  it("lists only internal texts that still exist", () => {
    expect([...internal].filter((text) => !texts.includes(text))).toEqual([]);
  });
  it("translates an invalid request with its field name", () => {
    // Built from a prefix and the field in Services/Arg.cs, so the scan above does not see it.
    expect(readFileSync(join(host, "Services", "Arg.cs"), "utf8")).toContain('new("Ungültige Anfrage: " + field)');
    setLanguage("en");
    expect(t("Ungültige Anfrage: sessionId")).toBe("Invalid request: sessionId");
  });
  it("translates the line per rule after connecting to Home Assistant, whatever is pending or missing", () => {
    // The five forms of HomeAssistantService.Reconcile (HomeAssistantEventTests.cs checks the German ones). The first
    // pattern that fits counts, so the form with missing entities must not end up in the shorter one.
    setLanguage("en");
    expect(t("Behälter voll: steht an · Büro on, off")).toBe("Behälter voll: pending · Büro on, off");
    expect(t("Behälter voll: nichts offen · Büro off, off")).toBe("Behälter voll: nothing pending · Büro off, off");
    expect(t("Behälter voll: steht an · Büro on · nicht gefunden: binary_sensor.b")).toBe("Behälter voll: pending · Büro on · not found: binary_sensor.b");
    expect(t("Behälter voll: nichts offen · Büro off · nicht gefunden: binary_sensor.b")).toBe("Behälter voll: nothing pending · Büro off · not found: binary_sensor.b");
    expect(t("Behälter voll: nichts offen · nicht gefunden: Büro, binary_sensor.b")).toBe("Behälter voll: nothing pending · not found: Büro, binary_sensor.b");
  });
  it("translates names and values the host puts together", () => {
    setLanguage("en");
    expect(t("CPU Package: 91,5 °C · Schwelle 90 °C")).toBe("CPU Package: 91,5 °C · threshold 90 °C");
    expect(t("C:\\ belegt: 95 % · Schwelle 90 %")).toBe("C:\\ used: 95% · threshold 90%");
    expect(t("C:\\ belegt")).toBe("C:\\ used");
    expect(t("RAM belegt")).toBe("RAM used");
  });
});

// Not only exceptions reach the interface: the host also sends texts as data (a status, a notification, a sensor's name)
// and puts some together. Every German one needs its English entry as well, else it stands there in German. The
// catalogs' own words tell what is German. Texts with both languages side by side (Loc.T) and log entries do not count.
describe("German texts of the host", () => {
  /** Meant to stay without an entry: [file, start of the text, why]. */
  const alone: [string, string, string][] = [
    ["Agents/AgentProcesses.cs", "Der Prozess hat nicht rechtzeitig geantwortet", "a TimeoutException: CommandErrors words it for the interface"],
    ["Services/BridgeDispatcher.cs", "Doppelter EmberDeck-Befehl: ", "a mistake in the command table, found at the start of every test run"],
    ["Services/CredentialStore.cs", "Unbekannter Name für Zugangsdaten.", "a mistake in the code"],
    ["Services/FeedService.cs", "kein channel", "caught at once: the interface gets „Kein gültiger RSS- oder Atom-Feed.“"],
    ["Services/FeedService.cs", "unbekanntes Format", "caught at once, as above"],
    ["Services/PeripheralBatteryService.cs", "kopfhörer", "looked for in a device's name, never shown"],
    ["Services/PhoneText.cs", "bestätig", "looked for in a phone's notification to hold back one-time codes, never shown"],
    ["Services/PhoneText.cs", "lösenord", "looked for in a phone's notification, as above"],
    ["Services/PhoneText.cs", "gäste", "looked for in an app's name (a guest pass is no password app), never shown"],
    ["Services/TimerService.cs", "{} Minuten sind um.", "in both languages side by side"],
    ["Services/Remote/AdbLocator.cs", "adb darf nicht als Server", "a mistake in the code: the call is not in the list of allowed ones"],
    ["Services/Remote/AdbLocator.cs", "adb-Option ohne gültigen Wert.", "a mistake in the code, as above"],
    ["Services/Remote/AdbLocator.cs", "adb darf keinen eigenen Server-Socket", "a mistake in the code, as above"],
    ["Services/Remote/RemoteCommands.cs", "Fernbefehl ", "a mistake in the table of the phone's commands, found by the tests"],
    ["Services/Remote/RemoteRefusal.cs", "", "a page without the interface, in both languages"],
  ];
  const german = germanWords(catalogPairs());
  const known = [...Object.keys(enHost), ...Object.keys(en)];
  const patterns = known.filter((key) => /\{\w+\}/.test(key))
    .map((key) => new RegExp(`^${key.split(/\{\w+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\S]+?")}$`));
  const translated = (text: string, part: boolean) => known.includes(text) || patterns.some((pattern) => pattern.test(text.replace(/\{\}/g, "1")))
    // A piece of a longer text: the entry is the whole one, with {names} for what the host puts in.
    || part && known.some((key) => key.includes(text.trim()));
  // Words with capitals, spaces or umlauts are language; "current_dir", "speedtest.start" and "wlan" are names in the code.
  const language = (text: string) => /[a-zäöüß]/.test(text) && /\s|^[A-ZÄÖÜ]|[äöüß]/.test(text.trim()) && !/^[\w-]+(?:[._][\w-]+)+$/.test(text);
  const texts = csharpTexts("src/EmberDeck").filter(({ where, paired, logged }) => !paired && !logged && !where.includes("/Services/Report/"));

  const missing = texts.filter(({ text, part }) => language(text) && (/[äöüß]/i.test(text) || german(text).length) && !translated(text, part));
  const fits = ({ where, text }: { where: string; text: string }, [file, start]: [string, string, string]) => where.startsWith(`src/EmberDeck/${file}:`) && text.startsWith(start);
  it("have an English entry, whether thrown, sent as data or put together", () => {
    expect(texts.length).toBeGreaterThan(5000);
    expect(missing.filter((text) => !alone.some((one) => fits(text, one))).map(({ where, text }) => `${where}: ${text.slice(0, 160)}`)).toEqual([]);
  });
  it("lists only exceptions that still exist", () => {
    expect(alone.filter((one) => !missing.some((text) => fits(text, one)))).toEqual([]);
  });
});

// The host writes the problem report itself, so an English one needs the English of its status texts there (ReportStatus.cs).
describe("status texts in an English problem report", () => {
  const report = csharpPairs().filter(({ where }) => where.startsWith("src/EmberDeck/Services/Report/ReportStatus.cs:"));
  it("read the same as in the interface", () => {
    setLanguage("en");
    const shown = (text: string) => text.replace("{code}", "404");
    expect(report.length).toBeGreaterThan(40);
    expect(report.filter(({ german, english }) => t(shown(german)) !== shown(english))).toEqual([]);
  });
  it("cover every state a connection can have", () => {
    const states = ["Services/HomeAssistantService.cs", "Agents/CodexAdapter.cs", "Agents/ClaudeAdapter.cs"].flatMap((file) =>
      [...read(`src/EmberDeck/${file}`).matchAll(/\b[Ss]tatus\s*=(?!=)([^;\n]*)/g)].flatMap((m) => [...m[1].matchAll(/"([A-ZÄÖÜ][^"\\]*)"/g)].map((text) => text[1])));
    // An agent that is not ready: one line per state in AgentConnection.cs; a ready Codex in its adapter.
    states.push(...[...read("src/EmberDeck/Agents/AgentConnection.cs").matchAll(/=> "([A-ZÄÖÜ][^"\\]*)",/g)].map((m) => m[1]));
    states.push(...(/return _up \? "([^"]+)" : "([^"]+)";/.exec(read("src/EmberDeck/Agents/CodexAdapter.Connection.cs"))?.slice(1) ?? []));
    expect(states).toEqual(expect.arrayContaining(["Verbunden", "Bereit (pausiert)", "Nicht verbunden", "Nicht installiert", "Nicht angemeldet", "Startet nicht", "CLI angemeldet"]));
    expect(states.filter((text) => text !== "Home Assistant" && !report.some(({ german }) => german === text))).toEqual([]);
  });
});

// Texts the profile store and the profile list send to the interface: error messages (also those not thrown, like
// the reason the recovery dialog shows) and the names the host gives profiles by itself. Each needs an English text.
const services = join(__dirname, "..", "..", "EmberDeck", "Services");
const files = ["Storage.cs", "ProfileSlots.cs"].map((name) => readFileSync(join(services, name), "utf8"));
const messages = [...new Set(files.flatMap((code) => [...code.matchAll(/"([A-ZÄÖÜ][^"{}\\/]*[a-zäöüß)]\.)"/g)].map((m) => m[1])))]
  .filter((text) => /[a-zäöüß] [a-zäöüß]/i.test(text));

afterEach(() => setLanguage("de"));

describe("host texts of profiles and backups", () => {
  it("are found in the sources", () => {
    expect(messages).toContain("Die Profildatei ist beschädigt oder nicht lesbar.");
    expect(messages).toContain("Diese Sicherung ist beschädigt.");
  });
  it("all have an English text", () => {
    expect(messages.filter((text) => !(text in enHost) && !(text in en))).toEqual([]);
  });
  it("show the default profile names in the interface language", () => {
    setLanguage("en");
    expect(displaySlotName({ id: "main", name: "Mein Profil" })).toBe("My profile");
    expect(displaySlotName({ id: "x1", name: "Aktives Profil" })).toBe("Active profile");
    expect(displaySlotName({ id: "x2", name: "Profil 3" })).toBe("Profile 3");
    expect(displaySlotName({ id: "x5", name: "Profil" })).toBe("Profile"); // renamed to nothing
    // Names people typed stay as they are, also "Mein Profil" on another profile.
    expect(displaySlotName({ id: "x3", name: "Lara" })).toBe("Lara");
    expect(displaySlotName({ id: "x4", name: "Mein Profil" })).toBe("Mein Profil");
  });
});
