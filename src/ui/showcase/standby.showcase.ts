// Every place of Standby in the built interface (dist), headless with invented demo data: the page "Klassisch" on the PC, a phone
// and a tablet in all its states and sizes, the notice and the way back over the other templates, their evening, the choice of
// templates in the settings, and the clock screen saver of a phone. Nothing reaches a PC. Each picture is checked for what is cut
// off, overlaps, is too small for a finger or too pale. "news-…": a message that comes, on every template in every size (all of them
// only when asked for): it stands in the line, and the clock neither moves nor is covered. Run in src/ui after a build:
//   npx playwright test --config playwright.showcase.config.ts standby.showcase.ts      (EMBERDECK_STANDBY_SCENES=pc-day,phone … only some of them)
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { demoBundle, type DemoBundle } from "./demo-data";
import { open, profileOf, type Look } from "./editorRig";
import { DemoPc, openPhone } from "./phonePages";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import { clockBoxes } from "../src/standby/freshNews";
import { applyStandbyTemplate } from "../src/standby/standbyTemplates";
import type { StandbyTemplateId } from "../src/standby/standbyDesign";
import type { DeviceLayout, Notification, PageOptions, Profile, Weather, WidgetKind } from "../src/types";

const folder = path.resolve("../../artifacts/qa/standby"), version = JSON.parse(readFileSync("package.json", "utf8")).version as string;
const only = process.env.EMBERDECK_STANDBY_SCENES?.split(",");
const wanted = (name: string) => !only || only.some((part) => name.startsWith(part));
const zone = "Europe/Berlin";

/* ---------- the day: a Tuesday, 29 December ---------- */
type When = "day" | "waits" | "soon" | "asks" | "timer" | "free" | "evening";
const times: Record<When, string> = { day: "2026-12-29T14:48:20+01:00", waits: "2026-12-29T14:48:20+01:00", soon: "2026-12-29T15:18:20+01:00", asks: "2026-12-29T14:48:20+01:00", timer: "2026-12-29T14:55:28+01:00", free: "2027-01-03T11:20:20+01:00", evening: "2026-12-29T22:40:20+01:00" };
const at = (day: string, time: string) => `${day}T${time}:00+01:00`;
const words = (en: boolean) => en ? { team: "Team call", parcel: "Pick up parcel", workout: "Workout", dentist: "Dentist", plan: "Weekly planning", washing: "Washing machine done", family: "Family", tea: "Tea" }
  : { team: "Teamrunde", parcel: "Paket abholen", workout: "Training", dentist: "Zahnarzt", plan: "Wochenplanung", washing: "Waschmaschine fertig", family: "Familie", tea: "Tee" };
