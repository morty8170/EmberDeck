// Component tests (happy-dom, no host) for "Neu in EmberDeck" as a large card over the deck (NewsSpotlight.tsx): what it
// lists, its buttons, that it never speaks for the anonymous usage numbers, a tap beside it closes it like "Schließen",
// it closes by itself after 25 s (waiting while pointer or focus is on it), and it stays inside any window.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { blur, cleanup, click, focus, getByRole, key, queryByRole, render } from "../test/dom";
import { confirmArmMs } from "../twoStep";
import { designWaitMs, NewsSpotlight, newsCardMs } from "./NewsSpotlight";
import { cardRelease, releaseFor } from "./whatsNew";

beforeEach(() => fakeDeck.reset());
afterEach(cleanup);

describe("NewsSpotlight", () => {
  it("lists what is new and offers the short tour when the version has one", async () => {
    const onClose = vi.fn(), onAll = vi.fn(), onTour = vi.fn();
    await render(<NewsSpotlight version="0.25.2" tour onClose={onClose} onAll={onAll} onTour={onTour} />);
    const card = getByRole("region", "Neu in Version 0.25.2");
    expect(getByRole("heading", "Neu in EmberDeck 0.25.2", card)).toBeTruthy();
    expect(card.querySelectorAll("li").length).toBeGreaterThan(0);
    expect(card.querySelectorAll("li").length).toBeLessThanOrEqual(6);
    await click(getByRole("button", "Neuheiten zeigen", card));
    await click(getByRole("button", "Alle Neuerungen", card));
    await click(getByRole("button", "Schließen", card));
    expect([onTour.mock.calls.length, onAll.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 1, 1]);
  });

  it("tells whoever skipped the feature release what that one brought, everyone else what this one fixes", async () => {
    const shown = async (seenVersion?: string) => {
      cleanup();
      const profile = defaultProfile();
      profile.settings.onboarding = { setup: "done", seenVersion };
      fakeDeck.reset({ profile });
      await render(<NewsSpotlight version="0.35.1" tour={false} onClose={() => undefined} onAll={() => undefined} onTour={() => undefined} />);
      return [...getByRole("region", "Neu in Version 0.35.1").querySelectorAll("li")].map((li) => li.textContent);
    };
    expect(await shown("0.35.0")).toEqual(releaseFor("0.35.1")!.items);
    expect(await shown("0.34.0")).toEqual(releaseFor("0.35.0")!.items.slice(0, 6));
    // Nothing recorded: a profile from before the notes existed.
    expect(await shown()).toEqual(releaseFor("0.35.0")!.items.slice(0, 6));
  });

  it("never speaks for the anonymous usage numbers: they are opt-in with a question of their own", async () => {
    // A notice that closes by itself can never stand for a decision (usage/ConsentDialog.tsx asks).
    await render(<NewsSpotlight version="0.25.2" tour={false} onClose={() => undefined} onAll={() => undefined} onTour={() => undefined} />);
    expect(getByRole("region", "Neu in Version 0.25.2").textContent).not.toMatch(/anonym|Nutzungszahlen/);
  });

  it("says in one calm line where more skipped tours are, without extra buttons", async () => {
    await render(<NewsSpotlight version="0.25.2" tour earlier onClose={() => undefined} onAll={() => undefined} onTour={() => undefined} />);
    const card = getByRole("region", "Neu in Version 0.25.2");
    expect(card.textContent).toContain("Touren zu früheren Versionen findest du unter Hilfe & Info.");
    expect(card.querySelectorAll("button").length).toBe(3);
    cleanup();
    await render(<NewsSpotlight version="0.25.2" tour onClose={() => undefined} onAll={() => undefined} onTour={() => undefined} />);
    expect(getByRole("region", "Neu in Version 0.25.2").textContent).not.toContain("früheren Versionen");
  });

  it("leads to all release notes when the version has no tour", async () => {
    const onAll = vi.fn();
    await render(<NewsSpotlight version="0.25.2" tour={false} onClose={() => undefined} onAll={onAll} onTour={() => undefined} />);
    expect(queryByRole("button", "Neuheiten zeigen")).toBeNull();
    await click(getByRole("button", "Mehr ansehen"));
    expect(onAll).toHaveBeenCalled();
  });
});

describe("the notes for the card", () => {
  it("are the version's own unless its feature release was skipped", () => {
    const from = (seen: string | undefined, version: string) => cardRelease(seen, version)?.version;
    expect([from("0.35.0", "0.35.1"), from("0.35.1", "0.35.1"), from("0.34.0", "0.35.0")]).toEqual(["0.35.1", "0.35.1", "0.35.0"]);
    expect([from("0.34.0", "0.35.1"), from("0.33.1", "0.35.1"), from(undefined, "0.35.1")]).toEqual(["0.35.0", "0.35.0", "0.35.0"]);
    // No notes for the feature release, or none at all.
    expect([from("0.14.0", "0.16.1"), from("0.1.0", "9.9.9")]).toEqual(["0.16.0", undefined]);
  });
});

