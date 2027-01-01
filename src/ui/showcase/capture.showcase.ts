// Screenshots and clips of the real EmberDeck host for README and docs, with invented demo data (see shim.ts).
// Run through scripts/showcase/Update-Showcase.ps1. Refuses to run against a host that uses the real profile, and
// fails if any text from the host's own (real) data shows up in a captured view.
import { test, expect, chromium, type Browser, type CDPSession, type Locator, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { installShim } from "./shim";
import { demoBundle, demoMusicApps, demoPrograms, demoVpn, eveningSound } from "./demo-data";
import { discordBundle } from "./demo-discord";
import { mineIn, shortcutsIn } from "./editorRig";
import { besideEachOther, DemoPc, inFrame, openPhone, phoneBrowser, phoneProfile, sizeOf, type PhoneLook } from "./phonePages";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import { everyPageFine } from "../src/finePages";
import { applyPreset, allCapabilities, presetById } from "../src/onboarding/presets";
import { applyStandbyTemplate } from "../src/standby/standbyTemplates";
import type { StandbyTemplateId } from "../src/standby/standbyDesign";
import type { DeviceLayout, Profile, Shortcut, Widget, WidgetKind } from "../src/types";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Folder, Gamepad2, Globe, Music2 } from "lucide-react";
import { inSeason, packById } from "../src/themePacks";
import { setLanguage, t } from "../src/i18n";

const port = process.env.EMBERDECK_SHOWCASE_PORT ?? "9230";
const out = path.resolve(process.env.EMBERDECK_SHOWCASE_OUT ?? "../../artifacts/showcase");
const only = process.env.EMBERDECK_SHOWCASE_ONLY?.split(",").map((s) => s.trim()).filter(Boolean);
const scale = Number(process.env.EMBERDECK_SHOWCASE_SCALE ?? "2");
// The pictures show the early afternoon, whenever they are taken: page and demo data share a time zone where it is
// about 2 pm now (a night would show in the clock, the calendar and the weather's next hours).
const ahead = (25 - new Date().getUTCHours()) % 24 - 11;
const timeZone = `Etc/GMT${ahead > 0 ? "-" : "+"}${Math.abs(ahead)}`;
process.env.TZ = timeZone;
const bundle: ReturnType<typeof demoBundle> & { version?: string; musicApps?: ReturnType<typeof demoMusicApps> } = demoBundle();
// The pictures of a new version are made before its number is raised: EMBERDECK_SHOWCASE_VERSION=0.36.0 is what they say then.
bundle.version = process.env.EMBERDECK_SHOWCASE_VERSION || undefined;
// The last seconds are off until somebody switches them on, and then a sign stands in the menu bar: only pictures about clips show it.
Object.assign(bundle.captures.state.replay, { mode: "off", state: "off", since: undefined });
bundle.spotifyOn = process.env.EMBERDECK_SHOWCASE_SPOTIFY === "1";
// Interface language of the pictures (README and docs use English). Labels below come from the app's own catalog,
// so the selectors match whatever language is shown.
const lang = process.env.EMBERDECK_SHOWCASE_LANG === "de" ? "de" : "en";
setLanguage(lang);
for (const snapshot of [bundle.snapshot, bundle.gamingSnapshot]) snapshot.audio = eveningSound(lang === "de");
// The demo PC's Discord: a call of four, channels with people on invented servers, and a chat (demo-discord.ts).
const talk = discordBundle({ round: "four", de: lang === "de" });
for (const snapshot of [bundle.snapshot, bundle.gamingSnapshot]) Object.assign(snapshot, structuredClone({ discord: talk.snapshot.discord, discordSpeaking: talk.snapshot.discordSpeaking }));
// The chat is the one of this afternoon: its last message came three minutes ago.
const sinceChat = Date.now() - 3 * 60_000 - Math.max(...talk.discordDesk.messages.map(({ time }) => time ?? 0));
for (const message of talk.discordDesk.messages) message.time = (message.time ?? 0) + sinceChat;
Object.assign(bundle, { discordRooms: talk.discordRooms, discordDesk: talk.discordDesk });
// Two players are open, and two more music apps are installed: the Media view shows them beside the cover.
for (const snapshot of [bundle.snapshot, bundle.gamingSnapshot]) Object.assign(snapshot.media!, { sessions: ["Demo-Player", "Demo-Browser"], sessionNames: ["Demo-Player", "Browser"] });
bundle.musicApps = demoMusicApps();
// Claude works as well: the next task after the one that ended six minutes ago.
bundle.activity = [...bundle.activity, { agent: "claude", state: "working", from: 4, to: null, session: "demo-claude-2" }];
for (const snapshot of [bundle.snapshot, bundle.gamingSnapshot]) snapshot.claude.sessions.unshift({ id: "demo-claude-2", owned: false, status: "running", title: "Speed up the start page", cwd: "C:\\Projects\\demo-app", step: "Edit",
  startedAt: new Date(Date.now() - 4 * 60_000).toISOString(), turnStartedAt: new Date(Date.now() - 4 * 60_000).toISOString(), updatedAt: new Date().toISOString(), output: "The pictures load twice. I am changing that now." });
