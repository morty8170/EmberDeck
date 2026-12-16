// Editing an own device layout right in the device centre's live preview (decision A5, task 19b). One session per
// device ("In der Vorschau bearbeiten" or "Anpassen" … "Fertig"), like the panel's layout editor: the history records
// only while it runs (DeckActions.setEditing, so Undo/Redo and Ctrl+Z work as there), "Verwerfen" brings back the pages
// of its start as one more step, and choosing another device ends it and starts the next one on its first page.
//
// Moving and resizing happen in the phone page inside the frame (GridStack at scale 1 there); the page sends the whole
// layout and this checks it strictly (customLayout.ts) before it writes – a message for another layout, with other
// widgets or places outside the raster changes nothing. Adding (the widget library), a widget's settings, pages and the
// history run here, on the panel, through a device target (layoutTarget.ts): only that layout's own pages change, never
// the panel's. A write that comes after the layout went back to automatic is dropped with a note.
import "../locales/en-remote-pc";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useDeckActions, useProfile } from "../DeckContext";
import { maxDeviceLayoutPages, shrunkBelowPhoneMin } from "../deviceLayouts";
import { t } from "../i18n";
import { discardSession, sessionChanged, type Raster } from "../layoutEdit";
import { deviceTarget, type LayoutTarget } from "../layoutTarget";
import { uid, widgetCatalog } from "../profile";
import type { PreviewEditEvent } from "../remote/previewEdit";
import type { DeviceLayout, Page } from "../types";
import { checkFrameLayout } from "./customLayout";

interface Session { layoutId: string; start: Page[] }
interface State {
  /** The device (or preview size) the session belongs to. */
  key: string;
  session: Session | null;
  /** The page the preview shows (it says so), or the one asked for. */
  page: number;
  ask: { index: number; seq: number } | null;
  /** The widget whose settings are open, and whether the library is. */
  configuring: string | null;
  library: boolean;
}
const fresh = (key: string): State => ({ key, session: null, page: 0, ask: null, configuring: null, library: false });

export type DeviceEditor = ReturnType<typeof useDeviceLayoutEditor>;

/**
 * The editing of the chosen device's layout. `key`: the device chosen (another one resets the session and the page);
 * `layout`: the layout it uses; `raster`: the raster of the device size shown (not the window's).
 */
