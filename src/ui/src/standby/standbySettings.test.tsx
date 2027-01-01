// Einstellungen → Feste Seiten → Standby (0.34), rendered (happy-dom, no host): the template tiles as one careful radio
// group with live previews, Klassisch with its four switches, choosing a template (and taking back a replaced own page),
// the background with the photo source, drift and cover written only when chosen, "Anpassen" asking App for the editor,
// and when Standby comes. Fixtures are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import { defaultProfile } from "../profile";
import { setLanguage } from "../i18n";
import type { Profile } from "../types";
import { editStandbyEvent } from "./standbyDesign";
import { StandbySettings } from "./StandbySettings";

const profileWith = (change: (p: Profile) => void) => { const p = defaultProfile(); change(p); return p; };
// The previews mount once their tile is in view; happy-dom lays nothing out, so here every tile counts as seen.
beforeEach(() => { fakeDeck.reset(); setLanguage("de"); vi.stubGlobal("IntersectionObserver", undefined); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const templates = () => getByRole("radiogroup", "Standby-Vorlage");
const tile = (name: string | RegExp) => getByRole("radio", name, templates());

describe("Standby settings", () => {
  it("show the six templates with live previews, Klassisch chosen and its switches as before", async () => {
    await render(<StandbySettings />);
    const radios = allByRole("radio", templates());
    expect(radios.map((r) => r.getAttribute("aria-label"))).toEqual(["Klassisch · OLED-schonend", "Nachttisch · OLED-schonend", "Uhr + Wetter", "Info-Wand", "Minimal OLED · OLED-schonend", "Fotorahmen"]);
    expect(tile(/^Klassisch/).getAttribute("aria-checked")).toBe("true");
    // One tab stop; every preview is hidden from screen readers and inert (no focus, no taps inside).
    expect(radios.filter((r) => r.tabIndex === 0)).toHaveLength(1);
    for (const radio of radios) {
      const preview = radio.querySelector(".standby-thumb")!;
      expect(preview.getAttribute("aria-hidden")).toBe("true");
      expect(preview.querySelector(".standby-thumb-stage")!.hasAttribute("inert")).toBe(true);
    }
    // The real pages: the one huge thing on black, and the other templates' widgets in the grid.
    expect(tile(/^Klassisch/).querySelector(".standby-thumb-stage.bg-black .one-thing .ot-clock")).not.toBeNull();
    expect(tile(/^Info-Wand/).querySelectorAll(".grid-stack-item").length).toBe(3);
    for (const label of ["Sekunden an der Uhr", "Wetter", "Termine", "Status (Meldungen, Musik, Gespräch)"]) expect(queryByRole("switch", label), label).not.toBeNull();
    await click(getByRole("switch", "Sekunden an der Uhr"));
    expect(fakeDeck.profile.settings.pages?.standbySeconds).toBe(true);
    // Nothing of the Standby's own was written by looking.
    expect(fakeDeck.profile.settings.standby).toBeUndefined();
  });

  it("mount a live preview only once its tile has been in view", async () => {
    const seen: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
    vi.stubGlobal("IntersectionObserver", class { constructor(callback: (entries: { isIntersecting: boolean }[]) => void) { seen.push(callback); } observe() {} disconnect() {} });
    await render(<StandbySettings />);
    expect(document.querySelectorAll(".standby-thumb-stage")).toHaveLength(0);
    expect(document.querySelectorAll(".grid-stack")).toHaveLength(0);
    const { act } = await import("react");
    await act(async () => { for (const callback of seen) callback([{ isIntersecting: true }]); });
    expect(document.querySelectorAll(".standby-thumb-stage")).toHaveLength(6);
  });

  it("choose a template carefully: arrows move the focus only, a tap or Enter chooses it", async () => {
    await render(<StandbySettings />);
    tile(/^Klassisch/).focus();
    await key(templates(), "ArrowRight");
    expect(fakeDeck.profile.settings.standby).toBeUndefined();
    await click(tile(/^Nachttisch/));
    const p = fakeDeck.profile;
    expect(p.settings.standby).toEqual({ template: "nightstand", background: "black" });
    expect(p.layouts.standby).toHaveLength(1);
    expect(p.layouts.standby[0].fine).toBe(true);
    expect(p.layouts.standby[0].widgets.find((w) => w.kind === "clock")?.config).toMatchObject({ clockDesign: "minimal", showDate: true });
    expect(tile(/^Nachttisch/).getAttribute("aria-checked")).toBe("true");
    // The classic switches belong to Klassisch only.
    expect(queryByRole("switch", "Sekunden an der Uhr")).toBeNull();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("offer to take back an own page that a template replaced", async () => {
    fakeDeck.reset({ profile: profileWith((p) => {
      p.settings.standby = { template: "custom", background: "gradient" };
      p.layouts.standby = [{ id: "own", name: "Standby", fine: true, widgets: [{ id: "c1", kind: "clock", x: 0, y: 0, w: 8, h: 6, config: {} }] }];
    }) });
    await render(<StandbySettings />);
    expect(allByRole("radio", templates())[0].getAttribute("aria-label")).toBe("Eigene Anpassung");
    expect(allByRole("radio", templates())[0].getAttribute("aria-checked")).toBe("true");
    await click(tile("Minimal OLED · OLED-schonend"));
    expect(fakeDeck.profile.settings.standby).toEqual({ template: "minimalOled", background: "black", drift: true });
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect(text).toBe("Deine angepasste Standby-Seite wurde ersetzt.");
    action!.run();
    expect(fakeDeck.profile.settings.standby).toEqual({ template: "custom", background: "gradient" });
    expect(fakeDeck.profile.layouts.standby[0].id).toBe("own");
  });

  it("choose the background, the photos and their interval; write drift and cover only when chosen", async () => {
    await render(<StandbySettings />);
    const backgrounds = getByRole("radiogroup", "Hintergrund im Standby");
    // Klassisch is black by itself; the theme's wallpaper belongs to the pages of widgets.
    expect(allByRole("radio", backgrounds).map((r) => [r.textContent, r.getAttribute("aria-checked")])).toEqual([["Schwarz", "true"], ["Farbverlauf", "false"], ["Fotos", "false"]]);
    await click(getByRole("radio", "Fotos", backgrounds));
    expect(fakeDeck.profile.settings.standby).toEqual({ template: "classic", background: "photo" });
    expect(getByRole("button", "Ordner wählen")).toBeTruthy();
    expect(document.body.textContent).toContain("Noch keine Fotos gewählt. Bis dahin bleibt der Hintergrund schwarz.");
    await click(getByRole("radio", "5 Minuten", getByRole("radiogroup", "Wechsel alle")));
    expect(fakeDeck.profile.settings.standby?.photoSeconds).toBe(300);
    await click(getByRole("radio", "Schwarz", backgrounds));
    expect(fakeDeck.profile.settings.standby).toEqual({ template: "classic", photoSeconds: 300 });
    await click(getByRole("switch", "Langsam wandern"));
    expect(fakeDeck.profile.settings.standby?.drift).toBe(true);
    await click(getByRole("switch", "Langsam wandern"));
    expect(fakeDeck.profile.settings.standby).not.toHaveProperty("drift");
    await click(getByRole("switch", "Albumcover bei Musik"));
    expect(fakeDeck.profile.settings.standby?.cover).toBe(true);
    await click(tile(/^Info-Wand/));
    const wall = getByRole("radiogroup", "Hintergrund im Standby");
    expect(allByRole("radio", wall).map((r) => r.textContent)).toEqual(["Wie Theme", "Schwarz", "Farbverlauf", "Fotos"]);
    await click(getByRole("radio", "Schwarz", wall));
    expect(fakeDeck.profile.settings.standby).toMatchObject({ template: "infoWall", background: "black" });
    await click(getByRole("radio", "Wie Theme", wall));
    expect(fakeDeck.profile.settings.standby).not.toHaveProperty("background");
  });

  it("asks App for the editor with Anpassen", async () => {
    const asked = vi.fn();
    window.addEventListener(editStandbyEvent, asked);
    try {
      await render(<StandbySettings />);
      await click(getByRole("button", "Anpassen"));
      expect(asked).toHaveBeenCalledTimes(1);
      // Asking edits nothing yet: App turns Klassisch into widgets when the editor opens.
      expect(fakeDeck.profile.settings.standby).toBeUndefined();
    } finally { window.removeEventListener(editStandbyEvent, asked); }
  });

  it("say when Standby comes: the idle time and OLED protection with the automatic views, else the way there", async () => {
    await render(<StandbySettings />);
    expect(document.body.textContent).toContain("Standby kommt von selbst nur mit „Ansicht automatisch wechseln“");
    expect(getByRole("button", "Automatische Modi öffnen")).toBeTruthy();
    expect(queryByRole("switch", "Auch OLED-Schutz einschalten")).toBeNull();
    cleanup();
    fakeDeck.reset({ profile: profileWith((p) => { p.settings.autoMode = true; }) });
    await render(<StandbySettings />);
    expect(queryByRole("button", "Automatische Modi öffnen")).toBeNull();
    await click(getByRole("switch", "Auch OLED-Schutz einschalten"));
    expect(fakeDeck.profile.settings.modeRules?.standbyOled).toBe(true);
  });
});
