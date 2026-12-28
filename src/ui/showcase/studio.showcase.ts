// The "Phone & Tablet" window checked in the REAL EmberDeck host (scripts/showcase/Test-Studio.ps1): how it looks in every
// window size, design, brightness, text size and language, whether anything moves that should stay where it is, every step a
// person can do with mouse, finger and keyboard, everything a device could be set to before there was this window, every widget
// in three sizes, and how smoothly it runs. Findings never stop the run: they go to run.jsonl beside the pictures,
// scripts/showcase/studio-report.mjs makes the summary of all shares.
import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { connectStudio, demoPhone, demoTablet, eightDevices, lookName, ownLayout, pagesOf, phonePages, tabletPages, type DemoDevice, type Language, type Look, type StudioRig } from "./studioRig";
import type { Issue } from "./studioProbe";
import { keptParts, walkKept } from "./studioKept";
import { bottomRight, stepsOf, walkBriefly, walkByHand, walkByKeys, walkWithoutDevice, walkWithPc, type Input, type Steps, type Walk } from "./studioSteps";
import { cardIssues } from "./cardChecks";
import { placeOf } from "../src/devices/layout/follow";
import { addWidget } from "../src/devices/layout/model";
import { presetOf, type PresetId } from "../src/devices/layout/sizes";
import { otherSide, usualSide, type Form, type Side } from "../src/devices/layout/types";
import { widgetCatalog } from "../src/profile";
import { neverOnDevices } from "../src/remote/remoteSupport";
import type { Profile, WidgetKind } from "../src/types";

const env = process.env, lang: Language = env.EMBERDECK_SHOWCASE_LANG === "en" ? "en" : "de", port = env.EMBERDECK_SHOWCASE_PORT ?? "9870";
const out = path.resolve(env.EMBERDECK_QA_OUT ?? `../../artifacts/qa/studio-${lang}/share-1`);
/** Fewer sizes and designs; "brief": the usual window only and a short way, for a look in between. */
const quick = !!env.EMBERDECK_STUDIO_QUICK, brief = env.EMBERDECK_STUDIO_QUICK === "brief";
const only = (env.EMBERDECK_STUDIO_ONLY ?? "").split(",").filter(Boolean), [share, shares] = (env.EMBERDECK_STUDIO_SHARD ?? "1/1").split("/").map(Number);
const wanted = (part: string) => !only.length || only.includes(part), match = env.EMBERDECK_STUDIO_MATCH ? new RegExp(env.EMBERDECK_STUDIO_MATCH, "i") : null;
/** This share's part of a list; neighbours stay together. `name`: what -Match finds it by. `weight`: about how long one takes,
 * so that every share takes as long. */
function mine<T>(list: readonly T[], name: (one: T) => string, weight: (one: T) => number = () => 1): T[] {
  const all = list.filter((one) => !match || match.test(name(one))), whole = all.reduce((sum, one) => sum + weight(one), 0);
  let before = 0;
  return all.filter((one) => {
    const middle = (before + weight(one) / 2) / whole * shares;
    before += weight(one);
    return middle >= share - 1 && middle < share;
  });
}

const allSizes = [[800, 480], [1024, 768], [1280, 681], [1280, 720], [1540, 720], [1440, 900], [1920, 1040]] as const, sizes = allSizes.filter((_, i) => !quick || [0, 3, 6].includes(i));
const looks: Look[] = quick ? [{ design: "classic", scheme: "dark", text: 1 }, { design: "glass", scheme: "light", text: 1.4 }]
  : (["classic", "glass"] as const).flatMap((design) => (["dark", "light"] as const).flatMap((scheme) => ([1, 1.4] as const).map((text) => ({ design, scheme, text }))));
const sides: readonly Side[] = ["portrait", "landscape"];
type Size = (typeof allSizes)[number];

/* ---------- what is written down ---------- */
interface Case { part: string; scene: string; look: string; size: string; form: string; side: string }
let rig: StudioRig;
const write = (entry: object) => fs.appendFile(path.join(out, "run.jsonl"), `${JSON.stringify(entry)}\n`);
async function record(at: Case, issues: readonly Issue[], picture: string) {
  await write({ type: "case", ...at, picture });
  for (const issue of issues) await write({ type: "finding", ...at, picture, ...issue });
}
const fileOf = (at: Case) => `${[at.part, at.look, at.size, at.form, at.side, at.scene].filter(Boolean).join("-").replace(/[^\w.-]+/g, "_")}.webp`;
const savePicture = (file: string, data: string) => fs.writeFile(path.join(out, file), Buffer.from(data, "base64"));
const errorsNow = (): Issue[] => rig.takeErrors().map((detail) => ({ problem: "error in the console", where: "window", detail }));

/** Looks at the window as it stands: a picture and everything measured in it. `only`: what counts here. */
async function inspect(at: Case, only: (issue: Issue) => boolean = () => true) {
  const calm = await rig.probe("settled"), issues = await rig.probe("issues"), picture = await rig.picture();
  if (!calm) issues.push({ problem: "does not come to rest", where: "window", detail: "still moving after 3 s" });
  issues.push(...await rig.probe("contrast", picture), ...errorsNow());
  await savePicture(fileOf(at), picture);
  await record(at, issues.filter(only), fileOf(at));
}

test.beforeAll(async () => {
  await fs.mkdir(out, { recursive: true });
  rig = await connectStudio(port, lang);
  await rig.viewport(1280, 720);
});
test.afterAll(async () => { await rig?.close(); });

/* ---------- the invented devices ---------- */
const layouts = () => [ownLayout("phone", phonePages(lang)), ownLayout("tablet", tabletPages(lang))];
const ownDevices = (): DemoDevice[] => [demoPhone({ layoutId: "studio-layout-phone" }), demoTablet({ layoutId: "studio-layout-tablet" })];
/** The phone's first page as the update left it: its turned side was arranged anew, and one may take that back. */
const widenedLayouts = () => layouts().map((layout, i) => (i ? layout : { ...layout, widened: Object.fromEntries(layout.pages![0].widgets.map(({ id, x, y, w, h }) => [id, { from: { x, y, w, h }, to: { x, y, w, h } }])) }));
const manyDevices = () => eightDevices(lang).map((d, i) => (i === 0 || i === 2 ? { ...d, layoutId: "studio-layout-phone" } : i === 1 ? { ...d, layoutId: "studio-layout-tablet" } : d));

/** A card is chosen: with a click on the stage, or while the stage takes none yet, by adding one from the left column. */
async function withCard(kind: string | undefined, look: () => Promise<void>) {
  if (await rig.chooseCard(kind)) { await look(); return; }
  await rig.press(shelfTile);
  await rig.page.locator(".st-card").waitFor({ timeout: 3000 });
  await rig.drawn();
  await look();
  await rig.press(undoButton);
  await rig.drawn();
}
const shelfTile = ":is(.shelf-tile, .st-plain button)", undoButton = ".st-top-end .st-icon >> nth=0", redoButton = ".st-top-end .st-icon >> nth=1";