export function useDeviceLayoutEditor(key: string, layout: DeviceLayout | null, raster: Raster) {
  const profile = useProfile();
  const { update, setEditing, undo, redo, toast } = useDeckActions();
  const [stored, setState] = useState<State>(() => fresh(key));
  // Another device: a fresh state at once (React renders again before anything is shown).
  const state = stored.key === key ? stored : fresh(key);
  if (stored.key !== key) setState(state);
  const { session } = state;
  const own = session ? profile.deviceLayouts?.find((l) => l.id === session.layoutId) : undefined;
  // Only while the device still uses this layout and it is still its own (custom).
  const editing = !!session && own?.mode === "custom" && layout?.id === session.layoutId;
  const target: LayoutTarget | null = session ? deviceTarget(profile, update, session.layoutId, raster, profile.settings.gap,
    () => toast(t("Das Layout ist wieder automatisch. Die Änderung wurde nicht übernommen."))) : null;
  const pages = editing && target ? target.pages : [];
  const page = Math.min(state.page, Math.max(0, pages.length - 1));
  const changed = editing && sessionChanged(session?.start ?? null, pages);

  // The history records while editing, as the device centre's (DeckActions.setEditing with the owner "device"): never
  // together with the panel's layout editor, which is refused here while it records, and ending this one never drops
  // the panel's history. It starts over at both ends.
  const claimed = useRef(false);
  const claim = () => {
    if (claimed.current) return true;
    if (setEditing(true, "device") === false) return false;
    claimed.current = true;
    return true;
  };
  const release = () => {
    if (!claimed.current) return;
    claimed.current = false;
    setEditing(false, "device");
  };
  const endState = (s: State): State => ({ ...s, session: null, configuring: null, library: false, ask: null });
  useEffect(() => {
    if (!editing) return;
    // Taken over meanwhile (the panel's editor started): this session ends.
    if (!claim()) setState(endState);
    return release;
    // claim and release only touch the ref and the stable setEditing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  // A session whose layout became automatic, went away or is no longer the device's ends (its dialogs close with it);
  // without a session nothing records.
  useEffect(() => {
    if (session && !editing) setState(endState);
    if (!session) release();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, editing]);

  // Handlers run between renders (frame messages): they read the newest values.
  const latest = useRef({ profile, target, editing, session, page, pages });
  useLayoutEffect(() => { latest.current = { profile, target, editing, session, page, pages }; });
  const seq = useRef(0);

  /** Shows a page in the preview (and adds to it). */
  const showPage = (index: number) => setState((s) => ({ ...s, page: index, ask: { index, seq: ++seq.current } }));
  /** Starts editing `layoutId`; `start`: its pages as just written (after "Anpassen"), else as they are now. False (with a
   * note) while the panel's layout editor records. */
  const begin = (layoutId: string, start?: Page[]) => {
    if (!claim()) { toast(t("Erst das Bearbeiten des PC-Layouts mit „Fertig“ beenden.")); return false; }
    const now = start ?? latest.current.profile.deviceLayouts?.find((l) => l.id === layoutId)?.pages ?? [];
    setState((s) => ({ ...s, session: { layoutId, start: structuredClone(now) }, page: 0, ask: null, configuring: null, library: false }));
    return true;
  };
  const end = () => setState(endState);
  /** "Verwerfen": the pages of the session's start, as one step of the history (only during a session, while it records;
   * Undo then brings the discarded state back). */
  const discard = () => {
    const l = latest.current;
    if (l.editing && l.session && l.target) discardSession(l.target, l.session.start);
  };
  const addPage = () => {
    const l = latest.current;
    if (!l.editing || !l.target || l.pages.length >= maxDeviceLayoutPages) return;
    const at = l.pages.length;
    l.target.write((all) => all.length >= maxDeviceLayoutPages ? all : [...all, { id: uid(), name: t("Seite {v}", { v: all.length + 1 }), widgets: [] }]);
    showPage(at);
  };
  /** Removes the page shown (at least one stays). */
  const removePage = () => {
    const l = latest.current;
    if (!l.editing || !l.target || l.pages.length < 2) return;
    const gone = l.pages[l.page].id;
    l.target.write((all) => all.length > 1 ? all.filter((pg) => pg.id !== gone) : all);
    showPage(Math.max(0, l.page - 1));
  };

  /** What the phone page in the frame sends (preview/previewHost.ts passes it on only while editing); true: taken. */
  const onFrame = (event: PreviewEditEvent): boolean => {
    const l = latest.current;
    if (!l.editing || !l.session || !l.target) return false;
    if (event.t === "layout") {
      if (event.layoutId !== l.session.layoutId) return false;
      const checked = checkFrameLayout(l.profile, event.layoutId, event.pages);
      // Refused (the grid in the frame goes back to what is saved): said, not silent.
      if (!checked) { toast(t("Diese Anordnung passt nicht ins Raster dieses Layouts. Sie wurde nicht übernommen.")); return false; }
      // Smaller than the device shows the widget without cutting it off (phoneMinSize): the resize stops at that size.
      const own = l.profile.deviceLayouts?.find((layout) => layout.id === event.layoutId);
      const small = own ? shrunkBelowPhoneMin(own.pages ?? [], checked, own.form)[0] : undefined;
      if (small) { toast(t("Kleiner passt „{name}“ auf diesem Gerät nicht.", { name: small.config.title || t(widgetCatalog[small.kind].name) })); return false; }
      l.target.write(() => checked);
      return true;
    }
    if (event.t === "configure") {
      if (!l.pages.some((pg) => pg.widgets.some((w) => w.id === event.widgetId))) return false;
      setState((s) => ({ ...s, configuring: event.widgetId, library: false }));
      return true;
    }
    if (event.t === "page") {
      if (event.index >= l.pages.length) return false;
      setState((s) => ({ ...s, page: event.index }));
      return true;
    }
    if (event.step === "undo") undo(); else redo();
    return true;
  };

  return {
    editing, target, raster, pages, page, changed, pageRequest: editing ? state.ask : null,
    configuring: editing ? state.configuring : null, library: editing && state.library,
    begin, end, discard, addPage, removePage, showPage, onFrame,
    setConfiguring: (id: string | null) => setState((s) => ({ ...s, configuring: id })),
    setLibrary: (open: boolean) => setState((s) => ({ ...s, library: open })),
  };
}