function weather(when: When): Weather {
  const from = new Date(`${times[when].slice(0, 10)}T00:00:00Z`).getTime(), local = (ms: number) => new Date(ms).toISOString().slice(0, 16);
  const time = Array.from({ length: 72 }, (_, i) => local(from + i * 3_600_000)), free = when === "free", night = when === "evening";
  return { provider: "Open-Meteo", attribution: "Demo", updatedAt: new Date(times[when]).toISOString(), data: {
    current: { time: times[when].slice(0, 16), temperature_2m: free ? 1 : night ? 3 : 6, weather_code: free ? 0 : 2, is_day: night ? 0 : 1 }, current_units: { temperature_2m: "°C" }, utc_offset_seconds: 3600,
    hourly: { time, temperature_2m: time.map((_, i) => 4 + Math.round(3 * Math.sin((i - 9) / 4))), weather_code: time.map((_, i) => (!free && i >= 18 && i <= 20 ? 61 : 2)), precipitation_probability: time.map((_, i) => (!free && i >= 18 && i <= 20 ? 80 : 0)) },
    daily: { time: [0, 1, 2].map((d) => local(from + d * 86_400_000).slice(0, 10)), weather_code: [2, 3, 2], temperature_2m_max: [free ? 3 : 7, 5, 4], temperature_2m_min: [-1, 1, 0] } } };
}
const calendar = (when: When, en: boolean) => {
  const w = words(en), one = (title: string, day: string, from: string, to: string) => ({ calendar: "Demo", title, start: at(day, from), end: at(day, to), allDay: false });
  return { failed: [], events: when === "free" ? [one(w.plan, "2027-01-04", "09:00", "10:00")] : when === "evening" ? [one(w.dentist, "2026-12-30", "09:30", "10:00")]
    : [one(w.team, "2026-12-29", "15:30", "16:00"), one(w.parcel, "2026-12-29", "17:45", "18:15"), one(w.workout, "2026-12-29", "19:00", "20:30")] };
};
const notice = (en: boolean): Notification => ({ id: "n-washing", source: "Home Assistant", title: words(en).washing, message: "", priority: "normal", time: "2026-12-29T14:20:00+01:00", read: false });
const request = { key: "demo-request", agent: "Claude Code", connectionId: "demo", sessionId: "demo-claude-1", project: "C:\\Projects\\demo-app", method: "PermissionRequest", payload: { tool_name: "Bash", tool_input: { command: "npm test" } }, choices: ["accept", "decline"], createdAt: "2026-12-29T14:31:00+01:00", stale: false };
/** Claude asked two minutes ago, or at 14:31: then its ten minutes as the huge thing are over (standbyRules.ts). */
const requestOf = (when: When) => ({ ...request, createdAt: when === "asks" ? "2026-12-29T14:46:00+01:00" : request.createdAt });
const activityOf = (when: When) => [{ agent: "claude" as const, state: "waiting" as const, from: requestOf(when).createdAt, to: null }];
const busy = (when: When) => when === "day" || when === "waits" || when === "soon" || when === "asks" || when === "timer";
/** (The shim counts the agents' record back from the real time, before the scene's own clock is set.) */
function bundleOf(when: When, en: boolean, asks: boolean, news = asks): DemoBundle {
  const bundle = demoBundle(), quiet = (agent: typeof bundle.snapshot.claude) => ({ ...agent, sessions: agent.sessions.filter(({ status }) => status !== "waiting") });
  const playing = when === "free", phone = { way: "ready", locked: false, count: 1, items: news ? [{ id: "p-1", app: "Chat", kind: "message", title: words(en).family, text: "…", at: "2026-12-29T14:12:00+01:00", read: false, alert: 0 }] : [] };
  const snapshot = { ...bundle.snapshot, time: new Date(times[when]).toISOString(), claude: quiet(bundle.snapshot.claude), codex: quiet(bundle.snapshot.codex), discord: { ready: false }, phone, media: playing ? { ...bundle.snapshot.media, title: "Slow Ember", artist: "Demo Ensemble", playing } : { available: false } };
  if (asks) snapshot.claude = { ...snapshot.claude, sessions: [{ id: "demo-claude-1", title: "", cwd: "", status: "waiting", owned: true, updatedAt: requestOf(when).createdAt }] };
  return { ...bundle, activity: asks ? [{ agent: "claude", state: "waiting", from: (Date.now() - Date.parse(requestOf(when).createdAt)) / 60_000, to: null, session: "demo-claude-1" }] : [], weather: weather(when), calendar: calendar(when, en), notifications: news ? [notice(en)] : [], snapshot, gamingSnapshot: snapshot } as unknown as DemoBundle;
}
/** The kitchen timers: twelve minutes left, or a little more than four. */
const timers = (when: When) => { const now = Date.parse(times[when]); return busy(when) ? { "demo-timer": { duration: 1200, end: now + (when === "timer" ? 272_000 : 760_000), remaining: 760, dndSet: false } } : {}; };

