// What the PC says about captures: the state key "capture" and the answers of its commands. The other side is
// src/EmberDeck/Services/Capture/CaptureTypes.cs. Types only, but for the reader at the end.
import type { ScreenPlace } from "../screens/screenNames";

/** Where a screen stands, seen from the others. */
export type CapturePlace = ScreenPlace;
export type CaptureMode = "off" | "games" | "always";
export type CaptureQuality = "small" | "normal" | "full";
/** Whether this PC can do it, and if not, why. */
export type CaptureAbility = "ok" | "unchecked" | "windows11" | "noEncoder" | "mediaPack" | "remoteSession" | "testCopy";
export type CaptureError = "full" | "gone" | "refused" | "noScreen" | "noPicture" | "locked" | "tooFast" | "notReady" | "failed";
export type ReplayReason = "locked" | "screensOff" | "battery" | "noScreen" | "noPicture" | "busy" | "driver" | "crashed" | "failed";

/** `id`: 32 hex, the only name of a capture here; no path ever comes. `at`: when it was asked for (ms). `bin`: its drive has a
 * recycle bin. `away`: the drive is missing right now. */
export interface CaptureItem { id: string; kind: "shot" | "clip"; at: number; width: number; height: number; bytes: number; seconds?: number; black?: true; bin: boolean; away?: true }
/** `number`: as Windows counts. `key`: 16 hex, null while no card has chosen this screen. `main`: what "screen:main" takes: Windows' main
 * screen (`primary`), or another one while EmberDeck fills that (`deck`). */
export interface CaptureScreen { monitor: string; place: CapturePlace; number: number; key: string | null; main: boolean; primary?: true; deck?: true }

export interface CaptureState {
  shots: "ok" | "remoteSession" | "testCopy";
  clips: CaptureAbility;
  /** The connected ones, in the order of the card: their numbers rising. */
  screens: CaptureScreen[];
  /** Keys this PC knows whose screen is not connected. */
  missing: string[];
  replay: {
    mode: CaptureMode; asked: boolean; state: "off" | "waiting" | "starting" | "running" | "held" | "paused" | "failed"; reason?: ReplayReason;
    since?: number; held?: number; holds: number; place?: CapturePlace; number?: number; memory: number;
  };
  /** A game is in front. */
  game: boolean;
  /** What is being taken right now; `id` as soon as there is a picture of it. */
  busy: { kind: "shot" | "clip" | "area"; key: string; at: number; id?: string } | null;
  /** How the last one ended: `id`, or `error`. */
  result: { key: string; at: number; id?: string; copied?: boolean; seconds?: number; error?: CaptureError } | null;
  /** Taken, but not saved yet; it is kept until then. The newest one, and how many `more` wait with it. */
  waiting: { kind: "shot" | "clip"; key: string; until: number; error: CaptureError; more?: number } | null;
  /** The newest one since `since`. */
  last: CaptureItem | null;
  /** The last start of EmberDeck, lock, unlock or change of user (ms). A picture from before it never lies open on a card. */
  since: number;
  /** How many the list has. */
  count: number;
}

/** What a phone or tablet is told ("capture.read"): the screens of its card's keys in the order they stand in, never which monitor it
 * is, and how the last seconds stand. `now`: the PC's clock. */
export interface DeviceCaptures {
  now: number; screens: Record<string, { place?: CapturePlace; number?: number; missing?: true }>; shots: CaptureState["shots"]; clips: CaptureAbility; locked: boolean;
  /** `asked`, while they are off: somebody at the PC has said yes before. */
  replay: Pick<CaptureState["replay"], "state" | "holds" | "since" | "held" | "place" | "number"> & { reason?: "battery" | "noScreen" | "crashed"; asked?: boolean };
}
/** What became of a device's switch for them. "never": the yes can only be given at the PC; "hidden": nobody would see the question there; "busy":
 * another device's stands there; "declined": this one's has just ended without a yes. */
export interface DeviceClips { ok: boolean; error?: "tooFast" | "often" | "never" | "hidden" | "busy" | "declined" }
/** What became of a device's tap. "slow": the PC goes on; "unsaved": it waits there; "often": this device has to wait. */
export interface DeviceCaptured { ok: boolean; seconds?: number; error?: "tooFast" | "often" | "notReady" | "slow" | "unsaved" | "failed" }

/** `label`: "Bilder › EmberDeck", never a whole path. `own`: chosen by the person. `cloud`: synced by OneDrive. */
export interface CaptureFolder { label: string; own: boolean; cloud: boolean; ok: boolean }
/** `used`: the quality after the memory limit. `megabytes`: of a clip of 30 s. `hotkeyStatus`: what Windows said, "ok", "belegt" or
 * "ungültig". `clipLength`: how many seconds the shortcut for clips saves, null: everything that is kept. */
export interface CaptureSettings {
  mode: CaptureMode; clipScreen: string; quality: CaptureQuality; used: CaptureQuality; sound: boolean; copy: boolean; seconds: number;
  megabytes: Record<CaptureQuality, number>; memory: number; shotFolder: CaptureFolder; clipFolder: CaptureFolder;
  hotkeys: { shot: string | null; clip: string | null }; hotkeyStatus: { shot?: string; clip?: string }; clipLength: number | null;
}

/** The state as a card can draw it. Null: not there yet, or in a shape this version does not know. */
export function captureState(value: unknown): CaptureState | null {
  const state = value as Partial<CaptureState> | null | undefined;
  return state && Array.isArray(state.screens) && Array.isArray(state.missing) && state.replay && typeof state.replay === "object" ? state as CaptureState : null;
}
