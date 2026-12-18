// Component tests (happy-dom, no host) for the hint card contents: the update notice (install or release page, why an
// automatic update waits), what's new (closes by itself after 25 s) and the community invitation. Escape inside a card
// gives its quiet answer. Every card fits any window: its text scrolls, its buttons never do. Versions invented.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { AutoUpdateCard } from "../onboarding/Updates";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import type { UpdateState } from "../types";
import { ClaudeLimitsCard } from "./ClaudeLimitsNotice";
import { CommunityCard, RemoteOfferCard, TourOfferCard, UpdateNoticeCard } from "./HintCards";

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

  it("stays open until it is answered (only what's new closes by itself)", async () => {
    vi.useFakeTimers();
    try {
      const onDecline = vi.fn();
      await render(<TourOfferCard onStart={() => undefined} onDecline={onDecline} />);
      expect(getByRole("region", "Tour anbieten").querySelector(".hint-timer")).toBeNull();
      await act(async () => { vi.advanceTimersByTime(120_000); });
      expect(onDecline).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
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

// "Neu in EmberDeck" was cut off at the bottom of a window that is not very tall (0.30.0, 1293 × 803): the card grew
// with its text past the dock and the window's edge, and its main button could not be reached.
describe("hint cards fit any window", () => {
  const css = readFileSync(join(__dirname, "..", "onboarding", "setup.css"), "utf8");
  const rule = (selector: string) => {
    const at = css.indexOf(selector);
    expect(at, selector).toBeGreaterThanOrEqual(0);
    return css.slice(at).split("}")[0];
  };
  const noop = () => undefined;
  const cards: [string, ReactElement][] = [
    ["Tour anbieten", <TourOfferCard onStart={noop} onDecline={noop} />],
    ["Update verfügbar", <UpdateNoticeCard state={release()} mode="auto" game={false} onSkip={noop} onDetails={noop} />],
    ["Update wird installiert", <AutoUpdateCard latest="0.31.0" onLater={noop} onInstall={noop} />],
    ["Neu: EmberDeck auf Handy oder Tablet", <RemoteOfferCard windowUse onLater={noop} onDecline={noop} onSetUp={noop} />],
    ["EmberDeck-Community auf Discord", <CommunityCard lastChance={false} onLater={noop} onMember={noop} onJoin={noop} />],
    ["Claude-Limits", <ClaudeLimitsCard onKeep={noop} onEnable={noop} />],
  ];

  it("stays between the top edge and the dock; the text shrinks and scrolls, the buttons wrap and never shrink", () => {
    const card = rule(".hint-card {");
    // Bound to the window's height minus the dock (as the OLED banner above the dock: --dock-height) and the margins.
    expect(card).toMatch(/max-height:\s*calc\(100dvh - var\(--dock-height, 76px\) - \d+px\)/);
    expect(card).toMatch(/display:\s*flex;\s*flex-direction:\s*column/);
    const body = rule(".hint-card-body {");
    expect(body).toMatch(/min-height:\s*0/);
    expect(body).toMatch(/overflow-y:\s*auto/);
    const actions = rule(".hint-card-actions {");
    expect(actions).toMatch(/flex:\s*none/);
    expect(actions).toMatch(/flex-wrap:\s*wrap/);
    expect(Number(rule(".hint-card-actions > button {").match(/min-height:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(44);
  });

  it.each(cards)("%s: heading and text in the scrolling part, every button below it", async (label, element) => {
    await render(element);
    const card = getByRole("region", label);
    const body = card.querySelector(":scope > .hint-card-body");
    const actions = card.querySelector(":scope > .hint-card-actions");
    expect(body).not.toBeNull();
    expect(actions).not.toBeNull();
    expect(body!.querySelector("h2")).not.toBeNull();
    expect(body!.querySelector("button, .hint-card-actions")).toBeNull();
    const buttons = [...card.querySelectorAll("button")];
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    for (const button of buttons) expect(actions!.contains(button), button.textContent ?? "").toBe(true);
    // The actions follow the text (the time line of what's new may come after them; it lies on the edge).
    expect(body!.compareDocumentPosition(actions!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps the tour card inside the window too: its text scrolls, head, progress and buttons stay", () => {
    const card = rule(".tour-card {");
    // Tour.tsx placeCard keeps 16 px to every edge.
    expect(card).toMatch(/max-height:\s*calc\(100dvh - 32px\)/);
    expect(card).toMatch(/display:\s*flex;\s*flex-direction:\s*column/);
    const text = rule(".tour-card > p {");
    expect(text).toMatch(/min-height:\s*0/);
    expect(text).toMatch(/overflow-y:\s*auto/);
    expect(rule(".tour-progress {")).toMatch(/flex:\s*none/);
  });
});
