// The mixer on the PC's fixed Discord page: a fader and a mute button for the output, every running app and the microphone,
// "+N" opens the large mixer, and a muted channel looks like the others. happy-dom lays nothing out, so the widths are
// given here and the last two tests read the stylesheets' rules. The phone's and tablet's view: remote/deviceViews.test.tsx.
// Invented devices and apps.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { ModePage } from "./ModePages";
import { emptySnapshot } from "./snapshotStore";
import { defaultProfile, newWidget } from "./profile";
import { appSet, MIC, sets, testAudio } from "./test/audioCard";
import { cssRules, selectorList } from "./test/cssRules";
import { allByRole, cleanup, click, getByRole, key, nameOf, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import { asRole } from "./test/roles";
import { readStyles } from "./test/styles";
import type { Snapshot } from "./types";

const onOpen = vi.fn();
const mixer = () => document.querySelector<HTMLElement>(".discord-mixer")!;
const faders = () => allByRole("slider", mixer()).map(nameOf);
/** The page with `width` px for the mixer's channels. */
async function page(width: number, audio = testAudio()) {
  fakeDeck.reset({ snapshot: { ...emptySnapshot, audio, discord: { ready: true } } as unknown as Snapshot });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  await render(<div className="app"><ModePage mode="discord" onOpen={onOpen} /></div>);
}

beforeEach(() => { onOpen.mockReset(); asRole("panel"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("the mixer on the PC's Discord page", () => {
  it("sets and mutes every running app on its own, beside the overall volume and the microphone", async () => {
    // 1280 × 720.
    await page(514);
    expect(faders()).toEqual(["Ausgabe, Testgerät", "Testspiel Lautstärke", "Discord Lautstärke", "Firefox Lautstärke", "Spotify Lautstärke", "Mikrofon-Lautstärke"]);
    await key(getByRole("slider", "Discord Lautstärke", mixer()), "ArrowUp");
    await click(getByRole("button", "Spotify stummschalten", mixer()));
    await click(getByRole("button", "Mikro stummschalten", mixer()));
    expect(sets()).toEqual([
      appSet("hSESSIONCHAT00003", 0.91),
      appSet("hSESSIONMUSIK0002", { mute: true }),
      { deviceId: MIC, mute: true },
    ]);
  });

  it("opens the large mixer from “+N” where not every channel fits", async () => {
    // 800 × 480.
    await page(335);
    expect(faders()).toEqual(["Ausgabe, Testgerät", "Testspiel Lautstärke", "Mikrofon-Lautstärke"]);
    await click(getByRole("button", "3 weitere im Mixer öffnen", mixer()));
    expect(onOpen).toHaveBeenCalledWith("audio");
  });

  it("shows the programs chosen on the mixer card", async () => {
    await page(514);
    const profile = defaultProfile();
    profile.layouts.standard[0].widgets = [{ ...newWidget("mixer", 0, 0), config: { mixerHidden: ["Discord", "Firefox"] } }];
    fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, audio: testAudio(), discord: { ready: true } } as unknown as Snapshot });
    await render(<div className="app"><ModePage mode="discord" onOpen={onOpen} /></div>);
    expect(faders()).toEqual(["Ausgabe, Testgerät", "Testspiel Lautstärke", "Spotify Lautstärke", "Mikrofon-Lautstärke"]);
  });

  it("shows apps on a bar screen too, not only the overall volume", async () => {
    // Five columns stand beside the call there. In one of them (139 px at 1280 × 400) the mixer had room for the output only.
    await page(276);
    const bar = cssRules(readStyles()).filter((rule) => rule.context.join() === "@media (max-height: 520px) and (min-aspect-ratio: 5/2)");
    const own = bar.filter((rule) => selectorList(rule.selector).some((selector) => mixer().matches(selector))).flatMap((rule) => rule.declarations);
    expect(own.filter((d) => d.prop === "grid-column").at(-1)?.value).toBe("span 2");
    // Two of them: 290 px, 276 of them for the channels.
    expect(faders()).toEqual(["Ausgabe, Testgerät", "Testspiel Lautstärke", "Mikrofon-Lautstärke"]);
    expect(getByRole("button", "3 weitere im Mixer öffnen", mixer())).toBeTruthy();
  });

  it("keeps the fader, the button and the name of a muted channel where they are: muting changes colours only", async () => {
    // The page's rule for calm lines of text (".mode-card .muted") laid a muted channel out as a line: its fader had no width
    // left, its name was cut off and its button lay on the next channel. The volume tile's bar has the same class.
    const audio = testAudio();
    audio.devices[0].mute = audio.sessions[3].mute = true;
    await page(514, audio);
    const muted = [...document.querySelectorAll(".discord-page :is(.mix-strip, .volume-slider).muted")];
    expect(muted.map((el) => el.className)).toEqual(["mix-strip kind-output muted", "mix-strip kind-app muted", "volume-slider muted"]);
    const rules = cssRules(readStyles()).filter((rule) => rule.selector.includes(".muted"));
    const layout = /^(display|position|inset|top|right|bottom|left|float|order|overflow|flex|grid|gap|row-gap|column-gap|align|justify|place|margin|padding|width|height|min-|max-)/;
    for (const el of muted) {
      const reaches = (rule: (typeof rules)[number]) => selectorList(rule.selector).some((selector) => el.matches(selector));
      const before = rules.map(reaches);
      el.classList.remove("muted");
      const changed = rules.filter((rule, i) => reaches(rule) !== before[i]);
      expect(changed.length, el.className).toBeGreaterThan(0);
      expect(changed.flatMap((rule) => rule.declarations.filter((d) => layout.test(d.prop)).map((d) => `${rule.selector} { ${d.prop}: ${d.value} }`)), el.className).toEqual([]);
    }
  });
});
