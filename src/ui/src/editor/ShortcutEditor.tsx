// The editor of a shortcuts card: the shelf with everything a button can do at the left, the real card at the right. A tap on the shelf
// makes a button that works at once; a tap on a button opens it (shortcuts/ButtonDetail.tsx). For several steps the shelf stays while
// they are chosen one after the other. Every change is saved and is one step of the history. The same for a card of the PC
// (PanelEditor.tsx) and one of a phone or tablet (StudioEditor.tsx).
import "../locales/en-editors";
import "../locales/en-shortcut-editor";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AppWindow, LayoutGrid, Trash2 } from "lucide-react";
import type { StepFields } from "../actions/stepCheck";
import { HistoryContext, useDeckActions, useHistory, useProfile, useSnapshotStore } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { t } from "../i18n";
import { newId } from "../ids";
import { openSettingsTab } from "../IntegrationGuide";
import { cardShortcuts, maxOnCard, maxShortcuts } from "../shortcutCards";
import type { Shortcut, Widget } from "../types";
import { SketchContext } from "../widgetContext";
import { Begin } from "./Begin";
import { Bench, type CardFace } from "./Bench";
import { createCarry, type Carried } from "./carry";
import { Choices, writeTyped } from "./controls";
import { EditorShell } from "./EditorShell";
import { keepStill } from "./hand";
import type { Kept } from "./ownSteps";
import { inOneRow, lineAt, type Box } from "./places";
import { Shelf, type ShelfBoard, type ShelfThing } from "./Shelf";
import { ButtonDetail } from "./shortcuts/ButtonDetail";
import { CardDetail } from "./shortcuts/CardDetail";
import { appsBoard, deedBoards, deedsOf, findDeeds, othersBoard, type Deed, type DeedArea } from "./shortcuts/deeds";
import { ProgramPicture } from "./shortcuts/ProgramPicture";
import { addProgram, addShortcut, changeShortcut, copyShortcut, forProgram, hasRoom, moveShortcut, placesOf, removeProgram, removeShortcut, showShortcut, type Draft } from "./shortcuts/shortcutDoc";
import { AskFor, asksHere, asksWindows, Chain, chosenPath, deedAreas, Programs } from "./shortcuts/shelfParts";
import { showing } from "./shortcuts/shows";
import { buttonOf, dressed, inRow, main, onlyLast, pause, say, signOf, stepsOf, withStep, withSteps } from "./shortcuts/steps";
import { useKnown, type ReadState } from "./shortcuts/useKnown";
import { usePaint } from "./shortcuts/usePaint";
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
  /** No card at all: the shortcuts that stand on none (LooseShortcuts.tsx). They have no order and no settings. */
  loose?: boolean;
}

/** The shelf is open for something: `step`, another one in its place; without it, one more. `id` null: a button that comes with its
 * first step. */
