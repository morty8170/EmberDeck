// The whole program side by side: every place of everywherePlaces.ts on the built interface (dist) with invented demo data.
//
// Run after "npm run build --prefix src/ui", in src/ui: npx playwright test -c playwright.showcase.config.ts everywhere -g sheets
//   -g sheets   one contact sheet per kind (cards, windows, sheets, dialogs, settings, empty, error …), PC 1280x800 and phone 390x844
//   -g matrix   every place in every size, turned while it is open (nothing is loaded anew): nothing cut off, nothing on each other, no
//               target too small for a finger, no page that scrolls, no window past the edge. One test per machine and look, so parts of it
//               can run by themselves:  … everywhere -g "matrix pc classic-de-100". All 18 looks: EMBERDECK_EVERY_LOOKS=all
//   EMBERDECK_EVERY_LOOKS   the matrix' looks, e.g. glass-en-140,light-de-80 (default: every text size in both languages, every theme with
//                           both languages and two text sizes)
//   EMBERDECK_EVERY_OUT     folder (default artifacts/qa/everywhere)
//   EMBERDECK_EVERY_ON      pc,phone (default both)          EMBERDECK_EVERY_KINDS   card,window,…      EMBERDECK_EVERY_ONLY  ids
//   EMBERDECK_EVERY_SIZE    another size for the sheets, e.g. 800x480            EMBERDECK_EVERY_LOOK classic-de-100
import { expect, test, type Browser } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { lookAtPlace } from "./everywhereChecks";
import { deskPlaces, handPlaces, phoneOnly, type Place } from "./everywherePlaces";
import { everyWord, openDesk, openHand, type Desk, type Lang, type Look, type Theme } from "./everywhereRig";
import { lookAtCards } from "./panelChecks";
import { phoneBrowser } from "./phonePages";

const env = (name: string) => process.env[`EMBERDECK_EVERY_${name}`], listed = (name: string) => env(name)?.split(",").map((s) => s.trim()).filter(Boolean);
const out = path.resolve(env("OUT") ?? "../../artifacts/qa/everywhere"), machines = listed("ON") ?? ["pc", "phone"], kinds = listed("KINDS"), only = listed("ONLY");
const lookOf = (name: string): Look => { const [theme, lang, text] = name.split("-"); return { theme: theme as Theme, lang: lang as Lang, text: Number(text) / 100 }; };
const wanted = (place: Place) => (!kinds || kinds.includes(place.kind)) && (!only || only.some((id) => place.id === id || (id.endsWith("*") && place.id.startsWith(id.slice(0, -1)))));
const sizeOf = (name: string) => name.split("x").map(Number) as [number, number];

test.beforeAll(everyWord);
/** Goes to the place; what went wrong on the way, in words. */
async function goTo(desk: Desk, place: Place): Promise<string> {
  try {
    await desk.show(typeof place.scene === "function" ? place.scene(desk.look.lang) : place.scene ?? {});
    await place.go?.(desk);
    if (place.shows) await desk.page.waitForSelector(place.shows, { timeout: 6000 });
    await desk.page.waitForTimeout(350);
    return "";
  } catch (error) { return String((error as Error).message).split("\n")[0].slice(0, 200); }
}

interface Picture { name: string; data: string }
/** Pictures beside each other, each with its name, on as many sheets as it takes. */
async function contactSheets(browser: Browser, pictures: Picture[], name: string, [width, height]: [number, number]) {
  const across = Math.max(1, Math.round(1880 / Math.max(width * .47, height * .27))), cell = Math.floor(1880 / across) - 12, down = Math.max(1, Math.floor(1300 / (cell * height / width + 24))), per = across * down;
  const page = await browser.newPage({ viewport: { width: 1900, height: 900 } });
  for (let i = 0; i * per < pictures.length; i++) {
    await page.setContent(`<style>body{margin:0;background:#3a3a44;font:600 15px Segoe UI;color:#fff}main{display:grid;grid-template-columns:repeat(${across},${cell}px);gap:10px 12px;padding:10px}figure{margin:0}img{width:${cell}px;display:block}</style><main>${pictures.slice(i * per, i * per + per).map((p) => `<figure><figcaption>${p.name}</figcaption><img src="data:image/png;base64,${p.data}"></figure>`).join("")}</main>`);
    await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
    await page.locator("main").screenshot({ path: path.join(out, `${name}${pictures.length > per ? `-${i + 1}` : ""}.png`) });
  }
  await page.close();
}

