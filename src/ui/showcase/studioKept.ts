// Everything a phone or tablet could be set to and arranged with before there was one window for it (studio.showcase.ts,
// part "kept"): each of these things has its place in the "Phone & Tablet" window, does what it did, is saved where it
// belongs, and can be taken back. The PC's own dashboard stays as it is all the while. And what the editor from before got
// wrong ("faults") does not come back.
import type { Locator } from "@playwright/test";
import { newDeviceLayout } from "../src/deviceLayouts";
import { loadSavedProfile, newWidget, widgetCatalog } from "../src/profile";
import { placeOf } from "../src/devices/layout/follow";
import { smallestSize } from "../src/devices/layout/sizes";
import { usualSide, type Form } from "../src/devices/layout/types";
import type { DeviceLayout, Page, Profile, Widget, WidgetKind } from "../src/types";
import type { Issue } from "./studioProbe";
import { demoPhone, demoTablet, eightDevices, ownLayout, pagesOf, phonePages, tabletPages, type DemoDevice, type Language, type Look, type Setup, type StudioRig } from "./studioRig";
import { firstPath, stepsOf, unsound, withoutDevices } from "./studioSteps";

export const keptParts = ["pages", "settings", "window", "faults"] as const;
export type KeptPart = (typeof keptParts)[number];

/* ---------- what there is ---------- */
const auto = "kept-auto", tablet = "studio-layout-tablet", shared = "studio-layout-phone", oldPhone = "kept-old-phone", oldTablet = "kept-old-tablet";
const oldName = (lang: Language, form: Form) => (lang === "de" ? (form === "phone" ? "Demo-Altgerät" : "Demo-Alttablet") : `Demo old ${form}`);
/** Two of the PC's widgets the tablet has nothing like: what it already shows is never offered to it as new. */
const newToTablet = (p: Profile) => {
  const there = new Set(p.deviceLayouts!.find((l) => l.id === tablet)!.pages!.flatMap((page) => page.widgets.map((w) => w.kind)));
  return p.layouts.standard.flatMap((page) => page.widgets).filter((w, i, all) => !there.has(w.kind) && all.findIndex((other) => other.kind === w.kind) === i).slice(0, 2);
};
/** A phone like the PC with two widgets hidden, a tablet with pages of its own that has not seen two of the PC's widgets, two
 * phones that share one layout, and two layouts nobody uses any more. */
function several(lang: Language): Omit<Setup, "look" | "usage"> {
  const many = eightDevices(lang), one = (form: Form, id: string) => ownLayout(form, pagesOf(form, lang, [["Start", [["clock", "medium"], ["notes", "medium"]], "both"]]), { id, name: oldName(lang, form) });
  return {
    devices: [{ ...many[0], layoutId: auto }, { ...many[1], layoutId: tablet }, { ...many[2], layoutId: shared }, { ...many[7], layoutId: shared }],
    layouts: [{ id: auto, name: "Demo-iPhone", form: "phone", mode: "auto", hidden: [] }, ownLayout("tablet", tabletPages(lang)), ownLayout("phone", phonePages(lang), { name: "Demo-Pixel" }), one("phone", oldPhone), one("tablet", oldTablet)],
    tweak: (p) => {
      const pc = p.layouts.standard.flatMap((page) => page.widgets).map((widget) => widget.id), of = (id: string) => p.deviceLayouts!.find((l) => l.id === id)!;
      of(auto).hidden = [pc[1], pc[3]];
      const fresh = newToTablet(p).map((w) => w.id);
      of(tablet).seenPanelWidgets = pc.filter((id) => !fresh.includes(id));
      of(shared).seenPanelWidgets = pc;
    },
  };
}
/** Own pages as the editor from before left them when somebody arranged them upright only: turned they were a strip of tiny
 * cards (src/oldStrips.ts), which the update arranges anew when the profile is loaded. */
function fromBefore(p: Profile) {
  const old = structuredClone(p), kinds: readonly WidgetKind[] = ["storage", "oled"];
  old.settings.schema = 9;
  old.deviceLayouts = ([["phone", shared], ["tablet", tablet]] as const).map(([form, id]) => ({ ...newDeviceLayout(form, "Demo"), id, mode: "custom", columns: 12, pages: [{ id: `kept-${form}`, name: "Start",
    widgets: kinds.map((kind, i) => ({ ...newWidget(kind), id: `kept-${form}-${kind}`, x: i * 2, y: 0, w: 2, h: 2, portrait: { x: 0, y: i * 6, w: 6, h: 6 } })) }] }));
  p.deviceLayouts = loadSavedProfile(old).deviceLayouts;
}
/** The switches of a device's rights in their order, with the words of the pairing on the PC and of the installer. */
const rightNames = ["Bedienen", "Home-Assistant-Skripte und Szenen", "Programme und Shortcuts starten", "PC-Aktionen", "PC-Steuerung", "Discord bedienen", "KI-Freigaben", "Dateien an den PC senden"];
const areaNames = ["System", "Medien", "Wetter", "Spiele", "Smart Home", "KI-Agenten", "Kalender", "Notizen", "Fotos", "Meldungen", "Discord-Sprachkanal", "Steam-Freunde", "Fenster"];
const grants = ["haScripts", "pcActions", "pcControl", "discordControl", "agentApprovals", "files"];
const groups = { look: "device-controls", standby: "device-standby", rights: "device-rights", layout: "device-layout", device: "device-manage" } as const;
type Group = keyof typeof groups;
const more = ".st-top-end button[aria-haspopup=dialog]", question = "[role=dialog]:not(:has(.phone-studio))", short = { timeout: 4000 };

