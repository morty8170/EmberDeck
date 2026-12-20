// "Frühere Neuheiten-Touren" in Hilfe & Info (HelpPanel.tsx): the tours not offered yet, each startable; a started one
// leaves the list, "Liste ausblenden" empties it. happy-dom, no host; the app version is invented (0.34.0).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => {
  const hooks = (await import("../test/fakeDeck")).fakeDeckHooks;
  return { ...(await original<object>()), ...hooks, useDeckStatus: () => ({ ...hooks.useDeckStatus(), version: "0.34.0" }) };
});

import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, render } from "../test/dom";
import type { EarlierTour } from "./newsTour";
import { HelpPanel } from "./HelpPanel";
import type { Profile } from "../types";

const profileWith = (seenVersion: string, toursOffered?: string[]): Profile => {
  const p = defaultProfile();
  p.settings.onboarding = { setup: "done", seenVersion, tour: { done: ["basics"] }, toursOffered };
  return p;
};
const entries = () => [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Frühere Neuheiten-Touren"] button')];
const hide = () => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Liste ausblenden");

beforeEach(() => fakeDeck.reset());
afterEach(cleanup);

describe("Hilfe & Info: earlier what's-new tours", () => {
  it("lists the newest tours not offered yet with version and short title, each one a button with its own name", async () => {
    fakeDeck.reset({ profile: profileWith("0.33.1", []) });
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} onEarlierTour={vi.fn()} />);
    expect(entries().map((b) => b.querySelector("strong")?.textContent)).toEqual([
      "0.31 – Android-App", "0.30 – Raster, Min/Max und Visualizer", "0.29 – Hilfe bei der Handy-Verbindung", "0.28 – Handy und Tablet", "0.27 – Problem melden",
    ]);
    expect(document.body.textContent).toContain("Frühere Neuheiten-Touren, die du noch nicht gesehen hast:");
  });

  it("starts the chosen tour and, once it counts as offered, it leaves the list", async () => {
    fakeDeck.reset({ profile: profileWith("0.33.1", []) });
    const onEarlierTour = vi.fn((entry: EarlierTour) => fakeDeck.actions.update((p: Profile) => { p.settings.onboarding!.toursOffered = entry.keys; }));
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} onEarlierTour={onEarlierTour} />);
    await click(entries()[0]);
    expect(onEarlierTour).toHaveBeenCalledOnce();
    expect(onEarlierTour.mock.calls[0][0]).toMatchObject({ id: "0.31.0", version: "0.31" });
    expect(entries().map((b) => b.querySelector("strong")?.textContent?.slice(0, 4))).not.toContain("0.31");
  });

  it("shows nothing when all tours up to the seen version were offered, and nothing without the callback", async () => {
    fakeDeck.reset({ profile: profileWith("0.33.0") });
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} onEarlierTour={vi.fn()} />);
    expect(entries().length).toBe(0);
    expect(hide()).toBeUndefined();
    cleanup();
    fakeDeck.reset({ profile: profileWith("0.33.1", []) });
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} />);
    expect(entries().length).toBe(0);
  });

  it("\"Liste ausblenden\" counts every tour as offered", async () => {
    fakeDeck.reset({ profile: profileWith("0.33.1", []) });
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} onEarlierTour={vi.fn()} />);
    await click(hide()!);
    expect(entries().length).toBe(0);
    expect(fakeDeck.profile.settings.onboarding?.toursOffered).toContain("0.31.0");
    expect(fakeDeck.profile.settings.onboarding?.seenVersion).toBe("0.33.1");
  });
});
