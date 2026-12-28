// A switch of an own widget that shows whether the microphone is muted is off while it is not, in both languages: in English
// the state is called "on" (the microphone is on), which is no "on" of the switch. On the PC and on a device.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { CustomWidgetView } from "./CustomWidget";
import type { CustomWidget } from "./custom";
import { setLanguage } from "./i18n";
import { emptySnapshot } from "./snapshotStore";
import { cleanup, getByRole, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import type { Snapshot } from "./types";
import { CustomDevice } from "./widgets/CustomDevice";

const custom: CustomWidget = { layout: "row", blocks: [{ id: "mic", type: "toggle", label: "Mic", source: { kind: "audio", field: "micMuted" }, action: { kind: "deck", action: "micMute" } }] };
const withMic = (mute: boolean) => ({ ...emptySnapshot, audio: { devices: [{ id: "m", name: "Mic", flow: "Capture", active: true, volume: 1, mute }], sessions: [] } }) as unknown as Snapshot;
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

for (const language of ["de", "en"] as const) for (const mute of [false, true]) for (const [where, card] of [["PC", <CustomWidgetView custom={custom} />], ["device", <CustomDevice custom={custom} />]] as const)
  it(`${language}, ${where}: the switch is ${mute ? "on" : "off"} while the microphone is ${mute ? "muted" : "open"}`, async () => {
    setLanguage(language);
    fakeDeck.reset({ snapshot: withMic(mute) });
    await render(card);
    expect(getByRole("switch").getAttribute("aria-checked")).toBe(String(mute));
  });