/* ---------- 0. the check itself ---------- */
/** Built into the window one after the other: every kind of finding has to notice its own. */
const defects: readonly (readonly [problem: string, html: string, css?: string])[] = [
  ["small touch target", `<button style="width:30px;height:30px;padding:0">qa</button>`],
  ["text cut", `<p style="width:60px;overflow:hidden;white-space:nowrap">qa much too long for this</p>`],
  ["text cut", `<p style="height:10px;overflow:hidden">qa only the upper half of it</p>`],
  ["text cut", `<input style="width:90px;height:44px" aria-label="qa" placeholder="qa what one could look for here">`],
  ["shortened without its whole text", `<p style="width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">qa much too long for this</p>`],
  ["shortened although there is room", `<p title="qa much too long for this" style="width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">qa much too long for this</p>`],
  ["shortened to almost nothing", `<p title="qa much too long for this" style="width:20px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">qa much too long for this</p>`],
  ["word broken", `<p style="width:50px;overflow-wrap:anywhere">qaqaqaqaqaqaqaqaqaqa</p>`],
  ["small text", `<p style="font-size:10px">qa small</p>`],
  ["raw text", `<p>qa {name}</p>`],
  ["texts overlap", `<p style="position:absolute;left:0;top:0">qa one text</p><p style="position:absolute;left:20px;top:4px">qa another</p>`],
  ["text covered", `<p style="position:absolute;left:0;top:0">qa one text</p><div style="position:absolute;inset:0;background:#000"></div>`],
  ["control covered", `<button style="width:80px;height:50px">qa</button><div style="position:absolute;inset:0;background:#000"></div>`],
  ["controls overlap", `<button style="position:absolute;left:0;top:0;width:80px;height:50px">qa</button><button style="position:absolute;left:60px;top:0;width:80px;height:50px">qb</button>`],
  ["control cut", `<div style="width:60px;height:60px;overflow:hidden"><button style="width:90px;height:50px">qa</button></div>`],
  ["control without a name", `<button style="width:50px;height:50px"></button>`],
  ["text leaves its button", `<button style="width:50px;height:44px;padding:0;white-space:nowrap">qa much too long for this</button>`],
  ["peers of unequal width", `<div role="radiogroup" aria-label="qa"><button role="radio" style="width:60px;height:44px">qa</button><button role="radio" style="width:90px;height:44px">qb</button></div>`],
  ["peers of unequal height", `<div role="radiogroup" aria-label="qa" style="display:flex;align-items:start"><button role="radio" style="width:60px;height:44px">qa</button><button role="radio" style="width:60px;height:60px">qb</button></div>`],
  ["other language", lang === "de" ? "<p>Open settings</p>" : "<p>Einstellungen öffnen</p>"],
  ["other language", `<button style="width:80px;height:50px" aria-label="${lang === "de" ? "Remove this device now" : "Dieses Gerät jetzt entfernen"}">qa</button>`],
  ["old name", lang === "de" ? "<p>qa Geräte &amp; Layouts</p>" : "<p>qa Devices &amp; layouts</p>"],
  ["holds more than it shows", `<div style="width:100px;height:40px;overflow:hidden"><div style="height:80px">qa</div></div>`],
  ["no sign that it goes on", `<div style="width:100px;height:40px;overflow-y:auto;scrollbar-width:none"><div style="height:80px">qa</div></div>`],
  ["low contrast", `<p style="color:#46566a">qa a pale text</p>`],
  ["picture taken too early", `<div class="still-paper"><p data-fit-pending>qa</p></div>`],
  ["window scrolls", `<p style="position:absolute;left:3000px">qa</p>`],
  ["places overlap", "", ".st-foot { margin-top: -40px; }"],
  ["device leaves the stage", "", ".st-stage .preview-device { translate: 0 70px; }"],
  ["device smaller than its place", "", ".st-stage .preview-device { scale: .6; }"],
];
const plainLook: Look = { design: "classic", scheme: "dark", text: 1 };
test("the check itself", async () => {
  test.skip(!wanted("self") || share !== 1);
  const { page } = rig, look = async () => { const issues = await rig.probe("issues"); return [...issues, ...await rig.probe("contrast", await rig.picture())]; };
  await rig.use({ look: plainLook, usage: "devices", devices: ownDevices(), layouts: layouts() });
  const before = new Set((await look()).map((issue) => JSON.stringify(issue))), blind: string[] = [];
  for (const [problem, html, css = ""] of [...defects, ["", `<button style="width:200px;height:50px;background:#345;color:#fff">qa qa qa</button>`] as const]) {
    await page.evaluate(({ html, css }) => {
      const box = document.createElement("div");
      box.id = "studio-check-defect";
      box.setAttribute("style", "position:absolute;z-index:99;left:424px;top:120px;width:212px;height:200px;background:#203040;color:#fff;font:15px 'Segoe UI'");
      box.innerHTML = html;
      const sheet = document.createElement("style");
      sheet.textContent = css;
      box.append(sheet);
      if (!html) box.style.display = "none";
      document.querySelector(".phone-studio")!.append(box);
    }, { html, css });
    const fresh = (await look()).filter((issue) => !before.has(JSON.stringify(issue)));
    if (problem ? !fresh.some((issue) => issue.problem === problem) : fresh.length) blind.push(problem ? `${problem}: not noticed, only ${fresh.map((f) => f.problem).join(", ") || "nothing"} (${html || css})` : `finds what is not there: ${JSON.stringify(fresh)}`);
    await page.evaluate(() => { document.getElementById("studio-check-defect")!.remove(); });
  }
  // What moves: for good, and only for a moment.
  for (const [problem, back] of [["moved", false], ["moved and came back", true]] as const) {
    await rig.probe("watch");
    await page.evaluate((back) => new Promise<void>((done) => {
      const el = document.querySelector<HTMLElement>(".st-halves")!;
      el.style.translate = "2px 0";
      // (Some frames, however slowly they come.)
      let frames = 0;
      const next = () => { if (++frames < 6) { requestAnimationFrame(next); return; } if (back) el.style.translate = ""; done(); };
      requestAnimationFrame(next);
    }), back);
    if (!(await rig.probe("moved")).some((issue) => issue.problem === problem)) blind.push(`${problem}: not noticed`);
    await page.evaluate(() => { document.querySelector<HTMLElement>(".st-halves")!.style.translate = ""; });
  }
  await rig.probe("watch");
  await page.waitForTimeout(200);
  blind.push(...(await rig.probe("moved")).map((issue) => `moves without anything done: ${issue.detail}`));
  await page.evaluate(() => { console.error("qa: an error"); });
  await expect.poll(() => rig.takeErrors().length).toBeGreaterThan(0);
  expect(blind).toEqual([]);
  await write({ type: "case", part: "self", scene: `${defects.length + 4} built-in defects noticed`, look: "", size: "1280x720", form: "", side: "", picture: "" });
});

/* ---------- 1. how it looks ---------- */
type Group = "own" | "one" | "none" | "eight" | "beside";
const groups: readonly Group[] = ["own", "one", "none", "eight", "beside"];
interface Job { look: Look; group: Group; size: Size }
/** Every board of the shelf is rolled through in one brightness of each design. */
const withShelf = (look: Look) => look.scheme === (look.design === "classic" ? "dark" : "light");
const popover = ".studio-popover";

