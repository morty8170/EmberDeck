// Another whole profile while "Handy & Tablet" is open: the settings lie above the window, which goes on recording. Nothing of
// the profile from before reaches into the other one, neither by a step back nor by a message, and the way back leads to
// exactly the profile from before. The real profile with its real history (DeckContext.tsx), the real settings
// (MoreSettings.tsx) and a host that keeps profiles and backups like the real one. Profiles, devices and pages are invented.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../bridge", async (original) => ({ ...(await original<object>()), ...(await import("../../test/deskHost")).deskBridge }));

import { locale } from "../../i18n";
import { ProfileSlotsSettings } from "../../MoreSettings";
import { host, resetHost } from "../../test/deskHost";
import { cleanup, click, getByRole, queryByRole } from "../../test/dom";
import { answer, asked, deck, kinds, layoutOf, messages, now, open, own, pc, phone, press, profile, room, texts, widget } from "../../test/studioDesk";
import type { DeviceLayout, Profile } from "../../types";

const day = "2026-12-10", said = "Stand vom 10.12.2026 wiederhergestellt. Der vorige Stand liegt als Profil „Vor der Wiederherstellung …“.";
/** Another person's: a look, a Start page and a layout with other cards, for the same device. */
const guest = (layouts: DeviceLayout[] = [own({ pages: [{ id: "guest-1", name: "Gast", widgets: [widget("guest-media", "media", 0, 0)] }] })]) =>
  pc(layouts, (p) => { p.settings.gap = 22; p.layouts.standard = [{ id: "guest-start", name: "Gast", widgets: [widget("guest-weather", "weather", 0, 0)] }]; });
/** What makes a profile somebody's. */
const whose = ({ settings, layouts, deviceLayouts }: Profile) => ({ gap: settings.gap, start: layouts.standard, deviceLayouts });
/** What the PC keeps: the autosave has been. */
const saved = async () => { await act(async () => { await new Promise((done) => setTimeout(done, 500)); }); return whose(host.saved as Profile); };