/* ---------- the PC ---------- */
interface PcScene { name: string; size: [number, number]; when: When; look?: Look; pages?: PageOptions; template?: StandbyTemplateId; background?: "gradient" | "photo"; before?: string; list?: boolean; touch?: boolean; news?: boolean; clock12?: boolean }
const de: Look = { lang: "de" }, states: When[] = ["day", "waits", "soon", "asks", "timer", "free", "evening"];
const pc: PcScene[] = [
  ...states.map((when): PcScene => ({ name: `pc-${when}`, size: [1280, 800], when })),
  { name: "pc-list", size: [1280, 800], when: "day", list: true },
  ...([[800, 480], [1024, 600], [1920, 480], [1920, 1080], [800, 1280], [600, 1024]] as [number, number][]).flatMap((size) => states.map((when): PcScene => ({ name: `size-${size.join("x")}-${when}`, size, when }))),
  { name: "size-800x480-list", size: [800, 480], when: "day", list: true },
  ...([.8, 1.4] as const).flatMap((text) => ([[1280, 800], [800, 480], [800, 1280]] as [number, number][]).flatMap((size) => (["day", "soon", "asks"] as const).map((when): PcScene => ({ name: `text${text * 100}-${size.join("x")}-${when}`, size, when, look: { ...de, text } })))),
  ...(["day", "soon", "asks", "timer", "free"] as const).map((when): PcScene => ({ name: `en-${when}`, size: [1280, 800], when, look: { lang: "en" } })),
  { name: "en-800x480-day", size: [800, 480], when: "day", look: { lang: "en", text: 1.4 } },
  { name: "clock12-day", size: [1280, 800], when: "day", look: { lang: "en" }, clock12: true }, { name: "clock12-portrait", size: [800, 1280], when: "soon", look: { lang: "en" }, clock12: true },
  { name: "seconds", size: [1280, 800], when: "free", pages: { standbySeconds: true } }, { name: "seconds-portrait", size: [800, 1280], when: "free", pages: { standbySeconds: true } },
  { name: "nothing", size: [1280, 800], when: "day", pages: { standbyWeather: false, standbyCalendar: false, standbyStatus: false } },
  { name: "glass", size: [1280, 800], when: "day", look: { ...de, design: "glass" } }, { name: "light", size: [1280, 800], when: "day", look: { ...de, scheme: "light" } }, { name: "light-glass", size: [1280, 800], when: "asks", look: { ...de, scheme: "light", design: "glass" } },
  { name: "theme-ocean", size: [1280, 800], when: "day", look: { ...de, theme: "ocean" } }, { name: "theme-sakura-light", size: [1280, 800], when: "soon", look: { ...de, theme: "sakura", scheme: "light" } },
  { name: "gradient", size: [1280, 800], when: "day", background: "gradient" }, { name: "photo-none", size: [1280, 800], when: "day", background: "photo" }, { name: "contrast", size: [1280, 800], when: "day", look: { ...de, contrast: true } },
  ...(["nightstand", "clockWeather", "infoWall", "minimalOled"] as const).flatMap((template): PcScene[] => [{ name: `template-${template}-day`, size: [1280, 800], when: "day", template, touch: true }, { name: `template-${template}-evening`, size: [1280, 800], when: "evening", template }]),
];

function pcProfile({ size, when, look = de, pages, template, background, clock12 }: PcScene): Profile {
  const p = profileOf(look, size[1] > size[0]), en = look.lang === "en";
  const card = (kind: WidgetKind, id: string, config: object = {}) => ({ ...newWidget(kind), id, x: 0, y: 0, w: 6, h: 4, config });
  p.layouts.standard[0].widgets = [card("timer", "demo-timer", when === "timer" ? { title: words(en).tea } : {}), { ...card("calendar", "demo-calendar"), x: 6 }];
  p.settings.pages = pages;
  p.settings.clock24 = !clock12;
  if (template) applyStandbyTemplate(p, template, { weather: true, calendar: true });
  if (background) p.settings.standby = { template: "classic", background };
  return p;
}
async function showStandby(page: Page, en: boolean) {
  for (const view of ["Development", "Standby"]) {
    await page.getByRole("button", { name: en ? "Views" : "Ansichten", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: view, exact: true }).click();
    await page.waitForTimeout(500);
  }
  await page.mouse.move(2, 2);
}

