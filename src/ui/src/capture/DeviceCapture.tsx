// The capture card on a phone or tablet, with the right "PC-Steuerung": a tap captures at the PC, and the file stays there. Equal
// tiles that fill the card (widgets/direct/EvenTiles.tsx), one for every key the card has on the PC. No picture ever comes here. A clip key
// leads to the switch for the last seconds while they are off, and when it is held (DeviceClips.tsx). Loaded only there (widgets/lateCards.tsx).
import { useEffect, useRef, useState } from "react";
import { Camera, Check, History, Monitor, TriangleAlert } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import "../locales/en-capture";
import "../locales/en-phonefit";
import { startPolling } from "../polling";
import type { Widget } from "../types";
import { useWidgetArgs } from "../widgetContext";
import { DeckTile, type DeckTileProps } from "../widgets/Controls";
import { EvenTiles, type EvenTile } from "../widgets/direct/EvenTiles";
import { useDirectGesture } from "../widgets/direct/useDirectGesture";
import { Nothing } from "../widgets/Nothing";
import { screenNames } from "../screens/screenNames";
import { useDirectGuard } from "../widgets/pcDirect";
import { AREA, shownCaptureKeys } from "./captureGrammar";
import { cardKeys, keyName, type CaptureKey } from "./captureKeys";
import { spokenKey } from "./captureSpoken";
import type { DeviceCaptured } from "./captureTypes";
import { captureWords as words } from "./captureWords";
import { deviceFace, deviceRead, deviceSays, endedWords, nextDeviceChange, type DeviceRead, type Told } from "./deviceKeys";

const DeviceClips = lazyPart(() => import("./DeviceClips").then((m) => m.DeviceClips), { instead: () => null });
const READ_MS = 5000;
/** So many reads in a row without an answer: nobody knows any more whether the last seconds are being kept. */
const SILENT = 3;

/** A tile that is held for something else than its tap. */
function HeldTile({ onHold, holds, ...tile }: DeckTileProps & { onHold: () => void; holds: string }) {
  const { surface } = useDirectGesture({ onLongPress: onHold });
  return <DeckTile {...tile} surface={{ ...surface, "aria-description": holds }} />;
}

export function DeviceCapture({ widget }: { widget: Widget }) {
  const { run, toast } = useDeckActions(), args = useWidgetArgs(), guard = useDirectGuard();
  // An area is chosen with the mouse at the PC.
  const keys = shownCaptureKeys(widget.config.captureKeys).filter((key) => key !== AREA), asked = keys.join();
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

  if (!keys.length) return <Nothing icon={Camera} title={t("Nur am PC")} detail={t("Einen Bereich oder ein Fenster wählst du mit der Maus am PC.")} />;
  if (!read) return <Nothing icon={Camera} title={unanswered ? t("PC antwortet nicht") : t("Wird gelesen …")} />;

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
  const single = all.filter(({ seconds }) => !seconds).length === 1;
  const tiles = all.map((key): EvenTile => {
    const { names, line, symbol } = keyName(key, all), face = deviceFace(key, read, now, told), { screen } = key;
    // One screen: where the picture goes as well, not only of which monitor it is.
    const says = (face.words ?? (single && !key.seconds ? words.onPc(screen && screen.place !== "only" ? screenNames(screen) : undefined) : line)).filter(Boolean);
    const tile = { icon: face.tone === "wrong" ? TriangleAlert : face.done ? Check : symbol === "clip" ? History : symbol === "camera" || single ? Camera : Monitor,
      title: names[0], short: names.slice(1), state: says[0], shortState: says.slice(1), level: face.level, refused: face.rests, className: face.tone === "on" ? "on" : "", label: spokenKey(key, names[0], says[0], face.words?.[0]),
      onClick: () => { if (face.clips) setClips(key.seconds!); else if (!face.rests) void take(key); else if (face.says) toast(face.says); } };
    const off = !!key.seconds && read.state.replay.state !== "off" && !read.locked;
    return { names, bar: !!key.seconds, node: off ? <HeldTile key={key.key} {...tile} onHold={() => setClips(key.seconds!)} holds={t("Gedrückt halten: ausschalten")} /> : <DeckTile key={key.key} {...tile} /> };
  });
  return <>
    <EvenTiles title={t("Aufnahme")} icon={<Camera size={20} />} live tiles={tiles} />
    <span className="sr-only" role="status">{told?.ended ? endedWords(told.error)[0] : ""}</span>
    {clips > 0 && !read.locked && <DeviceClips replay={read.state.replay} seconds={clips} args={args} onDone={() => setAgain((n) => n + 1)} onClose={() => setClips(0)} />}
  </>;
}
