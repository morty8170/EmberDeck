// Settings for themes, own backgrounds (picture, video, slideshow, Wallpaper Engine), fonts and card styles.
import { useEffect, useState, useSyncExternalStore } from "react";
import { particlePreviewEvent } from "./design/interfaceDesign";
import { Download, Film, FolderOpen, Image as ImageIcon, LoaderCircle, Moon, Palette, RotateCcw, Save, Sparkles, Sun, Trash2, Type, Upload, Wallpaper } from "lucide-react";
import { BackgroundArt } from "./Backgrounds";
import { useDeckActions, useProfile } from "./DeckContext";
import { DesignChoice, swatchStyle } from "./DesignChoice";
import { GlassStrengthChoice } from "./GlassStrength";
import { FontPicker } from "./FontPicker";
import { ChoiceChips, Dialog, Toggle } from "./dialogs";
import { uid } from "./profile";
import { sceneCatalog } from "./Scenes";
import { glyphNames, particleNames } from "./ThemeArt";
import { applyScheme, applyStyle, applyTheme, cardStyleLabels, cardStyles, currentValues, findTheme, packValues, presetId, presetTheme, presetThemes, validTheme } from "./themes";
import { available, availablePacks, packById, resolveDecor, seasonal, type ThemePack } from "./themePacks";
import { modeLabels, modes, particleIds, type BackgroundMedia, type Decor, type Mode, type Scheme, type Theme } from "./types";
import { evenRow } from "./evenRow";
import { labels, msg, t } from "./i18n";
import "./locales/en-pc-windows";
import { percent } from "./numberFormat";
import { colorName } from "./colorName";
import { DECOR_IDLE_MINUTES } from "./featureHooks";
import { chooseFullGlass, glassAutoSimple, subscribeGlassQuality } from "./glass";
import { useSystemReducedMotion } from "./systemMotion";
import "./locales/en-settings35";

