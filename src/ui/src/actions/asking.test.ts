// The interface's marks of what came from somebody else's file (asking.ts), and the switch "Jedes Mal fragen". What they mean for a
// start is decided and tested in the host (StepAskTests.cs); here: who gets a mark, who keeps it, who loses it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Action } from "../custom";
import { hotkeyActions } from "../hotkeys";
import { defaultProfile, validateProfile } from "../profile";
import type { Shortcut } from "../types";
import { actionsOf, buttonsOf, type Button } from "./actionsOf";
import { agree, cameFromFile, everyTime, keepForeign, markForeign, markForeignAction, ownWork, setEveryTime, type Asking } from "./asking";
import { asksOnce } from "./catalogue";
import { fromAction, fromDeckAction } from "./fromAction";
import { stepProblem, type StepFields } from "./stepCheck";

const cases = JSON.parse(readFileSync(join(__dirname, "../../../../tests/step-cases.json"), "utf8")) as { valid: StepFields[]; actions: { action: Action; step: StepFields | null }[] };
const next: StepFields = { type: "media", target: "next" }, keys: StepFields = { type: "hotkey", target: "CTRL+T" }, script: StepFields = { type: "script", target: "C:\\Tools\\a.cmd" };
const chain = (...steps: StepFields[]): Asking => ({ id: "c", type: "app", target: "", steps: structuredClone(steps) });
const single = (step: StepFields): Asking => ({ id: "s", ...step });
const nobody = ownWork([]);
const foreign = (entry: Asking, own = nobody) => { const taken = structuredClone(entry); markForeign(taken, own); return taken; };

describe("an action of a built widget", () => {
  it.each(cases.actions.map((c) => [JSON.stringify(c.action), c] as const))("%s is the step the host runs it as", (_, { action, step }) => {
    expect(fromAction(action) ?? null).toEqual(step);
    if (step) expect(stepProblem(step)).toBeNull();
  });
  it("knows every action of a keyboard shortcut", () => {
    expect(cases.actions.flatMap(({ action }) => action.kind === "deck" ? [action.action] : []).sort()).toEqual(Object.keys(hotkeyActions).sort());
    for (const { action, step } of cases.actions) if (action.kind === "deck") expect(fromDeckAction(action.action)).toEqual(step);
  });
});

describe("the switch", () => {
  it("is off for everything new, and on only when the person wants it", () => {
    for (const step of cases.valid) expect(everyTime(single({ ...step, confirm: undefined })), JSON.stringify(step)).toBe(false);
    const entry = single(script);
    setEveryTime(entry, true);
    expect([entry.confirm, entry.imported, everyTime(entry)]).toEqual([true, undefined, true]);
    setEveryTime(entry, false);
    expect(entry).toEqual(single(script));
  });
  it("says nothing about where the entry came from", () => {
    const entry = foreign(single(script));
    expect([everyTime(entry), cameFromFile(entry), asksOnce(entry)]).toEqual([false, true, true]);
    setEveryTime(entry, true);
    expect([everyTime(entry), cameFromFile(entry), entry.confirm]).toEqual([true, true, true]);
    setEveryTime(entry, false);
    expect(entry).toEqual(foreign(single(script)));
  });
  it("goes off for the steps, too, and leaves a step's origin", () => {
    const entry = chain({ ...keys, confirm: true }, { ...script, imported: true });
    expect(everyTime(entry)).toBe(true);
    setEveryTime(entry, false);
    expect(everyTime(entry)).toBe(false);
    expect(entry.steps).toEqual([keys, { ...script, imported: true }]);
  });
});

