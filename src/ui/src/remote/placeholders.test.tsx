// Widgets on a phone or tablet: a pc-only kind, a kind whose data area is off and a widget the host refused show a calm
// surface instead of the widget; live widgets show themselves, the agents as status and counts. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { cssRules } from "../test/cssRules";
import type { Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { clearRefused, markRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { emptySnapshot } from "../snapshotStore";
import { setLanguage } from "../i18n";
import { pcOnlyReasons } from "./grants";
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
    await onPhone(widget("oled"), ["system", "media"]);
    // It names the widget that is missing here, says briefly why, and its accessible name says all of it.
    expect(placeholder()?.querySelector("strong")?.textContent).toBe("OLED-Schutz");
    expect(placeholder()?.querySelector("span")?.textContent).toBe("Auf dem PC verfügbar");
    expect(way()).toBe("Der OLED-Schutz schaltet nur Monitore des PCs schwarz.");
    expect(placeholder()?.getAttribute("aria-label")).toBe("OLED-Schutz – Auf dem PC verfügbar. Der OLED-Schutz schaltet nur Monitore des PCs schwarz.");
    expect(placeholder()?.dataset.kind).toBe("pc-only");
    // Nothing of the widget itself: the only button is the placeholder (it shows its whole text).
    expect([...document.querySelectorAll("button")]).toEqual([placeholder()]);
    cleanup();
    await onPhone(widget("custom", {}), null);
    expect(placeholder()?.textContent).toBe("Eigenes WidgetAuf dem PC verfügbarEigene Widgets bleiben am PC: Sie können Adressen, Programme und Tastenkürzel enthalten.");
    cleanup();
    // The finding on the iPhone: "Mitteilungen" said neither why nor whether it could be changed.
    await onPhone(widget("notifications"), ["system", "notifications"]);
    expect(way()).toBe("Mitteilungen bleiben in dieser Version am PC, weil sie Persönliches enthalten können.");
  });

  it("every PC-only kind says why it stays on the PC", () => {
    const pcOnly = remoteKinds().filter(([name, entry]) => entry.support === "pc-only" && !rightFor(widget(name as WidgetKind))).map(([name]) => name);
    expect(pcOnly.length).toBeGreaterThan(5);
    expect(pcOnly.filter((kind) => !pcOnlyReasons[kind as WidgetKind])).toEqual([]);
    // A kind a right makes live names the way instead.
    expect(Object.keys(pcOnlyReasons)).not.toContain("power");
    expect(Object.keys(pcOnlyReasons)).not.toContain("shortcuts");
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
    expect(way()).toBe("Am PC unter Geräte & Layouts → „Testgerät“ → Rechte → Programme starten freigeben.");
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

  it("placeholderAccessibleNameIsWholeSentence", async () => {
    // The user's finding: "Helligkeit, OLED-Schutz und „Nicht stören“ gehören zum PC." ended mid-sentence on the card.
    await onPhone(widget("controls"), ["system"]);
    const whole = "PC-Steuerung – Auf dem PC verfügbar. Helligkeit, OLED-Schutz und „Nicht stören“ gehören zum PC.";
    expect(placeholder()?.tagName).toBe("BUTTON");
    expect(placeholder()?.getAttribute("aria-label")).toBe(whole);
    expect(placeholder()?.title).toBe(whole);
    cleanup();
    await onPhone(widget("weather"), ["system"], { name: "Testgerät" });
    expect(placeholder()?.getAttribute("aria-label")).toBe("Wetter – Für dieses Gerät nicht freigegeben. Am PC unter Geräte & Layouts → „Testgerät“ → Datenbereiche → Wetter freigeben.");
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

  describe("on a small card", () => {
    // happy-dom lays nothing out: the placeholder's content is as tall as its level lets it be, the card 60 px.
    const tall: Record<string, number> = { full: 150, reason: 96, name: 52, tiny: 30 };
    const saved: Record<string, PropertyDescriptor | undefined> = {};
    const isPlaceholder = (el: HTMLElement) => el.classList.contains("remote-placeholder");
    beforeAll(() => {
      for (const name of ["clientWidth", "clientHeight", "scrollWidth", "scrollHeight"]) saved[name] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
      const size = (get: (el: HTMLElement) => number) => ({ configurable: true, get(this: HTMLElement) { return isPlaceholder(this) ? get(this) : 0; } });
      Object.defineProperty(HTMLElement.prototype, "clientWidth", size(() => 140));
      Object.defineProperty(HTMLElement.prototype, "scrollWidth", size(() => 140));
      Object.defineProperty(HTMLElement.prototype, "clientHeight", size(() => 60));
      Object.defineProperty(HTMLElement.prototype, "scrollHeight", size((el) => tall[el.dataset.fit ?? "full"] ?? 150));
    });
    afterAll(() => { for (const [name, descriptor] of Object.entries(saved)) if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor); });

    it("placeholderSmallShowsNameAndOpensFullText", async () => {
      await onPhone(widget("controls"), ["system"]);
      // Large: everything; medium: symbol, name and reason; small: symbol and name – this card has room for the name.
      expect(placeholder()?.dataset.fit).toBe("name");
      const rules = cssRules(readFileSync(join(__dirname, "grants.css"), "utf8"));
      const hidden = (level: string) => rules.filter((r) => r.selector.includes(`[data-fit="${level}"]`) && r.declarations.some((d) => d.prop === "display" && d.value === "none")).map((r) => r.selector).join(" ");
      expect(hidden("reason")).toContain(".remote-placeholder-way");
      expect(hidden("name")).toContain(".remote-placeholder-reason");
      expect(hidden("name")).toContain(".remote-placeholder-way");
      // A tap shows the whole text in a small sheet.
      await click(placeholder()!);
      const sheet = getByRole("dialog", "PC-Steuerung");
      expect(sheet.textContent).toContain("Auf dem PC verfügbar");
      expect(sheet.textContent).toContain("Helligkeit, OLED-Schutz und „Nicht stören“ gehören zum PC.");
      await click(getByRole("button", "Schließen", sheet));
      expect(queryByRole("dialog")).toBeNull();
    });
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
