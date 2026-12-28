// The area "Vorlagen": start empty, load a file, the person's own templates and the ready-made widgets. Each one is drawn as
// the real card draws it, with the values of this moment, in the shape of the card it would fill, its name in the title line.
import "../../locales/en-editors";
import { useRef, useState } from "react";
import { Blocks, FilePlus2, FolderOpen, MoreHorizontal, Trash2 } from "lucide-react";
import { CustomWidgetView } from "../../CustomWidget";
import type { CustomWidget, WidgetTemplate } from "../../custom";
import { t } from "../../i18n";
import { SketchContext } from "../../widgetContext";
import { Menu } from "../Menu";

function Card({ id, name, custom, shape, onTake }: { id: string; name: string; custom: CustomWidget; shape: number; onTake: () => void }) {
  // The widget is only a picture; the button lies over it, so nothing that can be pressed stands inside another.
  return <div className="we-template-place">
    <div className="we-template-card" inert aria-hidden="true" style={{ aspectRatio: shape }}><div className="widget"><span className="we-template-name"><Blocks size={15} />{name}</span><div className="widget-body"><SketchContext.Provider value={true}><CustomWidgetView custom={custom} /></SketchContext.Provider></div></div></div>
    <button type="button" className="we-template" data-tile={id} tabIndex={-1} aria-label={t("Vorlage „{name}“", { name })} onClick={onTake} />
  </div>;
}

export interface TemplatesProps {
  own: readonly WidgetTemplate[];
  ready: readonly { id: string; name: string; custom: CustomWidget }[];
  /** Width by height of the card. */
  shape: number;
  onTake: (template: { name: string; custom: CustomWidget }) => void;
  onEmpty: () => void;
  onFile: () => void;
  onDelete: (template: WidgetTemplate) => void;
}
export function Templates({ own, ready, shape, onTake, onEmpty, onFile, onDelete }: TemplatesProps) {
  // Between a flat strip and a square, so the list stays a list, and high enough for a ring with its caption.
  const drawn = Math.max(1.9, Math.min(2.8, shape)), [menu, setMenu] = useState<WidgetTemplate | null>(null), anchor = useRef<HTMLElement | null>(null);
  return <>
    <div className="we-starts">
      <button type="button" className="we-quiet" data-tile="empty" tabIndex={-1} onClick={onEmpty}><FilePlus2 size={20} aria-hidden="true" />{t("Leer anfangen")}</button>
      <button type="button" className="we-quiet" data-tile="file" tabIndex={-1} onClick={onFile}><FolderOpen size={20} aria-hidden="true" />{t("Aus Datei laden")}</button>
    </div>
    {own.length > 0 && <section className="we-board"><h3>{t("Deine Vorlagen")}</h3><div className="we-templates">{own.map((template) => <div key={template.id} className="we-own-template">
      <Card id={`own:${template.id}`} name={template.name} custom={template.custom} shape={drawn} onTake={() => onTake(template)} />
      <button type="button" className="we-icon" aria-label={t("Mehr zu „{name}“", { name: template.name })} aria-haspopup="dialog" onClick={(event) => { anchor.current = event.currentTarget; setMenu(template); }}><MoreHorizontal size={20} aria-hidden="true" /></button>
    </div>)}</div></section>}
    <section className="we-board"><h3>{t("Fertige Widgets")}</h3><div className="we-templates">{ready.map((template) => <Card key={template.id} id={`ready:${template.id}`} name={template.name} custom={template.custom} shape={drawn} onTake={() => onTake(template)} />)}</div></section>
    {menu && <Menu anchor={anchor} label={menu.name} onClose={() => setMenu(null)} className="we-menu">
      <button type="button" data-autofocus onClick={() => { setMenu(null); onDelete(menu); }}><Trash2 size={20} aria-hidden="true" />{t("Vorlage löschen")}</button>
    </Menu>}
  </>;
}
