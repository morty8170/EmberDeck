// Photos and files from this device to the PC, as the person sees them: a quiet sheet with two ways to pick, one line on how it
// stands and a row for each file. It can be closed while it goes on; then a small sign with the progress stays at the bottom
// right, beside the page dots, and leads back. Nothing in the sheet changes its place while files are on their way: every row
// has the same height in every state, its button the same width, and the line on top keeps the room of its longest sentence.
import { memo, useEffect, useEffectEvent, useRef, useSyncExternalStore, type ChangeEvent, type CSSProperties, type RefObject } from "react";
import { ArrowUp, Check, File as FileIcon, Film, Image, MonitorUp, Music2, Pause, RotateCcw, TriangleAlert, X } from "lucide-react";
import { useDeckActions, type DeckActions } from "../../DeckContext";
import { evenRow } from "../../evenRow";
import { t } from "../../i18n";
import "../../locales/en-send";
import { percent } from "../../numberFormat";
import { confirmArmMs } from "../../twoStep";
import { WidgetSheet } from "../../widgets/sheet/WidgetSheet";
import { deviceGrants, rightWay, wayText } from "../grants";
import { onVpnRoute } from "../route";
import { useLinkState } from "../useLink";
import { FileName } from "./FileName";
import { postPiece, type FileLane, type FileLink } from "./lane";
import { setSendLine } from "./sendLine";
import { sendQueue, type Row, type SendQueue } from "./sendQueue";
import { keepOpenText, linkLostText, rowWord, savedText, share, told, type Told } from "./words";
import "./send.css";

/** One list for the page, whatever React does with the sheet (a new language builds everything anew). */
const queues = new WeakMap<FileLink, SendQueue>();
function queueOf(files: FileLink): SendQueue {
  let queue = queues.get(files);
  if (!queue) {
    queue = sendQueue("post" in files ? files as FileLane : { ...files, post: postPiece(files.base, (url, init) => fetch(url, init)) });
    queues.set(files, queue);
    queue.recover();
  }
  return queue;
}

type ToastAction = Parameters<DeckActions["toast"]>[1];
/** The sign goes by itself this long after everything arrived; what did not arrive waits for the person. */
const SEEN_MS = 60_000;

export function SendPart({ files, open, onOpen, onClose }: { files: FileLink; open: boolean; onOpen: () => void; onClose: () => void }) {
  const queue = queueOf(files), sending = useSyncExternalStore(queue.subscribe, queue.get);
  const { toast, dismissToast } = useDeckActions();
  const { rows, busy, reloaded } = sending, now = told(sending), some = rows.length > 0 || !!reloaded;
  const waiting = rows.some((row) => row.state === "queued" || row.state === "active" || row.state === "failed");

  useEffect(() => { setSendLine(some ? now.title : null, waiting); }, [some, now.title, waiting]);
  useEffect(() => () => setSendLine(null, false), []);

  // A message of this part goes when the sheet is opened: it would lie on the same words there.
  const message = useRef<number | void>(undefined);
  const say = useEffectEvent((action?: ToastAction) => { message.current = toast(now.text, action); });
  useEffect(() => {
    if (!open || typeof message.current !== "number") return;
    dismissToast(message.current);
    message.current = undefined;
  }, [open, dismissToast]);

  // The end is said in a message when nobody looks at the sheet. (Nothing for a list the person took out.)
  const wasBusy = useRef(busy), saidAnew = useRef(false);
  useEffect(() => {
    const over = wasBusy.current && !busy;
    wasBusy.current = busy;
    if (over && !open && now.text) say(now.tone === "bad" ? { label: t("Ansehen"), run: onOpen } : undefined);
  });
  useEffect(() => {
    if (!reloaded || saidAnew.current) return;
    saidAnew.current = true;
    if (!open) say({ label: t("Auswählen"), run: onOpen });
  }, [reloaded, open, onOpen]);
  const fades = some && !busy && !open && now.tone !== "bad";
  useEffect(() => {
    if (!fades) return;
    const timer = window.setTimeout(queue.tidy, SEEN_MS);
    return () => window.clearTimeout(timer);
  }, [fades, queue]);

  if (open) return <SendSheet queue={queue} onClose={() => { onClose(); queue.tidy(); }} />;
  return some ? <SendSign told={now} share={share(sending)} onOpen={onOpen} /> : null;
}

