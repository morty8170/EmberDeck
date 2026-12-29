// Component tests (happy-dom, no host): a profile file somebody else may have made, taken over in the settings or in the recovery
// dialog. The host remembers what stands in the file until the interface says, exactly once and whatever happened, that it is done with
// it: nothing the person builds later may count as foreign because of what was not taken over (threat model T2). Invented profiles.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { SettingsDialog } from "../dialogs/SettingsDialog";
import { defaultProfile } from "../profile";
import { cleanup, click, getByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Profile } from "../types";
import { LoadErrorDialog } from "./Recovery";

const file = (): Profile => {
  const profile = defaultProfile();
  profile.shortcuts = [{ id: "f", label: "Fremd", type: "url", target: "https://example.com/" }];
  profile.settings.hotkeys = { enabled: true, bindings: { discordMute: "Ctrl+Alt+N", lock: "Ctrl+Alt+L" } };
  return profile;
};
/** As the host hands a file over: with its number. */
const read = (data: unknown) => ({ file: 7, data });
const broken = { version: 1, layouts: 5 };
/** The host's answers; everything else is `true`. */
const answers = (over: Record<string, unknown>) => fakeDeck.actions.run.mockImplementation(async (method: string) =>
  method in over ? over[method] : method === "backups.list" ? [{ id: "2026-12-27" }] : method === "profiles.list" ? undefined : true);
/** How often the interface was done with the file (DeckContext: saved, then forgotten by the host), always by its number: another one
 * may have been read meanwhile. */
const done = () => {
  const calls = fakeDeck.actions.fileDone.mock.calls;
  for (const args of calls) expect(args).toEqual([7]);
  return calls.length;
};

const ways = [
  { name: "settings", open: () => render(<SettingsDialog actions={null} onClose={vi.fn()} mode="standard" initialTab="layouts" />), button: "Importieren" },
  { name: "recovery", open: () => render(<LoadErrorDialog reason="Die Profildatei ist beschädigt oder nicht lesbar." />), button: "Datei importieren …" },
];

// The recovery loads the marks with the first file; here they are there from the start (fileMarks.test.tsx: when they are missing).
beforeAll(async () => { await import("./fileMarks"); });
beforeEach(() => { fakeDeck.reset(); });
afterEach(cleanup);

describe.each(ways)("a profile file in the $name", ({ open, button }) => {
  const take = async () => { await open(); await settle(); await click(getByRole("button", button)); await settle(); };
  it("that is taken over is done once it is in the profile", async () => {
    answers({ "profile.import": read(file()) });
    await take();
    expect(fakeDeck.profile.shortcuts.map((s) => s.label)).toEqual(["Fremd"]);
    expect(fakeDeck.profile.shortcuts[0]).toMatchObject({ confirm: true, imported: true });
    expect(done()).toBe(1);
    expect(fakeDeck.actions.fileDone.mock.invocationCallOrder[0]).toBeGreaterThan(fakeDeck.actions.replace.mock.invocationCallOrder[0]);
    if (button.startsWith("Datei")) expect(fakeDeck.actions.fileDone.mock.invocationCallOrder[0]).toBeGreaterThan(fakeDeck.actions.clearLoadError.mock.invocationCallOrder[0]);
  });
  it("that cannot be read is done", async () => {
    answers({ "profile.import": read(broken) });
    await take();
    expect(fakeDeck.profile.shortcuts.map((s) => s.label)).not.toContain("Fremd");
    expect(done()).toBe(1);
  });
  it("that is not taken over is done", async () => {
    answers({ "profile.import": read(file()) });
    fakeDeck.actions.replace.mockImplementation(() => false);
    await take();
    expect(done()).toBe(1);
  });
  it("that nobody chose is none", async () => {
    answers({ "profile.import": null });
    await take();
    expect(done()).toBe(0);
  });
  it("never switches the keyboard shortcuts of somebody else on: a key press asks nobody", async () => {
    answers({ "profile.import": read(file()) });
    await take();
    expect(fakeDeck.profile.settings.hotkeys?.enabled ?? false).toBe(false);
  });
});

it("asks about nothing the person has already: the settings compare with the shown profile, the recovery has none to compare with", async () => {
  for (const [{ open, button }, marks] of [[ways[0], [undefined, undefined]], [ways[1], [true, true]]] as const) {
    cleanup();
    fakeDeck.reset();
    fakeDeck.profile.shortcuts = [{ id: "mine", label: "Meins", type: "url", target: "https://example.com/" }];
    answers({ "profile.import": read(file()) });
    await open(); await settle(); await click(getByRole("button", button)); await settle();
    const [{ label, confirm, imported }] = fakeDeck.profile.shortcuts;
    expect([label, confirm, imported]).toEqual(["Fremd", ...marks]);
  }
});

describe("the recovery dialog", () => {
  it("keeps the keys of a file switched off and says so, and leaves those of an own backup alone", async () => {
    answers({ "profile.import": read(file()), "backups.read": file() });
    await render(<LoadErrorDialog reason="x" />);
    await settle();
    await click(getByRole("button", "Datei importieren …"));
    await settle();
    expect(fakeDeck.profile.settings.hotkeys).toEqual({ enabled: false, bindings: { discordMute: "Ctrl+Alt+N", lock: "Ctrl+Alt+L" } });
    expect(fakeDeck.actions.toast.mock.calls.at(-1)![0]).toContain("Tastenkürzel daraus sind ausgeschaltet.");
    await click(getByRole("button", /2026-12-27/));
    await settle();
    expect(fakeDeck.profile.settings.hotkeys?.enabled).toBe(true);
    expect(fakeDeck.profile.shortcuts[0].confirm).toBeUndefined();
    // The file, not the backup.
    expect(done()).toBe(1);
  });
  it("is done with a file when the unreadable profile could not be kept", async () => {
    answers({ "profile.import": read(file()), "profile.preserve": undefined });
    await render(<LoadErrorDialog reason="x" />);
    await settle();
    await click(getByRole("button", "Datei importieren …"));
    await settle();
    expect(done()).toBe(1);
  });
});