test("sheets", async () => {
  await fs.mkdir(path.join(out, "single"), { recursive: true });
  const browser = await phoneBrowser(), look = lookOf(env("LOOK") ?? "classic-de-100"), missed: string[] = [];
  for (const machine of machines) {
    const size = sizeOf(env("SIZE") ?? (machine === "pc" ? "1280x800" : "390x844")), places = (machine === "pc" ? deskPlaces : handPlaces).filter(wanted);
    if (!places.length) continue;
    const desk = machine === "pc" ? await openDesk(browser, look, size) : await openHand(browser, look, size), pictures = new Map<string, Picture[]>();
    for (const place of places) {
      const wrong = await goTo(desk, place);
      if (wrong) missed.push(`${machine} ${place.id}: ${wrong}`);
      const data = await desk.page.screenshot();
      await fs.writeFile(path.join(out, "single", `${machine}-${place.id}.png`), data);
      pictures.set(place.kind, [...pictures.get(place.kind) ?? [], { name: place.id + (wrong ? " (not reached)" : ""), data: data.toString("base64") }]);
      if (place.kind !== "setup") await desk.leave().catch(() => undefined);
    }
    if (desk.errors.length) missed.push(...new Set(desk.errors.map((error) => `${machine} error: ${error}`)));
    await desk.close();
    for (const [kind, list] of pictures) await contactSheets(browser, list, `${machine}-${kind}`, size);
  }
  await browser.close();
  await fs.writeFile(path.join(out, "missed.txt"), missed.join("\n") + "\n");
  console.log(missed.join("\n") || "every place reached");
});

const deskSizes = ["1280x800", "1024x600", "800x480", "1920x480", "1920x1080", "480x800", "600x1024", "800x1280", "480x1920"], phoneSizes = ["390x844", "360x740", "844x390", "740x360"], tabletSizes = ["820x1180", "1180x820"];
const usualLooks = ["classic-de-100", "classic-de-80", "classic-en-140", "glass-de-140", "glass-en-80", "light-de-140", "light-en-100"];
const looks = env("LOOKS") === "all" ? (["classic", "glass", "light"] as const).flatMap((theme) => ["de", "en"].flatMap((lang) => [80, 100, 140].map((text) => `${theme}-${lang}-${text}`))) : listed("LOOKS") ?? usualLooks;
/** The part to look at when a place names none: the window, sheet or layer on top. */
const top = "[role=dialog], [role=alertdialog], .remote-sheet, .we-layer, .quiet-layer";
/** What looks like a finding and is none. */
const meant = [
  // The picture of a headline fills the end of its row, whatever part of it that shows.
  /^news: picture cut/,
  // The way into Discord's window lies under the whole card; the people stand on it.
  /^discord: controls overlap "Game night, 4 i[mn] /,
  // Who speaks: the name stands above the faces, outside their button.
  /runs over \.gm-people$/,
  // A message stands above the cards for a moment.
  /by \.toast$/,
  // The curve runs below its numbers; only the box around it reaches over them.
  /^weather: text covered .* by \.wx-curve/,
  // A small button has 44 px for a finger, more than is drawn: that room may reach a few px into its neighbour.
  /controls overlap .* by (\d+x[1-8]|[1-8]x\d+) px/,
];
/** Kinds whose place is the dashboard itself: its cards are looked at. */
const onCards = (place: Place) => place.scope === ".dashboard" && place.kind !== "view";

for (const machine of ["pc", "phone", "tablet"] as const) for (const name of looks) test(`matrix ${machine} ${name}`, async () => {
  test.setTimeout(3 * 3_600_000);
  const look = lookOf(name), sizes = (listed("SIZE") ?? (machine === "pc" ? deskSizes : machine === "phone" ? phoneSizes : tabletSizes)).map(sizeOf), found = new Map<string, string[]>();
  const say = (place: Place, size: [number, number] | null, what: string) => { if (meant.some((one) => one.test(what))) return; const line = `${machine} ${name} ${place.id}: ${what}`; found.set(line, [...found.get(line) ?? [], size ? size.join("x") : "on the way"]); };
  const browser = await phoneBrowser(), desk = machine === "pc" ? await openDesk(browser, look, sizes[0]) : await openHand(browser, look, sizes[0]);
  let checked = 0;
  for (const place of (machine === "pc" ? deskPlaces : handPlaces).filter(wanted)) {
    if (machine === "tablet" && phoneOnly.has(place.id)) continue;
    await desk.size(...sizes[0]);
    const wrong = await goTo(desk, place);
    if (wrong) { say(place, null, wrong); await desk.leave().catch(() => undefined); continue; }
    for (const size of sizes) {
      await desk.size(...size);
      checked++;
      if (onCards(place)) for (const card of await desk.page.evaluate(lookAtCards)) for (const { problem, detail } of card.issues) say(place, size, `${card.kind}: ${problem} ${detail}`);
      else for (const { problem, detail } of await desk.page.evaluate(lookAtPlace, { scope: place.scope ?? top, least: 44 })) say(place, size, `${problem} ${detail}`);
    }
    if (place.kind !== "setup") { await desk.size(...sizes[0]); await desk.leave().catch(() => undefined); }
  }
  for (const error of new Set(desk.errors)) found.set(`${machine} ${name} error: ${error}`, []);
  await desk.close();
  await browser.close();
  const lines = [...found].map(([line, where]) => `${line}  [${where.join(" ")}]`);
  await fs.mkdir(out, { recursive: true });
  await fs.writeFile(path.join(out, `matrix-${machine}-${name}.txt`), `${checked} looks at a place\n${lines.join("\n")}\n`);
  expect(lines).toEqual([]);
});
