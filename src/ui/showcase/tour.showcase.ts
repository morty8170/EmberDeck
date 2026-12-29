// The guided tour in the real host, with the demo devices of shim.ts: the first tour of every use of EmberDeck ("first"),
// what's new in 0.36 ("news"), and from Hilfe & Info the chapter about phones and tablets ("help"), the tour of 0.31
// ("earlier") and those of the other versions before, one after the other ("older"), in German and English, with and without
// a paired device. For every step it checks what a person needs – the card lies inside the window and off the control it
// explains, its buttons stand in one line, no text is cut off, the control can be touched, nothing German is left in
// English – and takes a picture to look at. "again" uses Hilfe & Info a second time: its links, and a chapter seen before
// that is paused and goes on. Needs a Debug host with an empty --data-dir and --inspect-ui (EMBERDECK_SHOWCASE_PORT); the
// pictures go to EMBERDECK_SHOWCASE_OUT. TOUR_RUNS picks "tour:usage:devices:lang:size:cards", any part may be empty (all of
// them), several separated by spaces: "first:devices:3:en:800x480 news::0". Cards, what's new only: the shortcuts and the
// mixer card on the page shown ("here", also when left empty), on another one ("away"), nowhere ("none"), a mixer card
// without its title row ("plain"), or a shortcuts card whose long press does something of its own ("taken"). TOUR_LOOKS is the design, the brightness and the text size, "classic-dark-100
// glass-light-140". After what's new the dashboard has to be as before. TOUR_MINUTES starts no further one after that time
// and names those left out. TOUR_TRY=1 also does in "Handy & Tablet" what the cards say (drag a widget, choose a size,
// turn, add a page), with the tour running. TOUR_CLIPS=1 has the last seconds switched on, with their sign in the menu bar.
import { test, expect, chromium, type CDPSession, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { installShim } from "./shim";
import { demoBundle } from "./demo-data";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import { applyPreset, allCapabilities, presetById } from "../src/onboarding/presets";
import { tours } from "../src/onboarding/newsTour";
import { chapters as allChapters } from "../src/onboarding/tourChapters";
import { setLanguage } from "../src/i18n";
import { applyScheme } from "../src/themes";
import type { Profile, Widget } from "../src/types";

const port = process.env.EMBERDECK_SHOWCASE_PORT ?? "9850", out = path.resolve(process.env.EMBERDECK_SHOWCASE_OUT ?? "../../artifacts/tour");
const version = "0.36.0", tries = process.env.TOUR_TRY === "1", until = Date.now() + Number(process.env.TOUR_MINUTES || 1440) * 60_000;
const parts = [["first", "news", "help", "earlier", "older", "again"], ["devices", "both", "panel"], ["3", "0"], ["de", "en"], ["1540x720", "800x480"]] as const;
const looks = (process.env.TOUR_LOOKS || "classic-dark-100").split(/\s+/);
interface Run { tour: string; usage: string; devices: number; lang: "de" | "en"; size: string; cards: string; look: string }
const runs: Run[] = (process.env.TOUR_RUNS ?? ":").split(/\s+/).filter(Boolean).flatMap((text) => {
  const wanted = text.split(":");
  const [tour, usage, devices, lang, size] = parts.map((all, i) => (wanted[i] ? [wanted[i]] : [...all]));
  return looks.flatMap((look) => lang.flatMap((l) => size.flatMap((s) => tour.flatMap((t) => usage.flatMap((u) => devices
    // Without phones and tablets there is nothing to pair.
    .filter((d) => u !== "panel" || d === devices[0])
    .map((d) => ({ tour: t, usage: u, devices: Number(d), lang: l as Run["lang"], size: s, cards: wanted[5] || "here", look })))))));
});

const bundle = demoBundle();
// As after the update: the last seconds are off, and nobody was asked yet.
if (process.env.TOUR_CLIPS !== "1") Object.assign(bundle.captures.state.replay, { mode: "off", state: "off", since: undefined, asked: false });

let page: Page, cdp: CDPSession;
const native = (method: string, args: unknown = {}) => page.evaluate(({ method, args }) => new Promise<any>((resolve, reject) => {
  const bridge = (window as any).chrome.webview, id = crypto.randomUUID(), timer = setTimeout(() => reject(new Error(`native ${method} timed out`)), 30_000);
  const listener = (e: MessageEvent) => { if (e.data?.id !== id) return; clearTimeout(timer); bridge.removeEventListener("message", listener); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.result); };
  bridge.addEventListener("message", listener);
  bridge.postMessage({ id, method, args });
}), { method, args });