/* ---------- a phone and a tablet ---------- */
interface PhoneScene { name: string; size: [number, number]; when: When; lang?: "de" | "en"; text?: number; scopes?: "few"; saver?: DeviceLayout["standby"]; list?: boolean; light?: boolean; clock12?: boolean }
const upright: [number, number] = [390, 844], across: [number, number] = [844, 390], small: [number, number] = [360, 740], tablet: [number, number] = [1180, 820], tabletUp: [number, number] = [820, 1180];
const phone: PhoneScene[] = [
  ...states.flatMap((when): PhoneScene[] => [{ name: `phone-${when}`, size: upright, when }, { name: `phone-across-${when}`, size: across, when }, { name: `phone-small-${when}`, size: small, when }, { name: `tablet-${when}`, size: tablet, when }, { name: `tablet-upright-${when}`, size: tabletUp, when }]),
  { name: "phone-list", size: upright, when: "day", list: true }, { name: "phone-few-rights", size: upright, when: "day", scopes: "few" }, { name: "phone-en-day", size: upright, when: "day", lang: "en" }, { name: "phone-en-asks", size: upright, when: "asks", lang: "en" },
  { name: "phone-text140-day", size: upright, when: "day", text: 1.4 }, { name: "phone-text140-asks", size: upright, when: "asks", text: 1.4 }, { name: "phone-light-day", size: upright, when: "day", light: true },
  { name: "phone-clock12", size: upright, when: "day", lang: "en", clock12: true }, { name: "phone-across-text140-soon", size: across, when: "soon", text: 1.4 }, { name: "phone-small-text140-day", size: small, when: "day", text: 1.4 }, { name: "tablet-text140-day", size: tablet, when: "day", text: 1.4 },
  { name: "saver-day", size: upright, when: "day", saver: { dimNight: false, saver: "clock", saverMinutes: 1, shift: false, infoDate: true, infoWeather: true, infoCalendar: true } },
  { name: "saver-evening", size: upright, when: "evening", saver: { dimNight: false, saver: "clock", saverMinutes: 1, shift: false, infoDate: true, infoWeather: true, infoCalendar: true } },
  { name: "saver-design-evening", size: across, when: "evening", saver: { dimNight: false, saver: "clock", saverMinutes: 1, shift: false, clockDesign: "flip", infoDate: true, infoWeather: true, infoCalendar: true } },
  { name: "saver-plain-evening", size: across, when: "evening", saver: { dimNight: false, saver: "clock", saverMinutes: 1, shift: false } },
];
function phoneProfile({ size, when, lang = "de", text, saver, light, clock12 }: PhoneScene): Profile {
  const p = defaultProfile(), form = Math.min(...size) < 600 ? "phone" : "tablet";
  Object.assign(p.settings, { language: lang, clock24: !clock12, autoMode: false, reducedMotion: true, schema: profileSchema, weather: { enabled: true, name: "Sampletown", latitude: 50, longitude: 10, unit: "celsius" }, ...(light ? { decor: { scheme: "light" } } : {}),
    onboarding: { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } } });
  p.deviceLayouts = [{ id: "demo-phone-page", name: "Demo", form, mode: "custom", hidden: [], orientation: "auto", fontScale: text, standby: saver ?? { dimNight: false, saver: "off", saverMinutes: 60, shift: false }, columns: 12, seenPanelWidgets: [],
    pages: [{ id: "demo-start", name: "Start", widgets: [{ ...newWidget("clock"), id: "demo-clock", x: 0, y: 0, w: 6, h: 3, portrait: { x: 0, y: 0, w: 6, h: 6 } }, { ...newWidget("timer"), id: "demo-timer", x: 6, y: 0, w: 6, h: 3, portrait: { x: 0, y: 6, w: 6, h: 6 }, config: when === "timer" ? { title: words(lang === "en").tea } : {} }] }] }];
  return p;
}

/* ---------- what is wrong ---------- */
/** Texts that are cut or pale, buttons too small for a finger, parts that lie over each other or run out of the page. Runs in the page. */
function faults(root: string): string[] {
  const page = document.querySelector<HTMLElement>(root), wrong: string[] = [];
  if (!page) return [`${root} is not there`];
  const area = page.getBoundingClientRect(), name = (el: Element) => `${el.className || el.tagName} "${el.textContent?.trim().slice(0, 40)}"`;
  const light = (color: string) => { const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1; const pen = canvas.getContext("2d")!; pen.fillStyle = "#000"; pen.fillRect(0, 0, 1, 1); pen.fillStyle = color; pen.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...pen.getImageData(0, 0, 1, 1).data].map((v) => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  for (const el of page.querySelectorAll<HTMLElement>("*")) {
    const box = el.getBoundingClientRect(), style = getComputedStyle(el);
    if (!box.width || el.closest("svg") || el.closest(".ot-clock > *, .ot-count > small") || Number(style.opacity) === 0) continue;
    if (el.matches("button") && Math.min(box.height, box.width) < 47.5) wrong.push(`${name(el)} is ${Math.round(box.width)} × ${Math.round(box.height)}`);
    if (box.left < area.left - 1 || box.right > area.right + 1 || box.top < area.top - 1 || box.bottom > area.bottom + 1) wrong.push(`${name(el)} runs out of the page: ${[box.left, box.top, box.right, box.bottom].map(Math.round)}`);
    const own = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim());
    if (!own) continue;
    if (parseFloat(style.fontSize) < (innerWidth < 1200 && document.documentElement.hasAttribute("data-device") ? 14 : 13)) wrong.push(`${name(el)} has letters of ${style.fontSize}`);
    let ground = el as HTMLElement | null; while (ground && /, 0\)$|transparent/.test(getComputedStyle(ground).backgroundColor)) ground = ground.parentElement;
    const [a, b] = [light(style.color), ground && page.contains(ground) ? light(getComputedStyle(ground).backgroundColor) : 0].sort((x, y) => y - x), ratio = (a + .05) / (b + .05);
    if (ratio < 4.5) wrong.push(`${name(el)} has a contrast of ${ratio.toFixed(1)}`);
  }
  const parts = [...page.querySelectorAll<HTMLElement>(".ot-head > *, .ot-clock, .ot-count, .ot-ask, .ot-line > *, .ot-row, .ot-more, .ot-button")].map((el) => ({ el, box: el.getBoundingClientRect() }));
  // The digits' line is lower than their box says: only what is drawn counts.
  for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) {
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left), y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
    if (x > 1 && y > 1) wrong.push(`${name(a.el)} lies over ${name(b.el)} by ${Math.round(x)} × ${Math.round(y)}`);
  }
  return wrong;
}

