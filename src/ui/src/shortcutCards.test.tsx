// Which shortcuts a card shows, in the card, in the dialog behind "Alle" and on a phone; the symbol a person chose; and that the
// profile keeps what belongs to it. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { defaultProfile, newWidget, repairProfile, validateProfile } from "./profile";
import { shareableProfile } from "./profileShare";
import { allByRole, cleanup, nameOf, render, settle } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import { setTransport } from "./transport";
import type { Profile, Shortcut, WidgetConfig } from "./types";
import { ShortcutsWidget } from "./widgets/Shortcuts";

const one = (id: string, more: Partial<Shortcut> = {}): Shortcut => ({ id, label: `Knopf ${id}`, type: "url", target: "https://example.com/", ...more });
const list = [one("a", { group: "Work" }), one("b", { sign: "star" }), one("x", { own: true, sign: "micOff" }), one("c", { group: "Work" })];
const profile = (shortcuts: Shortcut[], config: WidgetConfig = {}): Profile => { const p = { ...defaultProfile(), shortcuts: structuredClone(shortcuts) }; p.layouts.standard = [{ id: "p", name: "Start", widgets: [{ ...newWidget("shortcuts"), id: "w", config }] }]; return p; };
const names = () => allByRole("button").filter((b) => b.dataset.id).map((b) => b.dataset.id).join("");
const role = (name: "panel" | "remote") => setTransport({ kind: name === "remote" ? "socket" : "webview", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: () => () => undefined }, name);

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
  fakeDeck.reset({ profile: profile(list) });
});
afterEach(() => { cleanup(); role("panel"); vi.restoreAllMocks(); });

describe.each([["on the card", false], ["behind „Alle“", true]] as const)("the shortcuts %s", (_where, expanded) => {
  it.each<[string, WidgetConfig, string]>([["its own choice, in its order", { shortcutIds: ["c", "x", "gone", "a"], shortcutGroup: "Work" }, "cxa"], ["its group", { shortcutGroup: "Work" }, "ac"], ["all but those of one place only", {}, "abc"]])("are %s", async (_what, config, expected) => {
    await render(<ShortcutsWidget expanded={expanded} config={config} />);
    expect(names()).toBe(expected);
  });
});
it("are the same on a phone", async () => {
  role("remote");
  await render(<ShortcutsWidget config={{ shortcutIds: ["c", "x"] }} />);
  await settle();
  expect(names()).toBe("cx");
});
it("a button carries the symbol the person chose; without one, or with one this version does not know, it looks as before", async () => {
  fakeDeck.reset({ profile: profile([one("a"), one("b", { sign: "star" }), one("c", { sign: "hologram" }), one("d", { sign: "star", icon: "data:image/png;base64,AA==" })]) });
  await render(<ShortcutsWidget config={{}} />);
  await settle();
  const drawn = allByRole("button").map((b) => b.querySelector("img") ? "picture" : [...b.querySelector("svg")!.classList].find((name) => name.startsWith("lucide-")));
  expect(drawn).toEqual(["lucide-external-link", "lucide-star", "lucide-external-link", "picture"]);
  expect(allByRole("button").map(nameOf)).toEqual(["Knopf a", "Knopf b", "Knopf c", "Knopf d"]);
});

describe("the profile", () => {
  it("takes a card's own choice, a symbol and an entry of one place only", () => {
    const p = profile(list, { shortcutIds: ["a", "x"] });
    expect(validateProfile(p)).toEqual(p);
  });
  it.each<[string, (p: Profile) => void]>([
    ["a choice on another kind of card", (p) => { p.layouts.standard[0]!.widgets[0]!.kind = "clock"; }], ["a choice that is no list", (p) => { Object.assign(p.layouts.standard[0]!.widgets[0]!.config, { shortcutIds: "a" }); }],
    ["too many", (p) => { p.layouts.standard[0]!.widgets[0]!.config.shortcutIds = Array.from({ length: 101 }, (_, i) => `s${i}`); }], ["a symbol that is no name", (p) => { p.shortcuts[0]!.sign = "../x"; }], ["own that is no yes", (p) => { Object.assign(p.shortcuts[0]!, { own: "yes" }); }],
  ])("refuses %s", (_what, spoil) => {
    const p = profile(list, { shortcutIds: ["a"] });
    spoil(p);
    expect(() => validateProfile(p)).toThrow();
  });
  it("loses only the wrong field when it is repaired, never the button", () => {
    const p = profile([one("a", { sign: "../x" }), one("b", { own: 1 as never })]);
    expect(repairProfile(p).profile.shortcuts).toEqual([one("a"), one("b")]);
  });
  it("for sharing keeps symbol and choice, also the symbol and the words of a widget's button", () => {
    const p = profile([one("a", { sign: "star", own: true })], { shortcutIds: ["a"] });
    p.layouts.standard[0]!.widgets.push({ ...newWidget("custom"), id: "c", x: 4, config: { custom: { layout: "row", blocks: [{ id: "b", type: "button", label: "Mikro", sign: "micOff", word: true, action: { kind: "deck", action: "micMute" } }] } } });
    const shared = shareableProfile(p);
    expect(shared.shortcuts).toEqual([{ ...one("a", { sign: "star", own: true }), target: "" }]);
    expect([shared.layouts.standard[0]!.widgets[0]!.config.shortcutIds, shared.layouts.standard[0]!.widgets[1]!.config.custom!.blocks[0]]).toEqual([["a"], p.layouts.standard[0]!.widgets[1]!.config.custom!.blocks[0]]);
  });
});
