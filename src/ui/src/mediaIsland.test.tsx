// Component tests (happy-dom, no host) for the audio island of the panel: its row above the cards does not depend on
// whether something plays. The live data and the WebView bridge are fakes; media values are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, render } from "./test/dom";
import { setLanguage } from "./i18n";
import { MediaIsland } from "./NowPlaying";
import type { Snapshot } from "./types";

const song = (title: string, source: string) => ({ available: true, title, artist: "Demo Ensemble", source, playing: true, position: 3, duration: 200, controls: { play: true, next: true, previous: true } }) as Snapshot["media"];
beforeEach(() => { setLanguage("de"); fakeDeck.reset(); });
afterEach(cleanup);
/** What keeps the row: the selector of design/details.css, one of both direct children. */
const row = () => document.querySelectorAll(".media-island, .media-island-slot").length;

describe("the row of the audio island", () => {
  it("stays while media appear, change their source and disappear", async () => {
    await render(<MediaIsland />);
    expect(row()).toBe(1);
    expect(document.querySelector(".media-island")).toBeNull();
    for (const media of [song("Slow Ember", "Demo-Player"), song("Second Ember", "Demo-Browser"), { available: false } as Snapshot["media"], undefined]) {
      await act(async () => { fakeDeck.actions.patchSnapshot({ media }); });
      expect(row()).toBe(1);
      expect(!!document.querySelector(".media-island")).toBe(!!media?.available);
    }
  });
  it("is the same in the editor, without a player to press there", async () => {
    fakeDeck.actions.patchSnapshot({ media: song("Slow Ember", "Demo-Player") });
    await render(<MediaIsland slot />);
    expect(row()).toBe(1);
    expect(document.querySelector("button")).toBeNull();
  });
  it("does not grow with the open player, which lies over the cards", async () => {
    fakeDeck.actions.patchSnapshot({ media: song("Slow Ember", "Demo-Player") });
    await render(<MediaIsland />);
    await click(getByRole("button", "Slow Ember: Player öffnen"));
    expect(document.querySelector(".mi-player")).not.toBeNull();
    const css = readFileSync(join(__dirname, "design", "details.css"), "utf8");
    const reserve = /:has\(>\.media-island,>\.media-island-slot\)>\.workspace\[data-view=standard\]\{([^}]*)\}/.exec(css)?.[1];
    expect(reserve).toContain("var(--island-size)");
    expect(css).not.toContain(".media-island.open)");
  });
});
