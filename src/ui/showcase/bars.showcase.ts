// The two bars of the "Phone & Tablet" window on the REAL EmberDeck host (studioRig.ts: an empty --data-dir and invented
// devices). For every window, language and text size it compares the box of every control before and after the device turns,
// without a card, with a short, a long and an unbreakable card name, and in both halves: nothing may move, and everything has
// to fit (studioProbe.ts).
//   EMBERDECK_SHOWCASE_PORT   the host's --inspect-ui port     BARS_LANG   de, en or both (default)
//   BARS_SHOTS   pictures only, "size:scene:side:form:look:text:usage:devices", separated by spaces, any part may be empty
//                (1280x720, plain, portrait, phone, classic-dark, 1, devices, 3), into EMBERDECK_SHOWCASE_OUT. Scenes: plain,
//                short, long and word (a card with such a name is chosen), setup (its settings are open), settings, keys (the
//                focus of the keyboard), forced (the system's high contrast), and the menus side, more, card, devices.
import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { connectStudio, demoPhone, demoTablet, eightDevices, ownLayout, pagesOf, tabletPages, type DemoDevice, type Language, type Look, type StudioRig, type Usage } from "./studioRig";
import type { Side } from "../src/devices/layout/types";

const port = process.env.EMBERDECK_SHOWCASE_PORT ?? "9800", out = path.resolve(process.env.EMBERDECK_SHOWCASE_OUT ?? "../../artifacts/qa/bars");
const languages = (["de", "en"] as const).filter((lang) => !process.env.BARS_LANG || process.env.BARS_LANG.split(",").includes(lang)), shots = (process.env.BARS_SHOTS ?? "").split(/\s+/).filter(Boolean);
const sizes = [[800, 480], [1024, 768], [1280, 681], [1280, 720], [1440, 900], [1540, 720], [1920, 1040]] as const;

/** Three cards named like a person would: short, long, and one word that cannot break. */
const names = (lang: Language) => ({ short: "TV", ...(lang === "de" ? { long: "Wohnzimmer: Licht, Heizung und Rollläden", word: "Wohnzimmerbeleuchtung" } : { long: "Living room: lights, heating and blinds", word: "Entertainment" }) });
type Named = keyof ReturnType<typeof names>;
const layouts = (lang: Language) => {
  const phone = pagesOf("phone", lang, [["Start", [["clock", "medium"], ["weather", "medium"], ["timer", "medium"]], "landscape"], [lang === "de" ? "Zuhause" : "Home", [["media", "medium"]], "both"]]), tablet = tabletPages(lang);
  for (const pages of [phone, tablet]) Object.values(names(lang)).forEach((title, i) => { const widget = pages[0].widgets[i]; widget.config = { ...widget.config, title }; });
  return [ownLayout("phone", phone), ownLayout("tablet", tablet)];
};
/** The first two are arranged by hand; the window starts with the phone, the one that was seen last. */
const devices = (lang: Language, count: number): DemoDevice[] => count ? [demoPhone({ layoutId: "studio-layout-phone", lastSeen: new Date().toISOString() }), demoTablet({ layoutId: "studio-layout-tablet" }), ...eightDevices(lang).slice(2)].slice(0, count) : [];

/* ---------- where everything stands ---------- */
type Boxes = Record<string, readonly [left: number, top: number, width: number, height: number]>;
interface Seen { what: string; boxes: Boxes; edges: string[] }
/** Every state of the window at one size, one after the other, by its own buttons: for each the boxes of all controls in both
 * bars, and whatever is nearer to an edge than the window's own distance. Boxes need no drawn picture, so this takes
 * milliseconds. Self-contained: it runs in the page. */
