// What a device's own pages can do besides being edited (decision A5, task 19b), always reversible: become its own
// ("Eigene Anordnung": a copy of what it shows now), follow the PC's pages again (the profile is saved as a profile slot
// first), take over another device's pages (new ids), let one side arrange itself on every page, and leave a widget that is
// new on the PC out ("Neu vom PC", "Ignorieren"). The panel's own pages never change; everything goes into the device
// layout (deviceLayoutEdit.ts). Used by the settings of a device (studio/settings/LayoutGroup.tsx), by the window itself
// (studio/store.ts) and after pairing (pair/usePaired.tsx).
import "../locales/en-devices35";
import "../locales/en-remote-pc";
import { useRef, useState } from "react";
import type { RemoteDeviceInfo } from "../commands";
import { useDeckActions, useProfile } from "../DeckContext";
import { shownDeviceLayout } from "../deviceLayouts";
import { locale, t } from "../i18n";
import { setupBackup } from "../shell/tourRuns";
import type { DeviceLayout, Page, Profile, Widget } from "../types";
import { customizedPages, makeCustom, newPanelWidgets, pagesFor, standardWidgetIds, withSeen } from "./customLayout";
import type { DeviceEdit } from "./deviceLayoutEdit";
import { letFollow } from "./layout/follow";
import type { Side } from "./layout/types";

/** What taking pages over and following the PC change of a layout, to put back with "Rückgängig". */
type Own = Pick<DeviceLayout, "mode" | "pages" | "seenPanelWidgets" | "columns">;
const ownOf = (layout: DeviceLayout | null): Own | null => layout && structuredClone({ mode: layout.mode, pages: layout.pages, seenPanelWidgets: layout.seenPanelWidgets, columns: layout.columns });
function putBack(layout: DeviceLayout, own: Own | null) {
  layout.mode = own?.mode ?? "auto";
  for (const key of ["pages", "seenPanelWidgets", "columns"] as const) {
    const value = own?.[key];
    if (value === undefined) delete layout[key]; else (layout as unknown as Record<string, unknown>)[key] = structuredClone(value);
  }
}

/** The layout a device shows: its own, else the PC's Start pages with the defaults of its form. */
export const layoutShown = (profile: Profile, form: RemoteDeviceInfo["form"], layout: DeviceLayout | null): DeviceLayout =>
  layout ?? shownDeviceLayout({ ...profile, deviceLayouts: [] }, form);