let close: () => void;
/** The settings, a dialog over the window. */
function Settings() { const [shown, show] = useState(true); close = () => show(false); return shown ? <ProfileSlotsSettings /> : null; }
/** The window with the settings above it, after a change of the device's pages. */
async function opened(other?: Profile, devices = [phone({ layoutId: "dl-own" })]) {
  if (other) { host.profiles = { Gast: other }; host.backups = { [day]: other }; }
  await open(devices, { from: pc([own()]), show: <Settings /> });
  await now(() => room.studio.remove(room.studio.set.pages[0].widgets[1].id));
  expect([room.canUndo, room.canDiscard, messages.length]).toEqual([true, true, 1]);
}
/** A layout for the same device, or none: then the device has left its layout with the other profile. */
const either = [["a layout of its own for the device", guest], ["no layout for the device", () => guest([])]] as const;
const change = () => click(getByRole("button", "Wechseln"));
const restore = () => click(getByRole("button", new Date(day).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short" })));
const steps = () => [room.canUndo, room.canRedo, room.canDiscard];

beforeEach(resetHost);
afterEach(cleanup);

describe("a profile switched to", () => {
  it("has no step to take back: Ctrl+Z never puts the other profile into it", async () => {
    const other = guest();
    await opened(other);
    await change();
    expect([host.active, whose(profile), steps()]).toEqual(["Gast", whose(other), [false, false, false]]);
    await now(close);
    await now(room.undo);
    await now(deck.undo);
    await now(room.discard);
    expect([whose(profile), await saved()]).toEqual([whose(other), whose(other)]);
  });

  it("goes by its own beginning, also as a copy of the one before", async () => {
    await opened();
    // Exactly what is shown now, with the same layout.
    await click(getByRole("button", "Als neues Profil anlegen"));
    await change();
    const copy = structuredClone(whose(profile));
    expect([host.active, kinds(), steps()]).toEqual(["Neues Profil", [["clock"], ["notes"]], [false, false, false]]);
    await now(() => room.addPage());
    expect(steps()).toEqual([true, false, true]);
    await now(room.discard);
    expect(whose(profile)).toEqual(copy);
    await now(room.undo);
    await now(room.undo);
    await now(room.undo);
    expect([whose(profile), room.canUndo]).toEqual([copy, false]);
  });

  it("leaves no message whose “Rückgängig” is about the profile before", async () => {
    await opened(guest([]));
    // Said by the settings of a device, which put back by themselves (deviceLayoutEdit.ts).
    await now(() => deck.toast("Layout „Alt“ entfernt.", { label: "Rückgängig", run: () => undefined }));
    await now(() => deck.toast("Läuft weiter."));
    await change();
    expect(messages.map(({ text, action }) => [text, !!action])).toEqual([["Läuft weiter.", false], ["Profil gewechselt.", false]]);
  });

  it.each(either)("gives way to exactly the profile from before when the PC does not confirm it (%s)", async (_, other) => {
    await opened(other());
    const before = structuredClone(profile);
    host.mode = "refuse";
    await change();
    expect([profile, host.active, texts(), steps()]).toEqual([before, "main", ["Der PC konnte das nicht speichern."], [false, false, false]]);
    // The next save goes into the profile in use.
    expect(await saved()).toEqual(whose(before));
  });

  it("gives way also after a change made while the PC was still asked, and says so", async () => {
    await opened(guest());
    const before = structuredClone(profile);
    host.mode = "later";
    await change();
    await now(() => room.studio.add({ kind: "notes" }));
    expect(kinds()).toEqual([["media", "notes"]]);
    await answer("refuse");
    expect([profile, host.active, steps()]).toEqual([before, "main", [false, false, false]]);
    expect(texts()).toEqual(["Der PC konnte das nicht speichern.", "Es gilt wieder dein bisheriges Profil. Was du seit dem Wechsel geändert hast, ist nicht dabei."]);
  });

  it("shows its own pages also on the phone nobody has paired yet", async () => {
    host.profiles = { Gast: guest([]) };
    await open([], { from: pc(), show: <Settings /> });
    await now(() => room.studio.add({ kind: "notes" }));
    expect([kinds(), steps()]).toEqual([[["clock", "weather", "notes"]], [true, false, true]]);
    await change();
    expect([kinds(), room.studio.own, steps()]).toEqual([[["weather"]], false, [false, false, false]]);
  });
});

describe("a restored backup", () => {
  it.each(either)("is taken back by its message, to exactly the profile from before; no step in the window does it (%s)", async (_, other) => {
    await opened(other());
    const before = structuredClone(profile);
    await restore();
    expect([whose(profile), texts(), steps()]).toEqual([whose(other()), [said], [false, false, false]]);
    // The profile from before is kept first (an automatic one).
    expect(asked("profiles.create")).toMatchObject([{ auto: true, name: expect.stringMatching(/^Vor der Wiederherstellung /), profile: { settings: { gap: before.settings.gap }, deviceLayouts: before.deviceLayouts } }]);
    await now(close);
    await now(room.undo);
    await now(deck.undo);
    expect(whose(profile)).toEqual(whose(other()));
    await press();
    expect([profile, steps(), await saved()]).toEqual([before, [false, false, false], whose(before)]);
  });

  it("stays when something was changed since: the message says so and where the profile from before is", async () => {
    await opened(guest());
    await restore();
    const back = messages.at(-1)!.action!;
    await now(close);
    await now(() => room.studio.add({ kind: "notes" }));
    const newer = structuredClone(profile);
    await now(() => back.run());
    expect([profile, texts().at(-1)]).toEqual([newer, "Seitdem hast du schon etwas anderes geändert. Den Stand davor findest du unter „Seiten & Profile“ als „Vor der Wiederherstellung …“."]);
    // Taken back in the window, nothing is newer any more.
    await now(room.undo);
    await now(() => back.run());
    expect(kinds()).toEqual([["clock"], ["notes"]]);
  });

  it("is taken back all the same when only EmberDeck noted something since", async () => {
    await opened(guest());
    const before = structuredClone(profile);
    await restore();
    await now(() => deck.update((p) => { p.deviceLayouts![0].seenPanelWidgets = ["guest-weather"]; }, { history: false }));
    expect(layoutOf().seenPanelWidgets).toEqual(["guest-weather"]);
    await press();
    expect(profile).toEqual(before);
  });

  it("is asked for once, however often its day is pressed", async () => {
    await opened(guest());
    host.mode = "later";
    await restore();
    await restore();
    await answer();
    expect([asked("profiles.create").length, texts()]).toEqual([1, [said]]);
    expect(queryByRole("button", "Wechseln")).toBeTruthy();
  });
});