/** The invented place of the demo's weather. */
const place = "Sampletown";
const exact = (text: string) => new RegExp(`^${t(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
const themeLabel = (name: string, scheme: "hell" | "dunkel") => `${t(name)} ${t(scheme)}`;

let browser: Browser;
let page: Page;
let cdp: CDPSession;
let guard: Guard[] = [];
test.describe.configure({ mode: "serial" });
let version = "";

/** Calls the host (through the shim's allowlist once it is installed). */
async function native<T = unknown>(method: string, args: unknown = {}): Promise<T> {
  return page.evaluate(({ method, args }) => new Promise((resolve, reject) => {
    const bridge = (window as unknown as { chrome: { webview: { postMessage: (v: unknown) => void; addEventListener: (n: string, h: (e: MessageEvent) => void) => void; removeEventListener: (n: string, h: (e: MessageEvent) => void) => void } } }).chrome.webview;
    const id = crypto.randomUUID();
    const timer = setTimeout(() => reject(new Error(`native ${method} timed out`)), 30_000);
    const listener = (e: MessageEvent) => { if (e.data?.id !== id) return; clearTimeout(timer); bridge.removeEventListener("message", listener); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.result); };
    bridge.addEventListener("message", listener);
    bridge.postMessage({ id, method, args });
  }), { method, args }) as Promise<T>;
}

async function viewport(width: number, height: number) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  await page.waitForTimeout(400);
}

type Guard = { kind: string; value: string };
/** Strings from the host's real data (and this PC's account/computer name) that must never appear in a capture.
 *  Words that the UI bundle itself contains (product vocabulary such as "Discord") and demo values are left out. */
async function privateStrings(real: any): Promise<Guard[]> {
  const found: Guard[] = [];
  const add = (kind: string, v: unknown) => { if (typeof v === "string" && v.trim().length >= 4) found.push({ kind, value: v.trim() }); };
  const s = real?.snapshot ?? {};
  s.audio?.devices?.forEach((d: any) => add("audio device", d.name));
  s.audio?.sessions?.forEach((d: any) => add("audio app", d.name));
  s.monitors?.forEach((m: any) => add("monitor", m.deviceName));
  for (const m of [s.media, s.mediaLast]) { add("media", m?.title); add("media", m?.artist); add("media", m?.album); add("media", m?.source); add("media", m?.appName); }
  add("network", s.network?.name); add("monitor", s.dashboardDeviceName); add("game", s.game?.title);
  s.sensors?.forEach((x: any) => add("hardware", x.group));
  add("hardware", s.hardwareNames?.cpu); add("hardware", s.hardwareNames?.memory);
  for (const a of [s.codex, s.claude]) { add("account", a?.account?.email); a?.sessions?.forEach((x: any) => { add("agent task", x.title); add("path", x.cwd); }); }
  add("discord", s.discord?.user?.username); add("discord", s.discord?.user?.global_name); add("discord", s.discord?.voice?.name);
  s.discord?.voice?.voice_states?.forEach((v: any) => { add("discord", v.nick); add("discord", v.user?.username); add("discord", v.user?.global_name); });
  s.haControls?.forEach((c: any) => add("home", c.name));
  add("process", s.activity?.foreground); s.activity?.processes?.forEach((p: unknown) => add("process", p));
  real?.notifications?.forEach((n: any) => { add("notification", n.title); add("notification", n.message); });
  add("path", real?.app?.dataDir);
  // The real security check: a blocked program's file name and the signer of this build.
  s.security?.components?.forEach((c: any) => add("program", c.detail)); add("signer", s.security?.signature?.publisher);
  add("account", os.userInfo().username); add("computer", os.hostname());
  // Demo texts only (no data: URIs, whose base64 could contain any short word by chance).
  const demoText = JSON.stringify(bundle, (_k, v) => (typeof v === "string" && v.startsWith("data:") ? undefined : v)).toLowerCase();
  const assets = path.resolve("dist/assets");
  const ui = (await Promise.all((await fs.readdir(assets)).filter((f) => f.endsWith(".js")).map((f) => fs.readFile(path.join(assets, f), "utf8")))).join("\n").toLowerCase();
  // Account, computer and path are always guarded, never exempted as "product vocabulary" or demo text.
  const always = new Set(["account", "computer", "path"]);
  const seen = new Set<string>();
  return found.filter((g) => {
    const v = g.value.toLowerCase();
    if (seen.has(v)) return false;
    if (!always.has(g.kind) && (demoText.includes(v) || ui.includes(v))) return false;
    seen.add(v); return true;
  });
}

/** Runs `read` in the page and in every frame inside it (the device centre's live preview is a frame of its own). A
 *  frame that cannot be read fails the capture, unless it went away meanwhile. */
async function inAllFrames<T>(read: () => T): Promise<T[]> {
  const results: T[] = [];
  for (const frame of page.frames()) {
    try { results.push(await frame.evaluate(read)); }
    catch (error) { if (!frame.isDetached()) throw error; }
  }
  return results;
}

async function assertNoPrivateText(name: string) {
  const text = (await inAllFrames(() => [document.body?.innerText ?? "",
    ...[...document.querySelectorAll("[title],[aria-label],img[alt]")].map((e) => `${e.getAttribute("title") ?? ""} ${e.getAttribute("aria-label") ?? ""} ${e.getAttribute("alt") ?? ""}`)].join("\n"))).join("\n");
  const hit = guard.find((g) => text.toLowerCase().includes(g.value.toLowerCase()));
  if (hit) throw new Error(`Capture "${name}" shows private text from the host (${hit.kind}: ${hit.value.slice(0, 2)}… ${hit.value.length} chars). Nothing was saved.`);
  const state = await page.evaluate(() => (window as any).__showcase);
  if (!state) throw new Error("Showcase shim is not active.");
}

/** English pictures must not show German left-overs: umlauts or common German words in visible text and accessible
 *  names. Findings are collected in german-leftovers.txt (next to the pictures) for fixing, not hidden. */
const leftovers = new Map<string, Set<string>>();
const germanWords = /\b(und|nicht|oder|mit|für|kein|keine|wird|werden|ist|sind|noch|jetzt|hier|alle|neu|einen?|der|die|das|den|dem|zum|zur|bei|von|vom|auf|unter|über|Seite|Einstellungen|öffnen|wählen|löschen|hinzufügen|Ansicht|Verbunden|Bereit|Läuft|Wetter|Mitteilungen|Uhr|Lautstärke|Spiele|Leistung)\b/;
async function collectGerman(name: string) {
  if (lang !== "en") return;
  const lines = (await inAllFrames(() => [...(document.body?.innerText ?? "").split("\n"),
    ...[...document.querySelectorAll("[title],[aria-label],img[alt],[placeholder]")].flatMap((e) => ["title", "aria-label", "alt", "placeholder"].map((a) => e.getAttribute(a) ?? ""))])).flat();
  for (const line of lines.map((l) => l.trim()).filter(Boolean)) {
    if (!/[äöüÄÖÜß]/.test(line) && !germanWords.test(line)) continue;
    // Demo content that is German on purpose (host status texts are translated; names are not).
    if (/Systemklänge|CPU gesamt|RAM belegt|RAM gesamt|Afterglow|Slow Ember/.test(line) && !germanWords.test(line)) continue;
    if (!leftovers.has(line)) leftovers.set(line, new Set());
    leftovers.get(line)!.add(name);
  }
  await fs.mkdir(out, { recursive: true });
  await fs.writeFile(path.join(out, "german-leftovers.txt"), [...leftovers].map(([line, where]) => `${line}\t(${[...where].join(", ")})`).join("\n") + "\n", "utf8");
}

/** The few bars of the audio island stand at different heights in a picture, and not all of them full as now and then for a moment: it
 * is taken when they differ nearly as much as they did at most in the last seconds. */
async function barsDiffer() {
  await Promise.all(page.frames().map((frame) => frame.evaluate(async () => {
    const apart = () => Math.max(0, ...[...document.querySelectorAll(".eq-bars")].filter((bars) => bars.children.length < 12).map((bars) => {
      const levels = [...bars.children].map((bar) => Number((bar as HTMLElement).style.getPropertyValue("--v")));
      return Math.max(...levels) - Math.min(...levels);
    }));
    if (!document.querySelector(".eq-bars")) return;
    const tick = () => new Promise((go) => setTimeout(go, 50));
    let most = 0;
    for (let i = 0; i < 70; i++) { most = Math.max(most, apart()); await tick(); }
    for (let i = 0; i < 120 && apart() < most * .85; i++) await tick();
  }).catch(() => undefined)));
}

const wanted = (name: string) => !only || only.some((o) => name.startsWith(o));
/** Screenshot of the whole view (PNG). Playwright takes it at the CSS size (1×), whatever device scale viewport() sets;
 *  Optimize-Media.ps1 keeps that size. */
async function shot(name: string) {
  await page.mouse.move(1, 1); // a card under the resting pointer would look chosen
  await page.waitForTimeout(250);
  await barsDiffer(); // (Before the checks: the picture follows them at once.)
  await assertNoPrivateText(name);
  await collectGerman(name);
  await fs.mkdir(path.join(out, "shots"), { recursive: true });
  await page.screenshot({ path: path.join(out, "shots", `${name}.png`), animations: "allow" });
}
/** Screenshot of one element only (the drawn phone or tablet of the live preview), with the same checks. Taken over
 *  DevTools at the device scale set in viewport() (twice its CSS size): a single device is much smaller than the
 *  window, and Optimize-Media.ps1 never enlarges. */
async function shotOf(name: string, target: Locator) {
  await page.waitForTimeout(250);
  await barsDiffer();
  await assertNoPrivateText(name);
  await collectGerman(name);
  const box = await target.boundingBox();
  if (!box) throw new Error(`Capture "${name}": the element is not on screen.`);
  const { data } = await cdp.send("Page.captureScreenshot", { format: "png", clip: { x: box.x, y: box.y, width: box.width, height: box.height, scale: 1 } });
  await fs.mkdir(path.join(out, "shots"), { recursive: true });
  await fs.writeFile(path.join(out, "shots", `${name}.png`), Buffer.from(data, "base64"));
}

/** Parts of a long column beside each other, each as the window draws it, on the window's own dark. */
async function shotBeside(name: string, parts: { x: number; y: number; width: number; height: number }[]) {
  await page.mouse.move(1, 1);
  await page.waitForTimeout(250);
  await assertNoPrivateText(name);
  await collectGerman(name);
  const pictures: string[] = [];
  for (const part of parts) pictures.push((await cdp.send("Page.captureScreenshot", { format: "png", clip: { ...part, scale: 1 } })).data);
  const other = await phoneBrowser();
  try {
    await fs.mkdir(path.join(out, "shots"), { recursive: true });
    await fs.writeFile(path.join(out, "shots", `${name}.png`), await besideEachOther(other, pictures, scale));
  } finally { await other.close(); }
}

/** Records the view while `action` runs: frames + timestamps for ffmpeg (Update-Showcase.ps1 encodes GIF/MP4). */
async function record(name: string, action: () => Promise<void>, fps = 15) {
  await page.mouse.move(1, 1); // the clip before has left the pointer on a button, which would look chosen
  await page.waitForTimeout(400);
  await assertNoPrivateText(name);
  const dir = path.join(out, "frames", name);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  const frames: { file: string; t: number }[] = [];
  let running = true;
  const loop = (async () => {
    const interval = 1000 / fps;
    while (running) {
      const started = Date.now();
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92, optimizeForSpeed: true });
      const file = `${String(frames.length).padStart(5, "0")}.jpg`;
      await fs.writeFile(path.join(dir, file), Buffer.from(data, "base64"));
      frames.push({ file, t: started });
      const wait = interval - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
  })();
  try { await action(); } finally { running = false; await loop; }
  await assertNoPrivateText(name);
  // ffmpeg concat list: every frame lasts until the next one was taken (real timing, even if a capture was slow).
  const lines = frames.map((f, i) => `file '${f.file}'\nduration ${(((frames[i + 1]?.t ?? f.t + 1000 / fps) - f.t) / 1000).toFixed(3)}`);
  await fs.writeFile(path.join(dir, "frames.txt"), lines.join("\n") + `\nfile '${frames.at(-1)!.file}'\n`);
}

/** Replaces the saved profile and reloads (the UI saves 450 ms after a change; wait for quiet before and after). */
async function useProfile(profile: Profile) {
  const shape = (p: Profile) => JSON.stringify(p.layouts.standard.map((pg) => pg.widgets.map((w) => `${w.kind}@${w.x},${w.y}`)));
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.waitForTimeout(1500);
    await native("profile.save", profile);
    await page.reload();
    await page.waitForSelector(".workspace", { timeout: 30_000 });
    await page.waitForTimeout(1500);
    const saved = (await native<{ profile: Profile }>("init")).profile;
    if (shape(saved) === shape(profile) && saved.settings.style === profile.settings.style && !(await page.locator(".setup").count())) return;
  }
  throw new Error("Demo profile could not be applied.");
}

/** Demo shortcuts with own icons: Lucide glyphs (ISC) on an accent tile, drawn to PNG in the page (the profile only
 *  accepts PNG/JPEG/WebP icons). Targets are placeholders; the shim never lets a shortcut run. */
let shortcuts: Shortcut[] = [];
async function makeShortcuts() {
  const items = [
    { label: "Browser", type: "url", target: "https://example.com", icon: Globe, from: "#ff9a6b", to: "#d63d8f" },
    { label: lang === "en" ? "Projects" : "Projekte", type: "folder", target: lang === "en" ? "C:\\Projects" : "C:\\Projekte", icon: Folder, from: "#ffcf6b", to: "#ff7a59" },
    { label: lang === "en" ? "Music" : "Musik", type: "app", target: "C:\\Program Files\\Demo\\player.exe", icon: Music2, from: "#7ad7ff", to: "#5b6cff" },
    { label: lang === "en" ? "Games" : "Spiele", type: "app", target: "C:\\Program Files\\Demo\\launcher.exe", icon: Gamepad2, from: "#9bf59b", to: "#1f9e74" },
  ] as const;
  const svgs = items.map((i) => ({ svg: renderToStaticMarkup(createElement(i.icon, { color: "#ffffff", size: 48, strokeWidth: 2 })), from: i.from, to: i.to }));
  const pngs = await page.evaluate((icons) => Promise.all(icons.map(({ svg, from, to }) => new Promise<string>((resolve, reject) => {
    const c = document.createElement("canvas"); c.width = c.height = 96;
    const g = c.getContext("2d")!; const grad = g.createLinearGradient(0, 0, 96, 96);
    grad.addColorStop(0, from); grad.addColorStop(1, to); g.fillStyle = grad;
    g.beginPath(); g.roundRect(0, 0, 96, 96, 24); g.fill();
    const img = new Image(); img.onerror = reject;
    img.onload = () => { g.drawImage(img, 24, 24, 48, 48); resolve(c.toDataURL("image/png")); };
    img.src = "data:image/svg+xml;base64," + btoa(svg);
  }))), svgs);
  shortcuts = items.map((i, n) => ({ id: `demo-shortcut-${n}`, label: i.label, type: i.type, target: i.target, icon: pngs[n] }));
}

function demoProfile(presetId: string, tweak?: (p: Profile) => void): Profile {
  const p = applyPreset(defaultProfile(), presetById(presetId)!, allCapabilities(), "replace");
  if (shortcuts.length) p.shortcuts = structuredClone(shortcuts);
  p.settings.language = lang;
  p.settings.weather = { enabled: true, name: place, latitude: 50, longitude: 10, unit: "celsius" };
  p.settings.autoMode = false;
  p.settings.discordFavorites = talk.favorites;
  p.settings.discordTextFavorites = talk.textFavorites;
  p.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, seenVersion: version };
  // On purpose with motion: "Bewegung reduzieren" is on by default, but the pictures and clips show each theme's full
  // look (particles, theme logo, wallpaper and touch feedback), which is one switch away. The current schema keeps the
  // one-time migration from switching it on again when the host loads this profile. The setup pictures stay as a new
  // installation starts (animations off).
  p.settings.reducedMotion = false;
  p.settings.schema = profileSchema;
  tweak?.(p);
  // Every page lies in the extra fine raster, as in every profile the app makes or updates (migration 12).
  everyPageFine(p);
  return p;
}

async function closeDialogs() {
  for (let i = 0; i < 3 && (await page.getByRole("dialog").count()); i++) {
    const close = page.getByRole("dialog").last().getByRole("button", { name: new RegExp(`^(${t("Schließen")}|${t("Fertig")})$`) }).first();
    if (await close.count()) await close.click(); else await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  }
}
async function openView(name: string, settle = 1500) {
  await page.getByRole("button", { name: t("Ansichten"), exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: t(name), exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForTimeout(settle);
}
async function openSettings(tab?: string) {
  // An area opens directly, as from its links in the interface (the window lists only the areas of the chosen group).
  if (tab) await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail })), tab);
  else await page.getByRole("button", { name: t("Einstellungen"), exact: true }).first().click();
  await expect(page.getByRole("dialog").first()).toBeVisible();
  if (tab) await page.waitForTimeout(700);
}
/** The device's live preview takes taps and drags itself, for a picture only: it is inert, and the window arranges its cards
 *  from outside. It never sends. A new frame comes inert again. */
const previewTakesTaps = () => page.locator(".preview-device iframe").first().evaluate((el) => {
  el.removeAttribute("inert");
  (el as HTMLElement).style.pointerEvents = "auto";
});
async function pickTheme(label: string) {
  await openSettings("themes");
  await page.getByRole("button", { name: label, exact: true }).click();
  await page.waitForTimeout(600);
  await closeDialogs();
  await page.waitForTimeout(6500); // particles fly over the settings briefly after a change; the toast fades out
}
test.beforeAll(async () => {
  // English of every part the app loads with its windows and cards, for the selectors.
  for (const file of await fs.readdir(path.resolve("src/locales"))) await import(`../src/locales/${file.replace(/\.ts$/, "")}`);
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  // The DevTools port opens before the interface has loaded; give the host up to 20 s.
  for (let i = 0; i < 40 && !page; i++) {
    page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("https://emberdeck.local/"))!;
    if (!page) await new Promise((r) => setTimeout(r, 500));
  }
  if (!page) throw new Error("EmberDeck page not found on the DevTools port.");
  cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTimezoneOverride", { timezoneId: timeZone });
  // Safety first, before anything is changed: this must be a host with its own empty data folder. A reload drops a
  // shim left over from an earlier connection, so the answer below comes from the host itself.
  await page.reload();
  await page.waitForLoadState("domcontentloaded");
  if (await page.evaluate(() => Boolean((window as any).__showcase))) throw new Error("A previous shim is still active; restart the showcase host.");
  const info = await native<{ app?: { isolated?: boolean; version?: string } }>("init");
  if (!info.app?.isolated) throw new Error("Refusing to run the showcase against a host that uses the real profile.");
  version = bundle.version ?? info.app.version ?? "";
  await page.context().addInitScript(installShim, bundle);
  // The pictures stay in the documentation for months, the Christmas theme is there from 1 December to 6 January only: every list
  // of themes and backgrounds leaves it out (`data-season`). The scene "theme-xmas" is the one that shows it (`data-christmas`).
  await page.context().addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("html:not([data-christmas]) [data-season] { display: none !important; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__showcase), undefined, { timeout: 20_000 });
  const realInit = await page.evaluate(() => (window as any).__showcaseRealInit);
  if (!realInit?.snapshot || !Array.isArray(realInit.snapshot.sensors)) throw new Error("The host's own data was not captured, so the privacy check cannot work.");
  guard = await privateStrings(realInit);
  console.log(`privacy guard: ${guard.length} strings from this PC (${[...new Set(guard.map((g) => g.kind))].join(", ")})`);
  await makeShortcuts();
  await viewport(1280, 720);
});
test.afterAll(async () => { await browser?.close(); });

const views: [string, string][] = [["Start", "overview"], ["Gaming", "gaming"], ["Medien", "media"], ["Development", "development"], ["Discord", "discord"], ["Standby", "standby"]];

const deviceSetupScenes = ["setup-device", "setup-rights", "setup-connect"];
test("first-run setup", async () => {
  test.skip(!wanted("setup") && !wanted("setup-usage") && !deviceSetupScenes.some(wanted), "not selected");
  // "-Only setup" takes every setup picture, "-Only setup-usage" only the usage step, "-Only setup-device" the phone
  // part's first two steps.
  const all = wanted("setup");
  await expect(page.locator(".setup")).toBeVisible({ timeout: 30_000 });
  // The language comes first on the welcome step; the host starts in the Windows language.
  await page.getByRole("radio", { name: lang === "en" ? "English" : "Deutsch", exact: true }).click();
  await expect(page.getByRole("heading", { name: t("Willkommen bei EmberDeck") })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1200);
  if (all) await shot("setup-welcome");
  await page.getByRole("button", { name: exact("Selbst einrichten") }).click();
  // The usage step comes first (with one monitor it preselects phones and tablets): its picture with "Handy & Tablet"
  // marked, then the panel's way.
  await page.getByRole("radio", { name: new RegExp(`^${t("Handy & Tablet")}`) }).click();
  await page.waitForTimeout(700);
  if (wanted("setup-usage")) await shot("setup-usage");
  if (deviceSetupScenes.some(wanted)) {
    // The phone part starts with the kind of device ("Welches Gerät?", an Android phone chosen), then what a device may do
    // ("Was darf das Gerät?", everything preselected from the PC's defaults) and, for Android, the app over the cable (its
    // page "App öffnen": Demo-Pixel on the cable with the app, ready to open and pair). Back to the usage step afterwards.
    await page.locator(".setup-next").click();
    const android = page.getByRole("radio", { name: new RegExp(`^${t("Android-Handy")}`) });
    await expect(android).toBeVisible({ timeout: 15_000 });
    await android.click();
    await page.waitForTimeout(700);
    if (wanted("setup-device")) await shot("setup-device");
    await page.locator(".setup-next").click();
    // The three answers show once the PC's defaults have been read.
    await expect(page.locator('.rights-step [role="radio"][aria-checked="true"]')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700);
    if (wanted("setup-rights")) await shot("setup-rights");
    const demo = { hidden: ["demo-device-pixel"], usb: { ...bundle.remote.usb, devices: bundle.remote.usb.devices.map((d) => ({ ...d, reversed: true })) } };
    await page.evaluate((patch) => (window as any).__showcaseSetRemote(patch), demo);
    await page.locator(".setup-next").click();
    await expect(page.locator(".setup-next.usb-app-open")).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700);
    if (wanted("setup-connect")) await shot("setup-connect");
    await page.evaluate((usb) => (window as any).__showcaseSetRemote({ hidden: [], usb }), bundle.remote.usb);
    // (The app's page has pages of its own way before it.)
    const panel = page.getByRole("radio", { name: new RegExp(`^${t("Zweiter Bildschirm")}`) });
    for (let i = 0; i < 8 && !(await panel.isVisible()); i++) { await page.locator(".setup-back").click(); await page.waitForTimeout(500); }
    await expect(panel).toBeVisible();
  }
  if (!all) return;
  await page.getByRole("radio", { name: new RegExp(`^${t("Zweiter Bildschirm")}`) }).click();
  await page.locator(".setup-next").click();
  // The screen step renders a moment after the click (it is only there with more than one monitor): wait for it.
  await page.locator(".display-step").waitFor({ timeout: 4000 }).catch(() => undefined);
  if (await page.locator(".display-step").count()) { await page.waitForTimeout(800); await shot("setup-display"); await page.locator(".setup-next").click(); }
  for (const name of ["Gaming", "Musik & Medien", "System\u00ADüberwachung", "Smart Home", "Kommunikation"]) await page.getByRole("button", { name: exact(name) }).click();
  await page.waitForTimeout(500);
  await shot("setup-interests");
  await page.locator(".setup-next").click();
  await expect(page.locator(".live-preview .grid-stack-item").first()).toBeVisible();
  await page.waitForTimeout(12_000); // the preview's graphs get a few values
  await shot("setup-preset");
  await page.locator(".setup-next").click();
  await page.waitForTimeout(12_000);
  await shot("setup-design");
  // The same step on a small 7" panel: the preview gets the width (title above).
  await viewport(800, 480); await page.waitForTimeout(9000); await shot("setup-design-800x480"); await viewport(1280, 720);
  if (wanted("setup-connections")) {
    // A copy without Home Assistant and Discord: the Connections step with the opened Discord guide.
    await page.evaluate(() => (window as any).__showcaseSetFresh(true));
    await page.locator(".setup-next").click();
    const guide = page.locator(".integration-guide summary", { hasText: t("Anleitung: Discord verbinden") });
    await expect(guide).toBeVisible({ timeout: 10_000 });
    await guide.click();
    // The opened guide at the top of the step's scroll area, so its steps are in the picture.
    await guide.evaluate((el) => el.closest("details")!.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(800);
    await shot("setup-connections");
    await page.evaluate(() => (window as any).__showcaseSetFresh(false));
  }
});

test("views", async () => {
  test.skip(!wanted("views") && !views.some(([, id]) => wanted(id)), "not selected");
  // (With the chat of the Discord view switched on.)
  await useProfile(demoProfile("balanced", (p) => { p.settings.discordText = true; }));
  await page.waitForTimeout(18_000); // several snapshots, so the graphs have a history
  for (const [label, id] of views) {
    if (!wanted("views") && !wanted(id)) continue;
    await page.evaluate((on) => (window as any).__showcaseSetGaming(on), id === "gaming");
    await openView(label, id === "gaming" ? 4500 : 2500);
    await shot(`view-${id}`);
  }
  await page.evaluate(() => (window as any).__showcaseSetGaming(false));
  await openView("Start");
});

test("panel sizes", async () => {
  test.skip(!wanted("sizes"), "not selected");
  await useProfile(demoProfile("balanced"));
  await page.waitForTimeout(5000);
  for (const [w, h] of [[1024, 600], [800, 480]]) { await viewport(w, h); await page.waitForTimeout(1200); await shot(`overview-${w}x${h}`); }
  // Portrait panel: the Home page in its own 6 × 12 raster, arranged automatically from the landscape layout.
  await viewport(600, 1024); await page.waitForTimeout(9000); await shot("overview-portrait-600x1024"); // graphs restart with the new raster
  await viewport(1280, 720);
});

// The 24-column raster (0.30.0): clock and network lower than the 12-column raster allows, the hardware widget with
// min/max temperatures, the media widget with its visualizer.
test("fine grid", async () => {
  test.skip(!wanted("fine"), "not selected");
  await useProfile(demoProfile("balanced", (p) => {
    const keep = (kind: string) => structuredClone(p.layouts.standard.flatMap((pg) => pg.widgets).find((w) => w.kind === kind)!);
    const place = (kind: string, x: number, y: number, w: number, h: number, config?: Widget["config"]) => ({ ...keep(kind), x, y, w, h, ...(config ? { config } : {}) });
    const network = { ...keep("clock"), id: "demo-network", kind: "network" as const, config: {} };
    p.settings.columns = 24;
    p.layouts.standard = [{ id: p.layouts.standard[0].id, name: p.layouts.standard[0].name, fine: true, widgets: [
      place("clock", 0, 0, 6, 3), { ...network, x: 6, y: 0, w: 6, h: 3 },
      place("sensors", 12, 0, 12, 4, { display: "graph", showRange: true }),
      place("media", 0, 3, 12, 9, { visualizer: "wave" }),
      place("controls", 12, 4, 12, 4), place("weather", 12, 8, 12, 4),
    ] }];
  }));
  await page.waitForTimeout(18_000); // several snapshots, so the graphs have a history
  await shot("overview-fine-grid");
});

// The clock designs (0.34): twelve designs on one page of the fine raster (the time as it is when the pictures are taken;
// the day arc's sunrise and sunset are the demo weather's), then the clock's settings with the design picker – still
// previews at 10:09:36 – and the live preview of the chosen design.
const clockScenes = ["clock-designs", "clock-editor"];
test("clock designs", async () => {
  test.skip(!clockScenes.some(wanted), "not selected");
  const designs: Widget["config"][] = [
    { clockDesign: "flip" }, { clockDesign: "words" }, { clockDesign: "led" }, { clockDesign: "lcd" },
    { clockDesign: "matrix" }, { clockDesign: "minimal" }, { clockDesign: "outline", clockGlow: true }, { clockDesign: "stacked" },
    { clockDesign: "rings", showSeconds: true }, { clockStyle: "analog", clockDial: "orbit" }, { clockDesign: "dayarc" },
    { clockDesign: "world", clockZones: [{ zone: "America/New_York", label: "New York" }, { zone: "Asia/Tokyo", label: "Tokyo" }] },
  ];
  await useProfile(demoProfile("balanced", (p) => {
    p.settings.columns = 24;
    // Without the audio island the clocks have the whole page: on a page without a media card it keeps a row of its own.
    p.settings.audioIsland = false;
    p.layouts.standard = [{ id: p.layouts.standard[0].id, name: p.layouts.standard[0].name, fine: true,
      widgets: designs.map((config, i) => ({ ...newWidget("clock"), id: `demo-clock-${i}`, x: (i % 4) * 6, y: Math.floor(i / 4) * 4, w: 6, h: 4, config })) }];
  }));
  await page.waitForTimeout(4000);
  if (wanted("clock-designs")) await shot("clock-designs");
  if (wanted("clock-editor")) {
    await page.evaluate((id) => window.dispatchEvent(new CustomEvent("emberdeck:open-widget-settings", { detail: { id, focus: "" } })), "demo-clock-1");
    await expect(page.getByRole("radiogroup", { name: t("Design"), exact: true })).toBeVisible();
    // A taller window, so the picker's last row (Day arc, World clock) is not cut by the dialog's footer.
    await viewport(1280, 900);
    await page.waitForTimeout(1500);
    await shot("clock-editor");
    await viewport(1280, 720);
    await closeDialogs();
  }
});

test("presets", async () => {
  const presets = ["monitor", "smarthome", "media", "ai", "minimal", "daily"].filter((id) => wanted("presets") || wanted(`preset-${id}`));
  test.skip(!presets.length, "not selected");
  // ("monitor" has the card of the PC actions, lock to shut down. The shim answers them and a Debug build runs none, but
  // where a real host must not even hold them, choose the others by name: "-Only preset-media,preset-daily".)
  for (const id of presets) {
    // Home switches show the demo entities, as after choosing them in the widget's settings.
    await useProfile(demoProfile(id, (p) => p.layouts.standard.flatMap((pg) => pg.widgets).filter((w) => w.kind === "homecontrols")
      .forEach((w) => { w.config.haEntities = ["light.desk", "light.ceiling", "switch.fan", "scene.evening"]; })));
    await page.waitForTimeout(14_000); // the graphs get a few values
    await shot(`preset-${id}`);
  }
});

test("report", async () => {
  test.skip(!wanted("report"), "not selected");
  await useProfile(demoProfile("balanced"));
  await page.waitForTimeout(3000);
  // Report a problem: area and one line, then the check with the invented finding (a refused Home Assistant token).
  await openSettings("report");
  await page.getByRole("button", { name: t("Smart Home & Dienste"), exact: true }).click();
  await page.getByLabel(t("Was ist passiert?"), { exact: true }).fill(lang === "en" ? "The light tiles say “not connected”" : "Die Licht-Kacheln zeigen „nicht verbunden“");
  await page.getByRole("radio", { name: t("Immer"), exact: true }).click();
  await page.getByRole("button", { name: t("Prüfen"), exact: true }).click();
  await page.locator(".report-finding").first().waitFor();
  await page.locator(".report-finding").first().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(700);
  await shot("settings-report");
  // The preview shows exactly the text of the file, with the buttons to save and share it.
  await page.getByRole("button", { name: t("Nein, Bericht ansehen"), exact: true }).click();
  await page.locator(".report-text").waitFor();
  await page.locator(".report-text").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(700);
  await shot("settings-report-preview");
  await closeDialogs();
});

/** The device scenes: the Balanced page without its media card and without the PC-only controls card. With a media card
 *  on the page the device's audio island stays hidden (as on the panel); without it the island sits in the strip above
 *  the cards. The volume tile (with its bar) and the audio device take the media card's place, mute mic the controls'.
 *  On a phone the shortcuts keep their half-width card (two columns of tiles there). Only the PC's demo page changes;
 *  a device follows it automatically. */
function deviceDashboard(p: Profile) {
  const page = p.layouts.standard[0];
  const media = page.widgets.find((w) => w.kind === "media"), controls = page.widgets.find((w) => w.kind === "controls");
  if (!media || !controls) throw new Error("The Balanced demo page has changed: media or controls card missing.");
  page.widgets.push({ id: "demo-audiodevices", kind: "audiodevices", x: media.x + 3, y: media.y, w: 3, h: media.h, config: {} });
  Object.assign(media, { kind: "volume", w: 3, config: {} });
  Object.assign(controls, { kind: "micmute", config: {} });
}

/** Scrolls only the nearest scrolling box (the settings' content pane) so that `selector` starts at its top, or just
 *  below its child `below` (scrollIntoView would also move the dialog itself and cut off its title). */
const scrollPaneTo = (selector: string, below?: string) => page.locator(selector).first().evaluate((el, child) => {
  let box = el.parentElement;
  while (box && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
  if (!box) return;
  const from = child ? el.querySelector(child)?.getBoundingClientRect().bottom ?? el.getBoundingClientRect().top : el.getBoundingClientRect().top;
  box.scrollTop += from - box.getBoundingClientRect().top;
}, below);

/** Opens the folded parts of the settings that `selector` lies in. */
const openPart = (selector: string) => page.locator(selector).first().evaluate((el) => {
  for (let part = el.closest("details"); part; part = part.parentElement?.closest("details") ?? null) part.open = true;
});

// The "Handy & Tablet" window (devices/studio/) as the scenes below use it: a device by its name, the side it lies on, and
// its settings, where one group is open at a time (found by the anchors of the tours).
const drawnDevice = ".st-stage .preview-device";
const deviceWindow = () => expect(page.locator(".phone-studio .st-device").first()).toBeVisible({ timeout: 30_000 });
async function chooseDevice(name: string) {
  // Without room for all of them beside each other there is one button with a list.
  const list = page.locator("button.st-device-list");
  if (await list.count()) { await list.click(); await page.locator(".st-menu-device", { hasText: name }).click(); }
  else await page.locator(".st-device", { hasText: name }).click();
  await expect(page.locator(".st-device[aria-pressed=true], button.st-device-list .st-chip-words:not([hidden])").filter({ hasText: name })).toBeVisible({ timeout: 10_000 });
}
async function turnDevice(side: "portrait" | "landscape") {
  const button = page.locator(".st-side-switch [role=radio]").nth(side === "portrait" ? 0 : 1);
  if ((await button.getAttribute("aria-checked")) !== "true") await button.click();
  await expect(button).toHaveAttribute("aria-checked", "true");
}
async function openHalf(half: "design" | "settings") {
  await page.locator(".st-halves [role=radio]").nth(half === "design" ? 0 : 1).click();
  await expect(page.locator(`.phone-studio[data-half=${half}]`)).toBeVisible();
}
/** One group of the chosen device's settings, by the tours' name for it. */
async function openDeviceGroup(anchor: string) {
  await openHalf("settings");
  const head = page.locator(`[data-tour="${anchor}"] h3 > button`);
  if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
  await expect(head).toHaveAttribute("aria-expanded", "true");
}

/** "Gerät koppeln" (its button already pressed) for an iPhone: which device it is, then the QR code of the first step. */
async function pairIphone() {
  await page.locator('.pairing-kind[data-kind="iphone"]').click({ timeout: 20_000 });
  await expect(page.locator('.pairing[data-step="scan"] .pairing-qr')).toBeVisible({ timeout: 20_000 });
}

// Phone and tablet (optional "Handy & Tablet"): the settings area with the pairing, the window for the devices and the
// phone page itself in its live preview. The status, the three paired devices (neutral demo names), the documentation address
// 192.0.2.10 and the QR code come from the shim's demo (demo-data.ts: demoRemote); the host's own server stays off.
const settingsScenes = ["remote-settings", "remote-settings-usb", "remote-settings-pair"];
const deviceScenes = ["device-center", "device-update-notice", "device-rights", "phone-portrait", "tablet-landscape"];
const remoteScenes = [...settingsScenes, ...deviceScenes];
test("phone and tablet", async () => {
  test.skip(!remoteScenes.some(wanted), "not selected");
  const setRemote = (patch: Record<string, unknown>) => page.evaluate((p) => (window as any).__showcaseSetRemote(p), patch);
  /** The live preview has started and drawn (PreviewFrame drops data-loading), and its graphs have a few values again
   *  (a new size gives the page a new raster). */
  const previewReady = async () => {
    await expect(page.locator(".preview-device").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".preview-device[data-loading]")).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(12_000);
  };
  await useProfile(demoProfile("balanced"));
  await page.waitForTimeout(5000);
  try {
    if (settingsScenes.some(wanted)) {
      // "Beides": the panel stays as it is and the server runs; the settings show the state, the devices and the folded parts.
      await setRemote({ usage: "both" });
      await openSettings("remote");
      await expect(page.locator(".remote-device-list")).toBeVisible({ timeout: 20_000 });
      await scrollPaneTo(".remote-settings");
      await page.waitForTimeout(900);
      if (wanted("remote-settings")) await shot("remote-settings");
      // "Per USB (Android)" further down, in its finished demo state (tool loaded, Demo-Pixel with the current EmberDeck
      // app on the cable, "App automatisch aktualisieren"), from its switch on (the heading just above stays out).
      if (wanted("remote-settings-usb")) {
        // A taller window, so the assistant fits down to "Fertig" and the switch for the app's updates, and ends below it.
        await viewport(1280, 1064);
        await openPart(".remote-usb");
        await scrollPaneTo(".remote-usb", "h3");
        await page.waitForTimeout(900);
        await shot("remote-settings-usb");
        await viewport(1280, 720);
        await scrollPaneTo(".remote-settings");
        await page.waitForTimeout(600);
      }
      if (wanted("remote-settings-pair")) {
        // "Gerät koppeln" for an iPhone, its first step: the QR code with its time, and the address to type instead.
        await page.getByRole("button", { name: t("Gerät koppeln"), exact: true }).first().click();
        await pairIphone();
        await page.waitForTimeout(1200);
        await shot("remote-settings-pair");
      }
      await closeDialogs();
    }
    if (deviceScenes.some(wanted)) {
      // "Handy & Tablet" alone: the PC window is the one for the devices, with the first connected device chosen. The
      // reload of useProfile starts the shim's demo status afresh (usage "panel").
      await useProfile(demoProfile("balanced", deviceDashboard));
      await page.waitForTimeout(3000);
      await setRemote({ usage: "devices" });
      // The pictures for README, banners and docs show paired devices with "Programme starten": every card of the demo
      // page is live there, the shortcut tiles too (the preview never starts anything). A refused card ("Für dieses Gerät
      // nicht freigegeben …") appears only in device-rights, the picture that explains the rights. Only the shim's demo
      // devices change; the reload of the next scene starts them afresh.
      const tier = (id: string, level: string, more: Record<string, unknown> = {}) => native("remote.device.set", { id, tier: level, ...more });
      await tier("demo-device-iphone", "launch");
      await deviceWindow();
      await previewReady();
      if (wanted("device-center")) await shot("device-center");
      if (wanted("device-update-notice")) {
        // The card the update shows once above a device's settings: the one-time raise gave two paired devices every right
        // ("Handys und Tablets dürfen jetzt alles"), with the way to the rights. Gone again for the next pictures.
        await setRemote({ grantsRaised: 2 });
        await openHalf("settings");
        const card = page.locator(".device-raised");
        await expect(card).toBeVisible({ timeout: 10_000 });
        await scrollPaneTo(".device-settings");
        await page.waitForTimeout(900);
        await shot("device-update-notice");
        await setRemote({ grantsRaised: null });
        await expect(card).toHaveCount(0, { timeout: 10_000 });
        await openHalf("design");
      }
      if (wanted("device-rights")) {
        // The chosen device's "Rechte": Demo-Pixel with "Bedienen" and every right of its own granted, "Programme und
        // Shortcuts starten" offered but off, and, as only a phone with the app has it, "Mitteilungen dieses Handys zeigen"
        // on. The section is a long column: the picture has it in its two parts beside each other, what the device may do
        // and what it may show, both as the window draws them.
        await tier("demo-device-pixel", "control", { phoneNotices: true });
        await chooseDevice("Demo-Pixel");
        await openDeviceGroup("device-rights");
        await viewport(1280, 2600);
        await scrollPaneTo('[data-tour="device-rights"]');
        await page.waitForTimeout(1200);
        const section = page.locator('[data-tour="device-rights"]').first(), lists = section.locator(".rights-list");
        await expect(lists).toHaveCount(2);
        const whole = (await section.boundingBox())!, does = (await lists.nth(0).boundingBox())!, shows = (await lists.nth(1).boundingBox())!;
        if (whole.y + whole.height > 2600) throw new Error("The rights do not fit the window.");
        await shotBeside("device-rights", [{ ...whole, height: does.y + does.height - whole.y + 12 }, { ...whole, y: shows.y - 12, height: whole.y + whole.height - shows.y + 12 }]);
        await viewport(1280, 720);
        await openHalf("design");
        await chooseDevice("Demo-iPhone");
        await page.waitForTimeout(800);
      }
      // The phone page of a paired device in its live preview (its reported size, the neutral frame of a paired device),
      // large enough that the drawing is not scaled down.
      await viewport(1920, 1200);
      if (wanted("phone-portrait")) {
        await chooseDevice("Demo-iPhone");
        await turnDevice("portrait");
        await previewReady();
        await shotOf("phone-portrait", page.locator(drawnDevice));
      }
      if (wanted("tablet-landscape")) {
        await tier("demo-device-ipad", "launch");
        await chooseDevice("Demo-iPad");
        await turnDevice("landscape");
        await previewReady();
        const box = await page.locator(drawnDevice).boundingBox();
        if (!box || box.width < box.height) throw new Error("The tablet preview did not turn to landscape.");
        await shotOf("tablet-landscape", page.locator(drawnDevice));
      }
    }
  } finally {
    // Also after a failure: the following scenes start on the panel at the normal size. A failure here must not hide
    // the first one, so it is only ignored.
    await viewport(1280, 720).catch(() => undefined);
    await setRemote({ usage: "panel" }).catch(() => undefined);
    await page.waitForTimeout(1500);
  }
});

// Remote access over a private VPN (optional): the sub-area "Unterwegs (über Tailscale)" of Handy & Tablet switched on and
// ready, and the pairing dialog while it runs (one address, no choice: the paired devices get the way on the road from
// their session). Tailscale's adapter, the invented tailnet address 100.101.102.103, the VPN rule and the self-test come
// from the shim's demo (demo-data.ts: demoVpn); every remote.* command is answered there, so the host's own adapters,
// rules and listeners are never asked and no real address can appear.
const accessScenes = ["remote-access", "remote-access-pair"];
test("remote access", async () => {
  test.skip(!accessScenes.some(wanted), "not selected");
  const setRemote = (patch: Record<string, unknown>) => page.evaluate((p) => (window as any).__showcaseSetRemote(p), patch);
  const ready = demoVpn();
  await useProfile(demoProfile("balanced"));
  await page.waitForTimeout(5000);
  try {
    await setRemote({
      usage: "both", vpn: ready.vpn,
      diagnostics: { checks: ready.checks, running: false, lastRun: new Date().toISOString(), phone: [],
        refusals: { counts: {}, total: 0, last: null, documentServed: { loopback: null, lan: null, vpn: null } } },
    });
    await openSettings("remote");
    await expect(page.locator(".remote-device-list")).toBeVisible({ timeout: 20_000 });
    await openPart(".remote-access");
    await expect(page.locator(".remote-access .vpn-checks")).toBeVisible({ timeout: 20_000 });
    if (wanted("remote-access")) {
      // From the sub-area's heading down to "So richtest du Tailscale ein": the switch, the state and the five ticks, in
      // a window tall enough for all of it.
      await viewport(1280, 1080);
      await scrollPaneTo(".remote-access");
      await page.waitForTimeout(900);
      await shot("remote-access");
      await viewport(1280, 720);
    }
    if (wanted("remote-access-pair")) {
      // "Gerät koppeln" while the way on the road runs: the usual dialog, the home address only.
      await scrollPaneTo(".remote-settings");
      await page.getByRole("button", { name: t("Gerät koppeln"), exact: true }).first().click();
      await pairIphone();
      await page.waitForTimeout(1200);
      await shot("remote-access-pair");
    }
    await closeDialogs();
  } finally {
    await viewport(1280, 720).catch(() => undefined);
    await setRemote({ usage: "panel", vpn: bundle.remote.vpn, diagnostics: null, pairing: null }).catch(() => undefined);
    await page.waitForTimeout(1500);
  }
});

/** Demo-Pixel's own layout for the direct controls (EmberDeck app on the cable, "Bedienen" with every right of its own):
 *  one page with the Discord call, the kitchen timer, the media card and the Home switches, placed for the phone turned
 *  (12 × 6) and upright (6 × 12). "Bedienung" stays "Automatisch": a phone shows direct controls. */
const pixelLayoutId = "demo-layout-pixel";
const pixelTimerId = "demo-phone-timer";
function pixelLayout(p: Profile): DeviceLayout {
  type Place = { x: number; y: number; w: number; h: number };
  const card = (kind: WidgetKind, id: string, land: Place, portrait: Place, config: Widget["config"] = {}): Widget =>
    ({ ...newWidget(kind), id, ...land, portrait, config });
  return {
    id: pixelLayoutId, name: "Demo-Pixel", form: "phone", mode: "custom", hidden: [], columns: 12, orientation: "auto", autoViews: false,
    seenPanelWidgets: Object.values(p.layouts).flat().flatMap((pg) => pg.widgets.map((w) => w.id)),
    standby: { dimNight: false, saver: "off", saverMinutes: 60, shift: false },
    pages: [{ id: "demo-pixel-page", name: "Home", widgets: [
      card("discord", "demo-phone-discord", { x: 0, y: 0, w: 5, h: 3 }, { x: 0, y: 0, w: 6, h: 4 }),
      card("timer", pixelTimerId, { x: 0, y: 3, w: 5, h: 3 }, { x: 3, y: 7, w: 3, h: 5 }),
      card("media", "demo-phone-media", { x: 5, y: 0, w: 3, h: 6 }, { x: 0, y: 7, w: 3, h: 5 }),
      // Tiles tall enough for their state line (the brightness while it is dragged), turned and upright. Upright the card
      // stays three rows high: a full-width card of four rows holds the switches' normal tiles 1.5× (homeNormalSize), and
      // "Automatisch" would show those instead of the direct tiles.
      card("homecontrols", "demo-phone-home", { x: 8, y: 0, w: 4, h: 6 }, { x: 0, y: 4, w: 6, h: 3 },
        { haEntities: ["light.desk", "light.ceiling", "switch.fan", "scene.evening"] }),
    ] }],
  };
}

// The phone's direct controls ("Das Ding selbst ist der Knopf"): Demo-Pixel – the EmberDeck app on the cable, its full
// screen in the window's live preview – with its own layout. Turned: the whole screen with the Discord call in its
// direct form (the people are the buttons, a badge for who is muted, "+N" for the rest), then that "+N" sheet. Upright:
// close-ups of the media card (the cover plays and pauses), the kitchen timer (turn the ring) and the dimmable floor lamp
// while it is dragged. The preview shows the controls and never sends (its frame takes taps only for these pictures; the
// sheet and the drag are the page's own, nothing reaches the PC or Home Assistant).
const directScenes = ["phone-app-landscape", "phone-direct-discord", "phone-direct-media", "phone-direct-timer", "phone-direct-lamp"];
test("phone direct controls", async () => {
  test.skip(!directScenes.some(wanted), "not selected");
  const setRemote = (patch: Record<string, unknown>) => page.evaluate((p) => (window as any).__showcaseSetRemote(p), patch);
  const device = page.locator(".preview-device").first();
  const frame = page.frameLocator(".preview-device iframe").first();
  const previewReady = async () => {
    await expect(device).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".preview-device[data-loading]")).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(8000);
  };
  const wide = async () => { const box = await device.boundingBox(); return !!box && box.width > box.height; };
  const turn = async (landscape: boolean) => {
    await turnDevice(landscape ? "landscape" : "portrait");
    await previewReady();
    if ((await wide()) !== landscape) throw new Error(`The phone preview did not turn to ${landscape ? "landscape" : "portrait"}.`);
    await previewTakesTaps();
  };
  /** The card of a widget in the preview, with its direct controls drawn (data-control-style, controlStyle.ts). */
  const cardOf = (kind: WidgetKind) => frame.locator(`.grid-stack-item[data-widget-kind="${kind}"]`).first();
  const direct = async (kind: WidgetKind) => expect(cardOf(kind).locator('[data-control-style="direct"]')).toHaveCount(1, { timeout: 15_000 });
  // Calm, as a new installation starts ("Bewegung reduzieren" on): no particles over the controls in the close-ups.
  await useProfile(demoProfile("balanced", (p) => { p.deviceLayouts = [pixelLayout(p)]; p.settings.reducedMotion = true; }));
  await page.waitForTimeout(3000);
  try {
    await page.evaluate(() => (window as any).__showcaseSetCrowd(true));
    // The kitchen timer set to 15 minutes, not started (its ring shows the quarter hour).
    await page.evaluate(({ id }) => (window as any).__showcaseSetTimers({ [id]: { duration: 900, end: null, remaining: 900, dndSet: false } }), { id: pixelTimerId });
    await setRemote({ usage: "devices" });
    await native("remote.device.set", { id: "demo-device-pixel", layoutId: pixelLayoutId });
    await deviceWindow();
    await viewport(1920, 1200);
    await chooseDevice("Demo-Pixel");
    // Beside the settings nothing lies over the device: its own page gets the taps.
    await openHalf("settings");
    await turn(true);
    await expect(cardOf("discord").locator(".remote-discord")).toHaveCount(1, { timeout: 15_000 });
    if (wanted("phone-app-landscape")) await shotOf("phone-app-landscape", device);
    if (wanted("phone-direct-discord")) {
      await cardOf("discord").locator(".info-cover").first().click({ position: { x: 30, y: 12 } });
      const sheet = frame.getByRole("dialog").last();
      await expect(sheet).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(900);
      await shotOf("phone-direct-discord", device);
      await page.keyboard.press("Escape");
      await expect(frame.getByRole("dialog")).toHaveCount(0, { timeout: 10_000 });
    }
    if (["phone-direct-media", "phone-direct-timer", "phone-direct-lamp"].some(wanted)) {
      await turn(false);
      for (const kind of ["media", "timer", "homecontrols"] as const) await direct(kind);
      if (wanted("phone-direct-media")) await shotOf("phone-direct-media", cardOf("media"));
      if (wanted("phone-direct-timer")) await shotOf("phone-direct-timer", cardOf("timer"));
      if (wanted("phone-direct-lamp")) {
        // The floor lamp (65 %) dragged down to about a third: the fill and the percentage follow the finger.
        const lamp = cardOf("homecontrols").locator(".home-tile", { hasText: "Floor lamp" }).first();
        const box = await lamp.boundingBox();
        if (!box) throw new Error("The floor lamp's tile is not on screen.");
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        try {
          await page.mouse.move(x, y + box.height * .32, { steps: 16 });
          await expect(lamp).toHaveAttribute("data-dragging", "true", { timeout: 5000 });
          await page.waitForTimeout(400);
          await shotOf("phone-direct-lamp", cardOf("homecontrols"));
        } finally {
          await page.mouse.up();
        }
      }
    }
  } finally {
    await page.evaluate(() => { (window as any).__showcaseSetCrowd(false); (window as any).__showcaseSetTimers({}); }).catch(() => undefined);
    await viewport(1280, 720).catch(() => undefined);
    await setRemote({ usage: "panel" }).catch(() => undefined);
    await page.waitForTimeout(1500);
  }
});

// The Spotify extras in the media card's sheet on a phone (fix 0.31.1): a demo Demo-iPhone with "Bedienen", the media card
// small (its title opens the sheet) and large, a connected demo Spotify account (the shim's spotifyOn, switched on by
// EMBERDECK_SHOWCASE_SPOTIFY=1) and Spotify as the playing app. The preview never sends; its library button is opened
// through the button's own handler, because the preview's gate (SpotifyGate) holds back clicks of a link-less frame.
const spotifyLargeId = "demo-layout-spotify-large";
function spotifyLargeLayout(p: Profile): DeviceLayout {
  const base = pixelLayout(p);
  const card = (kind: WidgetKind, id: string, portrait: { x: number; y: number; w: number; h: number }, config: Widget["config"] = {}): Widget =>
    ({ ...newWidget(kind), id, ...portrait, portrait, config });
  return { ...base, id: spotifyLargeId, name: "Demo-Spotify-gross", pages: [{ id: "demo-spotify-large-page", name: "Home", widgets: [
    card("media", "demo-spotify-media", { x: 0, y: 0, w: 6, h: 8 }),
    card("homecontrols", "demo-spotify-home", { x: 0, y: 8, w: 6, h: 4 }, { haEntities: ["light.desk", "light.ceiling", "switch.fan", "scene.evening"] }),
  ] }] };
}
const spotifyScenes = ["phone-spotify-card", "phone-spotify-sheet", "phone-spotify-library", "phone-spotify-large"];
test("phone spotify sheet", async () => {
  test.skip(!spotifyScenes.some(wanted), "not selected");
  if (process.env.EMBERDECK_SHOWCASE_SPOTIFY !== "1") throw new Error("Run with EMBERDECK_SHOWCASE_SPOTIFY=1 (the demo Spotify account).");
  const setRemote = (patch: Record<string, unknown>) => page.evaluate((p) => (window as any).__showcaseSetRemote(p), patch);
  const device = page.locator(".preview-device").first();
  const frame = page.frameLocator(".preview-device iframe").first();
  const previewReady = async () => {
    await expect(device).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".preview-device[data-loading]")).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(8000);
    await previewTakesTaps();
  };
  const cardOf = (kind: WidgetKind) => frame.locator(`.grid-stack-item[data-widget-kind="${kind}"]`).first();
  const showLayout = async (id: string) => {
    await native("remote.device.set", { id: "demo-device-iphone", tier: "control", layoutId: id });
    await deviceWindow();
    await viewport(1920, 1200);
    await chooseDevice("Demo-iPhone");
    await openHalf("settings");
    await turnDevice("portrait");
    await previewReady();
    await expect(cardOf("media").locator('[data-control-style="direct"]')).toHaveCount(1, { timeout: 15_000 });
  };
  const openSheet = async () => {
    await cardOf("media").locator(".media-direct-title").click();
    await expect(frame.getByRole("dialog").last()).toBeVisible({ timeout: 10_000 });
    // The heart, "Als Nächstes" and the library button only appear once the demo account has answered.
    await expect(frame.locator(".mp-heart button")).toHaveCount(1, { timeout: 40_000 });
    await expect(frame.locator(".mp-low .mp-row img")).toBeVisible({ timeout: 40_000 });
    await page.waitForTimeout(900);
  };
  await useProfile(demoProfile("balanced", (p) => { p.deviceLayouts = [pixelLayout(p), spotifyLargeLayout(p)]; p.settings.reducedMotion = true; }));
  await page.waitForTimeout(3000);
  try {
    await setRemote({ usage: "devices" });
    await showLayout(pixelLayoutId);
    // The Spotify extras need the account to answer first: the card's own retry asks every 30 s, so give it its time.
    if (wanted("phone-spotify-card")) await shotOf("phone-spotify-card", device);
    if (["phone-spotify-sheet", "phone-spotify-library"].some(wanted)) {
      await openSheet();
      if (wanted("phone-spotify-sheet")) await shotOf("phone-spotify-sheet", device);
      if (wanted("phone-spotify-library")) {
        await frame.locator(".mp-low .mp-row").evaluate((el) => {
          const key = Object.keys(el).find((k) => k.startsWith("__reactProps"));
          (el as any)[key!].onClick();
        });
        // The dialog sits inside the gate in React's tree too, so its tabs are called the same way.
        await frame.getByRole("tab", { name: t("Lieblingssongs") }).evaluate((el) => {
          const key = Object.keys(el).find((k) => k.startsWith("__reactProps"));
          (el as any)[key!].onClick();
        });
        await expect(frame.getByRole("tab", { name: t("Lieblingssongs") })).toHaveAttribute("aria-selected", "true");
        await expect(frame.locator(".sp-list .sp-row", { hasText: "Cinder Walk" })).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(900);
        await shotOf("phone-spotify-library", device);
      }
    }
    if (wanted("phone-spotify-large")) {
      await showLayout(spotifyLargeId);
      await openSheet();
      await shotOf("phone-spotify-large", device);
    }
  } finally {
    await viewport(1280, 720).catch(() => undefined);
    await setRemote({ usage: "panel" }).catch(() => undefined);
    await page.waitForTimeout(1500);
  }
});
// Help when a phone does not connect: the USB assistant after "Öffnen und koppeln" in two states and "Es klappt nicht?" (questions answered, then
// the steps from the invented diagnosis in demo-data.ts). Demo-Pixel is on the cable again and is being set up anew
// (left out of the paired devices), its forwarding is active. The next scene's reload starts the demo afresh.
const helpScenes = ["remote-usb-open", "remote-usb-noresponse", "remote-troubleshoot"];
test("phone help", async () => {
  test.skip(!helpScenes.some(wanted), "not selected");
  const setRemote = (patch: Record<string, unknown>) => page.evaluate((p) => (window as any).__showcaseSetRemote(p), patch);
  await useProfile(demoProfile("balanced"));
  await page.waitForTimeout(3000);
  try {
    // A taller window, so the assistant fits from its switch down to its last step.
    await viewport(1280, 1080);
    await setRemote({ usage: "both", hidden: ["demo-device-pixel"], demoOpen: { ok: true, state: "confirmed" },
      usb: { ...bundle.remote.usb, devices: bundle.remote.usb.devices.map((d) => ({ ...d, reversed: true })), opened: null } });
    await openSettings("remote");
    await expect(page.locator(".remote-usb")).toBeVisible({ timeout: 20_000 });
    // The app is on the phone; opened, it pairs: "Das Handy hat die Kopplung gestartet. Prüfe, dass der PC …".
    await expect(page.locator(".remote-usb .usb-step[data-state=active]")).toBeVisible();
    await page.locator(".usb-app-open").click();
    await expect(page.locator(".remote-usb").getByText(t("Das Handy hat die Kopplung gestartet. Prüfe, dass der PC denselben Vergleichscode zeigt wie dein Handy, und bestätige erst dann."))).toBeVisible();
    await page.waitForTimeout(1200);
    await viewport(1280, 1016); // down to the end of this part
    await scrollPaneTo(".usb-steps");
    await page.waitForTimeout(900);
    if (wanted("remote-usb-open")) await shot("remote-usb-open");
    if (wanted("remote-usb-noresponse")) {
      // Nothing arrived from the phone (locked, for example): unlock it and open the app once more.
      await setRemote({ demoOpen: { ok: true, state: "noResponse" } });
      await page.locator(".usb-app-open").click();
      await expect(page.locator(".remote-usb").getByText(t("Vom Handy kam noch nichts an. Entsperre es und tippe noch einmal auf „Öffnen und koppeln“."))).toBeVisible();
      await viewport(1280, 989);
      await scrollPaneTo(".usb-steps");
      await page.waitForTimeout(900);
      await shot("remote-usb-noresponse");
      await viewport(1280, 1080);
    }
    if (wanted("remote-troubleshoot")) {
      // "Es klappt nicht?" for an Android phone on the Wi-Fi whose page does not load; then the steps.
      await page.getByRole("button", { name: t("Es klappt nicht?"), exact: true }).first().click();
      const dialog = page.locator(".trouble-dialog");
      await expect(dialog).toBeVisible({ timeout: 20_000 });
      await dialog.getByRole("radio", { name: /^Android/ }).click();
      await dialog.getByRole("radio", { name: new RegExp(`^${t("WLAN")}`) }).click();
      await dialog.getByRole("radio", { name: new RegExp(`^${t("Seite lädt nicht / Zeitüberschreitung").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).click();
      // The questions fit with "Prüfungen starten" in the dialog's footer; on a lower window they scroll from the end.
      await viewport(1280, 1200);
      await dialog.getByRole("button", { name: t("Prüfungen starten") }).evaluate((el) => {
        let box = el.parentElement;
        while (box && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
        if (box) box.scrollTop = box.scrollHeight;
      });
      await page.waitForTimeout(700);
      await shot("remote-troubleshoot");      await dialog.getByRole("button", { name: t("Prüfungen starten") }).click();
      await expect(dialog.locator(".trouble-steps")).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(900);
      await shot("remote-troubleshoot-result");    }
    await closeDialogs();
  } finally {
    await viewport(1280, 720).catch(() => undefined);
  }
});