type Wrong = string | null | undefined | void;
export async function walkKept(rig: StudioRig, part: KeptPart, look: Look, note: (scene: string, form: Form, issues: readonly Issue[]) => Promise<void>) {
  const { page, probe, native, lang } = rig, wait = (ms: number) => page.waitForTimeout(ms);
  const s = stepsOf({ rig, input: "mouse", form: "phone", layoutId: "", note: async () => undefined });
  const said = (german: string, values: Record<string, string | number> = {}) => rig.say(german).replace(/\{(\w+)\}/g, (all, key: string) => String(values[key] ?? all));
  let profile: Profile;
  const start = async (setup: Omit<Setup, "look">) => { profile = await rig.use({ look, ...setup }); if (setup.devices.length) await rig.choose(0); rig.takeErrors(); };

  /* ---------- what is saved, and what one sees ---------- */
  const saved = async () => {
    await wait(120);
    await page.waitForFunction(() => { const el = document.querySelector<HTMLElement>(".st-saved"); return !el || el.dataset.state === "saved"; }, undefined, { timeout: 8000 });
    if (!await page.locator(".st-saved").count()) await wait(700);
    return rig.profileNow();
  };
  const layoutOf = async (id: string) => (await saved()).deviceLayouts?.find((l) => l.id === id);
  const status = () => native<{ devices: (DemoDevice & Record<string, unknown>)[]; usb: Record<string, unknown>; grantsRaised: number | null }>("remote.status");
  const deviceOf = async (id: string) => (await status()).devices.find((d) => d.id === id);
  /** Waits until it is so; else what it was last. */
  const until = async (read: () => Promise<unknown>, want: unknown): Promise<string | null> => {
    let last: unknown;
    for (const end = Date.now() + 2500; ; await wait(60)) {
      last = await read();
      if (JSON.stringify(last ?? null) === JSON.stringify(want ?? null)) return null;
      if (Date.now() > end) return `${JSON.stringify(last ?? null)} instead of ${JSON.stringify(want ?? null)}`;
    }
  };
  const inDevice = async <T>(read: () => T): Promise<T> => (await rig.frame()).evaluate(read) as Promise<T>;
  const pc = () => profile.layouts.standard.flatMap((p) => p.widgets);
  const nameOf = (widget: Widget) => widget.config.title?.trim() || widgetCatalog[widget.kind].name;
  const kindsOf = (layout?: Partial<DeviceLayout>) => (layout?.pages ?? []).flatMap((p) => p.widgets.map((w) => w.kind as string));
  const pcKinds = (without: readonly string[] = []) => pc().filter((w) => !without.includes(w.id)).map((w) => w.kind as string);
  const same = (got: readonly string[], want: readonly string[], what: string) => { const [a, b] = [got, want].map((all) => [...all].sort().join(", ")); return a === b ? null : `${what}: ${a || "nothing"} instead of ${b || "nothing"}`; };
  /** The widgets the stage shows, page after page. */
  const shown = async () => {
    await rig.half("design");
    const entries = page.locator(".st-pages li[data-page]"), kinds: string[] = [];
    for (let i = 0; i < await entries.count(); i++) {
      if ((await entries.nth(i).getAttribute("data-active")) === null) await entries.nth(i).locator("button").first().evaluate((el: HTMLElement) => { el.click(); });
      await rig.drawn();
      kinds.push(...((await probe("board"))?.cards ?? []).map((card) => card.kind));
    }
    return kinds;
  };
  /** The device on the stage, as the window calls it. */
  const onStage = () => page.locator(".st-stage").getAttribute("aria-label");
  const stageShows = async (name: string, half: "design" | "settings") => until(onStage, said(half === "design" ? "Anordnung von „{name}“" : "Vorschau von „{name}“", { name }));

  /* ---------- what one presses ---------- */
  /** An open group of the device's settings. */
  const open = async (group: Group, rest = false): Promise<Locator> => {
    await rig.half("settings");
    const card = page.locator(`.device-settings-group[data-tour="${groups[group]}"]`), head = card.locator("h3 > button");
    if ((await head.getAttribute("aria-expanded")) !== "true") await head.click(short);
    const all = card.locator(".device-settings-more[aria-expanded=false]");
    if (rest && await all.count()) await all.click(short);
    return card.locator(".device-settings-body");
  };
  const valueOf = (group: Group) => page.locator(`.device-settings-group[data-tour="${groups[group]}"] h3 small`).innerText();
  const button = (within: Locator, german: string, values?: Record<string, string | number>) => within.getByRole("button", { name: said(german, values), exact: true });
  const messageWith = (text: string) => page.locator(".toast-stack .toast", { hasText: text }).last();
  const says = async (german: string, values?: Record<string, string | number>): Promise<string | null> => {
    const text = said(german, values);
    return messageWith(text).waitFor({ timeout: 2500 }).then(() => null, async () => `no message "${text}", only "${await s.message()}"`);
  };
  /** The way back in that message. */
  const takeBack = async (german: string, values?: Record<string, string | number>) => { await messageWith(said(german, values)).locator(".toast-action").click(short); await probe("settled"); };
  const inMore = async (german: string) => { const entry = await s.inMenu(more, `.studio-popover button:has-text("${said(german)}")`); if (!entry) throw new Error("there is no menu for the whole window"); await entry.click(short); };
  const fromShelf = async (kind: "micmute" | "dnd") => { await rig.half("design"); await s.press(await s.tileOf(kind, "small"), ".shelf-list"); await probe("settled"); };
  const confirm = async (german: string, title: string) => {
    // (The page it was asked from may be a dialog as well.)
    const box = page.locator(question, { hasText: title }).last();
    if (!await box.waitFor(short).then(() => true, () => false)) return `it does not ask "${title}"`;
    await box.locator(".primary-button[data-armed=true]").waitFor(short);
    await button(box, german).click(short);
    await box.waitFor({ state: "detached", ...short });
  };
  /** Every answer of a choice, in the end the one from before: each is saved where it belongs, and does what it says. */
  const every = async (within: Locator, german: string, answers: readonly (readonly [text: string, value: unknown])[], read: () => Promise<unknown>, does?: (value: any) => Promise<Wrong>): Promise<string | null> => {
    const group = within.getByRole("radiogroup", { name: said(german), exact: true }), all = group.getByRole("radio");
    if (!await group.count()) return `there is no "${german}"`;
    const texts = (await all.allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim());
    if (texts.length !== answers.length || answers.some(([text], i) => !texts[i].startsWith(text))) return `"${german}" offers ${texts.join(" / ")} instead of ${answers.map(([text]) => text).join(" / ")}`;
    const first = await all.evaluateAll((radios) => radios.findIndex((radio) => radio.getAttribute("aria-checked") === "true"));
    for (const i of [...answers.keys()].filter((n) => n !== first).concat(first)) {
      await all.nth(i).click(short);
      const wrong = await until(read, answers[i][1]) ?? await does?.(answers[i][1]);
      if (wrong) return `"${german}: ${answers[i][0]}": ${wrong}`;
    }
    return null;
  };
  /** A switch over and back. */
  const flip = async (within: Locator, german: string, read: () => Promise<boolean>, does?: (on: boolean) => Promise<Wrong>): Promise<string | null> => {
    const toggle = within.getByRole("switch", { name: said(german), exact: true });
    if (!await toggle.count()) return `there is no "${german}"`;
    const before = await read();
    for (const on of [!before, before]) {
      await toggle.click(short);
      const wrong = await until(read, on) ?? await does?.(on);
      if (wrong) return `"${german}" ${on ? "on" : "off"}: ${wrong}`;
    }
    return null;
  };

  const check = async (scene: string, form: Form, act: () => Promise<Wrong>) => {
    const issues: Issue[] = [], before = withoutDevices(await rig.profileNow());
    let wrong: Wrong;
    try { wrong = await act(); } catch (error) { wrong = (error as Error).message.split("\n").slice(0, 3).join(" ").slice(0, 300); }
    if (wrong) issues.push({ problem: "not as it was before", where: "window", detail: wrong });
    await probe("settled");
    const now = withoutDevices(await saved());
    if (JSON.stringify(now) !== JSON.stringify(before)) issues.push({ problem: "the PC's own profile changed", where: "profile", detail: firstPath(before, now) });
    issues.push(...rig.takeErrors().map((detail) => ({ problem: "error in the console", where: "window", detail })));
    await note(scene, form, issues);
    // What was left open goes away again.
    for (let i = 0; i < 4 && await page.locator(`.studio-popover, ${question}`).count(); i++) { await page.keyboard.press("Escape"); await wait(150); }
  };

  /* ---------- 1. whose pages a device shows ---------- */
  if (part === "pages") {
    const again = () => start({ usage: "both", ...several(lang) });
    await again();
    const hidden = async () => (await layoutOf(auto))!.hidden, list = async () => {
      const box = (await open("layout")).locator("details.device-hidden");
      if (!await box.evaluate((el: HTMLDetailsElement) => el.open)) await box.locator("summary").click(short);
      return box;
    };
    const toggles = (box: Locator) => box.getByRole("switch").evaluateAll((all) => all.map((el) => ({ name: el.getAttribute("aria-label") ?? "", on: (el as HTMLInputElement).checked })));
    const ownText = "Dieses Handy hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist.", autoText = "„{name}“ zeigt wieder die Seiten vom PC. Die eigenen Seiten liegen in einer automatischen Profil-Sicherung (die fünf neuesten bleiben).";
    const phone = { name: "Demo-iPhone" };

    await check("like the PC: what is hidden on this device stays hidden", "phone", async () => same(await shown(), pcKinds(await hidden()), "it shows"));
    await check("like the PC: the hidden widgets are counted and listed", "phone", async () => {
      const box = await list(), all = await toggles(box), gone = await hidden(), value = await valueOf("layout"), want = `${said("{pages} · {n} ausgeblendet", { pages: said("Wie am PC"), n: 2 })}`;
      if (value !== want) return `the group says "${value}" instead of "${want}"`;
      if ((await box.locator("summary").innerText()).trim() !== said("Ausgeblendet: {n} Widgets", { n: 2 })) return `the list says "${await box.locator("summary").innerText()}"`;
      return same(all.map(({ name }) => name), pc().map(nameOf), "the list has") ?? same(all.filter(({ on }) => !on).map(({ name }) => name), pc().filter((w) => gone.includes(w.id)).map(nameOf), "switched off are");
    });
    await check("like the PC: a hidden widget shown again", "phone", async () => {
      const [first, second] = await hidden();
      await (await list()).getByRole("switch", { name: nameOf(pc().find((w) => w.id === first)!), exact: true }).click(short);
      return await until(hidden, [second]) ?? same(await shown(), pcKinds([second]), "it shows");
    });
    await check("like the PC: another widget hidden", "phone", async () => {
      const before = await hidden(), next = pc().find((w) => !before.includes(w.id) && pc().filter((other) => nameOf(other) === nameOf(w)).length === 1)!;
      await (await list()).getByRole("switch", { name: nameOf(next), exact: true }).click(short);
      return await until(hidden, [...before, next.id]) ?? same(await shown(), pcKinds([...before, next.id]), "it shows");
    });
    await check("the first change gives pages of its own, without what is hidden; undone it follows the PC again", "phone", async () => {
      const gone = await hidden();
      await fromShelf("micmute");
      const message = await says(ownText), own = await layoutOf(auto);
      if (own?.mode !== "custom") return "it has no pages of its own";
      const wrong = message ?? same(kindsOf(own), [...pcKinds(gone), "micmute"], "its pages have");
      if (wrong) return wrong;
      await takeBack(ownText);
      const now = await layoutOf(auto);
      return now?.mode !== "auto" ? "it does not follow the PC again" : now.pages?.length ? "its own pages are still there" : JSON.stringify(now.hidden) === JSON.stringify(gone) ? same(await shown(), pcKinds(gone), "it shows") : "something else is hidden now";
    });
    await check("with pages of its own a hidden widget comes from the shelf (\"My PC\")", "phone", async () => {
      const gone = pc().find((w) => w.id === profile.deviceLayouts!.find((l) => l.id === auto)!.hidden[1])!, now = await hidden();
      if (!now.includes(gone.id)) return `${nameOf(gone)} is not hidden any more`;
      await fromShelf("micmute");
      await page.locator(".shelf-boards [role=radio]").first().click(short);
      const tile = page.locator(`.shelf-tile[data-kind="${gone.kind}"]`).first();
      await tile.waitFor(short);
      await probe("settled");
      await s.press(tile, ".shelf-list");
      return same(kindsOf(await layoutOf(auto)), [...pcKinds(now), "micmute", gone.kind], "its pages have");
    });
    for (const way of ["menu", "settings"] as const) await check(`like the PC again (${way}): its pages are kept in a profile first, and come back with one tap`, "phone", async () => {
      const own = (await layoutOf(auto))!, before = await native<{ profiles?: unknown[] }>("profiles.list"), many = (all: unknown) => JSON.stringify(all).split(said("{name}: eigene Seiten {value}", { ...phone, value: "" }).trim()).length - 1;
      if (own.mode !== "custom") return "it has no pages of its own to begin with";
      if (way === "menu") await inMore("Wieder wie am PC");
      else await (await open("layout")).getByRole("radiogroup", { name: said("Welche Seiten zeigt dieses Gerät?"), exact: true }).getByRole("radio").first().click(short);
      const message = await says(autoText, phone), now = (await layoutOf(auto))!, after = await native<{ profiles?: unknown[] }>("profiles.list");
      if (message) return message;
      if (now.mode !== "auto" || now.pages?.length) return "it still has pages of its own";
      if (JSON.stringify(now.hidden) !== JSON.stringify(own.hidden)) return "something else is hidden now";
      if (many(after) !== many(before) + 1) return `${many(after) - many(before)} backups made`;
      await takeBack(autoText, phone);
      return until(async () => (await layoutOf(auto))!.pages, own.pages);
    });

    await again();
    await check("pages of its own, chosen in the settings; undone it is as before", "phone", async () => {
      const gone = await hidden(), text = "„{name}“ hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist.";
      await (await open("layout")).getByRole("radiogroup", { name: said("Welche Seiten zeigt dieses Gerät?"), exact: true }).getByRole("radio").nth(1).click(short);
      const message = await says(text, phone), own = (await layoutOf(auto))!;
      const wrong = message ?? same(kindsOf(own), pcKinds(gone), "its pages have") ?? (own.pages!.some((p) => p.follow !== "both") ? "its pages were arranged by nobody yet, but one side is held" : null);
      if (wrong) return wrong;
      await takeBack(text, phone);
      return until(async () => { const { mode, pages, hidden } = (await layoutOf(auto))!; return [mode, pages?.length ?? 0, hidden]; }, ["auto", 0, gone]);
    });
    const from = "Seiten von „{name}“ übernommen.", both = { name: "Demo-Pixel, Demo-Fold" };
    await check("the pages of another device taken over; undone it is as before", "phone", async () => {
      const gone = await hidden(), sources = (await open("layout")).locator(".device-settings-sources button"), names = (await sources.allInnerTexts()).map((text) => text.trim());
      const offered = same(names, ["Demo-iPad", both.name], "offered are");
      if (offered) return offered;
      await sources.nth(names.indexOf(both.name)).click(short);
      const wrong = await says(from, both) ?? same(kindsOf(await layoutOf(auto)), kindsOf(await layoutOf(shared)), "its pages have");
      if (wrong) return wrong;
      await takeBack(from, both);
      return until(async () => { const { mode, pages, hidden } = (await layoutOf(auto))!; return [mode, pages?.length ?? 0, hidden]; }, ["auto", 0, gone]);
    });
    await check("the pages of another device taken over, then something changed: nothing of that is lost", "phone", async () => {
      await (await open("layout")).locator(".device-settings-sources button").first().click(short);
      const message = await says(from, { name: "Demo-iPad" });
      if (message) return message;
      await fromShelf("dnd");
      const own = await layoutOf(auto);
      if (!kindsOf(own).includes("dnd")) return "the new widget is not saved";
      await takeBack(from, { name: "Demo-iPad" });
      return await says("Seitdem wurde das Layout geändert. Damit nichts verloren geht, bleibt es so.") ?? same(kindsOf(await layoutOf(auto)), kindsOf(own), "its pages have");
    });

    await again();
    const layoutId = async () => (await deviceOf("studio-phone"))?.layoutId;
    await check("set up like another device; undone it has its own again", "phone", async () => {
      const partners = (await open("layout", true)).locator(".device-settings-partners button"), names = (await partners.allInnerTexts()).map((text) => text.trim()), text = "„{name}“ und „{other}“ sind jetzt gleich eingestellt.", two = { ...phone, other: "Demo-Pixel" };
      const offered = same(names, ["Demo-Pixel", "Demo-Fold"].map((name) => said("Wie „{name}“", { name })), "offered are");
      if (offered) return offered;
      await partners.first().click(short);
      const wrong = await until(layoutId, shared) ?? await says(text, two);
      if (wrong) return wrong;
      await takeBack(text, two);
      return await until(layoutId, auto) ?? ((await layoutOf(auto)) ? null : "its own layout is gone");
    });
    const unused = async () => (await open("layout", true)).locator(".device-settings-unused li"), used = "„{name}“ benutzt jetzt „{layout}“.", own = { ...phone, layout: oldName(lang, "phone") };
    await check("a layout nobody uses put to use; undone it has its own again", "phone", async () => {
      const rows = await unused(), names = same(await rows.locator("strong").allInnerTexts(), [oldName(lang, "phone"), oldName(lang, "tablet")], "listed are");
      if (names) return names;
      await button(rows.first(), "„{name}“ benutzen", { name: own.layout }).click(short);
      const wrong = await until(layoutId, oldPhone) ?? await says(used, own);
      if (wrong) return wrong;
      await takeBack(used, own);
      return until(layoutId, auto);
    });
    await check("the pages of a layout of the other kind of device taken over", "phone", async () => {
      const row = (await unused()).nth(1), name = oldName(lang, "tablet");
      await button(row, "Seiten von „{name}“ übernehmen", { name }).click(short);
      const wrong = await says(from, { name }) ?? same(kindsOf(await layoutOf(auto)), kindsOf(await layoutOf(oldTablet)), "its pages have");
      if (wrong) return wrong;
      await takeBack(from, { name });
      return until(async () => (await layoutOf(auto))!.mode, "auto");
    });
    await check("a layout nobody uses deleted after a question; undone it is there again", "phone", async () => {
      const before = (await saved()).deviceLayouts!, name = own.layout, text = "Layout „{name}“ entfernt.";
      await button((await unused()).first(), "Layout „{name}“ löschen", { name }).click(short);
      const wrong = await confirm("Löschen", said("Layout „{name}“ löschen?", { name })) ?? await says(text, { name });
      if (wrong) return wrong;
      if ((await layoutOf(oldPhone))) return "it is still in the profile";
      await takeBack(text, { name });
      return until(async () => (await saved()).deviceLayouts, before);
    });
    await check("all that is new on the PC marked as seen on the shelf", "phone", async () => {
      await button((await unused()).first(), "„{name}“ benutzen", { name: own.layout }).click(short);
      const wrong = await until(layoutId, oldPhone);
      if (wrong) return wrong;
      await rig.half("design");
      const board = page.locator(".shelf-boards [role=radio]").first(), heading = page.locator(".shelf-heading");
      if (await board.getAttribute("data-news") === null) return "the board \"My PC\" does not say that there is something new";
      await board.click(short);
      await heading.first().waitFor(short);
      if ((await heading.first().locator("h3").innerText()).trim() !== said("Neu vom PC")) return `the first heading is "${await heading.first().innerText()}"`;
      await button(heading.first(), "Alle gesehen").click(short);
      return await until(async () => [...((await layoutOf(oldPhone))!.seenPanelWidgets ?? [])].sort(), pc().map((w) => w.id).sort()) ?? until(async () => [await heading.count(), await board.getAttribute("data-news")], [0, null]);
    });

    await again();
    await check("shared by two devices: said before anything is changed there, and one gets a copy of its own; undone they share it again", "phone", async () => {
      await rig.choose(2);
      for (const group of ["look", "standby", "layout"] as const) {
        const text = await (await open(group)).locator(".device-settings-shared").innerText({ timeout: 2000 }).catch(() => "");
        if (!text.includes(said("Gilt für {n} Geräte", { n: 2 })) || !text.includes("Demo-Fold")) return `the group ${group} says "${text}"`;
      }
      const before = (await saved()).deviceLayouts!.length, copied = "„{name}“ hat jetzt eine eigene Kopie. Änderungen gelten nur noch für dieses Gerät.", name = "Demo-Pixel";
      await button((await open("layout")).locator(".device-settings-shared"), "Nur für dieses Gerät").click(short);
      const message = await says(copied, { name });
      if (message) return message;
      const mine = (await deviceOf("studio-3"))!.layoutId!, others = (await deviceOf("studio-8"))!.layoutId;
      if (mine === shared || others !== shared) return `they use ${mine} and ${others}`;
      const wrong = same(kindsOf(await layoutOf(mine)), kindsOf(await layoutOf(shared)), "the copy has");
      if (wrong) return wrong;
      await takeBack(copied, { name });
      return until(async () => [(await deviceOf("studio-3"))!.layoutId, (await saved()).deviceLayouts!.length], [shared, before]);
    });
    await check("shared by two devices: said while arranging, too, with the same way to a copy and back", "phone", async () => {
      await rig.choose(2);
      await rig.half("design");
      const text = page.locator(".st-notes .st-note", { hasText: said("Diese Anordnung gilt für {n} Geräte.", { n: 2 }) });
      await text.waitFor(short);
      await button(text, "Nur für dieses Gerät").click(short);
      const copied = "„{name}“ hat jetzt eine eigene Kopie. Änderungen gelten nur noch für dieses Gerät.", name = "Demo-Pixel", before = (await saved()).deviceLayouts!.length;
      const wrong = await until(async () => (await deviceOf("studio-3"))!.layoutId !== shared, true) ?? await until(() => text.count(), 0) ?? await says(copied, { name });
      if (wrong) return wrong;
      await takeBack(copied, { name });
      return await until(async () => [(await deviceOf("studio-3"))!.layoutId, (await saved()).deviceLayouts!.length], [shared, before - 1]) ?? until(() => text.count(), 1);
    });
    await check("new on the PC: offered once on the shelf and in the settings, taken over or left out", "tablet", async () => {
      await rig.choose(1);
      await rig.half("design");
      const [first, second] = newToTablet(profile), before = kindsOf(await layoutOf(tablet));
      await page.locator(".shelf-boards [role=radio]").first().click(short);
      await page.locator(".shelf-heading h3").first().waitFor(short);
      const headings = await page.locator(".shelf-heading h3").allInnerTexts(), wrong = same(headings, [said("Neu vom PC"), said("Auf deinem PC")], "the shelf has the headings");
      if (wrong) return wrong;
      const offers = (await open("layout")).locator(".device-new-from-pc li"), names = same(await offers.locator(".device-new-name").allInnerTexts(), [nameOf(first), nameOf(second)], "offered are");
      if (names) return names;
      await button(offers.first(), "„{widget}“ hinzufügen", { widget: nameOf(first) }).click(short);
      const added = same(kindsOf(await layoutOf(tablet)), [...before, first.kind], "its pages have") ?? await until(() => offers.count(), 1);
      if (added) return added;
      await button(offers.first(), "„{widget}“ ignorieren", { widget: nameOf(second) }).click(short);
      return await until(() => offers.count(), 0) ?? same(kindsOf(await layoutOf(tablet)), [...before, first.kind], "its pages have")
        ?? until(async () => [...(await layoutOf(tablet))!.seenPanelWidgets!].sort(), pc().map((w) => w.id).sort());
    });

    // What the PC's catalogue says and does as well: what has to be set up first, and a template of the person's own.
    const template = { id: "kept-template", name: "Demo 1", custom: { layout: "row" as const, blocks: [{ id: "kept-ring", type: "ring" as const, label: "CPU", source: { kind: "sensor" as const, id: "windows/cpu/load" }, unit: "%", min: 0, max: 100 }] } };
    await start({ usage: "both", devices: [demoPhone({ layoutId: shared })], layouts: [ownLayout("phone", phonePages(lang))], tweak: (p) => { p.settings.weather!.enabled = false; p.settings.widgetTemplates = [template]; } });
    await check("what has to be set up first: said on the shelf and in the card's settings, with the way there and back", "phone", async () => {
      const sentence = said("Noch kein Wetterstandort eingerichtet."), tile = await s.tileOf("weather"), pane = page.locator(".settings-pane"), line = page.locator(".card-settings .card-options > .integration-line");
      if (await tile.locator("[data-needs]").getAttribute("title", short) !== sentence || !(await tile.getAttribute("aria-label"))!.endsWith(sentence)) return "the shelf does not say it";
      if (!await rig.chooseCard("weather")) return "the card cannot be chosen";
      await page.locator(".st-card-buttons button").first().click(short);
      await line.waitFor(short);
      if (!(await line.innerText()).includes(sentence)) return `its settings say "${await line.innerText()}"`;
      for (const way of ["Escape", "Schließen"] as const) {
        await button(line, "Einrichten").click(short);
        await page.locator('.settings-pane[data-current="weather"]').waitFor(short);
        if (way === "Escape") await page.keyboard.press(way); else await button(page.locator(question, { has: pane }), way).click(short);
        await pane.waitFor({ state: "detached", ...short });
        if (await until(async () => await line.count() === 1 && await line.isVisible(), true)) return `the way back (${way}) does not end at the card's settings`;
      }
      await page.locator(".card-settings-back").click(short);
    });
    await check("a template of the widget builder deleted on the shelf, and back", "phone", async () => {
      const { name } = template, names = async () => ((await saved()).settings.widgetTemplates ?? []).map((one) => one.name), dots = page.getByRole("button", { name: said("Weitere Aktionen für „{name}“", { name }), exact: true });
      await page.locator(".shelf-boards [role=radio]").last().click(short);
      await dots.click(short);
      await button(page.locator(".shelf-menu"), "Vorlage löschen").click(short);
      const text = "Vorlage „{name}“ gelöscht.", wrong = await says(text, { name }) ?? await until(names, []) ?? await until(() => dots.count(), 0);
      if (wrong) return wrong;
      await takeBack(text, { name });
      return await until(names, [name]) ?? until(() => dots.count(), 1);
    });
  }

  /* ---------- 2. everything a device can be set to ---------- */
  if (part === "settings") {
    await start({ usage: "both", ...several(lang) });
    const own = async <T>(read: (layout: DeviceLayout) => T) => read((await layoutOf(auto))!), info = async (key: string) => (await deviceOf("studio-phone"))?.[key] ?? null;
    const side = () => page.locator(".st-stage").getAttribute("data-side"), pictureIs = (want: string) => until(() => inDevice(() => document.documentElement.dataset.ultra ?? ""), want);
    await check("its design", "phone", async () => every(await open("look"), "Design@device", [[said("Wie am PC"), null], ["Classic", "classic"], ["Glass", "glass"]], () => info("interfaceDesign"), (value) => pictureIs(value ?? look.design)));
    await check("its text size, from 70 to 140 %", "phone", async () => {
      const group = (await open("look")).getByRole("group", { name: said("Textgröße"), exact: true }), scale = () => own((l) => l.fontScale ?? .9), drawn = () => inDevice(() => Number(getComputedStyle(document.querySelector(".app")!).getPropertyValue("--font-scale")));
      const all: number[] = [], pictures: number[] = [], before = await scale();
      for (const [way, end] of [["erhöhen", 1.4], ["verringern", .7]] as const) {
        const step = group.getByRole("button", { name: said(`{label} ${way}`, { label: said("Textgröße") }), exact: true });
        for (let i = 0; i < 12 && await step.isEnabled(); i++) await step.click(short);
        const wrong = await until(scale, end);
        if (wrong) return wrong;
        await probe("settled");
        all.push(await scale());
        pictures.push(await drawn());
      }
      if (pictures[0] <= pictures[1]) return `the device shows ${pictures.join(" and ")} at ${all.join(" and ")}`;
      const larger = group.getByRole("button", { name: said("{label} erhöhen", { label: said("Textgröße") }), exact: true });
      for (let i = 0; i < 12 && await scale() < before - .01; i++) await larger.click(short);
      return until(scale, before);
    });
    await check("what turning it does", "phone", async () => every(await open("look"), "Beim Drehen", [[said("Automatisch"), "auto"], [said("Hochformat"), "portrait"], [said("Querformat"), "landscape"]], () => own((l) => l.orientation ?? "auto"), (value) => (value === "auto" ? Promise.resolve(null) : until(side, value))));
    await check("which side the PC shows first", "phone", async () => every(await open("look", true), "Hier am PC zuerst zeigen", [[said("Wie das Gerät"), null], [said("Hochformat"), "portrait"], [said("Querformat"), "landscape"]], () => info("preferredOrientation"), (value) => (value ? until(side, value) : Promise.resolve(null))));
    await check("operated by gestures or with buttons", "phone", async () => {
      const styles = () => inDevice(() => [...new Set([...document.querySelectorAll<HTMLElement>("[data-control-style]")].map((el) => el.dataset.controlStyle!))].sort().join()), seen: Record<string, string> = {};
      return await every(await open("look", true), "Bedienung@device", [[said("Automatisch"), "auto"], [said("Direkt"), "direct"], [said("Knöpfe"), "buttons"]], () => own((l) => l.controlMode ?? "auto"), async (value) => { await probe("settled"); seen[value] = await styles(); })
        ?? (seen.direct && seen.direct !== "direct" ? `with "direct" the device shows ${seen.direct}` : seen.direct && seen.buttons === "direct" ? "with buttons no card has any" : null);
    });
    await check("changes to a game, media or standby by itself, or never", "phone", async () => {
      const body = await open("look", true), hardware = body.getByRole("radiogroup", { name: said("Hardware in der Gaming-Ansicht"), exact: true });
      return flip(body, "Automatische Ansichten", () => own((l) => l.autoViews !== false), (on) => until(() => hardware.count(), on ? 1 : 0));
    });
    await check("the hardware in the gaming view", "phone", async () => every(await open("look", true), "Hardware in der Gaming-Ansicht", [[said("Verlauf"), "graph"], [said("Werte & Balken"), "bars"], [said("Zahlenwerte"), "numbers"]], () => own((l) => l.gamingHardware ?? "graph")));
    await check("a phone has no audio island to choose", "phone", async () => ((await (await open("look", true)).getByRole("radiogroup", { name: said("Audio-Insel"), exact: true }).count()) ? "there is a choice for it" : null));

    const standby = () => own((l) => l.standby ?? null), saver = async (german: string) => (await open("standby")).getByRole("radiogroup", { name: said("Wenn es gerade niemand benutzt"), exact: true }).getByRole("radio", { name: said(german), exact: true }).click(short);
    await check("the screen saver: dashboard, clock or black", "phone", async () => every(await open("standby"), "Wenn es gerade niemand benutzt", [[said("Dashboard"), "off"], [said("Uhr"), "clock"], [said("Schwarz"), "black"]], async () => (await standby())?.saver ?? "off"));
    await check("the screen saver: after how many minutes", "phone", async () => { await saver("Uhr"); return every(await open("standby"), "Nach so vielen Minuten", [1, 5, 10, 15, 30, 60].map((n) => [`${n}`, n] as const), async () => (await standby())?.saverMinutes); });
    await check("the screen saver: its clock, with a picture of it", "phone", async () => {
      const clocks = (await open("standby")).getByRole("radiogroup", { name: said("Uhr des Bildschirmschoners"), exact: true }).getByRole("radio"), count = await clocks.count();
      if (count < 3) return `only ${count} clocks`;
      if (!await page.locator(".device-settings .saver-preview").count()) return "no picture of it";
      const all = new Set<unknown>();
      for (let i = count - 1; i >= 0; i--) { await clocks.nth(i).click(short); all.add((await standby())?.clockDesign ?? null); }
      return all.size === count && all.has(null) ? null : `${all.size} different clocks saved of ${count}`;
    });
    await check("the screen saver: date, weather and calendar below the clock", "phone", async () => {
      const body = await open("standby", true);
      for (const [german, key] of [["Datum", "infoDate"], ["Wetter", "infoWeather"], ["Nächster Termin", "infoCalendar"]] as const) { const wrong = await flip(body, german, async () => (await standby())?.[key] === true); if (wrong) return wrong; }
    });
    await check("darker at night, and moved a little against burn-in", "phone", async () => {
      const body = await open("standby", true);
      return await flip(body, "Nacht abdunkeln", async () => (await standby())!.dimNight) ?? await flip(body, "Pixelverschiebung", async () => (await standby())!.shift);
    });

    const rights = async () => { const d = (await deviceOf("studio-phone"))!; return { tier: d.tier, on: grants.filter((key) => d[key] === true), areas: (d.scopes as string[]).length }; };
    const answer = async (index: number) => { const body = await open("rights"); await body.getByRole("radiogroup", { name: said("Was darf dieses Gerät?"), exact: true }).getByRole("radio").nth(index).click(short); return body; };
    const switches = (within: Locator) => within.locator("input[role=switch]").evaluateAll((all) => all.map((el) => el.getAttribute("aria-label") ?? ""));
    await check("its rights in one answer: only looking, or everything", "phone", async () => {
      await answer(1);
      const wrong = await until(rights, { tier: "view", on: [], areas: 13 });
      if (wrong) return wrong;
      const body = await answer(0);
      return await until(rights, { tier: "launch", on: grants, areas: 13 }) ?? ((await body.innerText()).includes(said("Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.")) ? null : "it does not say that Wi-Fi is not encrypted");
    });
    await check("its rights one by one: eight in their order, and the thirteen data areas", "phone", async () => {
      const body = await answer(2), [may, show] = [body.locator(".rights-list").first(), body.locator(".rights-list").nth(1)], names = await switches(may), areas = await switches(show);
      if (names.join() !== rightNames.map((name) => said(name)).join()) return `the rights are ${names.join(", ")}`;
      if (areas.join() !== areaNames.map((name) => said(name)).join()) return `the data areas are ${areas.join(", ")}`;
      return (await may.innerText()).includes(said("Im WLAN gehen Befehle und Pfade der Anfragen unverschlüsselt übers Netz – nur im eigenen Heimnetz, am sichersten per USB-Kabel mit der EmberDeck-App.")) ? null : "the note about the AI approvals is missing";
    });
    await check("its rights one by one: without \"control\" none is left, and any other one brings it back", "phone", async () => {
      const body = await answer(2), press = (german: string) => body.getByRole("switch", { name: said(german), exact: true }).click(short);
      await press("Bedienen");
      const off = await until(rights, { tier: "view", on: [], areas: 13 });
      if (off) return `"Bedienen" off: ${off}`;
      await press("PC-Aktionen");
      const on = await until(rights, { tier: "control", on: ["pcActions"], areas: 13 });
      if (on) return `"PC-Aktionen" on: ${on}`;
      await press("Kalender");
      const area = await until(rights, { tier: "control", on: ["pcActions"], areas: 12 }) ?? (((await deviceOf("studio-phone"))!.scopes as string[]).includes("calendar") ? "another data area went" : null);
      if (area) return `"Kalender" off: ${area}`;
      await answer(0);
      return until(rights, { tier: "launch", on: grants, areas: 13 });
    });

    await check("its name, on every place of the window", "phone", async () => {
      const name = "QA-Handy", named = async (to: string) => { const field = (await open("device")).getByRole("textbox", { name: said("Name"), exact: true }); await field.fill(to); await field.press("Enter"); return await until(() => info("name"), to) ?? await until(() => page.locator(".device-settings-head h2").innerText(), to) ?? await until(async () => (await page.locator(".st-devices").innerText()).includes(to), true); };
      return await named(name) ?? named("Demo-iPhone");
    });
    await check("its name shown on the device itself, from the settings and from the menu", "phone", async () => {
      const calls = () => page.evaluate(() => (window as any).__showcase.calls.filter((method: string) => method === "remote.device.identify").length), before = await calls(), text = "„{name}“ zeigt jetzt 5 Sekunden lang seinen Namen.";
      await button(await open("device"), "Name am Gerät zeigen").click(short);
      const wrong = await says(text, { name: "Demo-iPhone" });
      if (wrong) return wrong;
      await inMore("Name am Gerät zeigen");
      return until(async () => (await calls()) - before, 2);
    });
    await check("how it is connected, and its sign in the PC's log", "phone", async () => {
      const facts = await (await open("device")).locator(".device-settings-facts").innerText();
      return !facts.includes(said("Kennung im Protokoll")) || !facts.includes("studio-phone".slice(0, 8)) ? `it says "${facts}"` : null;
    });
    await check("its app needs the cable: said in the settings, updated with one tap", "phone", async () => {
      const { devices, usb } = await status(), as = (change: Record<string, unknown>) => devices.map((d) => (d.id === "studio-phone" ? { ...d, lastClient: "app 0.9.0 · WebView 140", ...change } : d)), hint = page.locator(".device-settings .app-cable");
      const expected: string[] = [];
      try {
        for (const [german, change, cable] of [["App-Update: Handy per USB anstecken", { appOutdated: true }, []], ["Für das WLAN: Handy einmal per USB anstecken", { appOutdated: false, appAddressOld: true }, []],
          ["App-Update bereit", { appOutdated: true, appAddressOld: false, secure: true }, [{ serial: "DEMO0PHONE0001", state: "device", model: "Demo-Pixel", app: { state: "outdated", installed: 1, shipped: 2, code: null } }]]] as const) {
          await rig.remote({ devices: as(change), usb: { ...usb, enabled: true, listening: true, devices: cable } });
          await open("device");
          const wrong = await until(() => valueOf("device"), said(german)) ?? await until(async () => (await hint.innerText()).includes(said(german)), true);
          if (wrong) expected.push(`${german}: ${wrong}`);
        }
        if (expected.length) return expected.join("; ");
        await button(hint, "App aktualisieren").click(short);
        return await until(() => page.evaluate(() => (window as any).__showcase.calls.includes("remote.app.install")), true);
      } finally { await rig.remote({ devices, usb }); }
    });
    await check("back to how a new device is set up; undone everything is there again", "phone", async () => {
      await every(await open("look"), "Design@device", [[said("Wie am PC"), null], ["Classic", "classic"], ["Glass", "glass"]], () => info("interfaceDesign"));
      await (await open("look")).getByRole("radiogroup", { name: said("Design@device"), exact: true }).getByRole("radio").nth(2).click(short);
      const glass = await until(() => info("interfaceDesign"), "glass"), text = "„{name}“ ist eingestellt wie ein neues Gerät.", now = async () => [await info("layoutId"), await info("interfaceDesign"), await info("preferredOrientation")];
      if (glass) return glass;
      await button(await open("device"), "Einstellungen zurücksetzen").click(short);
      const wrong = await until(now, [null, null, null]) ?? await says(text, { name: "Demo-iPhone" }) ?? ((await layoutOf(auto)) ? null : "its layout is gone from the profile");
      if (wrong) return wrong;
      await takeBack(text, { name: "Demo-iPhone" });
      return until(now, [auto, "glass", null]);
    });

    await check("the page it starts with", "phone", async () => {
      await rig.choose(2);
      const names = await page.locator(".st-pages li[data-page] .st-page-name").allTextContents();
      if (names.length < 2) return `it has only ${names.length} pages`;
      return every(await open("look", true), "Startseite", names.map((name, i) => [name.trim(), i] as const), async () => (await layoutOf(shared))!.startPage ?? 0);
    });
    await check("the audio island of a tablet", "tablet", async () => {
      await rig.choose(1);
      const island = async () => (await layoutOf(tablet))!.island ?? "auto";
      return every(await open("look", true), "Audio-Insel", [[said("Wie am PC"), "auto"], [said("An"), "on"], [said("Aus"), "off"]], island, (value) => (value === "auto" ? Promise.resolve(null) : until(() => inDevice(() => document.querySelector<HTMLElement>(".app")!.dataset.island ?? "on"), value)));
    });
    await check("a device removed after a question; its layout stays", "tablet", async () => {
      await rig.choose(1);
      await button(await open("device"), "Gerät entfernen").click(short);
      return await confirm("Entfernen", said("„{name}“ entfernen?", { name: "Demo-iPad" })) ?? await until(async () => !!await deviceOf("studio-tablet"), false) ?? ((await layoutOf(tablet)) ? null : "its layout is gone from the profile")
        ?? await until(async () => (await page.locator(".st-devices").innerText()).includes("Demo-iPad"), false);
    });
  }

  /* ---------- 3. ways in, notes and limits ---------- */
  if (part === "window") {
    await start({ usage: "both", ...several(lang) });
    const leave = async () => { if (!await page.locator(".phone-studio").count()) return; await page.keyboard.press("Escape"); await page.locator(".phone-studio").waitFor({ state: "detached", ...short }); };
    const settingsAt = async (tab: string) => { await leave(); await page.evaluate((tab) => { window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: tab })); }, tab); };
    const adjust = async () => {
      await settingsAt("start");
      await page.locator(".settings-actions button", { hasText: said("Layout anpassen …") }).click(short);
      const box = page.locator(question, { hasText: said("Was möchtest du anpassen?") }).last();
      await box.waitFor(short);
      return box.locator(".view-choices button");
    };
    await check("\"Layout anpassen\" asks which screen, and leads to exactly that device", "tablet", async () => {
      const choices = await adjust(), wrong = same((await choices.allInnerTexts()).map((text) => text.trim()), [said("PC-Bildschirm"), ...(["Demo-iPhone", "Demo-Pixel", "Demo-Fold"].map((name) => said("Handy „{name}“", { name }))), said("Tablet „{name}“", { name: "Demo-iPad" })], "offered are");
      if (wrong) return wrong;
      await choices.nth(2).click(short);
      return stageShows("Demo-iPad", "design");
    });
    await check("the PC's own editor ends when the window opens; steps then belong to the device", "phone", async () => {
      await (await adjust()).first().click(short);
      const editing = () => page.locator(".app.is-editing").count(), on = await until(editing, 1);
      if (on) return "the PC's editor does not start";
      await rig.open();
      await page.locator(".phone-studio").waitFor(short);
      await rig.drawn();
      const off = await until(editing, 0);
      if (off) return "both can be edited at once";
      await rig.choose(3);
      const before = kindsOf(await layoutOf(shared));
      await fromShelf("dnd");
      const added = same(kindsOf(await layoutOf(shared)), [...before, "dnd"], "its pages have");
      if (added) return added;
      await page.keyboard.press("Control+z");
      return until(async () => kindsOf(await layoutOf(shared)).length, before.length);
    });
    await check("from the settings page: a tap on a device opens it, its menu leads to its rights", "phone", async () => {
      await settingsAt("remote");
      const cards = page.locator(".remote-device");
      await cards.first().waitFor(short);
      if (await cards.count() !== 4) return `${await cards.count()} devices are listed`;
      await cards.nth(2).locator(".remote-device-open").click(short);
      const wrong = await stageShows("Demo-Pixel", "design");
      if (wrong) return wrong;
      await settingsAt("remote");
      await cards.nth(1).locator(".remote-device-more").click(short);
      await button(page.locator(".device-menu"), "Rechte ändern").click(short);
      return await stageShows("Demo-iPad", "settings") ?? until(() => page.locator(`.device-settings-group[data-tour="${groups.rights}"] h3 > button`).getAttribute("aria-expanded"), "true");
    });
    await check("a new device paired from here", "phone", async () => {
      await page.locator(".st-add").click(short);
      await page.locator(question).last().waitFor(short);
      return (await status() as unknown as { pairing: unknown }).pairing || (await page.locator(question).last().innerText()).includes(said("Gerät koppeln")) ? null : "it opens something else";
    });
    await check("the picture in every size of its own kind", "phone", async () => {
      await rig.choose(0);
      await rig.half("design");
      const sizes = page.locator(".studio-popover .st-menu-size"), screen = () => page.locator(".st-stage .preview-device iframe").evaluate((el) => `${parseInt((el as HTMLElement).style.width)} × ${parseInt((el as HTMLElement).style.height)}`), menu = () => s.inMenu(more, ".st-menu-size");
      for (const [index, count] of [[0, 5], [1, 4]] as const) {
        await rig.choose(index);
        await menu();
        if (await sizes.count() !== count) return `${await sizes.count()} sizes instead of ${count}`;
        for (const i of [...Array(count).keys()].slice(1).concat(0)) {
          await menu();
          const want = (await sizes.nth(i).locator("small").innerText()).trim();
          await sizes.nth(i).click(short);
          const wrong = await until(screen, want);
          if (wrong) return wrong;
        }
        await page.keyboard.press("Escape");
        await rig.drawn();
      }
    });
    await check("a phone turned in the hand does not turn the picture while its pages are arranged", "phone", async () => {
      await rig.choose(0);
      await rig.half("design");
      const { devices } = await status(), look = async () => JSON.stringify([await page.locator(".st-stage").getAttribute("data-side"), await page.locator(".st-stage .preview-device").boundingBox()]), before = await look();
      await rig.remote({ devices: devices.map((d) => (d.id === "studio-phone" ? { ...d, viewport: { w: 852, h: 393, dpr: 2 } } : d)) });
      await wait(500);
      await probe("settled");
      const now = await look();
      await rig.remote({ devices });
      return now === before ? null : `${now} instead of ${before}`;
    });

    // The page of the settings itself.
    const remotePage = page.locator(".remote-settings"), fold = async (german: string) => {
      const box = remotePage.locator("details", { has: page.locator("summary strong", { hasText: said(german) }) }).first();
      // (Some have smaller ones in them.)
      if (!await box.evaluate((el: HTMLDetailsElement) => el.open)) await box.locator("summary").first().click(short);
      return box;
    };
    // (Each of these opens it anew: what the one before left open is closed.)
    const settingsPage = async () => { await settingsAt("remote"); await remotePage.waitFor(short); await remotePage.locator("details summary strong").first().waitFor(short); };
    const stand = async (key: string) => (await status() as unknown as Record<string, any>)[key];
    await check("the settings page has all of its parts", "phone", async () => {
      await settingsPage();
      const parts = same(await remotePage.locator("details summary strong").allInnerTexts(), ["Standardrechte für neue Geräte", "Per USB (Android)", "Unterwegs (über Tailscale)", "Adresse und Verschlüsselung", "Firewall-Freigabe", "Erweitert: Port und Netzwerkadapter"].map((name) => said(name)), "its parts are");
      if (parts) return parts;
      for (const german of ["Handy & Tablet öffnen", "Es klappt nicht?", "Gerät koppeln", "Alle Geräte entfernen"]) if (!await remotePage.getByRole("button", { name: said(german) }).count()) return `there is no "${german}"`;
      if (!/http:\/\/\d/.test(await (await fold("Adresse und Verschlüsselung")).innerText())) return "the address is not there";
      const more = await fold("Erweitert: Port und Netzwerkadapter");
      return await more.locator("input").count() && (await more.innerText()).includes(said("Netzwerkadapter")) ? null : "port or network adapter are not there";
    });
    await check("the settings page: off and on, and starting unseen", "phone", async () => {
      await settingsPage();
      return await flip(remotePage, "Handy & Tablet", async () => await stand("enabled") === true) ?? await flip(remotePage, "Unsichtbar im Infobereich starten", async () => await stand("startHidden") === true);
    });
    await check("the settings page: port, firewall rule, cable and on the way", "phone", async () => {
      await settingsPage();
      const port = await stand("port") as number, more = await fold("Erweitert: Port und Netzwerkadapter");
      const change = async (to: number) => { await more.locator("input").first().fill(String(to)); await button(more, "Port übernehmen").click(short); };
      await change(80);
      if (await until(async () => (await more.innerText()).includes(said("Eine Zahl von 1024 bis 65535 eingeben.")), true) || await stand("port") !== port) return "a port that cannot be is taken without a word";
      for (const next of [port + 1, port]) {
        await change(next);
        const wrong = await until(() => stand("port"), next) ?? await says("Port {port} übernommen.", { port: next });
        if (wrong) return wrong;
      }
      const rule = await fold("Firewall-Freigabe");
      for (const [press, want, text] of [["Firewall-Freigabe entfernen", "missing", "Firewall-Freigabe entfernt."], ["Freigeben", "ok", "Firewall-Freigabe angelegt."]] as const) {
        await button(rule, press).click(short);
        const wrong = await until(() => stand("firewall"), want) ?? await says(text);
        if (wrong) return wrong;
      }
      return await flip(await fold("Per USB (Android)"), "USB-Verbindung erlauben", async () => (await stand("usb")).enabled === true)
        ?? await flip(await fold("Unterwegs (über Tailscale)"), "Auch unterwegs erreichbar", async () => (await stand("vpn")).enabled === true);
    });
    await check("the settings page: another network adapter; firewall rule, name and test for on the way", "phone", async () => {
      const [first] = await stand("interfaces") as { id: string; name: string; address: string }[], second = { id: "demo-cable", name: "Ethernet", address: "192.0.2.11" }, text = "Netzwerkadapter übernommen.";
      await rig.remote({ interfaces: [first, second] });
      await settingsPage();
      const more = await fold("Erweitert: Port und Netzwerkadapter");
      for (const [entry, want] of [[more.getByRole("button", { name: said("{name} verwenden", { name: second.name }) }), second.id], [button(more, "Automatisch wählen"), null]] as const) {
        await entry.click(short);
        const wrong = await until(() => stand("interfaceId"), want) ?? await says(text);
        if (wrong) return wrong;
      }
      const away = await fold("Unterwegs (über Tailscale)"), toggle = away.getByRole("switch", { name: said("Auch unterwegs erreichbar"), exact: true }), vpn = async (key: string) => (await stand("vpn"))[key];
      await toggle.click(short);
      const on = await until(() => vpn("enabled"), true);
      if (on) return on;
      for (const [press, want, tells] of [["Firewall für VPN freigeben", "ok", "Firewall-Freigabe für VPN angelegt."], ["Freigabe für VPN entfernen", "missing", "Firewall-Freigabe für VPN entfernt."]] as const) {
        await button(away, press).click(short);
        const wrong = await until(() => vpn("firewall"), want) ?? await says(tells);
        if (wrong) return wrong;
      }
      // (A name that can be: src/remoteAccess.test.tsx.)
      const box = away.locator("details.vpn-name");
      await box.locator("summary").click(short);
      await box.locator("input").fill("demo.example.com");
      await button(box, "Name übernehmen").click(short);
      if (await until(() => box.getByRole("alert").count(), 1) || await vpn("name") !== null) return "a name that cannot be is taken without a word";
      await button(away, "Verbindung prüfen").click(short);
      const tested = await until(async () => !!(await stand("diagnostics"))?.lastRun, true);
      if (tested) return "the connection is not tested";
      await toggle.click(short);
      await rig.remote({ interfaces: [first] });
      return until(() => vpn("enabled"), false);
    });
    await check("the settings page: what a new device may do", "phone", async () => {
      await settingsPage();
      const box = await fold("Standardrechte für neue Geräte"), answers = box.getByRole("radiogroup", { name: said("Was darf ein neues Gerät?"), exact: true }).getByRole("radio");
      const rightsNow = async () => { const d = await native<Record<string, unknown>>("remote.defaults"); return [d.tier, grants.filter((key) => d[key] === true).length, (d.scopes as string[]).length]; };
      for (const [index, want] of [[1, ["view", 0, 13]], [0, ["launch", 6, 13]]] as const) { await answers.nth(index).click(short); const wrong = await until(rightsNow, want); if (wrong) return wrong; }
      await answers.nth(2).click(short);
      const count = await box.getByRole("switch").count();
      return count === 21 ? null : `${count} switches instead of 8 and 13`;
    });
    await check("the settings page: one device removed after a question, then all of them; their layouts stay", "phone", async () => {
      await settingsPage();
      const cards = page.locator(".remote-device"), layouts = (await saved()).deviceLayouts!.length, count = async () => (await status()).devices.length;
      await cards.nth(3).locator(".remote-device-more").click(short);
      await button(page.locator(".device-menu"), "Entfernen").click(short);
      const one = await confirm("Entfernen", said("„{name}“ entfernen?", { name: "Demo-Fold" })) ?? await until(count, 3);
      if (one) return one;
      await button(remotePage, "Alle Geräte entfernen").click(short);
      return await confirm("Alle entfernen", said("Alle {n} Geräte entfernen?", { n: 3 })) ?? await until(count, 0) ?? until(async () => (await saved()).deviceLayouts!.length, layouts);
    });

    // What the update changed.
    const places = (layout?: Partial<DeviceLayout>) => layout!.pages![0].widgets.map(({ x, y, w, h }) => `${x},${y} ${w}x${h}`).join(" ");
    await start({ usage: "devices", devices: [demoPhone({ layoutId: shared }), demoTablet({ layoutId: tablet })], tweak: fromBefore });
    const updated = page.locator(".st-notes .st-note", { hasText: said("Das Update hat die Queransicht von „{name}“ neu angeordnet. Das Hochformat ist gleich geblieben.", { name: "Start" }) });
    const widened = (id: string) => async () => { const layout = (await layoutOf(id))!; return [places(layout), Object.keys(layout.widened ?? {}).length]; }, as = "Die Queransicht ist wieder wie vor dem Update.";
    await check("arranged anew by the update: said beside the pages, taken back with one tap, and that is a step like any other", "phone", async () => {
      await rig.half("design");
      await updated.waitFor(short);
      const now = widened(shared), old = await now();
      if (old[0] === "0,0 2x2 2,0 2x2") return "the update has not arranged it anew";
      for (let round = 0; ; round++) {
        await button(updated, "Rückgängig").click(short);
        const wrong = await says(as) ?? await until(now, ["0,0 2x2 2,0 2x2", 0]) ?? await until(() => updated.count(), 0);
        if (wrong || round === 2) return wrong;
        // With the button at the top, then with the one in the message.
        if (round) await takeBack(as); else await s.press(s.undoButton);
        const again = await until(now, old) ?? await until(() => updated.count(), 1);
        if (again) return `undone: ${again}`;
      }
    });
    await check("arranged anew by the update: left like that, and that undone", "tablet", async () => {
      await rig.choose(1);
      await updated.waitFor(short);
      const now = widened(tablet), [before, count] = await now();
      await button(updated, "So lassen").click(short);
      const wrong = await until(now, [before, 0]) ?? await until(() => updated.count(), 0);
      if (wrong) return wrong;
      await s.press(s.undoButton);
      return await until(now, [before, count]) ?? until(() => updated.count(), 1);
    });
    await check("the update let every device do everything: said once, with the way to the rights", "phone", async () => {
      await rig.choose(0);
      await rig.half("settings");
      await rig.remote({ grantsRaised: 2 });
      const box = page.locator(".device-raised");
      await box.waitFor(short);
      if (!(await box.innerText()).includes(said("Handys und Tablets dürfen jetzt alles"))) return `it says "${await box.innerText()}"`;
      await button(box, "Zu den Rechten").click(short);
      const opened = await until(() => page.locator(`.device-settings-group[data-tour="${groups.rights}"] h3 > button`).getAttribute("aria-expanded"), "true");
      if (opened) return "the rights do not open";
      await button(box, "Schließen").click(short);
      return await until(() => box.count(), 0) ?? until(async () => (await status()).grantsRaised, null);
    });

    // Arranged upright by hand before every card got its place there: the page is full without the fourth one.
    const crowded = (["clock", "sensors", "media", "timer"] as const).map((kind, i) => ({ ...newWidget(kind), id: `kept-full-${kind}`, x: i % 3 * 4, y: i < 3 ? 0 : 3, w: 4, h: 3, ...(i < 3 ? { portrait: { x: 0, y: i * 4, w: 6, h: 4 } } : {}) }));
    await start({ usage: "devices", devices: [demoPhone({ layoutId: shared })], layouts: [ownLayout("phone", [{ id: "kept-full", name: "Start", widgets: crowded }])] });
    const lost = { name: widgetCatalog.timer.name }, leftOut = page.locator(".st-notes .st-note", { hasText: said("Im Hochformat passt „{name}“ nicht auf „{page}“.", { ...lost, page: "Start" }) }), kinds = crowded.map((w) => w.kind as string);
    const pagesNow = async () => (await layoutOf(shared))!.pages;
    await check("a card without a place upright is named; it gets one with a tap, and that can be taken back", "phone", async () => {
      await leftOut.waitFor(short);
      const before = await pagesNow(), room = "Im Hochformat hat jetzt alles Platz.", seen = same(await shown(), kinds.slice(0, 3), "upright it shows");
      if (seen) return seen;
      await button(leftOut, "Platz machen").click(short);
      const wrong = await says(room) ?? await until(() => leftOut.count(), 0);
      if (wrong) return wrong;
      await takeBack(room);
      const back = await until(pagesNow, before) ?? await until(() => leftOut.count(), 1);
      if (back) return `taken back: ${back}`;
      await button(leftOut, "Platz machen").click(short);
      await until(() => leftOut.count(), 0);
      const now = same(await shown(), kinds, "upright it shows");
      if (now) return now;
      await s.press(s.undoButton);
      return until(pagesNow, before);
    });
    await check("a card without a place upright goes to a new page", "phone", async () => {
      await leftOut.waitFor(short);
      const before = await pagesNow();
      await button(leftOut, "Auf eine neue Seite").click(short);
      const wrong = await says("„{name}“ liegt jetzt auf „{page}“.", { ...lost, page: said("Seite {v}", { v: 2 }) }) ?? await until(async () => (await pagesNow())!.map((p) => p.widgets.map((w) => w.kind)), [kinds.slice(0, 3), ["timer"]]) ?? await until(() => leftOut.count(), 0);
      if (wrong) return wrong;
      await s.press(s.undoButton);
      return until(pagesNow, before);
    });

    // As much as there can be.
    const many =pagesOf("tablet", lang, Array.from({ length: 12 }, (_, i) => [`${i + 1}`, [["clock", "small"]], "both"] as const));
    await start({ usage: "both", devices: [demoPhone(), demoTablet({ layoutId: tablet })], layouts: [ownLayout("tablet", many), ...Array.from({ length: 7 }, (_, i) => ownLayout("phone", pagesOf("phone", lang, [["Start", [["clock", "medium"]], "both"]]), { id: `kept-many-${i}`, name: `Demo ${i + 1}` }))] });
    await check("no ninth layout: it says why and where to delete one, and then it works", "phone", async () => {
      const limit = "Höchstens 8 Geräte-Layouts sind möglich. Ein ungenutztes löschst du unter „Einstellungen“ → „Layout“.";
      await fromShelf("micmute");
      const wrong = await says(limit) ?? await until(async () => [(await saved()).deviceLayouts!.length, (await deviceOf("studio-phone"))!.layoutId], [8, null]);
      if (wrong) return wrong;
      const rows = (await open("layout")).locator(".device-settings-unused li");
      if (await rows.count() !== 7) return `${await rows.count()} unused layouts are listed at once`;
      await rows.first().locator(".icon-button").click(short);
      const gone = await confirm("Löschen", said("Layout „{name}“ löschen?", { name: "Demo 1" }));
      if (gone) return gone;
      await fromShelf("micmute");
      return until(async () => { const id = (await deviceOf("studio-phone"))!.layoutId; return !!id && kindsOf(await layoutOf(id)).includes("micmute"); }, true);
    });
    await check("no thirteenth page", "tablet", async () => {
      await rig.choose(1);
      await rig.half("design");
      const entries = page.locator(".st-pages li[data-page]"), add = page.locator(".st-page-add button");
      if (await entries.count() !== 12) return `${await entries.count()} pages`;
      return await add.count() && await add.first().isEnabled() ? "there is still a way to a new page" : null;
    });
    await start({ usage: "devices", devices: [], layouts: [] });
    await check("without a device: a typical phone and tablet in every size, and the way to a device", "phone", async () => {
      const chips = page.locator(".st-device"), sizes = page.locator(".studio-popover .st-menu-size");
      if (await chips.count() !== 2 || !await page.locator("button.st-pair").count()) return `${await chips.count()} devices to try`;
      for (const [index, count] of [[0, 4], [1, 3]] as const) {
        await rig.choose(index);
        await s.inMenu(more, ".st-menu-size");
        if (await sizes.count() !== count) return `${await sizes.count()} sizes instead of ${count}`;
        await page.keyboard.press("Escape");
      }
    });
  }

  /* ---------- 4. what the editor from before got wrong ---------- */
  if (part === "faults") {
    const layoutsNow = async () => (await saved()).deviceLayouts ?? [], pagesNow = async (id: string) => (await layoutOf(id))!.pages!;
    const nothingToUndo = async () => (await s.undoButton.isEnabled() ? "there is something to undo" : null), closeMenu = async () => { await page.keyboard.press("Escape"); await until(() => page.locator(".studio-popover").count(), 0); };

    await start({ usage: "both", devices: [demoPhone(), demoTablet()], layouts: [] });
    await check("a device like the PC, looked at everywhere: it stays like the PC, and nothing is saved", "phone", async () => {
      const before = await rig.profileNow();
      for (const index of [0, 1]) {
        await rig.choose(index);
        for (const side of ["landscape", "portrait"] as const) { await rig.turn(side); await rig.chooseCard(); }
        await page.locator(".st-card-buttons button").first().click(short);
        await page.locator(".card-settings").waitFor(short);
        await page.locator(".card-settings-back").click(short);
        for (const opener of [more, ".st-side-more", ".st-card-more"]) if (await page.locator(opener).count()) { await page.locator(opener).last().click(short); await page.locator(".studio-popover").waitFor(short); await closeMenu(); }
        for (const group of Object.keys(groups) as Group[]) await open(group, true);
        await rig.half("design");
      }
      const now = await saved();
      return JSON.stringify(now) === JSON.stringify(before) ? nothingToUndo() : `the profile changed: ${firstPath(before, now)}`;
    });
    await check("a standby switch gives a device no pages of its own", "phone", async () => {
      await rig.choose(0);
      const pages = await shown();
      await open("layout");
      const value = await valueOf("layout"), body = await open("standby", true), layoutNow = async () => { const id = (await deviceOf("studio-phone"))!.layoutId; return (await layoutsNow()).find((l) => l.id === id); };
      for (const [german, key] of [["Nacht abdunkeln", "dimNight"], ["Pixelverschiebung", "shift"]] as const) {
        const toggle = body.getByRole("switch", { name: said(german), exact: true }), was = await toggle.isChecked();
        await toggle.click(short);
        const wrong = await until(async () => (await layoutNow())?.standby?.[key], !was);
        if (wrong) return `${german}: ${wrong}`;
      }
      const own = (await layoutNow())!, message = await s.message();
      if (own.mode !== "auto" || own.pages?.length) return "the device has pages of its own now";
      if (message) return `it says "${message}"`;
      const wrong = same(await shown(), pages, "it shows");
      if (wrong) return wrong;
      await open("layout");
      return await valueOf("layout") === value ? nothingToUndo() : `its layout is "${await valueOf("layout")}" instead of "${value}"`;
    });

    await start({ usage: "devices", devices: [demoPhone({ layoutId: shared }), demoTablet({ layoutId: tablet })], layouts: [ownLayout("phone", phonePages(lang)), ownLayout("tablet", tabletPages(lang))] });
    await check("a page added while another one is shown: it comes last, is called by its number, and is the one shown", "phone", async () => {
      await rig.half("design");
      const names = (await pagesNow(shared)).map((p) => p.name), listed = async () => (await page.locator(".st-pages li[data-page] .st-page-name").allTextContents()).map((name) => name.trim());
      for (let n = 0; n < 2; n++) {
        await s.goTo(1);
        await page.locator(".st-page-add button").click(short);
        names.push(said("Seite {v}", { v: names.length + 1 }));
        const wrong = await until(async () => (await pagesNow(shared)).map((p) => p.name), names) ?? await until(listed, names) ?? await until(() => s.shownPage(), names.length - 1) ?? await until(async () => (await probe("board"))?.cards.length, 0);
        if (wrong) return wrong;
      }
    });
    await check("a card removed, with its button and with the keyboard: only that one goes, and its page stays", "phone", async () => {
      await s.goTo(0);
      const before = await pagesNow(shared), kept = (all: typeof before) => all.map((p) => [p.id, p.widgets.map((w) => w.kind)]);
      for (const way of ["button", "Delete"] as const) {
        if (!await rig.chooseCard("clock")) return "the card cannot be chosen";
        if (way === "button") await page.locator(".st-card-buttons .st-danger").click(short); else await page.keyboard.press("Delete");
        const wrong = await until(async () => kept(await pagesNow(shared)), before.map((p, i) => [p.id, p.widgets.filter((w) => i || w.kind !== "clock").map((w) => w.kind)]));
        if (wrong) return `${way}: ${wrong}`;
        await s.press(s.undoButton);
        const back = await until(() => pagesNow(shared), before);
        if (back) return `${way}, undone: ${back.slice(0, 200)}`;
      }
      // With a page in the focus the same key means nothing.
      await s.pageButton(1).focus();
      await page.keyboard.press("Delete");
      return JSON.stringify(kept(await pagesNow(shared))) === JSON.stringify(kept(before)) ? null : "Delete on a page's picture took something away";
    });

    // Upright the lowest third is free, turned two cards fill everything; both sides lie as somebody arranged them.
    const crowded: Page = { id: "kept-crowded", name: "Start", widgets: (["notes", "checklist"] as const).map((kind, i) => ({ ...newWidget(kind), id: `kept-crowded-${kind}`, x: i * 6, y: 0, w: 6, h: 6, portrait: { x: 0, y: i * 4, w: 6, h: 4 } })) };
    await start({ usage: "devices", devices: [demoPhone({ layoutId: shared })], layouts: [ownLayout("phone", [crowded])] });
    await check("room on the side shown while the other one is full: the shelf means this page, and the card comes to it", "phone", async () => {
      await rig.turn("portrait");
      const tile = await s.tileOf("timer");
      if (await tile.getAttribute("data-full") !== null) return "the shelf says that it goes to the next page";
      await s.press(tile, ".shelf-list");
      return await until(async () => (await pagesNow(shared)).map((p) => p.widgets.map((w) => w.kind)), [["notes", "checklist", "timer"]]) ?? unsound({ form: "phone", pages: await pagesNow(shared) });
    });

    const wide: readonly WidgetKind[] = ["weather", "calendar", "media", "sensors", "mixer", "timer"], alone = (form: Form) => pagesOf(form, lang, wide.map((kind, i) => [`${i + 1}`, [[kind, "medium"]], "both"] as const));
    await start({ usage: "devices", devices: [demoPhone({ layoutId: shared }), demoTablet({ layoutId: tablet })], layouts: [ownLayout("phone", alone("phone")), ownLayout("tablet", alone("tablet"))] });
    for (const [index, form] of (["phone", "tablet"] as const).entries()) await check("cards made smaller and smaller with the keyboard: never below their smallest size", form, async () => {
      await rig.choose(index);
      await rig.turn(usualSide(form));
      const id = form === "phone" ? shared : tablet;
      for (const [i, kind] of wide.entries()) {
        await s.goTo(i);
        if (!await rig.chooseCard(kind)) return `${kind} cannot be chosen`;
        for (const key of ["Shift+ArrowLeft", "Shift+ArrowUp"]) for (let n = 0; n < 13; n++) await page.keyboard.press(key);
        await probe("settled");
        const pages = await pagesNow(id), card = pages[i].widgets[0], { w, h } = placeOf(pages[i], card, usualSide(form))!, least = smallestSize(kind, form);
        if (w !== least.w || h !== least.h) return `${kind} ends at ${w}x${h}, its smallest size is ${least.w}x${least.h}`;
        const wrong = unsound({ form, pages });
        if (wrong) return wrong;
      }
    });

    const tiles = (["small", "medium", "large"] as const).map((preset) => [preset, [["homecontrols", preset], ["power", preset]], "both"] as const);
    await start({ usage: "devices", devices: [demoTablet({ layoutId: tablet })], layouts: [ownLayout("tablet", pagesOf("tablet", lang, tiles))] });
    for (const mode of ["buttons", "direct", "auto"] as const) await check(`home switches and PC actions on a tablet (${mode}): drawn with all of their buttons, without measuring for ever`, "tablet", async () => {
      const read = async () => (await layoutOf(tablet))!.controlMode ?? "auto", at = { auto: 0, direct: 1, buttons: 2 }[mode];
      await (await open("look", true)).getByRole("radiogroup", { name: said("Bedienung@device"), exact: true }).getByRole("radio").nth(at).click(short);
      const wrong = await until(read, mode);
      if (wrong) return wrong;
      await rig.half("design");
      for (const side of ["portrait", "landscape"] as const) {
        await rig.turn(side);
        for (const i of tiles.keys()) {
          await s.goTo(i);
          await rig.drawn();
          const empty = await inDevice(() => [...document.querySelectorAll<HTMLElement>(".grid-stack-item")].filter((el) => el.getBoundingClientRect().width > 0 && ![...el.querySelectorAll("button")].some((b) => b.getBoundingClientRect().width > 20)).length);
          if (empty) return `${empty} empty cards, ${tiles[i][0]}, ${side}`;
        }
      }
    });
    await check("the shelf of a tablet, every board in every size: drawn without measuring for ever", "tablet", async () => {
      const boards = page.locator(".shelf-boards [role=radio]");
      for (let size = 0; size < 3; size++) {
        await page.locator(".shelf-head [role=radio]").nth(size).click(short);
        for (let i = 0; i < await boards.count(); i++) {
          await boards.nth(i).click(short);
          const drawn = await page.waitForFunction(() => {
            const list = document.querySelector(".shelf-list")!.getBoundingClientRect(), seen = [...document.querySelectorAll<HTMLElement>(".shelf-tile .still")].filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > list.top && r.top < list.bottom; });
            return seen.length > 0 && seen.every((el) => el.dataset.ready !== undefined);
          }, undefined, { timeout: 12_000 }).then(() => true, () => false);
          if (!drawn) return `board ${i + 1}, size ${size + 1}: its pictures do not come`;
        }
      }
    });

    for (const [count, devices] of [[0, []], [1, [demoPhone()]], [8, eightDevices(lang)]] as const) {
      await start({ usage: "devices", devices: [...devices], layouts: [] });
      await check(`one way to pair a device, with ${count} of them`, "phone", async () => {
        const ways = await page.locator(".phone-studio button").evaluateAll((all, name) => all.filter((el) => el.checkVisibility() && (el.getAttribute("aria-label") ?? el.textContent ?? "").trim() === name).length, said("Gerät koppeln"));
        return ways === 1 ? null : `${ways} buttons "${said("Gerät koppeln")}"`;
      });
    }
  }
}