async function lookAt({ look, group, size: [width, height] }: Job) {
  const { page } = rig, size = `${width}x${height}`;
  const as = (form: string, side: string, scene: string): Case => ({ part: "look", scene, look: lookName(look), size, form, side });
  const settings = async (form: string, side: Side, only?: readonly string[]) => {
    await rig.half("settings");
    const heads = page.locator(".device-settings-group h3 > button"), count = await heads.count();
    if (!count) await inspect(as(form, side, "settings"));
    for (let i = 0; i < count; i++) {
      const name = await page.locator(".device-settings-group").nth(i).getAttribute("data-tour") ?? `${i}`;
      if (only && !only.includes(name)) continue;
      if ((await heads.nth(i).getAttribute("aria-expanded")) !== "true") await heads.nth(i).evaluate((el: HTMLElement) => { el.click(); });
      const more = page.locator(".device-settings-group[data-open] .device-settings-more[aria-expanded=false]");
      for (let n = await more.count(); n > 0; n--) await more.first().evaluate((el: HTMLElement) => { el.click(); });
      for (let screen = 0; screen < 12; screen++) {
        const goesOn = await rig.probe("roll", screen);
        await inspect(as(form, side, `settings-${name}${screen ? `-${screen + 1}` : ""}`));
        if (!goesOn || quick) break;
      }
    }
    await rig.half("design");
  };
  /** A small menu of the window: opened by its button, looked at, closed again. */
  const menu = async (form: string, side: Side, scene: string, opener: string) => {
    if (!await page.locator(opener).count()) return;
    await rig.press(opener);
    await page.locator(popover).waitFor({ timeout: 2500 });
    await inspect(as(form, side, scene));
    await page.keyboard.press("Escape");
    await page.locator(popover).waitFor({ state: "detached", timeout: 2500 });
  };
  /** Every board of the shelf in all three sizes, rolled through, and what the search finds or not. */
  const shelf = async (form: string, side: Side) => {
    const boards = page.locator(".shelf-boards [role=radio]"), field = page.locator(".shelf-search input");
    for (const [n, name] of (["small", "medium", "large"] as const).entries()) {
      await rig.press(".shelf-head [role=radio]", n);
      for (let i = 0; i < await boards.count(); i++) {
        await rig.press(".shelf-boards [role=radio]", i);
        for (let screen = 0; screen < 8; screen++) {
          const goesOn = await rig.probe("roll", screen);
          await inspect(as(form, side, `shelf-${name}-${i + 1}${screen ? `-${screen + 1}` : ""}`));
          if (!goesOn) break;
        }
      }
    }
    await rig.press(".shelf-head [role=radio]", 1);
    await rig.press(".shelf-boards [role=radio]", 0);
    await field.fill(lang === "de" ? "uhr" : "clock");
    await inspect(as(form, side, "shelf-found"));
    await field.fill("qqqq");
    await inspect(as(form, side, "shelf-nothing-found"));
    await field.fill("");
  };

  if (group === "own") {
    for (const [index, form] of (["phone", "tablet"] as const).entries()) {
      const main = usualSide(form);
      await rig.choose(index);
      for (const side of quick ? [main] : sides) {
        await rig.turn(side);
        await inspect(as(form, side, "plain"));
        await withCard(side === "portrait" ? "notifications" : "clock", async () => {
          await inspect(as(form, side, "card"));
          if (side === main && !quick) await menu(form, side, "menu-card", ".st-card-more");
          await rig.press(".st-card-buttons button", 0);
          if (await page.locator(".card-settings").waitFor({ timeout: 700 }).then(() => true, () => false)) {
            await inspect(as(form, side, "card-settings"));
            await rig.press(".st-card-buttons button", 0);
          }
        });
      }
      await rig.turn(main);
      if (!quick) {
        await menu(form, main, "menu-sides", ".st-side-more");
        await menu(form, main, "menu-page", ".st-pages [aria-current=page]");
        await menu(form, main, "menu-window", ".st-top-end [aria-haspopup=dialog]");
      }
      if (form === "phone" && !quick) {
        await rig.press(".st-pages .st-page", 4);
        await inspect(as(form, main, "full-page"));
        await rig.press(".st-pages .st-page", 0);
        // A message with its way back, beside everything it must not cover. (In a narrow bar the menu has the button.)
        await rig.chooseCard("clock");
        if (!await page.locator(".st-card-buttons .st-danger").count()) await rig.press(".st-card-more");
        await rig.press(":is(.st-card-buttons, .st-menu-card) .st-danger");
        await page.locator(".toast-stack .toast-action").waitFor({ timeout: 2500 });
        await inspect(as(form, main, "message"));
        await rig.press(undoButton);
        await rig.drawn();
        if (withShelf(look)) await shelf(form, main);
      }
      await settings(form, main, quick ? ["device-controls"] : form === "phone" ? undefined : ["device-controls"]);
    }
    await rig.choose(0);
  } else if (group === "one") {
    // A single device: its name has the bar's room to itself, and there is none to take pages from.
    for (const side of ["landscape", "portrait"] as const) { await rig.turn(side); await inspect(as("phone", side, "one-device")); }
    await withCard("clock", () => inspect(as("phone", "portrait", "one-device-card")));
    await settings("phone", "portrait", ["device-layout"]);
  } else if (group === "none") {
    for (const [index, form] of (["phone", "tablet"] as const).entries()) {
      await rig.choose(index);
      for (const side of sides) { await rig.turn(side); await inspect(as(form, side, "nothing-paired")); }
    }
    await rig.half("settings");
    await inspect(as("tablet", "landscape", "nothing-paired-settings"));
    await rig.half("design");
    await rig.choose(0);
  } else if (group === "eight") {
    await rig.choose(0);
    await rig.turn("portrait");
    // (Shared by two devices, and arranged anew by the update: both notes at once.)
    await inspect(as("phone", "portrait", "eight-shared"));
    await menu("phone", "portrait", "eight-list", "button.st-device-list");
    for (const [scene, patch, back] of [["eight-new-address", { addressChangedAt: new Date().toISOString() }, { addressChangedAt: null }], ["eight-paused", { enabled: false }, { enabled: true }]] as const) {
      await rig.remote(patch);
      await page.locator(".st-notes .st-sign").first().waitFor({ timeout: 3000 });
      await inspect(as("phone", "portrait", scene));
      await rig.remote(back);
      await page.locator(".st-notes .st-sign").waitFor({ state: "detached", timeout: 3000 });
    }
    await rig.choose(7);
    await inspect(as("phone", "portrait", "eight-last"));
    await rig.choose(3);
    await rig.turn("landscape");
    await inspect(as("tablet", "landscape", "eight-not-connected"));
    await rig.remote({ grantsRaised: 2 });
    await settings("tablet", "landscape", ["device-manage"]);
    await rig.remote({ grantsRaised: null });
  } else {
    for (const [index, form] of (["phone", "tablet"] as const).entries()) {
      await rig.choose(index);
      await rig.turn(usualSide(form));
      await inspect(as(form, usualSide(form), "beside-pc"));
    }
    await settings("tablet", "landscape", ["device-layout"]);
    await rig.choose(0);
    // What has to be set up first, and the menu of a template of the person's own.
    await rig.press(".shelf-boards [role=radio]", 1);
    await inspect(as("phone", "portrait", "beside-to-set-up"));
    await withCard("weather", async () => {
      await rig.press(".st-card-buttons button", 0);
      await page.locator(".card-settings .integration-line").waitFor({ timeout: 2500 });
      await inspect(as("phone", "portrait", "beside-to-set-up-settings"));
      await rig.press(".card-settings-back");
    });
    await rig.press(".shelf-boards [role=radio] >> nth=-1");
    await page.locator(".shelf-more").first().scrollIntoViewIfNeeded({ timeout: 2500 });
    await inspect(as("phone", "portrait", "beside-template"));
    await menu("phone", "portrait", "beside-template-menu", ".shelf-more");
  }
}

