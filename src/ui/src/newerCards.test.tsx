// Component tests (happy-dom, no host): what the cards, the settings and the builder show and do with a value only a later
// version knows (newer.ts): the calm sentence where it stands, nothing runs, and changing something beside it keeps it.
// Which values are kept at all: newer.test.ts. Invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import type { CustomWidget } from "./custom";
import { ActionPicker, CustomWidgetView, useActionRunner } from "./CustomWidget";
import { WidgetSettings } from "./dialogs";
import { WidgetGrid } from "./Grid";
import { setLanguage } from "./i18n";
import { HotkeySettings } from "./MoreSettings";
import { defaultProfile, newWidget } from "./profile";
import { fakeDeck } from "./test/fakeDeck";
import { allByRole, cleanup, click, getByRole, render } from "./test/dom";
import { emptySnapshot } from "./snapshotStore";
import { setTransport } from "./transport";
import type { Profile, Shortcut, Snapshot, Widget } from "./types";
import { WidgetImportPreview } from "./WidgetImportPreview";
import { checkWidgetImport } from "./widgetShare";
import { WidgetContent } from "./widgets";

const sentence = "Braucht ein neueres EmberDeck.";
const role = (name: "remote" | "panel", send: (message: unknown) => void = () => undefined) => setTransport({ kind: name === "remote" ? "socket" : "webview",
  send, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, name);
const widget = (kind: Widget["kind"], config: unknown): Widget => ({ ...newWidget(kind, 0, 0), id: `w-${kind}`, w: 4, h: 3, config: config as Widget["config"] });
const text = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
/** A page with this one widget, as the profile holds it. */
function start(...widgets: Widget[]): Profile {
  const profile = defaultProfile();
  profile.layouts.standard = [{ id: "p1", name: "Start", widgets: widgets.map((w, i) => ({ ...w, x: i * 4 })) }];
  profile.settings.columns = 12;
  fakeDeck.reset({ profile });
  return fakeDeck.profile;
}
const saved = (i = 0) => fakeDeck.profile.layouts.standard[0].widgets[i].config as unknown as Record<string, unknown>;

beforeEach(() => { fakeDeck.reset(); role("panel"); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); setLanguage("de"); role("panel"); });

describe("PC controls with a tile of a later version", () => {
  const tiles = () => [...document.querySelectorAll(".deck-tile")].length;

  it.each(["panel", "remote"] as const)("show the others and leave no gap (%s)", async (where) => {
    role(where);
    await render(<WidgetContent widget={widget("controls", { controlTiles: ["mic", "dnd"] })} />);
    const [html, count] = [document.body.innerHTML.replace(/_r_\w+_|«\w+»/g, ""), tiles()];
    expect(count).toBe(2);
    cleanup();
    await render(<WidgetContent widget={widget("controls", { controlTiles: ["mic", "hdr", "dnd"] })} />);
    expect(tiles()).toBe(2);
    expect(document.body.innerHTML.replace(/_r_\w+_|«\w+»/g, "")).toBe(html);
  });

  it.each(["panel", "remote"] as const)("say so when nothing else is chosen (%s)", async (where) => {
    role(where);
    await render(<WidgetContent widget={widget("controls", { controlTiles: ["hdr", "constructor"] })} />);
    expect(tiles()).toBe(0);
    expect(text()).toContain(sentence);
  });

  it("keep it while the other tiles are chosen anew, and never lose their last tile to it", async () => {
    const profile = start(widget("controls", { controlTiles: ["hdr", "mic", "dnd"] }));
    await render(<WidgetSettings mode="standard" pageId="p1" widget={profile.layouts.standard[0].widgets[0]} onClose={vi.fn()} onPage={vi.fn()} />);
    const chip = (name: string) => [...document.querySelectorAll<HTMLButtonElement>(".tile-chips button")].find((b) => b.textContent!.replace(/^\d+/, "") === name)!;
    // The numbers count the tiles that show.
    expect([chip("Mikro stumm").textContent, chip("Nicht stören").textContent]).toEqual(["1Mikro stumm", "2Nicht stören"]);
    await click(chip("Mikro stumm"));
    await click(chip("Nicht stören"));
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Mindestens eine Kachel bleibt.");
    await click(chip("Lautstärke"));
    await click(getByRole("button", "Fertig"));
    expect(saved()).toEqual({ controlTiles: ["hdr", "dnd", "volume"] });
  });
});

