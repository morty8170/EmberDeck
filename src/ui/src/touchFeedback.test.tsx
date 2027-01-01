// The tap feedback ("Tipp-Feedback", ThemeArt.tsx) answers wherever something can be tapped: on the dashboard, in every
// window (first of all where it is chosen, "Hier tippen zum Ausprobieren") and while the layout is edited. While Windows'
// own animation effects are off it stays, but nothing moves. How it looks in a browser: e2e/tapFeedback.spec.ts.
import { act, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultProfile } from "./profile";
import { fakeDeck, fakeDeckHooks } from "./test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render } from "./test/dom";
import { cssRules } from "./test/cssRules";
import { readStyle, styleFiles } from "./test/styles";
import { ThemeSettings } from "./ThemeSettings";
import { useTouchFeedback } from "./ThemeArt";

vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
void fakeDeckHooks;

/** Windows' "Animationseffekte" as the page sees them, switched while it is open. */
const system = { reduced: false, listeners: new Set<() => void>() };
const switchSystem = (reduced: boolean) => act(async () => { system.reduced = reduced; for (const heard of [...system.listeners]) heard(); });
beforeEach(() => {
  system.reduced = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() { return query.includes("prefers-reduced-motion: reduce") && system.reduced; },
    addEventListener: (_: string, heard: () => void) => { system.listeners.add(heard); }, removeEventListener: (_: string, heard: () => void) => { system.listeners.delete(heard); },
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Page({ mode = "theme", dialog = false }: { mode?: "theme" | "ripple" | "off"; dialog?: boolean }) {
  const layer = useRef<HTMLDivElement>(null);
  useTouchFeedback(layer, mode, "spark");
  return <div className="app"><button>Kachel</button><p>Text</p>{dialog && <div className="dialog-backdrop"><button>Im Fenster</button></div>}<div ref={layer} className="fx-layer" /></div>;
}
const press = (element: Element, button = 0) => element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button, clientX: 40, clientY: 50 }));
const bursts = () => [...document.querySelectorAll<HTMLElement>(".fx-layer .fx-burst")];

describe("tap feedback", () => {
  it("answers a tap on a control with a ripple and the theme's symbols, nothing else", async () => {
    await render(<Page />);
    press(document.querySelector("p")!);
    press(getByRole("button", "Kachel"), 2);
    expect(bursts()).toHaveLength(0);
    press(getByRole("button", "Kachel"));
    const [burst] = bursts();
    expect([burst.style.left, burst.style.top, burst.querySelectorAll(".fx-ring").length, burst.querySelectorAll(".fx-glyph").length]).toEqual(["40px", "50px", 1, 7]);
    expect(burst.classList.contains("fx-calm")).toBe(false);
  });

  it("answers while Windows' animation effects are off too, calmly", async () => {
    await render(<Page />);
    await switchSystem(true);
    press(getByRole("button", "Kachel"));
    expect(bursts().map((burst) => [burst.classList.contains("fx-calm"), burst.querySelectorAll(".fx-ring").length, burst.querySelectorAll(".fx-glyph").length])).toEqual([[true, 1, 7]]);
    // Switched on again in Windows: the next tap moves again.
    await switchSystem(false);
    press(getByRole("button", "Kachel"));
    expect(bursts().at(-1)!.classList.contains("fx-calm")).toBe(false);
  });

  it("stays out when it is switched off (also by „Bewegung reduzieren“, App.tsx)", async () => {
    await render(<Page mode="off" />);
    await switchSystem(true);
    press(getByRole("button", "Kachel"));
    expect(bursts()).toHaveLength(0);
  });

  it("tells a tap in a window from one on the page that opened it", async () => {
    await render(<Page />);
    press(getByRole("button", "Kachel"));
    await render(<Page dialog />);
    press(getByRole("button", "Im Fenster"));
    expect(bursts().map((burst) => burst.hasAttribute("data-page"))).toEqual([true, false]);
  });
});

describe("tap feedback, styles", () => {
  const rules = styleFiles().flatMap((file) => cssRules(readStyle(file), file));

  it("is hidden nowhere as a whole: only what began on the page goes once a window opens over it", () => {
    const hidden = rules.filter((rule) => /\.fx-(layer|burst|ring|glyph)/.test(rule.selector) && rule.declarations.some(({ prop, value }) => (prop === "visibility" && value === "hidden") || (prop === "display" && value === "none") || (prop === "opacity" && value === "0")));
    expect(hidden.map(({ selector }) => selector)).toEqual([":root[data-ultra] .app:has(.dialog-backdrop) .fx-burst[data-page]"]);
  });

  it("moves nothing in the calm one and wins over what stops every animation under reduced motion", () => {
    const stops = rules.filter((rule) => rule.context.includes("@media (prefers-reduced-motion: reduce)") && rule.selector.startsWith("*"));
    expect(stops.flatMap(({ declarations }) => declarations).find(({ prop }) => prop === "animation")).toMatchObject({ value: "none", important: true });
    const calm = rules.filter((rule) => rule.selector.includes(".fx-calm"));
    expect(calm.flatMap(({ declarations }) => declarations).filter(({ prop }) => prop === "animation")).toEqual([{ prop: "animation", value: "fx-calm .5s ease-out forwards", important: true }]);
    const steps = /@keyframes fx-calm \{([\s\S]*?\})\s*\}/.exec(readStyle("themefx.css"))![1];
    expect([...steps.matchAll(/([\w-]+)\s*:/g)].map(([, prop]) => prop)).toEqual(expect.arrayContaining(["opacity"]));
    expect(steps).not.toMatch(/transform|scale|translate|rotate|left|top/);
  });
});

describe("tap feedback, settings", () => {
  const open = async (reducedMotion: boolean) => {
    const profile = defaultProfile();
    profile.settings.reducedMotion = reducedMotion;
    fakeDeck.reset({ profile });
    await render(<ThemeSettings mode="standard" />);
  };
  const trial = () => document.querySelector(".feedback-test small")!.textContent;
  const words = "In Windows sind die Animationseffekte aus. Deshalb bewegt sich hier nichts: Das Tipp-Feedback leuchtet nur kurz auf, Partikel und Animationen bleiben aus.";

  it("say that Windows has switched its animation effects off, and lead there", async () => {
    await open(false);
    expect(document.body.textContent).not.toContain(words);
    expect(trial()).toBe("Welle mit Funken");
    await switchSystem(true);
    expect(document.body.textContent).toContain(words);
    expect(trial()).toBe("Kurzes Aufleuchten mit Funken");
    await click(getByRole("button", "Windows-Einstellung öffnen"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("system.open", { name: "effects" });
  });

  it("name only EmberDeck's own switch while that is on: it is the one that counts", async () => {
    await open(true);
    await switchSystem(true);
    expect(document.body.textContent).toContain("„Bewegung reduzieren“ ist an");
    expect(document.body.textContent).not.toContain(words);
    expect(queryByRole("button", "Windows-Einstellung öffnen")).toBeNull();
    expect(trial()).toBe("Aus, solange „Bewegung reduzieren“ an ist");
  });
});
