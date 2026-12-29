// The buttons of a shortcuts card: a card without a choice of its own looks as before, the first change gives it one, no other
// card changes with it, and nothing that is still needed anywhere goes.
import { describe, expect, it } from "vitest";
import { defaultProfile, newWidget, validateProfile } from "../../profile";
import { cardShortcuts, maxOnCard, maxShortcuts } from "../../shortcutCards";
import { showing } from "./shows";
import type { Profile, Shortcut, WidgetConfig } from "../../types";
import { addShortcut, changeShortcut, copyShortcut, hasRoom, moveShortcut, placesOf, removeShortcut, showShortcut, type Draft } from "./shortcutDoc";

const page = (id: string, more: Partial<Shortcut> = {}): Shortcut => ({ id, label: id.toUpperCase(), type: "url", target: `https://example.com/${id}`, ...more });
/** A profile with these cards of shortcuts; the first one is the one that is changed. */
function start(shortcuts: Shortcut[], ...cards: WidgetConfig[]): Draft {
  const profile: Profile = { ...defaultProfile(), shortcuts };
  profile.layouts.standard = [{ id: "p", name: "Start", widgets: cards.map((config, i) => ({ ...newWidget("shortcuts"), id: `card${i}`, x: i * 3, y: 0, w: 3, h: 2, config })) }];
  return of(profile);
}
const of = (profile: Profile): Draft => ({ profile, config: profile.layouts.standard[0]!.widgets[0]!.config });
const ids = ({ profile }: Draft, card = 0) => cardShortcuts(profile.shortcuts, profile.layouts.standard[0]!.widgets[card]!.config).map(({ id }) => id).join("");
const entries = ({ profile }: Draft) => profile.shortcuts.map(({ id }) => id).join("");
const abc = () => [page("a", { group: "Work" }), page("b"), page("c", { group: "Work" })];

describe("a card without a choice of its own", () => {
  it("shows its group, or all, but none that belongs to one place only", () => {
    const draft = start([...abc(), page("x", { own: true })], {}, { shortcutGroup: "Work" }, { shortcutIds: ["c", "x", "gone", "a"] }, { shortcutIds: [] });
    expect([0, 1, 2, 3].map((card) => ids(draft, card))).toEqual(["abc", "ac", "cxa", ""]);
  });
});

describe("the first change of which buttons it shows, or of their order", () => {
  it.each<[string, (draft: Draft) => void, string]>([
    ["add", (draft) => addShortcut(draft, page("n")), "abcn"], ["add at a place", (draft) => addShortcut(draft, page("n"), 1), "anbc"],
    ["move", (draft) => moveShortcut(draft, "a", 2), "bca"], ["remove", (draft) => removeShortcut(draft, "b"), "ac"], ["copy", (draft) => copyShortcut(draft, "a", "n"), "anbc"],
  ])("gives it a choice of its own: %s", (_name, change, expected) => {
    const draft = start(abc(), {}, { shortcutGroup: "Work" });
    change(draft);
    expect(ids(draft)).toBe(expected);
    expect(draft.config.shortcutIds).toHaveLength(expected.length);
    expect(() => validateProfile(draft.profile)).not.toThrow();
  });
  it("changes no other card that has its own choice or a group", () => {
    const draft = start(abc(), {}, { shortcutGroup: "Work" }, { shortcutIds: ["b", "a"] });
    addShortcut(draft, page("n"));
    moveShortcut(draft, "c", 0);
    removeShortcut(draft, "a");
    expect([ids(draft), ids(draft, 1), ids(draft, 2)]).toEqual(["cbn", "ac", "ba"]);
  });
  it("keeps the group for an older EmberDeck, and a new button gets it", () => {
    const draft = start(abc(), { shortcutGroup: "Work" });
    addShortcut(draft, page("n"));
    expect([ids(draft), draft.config.shortcutGroup, draft.profile.shortcuts.at(-1)!.group]).toEqual(["acn", "Work", "Work"]);
  });
});