// The phone page where the live preview never shows it (phonePages.ts): the card when the PC opened the link but sends no data
// (E-INIT-TIMEOUT, "PC antwortet nicht"), pairing an iPhone with a photo of the PC's code, and photos and files on their way to
// the PC. The built page in a headless Edge of its own; nothing leaves this PC. The last two are drawn in the preview's phone.
const phonePageScenes = ["phone-error", "phone-pair-photo", "phone-send"];
test("phone pages", async () => {
  test.skip(!phonePageScenes.some(wanted), "not selected");
  const appVersion = JSON.parse(await fs.readFile(path.resolve("package.json"), "utf8")).version as string;
  const phone = await phoneBrowser(), look = (as: PhoneLook["as"], fresh = false): PhoneLook => ({ as, language: lang, timeZone, fresh });
  const keep = async (name: string, remote: Page, framed?: PhoneLook["as"]) => {
    const text = (await remote.evaluate(() => document.body.innerText)).toLowerCase(), hit = guard.find((g) => text.includes(g.value.toLowerCase()));
    if (hit) throw new Error(`Capture "${name}" shows private text (${hit.kind}). Nothing was saved.`);
    if (lang === "en" && /[äöüß]/i.test(text)) throw new Error(`Capture "${name}" shows German text: ${text.match(/[^\n]*[äöüß][^\n]*/i)?.[0]}`);
    const picture = await remote.screenshot();
    await fs.mkdir(path.join(out, "shots"), { recursive: true });
    await fs.writeFile(path.join(out, "shots", `${name}.png`), framed ? await inFrame(phone, picture, sizeOf(framed)) : picture);
  };
  try {
    if (wanted("phone-error")) {
      const { page: remote, context } = await openPhone(phone, new DemoPc(appVersion, bundle), look("android"));
      const card = remote.locator(".remote-card", { hasText: t("PC antwortet nicht") });
      await expect(card).toBeVisible({ timeout: 40_000 });
      await expect(card).toContainText("E-INIT-TIMEOUT");
      await remote.waitForTimeout(800);
      await keep("phone-error", remote);
      await context.close();
    }
    if (wanted("phone-pair-photo")) {
      // EmberDeck opened from the Home Screen for the first time: "QR-Code fotografieren", or the short code typed.
      const { page: remote, context } = await openPhone(phone, new DemoPc(appVersion, bundle), look("iphone", true));
      await expect(remote.getByRole("button", { name: t("QR-Code fotografieren"), exact: true })).toBeVisible({ timeout: 40_000 });
      await remote.locator(".remote-pair form input").last().fill("Demo-iPhone");
      await remote.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await remote.waitForTimeout(800);
      await keep("phone-pair-photo", remote, "iphone");
      await context.close();
    }
    if (wanted("phone-send")) {
      // Two photos are there, a video is on its way, a file waits: the demo PC takes that many pieces and no more until the picture is made.
      const pc = new DemoPc(appVersion, bundle, phoneProfile(lang, place)), { page: remote, context } = await openPhone(phone, pc, look("iphone"));
      await expect(remote.locator(".grid-stack-item[data-widget-kind]").first()).toBeVisible({ timeout: 40_000 });
      await remote.waitForTimeout(1500);
      await remote.locator(".remote-sheet-open").click();
      await remote.locator("button.send-entry").click();
      pc.pieces = 60;
      const piece = 262_144, files: [string, string, number][] = [["IMG_2041.jpg", "image/jpeg", 12.6], ["IMG_2042.jpg", "image/jpeg", 9.3], [lang === "en" ? "Beach video.mp4" : "Film vom Strand.mp4", "video/mp4", 90.2], [lang === "en" ? "Train ticket.pdf" : "Fahrkarte.pdf", "application/pdf", 1.4]];
      await remote.locator('.send input[type="file"]').first().setInputFiles(files.map(([name, mimeType, pieces]) => ({ name, mimeType, buffer: Buffer.alloc(Math.round(pieces * piece), 1) })));
      await expect(remote.locator(".send-row[data-state=saved]")).toHaveCount(2, { timeout: 60_000 });
      await remote.waitForTimeout(2000);
      await keep("phone-send", remote, "iphone");
      pc.go();
      await context.close();
    }
  } finally { await phone.close(); }
});

