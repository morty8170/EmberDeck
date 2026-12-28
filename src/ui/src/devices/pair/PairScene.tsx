// The pictures beside the steps of the pairing dialog: the device the person chose, drawn like the app's sign of a device
// (DeviceSign.tsx), with the one thing to do on it in the accent colour. Pictures only (aria-hidden): what to do stands in
// the text beside them. Never a number to compare: the real one is only on the two screens.
import type { ReactNode } from "react";
import { BrandMark } from "../../Splash";
import type { DeviceKind } from "../deviceKind";

export type SceneName = "home" | "photo" | "compare" | "debug" | "tool" | "ready" | "cable" | "allow" | "missing" | "install" | "open" | "done" | "offline";
/** What tells the kinds of device apart, as in their signs: the corners, how wide the camera at the top is (a pill or a hole;
 * 0: none) and the home bar. One that is only known as a phone or a tablet has nothing of a platform. */
interface Look { phone: boolean; corner: number; camera: number; bar: boolean }
const looks: Readonly<Record<DeviceKind, Look>> = {
  "phone": { phone: true, corner: 22, camera: 0, bar: true },
  "tablet": { phone: false, corner: 18, camera: 0, bar: true },
  "iphone": { phone: true, corner: 29, camera: 30, bar: true },
  "ipad": { phone: false, corner: 21, camera: 0, bar: true },
  "android-phone": { phone: true, corner: 15, camera: 7, bar: false },
  "android-tablet": { phone: false, corner: 13, camera: 7, bar: false },
};

const Bar = ({ x, y, w, h = 6, tone = "mid" }: { x: number; y: number; w: number; h?: number; tone?: "soft" | "mid" | "hot" | "on-hot" }) =>
  <rect className={`scene-${tone}`} x={x} y={y} width={w} height={h} rx={h / 2} />;
const Tile = ({ x, y, w, h, r = 7, tone = "soft" }: { x: number; y: number; w: number; h: number; r?: number; tone?: "soft" | "mid" | "hot" }) =>
  <rect className={`scene-${tone}`} x={x} y={y} width={w} height={h} rx={r} />;
const Mark = ({ x, y, size }: { x: number; y: number; size: number }) =>
  <g transform={`translate(${x} ${y})`}><Tile x={0} y={0} w={size} h={size} r={size * .24} tone="mid" /><g transform={`translate(${size * .17} ${size * .17})`}><BrandMark size={size * .66} /></g></g>;

/** The device upright in the middle of the picture. `children` draw inside its edge and below its camera: 152 high, as wide
 * as they are told. */
function Device({ look: { phone, corner, camera, bar }, children }: { look: Look; children: (width: number) => ReactNode }) {
  const w = phone ? 104 : 152;
  return <g transform={`translate(${(208 - w) / 2} 6)`}>
    <rect className="scene-edge" x={1.5} y={1.5} width={w - 3} height={193} rx={corner} />
    {camera > 0 && <Bar x={(w - camera) / 2} y={9} w={camera} h={7} />}
    <g transform={`translate(13 ${camera ? 23 : 14})`}>{children(w - 26)}</g>
    {bar && <Bar x={w / 2 - 14} y={184} w={28} h={3.5} />}
  </g>;
}
/** The device beside the PC. */
const Beside = ({ look: { corner, camera }, x, y, w, h }: { look: Look; x: number; y: number; w: number; h: number }) => <>
  <rect className="scene-edge" x={x} y={y} width={w} height={h} rx={corner * .68} />
  {camera > 0 && <Bar x={x + w / 2 - camera * .34} y={y + 6.5} w={camera * .68} h={4.8} />}
