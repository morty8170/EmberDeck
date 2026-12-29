// The editor of a shortcuts card: the shelf with everything a button can do at the left, the real card at the right. A tap on the shelf
// makes a button that works at once; a tap on a button opens it (shortcuts/ButtonDetail.tsx). For several steps the shelf stays while
// they are chosen one after the other. Every change is saved and is one step of the history. The same for a card of the PC
// (PanelEditor.tsx) and one of a phone or tablet (StudioEditor.tsx).
import "../locales/en-editors";
import "../locales/en-shortcut-editor";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AppWindow, Camera, FolderOpen, Hourglass, Keyboard, LayoutGrid, ListChecks, Monitor, Plus, RefreshCw, Trash2 } from "lucide-react";
import { chainProblem, type StepFields } from "../actions/stepCheck";
import { HistoryContext, useDeckActions, useHistory, useProfile } from "../DeckContext";
import { t } from "../i18n";
import { newId } from "../ids";
import { openSettingsTab } from "../IntegrationGuide";
import { cardShortcuts, maxOnCard, maxShortcuts } from "../shortcutCards";
import type { Shortcut, Widget } from "../types";
import { Bench, type CardFace } from "./Bench";
import { createCarry, type Carried } from "./carry";
import { Choices, writeTyped } from "./controls";
import { EditorShell } from "./EditorShell";
import { AskForm, UrlForm } from "./forms";
import { keepStill } from "./hand";
import type { Kept } from "./ownSteps";
import { inOneRow, lineAt, type Box } from "./places";
import { Shelf, type Area, type ShelfBoard, type ShelfThing } from "./Shelf";
import { ButtonDetail } from "./shortcuts/ButtonDetail";
import { CardDetail } from "./shortcuts/CardDetail";
import { appsBoard, deedBoards, deedsOf, findDeeds, playlistOf, type Ask, type Deed, type DeedArea } from "./shortcuts/deeds";
import { pictureId, pictureOf, ProgramPicture } from "./shortcuts/ProgramPicture";
import { addProgram, addShortcut, changeShortcut, copyShortcut, forProgram, hasRoom, moveShortcut, placesOf, removeProgram, removeShortcut, showShortcut, type Draft } from "./shortcuts/shortcutDoc";
import { plainLines } from "./shortcuts/StepValue";
import { asStep, buttonOf, dressed, maxSteps, onlyLast, say, signOf, stepsOf, withSteps } from "./shortcuts/steps";
import { TaskForm } from "./shortcuts/TaskForm";
import { useKnown, type ReadState } from "./shortcuts/useKnown";
import { findThings } from "./custom/things";
import { signNameOf } from "./signs";
import { useSteps } from "./useSteps";
import { byKeyboard, calm, focusOn, focusPart, layerOf as layer, useWay } from "./way";
import "./shortcuts/shortcuts.css";

export interface ShortcutPort {
  /** The card as it is saved now. */
  widget: Widget;
  face: (shown: Widget) => CardFace;
  /** One step: the card and the shortcuts of the profile together. */
  write: (change: (draft: Draft) => void) => void;
  undo: () => void;
  redo: () => void;
  slot: () => HTMLElement | null;
  steps?: Kept;
  hiddenTitle: string;
  /** The card is a picture that comes a moment later (EditorPort.late): a line shows where something lands. */
  late?: boolean;
}

/** The shelf is open for something: `step`, another one in its place; without it, one more. `id` null: a button that comes with its
 * first step. */
interface Wanted { id: string | null; step?: number }
type Left = { view: "shelf"; wanted?: Wanted } | { view: "button"; id: string; step?: number } | { view: "card" } | { view: "programs" };
type Thing = Deed & ShelfThing;
const guestId = "guest";
const areas = (): (Area & { id: DeedArea })[] => [{ id: "apps", name: t("Apps"), icon: LayoutGrid }, { id: "open", name: t("Öffnen"), icon: FolderOpen }, { id: "keys", name: t("Tasten"), icon: Keyboard }, { id: "capture", name: t("Aufnahme"), icon: Camera }, { id: "pc", name: t("PC"), icon: Monitor }, { id: "several", name: t("Mehreres"), icon: ListChecks }];
const typed: ReadonlySet<Ask> = new Set(["url", "text", "playlist", "claude", "codex"]);
const pause = (): StepFields => ({ type: "wait", target: "time", value: 2 });