/** The shortcuts of a full card, programs with their pictures (editorRig.ts shortcutsIn), a screenshot in place of the lock: no
 *  profile of a real host gets an action like locking or restarting, although the shim would answer it. */
async function fullShortcuts(): Promise<Shortcut[]> {
  const pictures = await page.evaluate((all) => Promise.all(all.map(({ id, icon }) => new Promise<[string, string]>((done, failed) => {
    const picture = new Image(), canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    picture.onerror = failed;
    picture.onload = () => { canvas.getContext("2d")!.drawImage(picture, 0, 0, 96, 96); done([id, canvas.toDataURL("image/png")]); };
    picture.src = icon;
  }))), demoPrograms.map(({ id, icon }) => ({ id, icon }))).then((all) => Object.fromEntries(all));
  const list = shortcutsIn({ lang }).filter(({ type }) => type !== "power").map((one) => one.icon?.startsWith("demo:") ? { ...one, icon: pictures[one.icon.slice(5)] } : one);
  return [...list, { id: "s-shot", label: "Screenshot", type: "capture", target: "screen:main", sign: "camera" }];
}
type Place = [kind: WidgetKind, x: number, y: number, w: number, h: number, config?: Widget["config"]];
/** One page in the fine raster (24 × 12) with these cards. */
const pageOf = (p: Profile, cards: Place[]) => {
  p.settings.audioIsland = false; // on a page without a media card it would keep a row of its own
  p.layouts.standard = [{ id: p.layouts.standard[0].id, name: p.layouts.standard[0].name, fine: true,
    widgets: cards.map(([kind, x, y, w, h, config]) => ({ ...newWidget(kind), id: `demo-${kind}`, x, y, w, h, config: { ...newWidget(kind).config, ...config } })) }];
};
const cardOnPage = (kind: WidgetKind) => page.locator(`.grid-stack-item[data-widget-kind="${kind}"] .grid-stack-item-content`).first();

