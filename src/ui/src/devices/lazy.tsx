// The device centre and the pairing dialog load when they first open (dynamic imports): their live preview, settings
// and styles do not count to the panel's start (bundleBudget.ts). What App keeps at start is only this, the window
// events (openDeviceCenter.ts) and the usage (useDeviceCenter.ts).
import { lazy, Suspense, type ComponentProps } from "react";
import { t } from "../i18n";

const Center = lazy(() => import("./DeviceCenter"));
const CenterDialog = lazy(() => import("./DeviceCenter").then((module) => ({ default: module.DeviceCenterDialog })));
const Pair = lazy(() => import("./PairDialog"));

/** The device centre as the window's main view; a calm line while it loads. */
export function LazyDeviceCenter(props: ComponentProps<typeof Center>) {
  return <Suspense fallback={<p className="muted" role="status" style={{ padding: 16 }}>{t("Geräte & Layouts werden geladen …")}</p>}>
    <Center {...props} />
  </Suspense>;
}

/** The device centre as a dialog: it appears once loaded (from the disk, a moment). */
export function LazyDeviceCenterDialog(props: ComponentProps<typeof CenterDialog>) {
  return <Suspense fallback={null}><CenterDialog {...props} /></Suspense>;
}

export function LazyPairDialog(props: ComponentProps<typeof Pair>) {
  return <Suspense fallback={null}><Pair {...props} /></Suspense>;
}
