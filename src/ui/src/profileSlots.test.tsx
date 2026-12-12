// Component tests (happy-dom, no host): deleting a profile asks first, and restoring a daily backup keeps the current
// state as an automatic profile before anything is replaced and offers Undo. Profile names are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render } from "./test/dom";
import { ProfileSlotsSettings } from "./MoreSettings";
import { defaultProfile } from "./profile";
import { locale } from "./i18n";
import type { Profile } from "./types";

const slots = { active: "main", items: [{ id: "main", name: "Abend" }, { id: "guest", name: "Gast" }] };
const backupDay = "2026-12-10";

/** Host answers by method; anything not listed answers nothing (as a failed call does after its toast). */
function host(answers: Record<string, (args: unknown) => unknown>) {
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => answers[method]?.(args));
}
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method);

beforeEach(() => fakeDeck.reset());
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("deleting a profile", () => {
  beforeEach(() => host({ "profiles.list": () => slots, "backups.list": () => [], "profiles.delete": () => ({ ...slots, items: [slots.items[0]] }) }));

  it("asks first and names what is lost, instead of deleting on the first tap", async () => {
    await render(<ProfileSlotsSettings />);
    await click(getByRole("button", "Gast löschen"));
    expect(calls("profiles.delete")).toHaveLength(0);
    const dialog = getByRole("dialog", "Profil „Gast“ löschen?");
    expect(dialog.textContent).toContain("Seiten, Themes und Shortcuts dieses Profils gehen verloren.");
  });

  it("puts the focus on Cancel and ignores a tap on Delete in the first moment (double tap)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await render(<ProfileSlotsSettings />);
    await click(getByRole("button", "Gast löschen"));
    await act(async () => { vi.advanceTimersByTime(10); });
    const dialog = getByRole("dialog", "Profil „Gast“ löschen?");
    expect(document.activeElement).toBe(getByRole("button", "Abbrechen", dialog));
    const confirm = getByRole("button", "Löschen", dialog);
    expect(confirm.getAttribute("aria-disabled")).toBe("true");
    await click(confirm);
    expect(calls("profiles.delete")).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(900); });
    expect(confirm.getAttribute("aria-disabled")).toBe("false");
    await click(confirm);
    expect(calls("profiles.delete")).toEqual([["profiles.delete", { id: "guest" }]]);
    expect(queryByRole("dialog", "Profil „Gast“ löschen?")).toBeNull();
  });

  it("deletes nothing when cancelled", async () => {
    await render(<ProfileSlotsSettings />);
    await click(getByRole("button", "Gast löschen"));
    await click(getByRole("button", "Abbrechen", getByRole("dialog", "Profil „Gast“ löschen?")));
    expect(queryByRole("dialog", "Profil „Gast“ löschen?")).toBeNull();
    expect(calls("profiles.delete")).toHaveLength(0);
  });
});

describe("restoring a daily backup", () => {
  const backup = (): Profile => { const p = defaultProfile(); p.settings.accent = "#123456"; return p; };
  const dayButton = () => getByRole("button", new Date(backupDay).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short" }));

  it("keeps the current state as an automatic profile first, then replaces and offers Undo", async () => {
    host({ "profiles.list": () => slots, "backups.list": () => [{ id: backupDay }], "backups.read": backup,
      "profiles.create": () => ({ ...slots, items: [...slots.items, { id: "auto1", name: "Vor der Wiederherstellung", auto: true }] }) });
    await render(<ProfileSlotsSettings />);
    const before = structuredClone(fakeDeck.profile);
    await click(dayButton());
    const [create] = calls("profiles.create");
    expect(create?.[1]).toEqual({ name: expect.stringMatching(/^Vor der Wiederherstellung /), profile: before, auto: true });
    // The copy is made before the profile is replaced.
    const createOrder = fakeDeck.actions.run.mock.invocationCallOrder[fakeDeck.actions.run.mock.calls.indexOf(create!)];
    expect(fakeDeck.actions.replace.mock.invocationCallOrder[0]).toBeGreaterThan(createOrder);
    expect(fakeDeck.profile.settings.accent).toBe("#123456");
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect(text).toContain("wiederhergestellt");
    expect(text).not.toContain("Pfeil oben");
    expect(action?.label).toBe("Rückgängig");
    act(() => action!.run());
    expect(fakeDeck.profile.settings.accent).toBe(before.settings.accent);
  });

  it("replaces nothing when the copy could not be made", async () => {
    host({ "profiles.list": () => slots, "backups.list": () => [{ id: backupDay }], "backups.read": backup, "profiles.create": () => undefined });
    await render(<ProfileSlotsSettings />);
    const before = structuredClone(fakeDeck.profile);
    await click(dayButton());
    expect(calls("profiles.create")).toHaveLength(1);
    expect(fakeDeck.actions.replace).not.toHaveBeenCalled();
    expect(fakeDeck.profile).toEqual(before);
  });
});
