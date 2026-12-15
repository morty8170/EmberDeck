// What the setup's phone and tablet steps share: the PC's "Handy & Tablet" status (read once, then kept current by the
// host's "remote" event), which paired device the setup is about, and the profile the setup creates at the end with
// that device's layout. Pure apart from the hook, so finishing the setup and its preview agree.
import "../locales/en-remote-pc";
import { useCallback, useEffect, useState } from "react";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import { useDeckActions } from "../DeckContext";
import { maxDeviceLayouts, newDeviceLayout } from "../deviceLayouts";
import { t } from "../i18n";
import { notCoarse } from "../layoutEdit";
import { onRemoteStatus } from "../remote/remoteApi";
import type { DeviceLayout, Onboarding, Profile, SetupDeviceKind } from "../types";
import { applyPreset, presetById, presetPages, type Capability, type DashboardPreset } from "./presets";

/** The PC's status while `active`: read once (quietly: a step shows a failure itself) and after every change. */
export function useRemoteStatus(active: boolean): [RemoteStatus | null, (status: RemoteStatus) => void] {
  const { run } = useDeckActions();
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  // Only a status the PC really sent (a stand-in host may answer anything else).
  const accept = useCallback((next: unknown) => { if (isStatus(next)) setStatus(next); }, []);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const stop = onRemoteStatus((next) => { if (live) accept(next); });
    void run("remote.status", {}, { quiet: true }).then((next) => { if (live && isStatus(next)) setStatus((known) => known ?? next); });
    return () => { live = false; stop(); };
  }, [active, run, accept]);
  return [status, accept];
}
const isStatus = (value: unknown): value is RemoteStatus =>
  !!value && typeof value === "object" && typeof (value as RemoteStatus).usage === "string" && Array.isArray((value as RemoteStatus).devices);

/** The device the setup is about: only the one paired in this run. An older device never gets a layout or a guide from
 * the setup (it may follow another layout already); without a new device the preview shows a typical phone. */
export function setupDevice(status: RemoteStatus | null, pairedId: string | null): RemoteDeviceInfo | null {
  if (!pairedId) return null;
  return status?.devices.find((d) => d.id === pairedId) ?? null;
}

export type DevicePlatform = "ios" | "android" | "other";
/** iOS or Android: the kind chosen in the setup ("Welches Gerät?") first; without one, from the name the device gave
 * itself when pairing (the phone page proposes one from the browser); "other" when the name says neither, for instance
 * after renaming it. */
export function devicePlatform(device: Pick<RemoteDeviceInfo, "name"> | null, kind?: SetupDeviceKind): DevicePlatform {
  if (kind) return kind === "android" ? "android" : "ios";
  const name = device?.name ?? "";
  if (/\b(iphone|ipad|ipod|ios)\b/i.test(name)) return "ios";
  if (/\b(android|pixel|galaxy|samsung|xiaomi|redmi|oneplus|huawei|honor|motorola|moto|nokia|oppo|vivo|xperia|fairphone)\b/i.test(name)) return "android";
  return "other";
}

/** Templates for phone and tablet (onboarding/presets.ts), applied to the Start dashboard the device follows. */
export const deviceTemplates = ["balanced", "minimal", "media", "monitor", "smarthome"] as const;

/** The device's layout in the profile: the one it already has, else a new automatic one named after it (none when the
 * profile already holds the most layouts and none of them fits the device's form). `id`: a fixed id for a new one (the
 * preview, so it does not change with every status). */
export function withDeviceLayout(profile: Profile, device: Pick<RemoteDeviceInfo, "name" | "form" | "layoutId">, id?: string): { profile: Profile; layoutId: string | null } {
  const layouts = profile.deviceLayouts ?? [];
  if (device.layoutId && layouts.some((l) => l.id === device.layoutId)) return { profile, layoutId: device.layoutId };
  if (layouts.length >= maxDeviceLayouts) return { profile, layoutId: layouts.find((l) => l.form === device.form)?.id ?? null };
  const name = device.name.trim().slice(0, 60) || (device.form === "tablet" ? t("Tablet") : t("Handy"));
  const layout: DeviceLayout = { ...newDeviceLayout(device.form, name), ...(id ? { id } : {}) };
  return { profile: { ...profile, deviceLayouts: [...layouts, layout] }, layoutId: layout.id };
}

