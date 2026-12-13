// A host reader that runs only while something on screen needs it (ping, drives, batteries, power plans): renewed
// every few seconds while in use, released shortly after the last user (a swipe unmounts and mounts a widget within a
// moment), and paused while the page is hidden (minimised window), then renewed at once when it shows again. The host
// stops each reader by itself some seconds after the last renewal, so a closed interface never leaves one running.

export interface Lease {
  acquire(): void;
  release(): void;
  /** Hidden page: the reader is switched off until the page shows again (and only then if it is still in use). */
  setVisible(visible: boolean): void;
  /** Renews at once when in use (a phone's new session on the PC knows none of the readers yet). */
  renewNow(): void;
}

export function createLease(send: (enabled: boolean) => void, renewMs: number, releaseMs: number, available: () => boolean = () => true, visible = true): Lease {
  let users = 0;
  let renew: ReturnType<typeof setInterval> | undefined;
  let releasing: ReturnType<typeof setTimeout> | undefined;
  const start = () => {
    if (renew !== undefined || !visible || !available()) return;
    send(true);
    renew = setInterval(() => send(true), renewMs);
  };
  const stop = () => {
    if (renew === undefined) return;
    clearInterval(renew); renew = undefined;
    send(false);
  };
  return {
    acquire() {
      users++;
      if (releasing !== undefined) { clearTimeout(releasing); releasing = undefined; }
      start();
    },
    release() {
      users = Math.max(0, users - 1);
      if (users > 0 || renew === undefined) return;
      releasing = setTimeout(() => {
        releasing = undefined;
        if (users === 0) stop();
      }, releaseMs);
    },
    setVisible(next) {
      if (visible === next) return;
      visible = next;
      if (!next) { if (releasing !== undefined) { clearTimeout(releasing); releasing = undefined; } stop(); }
      else if (users > 0) start();
    },
    renewNow() { if (renew !== undefined) send(true); },
  };
}

/** Calls `listener` with the page's visibility whenever it changes (minimised or hidden window). */
export function onPageVisibility(listener: (visible: boolean) => void): () => void {
  if (typeof document === "undefined") return () => undefined;
  const handler = () => listener(!document.hidden);
  document.addEventListener("visibilitychange", handler);
  return () => document.removeEventListener("visibilitychange", handler);
}
export const pageVisibleNow = () => typeof document === "undefined" || !document.hidden;
