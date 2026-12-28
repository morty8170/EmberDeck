// "Layout" of a device: the PC's pages or pages of its own, what is new on the PC, which side arranges itself and whose
// pages to take over; behind "Mehr anzeigen" being set up together with another device and the layouts no device uses any
// more. Arranging the cards themselves happens beside it, in the picture of the device. Everything here can be undone
// (useArrangement.ts, deviceLayoutEdit.ts).
import "../../../locales/en-devices35";
import "../../../locales/en-remote-pc";
import { useState } from "react";
import { Trash2, WandSparkles } from "lucide-react";
import { ConfirmDialog } from "../../../ConfirmDialog";
import { useDeckActions, useProfile } from "../../../DeckContext";
import { maxDeviceLayoutPages, maxDeviceLayouts } from "../../../deviceLayouts";
import { ChoiceList } from "../../../dialogs/controls";
import { t } from "../../../i18n";
import type { DeviceLayout, Page, Profile, Widget } from "../../../types";
import { withSeen } from "../../customLayout";
import { layoutOfDevice, withHidden } from "../../deviceLayoutEdit";
import { DeviceSign } from "../../DeviceSign";
import { HiddenWidgets, widgetName } from "../../HiddenWidgets";
import { formLabel } from "../../labels";
import { addWidget } from "../../layout/model";
import { otherSide, usualSide } from "../../layout/types";
import { NewFromPc } from "../../NewFromPc";
import { rightOn } from "../../RightsPart";
import { useArrangement } from "../../useArrangement";
import { More, Part, SharedNote } from "./parts";
import type { GroupProps, SettingsStage } from "./shared";

/** "Wie am PC · 2 ausgeblendet", "Eigene Anordnung · gilt für 2 Geräte". */
export function layoutValue({ profile, shown, others, pcShows }: Pick<GroupProps, "shown" | "others" | "pcShows"> & { profile: Profile }): string {
  if (shown.mode === "custom") return others.length ? t("Eigene Anordnung · gilt für {n} Geräte", { n: others.length + 1 }) : t("Eigene Anordnung");
  const pages = pcShows ? t("Wie am PC") : t("Standardseiten");
  const hidden = profile.layouts.standard.flatMap((page) => page.widgets).filter((widget) => shown.hidden.includes(widget.id)).length;
  return hidden ? t("{pages} · {n} ausgeblendet", { pages, n: hidden }) : pages;
}

