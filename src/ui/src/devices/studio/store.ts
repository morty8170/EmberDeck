// The state of the "Phone & Tablet" window (contract.ts: what its parts share): the device on the stage, its pages, what
// is chosen, and how a change is written.
//
// - A device without pages of its own shows the PC's. Looking, turning and paging change nothing; the first change gives
//   it a copy, as one step of the history: "Rückgängig" leads back to the PC's pages.
// - There is no edit mode. While "Gestalten" shows a device the history records the changes of its pages
//   (DeckActions.setEditing with the owner "device", refused while the panel's own editor records); leaving ends that.
// - Nothing is paired yet: a phone and a tablet to try things out. What is done there stays in this window.
// - The stage always gets exactly these pages (`frame`), also of a device that follows the PC, so no card starts over
//   when the copy is written.
import "../../locales/en-remote-pc";
import "../../locales/en-studio";
import { createContext, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import type { RemoteDeviceInfo } from "../../commands";
import { useDeckActions, useHistory, useProfile } from "../../DeckContext";
import { maxPageWidgets, resolveDeviceLayout, shownDeviceLayout } from "../../deviceLayouts";
import { t } from "../../i18n";
import { deviceTarget, type LayoutTarget, type ProfileUpdate } from "../../layoutTarget";
import { steadyViewport } from "../../preview/deviceScreen";
import { deviceSizes, type DeviceSize, type DeviceSizeId } from "../../preview/deviceSizes";
import { layoutOrientation } from "../../remote/orientation";
import type { DeviceLayout, Page, Profile, Widget, WidgetConfig } from "../../types";
import { widgetCatalog } from "../../profile";
import { isBare } from "../../editor/emptyStart";
import { editWidget } from "../../editor/entrances";
import { withoutEntries } from "../../sharedEntries";
import { makeCustom, standardWidgetIds } from "../customLayout";
import { devicesUsing, useDeviceEdit } from "../deviceLayoutEdit";
import { displayOf } from "../displayOf";
import { widgetName } from "../HiddenWidgets";
import { arrangesItself, roomFor } from "../layout/follow";
import {
  addPage, addWidget, duplicateWidget, holdPageSide, letPageFollow, movePage, moveToPage, pageOf, removePage, removeWidget, renamePage, resizeTo, takenOver, tidyPage, updateConfig, widgetOf,
} from "../layout/model";
import { presetNames, presetOf, type PresetId } from "../layout/sizes";
import { boardOf, usualSide, type Form, type PageSet, type Side } from "../layout/types";
import { useNewDeviceRights } from "../newDeviceRights";
import { useArrangement } from "../useArrangement";
import { useRemoteStatus } from "../useRemoteStatus";
import { restoreWidened } from "../widened";
import type { Studio } from "./contract";
import { createDrag, type DragPorts } from "./drag";
import { useStudioWish } from "./openAt";
import { createPageMemory } from "./pcPages";
import { useOpenGroup } from "./settings/openGroup";

export type Half = "design" | "settings";
export type { Hand } from "./drag";
/** What stands on the stage: a paired device, or a typical one to try things out while none is paired. */
export type Choice = { kind: "device"; id: string } | { kind: "sample"; form: Form };
export interface StudioProps {
  /** A device to choose (after pairing): taken once it is in the device list. */
  prefer?: string | null;
  /** Changes with every opening: the window takes the focus. */
  openCount?: number;
  /** As the window's main view (usage "devices") it carries the way to the settings itself. */
  onSettings?: () => void;
}

const keyOf = (choice: Choice | null) => !choice ? "" : choice.kind === "device" ? `device:${choice.id}` : `sample:${choice.form}`;
/** The most recently seen connected device, then the most recently seen one, else the typical phone. */
export function firstChoice(devices: readonly RemoteDeviceInfo[]): Choice {
  const device = devices.reduce<RemoteDeviceInfo | undefined>((best, next) => {
    if (!best || (next.connected && !best.connected)) return next;
    return next.connected === best.connected && Date.parse(next.lastSeen) > Date.parse(best.lastSeen) ? next : best;
  }, undefined);
  return device ? { kind: "device", id: device.id } : { kind: "sample", form: "phone" };
}
export const sampleName = (form: Form) => form === "phone" ? t("Handy") : t("Tablet");

/** `side`: turned here by hand, as long as the turning set for the device stays the one of that moment (`under`). */
interface View { side?: Side; under?: string; page: number; size: DeviceSizeId | null }
const freshView: View = { page: 0, size: null };
interface Steps { past: readonly PageSet[]; present: PageSet; future: readonly PageSet[] }
/** What "Änderungen verwerfen" brings back: everything arranging changes of a layout. */
const arranged = ["pages", "columns", "widened", "startPage"] as const;
/** What there is to see of it: the raster is only a note on the pages, and which widgets of the PC were seen the shelf writes
 * down by itself. What is written in a card meanwhile is no arranging: "Änderungen verwerfen" leaves it. */
const arrangementOf = (layout: DeviceLayout | null): string =>
  JSON.stringify([layout?.startPage, ...(layout?.mode === "custom" ? [layout.pages, layout.widened] : [])], withoutEntries);
/** The layout arranged as it was `before` (null: the device had none); a widget seen meanwhile stays seen. */
function putBack(layout: DeviceLayout, before: DeviceLayout | null) {
  const seen = layout.seenPanelWidgets ?? before?.seenPanelWidgets;
  layout.mode = before?.mode ?? "auto";
  for (const key of arranged) if (before?.[key] === undefined) delete layout[key]; else Object.assign(layout, { [key]: structuredClone(before[key]) });
  if (layout.mode === "custom" && seen) layout.seenPanelWidgets = seen; else delete layout.seenPanelWidgets;
}

/** New pages of a layout. The start page is kept as a number: it stays the page it was (`shown` before), or is the first one. */
function putPages(layout: DeviceLayout, pages: Page[], shown: readonly Page[]) {
  layout.pages = structuredClone(pages);
  delete layout.columns;
  if (layout.startPage === undefined) return;
  const start = shown[Math.min(layout.startPage, shown.length - 1)]?.id, at = pages.findIndex((page) => page.id === start);
  if (at < 0) delete layout.startPage; else layout.startPage = at;
}

export function useStudioRoom({ prefer = null, openCount = 0, onSettings }: StudioProps) {
  const remote = useRemoteStatus();
  const profile = useProfile();
  const history = useHistory();
  const { update, setEditing, undo: undoStep, redo: redoStep, toast: showToast, dismissToast } = useDeckActions();
  const { status } = remote, devices = status?.devices ?? null;

  /* ---------- the device on the stage ---------- */
  const [chosen, setChosen] = useState<Choice | null>(null);
  const [wanted, setWanted] = useState(prefer);
  useEffect(() => { setWanted(prefer); }, [prefer, openCount]);
  const listed = (id: string | null) => !!id && !!devices?.some((d) => d.id === id);
  // A sample gives way to the first device; a device that was removed to the first of the others.
  const valid = !!chosen && (chosen.kind === "device" ? listed(chosen.id) : !devices?.length);
  const choice: Choice | null = !devices ? null : listed(wanted) ? { kind: "device", id: wanted! } : valid ? chosen : firstChoice(devices);
  const choiceKey = keyOf(choice);
  // Kept once it is known: a device that connects later never moves the stage.
  useEffect(() => {
    if (!choice) return;
    if (keyOf(chosen) !== choiceKey) setChosen(choice);
    if (listed(wanted)) setWanted(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choiceKey, wanted, devices]);
  const device = choice?.kind === "device" ? devices?.find((d) => d.id === choice.id) ?? null : null;
  const sample = choice?.kind === "sample";
  const form: Form = choice?.kind === "sample" ? choice.form : device?.form ?? "phone";
  const grants = useNewDeviceRights(sample, status);
  const edit = useDeviceEdit(device, devices ?? [], remote.take);
  const { layout } = edit;

  const ports = useRef<DragPorts | null>(null);
  const [drag] = useState(() => createDrag(() => ports.current!));
  const [half, setHalfState] = useState<Half>("design");
  /** The open group of the device's settings. */
  const [group, setGroup] = useOpenGroup();
  const [views, setViews] = useState<Record<string, View>>({});
  const view = views[choiceKey] ?? freshView;
  const changeView = (change: Partial<View>) => setViews((all) => ({ ...all, [choiceKey]: { ...(all[choiceKey] ?? freshView), ...change } }));
  // A phone turned in the hand, or a browser bar that comes and goes, does not turn the stage while its pages are arranged; a
  // side it shows for the first time counts at once. Beside its settings the stage follows it.
  const heldKey = half === "design" ? choiceKey : "";
  const [held, setHeld] = useState({ key: heldKey, viewport: device?.viewport });
  const viewport = heldKey && held.key === heldKey ? steadyViewport(held.viewport, device?.viewport) : device?.viewport;
  if (held.key !== heldKey || held.viewport !== viewport) setHeld({ key: heldKey, viewport });
  const display = displayOf(device && viewport ? { ...device, viewport } : device);
  const lock = layoutOrientation(layout), under = `${lock} ${device?.preferredOrientation ?? ""}`;
  const side: Side = (view.under === under && view.side) || (sample ? usualSide(form) : lock === "auto" ? display.orientation : lock);
  const typical: DeviceSizeId = sample ? (form === "phone" ? "iphone" : "ipad") : display.typical;
  // The same object while it says the same: no picture of the device starts over.
  const reportedKey = JSON.stringify(display.reported), reported = useMemo(() => JSON.parse(reportedKey) as DeviceSize | null, [reportedKey]);
  const size: DeviceSize = view.size ? deviceSizes[view.size] : (!sample && reported) || deviceSizes[typical];

  /* ---------- its pages ---------- */
  const [memory] = useState(createPageMemory);
  const shown = useMemo(() => layout ?? shownDeviceLayout({ ...profile, deviceLayouts: [] }, form), [layout, profile, form]);
  const [samples, setSamples] = useState<Partial<Record<Form, Steps>>>({});
  const steps = sample ? samples[form] : undefined;
  const custom = !sample && layout?.mode === "custom";
  const own = custom || !!steps;
  const copyKey = layout?.id ?? choiceKey;
  const pages = useMemo(() => custom ? memory.same(layout!.id, layout!.pages ?? []) : memory.copy(copyKey, resolveDeviceLayout(profile, shown)), [memory, custom, layout, copyKey, profile, shown]);
  const set = useMemo<PageSet>(() => steps?.present ?? { form, pages }, [steps, form, pages]);
  const page = Math.min(view.page, set.pages.length - 1);

  const [selectedId, setSelected] = useState<string | null>(null);
  const [configuringId, setConfiguring] = useState<string | null>(null);
  const [preset, setPreset] = useState<PresetId>("medium");
  // A card that is gone (removed, undone, changed elsewhere) is no longer chosen; everything else stays as it was.
  const there = (id: string | null) => id !== null && !!widgetOf(set, id);
  const selected = half === "design" && there(selectedId) ? selectedId : null;
  const configuring = half === "design" && there(configuringId) ? configuringId : null;

  /** What the page on the stage gets: exactly the pages shown here. While arranging both sides can be looked at, also of a
   * layout that is locked to one. */
  const design = device?.interfaceDesign;
  const frame = useMemo(() => {
    const { orientation, ...rest } = shown, id = shown.id || "studio";
    const showing: DeviceLayout = { ...rest, id, name: shown.name || "-", mode: "custom", pages: set.pages as Page[], ...(half === "settings" && orientation ? { orientation } : {}) };
    return { layoutId: id, profile: { ...profile, settings: design ? { ...profile.settings, interfaceDesign: design } : profile.settings, deviceLayouts: [showing] } satisfies Profile };
  }, [profile, design, shown, set, half]);

  /* ---------- the history ---------- */
  const recording = half === "design" && !!device;
  const deviceId = device?.id ?? null;
  const claimed = useRef(false);
  /** The layout as it was when the history began (null: the device had none). */
  const [start, setStart] = useState<{ layout: DeviceLayout | null } | null>(null);
  // Steps in a layout the device has left end with it: after "Nur für dieses Gerät" they would change the other devices, unseen
  // here, and a first own layout the PC refused is gone. A device's first own one goes on with the step that made it. With
  // another whole profile (one switched to, a backup) everything here starts afresh, what is tried out as well.
  const layoutId = layout?.id ?? null, { taken } = history, [line, setLine] = useState({ choiceKey, layoutId, taken, count: 0 });
  if (line.taken !== taken) setSamples({});
  if (line.choiceKey !== choiceKey || line.layoutId !== layoutId || line.taken !== taken)
    setLine({ choiceKey, layoutId, taken, count: line.count + (line.taken !== taken || (line.choiceKey === choiceKey && line.layoutId) ? 1 : 0) });
  const now = useMemo(() => arrangementOf(layout), [layout]), then = useMemo(() => start && arrangementOf(start.layout), [start]), changed = then !== null && then !== now;
  const latest = useRef({ set, side, page, custom, layout });
  const [, settle] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => { latest.current = { set, side, page, custom, layout }; });
  const claim = () => {
    // Asked every time: the panel's editor takes over when it opens.
    const free = setEditing(true, "device") !== false;
    if (free && !claimed.current) setStart({ layout: latest.current.layout });
    claimed.current = free;
    return free;
  };
  useEffect(() => {
    if (!recording) return;
    // The panel's editor may end a moment after this window opened: asked again until it is free.
    let timer = 0;
    const ask = () => { if (!claim()) timer = window.setTimeout(ask, 250); };
    ask();
    return () => {
      window.clearTimeout(timer);
      if (claimed.current) { claimed.current = false; setEditing(false, "device"); }
      setStart(null);
    };
    // claim only touches the ref and stable functions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, deviceId, line.count, setEditing]);
  // The window says one thing at a time, and nothing about a device that is no longer shown.
  const said = useRef<number | void>(undefined);
  const hush = () => { if (typeof said.current === "number") dismissToast(said.current); said.current = undefined; };
  const toast: typeof showToast = (text, action) => { hush(); said.current = showToast(text, action); };
  const quiet = useEffectEvent(hush);
  useEffect(() => () => quiet(), [choiceKey, half, line.count]);
  // The PC's pages again (taken back, or its own refused by the PC): nothing any more about the device's own.
  const hadOwn = useRef(custom);
  useEffect(() => { if (hadOwn.current && !custom) quiet(); hadOwn.current = custom; });
  /** Counts every change and every step back, so a message's "Rückgängig" never takes back something newer. */
  const touched = useRef(0);
  /** For the settings of a card, which write by themselves (layoutTarget.ts). */
  const record: ProfileUpdate = (change, options) => { touched.current++; update(change, { history: true, ...options }); };

  const canUndo = sample ? !!steps?.past.length : recording && history.past.length > 0;
  const canRedo = sample ? !!steps?.future.length : recording && history.future.length > 0;
  const step = (back: boolean) => {
    if (back ? !canUndo : !canRedo) return;
    touched.current++;
    hush();
    if (!sample) { if (back) undoStep(); else redoStep(); return; }
    setSamples((all) => {
      const s = all[form];
      if (!s) return all;
      const next = back ? s.past.at(-1) : s.future[0];
      if (!next) return all;
      return { ...all, [form]: back ? { past: s.past.slice(0, -1), present: next, future: [s.present, ...s.future] } : { past: [...s.past, s.present], present: next, future: s.future.slice(1) } };
    });
  };
  const undo = () => step(true), redo = () => step(false);
  const latestStep = useRef(undo);
  useLayoutEffect(() => { latestStep.current = undo; });
  /** "Rückgängig" in a message about the change made just now. */
  const undoAction = () => {
    const at = touched.current;
    return { label: t("Rückgängig"), run: () => {
      if (touched.current === at) latestStep.current();
      else toast(t("Seitdem hast du schon etwas anderes geändert. „Rückgängig“ oben rechts geht Schritt für Schritt zurück."));
    } };
  };

  /* ---------- changes ---------- */
  const showPage = (index: number) => {
    const next = Math.max(0, Math.min(latest.current.set.pages.length - 1, index));
    changeView({ page: next });
    if (selectedId && !latest.current.set.pages[next]?.widgets.some((w) => w.id === selectedId)) { setSelected(null); setConfiguring(null); }
  };
  const select = (id: string | null) => {
    setSelected(id);
    // Its settings follow the chosen card.
    setConfiguring((open) => (open === null ? null : id));
  };
  const refused = () => { if (claim()) return false; toast(t("Beende erst das Bearbeiten am PC mit „Fertig“.")); return true; };
  /** Writes new pages of the device shown; false: nothing changed (a message says why). */
  const apply = (next: PageSet | null, { page: to, select: id, message, along }: { page?: number; select?: string | null; message?: string; /** Changes the rest of the profile in the same step. */ along?: (profile: Profile) => void } = {}): boolean => {
    const before = latest.current;
    // Written as they are (settings of a card left as they were): no step, and no copy of the PC's pages for nothing.
    if (!next || next === before.set || JSON.stringify(next.pages) === JSON.stringify(before.set.pages)) return false;
    if (sample) setSamples((all) => ({ ...all, [form]: { past: [...(all[form]?.past ?? []), before.set].slice(-60), present: next, future: [] } }));
    else {
      if (!device) return false;
      if (refused()) return false;
      const written = next.pages as Page[];
      if (before.custom && before.layout) edit.editLayout(before.layout.id, (l, p) => { if (l.mode === "custom") { putPages(l, written, before.set.pages); along?.(p); } }, { history: true });
      else {
        const into = edit.layoutForPages();
        if (!into) return false;
        const seen = standardWidgetIds(profile);
        edit.editLayout(into, (l, p) => { makeCustom(l, written, seen, profile.settings.columns); putPages(l, written, before.set.pages); along?.(p); }, { history: true });
        memory.written(copyKey, into);
        hadOwn.current = true;
      }
    }
    touched.current++;
    // A second change right after this one starts from it; a change the profile refuses is put right with the next render.
    latest.current = { ...before, set: next, custom: before.custom || !sample };
    settle();
    if (to !== undefined) changeView({ page: Math.max(0, Math.min(next.pages.length - 1, to)) });
    if (id !== undefined) select(id);
    // A new card that is still to be filled: its editor opens at once.
    const made = id && !widgetOf(before.set, id) && widgetOf(next, id);
    if (made && isBare(made.kind, made.config)) window.setTimeout(() => editWidget({ id, device: true }));
    const handed = takenOver(before.set, next, before.side) >= 0;
    if (!sample && !before.custom && status?.usage !== "devices")
      toast(form === "phone" ? t("Dieses Handy hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist.") : t("Dieses Tablet hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist."), undoAction());
    else if (handed) toast(before.side === "landscape" ? t("Das Querformat ordnest du ab jetzt selbst an.") : t("Das Hochformat ordnest du ab jetzt selbst an."), undoAction());
    else if (message) toast(message, undoAction());
    return true;
  };

  const raster = { portrait: side === "portrait", columns: boardOf(set.pages[page], "landscape").cols === 24 ? 24 as const : 12 as const };
  const target: LayoutTarget = custom && layout
    ? deviceTarget(profile, record, layout.id, raster, profile.settings.gap, () => toast(t("Das Gerät zeigt wieder die Seiten vom PC. Die Änderung wurde nicht übernommen.")))
    : { pages: set.pages as Page[], write: (change) => { const { set: from } = latest.current; apply({ ...from, pages: change(structuredClone(from.pages as Page[]), profile) }); }, raster, gap: profile.settings.gap, label: device?.name ?? sampleName(form), form };

  const arrangement = useArrangement({ form, layout: sample ? null : layout, pcShows: status?.usage !== "devices",
    edit: { ...edit, editLayout: (id, change, options) => {
      // "Rückgängig" in its message may come when another device is shown: no step of that one.
      const here = id === latest.current.layout?.id;
      if (here) touched.current++;
      edit.editLayout(id, change, { history: here, ...options });
    } } });

  const nameOf = (id: string) => { const widget = widgetOf(latest.current.set, id); return widget ? widgetName(widget) : ""; };
  const pageName = (index: number) => latest.current.set.pages[index]?.name || t("Seite {v}", { v: index + 1 });
  const studio: Studio = {
    device: { info: device, name: device?.name ?? sampleName(form), form, width: size.width, height: size.height, size, ...(sample ? { grants } : {}) },
    set, own, page, side, selected, configuring, preset, target,
    savedId: (id) => custom || sample ? id : memory.origin(copyKey, id),
    setPreset, showPage, select,
    turn: (next) => changeView({ side: next, under }),
    configure: (id) => { if (id) setSelected(id); setConfiguring(id); },
    hasRoom: (kind, index = page) => { const on = set.pages[index]; return !!on && on.widgets.length < maxPageWidgets && roomFor(on, kind, form); },
    add: (widget) => {
      const { set: from, page: at, side: on } = latest.current, added = addWidget(from, at, widget, on);
      if (!added) { toast(t("Alle Seiten sind voll. Entferne zuerst etwas.")); return; }
      const name = widgetName(widgetOf(added.set, added.id)!);
      apply(added.set, { page: added.page, select: added.id, message: added.note === "new-page" ? t("Hier war kein Platz. „{name}“ liegt auf einer neuen Seite.", { name })
        : added.note === "other-page" ? t("Hier war kein Platz. „{name}“ liegt auf „{page}“.", { name, page: pageName(added.page) }) : undefined });
    },
    lift: (event, widget, picture) => drag.fromShelf(event, widget, widgetName({ kind: widget.kind, config: widget.config ?? {} } as Widget) || t(widgetCatalog[widget.kind].name), picture),
    resize: (id, to) => {
      const { set: from, side: on } = latest.current, widget = widgetOf(from, id), at = pageOf(from, id);
      if (!widget) return;
      const next = resizeTo(from, id, on, presetOf(widget.kind, form, to, !!from.pages[at].fine)[on]);
      if (!next) toast(t("„{size}“ hat auf dieser Seite keinen Platz.", { size: t(presetNames[to]) }));
      else apply(next);
    },
    duplicate: (id) => {
      const { set: from, side: on } = latest.current, made = duplicateWidget(from, id, on);
      if (!made) { toast(t("Alle Seiten sind voll. Entferne zuerst etwas.")); return; }
      apply(made.set, { page: made.page, select: made.id });
    },
    moveToPage: (id, index) => {
      const { set: from, side: on } = latest.current, name = nameOf(id), next = moveToPage(from, id, index, on);
      if (!next) { toast(t("Auf „{page}“ ist kein Platz für „{name}“.", { page: pageName(index), name })); return; }
      apply(next, { page: index, select: id });
    },
    remove: (id) => {
      const { set: from, side: on } = latest.current, name = nameOf(id);
      if (!name) return;
      apply(removeWidget(from, id, on), { select: null, message: t("„{name}“ entfernt.", { name }) });
    },
    changeConfig: (id, change) => {
      const { set: from } = latest.current, widget = widgetOf(from, id);
      if (!widget) return;
      const config = structuredClone(widget.config) as WidgetConfig;
      change(config);
      apply(updateConfig(from, id, config));
    },
    changeShortcuts: (id, change) => {
      const { set: from, custom: own, layout: on } = latest.current, widget = widgetOf(from, id);
      // A typical phone nobody has paired is not part of the profile, the shortcuts are (Studio.tsx says so).
      if (!widget || sample || refused()) return;
      if (own && on) { record((p) => { for (const page of p.deviceLayouts?.find((l) => l.id === on.id)?.pages ?? []) for (const w of page.widgets) if (w.id === id) change({ profile: p, config: w.config }); }); return; }
      // It still shows the PC's pages. Another choice of buttons makes them its own; a button itself is the same one everywhere.
      const before = widget.config as WidgetConfig, config = structuredClone(before), along = (p: Profile) => change({ profile: p, config: structuredClone(before) });
      change({ profile: structuredClone(profile), config });
      if (JSON.stringify(config) === JSON.stringify(before)) record(along); else apply(updateConfig(from, id, config), { along });
    },
  };

  /* ---------- pages ---------- */
  const pageActions = {
    addPage: () => {
      const added = addPage(latest.current.set);
      if (added) apply(added.set, { page: added.page, select: null });
    },
    renamePage: (index: number, name: string) => { apply(renamePage(latest.current.set, index, name)); },
    /** The page shown stays the one shown. */
    movePage: (from: number, to: number) => {
      const { set: before, page: at } = latest.current, next = movePage(before, from, to), id = before.pages[at]?.id;
      if (next !== before) apply(next, { page: Math.max(0, next.pages.findIndex((p) => p.id === id)) });
    },
    /** The last page stays and only loses its widgets. */
    removePage: (index: number) => {
      const { set: before, page: at } = latest.current, name = pageName(index), last = before.pages.length === 1;
      apply(removePage(before, index), { page: index < at ? at - 1 : at, select: index === at ? null : selectedId,
        message: last ? t("„{name}“ ist jetzt leer.", { name }) : t("Seite „{name}“ gelöscht.", { name }) });
    },
    /** "Lücken schließen", on the side shown. */
    tidyPage: (index: number) => {
      const next = tidyPage(latest.current.set, index, latest.current.side);
      if (!next) toast(t("Auf dieser Seite liegt zu viel, um sie neu zu ordnen."));
      else apply(next, { message: t("„{name}“ ist aufgeräumt.", { name: pageName(index) }) });
    },
    /** Who arranges a side of the page shown. */
    sideBy: (of: Side): "you" | "itself" => arrangesItself(set.pages[page], of) ? "itself" : "you",
    /** "Ordnet sich von selbst" for a side of the page shown: on, it follows the other one; off, its cards stay where they are. */
    setFollows: (of: Side, on: boolean) => {
      const { set: from, page: at } = latest.current, next = on ? letPageFollow(from, at, of) : holdPageSide(from, at, of);
      if (!next) toast(t("Auf dieser Seite liegt zu viel, um sich von selbst zu ordnen."));
      else apply(next);
    },
  };
  // What a gesture holds, and the page of the list at the right that lies under it (drag.ts). The list marks its pages with
  // data-drop-page={index}, "Neue Seite" with the number of pages; resting there turns to the page.
  const hand = useSyncExternalStore(drag.subscribe, drag.hand), dropPage = useSyncExternalStore(drag.subscribe, drag.dropPage), dropRoom = useSyncExternalStore(drag.subscribe, drag.dropRoom);
  useLayoutEffect(() => {
    ports.current = {
      ...latest.current, showPage, select, write: apply, remove: studio.remove,
      refuse: (name, index) => toast(index < set.pages.length ? t("Auf „{page}“ ist kein Platz für „{name}“.", { page: pageName(index), name }) : t("Mehr Seiten sind nicht möglich.")),
      sent: (name, index) => t("„{name}“ liegt jetzt auf „{page}“.", { name, page: pageName(index) }),
      sizeOf: (widget) => widget.size?.[side] ?? presetOf(widget.kind, form, widget.preset ?? "medium", !!set.pages[page].fine)[side],
    };
  });

  const setHalf = (next: Half) => { setHalfState(next); setSelected(null); setConfiguring(null); };
  // "Layout anpassen", a step of the tour or a link elsewhere ("Handy & Tablet → Gerät → Einstellungen → Rechte"): this place.
  useStudioWish((place) => {
    // About a device that is gone meanwhile: nothing changes.
    if (place.deviceId && devices && !listed(place.deviceId)) return;
    setHalf(place.half);
    if (place.group) setGroup(place.group);
    if (place.deviceId) { setChosen({ kind: "device", id: place.deviceId }); setWanted(null); }
  });

  return {
    /** Of a typical screen, whose steps are not in the profile's history; undefined: they are. */
    steps: sample ? steps ?? noSteps : undefined,
    studio, remote, status, devices, device, choice, half, setHalf, group, setGroup, edit, layout, shown, apply, undo, redo, canUndo, canRedo, frame, size, display, undoAction,
    ...pageActions, drag, hand, dropPage, /** That page has room for what is in the hand. */ dropRoom, onSettings,
    sizeChoice: view.size, setSize: (next: DeviceSizeId | null) => changeView({ size: next }),
    scopes: device?.scopes ?? grants.scopes, rights: display.rights ?? grants.rights,
    choose: (next: Choice) => { setChosen(next); setWanted(null); setSelected(null); setConfiguring(null); },
    /** The PC has a dashboard of its own ("Wie am PC" means something). */
    withPc: status?.usage !== "devices",
    paused: !!status && (status.usage === "panel" || !status.enabled),
    sharedBy: layout && device ? devicesUsing(devices ?? [], layout.id) : 0,
    /** "Wieder wie am PC": the PC's pages again, the own ones go into a profile backup first; one step of the history. */
    backToPc: arrangement.custom ? () => void arrangement.backToAuto() : null,
    /** What an update arranged anew (widened.ts) goes back to how it was, or stays as it is: then it is no news any more. */
    answerWidened: (back: boolean) => {
      if (!layout || refused()) return;
      touched.current++;
      hush();
      edit.editLayout(layout.id, back ? restoreWidened : (l) => { delete l.widened; }, { history: true });
      if (back) toast(t("Die Queransicht ist wieder wie vor dem Update."), undoAction());
    },
    canDiscard: sample ? !!steps : recording && changed,
    discard: () => {
      if (sample) { touched.current++; setSamples(({ [form]: _gone, ...rest }) => rest); return; }
      if (!layout || !start || !changed || !claim()) return;
      touched.current++;
      edit.editLayout(layout.id, (l) => putBack(l, start.layout), { history: true });
      toast(t("Alles ist wieder wie beim Öffnen."), undoAction());
    },
  };
}
const noSteps = { past: [], present: null, future: [] };
export type StudioRoom = ReturnType<typeof useStudioRoom>;

export const StudioRoomContext = createContext<StudioRoom | null>(null);
/** For the studio's own parts (top bar, stage, pages, footer); the left column reads useStudio (contract.ts). */
export function useStudioRoomContext(): StudioRoom {
  const room = useContext(StudioRoomContext);
  if (!room) throw new Error("This part belongs into the phone and tablet studio.");
  return room;
}
