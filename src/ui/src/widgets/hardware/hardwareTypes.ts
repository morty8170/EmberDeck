// What the host sends for the hardware detail views (0.34): the hour of history ("hardware.history", host SensorHistory),
// the top programs while a detail view is open (state key "processes", host ProcessSampler) and the speed test (state key
// "speedtest" and "speedtest.history", host SpeedTestService). Types only.

/** The groups of "hardware.history". "fps": the running game's frame rate; a phone or tablet needs the data area "Spiele" for it
 * besides "System". */
export type HistoryGroup = "cpu" | "gpu" | "ram" | "net" | "fps";
/** One series: values at the answer's times (null: no reading, or a gap where nothing was read), and the lowest,
 * average and highest reading of the hour. */
export interface HistorySeries { unit?: string; values: (number | null)[]; min: number | null; avg: number | null; max: number | null }
/** "hardware.history": keys "cpu.load", "cpu.temp", "cpu.clock", "cpu.power", "ram.load", "ram.used", "net.down",
 * "net.up", "net.ping", per graphics adapter "<adapter>|load|temp|clock|power|fan|vram" ("/gpu-nvidia/0|load"), and for the
 * frame rate "fps.avg" (the average in the time a point stands for) and "fps.low" (its lowest reading there, so a short drop
 * still shows). Without a game their values are null, never 0; without one all hour long there is no series. */
export interface HardwareHistory { now: number; from: number; times: number[]; series: Record<string, HistorySeries> }

/** A program of a top list: its name (never a path or a window title), how many of its processes run, processor share
 * (% of the whole processor), private working set (bytes), graphics load (%) and dedicated video memory (bytes). */
export interface ProgramUse { name: string; count: number; cpu: number | null; memory: number; gpu?: number | null; vram?: number | null }
/** The top programs (state key "processes"): `warming` on the first reading after opening (no processor shares yet);
 * `gpuError` / `error`: why the graphics list / every list is empty (German host texts). */
export interface ProcessTop { at: number; cpu: ProgramUse[]; memory: ProgramUse[]; gpu: ProgramUse[]; warming: boolean; gpuError?: string | null; error?: string | null }

export type SpeedPhase = "latency" | "download" | "upload" | "done" | "error" | "cancelled";
export type ConnectionKind = "lan" | "wlan" | "mobile";
/** The speed test's state (state key "speedtest", from the first test of this run on): phase, 0–1 progress, the
 * current rate in Mbit/s while a direction runs, the results in Mbit/s and ms, an error as a German host text. */
export interface SpeedTestState {
  running: boolean;
  phase: SpeedPhase;
  progress: number;
  mbps?: number | null;
  ping?: number | null;
  jitter?: number | null;
  download?: number | null;
  upload?: number | null;
  loadedPing?: number | null;
  error?: string | null;
  /** Unix ms of the start. */
  at?: number;
  /** Started on the PC itself or from a phone or tablet. */
  source?: "pc" | "device";
  provider?: string;
  connection?: ConnectionKind | null;
  metered?: boolean;
}
/** One stored result (speedtest-history.json, the last 50). */
export interface SpeedTestEntry { at: number; download: number; upload: number; ping: number; jitter: number; loadedPing?: number | null; connection?: ConnectionKind | null; provider?: string }
export interface SpeedTestHistory { provider?: string; results: SpeedTestEntry[] }
/** "speedtest.start": nothing starts on a metered connection without `confirmMetered` ({ started: false, metered: true }). */
export interface SpeedTestStart { started: boolean; metered: boolean }
