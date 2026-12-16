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
import { setLanguage } from "../i18n";
import { pcOnlyReason } from "./grants";
import type { LinkState, RemoteLink } from "./remoteLink";
import { remoteKinds, rightFor } from "./remoteSupport";
import { RemoteGate } from "./RemoteWidgets";
import { RemoteLinkContext } from "./useLink";
import type { Scope } from "./scopes";

function fakeLink(scopes: Scope[] | null, rights: Partial<LinkState> = {}): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false, tier: null,
    name: null, haScripts: null, pcActions: null, lastConnected: null, everOpen: true, identify: null, ...rights } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 2, config });
const onPhone = (w: Widget, scopes: Scope[] | null, rights: Partial<LinkState> = {}) => render(
  <RemoteLinkContext.Provider value={fakeLink(scopes, rights)}>
    <WidgetGateContext.Provider value={RemoteGate}><WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame></WidgetGateContext.Provider>
  </RemoteLinkContext.Provider>);
const placeholder = () => document.querySelector<HTMLElement>(".remote-placeholder");
const way = () => placeholder()?.querySelector(".remote-placeholder-way")?.textContent;

beforeEach(() => { fakeDeck.reset(); clearRefused(); });
afterEach(() => cleanup());

describe("widgets on a device", () => {
  it("pc-only widget shows calm placeholder with its reason", async () => {
    // OLED protection needs the right "PC-Steuerung" (lane L8a): without it the widget is named and not shared, and
    // nothing of the widget itself is there (the words of the way come from grants.ts, lane L5a).
    await onPhone(widget("oled"), ["system", "media"]);
    expect(placeholder()?.querySelector("strong")?.textContent).toBe("OLED-Schutz");
    expect(placeholder()?.querySelector("span")?.textContent).toBe("Für dieses Gerät nicht freigegeben");
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(document.querySelectorAll("button")).toHaveLength(0);
    cleanup();
    // Built widgets are live with "Programme und Shortcuts starten" (lane L8b): without it the way to it, not "only on the PC".
    await onPhone(widget("custom", {}), null);
    expect(placeholder()?.textContent).toBe("Eigenes WidgetFür dieses Gerät nicht freigegebenAm PC unter Geräte & Layouts → dieses Gerät → Rechte → Programme und Shortcuts starten freigeben.");
    cleanup();
    // The finding on the iPhone: "Mitteilungen" said neither why nor whether it could be changed. Since the Android app
    // plan (lane L8c) they are live with their data area, and without it the way names that area.
    await onPhone(widget("notifications"), ["system"], { name: "Testgerät" });
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(way()).toBe("Am PC unter Geräte & Layouts → „Testgerät“ → Datenbereiche → Mitteilungen freigeben.");
  });

  it("every PC-only kind says why it stays on the PC", () => {
    // Since the rights model every dashboard widget works on a device behind its own switch or data area (E10): a kind
    // that is "pc-only" without a right is one whose device side a lane still builds, and says so; anything else that
    // stays on the PC says it briefly.
    const pcOnly = remoteKinds().filter(([name, entry]) => entry.support === "pc-only" && !rightFor(widget(name as WidgetKind))).map(([name]) => name);
    expect(pcOnly.filter((kind) => pcOnlyReason(widget(kind as WidgetKind)) !== "Kommt mit diesem Update.")).toEqual([]);
    expect(pcOnlyReason({ ...widget("clock"), kind: "nonsense" as WidgetKind })).toBe("Dieser Teil bleibt am PC.");
    // A kind a right makes live names the way instead.
    expect(rightFor(widget("power"))).toBe("pcActions");
    expect(rightFor(widget("shortcuts"))).toBe("launch");
  });

  it("scope off shows not-shared placeholder with the way to the switch on the PC (R43)", async () => {
    await onPhone(widget("weather"), ["system", "media"], { name: "Testgerät" });
    expect(placeholder()?.querySelector("span")?.textContent).toBe("Für dieses Gerät nicht freigegeben");
    expect(way()).toBe("Am PC unter Geräte & Layouts → „Testgerät“ → Datenbereiche → Wetter freigeben.");
    expect(placeholder()?.getAttribute("aria-label")).toBe("Wetter – Für dieses Gerät nicht freigegeben. Am PC unter Geräte & Layouts → „Testgerät“ → Datenbereiche → Wetter freigeben.");
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    cleanup();
    await onPhone(widget("notes", { notes: [] }), ["system", "media", "weather"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    // Name not known yet: "dieses Gerät".
    expect(way()).toBe("Am PC unter Geräte & Layouts → dieses Gerät → Datenbereiche → Notizen freigeben.");
    cleanup();
    // The finding on the iPhone: Discord said "nicht freigegeben" but not where.
    await onPhone(widget("discord"), ["system", "media"], { name: "Testgerät", tier: "control" });
    expect(way()).toBe("Am PC unter Geräte & Layouts → „Testgerät“ → Datenbereiche → Discord-Sprachkanal freigeben.");
    cleanup();
    // Both areas of the calendar, when both are off.
    await onPhone(widget("calendar"), ["system"], { name: "Testgerät" });
    expect(way()).toBe("Am PC unter Geräte & Layouts → „Testgerät“ → Datenbereiche → Smart Home, Kalender freigeben.");
  });

  it("names the right that shows the PC actions and the shortcut tiles", async () => {
    await onPhone(widget("power"), ["system"], { name: "Testgerät", tier: "control", pcActions: false });
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(way()).toBe("Am PC unter Geräte & Layouts → „Testgerät“ → Rechte → PC-Aktionen freigeben.");
    cleanup();
    // "Nur ansehen": the grant alone is not enough, the way names both.
    await onPhone(widget("power"), ["system"], { name: "Testgerät", tier: "view", pcActions: true });
    expect(way()).toBe("Am PC unter Geräte & Layouts → „Testgerät“ → Rechte → Bedienen, PC-Aktionen freigeben.");
    cleanup();
    await onPhone(widget("shortcuts"), ["system"], { name: "Testgerät", tier: "control" });
    expect(way()).toBe("Am PC unter Geräte & Layouts → „Testgerät“ → Rechte → Programme und Shortcuts starten freigeben.");
    expect(document.querySelectorAll(".shortcut-button")).toHaveLength(0);
  });

  it("says the way in English, too", async () => {
    setLanguage("en");
    try {
      await onPhone(widget("discord"), ["system"], { name: "Testgerät" });
      expect(placeholder()?.querySelector("span")?.textContent).toBe("Not shared with this device");
      expect(way()).toBe("Enable it on the PC under Devices & layouts → “Testgerät” → Data areas → Discord voice channel.");
    } finally { setLanguage("de"); }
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