let browser: Browser;
test.beforeAll(async () => { browser = await chromium.launch({ channel: "msedge", headless: true }); });
test.afterAll(async () => { await browser?.close(); });
const shots = path.join(folder, "shots");
/** The scene's own time, and `__tell`: an event of the PC. (The shim's own messages every 15 seconds would wipe those of a scene.) */
const scenery = (when: When) => async (page: Page) => {
  await page.clock.install({ time: new Date(times[when]) });
  await page.addInitScript(() => {
    type Listen = (event: { data: any }) => void;
    const heard: Listen[] = []; let mine = false;
    (window as any).__tell = (event: string, data: unknown) => { mine = true; for (const listen of [...heard]) listen({ data: { event, data } }); mine = false; };
    // The page is read and the program not started yet: outside the shim, which drops what the PC tells.
    document.addEventListener("readystatechange", () => {
      const view = (window as any).chrome.webview, add = view.addEventListener.bind(view);
      view.addEventListener = (kind: string, listen: Listen) => { const hear: Listen = (event) => { if (mine || event.data?.event !== "notifications") listen(event); }; heard.push(hear); add(kind, hear); };
    }, { once: true });
  });
};
const tell = (page: Page, event: string, data: unknown) => page.evaluate(([event, data]) => (window as any).__tell(event, data), [event, data] as const);
for (const scene of pc.filter(({ name }) => wanted(name))) test(scene.name, async () => {
  const look = scene.look ?? de, en = look.lang === "en", news = scene.news ?? busy(scene.when);
  // Claude waits and is huge in "asks"; otherwise the person has seen it stand there for a while (the time is huge again only without it).
  const { page, errors, close } = await open(browser, ...scene.size, { ...look, scale: 1 }, pcProfile(scene), ".deck-dock", bundleOf(scene.when, en, news && scene.when !== "day", news), {
    context: { timezoneId: zone, locale: en ? "en-GB" : "de-DE" }, before: scenery(scene.when) });
  try {
    await showStandby(page, en);
    await page.evaluate((all) => (window as any).__tell("timers", { now: Date.now(), timers: all }), timers(scene.when));
    if (news) await page.evaluate(({ asks }) => { if (asks) (window as any).__tell("requests", [asks]); }, { asks: scene.when === "asks" || scene.when === "waits" || scene.when === "soon" || scene.when === "timer" || scene.template ? requestOf(scene.when) : null });
    await page.waitForTimeout(700);
    if (scene.list) await page.locator(".ot-more").click();
    if (scene.touch) { const { width, height } = page.viewportSize()!; await page.mouse.click(width * .3, height * .3); await page.waitForTimeout(400); }
    const root = scene.template ? ".standby-foot" : ".one-thing";
    await page.waitForSelector(root);
    await page.screenshot({ path: path.join(shots, `${scene.name}.png`) });
    if (!look.contrast && !scene.background) expect.soft(await page.evaluate(faults, root)).toEqual([]);
    expect.soft(errors).toEqual([]);
  } finally { await close(); }
});

