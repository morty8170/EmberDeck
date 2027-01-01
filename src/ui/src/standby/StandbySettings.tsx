// Einstellungen → Feste Seiten → Standby (0.34): the template as tiles with live previews (the real page with the real
// widgets and data, scaled and inert, as the setup's preset previews), "Anpassen" (the layout editor on the Standby
// page), the background, the album cover, the slow drift, and when Standby comes and with what (the same switches as
// under Automatische Modi). "Klassisch" keeps its four switches of before.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Moon, Pencil } from "lucide-react";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { ChoiceChips, Stepper, Toggle } from "../dialogs/controls";
import { WidgetGrid } from "../Grid";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { modeRules } from "../modes";
import { PhotoPicker } from "../PhotoFrame";
import { useRadioGroup } from "../radioGroup";
import { resolveOrientation } from "../portrait";
import type { Page, PageOptions } from "../types";
import { inkOnAccent, readableAccent } from "../color";
import { PanelStandby, StandbyBackdrop, StandbyPhotoHint } from "./lazyStandby";
import { nowhere } from "./standbyNav";
import "./standbyStage.css";
import { paletteVars, resolveDecor } from "../themePacks";
import { appearanceFor } from "../themes";
import { defaultStandbyBackground, editStandbyEvent, standbyIsDark, standbyOf, standbyPhotoIntervals, standbySurface, standbyTemplateLooks, type StandbyBackground, type StandbyLook, type StandbyTemplate, type StandbyTemplateId } from "./standbyDesign";
import { applyStandbyTemplate, standbyCapKeys, standbyCaps, standbyTemplateIds, standbyTemplateInfo, templatePage, type StandbyCaps } from "./standbyTemplates";
import { standbyPages } from "./standbyTarget";
import "./standbySettings.css";

const noop = () => undefined;

/** The size of the dashboard area (window without the menu bar), so a preview lays out exactly as the view will. */
function useStageSize() {
  const read = () => ({ w: Math.max(640, window.innerWidth - 28), h: Math.max(360, window.innerHeight - 96) });
  const [size, setSize] = useState(read);
  useEffect(() => { const on = () => setSize(read()); window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); }, []);
  return size;
}

/** A live preview mounts once its tile has been in view (the section is far down the page; nothing loads before). */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver !== "function");
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setSeen(true); });
    observer.observe(el);
    return () => observer.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

const paletteNames = ["--tc-nc", "--tc-nh", "--tc-sc", "--tc-la", "--tc-lb", "--tc-lc", "--tc-ld", "--tc-ml", "--tc-hl", "--tc-hc", "--tc-hh", "--tc-ha"];
/** On black or photos the view takes the dark palette of its theme (App: useThemeVars with forceDark). The settings
 * around a preview follow the theme of the moment, perhaps a light one: the preview gets the dark palette as its own
 * variables (a missing one: the stylesheet as written), with the person's own hue and saturation, as the view would. */
function useDarkPalette(dark: boolean) {
  const settings = useProfile().settings;
  return useMemo(() => {
    if (!dark) return undefined;
    const look = appearanceFor(settings, "standby");
    const vars: Record<string, string> = Object.fromEntries(paletteNames.map((name) => [name, "initial"]));
    Object.assign(vars, paletteVars(resolveDecor(look.style, look.decor).pack, "dark"));
    const own = settings.colors?.enabled ? settings.colors : undefined;
    if (own?.hue !== undefined) vars["--tc-nh"] = String(own.hue);
    if (own?.chroma !== undefined) vars["--tc-nc"] = String(own.chroma);
    // A light theme darkens its accent; on the dark ground it is the readable one of a dark theme.
    vars["--accent"] = readableAccent(look.accent, "dark");
    vars["--accent-ink"] = inkOnAccent(vars["--accent"]);
    return vars as CSSProperties;
  }, [dark, settings]);
}