describe("a built widget with a block of a later version", () => {
  const custom = { layout: "column", blocks: [
    { id: "b1", type: "button", label: "Mikro", action: { kind: "deck", action: "micMute" } },
    { id: "b2", type: "button", label: "Bild", action: { kind: "capture", what: "screen" } },
    { id: "b3", type: "graph", label: "HDR", source: { kind: "system", field: "hdr" } },
    { id: "b4", type: "dial", label: "Regler", source: { kind: "phone", field: "battery" } },
  ] } as unknown as CustomWidget;

  it("shows the sentence there, and only the other block is a button", async () => {
    await render(<CustomWidgetView custom={custom} />);
    expect([...document.querySelectorAll(".cw-block")].map((block) => block.textContent)).toEqual(["Mikro", `Bild${sentence}`, `HDR${sentence}`, `Regler${sentence}`]);
    expect(allByRole("button").map((b) => b.textContent)).toEqual(["Mikro"]);
    await click(document.querySelectorAll(".cw-block")[1]);
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
    await click(getByRole("button", "Mikro"));
    expect(fakeDeck.actions.run.mock.calls.map(([method, step]) => [method, (step as { type: string }).type])).toEqual([["shortcut.run", "mic"]]);
    setLanguage("en");
    cleanup();
    await render(<CustomWidgetView custom={custom} />);
    expect(text()).toContain("Needs a newer EmberDeck.");
  });

  it("shows a sign instead of cut words on a small card, with the name where it stands whole", async () => {
    const only = (label = "Bild") => ({ ...custom, blocks: [{ ...custom.blocks[1]!, label }] });
    const card = async (width: number, height: number, label?: string) => {
      cleanup();
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
      await render(<CustomWidgetView custom={only(label)} />);
      const block = document.querySelector(".cw-block")!;
      return [block.textContent, !!block.querySelector("svg"), block.getAttribute("role"), block.getAttribute("aria-label"), block.getAttribute("title")];
    };
    const all = `Bild: ${sentence}`;
    expect(await card(320, 200)).toEqual([`Bild${sentence}`, false, null, null, null]);
    expect(await card(76, 60)).toEqual(["Bild", true, "img", all, all]);
    expect(await card(60, 30)).toEqual(["", true, "img", all, all]);
    expect(await card(102, 210, "Arbeitszimmerbeleuchtung")).toEqual([sentence, false, null, null, `Arbeitszimmerbeleuchtung: ${sentence}`]);
  });

  it("shows it on a device, too, which gets nothing but the block's name", async () => {
    const sent: unknown[] = [];
    role("remote", (message) => { sent.push(message); });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(240);
    // As the host projects it (RemoteProjection.Launch.cs).
    await render(<WidgetContent widget={widget("custom", { custom: { layout: "column", blocks: [{ id: "b1", type: "text", label: "Hinweis", text: "Hallo" }, { id: "b2", type: "newer", label: "Bild" }] } })} />);
    expect(text()).toContain(`Bild${sentence}`);
    for (const button of document.querySelectorAll("button")) await click(button);
    expect(JSON.stringify(sent)).not.toContain("custom.run");
  });

  it("is listed in the preview of a file before it is loaded", async () => {
    const checked = checkWidgetImport({ name: "Neu", custom: { ...custom, blocks: [...custom.blocks, { id: "b5", type: "button", label: "Umschalten", action: { kind: "deck", action: "hdrToggle" }, source: { kind: "constructor", field: "find" } }] } }, { shortcuts: [], audioProfiles: [] });
    if (!checked.ok) throw new Error(checked.reason);
    await render(<WidgetImportPreview widget={checked.widget} onCancel={vi.fn()} onLoad={vi.fn()} />);
    const lists = [...document.querySelectorAll(".import-preview ul")].map((ul) => [...ul.children].map((li) => li.textContent!.trim()));
    expect(lists[0]).toContain(`${sentence} „Regler“`);
    expect(lists[1]).toEqual([`${sentence} (system: hdr)`, `${sentence} (phone: battery)`, `${sentence} (constructor: find)`]);
    expect(lists[2].slice(1)).toEqual([`Knopf „Bild“ · tippen: ${sentence} (capture)`, `Knopf „Umschalten“ · tippen: ${sentence} (deck: hdrToggle)`]);
  });
});