describe("taking over a file", () => {
  it("marks every kind, alone and as a step, whatever marks the file brings", () => {
    for (const step of cases.valid)
      for (const brought of [{}, { confirm: false }, { imported: false }, { confirm: true }, { imported: "always" }, { imported: "" }]) {
        const plain = { ...step, confirm: undefined, ...brought } as StepFields;
        expect(foreign(single(plain)), JSON.stringify(plain)).toMatchObject({ confirm: true, imported: true });
        const taken = foreign(chain(next, plain));
        expect(taken).toMatchObject({ confirm: true, imported: true, steps: [{ imported: true }, { imported: true }] });
        expect(everyTime(taken)).toBe(false);
      }
  });
  it("leaves what the person has already, but not what only an earlier import or an old mark put there", () => {
    const own = ownWork([single(script), chain(next, keys)]);
    expect(foreign(single(script), own)).toEqual(single(script));
    expect(foreign(chain(next, keys), own)).toEqual(chain(next, keys));
    // The same steps in another order or combination are the stranger's work: the whole and each step, whatever the person has.
    for (const other of [chain(keys, script), chain(keys, next), chain(next, keys, script), chain(next, keys, { type: "wait", target: "time", value: 1 }), chain(keys, { type: "url", target: "https://example.com/" })]) {
      const taken = foreign(other, own);
      expect(taken, JSON.stringify(other)).toMatchObject({ confirm: true, imported: true });
      expect(taken.steps!.every((step) => step.imported === true && step.confirm === true)).toBe(true);
    }
    // A chain of one step is that step.
    expect(foreign(chain(script), own)).toEqual(chain(script));
    for (const there of [foreign(single(script)), { ...single(script), confirm: true }, foreign(chain(script)), { ...chain(script), confirm: true }, chain({ ...script, imported: true })])
      expect(cameFromFile(foreign(single(script), ownWork([there]))), JSON.stringify(there)).toBe(true);
    // What this version cannot read is never the person's own: it can differ in what is not understood here.
    for (const newer of [{ type: "teleport", target: "x" }, { type: "power", target: "hybridSleep" }, { type: "file", target: "C:\\Texts\\plan.docm" }, { type: "volume", target: "output", value: "loud" }])
      for (const entry of [single(newer), chain(newer, keys)]) expect(foreign(entry, ownWork([entry])), JSON.stringify(entry)).toMatchObject({ confirm: true, imported: true });
    expect(foreign(single({ type: "system", target: "audio" }), ownWork([single({ type: "system", target: "audio" })]))).toEqual(single({ type: "system", target: "audio" }));
    // Arguments of a kind that has none do nothing; those of a program do.
    expect(cameFromFile(foreign(single({ ...keys, arguments: "x" }), own))).toBe(false);
    expect(cameFromFile(foreign(single({ ...script, arguments: "x" }), own))).toBe(true);
  });
  it("marks a widget's action like the shortcut that does the same", () => {
    const page = (): Action => ({ kind: "url", url: "https://example.com/" }), take = (action: Action, own = nobody) => { markForeignAction(action, own); return action; };
    for (const { action, step } of cases.actions) if (step) expect(take(JSON.parse(JSON.stringify(action)) as Action), JSON.stringify(action)).toMatchObject({ confirm: true, imported: true });
    expect(take({ kind: "shortcut", id: "s1" })).toEqual({ kind: "shortcut", id: "s1" });
    // One only a later version knows could do anything: marked, so that it asks there.
    for (const newer of [{ kind: "capture", what: "screen" }, { kind: "deck", action: "openNote" }, { kind: "power", action: "hybridSleep" }] as unknown as Action[])
      expect(take({ ...newer }), JSON.stringify(newer)).toEqual({ ...newer, confirm: true, imported: true });
    // Own already, as a shortcut or as a button; marked there: not.
    expect(take(page(), ownWork([single({ type: "url", target: "https://example.com/" })]))).toEqual(page());
    expect(take(page(), ownWork([], [page()]))).toEqual(page());
    expect(take(page(), ownWork([], [{ ...page(), confirm: true, imported: true } as unknown as Action]))).toMatchObject({ imported: true });
    expect(take(page(), ownWork([], [{ ...page(), confirm: true } as Action]))).toMatchObject({ confirm: true, imported: "always" });
  });
  it("finds every action of a profile", () => {
    const profile = defaultProfile(), before = actionsOf(profile).length, action = { kind: "deck", action: "lock" } as const;
    const custom = { layout: "row" as const, blocks: [{ id: "b", type: "button" as const, action, longAction: action }] };
    const widget = { id: "w", kind: "custom" as const, x: 0, y: 0, w: 3, h: 2, config: { custom, longPress: action } };
    profile.layouts.media[0].widgets.push(widget);
    profile.deviceLayouts = [{ id: "d", name: "Demo", form: "phone", mode: "custom", hidden: [], pages: [{ id: "p", name: "Start", widgets: [widget] }] }];
    profile.settings.widgetTemplates = [{ id: "t", name: "Demo", custom }];
    expect(actionsOf(profile).length - before).toBe(8);
    // Each with the id its runs go by, one at a time, as the host builds it for a device; a template runs nothing.
    expect(buttonsOf(profile).filter(({ action: found }) => found === action).map(({ id }) => id)).toEqual([undefined, undefined,
      "builder-w/long", "builder-custom:w/b/tap", "builder-custom:w/b/long", "builder-w/long", "builder-custom:w/b/tap", "builder-custom:w/b/long"]);
    const host = readFileSync(join(__dirname, "../../../EmberDeck/Services/Remote/RemoteCommands.Launch.cs"), "utf8");
    expect(host).toContain('$"custom:{Text(widget["id"])}/{blockId}/{(hold ? "long" : "tap")}"');
    expect(host).toContain('step["id"] = "builder-" + key;');
  });
  it("keeps the person's switch when their own export comes back", () => {
    const mine = { ...single(script), confirm: true };
    const back = foreign(mine, ownWork([mine]));
    expect([everyTime(back), cameFromFile(back)]).toEqual([true, true]);
    agree({ shortcuts: [back], buttons: [] }, { id: "s", steps: [script], off: false });
    expect(back).toEqual(mine);
  });
  it("loads in the version before, and asks there", () => {
    // profile.ts is still the one of 0.35.3 here; its host asks for "confirm".
    const profile = defaultProfile();
    const entries = [foreign({ ...single(script), id: "s1" }), foreign({ ...chain(keys, script), id: "c1" })];
    profile.shortcuts = entries.map((entry) => ({ label: "Demo", ...entry })) as unknown as Shortcut[];
    const loaded = validateProfile(JSON.parse(JSON.stringify(profile))).shortcuts;
    expect(loaded).toHaveLength(2);
    expect(loaded.every((s) => s.confirm === true)).toBe(true);
    // Back in this version they are still foreign, not "every time".
    expect(loaded.map((s) => [cameFromFile(s), everyTime(s)])).toEqual([[true, false], [true, false]]);
  });
});

