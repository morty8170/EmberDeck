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
import { setTransport, webviewTransport } from "../transport";
import { pcOnlyCard, pcOnlyReason } from "./grants";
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
    // Nothing of the widget itself: the only button may be the placeholder (it shows its whole text, lane L4).
    expect([...document.querySelectorAll("button")].filter((b) => b !== placeholder())).toEqual([]);
    cleanup();
    // Built widgets are live with "Programme und Shortcuts starten" (lane L8b): without it the way to it, not "only on the PC".
    await onPhone(widget("custom", {}), null);
    expect(placeholder()?.textContent).toBe("Eigenes WidgetFür dieses Gerät nicht freigegebenAm PC unter Handy & Tablet → dieses Gerät → Einstellungen → Rechte → Programme und Shortcuts starten freigeben.Nicht freigegeben");
    // On every size with its symbol: a name alone looked like a card that is broken.
    const grants = readFileSync(join(__dirname, "grants.css"), "utf8");
    expect([placeholder()?.querySelector("svg") !== null, /\.remote-placeholder[^{}]*svg[^{}]*\{[^}]*display:\s*none/.test(grants)]).toEqual([true, false]);
    cleanup();
    // The finding on the iPhone: "Meldungen" said neither why nor whether it could be changed. Since the Android app
    // plan (lane L8c) they are live with their data area, and without it the way names that area.
    await onPhone(widget("notifications"), ["system"], { name: "Testgerät" });
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(way()).toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Meldungen freigeben.");
  });

  it("each kind a right makes live names the way to it (E10); what stays on the PC says so briefly", async () => {
    // Since the rights model a dashboard widget works on a device behind its own switch or data area. "pc-only" without a
    // right is "phone" for good (what a phone sent is shown on no device); besides it a part of a widget or an unknown kind.
    expect(remoteKinds().length).toBeGreaterThan(20);
    const pcOnly = remoteKinds().filter(([name, entry]) => entry.support === "pc-only" && !rightFor(widget(name as WidgetKind))).map(([name]) => name);
    expect(pcOnly).toEqual(["phone"]);
    // A whole card says so for itself; the other sentence is for a part of a live one.
    expect([pcOnlyCard, pcOnlyReason]).toEqual(["Diese Karte bleibt am PC.", "Dieser Teil bleibt am PC."]);
    for (const [kind, name] of [["phone", "Vom Handy"]] as const) {
      await onPhone(widget(kind), ["system", "media", "notifications", "photos"], { name: "Testgerät", tier: "launch", pcActions: true, pcControl: true });
      expect([kind, placeholder()?.dataset.kind, placeholder()?.getAttribute("aria-label")]).toEqual([kind, "pc-only", `${name} – Auf dem PC verfügbar. Diese Karte bleibt am PC.`]);
      cleanup();
    }
    // A kind a right makes live names the way instead.
    expect(rightFor(widget("power"))).toBe("pcActions");
    expect(rightFor(widget("shortcuts"))).toBe("launch");
    for (const [kind, name] of [["hdr", "HDR"], ["capture", "Aufnahme"]] as const) {
      await onPhone(widget(kind), ["system"], { name: "Testgerät", tier: "control" });
      expect(placeholder()?.getAttribute("aria-label")).toBe(`${name} – Für dieses Gerät nicht freigegeben. Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → PC-Steuerung freigeben.`);
      cleanup();
    }
  });

  it("scope off shows not-shared placeholder with the way to the switch on the PC (R43)", async () => {
    await onPhone(widget("weather"), ["system", "media"], { name: "Testgerät" });
    expect(placeholder()?.querySelector("span")?.textContent).toBe("Für dieses Gerät nicht freigegeben");
    expect(way()).toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Wetter freigeben.");
    expect(placeholder()?.getAttribute("aria-label")).toBe("Wetter – Für dieses Gerät nicht freigegeben. Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Wetter freigeben.");
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    cleanup();
    await onPhone(widget("notes", { notes: [] }), ["system", "media", "weather"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    // Name not known yet: "dieses Gerät".
    expect(way()).toBe("Am PC unter Handy & Tablet → dieses Gerät → Einstellungen → Rechte → Notizen freigeben.");
    cleanup();
    // The finding on the iPhone: Discord said "nicht freigegeben" but not where.
    await onPhone(widget("discord"), ["system", "media"], { name: "Testgerät", tier: "control" });
    expect(way()).toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Discord-Sprachkanal freigeben.");
    cleanup();
    // Both areas of the calendar, when both are off.
    await onPhone(widget("calendar"), ["system"], { name: "Testgerät" });
    expect(way()).toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Smart Home, Kalender freigeben.");
  });

  it("names the right that shows the PC actions and the shortcut tiles", async () => {
    await onPhone(widget("power"), ["system"], { name: "Testgerät", tier: "control", pcActions: false });
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(way()).toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → PC-Aktionen freigeben.");
    cleanup();
    // "Nur ansehen": the grant alone is not enough, the way names both.
    await onPhone(widget("power"), ["system"], { name: "Testgerät", tier: "view", pcActions: true });
    expect(way()).toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Bedienen, PC-Aktionen freigeben.");
    cleanup();
    await onPhone(widget("shortcuts"), ["system"], { name: "Testgerät", tier: "control" });
    expect(way()).toBe("Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Programme und Shortcuts starten freigeben.");
    expect(document.querySelectorAll(".shortcut-button")).toHaveLength(0);
  });

  it("says the way in English, too", async () => {
    setLanguage("en");
    try {
      await onPhone(widget("discord"), ["system"], { name: "Testgerät" });
      expect(placeholder()?.querySelector("span")?.textContent).toBe("Not shared with this device");
      expect(way()).toBe("Enable it on the PC under Phone & tablet → “Testgerät” → Settings → Rights → Discord voice channel.");
    } finally { setLanguage("de"); }
  });

  it("placeholderAccessibleNameIsWholeSentence", async () => {
    // The user's finding: the reason ended mid-sentence on the card. Since the rights model (lane L8a) "PC-Steuerung"
    // waits for its right, so the whole sentence is the way to it.
    await onPhone(widget("controls"), ["system"]);
    const whole = "PC-Steuerung – Für dieses Gerät nicht freigegeben. Am PC unter Handy & Tablet → dieses Gerät → Einstellungen → Rechte → Bedienen, PC-Steuerung freigeben.";
    expect(placeholder()?.tagName).toBe("BUTTON");
    expect(placeholder()?.getAttribute("aria-label")).toBe(whole);
    expect(placeholder()?.title).toBe(whole);
    cleanup();
    await onPhone(widget("weather"), ["system"], { name: "Testgerät" });
    expect(placeholder()?.getAttribute("aria-label")).toBe("Wetter – Für dieses Gerät nicht freigegeben. Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Wetter freigeben.");
  });

  for (const kind of ["notes", "checklist"] as const) {
    it.each(["de", "en"] as const)(`directs an empty ${kind} to the PC in %s without offering an unusable editor`, async (lang) => {
      setLanguage(lang);
      setTransport(webviewTransport(), "remote");
      try {
        await onPhone(widget(kind), ["notes"]);
        const says = [...document.querySelectorAll(".device-empty :is(strong, p, span)")].map((el) => el.textContent);
        expect(says).toEqual(lang === "de" ? [kind === "notes" ? "Noch keine Notizen" : "Noch keine Aufgaben", "Am PC einrichten."]
          : [kind === "notes" ? "No notes yet" : "No tasks yet", "Set up on the PC."]);
        expect(document.querySelector("button")).toBeNull();
      } finally { setLanguage("de"); setTransport(webviewTransport(), "panel"); }
    });
  }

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
      expect(sheet.textContent).toContain("Für dieses Gerät nicht freigegeben");
      expect(sheet.textContent).toContain("Rechte → Bedienen, PC-Steuerung freigeben.");
      await click(getByRole("button", "Schließen", sheet));
      expect(queryByRole("dialog")).toBeNull();
    });
  });

  it("placeholderNamesItsWidgetOnce", async () => {
    // The placeholder names its widget itself; the card's title row would say "Medien" a second time (CEMU F1), so it
    // gives way, as on a card without a title (the shortcut tiles: themes.css .no-title).
    const rules = cssRules(readFileSync(join(__dirname, "grants.css"), "utf8"));
    const rule = (part: string, prop: string, value: string) => rules.find((r) => r.selector.includes(":has(.remote-placeholder)")
      && r.selector.includes(part) && r.declarations.some((d) => d.prop === prop && d.value === value));
    expect(rule(".widget-drag-handle", "display", "none")).toBeTruthy();
    // Only on a device, never on the panel.
    for (const r of rules.filter((r) => r.selector.includes(":has(.remote-placeholder)"))) expect(r.selector).toContain('.app[data-role="device"]');
  });

  it("shows how the agents are doing", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: { status: "Bereit", sessions: [], sessionCount: 3, activeCount: 2, waitingCount: 1 } } as unknown as Snapshot });
    await onPhone(widget("agents", { agent: "codex" }), ["agents"]);
    const card = document.querySelector<HTMLElement>(".remote-agent")!;
    expect(card.textContent).toContain("Codex");
    // Two run, one of them waits: that comes first.
    expect([...card.querySelectorAll(".agent-now > *")].map((d) => d.textContent)).toEqual(["Wartet auf dich", "+1 weitere"]);
  });
});
