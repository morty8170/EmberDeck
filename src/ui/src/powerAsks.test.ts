// Up to 0.35 every button of an own widget and every long press of a card asked before a PC action. Now they ask only with "Jedes Mal
// fragen", so what a person has already gets that switch once (migration 14); what they build from now on does not.
import { describe, expect, it } from "vitest";
import { everyTime } from "./actions/asking";
import { fromAction } from "./actions/fromAction";
import type { Action } from "./custom";
import { storedPages } from "./deviceLayouts";
import { powerActionIds, type PowerAction } from "./power";
import { defaultProfile, loadSavedProfile, newWidget, profileSchema } from "./profile";
import type { Page, Profile } from "./types";

const power = (action: PowerAction, over: object = {}): Action => ({ kind: "power", action, ...over }) as Action;
const page = (id: string, action: Action): Page => ({ id, name: id, widgets: [{ ...newWidget("custom"), id: `${id}-own`, x: 0, y: 0, w: 4, h: 2, config: { custom: { layout: "row", blocks: [{ id: "b", type: "button", label: "Aus", action, longAction: structuredClone(action) }] } } }, { ...newWidget("clock"), id: `${id}-clock`, x: 4, y: 0, w: 4, h: 2, config: { longPress: structuredClone(action) } }] });
function before(action: Action): Profile {
  const p = defaultProfile();
  p.settings.schema = 13;
  p.layouts.standard = [page("one", action)];
  p.deviceLayouts = [{ id: "own", name: "Demo", form: "phone", mode: "custom", hidden: [], pages: [page("two", structuredClone(action))] }, { id: "auto", name: "Demo 2", form: "phone", mode: "auto", hidden: [], pages: [page("three", structuredClone(action))] }];
  p.settings.widgetTemplates = [{ id: "t", name: "Demo", custom: { layout: "row", blocks: [{ id: "b", type: "button", label: "Aus", action: structuredClone(action) }] } }];
  return p;
}
const actions = (p: Profile): Action[] => [...storedPages(p).flatMap(({ widgets }) => widgets), ...(p.settings.widgetTemplates ?? []).map(({ custom }) => ({ config: { custom, longPress: undefined } }))]
  .flatMap(({ config }) => [...(config.custom?.blocks ?? []).flatMap((b) => [b.action, b.longAction]), config.longPress]).filter((a): a is Action => !!a);

describe("a PC action a person has built already", () => {
  it.each(powerActionIds.map((id) => [id, id !== "displayoff"] as const))("%s goes on asking: %s, wherever it stands", (id, asks) => {
    const all = actions(loadSavedProfile(before(power(id))));
    expect(all).toHaveLength(10);
    expect(all.map((action) => everyTime(fromAction(action)!))).toEqual(all.map(() => asks));
  });
  it("keeps the mark of a file as it is, and nothing else changes", () => {
    for (const action of [power("lock", { confirm: true }), power("shutdown", { confirm: true, imported: true }), { kind: "deck", action: "lock" } as Action, { kind: "url", url: "https://example.com/" } as Action])
      expect(actions(loadSavedProfile(before(action)))).toEqual(actions(before(action)));
  });
});
it("what is built from now on does not ask: the change happens once", () => {
  const p = before(power("lock"));
  p.settings.schema = profileSchema;
  expect(actions(loadSavedProfile(p)).some((action) => everyTime(fromAction(action)!))).toBe(false);
});