function ThemeSwatch({ theme }: { theme: Theme }) {
  const v = theme.values;
  const { scheme } = resolveDecor(v.style, v.decor);
  return <span className="theme-swatch" style={{ ...swatchStyle(v), filter: `brightness(${v.backgroundBrightness})` }}>
    {v.backgroundMedia && "url" in v.backgroundMedia && v.backgroundMedia.type !== "video" && !(v.backgroundMedia.type === "wallpaper" && v.backgroundMedia.kind !== "scene")
      ? <img src={v.backgroundMedia.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <BackgroundArt id={v.background} scheme={scheme} />}
    <i style={{ borderRadius: Math.min(v.radius, 14) }} /><b style={{ background: v.accent }} />
  </span>;
}

/** Lets the chosen particles fly over the settings for a moment, so a change can be seen without leaving them. */
export { particlePreviewEvent };
const previewParticles = () => window.dispatchEvent(new Event(particlePreviewEvent));

/** One card per style: its scene in the chosen brightness (going through the themes never changes it), name and two big
 * buttons for light and dark. A theme with a season says until when it is there (`data-season`: the pictures for the documentation
 * leave it out, showcase/capture.showcase.ts). */
function StyleCard({ pack, selected, scheme, onPick }: { pack: ThemePack; selected: boolean; scheme: Scheme; onPick: (scheme: Scheme) => void }) {
  const until = pack.season && t("Bis 6. Januar");
  return <div className={`style-card ${selected ? "selected" : ""}`} data-season={pack.season ? "" : undefined}>
    <button className="style-main" aria-pressed={selected} aria-label={[t("Theme {name}: {tagline}", { name: pack.name, tagline: pack.tagline }), until].filter(Boolean).join(" ")} onClick={() => onPick(scheme)}>
      <span className="style-preview" style={swatchStyle(packValues(pack, scheme))}><BackgroundArt id={pack.scene} scheme={scheme} />
        {selected && <span className="style-badge">{t("Aktiv")}</span>}
      </span>
      <strong>{pack.name}</strong>
      <small className="muted">{pack.tagline}</small>
      {until && <small className="muted">{until}</small>}
    </button>
    <div className="style-schemes" role="group" aria-label={t("{name}: hell oder dunkel", { name: pack.name })}>
      {(["light", "dark"] as const).map((option) => <button key={option} className={selected && scheme === option ? "active" : ""} aria-pressed={selected && scheme === option}
        aria-label={`${pack.name} ${option === "light" ? t("hell") : t("dunkel")}`} onClick={() => onPick(option)}>
        {option === "light" ? <Sun size={18} /> : <Moon size={18} />}{option === "light" ? t("Hell") : t("Dunkel")}</button>)}
    </div>
  </div>;
}

/** Motion is on here but off in Windows, which the interface follows: what that means, and the way to Windows' switch. */
export function WindowsMotionNote() {
  const { run } = useDeckActions(), own = useProfile().settings.reducedMotion, system = useSystemReducedMotion();
  if (own || !system) return null;
  return <div className="info-box">
    <p>{t("In Windows sind die Animationseffekte aus. Deshalb bewegt sich hier nichts: Das Tipp-Feedback leuchtet nur kurz auf, Partikel und Animationen bleiben aus.")}</p>
    <button className="secondary-button" onClick={() => void run("system.open", { name: "effects" })}>{t("Windows-Einstellung öffnen")}</button>
  </div>;
}

/** Everything that can be adjusted on the current style. */
function StyleOptions() {
  const { update } = useDeckActions();
  const profile = useProfile();
  const s = profile.settings;
  const d = resolveDecor(s.style, s.decor);
  const calm = useSystemReducedMotion(), signs = { v: glyphNames[d.pack.glyph] };
  /** What a tap shows right now. */
  const answer = d.feedback === "off" ? t("Aus: kein Feedback") : s.reducedMotion ? t("Aus, solange „Bewegung reduzieren“ an ist")
    : d.feedback === "theme" ? calm ? t("Kurzes Aufleuchten mit {v}", signs) : t("Welle mit {v}", signs) : calm ? t("Kurzes Aufleuchten") : t("Nur die Welle");
  const set = (patch: Partial<Decor>) => update((p) => { p.settings.decor = { ...p.settings.decor, ...patch }; });
  return <>
    <h3>{t("„{name}“ anpassen", { name: d.pack.name })}</h3>
    <div className="field">
      <span className="field-label">{t("Akzentfarbe")}</span>
      <div className="accent-dots" role="radiogroup" aria-label={t("Akzentfarbe")}>
        {[...new Set([d.pack.accent[d.scheme], ...d.pack.accents, ...(s.savedAccents ?? [])])].map((color, index) =>
          <button key={color} role="radio" aria-checked={s.accent === color} aria-label={t("Akzent {n}: {name}", { n: index + 1, name: colorName(color) })} className={s.accent === color ? "active" : ""}
            style={{ "--dot": color } as React.CSSProperties} onClick={() => update((p) => { p.settings.accent = color; })} />)}
        <label className="accent-own" title={t("Eigene Farbe")}><input type="color" value={s.accent} aria-label={t("Eigene Akzentfarbe")}
          onChange={(e) => { const color = e.target.value; update((p) => { p.settings.accent = color; }); }} /></label>
      </div>
      <div className="button-row">
        {!(s.savedAccents ?? []).includes(s.accent) && ![d.pack.accent[d.scheme], ...d.pack.accents].includes(s.accent) &&
          <button className="secondary-button accent-save" onClick={() => update((p) => { p.settings.savedAccents = [...(p.settings.savedAccents ?? []), p.settings.accent].slice(-12); })}>
            <Save size={16} />{t("Farbe merken")}</button>}
        {(s.savedAccents ?? []).includes(s.accent) &&
          <button className="secondary-button accent-save" onClick={() => update((p) => { p.settings.savedAccents = (p.settings.savedAccents ?? []).filter((c) => c !== p.settings.accent); if (!p.settings.savedAccents.length) delete p.settings.savedAccents; })}>
            <Trash2 size={16} />{t("Gemerkte Farbe entfernen")}</button>}
      </div>
      <small className="muted">{t("Auf hellen Themes wird eine sehr helle Farbe automatisch so weit abgedunkelt, dass Text lesbar bleibt.")}</small>
    </div>
    <div className="field">
      <span className="field-label">{t("Bild im Hintergrund")}</span>
      <div className="scene-picker" role="radiogroup" aria-label={t("Bild im Hintergrund")}>
        {(Object.keys(sceneCatalog) as (keyof typeof sceneCatalog)[]).filter((id) => available({ background: id })).map((id) =>
          <button key={id} role="radio" aria-checked={!s.backgroundMedia && s.background === id} className={!s.backgroundMedia && s.background === id ? "active" : ""}
            data-season={seasonal({ background: id }) ? "" : undefined}
            onClick={() => { update((p) => { p.settings.background = id; p.settings.backgroundMedia = null; }); }}>
            <span className="scene-thumb" style={swatchStyle(currentValues(s))}><BackgroundArt id={id} scheme={d.scheme} /></span>
            <span>{sceneCatalog[id].name}{id === d.pack.scene && <small> {" "}{t("· passt")}</small>}</span>
          </button>)}
      </div>
      <small className="muted">{t("Weitere Motive, eigene Bilder, Videos und Wallpaper Engine unter „Hintergründe“.")}</small>
    </div>
    <p className="muted">{t("Partikel fliegen über das Dashboard (★ = passend zum Theme). Nach jeder Auswahl fliegen sie kurz über dieses Fenster, damit du die Wirkung siehst.")}</p>
    <ChoiceChips label={t("Partikel")} value={d.particles} columns={4} options={particleIds.map((id) => [id, particleNames[id] + (id === d.pack.particles ? " ★" : "")] as const)}
      onChange={(particles) => { set({ particles }); previewParticles(); }} />
    <ChoiceChips label={t("Menge")} value={d.amount} columns={3} options={[[1, t("Wenig")], [2, t("Mittel")], [3, t("Viel")]] as const} onChange={(amount) => { set({ amount }); previewParticles(); }} />
    <ChoiceChips label={t("Animationen")} value={d.motion} columns={3} options={[[1, t("Ruhig")], [2, t("Sanft")], [3, t("Lebendig")]] as const} onChange={(motion) => { set({ motion }); previewParticles(); }} />
    <ChoiceChips label={t("Tipp-Feedback")} value={d.feedback} columns={3} options={[["theme", t("Mit Theme-Symbolen")], ["ripple", t("Nur Welle")], ["off", t("Aus")]] as const}
      onChange={(feedback) => set({ feedback })} />
    <button className="feedback-test">
      <span>{t("Hier tippen zum Ausprobieren")}</span>
      <small>{answer}</small>
    </button>
    <WindowsMotionNote />
    {d.pack.mascot && <Toggle label={t("Maskottchen neben der Leiste")} detail={t("Kleine Figuren links und rechts der Menüleiste, ohne Bedienelemente zu verdecken.")}
      checked={d.mascot} onChange={(mascot) => set({ mascot })} />}
    {d.pack.id !== "ember" && <Toggle label={t("Verzierung der Karten")} detail={t("Zum Beispiel Nähte, Schnee, HUD-Ecken oder Pfoten auf Karten, Leiste und Fenstern.")}
      checked={d.cardDecor} onChange={(cardDecor) => set({ cardDecor })} />}
    <div className="theme-actions">
      <button className="secondary-button" onClick={() => update((p) => applyStyle(p.settings, d.pack.id, d.scheme))}><RotateCcw size={18} />{t("„{name}“ zurücksetzen", { name: d.pack.name })}</button>
    </div>
    {/* On by default: particles, animations and feedback chosen above only show once the motion is switched on. */}
    {profile.settings.reducedMotion && <div className="info-box">
      <p>{t("„Bewegung reduzieren“ ist an: Partikel, Feedback und Animationen bleiben aus.")}</p>
      <button className="secondary-button" onClick={() => update((p) => { p.settings.reducedMotion = false; })}>{t("Bewegung einschalten")}</button>
    </div>}
    {!profile.settings.reducedMotion && !calm && <p className="muted">{t("Die Bewegung pausiert von selbst im Akkubetrieb, nach {minutes} Minuten ohne Eingabe am PC, während ein Spiel läuft und solange das Fenster verborgen ist. „Bewegung reduzieren“ (Darstellung) spart dauerhaft: Mit Demodaten gemessen braucht die Oberfläche dann etwa {share} der Rechenzeit.", { minutes: DECOR_IDLE_MINUTES, share: t("ein Achtel") })}</p>}
    <GlassQualityNote />
  </>;
}

/** Simple glass chosen automatically on a slow PC (glass.ts), with the way back to the full glass. */
function GlassQualityNote() {
  const simple = useSyncExternalStore(subscribeGlassQuality, glassAutoSimple);
  if (!simple) return null;
  return <div className="info-box">
    <p>{t("Einfaches Glas: Auf diesem PC blieb die Bildrate mit der Lichtbrechung der Karten niedrig. Die Karten nutzen deshalb eine einfache Unschärfe.")}</p>
    <button className="secondary-button" onClick={chooseFullGlass}>{t("Volles Glas verwenden")}</button>
  </div>;
}

/** Theme editor: an own look on top of the chosen preset. Off = the preset's colours; every colour can be reset. */
function ColorEditor() {
  const { update } = useDeckActions();
  const profile = useProfile();
  const c = profile.settings.colors;
  const on = !!c?.enabled;
  const set = (patch: Partial<NonNullable<typeof c>>) => update((p) => { p.settings.colors = { enabled: true, ...p.settings.colors, ...patch }; });
  const clear = (key: "card" | "window" | "particles" | "hue" | "chroma") => update((p) => { if (p.settings.colors) delete p.settings.colors[key]; });
  const color = (key: "card" | "window" | "particles", label: string, detail: string, fallback: string) =>
    <div className="color-row">
      <label className="color-pick"><input type="color" value={c?.[key] ?? fallback} aria-label={label} onChange={(e) => set({ [key]: e.target.value })} />
        <span className="color-dot" style={{ background: c?.[key] ?? "transparent" }} /></label>
      <span><strong>{label}</strong><small>{c?.[key] ? c[key] : detail}</small></span>
      {c?.[key] && <button className="icon-button small" aria-label={t("{name} zurücksetzen", { name: label })} onClick={() => clear(key)}><RotateCcw size={16} /></button>}
    </div>;
  return <>
    <h3>{t("Eigenes Theme")}</h3>
    <p className="muted">{t("Eigene Farben über dem gewählten Theme: für Karten, Fenster und Leiste, die Partikel und den Farbton der ganzen Oberfläche. Ausgeschaltet gelten wieder die Farben des Themes; mit „Aktuelles Design speichern“ wird daraus ein eigenes Theme.")}</p>
    <Toggle label={t("Eigene Farben verwenden")} checked={on} onChange={(enabled) => update((p) => { p.settings.colors = { ...p.settings.colors, enabled }; })} />
    {on && <div className="color-editor">
      {color("card", t("Kartenfarbe"), t("Wie Theme"), "#2a2430")}
      {color("window", t("Fenster und Leiste"), t("Wie Theme"), "#1d1a20")}
      {color("particles", t("Partikelfarbe"), t("Wie Theme"), profile.settings.accent)}
      <label className="field range-field">{t("Farbton der Oberfläche")}{": "}{c?.hue === undefined ? t("Wie Theme") : `${Math.round(c.hue)}°`}
        <input type="range" min={0} max={360} value={c?.hue ?? 30} className="hue-range" onChange={(e) => set({ hue: Number(e.target.value) })} /></label>
      <label className="field range-field">{t("Farbstärke")}{": "}{c?.chroma === undefined ? t("Wie Theme") : percent(c.chroma / .3 * 100, 0)}
        <input type="range" min={0} max={30} value={Math.round((c?.chroma ?? .04) * 100)} onChange={(e) => set({ chroma: Number(e.target.value) / 100 })} /></label>
      {(c?.hue !== undefined || c?.chroma !== undefined) && <button className="secondary-button" onClick={() => { clear("hue"); clear("chroma"); }}><RotateCcw size={16} />{t("Farbton wie Theme")}</button>}
    </div>}
  </>;
}


/** "Theme je Ansicht": one view's own theme. A built-in one comes in the brightness this row (else the whole app) has, and
 * the two buttons change only that. */
function ViewTheme({ mode, scheme }: { mode: Mode; scheme: Scheme }) {
  const { update } = useDeckActions();
  const s = useProfile().settings;
  const id = s.modeThemes?.[mode] ?? "";
  const theme = findTheme(s, id), style = theme?.values.style;
  const shown = theme ? resolveDecor(style, theme.values.decor).scheme : scheme;
  const view = modeLabels[mode];
  const set = (next: string) => update((p) => {
    const themes = { ...(p.settings.modeThemes ?? {}) };
    if (next) themes[mode] = next; else delete themes[mode];
    p.settings.modeThemes = themes;
  });
  return <div className="mode-theme-row" role="group" aria-label={view}>
    <span aria-hidden="true">{view}</span>
    <select value={id} aria-label={view} onChange={(e) => set(e.target.value)}>
      <option value="">{mode === "standard" ? t("Normale Einstellungen") : t("Wie Start")}</option>
      {presetThemes.filter((preset) => available(preset.values)).map((preset) => <option key={preset.id} value={presetId(preset.values.style!, shown)}>{preset.name}</option>)}
      {(s.themes ?? []).filter((own) => available(own.values)).map((own) => <option key={own.id} value={own.id}>{own.name}</option>)}
    </select>
    {style && presetTheme(id) && <div className="mode-theme-schemes" role="group" aria-label={t("{name}: hell oder dunkel", { name: theme.name })}>
      {(["light", "dark"] as const).map((option) => <button key={option} className={shown === option ? "active" : ""} aria-pressed={shown === option}
        aria-label={`${theme.name} ${option === "light" ? t("hell") : t("dunkel")}`} title={option === "light" ? t("Hell") : t("Dunkel")} onClick={() => set(presetId(style, option))}>
        {option === "light" ? <Sun size={18} /> : <Moon size={18} />}</button>)}
    </div>}
  </div>;
}

/** Style gallery, adjustments, saving the current look, per-view themes, import/export and the automatic accent. */
export function ThemeSettings({ mode }: { mode: Mode }) {
  const { update, run, toast, fileDone } = useDeckActions();
  const profile = useProfile();
  const s = profile.settings;
  const [name, setName] = useState("");
  const current = JSON.stringify(currentValues(s));
  const own = s.themes ?? [];
  // One made from a theme whose season is over waits for the next one: not shown, never deleted.
  const there = own.filter((theme) => available(theme.values));
  const activeId = own.find((t) => JSON.stringify({ ...currentValues(s), ...t.values }) === current)?.id;
  const activeStyle = s.style ?? "ember";
  const { scheme } = resolveDecor(s.style, s.decor);
  const save = () => {
    const title = name.trim() || t("Mein Theme {number}", { number: own.length + 1 });
    if (own.length >= 30) return toast(t("Höchstens 30 eigene Themes."));
    update((p) => { p.settings.themes = [...(p.settings.themes ?? []), { id: uid(), name: title.slice(0, 60), values: currentValues(p.settings) }]; });
    setName(""); toast(t("„{title}“ gespeichert.", { title: title }));
  };
  // An own theme can be taken back: it goes at once, and the message offers Undo (also for the views that used it).
  const remove = (id: string) => {
    const index = own.findIndex((x) => x.id === id);
    if (index < 0) return;
    const theme = structuredClone(own[index]);
    const views = modes.filter((m) => s.modeThemes?.[m] === id);
    update((p) => {
      p.settings.themes = (p.settings.themes ?? []).filter((t) => t.id !== id);
      for (const m of modes) if (p.settings.modeThemes?.[m] === id) delete p.settings.modeThemes[m];
    });
    toast(t("Theme „{name}“ gelöscht.", { name: theme.name }), { label: t("Rückgängig"), run: () => update((p) => {
      const list = [...(p.settings.themes ?? [])];
      if (list.some((x) => x.id === id)) return;
      list.splice(Math.min(index, list.length), 0, theme);
      p.settings.themes = list;
      if (views.length) p.settings.modeThemes = { ...p.settings.modeThemes, ...Object.fromEntries(views.map((m) => [m, id])) };
    }) });
  };
  const importTheme = async () => {
    const read = await run("theme.import");
    if (!read) return;
    const candidate = { ...(read.data as Theme), id: uid() }, valid = validTheme(candidate);
    if (valid) update((p) => { p.settings.themes = [...(p.settings.themes ?? []), candidate].slice(-30); });
    fileDone(read.file);
    if (!valid) return toast(t("Diese Datei ist kein gültiges EmberDeck-Theme."));
    toast(available(candidate.values) ? t("„{name}“ importiert.", { name: candidate.name })
      : t("„{name}“ ist importiert und erscheint hier ab dem 1. Dezember.", { name: candidate.name }));
  };
  const viewTheme = findTheme(s, s.modeThemes?.[mode]);
  return <>
    {viewTheme && <p className="info-box">{t("Diese Ansicht nutzt das Theme „{name}“. Änderungen unten gelten für alle Ansichten ohne eigenes Theme.", { name: viewTheme.name })}</p>}
    <DesignChoice />
    {s.interfaceDesign === "glass" && <GlassStrengthChoice />}
    <h3>Themes</h3>
    <p className="muted">{t("Jedes Theme verändert das ganze Programm: Farben, Hintergrundbild, Maskottchen, Partikel, Tipp-Feedback und die Verzierung von Karten, Leiste und Fenstern. Hell oder Dunkel bleibt dabei, wie du es gewählt hast.")}</p>
    <div className="style-gallery">
      {availablePacks().map((pack) => <StyleCard key={pack.id} pack={pack} selected={activeStyle === pack.id} scheme={scheme}
        onPick={(picked) => {
          if (activeStyle === pack.id) update((p) => applyScheme(p.settings, picked));
          else update((p) => applyStyle(p.settings, pack.id, picked));
        }} />)}
    </div>
    <div className="section-divider" />
    <StyleOptions />
    <div className="section-divider" />
    <ColorEditor />
    <div className="section-divider" />
    <h3>{t("Eigene Themes")}</h3>
    <p className="muted">{t("Speichert das aktuelle Theme mit allen Anpassungen (Farbe, Bild, Partikel, Schriften, Kartenstil …).")}</p>
    {there.length > 0 && <div className="theme-gallery">
      {there.map((theme) => <div key={theme.id} className={`theme-choice ${activeId === theme.id ? "selected" : ""}`}>
        <button className="theme-apply" aria-label={t("Theme {name} anwenden", { name: theme.name })} aria-pressed={activeId === theme.id}
          onClick={() => update((p) => applyTheme(p.settings, theme.values))} style={{ display: "contents" }}>
          <ThemeSwatch theme={theme} />
          <strong>{theme.name}</strong>
          <small>{theme.values.style ? packById(theme.values.style).name : t("Eigenes Theme")}</small>
        </button>
        <div className="theme-own-actions">
          <button className="icon-button small" aria-label={t("{name} exportieren", { name: theme.name })} onClick={() => void run("theme.export", theme)}><Download size={16} /></button>
          <button className="icon-button small" aria-label={t("{name} löschen", { name: theme.name })} onClick={() => remove(theme.id)}><Trash2 size={16} /></button>
        </div>
      </div>)}
    </div>}
    <div className="theme-actions">
      <input value={name} maxLength={60} placeholder={t("Name für dein Theme")} onChange={(e) => setName(e.target.value)} aria-label={t("Name für dein Theme")} />
      <button className="primary-button" onClick={save}><Save size={18} />{t("Aktuelles Design speichern")}</button>
      <button className="secondary-button" onClick={() => void importTheme()}><Upload size={18} />{t("Theme importieren")}</button>
    </div>
    <div className="section-divider" />
    <h3>{t("Theme je Ansicht")}</h3>
    <p className="muted">{t("Zum Beispiel Gaming in Neon-Horizont und Standby in Sternennacht. „Wie Start“ nutzt die normalen Einstellungen.")}</p>
    <div className="mode-theme-list">
      {modes.map((m) => <ViewTheme key={m} mode={m} scheme={scheme} />)}
    </div>
    <div className="section-divider" />
    <Toggle label={t("Akzentfarbe automatisch")} detail={t("Übernimmt die Farbe des Albumcovers, solange Musik läuft, sonst die des laufenden Spiels.")}
      checked={s.autoAccent ?? false} onChange={(v) => update((p) => { p.settings.autoAccent = v; })} />
  </>;
}

/** Card style for all cards and the interface/clock fonts (installed Windows fonts). */
export function LookSettings() {
  const { update, run } = useDeckActions();
  const profile = useProfile();
  const s = profile.settings;
  const [picker, setPicker] = useState<"fontFamily" | "clockFont" | null>(null);
  return <>
    <ChoiceChips label={t("Kartenstil")} value={s.cardStyle ?? "glass"} columns={4} options={cardStyles.map((c) => [c, cardStyleLabels[c]] as const)}
      onChange={(cardStyle) => update((p) => { p.settings.cardStyle = cardStyle; })} />
    <p className="muted">{t("Gilt für alle Karten. Einzelne Widgets können unter „Layout anpassen“ einen eigenen Stil bekommen.")}</p>
    <h3>{t("Schriften")}</h3>
    <div className="theme-actions">
      <button className="secondary-button" onClick={() => setPicker("fontFamily")}><Type size={18} />{t("Oberfläche:")}{" "}{s.fontFamily ?? t("Segoe UI Variable")}</button>
      <button className="secondary-button" onClick={() => setPicker("clockFont")}><Type size={18} />{t("Uhr:")}{" "}{s.clockFont ?? t("wie Oberfläche")}</button>
    </div>
    {picker && <FontPicker which={picker} run={run} value={s[picker]} onClose={() => setPicker(null)}
      onPick={(font) => { update((p) => { if (font) p.settings[picker] = font; else delete p.settings[picker]; }); setPicker(null); }} />}
  </>;
}

export type WallpaperItem = { id: string; kind: "video" | "web" | "scene"; title: string; preview: string | null; url: string; online?: boolean };
const kindLabel = labels({ video: msg("Video"), web: msg("Web"), scene: msg("Szene") });

/** Where the background comes from: motif, picture, video, slideshow folder or Wallpaper Engine. */
export function BackgroundSources() {
  const { update, run, toast } = useDeckActions();
  const profile = useProfile();
  const media = profile.settings.backgroundMedia ?? null;
  const [browser, setBrowser] = useState(false);
  const set = (next: BackgroundMedia | null) => update((p) => { p.settings.backgroundMedia = next; });
  const pick = async (kind: "image" | "video") => { const result = await run("background.pick", { kind }); if (result) set(result); };
  const folder = async () => { const result = await run("background.pickFolder"); if (result) set(result); };
  const source = media?.type ?? "art";
  return <>
    <h3>{t("Quelle")}</h3>
    <div className="media-sources even-row" style={evenRow([t("Motiv"), t("Bild / GIF"), t("Video"), t("Diashow-Ordner"), "Wallpaper Engine"], 3)}>
      <button className={source === "art" ? "primary-button" : "secondary-button"} onClick={() => set(null)}><Palette size={18} />{t("Motiv")}</button>
      <button className={source === "image" ? "primary-button" : "secondary-button"} onClick={() => void pick("image")}><ImageIcon size={18} />{t("Bild / GIF")}</button>
      <button className={source === "video" ? "primary-button" : "secondary-button"} onClick={() => void pick("video")}><Film size={18} />{t("Video")}</button>
      <button className={source === "folder" ? "primary-button" : "secondary-button"} onClick={() => void folder()}><FolderOpen size={18} />{t("Diashow-Ordner")}</button>
      <button className={source === "wallpaper" ? "primary-button" : "secondary-button"} onClick={() => setBrowser(true)}><Wallpaper size={18} />Wallpaper Engine</button>
    </div>
    {media && <p className="muted">{t("Aktuell:")}{" "}{media.type === "wallpaper" ? `Wallpaper Engine · ${media.name} (${kindLabel[media.kind]})` : media.type === "folder" ? t("Diashow aus „{name}“", { name: media.name }) : media.name}.
      {" "}{t("Fehlt die Datei, erscheint das gewählte Motiv.")}</p>}
    {media?.type === "folder" && <ChoiceChips label={t("Bild wechseln alle")} value={media.seconds} columns={5}
      options={[[15, "15 s"], [60, "1 min"], [300, "5 min"], [900, "15 min"], [3600, "1 h"]] as const}
      onChange={(seconds) => set({ ...media, seconds })} />}
    {media?.type === "wallpaper" && media.kind === "scene" && <p className="info-box">{t("Szenen kann nur Wallpaper Engine selbst abspielen. EmberDeck zeigt ihr Vorschaubild (oft animiert). Video- und Web-Hintergründe laufen vollständig.")}</p>}
    {media?.type === "wallpaper" && media.kind === "web" && <WallpaperOnline id={media.id} />}
    {browser && <WallpaperBrowser selected={media?.type === "wallpaper" ? media.id : undefined} onClose={() => setBrowser(false)}
      onPick={(item) => { set({ type: "wallpaper", id: item.id, kind: item.kind, url: item.url, name: item.title.slice(0, 200) }); setBrowser(false); toast(t("„{title}“ ist dein Hintergrund.", { title: item.title })); }} />}
  </>;
}

/** Web wallpapers may not reach the internet or the local network by default (host CSP); this lifts it for one
 * wallpaper that needs online data (weather, news …). Applies the next time the wallpaper loads. */
function WallpaperOnline({ id }: { id: string }) {
  const { run, toast } = useDeckActions();
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    void run("wallpaper.list").then((d) => { if (active) setOnline(d?.items.find((i) => i.id === id)?.online ?? false); });
    return () => { active = false; };
  }, [run, id]);
  if (online === null) return null;
  return <>
    <label className="check-row"><input type="checkbox" checked={online} onChange={async (e) => {
      const allowed = e.target.checked;
      const r = await run("wallpaper.online", { id, allowed });
      if (r) { setOnline(r.online); toast(t("Gilt ab dem nächsten Laden des Hintergrunds.")); }
    }} />{t("Online-Zugriff für diesen Web-Hintergrund erlauben")}</label>
    <p className="muted">{t("Sonst dürfen Web-Hintergründe keine Daten aus dem Internet oder deinem Netzwerk abrufen (Abrufe, WebSockets, fremde Bilder). Nur für Hintergründe einschalten, die z. B. Wetter oder Nachrichten zeigen und denen du vertraust.")}</p>
  </>;
}