/** Where the focus goes when the sheet closes: to the sign that takes its place, else to the menu it was opened from. */
const opener: RefObject<HTMLElement | null> = { get current() { return document.querySelector<HTMLElement>(".send-sign") ?? document.querySelector<HTMLElement>(".remote-sheet-open"); } };

const RING = 2 * Math.PI * 15;
function SendSign({ told: { tone, title }, share: part, onOpen }: { told: Told; share: number; onOpen: () => void }) {
  const moving = tone === "busy" || tone === "paused", Icon = tone === "busy" ? ArrowUp : tone === "paused" ? Pause : tone === "bad" ? TriangleAlert : Check;
  const label = t("An den PC senden: {state}", { state: moving ? `${title}, ${percent(Math.floor(part * 100))}` : title });
  return <button type="button" className="send-sign" data-tone={tone} aria-haspopup="dialog" aria-label={label} title={label} onClick={onOpen}>
    <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" strokeDasharray={RING} strokeDashoffset={RING * (1 - (moving ? part : 1))} /></svg>
    <Icon size={17} strokeWidth={2.4} aria-hidden="true" />
  </button>;
}

function SendSheet({ queue, onClose }: { queue: SendQueue; onClose: () => void }) {
  const sending = useSyncExternalStore(queue.subscribe, queue.get), state = useLinkState();
  const { rows, busy, stoppable, reloaded } = sending, now = told(sending), some = rows.length > 0 || !!reloaded;
  const allowed = deviceGrants(state).files, road = !!state?.road;
  const unsent = rows.filter((row) => row.state === "failed" && row.why !== "size").length;

  // In a long list the file on its way comes into sight when the sheet opens; afterwards nothing scrolls by itself.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { list.current?.querySelector('[data-state="active"]')?.scrollIntoView?.({ block: "nearest" }); }, []);

  const hint = !allowed ? wayText(state, rightWay(state, "files")) : road ? t("Dateien senden geht zu Hause im WLAN.")
    : [t("Alles landet am PC in einem eigenen Ordner."), ...(state?.secure === false && !onVpnRoute() ? [t("Im WLAN gehen Dateien unverschlüsselt zum PC.")] : [])].join(" ");
  // What it may say next, unseen: the line keeps the room of the longest, so the rows below never move.
  const wanted = rows.filter((row) => row.state !== "cancelled"), rooms = [keepOpenText(), linkLostText(), savedText(wanted.length, wanted[0]?.name ?? "", "EmberDeck")];
  // Closing the sheet keeps what did not arrive; "Fertig" is the person's word that it is dealt with.
  const done = { name: t("Fertig"), run: () => { queue.clear(); onClose(); } };
  const feet = busy ? [{ name: t("Alle abbrechen"), run: queue.cancelAll }] : unsent > 1 && allowed ? [done, { name: t("Alle noch mal"), run: () => queue.again() }] : [done];
  const names = feet.map((foot) => foot.name), footGuard = useGuard(names.join());

  // (A single file has its own button to cancel it. The foot keeps its place meanwhile, so nothing moves when it is over.)
  return <WidgetSheet className="send-sheet" title={t("An den PC senden")} icon={<MonitorUp size={22} />} returnFocus={opener} onClose={onClose}
    foot={some && <div className="even-row send-feet" style={evenRow(names)}>{feet.map(({ name, run }, i) => <button key={name} type="button" className={`send-foot ${busy || i < feet.length - 1 ? "secondary-button" : "primary-button"}`}
      disabled={busy && !stoppable} style={{ visibility: busy && rows.length === 1 ? "hidden" : undefined }} onClick={() => footGuard(run)}>{name}</button>)}</div>}>
    <div className="send" data-list={rows.length > 0 || undefined}>
      <div className="send-top">
        {allowed && <div className="even-row send-picks" style={evenRow([t("Fotos"), t("Dateien")])}>
          <Picker name={t("Fotos")} icon={Image} accept="image/*,video/*" disabled={road} onPick={queue.add} />
          <Picker name={t("Dateien")} icon={FileIcon} disabled={road} onPick={queue.add} />
        </div>}
        {(!some || !allowed || road) && <p className="send-hint">{hint}</p>}
        {some && <div className="send-told" data-tone={now.tone}>
          <span className="send-mark" aria-hidden="true">{now.tone === "good" ? <Check size={22} strokeWidth={2.6} /> : now.tone === "bad" ? <TriangleAlert size={20} /> : now.tone === "paused" ? <Pause size={20} /> : now.tone === "none" ? <X size={20} /> : <ArrowUp size={20} />}</span>
          <strong>{now.title}</strong>
          <div className="send-says"><p role="status">{now.text}</p>{rooms.map((room, i) => <p key={i} className="send-room" aria-hidden="true">{room}</p>)}</div>
        </div>}
      </div>
      {rows.length > 0 && <ul ref={list} className="send-list">{rows.map((row) => <FileRow key={row.id} row={row} queue={queue} allowed={allowed} />)}</ul>}
    </div>
  </WidgetSheet>;
}