describe("NewsCard closes by itself", () => {
  let onClose: ReturnType<typeof vi.fn<() => void>>;
  const card = () => getByRole("region", "Neu in Version 0.25.2");
  const line = () => card().querySelector<HTMLElement>(".hint-timer > i")!;
  const wait = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
  // React derives pointer enter and leave from over/out events at its root.
  const pointer = (type: "pointerover" | "pointerout") =>
    act(async () => { card().dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: type === "pointerout" ? document.body : null })); });
  const show = () => render(<NewsSpotlight version="0.25.2" tour onClose={onClose} onAll={() => undefined} onTour={() => undefined} />);
  beforeEach(() => {
    vi.useFakeTimers(); onClose = vi.fn<() => void>();
    // Motion switched on: "Bewegung reduzieren" is on by default, and these tests are about the line that runs out.
    const profile = defaultProfile();
    profile.settings.reducedMotion = false;
    fakeDeck.reset({ profile });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("after 25 s, like Schließen, with a quiet line instead of a number and a description for screen readers", async () => {
    await show();
    expect(newsCardMs).toBe(25_000);
    expect(document.getElementById(card().getAttribute("aria-describedby")!)?.textContent).toContain("von selbst");
    const timer = card().querySelector(".hint-timer")!;
    expect(timer.getAttribute("aria-hidden")).toBe("true");
    expect(timer.textContent).toBe("");
    expect(line().style.animationDuration).toBe("25000ms");
    await wait(24_900);
    expect(onClose).not.toHaveBeenCalled();
    await wait(100);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("waits while the pointer is on the card and goes on with the time that was left", async () => {
    await show();
    await wait(10_000);
    await pointer("pointerover");
    expect(card().hasAttribute("data-paused")).toBe(true); // the line stands still too (animation-play-state)
    await wait(60_000);
    expect(onClose).not.toHaveBeenCalled();
    await pointer("pointerout");
    expect(card().hasAttribute("data-paused")).toBe(false);
    await wait(14_900);
    expect(onClose).not.toHaveBeenCalled();
    await wait(100);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("waits while the focus is on the card", async () => {
    await show();
    const close = getByRole("button", "Schließen", card());
    await wait(5_000);
    await focus(close);
    expect(card().hasAttribute("data-paused")).toBe(true);
    await wait(60_000);
    expect(onClose).not.toHaveBeenCalled();
    await blur(close);
    await wait(19_900);
    expect(onClose).not.toHaveBeenCalled();
    await wait(100);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("with reduced motion the line does not move but jumps in steps, and the time still counts", async () => {
    const profile = defaultProfile();
    profile.settings.reducedMotion = true;
    fakeDeck.reset({ profile });
    await show();
    expect(card().querySelector(".hint-timer")!.classList.contains("stepped")).toBe(true);
    expect(line().style.animationDuration).toBe("");
    expect(line().style.transform).toBe("scaleX(1)");
    await wait(5_500);
    expect(line().style.transform).toBe("scaleX(0.8)");
    await wait(10_000);
    expect(line().style.transform).toBe("scaleX(0.4)");
    await wait(9_400);
    expect(onClose).not.toHaveBeenCalled();
    await wait(100);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

});

describe("NewsSpotlight asks for the design first", () => {
  const card = () => getByRole("region", "Neu in Version 0.25.2");
  const question = () => queryByRole("group", "Welches Design gefällt dir?");
  const wait = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
  let onClose: ReturnType<typeof vi.fn<() => void>>, onPostpone: ReturnType<typeof vi.fn<() => void>>;
  // "Weiter" as useTour answers it: the question is passed and what's new follows.
  function Card({ only = false }: { only?: boolean }) {
    const [design, setDesign] = useState(true);
    return <NewsSpotlight version="0.25.2" tour design={design} designOnly={only} onNext={() => setDesign(false)} onClose={onClose} onAll={() => undefined} onTour={() => undefined} onPostpone={onPostpone} />;
  }
  const show = () => render(<Card />);
  beforeEach(() => { vi.useFakeTimers(); onClose = vi.fn<() => void>(); onPostpone = vi.fn<() => void>(); });
  afterEach(() => { vi.useRealTimers(); });

  it("alone, with a way out and the way on; what's new and the tour follow", async () => {
    await show();
    expect(question()).toBeTruthy();
    expect(card().querySelectorAll(".news-items li")).toHaveLength(0);
    expect(card().textContent).toContain("jederzeit unter Einstellungen → Aussehen → Themes");
    expect([...card().querySelectorAll(".hint-card-actions button")].map((b) => b.textContent)).toEqual(["Schließen", "Weiter"]);
    await click(getByRole("button", "Weiter", card()));
    expect(question()).toBeNull();
    expect(card().querySelectorAll(".news-items li").length).toBeGreaterThan(0);
    expect(getByRole("button", "Neuheiten zeigen", card())).toBeTruthy();
    // Without a tap on a design nothing was chosen.
    expect(fakeDeck.profile.settings.interfaceDesign).toBeUndefined();
  });

  it("a tap applies the design and stays on the question", async () => {
    await show();
    await click(getByRole("button", "Glass", card()));
    expect(fakeDeck.profile.settings.interfaceDesign).toBe("glass");
    expect(getByRole("button", "Glass", card()).getAttribute("aria-pressed")).toBe("true");
    expect(question()).toBeTruthy();
  });

  it("does not close by itself while someone chooses; left alone it waits for the next start", async () => {
    await show();
    expect(card().querySelector(".hint-timer")).toBeNull();
    expect(card().hasAttribute("aria-describedby")).toBe(false);
    await wait(designWaitMs - 1000);
    expect([onClose.mock.calls.length, onPostpone.mock.calls.length]).toEqual([0, 0]);
    await wait(1000);
    expect([onClose.mock.calls.length, onPostpone.mock.calls.length]).toEqual([0, 1]);
  });

  it("a design chosen and then left alone: what's new comes at the next start, after the full time again", async () => {
    await show();
    await wait(designWaitMs / 2);
    await click(getByRole("button", "Classic", card()));
    await wait(designWaitMs - 1000);
    expect(onPostpone).not.toHaveBeenCalled();
    await wait(1000);
    expect([onClose.mock.calls.length, onPostpone.mock.calls.length]).toEqual([0, 1]);
  });

  it("closes by itself again once what's new shows, with its full time", async () => {
    await show();
    await wait(60_000);
    await click(getByRole("button", "Weiter", card()));
    // The keyboard's way: the focus goes on to the heading, and the card waits while it is there.
    expect(document.activeElement).toBe(getByRole("heading", "Neu in EmberDeck 0.25.2", card()));
    await wait(60_000);
    expect(onClose).not.toHaveBeenCalled();
    await blur(document.activeElement!);
    await wait(newsCardMs - 100);
    expect(onClose).not.toHaveBeenCalled();
    await wait(100);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a tap on Weiter leaves the focus out, so the time runs", async () => {
    await show();
    const next = getByRole("button", "Weiter", card());
    await focus(next);
    await act(async () => { next.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); });
    expect(card().contains(document.activeElement)).toBe(false);
    await wait(newsCardMs);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape answers it like Schließen; a tap beside it is no answer, and none in the first moment", async () => {
    await show();
    await click(document.querySelector(".hint-backdrop")!);
    expect([onClose.mock.calls.length, onPostpone.mock.calls.length]).toEqual([0, 0]);
    await wait(confirmArmMs);
    await click(document.querySelector(".hint-backdrop")!);
    expect([onClose.mock.calls.length, onPostpone.mock.calls.length]).toEqual([0, 1]);
    await key(getByRole("button", "Glass", card()), "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(fakeDeck.profile.settings.interfaceDesign).toBeUndefined();
  });

  it("alone on a quiet version's card: nothing follows it", async () => {
    await render(<Card only />);
    expect([...card().querySelectorAll(".hint-card-actions button")].map((b) => b.textContent)).toEqual(["Schließen", "Fertig"]);
    await click(getByRole("button", "Fertig", card()));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("says for phones and tablets that they follow, only where they are used", async () => {
    for (const [usage, shown] of [["panel", false], [null, false], ["devices", true], ["both", true]] as const) {
      await render(<NewsSpotlight version="0.25.2" tour design usage={usage} onClose={onClose} onAll={() => undefined} onTour={() => undefined} />);
      expect(card().textContent!.includes("auf Handy und Tablet"), String(usage)).toBe(shown);
      cleanup();
    }
  });
});

describe("NewsSpotlight over the deck", () => {
  it("dims the deck behind it; a tap beside the card closes it like Schließen, but not in the first moment", async () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    await render(<NewsSpotlight version="0.25.2" tour={false} onClose={onClose} onAll={() => undefined} onTour={() => undefined} />);
    const backdrop = document.querySelector<HTMLElement>(".hint-backdrop");
    expect(backdrop?.getAttribute("aria-hidden")).toBe("true");
    expect(getByRole("region", "Neu in Version 0.25.2").classList.contains("news-spotlight")).toBe(true);
    await click(backdrop!);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(confirmArmMs); });
    await click(backdrop!);
    expect(onClose).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("stays inside any window: centred with a margin, the text scrolls and the buttons stay", () => {
    const css = readFileSync(join(__dirname, "..", "styles", "news.css"), "utf8");
    const card = css.slice(css.indexOf(".hint-card.news-spotlight {")).split("}")[0];
    expect(card).toMatch(/max-height:\s*calc\(100dvh - 48px\)/);
    expect(card).toMatch(/margin:\s*auto/);
    expect(card).toMatch(/width:\s*min\(calc\(820px \* var\(--font-scale\)\), calc\(100vw - 48px\)\)/);
  });
});
