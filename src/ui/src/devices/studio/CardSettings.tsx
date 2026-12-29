// "Einstellen": the settings of the chosen card, in the left column where the shelf was a moment ago. They are the ones of
// the PC's dialog (WidgetOptionsPanel), without place and size: those belong to the device and the bar below it. Every
// change shows on the device at once. Another card chosen there brings its settings here; what was typed just before still
// reaches the card it was meant for.
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, Settings2 } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../../DeckContext";
import { presenceFrom, presenceKey, setupState } from "../../dialogs/librarySetup";
import { WidgetOptionsPanel } from "../../dialogs/WidgetSettings";
import { t } from "../../i18n";
import { openSettingsTab } from "../../IntegrationGuide";
import { widgetCatalog } from "../../profile";
import type { Widget, WidgetConfig } from "../../types";
import { controlModeOf } from "../../widgets/direct/controlStyle";
import { widgetName } from "../HiddenWidgets";
import { widgetOf } from "../layout/model";
import { useStudio } from "./contract";
import { OnlyOnPc, titledThere } from "./OnlyOnPc";
import { useStudioRoomContext } from "./store";
import { WrittenContent } from "./WrittenContent";
import "./shelf.css";

/** All of `to` in place of what `config` holds now. */
function replaceConfig(config: WidgetConfig, to: WidgetConfig) {
  for (const key of Object.keys(config) as (keyof WidgetConfig)[]) delete config[key];
  Object.assign(config, structuredClone(to));
}

/** What has to be set up before the card can show something, or what it can use, with the way there. It goes as soon as that
 * is connected. Steam friends have the same line in their own settings (IntegrationStatusLine). */
function SetupLine({ widget: { kind, config } }: { widget: Widget }) {
  const { run } = useDeckActions(), presence = presenceFrom(useSnapshot(presenceKey), useProfile().settings), id = useId();
  // Missing covers of games need a key that only the PC knows about: asked for at first, and when the focus is back from there.
  const games = kind === "game", [covers, setCovers] = useState(true);
  const ask = useCallback(() => { if (games) void run("settings.read").then((read) => { const state = read?.integrations.games; setCovers(!state || (state.steamGridDb && !state.invalidKey)); }); }, [games, run]);
  useEffect(ask, [ask]);
  const found = kind === "friends" || (games && covers) ? null : setupState(kind, config, presence), { needs } = widgetCatalog[kind];
  if (!found) return null;
  return <p className="integration-line">
    <span id={id}>{found.setup.missing ? t(found.setup.missing(config)) : needs && t("Optional: {what}", { what: needs })}</span>
    <button type="button" className="text-button" aria-describedby={id} onFocus={ask} onClick={() => openSettingsTab(found.setup.tab)}><Settings2 size={15} aria-hidden="true" />{t("Einrichten")}</button>
  </p>;
}

export function CardSettings() {
  const studio = useStudio(), buttons = controlModeOf(useStudioRoomContext().layout) === "buttons", id = studio.configuring, widget = id === null ? undefined : widgetOf(studio.set, id);
  const root = useRef<HTMLElement>(null), open = !!widget;
  // Opened with the keyboard or a tap: the focus comes along, and goes back where it was once this closes.
  useEffect(() => {
    if (!open) return;
    const from = document.activeElement as HTMLElement | null;
    root.current?.focus({ preventScroll: true });
    return () => { if (from?.isConnected && (!document.activeElement || document.activeElement === document.body)) from.focus({ preventScroll: true }); };
  }, [open]);
  if (!widget) return null;
  const name = widgetName(widget), kind = widgetCatalog[widget.kind].name, device = { buttons, titled: buttons || titledThere(widget.kind) }, back = () => studio.configure(null);
  // Not for a window of its own that a setting opened over this one (it closes itself).
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || !root.current?.contains(event.target as Node)) return;
    event.stopPropagation();
    back();
  };
  return <section ref={root} className="studio-ui card-settings" aria-label={t("{name} einstellen", { name })} tabIndex={-1} onKeyDown={onKeyDown}>
    <header>
      <button type="button" className="card-settings-back" aria-label={t("Zurück")} title={t("Zurück")} onClick={back}><ArrowLeft size={21} aria-hidden="true" /></button>
      <span><h2>{name}</h2>{name !== kind && <small>{kind}</small>}</span>
    </header>
    <WidgetOptionsPanel key={widget.id} widget={widget} phone={studio.device.form === "phone"} device={device} lead={<><SetupLine widget={widget} /><WrittenContent widget={widget} /></>}
      tail={<OnlyOnPc widget={widget} device={device} />} write={(config) => studio.changeConfig(widget.id, (now) => replaceConfig(now, config))} />
  </section>;
}