// The cards of 0.36: a dashboard for a game evening with "Audiomixer", "HDR", "Aufnahme" and "Vom Handy", then each of the four
// alone and larger. The mixer hears the demo's game, a call and music; the screens, captures, notifications and photos are the
// demo's (demo-data.ts): nothing is switched, captured or received.
const cardScenes: [name: string, kind: WidgetKind, x: number, y: number, h: number][] = [["widget-mixer", "mixer", 0, 0, 6], ["widget-capture", "capture", 12, 0, 6], ["widget-phone", "phone", 0, 6, 4], ["widget-hdr", "hdr", 12, 6, 4]];
test("new widgets", async () => {
  test.skip(!wanted("dashboard-evening") && !cardScenes.some(([name]) => wanted(name)), "not selected");
  const calm = (p: Profile) => { p.settings.reducedMotion = true; }; // no particles over the small cards
  const captureKeys = ["screen:main", "area", "clip:30"];
  // These two are about clips: they are switched on, so the key fills and the sign stands in the menu bar. The key is tapped as a
  // person would, and what it says for a moment ("Gespeichert") has passed.
  const clipSaved = async () => {
    await page.evaluate((replay) => (window as any).__showcaseSetCapture({ replay: { ...replay, mode: "always", asked: true, state: "running", since: Date.now() - 20 * 60_000 } }), bundle.captures.state.replay);
    await page.locator('.grid-stack-item[data-widget-kind="capture"] .cap-key').last().click();
    await expect(page.locator('.grid-stack-item[data-widget-kind="capture"] .cap-last')).toContainText("Clip", { timeout: 10_000 });
    await page.mouse.move(1, 1);
    await page.waitForTimeout(5000);
  };
  if (wanted("dashboard-evening")) {
    const own = await fullShortcuts();
    await useProfile(demoProfile("balanced", (p) => {
      calm(p);
      p.shortcuts = own;
      pageOf(p, [["clock", 0, 0, 6, 4], ["hdr", 0, 4, 6, 4], ["shortcuts", 6, 0, 8, 8], ["media", 14, 0, 10, 4], ["capture", 14, 4, 10, 4, { captureKeys }], ["phone", 0, 8, 12, 4], ["mixer", 12, 8, 12, 4]]);
    }));
    await page.waitForTimeout(3000);
    await clipSaved();
    await shot("dashboard-evening");
  }
  if (cardScenes.some(([name]) => wanted(name))) {
    await useProfile(demoProfile("balanced", (p) => { calm(p); pageOf(p, cardScenes.map(([, kind, x, y, h]): Place => [kind, x, y, 12, h, kind === "capture" ? { captureKeys } : undefined])); }));
    await page.waitForTimeout(3000);
    if (wanted("widget-capture")) await clipSaved();
    for (const [name, kind] of cardScenes) if (wanted(name)) await shotOf(name, cardOnPage(kind));
  }
});