export function useArrangement({ form, layout, edit, pcShows = true, onPages, onFollow }: {
  form: RemoteDeviceInfo["form"];
  layout: DeviceLayout | null;
  edit: DeviceEdit;
  /** Whether the PC shows a dashboard of its own (every usage but "nur Handy & Tablet"): the words for its pages. */
  pcShows?: boolean;
  /** The device just got other pages of its own: the picture beside the settings starts at the first one. */
  onPages?: () => void;
  /** Right before the device follows the PC again: an editing under way ends. */
  onFollow?: () => void;
}) {
  const profile = useProfile();
  const { run, toast } = useDeckActions();
  // Following the PC again runs once at a time: a second click while the backup is being saved makes no second one.
  const [backingUp, setBackingUp] = useState(false);
  const backup = useRef(false);
  const custom = layout?.mode === "custom";

  const backToAuto = async () => {
    if (!layout || !custom || backup.current) return;
    const { id, name } = layout;
    const kept = ownOf(layout);
    backup.current = true;
    setBackingUp(true);
    try {
      // The backup first, like before the setup runs again; without it nothing changes (run says why), the editing
      // included.
      const saved = await run("profiles.create", { name: t("{name}: eigene Seiten {value}", { name, value: new Date().toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) }),
        profile: setupBackup(profile), auto: true });
      if (!saved) return;
      onFollow?.();
      edit.editLayout(id, (l) => { if (l.mode === "custom") putBack(l, { mode: "auto", columns: l.columns }); });
      // Automatic backups rotate (the newest five are kept), so the message does not promise more.
      toast(pcShows ? t("„{name}“ zeigt wieder die Seiten vom PC. Die eigenen Seiten liegen in einer automatischen Profil-Sicherung (die fünf neuesten bleiben).", { name })
        : t("„{name}“ zeigt wieder die Standardseiten. Die eigenen Seiten liegen in einer automatischen Profil-Sicherung (die fünf neuesten bleiben).", { name }),
        { label: t("Rückgängig"), run: () => edit.editLayout(id, (l) => { if (l.mode === "auto") putBack(l, kept); }) });
    } finally {
      backup.current = false;
      setBackingUp(false);
    }
  };

  /** Says what was done, with the way back – only while the layout still holds exactly that (`unchanged`): a later change
   * (in the preview or elsewhere) is never dropped, the message then says so. */
  const sayWithUndo = (id: string, message: string, unchanged: (layout: DeviceLayout) => boolean, back: (layout: DeviceLayout) => void) =>
    toast(message, { label: t("Rückgängig"), run: () => {
      let told = false;
      edit.editLayout(id, (l) => {
        if (unchanged(l)) back(l);
        else if (!told) { told = true; queueMicrotask(() => toast(t("Seitdem wurde das Layout geändert. Damit nichts verloren geht, bleibt es so."))); }
      });
    } });

  /** Own pages from now on: `pages` (with new ids), with the PC widgets they already took into account. */
  const take = (pages: Page[], seen: string[], message: string) => {
    const before = ownOf(layout);
    const id = edit.changeLayout((l) => makeCustom(l, pages, seen, profile.settings.columns));
    if (!id) return;
    onPages?.();
    const copied = JSON.stringify({ mode: "custom", pages, seen });
    sayWithUndo(id, message, (l) => JSON.stringify({ mode: l.mode, pages: l.pages, seen: l.seenPanelWidgets }) === copied, (l) => putBack(l, before));
  };
  /** "Eigene Anordnung": what the device shows now becomes its own; the PC's pages stay as they are. Nobody arranged these
   * pages for the device yet, so the side changed first leads (Page.follow). */
  const makeOwn = (name: string) => {
    if (custom) return;
    take(customizedPages(profile, layoutShown(profile, form, layout)).map((page) => ({ ...page, follow: "both" as const })), standardWidgetIds(profile),
      pcShows ? t("„{name}“ hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist.", { name }) : t("„{name}“ hat jetzt eine eigene Anordnung.", { name }));
  };
  /** Another layout's pages; `name`: what the message calls them. */
  const copyFrom = (source: DeviceLayout, name = source.name) => {
    // The PC widgets the copied pages already took into account.
    const seen = source.mode === "custom" && source.seenPanelWidgets ? withSeen(profile, source.seenPanelWidgets, []) : standardWidgetIds(profile);
    take(pagesFor(profile, source, form), seen, t("Seiten von „{name}“ übernommen.", { name }));
  };
  const ignoreNew = (widget: Widget) => {
    if (layout) edit.editLayout(layout.id, (l) => { l.seenPanelWidgets = withSeen(profile, l.seenPanelWidgets, [widget.id]); });
  };

  // Pages arranged by hand upright and turned (every page from before a side could follow the other one).
  const byHand = custom ? (layout.pages ?? []).filter((page) => !page.follow && page.widgets.length > 0).length : 0;
  /** `side` arranges itself from the other one from now on, on every page that was arranged by hand on both. A page whose
   * widgets cannot all share this side stays as it is. */
  const letSideFollow = (side: Side) => {
    if (!layout || !custom) return;
    const before = structuredClone(layout.pages ?? []);
    const pages = before.map((page) => (page.follow || !page.widgets.length ? page : letFollow(page, form, side) ?? page)), arranged = JSON.stringify(pages);
    edit.editLayout(layout.id, (l) => { if (l.mode === "custom") l.pages = structuredClone(pages); });
    sayWithUndo(layout.id, side === "landscape" ? t("Das Querformat ordnet sich jetzt von selbst.") : t("Das Hochformat ordnet sich jetzt von selbst."),
      (l) => JSON.stringify(l.pages) === arranged, (l) => { l.pages = structuredClone(before); });
  };

  return { custom, byHand, fresh: newPanelWidgets(profile, layout), backingUp, backToAuto, makeOwn, copyFrom, ignoreNew, letSideFollow };
}