/** What the settings call "text size" counts in this window too: the same texts with the largest one. */
async function textGrows({ look, size }: Job) {
  const before = new Map(await rig.probe("textSizes"));
  await rig.use({ look: { ...look, text: 1.4 }, usage: "devices", devices: ownDevices(), layouts: layouts() });
  const after = new Map(await rig.probe("textSizes")), there = [...before].filter(([key]) => after.has(key)), fixed = new Map<string, string[]>();
  for (const [key, was] of there) if (after.get(key)! < was * 1.1) { const [place, text] = key.split(/\|(.*)/s); fixed.set(place, [...(fixed.get(place) ?? []), `"${text.slice(0, 30)}" ${was} to ${after.get(key)} px`]); }
  await record({ part: "look", scene: `text size, ${there.length} texts`, look: lookName(look), size: size.join("x"), form: "phone", side: "portrait" },
    [...fixed].map(([where, texts]) => ({ problem: "text size of the settings does nothing here", where, detail: `${texts.length} texts: ${texts.slice(0, 5).join(", ")}` })), "");
}
/** No place for the weather yet, and a template from the widget builder. */
const toSetUp = (p: Profile) => {
  p.settings.weather!.enabled = false;
  p.settings.widgetTemplates = [{ id: "look-template", name: lang === "de" ? "Demo-Vorlage" : "Demo template", custom: { layout: "row", blocks: [{ id: "look-ring", type: "ring", label: "CPU", source: { kind: "sensor", id: "windows/cpu/load" }, unit: "%", min: 0, max: 100 }] } }];
};
test("look", async () => {
  test.skip(!wanted("look"));
  test.setTimeout(240 * 60_000);
  const jobs: Job[] = mine(quick ? [{ look: looks[0], group: "own", size: [1280, 720] }, ...(brief ? [] : [{ look: looks[1], group: "own", size: [800, 480] } as const])]
    : looks.flatMap((look) => groups.flatMap((group) => sizes.map((size): Job => ({ look, group, size })))), ({ look, group, size }) => `look ${lookName(look)} ${group} ${size.join("x")}`, ({ look, group }) => (group === "own" ? (withShelf(look) ? 5 : 3) : 1));
  // Nothing glides here: every picture shows the end of a change.
  await rig.cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  let now = "";
  for (const job of jobs) {
    const key = `${lookName(job.look)} ${job.group}`;
    await rig.viewport(job.size[0], job.size[1]);
    if (key !== now) {
      now = key;
      await rig.use({ look: job.look, usage: job.group === "beside" ? "both" : "devices", layouts: job.group === "beside" ? [] : job.group === "eight" ? widenedLayouts() : job.group === "one" ? layouts().slice(0, 1) : layouts(),
        tweak: job.group === "beside" ? toSetUp : undefined, devices: job.group === "none" ? [] : job.group === "eight" ? manyDevices() : job.group === "own" ? ownDevices() : job.group === "one" ? ownDevices().slice(0, 1) : [demoPhone(), demoTablet()] });
    } else await rig.drawn();
    const start = Date.now();
    await lookAt(job).catch(async (error: Error) => {
      const file = `look-${key.replace(" ", "-")}-${job.size.join("x")}-stopped.webp`;
      await savePicture(file, await rig.picture());
      await record({ part: "look", scene: `${job.group}, stopped`, look: lookName(job.look), size: job.size.join("x"), form: "", side: "" }, [{ problem: "the check could not go on", where: "window", detail: error.message.split("\n")[0].slice(0, 300) }], file);
      now = "";
    });
    if (job.group === "own" && job.look.text === 1 && withShelf(job.look) && !brief && (job.size[0] === 1280 && job.size[1] === 720 || job.size[0] === 1920)) { await textGrows(job); now = ""; }
    console.log(`look ${key} ${job.size.join("x")}: ${((Date.now() - start) / 1000).toFixed(1)} s`);
  }
  await rig.cdp.send("Emulation.setEmulatedMedia", { features: [] });
  await write({ type: "end", part: "look" });
});

/* ---------- 2. nothing moves ---------- */
interface Kept { look: Look; size: Size }
const forms = ["phone", "tablet"] as const, sideButton = ".st-side-switch [role=radio]", pageButton = ".st-pages .st-page", halfButton = ".st-halves [role=radio]";
/** Says how things stand, wherever one is. */
const status = ".st-saved, .toast-stack";
/** The tools of the chosen card, or the sentence there without one: their room is as high as they are. */
const tools = `${status}, .st-tools, .st-tools *`;
const savedNow = async () => { await rig.page.waitForTimeout(120); await rig.page.locator(".st-saved[data-state=saved]").waitFor({ timeout: 5000 }); };
/** Does something and looks at every frame until it stands still again: every control stays where it was. `ignore`: what may
 * change with it; `device`: the drawn device stays as well. */
async function stays({ look, size }: Kept, form: string, side: string, scene: string, ignore: string, act: () => Promise<unknown>, { writes = false, device = false } = {}) {
  const at: Case = { part: "calm", scene, look: lookName(look), size: size.join("x"), form, side };
  await rig.probe("settled");
  await rig.probe("watch", ignore, undefined, device);
  await act();
  if (writes) await savedNow(); else await rig.page.waitForTimeout(150);
  await rig.probe("settled");
  const issues = [...await rig.probe("moved"), ...errorsNow()], file = issues.length ? fileOf(at) : "";
  if (file) await savePicture(file, await rig.picture());
  await record(at, issues, file);
}

/** "Design" and "Settings" show something else at the left and in the tools; the device, its sides and its pages are the same
 * in both and stay to the pixel. (Without anything to arrange, who arranges it and "New page" are not there.) */
async function halvesAt(kept: Kept) {
  const other = `${tools}, .st-left *, .st-side-more, .st-page-add, .st-page-add *`;
  for (const [index, form] of forms.entries()) {
    await rig.choose(index);
    for (const side of quick ? [form === "phone" ? "portrait" : "landscape"] as const : sides) {
      await rig.turn(side);
      await stays(kept, form, side, "settings shown", other, () => rig.tapOn(halfButton, 1), { device: true });
      await stays(kept, form, side, "turned in the settings", status, () => rig.tapOn(sideButton, side === "portrait" ? 1 : 0));
      await stays(kept, form, side, "turned back in the settings", status, () => rig.tapOn(sideButton, side === "portrait" ? 0 : 1));
      await stays(kept, form, side, "design shown", other, () => rig.tapOn(halfButton, 0), { device: true });
    }
  }
}

/** What a board of the shelf brings stays where it came up: a picture that is ready a moment later pushes nothing aside.
 * (Another size glides to its places first.) */
async function shelfAt({ look, size }: Kept) {
  const { page } = rig, board = ".shelf-boards [role=radio]", count = await page.locator(board).count();
  for (const [index, form] of forms.entries()) {
    await rig.choose(index);
    const rests = async (scene: string, act: () => Promise<unknown>, glides = false) => {
      const at: Case = { part: "calm", scene, look: lookName(look), size: size.join("x"), form, side: "" };
      await act();
      await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
      if (glides) await rig.probe("settled");
      await rig.probe("watch", status, undefined, true);
      await page.waitForTimeout(2000);
      const issues = [...await rig.probe("moved"), ...errorsNow()], file = issues.length ? fileOf(at) : "";
      if (file) await savePicture(file, await rig.picture());
      await record(at, issues, file);
    };
    for (let i = 0; i < count; i++) await rests(`board ${i + 1} of the shelf opened`, () => rig.press(board, i));
    for (const i of [0, 2]) await rests(`${i ? "large" : "small"} ones on the shelf`, () => rig.press(".shelf-head [role=radio]", i), true);
  }
}

