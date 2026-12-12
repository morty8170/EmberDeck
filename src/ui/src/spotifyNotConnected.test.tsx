// Spotify library without a connected account (happy-dom, host faked): the host answers every part with its empty
// state and `connected: false` instead of an error (so a dashboard without Spotify leaves no error in the log). The
// library still names the reason in each tab, as it did when the host answered with the error.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./bridge", async (original) => ({
  ...(await original<object>()),
  nativeAvailable: () => true,
  subscribe: () => () => undefined,
  // The answers of SpotifyService.NotConnected.
  call: async (method: string, args?: { part?: string }) => {
    if (method !== "spotify.read") return true;
    if (args?.part === "player") return { active: false, playing: false, device: null, track: null, liked: null, connected: false };
    if (args?.part === "queue") return { current: null, items: [], connected: false };
    return { items: [], connected: false };
  },
}));
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { SpotifyLibrary } from "./Spotify";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, render, settle as settleOnce } from "./test/dom";
import { act } from "react";

beforeEach(() => fakeDeck.reset());
afterEach(cleanup);
// The tabs read after a zero timeout (search waits for typing), so one macrotask first.
const settle = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); }); await settleOnce(); };

describe("Spotify library without an account", () => {
  it("names the reason in the tabs instead of an empty list", async () => {
    await render(<SpotifyLibrary onClose={() => undefined} />);
    await settle();
    expect(document.querySelector(".info-box.warn")?.textContent).toBe("Spotify ist nicht verbunden.");
    expect(document.body.textContent).not.toContain("Die Warteschlange ist leer.");
    await click(getByRole("tab", "Playlists"));
    await settle();
    expect(document.querySelector(".info-box.warn")?.textContent).toBe("Spotify ist nicht verbunden.");
    expect(document.querySelector(".sp-now")).toBeNull();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});