// The two editors that open on the dashboard itself: the card stays the real one, at the left is the shelf. Shortcuts with the
// demo's programs and games (invented names and drawings), an own widget with the values of the demo PC.
const editorScenes = ["shortcut-editor", "widget-editor"];
test("editors", async () => {
  test.skip(!editorScenes.some(wanted), "not selected");
  const own = await fullShortcuts();
  await useProfile(demoProfile("balanced", (p) => {
    p.settings.reducedMotion = true;
    p.shortcuts = own;
    pageOf(p, [["clock", 0, 0, 6, 4], ["shortcuts", 6, 0, 8, 8], ["media", 14, 0, 10, 5, { visualizerOff: true }], ["controls", 0, 4, 6, 4], ["custom", 0, 8, 14, 4, { title: lang === "de" ? "Mein PC" : "My PC", custom: mineIn({ lang }) }], ["weather", 14, 5, 10, 7]]);
  }));
  await page.waitForTimeout(10_000); // the own widget's line gets a few values
  for (const [name, id, area] of [["shortcut-editor", "demo-shortcuts", 0], ["widget-editor", "demo-custom", 1]] as const) {
    if (!wanted(name)) continue;
    await page.evaluate((id) => window.dispatchEvent(new CustomEvent("emberdeck:edit-widget", { detail: { id } })), id);
    const editor = page.locator(".we-layer");
    await expect(editor).toBeVisible();
    await editor.locator(".we-areas > button").nth(area).click();
    await page.waitForTimeout(1500);
    await shot(name);
    await editor.locator(".we-done").click();
    await expect(editor).toHaveCount(0);
    await page.waitForTimeout(500);
  }
});

