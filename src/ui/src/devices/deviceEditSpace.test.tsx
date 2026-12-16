// The room of the preview while a device layout is edited in the device centre (lane FX6, user feedback: at the window's
// first size, client 1280 × 760, an upright phone was only 266 px high, too small to edit). While editing, the device bar
// folds away behind "Geräte" in the tools (the hints about the connection stay), the tools keep one row with "Fertig" at
// its end, the details column is narrower, and an upright preview has its own tools beside it instead of below; a calm
// surface keeps the theme's scene (a moon or sun disc, a bear's honey pot) behind the centre's text. happy-dom lays
// nothing out: the stylesheet's rules are read here; the sizes at 1280 × 760, 1024 × 640 and 1600 × 900 were measured on
// the real host with the showcase's demo data (lane report). Invented data only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
vi.mock("../preview/previewHost", async (original) => ({
  ...(await original<object>()),
  createPreviewHost: () => ({ configure: () => undefined, dispose: () => undefined }),
}));

import { fakeDeck } from "../test/fakeDeck";
import { cssRules } from "../test/cssRules";
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { defaultProfile, newWidget } from "../profile";
import type { DeviceLayout, Profile } from "../types";
import { DeviceCenter } from "./DeviceCenter";

const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-phone-0001", name: "Demo-Pixel", form: "phone", tier: "view", scopes: ["system", "media"], haScripts: false, pcActions: false, layoutId: "dl-custom",
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
const statusOf = (devices: RemoteDeviceInfo[], over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false }, ...over,
});
const custom: DeviceLayout = { id: "dl-custom", name: "Eigene Seiten", form: "phone", mode: "custom", hidden: [], seenPanelWidgets: ["w-clock"],
  pages: [{ id: "own-1", name: "Eigene", widgets: [{ ...newWidget("clock", 0, 0), id: "own-clock", w: 4, h: 3 }] }] };
function profileWith(): Profile {
  const profile = defaultProfile();
  profile.layouts.standard = [{ id: "page-start", name: "Start", widgets: [{ ...newWidget("clock", 0, 0), id: "w-clock" }] }];
  profile.deviceLayouts = [structuredClone(custom)];
  return profile;
}
async function renderCenter(status: RemoteStatus) {
  fakeDeck.reset({ profile: profileWith() });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "remote.status" ? status : undefined);
  const shown = await render(<DeviceCenter />, { detached: true });
  await settle();
  return shown;
}
const tools = (shown: HTMLElement) => getByRole("toolbar", "Layout bearbeiten", shown);

