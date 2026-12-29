// The hardware card's own options (WidgetSettings.tsx): what it shows and how, its threshold and the choice of sensors. In a file
// of its own that loads the first time such a card's settings open.
import { useState } from "react";
import { RotateCcw, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { isVramLoad } from "../hardware";
import { t } from "../i18n";
import { num, withUnit } from "../numberFormat";
import { sensorDisplaySeconds, sensorDisplaySteps } from "../sensorDisplay";
import { hostRole } from "../transport";
import type { WidgetConfig } from "../types";
import { ChoiceChips, Stepper, Toggle } from "./controls";
import { Fold, LongList } from "./WidgetSettings";

interface OptionsProps { draft: WidgetConfig; setDraft: (next: WidgetConfig) => void }

export function SensorLook({ draft, setDraft }: OptionsProps) {
  const { toast, run } = useDeckActions(), hasVram = useSnapshot((s) => s.sensors.some(({ id }) => isVramLoad(id)));
  const resetRange = async () => { if (await run("sensors.resetRange", {})) toast(t("Min/Max beginnt neu mit den aktuellen Werten.")); };
  return <>
    <ChoiceChips label={t("Darstellung")} value={draft.display ?? "bars"}
      options={[["bars", t("Werte & Balken")], ["numbers", t("Zahlenwerte")], ["graph", t("Verlauf")]] as const}
      onChange={(display) => setDraft({ ...draft, display })} />
    <Toggle label={t("Modellnamen zeigen")} detail={t("Bei wenig Platz werden die Namen gekürzt. Ohne Modellnamen siehst du CPU, GPU und RAM.")}
      checked={draft.hardwareNames ?? true} onChange={(hardwareNames) => setDraft({ ...draft, hardwareNames: hardwareNames ? undefined : false })} />
    {/* Sensors chosen by hand are all the card shows. */}
    {!draft.sensorIds?.length && <Toggle label={t("Grafikspeicher (VRAM) zeigen")} disabled={!hasVram}
      detail={hasVram ? t("Als vierter Wert, sobald die Karte groß genug ist.") : t("Dieser PC meldet keinen eigenen Grafikspeicher.")}
      checked={draft.showVram ?? false} onChange={(showVram) => setDraft({ ...draft, showVram: showVram || undefined })} />}
    <Toggle label={t("Min/Max-Temperatur zeigen")} detail={t("Tiefst- und Höchstwerte seit dem Start von EmberDeck.")}
      checked={draft.showRange ?? false} onChange={(showRange) => setDraft({ ...draft, showRange: showRange || undefined })} />
    {draft.showRange && hostRole() === "panel" && <button className="secondary-button sensor-range-reset" onClick={() => void resetRange()}>
      <RotateCcw size={16} />{t("Min/Max zurücksetzen")}</button>}
    <ChoiceChips label={t("Anzeige alle")} value={sensorDisplaySeconds(draft.pollSeconds)}
      options={sensorDisplaySteps.map((s) => [s, `${s} s`] as const)}
      onChange={(pollSeconds) => setDraft({ ...draft, pollSeconds })} />
    <p className="muted">{t("Die Anzeige folgt dem gewählten Intervall. Messung bei sichtbarer Sensorkarte etwa alle 2 Sekunden, sonst alle 15 Sekunden. Kurze Spitzen können dann fehlen.")}</p>
  </>;
}

/** `short`: beside the device, where the long list begins with the first few (LongList). */
export function SensorChoice({ draft, setDraft, short }: OptionsProps & { short: boolean }) {
  const sensors = useSnapshot((s) => s.sensors), [search, setSearch] = useState("");
  return <>
    <Fold icon={<TriangleAlert size={20} />} title={t("Warnschwelle für % und °C") + " · " + (draft.warning == null ? t("Aus") : draft.warning)}>
      <div className="form-row">
        <Stepper label={t("Warnschwelle für % und °C")} value={draft.warning} min={0} max={200} step={5} offLabel={t("Aus")} start={80}
          onChange={(warning) => setDraft({ ...draft, warning })} />
      </div>
    </Fold>
    <Fold icon={<SlidersHorizontal size={20} />} title={t("Sensoren auswählen")}>
      <label className="field">
        {t("Sensoren auswählen")}<input
          placeholder={t("Suchen, z. B. GPU")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <p className="muted">
        {t("Ohne Auswahl: CPU, GPU und RAM. Sensoren ohne Messwert bleiben als „Nicht verfügbar“ sichtbar.")}</p>
      <LongList className="sensor-picker" short={short} chosen={(sensor) => !!draft.sensorIds?.includes(sensor.id)}
        items={sensors.filter((s) => `${t(s.group)} ${t(s.name)}`.toLowerCase().includes(search.toLowerCase()))}>
          {(sensor) => (
            <label key={sensor.id} className="check-row">
              <input
                type="checkbox"
                checked={draft.sensorIds?.includes(sensor.id) ?? false}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sensorIds: e.target.checked
                      ? [...(draft.sensorIds ?? []), sensor.id]
                      : (draft.sensorIds ?? []).filter(
                          (id) => id !== sensor.id,
                        ),
                  })
                }
              />
              <span>
                <strong>{t(sensor.name)}</strong>
                <small>{t(sensor.group)}</small>
              </span>
              {/* Without administrator rights many CPU clock and core sensors have no value, and a resting drive has none: say why instead of "—". */}
              {sensor.value === null ? <span className="muted" title={t("Gerade kein Wert. Manche Sensoren brauchen Administratorrechte oder den EmberDeck-Dienst; ruhende Laufwerke weckt EmberDeck nicht auf.")}>{t("kein Wert")}</span>
                : <span>{withUnit(num(sensor.value, 1), sensor.unit)}</span>}
            </label>
          )}
      </LongList>
    </Fold>
  </>;
}
