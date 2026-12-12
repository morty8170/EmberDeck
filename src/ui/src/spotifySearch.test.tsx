// Spotify library, search tab (happy-dom, host faked): for a search it does not send to Spotify (empty or longer than
// 100 characters) the host answers { items: [] } without `playlists`. The list must stay usable instead of failing on
// the missing field (until the typed command map showed it, the dialog content broke with a TypeError).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({ reads: [] as unknown[] }));
vi.mock("./bridge", async (original) => ({
  ...(await original<object>()),
  nativeAvailable: () => true,
  subscribe: () => () => undefined,
  call: async (method: string, args?: { part?: string; query?: string }) => {
    host.reads.push(args);
    if (method !== "spotify.read") return true;
    if (args?.part === "search") return (args.query ?? "").trim().length > 100 ? { items: [] } : { items: [{ uri: "spotify:track:1", name: "Example song", artists: "Example artist" }], playlists: [] };
    return args?.part === "queue" ? { current: null, items: [] } : { items: [] };
  },
}));
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { SpotifyLibrary } from "./Spotify";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render, settle, type } from "./test/dom";
import { act } from "react";

beforeEach(() => { fakeDeck.reset(); host.reads = []; });
afterEach(cleanup);
const waitForSearch = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 450)); }); await settle(); };

describe("Spotify search", () => {
  it("keeps the list when the host answers without playlists", async () => {
    await render(<SpotifyLibrary onClose={() => undefined} />);
    await click(getByRole("tab", "Suche"));
    await type(getByRole("textbox", "Spotify durchsuchen"), "x".repeat(120));
    await waitForSearch();
    expect(host.reads).toContainEqual({ part: "search", query: "x".repeat(120) });
    expect(document.body.textContent).not.toContain("Dieser Bereich konnte nicht angezeigt werden.");
    expect(queryByRole("textbox", "Spotify durchsuchen")).not.toBeNull();
    expect(queryByRole("button", /abspielen$/)).toBeNull();
  });
  it("lists the found songs of a normal search", async () => {
    await render(<SpotifyLibrary onClose={() => undefined} />);
    await click(getByRole("tab", "Suche"));
    await type(getByRole("textbox", "Spotify durchsuchen"), "example");
    await waitForSearch();
    expect(getByRole("button", "Example song abspielen")).toBeTruthy();
  });
});
