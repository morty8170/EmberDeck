// The phone page on a real iOS: Safari and the Home Screen app of a virtual iPhone, with the built page (dist) and the demo PC
// (demoPc.ts, invented data) on 127.0.0.1. Playwright only runs the steps here; what is touched and photographed is iOS itself
// (iphoneControl.ts), and the page tells where its parts stand (demoServer.ts). It finds what WebKit on Windows cannot show: the
// size iOS gives a Home Screen app, its status bar and home bar, Apple's own buttons.
// Started by scripts/iphone/Test-IPhone.ps1, which starts the iPhone, looks for enough free memory and shuts it down again.
//   $env:EMBERDECK_E2E_IPHONE = '4456'; npx playwright test e2e/iphone.spec.ts      (an iPhone that already runs)
// Pictures of every step go to artifacts/iphone (demo data only). EMBERDECK_IPHONE_DIST: another built page than dist, for example
// that of the last release, to see that a test really finds a fault.
import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { DemoPc, demoProfile, matrixPages } from "./demoPc";
import { DemoServer, type Box, type Look } from "./demoServer";
import { IPhone, sleep } from "./iphoneControl";
import type { GlassStrength, Profile } from "../src/types";
import { homeSteps } from "../src/remote/homeSteps";
import { setLanguage } from "../src/i18n";

const control = Number(process.env.EMBERDECK_E2E_IPHONE ?? 0);
/** Fixed: the icon on the Home Screen keeps the address it was made with. */
const PORT = 49434;
/** The PC as the emulator's network calls it. */
const address = `http://10.0.2.2:${PORT}/`;
const out = path.resolve(process.env.EMBERDECK_IPHONE_OUT ?? "../../artifacts/iphone");
/** The burn-in shift moves the cards by up to this much, every minute (remote.css, --device-shift-room-*). */
const SHIFT = { x: 6, y: 4 };
/** iOS blurs this much below its status bar (remote.css, --status-fade); its last pixels hardly. */
const FADE = 20;

test.skip(!control, "Opt-in: scripts/iphone/Test-IPhone.ps1, or set EMBERDECK_E2E_IPHONE to the control port of a running virtual iPhone.");