</>;
/** The PC: a screen with its foot. */
function Screen({ x, y, w, h, children }: { x: number; y: number; w: number; h: number; children?: ReactNode }) {
  const middle = x + w / 2;
  return <g>
    <rect className="scene-edge" x={x} y={y} width={w} height={h} rx={12} />
    <path className="scene-edge" d={`M${middle} ${y + h}v13M${middle - w * .17} ${y + h + 14}h${w * .34}`} />
    {children}
  </g>;
}
/** One of the three corner marks of a QR code. */
const Finder = ({ x, y }: { x: number; y: number }) => <g transform={`translate(${x} ${y})`}><Tile x={0} y={0} w={22} h={22} r={5} tone="mid" /><rect className="scene-seal" x={4} y={4} width={14} height={14} rx={3} /><Tile x={7.5} y={7.5} w={7} h={7} r={2} tone="mid" /></g>;
/** The round sign at the picture's corner: done, or something to do. */
const Badge = ({ x, y, tick = false }: { x: number; y: number; tick?: boolean }) => <g transform={`translate(${x} ${y})`}><circle className="scene-seal" r={25} /><circle className="scene-hot" r={21} />
  {tick ? <path className="scene-tick big" d="M-9 .8l6.2 6.2L9.4-6.6" /> : <><path className="scene-tick big" d="M0-10.5V1.5" /><circle className="scene-on-hot" cy={9.8} r={2.9} /></>}</g>;
/** Six dots in two groups: a number, without being one. */
const Dots = ({ x, y }: { x: number; y: number }) => <g className="scene-hot">{[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={x + (i - 2.5) * 8.4 + (i < 3 ? -2.4 : 2.4)} cy={y} r={3} />)}</g>;