describe("a new button on one card", () => {
  const card = (id: string, config: WidgetConfig = {}) => ({ ...newWidget("shortcuts"), id, config }), web = (id: string, over: Partial<Shortcut> = {}): Shortcut => ({ id, label: id, type: "url", target: "https://example.com/", ...over });
  const profileOf = () => { const p = defaultProfile(); p.shortcuts = [web("a"), web("b", { group: "g" })]; p.layouts.standard = [{ id: "p", name: "P", widgets: [card("here"), card("usual"), card("all", { shortcutShows: "all" }), card("group", { shortcutGroup: "g" }), card("own", { shortcutIds: ["b"] })] }]; return p; };
  const shows = (p: Profile) => Object.fromEntries(p.layouts.standard[0]!.widgets.map(({ id, config }) => [id, cardShortcuts(p.shortcuts, config).map((one) => one.id).join("")]));
  it("leaves the others as they are; only one that shows all on purpose gets it", () => {
    const p = profileOf(), before = shows(p);
    addShortcut({ profile: p, config: p.layouts.standard[0]!.widgets[0]!.config }, web("n"));
    expect(shows(p)).toEqual({ ...before, here: "abn", all: "abn" });
    expect(() => validateProfile({ ...p, layouts: { ...p.layouts, standard: p.layouts.standard[0]!.widgets.map((one, i) => ({ id: `p${i}`, name: "P", widgets: [one] })) } })).not.toThrow();
  });
  it("on the card that shows all on purpose, it goes on doing that", () => {
    const p = profileOf(), config = p.layouts.standard[0]!.widgets[2]!.config;
    addShortcut({ profile: p, config }, web("n"));
    expect([config, shows(p)]).toEqual([{ shortcutShows: "all" }, { here: "ab", usual: "ab", all: "abn", group: "b", own: "b" }]);
    moveShortcut({ profile: p, config }, "n", 0);
    expect(config).toEqual({ shortcutIds: ["n", "a", "b"] });
  });
  it("on a device's own copy, the PC's card stays as well", () => {
    const p = profileOf();
    addShortcut({ profile: p, config: {} }, web("n"));
    expect(shows(p)).toMatchObject({ here: "ab", usual: "ab" });
  });
  it("one that belongs to one place only touches no card", () => {
    const p = profileOf();
    addShortcut({ profile: p, config: p.layouts.standard[0]!.widgets[0]!.config }, web("n", { own: true }));
    expect(p.layouts.standard[0]!.widgets[1]!.config).toEqual({});
  });
  it("switching to all or a group and back brings the own choice back", () => {
    const p = profileOf(), own = { shortcutIds: ["b"] }, all = showing(own, p.shortcuts, { group: undefined }), group = showing(own, p.shortcuts, { group: "g" });
    expect([cardShortcuts(p.shortcuts, all).length, showing(all, p.shortcuts, { own: true }), cardShortcuts(p.shortcuts, group).length, showing(group, p.shortcuts, { own: true }).shortcutIds]).toEqual([2, { shortcutIds: ["b"], shortcutGroup: undefined }, 1, ["b"]]);
    expect(showing({}, p.shortcuts, { own: true })).toEqual({ shortcutIds: ["a", "b"] });
  });
});

describe("removing a button", () => {
  it("takes the entry away when it stands nowhere else", () => {
    const draft = start(abc(), {});
    removeShortcut(draft, "b");
    expect(entries(draft)).toBe("ac");
  });
  it.each<[string, (draft: Draft) => void]>([
    ["on a card with its own choice", ({ profile }) => { profile.layouts.standard[0]!.widgets[1]!.config = { shortcutIds: ["b"] }; }],
    ["on a card that shows all", () => undefined],
    ["on a page for a program", ({ profile }) => { profile.layouts.standard[0]!.widgets[1]!.config = { shortcutIds: [], programs: [{ exe: "demo", name: "Demo", shortcuts: ["b"] }] }; }],
    ["behind a button of an own widget", ({ profile }) => { profile.layouts.standard[0]!.widgets[1]!.config = { custom: { layout: "row", blocks: [{ id: "x", type: "button", action: { kind: "shortcut", id: "b" } }] }, shortcutIds: [] }; }],
    ["behind the long press of a card", ({ profile }) => { profile.layouts.standard[0]!.widgets[1]!.config = { longPress: { kind: "shortcut", id: "b" }, shortcutIds: [] }; }],
    ["in a template of the person's own", ({ profile }) => { profile.layouts.standard[0]!.widgets.pop(); profile.settings.widgetTemplates = [{ id: "t", name: "T", custom: { layout: "row", blocks: [{ id: "x", type: "button", longAction: { kind: "shortcut", id: "b" } }] } }]; }],
    ["on a phone's own page", ({ profile }) => { const own = structuredClone(profile.layouts.standard[0]!); profile.layouts.standard[0]!.widgets.pop(); own.widgets = [{ ...own.widgets[1]!, config: { shortcutIds: ["b"] } }]; profile.deviceLayouts = [{ deviceId: "d1", mode: "custom", form: "phone", pages: [own] } as never]; }],
  ])("keeps the entry while it stands %s", (_where, put) => {
    const draft = start(abc(), {}, {});
    put(draft);
    removeShortcut(draft, "b");
    expect([ids(draft), entries(draft)]).toEqual(["ac", "abc"]);
  });
  it("does nothing for one that is not on the card", () => {
    const draft = start(abc(), { shortcutIds: ["a"] });
    removeShortcut(draft, "b");
    expect([ids(draft), entries(draft)]).toEqual(["a", "abc"]);
  });
});

