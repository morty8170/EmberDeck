// Widgets on a phone or tablet: a pc-only kind, a kind whose data area is off and a widget the host refused show a calm
// surface instead of the widget; live widgets show themselves, the agents as status and counts. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import type { Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { clearRefused, markRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { cleanup, render } from "../test/dom";
import { emptySnapshot } from "../snapshotStore";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import { RemoteLinkContext } from "./useLink";
import type { Scope } from "./scopes";

function fakeLink(scopes: Scope[] | null): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false,
    lastConnected: null, everOpen: true, identify: null } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 2, config });
const onPhone = (w: Widget, scopes: Scope[] | null) => render(
  <RemoteLinkContext.Provider value={fakeLink(scopes)}>
    <WidgetGateContext.Provider value={RemoteGate}><WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame></WidgetGateContext.Provider>
  </RemoteLinkContext.Provider>);
const placeholder = () => document.querySelector<HTMLElement>(".remote-placeholder");

beforeEach(() => { fakeDeck.reset(); clearRefused(); });
afterEach(() => cleanup());

describe("widgets on a device", () => {
  it("pc-only widget shows calm placeholder", async () => {
    await onPhone(widget("shortcuts"), ["system", "media"]);
    // It names the widget that is missing here, and its accessible name says both.
    expect(placeholder()?.textContent).toBe("ShortcutsAuf dem PC verfügbar");
    expect(placeholder()?.querySelector("strong")?.textContent).toBe("Shortcuts");
    expect(placeholder()?.getAttribute("aria-label")).toBe("Shortcuts – Auf dem PC verfügbar");
    expect(placeholder()?.dataset.kind).toBe("pc-only");
    // Nothing of the widget itself (no shortcut buttons, no empty state that invites to add some).
    expect(document.querySelectorAll("button")).toHaveLength(0);
    cleanup();
    await onPhone(widget("custom", {}), null);
    expect(placeholder()?.textContent).toBe("Eigenes WidgetAuf dem PC verfügbar");
  });

  it("scope off shows not-shared placeholder", async () => {
    await onPhone(widget("weather"), ["system", "media"]);
    expect(placeholder()?.textContent).toBe("WetterFür dieses Gerät nicht freigegeben");
    expect(placeholder()?.getAttribute("aria-label")).toBe("Wetter – Für dieses Gerät nicht freigegeben");
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    cleanup();
    await onPhone(widget("notes", { notes: [] }), ["system", "media", "weather"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
  });

  it("shows notes read-only once the device may see them", async () => {
    await onPhone(widget("notes", { notes: [{ id: "n1", text: "Einkaufen", color: "yellow" }] as never }), ["notes"]);
    const fieldset = document.querySelector<HTMLFieldSetElement>("fieldset.remote-readonly");
    expect(fieldset?.disabled).toBe(true);
    // Every control of the widget sits inside it (and is disabled with it).
    const controls = [...document.querySelectorAll("button, textarea, input")];
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every((control) => fieldset!.contains(control))).toBe(true);
  });

  it("gives way when the host refuses the widget's data, and shows live widgets otherwise", async () => {
    await onPhone(widget("clock"), ["system"]);
    expect(placeholder()).toBeNull();
    await act(async () => { markRefused("w-clock", "not-shared"); });
    expect(placeholder()?.dataset.kind).toBe("not-shared");
  });

  it("shows the agents as status and counts", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: { status: "Bereit", sessions: [], sessionCount: 3, activeCount: 2, waitingCount: 1 } } as unknown as Snapshot });
    await onPhone(widget("agents", { agent: "codex" }), ["agents"]);
    const card = document.querySelector<HTMLElement>(".remote-agent")!;
    expect(card.textContent).toContain("Codex");
    expect(card.textContent).toContain("Bereit");
    expect([...card.querySelectorAll("dd")].map((d) => d.textContent)).toEqual(["3", "2", "1"]);
  });
});