export function ShortcutEditor({ port, from, onClose }: { port: ShortcutPort; from?: Element | null; onClose: () => void }) {
  const { widget } = port, { run, toast } = useDeckActions(), profile = useProfile(), history = useHistory(), { known, can, state, read } = useKnown(), steps = useSteps(port), { say: tell, setNotice } = steps;
  // The page of one program in place of the usual buttons, once that is switched on (never on a phone or tablet).
  const programs = !port.late && !widget.config.programsOff ? widget.config.programs ?? [] : [], [pageOf, setPage] = useState<string>(), program = programs.find(({ exe }) => exe === pageOf);
  const shownConfig = program ? { shortcutIds: program.shortcuts } : widget.config, all = cardShortcuts(profile.shortcuts, shownConfig), latest = useRef({ profile, all, known });
  useLayoutEffect(() => { latest.current = { profile, all, known }; });
  const page = program?.exe, change = (make: (draft: Draft) => void, then?: () => void) => steps.change(() => port.write((draft) => make(forProgram(draft, page))), then);
  /** The card itself, whichever page is open. */
  const changeCard = (make: (draft: Draft) => void, then?: () => void) => steps.change(() => port.write(make), then);
  const closed = useRef(false);
  useEffect(() => { closed.current = false; return () => { closed.current = true; }; }, []);

  /* ---------- the left side ---------- */
  const [left, setLeft] = useState<Left>({ view: "shelf" }), [area, setArea] = useState<DeedArea>("apps"), [query, setQuery] = useState(""), [asking, setAsking] = useState<{ deed: Deed; index?: number } | null>(null), [glow, setGlow] = useState<string | null>(null);
  useEffect(() => { if (!glow) return; const timer = window.setTimeout(() => setGlow(null), 1600); return () => window.clearTimeout(timer); }, [glow]);
  const open = left.view === "button" ? all.find((one) => one.id === left.id) : undefined, wanted = left.view === "shelf" ? left.wanted : undefined, target = wanted?.id ? all.find((one) => one.id === wanted.id) : undefined;
  /** Another step in the place of one, or one more for a button; what it was for may be gone since (taken back). */
  const swaps = !!target && wanted!.step !== undefined && wanted!.step < stepsOf(target).length, collects = !!wanted && !swaps && (wanted.id === null || !!target);
  const shelf = (next?: Wanted) => { setLeft({ view: "shelf", wanted: next }); setAsking(null); setQuery(""); };
  // The programs that are open now: read whenever they come into view.
  const seesApps = left.view === "shelf" && area === "apps";
  useEffect(() => { if (seesApps) read(); }, [seesApps, read]);

  const elsewhere = JSON.stringify(profile.shortcuts.filter((one) => !one.own && !all.includes(one)).map(({ id, label }) => ({ id, label })));
  const things = useMemo<Thing[]>(() => deedsOf(known, can, JSON.parse(elsewhere)).map((deed) => ({ ...deed, ...(deed.program || deed.game ? { picture: <ProgramPicture id={deed.program ?? `game:${deed.game}`} icon={deed.icon} /> } : {}) })), [known, can, elsewhere]);
  const shapes = useRef(new Map<string, Thing>());
  useLayoutEffect(() => { shapes.current = new Map(things.map((thing) => [thing.id, thing])); });
  const room = hasRoom({ profile, config: shownConfig }), fullText = () => (profile.shortcuts.length >= maxShortcuts ? t("Mehr als {n} Knöpfe insgesamt gehen nicht. Lösche erst einen.", { n: maxShortcuts }) : t("Mehr als {n} Knöpfe passen nicht auf eine Karte. Entferne erst einen.", { n: maxOnCard }));

  /** The step a thing becomes, with the picture of what it starts. Null: the person chose nothing. */
  const stepOf = async (deed: Deed, input?: string): Promise<{ step: StepFields; picture?: string } | null> => {
    let made = input;
    if (deed.asks && !typed.has(deed.asks)) {
      const path = deed.asks === "folder" ? await run("project.pick") : await run("file.pick", { kind: deed.asks === "program" ? "app" : deed.asks });
      if (typeof path !== "string" || !path) return null;
      made = path;
    }
    const step = deed.make(made);
    return { step, picture: await pictureFor(step) };
  };
  /** The Windows icon of a program or game. */
  const pictureFor = async (step: StepFields): Promise<string | undefined> => { const id = pictureId(step, latest.current.known.programs); return id === undefined ? undefined : pictureOf(run, id); };
  /** Pictures the person chose here stay whatever the button does later. */
  const chosen = useRef(new Set<string>());
  const setSteps = (id: string, make: (steps: StepFields[]) => StepFields[], picture?: string, then?: () => void) =>
    change((draft) => changeShortcut(draft.profile, draft.profile, id, (one) => { const was = stepsOf(one); return dressed(withSteps(one, make(was)), was, latest.current.known, { picture, ownPicture: chosen.current.has(id) }); }), then);
  /** The steps with one more; a PC action stays the last one. A text says why it cannot be. */
  const added = (steps: readonly StepFields[], step: StepFields): StepFields[] | string => {
    const before = steps.map(asStep);
    if (before.includes(null)) return t("„{name}“ geht nur allein.", { name: say(steps[before.indexOf(null)]!, known).name });
    if (steps.length >= maxSteps) return t("Mehr als {n} Schritte gehen nicht.", { n: maxSteps });
    const list = before as StepFields[], last = list.at(-1);
    if (last && onlyLast(last) && onlyLast(step)) return t("Nach „{name}“ kann nichts mehr kommen.", { name: say(last, known).name });
    const next = last && onlyLast(last) ? [...list.slice(0, -1), step, last] : [...list, step];
    return chainProblem(next) === "tooLong" ? t("Alle Pausen zusammen dürfen höchstens 60 Sekunden dauern.") : next;
  };
  const place = (id: string) => ({ n: latest.current.all.findIndex((one) => one.id === id) + 1, all: latest.current.all.length });
  const put = (made: Shortcut, index?: number, then?: () => void) => {
    const text = t("„{name}“ hinzugefügt", { name: made.label });
    change((draft) => addShortcut(draft, page === undefined ? made : { ...made, own: true }, index), () => { setGlow(made.id); tell(text); then?.(); });
  };
  const take = async (id: string, index?: number, input?: string) => {
    const deed = shapes.current.get(id);
    if (!deed) return;
    if (deed.several) { shelf({ id: null }); setArea("apps"); focusOn(".we-search input"); return; }
    if (!target && !room) { setNotice({ text: fullText() }); return; }
    if (deed.shortcut) { change((draft) => showShortcut(draft, deed.shortcut!, index), () => { setGlow(deed.shortcut!); tell(t("„{name}“ hinzugefügt", { name: deed.name })); }); return; }
    if (deed.asks && typed.has(deed.asks) && input === undefined) { setQuery(""); setAsking({ deed, index }); return; }
    if (deed.steps) { put({ ...withSteps({ id: newId(), label: deed.name, type: "app", target: "" }, deed.steps()), sign: signNameOf(deed.icon) }, index); return; }
    const own = target, at = wanted?.step, made = await stepOf(deed, input);
    if (!made || closed.current) return;
    if (own && swaps) { setSteps(own.id, (list) => list.map((one, i) => (i === at ? made.step : one)), made.picture, () => { tell(deed.name); backTo(own.id, at!); }); return; }
    if (own) { more(own, made.step, made.picture); return; }
    const button = buttonOf(newId(), made.step, latest.current.known, made.picture);
    put(button, index, collects ? () => setLeft({ view: "shelf", wanted: { id: button.id } }) : undefined);
  };
  /** One more step for a button. */
  const more = (own: Shortcut, step: StepFields, picture?: string) => {
    const next = added(stepsOf(own), step);
    if (typeof next === "string") { setNotice({ text: next }); return; }
    // The other steps as they are by then; this one takes its place among them.
    setSteps(own.id, (list) => { const now = added(list, step); return typeof now === "string" ? list : now; }, picture, () => { setGlow(own.id); tell(t("Schritt {n}: {name}", { n: next.indexOf(step) + 1, name: say(step, known).name })); });
  };
  /** From the shelf back to the button something was chosen for, where that stands. */
  const backTo = (id: string, step?: number) => { setAsking(null); setQuery(""); setLeft({ view: "button", id, step }); focusOn(step === undefined ? ".we-next" : `[data-swap="step-${step}"]`); };
  const openButton = (id: string) => { setAsking(null); setLeft({ view: "button", id }); focusOn(".we-left .we-name input"); };

  /** A button that was removed can come back once the editor is gone, unless something changed since. */
  const removed = useRef<{ before: Pick<Draft, "config"> & { shortcuts: Shortcut[] }; after?: string } | null>(null);
  const remove = (id: string) => {
    const at = all.findIndex((one) => one.id === id), own = all[at];
    if (!own) return;
    const text = t("„{name}“ entfernt.", { name: own.label }), next = all[at + 1]?.id ?? all[at - 1]?.id;
    removed.current = { before: { config: structuredClone(widget.config), shortcuts: profile.shortcuts } };
    change((draft) => { removeShortcut(draft, id); if (removed.current) removed.current.after = stateOf(draft); }, () => { shelf(); setNotice({ text, undo: true }); tell(text); focusPart(next); });
  };
  const move = (id: string, to: number) => { if (to < 0 || to >= all.length) return; change((draft) => moveShortcut(draft, id, to), () => tell(t("Platz {n} von {all}", place(id)))); };

  /* ---------- something in the hand ---------- */
  const bench = useRef<{ boxes: readonly Box[]; card: HTMLElement | null }>({ boxes: [], card: null }), ghost = useRef<HTMLDivElement>(null);
  const inWindow = (id: string): DOMRect | null => { const { boxes, card } = bench.current, box = boxes.find((one) => one.id === id), own = card?.getBoundingClientRect(); return box && own ? new DOMRect(own.left + box.x, own.top + box.y, box.w, box.h) : null; };
  /** `index` among the buttons drawn now, as a place among all others. */
  const realPlace = (part: string | null, index: number) => { const others = latest.current.all.filter((one) => one.id !== part), next = others.filter((one) => bench.current.boxes.some((box) => box.id === one.id))[index]; return next ? others.indexOf(next) : others.length; };
  const ports = {
    layer, ghost: () => ghost.current, bench: () => layer()?.querySelector(".we-right")?.getBoundingClientRect() ?? null, bin: () => layer()?.querySelector(".we-bin")?.getBoundingClientRect() ?? null, reduced: calm,
    boxes: () => { const own = bench.current.card?.getBoundingClientRect(); return own ? latest.current.all.flatMap(({ id }) => { const box = bench.current.boxes.find((one) => one.id === id); return box ? [{ ...box, x: own.left + box.x, y: own.top + box.y }] : []; }) : []; },
    drop: ({ what, part }: { what: Thing | null; part: string | null }, index: number) => { const at = realPlace(part, index); if (part) { if (latest.current.all.findIndex((one) => one.id === part) !== at) move(part, at); } else if (what) void take(what.id, at); },
    remove: ({ part }: { part: string | null }) => { if (part) remove(part); },
    landing: ({ part }: { part: string | null }) => inWindow(part ?? guestId),
  };
  const latestPorts = useRef(ports);
  useLayoutEffect(() => { latestPorts.current = ports; });
  const [carry] = useState(() => createCarry<Thing | null>(() => latestPorts.current)), held: Carried<Thing | null> | null = useSyncExternalStore(carry.subscribe, carry.get);
  useEffect(() => { const still = keepStill(document.querySelector<HTMLElement>(".we-layer")!, () => !!carry.get()); return () => { still(); carry.cancel(); }; }, [carry]);
  const hand = (picture: ReactNode, name: string): ReactNode => <span className="we-ghost-tile">{picture}<span>{name}</span></span>;
  const liftThing = (event: PointerEvent, id: string, tile: HTMLElement) => { if (wanted) return; carry.press(event, tile, () => { const thing = shapes.current.get(id); return thing ? { what: thing, part: null, picture: hand(thing.picture ?? <thing.icon size={26} aria-hidden="true" />, thing.name) } : null; }, () => void take(id), true); };
  const liftPart = (event: PointerEvent, id: string, _surface: HTMLElement, tap: () => void) => carry.press(event, null, () => { const own = latest.current.all.find((one) => one.id === id); if (!own) return null; const Icon = say(stepsOf(own)[0]!, latest.current.known).icon; return { what: null, part: id, picture: hand(own.icon ? <img src={own.icon} alt="" /> : <Icon size={26} aria-hidden="true" />, own.label) }; }, tap);

  /* ---------- what the card shows now ---------- */
  const lands = held && held.index !== null && (held.part || room) ? held.index : null, moving = held && lands !== null && !port.late ? { id: held.part ?? guestId, at: realPlace(held.part, lands) } : null;
  const guest = moving && held?.what ? guestButton(held.what, known) : null;
  /** The buttons as they lie with what is in the hand. */
  const shown = useMemo(() => {
    const ids = all.map(({ id }) => id);
    if (moving) { const others = ids.filter((id) => id !== moving.id); others.splice(moving.at, 0, moving.id); return others; }
    return ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, moving?.id, moving?.at]);
  const seen = useMemo(() => (guest ? { ...history, present: { ...history.present, shortcuts: [...history.present.shortcuts, guest] } } : history), [history, guest]);
  const drawn = bench.current.boxes, line = held && lands !== null && port.late && drawn.findIndex((box) => box.id === held.part) !== lands ? lineAt(drawn.filter((box) => box.id !== held.part), lands, held.part ? inOneRow(drawn) : undefined) : null;
  const card = port.face(moving ? { ...widget, config: { ...widget.config, shortcutIds: shown } } : program ? { ...widget, config: { ...widget.config, ...shownConfig } } : widget), face: CardFace = { ...card, draw: (scale) => <HistoryContext.Provider value={seen}>{card.draw(scale)}</HistoryContext.Provider> };
  const nameOf = (id: string) => (id === guestId ? guest?.label : all.find((one) => one.id === id)?.label) ?? "";

  /* ---------- out of the dashboard and back ---------- */
  const { leaving, leave } = useWay({ id: widget.id, from, slot: port.slot, onClose });
  const done = () => {
    if (leaving.current) return;
    leaving.current = true;
    carry.cancel();
    (document.activeElement as HTMLElement | null)?.blur?.();
    writeTyped();
    const last = steps.notice?.undo ? removed.current : null;
    if (last && steps.notice) toast(steps.notice.text, { label: t("Rückgängig"), run: () => {
      let back = false;
      port.write((draft) => { if (stateOf(draft) !== last.after) return; back = true; draft.profile.shortcuts = structuredClone(last.before.shortcuts); for (const key of Object.keys(draft.config)) delete (draft.config as Record<string, unknown>)[key]; Object.assign(draft.config, structuredClone(last.before.config)); });
      window.setTimeout(() => toast(back ? t("Rückgängig gemacht") : t("Die Karte wurde seitdem schon wieder geändert.")));
    } });
    leave();
  };
  const onEscape = () => {
    if (carry.cancel()) return true;
    if (asking) { setAsking(null); return true; }
    if (query) { setQuery(""); return true; }
    if (wanted) { if (target) backTo(target.id, wanted.step); else shelf(); return true; }
    if (left.view === "button") { const { id } = left; shelf(); focusPart(id); return true; }
    if (left.view === "programs") { setLeft({ view: "card" }); return true; }
    if (left.view === "card") { shelf(); return true; }
    return false;
  };

  /* ---------- the shelf ---------- */
  const fits = wanted ? things.filter((thing) => !thing.steps && !thing.several && !thing.shortcut) : things.filter((thing) => thing.make("").type !== "wait");
  const offered = areas().filter(({ id }) => fits.some((thing) => thing.area === id)), now = offered.some(({ id }) => id === area) ? area : offered[0]?.id ?? "open";
  const found = query ? findDeeds(fits, query) : [];
  const boards: ShelfBoard<Thing>[] = asking ? [] : query ? (found.length ? [{ title: t("Gefunden"), things: found as Thing[], first: 24 }] : []) : deedBoards(fits, now).map((board) => ({ ...board, things: board.things as Thing[], ...(board.id === appsBoard ? { first: 40 } : board.things.length > 24 ? { first: 18 } : {}) }));
  if (!query && !asking && now === "pc" && (!can.home || !can.discord) && boards.length) boards[boards.length - 1] = { ...boards.at(-1)!, note: <p className="we-hint">{!can.home && !can.discord ? t("Mit Home Assistant oder Discord kommen hier mehr Knöpfe dazu. Beides ist freiwillig.") : can.home ? t("Mit Discord kommen hier mehr Knöpfe dazu. Das ist freiwillig.") : t("Mit Home Assistant kommen hier mehr Knöpfe dazu. Das ist freiwillig.")}{" "}
    <button type="button" className="we-link" onClick={() => openSettingsTab("integrations")}>{t("Einrichten")}</button></p> };
  const answer = (input: string) => { const { deed, index } = asking!; setAsking(null); void take(deed.id, index, input); }, noAnswer = () => setAsking(null);
  const form = asking && (asking.deed.asks === "url" ? <UrlForm onAnswer={answer} onBack={noAnswer} />
    : asking.deed.asks === "text" ? <AskForm title={t("Welcher Text?")} label={t("Dieser Text wird eingetippt")} area wrong={t("Schreib erst etwas hinein.")} read={(text) => (text.trim() ? plainLines(text) : null)} onAnswer={answer} onBack={noAnswer} />
    : asking.deed.asks === "playlist" ? <AskForm title={t("Welche Playlist?")} label={t("Link aus Spotify")} max={400} placeholder="https://open.spotify.com/playlist/…" wrong={t("Das ist kein Link aus Spotify. In Spotify: Teilen, dann „Link kopieren“.")} read={playlistOf} onAnswer={answer} onBack={noAnswer}><p className="we-hint">{t("In Spotify auf „Teilen“ tippen, dann auf „Link kopieren“. Ein Lied, Album oder Podcast geht auch.")}</p></AskForm>
    : <TaskForm onAnswer={answer} onBack={noAnswer} />);
  const others = open ? (({ cards, programs, actions }) => cards + programs + actions - 1)(placesOf(profile, open.id)) : 0, chainOf = collects ? target && stepsOf(target) : undefined, shelfPlace = useRef({ key: "", top: 0 }), programPlace = useRef({ key: "", top: 0 });
  const groups = useMemo(() => [...new Set(profile.shortcuts.flatMap(({ group }) => group || []))].sort(), [profile.shortcuts]);

  return <EditorShell kind="shortcuts" icon={LayoutGrid} title={t("Shortcuts")} card={face} changed={steps.changed} saves={steps.changed} canUndo={steps.canUndo} canRedo={steps.canRedo} onUndo={steps.undo} onRedo={steps.redo} onDone={done} onEscape={onEscape} said={steps.said}
    settings={{ label: t("Ganze Karte einstellen"), open: left.view === "card" || left.view === "programs", onToggle: () => { if (left.view === "card" || left.view === "programs") shelf(); else setLeft({ view: "card" }); } }}
    left={(places, head) => <>
      {left.view === "card" ? <CardDetail config={widget.config} groups={groups} count={cardShortcuts(profile.shortcuts, widget.config).length} programs={known.programs} onBack={() => shelf()} onAdd={() => { read(); setQuery(""); setLeft({ view: "programs" }); }} onOpen={(exe) => { setPage(exe); shelf(); }}
        onShows={(shows) => changeCard(({ profile: p, config }) => { if ("own" in shows) config.shortcutIds = cardShortcuts(p.shortcuts, config).map(({ id }) => id); else { delete config.shortcutIds; if (shows.group) config.shortcutGroup = shows.group; else delete config.shortcutGroup; } })}
        onPrograms={port.late ? undefined : (on) => changeCard(({ config }) => { if (on) { config.programs ??= []; delete config.programsOff; } else if (config.programs?.length) config.programsOff = true; else delete config.programs; })}
        onRemove={(exe) => { const name = programs.find((one) => one.exe === exe)?.name ?? ""; changeCard((draft) => removeProgram(draft, exe), () => { const text = t("„{name}“ entfernt.", { name }); setNotice({ text, undo: true }); tell(text); }); }} />
      : left.view === "programs" ? <ProgramShelf places={places} head={head} known={known} taken={programs.map(({ exe }) => exe)} place={programPlace} query={query} onQuery={setQuery} state={state} onAgain={() => read(true)} onBack={() => setLeft({ view: "card" })}
        onTake={(one) => { const begin = begins.map((keys) => ({ ...buttonOf(newId(), { type: "hotkey", target: keys }, known), own: true as const })); changeCard((draft) => addProgram(draft, one, begin), () => { setPage(one.exe); shelf(); tell(t("„{name}“ hinzugefügt", { name: one.name })); }); }} />
      : open ? <ButtonDetail key={`${open.id} ${left.view === "button" ? left.step ?? "" : ""}`} shortcut={open} known={known} others={others} at={all.indexOf(open)} count={all.length} full={!room} groups={groups} step={left.view === "button" ? left.step : undefined}
        change={(make) => change((draft) => changeShortcut(draft.profile, draft.profile, open.id, make))} onSteps={(make, then) => setSteps(open.id, make, undefined, then)}
        onPicture={() => void run("icon.pick", {}).then((icon) => { if (typeof icon !== "string" || !icon || closed.current) return; chosen.current.add(open.id); change((draft) => changeShortcut(draft.profile, draft.profile, open.id, (one) => ({ ...one, icon }))); })}
        onUsual={() => void pictureFor(stepsOf(open)[0]!).then((picture) => { if (closed.current) return; chosen.current.delete(open.id); change((draft) => changeShortcut(draft.profile, draft.profile, open.id, ({ icon: _old, ...one }) => ({ ...one, sign: signOf(stepsOf(one)[0]!, known), ...(picture ? { icon: picture } : {}) }))); })}
        onSwap={(step) => { shelf({ id: open.id, step }); focusOn(".we-search input"); }} onNext={() => { shelf({ id: open.id }); setArea("pc"); focusOn(".we-search input"); }} onBack={() => { shelf(); focusPart(open.id); }} onRemove={() => remove(open.id)} onMove={(by) => move(open.id, all.indexOf(open) + by)}
        onCopy={() => { const id = newId(); change((draft) => copyShortcut(draft, open.id, id), () => { setGlow(id); setLeft({ view: "button", id }); tell(t("Kopiert")); }); }} />
        : <Shelf places={places} head={head} areas={offered} area={now} place={shelfPlace} onArea={(next) => { setArea(next as DeedArea); setAsking(null); }} query={query} onQuery={setQuery} full={!wanted && !room} lineOf={(thing) => thing.line} onTake={(id) => void take(id)} onLift={liftThing} focusSearch={byKeyboard()}
          boards={boards} placeholder={t("Was soll der Knopf tun?")} before={form || (now === "apps" && <Programs state={state} onAgain={() => read(true)} />)}
          instead={wanted && { title: swaps ? t("Stattdessen") : target ? t("Danach für „{name}“", { name: target.label }) : t("Mehreres nacheinander"), onBack: () => { if (target) backTo(target.id, wanted.step); else shelf(); } }}
          strip={collects && <Chain steps={chainOf ?? []} names={(chainOf ?? []).map((step) => say(step, known).name)} onOpen={(step) => backTo(target!.id, step)} onPause={target && !onlyLast(stepsOf(target).at(-1)!) ? () => more(target, pause()) : undefined} onDone={target ? () => backTo(target.id) : undefined} />}
          nothing={<><p>{t("Versuch ein anderes Wort, oder nimm eins davon:")}</p><div className="we-starts"><button type="button" className="we-quiet" onClick={() => { setQuery(""); setArea("apps"); }}>{t("Alle Apps zeigen")}</button><button type="button" className="we-quiet" onClick={() => void take("pick:url")}>{t("Webseite öffnen")}</button></div></>} />}
      {held?.part && <div className="we-bin" data-over={held.bin || undefined}><Trash2 size={22} aria-hidden="true" />{t("Hier loslassen zum Entfernen")}</div>}
    </>}
    right={(places) => <Bench face={face} parts={shown.map((id) => ({ id, name: nameOf(id) }))} selected={open?.id ?? target?.id ?? null} fresh={glow} guest={moving?.id ?? null} line={line} boxesRef={bench} hiddenTitle={port.hiddenTitle}
      onTap={openButton} onLift={liftPart} onMove={(id, by) => move(id, all.findIndex((one) => one.id === id) + by)} onRemove={remove} onPlain={() => undefined}
      above={programs.length > 0 && <div className="we-pages"><Choices<string> label={t("Welche Knöpfe")} value={page ?? ""} onChange={(next) => { setPage(next || undefined); if (left.view !== "card") shelf(); }} options={[{ id: "", label: t("Sonst immer") }, ...programs.map(({ exe, name }) => ({ id: exe, label: name }))]} /></div>}
      empty={!shown.length && <div className="we-empty"><Plus size={34} aria-hidden="true" /><strong>{places.upright ? t("Tippe unten an, was der erste Knopf tun soll.") : t("Tippe links an, was der erste Knopf tun soll.")}</strong></div>}
      below={!held && steps.notice ? <div className="we-foot we-notice"><span>{steps.notice.text}</span>{steps.notice.undo && <button type="button" className="we-link" onClick={steps.undo}>{t("Rückgängig")}</button>}</div>
        : !places.flat && <p className="we-foot we-lead">{held ? (held.bin ? t("Loslassen entfernt es.") : lands !== null ? t("Loslassen legt es hier ab.") : t("Zieh es auf deine Karte.")) : wanted ? (places.upright ? t("Jedes Antippen unten zählt sofort.") : t("Jedes Antippen links zählt sofort.")) : open ? t("Zieh die Knöpfe, um sie zu sortieren.") : !room ? fullText() : places.upright ? t("Unten antippen fügt hinzu. Einen Knopf antippen ändert ihn.") : t("Links antippen fügt hinzu. Einen Knopf antippen ändert ihn.")}</p>} />}>
    {held && createPortal(<div ref={ghost} className="we-ghost" aria-hidden="true">{held.picture}</div>, layer() ?? document.body)}
  </EditorShell>;
}

