// "Bewegung reduzieren" is on by default (Discord request "Reduce motion on by default"): new profiles, "Alles
// zurücksetzen" and the first-run setup start calm; an existing profile is switched on once by migration 3 and keeps
// what is chosen afterwards. Component tests run in happy-dom with a fake DeckContext; profiles are invented.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useInbox: () => ({ notifications: [], requests: [] }),
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
  };
});

import { defaultProfile, loadRepairedProfile, loadSavedProfile, profileSchema, validateProfile } from "./profile";
import { firstRunProfile } from "./onboarding/state";
import { HelpPanel } from "./onboarding/HelpPanel";
import { ThemeSettings } from "./ThemeSettings";
import { splashReduced } from "./Splash";
import { cssRules, type CssRule } from "./test/cssRules";
import { readStyle, styleFiles } from "./test/styles";

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
/** A profile as 0.26.0 saved it: migration state 2, motion switched on. */
function savedBy026(): Profile {
  const p = copy(defaultProfile());
  p.settings.reducedMotion = false;
  p.settings.schema = 2;
  return p;
}

describe("new profiles", () => {
  it("start with reduced motion, at the current migration state", () => {
    expect(defaultProfile().settings.reducedMotion).toBe(true);
    const fresh = firstRunProfile("de", {});
    expect(fresh.settings.reducedMotion).toBe(true);
    expect(fresh.settings.schema).toBe(profileSchema);
  });

  it("keep animations switched on in the setup after the next start", () => {
    const fresh = firstRunProfile("de", {});
    fresh.settings.reducedMotion = false; // the setup's "Animationen: Sanft"
    expect(loadSavedProfile(copy(fresh)).settings.reducedMotion).toBe(false);
    expect(loadRepairedProfile(copy(fresh)).profile.settings.reducedMotion).toBe(false);
  });

  it("fill a missing value with the default", () => {
    const p = copy(firstRunProfile("de", {})) as unknown as { settings: Record<string, unknown> };
    delete p.settings.reducedMotion;
    expect(validateProfile(p).settings.reducedMotion).toBe(true);
  });
});

describe("existing profiles after the update", () => {
  it("switch reduced motion on exactly once; switched off again, it stays off", () => {
    const first = loadSavedProfile(savedBy026());
    expect(first.settings.reducedMotion).toBe(true);
    expect(first.settings.schema).toBe(profileSchema);
    first.settings.reducedMotion = false; // Settings → Appearance
    const second = loadSavedProfile(copy(first));
    expect(second.settings.reducedMotion).toBe(false);
    expect(loadSavedProfile(copy(second)).settings.reducedMotion).toBe(false);
  });

  it("also from before 0.26, and for imports, backups and profile switches", () => {
    const old = savedBy026();
    delete old.settings.schema;
    expect(loadSavedProfile(old).settings.reducedMotion).toBe(true);
    const { profile, repairs } = loadRepairedProfile(savedBy026());
    expect(profile.settings.reducedMotion).toBe(true);
    // A planned change, not a repair: nothing is reported as left out or reset.
    expect(repairs).toEqual([]);
  });

  it("leave a profile from a newer version alone", () => {
    const newer = savedBy026();
    newer.settings.schema = profileSchema + 1;
    expect(loadSavedProfile(newer).settings.reducedMotion).toBe(false);
  });
});