/** `problem`: what the picture shows did not work – nothing runs on it, and a cable has slipped off. */
const scenes: Record<SceneName, (look: Look, problem: boolean) => ReactNode> = {
  // EmberDeck among the other apps of the Home Screen.
  home: (look) => <Device look={look}>{(w) => {
    const columns = look.phone ? 3 : 4, gap = 10, size = (w - (columns - 1) * gap) / columns, step = size + gap;
    const rows = look.phone ? 5 : 4, big = 2 * size + gap;
    return <>
      {Array.from({ length: rows * columns }, (_, i) => [i % columns, Math.floor(i / columns)] as const).filter(([c, r]) => !((r === 1 || r === 2) && c < 2))
        .map(([c, r]) => <Tile key={`${c}${r}`} x={c * step} y={r * step} w={size} h={size} r={size * .28} />)}
      <g className="scene-pulse"><rect className="scene-hot-edge" x={-5} y={step - 5} width={big + 10} height={big + 10} rx={big * .28 + 4} /></g>
      <Mark x={0} y={step} size={big} />
    </>;
  }}</Device>,
  // The PC's QR code in the device's camera, and its button. A picture of a code, not one to scan.
  photo: (look) => <Device look={look}>{(w) => <>
    <g transform={`translate(${w / 2 - 39} 14)`}>
      <path className="scene-hot-line" d="M2 18V10a8 8 0 0 1 8-8h8M60 2h8a8 8 0 0 1 8 8v8M76 60v8a8 8 0 0 1-8 8h-8M18 76h-8a8 8 0 0 1-8-8v-8" />
      <Finder x={13} y={13} /><Finder x={43} y={13} /><Finder x={13} y={43} />
      {[[43, 43], [57, 43], [50, 50], [43, 57], [57, 57]].map(([x, y]) => <Tile key={`${x}${y}`} x={x} y={y} w={7} h={7} r={2} tone="mid" />)}
    </g>
    <circle className="scene-hot-edge" cx={w / 2} cy={126} r={14} /><circle className="scene-hot" cx={w / 2} cy={126} r={9} />
  </>}</Device>,
  // The same number on the PC and on the device. Where the PC said no, no button is lit.
  compare: (look, problem) => {
    const w = look.phone ? 66 : 84, h = look.phone ? 132 : 112, x = 204 - w, y = 96 - h / 2;
    return <>
      <Screen x={4} y={46} w={104} h={88}>
        <Bar x={18} y={60} w={34} />
        <Dots x={56} y={88} />
        <Tile x={17} y={108} w={36} h={14} r={5} />
        <Tile x={59} y={108} w={36} h={14} r={5} tone={problem ? "soft" : "hot"} />
      </Screen>
      <Beside look={look} x={x} y={y} w={w} h={h} />
      <Bar x={x + w * .28} y={y + (look.camera ? 24 : 18)} w={w * .44} />
      <Dots x={x + w / 2} y={88} />
      {look.bar && <Bar x={x + w / 2 - 9} y={y + h - 9} w={18} h={3} />}
    </>;
  },
  // A list of settings with one switch turned on.
  debug: (look) => <Device look={look}>{(w) => <>
    <Bar x={0} y={6} w={w * .5} h={8} />
    {[0, 1, 2, 3].map((i) => <g key={i} transform={`translate(0 ${32 + i * 32})`}>
      {i === 2 ? <>
        <rect className="scene-hot-edge" x={-6} y={-6} width={w + 12} height={30} rx={10} />
        <Bar x={2} y={6} w={w * .5} tone="hot" />
        <rect className="scene-hot" x={w - 27} y={2} width={25} height={14} rx={7} /><circle className="scene-on-hot" cx={w - 9} cy={9} r={4.6} />
      </> : <><Tile x={0} y={2} w={14} h={14} r={5} /><Bar x={22} y={6} w={w * (i % 2 ? .42 : .54)} tone="soft" /></>}
    </g>)}
  </>}</Device>,
  // The tool arrives on the PC.
  tool: (_, problem) => <Screen x={12} y={32} w={184} h={122}>
    <path className={`scene-hot-line ${problem ? "" : "scene-drop"}`} d="M104 54v40M88 80l16 16 16-16" />
    <path className="scene-line" d="M74 104v14a8 8 0 0 0 8 8h44a8 8 0 0 0 8-8v-14" />
  </Screen>,
  ready: () => <Screen x={12} y={32} w={184} h={122}><circle className="scene-hot" cx={104} cy={93} r={29} /><path className="scene-tick big" d="M91.5 94l8.5 8.5L117 84" /></Screen>,
  // The PC and the device on one cable.
  cable: (look, problem) => {
    const w = look.phone ? 62 : 82, x = 204 - w, middle = x + w / 2, off = problem ? 16 : 0, line = look.camera ? 57 : 52;
    return <>
      <Screen x={4} y={28} w={100} h={72} />
      <Bar x={18} y={42} w={40} tone="soft" /><Bar x={18} y={56} w={58} tone="soft" />
      <Beside look={look} x={x} y={34} w={w} h={look.phone ? 116 : 108} />
      <Bar x={x + 12} y={line} w={w - 24} tone="soft" /><Bar x={x + 12} y={line + 14} w={(w - 24) * .6} tone="soft" />
      <g transform={`translate(0 ${look.phone ? 0 : -8})`}>
        <path className={`scene-hot-line ${problem ? "" : "scene-flow"}`} d={`M54 ${look.phone ? 124 : 132}C54 206 ${middle} ${212 + off / 2} ${middle} ${172 + off}`} />
        <rect className="scene-hot" x={middle - 9} y={154 + off} width={18} height={18} rx={4} />
      </g>
      <rect className="scene-hot" x={46} y={116} width={16} height={10} rx={3} />
    </>;
  },
  // The device asks whether this PC may use USB debugging.
  allow: (look) => <Device look={look}>{(w) => <>
    <Bar x={0} y={6} w={w * .4} tone="soft" /><Bar x={0} y={20} w={w * .64} tone="soft" />
    <rect className="scene-panel" x={-4} y={46} width={w + 8} height={104} rx={14} />
    <Bar x={8} y={60} w={w * .56} h={7} /><Bar x={8} y={75} w={w * .74} tone="soft" />
    <rect className="scene-hot" x={8} y={91} width={13} height={13} rx={4} /><path className="scene-tick" d="M11.3 97.8l2.6 2.6 4.4-5" />
    <Bar x={27} y={95} w={w * .42} tone="soft" />
    <Tile x={8} y={118} w={w / 2 - 12} h={20} r={8} /><Tile x={w / 2 + 4} y={118} w={w / 2 - 12} h={20} r={8} tone="hot" />
  </>}</Device>,
  // The place the app comes to.
  missing: (look) => <Device look={look}>{(w) => <>
    <rect className="scene-hot-edge scene-dashed" x={w / 2 - 28} y={42} width={56} height={56} rx={15} />
    <path className="scene-hot-line" d={`M${w / 2} 57v25M${w / 2 - 10} 72.5l10 10 10-10`} />
    <Bar x={w * .28} y={116} w={w * .44} tone="soft" />
  </>}</Device>,
  install: (look, problem) => <Device look={look}>{(w) => problem ? <><Mark x={w / 2 - 25} y={48} size={50} /><Bar x={w * .28} y={116} w={w * .44} tone="soft" /></> : <>
    <Mark x={w / 2 - 25} y={36} size={50} />
    <Tile x={w * .14} y={112} w={w * .72} h={7} r={3.5} />
    <g transform={`translate(${w * .14} 112)`}><svg width={w * .72} height={7} viewBox={`0 0 ${w * .72} 7`}><rect className="scene-hot scene-run" width={w * .3} height={7} rx={3.5} /></svg></g>
  </>}</Device>,
  open: (look, problem) => <Device look={look}>{(w) => <>
    {!problem && <g className="scene-pulse"><rect className="scene-hot-edge" x={w / 2 - 36} y={45} width={72} height={72} rx={22} /></g>}
    <Mark x={w / 2 - 29} y={52} size={58} />
    <Bar x={w * .28} y={130} w={w * .44} />
  </>}</Device>,
  // The device with its first cards, and a tick.
  done: (look) => <>
    <Device look={look}>{(w) => <>
      <Tile x={0} y={6} w={w / 2 - 4} h={36} r={9} tone="mid" /><Tile x={w / 2 + 4} y={6} w={w / 2 - 4} h={36} r={9} tone="mid" />
      <Tile x={0} y={50} w={w} h={44} r={9} /><Tile x={0} y={102} w={w} h={32} r={9} />
    </>}</Device>
    <Badge x={look.phone ? 146 : 170} y={168} tick />
  </>,
  // The PC without a way to the devices.
  offline: () => <Screen x={12} y={32} w={184} h={122}>
    <path className="scene-line" d="M76 84a40 40 0 0 1 56 0M87 97a24 24 0 0 1 34 0" /><circle className="scene-mid" cx={104} cy={112} r={5} />
    <path className="scene-hot-line" d="M74 64l60 60" />
  </Screen>,
};

/** `kind`: which device it shows (none where only the PC is seen). `problem`: something has to be done first (a "!" at its
 * corner). `tight`: without the empty sides of an upright device, where the text beside it needs the width; it is as high
 * as the others. */
export function PairScene({ name, kind = "phone", problem = false, tight = false }: { name: SceneName; kind?: DeviceKind; problem?: boolean; tight?: boolean }) {
  const look = looks[kind], [x, w] = !tight ? [0, 208] : look.phone ? [42, 134] : [18, 180];
  return <svg className="pair-scene" data-scene={name} data-tight={tight || undefined} viewBox={`${x} 0 ${w} 208`} aria-hidden="true">
    {scenes[name](look, problem)}
    {problem && name !== "cable" && <Badge x={name === "tool" || name === "compare" ? 180 : look.phone ? 146 : 170} y={name === "tool" ? 148 : name === "compare" ? 158 : 168} />}
  </svg>;
}
