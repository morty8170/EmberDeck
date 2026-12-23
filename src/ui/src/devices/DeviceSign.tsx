// A small drawn phone or tablet, upright or turned, in the colour of the text around it: the sign of a device wherever one
// is chosen (the bar of "Handy & Tablet", the devices to take pages from, the pairing, the settings). General shapes only.
import type { RemoteDeviceInfo } from "../commands";
import type { PreviewOrientation } from "../preview/deviceSizes";
import type { DeviceKind } from "./deviceKind";

/** What tells the kinds apart at this size: the corners, how wide the camera at the top is (a pill or a hole; 0: none) and
 * the home bar. One that is only known as a phone or a tablet has nothing of a platform. */
const shapes: Readonly<Record<DeviceKind, { phone: boolean; corner: number; camera: number; bar: boolean }>> = {
  "phone": { phone: true, corner: 10, camera: 0, bar: true },
  "tablet": { phone: false, corner: 8, camera: 0, bar: true },
  "iphone": { phone: true, corner: 13, camera: 13, bar: true },
  "ipad": { phone: false, corner: 11, camera: 0, bar: true },
  "android-phone": { phone: true, corner: 6, camera: 4.5, bar: false },
  "android-tablet": { phone: false, corner: 5, camera: 4.5, bar: false },
};

/** `kind`: what the device is (deviceKind.ts); without it only its form. `size`: the length of its long side in px; from
 * 40 px on it shows a few cards instead of one. `label`: what it says to screen readers; without one nothing. */
export function DeviceSign({ form, kind = form, orientation = "portrait", size = 30, label }: {
  form: RemoteDeviceInfo["form"]; kind?: DeviceKind; orientation?: PreviewOrientation; size?: number; label?: string | null;
}) {
  const { phone, corner, camera, bar } = shapes[kind], upright = orientation === "portrait", small = size < 40;
  const long = 80, short = phone ? 40 : 58;
  const [w, h] = upright ? [short, long] : [long, short];
  // The outline keeps about the same width on screen at every size.
  const line = (80 / size) * (phone ? 1.7 : 1.5), inner = phone ? 9 : 10, half = (w - 2 * inner - 5) / 2;
  // The cards begin below the camera; a turned phone has no room for the wide one.
  const eye = line + 5, top = camera ? eye + 6.5 : small ? 13 : 12, rest = upright ? 19 : h - top - 33;
  return <svg className="device-sign" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} width={(w / 80) * size} height={(h / 80) * size} viewBox={`0 0 ${w} ${h}`} fill="currentColor">
    <rect x={line / 2} y={line / 2} width={w - line} height={h - line} rx={corner} fill="none" stroke="currentColor" strokeWidth={line} />
    {camera > 0 && <rect x={(w - camera) / 2} y={eye - 2.25} width={camera} height={4.5} rx={2.25} />}
    {small ? <rect x={inner + 2} y={top} width={w - 2 * inner - 4} height={h * .3 - (camera ? 3 : 0)} rx={4} opacity={.42} /> : <>
      <rect x={inner} y={top} width={half} height={14} rx={3.5} opacity={.5} />
      <rect x={w - inner - half} y={top} width={half} height={14} rx={3.5} opacity={.5} />
      {rest > 0 && <rect x={inner} y={top + 19} width={w - 2 * inner} height={rest} rx={3.5} opacity={.28} />}
    </>}
    {bar && <rect x={w / 2 - 6} y={h - line - 7} width={12} height={3} rx={1.5} />}
  </svg>;
}