const iphone = new IPhone(control);
let pc: DemoPc, server: DemoServer;
const picture = (name: string) => iphone.picture(path.join(out, `${name}.jpg`));
/** What the page says once it fits, and has stayed so for a moment. */
async function page(what: string, fits: (look: Look) => boolean, ms = 40_000): Promise<Look> {
  await iphone.until(what, async () => { const last = server.looks.at(-1); return !!last && fits(last); }, ms, 300).catch((e: Error) => { throw new Error(`${e.message}\nThe page said last: ${JSON.stringify(server.looks.at(-1) ?? null).slice(0, 900)}`); });
  await sleep(2200); // fullHeight.ts looks after 1.5 s whether iOS gave the page its height
  return server.looks.at(-1)!;
}
const middle = (box: Box) => [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as const;
const apart = (a: Box, b: Box) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

/** What a phone shows that nobody has arranged: the cards of the PC's first page, which fill it. */
function usualProfile(): Profile {
  const profile = demoProfile("phone", []), [layout] = profile.deviceLayouts!;
  return { ...profile, deviceLayouts: [{ id: layout.id, name: layout.name, form: "phone", mode: "auto", hidden: [], fontScale: layout.fontScale, autoViews: false }] };
}

/** Opens EmberDeck from the Home Screen as a fresh start. */
async function freshStart() {
  await iphone.home();
  const icon = await iphone.icon("EmberDeck");
  expect(icon, "EmberDeck on the Home Screen").toBeTruthy();
  server.forget();
  await iphone.tap(icon!.x, icon!.y);
}

/** What has to hold for every page of the Home Screen app held upright. */
function wholeScreen(look: Look) {
  expect(look.standalone).toBe(true);
  expect(look.inner, "the page is as large as the screen").toEqual(look.screen);
  expect(look.short, "iOS gave the page the whole screen").toBe(false);
  expect(look.scrolls).toBe(false);
  expect(look.safe.top).toBeGreaterThan(40);
  expect(look.safe.bottom).toBeGreaterThan(20);
}
/** The dashboard: nothing under the clock or in the blurred strip, and no wide gap at the bottom. */
function deckInPlace(look: Look) {
  wholeScreen(look);
  const [width, height] = look.screen, grid = look.grid!, cards = look.cards!, menu = look.menu!, dot = look.dot!;
  expect(cards.top, "cards below the status bar and its blur").toBeGreaterThanOrEqual(look.safe.top + FADE - SHIFT.y);
  expect(cards.top, "no wide gap above the cards").toBeLessThanOrEqual(look.safe.top + FADE + 16 + SHIFT.y);
  expect(height - grid.bottom, "no wide gap below the room for the cards").toBeLessThanOrEqual(58 + SHIFT.y);
  expect(cards.bottom, "the cards stay in their room").toBeLessThanOrEqual(grid.bottom + 1);
  // Left and right the same, but for the burn-in shift (it moves both by the same amount).
  expect(Math.abs(cards.left - (width - cards.right))).toBeLessThanOrEqual(2 * SHIFT.x + 1);
  // One row at the bottom: the menu with the connection's dot, and the page buttons. All of it on the screen, none of it on a card.
  for (const [name, part] of Object.entries({ menu, dot })) {
    expect(part.top, `${name} below the cards`).toBeGreaterThanOrEqual(cards.bottom - 1);
    expect(part.bottom, `${name} on the screen`).toBeLessThanOrEqual(height - 8);
    expect(part.left, name).toBeGreaterThanOrEqual(6);
    expect(part.right, name).toBeLessThanOrEqual(width - 10);
  }
  expect(dot.left > middle(menu)[0] && dot.right <= menu.right && dot.bottom < middle(menu)[1], "the dot at the menu's upper right").toBe(true);
  expect(menu.bottom - menu.top, "a finger's height").toBeGreaterThanOrEqual(44);
  if (look.dots) expect(apart(look.dots, menu) && apart(look.dots, dot), "the page buttons keep off both").toBe(true);
  // How the device is connected stands in its menu, not over the cards.
  expect(look.text).not.toMatch(/Unverschlüsselt|Unencrypted/);
}

test.beforeAll(async () => {
  if (!control) return;
  test.setTimeout(420_000);
  await fs.mkdir(out, { recursive: true });
  pc = new DemoPc("phone");
  pc.setProfile(usualProfile());
  server = new DemoServer(pc, PORT, process.env.EMBERDECK_IPHONE_DIST ? path.resolve(process.env.EMBERDECK_IPHONE_DIST) : undefined);
  await server.start();
  await iphone.ready();
  const { setup_done: done } = await iphone.call<{ setup_done?: boolean }>("setup.status");
  expect(done, "start a new iPhone once by hand, until its Home Screen shows").toBe(true);
  // No lock screen in the middle of the check; the clock of a phone that was off for days is wrong.
  await iphone.call("display.auto_lock.set", { seconds: 0 }).catch(() => undefined);
  await iphone.call("time.clock", { time: Date.now() / 1000 }).catch(() => undefined);
  await iphone.home();
});
test.afterAll(async () => {
  if (!control) return;
  await iphone.home().catch(() => undefined);
  pc.stop();
  await server.stop();
});

test("Safari: the guide names buttons this iOS really has, and they lead to the Home Screen", async () => {
  test.setTimeout(360_000);
  const there = await iphone.icon("EmberDeck");
  await iphone.open(address);
  const guide = await page("the guide in Safari", (l) => l.page === "guide");
  expect(guide.standalone).toBe(false);
  await picture("1-guide");
  // The words in bold are Apple's. The page speaks the phone's language, so it has to show the same ones as iOS itself.
  const words = (["de", "en"] as const).map((language) => { setLanguage(language); return homeSteps({ way: "menu", webApp: true }).map((step) => [...step.text.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1])); });
  setLanguage("de");
  const shown = words.find((steps) => steps.flat().filter((w) => w !== "…").every((word) => guide.text.includes(word)));
  expect(shown, `the guide names every button: ${words.map((steps) => steps.flat().join(", ")).join(" / ")}\nThe page says: ${guide.text}`).toBeTruthy();
  const [[, share], [more, toHome], [webApp, add]] = shown!;
  // In the first minutes after a start iOS sometimes names nothing at all while a menu is open: then Safari is opened anew.
  for (let tries = 1; ; tries++) {
    await iphone.press(/^MoreMenuButton$/);
    await sleep(1200);
    if (tries === 3 || await iphone.see(new RegExp(`^${share}`), 20_000).catch(() => null)) break;
    await iphone.home();
    await iphone.open(address);
  }
  await iphone.press(new RegExp(`^${share}`));
  await iphone.see(new RegExp(`^${more}$`));
  await sleep(1200);
  await picture("2-share");
  await iphone.pressInSheet(new RegExp(`^${more}$`), new RegExp(`^${toHome}$`));
  await sleep(1200);
  await picture("3-share-more");
  if (there) return; // kept from an earlier run, with the same address
  await iphone.pressInSheet(new RegExp(`^${toHome}$`), new RegExp(`^${webApp}$`));
  await sleep(1500);
  await picture("4-add");
  await iphone.press(new RegExp(`^${add}$`));
  await sleep(4000);
});