/** One Standby as it would show: its background and its page (or the classic view), at the dashboard's size, scaled into
 * the tile, inert. The same parts as the view itself, so a preview never shows anything the view would not. */
export function StandbyPreview({ look, page }: { look: StandbyLook; page: Page | null }) {
  const profile = useProfile();
  const size = useStageSize();
  const dark = useDarkPalette(standbyIsDark(look));
  const surface = standbySurface(look.background);
  const [box, seen] = useSeen<HTMLSpanElement>();
  const [scale, setScale] = useState(0.2);
  const portrait = resolveOrientation(profile.settings.orientation, size.w, size.h) === "portrait";
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setScale(Math.min(el.clientWidth / size.w, el.clientHeight / size.h) || 0.2);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [box, size.w, size.h]);
  return <span ref={box} className="standby-thumb" aria-hidden="true" style={{ aspectRatio: `${size.w} / ${size.h}` }}>
    {seen && <span className={`standby-thumb-stage ${surface}${dark ? " dark-island" : ""}`} inert
      style={{ ...dark, width: size.w, height: size.h, transform: `scale(${scale})` } as CSSProperties}>
      {look.background !== "theme" || look.cover ? <StandbyBackdrop look={look} reducedTransparency={profile.settings.reducedTransparency} /> : <span className="standby-thumb-theme" />}
      {look.template === "classic" || !page ? <PanelStandby nav={nowhere} onOpen={noop} onRequest={noop} />
        : <WidgetGrid page={page} editing={false} gap={profile.settings.gap} columns={24} orientation={portrait ? "portrait" : "landscape"} onLayout={noop} onConfigure={noop} onOpenWidget={noop} />}
      {/* As the view. */}
      {look.background === "photo" && !look.photoSource && look.template !== "classic" && page && <StandbyPhotoHint />}
    </span>}
  </span>;
}

/** The look a template gets when it is chosen (its background and drift; the person's photos and cover stay). */
const lookOf = (id: StandbyTemplateId, current: StandbyLook): StandbyLook => ({ ...current, template: id, background: standbyTemplateLooks[id].background, drift: standbyTemplateLooks[id].drift });

function TemplatePicker({ look, caps, options, current, onChoose }: {
  look: StandbyLook; caps: StandbyCaps; options: PageOptions; current: Page | null; onChoose: (id: StandbyTemplateId) => void;
}) {
  const capsKey = `${caps.weather}|${caps.calendar}`;
  // The pages of the templates not chosen, made once per set of integrations (fresh ids, never saved from here).
  const pages = useMemo(() => Object.fromEntries(standbyTemplateIds.map((id) => [id, templatePage(id, caps, options)])) as Record<StandbyTemplateId, Page>,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [capsKey, options.standbySeconds, options.standbyWeather, options.standbyCalendar, options.standbyStatus]);
  const ids: StandbyTemplate[] = look.template === "custom" ? ["custom", ...standbyTemplateIds] : [...standbyTemplateIds];
  const radios = useRadioGroup(ids, look.template, { careful: true });
  const label = t("Standby-Vorlage");
  return <div className="field">
    <span className="field-label">{label}</span>
    <div className="standby-templates" data-tour="standby-templates" role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown}>
      {ids.map((id, index) => {
        const chosen = id === look.template;
        const info = id === "custom" ? { name: t("Eigene Anpassung"), detail: t("Deine eigene Standby-Seite.") } : standbyTemplateInfo[id];
        const oled = id !== "custom" && standbyTemplateLooks[id].oled;
        const shownLook = chosen ? look : lookOf(id as StandbyTemplateId, look);
        const page = chosen ? current : id === "custom" ? current : pages[id as StandbyTemplateId];
        return <button key={id} role="radio" aria-checked={chosen} tabIndex={radios.tabIndex(index)} className={`standby-template${chosen ? " active" : ""}`}
          aria-label={oled ? `${info.name} · ${t("OLED-schonend")}` : info.name} aria-describedby={`standby-template-${id}`}
          onClick={() => { if (!chosen && id !== "custom") onChoose(id as StandbyTemplateId); }}>
          <StandbyPreview look={shownLook} page={page} />
          <span className="standby-template-text">
            <strong>{info.name}</strong>
            <small id={`standby-template-${id}`}>{info.detail}</small>
            {oled && <span className="standby-oled"><Moon size={13} aria-hidden="true" />{t("OLED-schonend")}</span>}
          </span>
        </button>;
      })}
    </div>
  </div>;
}

