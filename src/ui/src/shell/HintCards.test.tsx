// Component tests (happy-dom, no host) for the hint card contents: the update notice (install or release page, why an
// automatic update waits) and the community invitation. Escape inside a card gives its quiet answer. Versions invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import type { UpdateState } from "../types";
import { CommunityCard, UpdateNoticeCard } from "./HintCards";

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
