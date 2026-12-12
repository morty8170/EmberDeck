// Host texts stay German because the interface compares them (see Loc.cs); their English lives in en-host.ts, keyed
// by the exact German sentence. This keeps both sides in step: every message the host puts into an exception (which
// reaches the interface as a toast or an error state) needs an English entry, so a reworded German sentence cannot
// silently fall back to German in the English interface.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { enHost } from "./locales/en-host";

const host = join(__dirname, "../../EmberDeck");
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return e.name === "bin" || e.name === "obj" ? [] : sources(join(dir, e.name));
    return e.name.endsWith(".cs") ? [join(dir, e.name)] : [];
  });
}
const thrown = /new (?:InvalidOperationException|InvalidDataException|UnauthorizedAccessException|ArgumentException|IOException|TimeoutException|HttpRequestException|NotSupportedException)\(\s*"((?:[^"\\]|\\.)*)"\s*\)/g;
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
  "Das eingestellte Display ist nicht angeschlossen; EmberDeck bleibt geschlossen.",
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
});
