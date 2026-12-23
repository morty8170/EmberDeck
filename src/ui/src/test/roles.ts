// Component tests: the page's role (transport.ts hostRole) as the entry points set it – the PC's panel ("panel"), a phone
// or tablet ("remote") or the PC's preview of one ("preview") – with a transport that sends nothing.
import { setTransport, type HostRole } from "../transport";

const kinds: Record<HostRole, string> = { panel: "webview", remote: "socket", preview: "preview" };

export function asRole(role: HostRole) {
  setTransport({ kind: kinds[role] as never, send: () => undefined, onMessage: () => undefined, ready: () => true,
    onState: (fn) => { fn("open"); return () => undefined; } }, role);
}