describe("changing a foreign shortcut", () => {
  /** The profile as it is saved, with these shortcuts. */
  const saved = (...shortcuts: Asking[]) => ({ shortcuts, actions: [] as Action[] });
  it("a step or shortcut that is moved or copied stays foreign", () => {
    const list = foreign(chain(next, script)), one = foreign({ ...single(script), id: "f" });
    // Into a chain of the person's own, and into a new one.
    for (const before of [chain(keys), undefined]) {
      const mixed = { ...chain(keys, { ...script, ...list.steps![1] }), id: "own" };
      keepForeign(mixed, saved(list, ...before ? [{ ...before, id: "own" }] : []));
      expect(mixed).toEqual({ ...chain(keys, { ...script, confirm: true, imported: true }), id: "own" });
    }
    // A copy of the whole, of one action, and an action of a widget made into a shortcut.
    const copy = { ...structuredClone(list), id: "copy" }, twin = { ...structuredClone(one), id: "twin", label: "Anders" };
    keepForeign(copy, saved(list));
    expect(copy).toEqual({ ...list, id: "copy" });
    keepForeign(twin, saved(one));
    expect(twin).toMatchObject({ confirm: true, imported: true });
    const page = { kind: "url", url: "https://example.com/", confirm: true, imported: true } as unknown as Action, tile = { id: "p", ...fromAction(page)! };
    keepForeign(tile, { shortcuts: [], actions: [page] });
    expect(tile).toMatchObject({ confirm: true, imported: true });
    // Built by the person themself, without a mark: their own, even if a file brought the same (the host's list knows better).
    const mine = { ...single(script), id: "mine" };
    keepForeign(mine, saved(one));
    expect(mine).toEqual({ ...single(script), id: "mine" });
  });
  it("an own step beside a quiet one out of a file does not ask", () => {
    const tile = foreign(single(next)), mixed = { ...chain({ ...next, imported: true, confirm: true }, script), id: "s" };
    keepForeign(mixed, saved(tile));
    expect(mixed).toEqual({ ...chain({ ...next, imported: true, confirm: true }, script), id: "s" });
    expect([asksOnce(mixed), everyTime(mixed)]).toEqual([false, false]);
    expect(asksOnce({ ...mixed, steps: [next, { ...script, imported: true }] })).toBe(true);
  });
  it("a new name, symbol, order or switch is no yes", () => {
    const before = foreign(single(script)), named = { ...before, label: "Anders", icon: "x", confirm: undefined, imported: undefined } as Asking;
    keepForeign(named, saved(before));
    expect(named).toMatchObject({ confirm: true, imported: true });
    const list = foreign(chain(next, script)), turned = { ...structuredClone(list), steps: structuredClone([script, next]) };
    keepForeign(turned, saved(list));
    expect(turned).toMatchObject({ steps: [{ confirm: true, imported: true }, { confirm: true, imported: true }] });
    setEveryTime(turned, true);
    keepForeign(turned, saved(list));
    expect([everyTime(turned), cameFromFile(turned)]).toEqual([true, true]);
  });
  it("a step that does something else is the person's own, the others stay foreign", () => {
    const before = foreign(chain(keys, script)), after = structuredClone(before);
    after.steps![0].target = "CTRL+W";
    keepForeign(after, saved(before));
    // The combination is the person's now, the step that stayed is not. An older version asks for a chain with any marked step.
    expect(after).toEqual({ ...chain({ ...keys, target: "CTRL+W" }, { ...script, confirm: true, imported: true }) });
    after.steps![1].target = "C:\\Tools\\mine.cmd";
    keepForeign(after, saved(before));
    expect(after).toEqual(chain({ ...keys, target: "CTRL+W" }, { ...script, target: "C:\\Tools\\mine.cmd" }));
    // One action likewise; the switch the person had on stays.
    const one = foreign(single(script));
    setEveryTime(one, true);
    const changed = { ...one, target: "C:\\Tools\\mine.cmd" };
    keepForeign(changed, saved(one));
    expect(changed).toEqual({ ...single(script), target: "C:\\Tools\\mine.cmd", confirm: true });
  });
  it("one marked only as a whole stays foreign step by step, and an old mark stays what it is", () => {
    const before = { ...chain(keys, script), confirm: true, imported: true } as Asking, after = chain(keys, { ...script, target: "C:\\Tools\\mine.cmd" });
    keepForeign(after, saved(before));
    expect(after).toEqual(chain({ ...keys, confirm: true, imported: true }, { ...script, target: "C:\\Tools\\mine.cmd" }));
    const old = { ...single(script), confirm: true };
    const kept = structuredClone(old);
    keepForeign(kept, saved(old));
    expect(kept).toEqual(old);
    const fresh = single(script);
    keepForeign(fresh, saved());
    expect(fresh).toEqual(single(script));
  });
});

