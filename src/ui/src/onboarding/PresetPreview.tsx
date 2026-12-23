// Live preview of dashboard pages with the real widgets: the same WidgetGrid and widgets as the dashboard,
// at the dashboard's real size, scaled down to the box and inert (no taps, no focus). Theme changes apply
// immediately because the preview inherits the app's theme variables.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useProfile } from "../DeckContext";
import { useOrientation, WidgetGrid } from "../Grid";
import { widgetCatalog } from "../profile";
import type { Page } from "../types";
import { portraitLayout } from "../portrait";
import { WidgetIcon } from "../widgets";
import { presetPages, type Capability, type DashboardPreset } from "./presets";
import { evenRow } from "../evenRow";
import { t } from "../i18n";

const noop = () => undefined;

/** Size of the real dashboard area (window minus dock), so the preview lays out exactly like it will. */
function useDashboardSize() {
  const read = () => ({ w: Math.max(640, window.innerWidth - 28), h: Math.max(360, window.innerHeight - 96) });
  const [size, setSize] = useState(read);
  useEffect(() => { const on = () => setSize(read()); window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); }, []);
  return size;
}

export function LivePreview({ pages, label }: { pages: Page[]; label: string }) {
  const profile = useProfile();
  const box = useRef<HTMLDivElement>(null);
  const windowSize = useDashboardSize();
  // A forced orientation that differs from this window (portrait chosen while the setup runs in landscape, for a
  // panel that is rotated later) is previewed in its own shape.
  const orientation = useOrientation(profile.settings.orientation);
  const turned = (orientation === "portrait") !== (windowSize.h > windowSize.w * 1.05);
  const size = turned ? { w: windowSize.h, h: windowSize.w } : windowSize;
  const [fit, setFit] = useState({ scale: .5, x: 0, y: 0 });
  const [index, setIndex] = useState(0);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    // Whole dashboard visible, centred in the box.
    const measure = () => {
      const scale = Math.min(el.clientWidth / size.w, el.clientHeight / size.h);
      setFit({ scale, x: (el.clientWidth - size.w * scale) / 2, y: (el.clientHeight - size.h * scale) / 2 });
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(el);
    return () => observer.disconnect();
  }, [size.w, size.h]);
  useEffect(() => setIndex(0), [pages]);
  const page = pages[Math.min(index, pages.length - 1)];
  return <figure className="live-preview" aria-label={label}>
    <div ref={box} className="live-preview-box">
      <div className="live-preview-stage" inert style={{ width: size.w, height: size.h, transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.scale})` }}>
        {page.widgets.length
          ? <WidgetGrid key={`${page.id}:${orientation}`} page={page} editing={false} gap={profile.settings.gap} columns={profile.settings.columns} orientation={orientation} onLayout={noop} onConfigure={noop} onOpenWidget={noop} />
          : <div className="live-preview-empty"><strong>{t("Leere Fläche")}</strong><span>{t("Du fügst Widgets selbst hinzu.")}</span></div>}
      </div>
    </div>
    {pages.length > 1 && <div className="live-preview-pages even-row" role="group" aria-label={t("Vorschau-Seiten")} style={evenRow(pages.map((p) => p.name))}>
      {pages.map((p, i) => <button key={p.id} className={i === index ? "active" : ""} aria-pressed={i === index} onClick={() => setIndex(i)}>{p.name}</button>)}
    </div>}
  </figure>;
}

/** Pages of a preset for the preview, rebuilt only when the preset or the available integrations change. */
export function usePresetPages(preset: DashboardPreset | undefined, caps: Set<Capability>) {
  const key = [...caps].sort().join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => preset ? presetPages(preset, caps) : [], [preset, key]);
}

/** Small schematic of a preset's first page, drawn from its data (positions, widget icons). */
export function PresetSketch({ preset }: { preset: DashboardPreset }) {
  const profile = useProfile();
  const portrait = useOrientation(profile.settings.orientation) === "portrait";
  const slots = preset.pages[0];
  // In portrait the sketch shows the automatic portrait arrangement the page will get.
  const places = portrait ? portraitLayout(slots.map((slot, i) => ({ id: String(i), kind: slot.kind, x: slot.x, y: slot.y, w: slot.w, h: slot.h, config: {} }))) : null;
  return <span className={`preset-sketch ${portrait ? "portrait" : ""}`} aria-hidden="true">
    {slots.length ? slots.map((slot, i) => {
      const place = places ? places.get(String(i)) : slot;
      return place && <i key={i} style={{ gridColumn: `${place.x + 1} / span ${place.w}`, gridRow: `${place.y + 1} / span ${place.h}` }} title={widgetCatalog[slot.kind].name}>
        <WidgetIcon kind={slot.kind} />
      </i>;
    }) : <em />}
  </span>;
}
