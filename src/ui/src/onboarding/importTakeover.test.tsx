// Component tests (happy-dom, no host): a profile file somebody else may have made, taken over in the settings or in the recovery
// dialog. The host remembers what stands in the file; when it is not taken over after all, the interface says so exactly once, so
// that nothing the person builds later counts as foreign because of it (threat model T2). Invented profiles.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
/** How often the file was dismissed, always by its number: another one may have been read meanwhile. */
const dismissed = () => {
  const calls = fakeDeck.actions.run.mock.calls.filter(([method]) => method === "import.dismiss");
  for (const [, args] of calls) expect(args).toEqual({ file: 7 });
  return calls.length;
};

const ways = [
  { name: "settings", open: () => render(<SettingsDialog actions={null} onClose={vi.fn()} mode="standard" initialTab="layouts" />), button: "Importieren" },
  { name: "recovery", open: () => render(<LoadErrorDialog reason="Die Profildatei ist beschädigt oder nicht lesbar." />), button: "Datei importieren …" },
];

beforeEach(() => { fakeDeck.reset(); });
afterEach(cleanup);

describe.each(ways)("a profile file in the $name", ({ open, button }) => {
  const take = async () => { await open(); await settle(); await click(getByRole("button", button)); await settle(); };
  it("that is taken over is never dismissed", async () => {
    answers({ "profile.import": read(file()) });
    await take();
    expect(fakeDeck.profile.shortcuts.map((s) => s.label)).toEqual(["Fremd"]);
    expect(fakeDeck.profile.shortcuts[0]).toMatchObject({ confirm: true, imported: true });
    expect(dismissed()).toBe(0);
  });
  it("that cannot be read is dismissed once", async () => {
    answers({ "profile.import": read(broken) });
    await take();
    expect(fakeDeck.profile.shortcuts.map((s) => s.label)).not.toContain("Fremd");
    expect(dismissed()).toBe(1);
  });
  it("that is not taken over is dismissed once", async () => {
    answers({ "profile.import": read(file()) });
    fakeDeck.actions.replace.mockImplementation(() => false);
    await take();
    expect(dismissed()).toBe(1);
  });
  it("that nobody chose has nothing to dismiss", async () => {
    answers({ "profile.import": null });
    await take();
    expect(dismissed()).toBe(0);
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
    expect(dismissed()).toBe(0);
  });
  it("dismisses a file when the unreadable profile could not be kept", async () => {
    answers({ "profile.import": read(file()), "profile.preserve": undefined });
    await render(<LoadErrorDialog reason="x" />);
    await settle();
    await click(getByRole("button", "Datei importieren …"));
    await settle();
    expect(dismissed()).toBe(1);
  });
});