function WallpaperBrowser({ selected, onPick, onClose }: { selected?: string; onPick: (item: WallpaperItem) => void; onClose: () => void }) {
  const { run } = useDeckActions();
  const [data, setData] = useState<{ available: boolean; items: WallpaperItem[] } | null>(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<"all" | WallpaperItem["kind"]>("all");
  useEffect(() => { void run("wallpaper.list").then((d) => setData(d ?? { available: false, items: [] })); }, [run]);
  const items = (data?.items ?? []).filter((i) => (kind === "all" || i.kind === kind) && i.title.toLowerCase().includes(search.toLowerCase()));
  return <Dialog icon={<ImageIcon size={24} />} title="Wallpaper Engine" subtitle={t("Deine abonnierten Hintergründe aus dem Steam Workshop und deine eigenen Wallpaper-Engine-Projekte.")} onClose={onClose} wide>
    {data === null ? <p className="muted"><LoaderCircle className="spin" size={15} /> {" "}{t("Hintergründe werden gelesen …")}</p>
      : !data.available ? <p className="info-box">{t("Wallpaper Engine bzw. sein Workshop-Ordner wurde nicht gefunden.")}</p>
      : <>
        <div className="wallpaper-filter">
          <input value={search} placeholder={t("Suchen …")} onChange={(e) => setSearch(e.target.value)} aria-label={t("Hintergrund suchen")} />
          <ChoiceChips label={t("Art")} value={kind} columns={4} options={[["all", t("Alle")], ["video", t("Video")], ["web", t("Web")], ["scene", t("Szene")]] as const} onChange={setKind} />
        </div>
        <p className="muted"><Sparkles size={14} /> {" "}{t("Video und Web laufen live; bei Szenen zeigt EmberDeck das Vorschaubild.")}</p>
        <div className="wallpaper-grid">
          {items.map((item) => <button key={item.id} className={`wallpaper-item ${selected === item.id ? "selected" : ""}`} aria-label={`${item.title} (${kindLabel[item.kind]})`} onClick={() => onPick(item)}>
            {item.preview ? <img src={item.preview} alt="" loading="lazy" draggable={false} /> : <Wallpaper size={28} />}
            <em>{kindLabel[item.kind]}</em><span>{item.title}</span>
          </button>)}
        </div>
        {!items.length && <p className="muted">{t("Keine Treffer.")}</p>}
      </>}
  </Dialog>;
}
