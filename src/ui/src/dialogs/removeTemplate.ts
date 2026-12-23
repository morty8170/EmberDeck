// Deletes a template of the widget builder, from the PC's catalogue or the shelf of "Handy & Tablet": it goes at once, and
// the message offers "Rückgängig" (DESIGN_SYSTEM.md, "Bestätigungen"), which puts it back in its place. Widgets made from
// it have their own copy and stay.
import { useDeckActions, useProfile } from "../DeckContext";
import { t } from "../i18n";
import type { Template } from "./libraryCatalog";

export function useRemoveTemplate(): (template: Template) => void {
  const { update, toast } = useDeckActions(), templates = useProfile().settings.widgetTemplates ?? [];
  return (template) => {
    const index = templates.findIndex((x) => x.id === template.id), copy = structuredClone(template);
    if (index < 0) return;
    update((p) => { p.settings.widgetTemplates = (p.settings.widgetTemplates ?? []).filter((x) => x.id !== template.id); });
    toast(t("Vorlage „{name}“ gelöscht.", { name: template.name }), { label: t("Rückgängig"), run: () => update((p) => {
      const list = [...(p.settings.widgetTemplates ?? [])];
      if (list.some((x) => x.id === copy.id)) return;
      list.splice(Math.min(index, list.length), 0, copy);
      p.settings.widgetTemplates = list;
    }) });
  };
}
