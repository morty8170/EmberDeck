// What the keys for captures do on a phone or tablet, the same on its capture card (DeviceCapture.tsx) and on its Gaming page
// (gaming/DeviceGaming.tsx): how each stands at the PC, what a tap does there, and the switch for the last seconds. The PC knows the card or the
// page's key by the widget they are drawn in (useWidgetArgs). Loaded only on a device.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useDeckActions } from "../DeckContext";
import { lazyPart } from "../lazyPart";
import { startPolling } from "../polling";
import { useWidgetArgs } from "../widgetContext";
import { useDirectGuard } from "../widgets/pcDirect";
import { cardKeys, type CaptureKey } from "./captureKeys";
import type { DeviceCaptured } from "./captureTypes";
import { deviceFace, deviceRead, deviceSays, endedWords, nextDeviceChange, type DeviceFace, type DeviceRead, type Told } from "./deviceKeys";

const DeviceClips = lazyPart(() => import("./DeviceClips").then((m) => m.DeviceClips), { instead: () => null });
const READ_MS = 5000;
/** So many reads in a row without an answer: nobody knows any more whether the last seconds are being kept. */
const SILENT = 3;

export interface DeviceTaps {
  read: DeviceRead | null;
  /** The PC has not answered for a while. */
  unanswered: boolean;
  keys: { at: CaptureKey; face: DeviceFace; tap: () => void; /** Held, a clip key leads to the switch for the last seconds. */ hold?: () => void }[];
  /** What became of the last tap, for a screen reader. */
  said: string;
  sheet: ReactNode;
}
/** `keys`: the ones to show, without an area (it is chosen with the mouse at the PC). */
export function useDeviceTaps(keys: readonly string[]): DeviceTaps {
  const { run, toast } = useDeckActions(), args = useWidgetArgs(), guard = useDirectGuard(), asked = keys.join();
  const [read, setRead] = useState<DeviceRead | null>(null), [unanswered, setUnanswered] = useState(false), [told, setTold] = useState<Told | null>(null);
  const [again, setAgain] = useState(0), [, setNow] = useState(0), silent = useRef(0), waits = useRef(false);
  /** The switch for the last seconds is open, for a clip of so many. */
  const [clips, setClips] = useState(0);

  useEffect(() => {
    if (!asked) return;
    let live = true;
    const stop = startPolling(() => void Promise.resolve(run("capture.read", args({ keys: asked.split(",") }), { quiet: true })).then((answer) => {
      if (!live) return;
      const next = deviceRead(answer, Date.now());
      if (next) { silent.current = 0; setUnanswered(false); setRead(next); }
      else if (++silent.current >= SILENT) { setUnanswered(true); setRead(null); }
    }), READ_MS);
    return () => { live = false; stop(); };
  }, [run, args, asked, again]);

  const now = Date.now(), all = read ? cardKeys(keys, read.state) : [], longest = Math.max(0, ...all.map(({ seconds }) => seconds ?? 0));
  const next = read && nextDeviceChange(read, now, told, longest);
  useEffect(() => {
    if (next === null) return;
    const timer = window.setTimeout(() => setNow(Date.now()), next + 5);
    return () => window.clearTimeout(timer);
  });

  const take = async ({ key, seconds }: CaptureKey) => {
    const method = seconds ? "capture.clip" : "capture.shot";
    // One at a time: the PC takes one a second from a device.
    if (waits.current || !guard(method, "pcControl")) return;
    const at = Date.now();
    waits.current = true;
    setTold({ key, at });
    // When the PC refuses it, `run` says why in the PC's own words, and the key goes back to how it stands.
    const answer = await Promise.resolve(seconds ? run("capture.clip", args({ seconds }, ["seconds"])) : run("capture.shot", args({ key }, ["key"]))) as DeviceCaptured | undefined;
    waits.current = false;
    setTold(answer && typeof answer === "object" ? { key, at, ended: Date.now(), error: answer.ok ? undefined : answer.error ?? "failed" } : null);
    if (answer?.ok) navigator.vibrate?.(20);
    const says = answer && deviceSays(answer.error);
    if (says) toast(says);
    setAgain((n) => n + 1);
  };
  return {
    read, unanswered, said: told?.ended ? endedWords(told.error)[0] : "",
    keys: !read ? [] : all.map((at) => {
      const face = deviceFace(at, read, now, told);
      return { at, face, tap: () => { if (face.clips) setClips(at.seconds!); else if (!face.rests) void take(at); else if (face.says) toast(face.says); },
        hold: at.seconds && read.state.replay.state !== "off" && !read.locked ? () => setClips(at.seconds!) : undefined };
    }),
    sheet: read && clips > 0 && !read.locked && <DeviceClips replay={read.state.replay} seconds={clips} args={args} onDone={() => setAgain((n) => n + 1)} onClose={() => setClips(0)} />,
  };
}