/** The host answers its own version; what's new of `version` shows only in that one. Runs in the page, after the shim. */
function answerVersion(shown: string) {
  const bridge = (window as any).chrome?.webview, { addEventListener: add, removeEventListener: remove } = bridge ?? {};
  if (!add || bridge.asVersion) return;
  const own = new Map<unknown, unknown>();
  bridge.asVersion = shown;
  bridge.addEventListener = (type: string, fn: (e: { data: any }) => void) => {
    const wrapped = (e: { data: any }) => fn(e.data?.result?.app ? { data: { ...e.data, result: { ...e.data.result, version: shown, app: { ...e.data.result.app, version: shown } } } } : e);
    own.set(fn, wrapped);
    add(type, wrapped);
  };
  bridge.removeEventListener = (type: string, fn: unknown) => remove(type, own.get(fn) ?? fn);
}
/** Every state the card was in, however short: a text or a place that flashes by belongs in the report. Also how many
 * shapes the cut-out had since it was asked last (one: it jumped, many: it glided). */
function watchCard() {
  const seen = ((window as any).tourSeen = [] as { title: string; text: string; at: string; time: number }[]);
  const shapes = ((window as any).tourShapes = new Set<string>());
  const look = () => {
    const shade = document.querySelector(".tour-shade");
    if (shade) shapes.add(getComputedStyle(shade).clipPath);
    const card = document.querySelector<HTMLElement>(".tour-card");
    if (card) {
      const now = { title: card.querySelector("h2")?.textContent ?? "", text: card.querySelector("p")?.textContent ?? "", at: `${card.style.left} ${card.style.top}`, time: Math.round(performance.now()) }, last = seen.at(-1);
      if (!last || last.title !== now.title || last.text !== now.text || last.at !== now.at) seen.push(now);
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/** The Start pages for what's new: the shortcuts and the mixer card, two of its steps are about them, where `cards` says. */
function placeCards(p: Profile, cards: string) {
  const [first] = p.layouts.standard, card = (kind: Widget["kind"], x: number): Widget => ({ ...newWidget(kind), id: `demo-${kind}`, x, y: 3, w: 3, h: 3 });
  first.widgets = first.widgets.filter((w) => w.kind !== "shortcuts" && w.kind !== "controls");
  const mixer = card("mixer", 6), both = [cards === "plain" ? { ...mixer, config: { hideTitle: true } } : mixer, card("shortcuts", 9)];
  if (cards === "taken") both[1].config = { longPress: { kind: "deck", action: "micMute" } };
  if (cards === "here" || cards === "plain" || cards === "taken") first.widgets.push(...both); else first.widgets.push(card("timer", 6), card("volume", 9));
  if (cards === "away") p.layouts.standard.push({ id: "demo-clock", name: "Demo", widgets: [newWidget("clock")] }, { id: "demo-own", name: "Demo", widgets: both });
}
function profileOf({ tour, lang, cards, look }: Run): Profile {
  setLanguage(lang); // the names a template gives its pages and tiles
  const p = applyPreset(defaultProfile(), presetById("balanced")!, allCapabilities(), "replace"), [design, scheme, size] = look.split("-");
  if (tour === "news") placeCards(p, cards);
  Object.assign(p.settings, { language: lang, autoMode: false, reducedMotion: false, schema: profileSchema, interfaceDesign: design, fontScale: Number(size) / 100,
    weather: { enabled: true, name: "Berlin", latitude: 52.52, longitude: 13.405, unit: "celsius" },
    onboarding: { setup: "done", community: { done: true }, remoteOffer: { done: true }, designAsked: true, toursOffered: tour === "older" ? ["0.31.0", version] : Object.keys(tours).filter((key) => key !== (tour === "earlier" ? "0.31.0" : version)),
      ...(tour === "first" ? { seenVersion: version, tourOffer: true } : { seenVersion: tour === "news" ? "0.35.3" : version, tour: { done: tour === "news" ? ["basics", "edit", "devices"] : tour === "again" ? allChapters.map((c) => c.id) : [], dismissed: true } }) } });
  applyScheme(p.settings, scheme as "dark" | "light");
  return p;
}
type Shot = (what?: string) => Promise<void>;
/** What a person sees before and after what's new: the page, the cards, open windows, the editor, and the saved pages. */
let before = "";
const deck = async () => JSON.stringify([await page.evaluate(() => ({ view: document.querySelector(".workspace")?.getAttribute("data-view"), page: [...document.querySelectorAll(".page-dots button")].findIndex((dot) => dot.getAttribute("aria-current") === "page"),
  cards: [...document.querySelectorAll(".dashboard .grid-stack-item")].map((card) => [card.getAttribute("gs-id"), ...["left", "top", "width", "height"].map((side) => Math.round(card.getBoundingClientRect()[side as "left"]))]),
  windows: document.querySelectorAll("[role=dialog]:not(.hint-card, .tour-card)").length, editing: !!document.querySelector(".edit-bar"), studio: document.querySelector<HTMLElement>("[data-tour=device-studio]")?.dataset.half })),
(await native("init")).profile.layouts]);
/** In the settings: to Hilfe & Info. */
async function toHelp() {
  // A small window goes back to the overview, which has every section; a wide one shows those of one group, the help's is the last.
  if (await page.locator(".dialog-back").count()) await page.locator(".dialog-back").click();
  await page.locator("[data-tour=settings-groups]").first().waitFor();
  if (!(await page.locator("[data-tour=settings-tab-help]").count())) await page.locator(".settings-tabs button").last().click();
  await page.locator("[data-tour=settings-tab-help]").click();
  await page.locator(".help-chapters button").first().waitFor();
  await page.waitForTimeout(500);
}
async function openHelp(run: Run) {
  await page.locator(run.usage === "devices" ? "[data-tour=device-studio] .st-top-end > button:last-child" : "[data-tour=dock] :is([aria-label=Einstellungen], [aria-label=Settings])").click();
  // The settings come back where they were a moment ago: in a small window that may be a section without the overview.
  await page.locator(".settings-overview, .settings-pane").first().waitFor();
  await toHelp();
}
/** The what's-new tours of earlier versions that Hilfe & Info lists. */
const listed = () => page.locator(".help-chapters[role=group] button");
/** Einstellungen → Hilfe & Info, and there the chapter or the earlier tour. */
async function startFromHelp(run: Run, shot: Shot) {
  await openHelp(run);
  const chapters = page.locator(".help-chapters").first().locator("button"), devices = chapters.filter({ hasText: /Handy & Tablet|Phone & tablet/ });
  await shot("help");
  if (run.tour === "help") { await page.locator(".release-details summary").first().click(); await page.waitForTimeout(300); await shot("help-news"); }
  const entry = run.tour !== "help" ? listed().first() : await devices.count() ? devices.first() : chapters.first();
  await entry.scrollIntoViewIfNeeded();
  await shot("help-list");
  await entry.click();
}
/** The next one of the older tours: it left the list when it started. */
async function nextOlder(run: Run) {
  await page.waitForTimeout(400);
  await openHelp(run);
  if (!(await listed().count())) return false;
  await listed().first().click();
  await page.locator(".tour-card").waitFor();
  return true;
}
/** Hilfe & Info a second time: a link opens its section after every way back, and a chapter seen before goes on where it was
 * paused. Answers with what did not work. */
async function again(run: Run, shot: Shot) {
  const bad: string[] = [], link = page.locator(".help-checks button").first(), title = page.locator(".tour-card h2");
  await openHelp(run);
  if (!(await link.count())) bad.push("no link to try");
  else for (const time of [1, 2, 3]) {
    await link.click();
    await page.waitForTimeout(400);
    if ((await page.locator(".settings-pane").getAttribute("data-current")) === "help") bad.push(`the link opens nothing (time ${time})`);
    if (time === 2) await shot("link");
    await toHelp();
  }
  await page.locator(".help-chapters button").first().click();
  await title.waitFor();
  await rest();
  const ring = (await measure()).ring?.split(",").map(Number);
  if (ring && await page.locator(".tour-ring.pulse").count()) await page.mouse.click(ring[0] + ring[2] / 2, ring[1] + ring[3] / 2);
  else await page.locator(".tour-card .tour-actions button").last().click();
  await rest();
  const paused = await title.textContent();
  await page.locator(".tour-pause").click();
  await page.waitForTimeout(500);
  await openHelp(run);
  await shot("paused");
  const start = page.locator(".help-actions .primary-button").first(), name = await start.textContent();
  await start.click();
  await title.waitFor({ timeout: 5_000 }).catch(() => undefined);
  const now = await title.count() ? await title.textContent() : "nothing";
  await rest();
  await shot("goes-on");
  console.log(`   paused at "${paused}", "${name}" shows "${now}"`);
  if (now !== paused) bad.push(`"${name}" shows ${now} instead of "${paused}"`);
  return bad;
}
async function open(run: Run, shot: Shot) {
  const [width, height] = run.size.split("x").map(Number);
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await page.waitForTimeout(700); // the profile of the run before is saved
  await native("profile.save", profileOf(run));
  const devices = bundle.remote.devices.slice(0, run.devices);
  await page.evaluate(({ usage, devices }) => { localStorage.setItem("emberdeck-remote-usage", usage); sessionStorage.setItem("tour-remote", JSON.stringify({ usage, devices })); }, { usage: run.usage, devices });
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__showcase) && !!document.querySelector(".workspace"), undefined, { timeout: 30_000 });
  await page.evaluate(watchCard);
  if (run.tour === "again") return;
  if (["help", "earlier", "older"].includes(run.tour)) await startFromHelp(run, shot);
  else {
    const start = page.locator(".hint-card .primary-button");
    await start.waitFor({ timeout: 30_000 });
    await page.waitForTimeout(700);
    await shot("card");
    before = await deck();
    await start.click();
  }
  await expect(page.locator(".tour-card")).toBeVisible();
}

/** The card, the ring and the device once they rest (the control appears a moment after its window, the device's page and the
 * shelf's pictures some moments later). While the tour waits for the next control, which an older tour skips when it is not
 * there, nothing rests. */
async function rest() {
  let last = "", calm = 0;
  for (let i = 0; i < 90 && calm < 4; i++) {
    await page.waitForTimeout(120);
    const [now, loads] = await page.evaluate(() => [[...document.querySelectorAll(".tour-card, .tour-ring, .preview-device, .shelf-tile .still[data-ready]")]
      .map((el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round).join(); }).join("|"), !!document.querySelector(".preview-device[data-loading], .tour[data-waiting]")] as const);
    calm = now === last && !loads ? calm + 1 : 0;
    last = now;
  }
}
const measure = () => page.evaluate(() => {
  interface Box { x: number; y: number; w: number; h: number }
  const box = (el: Element | null): Box | null => { const b = el?.getBoundingClientRect(); return b && b.width > 0 ? { x: b.left, y: b.top, w: b.width, h: b.height } : null; };
  const share = (a: Box, b: Box) => Math.round(100 * Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) / (b.w * b.h));
  const card = document.querySelector(".tour-card")!, at = box(card)!, ring = box(document.querySelector(".tour-ring")), device = box(document.querySelector("[data-tour=device-preview] .bezel-body"));
  const bad: string[] = [], title = card.querySelector("h2")!.textContent!;
  if (at.x < 8 || at.y < 8 || at.x + at.w > innerWidth - 8 || at.y + at.h > innerHeight - 8) bad.push("the card leaves the window");
  // (A control as large as the window, like the dashboard, takes the card inside.)
  const large = !!ring && ring.w * ring.h > 0.7 * innerWidth * innerHeight;
  if (ring && !large && share(at, ring)) bad.push(`the card covers ${share(at, ring)} % of its control`);
  if (ring && (ring.x < 3 || ring.y < 3 || ring.x + ring.w > innerWidth - 3 || ring.y + ring.h > innerHeight - 3)) bad.push("the ring leaves the window");
  const under = (b: Box) => document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, b.x + b.w / 2)), Math.min(innerHeight - 1, Math.max(0, b.y + b.h / 2)));
  if (ring && under(ring)?.closest(".tour")) bad.push("the control cannot be touched");
  const shapes = (window as any).tourShapes as Set<string>, glided = shapes.size;
  shapes.clear();
  for (const el of card.querySelectorAll<HTMLElement>("button, h2, p, .tour-card-head span")) {
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) bad.push(`cut: ${el.textContent}`);
    if (el.tagName !== "BUTTON" || !el.textContent) continue;
    const text = document.createRange();
    text.selectNodeContents(el);
    if (new Set([...text.getClientRects()].map((r) => Math.round(r.top))).size > 1) bad.push(`two lines: ${el.textContent}`);
  }
  return { title, text: card.querySelector("p")!.textContent!, bad, ring: ring && [ring.x, ring.y, ring.w, ring.h].map(Math.round).join(), card: [at.x, at.y, at.w, at.h].map(Math.round).join(),
    device: device && `${[device.x, device.y, device.w, device.h].map(Math.round).join()}${under(device)?.closest(".tour-shade") ? " dark" : ""}`, over: device ? share(at, device) : 0, glided, waits: !!document.querySelector(".tour-ring.pulse") };
});

