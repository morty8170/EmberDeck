// Which transport the bridge speaks over. The entry point of the page picks it before the bridge is used (the phone
// entry sets the socket transport); without a choice, the WebView2 window of the PC panel is used when it exists.
import type { HostRequest, HostRole, HostTransport, TransportState } from "./transportTypes";
import { newId } from "./ids";

export type { HostRequest, HostRole, HostTransport, TransportKind, TransportState } from "./transportTypes";
export { newId };

type WebView = {
  postMessage: (data: unknown) => void;
  addEventListener: (name: string, handler: (event: MessageEvent) => void) => void;
};
declare global {
  interface Window {
    chrome?: { webview?: WebView };
  }
}

const webview = (): WebView | undefined => (typeof window === "undefined" ? undefined : window.chrome?.webview);

/** The WebView2 window of the PC: a post channel both ways, always open. */
export function webviewTransport(): HostTransport {
  return {
    kind: "webview",
    send: (msg: HostRequest) => webview()?.postMessage(msg),
    onMessage: (handler) => webview()?.addEventListener("message", (event) => handler(event.data)),
    ready: () => Boolean(webview()),
    onState: (fn: (s: TransportState) => void) => { fn(webview() ? "open" : "closed"); return () => undefined; },
  };
}

let chosen: HostTransport | null = null;
let role: HostRole | null = null;
let fallback: HostTransport | null = null;

/** Called by an entry point before the bridge is used. */
export function setTransport(t: HostTransport, r: HostRole): void { chosen = t; role = r; }

export function getTransport(): HostTransport { return chosen ?? (fallback ??= webviewTransport()); }

export function hostRole(): HostRole { return role ?? "panel"; }
