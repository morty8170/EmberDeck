// Component test (happy-dom): a Shortcuts widget filtered to a group that has no shortcut (any more, e.g. after the
// group was renamed or its last shortcut deleted) says so and leads to the shortcut settings, instead of an empty card.
// The deck is the fake from test/fakeDeck; shortcuts are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "../test/fakeDeck";
import { defaultProfile } from "../profile";
import { ShortcutsWidget } from "./Shortcuts";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import type { Profile } from "../types";

function profileWith(shortcuts: Profile["shortcuts"]) {
  const profile = defaultProfile();
  profile.shortcuts = shortcuts;
  return profile;
}
const audio = { id: "a", label: "Audio", type: "system", target: "sound", group: "System" } as Profile["shortcuts"][number];
const game = { id: "g", label: "Example game", type: "url", target: "https://example.com/play", group: "Spiele" } as Profile["shortcuts"][number];

beforeEach(() => fakeDeck.reset({ profile: profileWith([audio, game]) }));
afterEach(cleanup);

describe("Shortcuts widget with a group", () => {
  it("shows an empty state with a way to the settings when the group has no shortcut", async () => {
    const opened: string[] = [];
    const listen = (event: Event) => opened.push((event as CustomEvent<string>).detail);
    window.addEventListener("emberdeck:open-settings", listen);
    try {
      await render(<ShortcutsWidget group="Leer" />);
      expect(document.body.textContent).toContain("Keine Shortcuts in der Gruppe Leer");
      expect(queryByRole("button", "Audio")).toBeNull();
      await click(getByRole("button", "Shortcuts bearbeiten"));
      expect(opened).toEqual(["shortcuts"]);
    } finally { window.removeEventListener("emberdeck:open-settings", listen); }
  });

  it("lists the group's shortcuts and no empty state when the group has some", async () => {
    await render(<ShortcutsWidget group="Spiele" />);
    expect(getByRole("button", "Example game")).toBeTruthy();
    expect(queryByRole("button", "Audio")).toBeNull();
    expect(document.body.textContent).not.toContain("Keine Shortcuts in der Gruppe");
  });

  it("keeps the general empty state when there are no shortcuts at all", async () => {
    fakeDeck.reset({ profile: profileWith([]) });
    await render(<ShortcutsWidget group="Leer" />);
    expect(document.body.textContent).toContain("Platz für deine Favoriten");
    expect(document.body.textContent).not.toContain("Keine Shortcuts in der Gruppe");
  });
});