/** Id of the stand-in layout the preview shows while no device is paired (never saved). */
export const previewLayoutId = "setup-preview";

/** A template as a device layout of its own ("custom", the template's pages, the device's form or a phone), named after
 * the device, else after the template. Null when the profile already holds the most layouts (the preview then takes the
 * last place, it is never saved). */
function templateLayout(profile: Profile, template: DashboardPreset, caps: Set<Capability>,
  device: Pick<RemoteDeviceInfo, "name" | "form"> | null, preview: boolean): { profile: Profile; layoutId: string } | null {
  const layouts = profile.deviceLayouts ?? [];
  if (!preview && layouts.length >= maxDeviceLayouts) return null;
  const pages = presetPages(template, caps);
  const layout: DeviceLayout = { ...newDeviceLayout(device?.form ?? "phone", device?.name.trim().slice(0, 60) || template.name), mode: "custom", pages,
    // The PC's widgets of now are known; only widgets added later are offered as "Neu vom PC" (devices/customLayout.ts).
    seenPanelWidgets: profile.layouts.standard.flatMap((page) => page.widgets.map((w) => w.id)),
    // Templates use half cells of the coarse raster: they get the fine one, as on the PC (applyPreset). Their pages are
    // made in 12 × 6, so with the PC in 24 columns they keep 12 of their own (gridUnit.ts).
    ...(notCoarse(pages).length || profile.settings.columns === 24 ? { columns: 12 as const } : {}), ...(preview ? { id: previewLayoutId } : {}) };
  return { profile: { ...profile, deviceLayouts: [...layouts.slice(0, maxDeviceLayouts - 1), layout] }, layoutId: layout.id };
}

/**
 * The profile the setup leaves behind: the chosen dashboard on the Start view (a re-run applies it only when asked to;
 * a template for phone and tablet replaces the Start pages unless the re-run said otherwise) and, with a paired device,
 * that device's layout. `preview`: without a device, a stand-in automatic layout so the preview has something to show.
 * The phone and tablet part alone (path "remote", from the update card) never touches the PC's Start pages: "Wie mein
 * PC-Dashboard" lets the device follow them, a template becomes a device layout of its own, given to the device paired
 * in this run, else left for the PC to offer when a device pairs.
 */
export function setupResult(profile: Profile, preset: DashboardPreset, caps: Set<Capability>, o: Onboarding,
  device: Pick<RemoteDeviceInfo, "name" | "form" | "layoutId"> | null, preview = false): { profile: Profile; preset: DashboardPreset; layoutId: string | null } {
  const template = o.devicePreset ? presetById(o.devicePreset) : undefined;
  const chosen = template ?? preset;
  const remoteOnly = o.path === "remote";
  const own = remoteOnly && template ? templateLayout(profile, template, caps, device, preview) : null;
  if (own) return { profile: own.profile, preset: chosen, layoutId: device || preview ? own.layoutId : null };
  const apply = remoteOnly ? undefined : !o.rerun ? "replace" : template ? o.apply ?? "replace" : o.apply;
  let next = apply ? applyPreset(profile, chosen, caps, apply) : profile;
  if (device) {
    const placed = withDeviceLayout(next, device, preview ? previewLayoutId : undefined);
    return { profile: placed.profile, preset: chosen, layoutId: placed.layoutId };
  }
  if (!preview) return { profile: next, preset: chosen, layoutId: null };
  next = { ...next, deviceLayouts: [...(next.deviceLayouts ?? []).slice(0, maxDeviceLayouts - 1), { ...newDeviceLayout("phone", t("Vorschau")), id: previewLayoutId }] };
  return { profile: next, preset: chosen, layoutId: previewLayoutId };
}