async function statesInPage(cards: Record<string, string>): Promise<{ seen: Seen[]; room: string; px: number; less: string; whole: string[]; late: string[] }> {
  const round = (n: number) => Math.round(n * 10) / 10, all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
  const soon = (ms = 0) => new Promise((done) => setTimeout(done, ms)), seen: Seen[] = [], names: string[] = [], whole: string[] = [], late: string[] = [];
  /** What the stage was doing while a card was not there. */
  const stage = () => `device's page ${document.querySelector(".preview-device")?.hasAttribute("data-loading") ? "loading" : "drawn"}, cards ${document.querySelector<HTMLElement>(".st-over")?.dataset.state ?? "without a layer"}: ${all(".st-box").map((el) => el.getAttribute("aria-label")).join(" | ") || "none"}`;
  const press = async (selector: string, at = 0, named = "") => {
    const find = () => all(selector).filter((el) => !named || el.getAttribute("aria-label")?.startsWith(`${named}, `))[at];
    const from = performance.now(), before = find() ? "" : stage();
    while (!find() && performance.now() - from < 20_000) await soon(50);
    if (!find()) throw new Error(`Not there: ${selector} ${named || at} (${before}; now ${stage()})`);
    if (performance.now() - from > 1000) late.push(`${named || selector} came after ${Math.round(performance.now() - from)} ms (${before})`);
    find().click();
    await soon();
  };
  const turn = (at: 0 | 1) => press(".st-side-switch [role=radio]", at), half = (at: 0 | 1) => press(".st-halves [role=radio]", at);
  const look = (what: string) => {
    const boxes: Record<string, [number, number, number, number]> = {}, edges: string[] = [];
    for (const bar of all(".st-top, .st-foot")) {
      const room = bar.getBoundingClientRect(), css = getComputedStyle(bar), left = room.left + parseFloat(css.paddingLeft), right = room.right - parseFloat(css.paddingRight);
      // Named by what a control is, never by what may change: who arranges a side, which card and which device is chosen.
      for (const el of bar.querySelectorAll<HTMLElement>("button, .st-sides, .st-sizes, .st-card, .st-tip, .st-halves, .st-saved")) {
        const box = el.getBoundingClientRect(), name = el.matches("button") ? el.getAttribute("aria-label") ?? el.querySelector("strong")?.textContent ?? el.textContent : "";
        if (!el.matches(".st-tip")) boxes[`${bar.className} ${el.className} ${name}`.trim()] = [round(box.left), round(box.top), round(box.width), round(box.height)];
        if (box.width && (box.left < left - .6 || box.right > right + .6 || box.top < room.top - .6 || box.bottom > room.bottom + .6))
          edges.push(`too near the edge: ${el.className} ${name}: ${round(box.left)},${round(box.top)} to ${round(box.right)},${round(box.bottom)} in ${round(left)},${round(room.top)} to ${round(right)},${round(room.bottom)}`);
      }
    }
    seen.push({ what, boxes, edges });
  };
  const both = async (what: string) => { await turn(0); look(what); await turn(1); look(`${what}, turned`); };
  await half(0);
  await both("no card");
  for (const [kind, title] of Object.entries(cards)) {
    await turn(0);
    await press(".st-box", 0, title);
    const named = all(".st-card-name")[0], strong = named.querySelector("strong")!, face = named.dataset.face, letters = document.createRange();
    if (strong.offsetWidth && strong.scrollWidth <= strong.clientWidth + 1 && strong.scrollHeight < strong.clientHeight * 1.3) whole.push(kind);
    names.push(`${face} ${Math.round(named.getBoundingClientRect().width)}`);
    await both(`a card with a ${kind} name`);
    // Where a name and its symbol have room on one line, both are there (from four and a half letters on, see useNameFace).
    named.dataset.face = "name";
    letters.selectNodeContents(strong);
    const wide = letters.getBoundingClientRect().width + 40, font = parseFloat(getComputedStyle(named).fontSize);
    if (face !== "both" && letters.getClientRects().length === 1 && wide < named.clientWidth && named.clientWidth >= 4.5 * font) seen[seen.length - 1].edges.push(`says less of the name than fits: ${face}, ${Math.round(wide)} of ${named.clientWidth} px`);
    named.dataset.face = face;
  }
  // The shown side is arranged by itself, or not any more.
  for (const _ of [0, 1]) { await press(".st-side-more"); await press(".st-itself"); await press(".st-side-more"); look("the other one arranges it"); }
  await half(1);
  await both("settings");
  await half(0);
  await turn(0);
  const row = all(".st-foot-row")[0];
  return { seen, late, whole, px: row.clientWidth, less: row.dataset.less!, room: `${row.clientWidth} px, less "${row.dataset.less}", devices "${all(".st-devices")[0].dataset.less}", sides ${Math.round(all(".st-sides")[0].getBoundingClientRect().width)}, names ${names.join(", ")}, whole: ${whole.join(" ") || "none"}` };
}
const movedBetween = (before: Boxes, after: Boxes, only = /./) => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => only.test(key) && String(before[key]) !== String(after[key]))
  .map((key) => `moved: ${key}: ${before[key] ?? "-"} -> ${after[key] ?? "-"}`);
/** What is wrong with how the bars and their menus look, from the check of the whole window. */
const looksOf = async (rig: StudioRig) => (await rig.probe("issues")).filter(({ where }) => ["top bar", "bar below", "menu"].includes(where)).map(({ problem, detail }) => `${problem}: ${detail}`);
const choose = async (rig: StudioRig, name: string | null) => {
  // Escape on the chosen card lets it go; its tools go with it.
  if (!name) { if (await rig.page.locator(".st-card").count()) { await rig.page.locator('.st-box[aria-pressed="true"]').press("Escape"); await expect(rig.page.locator(".st-card")).toHaveCount(0); } }
  else { await rig.tapOn(`.st-box[aria-label^="${name}, "]`); await rig.leave(); await expect(rig.page.locator(".st-card-name")).toHaveAttribute("title", name); }
  await rig.probe("settled");
};
const calmly = (rig: StudioRig, on: boolean) => rig.cdp.send("Emulation.setEmulatedMedia", { features: on ? [{ name: "prefers-reduced-motion", value: "reduce" }] : [] });