export function StandbySettings() {
  const { update, toast } = useDeckActions();
  const profile = useProfile();
  const snapshot = useSnapshotOf(...standbyCapKeys);
  const caps = standbyCaps(snapshot, profile.settings);
  const look = standbyOf(profile.settings);
  const options = profile.settings.pages ?? {};
  const rules = modeRules(profile.settings);
  const current = look.template === "classic" ? null : standbyPages(profile.layouts.standby)[0] ?? null;
  const setPages = (patch: Partial<PageOptions>) => update((p) => { p.settings.pages = { ...(p.settings.pages ?? {}), ...patch }; });
  const setLook = (patch: Partial<StandbyLook>) => update((p) => {
    const next = { ...(p.settings.standby ?? { template: "classic" as const }), ...patch };
    // Defaults are not written: a Standby without own choices stays without any.
    if (next.background === defaultStandbyBackground(next.template)) delete next.background;
    if (!next.cover) delete next.cover;
    if (!next.drift) delete next.drift;
    p.settings.standby = next;
  });
  const choose = (id: StandbyTemplateId) => {
    // Choosing replaces an own page: it can be taken back from the message (DESIGN_SYSTEM.md, "Bestätigungen").
    const before = { standby: structuredClone(profile.settings.standby), page: structuredClone(profile.layouts.standby) };
    update((p) => applyStandbyTemplate(p, id, caps));
    if (look.template === "custom") toast(t("Deine angepasste Standby-Seite wurde ersetzt."), { label: t("Rückgängig"), run: () => update((p) => {
      if (before.standby) p.settings.standby = before.standby; else delete p.settings.standby;
      p.layouts.standby = before.page;
    }) });
  };
  const standbyRule = profile.settings.autoMode && !rules.disabled.includes("standby");
  return <>
    <h3 className="standby-heading">Standby</h3>
    <p className="muted">{t("Was das Panel zeigt, während du nicht am PC bist. Eine Vorlage wählen und nach Wunsch anpassen: Widgets hinzufügen, verschieben, Größe ändern.")}</p>
    <TemplatePicker look={look} caps={caps} options={options} current={current} onChoose={choose} />
    <div className="standby-edit">
      <button className="secondary-button" onClick={() => window.dispatchEvent(new CustomEvent(editStandbyEvent))}><Pencil size={18} aria-hidden="true" />{t("Anpassen")}</button>
      <small className="muted">{look.template === "classic"
        ? t("Öffnet die Standby-Seite im Layout-Editor, mit denselben Teilen als Widgets.")
        : t("Öffnet die Standby-Seite im Layout-Editor. Jedes Widget lässt sich hinzufügen.")}</small>
    </div>
    {look.template === "classic" && <>
      <span className="field-label">{t("Klassisch zeigt")}</span>
      <Toggle label={t("Sekunden an der Uhr")} checked={options.standbySeconds ?? false} onChange={(v) => setPages({ standbySeconds: v })} />
      <Toggle label={t("Wetter")} detail={!caps.weather ? t("Standort in den Einstellungen wählen.") : undefined} checked={options.standbyWeather ?? true} onChange={(v) => setPages({ standbyWeather: v })} />
      <Toggle label={t("Termine")} checked={options.standbyCalendar ?? true} onChange={(v) => setPages({ standbyCalendar: v })} />
      <Toggle label={t("Status (Meldungen, Musik, Gespräch)")} checked={options.standbyStatus ?? true} onChange={(v) => setPages({ standbyStatus: v })} />
    </>}
    <ChoiceChips<StandbyBackground> label={t("Hintergrund im Standby")} value={look.background} columns={look.template === "classic" ? 3 : 4}
      options={[...(look.template === "classic" ? [] : [["theme", t("Wie Theme")] as const]), ["black", t("Schwarz")], ["gradient", t("Farbverlauf")], ["photo", t("Fotos")]]}
      onChange={(background) => setLook({ background })} />
    {look.background === "photo" && <div className="field standby-photos">
      <span className="field-label">{t("Fotos für den Standby")}</span>
      <p className="muted">{look.photoSource ? t("„{name}“ · die Bilder bleiben, wo sie sind.", { name: look.photoSource.name }) : t("Noch keine Fotos gewählt. Bis dahin bleibt der Hintergrund schwarz.")}</p>
      <PhotoPicker compact onPicked={(photoSource) => setLook({ photoSource })} />
      <ChoiceChips<number> label={t("Wechsel alle")} value={look.photoSeconds} columns={4}
        options={(standbyPhotoIntervals as readonly number[]).includes(look.photoSeconds) ? standbyPhotoIntervals.map((s) => [s, intervalLabel(s)] as const)
          : [...standbyPhotoIntervals, look.photoSeconds].sort((a, b) => a - b).map((s) => [s, intervalLabel(s)] as const)}
        onChange={(photoSeconds) => setLook({ photoSeconds })} />
    </div>}
    <Toggle label={t("Albumcover bei Musik")} detail={t("Solange Musik läuft, liegt ihr Cover unscharf hinter allem. Mit „Transparenz reduzieren“ nur seine Farbe.")}
      checked={look.cover} onChange={(cover) => setLook({ cover })} />
    <Toggle label={t("Langsam wandern")} detail={t("Der ganze Inhalt wandert über die Minuten ein Stück, zusätzlich zur Pixelverschiebung. Schont OLED-Bildschirme.")}
      checked={look.drift} onChange={(drift) => setLook({ drift })} />
    <p className="muted">{t("Pixelverschiebung und die dunklen, warmen Farben am Abend (22 bis 7 Uhr) laufen im Standby immer.")}</p>
    <h4 className="editor-label">{t("Wann Standby kommt")}</h4>
    {standbyRule ? <Stepper label={t("Nach Inaktivität")} unit="min" value={Math.round(profile.settings.standbyAfter / 60)} min={1} max={240}
      onChange={(minutes) => update((p) => { p.settings.standbyAfter = Math.min(86400, Math.max(60, (minutes ?? 10) * 60)); })} />
      : <div className="info-box standby-auto-off">
        <span>{t("Standby kommt von selbst nur mit „Ansicht automatisch wechseln“ und eingeschalteter Standby-Regel. Bis dahin wählst du ihn unter „Ansichten“.")}</span>
        <button className="secondary-button" onClick={() => openSettingsTab("automation")}>{t("Automatische Modi öffnen")}</button>
      </div>}
    {standbyRule && <Toggle label={t("Auch OLED-Schutz einschalten")} checked={rules.standbyOled}
      onChange={(standbyOled) => update((p) => { p.settings.modeRules = { ...modeRules(p.settings), standbyOled }; })}
      detail={t("Schwärzt nach der Inaktivität zusätzlich den anderen Bildschirm, wie die OLED-Kachel. Nicht, solange Musik oder ein Video läuft, ein Spiel oder eine andere Vollbild-App offen ist oder die Gaming-, Medien- oder Discord-Ansicht zutrifft. Jede Eingabe beendet ihn.")} />}
  </>;
}

const intervalLabel = (seconds: number) => seconds === 30 ? t("30 Sekunden") : seconds === 60 ? t("1 Minute") : seconds === 300 ? t("5 Minuten")
  : seconds === 900 ? t("15 Minuten") : t("{n} s", { n: seconds });
