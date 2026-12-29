// What sensors chosen by hand are called on the hardware card of a phone or tablet, and how their values read
// (SensorsDirect.tsx draws them). Pure, no React.
//
// A cell says the part in one short word that is always whole ("CPU", "C:"), its value with the unit, and the rest of the
// sensor's name beside the part where there is room ("Package"). Only where two cells would read the same, the plain one
// keeps the part and the others say what they are ("Hot Spot"): whole words, never cut.
import { nameWidth } from "../evenRow";
import { msg, t } from "../i18n";
import { num } from "../numberFormat";
import { rate } from "../SystemWidgets";
import type { Sensor } from "../types";

const parts: readonly (readonly [RegExp, string])[] = [
  [/^(windows\/cpu|\/(intel|amd)cpu)\//, "CPU"], [/^\/gpu-[^/]+\/[^/]+\/(load\/vram$|vram\/)/, "VRAM"], [/^(unavailable)?\/gpu\b/, "GPU"], [/^(windows\/ram|\/(ram|vram|memory))\//, "RAM"],
  [/^\/(nvme|ssd)\//, "SSD"], [/^\/hdd\//, "HDD"], [/^windows\/network\//, msg("Netz")], [/^drive\//, msg("Laufwerk")],
];
/** The part a sensor belongs to: "CPU", a drive's letter ("C:"); "" for one that is none of these. */
export const partOf = ({ id, name }: Pick<Sensor, "id" | "name">) => (id.startsWith("drive/") && /^[A-Z]:/.exec(name)?.[0]) || t(parts.find(([ids]) => ids.test(id))?.[1] ?? "");
/** Which one of the parts a PC may have several of: "/gpu-nvidia/0". */
const deviceOf = (id: string) => /^(\/(?:gpu|nvme|ssd|hdd)[^/]*\/[^/]+|\/memory\/dimm\/[^/]+)\//.exec(id)?.[1];

/** What a sensor's name says besides its part and its unit, without the signs a list needs: "Package", "Hot Spot", "Core 3 T1". */
function ownWords({ id, name, unit }: Sensor, part: string): string {
  if (!name || name === id) return "";
  const said = t(name);
  // "Takt (Durchschnitt)": the unit says "clock" already. Other brackets only name the source ("Core (Tctl/Tdie)").
  let words = /^Takt \(/.test(name) ? /\((.+)\)$/.exec(said)?.[1] ?? said : said.replace(/\s*\([^)]*\)/g, "");
  words = words.replace(/^(?:[CG]PU|V?RAM|Netzwerk|Network|[A-Z]:\\?)(?=\s|$)/, "").replace(/#(?=\d)/g, "").replace(/\bThread (?=\d)/, "T");
  if (part === "RAM") words = words.replace(/\bMemory\b/, "");
  if (unit === "°C") words = words.replace(/\bTemperature (?=\d)/, "Temp ").replace(/\b(?:Composite )?Temperature\b/, "");
  return words.replace(/\s+/g, " ").trim();
}

/** The widest a cell's bold word and the words beside it get where fewer words say enough (em): the bold one fits the
 * narrowest row beside "4.500 MHz". */
const WORD = 4.7, NAME = 8;
/** As many whole words as fit, from the front or from the back; one at least. */
function fitting(text: string, room: number, back = false): string {
  const words = text.split(" ");
  while (words.length > 1 && nameWidth(words.join(" "), 1) > room) if (back) words.shift(); else words.pop();
  return words.join(" ");
}
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** The main sensor of a part: what one means by "the CPU's temperature". */
const plain = /^(|gesamt|total|core|package|belegt|used|durchschnitt|average|schätzung|estimate|power|fan)$/i;

export interface CellName { letter: string; name?: string }
/** The names of the cells, in the order of the sensors. */
export function cellNames(sensors: readonly Sensor[]): CellName[] {
  const cells = sensors.map((sensor) => {
    const part = partOf(sensor), own = ownWords(sensor, part);
    return { device: deviceOf(sensor.id), part, own, unit: sensor.unit, word: part || capital(fitting(own, WORD)) || t("Sensor"), count: 0 };
  });
  // Two graphics cards or drives of a kind: numbered.
  for (const part of new Set(cells.map((cell) => cell.part))) {
    const devices = [...new Set(cells.filter((cell) => cell.part === part && cell.device).map((cell) => cell.device))];
    if (devices.length > 1) for (const cell of cells) if (cell.part === part && cell.device) cell.part = cell.word = `${part} ${devices.indexOf(cell.device) + 1}`;
  }
  const twins = () => {
    const groups = new Map<string, typeof cells>();
    for (const cell of cells) if (cell.unit) groups.set(cell.word + cell.unit, [...groups.get(cell.word + cell.unit) ?? [], cell]);
    return [...groups.values()].filter((group) => group.length > 1);
  };
  for (const group of twins()) {
    const main = group.find(({ own }) => plain.test(own));
    for (const cell of group) if (cell.own && cell.own !== main?.own) cell.word = cell.own === t("Schnellster Kern") ? "CPU max" : capital(fitting(cell.own, WORD));
  }
  // Names that differ only at their end ("Video Decode", "Video Encode"); the same name twice is numbered.
  for (const group of twins()) if (new Set(group.map(({ own }) => own)).size === group.length) for (const cell of group) cell.word = capital(fitting(cell.own, WORD, true));
  for (const group of twins()) group.forEach((cell, i) => { cell.count = i + 1; });
  return cells.map(({ part, own, word, count }) => {
    // Beside the part the sensor's words; beside those what they leave out, else the part.
    const name = word === part || word === "CPU max" ? own : capital(own).replace(word, "").trim() || (own ? part : "");
    return { letter: count ? `${word} ${count}` : word, name: name ? fitting(name, NAME) : undefined };
  });
}

/** The largest value one expects in a unit without decimals (V: with two): below it the letters keep their size. */
const top: Record<string, number> = { "%": 100, "°C": 100, W: 888, RPM: 8888, MHz: 8888, V: 8 };
export interface Reading { value: string; unit?: string; widest?: string }
/** A sensor's value as a cell shows it, in the interface's notation: "42" "%", "15,1" "GB", "12,3" "MB/s". */
export function reading({ value, unit }: Pick<Sensor, "value" | "unit">): Reading {
  if (value === null) return { value: "—" };
  if (unit === "B/s") {
    const [amount, per] = rate(value).split(" ");
    return { value: amount, unit: per, widest: num(888.8, 1) };
  }
  const digits = unit === "V" ? 2 : unit in top || Math.abs(value) >= 100 ? 0 : 1;
  return { value: num(value, digits), unit: unit ? t(unit) : undefined, widest: num(Math.max(Math.abs(value), top[unit] ?? 88), digits).replace(/\d/g, "8") };
}