/** A card held down and not moved: the frame around it may give way a little, but it stays on its card. The one farthest from
 * the corner shows it best. */
async function heldAt({ look, size }: Kept, form: string) {
  const at: Case = { part: "calm", scene: "a card held down", look: lookName(look), size: size.join("x"), form, side: "portrait" }, issues: Issue[] = [];
  const cards = (await rig.probe("board"))?.cards ?? [], card = cards.reduce((far, one) => (one.x + one.w + one.y + one.h > far.x + far.w + far.y + far.h ? one : far), cards[0]);
  if (!card) return;
  const mouse = (type: string, more = {}) => rig.cdp.send("Input.dispatchMouseEvent", { type, x: card.x + card.w / 2, y: card.y + card.h / 2, ...more } as never), press = { button: "left", clickCount: 1 };
  await mouse("mouseMoved");
  await mouse("mousePressed", press);
  await rig.page.waitForTimeout(300);
  const frame = await rig.page.locator(`.st-over [data-card="${card.id}"]`).boundingBox(), picture = await rig.picture();
  await mouse("mouseReleased", press);
  await rig.leave();
  await rig.probe("settled");
  const off = frame ? [frame.x + frame.width / 2 - card.x - card.w / 2, frame.y + frame.height / 2 - card.y - card.h / 2] : [];
  if (!frame) issues.push({ problem: "control gone", where: "stage", detail: `the frame of ${card.kind}` });
  else if (off.some((px) => Math.abs(px) > 1)) issues.push({ problem: "moved and came back", where: "stage", detail: `the frame of ${card.kind} slides off its card by ${off.map((px) => px.toFixed(1)).join(", ")} px while it is held down` });
  issues.push(...errorsNow());
  if (issues.length) await savePicture(fileOf(at), picture);
  await record(at, issues, issues.length ? fileOf(at) : "");
}

async function calmAt(kept: Kept) {
  const { page } = rig, away = () => page.keyboard.press("Escape");
  for (const [index, form] of (brief ? forms.slice(0, 1) : forms).entries()) {
    await rig.choose(index);
    await rig.turn("portrait");
    await rig.press(pageButton, 0);
    const at = (side: Side, scene: string, ignore: string, act: () => Promise<unknown>, more?: { writes?: boolean; device?: boolean }) => stays(kept, form, side, scene, ignore, act, more);
    await at("landscape", "turned", status, () => rig.tapOn(sideButton, 1));
    await at("portrait", "turned back", status, () => rig.tapOn(sideButton, 0));
    let chosen = false;
    await at("portrait", "card chosen", tools, async () => { chosen = await rig.chooseCard("clock"); }, { device: true });
    if (chosen) {
      await at("portrait", "another card chosen", status, () => rig.chooseCard("weather"), { device: true });
      await at("landscape", "turned with a card", status, () => rig.tapOn(sideButton, 1));
      await at("portrait", "turned back with a card", status, () => rig.tapOn(sideButton, 0));
      await at("portrait", "card settings opened", `${status}, .st-left *`, () => rig.tapOn(".st-card-buttons button", 0), { device: true });
      await at("portrait", "card settings closed", `${status}, .st-left *`, () => rig.tapOn(".st-card-buttons button", 0), { device: true });
      await at("portrait", "a card's menu", status, () => rig.tapOn(".st-card-more"), { device: true });
      await away();
      await heldAt(kept, form);
    }
    await at("portrait", "the page's menu", status, () => rig.tapOn(pageButton, 0), { device: true });
    await away();
    await at("portrait", "more actions", status, () => rig.tapOn(".st-top-end [aria-haspopup=dialog]"), { device: true });
    await away();
    await at("portrait", "page 2 shown", tools, () => rig.tapOn(pageButton, 1), { device: true });
    await at("landscape", "page 2 turned", tools, () => rig.tapOn(sideButton, 1));
    await at("landscape", "page 1 shown", tools, () => rig.tapOn(pageButton, 0), { device: true });
    await rig.tapOn(pageButton, 1);
    // A small one that surely has its place on that page (else it would make a new one).
    await rig.press(`.shelf-boards [role=radio] >> nth=-2`);
    await rig.press(".shelf-head [role=radio]", 0);
    await at("landscape", "widget added", tools, () => rig.tapOn('.shelf-tile[data-kind="micmute"]'), { writes: true, device: true });
    await at("landscape", "undone", tools, () => rig.tapOn(undoButton), { writes: true, device: true });
    await at("landscape", "redone", tools, () => rig.tapOn(redoButton), { writes: true, device: true });
    await at("landscape", "undone with the keyboard", tools, () => page.keyboard.press("Control+z"), { writes: true, device: true });
    await at("landscape", "who arranges it", tools, () => rig.tapOn(".st-side-more"), { device: true });
    await at("landscape", "arranged by hand or by itself", tools, () => rig.tapOn(".st-itself"), { writes: true, device: true });
    await away();
    await at("landscape", "that undone", tools, () => rig.tapOn(undoButton), { writes: true, device: true });
  }
  if (brief) return;
  // Another device has other pages; everything that belongs to the window stays.
  await rig.turn("portrait");
  await stays(kept, "tablet to phone", "portrait", "another device", `${tools}, .st-left *, .st-pages *`, () => rig.choose(0));
}

const calmName = (run: unknown) => (run === halvesAt ? "halves" : run === shelfAt ? "shelf" : "moves");
test("calm", async () => {
  test.skip(!wanted("calm"));
  test.setTimeout(60 * 60_000);
  // Brightness changes no place: both designs and text sizes, dark. The two halves in every window, in a quick round too.
  const some = quick ? looks : looks.filter((look) => look.scheme === "dark"), [usual, wide] = [allSizes[3], allSizes[4]];
  const jobs = brief ? [{ look: plainLook, size: wide, run: halvesAt }, { look: plainLook, size: usual, run: calmAt }]
    : mine([...allSizes.map((size) => ({ look: plainLook, size, run: halvesAt })), ...allSizes.filter((size) => !quick || size === usual).map((size) => ({ look: plainLook, size, run: shelfAt })),
      ...some.flatMap((look) => sizes.map((size) => ({ look, size, run: calmAt })))], ({ look, size, run }) => `calm ${lookName(look)} ${calmName(run)} ${size.join("x")}`, ({ run }) => (run === halvesAt ? quick ? 1 : 2 : 6));
  let now = "";
  for (const { run, ...job } of jobs) {
    await rig.viewport(job.size[0], job.size[1]);
    if (now !== lookName(job.look)) { now = lookName(job.look); await rig.use({ look: job.look, usage: "devices", devices: ownDevices(), layouts: layouts() }); } else await rig.drawn();
    const start = Date.now();
    await run(job).catch(async (error: Error) => {
      const file = `calm-${now}-${job.size.join("x")}-stopped.webp`;
      await savePicture(file, await rig.picture());
      await record({ part: "calm", scene: "stopped", look: now, size: job.size.join("x"), form: "", side: "" }, [{ problem: "the check could not go on", where: "window", detail: error.message.split("\n")[0].slice(0, 300) }], file);
      now = "";
    });
    console.log(`calm ${lookName(job.look)} ${calmName(run)} ${job.size.join("x")}: ${((Date.now() - start) / 1000).toFixed(1)} s`);
    // The boards were open once: their pictures are there from now on.
    if (run === shelfAt) now = "";
  }
});