/** The phone's own chooser behind a button of ours: Apple's on an iPhone, the app's on Android. */
function Picker({ name, icon: Icon, accept, disabled, onPick }: { name: string; icon: typeof Image; accept?: string; disabled: boolean; onPick: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const picked = ({ currentTarget }: ChangeEvent<HTMLInputElement>) => {
    const files = [...currentTarget.files ?? []];
    // The same file can be picked again.
    currentTarget.value = "";
    onPick(files);
  };
  return <>
    <button type="button" className="send-pick" disabled={disabled} onClick={() => input.current?.click()}><Icon size={24} strokeWidth={1.8} aria-hidden="true" />{name}</button>
    <input ref={input} type="file" multiple accept={accept} hidden onChange={picked} />
  </>;
}

/** A tap meant for what stood here a moment ago (the second one of a double tap) does nothing. */
function useGuard(state: string) {
  const since = useRef(-Infinity), last = useRef(state);
  useEffect(() => { if (last.current !== state) { last.current = state; since.current = performance.now(); } }, [state]);
  return (run: () => void) => { if (performance.now() - since.current >= confirmArmMs) run(); };
}

const iconOf = (type: string) => (type.startsWith("image/") ? Image : type.startsWith("video/") ? Film : type.startsWith("audio/") ? Music2 : FileIcon);

/** `allowed`: without the right another try could only fail. */
const FileRow = memo(function FileRow({ row, queue, allowed }: { row: Row; queue: SendQueue; allowed: boolean }) {
  const { id, name, state, sent, size } = row, Icon = iconOf(row.type);
  const guard = useGuard(state), open = state === "queued" || (state === "active" && !row.ending), again = state === "cancelled" || (state === "failed" && row.why !== "size");
  const done = size ? sent / size : 0;
  return <li className="send-row" data-state={state}>
    <Icon className="send-kind" size={22} strokeWidth={1.8} aria-hidden="true" />
    {/* Its name there may be another one: taken already, or one that would do something (RemoteUploadName.cs). */}
    <FileName name={row.savedAs ?? name} />
    <span className="send-word">{rowWord(row)}</span>
    <span className="send-act">
      {open && <button type="button" aria-label={t("„{name}“ abbrechen", { name })} onClick={() => guard(() => queue.cancel(id))}><X size={20} aria-hidden="true" /><span>{t("Abbrechen")}</span></button>}
      {again && <button type="button" disabled={!allowed} aria-label={t("„{name}“ noch mal senden", { name })} onClick={() => guard(() => queue.again(id))}><RotateCcw size={20} aria-hidden="true" /><span>{t("Noch mal")}</span></button>}
      {state === "saved" && <Check role="img" aria-label={t("Angekommen")} aria-hidden={false} size={24} strokeWidth={2.4} />}
    </span>
    <span className="send-bar" style={{ "--done": done } as CSSProperties}
      {...(state === "active" ? { role: "progressbar", "aria-label": name, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.floor(done * 100) } : { "aria-hidden": true })} />
  </li>;
});