/** German left in the English interface: what a person sees, and the names for screen readers. */
const germanLeft = () => page.evaluate(() => {
  if (document.documentElement.lang !== "en") return [];
  const german = /[äöüßÄÖÜ„]/, left = new Set<string>();
  for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
    if (!el.checkVisibility()) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent!.trim()).join(" ");
    for (const text of [own, el.getAttribute("aria-label"), el.title, el.getAttribute("placeholder")]) if (text && german.test(text)) left.add(text);
  }
  return left.size ? [`German: ${[...left].join(" | ")}`] : [];
});

/** A card before the tour (the question about the design, what's new, the offer) shows all it says without scrolling, at the usual text size. */
const scrolls = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".hint-card-body")].filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => `${el.scrollHeight - el.clientHeight} px to scroll to`));

/** What a tap on a control of what's new in 0.36 opens. */
const open36 = () => page.evaluate(() => [".mixer-apps-panel", ".library-dialog, .library-option", ".we-layer"].filter((name) => document.querySelector(name)).join(" ") || "nothing");
/** Does what the card says, while it is there. */
async function attempt(title: string, shot: Shot) {
  const center = async (selector: string) => { const b = (await page.locator(selector).first().boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
  const cards = () => page.locator("[data-tour=device-preview] [data-card]").count();
  if (/Widgets aufs|Drag widgets/.test(title)) {
    const [x, y] = await center("[data-tour=device-shelf] .shelf-tile"), [dx, dy] = await center(".preview-device"), before = await cards();
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 12, y + 4, { steps: 4 }); await page.mouse.move(dx, dy, { steps: 14 });
    await page.waitForTimeout(350); await shot("hand"); await page.mouse.up(); await page.waitForTimeout(700);
    return `cards ${before} -> ${await cards()}`;
  }
  if (/Karte wählen|Choose a card/.test(title)) {
    const [dx, dy] = await center("[data-tour=device-preview] [data-card]");
    await page.mouse.click(dx, dy); await page.waitForTimeout(500);
    const box = page.locator("[data-tour=device-preview] [data-card][aria-pressed=true]"), size = async () => { const b = await box.boundingBox(); return b ? `${Math.round(b.width)} × ${Math.round(b.height)}` : "-"; };
    const before = await size(), tools = page.locator("[data-tour=device-tools]"), text = await tools.innerText();
    await shot("chosen"); await tools.locator("[role=radio]").first().click(); await page.waitForTimeout(700);
    return `tools: ${text} | ${before} -> ${await size()}`.replace(/\s+/g, " ");
  }
  if (/Hoch und quer|Portrait and/.test(title)) {
    await page.locator("[data-tour=device-side] [role=radio]").nth(1).click(); await page.waitForTimeout(900); await shot("turned");
    await page.locator("[data-tour=device-side] [role=radio]").nth(0).click(); await page.waitForTimeout(900);
    return "turned and back";
  }
  if (/^(Seiten|Pages)$/.test(title)) {
    const pages = page.locator("[data-tour=device-pages] [data-page]"), before = await pages.count();
    await page.locator("[data-tour=device-pages] .st-page-add button").click(); await page.waitForTimeout(600);
    return `pages ${before} -> ${await pages.count()}`;
  }
  // What's new in 0.36: every way a card names, up to its end. A window that opens has the tour out of its way until it is
  // closed; the menu of a long press and the mixer's list of apps lie over the shade.
  if (/Drei neue|Three new|Shortcuts auf|Build shortcuts|Mixer zeigt|mixer shows/.test(title)) {
    const said: string[] = [], [x, y] = await center(".tour-ring");
    const onTop = (selector: string) => page.evaluate((s) => { const b = document.querySelector(s)?.getBoundingClientRect(); return !!b && !!document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest(s); }, selector);
    const free = async (what: string, selector: string) => { await page.waitForTimeout(1200); await shot(what); said.push(`${what}: ${await onTop(selector) && !(await page.locator(".tour").count())}`); };
    const editor = async () => { await free("editor", ".we-layer"); await page.locator(".we-layer .we-done").click(); await page.locator(".we-layer").waitFor({ state: "detached" }); };
    const dock = await page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest("[data-tour=dock]"), [x, y]), shortcuts = /hortcuts/.test(title), hold = shortcuts && !dock;
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(hold ? 750 : 40); await page.mouse.up();
    if (hold) {
      await page.waitForTimeout(700); await shot("held");
      said.push(`menu: ${await onTop(".card-menu > button[data-autofocus]")}`);
      await page.locator(".card-menu > button[data-autofocus]").click();
      await editor();
    } else if (shortcuts) {
      // The settings, then "Layout anpassen", the first of their actions, and the pencil on the card, if there is one.
      await free("settings", ".dialog");
      await page.locator(".settings-actions > button").first().click();
      await free("arranging", ".edit-bar");
      if (await page.locator("[data-widget-kind=shortcuts] .card-pencil").count()) { await page.locator("[data-widget-kind=shortcuts] .card-pencil").click(); await editor(); }
      await page.locator("[data-tour=dock] .primary-action").click();
    } else if (/ixer/.test(title) && !dock) {
      await page.waitForTimeout(900); await shot("list");
      said.push(`list: ${await onTop(".mixer-apps-panel")}`);
    } else {
      await free("window", ".dialog");
      await page.locator(".dialog-header > button.icon-button, .dialog-header button:is([aria-label=Schließen], [aria-label=Close])").last().click();
    }
    await page.locator(".tour-card").waitFor();
    return said.join(", ");
  }
  return "";
}

