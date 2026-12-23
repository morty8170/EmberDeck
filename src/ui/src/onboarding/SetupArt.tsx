// The setup's pictures: a PC, a small screen beside it, a phone, a tablet, how they find each other, and what a device may
// do. Drawn from the same calm cards as the device pictures of "Handy & Tablet", in the interface's colours: what a choice
// is about lights up in the accent once it is chosen (styles/setup-device.css). Each kind of device has the shape and the
// camera the live preview draws for it (preview/bezel.ts). Decoration only – the words beside a picture say the same, so it
// is hidden from screen readers.
import { Check, Eye, Pointer, SlidersHorizontal, Sun, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { displayOf } from "../devices/displayOf";
import type { RightsLevel } from "../devices/RightsPart";
import { bezelGeometry } from "../preview/bezel";
import { deviceSizes } from "../preview/deviceSizes";
import type { SetupDeviceKind, Usage } from "../types";
import { isAndroid } from "./state";

interface Box { x: number; y: number; w: number; h: number }
/** Which cards of a screen light up: all of them, only some, or none. */
type Lit = "all" | "some" | "none";
type Cell = readonly [col: number, row: number, cols: number, rows: number];
/** A dashboard as cards: turned in 12 × 6 cells, upright in 6 × 12. */
const turned: readonly Cell[] = [[0, 0, 5, 3], [5, 0, 3, 3], [8, 0, 4, 6], [0, 3, 8, 3]];
const upright: readonly Cell[] = [[0, 0, 6, 3], [0, 3, 3, 3], [3, 3, 3, 3], [0, 6, 6, 4], [0, 10, 3, 2], [3, 10, 3, 2]];

function Cards({ x, y, w, h, lit = "all" }: Box & { lit?: Lit }) {
  const [cells, cols, rows] = w > h ? [turned, 12, 6] as const : [upright, 6, 12] as const, gap = Math.min(w, h) * .055;
  return <>{cells.map(([col, row, wide, high], i) => <rect key={i} className={lit === "none" || (lit === "some" && i % 3) ? "art-card" : i ? "art-card lit" : "art-card lit first"}
    x={x + col * w / cols + gap / 2} y={y + row * h / rows + gap / 2} width={wide * w / cols - gap} height={high * h / rows - gap} rx={Math.min(w, h) * .055} />)}</>;
}

/** The PC's own monitor: always calm, it is not what the choice is about. `bottom`: the ground it stands on. */
function Pc({ x, w, bottom }: { x: number; w: number; bottom: number }) {
  const h = w * .6, y = bottom - 13 - h, middle = x + w / 2;
  return <g>
    <path className="art-stand" d={`M${middle} ${y + h}V${bottom - 1}M${middle - w * .17} ${bottom - 1}H${middle + w * .17}`} />
    <rect className="art-body" x={x} y={y} width={w} height={h} rx={6} />
    <rect className="art-card" x={x + 7} y={y + 7} width={w * .52} height={h - 14} rx={3} />
    <rect className="art-card" x={x + 10 + w * .52} y={y + 7} width={w * .48 - 17} height={h * .3} rx={3} />
  </g>;
}
/** A small screen beside the PC. */
function Panel({ x, w, bottom }: { x: number; w: number; bottom: number }) {
  const h = w * .6, y = bottom - 7 - h, middle = x + w / 2;
  return <g>
    <path className="art-stand" d={`M${middle} ${y + h}V${bottom - 1}M${middle - w * .2} ${bottom - 1}H${middle + w * .2}`} />
    <rect className="art-body" x={x} y={y} width={w} height={h} rx={5.5} />
    <Cards x={x + 4.5} y={y + 4.5} w={w - 9} h={h - 9} />
  </g>;
}
/** What a device looks like, for a height of 1: a phone upright, a tablet turned. `camera`: in the screen (a pill, a hole) or
 * in the rim (above, or at the left end). */
interface Shape { phone: boolean; wide: number; round: number; camera: "pill" | "hole" | "above" | "left" | null }
/** Any phone and any tablet. The installer draws the same ones (src/EmberDeck.Setup/SetupArt.cs). */
const anyPhone: Shape = { phone: true, wide: .49, round: .115, camera: "pill" }, anyTablet: Shape = { phone: false, wide: 1.36, round: .085, camera: null };
/** A kind of device as the live preview draws it; its corners rounder than life, so they show in a small picture. */
function shapeOf(kind: SetupDeviceKind | undefined): Shape {
  if (!kind) return anyPhone;
  const size = deviceSizes[displayOf(null, kind).typical], phone = size.form === "phone";
  const { body, bodyRadius, cutout, camera } = bezelGeometry(size, phone ? "portrait" : "landscape");
  return { phone, wide: body.width / body.height, round: 1.5 * bodyRadius / body.height,
    camera: cutout ? cutout.shape === "pill" ? "pill" : "hole" : camera && (camera.y > body.height / 4 ? "left" : "above") };
}
/** A device with what is on its screen: its cards, or `children` for that area. */
function Device({ shape: { phone, wide, round, camera }, x, y, h, lit, children }: { shape: Shape; x: number; y: number; h: number; lit?: Lit; children?: (screen: Box) => ReactNode }) {
  const w = h * wide, rim = phone ? h * .055 : h * .068, top = phone ? h * .105 : rim;
  const screen = { x: x + rim, y: y + top, w: w - 2 * rim, h: h - top - rim };
  return <g>
    <rect className="art-body" x={x} y={y} width={w} height={h} rx={h * round} />
    {camera === "pill" ? <rect className="art-mark" x={x + w * .36} y={y + h * .043} width={w * .28} height={h * .033} rx={h * .0165} />
      : camera && <circle className="art-mark" cx={camera === "left" ? x + rim / 2 : x + w / 2} cy={camera === "left" ? y + h / 2 : y + (camera === "hole" ? h * .058 : rim / 2)} r={h * (phone ? .018 : .016)} />}
    {children ? children(screen) : <Cards {...screen} lit={lit} />}
  </g>;
}
/** A round sign on the edge of a picture. */
function Badge({ icon: Icon, x, y, r, tone }: { icon: LucideIcon; x: number; y: number; r: number; tone?: "ok" | "missing" }) {
  return <g className="art-badge" data-tone={tone}>
    <circle cx={x} cy={y} r={r} />
    <Icon x={x - r * .56} y={y - r * .56} width={r * 1.12} height={r * 1.12} strokeWidth={2.4} />
  </g>;
}
/** What goes from the PC to a device through the air: arcs from `x` on. */
function Waves({ x, y }: { x: number; y: number }) {
  return <>{[7, 14, 21].map((r) => <path key={r} className="art-link" d={`M${x + r * .72} ${y - r * .7}A${r} ${r} 0 0 1 ${x + r * .72} ${y + r * .7}`} />)}</>;
}
const Picture = ({ box, children }: { box: string; children: ReactNode }) => <svg className="setup-art" viewBox={box} aria-hidden="true" focusable="false">{children}</svg>;

/** "Wie möchtest du EmberDeck nutzen?": where the dashboard is. The installer has the same three pictures (SetupArt.cs). */
export function UsageArt({ usage }: { usage: Usage }) {
  return <Picture box="0 0 240 118">
    {usage === "panel" && <><Pc x={14} w={118} bottom={112} /><Panel x={146} w={80} bottom={112} /></>}
    {usage === "devices" && <><Device shape={anyTablet} x={42} y={30} h={82} /><Device shape={anyPhone} x={168} y={24} h={88} /></>}
    {usage === "both" && <><Pc x={5} w={98} bottom={112} /><Panel x={113} w={72} bottom={112} /><Device shape={anyPhone} x={197} y={34} h={78} /></>}
  </Picture>;
}

/** "Welches Gerät?": the device and how it finds the PC – an Android phone or tablet over the cable first, an iPhone or
 * iPad through the air. */
export function WayArt({ kind }: { kind: SetupDeviceKind }) {
  const android = isAndroid(kind), shape = shapeOf(kind), tablet = !shape.phone;
  const pc = tablet ? 84 : 98, end = (tablet ? 6 : 26) + pc, x = tablet ? 129 : 170, h = tablet ? Math.min(76, 107 / shape.wide) : 84;
  // The cable's plug sits in the middle of the device's lower edge.
  const plug = x + h * shape.wide / 2;
  return <Picture box="0 0 240 118">
    <Pc x={end - pc} w={pc} bottom={108} />
    {android ? <>
      <path className="art-link" d={`M${end + 5} 74C${end + 24} 74 ${end + 8} 114 ${end + 30} 114H${plug - 7.5}C${plug} 114 ${plug} 112 ${plug} 108`} />
      <rect className="art-plug" x={end} y={69} width={8} height={10} rx={2} />
      <rect className="art-plug" x={plug - 4.5} y={100} width={9} height={8} rx={2} />
    </> : <Waves x={end + (tablet ? 8 : 9)} y={tablet ? 66 : 60} />}
    <Device shape={shape} x={x} y={android ? 100 - h : 108 - h} h={h} />
  </Picture>;
}

/** The home network: whether the PC and the device find each other. */
export function NetworkArt({ ready, kind }: { ready: boolean; kind?: SetupDeviceKind }) {
  const shape = shapeOf(kind), tablet = !shape.phone, pc = tablet ? 82 : 92, air = pc + 15, h = tablet ? Math.min(66, 92 / shape.wide) : 82;
  return <Picture box={tablet ? "0 0 226 104" : "0 0 190 104"}>
    <g data-off={ready ? undefined : ""}>
      <Pc x={6} w={pc} bottom={96} />
      <Waves x={air} y={tablet ? 60 : 54} />
      <Device shape={shape} x={air + 33} y={96 - h} h={h} lit={ready ? "all" : "none"} />
    </g>
    <Badge icon={ready ? Check : X} x={air + 11} y={86} r={11} tone={ready ? "ok" : "missing"} />
  </Picture>;
}

/** A device alone, large, with a sign of what the step says about it. */
function LargeDevice({ kind, lit, icon, children }: { kind?: SetupDeviceKind; lit?: Lit; icon: LucideIcon; children?: (screen: Box) => ReactNode }) {
  const shape = shapeOf(kind), h = Math.min(156, 222 / shape.wide);
  return shape.phone
    ? <Picture box="0 0 140 232"><Device shape={shape} x={8} y={4} h={222} lit={lit}>{children}</Device><Badge icon={icon} x={110} y={194} r={24} /></Picture>
    : <Picture box="0 0 236 184"><Device shape={shape} x={4} y={162 - h} h={h} lit={lit}>{children}</Device><Badge icon={icon} x={202} y={154} r={26} /></Picture>;
}

const levels: Record<RightsLevel, [Lit, LucideIcon]> = { all: ["all", Pointer], view: ["none", Eye], own: ["some", SlidersHorizontal] };
/** "Was darf das Gerät?": it does everything, only shows, or something between. */
export const RightsArt = ({ level, kind }: { level: RightsLevel; kind?: SetupDeviceKind }) =>
  <LargeDevice kind={kind} lit={levels[level][0]} icon={levels[level][1]} />;

/** The screen stays on: the device's list "Automatische Sperre" with its last line chosen, or, with the app, just the
 * dashboard. */
export function AwakeArt({ kind }: { kind?: SetupDeviceKind }) {
  const tablet = !shapeOf(kind).phone;
  return <LargeDevice kind={kind} icon={Sun}>
    {isAndroid(kind) ? undefined : ({ x, y, w, h }) => {
      const rows = 6, step = h / rows, left = x + w * .08, right = x + w * .92;
      return <>{Array.from({ length: rows }, (_, i) => {
        const last = i === rows - 1 - (tablet ? 1 : 2), middle = y + step * (i + .5), high = step * .2;
        return <g key={i}>
          {last && <rect className="art-card lit first" x={x + w * .02} y={y + step * i + step * .06} width={w * .96} height={step * .88} rx={step * .2} />}
          <rect className={last ? "art-ink" : "art-card"} x={left} y={middle - high / 2} width={w * [.42, .34, .38, .3, .36, .28][i]} height={high} rx={high / 2} />
          {last && <path className="art-tick" d={`M${right - step * .52} ${middle}l${step * .16} ${step * .16}l${step * .28} -${step * .32}`} />}
        </g>;
      })}</>;
    }}
  </LargeDevice>;
}
