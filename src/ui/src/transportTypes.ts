// Shared shapes of the connection between the interface and the host. The WebView2 panel, a phone or tablet over the
// network ("socket", fallback "http") and the preview frame in the device center ("preview") all speak the same
// requests and events; only the way the text travels differs. Types only.

export type TransportKind = "webview" | "socket" | "http" | "preview";

/** connecting: (re)connecting; open: ready; closed: no link right now; unpaired: this device has no key for this PC;
 * outdated: the PC runs another EmberDeck version than the loaded page (reload). */
export type TransportState = "connecting" | "open" | "closed" | "unpaired" | "outdated";

/** panel: the WebView2 window on the PC; remote: a phone or tablet; preview: the frame in the device center. */
export type HostRole = "panel" | "remote" | "preview";

export interface HostRequest {
  id: string;
  method: string;
  args: unknown;
}

export interface HostTransport {
  kind: TransportKind;
  send(msg: HostRequest): void;
  /** Gets every message from the host, already parsed ({event,data} or {id,result,error}). */
  onMessage(handler: (data: unknown) => void): void;
  /** Configured (a host exists), also while reconnecting. */
  ready(): boolean;
  onState(fn: (s: TransportState) => void): () => void;
  /** Optional: the link moved to a new session on the host without going down (the phone page's switch between socket
   * and HTTP). What belongs to a session – picture addresses, handles, leases – must be asked for again. */
  onSession?(fn: () => void): () => void;
}