describe("a yes", () => {
  const yes = (entry: Asking, off = false, id = entry.id ?? null) => ({ id, off, steps: (entry.steps ?? [entry]).map(({ type, target, value, arguments: words, workingDirectory }) =>
    ({ type, target, ...(value === undefined ? {} : { value }), ...(words ? { arguments: words } : {}), ...(workingDirectory ? { workingDirectory } : {}) })) });
  it("lifts the origin of everything that does the same, and only that", () => {
    const one = foreign(single(script)), other = foreign(chain(script, keys)), actions = [{ kind: "url", url: "https://example.com/", confirm: true, imported: true }, { kind: "ha", entity: "light.desk", confirm: true, imported: true }] as unknown as Action[], buttons = actions.map((action) => ({ action }));
    agree({ shortcuts: [one, other], buttons }, yes(one));
    expect(one).toEqual(single(script));
    // The chain as a whole is something nobody has seen yet; in one the person built, the step is lifted.
    expect(other).toEqual(foreign(chain(script, keys)));
    const mixed = chain({ ...script, confirm: true, imported: true }, { ...keys, confirm: true, imported: true });
    agree({ shortcuts: [mixed], buttons: [] }, yes(foreign(single(script))));
    expect(mixed).toEqual(chain(script, { ...keys, confirm: true, imported: true }));
    expect(actions.every((a) => (a as { imported?: boolean }).imported)).toBe(true);
    agree({ shortcuts: [one, other], buttons }, yes(other));
    expect(other).toEqual(chain(script, keys));
    agree({ shortcuts: [], buttons }, { id: "builder-custom:w/b/tap", steps: [{ type: "url", target: "https://example.com/" }], off: false });
    expect(actions[0]).toEqual({ kind: "url", url: "https://example.com/" });
    expect(actions[1]).toMatchObject({ confirm: true, imported: true });
  });
  it("turns the switch off only with the box, and only of the shortcut or button that asked", () => {
    const steps = [{ type: "url", target: "https://example.com/" }], button = (id?: string): Button => ({ id, action: { kind: "url", url: "https://example.com/", confirm: true } });
    const mine = { ...single(script), confirm: true }, twin = { ...mine, id: "t" }, page = button("builder-custom:w/b/tap");
    const buttons = [page, button("builder-custom:w/b/long"), button("builder-custom:w2/b/tap"), button()], on = () => buttons.map(({ action }) => (action as { confirm?: boolean }).confirm === true);
    agree({ shortcuts: [mine, twin], buttons }, yes(mine));
    expect([everyTime(mine), everyTime(twin)]).toEqual([true, true]);
    agree({ shortcuts: [mine, twin], buttons }, yes(mine, true));
    expect([everyTime(mine), everyTime(twin)]).toEqual([false, true]);
    agree({ shortcuts: [mine], buttons }, { id: "s", steps, off: true });
    agree({ shortcuts: [mine], buttons }, { id: null, steps, off: true });
    agree({ shortcuts: [mine], buttons }, { id: page.id!, steps, off: false });
    expect(on()).toEqual([true, true, true, true]);
    agree({ shortcuts: [mine], buttons }, { id: page.id!, steps, off: true });
    expect(on()).toEqual([false, true, true, true]);
    expect(page.action).toEqual({ kind: "url", url: "https://example.com/" });
    // Tried out: what would end the session was left out, and the box still means this shortcut. What came from a file is no yes to that.
    const night = { ...chain(script, { type: "power", target: "sleep" }), id: "n", confirm: true }, strange = { ...foreign(chain(script, { type: "power", target: "sleep" })), id: "f", imported: "always" as const };
    agree({ shortcuts: [night, strange], buttons: [] }, { id: "n", steps: [script], off: true });
    agree({ shortcuts: [night, strange], buttons: [] }, { id: "f", steps: [script], off: true });
    expect([everyTime(night), everyTime(strange), cameFromFile(strange)]).toEqual([false, false, true]);
    // Changed while the question was open: the switch of what stands there now stays.
    const changed = { ...single(keys), confirm: true };
    agree({ shortcuts: [changed], buttons: [] }, { id: "s", steps: [script], off: true });
    expect(everyTime(changed)).toBe(true);
  });
});

describe("the calm line in the editors", () => {
  it("stands only where the file brought something that asks", () => {
    expect(asksOnce(foreign(chain(next, keys)))).toBe(true);
    expect(asksOnce(foreign(chain(next, next)))).toBe(false);
    expect(asksOnce(foreign(single({ type: "system", target: "audio" })))).toBe(false);
    expect(asksOnce(chain(script))).toBe(false);
    // What this version does not know could do anything.
    expect(asksOnce(foreign(single({ type: "teleport", target: "x" })))).toBe(true);
  });
});
