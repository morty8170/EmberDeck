// One switch as a card of its own (SoloTile.tsx): on a phone or tablet the microphone, "Nicht stören", the OLED protection
// and a single PC action are the same tile – symbol, name, state – on, off, at work, unavailable, only to look at. The
// panel keeps its own tile, the preview shows the card and sends nothing. Invented monitors and devices.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { emptySnapshot, normalizeSnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, nameOf, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { WidgetFrame } from "../widgetContext";

const microphone = { id: "mic-1", name: "Mikrofon (Testgerät)", flow: "Capture", active: true, volume: .8, mute: false };
const withMic = () => normalizeSnapshot({ audio: { devices: [microphone], sessions: [] } } as unknown as Partial<Snapshot>);
const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 2, h: 2, config });
const show = (kind: WidgetKind, config?: Widget["config"]) => {
  const w = widget(kind, config);
  return render(<div className="app"><div className="grid-stack-item-content"><WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame></div></div>);
};
const monitors = (count: number) => [{ id: "hA", label: "Display 1", primary: true, panel: true }, { id: "hB", label: "Display 2", primary: false, panel: false },
  { id: "hC", label: "Display 3", primary: false, panel: false }].slice(0, count);
let displays: unknown;
/** What a card of its own says: its symbol is there, then name and state. */
const says = () => {
  const tile = document.querySelector<HTMLElement>(".solo-tile")!;
  expect(tile.querySelector(".solo-tile-icon svg")).not.toBeNull();
  return [tile.querySelector("strong")!.textContent, tile.querySelector("small")?.textContent ?? null];
};
const tile = () => document.querySelector<HTMLButtonElement>(".solo-tile")!;
const sent = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method !== "display.list");

beforeEach(() => {
  asRole("remote");
  displays = { monitors: monitors(2), oledActive: false, oledTarget: "hB" };
  fakeDeck.reset({ snapshot: withMic() });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "display.list" ? displays : true);
});
afterEach(() => { cleanup(); asRole("panel"); });

describe("one switch as a card of its own on a device", () => {
  it("is the same tile for every switch: symbol, name, state, and a name that says them", async () => {
    const seen: unknown[] = [];
    for (const [kind, config] of [["micmute", {}], ["dnd", {}], ["oled", {}], ["power", { powerAction: "lock" }]] as const) {
      await show(kind, config);
      seen.push(says());
      expect(document.querySelectorAll("button")).toHaveLength(1);
      for (const text of says()) expect(nameOf(tile())).toContain(text);
      cleanup();
    }
    expect(seen.slice(0, 3)).toEqual([["Mikrofon", "Offen"], ["Nicht stören", "Aus"], ["OLED-Schutz", "Aus · Display 2"]]);
  });

  it("shows on as pressed; the OLED switch keeps its name and says what a tap does to the screen reader only", async () => {
    displays = { monitors: monitors(2), oledActive: true, oledTarget: "hB" };
    await show("oled");
    expect(says()).toEqual(["OLED-Schutz", "Läuft auf Display 2"]);
    expect(tile().getAttribute("aria-pressed")).toBe("true");
    expect(nameOf(tile())).toBe("OLED-Schutz, Läuft auf Display 2. Ausschalten");
    cleanup();
    // With several other monitors the PC does not say which one it covers.
    displays = { monitors: monitors(3), oledActive: true, oledTarget: "hB" };
    await show("oled");
    expect(says()).toEqual(["OLED-Schutz", "Läuft am PC"]);
    cleanup();
    displays = { monitors: monitors(2), oledActive: false, oledTarget: "hB" };
    await show("oled");
    expect([tile().getAttribute("aria-pressed"), nameOf(tile())]).toEqual(["false", "OLED-Schutz, Aus · Display 2. Einschalten"]);
  });

  it("says why it cannot switch, and is no button then", async () => {
    displays = { monitors: monitors(1), oledActive: false, oledTarget: null };
    await show("oled");
    expect([...says(), tile().disabled]).toEqual(["OLED-Schutz", "2. Monitor fehlt", true]);
    cleanup();
    displays = { monitors: monitors(3), oledActive: false, oledTarget: null };
    await show("oled");
    expect([...says(), tile().disabled]).toEqual(["OLED-Schutz", "Ziel am PC wählen", true]);
    cleanup();
    fakeDeck.reset({ snapshot: emptySnapshot });
    await show("micmute");
    expect([...says(), tile().disabled]).toEqual(["Mikrofon", "Nicht gefunden", true]);
  });

  it("shows that the PC is at it until it answers", async () => {
    let answer: (on: boolean) => void = () => undefined;
    fakeDeck.actions.run.mockImplementation((method: string) => method === "display.list" ? Promise.resolve(displays) : new Promise((done) => { answer = done; }));
    await show("oled");
    expect(tile().getAttribute("aria-busy")).toBeNull();
    await click(tile());
    expect([tile().getAttribute("aria-busy"), tile().disabled]).toEqual(["true", true]);
    answer(true);
    await click(document.body);
    expect(tile().getAttribute("aria-busy")).toBeNull();
  });

  it("sends nothing in the preview", async () => {
    asRole("preview");
    for (const [kind, config] of [["micmute", {}], ["dnd", {}], ["power", { powerAction: "displayoff" }]] as const) {
      await show(kind, config);
      await click(tile());
      expect([kind, sent()]).toEqual([kind, []]);
      cleanup();
    }
  });

  it("never reaches the panel, which keeps its own tile", async () => {
    asRole("panel");
    for (const kind of ["micmute", "dnd", "oled"] as const) {
      await show(kind);
      expect([kind, document.querySelector(".solo-tile"), !!document.querySelector(".deck-tile.solo, .oled-widget")]).toEqual([kind, null, true]);
      cleanup();
    }
    await show("dnd");
    expect(getByRole("button", /Nicht stören/).className).toContain("deck-tile");
  });
});