const few = ["system", "media", "weather", "games", "homeAssistant", "agents"];
for (const scene of phone.filter(({ name }) => wanted(name))) test(scene.name, async () => {
  const en = scene.lang === "en", bundle = bundleOf(scene.when, en, scene.when === "asks" || scene.when === "waits" || scene.when === "soon", busy(scene.when)), own = phoneProfile(scene), now = Date.parse(times[scene.when]);
  const running = Object.values(timers(scene.when)).map(({ end, duration }) => ({ end, duration }));
  const server = new DemoPc(version, bundle, own, { agentApprovals: scene.scopes !== "few", scopes: scene.scopes ? few : undefined,
    answers: { "agents.activity": () => ({ since: times[scene.when], spans: activityOf(scene.when) }), "timer.read": () => ({ now, timers: {}, ...(scene.scopes === "few" ? {} : { running }) }), "notifications.list": () => (busy(scene.when) ? [notice(en)] : []), "display.list": () => ({ monitors: [{ id: "h1", label: "Monitor 1", primary: true, panel: false }, { id: "h2", label: "Monitor 2", primary: false, panel: true }], oledActive: false, oledTarget: "h1" }) } });
  const { page, context } = await openPhone(browser, server, { as: "android", language: scene.lang ?? "de", timeZone: zone, size: scene.size, before: (page) => page.clock.install({ time: new Date(times[scene.when]) }) });
  try {
    if (scene.saver) { await page.waitForSelector(".grid-stack-item"); await page.clock.fastForward(61_000); await page.waitForSelector(".remote-saver"); await page.waitForTimeout(900); }
    else {
      await page.waitForSelector(".grid-stack-item");
      await page.evaluate(() => (document.querySelector(".remote-sheet-open") as HTMLElement).click());
      await page.getByRole("dialog").getByRole("button", { name: "Standby", exact: true }).click();
      await page.waitForSelector(".one-thing");
      await page.waitForTimeout(1200);
      if (scene.list) { await page.locator(".ot-more").click(); await page.waitForTimeout(200); }
    }
    await page.screenshot({ path: path.join(shots, `${scene.name}.png`) });
    if (!scene.saver) expect.soft(await page.evaluate(faults, ".one-thing")).toEqual([]);
  } finally { await context.close(); }
});