// One after the other: the first pairs the app that the others open.
test.describe.serial("from the Home Screen", () => {
  test("opened for the first time: the pairing page has the whole screen and starts below the status bar", async () => {
    test.setTimeout(240_000);
    await freshStart();
    const look = await page("the pairing page", (l) => l.page === "pairing" && !!l.code && !!l.heading);
    wholeScreen(look);
    expect(look.heading!.top, "the heading is no part of the blurred strip").toBeGreaterThanOrEqual(look.safe.top + FADE);
    await picture("5-pairing");
    // Typed as a person does it; the keyboard changes the page's height, and it has to come back.
    const code = pc.openPairing().replaceAll("-", "");
    await iphone.tap(...middle(look.code!));
    await sleep(2000);
    await iphone.type(code);
    const typed = await page("the typed code", (l) => (l.code?.value ?? "").replaceAll("-", "") === code && !!l.pair);
    await iphone.tap(...middle(typed.pair!));
    const deck = await page("the dashboard", (l) => l.page === "deck" && !!l.dot && !!l.menu, 60_000);
    deckInPlace(deck);
    expect(pc.pairings).toHaveLength(1);
    await picture("6-dashboard-after-typing");
  });

  test("opened again: cards, menu and connection stand where they belong, every time", async () => {
    test.setTimeout(240_000);
    for (const round of [1, 2]) {
      await freshStart();
      const look = await page("the dashboard", (l) => l.page === "deck" && !!l.dot && !!l.menu, 60_000);
      await picture(`7-dashboard-${round}`);
      deckInPlace(look);
      expect(look.screen[1] - look.cards!.bottom, "the last card is as near to the bottom").toBeLessThanOrEqual(66 + SHIFT.y);
      // Never short on the way there either, and no jump for the person: only the burn-in shift may move the cards.
      const tops = server.looks.filter((l) => l.page === "deck").map((l) => l.cards!.top);
      expect(Math.max(...tops) - Math.min(...tops), `the cards stay where they came up (${tops.join(", ")})`).toBeLessThanOrEqual(2 * SHIFT.y + 1);
    }
  });

  test("the menu at the bottom answers a finger, ends below the status bar and says how the device is connected", async () => {
    test.setTimeout(120_000);
    const [x, y] = middle(server.looks.at(-1)!.menu!);
    await iphone.tap(x, y);
    const look = await page("the device sheet", (l) => !!l.sheet, 20_000);
    await picture("8-menu");
    expect(look.sheet!.top).toBeGreaterThanOrEqual(look.safe.top + FADE - 1);
    expect(look.sheet!.bottom).toBeGreaterThanOrEqual(look.screen[1] - 1);
    expect(look.text).toMatch(/Unverschlüsselt \(Heimnetz\)|Unencrypted \(home network\)/);
  });

  test("several pages: the page buttons stand beside the menu, and more than fit scroll", async () => {
    test.setTimeout(240_000);
    const [first] = matrixPages("phone");
    for (const count of [4, 7, 9]) {
      pc.setProfile(demoProfile("phone", Array.from({ length: count }, (_, i) => ({ ...first, id: `iphone-${i}`, name: `Seite ${i + 1}`, widgets: first.widgets.map((w) => ({ ...w, id: `${w.id}-${i}` })) }))));
      await freshStart();
      const look = await page(`the dashboard with ${count} pages`, (l) => l.page === "deck" && !!l.dots && !!l.dot && !!l.menu, 60_000);
      await picture(`9-pages-${count}`);
      deckInPlace(look);
      expect(look.dots!.right - look.dots!.left, "every page button is in sight").toBeGreaterThanOrEqual(Math.min(count, 7) * 44 - 1);
    }
  });

  // Safari takes the blur only as a fixed value (remote.css); one from a variable is dropped without a word.
  test("the Glass design: every strength of the glass arrives in Safari", async () => {
    test.setTimeout(180_000);
    await iphone.home();
    for (const [strength, blur] of [["clear", 1], [undefined, 4], ["frosted", 12], ["dense", 20]] as [GlassStrength | undefined, number][]) {
      const profile = usualProfile();
      Object.assign(profile.settings, { interfaceDesign: "glass", background: "peaks", glassStrength: strength });
      pc.setProfile(profile);
      if (strength === "clear") await freshStart();
      const look = await page(`the glass ${strength ?? "normal"}`, (l) => l.page === "deck" && l.blur.includes(`blur(${blur}px)`), 60_000);
      // Without a graphics card the emulator draws its first glass about a second after the page says that it is there.
      if (strength === "clear") await sleep(3000);
      await picture(`10-glass-${strength ?? "normal"}`);
      deckInPlace(look);
    }
  });
});
