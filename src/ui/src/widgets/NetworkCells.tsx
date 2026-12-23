// The network card on a phone or tablet: download, upload and ping as three cells, the same ones as the hardware card's
// parts (remote/systemCards.css arranges them by the card's shape). Each cell is the button that opens its history or the
// connection's details, and its name says everything the cell shows.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDownToLine, ArrowUpToLine, Router, Wifi, type LucideIcon } from "lucide-react";
import { nameWidth } from "../evenRow";
import { FitLabel } from "../FitLabel";
import { t } from "../i18n";
import { percent } from "../numberFormat";
import { rate, rateUnitLabel } from "../network";
import type { Snapshot } from "../types";
import { NetworkSheet } from "./readOnlyDirectParts";
import { Sparkline } from "./Sensors";

/** The last readings of the three values, oldest first. */
export interface NetworkHistory { down: number[]; up: number[]; ping: number[] }
type Part = keyof NetworkHistory;
interface Cell { id: Part; word: string; Icon: LucideIcon; value: string; /** Beside or below the value, longest first. */ beside: string[]; note?: string; warning?: boolean }

/** The least the full height of a graph stands for (1 Mbit/s, 40 ms), so a trickle or a steady ping stays a calm line. */
const least: Record<Part, number> = { down: 125_000, up: 125_000, ping: 40 };
/** How wide a value is: a digit counts one, a separator half. */
const digits = (value: string) => [...value].reduce((sum, c) => sum + (/\d/.test(c) ? 1 : .5), 0);

export function NetworkCells({ net, history, unit }: { net: NonNullable<Snapshot["network"]>; history: NetworkHistory; unit: "mbit" | "mbyte" }) {
  const [sheet, setSheet] = useState<Part | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  // Loaded ahead, so a tap opens the sheet at once.
  useEffect(() => { NetworkSheet.preload(); }, []);
  // Next to nothing reads as 0: "< 0,01" says no more at a glance and would make every value smaller.
  const speed = (bytes: number | null | undefined) => rate(bytes, unit).replace(/^<.*/, "0");
  const ping = net.pingInternet, loss = net.lossPercent;
  const cells: Cell[] = [
    { id: "down", word: t("Download"), Icon: ArrowDownToLine, value: speed(net.downBytes), beside: [rateUnitLabel(unit)] },
    { id: "up", word: t("Upload"), Icon: ArrowUpToLine, value: speed(net.upBytes), beside: [rateUnitLabel(unit)] },
    { id: "ping", word: t("Ping"), Icon: net.wireless ? Wifi : Router, note: net.wireless ? t("WLAN") : t("Kabel"),
      ...(ping == null
        // Without a lost ping yet the first one is still on its way.
        ? { value: "—", beside: [loss == null ? "" : t("Keine Antwort"), ""] }
        : { value: String(Math.round(ping)), beside: [...(loss ? [`ms · ${t("{loss} % Verlust", { loss })}`, `ms · ${percent(loss, 0)}`] : []), "ms"], warning: ping > 80 || (loss ?? 0) > 5 }) },
  ];
  const name = ({ word: what, value: shown, beside, warning }: Cell) => {
    const value = shown === "—" ? beside[0] || t("Nicht verfügbar") : `${shown} ${beside[0]}`;
    return warning ? t("{what}: {value}, {state} – Details zeigen", { what, value, state: t("Warnung") }) : t("{what}: {value} – Details zeigen", { what, value });
  };
  // All three values are as large as the longest one allows, and as three digits and a separator at most: a reading that
  // gains or loses a digit does not make them jump.
  const chars = Math.max(3.5, ...cells.map((cell) => digits(cell.value)));
  // Lost pings: how wide the unit with its longest addition is, for any share of two digits.
  const units = loss ? nameWidth(`ms · ${t("{loss} % Verlust", { loss: 88 })}`, 1).toFixed(2) : undefined;
  // How wide the longest head is (in em, with its symbol): the letters grow only as far as it fits.
  const head = Math.max(...cells.map((cell) => nameWidth(cell.word, 1) + (cell.note ? 1.95 + .923 * nameWidth(cell.note, 1) : 1.65)));
  return <div className="sensor-list graphs sensor-parts net-parts" style={{ "--chars": chars, "--head-em": head.toFixed(2), "--units": units } as CSSProperties}>
    <div className="part-cells">
      {cells.map((cell) => <div key={cell.id} className="sensor-row opens">
        <button type="button" className="sensor-open" data-tile={cell.id} aria-haspopup="dialog" aria-label={name(cell)}
          onClick={(event) => { opener.current = event.currentTarget; setSheet((open) => open === cell.id ? null : cell.id); }} />
        <div className="part-head" aria-hidden="true">
          {cell.id === "ping"
            ? <><span className="sensor-type"><cell.Icon size={20} />{cell.word}</span><FitLabel options={[cell.note!, ""]} /></>
            : <><span className="sensor-type sign"><cell.Icon size={20} /></span><FitLabel className="part-word" options={[cell.word, ""]} /></>}
        </div>
        <strong className={cell.warning ? "warning" : ""} aria-hidden="true">{cell.value}</strong>
        <span className="sensor-detail" aria-hidden="true"><FitLabel options={cell.beside} /></span>
        {cell.value !== "—" && <Sparkline values={history[cell.id]} least={least[cell.id]} label="" />}
      </div>)}
    </div>
    {sheet && <NetworkSheet which={sheet} net={net} history={history} unit={unit} returnFocus={opener} onClose={() => setSheet(null)} />}
  </div>;
}
