// Component tests (happy-dom, no host) for "Neu in EmberDeck" as a large card over the deck (NewsSpotlight.tsx): what it
// lists, its buttons, that it never speaks for the anonymous usage numbers, a tap beside it closes it like "Schließen",
// it closes by itself after 25 s (waiting while pointer or focus is on it), and it stays inside any window.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { blur, cleanup, click, focus, getByRole, queryByRole, render } from "../test/dom";
import { NewsSpotlight, newsCardMs } from "./NewsSpotlight";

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

  it("never speaks for the anonymous usage numbers: they are opt-in with a question of their own", async () => {
    // A notice that closes by itself can never stand for a decision (usage/ConsentDialog.tsx asks).
    await render(<NewsSpotlight version="0.25.2" tour={false} onClose={() => undefined} onAll={() => undefined} onTour={() => undefined} />);
    expect(getByRole("region", "Neu in Version 0.25.2").textContent).not.toMatch(/anonym|Nutzungszahlen/);
  });

  it("leads to all release notes when the version has no tour", async () => {
    const onAll = vi.fn();
    await render(<NewsSpotlight version="0.25.2" tour={false} onClose={() => undefined} onAll={onAll} onTour={() => undefined} />);
    expect(queryByRole("button", "Neuheiten zeigen")).toBeNull();
    await click(getByRole("button", "Mehr ansehen"));
    expect(onAll).toHaveBeenCalled();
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

describe("NewsSpotlight that stays (whatsNew `stay`, 0.33.1: the usage numbers in full)", () => {
  const card = () => getByRole("region", "Neu in Version 0.33.1");
  beforeEach(() => {
    vi.useFakeTimers();
    const profile = defaultProfile();
    profile.settings.reducedMotion = false;
    fakeDeck.reset({ profile });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("shows everything about the usage numbers on the card, never closes by itself or by a tap beside it", async () => {
    const onClose = vi.fn(), onAll = vi.fn();
    await render(<NewsSpotlight version="0.33.1" tour={false} onClose={onClose} onAll={onAll} onTour={() => undefined} />);
    const text = card().textContent ?? "";
    for (const part of ["Zustimmung", "zufällige ID", "alle 30 Minuten", "keine IP-Adressen", "Einstellungen › Hilfe & Info › Nutzungszahlen", "Community-Zahlen"])
      expect(text).toContain(part);
    expect(card().classList.contains("news-stay")).toBe(true);
    expect(card().querySelector(".hint-timer")).toBeNull();
    expect(card().hasAttribute("aria-describedby")).toBe(false);
    expect(queryByRole("button", "Mehr ansehen")).toBeNull();
    await act(async () => { vi.advanceTimersByTime(10 * 60_000); });
    await click(document.querySelector<HTMLElement>(".hint-backdrop")!);
    expect(onClose).not.toHaveBeenCalled();
    await click(getByRole("button", "Alle Neuerungen", card()));
    expect(onAll).toHaveBeenCalledTimes(1);
    await click(getByRole("button", "Verstanden", card()));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape still answers it like Verstanden", async () => {
    const onClose = vi.fn();
    await render(<NewsSpotlight version="0.33.1" tour={false} onClose={onClose} onAll={() => undefined} onTour={() => undefined} />);
    await act(async () => { getByRole("button", "Verstanden", card()).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("only 0.33.1 stays: the version before keeps the 25 s", async () => {
    const { releaseFor } = await import("./whatsNew");
    expect(releaseFor("0.33.1")?.stay).toBe(true);
    expect(releaseFor("0.33.0")?.stay).toBe(false);
    expect(releaseFor("0.25.2")?.stay).toBe(false);
  });
});

describe("NewsSpotlight over the deck", () => {
  it("dims the deck behind it; a tap beside the card closes it like Schließen", async () => {
    const onClose = vi.fn();
    await render(<NewsSpotlight version="0.25.2" tour={false} onClose={onClose} onAll={() => undefined} onTour={() => undefined} />);
    const backdrop = document.querySelector<HTMLElement>(".hint-backdrop");
    expect(backdrop?.getAttribute("aria-hidden")).toBe("true");
    expect(getByRole("region", "Neu in Version 0.25.2").classList.contains("news-spotlight")).toBe(true);
    await click(backdrop!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays inside any window: centred with a margin, the text scrolls and the buttons stay", () => {
    const css = readFileSync(join(__dirname, "..", "styles", "news.css"), "utf8");
    const card = css.slice(css.indexOf(".hint-card.news-spotlight {")).split("}")[0];
    expect(card).toMatch(/max-height:\s*calc\(100dvh - 48px\)/);
    expect(card).toMatch(/margin:\s*auto/);
    expect(card).toMatch(/width:\s*min\(820px, calc\(100vw - 48px\)\)/);
  });
});
