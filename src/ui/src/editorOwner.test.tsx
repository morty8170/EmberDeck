// The one undo history of DeckContext and its two layout editors: the panel's and the phone and tablet studio never record
// at the same time. The studio is refused while the panel's records, and its end never drops the panel's history; the
// panel's takes over. In the studio only its own changes are steps. The real DeckProvider over a bridge without a host.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./bridge", () => ({
  nativeAvailable: () => false,
  call: vi.fn(async () => { throw new Error("no host in tests"); }),
  subscribe: () => () => undefined,
  onReconnectInit: () => () => undefined,
  setListenerErrorHandler: () => undefined,
}));

import { DeckProvider, useDeckActions, useHistory, type DeckActions } from "./DeckContext";
import type { History } from "./profile";
import type { Profile } from "./types";
import { cleanup, render, settle } from "./test/dom";

let actions: DeckActions;
let history: History<Profile>;
function Probe() { actions = useDeckActions(); history = useHistory(); return null; }
const rename = (name: string, options?: { history?: boolean }) => act(() => actions.update((p) => { p.layouts.standard[0].name = name; }, options));

afterEach(cleanup);

describe("layout editors and the undo history", () => {
  it("one records at a time: the studio is refused while the panel's records and never drops its history", async () => {
    await render(<DeckProvider><Probe /></DeckProvider>, { strict: false });
    await settle();
    let answer: boolean | undefined;
    act(() => { answer = actions.setEditing(true); });
    expect(answer).toBe(true);
    await rename("Eins");
    expect(history.past).toHaveLength(1);
    // The studio while the panel's records: refused, and ending it changes nothing.
    act(() => { answer = actions.setEditing(true, "device"); });
    expect(answer).toBe(false);
    act(() => { actions.setEditing(false, "device"); });
    expect(history.past).toHaveLength(1);
    // The panel's editor ends: the history starts over.
    act(() => { actions.setEditing(false); });
    expect(history.past).toHaveLength(0);
    await rename("Zwei");
    expect(history.past).toHaveLength(0);
    // The studio alone records; the panel's takes over (afresh), and the studio's end leaves it recording.
    act(() => { answer = actions.setEditing(true, "device"); });
    expect(answer).toBe(true);
    await rename("Drei", { history: true });
    expect(history.past).toHaveLength(1);
    act(() => { actions.setEditing(true); });
    expect(history.past).toHaveLength(0);
    act(() => { actions.setEditing(false, "device"); });
    await rename("Vier");
    expect(history.past).toHaveLength(1);
  });

  it("in the studio, which can be open all the time, only its own changes are steps: undo never takes back a setting", async () => {
    await render(<DeckProvider><Probe /></DeckProvider>, { strict: false });
    await settle();
    const before = history.present.layouts.standard[0].name, theme = history.present.settings.gap;
    act(() => { actions.setEditing(true, "device"); });
    act(() => actions.update((p) => { p.settings.gap = theme + 2; }));
    expect(history.past).toHaveLength(0);
    await rename("Fünf", { history: true });
    act(() => actions.update((p) => { p.settings.gap = theme + 4; }));
    expect(history.past).toHaveLength(1);
    act(() => actions.undo());
    act(() => actions.undo());
    expect(history.present.layouts.standard[0].name).toBe(before);
    expect(history.present.settings.gap).toBe(theme + 4);
    act(() => actions.redo());
    expect(history.present.layouts.standard[0].name).toBe("Fünf");
    expect(history.present.settings.gap).toBe(theme + 4);
  });
});