test("customise", async () => {
  test.skip(!wanted("customise"), "not selected");
  await useProfile(demoProfile("balanced"));
  await page.waitForTimeout(4000);
  await openSettings("appearance");
  await page.waitForTimeout(800);
  await shot("settings");
  await page.locator('[data-tour="settings-tab-themes"]').first().click();
  await page.waitForTimeout(1200);
  await shot("settings-themes");
  // The window lists only the areas of the chosen group: an area of another one opens directly.
  await closeDialogs();
  await openSettings("help");
  await page.waitForTimeout(500);
  await shot("settings-help");
  // Search across the settings (typo on purpose: the search is forgiving); the magnifier in the title bar opens it.
  await page.getByRole("button", { name: t("Einstellungen suchen"), exact: true }).click();
  await page.locator(".settings-search input").fill(lang === "en" ? "brightnes" : "helligkiet");
  await page.waitForTimeout(600);
  await shot("settings-search");
  await page.getByRole("button", { name: t("Suche schließen"), exact: true }).click();
  // Security & compatibility with the invented state (Smart App Control on, the CPU sensor service blocked).
  await closeDialogs();
  await openSettings("security");
  await page.waitForTimeout(800);
  await shot("settings-security");
  await page.locator(".security-guide").first().evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(600);
  await shot("settings-security-guide");
  await closeDialogs();
  // The guide page for an optional integration (Discord), opened as from the widget.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("emberdeck:open-guide", { detail: "discord" })));
  await page.waitForTimeout(900);
  await shot("guide-discord");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await openSettings();
  await page.getByRole("button", { name: t("Layout anpassen"), exact: true }).click();
  await page.waitForTimeout(1200);
  await shot("edit-mode");
  // The widget library has its own scenes (test "widget library" below).
  await page.getByRole("button", { name: t("Fertig"), exact: true }).click();
});

// The widget library (0.34): the chosen widget live with the demo data at the size it gets, its sizes, quick option and
// the small map of the page (a Start page with room left); a missing integration with the widget's real state and
// "Einrichten" (the copy without Home Assistant); the preview as a page of its own on a 7" panel.
test("widget library", async () => {
  test.skip(!["widget-library", "widget-library-setup", "widget-library-small"].some(wanted), "not selected");
  await useProfile(demoProfile("balanced", (p) => { p.layouts.standard[0].widgets = p.layouts.standard[0].widgets.filter((w) => w.y === 0); }));
  await page.waitForTimeout(8000); // several snapshots, so the hardware graph has a history
  const library = page.locator(".library-dialog");
  const openLibrary = async () => {
    if (!(await page.locator('[data-tour="add-widget"]').count())) {
      await openSettings();
      await page.getByRole("button", { name: t("Layout anpassen"), exact: true }).click();
      await page.waitForTimeout(1200);
    }
    await page.locator('[data-tour="add-widget"]').click();
    await expect(library).toBeVisible();
    await page.waitForTimeout(800);
  };
  const pick = async (name: string) => { await library.getByRole("option", { name: exact(name) }).click(); await page.waitForTimeout(1500); };
  await openLibrary();
  await pick("Hardware");
  const history = library.getByRole("radio", { name: t("Verlauf"), exact: true });
  await history.click();
  // Back to the top of that side: the chosen widget itself is there.
  await history.evaluate((el) => { for (let box = el.parentElement; box; box = box.parentElement) if (box.scrollTop > 0) box.scrollTop = 0; });
  await page.waitForTimeout(14_000); // the history gets a few values
  if (wanted("widget-library")) await shot("widget-library");
  await closeDialogs();
  if (wanted("widget-library-setup")) {
    await page.evaluate(() => (window as any).__showcaseSetFresh(true));
    await openLibrary();
    await pick("Home-Schalter");
    await shot("widget-library-setup");
    await closeDialogs();
    await page.evaluate(() => (window as any).__showcaseSetFresh(false));
  }
  if (wanted("widget-library-small")) {
    await viewport(800, 480);
    await openLibrary();
    await pick("Timer");
    await shot("widget-library-small");
    await closeDialogs();
    await viewport(1280, 720);
  }
  await page.getByRole("button", { name: t("Fertig"), exact: true }).click();
});

// The designable Standby (0.34): the template picker in Einstellungen → Feste Seiten with its live previews, five
// templates as the view shows them (the demo weather and the demo Home Assistant calendar; the photo frame with the demo
// pictures), the layout editor on the Standby page, and a phone's clock screen saver with a design and info lines in the
// device centre's preview of it (Demo-iPhone with every data area).
const standbyScenes = ["standby-templates", "standby-nightstand", "standby-clockweather", "standby-infowall", "standby-oled", "standby-photo", "standby-editor", "phone-screensaver"];
test("standby", async () => {
  test.skip(!standbyScenes.some(wanted), "not selected");
  const demoPhotos = { id: "0123456789abcdef", name: lang === "en" ? "Holiday" : "Urlaub", kind: "folder" as const };
  const withTemplate = (id: StandbyTemplateId) => demoProfile("balanced", (p) => {
    applyStandbyTemplate(p, id, { weather: true, calendar: true });
    if (id === "photoFrame") p.settings.standby = { ...p.settings.standby!, photoSource: demoPhotos };
  });
  if (wanted("standby-templates")) {
    await useProfile(demoProfile("balanced"));
    await page.waitForTimeout(3000);
    // A taller window, so the heading, all six templates and "Anpassen" are in the picture.
    await viewport(1280, 1000);
    await openSettings("pages");
    await scrollPaneTo(".standby-heading");
    await page.waitForTimeout(4000); // the previews mount when they come into view and read their data
    await shot("standby-templates");
    await closeDialogs();
    await viewport(1280, 720);
  }
  const templateViews: [string, StandbyTemplateId][] = [["standby-nightstand", "nightstand"], ["standby-clockweather", "clockWeather"], ["standby-infowall", "infoWall"],
    ["standby-oled", "minimalOled"], ["standby-photo", "photoFrame"]];
  for (const [name, id] of templateViews) {
    if (!wanted(name)) continue;
    await useProfile(withTemplate(id));
    await page.waitForTimeout(2500);
    await openView("Standby", id === "infoWall" ? 16_000 : 3000); // the hardware graph gets a few values
    await shot(name);
    await openView("Start");
  }
  if (wanted("standby-editor")) {
    await useProfile(withTemplate("nightstand"));
    await page.waitForTimeout(3000);
    await openSettings("pages");
    await scrollPaneTo(".standby-templates");
    await page.getByRole("button", { name: t("Anpassen"), exact: true }).click();
    await expect(page.locator(".grid-stack.editing")).toBeVisible();
    await page.waitForTimeout(1500);
    await shot("standby-editor");
    await page.getByRole("button", { name: t("Fertig"), exact: true }).click();
    await openView("Start");
  }
  if (wanted("phone-screensaver")) {
    const setRemote = (patch: Record<string, unknown>) => page.evaluate((p) => (window as any).__showcaseSetRemote(p), patch);
    await useProfile(demoProfile("balanced"));
    await page.waitForTimeout(3000);
    try {
      await setRemote({ usage: "devices" });
      await deviceWindow();
      await chooseDevice("Demo-iPhone");
      await openDeviceGroup("device-standby");
      await page.waitForTimeout(1500);
      const panel = page.locator('[data-tour="device-standby"]');
      await panel.getByRole("radiogroup", { name: t("Wenn es gerade niemand benutzt"), exact: true }).getByRole("radio", { name: t("Uhr"), exact: true }).click();
      await panel.getByRole("radiogroup", { name: t("Uhr des Bildschirmschoners"), exact: true }).getByRole("radio", { name: t("Flip"), exact: true }).click();
      await panel.getByRole("button", { name: t("Mehr anzeigen"), exact: true }).click();
      for (const line of ["Datum", "Wetter", "Nächster Termin"]) {
        const toggle = panel.getByRole("switch", { name: t(line), exact: true });
        if ((await toggle.getAttribute("aria-checked")) !== "true") await toggle.click();
      }
      // A taller window, so the section fits from the saver's clock down to its preview.
      await viewport(1280, 1200);
      await scrollPaneTo('[data-tour="device-standby"]');
      await page.waitForTimeout(14_000); // the phone's graphs get a few values
      await shot("phone-screensaver");
    } finally {
      await viewport(1280, 720).catch(() => undefined);
      await setRemote({ usage: "panel" }).catch(() => undefined);
      await page.waitForTimeout(1500);
    }
  }
});

test("themes", async () => {
  test.skip(!wanted("themes"), "not selected");
  await useProfile(demoProfile("balanced"));
  await page.waitForTimeout(3000);
  for (const [label, id] of [[themeLabel("Weihnachtsabend", "dunkel"), "xmas"], [themeLabel("Neon-Horizont", "dunkel"), "cyber"], [themeLabel("Kirschblüte", "hell"), "sakura-light"], [themeLabel("Tiefsee", "dunkel"), "ocean"], [themeLabel("Winterzauber", "dunkel"), "winter"], [themeLabel("Honigbär", "hell"), "bear-light"]]) {
    const christmas = id === "xmas";
    if (christmas && !inSeason(packById("xmas"))) { console.log("theme-xmas: skipped. The Christmas theme is there from 1 December to 6 January only; the picture from then stays."); continue; }
    await page.evaluate((on) => document.documentElement.toggleAttribute("data-christmas", on), christmas);
    await pickTheme(label);
    await shot(`theme-${id}`);
  }
});

// The hardware detail views (0.34): a tap on the hardware card's processor row opens its view (load, cores, the last
// hour, the top programs), the graphics card one tab further; the network view with the speed test's demo result and its
// history, and a run in progress; on Demo-Pixel the processor's view as the card's sheet. Demo data only: the shim draws
// the hour, lists invented programs and plays a short demo run of the speed test (nothing is measured).
const hardwareScenes = ["hardware-details", "hardware-details-gpu", "hardware-details-ram", "hardware-details-drives", "hardware-details-temps",
  "speedtest", "speedtest-running", "phone-hardware-sheet"];
