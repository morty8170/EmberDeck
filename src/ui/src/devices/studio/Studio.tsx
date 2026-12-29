// "Handy & Tablet": one window to arrange a phone or tablet and to set it up. Every place in it depends on the window's
// size only: the devices and the halves on top, the widgets (or a card's settings) at the left, the device on the stage,
// its pages at the right, the sides and the chosen card's tools below. Turning the device moves nothing but the device.
import "../../locales/en-remote-pc";
import "../../locales/en-studio";
import { useEffect, useEffectEvent, useInsertionEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { editWidgetEvent, type EditRequest } from "../../editor/entrances";
import { LazyStudioEditor, LazyStudioShortcuts } from "../../editor/lazyEditor";
import { useDeckActions } from "../../DeckContext";
import { useWindowEvent } from "../../shell/useWindowEvents";
import { widgetOf } from "../layout/model";
import { t } from "../../i18n";
import { isTextField } from "../../keyboardFocus";
import { topOverlay } from "../../overlayStack";
import { openPairing } from "../openDeviceCenter";
import { BottomBar } from "./BottomBar";
import { StudioContext } from "./contract";
import { HandLayer } from "./HandLayer";
import { Notes } from "./Notes";
import { PagesRail } from "./PagesRail";
import { placesFor } from "./places";
import { DeviceSettings } from "./settings/DeviceSettings";
import { ShelfColumn } from "./Shelf";
import { Stage } from "./Stage";
import { StudioRoomContext, useStudioRoom, useStudioRoomContext, type StudioProps } from "./store";
import { TopBar } from "./TopBar";
import "./studio.css";

/** The half "Einstellungen". Without a device it says what comes here, and how. */
function SettingsHalf() {
  const { device, status, remote, edit, studio, group, setGroup } = useStudioRoomContext();
  if (!status) return null;
  if (!device) return <div className="st-empty" data-tour="device-settings">
    <strong>{t("Noch kein Gerät gekoppelt")}</strong>
    <p>{t("Aussehen, Standby und Rechte stellst du hier ein, sobald dein Handy oder Tablet gekoppelt ist.")}</p>
    <button type="button" className="primary-button" onClick={openPairing}>{t("Gerät koppeln")}</button>
  </div>;
  return <div className="st-device-settings"><DeviceSettings key={device.id} device={device} status={status} take={remote.take} edit={edit} group={group} onGroup={setGroup} stage={studio} /></div>;
}

/** Puts the window's places (places.ts) on the document: the app's messages stand by them too (studio.css). */
function putPlaces(width: number, height: number) {
  if (width && height) for (const [name, px] of Object.entries(placesFor(width, height))) document.documentElement.style.setProperty(`--st-${name}`, `${px}px`);
}
function usePlaces(window_: RefObject<HTMLElement | null>) {
  // Before any part measures its room, so the device is drawn at its size from the first moment; then by the own size.
  useInsertionEffect(() => putPlaces(window.innerWidth, window.innerHeight), []);
  useLayoutEffect(() => {
    const element = window_.current!, { dataset, style } = document.documentElement;
    const read = () => putPlaces(element.clientWidth, element.clientHeight), size = new ResizeObserver(read);
    dataset.studio = "";
    read();
    size.observe(element);
    return () => {
      size.disconnect();
      delete dataset.studio;
      for (const name of Object.keys(placesFor(0, 0))) style.removeProperty(`--st-${name}`);
    };
  }, [window_]);
}

export function PhoneStudio(props: StudioProps) {
  const room = useStudioRoom(props), { half, studio, status, remote } = room;
  const root = useRef<HTMLDivElement>(null), { toast } = useDeckActions();
  const { openCount } = props;
  useEffect(() => { if (openCount) root.current?.focus({ preventScroll: true }); }, [openCount]);
  usePlaces(root);
  // "Widget bearbeiten" of a card on the device. Another device or half ends it.
  const [work, setWork] = useState<(EditRequest & { on: string }) | null>(null), on = `${half} ${studio.device.info?.id ?? studio.device.form}`;
  // It closes with its device: coming back to that one opens nothing.
  if (work && work.on !== on) setWork(null);
  const kindOf = (id: string) => widgetOf(studio.set, id)?.kind;
  useWindowEvent<EditRequest>(editWidgetEvent, (request) => {
    if (!request.device) return;
    if (kindOf(request.id) === "shortcuts" && !studio.device.info) { toast(t("Kopple zuerst ein Handy oder Tablet. Dann kannst du seine Shortcuts hier ändern.")); return; }
    setWork({ ...request, on });
  });
  // Ctrl+Z and Ctrl+Y (or Ctrl+Shift+Z) count for the device's pages, wherever the focus is, except in a text field or
  // while another window lies over this one.
  const steps = useEffectEvent((event: KeyboardEvent) => {
    if (half !== "design" || !(event.ctrlKey || event.metaKey) || event.altKey || (event.target instanceof HTMLElement && isTextField(event.target))) return;
    const key = event.key.toLowerCase(), above = topOverlay();
    if ((key !== "z" && key !== "y") || (above && !above.contains(root.current))) return;
    event.preventDefault();
    if (key === "y" || event.shiftKey) room.redo(); else room.undo();
  });
  useEffect(() => { window.addEventListener("keydown", steps); return () => window.removeEventListener("keydown", steps); }, []);
  return <StudioRoomContext.Provider value={room}><StudioContext.Provider value={studio}>
    <div ref={root} className="phone-studio" role="region" aria-label={t("Handy & Tablet")} tabIndex={-1} data-tour="device-studio" data-half={half} data-form={studio.device.form}>
      <TopBar />
      <aside className="st-left" aria-label={half === "design" ? t("Widgets") : t("Einstellungen")}>
        <div className="st-left-main">{half === "design" ? <ShelfColumn /> : <SettingsHalf />}</div>
        <Notes />
      </aside>
      <Stage />
      {!status && !remote.failed && <p className="st-wait" role="status">{t("Der Stand von Handy & Tablet wird gelesen …")}</p>}
      <PagesRail />
      <BottomBar />
      <HandLayer />
      {work && (kindOf(work.id) === "shortcuts" ? <LazyStudioShortcuts key={work.id} id={work.id} from={work.from} onClose={() => setWork(null)} /> : <LazyStudioEditor key={work.id} id={work.id} from={work.from} onClose={() => setWork(null)} />)}
    </div>
  </StudioContext.Provider></StudioRoomContext.Provider>;
}