/** What a program begins with: keys that every one of them knows. */
const begins = ["CTRL+C", "CTRL+V", "CTRL+Z"];
/** Choosing a program for buttons of its own: only those Windows can recognise while they are in front. */
function ProgramShelf({ known, taken, state, onAgain, onTake, onBack, query, ...shelf }: Pick<Parameters<typeof Shelf>[0], "places" | "head" | "place" | "query" | "onQuery"> & { known: ReturnType<typeof useKnown>["known"]; taken: readonly string[]; state: ReadState; onAgain: () => void; onTake: (program: { exe: string; name: string }) => void; onBack: () => void }) {
  const things = useMemo(() => { const seen = new Set(taken); return known.programs.flatMap(({ id, name, process, open }) => { if (!process || seen.has(process)) return []; seen.add(process); return [{ id, name, words: process, icon: AppWindow, exe: process, open, picture: <ProgramPicture id={id} icon={AppWindow} /> }]; }); }, [known.programs, taken]);
  const found = query ? findThings(things, query) : [], open = things.filter((thing) => thing.open), rest = things.filter((thing) => !thing.open);
  return <Shelf {...shelf} query={query} areas={[]} area="programs" onArea={() => undefined} full={false} lineOf={() => undefined} onLift={() => undefined} placeholder={t("Welches Programm?")} instead={{ title: t("Für welches Programm?"), onBack }} before={<Programs state={state} onAgain={onAgain} />}
    boards={query ? (found.length ? [{ title: t("Gefunden"), things: found }] : []) : [...(open.length ? [{ title: t("Gerade offen"), things: open }] : []), ...(rest.length ? [{ title: t("Alle Apps"), things: rest, first: 40 }] : [])]}
    onTake={(id) => { const one = things.find((thing) => thing.id === id); if (one) onTake({ exe: one.exe, name: one.name }); }} />;
}
const stateOf = ({ config, profile }: Draft) => JSON.stringify([config, profile.shortcuts]);
/** How something from the shelf looks on the card while it is in the hand. */
const guestButton = (deed: Deed, known: Parameters<typeof say>[1]): Shortcut => ({ ...(deed.asks || deed.steps ? { id: guestId, label: deed.name, type: "app" as const, target: "" } : buttonOf(guestId, deed.make(), known)), id: guestId, label: deed.name, sign: signNameOf(deed.icon) });

