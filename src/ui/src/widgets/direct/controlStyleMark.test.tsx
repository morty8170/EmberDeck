// Final review M2: only the card's own widget marks the card (data-control-style / data-control-kind). A widget nested in
// another card (the weather on the media card's other side) decides its own style but leaves the mark alone, so the
// media card keeps its mark when the weather side comes and goes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("../../DeckContext", async (original) => ({ ...(await original()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../../deviceLayouts";
import { defaultProfile } from "../../profile";
import { fakeDeck } from "../../test/fakeDeck";
import { cleanup, render } from "../../test/dom";
import { asRole } from "../../test/roles";
import { ControlStyleMark, useControlStyle } from "./controlStyle";

const need = { width: 300, height: 170 };
function Inner() {
  const ref = useRef<HTMLSpanElement>(null);
  useControlStyle("weather", ref, need);
  return <span ref={ref} />;
}
function Outer({ nested }: { nested: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useControlStyle("media", ref, need);
  return <><span ref={ref} />{nested && <ControlStyleMark.Provider value={false}><Inner /></ControlStyleMark.Provider>}</>;
}
const show = (nested: boolean) => render(<div className="app"><div className="grid-stack-item-content"><Outer nested={nested} /></div></div>);
const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;

afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the card's mark", () => {
  it("belongs to the card's own widget, also while a nested widget comes and goes", async () => {
    asRole("remote");
    const profile = defaultProfile();
    profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
    fakeDeck.reset({ profile });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(180);
    await show(true);
    expect([card().dataset.controlKind, card().dataset.controlStyle]).toEqual(["media", "direct"]);
    // The weather side goes (music starts): the media card keeps its mark.
    await show(false);
    expect([card().dataset.controlKind, card().dataset.controlStyle]).toEqual(["media", "direct"]);
    await show(true);
    expect(card().dataset.controlKind).toBe("media");
  });

  it("is left to the media card by its weather side (Media.tsx)", () => {
    const media = readFileSync(join(__dirname, "..", "Media.tsx"), "utf8");
    expect(media).toContain("<ControlStyleMark.Provider value={false}><WeatherWidget /></ControlStyleMark.Provider>");
  });
});
