// The contract of the automatic diagnosis of "Handy & Tablet" (host: Services/Remote/RemoteDiagnosis.cs): fixed check
// ids, states, codes, parameter names and phone stages. remoteDiagnostics.test.ts compares every list with the host's;
// a new entry goes on both sides at once, and none is ever renamed (the help on the PC and "Problem melden" look them
// up). Codes and parameter values are short fixed words: never an address, a name, a serial number or a path.
// Small and without imports of the interface: the phone page may use the frame below.
import type { BootCode } from "./bootCodes";

/** The checks, in the order the help shows them (host: RemoteCheckIds). */
export const REMOTE_CHECK_IDS = [
  "network-profile", "firewall-rule", "firewall-blocking", "adapter-choice", "adapter-virtual", "listener-lan", "port-free", "self-reach-lan",
  "usb-adb", "usb-device", "usb-reverse", "phone-reached", "phone-boot",
  "app-installed", "app-install", "app-start",
  // The optional remote access over a private VPN ("Fernzugriff"): "off" while its switch is off.
  "vpn-adapter", "vpn-profile", "vpn-firewall", "vpn-listener", "vpn-self-reach",
] as const;
export type RemoteCheckId = (typeof REMOTE_CHECK_IDS)[number];

/** host: RemoteCheckStates. "unknown": not run, not applicable ("off") or not readable; "running": still to come. */
export const REMOTE_CHECK_STATES = ["ok", "warn", "fail", "unknown", "running"] as const;
export type RemoteCheckState = (typeof REMOTE_CHECK_STATES)[number];

/** Why a check has its state, one flat list for all checks (host: RemoteCheckCodes). */
export const REMOTE_CHECK_CODES = [
  "ok", "not-run", "off", "check-failed",
  "profile-public", "profile-domain", "profile-unknown",
  "rule-missing", "rule-unreadable", "uac-declined",
  "block-rule", "third-party-firewall",
  "no-address", "address-changed", "adapter-missing", "adapter-virtual", "adapter-multiple",
  "not-listening", "not-available", "port-in-use", "port-reserved",
  "self-unreachable",
  "adb-missing", "adb-hash-changed", "adb-version-mismatch", "adb-failed",
  "no-device", "device-unauthorized", "device-offline", "device-wireless", "reverse-missing", "reverse-wide",
  "page-refused", "no-request", "not-reached", "phone-error", "no-report",
  "app-unavailable", "app-missing", "app-outdated", "app-newer", "app-installing", "app-install-failed", "app-error",
  "vpn-adapter-missing", "vpn-adapter-down", "vpn-address-missing",
] as const;
export type RemoteCheckCode = (typeof REMOTE_CHECK_CODES)[number];

/** Names a check may give details under (host: RemoteCheckParams); values are short words or digits. */
export const REMOTE_CHECK_PARAMS = ["category", "adapterKind", "reason", "refusal", "route", "listener", "bootCode", "stage", "count", "appCode"] as const;
export type RemoteCheckParam = (typeof REMOTE_CHECK_PARAMS)[number];

/** How far the phone page got (host: RemotePhoneStages). */
export const REMOTE_PHONE_STAGES = ["boot", "load", "link", "init", "ready"] as const;
export type RemotePhoneStage = (typeof REMOTE_PHONE_STAGES)[number];

/** The server's refusal codes and route classes (host: RemoteRefusalCodes, RemoteRouteClasses). */
export const REMOTE_REFUSAL_CODES = ["host-missing", "host-mismatch", "fetch-site", "origin", "ws-origin", "api-origin", "revoked", "mac", "auth", "rate", "busy"] as const;
export type RemoteRefusalCode = (typeof REMOTE_REFUSAL_CODES)[number];
export const REMOTE_ROUTE_CLASSES = ["doc", "asset", "ws", "api"] as const;
export type RemoteRouteClass = (typeof REMOTE_ROUTE_CLASSES)[number];

/** "vpn": the remote access's listener on the PC's tailnet address (host: RemoteListeners). */
export type RemoteListener = "loopback" | "lan" | "vpn";

/** One check's result. */
export interface RemoteDiagnosticCheck {
  id: RemoteCheckId;
  state: RemoteCheckState;
  code: RemoteCheckCode;
  params: Partial<Record<RemoteCheckParam, string>> | null;
}

/** A phone's start report, as the PC keeps it (newest first, at most 20): the paired device's id (its name is in the
 * status's `devices`), a start code or null, how far it got, over which listener, when (ISO, PC time). */
export interface RemotePhoneReport {
  deviceId: string;
  code: BootCode | null;
  stage: RemotePhoneStage;
  listener: RemoteListener;
  at: string;
}

/** The diagnosis in the status (commands.ts: RemoteStatus.diagnostics). `checks` is empty before the first run. */
export interface RemoteDiagnosticsView {
  checks: RemoteDiagnosticCheck[];
  running: boolean;
  lastRun: string | null;
  refusals: {
    counts: Record<RemoteRefusalCode, number>;
    total: number;
    last: { code: RemoteRefusalCode; routeClass: RemoteRouteClass; listener: RemoteListener; at: string } | null;
    documentServed: { loopback: string | null; lan: string | null; vpn?: string | null };
  };
  phone: RemotePhoneReport[];
}

/** Phone → PC, only on a signed-in session (WebSocket or HTTP fallback, a control frame without MAC like "vis"): the
 * start's state. `ago`: seconds since it happened (a failed start is kept and sent after the next sign-in; at most 7
 * days, whole seconds). A code never goes with "ready". Decision: docs/superpowers/plans/android-2.3-vertrag.md. */
export interface RemotePhoneReportFrame {
  t: "diag";
  stage: RemotePhoneStage;
  code: BootCode | null;
  ago?: number;
}

/** host: RemotePhoneReport.MaxAge. */
export const PHONE_REPORT_MAX_AGE_S = 7 * 24 * 60 * 60;

/** The frame for a report (the age clamped to whole seconds within PHONE_REPORT_MAX_AGE_S). */
export function phoneReportFrame(stage: RemotePhoneStage, code: BootCode | null, agoSeconds = 0): RemotePhoneReportFrame {
  const ago = Math.min(PHONE_REPORT_MAX_AGE_S, Math.max(0, Math.floor(Number.isFinite(agoSeconds) ? agoSeconds : 0)));
  return { t: "diag", stage, code: stage === "ready" ? null : code, ...(ago > 0 ? { ago } : {}) };
}