describe("the runner of every action", () => {
  // Cards and widgets do not hand it such an action today; whoever calls it next may.
  it("runs none of a later version, not even in part", async () => {
    const Run = ({ action }: { action: unknown }) => { const execute = useActionRunner(); return <button onClick={() => execute(action as never, "x", "Demo")}>los</button>; };
    const tap = async (action: unknown) => { await render(<Run action={action} />); await click(getByRole("button", "los")); cleanup(); };
    for (const action of [{ kind: "capture" }, { kind: "deck", action: "hdrToggle" }, { kind: "power", action: "hybridSleep" }, { kind: "power", action: "constructor" }]) await tap(action);
    expect([fakeDeck.actions.run.mock.calls, fakeDeck.actions.toast.mock.calls]).toEqual([[], []]);
    // The same with known ones, so the test would notice.
    for (const action of [{ kind: "deck", action: "dnd" }, { kind: "power", action: "sleep" }]) await tap(action);
    expect(fakeDeck.actions.run.mock.calls).toEqual([["shortcut.run", { type: "dnd", target: "deck", value: "toggle", id: "x", label: "Demo" }], ["shortcut.run", { type: "power", target: "sleep", id: "x", label: "Demo" }]]);
  });
});

describe("a long press of a later version", () => {
  it("does what a card without one does", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const vibrate = vi.fn();
    Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
    const hold = async (longPress: unknown) => {
      const profile = start(widget("clock", longPress ? { longPress } : {}));
      await render(<WidgetGrid page={profile.layouts.standard[0]} editing={false} gap={12} columns={12} orientation="landscape" onLayout={vi.fn()} onConfigure={vi.fn()} onOpenWidget={vi.fn()} />);
      const card = document.querySelector("[gs-id]")!, menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      await act(async () => { card.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); vi.advanceTimersByTime(700); });
      await act(async () => { card.dispatchEvent(menu); });
      const seen = [vibrate.mock.calls.length, fakeDeck.actions.run.mock.calls.length, menu.defaultPrevented];
      cleanup(); vibrate.mockClear();
      return seen;
    };
    const none = await hold(undefined);
    expect(none).toEqual([0, 0, false]);
    expect(await hold({ kind: "capture", what: "screen" })).toEqual(none);
    expect(await hold({ kind: "deck", action: "hdrToggle" })).toEqual(none);
    expect(await hold({ kind: "deck", action: "micMute" })).toEqual([1, 1, true]);
  });

  it("stands in the picker as what it is and gives way only to another choice", async () => {
    const onChange = vi.fn();
    for (const value of [{ kind: "capture" }, { kind: "deck", action: "hdrToggle" }, { kind: "power", action: "hybridSleep" }]) {
      cleanup();
      await render(<ActionPicker label="Lang drücken" value={value as never} onChange={onChange} />);
      const selects = [...document.querySelectorAll("select")];
      expect(selects).toHaveLength(1);
      expect(selects[0].selectedOptions[0].textContent).toBe(sentence);
    }
    expect(onChange).not.toHaveBeenCalled();
    cleanup();
    await render(<ActionPicker label="Lang drücken" value={{ kind: "deck", action: "dnd" }} onChange={onChange} />);
    expect(text()).not.toContain(sentence);
  });
});

describe("a hotkey for an action of a later version", () => {
  it("is listed with the sentence and its keys, stays while others change, and can be removed", async () => {
    const profile = defaultProfile();
    profile.settings.hotkeys = { enabled: true, bindings: { micMute: "Ctrl+Alt+Shift+M", hdrToggle: "Ctrl+Alt+F9" } as never };
    fakeDeck.reset({ profile });
    await render(<HotkeySettings />);
    const row = [...document.querySelectorAll(".hotkey-row")].at(-1)!;
    expect(row.textContent).toBe(`${sentence}Strg + Alt + F9`);
    await click(getByRole("switch", "Tastenkürzel aktiv"));
    await click(getByRole("button", "Mikro stumm entfernen"));
    expect(fakeDeck.profile.settings.hotkeys).toEqual({ enabled: false, bindings: { hdrToggle: "Ctrl+Alt+F9" } });
    await click(getByRole("button", "Strg + Alt + F9 entfernen"));
    expect(fakeDeck.profile.settings.hotkeys!.bindings).toEqual({});
    expect(text()).not.toContain(sentence);
  });
});

