// Component test (happy-dom, no host): a shortcut's step "Theme wechseln" reaches the panel as the host event "theme".
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({ handlers: new Set<(data: { id: string }) => void>() }));
vi.mock("../bridge", async (original) => ({
  ...(await original<object>()),
  subscribe: (event: string, handler: (data: { id: string }) => void) => {
    if (event !== "theme") return () => undefined;
    host.handlers.add(handler);
    return () => { host.handlers.delete(handler); };
  },
}));
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { defaultProfile } from "../profile";
import { cleanup, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Profile } from "../types";
import { useThemeStep } from "./useThemeStep";

function Probe() { useThemeStep(); return null; }
const ask = (id: string) => act(async () => { for (const handler of host.handlers) handler({ id }); });
/** What the last update makes of a profile. */
const changed = () => {
  const profile = defaultProfile();
  (fakeDeck.actions.update.mock.calls.at(-1)![0] as (p: Profile) => void)(profile);
  return profile.settings;
};

beforeEach(() => { host.handlers.clear(); fakeDeck.reset(); });
afterEach(cleanup);

describe("useThemeStep", () => {
  it("takes the theme", async () => {
    await render(<Probe />);
    await ask("preset:cats");
    expect(changed().style).toBe("cats");
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
  it("says calmly when the theme is gone or has its season later, and changes nothing", async () => {
    vi.useFakeTimers({ now: new Date(2026, 6, 1), toFake: ["Date"] });
    try {
      await render(<Probe />);
      for (const id of ["own-theme-that-was-deleted", "preset:xmas"]) await ask(id);
      expect(fakeDeck.actions.update).not.toHaveBeenCalled();
      expect(fakeDeck.actions.toast.mock.calls.map(([text]) => text)).toEqual(["Dieses Theme gibt es gerade nicht.", "Dieses Theme gibt es gerade nicht."]);
    } finally { vi.useRealTimers(); }
  });
});