/* ---------- 3. the whole way ---------- */
/** One page whose other side follows, one arranged by hand on both, one that is empty. */
const wayPages = (form: Form) => pagesOf(form, lang, [
  ["Start", [["clock", "medium"], ["weather", "medium"]], form === "phone" ? "landscape" : "portrait"],
  [lang === "de" ? "Zuhause" : "Home", [["homecontrols", "medium"], ["timer", "medium"]], "hand"],
  [lang === "de" ? "Leer" : "Empty", [], "both"],
]);
/** "pc": a device that shows the PC's pages; "none": no device yet. */
interface Way { by: Input | "pc" | "none"; form: Form; size: readonly [number, number] }
const ways: Way[] = brief ? [{ by: "mouse", form: "phone", size: [1280, 720] }] : quick
  ? [{ by: "mouse", form: "phone", size: [1280, 720] }, { by: "finger", form: "tablet", size: [800, 480] }, { by: "keyboard", form: "phone", size: [1280, 720] }, { by: "pc", form: "phone", size: [1280, 720] }, { by: "none", form: "tablet", size: [1280, 720] }]
  : ([[800, 480], [1280, 720], [1920, 1040]] as const).flatMap((size) => (["mouse", "finger", "keyboard", "pc", "none"] as const).flatMap((by) => (["phone", "tablet"] as const).map((form): Way => ({ by, form, size }))));

test("way", async () => {
  test.skip(!wanted("way"));
  test.setTimeout(90 * 60_000);
  // (On the smallest window a message lies over more of the stage: a finger waits for it to go.)
  for (const { by, form, size } of mine(ways, ({ by, form, size }) => `way ${by} ${form} ${size.join("x")}`, (way) => (way.by === "finger" ? way.size[0] === 800 ? 9 : 5 : way.by === "mouse" ? 3 : 1))) {
    const start = Date.now(), at = (scene: string, side: string): Case => ({ part: "way", scene: `${by}: ${scene}`, look: lookName(plainLook), size: size.join("x"), form, side });
    const walk: Walk = { rig, input: by === "pc" || by === "none" ? "mouse" : by, form, layoutId: `studio-layout-${form}`, note: async (scene, side, issues) => {
      const file = issues.length ? fileOf(at(scene, side)) : "";
      if (file) await savePicture(file, await rig.picture());
      await record(at(scene, side), issues, file);
    } };
    try {
      await rig.viewport(size[0], size[1]);
      const devices = by === "none" ? [] : by === "pc" ? [demoPhone(), demoTablet()] : ownDevices();
      await rig.use({ look: plainLook, usage: by === "pc" ? "both" : "devices", devices, layouts: by === "pc" || by === "none" ? [] : (["phone", "tablet"] as const).map((f) => ownLayout(f, wayPages(f))) });
      await rig.choose(form === "phone" ? 0 : 1);
      rig.takeErrors();
      if (by === "finger") await rig.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
      const steps: Steps = by === "keyboard" ? await walkByKeys(walk) : by === "pc" ? await walkWithPc(walk) : by === "none" ? await walkWithoutDevice(walk) : brief ? await walkBriefly(walk) : await walkByHand(walk, devices);
      const [cards, others] = [steps.covered.filter((c) => c.stage), steps.covered.filter((c) => !c.stage)];
      if (others.length) await walk.note("messages", "", others.map((c) => ({ problem: "covered by a message", where: "window", detail: `${c.what} by "${c.by}" for ${c.ms} ms` })));
      if (cards.length) await write({ type: "number", name: `${by}, ${form}, ${size.join("x")}: waited for a message over a card`, value: cards.reduce((sum, c) => sum + c.ms, 0), unit: "ms", note: `${cards.length} times` });
    } catch (error) {
      const file = `way-${by}-${size.join("x")}-${form}-stopped.webp`;
      await savePicture(file, await rig.picture());
      await record(at("stopped", ""), [{ problem: "the check could not go on", where: "window", detail: (error as Error).message.split("\n")[0].slice(0, 300) }], file);
    } finally { await rig.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false }); }
    console.log(`way ${by} ${form} ${size.join("x")}: ${((Date.now() - start) / 1000).toFixed(1)} s`);
  }
});

/* ---------- 4. what there was before ---------- */
/** Whose pages a device shows, everything it can be set to, the ways here, notes and limits: each thing once, with a picture. */
test("kept", async () => {
  test.skip(!wanted("kept"));
  test.setTimeout(40 * 60_000);
  const size = [1280, 720] as const;
  await rig.viewport(size[0], size[1]);
  for (const part of mine(keptParts, (part) => `kept ${part}`)) {
    const start = Date.now(), at = (scene: string, form: string): Case => ({ part: "kept", scene: `${part}: ${scene}`, look: lookName(plainLook), size: size.join("x"), form, side: "" });
    let count = 0;
    const note = async (scene: string, form: string, issues: readonly Issue[]) => {
      const file = `kept-${part}-${String(++count).padStart(2, "0")}${issues.length ? "-wrong" : ""}.webp`;
      await savePicture(file, await rig.picture());
      await record(at(scene, form), issues, file);
    };
    await walkKept(rig, part, plainLook, note).catch((error: Error) => note("stopped", "", [{ problem: "the check could not go on", where: "window", detail: error.message.split("\n")[0].slice(0, 300) }]));
    console.log(`kept ${part}: ${count} things, ${((Date.now() - start) / 1000).toFixed(1)} s`);
  }
});

/* ---------- 5. every widget ---------- */
const kinds = Object.keys(widgetCatalog) as WidgetKind[], presets: readonly PresetId[] = ["small", "medium", "large"];
/** A control two pixels high is there for keyboards and screen readers alone; a finger swipes over the card or taps it. */
const unseen = ({ problem, detail }: { problem: string; detail: string }) => { const size = /: (\d+)x(\d+) /.exec(detail); return problem === "small touch target" && !!size && Math.min(Number(size[1]), Number(size[2])) <= 2; };
/** The card alone on its page: as large as it should be there, and everything in it there, whole, large enough and unbroken. */
async function cardNow(kind: WidgetKind, want: { w: number; h: number }): Promise<Issue[]> {
  await rig.drawn();
  const card = (await rig.probe("board"))?.cards.find((c) => c.kind === kind);
  if (!card) return [{ problem: "the widget is not on the device", where: "stage", detail: kind }];
  const [, , w, h] = card.cells.split(",").map(Number), inside = await (await rig.frame()).evaluate(cardIssues);
  return [
    ...(w === want.w && h === want.h ? [] : [{ problem: "another size than chosen", where: "stage", detail: `${kind} ${w}x${h} instead of ${want.w}x${want.h}` }]),
    ...inside.filter((issue) => !unseen(issue)).map(({ problem, detail }) => ({ problem, where: "card on the device", detail: `${kind}: ${detail}` })),
    ...(await rig.probe("issues")).filter((issue) => issue.where === "card on the device"), ...errorsNow(),
  ];
}
/** Each one the shelf offers (all but those no device ever shows) from there onto an empty page: small and large with a click, medium dragged into a corner, the large ones on
 * the turned side. It lands as it should, is saved, and fits on both sides; a picture of the device each time. */
