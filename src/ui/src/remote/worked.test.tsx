// "Bestätigung nach dem Tippen": one switch of a phone or tablet for everything that only says a tap has worked. All of it goes
// through `worked` (DeckContext), so a new one cannot forget the switch; what the person needs to read goes through `toast` and is
// always said. The last test goes through every message a phone can show and wants to know which of the two it is.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeckProvider, useDeckActions } from "../DeckContext";
import { ToastHost } from "../shell/ToastHost";
import { cleanup, render } from "../test/dom";
import { setTransport, type HostRole } from "../transport";
import { forgetWorkedForTests, saysWorked, setSaysWorked } from "./workedNotice";

let deck: ReturnType<typeof useDeckActions>;
function Probe() { deck = useDeckActions(); return null; }
const asRole = async (role: HostRole) => {
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => false, onState: () => () => undefined }, role);
  await render(<DeckProvider><Probe /><ToastHost /></DeckProvider>);
};
const say = (run: () => void) => act(async () => { run(); });
const seen = () => [...document.querySelectorAll(".toast")].map((item) => item.textContent);
const heard = () => document.querySelector(".sr-only[role=status]")?.textContent;

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); forgetWorkedForTests(); });
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); forgetWorkedForTests(); setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => false, onState: () => () => undefined }, "panel"); });

describe("what only says that a tap worked", () => {
  it("is a message like every other until the person switches it off", async () => {
    await asRole("remote");
    await say(() => deck.worked("„Notizen“ am PC nach vorne geholt."));
    expect([seen(), heard()]).toEqual([["„Notizen“ am PC nach vorne geholt."], ""]);
  });

  it("is heard but not seen once it is off; errors and what has a button are seen as before", async () => {
    setSaysWorked(false);
    await asRole("remote");
    await say(() => deck.worked("„Notizen“ am PC nach vorne geholt."));
    expect([seen(), heard()]).toEqual([[], "„Notizen“ am PC nach vorne geholt."]);
    // The same words again are said again: a screen reader only notices a change.
    await say(() => deck.worked("„Notizen“ am PC nach vorne geholt."));
    expect(heard()).toBe("„Notizen“ am PC nach vorne geholt.\u00a0");
    await say(() => { deck.toast("Demo: Das ging nicht."); deck.toast("Demo: Verlassen.", { label: "Wieder beitreten", run: () => undefined }); });
    expect(seen()).toEqual(["Demo: Das ging nicht.", "Demo: Verlassen.Wieder beitreten"]);
    // Nobody finds old words there later.
    await act(async () => { vi.advanceTimersByTime(8000); });
    expect(heard()).toBe("");
  });

  it("counts for the phone or tablet only: the PC says it always", async () => {
    setSaysWorked(false);
    await asRole("panel");
    await say(() => deck.worked("Testspiel wird gestartet …"));
    expect([seen(), heard()]).toEqual([["Testspiel wird gestartet …"], undefined]);
  });

  it("keeps the choice of 0.36.1, when it was about starts alone", () => {
    localStorage.setItem("emberdeck.remote.quietStart", "1");
    expect(saysWorked()).toBe(false);
    setSaysWorked(true);
    forgetWorkedForTests();
    expect([saysWorked(), localStorage.length]).toEqual([true, 0]);
  });
});