beforeEach(() => undefined);
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("editing a device layout gives the preview the room", () => {
  it("folds the device bar away behind „Geräte“ while editing, keeps the hints, and shows the bar again after „Fertig“", async () => {
    // The PC's address changed: the centre's hint must stay in sight while editing (outages stay visible).
    const shown = await renderCenter(statusOf([device(), device({ id: "dev-phone-0002", name: "Demo-Tablet", form: "tablet", layoutId: null })],
      { addressChangedAt: "2026-12-14T10:00:00Z" }));
    expect(getByRole("radiogroup", "Geräte", shown)).toBeTruthy();
    expect(getByRole("radiogroup", "Vorschau ohne Gerät", shown)).toBeTruthy();
    await click(getByRole("button", "In der Vorschau bearbeiten", shown));
    expect(shown.querySelector(".device-center")!.classList.contains("editing")).toBe(true);
    // Folded: no device or size chips, the hint still there.
    expect(queryByRole("radiogroup", "Geräte", shown)).toBeNull();
    expect(queryByRole("radiogroup", "Vorschau ohne Gerät", shown)).toBeNull();
    expect(shown.textContent).toContain("Die Adresse des PCs hat sich geändert.");
    // "Geräte" in the tools opens and closes it again (a disclosure, named for screen readers).
    const toggle = getByRole("button", "Geräte", tools(shown));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const bar = getByRole("radiogroup", "Geräte", shown).closest("nav")!;
    expect(toggle.getAttribute("aria-controls")).toBe(bar.id);
    expect(getByRole("radiogroup", "Vorschau ohne Gerät", shown)).toBeTruthy();
    await click(toggle);
    expect(queryByRole("radiogroup", "Geräte", shown)).toBeNull();
    // "Fertig": the bar is back, the toggle gone.
    await click(getByRole("button", "Fertig", tools(shown)));
    expect(getByRole("radiogroup", "Geräte", shown)).toBeTruthy();
    expect(shown.querySelector(".device-center")!.classList.contains("editing")).toBe(false);
    // Opened during one session, it starts folded in the next.
    await click(getByRole("button", "In der Vorschau bearbeiten", shown));
    await click(getByRole("button", "Geräte", tools(shown)));
    await click(getByRole("button", "Fertig", tools(shown)));
    await click(getByRole("button", "In der Vorschau bearbeiten", shown));
    expect(getByRole("button", "Geräte", tools(shown)).getAttribute("aria-expanded")).toBe("false");
    expect(queryByRole("radiogroup", "Geräte", shown)).toBeNull();
  });

  it("names every tool for screen readers apart from its visible word, which a narrow row may fold into the symbol", async () => {
    const shown = await renderCenter(statusOf([device()]));
    await click(getByRole("button", "In der Vorschau bearbeiten", shown));
    await click(getByRole("button", "Seite hinzufügen", tools(shown)));
    for (const button of tools(shown).querySelectorAll<HTMLButtonElement>("button")) {
      expect(button.getAttribute("aria-label") ?? button.textContent).toBeTruthy();
      // Words that may fold are in their own span, with the name in aria-label and title; "Fertig" always shows its word.
      const label = button.querySelector(".device-edit-label");
      if (label) {
        expect(button.getAttribute("aria-label")).toBeTruthy();
        expect(button.getAttribute("title")).toBe(button.getAttribute("aria-label"));
      }
    }
    expect([...tools(shown).querySelectorAll(".device-edit-label")].map((l) => l.textContent)).toEqual(["Verwerfen", "Widget", "Seite", "Löschen"]);
    expect(getByRole("button", "Fertig", tools(shown)).querySelector(".device-edit-label")).toBeNull();
    // Armed, the word says so ("Wirklich?") and the name too (the added page is a change to discard).
    await click(getByRole("button", "Alle Änderungen dieser Bearbeitung verwerfen", tools(shown)));
    expect(getByRole("button", "Alle Änderungen wirklich verwerfen", tools(shown)).querySelector(".device-edit-label")!.textContent).toBe("Wirklich?");
  });

  it("tells the stylesheet which way the preview is turned", async () => {
    const shown = await renderCenter(statusOf([device()]));
    const preview = () => shown.querySelector<HTMLElement>(".device-preview")!;
    expect(preview().dataset.orientation).toBe("portrait");
    await click(getByRole("button", "Drehen", shown));
    expect(preview().dataset.orientation).toBe("landscape");
  });
});