const hardwareLayoutId = "demo-layout-hardware";
function hardwareLayout(p: Profile): DeviceLayout {
  const card = (kind: WidgetKind, id: string, portrait: { x: number; y: number; w: number; h: number }): Widget => ({ ...newWidget(kind), id, ...portrait, portrait, config: {} });
  return { ...pixelLayout(p), id: hardwareLayoutId, name: "Demo-Hardware", pages: [{ id: "demo-hardware-page", name: "Home", widgets: [
    card("sensors", "demo-phone-sensors", { x: 0, y: 0, w: 6, h: 6 }),
    card("network", "demo-phone-network", { x: 0, y: 6, w: 6, h: 4 }),
  ] }] };
}
test("hardware details", async () => {
  test.skip(!hardwareScenes.some(wanted), "not selected");
  await useProfile(demoProfile("balanced"));
  await page.waitForTimeout(4000);
  const dialog = page.getByRole("dialog").last();
  /** The speed test below the window's head, alone or with the last hour's charts above it: nothing stands cut at the edge. */
  const showSpeed = async (charts = false) => {
    await page.waitForTimeout(600);
    for (let i = 0; i < 3; i++) {
      const high = await dialog.locator(".hw-speed").evaluate((part, charts) => {
        const figure = charts ? part.ownerDocument.querySelector("figure.hw-chart")! : null, heads = [...part.ownerDocument.querySelectorAll("h2, h3, h4")];
        const first = figure ? heads.filter((head) => head.compareDocumentPosition(figure) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)! : part, high = part.getBoundingClientRect().bottom - first.getBoundingClientRect().top;
        let box = part.parentElement!;
        while (!(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement!;
        box.scrollTop += first.getBoundingClientRect().top - box.getBoundingClientRect().top - 18;
        return high;
      }, charts);
      if (i < 2) await viewport(1280, Math.ceil(high) + 78 + 2 * 18);
    }
    await page.waitForTimeout(900);
  };
  try {
    if (hardwareScenes.filter((name) => name !== "phone-hardware-sheet").some(wanted)) {
      await viewport(1280, 900); // taller than the usual 720 so the hour's charts under the stat cards show in full
      await page.waitForTimeout(1500);
      await page.locator('.sensor-open[data-detail="cpu"]').first().click(); // its name also carries the model and the temperature
      await expect(dialog.getByRole("tab", { name: "CPU", exact: true })).toHaveAttribute("aria-selected", "true");
      await expect(dialog.locator("figure.hw-chart path.hw-chart-line").first()).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(2500);
      if (wanted("hardware-details")) await shot("hardware-details");
      if (wanted("hardware-details-gpu")) {
        await dialog.getByRole("tab", { name: "GPU", exact: true }).click();
        await expect(dialog.locator("figure.hw-chart path.hw-chart-line").first()).toBeVisible({ timeout: 15_000 });
        await page.waitForTimeout(1500);
        await shot("hardware-details-gpu");
      }
      // Memory with its top programs, the drives, and the temperatures with the sensor status (the former "Sensorstatus").
      for (const [tab, name] of [["RAM", "hardware-details-ram"], [t("Laufwerke"), "hardware-details-drives"], [t("Temperaturen"), "hardware-details-temps"]] as const) {
        if (!wanted(name)) continue;
        await dialog.getByRole("tab", { name: tab, exact: true }).click();
        await page.waitForTimeout(2500);
        // Framed from the top like the processor's view (tabs visible); the dialog is as tall as the window allows.
        await shot(name);
      }
      if (wanted("speedtest") || wanted("speedtest-running")) {
        await dialog.getByRole("tab", { name: t("Netzwerk"), exact: true }).click();
        // The charts above the speed test first (they push it down once the hour has loaded).
        await expect(dialog.locator("figure.hw-chart path.hw-chart-line").first()).toBeVisible({ timeout: 15_000 });
        if (wanted("speedtest")) {
          await page.evaluate(() => (window as any).__showcaseSetSpeed(30));
          await expect(dialog.locator(".hw-speed-result")).toBeVisible({ timeout: 10_000 });
          await showSpeed();
          await shot("speedtest");
        }
        if (wanted("speedtest-running")) {
          await page.evaluate(() => (window as any).__showcaseSetSpeed(4.6));
          await expect(dialog.locator(".hw-speed-running")).toBeVisible({ timeout: 10_000 });
          await showSpeed(true);
          await shot("speedtest-running");
        }
      }
      await closeDialogs();
    }
    if (wanted("phone-hardware-sheet")) {
      const setRemote = (patch: Record<string, unknown>) => page.evaluate((p) => (window as any).__showcaseSetRemote(p), patch);
      const device = page.locator(".preview-device").first();
      const frame = page.frameLocator(".preview-device iframe").first();
      await useProfile(demoProfile("balanced", (p) => { p.deviceLayouts = [hardwareLayout(p)]; p.settings.reducedMotion = true; }));
      await setRemote({ usage: "devices" });
      await native("remote.device.set", { id: "demo-device-pixel", layoutId: hardwareLayoutId });
      await deviceWindow();
      await viewport(1920, 1200);
      await chooseDevice("Demo-Pixel");
      await openHalf("settings");
      await turnDevice("portrait");
      await expect(device).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(".preview-device[data-loading]")).toHaveCount(0, { timeout: 30_000 });
      await page.waitForTimeout(8000);
      await previewTakesTaps();
      await frame.locator('.grid-stack-item[data-widget-kind="sensors"] .sensor-open').first().click();
      await expect(frame.getByRole("dialog").last()).toBeVisible({ timeout: 10_000 });
      await expect(frame.locator(".hw-program-list li").first()).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(1500);
      await shotOf("phone-hardware-sheet", device);
      await page.keyboard.press("Escape");
    }
  } finally {
    await page.evaluate(() => (window as any).__showcaseSetSpeed(null)).catch(() => undefined);
    await viewport(1280, 720).catch(() => undefined);
    await page.evaluate(() => (window as any).__showcaseSetRemote({ usage: "panel" })).catch(() => undefined);
    await page.waitForTimeout(1500);
  }
});

test("clips", async () => {
  // "-Only clip-views" picks one clip: the group runs, and inside it only the named clips.
  test.skip(!wanted("clip") && !only?.some((o) => o.startsWith("clip-")), "not selected");
  const was = scale;
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await useProfile(demoProfile("balanced"));
  await page.waitForTimeout(6000);
  if (wanted("clip-views")) await record("clip-views", async () => {
    await page.waitForTimeout(1800);
    await page.evaluate(() => (window as any).__showcaseSetGaming(true));
    for (const [label] of [["Gaming"], ["Medien"], ["Standby"], ["Start"]]) {
      await page.getByRole("button", { name: t("Ansichten"), exact: true }).click();
      await page.waitForTimeout(900);
      await page.getByRole("dialog").getByRole("button", { name: t(label), exact: true }).click();
      await page.waitForTimeout(label === "Start" ? 1800 : 2600);
    }
    await page.evaluate(() => (window as any).__showcaseSetGaming(false));
  });
  if (wanted("clip-edit")) await record("clip-edit", async () => {
    await page.waitForTimeout(1000);
    await openSettings();
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: t("Layout anpassen"), exact: true }).click();
    await page.waitForTimeout(1200);
    // Dropped in the middle of the next one, the first widget changes places with it; Undo puts both back.
    const [r, next] = await Promise.all([0, 1].map(async (index) => (await page.locator(".grid-stack-item").nth(index).locator(".grid-stack-item-content").boundingBox())!));
    await page.mouse.move(r.x + 40, r.y + 16);
    await page.mouse.down();
    await page.mouse.move(next.x + next.width / 2, next.y + next.height / 2, { steps: 30 });
    await page.waitForTimeout(700);
    await page.mouse.up();
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: t("Rückgängig"), exact: true }).click();
    await page.waitForTimeout(1100);
    await page.locator('[data-tour="add-widget"]').click();
    await page.waitForTimeout(1600);
    await closeDialogs();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: t("Fertig"), exact: true }).click();
    await page.waitForTimeout(1200);
  });
  if (wanted("clip-themes")) await record("clip-themes", async () => {
    await page.waitForTimeout(1200);
    for (const label of [themeLabel("Tiefsee", "dunkel"), themeLabel("Kirschblüte", "hell"), themeLabel("Neon-Horizont", "dunkel"), themeLabel("Ember", "dunkel")]) {
      await openSettings("themes");
      await page.waitForTimeout(500);
      await page.getByRole("button", { name: label, exact: true }).click();
      await page.waitForTimeout(700);
      await closeDialogs();
      await page.waitForTimeout(2400);
    }
  });
  if (wanted("clip-phone")) {
    // Pairing a phone in the window for the devices (with "Handy & Tablet" alone the PC window): Gerät koppeln asks which
    // device it is and leads through its steps (demo QR code, Home Screen, short code), the device arrives ("ist gekoppelt",
    // it may only look), "Jetzt gestalten" shows its live preview. The comparison code is confirmed in a Windows dialog of
    // the host, which a WebView capture cannot show; the step "Zahlen vergleichen" says so. The shim plays the device's
    // arrival: Demo-iPhone leaves the demo list before and comes back as a new device with "Nur ansehen"; afterwards the
    // demo is as before.
    const setRemote = (patch: Record<string, unknown>) => page.evaluate((p) => (window as any).__showcaseSetRemote(p), patch);
    // The same demo page as the phone pictures (the island in the strip, the volume tile with its bar).
    await useProfile(demoProfile("balanced", deviceDashboard));
    // The status as read now (usage "panel": the shim reports every device as not connected); they are connected again
    // once the server runs.
    const before = (await native<{ devices: Record<string, unknown>[] }>("remote.status")).devices
      .map((d): Record<string, unknown> => ({ ...d, connected: true }));
    const phone = before.find((d) => d.id === "demo-device-iphone")!;
    try {
      await expect(page.locator(".toast")).toHaveCount(0, { timeout: 15_000 });
      await setRemote({ usage: "devices", devices: before.filter((d) => d !== phone) });
      await deviceWindow();
      await expect(page.locator(".preview-device[data-loading]")).toHaveCount(0, { timeout: 30_000 });
      await page.waitForTimeout(6000);
      await record("clip-phone", async () => {
        await page.waitForTimeout(800);
        await page.locator('[data-tour="device-bar"]').getByRole("button", { name: t("Gerät koppeln"), exact: true }).click();
        const on = page.locator(".pairing-nav .primary-button");
        const step = (id: string) => expect(page.locator(`.pairing[data-step="${id}"]`)).toBeVisible({ timeout: 10_000 });
        await step("kind");
        await page.waitForTimeout(1100);
        await pairIphone();
        await page.waitForTimeout(1800);
        await on.click();
        await step("home");
        await page.waitForTimeout(1500);
        await on.click();
        await step("code");
        await page.waitForTimeout(1500);
        await setRemote({ pairing: null, pairingState: "asking" });
        await step("compare");
        await page.waitForTimeout(1500);
        await setRemote({ pairingState: null, devices: [...before.filter((d) => d !== phone),
          { ...phone, tier: "view", pcActions: false, haScripts: false, pairedAt: new Date().toISOString(), lastSeen: new Date().toISOString() }] });
        await step("done");
        await page.waitForTimeout(1800);
        await on.click();
        await expect(page.locator(".st-device[aria-pressed=true]", { hasText: "Demo-iPhone" })).toBeVisible({ timeout: 10_000 });
        await expect(page.locator(".preview-device[data-loading]")).toHaveCount(0, { timeout: 20_000 });
        await page.waitForTimeout(2600);
      });
    } finally {
      // Back to the panel with the demo as before (also after a failure; a failure here must not hide the first one).
      await closeDialogs().catch(() => undefined);
      await setRemote({ usage: "panel", pairing: null, pairingState: null, devices: before }).catch(() => undefined);
      await useProfile(demoProfile("balanced")).catch(() => undefined);
    }
  }
  if (wanted("clip-setup")) {
    // The first frame is also the poster: the theme clip's toast must be gone and the setup faded in completely,
    // otherwise the poster shows the dashboard through the setup with a toast on top.
    await expect(page.locator(".toast")).toHaveCount(0, { timeout: 15_000 });
    await openSettings("help");
    await page.getByRole("button", { name: t("Einrichtung erneut starten") }).click();
    await expect(page.locator(".setup")).toBeVisible();
    await page.waitForTimeout(1200);
    await record("clip-setup", async () => {
      await page.waitForTimeout(1500);
      await page.getByRole("button", { name: new RegExp(`${t("Selbst einrichten")}|${t("Neu zusammenstellen")}`) }).click();
      await page.waitForTimeout(1300);
      await page.getByRole("radio", { name: new RegExp(`^${t("Zweiter Bildschirm")}`) }).click();
      await page.locator(".setup-next").click();
      await page.waitForTimeout(900);
      if (await page.locator(".display-step").count()) { await page.locator(".setup-next").click(); await page.waitForTimeout(900); }
      for (const name of ["Gaming", "Musik & Medien"]) { await page.getByRole("button", { name: exact(name) }).click(); await page.waitForTimeout(350); }
      await page.waitForTimeout(500);
      await page.locator(".setup-next").click();
      await page.waitForTimeout(1600);
      for (const name of ["Gaming", "Ausgewogen", "Für dich"]) { await page.getByRole("radio", { name: exact(name) }).first().click(); await page.waitForTimeout(1300); }
      await page.locator(".setup-next").click();
      await page.waitForTimeout(1800);
    });
    await page.getByRole("button", { name: t("Abbrechen") }).click().catch(() => undefined);
  }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: was, mobile: false });
});