describe("every message a phone can show", () => {
  const src = join(__dirname, "..");
  /** Everything the phone page loads, at once or later (what only the PC loads goes through notOnPhone). */
  function phoneFiles(): string[] {
    const files = new Set<string>(), waiting = [join(src, "remoteMain.tsx")];
    while (waiting.length) {
      const file = waiting.pop()!;
      if (files.has(file)) continue;
      files.add(file);
      const add = (from: string) => { const found = ["", ".ts", ".tsx"].map((end) => join(dirname(file), from) + end).find((path) => /\.tsx?$/.test(path) && existsSync(path)); if (found) waiting.push(found); };
      const text = readFileSync(file, "utf8");
      for (const [, from] of text.matchAll(/^(?:import|export)\s+(?!type\s)[^;"]*?from\s*"(\.[^"]+)"/gm)) add(from);
      for (const line of text.split("\n")) for (const found of line.matchAll(/import\("(\.[^"]+)"\)/g)) if (!line.slice(0, found.index).includes("notOnPhone(")) add(found[1]);
    }
    return [...files].map((file) => relative(src, file).replaceAll("\\", "/")).sort();
  }
  /** In the shared files, but a phone never shows it: settings, editor, setup, tour, offers, keyboard shortcuts and dialogs of the PC. */
  const pcOnly = /^(agents|dialogs|onboarding|shell|usage)\/|^(AgentDialogs|AgentSettings|App|AudioProfilesPanel|FpsPermit|GamesLibrary|GitHubWidget|sensorService)\.tsx$/;
  /** Said whatever the person switched off: how many a file has, and why each of them is more than "it worked". */
  const always: Record<string, [count: number, why: string]> = {
    "DeckContext.tsx": [5, "why something failed, what became of the profile; and `worked` itself, while it is on"],
    "NotificationBanner.tsx": [1, "with „Rückgängig“"],
    "PowerWidget.tsx": [1, "it failed"],
    "capture/DeviceClips.tsx": [2, "how clips are switched off again, which nothing else on the card says; why nothing was switched"],
    "capture/useDeviceTaps.tsx": [2, "why there is no picture, why a key rests"],
    "discord/Stage.tsx": [1, "a right is missing"],
    "discord/calls.ts": [1, "with „Wieder beitreten“"],
    "discord/ownVoice.ts": [2, "a right is missing: for Discord, for the PC's microphone"],
    "extraWidgets.tsx": [1, "a timer has ended: no answer to a tap"],
    "gaming/DeviceGaming.tsx": [4, "a right is missing; what to do on the PC; not yet: the link comes back"],
    "gaming/voice.ts": [4, "a right is missing; who can undo what the server did"],
    "featureHooks.ts": [1, "only possible on the PC"],
    "hdr/HdrCard.tsx": [1, "why it cannot be switched"],
    "remote/DiscordSheet.tsx": [3, "not yet: the link comes back; no more than 12 favourites"],
    "remote/deviceDiscord.ts": [1, "not yet: the link comes back"],
    "remote/send/SendPart.tsx": [1, "what arrived on the PC, or what did not and what to do"],
    "media/Stage.tsx": [1, "the player cannot do it"],
    "media/usePlayer.ts": [1, "a right is missing"],
    "useSeek.ts": [1, "the player did not take the jump"],
    "widgets/Audio.tsx": [1, "a right is missing"],
    "widgets/AudioDevicesDirect.tsx": [1, "a right is missing"],
    "widgets/Brightness.tsx": [1, "a right is missing"],
    "widgets/Controls.tsx": [1, "a right is missing"],
    "widgets/DeviceBlocks.tsx": [1, "refused or failed"],
    "widgets/HomeDirect.tsx": [1, "a right is missing"],
    "widgets/MediaDirect.tsx": [2, "a right is missing; the player cannot do it"],
    "widgets/NotesDirect.tsx": [2, "no more notes fit; a right is missing"],
    "widgets/RefusedPowerTile.tsx": [1, "a right is missing"],
    "widgets/TimerDirect.tsx": [1, "a right is missing"],
    "widgets/deviceStart.ts": [3, "a screenshot or clip lies on the PC, which nothing on the tile says; refused; failed"],
    "widgets/fader/useLevel.ts": [2, "a right is missing: as soon as a level would move, or at a tap"],
    "widgets/listDirect.tsx": [1, "a right is missing"],
    "widgets/mixerChannels.ts": [1, "a right is missing"],
    "widgets/pcDirect.ts": [1, "a right is missing"],
  };

  it("is sorted: `worked` for a mere confirmation, `toast` only for what the person needs to read", () => {
    const files = phoneFiles();
    expect(files.length).toBeGreaterThan(400);
    expect(files.filter((file) => pcOnly.test(file)).length).toBeGreaterThan(20);
    const found = Object.fromEntries(files.filter((file) => !pcOnly.test(file)).map((file) => {
      const code = readFileSync(join(src, file), "utf8").split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join("\n");
      return [file, [...code.matchAll(/(?<!\w)toast\(/g)].length] as const;
    }).filter(([, count]) => count));
    // A new message of a card? If it only says that a tap worked, it is `worked(…)` (DeckActions), and the switch in the device's menu
    // counts for it by itself. If the person needs to read it in any case, it belongs in the list above with its reason.
    expect(found).toEqual(Object.fromEntries(Object.entries(always).map(([file, [count]]) => [file, count])));
    for (const [file, [, why]] of Object.entries(always)) expect(why.length, file).toBeGreaterThan(8);
  });
});
