// What the shelf needs for everything a button can do, in the editor of the shortcuts and in the one of an own widget: its areas, the
// questions for an address or a text, the steps chosen so far, and how the list of programs stands.
import "../../locales/en-editors";
import "../../locales/en-shortcut-editor";
import { useEffect, useRef } from "react";
import { Camera, FolderOpen, Hourglass, Keyboard, LayoutGrid, ListChecks, Monitor, RefreshCw } from "lucide-react";
import type { StepFields } from "../../actions/stepCheck";
import type { Run } from "../../DeckContext";
import { t } from "../../i18n";
import { AskForm, UrlForm } from "../forms";
import type { Area } from "../Shelf";
import { playlistOf, type Ask, type Deed, type DeedArea } from "./deeds";
import { KeyMaker } from "./KeyMaker";
import { pictureId, pictureOf } from "./ProgramPicture";
import type { Known } from "./steps";
import { plainLines } from "./StepValue";
import { TaskForm } from "./TaskForm";
import type { ReadState } from "./useKnown";

export const deedAreas = (): (Area & { id: DeedArea })[] => [{ id: "apps", name: t("Apps"), icon: LayoutGrid }, { id: "open", name: t("Öffnen"), icon: FolderOpen }, { id: "keys", name: t("Tasten"), icon: Keyboard }, { id: "capture", name: t("Aufnahme"), icon: Camera }, { id: "pc", name: t("PC"), icon: Monitor }, { id: "several", name: t("Mehreres"), icon: ListChecks }];

/** Asked for on the shelf; everything else in a dialog of Windows. */
const typed: ReadonlySet<Ask> = new Set(["url", "text", "keys", "playlist", "claude", "codex"]);
export const asksHere = (ask: Ask | undefined): boolean => !!ask && typed.has(ask);
/** The step it becomes, with the picture of what it starts. Null: the person chose nothing. */
export async function madeOf(run: Run, deed: Deed, programs: Known["programs"], input?: string): Promise<{ step: StepFields; picture?: string } | null> {
  let made = input;
  if (deed.asks && !typed.has(deed.asks)) {
    const path = deed.asks === "folder" ? await run("project.pick") : await run("file.pick", { kind: deed.asks === "program" ? "app" : deed.asks });
    if (typeof path !== "string" || !path) return null;
    made = path;
  }
  const step = deed.make(made), id = pictureId(step, programs);
  return { step, picture: id === undefined ? undefined : await pictureOf(run, id) };
}
export function AskFor({ ask, onAnswer: answer, onBack: noAnswer }: { ask: Ask | undefined; onAnswer: (input: string) => void; onBack: () => void }) {
  return ask === "url" ? <UrlForm onAnswer={answer} onBack={noAnswer} />
    : ask === "keys" ? <div className="we-form"><h3>{t("Welche Tasten?")}</h3><KeyMaker keys="" onKeys={answer} /><div className="we-starts"><button type="button" className="we-quiet" onClick={noAnswer}>{t("Zurück")}</button></div></div>
    : ask === "text" ? <AskForm title={t("Welcher Text?")} label={t("Dieser Text wird eingetippt")} area wrong={t("Schreib erst etwas hinein.")} read={(text) => (text.trim() ? plainLines(text) : null)} onAnswer={answer} onBack={noAnswer} />
    : ask === "playlist" ? <AskForm title={t("Welche Playlist?")} label={t("Link aus Spotify")} max={400} placeholder="https://open.spotify.com/playlist/…" wrong={t("Das ist kein Link aus Spotify. In Spotify: Teilen, dann „Link kopieren“.")} read={playlistOf} onAnswer={answer} onBack={noAnswer}><p className="we-hint">{t("In Spotify auf „Teilen“ tippen, dann auf „Link kopieren“. Ein Lied, Album oder Podcast geht auch.")}</p></AskForm>
    : <TaskForm onAnswer={answer} onBack={noAnswer} />;
}

/** Below the search while steps are chosen: what there is so far, a pause, and the way on. */
export function Chain({ steps, names, onOpen, onPause, onDone }: { steps: readonly StepFields[]; names: readonly string[]; onOpen: (step: number) => void; onPause?: () => void; onDone?: () => void }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => { list.current?.lastElementChild?.scrollIntoView?.({ block: "nearest", inline: "end" }); }, [steps.length]);
  return <div className="we-strip">
    {steps.length ? <ol ref={list} aria-label={t("Deine Schritte")}>{steps.map((_, i) => <li key={i}><button type="button" onClick={() => onOpen(i)} aria-label={t("Schritt {n}: {name}", { n: i + 1, name: names[i]! })}><b aria-hidden="true">{i + 1}</b><span>{names[i]}</span></button></li>)}</ol> : <p className="we-hint">{t("Tippe an, was zuerst passieren soll.")}</p>}
    {steps.length > 0 && <div className="we-strip-ways"><button type="button" className="we-quiet" disabled={!onPause} onClick={onPause}><Hourglass size={18} aria-hidden="true" />{t("Pause")}</button><button type="button" className="we-quiet we-yes" onClick={onDone}>{t("Weiter")}</button></div>}
  </div>;
}
/** While the list of programs is read, or when Windows does not name them. */
export function Programs({ state, onAgain }: { state: ReadState; onAgain: () => void }) {
  if (state === "ready") return null;
  return state === "waiting" ? <p className="we-hint we-reading" role="status">{t("Deine Programme kommen gleich …")}</p>
    : <div className="we-group we-reading"><p className="we-hint">{t("Windows nennt deine Programme gerade nicht. Alles andere geht.")}</p><button type="button" className="we-quiet" onClick={onAgain}><RefreshCw size={18} aria-hidden="true" />{t("Erneut versuchen")}</button></div>;
}
