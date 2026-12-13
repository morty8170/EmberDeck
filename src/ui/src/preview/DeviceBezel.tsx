// The phone or tablet drawn around the live preview's screen (PreviewFrame.tsx): places from bezel.ts, materials from
// bezel.css, CSS only. Purely decorative: every drawn part is hidden from assistive technology, the screen (children:
// the preview frame) keeps its own name. The drawing is scaled as a whole from its top left corner; the frame inside
// keeps its size and is neither turned nor moved by anything but the rim, so a tap still finds the widget under it
// (devices/previewPick.ts reads the frame's own box).
import type { CSSProperties, ReactNode } from "react";
import type { BezelGeometry, Rect } from "./bezel";
import "./bezel.css";

const place = ({ x, y, width, height }: Rect): CSSProperties => ({ left: x, top: y, width, height });

export function DeviceBezel({ geometry: g, scale, children }: { geometry: BezelGeometry; scale: number; children: ReactNode }) {
  // One screen pixel at this scale, for the fine light edge (bezel.css).
  const hair = scale > 0 ? 1 / scale : 1;
  return <div className={`preview-bezel bezel-${g.look} bezel-${g.form}`} data-orientation={g.orientation}
    style={{ width: g.width, height: g.height, transform: `scale(${scale})`, "--bezel-hair": `${hair}px` } as CSSProperties}>
    {g.buttons.map((button, index) => <span key={index} className={`bezel-button bezel-button-${button.edge}`} aria-hidden="true" style={place(button)} />)}
    <div className="bezel-body" aria-hidden="true" style={{ ...place(g.body), borderRadius: g.bodyRadius }}>
      <div className="bezel-glass" style={{ inset: g.band, borderRadius: g.bodyRadius - g.band }} />
    </div>
    {g.camera && <span className="bezel-camera" aria-hidden="true" style={place(g.camera)} />}
    <div className="bezel-screen" style={{ ...place(g.screen), borderRadius: g.screenRadius }}>
      {children}
      {g.cutout && <span className={`cutout-${g.cutout.shape}`} aria-hidden="true" style={place(g.cutout)} />}
      {g.bar && <span className="bezel-bar" aria-hidden="true" style={place(g.bar)} />}
    </div>
  </div>;
}