describe("the device centre's stylesheet", () => {
  const rules = cssRules(readFileSync(join(__dirname, "devices.css"), "utf8"));
  /** The last value of `prop` in a rule with exactly this selector and the given context (outside any at-rule: []). */
  const declared = (selector: string, prop: string, context: string[] = []) => rules
    .filter((r) => r.selector === selector && r.context.join("|") === context.join("|"))
    .flatMap((r) => r.declarations).filter((d) => d.prop === prop).at(-1)?.value;

  it("narrows the details column while editing (at most 320 px instead of 420 px)", () => {
    const columns = declared(".device-center.editing .device-center-body", "grid-template-columns");
    expect(columns).toBeDefined();
    const side = /minmax\(\s*(\d+)px\s*,\s*(\d+)px\s*\)\s*$/.exec(columns!);
    expect(side).not.toBeNull();
    expect(Number(side![2])).toBeLessThanOrEqual(320);
    expect(Number(side![1])).toBeGreaterThanOrEqual(260);
  });

  it("puts the tools of an upright preview beside it while editing, a turned one keeps them below", () => {
    const upright = '.device-preview.editing[data-orientation="portrait"]';
    expect(declared(upright, "grid-template-columns")).toMatch(/^minmax\(0,\s*1fr\) auto$/);
    expect(declared(upright, "grid-template-rows")).toMatch(/^auto minmax\(0,\s*1fr\)$/);
    expect(declared(`${upright} .device-edit-tools`, "grid-column")).toBe("1 / -1");
    expect(declared(`${upright} .device-preview-tools`, "flex-direction")).toBe("column");
    expect(declared(`${upright} .device-preview-tools`, "justify-content")).toBe("flex-end");
    // The size list opens beside its button, not out over the details column.
    expect(declared(`${upright} .device-size-list`, "right")).toBe("calc(100% + 6px)");
    // No rule for a turned preview: it keeps the row below (the stage is wide there, its height is spare).
    expect(rules.some((r) => r.selector.includes('[data-orientation="landscape"]'))).toBe(false);
  });

  it("keeps the tools whole: one row that wraps only when it must, „Fertig“ at its end, 44 px icon buttons", () => {
    expect(declared(".device-edit-tools", "flex-wrap")).toBe("wrap");
    expect(declared(".device-edit-tools .primary-button", "margin-left")).toBe("auto");
    // Undo and redo: 44 × 44 (the general 56 px minimum of symbol buttons would cost the row 24 px).
    expect(declared(".device-edit-tools .icon-button", "width")).toBe("44px");
    expect(declared(".device-edit-tools .icon-button", "min-width")).toBe("44px");
    expect(declared(".device-edit-tools .icon-button", "height")).toBe("44px");
    expect(Number.parseInt(declared(".device-edit-devices", "min-width")!, 10)).toBeGreaterThanOrEqual(44);
  });

  it("folds the words of the tools into their symbols when the row is narrow, but never „Wirklich?“ or „Fertig“", () => {
    expect(declared(".device-edit-tools", "container-type")).toBe("inline-size");
    // The query's em is the tools' own text size (that of their buttons; it grows with the window), so the threshold is
    // the row's fixed part (symbols, paddings, gaps) plus its words: measured on the host, 835 px with every word at
    // 1280 × 760 (text 19.9 px; 844 px with "Wirklich?"), 505 px + 16.6 em at 1024 × 640 and 1600 × 900 alike.
    expect(declared(".device-edit-tools", "font-size")).toBe("calc(15px * var(--font-scale))");
    const narrow = rules.filter((r) => r.context.some((c) => /^@container \(max-width: calc\(\d+px \+ \d+(\.\d+)?em\)\)$/.test(c)));
    const [, px, em] = /calc\((\d+)px \+ ([\d.]+)em\)/.exec(narrow[0]?.context.join(" ") ?? "") ?? [];
    // The words show while there is room for all of them and "Wirklich?" (at least 505 px + 17.1 em), so arming never
    // wraps the row; at the window's first size (880 px of tools, text 19.9 px) they do show.
    expect(Number(px) + Number(em) * 19.875).toBeLessThan(880);
    expect(Number(px)).toBeGreaterThanOrEqual(505);
    expect(Number(em)).toBeGreaterThanOrEqual(17.1);
    const inNarrow = (selector: string, prop: string) => narrow.filter((r) => r.selector === selector).flatMap((r) => r.declarations).find((d) => d.prop === prop)?.value;
    expect(inNarrow(".device-edit-tools .device-edit-label", "display")).toBe("none");
    expect(inNarrow(".device-edit-tools .danger-action .device-edit-label", "display")).toBe("inline");
    // Only the folding words: nothing in the narrow row hides a button or "Fertig".
    expect(narrow.flatMap((r) => r.declarations.filter((d) => d.prop === "display" && d.value === "none").map(() => r.selector)))
      .toEqual([".device-edit-tools .device-edit-label"]);
  });

  it("lays a calm surface over the theme's scene in the main view: nearly opaque, opaque with reduced transparency, none in the dialog", () => {
    const surface = declared(".device-center", "background");
    expect(surface).toMatch(/^#[\da-f]{8}$/i);
    const alpha = parseInt(surface!.slice(7, 9), 16) / 255;
    expect(alpha).toBeGreaterThanOrEqual(0.85);
    expect(declared(".reduce-transparency .device-center", "background")).toMatch(/^#[\da-f]{6}$/i);
    expect(declared(".device-center-dialog .device-center", "background")).toBe("none");
    expect(declared(".device-center-dialog .device-center", "border")).toBe("0");
  });

  it("gives the preview the whole height of a narrow window while editing (details below, scrolled to)", () => {
    expect(declared(".device-center.editing .device-center-body", "grid-template-rows", ["@media (max-width: 860px)"])).toBe("minmax(360px, 100%) auto");
  });
});