export function LayoutGroup({ device, status, shown, others, pcShows, edit, stage }: GroupProps & { stage: SettingsStage }) {
  const profile = useProfile();
  const { toast } = useDeckActions();
  const { layout } = edit;
  const [deleting, setDeleting] = useState<DeviceLayout | null>(null);
  const { custom, byHand, fresh, backToAuto, makeOwn, copyFrom, ignoreNew, letSideFollow } = useArrangement({ form: device.form, layout, edit, pcShows, onPages: () => stage.showPage(0) });

  /** "Neu vom PC" → "Hinzufügen": on the page shown when it has room, else where it has. */
  const addNew = (widget: Widget) => {
    if (!layout || !custom) return;
    const add = (pages: readonly Page[]) => addWidget({ form: device.form, pages }, Math.min(stage.page, pages.length - 1), { kind: widget.kind, config: widget.config }, stage.side);
    const added = add(layout.pages ?? []);
    if (!added) { toast(t("Kein Platz: Alle {n} Seiten sind voll.", { n: maxDeviceLayoutPages })); return; }
    edit.editLayout(layout.id, (l) => {
      const again = l.mode === "custom" ? add(l.pages ?? []) : null;
      if (!again) return;
      l.pages = [...again.set.pages];
      l.seenPanelWidgets = withSeen(profile, l.seenPanelWidgets, [widget.id]);
    });
    if (added.page === stage.page) return;
    stage.showPage(added.page);
    toast(t("„{widget}“ liegt auf „{page}“.", { widget: widgetName(widget), page: added.set.pages[added.page].name }));
  };

  // Other devices with pages of their own, one tile per layout (two devices that share one are one).
  const sources = new Map<string, { layout: DeviceLayout; names: string[] }>();
  for (const other of status.devices) {
    const own = other.id === device.id ? null : layoutOfDevice(profile, other);
    if (own?.mode !== "custom" || own.id === layout?.id) continue;
    sources.set(own.id, { layout: own, names: [...(sources.get(own.id)?.names ?? []), other.name] });
  }
  // Every other device of this form with a layout: this one can be set up together with it.
  const partners = status.devices.filter((other) => other.id !== device.id && other.form === device.form && other.layoutId && other.layoutId !== layout?.id && layoutOfDevice(profile, other));
  const unused = (profile.deviceLayouts ?? []).filter((l) => !edit.inUse(l.id));
  const full = (profile.deviceLayouts?.length ?? 0) >= maxDeviceLayouts;
  // The side that is turned to less often is the one that can arrange itself.
  const lesser = otherSide(device.preferredOrientation ?? usualSide(device.form));
  const turns = !shown.orientation || shown.orientation === "auto";

  const unusedPart = unused.length > 0 && <Part title={t("Nicht mehr benutzt")}>
    {full && <p className="device-settings-note">{t("Höchstens 8 Geräte-Layouts sind möglich. Ein ungenutztes Layout lässt sich hier löschen.")}</p>}
    <ul className="device-settings-unused">
      {unused.map((l) => <li key={l.id}>
        <DeviceSign form={l.form} size={26} />
        <span><strong>{l.name}</strong><small>{[formLabel(l.form), l.mode === "custom" ? t("Eigene Anordnung") : pcShows ? t("Wie am PC") : t("Standardseiten")].join(" · ")}</small></span>
        {l.form === device.form
          ? <button type="button" className="secondary-button" aria-label={t("„{name}“ benutzen", { name: l.name })}
            onClick={() => void edit.chooseLayout(l.id, t("„{name}“ benutzt jetzt „{layout}“.", { name: device.name, layout: l.name }))}>{t("Benutzen")}</button>
          : l.mode === "custom" && <button type="button" className="secondary-button" aria-label={t("Seiten von „{name}“ übernehmen", { name: l.name })} onClick={() => copyFrom(l)}>{t("Seiten übernehmen")}</button>}
        <button type="button" className="icon-button" aria-label={t("Layout „{name}“ löschen", { name: l.name })} title={t("Layout löschen")} onClick={() => setDeleting(l)}><Trash2 size={18} aria-hidden="true" /></button>
      </li>)}
    </ul>
  </Part>;

  return <>
    <SharedNote others={others} edit={edit} />
    <ChoiceList<"auto" | "custom"> careful label={t("Welche Seiten zeigt dieses Gerät?")} value={custom ? "custom" : "auto"}
      onChange={(mode) => { if (mode === "custom") makeOwn(device.name); else void backToAuto(); }}
      options={[
        pcShows ? { value: "auto", label: t("Wie am PC"), detail: t("Zeigt die Seiten deines PCs. Neue Widgets erscheinen von selbst.") }
          : { value: "auto", label: t("Standardseiten"), detail: t("Die Seiten, mit denen jedes Gerät anfängt.") },
        { value: "custom", label: t("Eigene Anordnung"), detail: others.length ? t("Eigene Seiten, gemeinsam für {n} Geräte.", { n: others.length + 1 })
          : pcShows ? t("Eigene Seiten nur für dieses Gerät. Dein PC bleibt, wie er ist.") : t("Eigene Seiten nur für dieses Gerät.") },
      ]} />
    {pcShows && <NewFromPc widgets={fresh} onAdd={addNew} onIgnore={ignoreNew} />}
    {custom && turns && (byHand > 0
      ? <Part title={t("Hoch- und Querformat")}>
        <p className="device-settings-note">{byHand === 1 ? t("Auf 1 Seite sind Hoch- und Querformat einzeln geordnet.") : t("Auf {n} Seiten sind Hoch- und Querformat einzeln geordnet.", { n: byHand })}</p>
        <button type="button" className="secondary-button" onClick={() => letSideFollow(lesser)}><WandSparkles size={18} aria-hidden="true" />
          {lesser === "landscape" ? t("Querformat von selbst ordnen") : t("Hochformat von selbst ordnen")}</button>
      </Part>
      : <p className="device-settings-note">{t("Du ordnest eine Ausrichtung, die andere ordnet sich von selbst.")}</p>)}
    {!custom && <HiddenWidgets pages={profile.layouts.standard} hidden={shown.hidden} scopes={device.scopes} pcShows={pcShows}
      grants={{ launch: rightOn(device, "launch"), pcActions: rightOn(device, "pcActions"), pcControl: rightOn(device, "pcControl"),
        discordControl: rightOn(device, "discordControl"), agentApprovals: rightOn(device, "agentApprovals"), files: rightOn(device, "files") }}
      onToggle={(id, hide) => edit.changeLayout((l) => { l.hidden = withHidden(l.hidden, id, hide); })} />}
    {sources.size > 0 && <Part title={t("Seiten übernehmen von")}>
      <div className="device-settings-sources">
        {[...sources.values()].map(({ layout: from, names }) => { const name = names.join(", ");
          return <button key={from.id} type="button" onClick={() => copyFrom(from, name)}><DeviceSign form={from.form} orientation={usualSide(from.form)} size={32} /><strong>{name}</strong></button>; })}
      </div>
      <p className="device-settings-note">{custom ? t("Ersetzt die Seiten hier. Du kannst es rückgängig machen.") : t("Das Gerät bekommt dann eigene Seiten. Du kannst es rückgängig machen.")}</p>
    </Part>}
    {full && unusedPart}
    {(partners.length > 0 || (unusedPart && !full)) && <More>
      {partners.length > 0 && <Part title={t("Gleich wie ein anderes Gerät")}>
        <p className="device-settings-note">{t("Aussehen, Standby und Seiten sind dann immer auf beiden gleich.")}</p>
        <div className="device-settings-partners">
          {partners.map((other) => <button key={other.id} type="button" className="secondary-button"
            onClick={() => void edit.chooseLayout(other.layoutId, t("„{name}“ und „{other}“ sind jetzt gleich eingestellt.", { name: device.name, other: other.name }))}>
            <DeviceSign form={other.form} size={22} />{t("Wie „{name}“", { name: other.name })}</button>)}
        </div>
      </Part>}
      {!full && unusedPart}
    </More>}
    {deleting && <ConfirmDialog title={t("Layout „{name}“ löschen?", { name: deleting.name })} label={t("Löschen")}
      detail={t("Kein Gerät nutzt dieses Layout. Gleich danach lässt es sich noch zurückholen.")}
      onCancel={() => setDeleting(null)} onConfirm={() => { const { id } = deleting; setDeleting(null); edit.deleteLayout(id); }} />}
  </>;
}