describe("a shortcut of a later version", () => {
  const newer = [{ id: "s1", label: "Beamen", type: "teleport", target: "all", value: "toggle" }, { id: "s2", label: "Ruhe", type: "relax" },
    { id: "s3", label: "Abend", type: "app", target: "", steps: [{ type: "url", target: "https://example.com/" }, { type: "dim", target: "time", value: 2 }] }] as unknown as Shortcut[];
  beforeEach(() => { const profile = defaultProfile(); profile.shortcuts = structuredClone(newer); fakeDeck.reset({ profile }); });

  it("keeps its tile; the host answers the tap", async () => {
    await render(<WidgetContent widget={widget("shortcuts", {})} />);
    await click(getByRole("button", "Ruhe"));
    expect(fakeDeck.actions.run).toHaveBeenCalledExactlyOnceWith("shortcut.run", newer[1]);
  });
});

describe("a long press that starts a shortcut", () => {
  const offered = () => [...document.querySelectorAll('select[aria-label="Shortcut"] option')].map((o) => o.textContent);
  beforeEach(() => { const profile = defaultProfile(); profile.shortcuts = [{ id: "own", label: "Nur im Programm", type: "hotkey", target: "CTRL+K", own: true }, { id: "s", label: "Karte", type: "url", target: "https://example.com/" }]; fakeDeck.reset({ profile }); });
  it("offers none that belongs to one place only: a switched-off program leaves no trace", async () => {
    const chosen = vi.fn();
    await render(<ActionPicker label="Lang" value={{ kind: "shortcut", id: "s" }} onChange={chosen} />);
    expect(offered()).toEqual(["Karte"]);
    cleanup();
    await render(<ActionPicker label="Lang" onChange={chosen} />);
    const kind = document.querySelector<HTMLSelectElement>('select[aria-label="Lang"]')!;
    await act(async () => { kind.value = "shortcut"; kind.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(chosen).toHaveBeenLastCalledWith({ kind: "shortcut", id: "s" });
  });
  it("keeps one that was chosen before in sight", async () => {
    await render(<ActionPicker label="Lang" value={{ kind: "shortcut", id: "own" }} onChange={vi.fn()} />);
    expect(offered()).toEqual(["Nur im Programm", "Karte"]);
  });
});

describe("a long press that switches something at home", () => {
  const home = [{ id: "climate.demo", domain: "climate", state: "heat", name: "Heizung" }, { id: "light.demo", domain: "light", state: "on", name: "Lampe" }] as unknown as Snapshot["haControls"];
  const offered = () => [...document.querySelectorAll('select[aria-label="Entität"] option')].map((o) => o.textContent), kind = () => document.querySelector<HTMLSelectElement>('select[aria-label="Lang"]')!;
  beforeEach(() => fakeDeck.reset({ snapshot: { ...emptySnapshot, haStatus: "Verbunden", haControls: home } }));
  it("offers no thermostat, and begins with something that can be switched", async () => {
    const chosen = vi.fn();
    await render(<ActionPicker label="Lang" value={{ kind: "ha", entity: "light.demo" }} onChange={chosen} />);
    expect(offered()).toEqual(["Lampe"]);
    await act(async () => { kind().value = "url"; kind().dispatchEvent(new Event("change", { bubbles: true })); kind().value = "ha"; kind().dispatchEvent(new Event("change", { bubbles: true })); });
    expect(chosen).toHaveBeenLastCalledWith({ kind: "ha", entity: "light.demo" });
  });
  it("keeps one that was chosen before in sight", async () => {
    await render(<ActionPicker label="Lang" value={{ kind: "ha", entity: "climate.demo" }} onChange={vi.fn()} />);
    expect(offered()).toEqual(["Heizung", "Lampe"]);
  });
});
