// The tours in Hilfe & Info (HelpPanel.tsx). "Tour fortsetzen" goes on with what is left, also with a chapter started again
// and paused. "Frühere Neuheiten-Touren": the tours not offered yet, each startable; a started one leaves the list, "Liste
// ausblenden" empties it. happy-dom, no host; the app version is invented (0.34.0).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => {
  const hooks = (await import("../test/fakeDeck")).fakeDeckHooks;
  return { ...(await original<object>()), ...hooks, useDeckStatus: () => ({ ...hooks.useDeckStatus(), version: "0.34.0" }) };
});

import { defaultProfile } from "../profile";
import { tourRunFor } from "../shell/tourRuns";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, nameOf, render } from "../test/dom";
import type { EarlierTour } from "./newsTour";
import { HelpPanel } from "./HelpPanel";
import { chaptersFor } from "./tourChapters";
import type { Profile, Usage } from "../types";

const profileWith = (seenVersion: string, toursOffered?: string[]): Profile => {
  const p = defaultProfile();
  p.settings.onboarding = { setup: "done", seenVersion, tour: { done: ["basics"] }, toursOffered };
  return p;
};
const entries = () => [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Frühere Neuheiten-Touren"] button')];
const hide = () => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Liste ausblenden");

beforeEach(() => fakeDeck.reset());
afterEach(cleanup);

/** What the first button of the help says and starts (as the tour then runs it), with these chapters seen and one paused. */
async function firstButton(done: string[], resume?: { chapter: string; step: number }, usage: Usage | null = null) {
  const profile = defaultProfile(), start = vi.fn<(ids?: string[]) => void>();
  profile.settings.onboarding = { setup: "done", seenVersion: "0.34.0", tour: { done, resume } };
  fakeDeck.reset({ profile });
  await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={start} onOpenTab={vi.fn()} usage={usage} />);
  const button = document.querySelector(".help-actions .primary-button")!;
  await click(button);
  expect(start).toHaveBeenCalledOnce();
  const run = tourRunFor(fakeDeck.profile, emptySnapshot, start.mock.calls[0][0], usage);
  return { name: nameOf(button), chapters: run?.chapters.map((c) => c.id), at: run && [run.chapters[run.chapter].id, run.step] };
}
const all = (usage: Usage | null = null) => chaptersFor(defaultProfile(), emptySnapshot, { usage }).map((c) => c.id);

describe("Hilfe & Info: the tour", () => {
  it("starts from the beginning when nothing or everything was seen", async () => {
    for (const done of [[], all()]) {
      expect(await firstButton(done)).toEqual({ name: "Tour starten", chapters: all(), at: [all()[0], 0] });
      cleanup();
    }
  });

  it("goes on where it was paused, then with the chapters not seen yet", async () => {
    expect(await firstButton([], { chapter: "edit", step: 2 })).toEqual({ name: "Tour fortsetzen", chapters: all(), at: ["edit", 2] });
  });

  it("goes on in a chapter seen before that was started again and paused", async () => {
    // Everything was seen: only that chapter is left.
    expect(await firstButton(all(), { chapter: "edit", step: 1 })).toEqual({ name: "Tour fortsetzen", chapters: ["edit"], at: ["edit", 1] });
    cleanup();
    // Others are left as well: they follow, and the paused one is not passed over.
    expect(await firstButton(["basics", "edit"], { chapter: "basics", step: 1 }))
      .toEqual({ name: "Tour fortsetzen", chapters: all().filter((id) => id !== "edit"), at: ["basics", 1] });
  });

  it("goes on with the first chapter not seen yet when none is paused", async () => {
    const left = all().filter((id) => id !== "basics" && id !== "edit");
    expect(await firstButton(["basics", "edit"])).toEqual({ name: "Tour fortsetzen", chapters: left, at: [left[0], 0] });
  });

  it("starts from the beginning when only a chapter is left that this window does not have", async () => {
    expect(await firstButton(all("devices"), { chapter: "edit", step: 1 }, "devices")).toEqual({ name: "Tour starten", chapters: all("devices"), at: ["devices", 0] });
  });
});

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
