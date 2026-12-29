// Settings, "Shortcuts": the cards that show shortcuts, each opens in its editor (editor/ShortcutEditor.tsx), and the buttons that
// stand on no card, so nothing a person built is out of sight.
import "../locales/en-shortcut-places";
import { ChevronRight, LayoutGrid, Plus, Trash2 } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { editWidget } from "../editor/entrances";
import { placesOf, showShortcut } from "../editor/shortcuts/shortcutDoc";
import { t } from "../i18n";
import { cardShortcuts, maxOnCard } from "../shortcutCards";
import type { Shortcut } from "../types";
import { ShortcutIcon } from "../widgets/Shortcuts";

export function ShortcutPlaces() {
  const { update, toast, undo } = useDeckActions(), profile = useProfile();
  const cards = profile.layouts.standard.flatMap((page, i) => page.widgets.filter(({ kind }) => kind === "shortcuts").map((widget) => ({ widget, page: page.name || t("Seite {v}", { v: i + 1 }), shown: cardShortcuts(profile.shortcuts, widget.config) })));
  const loose = profile.shortcuts.map((one) => ({ one, places: placesOf(profile, one.id, allPages(profile)) })).filter(({ one, places }) => !places.cards && !places.programs && !(one.own && places.actions));
  const place = (one: Shortcut) => {
    const card = cards.find(({ shown }) => shown.length < maxOnCard)?.widget;
    if (!card) return;
    update((p) => { for (const page of p.layouts.standard) for (const w of page.widgets) if (w.id === card.id) showShortcut({ profile: p, config: w.config }, one.id); });
    editWidget({ id: card.id });
  };
  const remove = (one: Shortcut) => { update((p) => { p.shortcuts = p.shortcuts.filter(({ id }) => id !== one.id); }); toast(t("„{name}“ gelöscht.", { name: one.label }), { label: t("Rückgängig"), run: undo }); };
  return <>
    <h3 className="sr-only">{t("Shortcuts")}</h3>
    <p className="muted">{cards.length ? t("Tippe eine Karte an, um ihre Knöpfe zu ändern. Auf dem Dashboard geht es auch: lange auf die Karte drücken.") : t("Noch keine Karte mit Shortcuts. Leg eine auf dein Dashboard: „Layout anpassen“, dann „Widget“.")}</p>
    {cards.length > 0 && <div className="shortcut-cards">{cards.map(({ widget, page, shown }) => <button key={widget.id} type="button" className="shortcut-card" onClick={() => editWidget({ id: widget.id })}>
      <span className="shortcut-preview-tile">{shown[0] ? <ShortcutIcon shortcut={shown[0]} /> : <LayoutGrid size={24} />}</span>
      <span className="shortcut-card-text"><strong>{shown.length ? shown.slice(0, 4).map(({ label }) => label).join(", ") : t("Noch leer")}</strong><small>{t("Seite „{page}“", { page })} · {shown.length === 1 ? t("1 Shortcut") : t("{n} Shortcuts", { n: shown.length })}</small></span>
      <ChevronRight size={18} aria-hidden="true" /></button>)}</div>}
    {loose.length > 0 && <>
      <div className="section-divider" />
      <h3>{t("Auf keiner Karte")}</h3>
      <p className="muted">{t("Diese Shortcuts gibt es noch, aber gerade zeigt sie keine Karte.")}</p>
      <div className="shortcut-cards">{loose.map(({ one, places }) => <div key={one.id} className="shortcut-card">
        <span className="shortcut-preview-tile"><ShortcutIcon shortcut={one} /></span>
        <span className="shortcut-card-text"><strong>{one.label}</strong>{places.actions > 0 && <small>{t("Startet aus einem eigenen Widget oder beim langen Drücken.")}</small>}</span>
        {cards.length > 0 && <button type="button" className="icon-button" aria-label={t("„{name}“ auf eine Karte legen", { name: one.label })} title={t("Auf eine Karte legen")} onClick={() => place(one)}><Plus size={18} /></button>}
        {!places.actions && <button type="button" className="icon-button" aria-label={t("„{name}“ löschen", { name: one.label })} title={t("Löschen")} onClick={() => remove(one)}><Trash2 size={18} /></button>}
      </div>)}</div></>}
  </>;
}
