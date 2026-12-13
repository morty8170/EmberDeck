// Component tests (happy-dom, no host) for the hint card contents: the update notice (install or release page, why an
// automatic update waits), what's new (closes by itself after 25 s) and the community invitation. Escape inside a card
// gives its quiet answer. Versions invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { blur, cleanup, click, focus, getByRole, key, queryByRole, render } from "../test/dom";
import type { UpdateState } from "../types";
import { CommunityCard, NewsCard, newsCardMs, TourOfferCard, UpdateNoticeCard } from "./HintCards";

const release = (over: Partial<UpdateState> = {}): UpdateState => ({ status: "available", current: "0.25.2", latest: "0.26.0", canInstall: true, ...over });
beforeEach(() => fakeDeck.reset());
afterEach(cleanup);

describe("UpdateNoticeCard", () => {
  it("names the version and installs it on request", async () => {
    const onSkip = vi.fn(), onDetails = vi.fn();
    await render(<UpdateNoticeCard state={release()} mode="manual" game={false} onSkip={onSkip} onDetails={onDetails} />);
    const card = getByRole("region", "Update verfügbar");
    expect(card.textContent).toContain("EmberDeck 0.26.0 ist da.");
    await click(getByRole("button", "Jetzt aktualisieren", card));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("update.install");
    await click(getByRole("button", "Details", card));
    expect(onDetails).toHaveBeenCalled();
    await key(getByRole("button", "Später", card), "Escape");
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("leads copies that cannot install to the release page", async () => {
    await render(<UpdateNoticeCard state={release({ canInstall: false })} mode="auto" game={false} onSkip={() => undefined} onDetails={() => undefined} />);
    expect(queryByRole("button", "Jetzt aktualisieren")).toBeNull();
    await click(getByRole("button", "Auf GitHub ansehen"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("update.page");
  });

  it("says why an automatic update waits", async () => {
    await render(<UpdateNoticeCard state={release({ failedVersion: "0.26.0" })} mode="auto" game={false} onSkip={() => undefined} onDetails={() => undefined} />);
    expect(getByRole("region", "Update verfügbar").textContent).toContain("Das Update auf 0.26.0 wurde nicht abgeschlossen");
  });
});

describe("TourOfferCard", () => {
  it("starts the tour or declines it, also with Escape", async () => {
    const onStart = vi.fn(), onDecline = vi.fn();
    await render(<TourOfferCard onStart={onStart} onDecline={onDecline} />);
    const card = getByRole("region", "Tour anbieten");
    await click(getByRole("button", "Tour starten", card));
    await key(getByRole("button", "Nein, danke", card), "Escape");
    expect([onStart.mock.calls.length, onDecline.mock.calls.length]).toEqual([1, 1]);
  });
});

describe("NewsCard", () => {
  it("lists what is new and offers the short tour when the version has one", async () => {
    const onClose = vi.fn(), onAll = vi.fn(), onTour = vi.fn();
    await render(<NewsCard version="0.25.2" tour onClose={onClose} onAll={onAll} onTour={onTour} />);
    const card = getByRole("region", "Neu in Version 0.25.2");
    expect(getByRole("heading", "Neu in EmberDeck 0.25.2", card)).toBeTruthy();
    expect(card.querySelectorAll("li").length).toBeGreaterThan(0);
    expect(card.querySelectorAll("li").length).toBeLessThanOrEqual(3);
    await click(getByRole("button", "Neuheiten zeigen", card));
    await click(getByRole("button", "Alle Neuerungen", card));
    await click(getByRole("button", "Schließen", card));
    expect([onTour.mock.calls.length, onAll.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 1, 1]);
  });

  it("leads to all release notes when the version has no tour", async () => {
    const onAll = vi.fn();
    await render(<NewsCard version="0.25.2" tour={false} onClose={() => undefined} onAll={onAll} onTour={() => undefined} />);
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
  const show = () => render(<NewsCard version="0.25.2" tour onClose={onClose} onAll={() => undefined} onTour={() => undefined} />);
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

  it("leaves the other cards open until they are answered", async () => {
    await render(<TourOfferCard onStart={() => undefined} onDecline={onClose} />);
    expect(getByRole("region", "Tour anbieten").querySelector(".hint-timer")).toBeNull();
    await wait(120_000);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("CommunityCard", () => {
  it("offers Später first and Nein, danke when it comes back", async () => {
    const onLater = vi.fn(), onMember = vi.fn(), onJoin = vi.fn();
    await render(<CommunityCard lastChance={false} onLater={onLater} onMember={onMember} onJoin={onJoin} />);
    const card = getByRole("region", "EmberDeck-Community auf Discord");
    await click(getByRole("button", "Später", card));
    await click(getByRole("button", "Bin schon dabei", card));
    await click(getByRole("button", "Zum Discord-Server", card));
    expect([onLater.mock.calls.length, onMember.mock.calls.length, onJoin.mock.calls.length]).toEqual([1, 1, 1]);
    await render(<CommunityCard lastChance onLater={onLater} onMember={onMember} onJoin={onJoin} />);
    expect(getByRole("button", "Nein, danke")).toBeTruthy();
  });
});
