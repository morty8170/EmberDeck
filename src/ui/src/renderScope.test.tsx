// Component test with the real DeckProvider (happy-dom, no host): a host update renders only the components whose
// part of the live data changed. Until 0.26 the media, mixer and audio parts, the music island and the menu-bar stream
// button read everything and rendered on every 2-second update.
import { act, Profiler, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DeckProvider, useSnapshotStore } from "./DeckContext";
import { applyDelta, normalizeSnapshot, type SnapshotStore } from "./snapshotStore";
import { MediaWidget, MicTile, VolumeTile } from "./widgets";
import { LargeMixer } from "./widgets/Audio";
import { MediaAppIcon, MediaIsland } from "./NowPlaying";
import { StreamReturnButton } from "./AgentDialogs";
import type { Snapshot } from "./types";

const live = (): Snapshot => normalizeSnapshot({
  time: "2026-12-12T08:00:00Z",
  sensors: [{ id: "windows/cpu/load", name: "CPU gesamt", group: "CPU", kind: "Load", unit: "%", value: 23 }],
  audio: {
    devices: [
      { id: "speakers", name: "Lautsprecher (Demo)", flow: "Render", active: true, volume: 0.5, mute: false },
      { id: "mic", name: "Mikrofon (Demo)", flow: "Capture", active: true, volume: 0.8, mute: false },
    ],
    sessions: [{ id: "s1", name: "Demo-Player", deviceId: "speakers", volume: 1, mute: false, playing: true }],
  },
  media: { available: true, source: "Demo-Player", title: "Slow Ember", artist: "Demo Ensemble", playing: false, position: 10, duration: 200, controls: { play: true, next: true, previous: true, seek: true, shuffle: false, repeat: false } },
} as unknown as Snapshot);

let container: HTMLDivElement;
let root: Root;
let store: SnapshotStore;
function Store() { store = useSnapshotStore(); return null; }
const renders: Record<string, number> = {};
const probe = (id: string, node: ReactNode) => <Profiler id={id} onRender={() => { renders[id] = (renders[id] ?? 0) + 1; }}>{node}</Profiler>;

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<DeckProvider><Store />
      {probe("volume", <VolumeTile />)}{probe("mic", <MicTile />)}{probe("mixer", <LargeMixer />)}
      {probe("media", <MediaWidget />)}{probe("island", <MediaIsland />)}{probe("icon", <MediaAppIcon />)}
      {probe("stream", <StreamReturnButton />)}
    </DeckProvider>);
  });
  await act(async () => { store.set(live()); });
  // The volume and the mixer come when they are first shown: until both stand there, however long that takes beside other work.
  // (Several turns: what came is drawn at the end of one.)
  const there = () => container.querySelector(".volume-level [role=slider]") && container.querySelector(".mixer-board.large [role=slider]");
  for (let turn = 0; turn < 2 || (!there() && turn < 500); turn++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  expect(there()).toBeTruthy();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  for (const id of Object.keys(renders)) delete renders[id];
});
const update = (delta: Record<string, unknown>) => act(async () => { store.set(applyDelta(store.get(), delta)); });

describe("host updates and render scope", () => {
  it("renders none of the media, mixer and audio parts for an update of the time and the sensors", async () => {
    const before = { ...renders };
    await update({ time: "2026-12-12T08:00:02Z", sensors: [{ id: "windows/cpu/load", name: "CPU gesamt", group: "CPU", kind: "Load", unit: "%", value: 31 }] });
    expect(renders).toEqual(before);
  });

  it("renders the audio parts when the audio changes, and the media parts when the track changes", async () => {
    const before = { ...renders };
    const audio = structuredClone(store.get().audio!);
    audio.devices[0].volume = 0.7;
    await update({ audio });
    expect(renders.volume).toBeGreaterThan(before.volume);
    expect(renders.mixer).toBeGreaterThan(before.mixer);
    expect(renders.media).toBe(before.media);
    await update({ media: { ...store.get().media!, title: "Second Ember" } });
    expect(renders.media).toBeGreaterThan(before.media);
    expect(renders.island).toBeGreaterThan(before.island);
    expect(renders.stream).toBe(before.stream);
  });
});
