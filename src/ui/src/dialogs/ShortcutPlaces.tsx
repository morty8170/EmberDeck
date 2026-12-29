// Settings, "Shortcuts": the cards that show shortcuts on every page of the PC and of the devices, each leads to its editor
// (editor/ShortcutEditor.tsx), and the buttons that stand on no card, so nothing a person built is out of sight.
import "../locales/en-shortcut-places";
import { useState } from "react";
import { ChevronRight, LayoutGrid, Plus, Trash2 } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { openStudioAt } from "../devices/studio/openAt";
import { editWidget } from "../editor/entrances";
import { Close, Frame } from "../editor/lazyEditor";
import { looseShortcuts, placesOf, showShortcut } from "../editor/shortcuts/shortcutDoc";
import { t } from "../i18n";
import { cardShortcuts, maxOnCard } from "../shortcutCards";
import { modeLabels, modes, type Page, type Shortcut } from "../types";
import { ShortcutIcon } from "../widgets/Shortcuts";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import "./shortcutPlaces.css";

const LooseShortcuts = lazyPart(notOnPhone("editor/LooseShortcuts.tsx", () => import("../editor/LooseShortcuts").then((m) => m.LooseShortcuts)), {
  frame: (content, state) => (state === "waiting" ? null : <Frame title={t("Shortcuts")}>{content}</Frame>),
});

export function ShortcutPlaces() {
  const { update, toast, undo } = useDeckActions(), profile = useProfile();
  const [open, setOpen] = useState<{ id: string; from: Element | null } | null>(null);
  /** "where": the view or the device its page belongs to, unless it is one of the start. */
  const cardsOn = (pages: readonly Page[], at: "start" | "view" | "device", where?: string) => pages.flatMap((page, i) => page.widgets.filter(({ kind }) => kind === "shortcuts").map((widget) => ({ widget, at, place: [where, t("Seite „{page}“", { page: page.name || t("Seite {v}", { v: i + 1 }) })].filter(Boolean).join(" · "), shown: cardShortcuts(profile.shortcuts, widget.config) })));
  const cards = [...modes.flatMap((mode) => cardsOn(profile.layouts[mode] ?? [], mode === "standard" ? "start" : "view", mode === "standard" ? undefined : modeLabels[mode])), ...(profile.deviceLayouts ?? []).flatMap((layout) => (layout.mode === "custom" ? cardsOn(layout.pages ?? [], "device", layout.name) : []))], starts = cards.filter(({ at }) => at === "start");
  const loose = looseShortcuts(profile).map((one) => ({ one, places: placesOf(profile, one.id, allPages(profile)) }));
  const place = (one: Shortcut) => {
    const card = starts.find(({ shown }) => shown.length < maxOnCard)?.widget;
    if (!card) return;
    update((p) => { for (const page of p.layouts.standard) for (const w of page.widgets) if (w.id === card.id) showShortcut({ profile: p, config: w.config }, one.id); });
    editWidget({ id: card.id });
  };
  const remove = (one: Shortcut) => { update((p) => { p.shortcuts = p.shortcuts.filter(({ id }) => id !== one.id); }); toast(t("„{name}“ gelöscht.", { name: one.label }), { label: t("Rückgängig"), run: undo }); };
  return <>
    <h3 className="sr-only">{t("Shortcuts")}</h3>
    <p className="muted">{cards.length ? t("Tippe eine Karte an, um ihre Knöpfe zu ändern. Auf dem Dashboard geht es auch: lange auf die Karte drücken.") : t("Noch keine Karte mit Shortcuts. Leg eine auf dein Dashboard: „Layout anpassen“, dann „Widget“.")}</p>
    {cards.length > 0 && <div className="shortcut-cards">{cards.map(({ widget, at, place: where, shown }) => <button key={widget.id} type="button" className="shortcut-card" onClick={() => (at === "device" ? openStudioAt({ half: "design" }) : editWidget({ id: widget.id }))}>
      <span className="shortcut-preview-tile">{shown[0] ? <ShortcutIcon shortcut={shown[0]} /> : <LayoutGrid size={24} />}</span>
      <span className="shortcut-card-text"><strong>{shown.length ? shown.slice(0, 4).map(({ label }) => label).join(", ") : t("Noch leer")}</strong><small>{where} · {shown.length === 1 ? t("1 Shortcut") : t("{n} Shortcuts", { n: shown.length })}</small></span>
      <ChevronRight size={18} aria-hidden="true" /></button>)}</div>}
    {loose.length > 0 && <>
      <div className="section-divider" />
      <h3>{t("Auf keiner Karte")}</h3>
      <p className="muted">{t("Diese Shortcuts gibt es noch, aber gerade zeigt sie keine Karte.")}</p>
      <div className="shortcut-cards">{loose.map(({ one, places }) => <div key={one.id} className="shortcut-card">
        <button type="button" className="shortcut-card-open" onClick={(event) => setOpen({ id: one.id, from: event.currentTarget })}><span className="shortcut-preview-tile"><ShortcutIcon shortcut={one} /></span>
          <span className="shortcut-card-text"><strong>{one.label}</strong>{places.actions > 0 && <small>{t("Startet aus einem eigenen Widget oder beim langen Drücken.")}</small>}</span><ChevronRight size={18} aria-hidden="true" /></button>
        {starts.length > 0 && <button type="button" className="icon-button" aria-label={t("„{name}“ auf eine Karte legen", { name: one.label })} title={t("Auf eine Karte legen")} onClick={() => place(one)}><Plus size={18} /></button>}
        {!places.actions && <button type="button" className="icon-button" aria-label={t("„{name}“ löschen", { name: one.label })} title={t("Löschen")} onClick={() => remove(one)}><Trash2 size={18} /></button>}
      </div>)}</div></>}
    {open && <Close.Provider value={() => setOpen(null)}><LooseShortcuts start={open.id} from={open.from} onClose={() => setOpen(null)} /></Close.Provider>}
  </>;
}