let container: HTMLDivElement;
let root: Root;
let updates: ((p: Profile) => void)[];
let replace: ReturnType<typeof vi.fn>;
function setDeck(profile: Profile) {
  updates = [];
  replace = vi.fn(() => true);
  deck.value = {
    profile, replace, toast: vi.fn(),
    snapshot: { sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] } },
    // The automatic backup before a reset succeeds.
    run: vi.fn(async (method: string) => method === "profiles.create" ? [] : undefined),
    update: (fn: (p: Profile) => void) => { updates.push(fn); },
  };
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
}
const buttons = (scope: ParentNode = document) => [...scope.querySelectorAll<HTMLButtonElement>("button")];
const named = (name: string, scope?: ParentNode) => buttons(scope).find((b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name);
const click = async (element: Element | undefined) => {
  expect(element).toBeDefined();
  await act(async () => { (element as HTMLElement).click(); });
  await act(async () => { await Promise.resolve(); });
};

describe("Alles zurücksetzen", () => {
  it("starts again with reduced motion, whatever the profile had", async () => {
    const current = loadSavedProfile(savedBy026());
    current.settings.reducedMotion = false;
    setDeck(current);
    await render(<HelpPanel onRerunSetup={() => undefined} onStartTour={() => undefined} onOpenTab={() => undefined} />);
    await click(named("Alles zurücksetzen und neu einrichten"));
    await act(async () => { vi.advanceTimersByTime(1000); }); // past the confirmation guard
    await click(named("Alles zurücksetzen und neu einrichten", document.querySelector('[role="dialog"]')!));
    expect(replace).toHaveBeenCalledTimes(1);
    const next = replace.mock.calls[0][0] as Profile;
    expect(next.settings.reducedMotion).toBe(true);
    expect(next.settings.schema).toBe(profileSchema);
    expect(next.settings.onboarding?.step).toBe("welcome");
  });
});

describe("theme settings", () => {
  it("say why particles stay off and switch the motion on with one tap", async () => {
    const profile = defaultProfile();
    setDeck(profile);
    await render(<ThemeSettings mode="standard" />);
    expect(document.body.textContent).toContain("„Bewegung reduzieren“ ist an");
    await click(named("Bewegung einschalten"));
    const state = structuredClone(profile);
    updates.at(-1)!(state);
    expect(state.settings.reducedMotion).toBe(false);
  });
});

describe("startup animation", () => {
  function storage(entries: Record<string, string> = {}) {
    const data = new Map(Object.entries(entries));
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  }
  it("shows only the logo on a new installation and follows the last start afterwards", () => {
    vi.stubGlobal("localStorage", storage());
    expect(splashReduced()).toBe(true);
    vi.stubGlobal("localStorage", storage({ "emberdeck-reduced-motion": "0" }));
    expect(splashReduced()).toBe(false);
    vi.stubGlobal("localStorage", storage({ "emberdeck-reduced-motion": "1" }));
    expect(splashReduced()).toBe(true);
  });
});

describe("press feedback with reduced motion", () => {
  /** Rules of every start stylesheet, in cascade order, that apply while something is pressed. */
  const pressed = styleFiles().flatMap((file) => cssRules(readStyle(file), file)).filter((r) => /:active\b/.test(r.selector.replaceAll(":not(:active)", "")));
  const moves = (r: CssRule) => r.declarations.some((d) => ["scale", "transform", "translate", "rotate", "width", "height"].includes(d.prop));

  it("stays visible without movement: the control changes its brightness, with the same value everywhere", () => {
    const light = pressed.filter((r) => r.declarations.some((d) => d.prop === "filter" && d.value.startsWith("brightness")));
    expect(light.map((r) => [r.file, r.context, r.declarations.find((d) => d.prop === "filter")!.value])).toEqual([["themefx.css", [], "brightness(var(--press-light))"]]);
    expect(light[0].selector).toMatch(/^\.app :is\(button,\[role=button\],summary,\.chip\)/);
  });

  it("moves nothing on a press unless the motion is on: without a transition the size would jump", () => {
    const moving = pressed.filter(moves);
    expect(moving.length).toBeGreaterThan(0);
    for (const r of moving) {
      const name = `${r.file}: ${r.selector}`;
      expect(r.context, name).toContain("@media (prefers-reduced-motion: no-preference)");
      expect(r.selector, name).toMatch(/\.app:not\(\.reduce-motion,\.game-running\)/);
    }
  });

  it("scales the control by one value and leaves what is inside it alone (an opened arrow keeps its turn)", () => {
    const scaled = pressed.filter((r) => r.declarations.some((d) => d.prop === "scale"));
    expect(scaled.map((r) => r.declarations.map((d) => d.value))).toEqual([["var(--press-scale)"]]);
    const values = styleFiles().flatMap((file) => cssRules(readStyle(file), file)).flatMap((r) => r.declarations.filter((d) => d.prop === "--press-scale").map((d) => `${r.file} ${d.value}`));
    expect(values).toEqual(["themefx.css .98"]);
    // Nothing inside a pressed control moves: the part after ":active" holds no icon or label rule.
    for (const r of pressed.filter(moves)) expect(r.selector.split(":active").at(-1), r.selector).not.toMatch(/svg|img|strong|inner|cover/);
  });
});