test("the tour", async () => {
  test.setTimeout(840_000);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  for (let i = 0; i < 60 && !page; i++) {
    page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("https://emberdeck.local/"))!;
    if (!page) await new Promise((r) => setTimeout(r, 300));
  }
  page.on("pageerror", (e) => console.log("page error:", String(e.stack ?? e).slice(0, 900)));
  cdp = await page.context().newCDPSession(page);
  await page.reload();
  await page.waitForLoadState("domcontentloaded");
  if (!(await native("init")).app?.isolated) throw new Error("Refusing to run against a host that uses the real profile.");
  await page.context().addInitScript(installShim, bundle);
  await page.context().addInitScript(answerVersion, version);
  // Usage and devices are there from the first answer on, as with a real host.
  await page.context().addInitScript(() => { const kept = sessionStorage.getItem("tour-remote"); if (kept) (window as any).__showcaseSetRemote?.(JSON.parse(kept)); });
  await fs.mkdir(out, { recursive: true });

  const problems: string[] = [];
  let steps = 0;
  for (const run of runs) {
    const name = [run.tour, run.usage, run.devices, run.lang, run.size, ...(run.tour === "news" ? [run.cards] : []), ...(looks.length > 1 ? [run.look] : [])].join("-");
    if (Date.now() > until) { console.log(`left out: ${name}`); continue; }
    console.log(`\n== ${name}`);
    let n = 0;
    const shot: Shot = async (what = "") => {
      await page.screenshot({ path: path.join(out, `${name}-${String(n).padStart(2, "0")}${what && `-${what}`}.png`), animations: "allow" });
      if (!n) problems.push(...[...await germanLeft(), ...(run.look.endsWith("-100") ? await scrolls() : [])].map((left) => `${name} ${what}: ${left}`));
    };
    await open(run, shot);
    if (run.tour === "again") { problems.push(...(await again(run, shot)).map((what) => `${name}: ${what}`)); continue; }
    for (n = 1; n <= 60; n++) {
      await rest();
      const now = await measure();
      now.bad.push(...await germanLeft());
      if (tries && run.tour === "news" && await open36() !== "nothing") now.bad.push(`still open: ${await open36()}`);
      steps++;
      await shot();
      console.log(`${n} ${now.title} | ring ${now.ring ?? "-"} | card ${now.card}${now.device ? ` | device ${now.device}` : ""}${now.over ? ` | ${now.over} % of the device covered` : ""} | ${now.glided} shapes${now.bad.length ? ` | !! ${now.bad.join("; ")}` : ""}`);
      problems.push(...now.bad.map((what) => `${name} ${n} "${now.title}": ${what}`));
      if (tries) {
        const did = await attempt(now.title, shot);
        if (did) {
          await rest();
          const then = await measure();
          console.log(`   tried: ${did} | ring ${then.ring ?? "-"} | card ${then.card}${then.bad.length ? ` | !! ${then.bad.join("; ")}` : ""}`);
          problems.push(...then.bad.map((what) => `${name} ${n} "${now.title}", tried: ${what}`), ...(did.includes("false") ? [`${name} ${n} "${now.title}", tried: ${did}`] : []));
          await shot("tried");
        }
      }
      const ring = now.ring?.split(",").map(Number);
      // A guided step moves on with a real tap on its control.
      if (now.waits && ring) await page.mouse.click(ring[0] + ring[2] / 2, ring[1] + ring[3] / 2);
      else {
        if (tries && await open36() === ".mixer-apps-panel") { await page.mouse.click(4, 4); await page.locator(".mixer-apps-panel").waitFor({ state: "detached" }); }
        await page.locator(".tour-card .tour-actions button").last().click();
      }
      await page.waitForTimeout(80);
      if (!(await page.locator(".tour-card").count()) && !(run.tour === "older" && await nextOlder(run))) break;
    }
    const seen = await page.evaluate(() => (window as any).tourSeen as { title: string; text: string; at: string; time: number }[]);
    for (const [i, state] of seen.entries()) {
      const next = seen[i + 1];
      if (next?.title === state.title && next.text !== state.text) console.log(`   text changed after ${next.time - state.time} ms in "${state.title}"`);
      // The same card at another place without a tap in between: it jumped.
      if (next?.title === state.title && next.at !== state.at) {
        console.log(`   moved after ${next.time - state.time} ms in "${state.title}": ${state.at} -> ${next.at}`);
        if (run.tour === "news" && !tries) problems.push(`${name} "${state.title}": the card moved from ${state.at} to ${next.at}`);
      }
    }
    await page.waitForTimeout(700);
    if (run.tour === "news") { const after = await deck(); if (after !== before) problems.push(`${name}: not as before:\n  ${before}\n  ${after}`); }
    await page.screenshot({ path: path.join(out, `${name}-end.png`), animations: "allow" });
  }
  console.log(`\n${steps} steps, ${problems.length} problems\n${problems.join("\n")}`);
  await browser.close();
  expect(problems).toEqual([]);
});