it("says where a button stands", () => {
  const draft = start(abc(), {}, { shortcutGroup: "Work" }, { shortcutIds: ["b"], longPress: { kind: "shortcut", id: "a" }, programs: [{ exe: "demo", name: "Demo", shortcuts: ["a", "c"] }] });
  expect([placesOf(draft.profile, "a"), placesOf(draft.profile, "b"), placesOf(draft.profile, "gone")]).toEqual([{ cards: 2, programs: 1, actions: 1 }, { cards: 2, programs: 0, actions: 0 }, { cards: 0, programs: 0, actions: 0 }]);
});
it("shows one that is there already, once", () => {
  const draft = start(abc(), { shortcutIds: ["a"] });
  showShortcut(draft, "c");
  showShortcut(draft, "a", 0);
  expect([ids(draft), entries(draft)]).toEqual(["ac", "abc"]);
});
it("knows when there is no room", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => page(`s${i}`));
  expect([hasRoom(start(many(3), {})), hasRoom(start(many(maxOnCard), {})), hasRoom(start(many(maxOnCard), { shortcutIds: ["s1"] })), hasRoom(start(many(maxShortcuts), { shortcutIds: ["s1"] }))]).toEqual([true, false, true, false]);
  expect(() => validateProfile(start(many(maxShortcuts), { shortcutIds: many(maxOnCard).map(({ id }) => id) }).profile)).not.toThrow();
});

describe("a card that shows more than one can hold with a choice of its own", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i): Shortcut => ({ id: `s${i}`, label: `Seite ${i}`, type: "url", target: "https://example.com/" }));
  it("keeps the first hundred; nothing is lost, and the one that was meant is", () => {
    for (const [act, ids] of [[(d: Draft) => removeShortcut(d, "s150"), 100], [(d: Draft) => moveShortcut(d, "s150", 0), 100], [(d: Draft) => removeShortcut(d, "s3"), 100]] as const) {
      const draft: Draft = { profile: { ...defaultProfile(), shortcuts: many(250) }, config: {} };
      act(draft);
      expect(draft.config.shortcutIds).toHaveLength(ids);
      expect(() => validateProfile({ ...draft.profile, layouts: { ...draft.profile.layouts, standard: [{ id: "p", name: "P", widgets: [{ ...newWidget("shortcuts"), id: "w", config: draft.config }] }] } })).not.toThrow();
      expect(draft.profile.shortcuts.length).toBeGreaterThanOrEqual(249);
    }
    const draft: Draft = { profile: { ...defaultProfile(), shortcuts: many(250) }, config: {} };
    moveShortcut(draft, "s150", 0);
    expect(draft.config.shortcutIds![0]).toBe("s150");
  });
  it("one that stands on a page nobody sees just now stays when it leaves its card", () => {
    const profile = defaultProfile(), card = (id: string, ids: string[]) => ({ ...newWidget("shortcuts"), id, config: { shortcutIds: ids } });
    profile.shortcuts = many(2);
    profile.layouts.standard = [{ id: "p", name: "P", widgets: [card("w", ["s0", "s1"])] }];
    profile.deviceLayouts = [{ id: "d", name: "Handy", form: "phone", mode: "auto", pages: [{ id: "x", name: "X", widgets: [card("y", ["s0"])] }] }] as unknown as typeof profile.deviceLayouts;
    const draft: Draft = { profile, config: profile.layouts.standard[0]!.widgets[0]!.config };
    removeShortcut(draft, "s0");
    removeShortcut(draft, "s1");
    expect(profile.shortcuts.map(({ id }) => id)).toEqual(["s0"]);
  });
});

describe("changing a button", () => {
  const foreign = (id: string) => page(id, { confirm: true, imported: true });
  it("changes it on every card, and leaves alone what the editor does not know", () => {
    const strange = { ...page("a"), later: { deep: 1 } } as Shortcut, draft = start([strange, page("b")], {}, { shortcutIds: ["a"] }), before = structuredClone(draft.profile);
    changeShortcut(draft.profile, before, "a", (one) => ({ ...one, label: "Neu" }));
    expect(draft.profile.shortcuts).toEqual([{ ...strange, label: "Neu" }, page("b")]);
  });
  it("a new name or symbol is no yes to what came from a file; something else to do makes it the person's own", () => {
    const draft = start([foreign("a"), foreign("b")], {}), before = structuredClone(draft.profile);
    changeShortcut(draft.profile, before, "a", (one) => ({ ...one, label: "Neu", sign: "star" }));
    changeShortcut(draft.profile, before, "b", (one) => ({ ...one, target: "https://example.org/" }));
    expect(draft.profile.shortcuts.map(({ confirm, imported }) => [confirm, imported])).toEqual([[true, true], [undefined, undefined]]);
  });
  it("a foreign step put into an own shortcut stays foreign there", () => {
    const draft = start([page("a"), foreign("b")], {}), before = structuredClone(draft.profile);
    changeShortcut(draft.profile, before, "a", ({ target, ...one }) => ({ ...one, type: "app", target: "", steps: [{ type: "url", target }, { type: "url", target: "https://example.com/b", confirm: true, imported: true }] }));
    expect(draft.profile.shortcuts[0]!.steps).toEqual([{ type: "url", target: "https://example.com/a" }, { type: "url", target: "https://example.com/b", confirm: true, imported: true }]);
    expect(draft.profile.shortcuts[0]!.imported).toBeUndefined();
  });
  it("a copy takes its marks along", () => {
    const draft = start([foreign("a")], {});
    copyShortcut(draft, "a", "n");
    expect(draft.profile.shortcuts.at(-1)).toEqual({ ...foreign("a"), id: "n" });
  });
});