/** Below the search while steps are chosen: what there is so far, a pause, and the way on. */
function Chain({ steps, names, onOpen, onPause, onDone }: { steps: readonly StepFields[]; names: readonly string[]; onOpen: (step: number) => void; onPause?: () => void; onDone?: () => void }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => { list.current?.lastElementChild?.scrollIntoView?.({ block: "nearest", inline: "end" }); }, [steps.length]);
  return <div className="we-strip">
    {steps.length ? <ol ref={list} aria-label={t("Deine Schritte")}>{steps.map((_, i) => <li key={i}><button type="button" onClick={() => onOpen(i)} aria-label={t("Schritt {n}: {name}", { n: i + 1, name: names[i]! })}><b aria-hidden="true">{i + 1}</b><span>{names[i]}</span></button></li>)}</ol> : <p className="we-hint">{t("Tippe an, was zuerst passieren soll.")}</p>}
    {steps.length > 0 && <div className="we-strip-ways"><button type="button" className="we-quiet" disabled={!onPause} onClick={onPause}><Hourglass size={18} aria-hidden="true" />{t("Pause")}</button><button type="button" className="we-quiet we-yes" onClick={onDone}>{t("Weiter")}</button></div>}
  </div>;
}
function Programs({ state, onAgain }: { state: ReadState; onAgain: () => void }) {
  if (state === "ready") return null;
  return state === "waiting" ? <p className="we-hint we-reading" role="status">{t("Deine Programme kommen gleich …")}</p>
    : <div className="we-group we-reading"><p className="we-hint">{t("Windows nennt deine Programme gerade nicht. Alles andere geht.")}</p><button type="button" className="we-quiet" onClick={onAgain}><RefreshCw size={18} aria-hidden="true" />{t("Erneut versuchen")}</button></div>;
}
