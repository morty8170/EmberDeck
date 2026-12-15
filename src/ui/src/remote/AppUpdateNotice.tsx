// The Android app is older than this page needs (appBridge.ts requiredBridgeApi): a calm line, not a blocker – the old app
// still works as far as its methods go. Updates travel over the cable (decision E4). Never shown in a browser, on an
// iPhone or iPad, or when the app is current.
import { t } from "../i18n";
import { appNeedsUpdate } from "./appBridge";
import "./appNotice.css";

export function AppUpdateNotice() {
  if (!appNeedsUpdate()) return null;
  return <p className="remote-app-notice" role="status">{t("App-Update verfügbar – Handy einmal per Kabel mit dem PC verbinden.")}</p>;
}
