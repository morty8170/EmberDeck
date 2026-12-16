// Where the device centre shows and when the pairing opens (decisions A5, E20), for App: with the usage "devices" the
// device centre is the PC window's main view, otherwise it opens as a large dialog. "Geräte & Layouts öffnen",
// "Gerät koppeln" and the notification area send window events (openDeviceCenter.ts); App listens to them always,
// whatever the usage, so each of them works from anywhere. App renders only when the usage changes, not for every
// status the host sends (the device centre reads that itself).
import { useEffect, useRef, useState } from "react";
import type { RemoteStatus, RemoteUsageName } from "../commands";
import { useDeckActions } from "../DeckContext";
import { onRemoteStatus } from "../remote/remoteApi";
import { useWindowEvent } from "../shell/useWindowEvents";
import { preloadDeviceCenter } from "./lazy";
import { openDeviceCenterEvent, openDeviceEditorEvent, openPairingEvent } from "./openDeviceCenter";

const usageOf = (value: unknown): RemoteUsageName | null => {
  const usage = (value as RemoteStatus | null | undefined)?.usage;
  return usage === "panel" || usage === "devices" || usage === "both" ? usage : null;
};

// The usage last heard, in this window's own storage: with "devices" the window starts as the device centre right away
// instead of showing the grid (and starting its widgets' readers) until the host answers. Only a hint for the start:
// the host's answer decides (remote.json), and a failed answer falls back to the grid.
const lastUsageKey = "emberdeck-remote-usage";
function rememberedUsage(): RemoteUsageName | null {
  try { return usageOf({ usage: localStorage.getItem(lastUsageKey) }); } catch { return null; }
}
function rememberUsage(usage: RemoteUsageName) {
  try { localStorage.setItem(lastUsageKey, usage); } catch { /* storage blocked: the next start waits for the host */ }
}

export interface DeviceCenterState {
  /** The usage the host reported; null while unknown (no host, an older one, still reading): then the panel as before. */
  usage: RemoteUsageName | null;
  /** True: the device centre is the main view of the window. */
  main: boolean;
  /** The pairing dialog is open. */
  pairing: boolean;
  closePairing(): void;
  /** Opens the device centre where it belongs (main view or dialog), with a device chosen when given, and with `editing`
   * (needs the device) starts editing its layout in the preview. */
  open(deviceId?: string, editing?: boolean): void;
  /** The device the centre should choose (after pairing), and a counter that changes with every open (focus). */
  prefer: string | null;
  openCount: number;
  /** Editing of a device's layout asked for ("Layout anpassen"), until the centre has started it. */
  edit: EditRequest | null;
  editStarted(): void;
}

/** A device whose layout the centre should start editing; `seq` tells a new request from the one before. */
export interface EditRequest { deviceId: string; seq: number }

/**
 * `showMain` closes what covers the main view (dialogs, the layout editor); `openDialog` opens the device centre's
 * dialog. Off for a phone, tablet or preview (`active` false): they have no device centre.
 */
export function useDeviceCenter({ active, showMain, openDialog }: { active: boolean; showMain: () => void; openDialog: () => void }): DeviceCenterState {
  const { run } = useDeckActions();
  const [usage, setUsage] = useState<RemoteUsageName | null>(() => (active ? rememberedUsage() : null));
  const [pairing, setPairing] = useState(false);
  const [prefer, setPrefer] = useState<string | null>(null);
  const [openCount, setOpenCount] = useState(0);
  useEffect(() => {
    if (!active) return;
    let live = true, heard = false;
    const take = (next: RemoteUsageName) => { setUsage(next); rememberUsage(next); };
    // An event that arrives before the answer is newer than it; the answer then changes nothing.
    const stop = onRemoteStatus((status) => { const next = usageOf(status); if (live && next) { heard = true; take(next); } });
    void run("remote.status", {}, { quiet: true }).then((status) => {
      if (!live || heard) return;
      const next = usageOf(status);
      // No answer (no host, an older one): the panel as before, also after a remembered "devices".
      if (next) take(next); else setUsage(null);
    });
    return () => { live = false; stop(); };
  }, [active, run]);
  const main = active && usage === "devices";
  // The centre is the main view ("devices") or one tap away ("both"): its file loads now, not when it is first shown.
  useEffect(() => { if (active && (usage === "devices" || usage === "both")) preloadDeviceCenter(); }, [active, usage]);
  // "Layout anpassen": the device whose layout is edited as soon as the centre has it (DeviceCenter takes the request and
  // reports it started). Every other way to open the centre drops an old request.
  const [edit, setEdit] = useState<EditRequest | null>(null);
  const editSeq = useRef(0);
  const open = (deviceId?: string, editing = false) => {
    if (!active) return;
    setPrefer(deviceId ?? null);
    setOpenCount((n) => n + 1);
    setEdit(editing && deviceId ? { deviceId, seq: ++editSeq.current } : null);
    if (main) showMain(); else openDialog();
  };
  useWindowEvent(openDeviceCenterEvent, () => open());
  useWindowEvent<{ deviceId?: string } | undefined>(openDeviceEditorEvent, (detail) => { if (detail?.deviceId) open(detail.deviceId, true); });
  useWindowEvent(openPairingEvent, () => { if (active) setPairing(true); });
  return { usage, main, pairing, closePairing: () => setPairing(false), open, prefer, openCount, edit, editStarted: () => setEdit(null) };
}
