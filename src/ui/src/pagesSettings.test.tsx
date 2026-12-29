// Component tests (happy-dom, no host): "Seiten & Profile" in the settings. It always edits the Start pages (the other
// views are fixed pages), a page name is saved once when the field is left (one undo step, not one per key), and
// restoring the default layouts keeps the current state as an automatic profile first. Page names are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "./test/fakeDeck";
import { allByRole, blur, cleanup, click, focus, getByRole, key, render, type } from "./test/dom";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { defaultProfile, uid, validateProfile } from "./profile";
import { everyPageFine } from "./finePages";
import type { Mode } from "./types";

function profile() {
  const p = defaultProfile();
  p.layouts.standard[0].name = "Start eins";
  p.layouts.standard.push({ id: uid(), name: "Start zwei", widgets: [] });
  p.layouts.gaming[0].name = "Altes Gaming";
  return p;
}
const open = (mode: Mode = "standard") => render(<SettingsDialog actions={null} onClose={vi.fn()} mode={mode} initialTab="layouts" />);
const pageNames = () => allByRole("textbox").filter((field) => field.getAttribute("aria-label") === "Seitenname") as HTMLInputElement[];
const standardNames = () => fakeDeck.profile.layouts.standard.map((page) => page.name);

beforeEach(() => fakeDeck.reset({ profile: profile() }));
afterEach(cleanup);

describe("pages of a fixed view", () => {
  it("shows and edits the Start pages even when the settings were opened in Gaming", async () => {
    await open("gaming");
    expect(getByRole("heading", "Seiten · Start")).toBeTruthy();
    expect(pageNames().map((field) => field.value)).toEqual(["Start eins", "Start zwei"]);
    await click(getByRole("button", "Seite hinzufügen"));
    expect(standardNames()).toEqual(["Start eins", "Start zwei", "Seite 3"]);
    // The move buttons name their page ("Start zwei nach vorn"); the first page's is disabled.
    await click(getByRole("button", "Start zwei nach vorn"));
    expect(standardNames()).toEqual(["Start zwei", "Start eins", "Seite 3"]);
    expect(fakeDeck.profile.layouts.gaming.map((page) => page.name)).toEqual(["Altes Gaming"]);
  });
});

describe("page name", () => {
  it("is saved once on Enter, not with every key", async () => {
    await open();
    const field = pageNames()[0];
    const before = fakeDeck.actions.update.mock.calls.length;
    for (const text of ["W", "We", "Wer", "Werk", "Werks", "Werkst", "Werkstatt"]) await type(field, text);
    expect(fakeDeck.actions.update.mock.calls.length).toBe(before);
    expect(standardNames()[0]).toBe("Start eins");
    await key(field, "Enter");
    expect(fakeDeck.actions.update.mock.calls.length).toBe(before + 1);
    expect(standardNames()[0]).toBe("Werkstatt");
    expect(fakeDeck.history.past).toHaveLength(1);
  });

  it("is saved when the field is left, and an empty name becomes the page number again", async () => {
    await open();
    const [first, second] = pageNames();
    await focus(second);
    await type(second, "Abend");
    await blur(second);
    expect(standardNames()).toEqual(["Start eins", "Abend"]);
    await focus(first);
    await type(first, "   ");
    await blur(first);
    expect(standardNames()[0]).toBe("Seite 1");
    expect(first.value).toBe("Seite 1");
  });

  it("keeps what was typed when the settings close without leaving the field (Escape)", async () => {
    await open();
    await type(pageNames()[1], "Musik");
    cleanup();
    expect(standardNames()).toEqual(["Start eins", "Musik"]);
  });
});

describe("exporting the profile", () => {
  const lamp = { id: "one", label: "Leselampe Demo", type: "ha", target: "light.demo", value: "toggle" } as const;
  const exported = async (answer: unknown) => {
    fakeDeck.reset({ profile: { ...profile(), shortcuts: [{ ...lamp }, { ...lamp, id: "two", label: "Lesen" }] } });
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "ha.controls" ? answer : undefined));
    await open();
    await click(getByRole("button", "Exportieren"));
    const file = fakeDeck.actions.run.mock.calls.find(([method]) => method === "profile.export")![1] as { shortcuts: { label: string }[] };
    return file.shortcuts.map(({ label }) => label);
  };

  it("for sharing asks what the devices are called, and leaves out a name that came from one", async () => {
    expect(await exported([{ id: "light.demo", domain: "light", state: "on", name: "Leselampe Demo" }])).toEqual(["Home Assistant schalten", "Lesen"]);
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("ha.controls", {}, { quiet: true });
    expect(document.body.textContent).toContain("Selbst getippte Namen bleiben.");
  });
  it("goes on without an answer, and no device's name is in it", async () => {
    expect(await exported(undefined)).toEqual(["Home Assistant schalten", "Home Assistant schalten"]);
  });
  it("as a backup is the whole profile", async () => {
    await open();
    await click(getByRole("switch", "Persönliches weglassen"));
    await click(getByRole("button", "Exportieren"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("profile.export", fakeDeck.profile);
  });
});

describe("restoring the default layouts", () => {
  it("names the widget contents, keeps a copy first and only then replaces the pages", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "profiles.create" ? { active: "main", items: [] } : undefined);
    await open();
    const before = structuredClone(fakeDeck.profile);
    await click(getByRole("button", "Standardlayouts wiederherstellen"));
    expect(document.body.textContent).toMatch(/Inhalten \(etwa Notizen\)/);
    await click(getByRole("button", "Layouts zurücksetzen"));
    const create = fakeDeck.actions.run.mock.calls.find(([method]) => method === "profiles.create");
    expect(create?.[1]).toEqual({ name: expect.stringMatching(/^Vor dem Zurücksetzen /), profile: before, auto: true });
    expect(standardNames()).toEqual(["Dashboard"]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(expect.stringMatching(/^Zurückgesetzt\..*Seiten & Profile/));
  });

  it.each([[24, [true]], [12, [undefined]]] as const)("puts the default pages into the raster chosen (%i columns)", async (columns, fine) => {
    const chosen = profile();
    if (columns === 24) everyPageFine(chosen);
    fakeDeck.reset({ profile: chosen });
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "profiles.create" ? { active: "main", items: [] } : undefined);
    await open();
    await click(getByRole("button", "Standardlayouts wiederherstellen"));
    await click(getByRole("button", "Layouts zurücksetzen"));
    expect(standardNames()).toEqual(["Dashboard"]);
    expect([fakeDeck.profile.settings.columns, fakeDeck.profile.layouts.standard.map((page) => page.fine)]).toEqual([columns, fine]);
    expect(() => validateProfile(structuredClone(fakeDeck.profile))).not.toThrow();
  });

  it("replaces nothing when the copy could not be made", async () => {
    await open();
    const before = structuredClone(fakeDeck.profile);
    await click(getByRole("button", "Standardlayouts wiederherstellen"));
    await click(getByRole("button", "Layouts zurücksetzen"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("profiles.create", expect.objectContaining({ auto: true }));
    expect(fakeDeck.profile.layouts).toEqual(before.layouts);
  });
});