test("kinds", async () => {
  test.skip(!wanted("kinds"));
  test.setTimeout(120 * 60_000);
  const size = [1920, 1040] as const, offered = kinds.filter((kind) => !neverOnDevices.has(kind)), chosen = quick ? offered.filter((_, i) => i % 5 === 0) : offered;
  const as = (form: Form, side: string, scene: string): Case => ({ part: "kinds", scene, look: lookName(plainLook), size: size.join("x"), form, side });
  const device = async (at: Case) => {
    const box = await rig.page.locator(".st-stage .preview-device").boundingBox(), file = fileOf(at);
    await savePicture(file, await rig.picture("webp", box ? { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.ceil(box.width), height: Math.ceil(box.height) } : undefined));
    return file;
  };
  let now: Form | "" = "", steps: Steps | null = null;
  for (const { form, kind } of mine(forms.flatMap((form) => chosen.map((kind) => ({ form, kind }))), ({ form, kind }) => `kinds ${form} ${kind}`)) {
    const start = Date.now(), main = usualSide(form);
    try {
      if (now !== form || !steps) {
        await rig.viewport(size[0], size[1]);
        await rig.use({ look: plainLook, usage: "devices", devices: ownDevices(), layouts: forms.map((f) => ownLayout(f, pagesOf(f, lang, [[lang === "de" ? "Leer" : "Empty", [], "both"]]))) });
        await rig.choose(forms.indexOf(form));
        rig.takeErrors();
        steps = stepsOf({ rig, input: "mouse", form, layoutId: `studio-layout-${form}`, note: async (scene, side, issues) => { await record(as(form, side, scene), issues, issues.length ? await device(as(form, side, `${scene}-step`)) : ""); } });
        await steps.begin();
        now = form;
      }
      const s = steps;
      for (const preset of presets) {
        const first = preset === "large" ? otherSide(main) : main, scene = `${kind} ${preset}`;
        await s.turn(first);
        const landed = await s.step(`${scene} from the shelf`, preset === "medium" ? s.dragNew(kind, bottomRight, preset)
          : async (before) => { await s.press(await s.tileOf(kind, preset), ".shelf-list"); return addWidget(before, 0, { kind, preset }, first)?.set; });
        // The chosen size where it was put; the other side arranges itself and gives a card the room there is.
        const page = s.last().pages[0], card = page.widgets[0];
        if (card) for (const side of [first, otherSide(first)]) {
          await s.turn(side);
          const at = as(form, side, scene), issues = await cardNow(kind, side === first ? presetOf(kind, form, preset, false)[side] : placeOf(page, card, side)!);
          await record(at, issues, await device(at));
        }
        if (landed) await s.back(`${scene} undone`, () => s.press(s.undoButton)); else now = "";
        if (!now) break;
      }
    } catch (error) {
      const at = as(form, "", `${kind}, stopped`), file = fileOf(at);
      await savePicture(file, await rig.picture());
      await record(at, [{ problem: "the check could not go on", where: "window", detail: (error as Error).message.split("\n")[0].slice(0, 300) }], file);
      now = "";
    }
    console.log(`kinds ${form} ${kind}: ${((Date.now() - start) / 1000).toFixed(1)} s`);
  }
});
/** The settings of every kind (also of those the shelf does not offer: pages copied from the PC may have one) in the left column, rolled through from top to bottom: in a usual window, and in the smallest
 * one with large text. */
test("kinds, their settings", async () => {
  test.skip(!wanted("kinds"));
  test.setTimeout(90 * 60_000);
  const { page } = rig, own = (issue: Issue) => ["left column", "menu", "dialog"].includes(issue.where) || issue.problem.startsWith("error");
  const jobs = mine(([[plainLook, [1280, 720]], [{ design: "glass", scheme: "light", text: 1.4 }, [800, 480]]] as const).filter((_, i) => !quick || i === 1)
    .flatMap(([look, size]) => kinds.filter((_, i) => !quick || i % 5 === 0).map((kind) => ({ look, size, kind }))), ({ look, size, kind }) => `kinds settings ${lookName(look)} ${kind} ${size.join("x")}`);
  // As few to a page as the twelve pages of a device allow (profile.ts leaves out a thirteenth): all of them have room, and
  // every page is one tap away.
  const each = Math.ceil(kinds.length / 12);
  const pages = pagesOf("phone", lang, Array.from({ length: Math.ceil(kinds.length / each) }, (_, i) => [`${i + 1}`, kinds.slice(i * each, (i + 1) * each).map((kind) => [kind, "small"] as const), "both"] as const));
  let now = "";
  for (const { look, size, kind } of jobs) {
    const at = (scene: string): Case => ({ part: "kinds", scene, look: lookName(look), size: size.join("x"), form: "phone", side: "portrait" }), key = lookName(look);
    try {
      if (now !== key) {
        await rig.viewport(size[0], size[1]);
        await rig.use({ look, usage: "devices", devices: ownDevices(), layouts: [ownLayout("phone", pages), ownLayout("tablet", tabletPages(lang))] });
        now = key;
      }
      const index = Math.floor(kinds.indexOf(kind) / each), entry = page.locator(pageButton).nth(index);
      if ((await entry.getAttribute("aria-current")) !== "page") await rig.press(pageButton, index);
      await rig.drawn();
      await page.locator(`.st-over [data-card="${pages[index].widgets.find((widget) => widget.kind === kind)!.id}"]`).evaluate((el: HTMLElement) => { el.click(); });
      await rig.press(".st-card-buttons button", 0);
      await page.locator(".card-settings").waitFor({ timeout: 3000 });
      await page.locator(".card-settings details").evaluateAll((all) => { for (const el of all) (el as HTMLDetailsElement).open = true; });
      await rig.probe("settled");
      for (let screen = 0; screen < 24; screen++) {
        const goesOn = await rig.probe("roll", screen);
        await inspect(at(`card-settings ${kind}${screen ? ` ${screen + 1}` : ""}`), own);
        if (!goesOn) break;
      }
      await rig.press(".card-settings-back");
      await page.locator(".card-settings").waitFor({ state: "detached", timeout: 3000 });
    } catch (error) {
      const file = fileOf(at(`card-settings ${kind}, stopped`));
      await savePicture(file, await rig.picture());
      await record(at(`card-settings ${kind}, stopped`), [{ problem: "the check could not go on", where: "window", detail: (error as Error).message.split("\n")[0].slice(0, 300) }], file);
      now = "";
    }
  }
});