for (const lang of languages) test(`nothing in the bars moves and everything fits, ${lang}`, async () => {
  test.skip(shots.length > 0);
  test.setTimeout(30 * 60_000);
  const rig = await connectStudio(port, lang), problems: string[] = [], table: string[] = [], bars: { at: string; text: number; px: number; whole: string[] }[] = [];
  let narrower = "";
  try {
    await calmly(rig, true);
    for (const text of [1, 1.4] as const) for (const usage of ["devices", "both"] as const) for (const [index, [width, height]] of sizes.entries()) {
      await rig.viewport(width, height);
      if (!index) await rig.use({ look: { design: "classic", scheme: "dark", text }, usage, devices: devices(lang, 3), layouts: layouts(lang) }); else await rig.drawn();
      const at = `${width}x${height} ${text} ${usage}`, note = (what: string, list: string[]) => problems.push(...list.map((item) => `${at}, ${what}: ${item}`));
      await choose(rig, null);
      note("no card", await looksOf(rig));
      const { seen, room, px, less, whole, late } = await rig.page.evaluate(statesInPage, names(lang)), [first] = seen, withCard = seen.find(({ boxes }) => Object.keys(boxes).some((key) => key.includes("st-card")))!;
      for (const { what, boxes, edges } of seen) {
        note(what, edges);
        // The tools stand there only with a card: then always at the same place. Everything else never moves at all.
        note(what, movedBetween(boxes === withCard.boxes || !("st-foot st-card" in boxes) ? first.boxes : withCard.boxes, boxes, boxes === withCard.boxes ? /^st-top|st-side/ : /./));
      }
      // A wider window never says less; with less air ("snug") it says the same.
      note("the bar below", less.split(" ").filter((what) => index && what && what !== "snug" && !narrower.includes(what)).map((what) => `leaves out "${what}", the narrower window before did not`));
      narrower = less;
      bars.push({ at, text, px, whole });
      // With a card chosen and the device turned: is everything whole and readable?
      await rig.turn("landscape");
      note("a card is chosen", await looksOf(rig));
      table.push(`${lang} ${at.padEnd(22)} ${room}`, ...late.map((what) => `   ${what}`));
    }
    // Nor does a wider bar cut a card's name that a narrower one shows whole.
    for (const a of bars) for (const b of bars) if (a.text === b.text && a.px < b.px) problems.push(...a.whole.filter((kind) => !b.whole.includes(kind)).map((kind) => `${b.at}: cuts the ${kind} name, the narrower bar at ${a.at} shows it whole`));
  } finally {
    await fs.mkdir(out, { recursive: true });
    await fs.writeFile(path.join(out, `bars-${lang}.txt`), [...table, "", `${problems.length} problems`, ...problems].join("\n"));
    console.log([...table, `${problems.length} problems`, ...problems.slice(0, 60)].join("\n"));
    await calmly(rig, false);
    await rig.close();
  }
  expect(problems.length).toBe(0);
});

for (const lang of languages) test(`pictures, ${lang}`, async () => {
  test.skip(!shots.length);
  test.setTimeout(20 * 60_000);
  const rig = await connectStudio(port, lang);
  let now = "";
  try {
    await fs.mkdir(out, { recursive: true });
    for (const shot of shots) {
      const [size = "", scene = "", side = "", form = "", look = "", text = "", usage = "", count = ""] = shot.split(":"), [width, height] = (size || "1280x720").split("x").map(Number), [design = "classic", scheme = "dark"] = look.split("-").filter(Boolean);
      const setup = { look: { design, scheme, text: Number(text || 1) } as Look, usage: (usage || "devices") as Usage, devices: devices(lang, Number(count || 3)) }, key = JSON.stringify([setup.look, setup.usage, setup.devices.length]);
      await rig.viewport(width, height);
      if (key !== now) { now = key; await rig.use({ ...setup, layouts: layouts(lang) }); } else await rig.drawn();
      await rig.choose(form === "tablet" ? 1 : 0);
      await rig.half(scene === "settings" ? "settings" : "design");
      await rig.turn((side || "portrait") as Side);
      if (scene !== "settings") await choose(rig, scene in names(lang) ? names(lang)[scene as Named] : ["card", "setup", "forced"].includes(scene) ? names(lang).short : null);
      if (scene === "setup") await rig.press(".st-card-buttons > button");
      if (scene === "keys") { await rig.page.locator(".st-side-switch [aria-checked=true]").focus(); await rig.page.keyboard.press("ArrowRight"); await rig.probe("settled"); }
      if (scene === "forced") await rig.cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
      const menu = { side: ".st-side-more", more: ".st-top-end [aria-haspopup=dialog]", card: ".st-card-more", devices: ".st-device-list" }[scene];
      if (menu) await rig.press(menu);
      await rig.leave();
      await rig.page.waitForTimeout(500);
      const name = ["bars", size || "1280x720", scene || "plain", side, form, look, text, usage, count && `${count}-devices`, lang].filter(Boolean).join("-");
      await fs.writeFile(path.join(out, `${name}.png`), Buffer.from(await rig.picture("png"), "base64"));
      console.log(name, (await looksOf(rig)).join("; "));
      if (menu) { await rig.page.keyboard.press("Escape"); await rig.probe("settled"); }
      if (scene === "setup") await rig.press(".st-card-buttons > button");
      if (scene === "forced") await rig.cdp.send("Emulation.setEmulatedMedia", { features: [] });
    }
  } finally { await rig.close(); }
});
