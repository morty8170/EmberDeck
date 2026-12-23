// The phone or tablet drawn around the live preview's screen (PreviewFrame.tsx): places from bezel.ts, materials from
// bezel.css, CSS only. Purely decorative: every drawn part is hidden from assistive technology, the screen (children:
// the preview frame) keeps its own name. The drawing is scaled as a whole from its top left corner; the frame inside
// keeps its size and is neither turned nor moved by anything but the rim, so the stage still finds the widget under a finger
// (devices/studio/stageFrame.ts reads the frame's own box).
import type { CSSProperties, ReactNode } from "react";
import type { BezelGeometry, Rect } from "./bezel";
import "./bezel.css";

const place = ({ x, y, width, height }: Rect): CSSProperties => ({ left: x, top: y, width, height });

export function DeviceBezel({ geometry: g, scale, children }: { geometry: BezelGeometry; scale: number; children: ReactNode }) {
  // One screen pixel at this scale, for the fine light edge (bezel.css).
  const hair = scale > 0 ? 1 / scale : 1, { around, screenRadius } = g;
  // Between a browser's bars the page has no round corners of its own: the whole screen's cut it and the bars alike.
  const corners: CSSProperties = g.strips.length
    ? { overflow: "visible", clipPath: `inset(${-around.top}px ${-around.right}px ${-around.bottom}px ${-around.left}px round ${screenRadius}px)` } : { borderRadius: screenRadius };
  return <div className={`preview-bezel bezel-${g.look} bezel-${g.form}`} data-orientation={g.orientation}
    style={{ width: g.width, height: g.height, transform: `scale(${scale})`, "--bezel-hair": `${hair}px`, "--bezel-unit": g.unit } as CSSProperties}>
    {g.buttons.map((button, index) => <span key={index} className={`bezel-button bezel-button-${button.edge}`} aria-hidden="true" style={place(button)} />)}
    <div className="bezel-body" aria-hidden="true" style={{ ...place(g.body), borderRadius: g.bodyRadius }}>
      <div className="bezel-glass" style={{ inset: g.band, borderRadius: g.bodyRadius - g.band }} />
    </div>
    {g.hinge.map((end, index) => <span key={index} className="bezel-hinge" aria-hidden="true" style={place(end)} />)}
    {g.camera && <span className="bezel-camera" aria-hidden="true" style={place(g.camera)} />}
    {g.home && <span className="bezel-home" aria-hidden="true" style={place(g.home)} />}
    <div className="bezel-screen" style={{ ...place(g.screen), ...corners }}>
      {children}
      {g.strips.map((strip) => <span key={strip.edge} className="bezel-strip" data-edge={strip.edge} data-field={strip.field || undefined} aria-hidden="true" style={place(strip)} />)}
      {g.cutout && <span className={`cutout-${g.cutout.shape}`} data-edge={g.cutout.edge} aria-hidden="true" style={place(g.cutout)} />}
      {g.bar && <span className="bezel-bar" aria-hidden="true" style={place(g.bar)} />}
    </div>
  </div>;
}