/* ---------- 6. how smoothly it runs ---------- */
/** One task longer than this and the window no longer follows the hand. */
const longest = 50;
test("fluid", async () => {
  test.skip(!wanted("fluid") || share !== 1);
  test.setTimeout(30 * 60_000);
  const { page, cdp } = rig, size = [1280, 720] as const, middle = (all: readonly number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)], times = quick ? 3 : 7;
  /** The same thing several times over. What counts is the middle one: a single try may meet something else this PC does. */
  const strained = async (form: string, scene: string, act: (i: number) => Promise<unknown>, prepare: (i: number) => Promise<unknown> = async () => undefined) => {
    const tasks: number[] = [], gaps: number[] = [];
    for (let i = 0; i < times; i++) {
      await prepare(i);
      await rig.probe("settled");
      await rig.probe("strain");
      await act(i);
      await page.waitForTimeout(150);
      const now = await rig.probe("strain");
      tasks.push(Math.max(0, ...now.tasks));
      gaps.push(now.gap);
    }
    const value = middle(tasks);
    await write({ type: "number", name: `${form}: ${scene}, longest task`, value, unit: "ms", note: `each time ${tasks.join(", ")}; longest time between two pictures ${gaps.join(", ")}` });
    await record({ part: "fluid", scene, look: lookName(plainLook), size: size.join("x"), form, side: "" }, [
      ...(value >= longest ? [{ problem: "takes too long in one go", where: "window", detail: `${scene}: ${value} ms (each time ${tasks.join(", ")})` }] : []), ...errorsNow()], "");
  };
  await rig.viewport(size[0], size[1]);
  await rig.use({ look: plainLook, usage: "devices", devices: ownDevices(), layouts: layouts() });
  rig.takeErrors();
  for (const [index, form] of forms.entries()) {
    await rig.choose(index);
    await strained(form, "nothing done", () => page.waitForTimeout(500));
    await strained(form, "turned", (i) => rig.tapOn(sideButton, form === "phone" ? 1 - (i % 2) : i % 2));
    await rig.turn(usualSide(form));
    await strained(form, "another page", (i) => rig.tapOn(pageButton, 1 - (i % 2)));
    for (const by of ["mouse", "finger"] as const) {
      const s = stepsOf({ rig, input: by, form, layoutId: `studio-layout-${form}`, note: async () => undefined });
      if (by === "finger") await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
      const stage = (await page.locator(".st-stage").boundingBox())!, to = (x: number, y: number) => ({ x: stage.x + stage.width * x, y: stage.y + stage.height * y });
      /** Once across the whole device and back, then nowhere: nothing has changed afterwards. */
      const across = async () => { for (const [x, y] of [[.5, .2], [.4, .8], [.6, .5], [.45, .3], [.55, .7]] as const) await s.glide(to(x, y), 14); await page.keyboard.press("Escape"); await s.send("up"); await s.landed(); };
      await strained(form, `a widget from the shelf over the device, ${by}`, async () => { await s.take(await s.middleOf(page.locator('.shelf-tile[data-kind="clock"] .shelf-tile-picture'), ".shelf-list")); await across(); }, () => s.tileOf("clock"));
      // The fullest page: every place of the hand means the most work there.
      const full = form === "phone" ? 4 : 0;
      await strained(form, `a card over a full page, ${by}`, async () => { const card = (await rig.probe("board"))!.cards[0]; await s.take(await s.middleOf(s.cardOf(card.id))); await across(); }, () => s.goTo(full));
      await strained(form, `a card pulled larger, ${by}`, async () => {
        const { box } = await s.middleOf(page.locator(".st-over [data-card][aria-pressed=true]")), corner = { x: box.x + box.w - 2, y: box.y + box.h - 2 };
        await s.send("move", corner);
        await s.send("down", corner);
        await s.glide(to(.6, .7), 14);
        await s.glide(corner, 14);
        await page.keyboard.press("Escape");
        await s.send("up");
        await s.landed();
      }, async () => { const card = (await rig.probe("board"))!.cards[0]; if (!await s.isChosen(card.id)) await s.press(s.cardOf(card.id)); });
      await s.goTo(0);
      await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    }
  }
  const list = (await page.locator(".shelf-list").boundingBox())!, boards = page.locator(".shelf-boards [role=radio]"), count = await boards.count();
  await strained("shelf", "another board", (i) => boards.nth(i % count).evaluate((el: HTMLElement) => { el.click(); }));
  await strained("shelf", "rolled with the wheel", async (i) => {
    for (let n = 0; n < 24; n++) { await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: list.x + list.width / 2, y: list.y + list.height / 2, deltaX: 0, deltaY: i % 2 ? -120 : 120 }); await page.waitForTimeout(16); }
  }, async (i) => { if (!(i % 2)) await boards.nth(i % count).evaluate((el: HTMLElement) => { el.click(); }); });
  await strained("window", "the other half", (i) => rig.tapOn(halfButton, 1 - (i % 2)));
  await rig.half("design");

  // How long until one sees the device: the first time after the start, and every time after that.
  const opened = () => page.evaluate(() => new Promise<{ window: number; picture: number }>((done) => {
    const w = window as any, start = performance.now();
    let there = 0;
    w.dispatchEvent(new CustomEvent("emberdeck:open-device-center"));
    const look = () => {
      const now = performance.now() - start;
      if (!there && document.querySelector(".phone-studio")) there = now;
      if (there && !document.querySelector(".preview-device[data-loading]") && w.__studio.board()?.cards.length) done({ window: Math.round(there), picture: Math.round(now) });
      else if (now > 20_000) done({ window: Math.round(there), picture: -1 }); else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }));
  /** Until every tile one sees on a board has its picture: a symbol stands there before. */
  const pictured = (index: number) => page.evaluate((index) => new Promise<number>((done) => {
    const start = performance.now(), list = document.querySelector(".shelf-list")!.getBoundingClientRect();
    document.querySelectorAll<HTMLElement>(".shelf-boards [role=radio]")[index].click();
    const look = () => {
      const now = performance.now() - start, seen = [...document.querySelectorAll<HTMLElement>(".shelf-tile .still")].filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > list.top && r.top < list.bottom; });
      if (seen.length && seen.every((el) => el.dataset.ready !== undefined)) done(Math.round(now)); else if (now > 15_000) done(-1); else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }), index);
  const first: Awaited<ReturnType<typeof opened>>[] = [], again: typeof first = [];
  await rig.use({ look: plainLook, usage: "both", devices: ownDevices(), layouts: layouts() });
  for (let i = 0; i < (quick ? 1 : 5); i++) {
    await page.reload();
    await page.waitForFunction(() => Boolean((window as any).__studio) && !!document.querySelector(".workspace"), undefined, { timeout: 30_000 });
    await page.waitForTimeout(2500);
    first.push(await opened());
    await rig.drawn();
    if (i === 0) {
      const all: number[] = [];
      for (let board = await boards.count() - 1; board >= 0; board--) all.unshift(await pictured(board));
      await write({ type: "number", name: "a board of the shelf opened for the first time, until its pictures are there", value: middle(all), unit: "ms", note: `board by board ${all.join(", ")}` });
      await record({ part: "fluid", scene: "pictures of a board", look: lookName(plainLook), size: size.join("x"), form: "phone", side: "" }, all.some((one) => one < 0) ? [{ problem: "pictures never come", where: "left column", detail: all.join(", ") }] : [], "");
    }
    await page.keyboard.press("Escape");
    await page.locator(".phone-studio").waitFor({ state: "detached", timeout: 5000 });
    await page.waitForTimeout(600);
    again.push(await opened());
  }
  for (const [name, all] of [["opened for the first time", first], ["opened again", again]] as const) {
    await write({ type: "number", name: `${name}, until the device is drawn`, value: middle(all.map((one) => one.picture)), unit: "ms", note: `window there after ${all.map((one) => one.window).join(", ")}; device drawn after ${all.map((one) => one.picture).join(", ")}` });
    await record({ part: "fluid", scene: name, look: lookName(plainLook), size: size.join("x"), form: "phone", side: "" }, all.some((one) => one.picture < 0) ? [{ problem: "the device is never drawn", where: "stage", detail: name }] : [], "");
  }
});
