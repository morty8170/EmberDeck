// The QR code for pairing a phone or tablet (setup, device center). Encoded by the zero-dependency library "qr" and
// drawn here as one SVG path: no markup from outside, nothing for the CSP to allow. Always dark modules on white with a
// quiet zone of four modules, whatever the theme, so every phone camera reads it.
import encodeQR from "qr";
import { useMemo } from "react";

/** The code's modules with a quiet zone of four, or null when the value does not fit into a QR code. */
export function qrModules(value: string): boolean[][] | null {
  try { return encodeQR(value, "raw", { ecc: "medium", border: 4 }); }
  catch { return null; }
}

/** The dark modules as one path: one rectangle per run of dark modules in a row. */
export function qrPath(modules: readonly (readonly boolean[])[]): string {
  let d = "";
  modules.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      const start = x;
      while (x + 1 < row.length && row[x + 1]) x++;
      const run = x - start + 1;
      d += `M${start} ${y}h${run}v1h-${run}z`;
    }
  });
  return d;
}

export function PairingQr({ value, size = 240, label }: { value: string; size?: number; label: string }) {
  const modules = useMemo(() => qrModules(value), [value]);
  // A value that does not fit shows nothing rather than a code that cannot be read.
  if (!modules) return null;
  const side = modules.length;
  return <svg className="pairing-qr" role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${side} ${side}`} shapeRendering="crispEdges">
    <rect width={side} height={side} fill="#fff" />
    <path d={qrPath(modules)} fill="#000" />
  </svg>;
}