/* ---------- a message that comes ---------- */
const note = (id: string, title: string, message: string, when: When, high = false): Notification => ({ id, source: "Home Assistant", title, message, priority: high ? "high" : "normal", time: times[when], read: false });
const kinds: Record<string, (id: string, when: When, en: boolean) => Notification[]> = {
  one: (id, when, en) => [note(id, en ? "Washing machine done" : "Waschmaschine fertig", "", when)],
  two: (id, when, en) => [note(id, en ? "Window in the bathroom is open" : "Fenster im Badezimmer ist offen", en ? "For 30 minutes now, it is 3 degrees outside. Please close it, the heating is running." : "Seit 30 Minuten, draußen sind es 3 Grad. Bitte schließen, die Heizung läuft.", when)],
  urgent: (id, when, en) => [note(id, en ? "Water in the basement" : "Wasser im Keller", en ? "The sensor in the laundry room reports water." : "Der Sensor in der Waschküche meldet Wasser.", when, true)],
  five: (id, when, en) => [["Waschmaschine fertig", "Washing machine done"], ["Trockner fertig", "Dryer done"], ["Paket abgelegt", "Parcel dropped off"], ["Garage ist offen", "Garage is open"], ["Filter wechseln", "Change the filter"]].map((words, i) => note(`${id}-${i}`, words[en ? 1 : 0], en ? "Just now" : "Gerade eben", when)),
};
type Shown = StandbyTemplateId | "off" | "analog" | "digital" | "card";
const newsOn: [Shown, number, number, number, "day" | "evening", "de" | "en", "glass"?][] = [];
const panels = [[1280, 800], [1024, 600], [800, 480], [1920, 480], [1920, 1080], [480, 800], [600, 1024], [800, 1280], [480, 1920]], shownOn: Shown[] = ["classic", "off", "nightstand", "clockWeather", "infoWall", "minimalOled", "photoFrame"];
for (const shown of shownOn) for (const [w, h] of panels) for (const text of [1, 1.4]) for (const when of ["day", "evening"] as const) newsOn.push([shown, w, h, text, when, "de"]);
for (const shown of shownOn) newsOn.push([shown, 800, 480, 1.4, "day", "en"], [shown, 480, 800, 1.4, "day", "en"]);
for (const shown of ["classic", "infoWall", "nightstand"] as const) newsOn.push([shown, 1280, 800, 1, "day", "de", "glass"], [shown, 480, 800, 1, "evening", "de", "glass"]);
// A page of one's own with nothing but a clock, as large as it gets.
for (const shown of ["analog", "digital", "card"] as const) for (const [w, h] of panels) newsOn.push([shown, w, h, 1, "day", "de"]);
const ownClock = (p: Profile, shown: Shown) => { p.layouts.standby = [{ id: "own", name: "Standby", fine: true, widgets: [{ ...newWidget("clock"), id: "own-clock", x: 0, y: 0, w: 24, h: 12, portrait: { x: 0, y: 0, w: 12, h: 24 }, config: { ...(shown === "analog" ? { clockDesign: "analog" } : {}), ...(shown === "card" ? {} : { cardStyle: "clear" }), hideTitle: true, showDate: true } }] }]; p.settings.standby = { template: "custom", background: "black" }; return p; };
/** Where the clock stands, and what is wrong with the message's line: on the clock, not there, or its words cut in their height. Runs in the page. */
const clocksNow = (page: Page, classic: boolean, bare = false) => page.evaluate(([source, classic, bare]) => {
  const all = new Function("page", "frame", "bare", `return (${source})(page, frame, bare)`) as typeof clockBoxes, none = new DOMRect(0, 0, 0, 0);
  if (!classic) return all(document, none, bare);
  const big = document.querySelector(".ot-big > *"), range = document.createRange();
  if (!big) return [];
  return [...big.querySelectorAll("span, b, small")].map((part) => { range.selectNodeContents(part); const { left, top, right, bottom } = range.getBoundingClientRect(), slack = (bottom - top) * .17; return { left, top: top + slack, right, bottom: bottom - slack }; });
}, [clockBoxes.toString(), classic, bare] as const);
function lineFaults(clocks: { left: number; top: number; right: number; bottom: number }[]): string[] {
  const row = document.querySelector<HTMLElement>(".ot-row[data-fresh]"), wrong: string[] = [];
  if (document.querySelector(".notification-banner, .timer-alarm-banner")) wrong.push("a banner is there");
  if (!row) return [...wrong, "no highlighted line"];
  const words = row.querySelector<HTMLElement>(".ot-news")!, parts = [row, ...document.querySelectorAll<HTMLElement>(".ot-more")];
  for (const part of parts) { const box = part.getBoundingClientRect();
    if (clocks.some((clock) => clock.left < box.right - 1 && clock.right > box.left + 1 && clock.top < box.bottom - 1 && clock.bottom > box.top + 1)) wrong.push(`${part.className} lies on the clock`);
    if (box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > document.querySelector(".deck-dock, .remote-sheet-open")!.getBoundingClientRect().top + (document.querySelector(".deck-dock") ? 1 : 60)) wrong.push(`${part.className} runs out: ${[box.left, box.top, box.right, box.bottom].map(Math.round)}`); }
  if (words.clientWidth < 8 * parseFloat(getComputedStyle(words).fontSize)) wrong.push(`only ${words.clientWidth} px for the words`);
  if (row.scrollHeight > row.clientHeight + 1) wrong.push("the words are higher than the line");
  return wrong;
}
for (const [shown, w, h, text, when, lang, design] of newsOn) {
  const name = `news-${shown}-${w}x${h}-${text * 100}-${when}${lang === "en" ? "-en" : ""}${design ? "-glass" : ""}`, usual = w === 1280 && text === 1 && when === "day";
  if (only ? wanted(name) : usual) test(name, async () => {
    const look: Look = { lang, text, ...(design ? { design } : {}) }, en = lang === "en", classic = shown === "classic" || shown === "off", own = shown === "analog" || shown === "digital" || shown === "card";
    const profile = pcProfile({ name, size: [w, h], when, look, template: classic || own ? undefined : shown, pages: shown === "off" ? { standbyStatus: false } : undefined });
    const { page, errors, close } = await open(browser, w, h, { ...look, scale: 1 }, own ? ownClock(profile, shown) : profile, ".deck-dock", bundleOf(when, en, false, false), { context: { timezoneId: zone, locale: en ? "en-GB" : "de-DE" }, before: scenery(when) });
    try {
      await showStandby(page, en);
      await page.waitForTimeout(1300);
      const before = await clocksNow(page, classic, shown === "card");
      expect(before.length).toBeGreaterThan(0);
      for (const [kind, make] of Object.entries(kinds)) {
        await tell(page, "notifications", []);
        if (kind === "five" && !classic) await tell(page, "requests", [requestOf("waits")]);
        await page.waitForTimeout(120);
        await tell(page, "notifications", make(`${kind}-1`, when, en));
        await page.waitForTimeout(450);
        await page.screenshot({ path: path.join(shots, `${name}-${kind}.jpg`), quality: 82, type: "jpeg" });
        const now = await clocksNow(page, classic, shown === "card"), round = (all: typeof now) => all.map((box) => Object.values(box).map(Math.round).join(" "));
        expect.soft(round(now), `${kind}: the clock moved`).toEqual(round(before));
        expect.soft(await page.evaluate(lineFaults, now), kind).toEqual([]);
      }
      expect.soft(errors).toEqual([]);
    } finally { await close(); }
  });
}
/** The same on a phone and a tablet, which ask every 15 seconds and show the headline alone. */
for (const [w, h] of [[390, 844], [360, 740], [844, 390], [740, 360], [820, 1180], [1180, 820]]) for (const text of [1, 1.4]) for (const when of ["day", "evening"] as const) {
  const name = `news-device-${w}x${h}-${text * 100}-${when}`, usual = w === 390 && text === 1 && when === "day";
  if (only ? wanted(name) : usual) test(name, async () => {
    let list: Notification[] = [];
    const server = new DemoPc(version, bundleOf(when, false, false, false), phoneProfile({ name, size: [w, h], when, text }), { agentApprovals: true, answers: { "agents.activity": () => ({ since: times[when], spans: [] }), "timer.read": () => ({ now: Date.parse(times[when]), timers: {}, running: [] }), "notifications.list": () => list,
      "display.list": () => ({ monitors: [], oledActive: false, oledTarget: "h1" }) } });
    const { page, context } = await openPhone(browser, server, { as: "android", language: "de", timeZone: zone, size: [w, h], before: (page) => page.clock.install({ time: new Date(times[when]) }) });
    try {
      await page.waitForSelector(".grid-stack-item");
      await page.evaluate(() => (document.querySelector(".remote-sheet-open") as HTMLElement).click());
      await page.getByRole("dialog").getByRole("button", { name: "Standby", exact: true }).click();
      await page.waitForSelector(".one-thing");
      await page.waitForTimeout(1200);
      for (const [kind, make] of Object.entries(kinds)) {
        list = []; await page.clock.runFor(15_200); await page.waitForTimeout(150);
        const before = await clocksNow(page, true);
        list = make(`${kind}-1`, when, false); await page.clock.runFor(15_200); await page.waitForTimeout(450);
        await page.screenshot({ path: path.join(shots, `${name}-${kind}.jpg`), quality: 82, type: "jpeg" });
        const now = await clocksNow(page, true), round = (all: typeof now) => all.map(({ top, bottom }) => [top, bottom].map(Math.round).join(" "));
        expect.soft(round(now), `${kind}: the clock moved`).toEqual(round(before));
        expect.soft(await page.evaluate(lineFaults, now), kind).toEqual([]);
      }
    } finally { await context.close(); }
  });
}

/** The choice of templates in the settings, with the new look in the picture of "Klassisch". */
for (const size of [[1280, 800], [800, 480]] as [number, number][]) if (wanted(`settings-${size.join("x")}`)) test(`settings-${size.join("x")}`, async () => {
  const { page, errors, close } = await open(browser, ...size, de, pcProfile({ name: "", size, when: "day" }), ".deck-dock", bundleOf("day", false, false, true), { context: { timezoneId: zone, locale: "de-DE" }, before: (page) => page.clock.install({ time: new Date(times.day) }) });
  try {
    await page.evaluate(() => { window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "pages" })); });
    await page.locator(".standby-templates").scrollIntoViewIfNeeded();
    await page.evaluate(() => document.querySelector(".standby-heading")?.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(1800);
    await page.screenshot({ path: path.join(shots, `settings-${size.join("x")}.png`) });
    expect(errors).toEqual([]);
  } finally { await close(); }
});