interface Wanted { id: string | null; step?: number }
type Left = { view: "shelf"; wanted?: Wanted } | { view: "button"; id: string; step?: number } | { view: "card" } | { view: "programs" };
type Thing = Deed & ShelfThing;
const guestId = "guest";
/** `start`: the button it opens with. */
export function ShortcutEditor({ port, from, start, onClose }: { port: ShortcutPort; from?: Element | null; start?: string; onClose: () => void }) {
  const { widget } = port, { run, toast } = useDeckActions(), profile = useProfile(), history = useHistory(), { known, can, state, read } = useKnown(), steps = useSteps(port), { say: tell, setNotice } = steps;
  // The page of one program in place of the usual buttons, once that is switched on (never on a phone or tablet).
  const programs = !port.late && !widget.config.programsOff ? widget.config.programs ?? [] : [], front = useSnapshotStore(), [pageOf, setPage] = useState(() => programs.find(({ exe, shortcuts }) => exe === front.get().activity?.front && shortcuts.length)?.exe), program = programs.find(({ exe }) => exe === pageOf);
  const shownConfig = program ? { shortcutIds: program.shortcuts } : widget.config, all = cardShortcuts(profile.shortcuts, shownConfig), latest = useRef({ profile, all, known });
  useLayoutEffect(() => { latest.current = { profile, all, known }; });
  /** The card itself, whichever page is open. A card that showed everything can hold more than one with a choice of its own: the rest is not
   * gone, and that is said. */
  const whole = (make: (draft: Draft) => void, then?: () => void) => {
    const counts = [0, 0], count = ({ profile: p, config }: Draft) => cardShortcuts(p.shortcuts, config).length;
    steps.change(() => port.write((draft) => { counts[0] = count(draft); make(draft); counts[1] = count(draft); }), () => {
      then?.();
      if (counts[0]! > maxOnCard && counts[1] === maxOnCard) setNotice({ text: t("Eine Karte zeigt höchstens {n} Knöpfe. Die übrigen stehen in den Einstellungen unter „Shortcuts“.", { n: maxOnCard }), undo: true });
    });
  };
  const page = program?.exe, change = (make: (draft: Draft) => void, then?: () => void) => {
    whole((draft) => make(forProgram(draft, page)), then);
  };
  const [wasEmpty] = useState(!all.length), closed = useRef(false), shelfPlace = useRef({ key: "", top: 0 });
  useEffect(() => { closed.current = false; return () => { closed.current = true; }; }, []);

  /* ---------- the left side ---------- */
  const [left, setLeft] = useState<Left>(start ? { view: "button", id: start } : { view: "shelf" }), [area, setArea] = useState<DeedArea>("apps"), [query, setQuery] = useState(""), [asking, setAsking] = useState<{ deed: Deed; index?: number } | null>(null), [glow, setGlow] = useState<string | null>(null);
  useEffect(() => { if (!glow) return; const timer = window.setTimeout(() => setGlow(null), 1600); return () => window.clearTimeout(timer); }, [glow]);
  const open = left.view === "button" ? all.find((one) => one.id === left.id) : undefined, wanted = left.view === "shelf" ? left.wanted : undefined, target = wanted?.id ? all.find((one) => one.id === wanted.id) : undefined;
  /** Another step in the place of one, or one more for a button; what it was for may be gone since (taken back). */
  const swaps = !!target && wanted!.step !== undefined && wanted!.step < stepsOf(target).length, collects = !!wanted && !swaps && (wanted.id === null || !!target);
  const shelf = (next?: Wanted) => { setLeft({ view: "shelf", wanted: next }); setAsking(null); setQuery(""); };
  /** The buttons of the other cards, for whoever looks at an empty one: from then on they stand first. */
  const [othersFirst, setOthersFirst] = useState(false), showOthers = () => { setOthersFirst(true); setArea("apps"); shelf(); shelfPlace.current = { key: "", top: 0 }; focusOn("[data-tile]"); };
  // The programs that are open now: read whenever they come into view.
  const seesApps = left.view === "shelf" && area === "apps";
  useEffect(() => { if (seesApps) read(); }, [seesApps, read]);

  const elsewhere = JSON.stringify(profile.shortcuts.filter((one) => !one.own && !all.includes(one)).map(({ id, label }) => ({ id, label })));
  const things = useMemo<Thing[]>(() => deedsOf(known, can, JSON.parse(elsewhere)).map((deed) => ({ ...deed, ...(deed.program || deed.game ? { picture: <ProgramPicture id={deed.program ?? `game:${deed.game}`} icon={deed.icon} /> } : {}) })), [known, can, elsewhere]);
  const shapes = useRef(new Map<string, Thing>());
  useLayoutEffect(() => { shapes.current = new Map(things.map((thing) => [thing.id, thing])); });
  const room = hasRoom({ profile, config: shownConfig }), fullText = () => (profile.shortcuts.length >= maxShortcuts ? t("Mehr als {n} Knöpfe insgesamt gehen nicht. Lösche erst einen.", { n: maxShortcuts }) : t("Mehr als {n} Knöpfe passen nicht auf eine Karte. Entferne erst einen.", { n: maxOnCard }));

  const paint = usePaint(known);
  const setSteps = (id: string, make: (steps: StepFields[]) => StepFields[], then?: () => void) => {
    let now: StepFields | undefined;
    change((draft) => changeShortcut(draft.profile, draft.profile, id, (one) => { const was = stepsOf(one), next = make(was); now = main(next); return dressed(withSteps(one, next), was, latest.current.known); }), () => { if (now) paint(id, now); then?.(); });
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
    if (asksHere(deed.asks) && input === undefined) { setQuery(""); setAsking({ deed, index }); return; }
    if (deed.steps) { put({ ...withSteps({ id: newId(), label: deed.name, type: "app", target: "" }, deed.steps()), sign: signNameOf(deed.icon) }, index); return; }
    let answer = input;
    if (asksWindows(deed.asks)) { const path = await chosenPath(run, deed.asks!); if (path === null || closed.current) return; answer = path; }
    // From here on nothing waits: the next tap finds what this one did.
    const alone = deed.make(answer), own = target, at = wanted?.step, step = collects || (own && stepsOf(own).length > 1) ? inRow(alone) : alone;
    if (own && swaps) { setSteps(own.id, (list) => list.map((one, i) => (i === at ? step : one)), () => { tell(deed.name); backTo(own.id, at!); }); return; }
    if (own) { more(own.id, step); return; }
    const button = buttonOf(newId(), step, latest.current.known);
    put(button, index, () => { paint(button.id, step); if (collects) setLeft({ view: "shelf", wanted: { id: button.id } }); });
  };
  /** One more step for a button. */
  const more = (id: string, step: StepFields) => {
    const own = latest.current.all.find((one) => one.id === id), next = own ? withStep(stepsOf(own), step, known) : [step];
    if (typeof next === "string") { setNotice({ text: next }); return; }
    // The other steps as they are by then; this one takes its place among them.
    setSteps(id, (list) => { const now = withStep(list, step, known); return typeof now === "string" ? list : now; }, () => { setGlow(id); tell(t("Schritt {n}: {name}", { n: next.indexOf(step) + 1, name: say(step, known).name })); });
  };
  /** From the shelf back to the button something was chosen for, where that stands. */
  const backTo = (id: string, step?: number) => { setAsking(null); setQuery(""); setLeft({ view: "button", id, step }); focusOn(step === undefined ? ".we-next" : `[data-swap="step-${step}"]`); };
  // What was said is about the button from before.
  const openButton = (id: string) => { setAsking(null); setNotice(null); setLeft({ view: "button", id }); focusOn(".we-left .we-name input"); };

  /** A button that was removed can come back once the editor is gone, unless something changed since. */
  const removed = useRef<{ before: Pick<Draft, "config"> & { shortcuts: Shortcut[] }; after?: string } | null>(null);
  const remove = (id: string) => {
    const at = all.findIndex((one) => one.id === id), own = all[at];
    if (!own) return;
    if (port.loose && placesOf(profile, id).actions) { setNotice({ text: t("„{name}“ startet noch aus einem eigenen Widget oder beim langen Drücken.", { name: own.label }) }); return; }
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
  const card = port.face(moving ? { ...widget, config: { ...widget.config, shortcutIds: shown, shortcutShows: undefined } } : program ? { ...widget, config: { ...widget.config, ...shownConfig, shortcutShows: undefined } } : widget), face: CardFace = { ...card, draw: (scale) => <HistoryContext.Provider value={seen}>{program ? <SketchContext.Provider value={program.name}>{card.draw(scale)}</SketchContext.Provider> : card.draw(scale)}</HistoryContext.Provider> };
  const nameOf = (id: string) => (id === guestId ? guest?.label : all.find((one) => one.id === id)?.label) ?? "";

  /* ---------- out of the dashboard and back ---------- */
  const { leaving, leave } = useWay({ id: widget.id, from, slot: port.slot, onClose });
  const done = () => {
    if (leaving.current) return;
    leaving.current = true;
    carry.cancel();
    (document.activeElement as HTMLElement | null)?.blur?.();
    writeTyped();
    // One that was empty before and is so again needs no word: its large button says how it goes on.
    const last = steps.notice?.undo && (all.length || !wasEmpty) ? removed.current : null;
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
  const offered = deedAreas().filter(({ id }) => fits.some((thing) => thing.area === id)), now = offered.some(({ id }) => id === area) ? area : offered[0]?.id ?? "open";
  const found = query ? findDeeds(fits, query) : [];
  const boards: ShelfBoard<Thing>[] = asking ? [] : query ? (found.length ? [{ title: t("Gefunden"), things: found as Thing[], first: 24 }] : []) : deedBoards(fits, now).map((board) => ({ ...board, things: board.things as Thing[], ...(board.id === appsBoard ? { first: 40 } : board.things.length > 24 ? { first: 18 } : {}) }));
  if (othersFirst) boards.sort((a, b) => Number(b.id === othersBoard) - Number(a.id === othersBoard));
  if (!query && !asking && now === "pc" && (!can.home || !can.discord) && boards.length) boards[boards.length - 1] = { ...boards.at(-1)!, note: <p className="we-hint">{!can.home && !can.discord ? t("Mit Home Assistant oder Discord kommen hier mehr Knöpfe dazu. Beides ist freiwillig.") : can.home ? t("Mit Discord kommen hier mehr Knöpfe dazu. Das ist freiwillig.") : t("Mit Home Assistant kommen hier mehr Knöpfe dazu. Das ist freiwillig.")}{" "}
    <button type="button" className="we-link" onClick={() => openSettingsTab("integrations")}>{t("Einrichten")}</button></p> };
  const answer = (input: string) => { const { deed, index } = asking!; setAsking(null); void take(deed.id, index, input); }, noAnswer = () => setAsking(null);
  const others = open ? (({ cards, programs, actions }) => cards + programs + actions - 1)(placesOf(profile, open.id, allPages(profile))) : 0, chainOf = collects ? target && stepsOf(target) : undefined, programPlace = useRef({ key: "", top: 0 });
  const groups = useMemo(() => [...new Set(profile.shortcuts.flatMap(({ group }) => group || []))].sort(), [profile.shortcuts]);

  return <EditorShell kind="shortcuts" icon={LayoutGrid} title={t("Shortcuts")} card={face} changed={steps.changed} saves={steps.changed} canUndo={steps.canUndo} canRedo={steps.canRedo} onUndo={steps.undo} onRedo={steps.redo} onDone={done} onEscape={onEscape} said={steps.said}
    settings={port.loose ? undefined : { label: t("Ganze Karte einstellen"), open: left.view === "card" || left.view === "programs", onToggle: () => { if (left.view === "card" || left.view === "programs") shelf(); else setLeft({ view: "card" }); } }}
    left={(places, head) => <>
      {left.view === "card" ? <CardDetail config={widget.config} groups={groups} count={cardShortcuts(profile.shortcuts, widget.config).length} programs={known.programs} onBack={() => shelf()} onAdd={() => { read(); setQuery(""); setLeft({ view: "programs" }); }} onOpen={(exe) => { setPage(exe); shelf(); }}
        onShows={(shows) => whole(({ profile: p, config }) => { const next = showing(config, p.shortcuts, shows); for (const key of ["shortcutIds", "shortcutGroup", "shortcutShows"] as const) { delete config[key]; if (next[key] !== undefined) Object.assign(config, { [key]: next[key] }); } })}
        onPrograms={port.late ? undefined : (on) => whole(({ config }) => { if (on) { config.programs ??= []; delete config.programsOff; } else if (config.programs?.length) config.programsOff = true; else delete config.programs; })}
        onRemove={(exe) => { const name = programs.find((one) => one.exe === exe)?.name ?? ""; whole((draft) => removeProgram(draft, exe), () => { const text = t("„{name}“ entfernt.", { name }); setNotice({ text, undo: true }); tell(text); }); }} />
      : left.view === "programs" ? <ProgramShelf places={places} head={head} known={known} taken={programs.map(({ exe }) => exe)} place={programPlace} query={query} onQuery={setQuery} state={state} onAgain={() => read(true)} onBack={() => setLeft({ view: "card" })}
        onTake={(one) => { const begin = begins.map((keys) => ({ ...buttonOf(newId(), { type: "hotkey", target: keys }, known), own: true as const })); whole((draft) => addProgram(draft, one, begin), () => { setPage(one.exe); shelf(); tell(t("„{name}“ hinzugefügt", { name: one.name })); }); }} />
      : open ? <ButtonDetail key={`${open.id} ${left.view === "button" ? left.step ?? "" : ""}`} shortcut={open} known={known} others={others} at={port.loose ? 0 : all.indexOf(open)} count={port.loose ? 1 : all.length} full={!room} groups={groups} step={left.view === "button" ? left.step : undefined}
        change={(make) => change((draft) => changeShortcut(draft.profile, draft.profile, open.id, make))} onSteps={(make, then) => setSteps(open.id, make, then)}
        onPicture={() => void run("icon.pick", {}).then((icon) => { if (typeof icon !== "string" || !icon || closed.current) return; /* Without the name of a symbol beside it: the person's own (steps.ts, ownPicture). */ change((draft) => changeShortcut(draft.profile, draft.profile, open.id, ({ sign: _sign, ...one }) => ({ ...one, icon }))); })}
        onUsual={() => { const step = main(stepsOf(open)); change((draft) => changeShortcut(draft.profile, draft.profile, open.id, ({ icon: _old, ...one }) => ({ ...one, sign: signOf(step, known) })), () => paint(open.id, step, true)); }}
        onSwap={(step) => { shelf({ id: open.id, step }); focusOn(".we-search input"); }} onNext={() => { shelf({ id: open.id }); setArea("pc"); focusOn(".we-search input"); }} onBack={() => { shelf(); focusPart(open.id); }} onRemove={() => remove(open.id)} onMove={(by) => move(open.id, all.indexOf(open) + by)}
        onCopy={() => { const id = newId(); change((draft) => copyShortcut(draft, open.id, id), () => { setGlow(id); setLeft({ view: "button", id }); tell(t("Kopiert")); focusOn(".we-left .we-name input"); }); }} />
        : <Shelf places={places} head={head} areas={offered} area={now} place={shelfPlace} onArea={(next) => { setArea(next as DeedArea); setAsking(null); }} query={query} onQuery={setQuery} full={!wanted && !room} lineOf={(thing) => thing.line} onTake={(id) => void take(id)} onLift={liftThing} focusSearch={byKeyboard()}
          boards={boards} placeholder={t("Was soll der Knopf tun?")} before={asking ? <AskFor ask={asking.deed.asks} onAnswer={answer} onBack={noAnswer} /> : (now === "apps" && <Programs state={state} onAgain={() => read(true)} />)}
          instead={wanted && { title: swaps ? t("Was soll er stattdessen tun?") : target ? t("Was kommt nach „{name}“?", { name: target.label }) : t("Mehreres nacheinander"), onBack: () => { if (target) backTo(target.id, wanted.step); else shelf(); } }}
          strip={collects && <Chain steps={chainOf ?? []} names={(chainOf ?? []).map((step) => say(step, known).name)} onOpen={(step) => backTo(target!.id, step)} onPause={target && !onlyLast(stepsOf(target).at(-1)!) ? () => more(target.id, pause()) : undefined} onDone={target ? () => backTo(target.id) : undefined} />}
          nothing={<><p>{t("Versuch ein anderes Wort, oder nimm eins davon:")}</p><div className="we-starts"><button type="button" className="we-quiet" onClick={() => { setQuery(""); setArea("apps"); }}>{t("Alle Apps zeigen")}</button><button type="button" className="we-quiet" onClick={() => void take("pick:url")}>{t("Webseite öffnen")}</button></div></>} />}
      {held?.part && <div className="we-bin" data-over={held.bin || undefined}><Trash2 size={22} aria-hidden="true" />{t("Hier loslassen zum Entfernen")}</div>}
    </>}
    right={(places) => <Bench face={face} parts={shown.map((id) => ({ id, name: nameOf(id) }))} selected={open?.id ?? target?.id ?? null} fresh={glow} guest={moving?.id ?? null} line={line} boxesRef={bench} hiddenTitle={port.hiddenTitle}
      onTap={openButton} onLift={liftPart} onMove={(id, by) => move(id, all.findIndex((one) => one.id === id) + by)} onRemove={remove} onPlain={() => undefined}
      above={programs.length > 0 && <div className="we-pages"><Choices<string> label={t("Welche Knöpfe")} value={page ?? ""} onChange={(next) => { setPage(next || undefined); if (left.view !== "card") shelf(); }} options={[{ id: "", label: t("Alle anderen Programme") }, ...programs.map(({ exe, name }) => ({ id: exe, label: name }))]} /></div>}
      empty={!shown.length && <Begin icon={AppWindow} ask={t("Was soll dein erster Knopf tun?")} say={places.upright ? t("Tippe unten an, was der erste Knopf tun soll.") : t("Tippe links an, was der erste Knopf tun soll.")} upright={places.upright} there={t("Der Knopf ist da")} change={t("Antippen ändert ihn")} />}
      below={!held && steps.notice ? <div className="we-foot we-notice"><span>{steps.notice.text}</span>{steps.notice.undo && <button type="button" className="we-link" onClick={steps.undo}>{t("Rückgängig")}</button>}</div>
        : !places.flat && (!shown.length && !held && left.view === "shelf" && !wanted && !port.loose ? <p className="we-foot we-lead">{!othersFirst && elsewhere !== "[]" && <>{t("Du hast schon Knöpfe.")}<button type="button" className="we-link" onClick={showOthers}>{t("Ansehen")}</button></>}</p> : <p className="we-foot we-lead">{held ? (held.bin ? t("Loslassen entfernt es.") : lands !== null ? t("Loslassen legt es hier ab.") : t("Zieh es auf deine Karte.")) : port.loose ? t("Diese Knöpfe zeigt gerade keine Karte.") : asking ? t("Danach steht der Knopf auf deiner Karte.") : left.view === "programs" ? t("Ist es vorn, zeigt die Karte seine Knöpfe.") : wanted ? (places.upright ? t("Jedes Antippen unten zählt sofort.") : t("Jedes Antippen links zählt sofort.")) : open || left.view === "card" ? t("Zieh die Knöpfe, um sie zu sortieren.") : !room ? fullText() : places.upright ? t("Unten antippen fügt hinzu. Einen Knopf antippen ändert ihn.") : t("Links antippen fügt hinzu. Einen Knopf antippen ändert ihn.")}</p>)} />}>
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

