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
    // Names people typed stay as they are, also "Mein Profil" on another profile.
    expect(displaySlotName({ id: "x3", name: "Lara" })).toBe("Lara");
    expect(displaySlotName({ id: "x4", name: "Mein Profil" })).toBe("Mein Profil");
  });
});
